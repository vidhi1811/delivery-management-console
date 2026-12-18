
import pg from 'pg';
import { createApp } from './app.js';
import { moveRiders } from './movement.js';

const { DATABASE_URL, JWT_SECRET, PORT = '3000' } = process.env;

if (!DATABASE_URL || !JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error(
    'Set DATABASE_URL and a JWT_SECRET of at least 32 characters in .env.'
  );
}

const db = new pg.Pool({ connectionString: DATABASE_URL });

db.on('error', (error) => {
  console.error('Idle database connection error', error);
});

// Automatically cancel orders not accepted within 2 minutes.
async function cancelExpiredOrders() {
  try {
    const { rows } = await db.query(`
      UPDATE orders
      SET status = 'cancelled',
          updated_at = NOW()
      WHERE status = 'placed'
        AND created_at <= NOW() - INTERVAL '2 minutes'
      RETURNING id
    `);

    if (rows.length > 0) {
      console.log(
        'Automatically cancelled expired orders:',
        rows.map((order) => order.id).join(', ')
      );
    }
  } catch (error) {
    console.error('Automatic order cancellation failed:', error);
  }
}

let cancellationRunning = false;

async function runCancellationCheck() {
  if (cancellationRunning) return;

  cancellationRunning = true;

  try {
    await cancelExpiredOrders();
  } finally {
    cancellationRunning = false;
  }
}

const cancellationTimer = setInterval(runCancellationCheck, 1000);
cancellationTimer.unref();

runCancellationCheck();

// Move riders and update their active orders every second.
let movementRunning = false;

async function runMovementCheck() {
  if (movementRunning) return;

  movementRunning = true;

  try {
    await moveRiders(db);
  } catch (error) {
    console.error('Rider movement failed:', error);
  } finally {
    movementRunning = false;
  }
}

const movementTimer = setInterval(runMovementCheck, 1000);
movementTimer.unref();

runMovementCheck();

// Start API server.
const server = createApp({
  db,
  jwtSecret: JWT_SECRET
}).listen(Number(PORT), '0.0.0.0', () => {
  console.log(`Delivery API listening on port ${PORT}.`);
});

// Graceful shutdown.
async function shutdown() {
  clearInterval(cancellationTimer);
  clearInterval(movementTimer);

  server.close(async () => {
    await db.end();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
