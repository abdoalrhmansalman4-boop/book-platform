const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { uploadAvatar, mimeFor } = require('../middleware/upload');

const router = express.Router();

router.get('/profile', requireAuth, (req, res) => {
  res.render('profile', { title: res.locals.t('profile.title'), user: req.user, errors: [], saved: false });
});

router.post('/profile', requireAuth, uploadAvatar.single('avatar'), async (req, res, next) => {
  try {
    const { name, bio, contact_whatsapp, contact_phone, contact_email, contact_other } = req.body;
    const errors = [];
    if (req.uploadError) errors.push(res.locals.t('errors.invalid_file_type'));
    if (!name || !name.trim()) errors.push(res.locals.t('common.required') + ': ' + res.locals.t('auth.name'));

    if (errors.length > 0) {
      return res.status(400).render('profile', { title: res.locals.t('profile.title'), user: { ...req.user, ...req.body }, errors, saved: false });
    }

    await db.run(
      `UPDATE users SET name=?, bio=?, avatar_data = COALESCE(?, avatar_data), avatar_mimetype = COALESCE(NULLIF(?, ''), avatar_mimetype),
              contact_whatsapp=?, contact_phone=?, contact_email=?, contact_other=? WHERE id=?`,
      [
        name.trim(),
        bio || '',
        req.file ? req.file.buffer : null,
        req.file ? mimeFor(req.file.originalname) : '',
        contact_whatsapp || '',
        contact_phone || '',
        contact_email || '',
        contact_other || '',
        req.user.id,
      ]
    );

    const updated = await db.get(
      'SELECT id, name, email, role, bio, avatar_mimetype, contact_whatsapp, contact_phone, contact_email, contact_other, status FROM users WHERE id = ?',
      [req.user.id]
    );
    res.render('profile', { title: res.locals.t('profile.title'), user: updated, errors: [], saved: true });
  } catch (err) {
    next(err);
  }
});

router.post('/profile/password', requireAuth, async (req, res, next) => {
  try {
    const { current_password, new_password } = req.body;
    const user = await db.get('SELECT * FROM users WHERE id = ?', [req.user.id]);
    const errors = [];

    if (!bcrypt.compareSync(current_password || '', user.password_hash)) {
      errors.push(res.locals.t('auth.invalid_credentials'));
    }
    if (!new_password || new_password.length < 8) {
      errors.push(res.locals.t('auth.password_too_short'));
    }

    if (errors.length > 0) {
      return res.status(400).render('profile', { title: res.locals.t('profile.title'), user: req.user, errors, saved: false });
    }

    const hash = bcrypt.hashSync(new_password, 10);
    await db.run('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.user.id]);
    res.render('profile', { title: res.locals.t('profile.title'), user: req.user, errors: [], saved: true });
  } catch (err) {
    next(err);
  }
});

router.get('/users/:id/avatar', async (req, res, next) => {
  try {
    const user = await db.get('SELECT avatar_data, avatar_mimetype FROM users WHERE id = ?', [req.params.id]);
    if (!user || !user.avatar_data) return res.status(404).end();
    res.set('Content-Type', user.avatar_mimetype || 'application/octet-stream');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(Buffer.from(user.avatar_data));
  } catch (err) {
    next(err);
  }
});

router.get('/authors/:id', async (req, res, next) => {
  try {
    const author = await db.get(
      `SELECT id, name, bio, avatar_mimetype, created_at FROM users WHERE id = ? AND role = 'author'`,
      [req.params.id]
    );
    if (!author) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });

    const books = await db.all(`SELECT id, title, price, cover_mimetype FROM books WHERE author_id = ? AND is_published = 1 ORDER BY created_at DESC`, [
      author.id,
    ]);
    const articles = await db.all(`SELECT id, title, excerpt FROM articles WHERE author_id = ? AND is_published = 1 ORDER BY created_at DESC`, [
      author.id,
    ]);

    res.render('author-profile', { title: author.name, author, books, articles });
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard/author', requireAuth, async (req, res, next) => {
  try {
    if (req.user.role !== 'author' && req.user.role !== 'admin') return res.redirect('/');

    const bookCount = (await db.get('SELECT COUNT(*) c FROM books WHERE author_id = ?', [req.user.id])).c;
    const articleCount = (await db.get('SELECT COUNT(*) c FROM articles WHERE author_id = ?', [req.user.id])).c;
    const orderCount = (await db.get('SELECT COUNT(*) c FROM orders WHERE author_id = ?', [req.user.id])).c;
    const pendingOrders = (
      await db.get(`SELECT COUNT(*) c FROM orders WHERE author_id = ? AND payment_status = 'pending'`, [req.user.id])
    ).c;

    res.render('dashboard/author', {
      title: res.locals.t('dashboard.author_title'),
      stats: { bookCount, articleCount, orderCount, pendingOrders },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
