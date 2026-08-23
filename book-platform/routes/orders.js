const express = require('express');
const db = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const payment = require('../services/payment');

const router = express.Router();

router.get('/books/:id/buy', requireAuth, async (req, res, next) => {
  try {
    const book = await db.get(
      `SELECT books.id, books.title, books.price, users.name AS author_name, users.contact_whatsapp,
              users.contact_phone, users.contact_email, users.contact_other
       FROM books JOIN users ON users.id = books.author_id
       WHERE books.id = ? AND books.is_published = 1`,
      [req.params.id]
    );

    if (!book) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });
    if (book.price <= 0) return res.redirect(`/books/${book.id}`);

    res.render('books/buy', {
      title: res.locals.t('purchase.title', { title: book.title }),
      book,
      onlineAvailable: payment.isOnlinePaymentEnabled(),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/books/:id/buy/contact', requireAuth, async (req, res, next) => {
  try {
    const book = await db.get(
      `SELECT books.id, books.title, books.price, books.author_id, users.name AS author_name, users.contact_whatsapp,
              users.contact_phone, users.contact_email, users.contact_other
       FROM books JOIN users ON users.id = books.author_id
       WHERE books.id = ? AND books.is_published = 1`,
      [req.params.id]
    );
    if (!book) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });

    await db.run(
      `INSERT INTO orders (buyer_id, book_id, author_id, price, purchase_method, payment_status, order_status)
       VALUES (?, ?, ?, ?, 'contact', 'pending', 'pending')`,
      [req.user.id, book.id, book.author_id, book.price]
    );

    res.render('books/buy', {
      title: res.locals.t('purchase.title', { title: book.title }),
      book,
      onlineAvailable: payment.isOnlinePaymentEnabled(),
      requestRecorded: true,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/books/:id/buy/online', requireAuth, async (req, res) => {
  try {
    const book = await db.get('SELECT id, author_id, price FROM books WHERE id = ? AND is_published = 1', [req.params.id]);
    if (!book) return res.status(404).render('error', { title: res.locals.t('errors.not_found_title'), message: res.locals.t('errors.not_found_message') });

    const order = await db.run(
      `INSERT INTO orders (buyer_id, book_id, author_id, price, purchase_method, payment_status, order_status)
       VALUES (?, ?, ?, ?, 'online', 'pending', 'pending')`,
      [req.user.id, book.id, book.author_id, book.price]
    );

    try {
      const redirectUrl = await payment.createCheckout({
        id: order.lastInsertRowid,
        price: book.price,
        book_id: book.id,
        buyer_id: req.user.id,
      });
      return res.redirect(redirectUrl);
    } catch (e) {
      return res.redirect(`/books/${book.id}/buy`);
    }
  } catch (err) {
    res.redirect(`/books/${req.params.id}/buy`);
  }
});

router.get('/orders', requireAuth, async (req, res, next) => {
  try {
    const orders = await db.all(
      `SELECT orders.*, books.title AS book_title, users.name AS author_name
       FROM orders
       JOIN books ON books.id = orders.book_id
       JOIN users ON users.id = orders.author_id
       WHERE orders.buyer_id = ?
       ORDER BY orders.created_at DESC`,
      [req.user.id]
    );
    res.render('orders/mine', { title: res.locals.t('orders.my_orders'), orders });
  } catch (err) {
    next(err);
  }
});

router.get('/dashboard/author/orders', requireAuth, async (req, res, next) => {
  try {
    if (req.user.role !== 'author' && req.user.role !== 'admin') {
      return res.status(403).render('error', { title: res.locals.t('errors.forbidden_title'), message: res.locals.t('errors.forbidden_message') });
    }
    const orders = await db.all(
      `SELECT orders.*, books.title AS book_title, users.name AS buyer_name
       FROM orders
       JOIN books ON books.id = orders.book_id
       JOIN users ON users.id = orders.buyer_id
       WHERE orders.author_id = ?
       ORDER BY orders.created_at DESC`,
      [req.user.id]
    );
    res.render('orders/sales', { title: res.locals.t('orders.sales'), orders });
  } catch (err) {
    next(err);
  }
});

router.post('/orders/:id/status', requireAuth, async (req, res, next) => {
  try {
    const order = await db.get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
    if (!order) return res.status(404).end();
    if (order.author_id !== req.user.id && req.user.role !== 'admin') return res.status(403).end();

    const { payment_status } = req.body;
    if (!['pending', 'paid', 'cancelled', 'failed'].includes(payment_status)) return res.status(400).end();

    const orderStatus = payment_status === 'paid' ? 'confirmed' : payment_status === 'cancelled' ? 'cancelled' : order.order_status;
    await db.run('UPDATE orders SET payment_status = ?, order_status = ? WHERE id = ?', [payment_status, orderStatus, order.id]);
    res.redirect('/dashboard/author/orders');
  } catch (err) {
    next(err);
  }
});

module.exports = router;
