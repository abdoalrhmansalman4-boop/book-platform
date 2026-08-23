const express = require('express');
const db = require('../db/database');

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const featuredBooks = await db.all(
      `SELECT books.id, books.title, books.price, books.cover_mimetype, users.name AS author_name
       FROM books
       JOIN users ON users.id = books.author_id
       WHERE books.is_published = 1
       ORDER BY books.created_at DESC LIMIT 6`
    );

    const latestArticles = await db.all(
      `SELECT articles.id, articles.title, articles.excerpt, users.name AS author_name
       FROM articles
       JOIN users ON users.id = articles.author_id
       WHERE articles.is_published = 1
       ORDER BY articles.created_at DESC LIMIT 4`
    );

    const categories = await db.all('SELECT * FROM categories ORDER BY name_en');

    res.render('home', {
      title: res.locals.t('site.name'),
      featuredBooks,
      latestArticles,
      categories,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/lang/:code', async (req, res, next) => {
  try {
    const { SUPPORTED } = require('../middleware/i18n');
    const code = SUPPORTED.includes(req.params.code) ? req.params.code : 'en';
    res.cookie('lang', code, { maxAge: 1000 * 60 * 60 * 24 * 365, httpOnly: false });

    if (req.user) {
      await db.run('UPDATE users SET language_pref = ? WHERE id = ?', [code, req.user.id]);
    }

    const back = req.get('referer') || '/';
    res.redirect(back);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
