const express = require('express');
const db = require('../db/database');

const router = express.Router();

router.get('/', (req, res) => {
  const featuredBooks = db
    .prepare(
      `SELECT books.*, users.name AS author_name, categories.name_en, categories.name_ar
       FROM books
       JOIN users ON users.id = books.author_id
       LEFT JOIN categories ON categories.id = books.category_id
       WHERE books.is_published = 1
       ORDER BY books.created_at DESC LIMIT 6`
    )
    .all();

  const latestArticles = db
    .prepare(
      `SELECT articles.*, users.name AS author_name
       FROM articles
       JOIN users ON users.id = articles.author_id
       WHERE articles.is_published = 1
       ORDER BY articles.created_at DESC LIMIT 4`
    )
    .all();

  const categories = db.prepare('SELECT * FROM categories ORDER BY name_en').all();

  res.render('home', {
    title: res.locals.t('site.name'),
    featuredBooks,
    latestArticles,
    categories,
  });
});

router.get('/lang/:code', (req, res) => {
  const { SUPPORTED } = require('../middleware/i18n');
  const code = SUPPORTED.includes(req.params.code) ? req.params.code : 'en';
  res.cookie('lang', code, { maxAge: 1000 * 60 * 60 * 24 * 365, httpOnly: false });

  if (req.user) {
    db.prepare('UPDATE users SET language_pref = ? WHERE id = ?').run(code, req.user.id);
  }

  const back = req.get('referer') || '/';
  res.redirect(back);
});

module.exports = router;
