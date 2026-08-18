const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { uploadAvatar } = require('../middleware/upload');

const router = express.Router();

router.get('/profile', requireAuth, (req, res) => {
  res.render('profile', { title: res.locals.t('profile.title'), user: req.user, errors: [], saved: false });
});

router.post('/profile', requireAuth, uploadAvatar.single('avatar'), (req, res) => {
  const { name, bio, contact_whatsapp, contact_phone, contact_email, contact_other } = req.body;
  const errors = [];
  if (!name || !name.trim()) errors.push(res.locals.t('common.required') + ': ' + res.locals.t('auth.name'));

  if (errors.length > 0) {
    return res.status(400).render('profile', { title: res.locals.t('profile.title'), user: { ...req.user, ...req.body }, errors, saved: false });
  }

  const avatar = req.file ? `/uploads/avatars/${req.file.filename}` : req.user.avatar;
  db.prepare(
    `UPDATE users SET name=?, bio=?, avatar=?, contact_whatsapp=?, contact_phone=?, contact_email=?, contact_other=? WHERE id=?`
  ).run(name.trim(), bio || '', avatar, contact_whatsapp || '', contact_phone || '', contact_email || '', contact_other || '', req.user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.render('profile', { title: res.locals.t('profile.title'), user: updated, errors: [], saved: true });
});

router.post('/profile/password', requireAuth, (req, res) => {
  const { current_password, new_password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const errors = [];

  if (!bcrypt.compareSync(current_password || '', user.password_hash)) {
    errors.push(res.locals.t('auth.invalid_credentials'));
  }
  if (!new_password || new_password.length < 8) {
    errors.push(res.locals.t('auth.password_too_short'));
  }

  if (errors.length > 0) {
    return res.status(400).render('profile', { title: res.locals.t('profile.title'), user, errors, saved: false });
  }

  const hash = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, req.user.id);
  res.render('profile', { title: res.locals.t('profile.title'), user, errors: [], saved: true });
});

// Public author profile page
router.get('/authors/:id', (req, res) => {
  const author = db.prepare(`SELECT id, name, bio, avatar, created_at FROM users WHERE id = ? AND role = 'author'`).get(req.params.id);
  if (!author) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });

  const books = db
    .prepare(`SELECT * FROM books WHERE author_id = ? AND is_published = 1 ORDER BY created_at DESC`)
    .all(author.id);
  const articles = db
    .prepare(`SELECT * FROM articles WHERE author_id = ? AND is_published = 1 ORDER BY created_at DESC`)
    .all(author.id);

  res.render('author-profile', { title: author.name, author, books, articles });
});

router.get('/dashboard/author', requireAuth, (req, res) => {
  if (req.user.role !== 'author' && req.user.role !== 'admin') return res.redirect('/');

  const bookCount = db.prepare('SELECT COUNT(*) c FROM books WHERE author_id = ?').get(req.user.id).c;
  const articleCount = db.prepare('SELECT COUNT(*) c FROM articles WHERE author_id = ?').get(req.user.id).c;
  const orderCount = db.prepare('SELECT COUNT(*) c FROM orders WHERE author_id = ?').get(req.user.id).c;
  const pendingOrders = db.prepare(`SELECT COUNT(*) c FROM orders WHERE author_id = ? AND payment_status = 'pending'`).get(req.user.id).c;

  res.render('dashboard/author', {
    title: res.locals.t('dashboard.author_title'),
    stats: { bookCount, articleCount, orderCount, pendingOrders },
  });
});

module.exports = router;
