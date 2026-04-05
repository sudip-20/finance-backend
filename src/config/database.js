const Database = require("better-sqlite3");
const path = require("path");
const bcrypt = require("bcryptjs");

const DB_PATH = path.join(__dirname, "../../finance.db");

let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    initSchema();
  }
  return db;
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT    NOT NULL,
      email       TEXT    UNIQUE NOT NULL,
      password_hash TEXT  NOT NULL,
      role        TEXT    NOT NULL CHECK(role IN ('viewer','analyst','admin')) DEFAULT 'viewer',
      status      TEXT    NOT NULL CHECK(status IN ('active','inactive'))      DEFAULT 'active',
      created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS financial_records (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      created_by  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      amount      REAL    NOT NULL CHECK(amount > 0),
      type        TEXT    NOT NULL CHECK(type IN ('income','expense')),
      category    TEXT    NOT NULL,
      date        TEXT    NOT NULL,
      notes       TEXT,
      deleted_at  TEXT    DEFAULT NULL,
      created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
      updated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_records_type     ON financial_records(type);
    CREATE INDEX IF NOT EXISTS idx_records_category ON financial_records(category);
    CREATE INDEX IF NOT EXISTS idx_records_date     ON financial_records(date);
    CREATE INDEX IF NOT EXISTS idx_records_deleted  ON financial_records(deleted_at);
  `);

  // Seed default admin on first run
  const exists = db
    .prepare("SELECT id FROM users WHERE email = 'admin@finance.local'")
    .get();
  if (!exists) {
    const hash = bcrypt.hashSync("Admin@1234", 10);
    db.prepare(
      "INSERT INTO users (name, email, password_hash, role, status) VALUES (?,?,?,'admin','active')"
    ).run("Admin", "admin@finance.local", hash);
    console.log(
      "Default admin seeded → email: admin@finance.local  password: Admin@1234"
    );
  }
}

module.exports = { getDb };
