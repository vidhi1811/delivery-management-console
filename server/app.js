import bcrypt from 'bcryptjs';
import express from 'express';
import jwt from 'jsonwebtoken';
import { adminOrders } from './orders.js';

const tokenOptions = { issuer: 'delivery-console', audience: 'delivery-console-web' };
const missingUserHash = bcrypt.hashSync('unused-placeholder', 12);

export function createApp({ db, jwtSecret }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));
  app.get('/api/health', (_request, response) => response.json({ status: 'ok' }));

  app.post('/api/login', async (request, response) => {
    const { email, password } = request.body ?? {};
    if (typeof email !== 'string' || !email.trim() || email.length > 254 ||
        typeof password !== 'string' || !password || Buffer.byteLength(password) > 72) {
      return response.status(400).json({ error: 'Enter a valid email and password.' });
    }

    const { rows: [user] } = await db.query(
      'SELECT id, email, role, rider_id, password_hash FROM users WHERE email = $1',
      [email.trim().toLowerCase()]
    );
    const matches = await bcrypt.compare(password, user?.password_hash ?? missingUserHash);
    if (!matches || !user) {
      return response.status(401).json({ error: 'Invalid email or password.' });
    }

    const token = jwt.sign({}, jwtSecret, {
      ...tokenOptions, algorithm: 'HS256', subject: String(user.id), expiresIn: '8h'
    });
    response.set('Cache-Control', 'no-store').json({ token, user: publicUser(user) });
  });

  app.use('/api', async (request, response, next) => {
    const token = request.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    let subject;
    try {
      subject = jwt.verify(token, jwtSecret, { ...tokenOptions, algorithms: ['HS256'] }).sub;
    } catch {
      return response.status(401).json({ error: 'Sign in to continue.' });
    }

    if (typeof subject !== 'string' || !/^[1-9]\d{0,9}$/.test(subject) || Number(subject) > 2147483647) {
      return response.status(401).json({ error: 'Sign in to continue.' });
    }
    const { rows: [user] } = await db.query(
      'SELECT id, email, role, rider_id FROM users WHERE id = $1',
      [subject]
    );
    if (!user) return response.status(401).json({ error: 'Sign in to continue.' });
    request.user = publicUser(user);
    next();
  });

  app.get('/api/me', (request, response) => {
    response.set('Cache-Control', 'no-store').json({ user: request.user });
  });

  app.use('/api', adminOrders(db));

  app.use((error, _request, response, _next) => {
    if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
      return response.status(error.status).json({ error: 'Invalid request body.' });
    }
    console.error(error);
    response.status(500).json({ error: 'Something went wrong on the server.' });
  });

  return app;
}

function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role, riderId: user.rider_id };
}
