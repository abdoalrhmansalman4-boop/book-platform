const express = require('express');
const db = require('../db/database');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('admin'));

router.get('/admin', (req, res) => {
  const stats = {
    users: db.prepare('SELECT COUNT(*) c FROM users').get().c,
    authors: db.prepare(`SELECT COUNT(*) c FROM users WHERE role = 'author'`).get().c,
    books: db.prepare('SELECT COUNT(*) c FROM books').get().c,
    articles: db.prepare('SELECT COUNT(*) c FROM articles').get().c,
    orders: db.prepare('SELECT COUNT(*) c FROM orders').get().c,
  };
  res.render('admin/dashboard', { title: res.locals.t('dashboard.admin_title'), stats });
});

router.get('/admin/users', (req, res) => {
  const users = db.prepare('SELECT id, name, email, role, status, created_at FROM users ORDER BY created_at DESC').all();
  res.render('admin/users', { title: res.locals.t('admin.users'), users });
});

router.post('/admin/users/:id/status', (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).end();
  if (target.id === req.user.id) return res.redirect('/admin/users');
  const newStatus = target.status === 'active' ? 'suspended' : 'active';
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(newStatus, target.id);
  res.redirect('/admin/users');
});

router.post('/admin/users/:id/role', (req, res) => {
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!target) return res.status(404).end();
  const { role } = req.body;
  if (!['admin', 'author', 'buyer'].includes(role)) return res.status(400).end();
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, target.id);
  res.redirect('/admin/users');
});

router.get('/admin/books', (req, res) => {
  const reportedOnly = req.query.reported === '1';
  let sql = `SELECT books.*, users.name AS author_name FROM books JOIN users ON users.id = books.author_id`;
  if (reportedOnly) sql += ' WHERE books.reported = 1';
  sql += ' ORDER BY books.created_at DESC';
  const books = db.prepare(sql).all();
  res.render('admin/books', { title: res.locals.t('admin.books'), books, reportedOnly });
});

router.get('/admin/articles', (req, res) => {
  const reportedOnly = req.query.reported === '1';
  let sql = `SELECT articles.*, users.name AS author_name FROM articles JOIN users ON users.id = articles.author_id`;
  if (reportedOnly) sql += ' WHERE articles.reported = 1';
  sql += ' ORDER BY articles.created_at DESC';
  const articles = db.prepare(sql).all();
  res.render('admin/articles', { title: res.locals.t('admin.articles'), articles, reportedOnly });
});

router.get('/admin/categories', (req, res) => {
  const categories = db.prepare('SELECT * FROM categories ORDER BY name_en').all();
  res.render('admin/categories', { title: res.locals.t('admin.categories'), categories, errors: [] });
});

router.post('/admin/categories', (req, res) => {
  const { name_en, name_ar, slug } = req.body;
  if (!name_en || !name_ar || !slug) {
    const categories = db.prepare('SELECT * FROM categories ORDER BY name_en').all();
    return res.status(400).render('admin/categories', {
      title: res.locals.t('admin.categories'),
      categories,
      errors: [res.locals.t('errors.validation_failed')],
    });
  }
  db.prepare('INSERT OR IGNORE INTO categories (slug, name_en, name_ar) VALUES (?, ?, ?)').run(
    slug.trim().toLowerCase().replace(/\s+/g, '-'),
    name_en.trim(),
    name_ar.trim()
  );
  res.redirect('/admin/categories');
});

router.post('/admin/categories/:id/delete', (req, res) => {
  db.prepare('UPDATE books SET category_id = NULL WHERE category_id = ?').run(req.params.id);
  db.prepare('UPDATE articles SET category_id = NULL WHERE category_id = ?').run(req.params.id);
  db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  res.redirect('/admin/categories');
});

router.get('/admin/orders', (req, res) => {
  const orders = db
    .prepare(
      `SELECT orders.*, books.title AS book_title, buyers.name AS buyer_name, authors.name AS author_name
       FROM orders
       JOIN books ON books.id = orders.book_id
       JOIN users buyers ON buyers.id = orders.buyer_id
       JOIN users authors ON authors.id = orders.author_id
       ORDER BY orders.created_at DESC`
    )
    .all();
  res.render('admin/orders', { title: res.locals.t('admin.orders'), orders });
});

router.get('/admin/settings', (req, res) => {
  const rows = db.prepare('SELECT * FROM settings').all();
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  res.render('admin/settings', { title: res.locals.t('admin.settings'), settings, saved: false });
});

router.post('/admin/settings', (req, res) => {
  const { site_name, site_tagline } = req.body;
  const upsert = db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  );
  upsert.run('site_name', site_name || '');
  upsert.run('site_tagline', site_tagline || '');
  const rows = db.prepare('SELECT * FROM settings').all();
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  res.render('admin/settings', { title: res.locals.t('admin.settings'), settings, saved: true });
});

module.exports = router;
