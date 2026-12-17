
const MOVEMENT_INTERVAL_KM = 0.01; // 10 metres per second
const ARRIVAL_DISTANCE_KM = 0.01;

export async function moveRiders(db) {
  const { rows: riders } = await db.query(
    'SELECT id FROM riders ORDER BY id'
  );

  for (const rider of riders) {
    const client = await db.connect();

    try {
      await client.query('BEGIN');

      // Lock rider to prevent overlapping movement updates.
      const { rows: [currentRider] } = await client.query(`
        SELECT id, latitude, longitude
        FROM riders
        WHERE id = $1
        FOR UPDATE
      `, [rider.id]);

      if (!currentRider) {
        await client.query('COMMIT');
        continue;
      }

      // Process the rider's oldest active order first.
      const { rows: [order] } = await client.query(`
        SELECT
          o.id,
          o.status,
          o.customer_latitude,
          o.customer_longitude,
          s.latitude AS store_latitude,
          s.longitude AS store_longitude
        FROM orders o
        JOIN stores s ON s.id = o.store_id
        WHERE o.rider_id = $1
          AND o.status IN ('rider_assigned', 'picked_up')
        ORDER BY o.created_at ASC, o.id ASC
        LIMIT 1
        FOR UPDATE OF o
      `, [rider.id]);

      if (!order) {
        await client.query('COMMIT');
        continue;
      }

      // First travel to the store, then to the customer.
      const targetLatitude = order.status === 'rider_assigned'
        ? order.store_latitude
        : order.customer_latitude;

      const targetLongitude = order.status === 'rider_assigned'
        ? order.store_longitude
        : order.customer_longitude;

      const distance = haversineDistance(
        currentRider.latitude,
        currentRider.longitude,
        targetLatitude,
        targetLongitude
      );

      let newLatitude;
      let newLongitude;
      let arrived = distance <= ARRIVAL_DISTANCE_KM;

      if (arrived || distance <= MOVEMENT_INTERVAL_KM) {
        newLatitude = targetLatitude;
        newLongitude = targetLongitude;
        arrived = true;
      } else {
        const ratio = MOVEMENT_INTERVAL_KM / distance;

        newLatitude =
          currentRider.latitude +
          (targetLatitude - currentRider.latitude) * ratio;

        newLongitude =
          currentRider.longitude +
          (targetLongitude - currentRider.longitude) * ratio;
      }

      await client.query(`
        UPDATE riders
        SET latitude = $1, longitude = $2
        WHERE id = $3
      `, [newLatitude, newLongitude, rider.id]);

      if (arrived) {
        const nextStatus = order.status === 'rider_assigned'
          ? 'picked_up'
          : 'delivered';

        await client.query(`
          UPDATE orders
          SET status = $1, updated_at = NOW()
          WHERE id = $2
        `, [nextStatus, order.id]);

        console.log(
          `Order ${order.id}: ${order.status} -> ${nextStatus}`
        );
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      console.error(`Movement failed for rider ${rider.id}:`, error);
    } finally {
      client.release();
    }
  }
}

function haversineDistance(lat1, lon1, lat2, lon2) {
  const toRadians = (degrees) => degrees * Math.PI / 180;

  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
    Math.cos(toRadians(lat2)) *
    Math.sin(dLon / 2) ** 2;

  return 6371 * 2 * Math.asin(Math.sqrt(a));
}
