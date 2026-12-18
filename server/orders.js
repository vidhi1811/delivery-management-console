
import { Router } from 'express';

export function adminOrders(db) {
  const router = Router();

  function requireAdmin(request, response, next) {
    if (request.user.role !== 'admin') {
      return response.status(403).json({ error: 'Admin access is required.' });
    }
    next();
  }

  // List stores
  router.get('/stores', requireAdmin, async (_request, response) => {
    const { rows: stores } = await db.query(
      'SELECT id, name FROM stores ORDER BY name'
    );
    response.json({ stores });
  });

  // Create an order
  router.post('/orders', requireAdmin, async (request, response) => {
    const { storeId, latitude, longitude, amount } = request.body ?? {};

    if (
      !Number.isInteger(storeId) ||
      storeId < 1 ||
      storeId > 2147483647 ||
      !validCoordinate(latitude, 90) ||
      !validCoordinate(longitude, 180) ||
      typeof amount !== 'number' ||
      amount <= 0 ||
      !/^\d{1,10}(\.\d{1,2})?$/.test(String(amount))
    ) {
      return response.status(400).json({
        error: 'Choose a store and enter valid coordinates and a positive amount with up to two decimal places.'
      });
    }

    const { rows: [order] } = await db.query(`
      INSERT INTO orders (store_id, customer_latitude, customer_longitude, amount)
      SELECT id, $2, $3, $4 FROM stores WHERE id = $1
      RETURNING id, store_id, customer_latitude, customer_longitude,
                amount, status, created_at
    `, [storeId, latitude, longitude, amount]);

    if (!order) {
      return response.status(404).json({ error: 'Store not found.' });
    }

    response.status(201).json({ order });
  });

  // List orders
  router.get('/orders', requireAdmin, async (_request, response) => {
    const { rows: orders } = await db.query(`
      SELECT
        o.id, o.store_id, s.name AS store_name,
        o.rider_id, r.name AS rider_name,
        o.customer_latitude, o.customer_longitude,
        o.amount, o.status, o.created_at, o.updated_at
      FROM orders o
      JOIN stores s ON s.id = o.store_id
      LEFT JOIN riders r ON r.id = o.rider_id
      ORDER BY o.created_at DESC, o.id DESC
    `);

    response.json({ orders });
  });

  // View one order
  router.get('/orders/:id', requireAdmin, async (request, response) => {
    const id = parseOrderId(request.params.id);

    if (!id) {
      return response.status(400).json({ error: 'Invalid order ID.' });
    }

    const { rows: [order] } = await db.query(`
      SELECT
        o.id, o.store_id, s.name AS store_name,
        o.rider_id, r.name AS rider_name,
        o.customer_latitude, o.customer_longitude,
        o.amount, o.status, o.created_at, o.updated_at
      FROM orders o
      JOIN stores s ON s.id = o.store_id
      LEFT JOIN riders r ON r.id = o.rider_id
      WHERE o.id = $1
    `, [id]);

    if (!order) {
      return response.status(404).json({ error: 'Order not found.' });
    }

    response.json({ order });
  });

  // Accept an order and automatically assign the nearest available rider
  router.post('/orders/:id/accept', requireAdmin, async (request, response, next) => {
    const id = parseOrderId(request.params.id);

    if (!id) {
      return response.status(400).json({ error: 'Invalid order ID.' });
    }

    const client = await db.connect();

    try {
      await client.query('BEGIN');

      const { rows: [order] } = await client.query(`
        SELECT o.id, o.status, o.store_id, s.latitude, s.longitude
        FROM orders o
        JOIN stores s ON s.id = o.store_id
        WHERE o.id = $1
        FOR UPDATE OF o
      `, [id]);

      if (!order) {
        await client.query('ROLLBACK');
        return response.status(404).json({ error: 'Order not found.' });
      }

      if (order.status !== 'placed') {
        await client.query('ROLLBACK');
        return response.status(409).json({
          error: `Order cannot be accepted from status '${order.status}'.`
        });
      }

      await client.query(`
        UPDATE orders
        SET status = 'accepted', updated_at = NOW()
        WHERE id = $1
      `, [id]);

      // Lock riders to prevent exceeding the two-order capacity.
      await client.query(`
        SELECT id FROM riders ORDER BY id FOR UPDATE
      `);

      const { rows: [rider] } = await client.query(`
        SELECT
          r.id,
          r.name,
          (
            6371 * 2 * ASIN(SQRT(
              POWER(SIN(RADIANS(r.latitude - $1) / 2), 2) +
              COS(RADIANS($1)) * COS(RADIANS(r.latitude)) *
              POWER(SIN(RADIANS(r.longitude - $2) / 2), 2)
            ))
          ) AS distance_km
        FROM riders r
        WHERE (
          SELECT COUNT(*)
          FROM orders active
          WHERE active.rider_id = r.id
            AND active.status IN ('rider_assigned', 'picked_up')
        ) < 2
        ORDER BY distance_km ASC, r.id ASC
        LIMIT 1
      `, [order.latitude, order.longitude]);

      if (!rider) {
        await client.query('COMMIT');

        return response.status(200).json({
          message: 'Order accepted, but no rider is currently available. It remains in accepted status.',
          order: { id, status: 'accepted', rider_id: null }
        });
      }

      const { rows: [assignedOrder] } = await client.query(`
        UPDATE orders
        SET rider_id = $2,
            status = 'rider_assigned',
            updated_at = NOW()
        WHERE id = $1
        RETURNING id, rider_id, status, updated_at
      `, [id, rider.id]);

      await client.query('COMMIT');

      response.json({
        message: 'Order accepted and rider assigned successfully.',
        order: {
          ...assignedOrder,
          rider_name: rider.name,
          distance_km: Number(rider.distance_km)
        }
      });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      next(error);
    } finally {
      client.release();
    }
  });

  // Retry assignment for an order that is already accepted
  router.post('/orders/:id/assign', requireAdmin, async (request, response, next) => {
    const id = parseOrderId(request.params.id);

    if (!id) {
      return response.status(400).json({ error: 'Invalid order ID.' });
    }

    const client = await db.connect();

    try {
      await client.query('BEGIN');

      const { rows: [order] } = await client.query(`
        SELECT o.id, o.status, s.latitude, s.longitude
        FROM orders o
        JOIN stores s ON s.id = o.store_id
        WHERE o.id = $1
        FOR UPDATE OF o
      `, [id]);

      if (!order) {
        await client.query('ROLLBACK');
        return response.status(404).json({ error: 'Order not found.' });
      }

      if (order.status !== 'accepted') {
        await client.query('ROLLBACK');
        return response.status(409).json({
          error: `Rider assignment is only allowed for accepted orders. Current status: '${order.status}'.`
        });
      }

      // Lock all riders before checking capacity.
      await client.query(`
        SELECT id FROM riders ORDER BY id FOR UPDATE
      `);

      const { rows: [rider] } = await client.query(`
        SELECT
          r.id,
          r.name,
          (
            6371 * 2 * ASIN(SQRT(
              POWER(SIN(RADIANS(r.latitude - $1) / 2), 2) +
              COS(RADIANS($1)) * COS(RADIANS(r.latitude)) *
              POWER(SIN(RADIANS(r.longitude - $2) / 2), 2)
            ))
          ) AS distance_km
        FROM riders r
        WHERE (
          SELECT COUNT(*)
          FROM orders active
          WHERE active.rider_id = r.id
            AND active.status IN ('rider_assigned', 'picked_up')
        ) < 2
        ORDER BY distance_km ASC, r.id ASC
        LIMIT 1
      `, [order.latitude, order.longitude]);

      if (!rider) {
        await client.query('COMMIT');

        return response.json({
          message: 'No rider is currently available. Order remains accepted.',
          order: { id, status: 'accepted', rider_id: null }
        });
      }

      const { rows: [assignedOrder] } = await client.query(`
        UPDATE orders
        SET rider_id = $2,
            status = 'rider_assigned',
            updated_at = NOW()
        WHERE id = $1
        RETURNING id, rider_id, status, updated_at
      `, [id, rider.id]);

      await client.query('COMMIT');

      response.json({
        message: 'Rider assigned successfully.',
        order: {
          ...assignedOrder,
          rider_name: rider.name,
          distance_km: Number(rider.distance_km)
        }
      });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      next(error);
    } finally {
      client.release();
    }
  });

  // Cancel an order only while placed or accepted
  router.post('/orders/:id/cancel', requireAdmin, async (request, response) => {
    const id = parseOrderId(request.params.id);

    if (!id) {
      return response.status(400).json({ error: 'Invalid order ID.' });
    }

    const { rows: [order] } = await db.query(`
      UPDATE orders
      SET status = 'cancelled', updated_at = NOW()
      WHERE id = $1 AND status IN ('placed', 'accepted')
      RETURNING id, status, updated_at
    `, [id]);

    if (!order) {
      const { rows: [existing] } = await db.query(
        'SELECT status FROM orders WHERE id = $1',
        [id]
      );

      if (!existing) {
        return response.status(404).json({ error: 'Order not found.' });
      }

      return response.status(409).json({
        error: `Order cannot be cancelled from status '${existing.status}'.`
      });
    }

    response.json({ message: 'Order cancelled successfully.', order });
  });


  // Live rider positions and active orders for the admin map
  router.get('/riders', requireAdmin, async (_request, response) => {
    const { rows: riders } = await db.query(`
      SELECT r.id, r.name, r.latitude, r.longitude,
        COUNT(o.id) FILTER (WHERE o.status IN ('rider_assigned', 'picked_up'))::int AS active_orders,
        COALESCE(
          json_agg(json_build_object('id', o.id, 'status', o.status, 'store_name', s.name)
            ORDER BY o.created_at DESC)
          FILTER (WHERE o.id IS NOT NULL AND o.status IN ('rider_assigned', 'picked_up')),
          '[]'::json
        ) AS orders
      FROM riders r
      LEFT JOIN orders o ON o.rider_id = r.id
      LEFT JOIN stores s ON s.id = o.store_id
      GROUP BY r.id, r.name, r.latitude, r.longitude
      ORDER BY r.id
    `);
    response.json({ riders });
  });

  return router;
}

function validCoordinate(value, bound) {
  return Number.isFinite(value) && value >= -bound && value <= bound;
}

function parseOrderId(value) {
  if (!/^[1-9]\d{0,9}$/.test(value)) return null;

  const id = Number(value);
  return id <= 2147483647 ? id : null;
}
