import { Router } from 'express';

export function adminOrders(db) {
  const router = Router();
  function requireAdmin(request, response, next) {
    if (request.user.role !== 'admin') {
      return response.status(403).json({ error: 'Admin access is required.' });
    }
    next();
  }

  router.get('/stores', requireAdmin, async (_request, response) => {
    const { rows: stores } = await db.query('SELECT id, name FROM stores ORDER BY name');
    response.json({ stores });
  });

  router.post('/orders', requireAdmin, async (request, response) => {
    const { storeId, latitude, longitude, amount } = request.body ?? {};
    if (!Number.isInteger(storeId) || storeId < 1 || storeId > 2147483647 ||
        !validCoordinate(latitude, 90) || !validCoordinate(longitude, 180) ||
        typeof amount !== 'number' || amount <= 0 || !/^\d{1,10}(\.\d{1,2})?$/.test(String(amount))) {
      return response.status(400).json({ error: 'Choose a store and enter valid coordinates and a positive amount with up to two decimal places.' });
    }

    const { rows: [order] } = await db.query(`
      INSERT INTO orders (store_id, customer_latitude, customer_longitude, amount)
      SELECT id, $2, $3, $4 FROM stores WHERE id = $1
      RETURNING id, store_id, customer_latitude, customer_longitude, amount, status, created_at
    `, [storeId, latitude, longitude, amount]);
    if (!order) return response.status(404).json({ error: 'Store not found.' });
    response.status(201).json({ order });
  });

  return router;
}

function validCoordinate(value, bound) {
  return Number.isFinite(value) && value >= -bound && value <= bound;
}
