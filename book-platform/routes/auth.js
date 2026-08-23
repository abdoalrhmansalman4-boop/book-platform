const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db/database');
const { requireGuest } = require('../middleware/auth');

const router = express.Router();

router.get('/register', requireGuest, (req, res) => {
  res.render('register', { title: res.locals.t('auth.register_title'), errors: [], form: {} });
});

router.post('/register', requireGuest, async (req, res, next) => {
  try {
    const { name, email, password, confirm_password, as_author } = req.body;
    const errors = [];

    if (!name || !name.trim()) errors.push(res.locals.t('common.required') + ': ' + res.locals.t('auth.name'));
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push(res.locals.t('auth.email'));
    if (!password || password.length < 8) errors.push(res.locals.t('auth.password_too_short'));
    if (password !== confirm_password) errors.push(res.locals.t('auth.confirm_password'));

    if (errors.length === 0) {
      const existing = await db.get('SELECT id FROM users WHERE email = ?', [email.toLowerCase().trim()]);
      if (existing) errors.push(res.locals.t('auth.email_taken'));
    }

    if (errors.length > 0) {
      return res.status(400).render('register', {
        title: res.locals.t('auth.register_title'),
        errors,
        form: { name, email },
      });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const role = as_author ? 'author' : 'buyer';
    const result = await db.run('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)', [
      name.trim(),
      email.toLowerCase().trim(),
      passwordHash,
      role,
    ]);

    req.session.userId = Number(result.lastInsertRowid);
    res.redirect(role === 'author' ? '/dashboard/author' : '/');
  } catch (err) {
    next(err);
  }
});

router.get('/login', requireGuest, (req, res) => {
  res.render('login', { title: res.locals.t('auth.login_title'), errors: [], form: {} });
});

router.post('/login', requireGuest, async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await db.get('SELECT * FROM users WHERE email = ?', [(email || '').toLowerCase().trim()]);

    if (!user || !bcrypt.compareSync(password || '', user.password_hash) || user.status !== 'active') {
      return res.status(400).render('login', {
        title: res.locals.t('auth.login_title'),
        errors: [res.locals.t('auth.invalid_credentials')],
        form: { email },
      });
    }

    req.session.userId = Number(user.id);
    const returnTo = req.session.returnTo;
    delete req.session.returnTo;
    res.redirect(returnTo || '/');
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

module.exports = router;
