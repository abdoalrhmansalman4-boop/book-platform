const express = require('express');
const path = require('path');
const fs = require('fs');
const db = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { uploadContentForm, PRIVATE_DIR } = require('../middleware/upload');

const router = express.Router();

function getCategories() {
  return db.prepare('SELECT * FROM categories ORDER BY name_en').all();
}

function ownsOrAdmin(req, article) {
  return req.user && (req.user.id === article.author_id || req.user.role === 'admin');
}

function normalizeUploads(req, res, next) {
  uploadContentForm(req, res, (err) => {
    if (err) req.uploadError = err.message;
    req.file = req.files && req.files.cover_image ? req.files.cover_image[0] : null;
    req.contentFile = req.files && req.files.content_file ? req.files.content_file[0] : null;
    next();
  });
}

router.get('/articles', (req, res) => {
  const { q, category, author } = req.query;
  let sql = `SELECT articles.*, users.name AS author_name, categories.name_en, categories.name_ar
             FROM articles
             JOIN users ON users.id = articles.author_id
             LEFT JOIN categories ON categories.id = articles.category_id
             WHERE articles.is_published = 1`;
  const params = [];

  if (q) {
    sql += ` AND (articles.title LIKE ? OR articles.excerpt LIKE ? OR users.name LIKE ?)`;
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (category) {
    sql += ` AND categories.slug = ?`;
    params.push(category);
  }
  if (author) {
    sql += ` AND articles.author_id = ?`;
    params.push(author);
  }
  sql += ` ORDER BY articles.created_at DESC`;

  const articles = db.prepare(sql).all(...params);
  res.render('articles/list', {
    title: res.locals.t('articles.title_plural'),
    articles,
    categories: getCategories(),
    query: req.query,
  });
});

router.get('/articles/mine', requireRole('author', 'admin'), (req, res) => {
  const articles = db
    .prepare(
      `SELECT articles.*, categories.name_en, categories.name_ar
       FROM articles LEFT JOIN categories ON categories.id = articles.category_id
       WHERE articles.author_id = ? ORDER BY articles.created_at DESC`
    )
    .all(req.user.id);
  res.render('articles/mine', { title: res.locals.t('articles.my_articles'), articles });
});

router.get('/articles/new', requireRole('author', 'admin'), (req, res) => {
  res.render('articles/form', {
    title: res.locals.t('articles.add_article'),
    article: {},
    categories: getCategories(),
    errors: [],
  });
});

router.post('/articles', requireRole('author', 'admin'), normalizeUploads, (req, res) => {
  const { title, excerpt, category_id, content_type, content_text } = req.body;
  const errors = [];
  if (req.uploadError) errors.push(res.locals.t('errors.invalid_file_type'));
  if (!title || !title.trim()) errors.push(res.locals.t('common.required') + ': ' + res.locals.t('articles.title_singular'));
  if (content_type === 'file' && !req.contentFile && !req.uploadError) errors.push(res.locals.t('articles.content_file_label'));
  if (content_type === 'text' && (!content_text || !content_text.trim())) errors.push(res.locals.t('articles.content'));

  if (errors.length > 0) {
    return res.status(400).render('articles/form', {
      title: res.locals.t('articles.add_article'),
      article: req.body,
      categories: getCategories(),
      errors,
    });
  }

  const cover = req.file ? `/uploads/covers/${req.file.filename}` : '';
  const result = db
    .prepare(
      `INSERT INTO articles (author_id, category_id, title, excerpt, cover_image, content_type, content_text, content_file, content_file_original_name, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      req.user.id,
      category_id || null,
      title.trim(),
      excerpt || '',
      cover,
      content_type === 'file' ? 'file' : 'text',
      content_type === 'text' ? content_text : '',
      req.contentFile ? req.contentFile.filename : '',
      req.contentFile ? req.contentFile.originalname : ''
    );

  res.redirect(`/articles/${result.lastInsertRowid}`);
});

router.get('/articles/:id', (req, res) => {
  const article = db
    .prepare(
      `SELECT articles.*, users.name AS author_name, users.bio AS author_bio, users.id AS author_id,
              categories.name_en, categories.name_ar
       FROM articles
       JOIN users ON users.id = articles.author_id
       LEFT JOIN categories ON categories.id = articles.category_id
       WHERE articles.id = ?`
    )
    .get(req.params.id);

  if (!article) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  if (!article.is_published && !ownsOrAdmin(req, article)) {
    return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  }

  res.render('articles/detail', {
    title: article.title,
    article,
    canManage: ownsOrAdmin(req, article),
  });
});

router.get('/articles/:id/edit', requireAuth, (req, res) => {
  const article = db.prepare('SELECT * FROM articles WHERE id = ?').get(req.params.id);
  if (!article) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  if (!ownsOrAdmin(req, article)) {
    return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
  }
  res.render('articles/form', {
    title: res.locals.t('articles.edit_article'),
    article,
    categories: getCategories(),
    errors: [],
  });
});

router.post('/articles/:id', requireAuth, normalizeUploads, (req, res) => {
  const article = db.prepare('SELECT * FROM articles WHERE id = ?').get(req.params.id);
  if (!article) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  if (!ownsOrAdmin(req, article)) {
    return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
  }

  const { title, excerpt, category_id, content_type, content_text } = req.body;
  const errors = [];
  if (req.uploadError) errors.push(res.locals.t('errors.invalid_file_type'));
  if (!title || !title.trim()) errors.push(res.locals.t('common.required') + ': ' + res.locals.t('articles.title_singular'));

  if (errors.length > 0) {
    return res.status(400).render('articles/form', {
      title: res.locals.t('articles.edit_article'),
      article: { ...article, ...req.body, id: article.id },
      categories: getCategories(),
      errors,
    });
  }

  const cover = req.file ? `/uploads/covers/${req.file.filename}` : article.cover_image;
  const contentFile = req.contentFile ? req.contentFile.filename : article.content_file;
  const contentFileOriginal = req.contentFile ? req.contentFile.originalname : article.content_file_original_name;

  db.prepare(
    `UPDATE articles SET category_id=?, title=?, excerpt=?, cover_image=?, content_type=?, content_text=?, content_file=?, content_file_original_name=?, updated_at=datetime('now')
     WHERE id = ?`
  ).run(
    category_id || null,
    title.trim(),
    excerpt || '',
    cover,
    content_type === 'file' ? 'file' : 'text',
    content_type === 'text' ? content_text : article.content_text,
    contentFile,
    contentFileOriginal,
    article.id
  );

  res.redirect(`/articles/${article.id}`);
});

router.post('/articles/:id/publish', requireAuth, (req, res) => {
  const article = db.prepare('SELECT * FROM articles WHERE id = ?').get(req.params.id);
  if (!article || !ownsOrAdmin(req, article)) return res.status(403).end();
  db.prepare('UPDATE articles SET is_published = ? WHERE id = ?').run(article.is_published ? 0 : 1, article.id);
  res.redirect(req.get('referer') || `/articles/${article.id}`);
});

router.post('/articles/:id/delete', requireAuth, (req, res) => {
  const article = db.prepare('SELECT * FROM articles WHERE id = ?').get(req.params.id);
  if (!article || !ownsOrAdmin(req, article)) return res.status(403).end();

  if (article.content_file) {
    const filePath = path.join(PRIVATE_DIR, article.content_file);
    fs.existsSync(filePath) && fs.unlinkSync(filePath);
  }
  db.prepare('DELETE FROM articles WHERE id = ?').run(article.id);
  res.redirect('/articles/mine');
});

// Articles are free to read; the file is still served through this
// permission-aware route so the private storage path is never exposed directly.
router.get('/articles/:id/file', (req, res) => {
  const article = db.prepare('SELECT * FROM articles WHERE id = ?').get(req.params.id);
  if (!article || !article.content_file) {
    return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  }
  if (!article.is_published && !ownsOrAdmin(req, article)) {
    return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
  }
  const filePath = path.join(PRIVATE_DIR, article.content_file);
  if (!fs.existsSync(filePath)) {
    return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  }
  res.download(filePath, article.content_file_original_name || article.content_file);
});

module.exports = router;
