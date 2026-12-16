import { readFile } from 'node:fs/promises';
import bcrypt from 'bcryptjs';
import pg from 'pg';

if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before seeding.');

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(731902)');
  await client.query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));

  const existingDemo = await client.query('SELECT id FROM users WHERE email = $1', ['admin@delivery.test']);
  if (existingDemo.rowCount === 0) {
    const passwordHash = await bcrypt.hash('DeliveryDemo2026!', 12);
    const stores = await client.query(`
      INSERT INTO stores (name, latitude, longitude)
      VALUES ('Sitabuldi Market', 21.146, 79.086), ('Dharampeth Grocer', 21.140, 79.063),
             ('Sadar Kitchen', 21.163, 79.081), ('Civil Lines Pantry', 21.150, 79.070),
             ('Ramdaspeth Deli', 21.135, 79.073)
      RETURNING id, latitude, longitude
    `);
    const riders = await client.query(`
      INSERT INTO riders (name, latitude, longitude)
      SELECT 'Rider ' || number, 21.135 + number * 0.002, 79.067 + number * 0.001
      FROM generate_series(1, 10) AS number
      RETURNING id
    `);
    await client.query(
      "INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin')",
      ['admin@delivery.test', passwordHash]
    );
    for (const [index, rider] of riders.rows.entries()) {
      await client.query(
        "INSERT INTO users (email, password_hash, role, rider_id) VALUES ($1, $2, 'rider', $3)",
        [`rider${index + 1}@delivery.test`, passwordHash, rider.id]
      );
    }

    for (let index = 0; index < 200; index += 1) {
      const store = stores.rows[index % stores.rows.length];
      const rider = riders.rows[index % riders.rows.length];
      const status = index < 10 ? 'rider_assigned'
        : index < 20 ? 'picked_up'
        : index < 165 ? 'delivered'
        : index < 190 ? 'cancelled'
        : index < 195 ? 'accepted' : 'placed';
      const riderId = index < 165 ? rider.id : null;
      await client.query(`
        INSERT INTO orders (store_id, rider_id, customer_latitude, customer_longitude, amount, status)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [
        store.id, riderId, store.latitude + 0.001 + (index % 7) * 0.0005,
        store.longitude + 0.001 + (index % 9) * 0.0004, 180 + (index * 37) % 950, status
      ]);
    }
  }

  await client.query('COMMIT');
  console.log(existingDemo.rowCount ? 'Demo data already seeded.' : 'Seeded 5 stores, 10 riders and 200 orders.');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
  await pool.end();
}
