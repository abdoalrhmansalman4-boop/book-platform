const express = require('express');
const db = require('../db/database');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('admin'));

router.get('/admin', async (req, res, next) => {
  try {
    const stats = {
      users: (await db.get('SELECT COUNT(*) c FROM users')).c,
      authors: (await db.get(`SELECT COUNT(*) c FROM users WHERE role = 'author'`)).c,
      books: (await db.get('SELECT COUNT(*) c FROM books')).c,
      articles: (await db.get('SELECT COUNT(*) c FROM articles')).c,
      orders: (await db.get('SELECT COUNT(*) c FROM orders')).c,
    };
    res.render('admin/dashboard', { title: res.locals.t('dashboard.admin_title'), stats });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/users', async (req, res, next) => {
  try {
    const users = await db.all('SELECT id, name, email, role, status, created_at FROM users ORDER BY created_at DESC');
    res.render('admin/users', { title: res.locals.t('admin.users'), users });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/users/:id/status', async (req, res, next) => {
  try {
    const target = await db.get('SELECT id, status FROM users WHERE id = ?', [req.params.id]);
    if (!target) return res.status(404).end();
    if (target.id === req.user.id) return res.redirect('/admin/users');
    const newStatus = target.status === 'active' ? 'suspended' : 'active';
    await db.run('UPDATE users SET status = ? WHERE id = ?', [newStatus, target.id]);
    res.redirect('/admin/users');
  } catch (err) {
    next(err);
  }
});

router.post('/admin/users/:id/role', async (req, res, next) => {
  try {
    const target = await db.get('SELECT id FROM users WHERE id = ?', [req.params.id]);
    if (!target) return res.status(404).end();
    const { role } = req.body;
    if (!['admin', 'author', 'buyer'].includes(role)) return res.status(400).end();
    await db.run('UPDATE users SET role = ? WHERE id = ?', [role, target.id]);
    res.redirect('/admin/users');
  } catch (err) {
    next(err);
  }
});

router.get('/admin/books', async (req, res, next) => {
  try {
    const reportedOnly = req.query.reported === '1';
    let sql = `SELECT books.id, books.title, books.price, books.is_published, users.name AS author_name
               FROM books JOIN users ON users.id = books.author_id`;
    if (reportedOnly) sql += ' WHERE books.reported = 1';
    sql += ' ORDER BY books.created_at DESC';
    const books = await db.all(sql);
    res.render('admin/books', { title: res.locals.t('admin.books'), books, reportedOnly });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/articles', async (req, res, next) => {
  try {
    const reportedOnly = req.query.reported === '1';
    let sql = `SELECT articles.id, articles.title, articles.is_published, users.name AS author_name
               FROM articles JOIN users ON users.id = articles.author_id`;
    if (reportedOnly) sql += ' WHERE articles.reported = 1';
    sql += ' ORDER BY articles.created_at DESC';
    const articles = await db.all(sql);
    res.render('admin/articles', { title: res.locals.t('admin.articles'), articles, reportedOnly });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/categories', async (req, res, next) => {
  try {
    const categories = await db.all('SELECT * FROM categories ORDER BY name_en');
    res.render('admin/categories', { title: res.locals.t('admin.categories'), categories, errors: [] });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/categories', async (req, res, next) => {
  try {
    const { name_en, name_ar, slug } = req.body;
    if (!name_en || !name_ar || !slug) {
      const categories = await db.all('SELECT * FROM categories ORDER BY name_en');
      return res.status(400).render('admin/categories', {
        title: res.locals.t('admin.categories'),
        categories,
        errors: [res.locals.t('errors.validation_failed')],
      });
    }
    await db.run('INSERT OR IGNORE INTO categories (slug, name_en, name_ar) VALUES (?, ?, ?)', [
      slug.trim().toLowerCase().replace(/\s+/g, '-'),
      name_en.trim(),
      name_ar.trim(),
    ]);
    res.redirect('/admin/categories');
  } catch (err) {
    next(err);
  }
});

router.post('/admin/categories/:id/delete', async (req, res, next) => {
  try {
    await db.run('UPDATE books SET category_id = NULL WHERE category_id = ?', [req.params.id]);
    await db.run('UPDATE articles SET category_id = NULL WHERE category_id = ?', [req.params.id]);
    await db.run('DELETE FROM categories WHERE id = ?', [req.params.id]);
    res.redirect('/admin/categories');
  } catch (err) {
    next(err);
  }
});

router.get('/admin/orders', async (req, res, next) => {
  try {
    const orders = await db.all(
      `SELECT orders.*, books.title AS book_title, buyers.name AS buyer_name, authors.name AS author_name
       FROM orders
       JOIN books ON books.id = orders.book_id
       JOIN users buyers ON buyers.id = orders.buyer_id
       JOIN users authors ON authors.id = orders.author_id
       ORDER BY orders.created_at DESC`
    );
    res.render('admin/orders', { title: res.locals.t('admin.orders'), orders });
  } catch (err) {
    next(err);
  }
});

router.get('/admin/settings', async (req, res, next) => {
  try {
    const rows = await db.all('SELECT * FROM settings');
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    res.render('admin/settings', { title: res.locals.t('admin.settings'), settings, saved: false });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/settings', async (req, res, next) => {
  try {
    const { site_name, site_tagline } = req.body;
    await db.run(
      `INSERT INTO settings (key, value) VALUES ('site_name', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [site_name || '']
    );
    await db.run(
      `INSERT INTO settings (key, value) VALUES ('site_tagline', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [site_tagline || '']
    );
    const rows = await db.all('SELECT * FROM settings');
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    res.render('admin/settings', { title: res.locals.t('admin.settings'), settings, saved: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
