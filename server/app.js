
import bcrypt from 'bcryptjs';
import express from 'express';
import jwt from 'jsonwebtoken';
import { adminOrders } from './orders.js';

const tokenOptions = {
  issuer: 'delivery-console',
  audience: 'delivery-console-web'
};

const missingUserHash = bcrypt.hashSync('unused-placeholder', 12);

export function createApp({ db, jwtSecret }) {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  // Login for both admin and rider
  app.post('/api/login', async (request, response) => {
    const { email, password } = request.body ?? {};

    if (
      typeof email !== 'string' ||
      !email.trim() ||
      email.length > 254 ||
      typeof password !== 'string' ||
      !password ||
      Buffer.byteLength(password) > 72
    ) {
      return response.status(400).json({
        error: 'Enter a valid email and password.'
      });
    }

    const { rows: [user] } = await db.query(
      `SELECT id, email, role, rider_id, password_hash
       FROM users WHERE email = $1`,
      [email.trim().toLowerCase()]
    );

    const matches = await bcrypt.compare(
      password,
      user?.password_hash ?? missingUserHash
    );

    if (!matches || !user) {
      return response.status(401).json({
        error: 'Invalid email or password.'
      });
    }

    const token = jwt.sign({}, jwtSecret, {
      ...tokenOptions,
      algorithm: 'HS256',
      subject: String(user.id),
      expiresIn: '8h'
    });

    response.set('Cache-Control', 'no-store').json({
      token,
      user: publicUser(user)
    });
  });

  // Authenticate all protected API routes
  app.use('/api', async (request, response, next) => {
    const token = request
      .get('authorization')
      ?.match(/^Bearer (\S+)$/i)?.[1];

    let subject;

    try {
      subject = jwt.verify(token, jwtSecret, {
        ...tokenOptions,
        algorithms: ['HS256']
      }).sub;
    } catch {
      return response.status(401).json({
        error: 'Sign in to continue.'
      });
    }

    if (
      typeof subject !== 'string' ||
      !/^[1-9]\d{0,9}$/.test(subject) ||
      Number(subject) > 2147483647
    ) {
      return response.status(401).json({
        error: 'Sign in to continue.'
      });
    }

    const { rows: [user] } = await db.query(
      'SELECT id, email, role, rider_id FROM users WHERE id = $1',
      [subject]
    );

    if (!user) {
      return response.status(401).json({
        error: 'Sign in to continue.'
      });
    }

    request.user = publicUser(user);
    next();
  });

  app.get('/api/me', (request, response) => {
    response.set('Cache-Control', 'no-store').json({
      user: request.user
    });
  });

  // Rider-only authorization
  function requireRider(request, response, next) {
    if (request.user.role !== 'rider' || !request.user.riderId) {
      return response.status(403).json({
        error: 'Rider access is required.'
      });
    }

    next();
  }

  // Get only the logged-in rider's orders and live coordinates
  app.get('/api/rider/orders', requireRider, async (request, response) => {
    const { rows: orders } = await db.query(`
      SELECT
        o.id,
        o.store_id,
        s.name AS store_name,
        s.latitude AS store_latitude,
        s.longitude AS store_longitude,
        r.latitude AS rider_latitude,
        r.longitude AS rider_longitude,
        o.customer_latitude,
        o.customer_longitude,
        o.amount,
        o.status,
        o.created_at,
        o.updated_at
      FROM orders o
      JOIN stores s ON s.id = o.store_id
      JOIN riders r ON r.id = o.rider_id
      WHERE o.rider_id = $1
      ORDER BY o.created_at DESC, o.id DESC
    `, [request.user.riderId]);

    response.set('Cache-Control', 'no-store').json({ orders });
  });

  // Get one order belonging to the logged-in rider
  app.get('/api/rider/orders/:id', requireRider, async (request, response) => {
    const id = parseOrderId(request.params.id);

    if (!id) {
      return response.status(400).json({
        error: 'Invalid order ID.'
      });
    }

    const { rows: [order] } = await db.query(`
      SELECT
        o.id,
        o.store_id,
        s.name AS store_name,
        s.latitude AS store_latitude,
        s.longitude AS store_longitude,
        r.latitude AS rider_latitude,
        r.longitude AS rider_longitude,
        o.customer_latitude,
        o.customer_longitude,
        o.amount,
        o.status,
        o.created_at,
        o.updated_at
      FROM orders o
      JOIN stores s ON s.id = o.store_id
      JOIN riders r ON r.id = o.rider_id
      WHERE o.id = $1 AND o.rider_id = $2
    `, [id, request.user.riderId]);

    if (!order) {
      return response.status(404).json({
        error: 'Order not found for this rider.'
      });
    }

    response.set('Cache-Control', 'no-store').json({ order });
  });

  // Update the status of an order assigned to the logged-in rider
  app.patch('/api/rider/orders/:id/status', requireRider, async (request, response) => {
    const id = parseOrderId(request.params.id);
    const { status } = request.body ?? {};

    if (!id) {
      return response.status(400).json({
        error: 'Invalid order ID.'
      });
    }

    if (!['picked_up', 'delivered'].includes(status)) {
      return response.status(400).json({
        error: 'Status must be picked_up or delivered.'
      });
    }

    const previousStatus = status === 'picked_up'
      ? 'rider_assigned'
      : 'picked_up';

    const { rows: [order] } = await db.query(`
      UPDATE orders
      SET status = $1, updated_at = NOW()
      WHERE id = $2
        AND rider_id = $3
        AND status = $4
      RETURNING id, rider_id, status, updated_at
    `, [status, id, request.user.riderId, previousStatus]);

    if (!order) {
      return response.status(409).json({
        error: 'Order not found for this rider or invalid status transition.'
      });
    }

    response.json({
      message: `Order status updated to ${status}.`,
      order
    });
  });

  // Admin-only order routes
  app.use('/api', adminOrders(db));

  // Error handling
  app.use((error, _request, response, _next) => {
    if (
      error.type === 'entity.parse.failed' ||
      error.type === 'entity.too.large'
    ) {
      return response.status(error.status).json({
        error: 'Invalid request body.'
      });
    }

    console.error(error);

    response.status(500).json({
      error: 'Something went wrong on the server.'
    });
  });

  return app;
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    riderId: user.rider_id
  };
}

function parseOrderId(value) {
  if (!/^[1-9]\d{0,9}$/.test(value)) return null;

  const id = Number(value);
  return id <= 2147483647 ? id : null;
}
