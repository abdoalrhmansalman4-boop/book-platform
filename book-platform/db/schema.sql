-- Users: admins, authors/publishers, and buyers all live in one table with a role.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin', 'author', 'buyer')) DEFAULT 'buyer',
  bio TEXT DEFAULT '',
  avatar TEXT DEFAULT '',
  contact_whatsapp TEXT DEFAULT '',
  contact_phone TEXT DEFAULT '',
  contact_email TEXT DEFAULT '',
  contact_other TEXT DEFAULT '',
  language_pref TEXT DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('active', 'suspended')) DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS books (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  price REAL NOT NULL DEFAULT 0,
  cover_image TEXT DEFAULT '',
  content_type TEXT NOT NULL CHECK(content_type IN ('text', 'file')) DEFAULT 'text',
  content_text TEXT DEFAULT '',
  content_file TEXT DEFAULT '',
  content_file_original_name TEXT DEFAULT '',
  is_published INTEGER NOT NULL DEFAULT 0,
  reported INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS articles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  excerpt TEXT DEFAULT '',
  cover_image TEXT DEFAULT '',
  content_type TEXT NOT NULL CHECK(content_type IN ('text', 'file')) DEFAULT 'text',
  content_text TEXT DEFAULT '',
  content_file TEXT DEFAULT '',
  content_file_original_name TEXT DEFAULT '',
  is_published INTEGER NOT NULL DEFAULT 0,
  reported INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  price REAL NOT NULL,
  purchase_method TEXT NOT NULL CHECK(purchase_method IN ('contact', 'online')) DEFAULT 'contact',
  payment_status TEXT NOT NULL CHECK(payment_status IN ('pending', 'paid', 'cancelled', 'failed')) DEFAULT 'pending',
  order_status TEXT NOT NULL CHECK(order_status IN ('pending', 'confirmed', 'cancelled')) DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Kept separate from orders so a real payment provider can be plugged in later
-- (see services/payment.js) without reshaping the orders table.
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  provider TEXT DEFAULT '',
  provider_reference TEXT DEFAULT '',
  amount REAL NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('pending', 'succeeded', 'failed')) DEFAULT 'pending',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_books_author ON books(author_id);
CREATE INDEX IF NOT EXISTS idx_books_category ON books(category_id);
CREATE INDEX IF NOT EXISTS idx_books_published ON books(is_published);
CREATE INDEX IF NOT EXISTS idx_articles_author ON articles(author_id);
CREATE INDEX IF NOT EXISTS idx_articles_category ON articles(category_id);
CREATE INDEX IF NOT EXISTS idx_articles_published ON articles(is_published);
CREATE INDEX IF NOT EXISTS idx_orders_buyer ON orders(buyer_id);
CREATE INDEX IF NOT EXISTS idx_orders_author ON orders(author_id);
CREATE INDEX IF NOT EXISTS idx_orders_book ON orders(book_id);
