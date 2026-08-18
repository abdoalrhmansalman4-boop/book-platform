require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../db/database');

const name = process.env.ADMIN_NAME || 'Site Admin';
const email = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
const password = process.env.ADMIN_PASSWORD || '';

if (!email || !password) {
  console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD in .env before running this script.');
  process.exit(1);
}

const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);

if (existing) {
  db.prepare(`UPDATE users SET role = 'admin', status = 'active' WHERE id = ?`).run(existing.id);
  console.log(`Existing user ${email} promoted to admin.`);
} else {
  const passwordHash = bcrypt.hashSync(password, 10);
  db.prepare(`INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')`).run(
    name,
    email,
    passwordHash
  );
  console.log(`Admin account created: ${email}`);
}
