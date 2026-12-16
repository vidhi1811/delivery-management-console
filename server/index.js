import pg from 'pg';
import { createApp } from './app.js';

const { DATABASE_URL, JWT_SECRET, PORT = '3000' } = process.env;
if (!DATABASE_URL || !JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error('Set DATABASE_URL and a JWT_SECRET of at least 32 characters in .env.');
}

const db = new pg.Pool({ connectionString: DATABASE_URL });
db.on('error', (error) => console.error('Idle database connection error', error));
createApp({ db, jwtSecret: JWT_SECRET }).listen(Number(PORT), () => {
  console.log(`Delivery API listening on port ${PORT}.`);
});
