import pg from 'pg';
import bcrypt from 'bcryptjs';

export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export async function initDb() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id serial PRIMARY KEY, email text UNIQUE NOT NULL, password_hash text NOT NULL,
      name text NOT NULL, role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan','admin')));
    CREATE TABLE IF NOT EXISTS balls (
      match_id text NOT NULL, seq int NOT NULL, game_no int NOT NULL, data jsonb NOT NULL,
      PRIMARY KEY (match_id, seq));
    CREATE INDEX IF NOT EXISTS balls_game ON balls (match_id, game_no);
    CREATE TABLE IF NOT EXISTS predictions (
      match_id text NOT NULL, game_no int NOT NULL, innings int NOT NULL, over int NOT NULL,
      user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE, bucket text NOT NULL, points int,
      PRIMARY KEY (match_id, game_no, innings, over, user_id));
    CREATE TABLE IF NOT EXISTS summaries (
      match_id text NOT NULL, game_no int NOT NULL, innings int NOT NULL, data jsonb NOT NULL,
      PRIMARY KEY (match_id, game_no, innings));
    CREATE TABLE IF NOT EXISTS chat (
      id serial PRIMARY KEY, match_id text NOT NULL,
      user_id int NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      text text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
  `);
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    await db.query(
      `INSERT INTO users (email,password_hash,name,role) VALUES ($1,$2,'Admin','admin')
       ON CONFLICT (email) DO NOTHING`,
      [ADMIN_EMAIL.toLowerCase(), await bcrypt.hash(ADMIN_PASSWORD, 10)]);
  }
}
