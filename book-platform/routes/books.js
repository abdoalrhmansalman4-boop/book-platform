const express = require('express');
const db = require('../db/database');
const { requireAuth, requireRole } = require('../middleware/auth');
const { uploadContentForm, mimeFor } = require('../middleware/upload');

const router = express.Router();

async function getCategories() {
  return db.all('SELECT * FROM categories ORDER BY name_en');
}

function ownsOrAdmin(req, book) {
  return req.user && (req.user.id === book.author_id || req.user.role === 'admin');
}

function normalizeUploads(req, res, next) {
  uploadContentForm(req, res, (err) => {
    if (err) req.uploadError = err.message;
    req.file = req.files && req.files.cover_image ? req.files.cover_image[0] : null;
    req.contentFile = req.files && req.files.content_file ? req.files.content_file[0] : null;
    next();
  });
}

router.get('/books', async (req, res, next) => {
  try {
    const { q, category, author } = req.query;
    let sql = `SELECT books.id, books.title, books.price, books.cover_mimetype, users.name AS author_name,
                      categories.name_en, categories.name_ar
               FROM books
               JOIN users ON users.id = books.author_id
               LEFT JOIN categories ON categories.id = books.category_id
               WHERE books.is_published = 1`;
    const params = [];

    if (q) {
      sql += ` AND (books.title LIKE ? OR books.description LIKE ? OR users.name LIKE ?)`;
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    if (category) {
      sql += ` AND categories.slug = ?`;
      params.push(category);
    }
    if (author) {
      sql += ` AND books.author_id = ?`;
      params.push(author);
    }
    sql += ` ORDER BY books.created_at DESC`;

    const books = await db.all(sql, params);
    res.render('books/list', {
      title: res.locals.t('books.title_plural'),
      books,
      categories: await getCategories(),
      query: req.query,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/books/mine', requireRole('author', 'admin'), async (req, res, next) => {
  try {
    const books = await db.all(
      `SELECT books.id, books.title, books.price, books.is_published, books.category_id, books.cover_mimetype,
              categories.name_en, categories.name_ar
       FROM books LEFT JOIN categories ON categories.id = books.category_id
       WHERE books.author_id = ? ORDER BY books.created_at DESC`,
      [req.user.id]
    );
    res.render('books/mine', { title: res.locals.t('books.my_books'), books });
  } catch (err) {
    next(err);
  }
});

router.get('/books/new', requireRole('author', 'admin'), async (req, res, next) => {
  try {
    res.render('books/form', {
      title: res.locals.t('books.add_book'),
      book: {},
      categories: await getCategories(),
      errors: [],
    });
  } catch (err) {
    next(err);
  }
});

router.post('/books', requireRole('author', 'admin'), normalizeUploads, async (req, res, next) => {
  try {
    const { title, description, category_id, price, content_type, content_text } = req.body;
    const errors = [];
    if (req.uploadError) errors.push(res.locals.t('errors.invalid_file_type'));
    if (!title || !title.trim()) errors.push(res.locals.t('common.required') + ': ' + res.locals.t('books.title_singular'));
    if (content_type === 'file' && !req.contentFile && !req.uploadError) errors.push(res.locals.t('books.content_file_label'));
    if (content_type === 'text' && (!content_text || !content_text.trim())) errors.push(res.locals.t('books.content'));

    if (errors.length > 0) {
      return res.status(400).render('books/form', {
        title: res.locals.t('books.add_book'),
        book: req.body,
        categories: await getCategories(),
        errors,
      });
    }

    const result = await db.run(
      `INSERT INTO books (author_id, category_id, title, description, price, cover_data, cover_mimetype,
                           content_type, content_text, content_file_data, content_file_mimetype, content_file_original_name, is_published)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        req.user.id,
        category_id || null,
        title.trim(),
        description || '',
        parseFloat(price) || 0,
        req.file ? req.file.buffer : null,
        req.file ? mimeFor(req.file.originalname) : '',
        content_type === 'file' ? 'file' : 'text',
        content_type === 'text' ? content_text : '',
        req.contentFile ? req.contentFile.buffer : null,
        req.contentFile ? mimeFor(req.contentFile.originalname) : '',
        req.contentFile ? req.contentFile.originalname : '',
      ]
    );

    res.redirect(`/books/${result.lastInsertRowid}`);
  } catch (err) {
    next(err);
  }
});

router.get('/books/:id', async (req, res, next) => {
  try {
    const book = await db.get(
      `SELECT books.*, users.name AS author_name, users.bio AS author_bio,
              categories.name_en, categories.name_ar
       FROM books
       JOIN users ON users.id = books.author_id
       LEFT JOIN categories ON categories.id = books.category_id
       WHERE books.id = ?`,
      [req.params.id]
    );

    if (!book) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
    if (!book.is_published && !ownsOrAdmin(req, book)) {
      return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
    }

    let alreadyPurchased = false;
    if (req.user) {
      const order = await db.get(`SELECT id FROM orders WHERE buyer_id = ? AND book_id = ? AND payment_status = 'paid'`, [
        req.user.id,
        book.id,
      ]);
      alreadyPurchased = !!order;
    }

    // Never send raw BLOB bytes to the template — only whether one exists.
    delete book.cover_data;
    delete book.content_file_data;

    res.render('books/detail', {
      title: book.title,
      book,
      canManage: ownsOrAdmin(req, book),
      alreadyPurchased,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/books/:id/edit', requireAuth, async (req, res, next) => {
  try {
    const book = await db.get('SELECT * FROM books WHERE id = ?', [req.params.id]);
    if (!book) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
    if (!ownsOrAdmin(req, book)) {
      return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
    }
    delete book.cover_data;
    delete book.content_file_data;
    res.render('books/form', {
      title: res.locals.t('books.edit_book'),
      book,
      categories: await getCategories(),
      errors: [],
    });
  } catch (err) {
    next(err);
  }
});

router.post('/books/:id', requireAuth, normalizeUploads, async (req, res, next) => {
  try {
    const book = await db.get('SELECT * FROM books WHERE id = ?', [req.params.id]);
    if (!book) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
    if (!ownsOrAdmin(req, book)) {
      return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
    }

    const { title, description, category_id, price, content_type, content_text } = req.body;
    const errors = [];
    if (req.uploadError) errors.push(res.locals.t('errors.invalid_file_type'));
    if (!title || !title.trim()) errors.push(res.locals.t('common.required') + ': ' + res.locals.t('books.title_singular'));

    if (errors.length > 0) {
      return res.status(400).render('books/form', {
        title: res.locals.t('books.edit_book'),
        book: { ...book, ...req.body, id: book.id },
        categories: await getCategories(),
        errors,
      });
    }

    await db.run(
      `UPDATE books SET category_id=?, title=?, description=?, price=?,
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
        description || '',
        parseFloat(price) || 0,
        req.file ? req.file.buffer : null,
        req.file ? mimeFor(req.file.originalname) : '',
        content_type === 'file' ? 'file' : 'text',
        content_type === 'text' ? content_text : book.content_text,
        req.contentFile ? req.contentFile.buffer : null,
        req.contentFile ? mimeFor(req.contentFile.originalname) : '',
        req.contentFile ? req.contentFile.originalname : '',
        book.id,
      ]
    );

    res.redirect(`/books/${book.id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/books/:id/publish', requireAuth, async (req, res, next) => {
  try {
    const book = await db.get('SELECT id, author_id, is_published FROM books WHERE id = ?', [req.params.id]);
    if (!book || !ownsOrAdmin(req, book)) return res.status(403).end();
    await db.run('UPDATE books SET is_published = ? WHERE id = ?', [book.is_published ? 0 : 1, book.id]);
    res.redirect(req.get('referer') || `/books/${book.id}`);
  } catch (err) {
    next(err);
  }
});

router.post('/books/:id/delete', requireAuth, async (req, res, next) => {
  try {
    const book = await db.get('SELECT id, author_id FROM books WHERE id = ?', [req.params.id]);
    if (!book || !ownsOrAdmin(req, book)) return res.status(403).end();
    await db.run('DELETE FROM books WHERE id = ?', [book.id]);
    res.redirect('/books/mine');
  } catch (err) {
    next(err);
  }
});

// Cover image, streamed straight out of the database.
router.get('/books/:id/cover', async (req, res, next) => {
  try {
    const book = await db.get('SELECT cover_data, cover_mimetype FROM books WHERE id = ?', [req.params.id]);
    if (!book || !book.cover_data) return res.status(404).end();
    res.set('Content-Type', book.cover_mimetype || 'application/octet-stream');
    res.set('Cache-Control', 'public, max-age=86400');
    res.send(Buffer.from(book.cover_data));
  } catch (err) {
    next(err);
  }
});

// Protected access to the book's uploaded file — free books, the owner/admin,
// and buyers with a paid order may download it; everyone else is denied.
router.get('/books/:id/file', async (req, res, next) => {
  try {
    const book = await db.get(
      'SELECT id, author_id, price, content_file_data, content_file_mimetype, content_file_original_name FROM books WHERE id = ?',
      [req.params.id]
    );
    if (!book || !book.content_file_data) {
      return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
    }

    const isFree = book.price <= 0;
    const isOwner = ownsOrAdmin(req, book);
    let purchased = false;
    if (req.user && !isOwner) {
      purchased = !!(await db.get(`SELECT id FROM orders WHERE buyer_id = ? AND book_id = ? AND payment_status = 'paid'`, [
        req.user.id,
        book.id,
      ]));
    }

    if (!isFree && !isOwner && !purchased) {
      return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
    }

    res.set('Content-Type', book.content_file_mimetype || 'application/octet-stream');
    res.set('Content-Disposition', `attachment; filename="${book.content_file_original_name || 'book'}"`);
    res.send(Buffer.from(book.content_file_data));
  } catch (err) {
    next(err);
  }
});

module.exports = router;
