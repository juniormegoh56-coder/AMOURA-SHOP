// Database layer for Amoura Beauty Express.
// Production (Render): uses PostgreSQL via DATABASE_URL.
// Local testing: set USE_PG_MEM=1 to use an in-memory Postgres emulator
// with the same SQL, so the code paths are identical.
const { Pool } = require('pg');

let pool;

if (process.env.USE_PG_MEM === '1') {
  // Local test mode: in-memory Postgres (pg-mem) exposing the pg Pool API.
  const { newDb } = require('pg-mem');
  const db = newDb();
  const pgMem = db.adapters.createPg();
  pool = new pgMem.Pool();
} else {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set. Set it to a PostgreSQL connection string, or run with USE_PG_MEM=1 for local testing.');
  }
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PG_SSL === 'false' ? false : { rejectUnauthorized: false },
    max: 10,
  });
  pool.on('error', (err) => console.error('pg pool error:', err.message));
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer','owner')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  price NUMERIC(12,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NGN',
  category TEXT NOT NULL DEFAULT 'Clothes',
  description TEXT NOT NULL DEFAULT '',
  sizes TEXT NOT NULL DEFAULT '',
  colours TEXT NOT NULL DEFAULT '',
  image_data TEXT NOT NULL DEFAULT '',
  sold_out BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  order_number TEXT NOT NULL UNIQUE,
  customer_id INTEGER REFERENCES users(id),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  delivery_address TEXT NOT NULL,
  items JSONB NOT NULL,
  total NUMERIC(12,2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'NGN',
  status TEXT NOT NULL DEFAULT 'new',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  whatsapp TEXT NOT NULL DEFAULT '2348162370372',
  currency TEXT NOT NULL DEFAULT 'NGN',
  tagline TEXT NOT NULL DEFAULT ''
);

INSERT INTO settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
`;

async function initDb() {
  await pool.query(SCHEMA);
}

function query(text, params) {
  return pool.query(text, params);
}

module.exports = { pool, query, initDb };
