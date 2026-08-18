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

function ownsOrAdmin(req, book) {
  return req.user && (req.user.id === book.author_id || req.user.role === 'admin');
}

// Normalizes multer's req.files (from the combined fields() uploader) into
// req.file (cover image) and req.contentFile (book/article content file),
// matching how the route handlers below expect to read them.
function normalizeUploads(req, res, next) {
  uploadContentForm(req, res, (err) => {
    if (err) {
      req.uploadError = err.message;
    }
    req.file = req.files && req.files.cover_image ? req.files.cover_image[0] : null;
    req.contentFile = req.files && req.files.content_file ? req.files.content_file[0] : null;
    next();
  });
}

// Public listing with search + filters
router.get('/books', (req, res) => {
  const { q, category, author } = req.query;
  let sql = `SELECT books.*, users.name AS author_name, categories.name_en, categories.name_ar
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

  const books = db.prepare(sql).all(...params);
  res.render('books/list', {
    title: res.locals.t('books.title_plural'),
    books,
    categories: getCategories(),
    query: req.query,
  });
});

// Author's own books (management view, all statuses)
router.get('/books/mine', requireRole('author', 'admin'), (req, res) => {
  const books = db
    .prepare(
      `SELECT books.*, categories.name_en, categories.name_ar
       FROM books LEFT JOIN categories ON categories.id = books.category_id
       WHERE books.author_id = ? ORDER BY books.created_at DESC`
    )
    .all(req.user.id);
  res.render('books/mine', { title: res.locals.t('books.my_books'), books });
});

router.get('/books/new', requireRole('author', 'admin'), (req, res) => {
  res.render('books/form', {
    title: res.locals.t('books.add_book'),
    book: {},
    categories: getCategories(),
    errors: [],
  });
});

router.post(
  '/books',
  requireRole('author', 'admin'),
  normalizeUploads,
  (req, res) => {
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
        categories: getCategories(),
        errors,
      });
    }

    const cover = req.file ? `/uploads/covers/${req.file.filename}` : '';
    const result = db
      .prepare(
        `INSERT INTO books (author_id, category_id, title, description, price, cover_image, content_type, content_text, content_file, content_file_original_name, is_published)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      )
      .run(
        req.user.id,
        category_id || null,
        title.trim(),
        description || '',
        parseFloat(price) || 0,
        cover,
        content_type === 'file' ? 'file' : 'text',
        content_type === 'text' ? content_text : '',
        req.contentFile ? req.contentFile.filename : '',
        req.contentFile ? req.contentFile.originalname : ''
      );

    res.redirect(`/books/${result.lastInsertRowid}`);
  }
);

router.get('/books/:id', (req, res) => {
  const book = db
    .prepare(
      `SELECT books.*, users.name AS author_name, users.bio AS author_bio, users.id AS author_id,
              categories.name_en, categories.name_ar
       FROM books
       JOIN users ON users.id = books.author_id
       LEFT JOIN categories ON categories.id = books.category_id
       WHERE books.id = ?`
    )
    .get(req.params.id);

  if (!book) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  if (!book.is_published && !ownsOrAdmin(req, book)) {
    return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  }

  let alreadyPurchased = false;
  if (req.user) {
    const order = db
      .prepare(`SELECT id FROM orders WHERE buyer_id = ? AND book_id = ? AND payment_status = 'paid'`)
      .get(req.user.id, book.id);
    alreadyPurchased = !!order;
  }

  res.render('books/detail', {
    title: book.title,
    book,
    canManage: ownsOrAdmin(req, book),
    alreadyPurchased,
  });
});

router.get('/books/:id/edit', requireAuth, (req, res) => {
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
  if (!book) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  if (!ownsOrAdmin(req, book)) {
    return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
  }
  res.render('books/form', {
    title: res.locals.t('books.edit_book'),
    book,
    categories: getCategories(),
    errors: [],
  });
});

router.post(
  '/books/:id',
  requireAuth,
  normalizeUploads,
  (req, res) => {
    const book = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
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
        categories: getCategories(),
        errors,
      });
    }

    const cover = req.file ? `/uploads/covers/${req.file.filename}` : book.cover_image;
    const contentFile = req.contentFile ? req.contentFile.filename : book.content_file;
    const contentFileOriginal = req.contentFile ? req.contentFile.originalname : book.content_file_original_name;

    db.prepare(
      `UPDATE books SET category_id=?, title=?, description=?, price=?, cover_image=?, content_type=?, content_text=?, content_file=?, content_file_original_name=?, updated_at=datetime('now')
       WHERE id = ?`
    ).run(
      category_id || null,
      title.trim(),
      description || '',
      parseFloat(price) || 0,
      cover,
      content_type === 'file' ? 'file' : 'text',
      content_type === 'text' ? content_text : book.content_text,
      contentFile,
      contentFileOriginal,
      book.id
    );

    res.redirect(`/books/${book.id}`);
  }
);

router.post('/books/:id/publish', requireAuth, (req, res) => {
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
  if (!book || !ownsOrAdmin(req, book)) return res.status(403).end();
  db.prepare('UPDATE books SET is_published = ? WHERE id = ?').run(book.is_published ? 0 : 1, book.id);
  res.redirect(req.get('referer') || `/books/${book.id}`);
});

router.post('/books/:id/delete', requireAuth, (req, res) => {
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
  if (!book || !ownsOrAdmin(req, book)) return res.status(403).end();

  if (book.content_file) {
    const filePath = path.join(PRIVATE_DIR, book.content_file);
    fs.existsSync(filePath) && fs.unlinkSync(filePath);
  }
  db.prepare('DELETE FROM books WHERE id = ?').run(book.id);
  res.redirect('/books/mine');
});

// Protected access to the book's uploaded file — free books, the owner/admin,
// and buyers with a paid order may download it; everyone else is denied.
router.get('/books/:id/file', (req, res) => {
  const book = db.prepare('SELECT * FROM books WHERE id = ?').get(req.params.id);
  if (!book || !book.content_file) {
    return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  }

  const isFree = book.price <= 0;
  const isOwner = ownsOrAdmin(req, book);
  let purchased = false;
  if (req.user && !isOwner) {
    purchased = !!db
      .prepare(`SELECT id FROM orders WHERE buyer_id = ? AND book_id = ? AND payment_status = 'paid'`)
      .get(req.user.id, book.id);
  }

  if (!isFree && !isOwner && !purchased) {
    return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
  }

  const filePath = path.join(PRIVATE_DIR, book.content_file);
  if (!fs.existsSync(filePath)) {
    return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
  }
  res.download(filePath, book.content_file_original_name || book.content_file);
});

module.exports = router;
