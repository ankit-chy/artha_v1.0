import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const databasePath = process.env.ARTHA_DB_PATH
  ? resolve(process.env.ARTHA_DB_PATH)
  : resolve(process.cwd(), 'data', 'artha.db')

console.log(`[db] Initializing SQLite at ${databasePath}`)

mkdirSync(dirname(databasePath), { recursive: true })

const db = new Database(databasePath)

db.pragma('journal_mode = WAL')
db.pragma('foreign_keys = ON')

db.exec(`
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    type TEXT NOT NULL CHECK (type IN ('income', 'expense')),
    merchant TEXT NOT NULL,
    amount REAL NOT NULL CHECK (amount > 0),
    category TEXT NOT NULL,
    account TEXT NOT NULL DEFAULT 'Unassigned',
    payment_method TEXT NOT NULL DEFAULT 'Unassigned',
    category2 TEXT NOT NULL DEFAULT 'Unassigned',
    comments TEXT NOT NULL DEFAULT '',
    date TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS budgets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    monthly_limit REAL NOT NULL CHECK (monthly_limit > 0),
    month TEXT NOT NULL CHECK (month GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]'),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (category, month)
  );

  CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    target_amount REAL NOT NULL CHECK (target_amount > 0),
    current_amount REAL NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
    target_date TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`)

const transactionColumns = db.prepare('PRAGMA table_info(transactions)').all() as Array<{ name: string }>
if (!transactionColumns.some((column) => column.name === 'account')) {
  db.exec("ALTER TABLE transactions ADD COLUMN account TEXT NOT NULL DEFAULT 'Unassigned'")
}
if (!transactionColumns.some((column) => column.name === 'payment_method')) {
  db.exec("ALTER TABLE transactions ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'Unassigned'")
}
if (!transactionColumns.some((column) => column.name === 'category2')) {
  db.exec("ALTER TABLE transactions ADD COLUMN category2 TEXT NOT NULL DEFAULT 'Unassigned'")
}
if (!transactionColumns.some((column) => column.name === 'comments')) {
  db.exec("ALTER TABLE transactions ADD COLUMN comments TEXT NOT NULL DEFAULT ''")
}

console.log('[db] SQLite initialization complete')

export default db
