const express = require('express');
const db = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { uploadContentForm, mimeFor } = require('../middleware/upload');

const router = express.Router();

async function getCategories() {
  return db.all('SELECT * FROM categories ORDER BY name_en');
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

router.get('/articles', async (req, res, next) => {
  try {
    const { q, category, author } = req.query;
    let sql = `SELECT articles.id, articles.title, articles.excerpt, users.name AS author_name,
                      categories.name_en, categories.name_ar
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

    const articles = await db.all(sql, params);
    res.render('articles/list', {
      title: res.locals.t('articles.title_plural'),
      articles,
      categories: await getCategories(),
      query: req.query,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/articles/mine', requireRole('author', 'admin'), async (req, res, next) => {
  try {
    const articles = await db.all(
      `SELECT articles.id, articles.title, articles.is_published, articles.category_id,
              categories.name_en, categories.name_ar
       FROM articles LEFT JOIN categories ON categories.id = articles.category_id
       WHERE articles.author_id = ? ORDER BY articles.created_at DESC`,
      [req.user.id]
    );
    res.render('articles/mine', { title: res.locals.t('articles.my_articles'), articles });
  } catch (err) {
    next(err);
  }
});

router.get('/articles/new', requireRole('author', 'admin'), async (req, res, next) => {
  try {
    res.render('articles/form', {
      title: res.locals.t('articles.add_article'),
      article: {},
      categories: await getCategories(),
      errors: [],
    });
  } catch (err) {
    next(err);
  }
});

router.post('/articles', requireRole('author', 'admin'), normalizeUploads, async (req, res, next) => {
  try {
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
        categories: await getCategories(),
        errors,
      });
    }

    const result = await db.run(
      `INSERT INTO articles (author_id, category_id, title, excerpt, cover_data, cover_mimetype,
                              content_type, content_text, content_file_data, content_file_mimetype, content_file_original_name, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        req.user.id,
        category_id || null,
        title.trim(),
        excerpt || '',
        req.file ? req.file.buffer : null,
        req.file ? mimeFor(req.file.originalname) : '',
        content_type === 'file' ? 'file' : 'text',
        content_type === 'text' ? content_text : '',
        req.contentFile ? req.contentFile.buffer : null,
        req.contentFile ? mimeFor(req.contentFile.originalname) : '',
        req.contentFile ? req.contentFile.originalname : '',
      ]
    );

    res.redirect(`/articles/${result.lastInsertRowid}`);
  } catch (err) {
    next(err);
  }
});

router.get('/articles/:id', async (req, res, next) => {
  try {
    const article = await db.get(
      `SELECT articles.*, users.name AS author_name, users.bio AS author_bio,
              categories.name_en, categories.name_ar
       FROM articles
       JOIN users ON users.id = articles.author_id
       LEFT JOIN categories ON categories.id = articles.category_id
       WHERE articles.id = ?`,
      [req.params.id]
    );

    if (!article) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
    if (!article.is_published && !ownsOrAdmin(req, article)) {
      return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
    }

    delete article.cover_data;
    delete article.content_file_data;

    res.render('articles/detail', {
      title: article.title,
      article,
      canManage: ownsOrAdmin(req, article),
    });
  } catch (err) {
    next(err);
  }
});

router.get('/articles/:id/edit', requireAuth, async (req, res, next) => {
  try {
    const article = await db.get('SELECT * FROM articles WHERE id = ?', [req.params.id]);
    if (!article) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
    if (!ownsOrAdmin(req, article)) {
      return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
    }
    delete article.cover_data;
    delete article.content_file_data;
    res.render('articles/form', {
      title: res.locals.t('articles.edit_article'),
      article,
      categories: await getCategories(),
      errors: [],
    });
  } catch (err) {
    next(err);
  }
});

router.post('/articles/:id', requireAuth, normalizeUploads, async (req, res, next) => {
  try {
    const article = await db.get('SELECT * FROM articles WHERE id = ?', [req.params.id]);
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
        categories: await getCategories(),
        errors,
      });
    }

    await db.run(
      `UPDATE articles SET category_id=?, title=?, excerpt=?,
              cover_data = COALESCE(?, cover_data), cover_mimetype = COALESCE(NULLIF(?, ''), cover_mimetype),
              content_type=?, content_text=?,
              content_file_data = COALESCE(?, content_file_data),
              content_file_mimetype = COALESCE(NULLIF(?, ''), content_file_mimetype),
              content_file_original_name = COALESCE(NULLIF(?, ''), content_file_original_name),
              updated_at=datetime('now')
       WHERE id = ?`,
      [
        category_id || null,
        title.trim(),
        excerpt || '',
        req.file ? req.file.buffer : null,
        req.file ? mimeFor(req.file.originalname) : '',
        content_type === 'file' ? 'file' : 'text',
        content_type === 'text' ? content_text : article.content_text,
        req.contentFile ? req.contentFile.buffer : null,
        req.contentFile ? mimeFor(req.contentFile.originalname) : '',
        req.contentFile ? req.contentFile.originalname : '',
        article.id,
      ]
    );

    res.redirect(`/articles/${article.id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/articles/:id/publish', requireAuth, async (req, res, next) => {
  try {
    const article = await db.get('SELECT id, author_id, is_published FROM articles WHERE id = ?', [req.params.id]);
    if (!article || !ownsOrAdmin(req, article)) return res.status(403).end();
    await db.run('UPDATE articles SET is_published = ? WHERE id = ?', [article.is_published ? 0 : 1, article.id]);
    res.redirect(req.get('referer') || `/articles/${article.id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/articles/:id/delete', requireAuth, async (req, res, next) => {
  try {
    const article = await db.get('SELECT id, author_id FROM articles WHERE id = ?', [req.params.id]);
    if (!article || !ownsOrAdmin(req, article)) return res.status(403).end();
    await db.run('DELETE FROM articles WHERE id = ?', [article.id]);
    res.redirect('/articles/mine');
  } catch (err) {
    next(err);
  }
});

router.get('/articles/:id/cover', async (req, res, next) => {
  try {
    const article = await db.get('SELECT cover_data, cover_mimetype FROM articles WHERE id = ?', [req.params.id]);
    if (!article || !article.cover_data) return res.status(404).end();
    res.set('Content-Type', article.cover_mimetype || 'application/octet-stream');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(Buffer.from(article.cover_data));
  } catch (err) {
    next(err);
  }
});

// Articles are free to read; the file is still served through this
// permission-aware route so nothing is exposed directly.
router.get('/articles/:id/file', async (req, res, next) => {
  try {
    const article = await db.get(
      'SELECT id, author_id, is_published, content_file_data, content_file_mimetype, content_file_original_name FROM articles WHERE id = ?',
      [req.params.id]
    );
    if (!article || !article.content_file_data) {
      return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
    }
    if (!article.is_published && !ownsOrAdmin(req, article)) {
      return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
    }
    res.set('Content-Type', article.content_file_mimetype || 'application/octet-stream');
    res.set('Content-Disposition', `attachment; filename="${article.content_file_original_name || 'article'}"`);
    res.send(Buffer.from(article.content_file_data));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
