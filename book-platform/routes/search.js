const express = require('express');
const db = require('../db/database');

const router = express.Router();

router.get('/search', (req, res) => {
  const q = (req.query.q || '').trim();
  let books = [];
  let articles = [];

  if (q) {
    const like = `%${q}%`;
    books = db
      .prepare(
        `SELECT books.*, users.name AS author_name
         FROM books JOIN users ON users.id = books.author_id
         WHERE books.is_published = 1 AND (books.title LIKE ? OR users.name LIKE ? OR books.description LIKE ?)
         ORDER BY books.created_at DESC LIMIT 30`
      )
      .all(like, like, like);

    articles = db
      .prepare(
        `SELECT articles.*, users.name AS author_name
         FROM articles JOIN users ON users.id = articles.author_id
         WHERE articles.is_published = 1 AND (articles.title LIKE ? OR users.name LIKE ? OR articles.excerpt LIKE ?)
         ORDER BY articles.created_at DESC LIMIT 30`
      )
      .all(like, like, like);
  }

  res.render('search', {
    title: res.locals.t('nav.search'),
    q,
    books,
    articles,
  });
});

module.exports = router;
