require('dotenv').config();
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./db/database');
const { attachUser } = require('./middleware/auth');
const { i18nMiddleware } = require('./middleware/i18n');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'dev-secret-change-me',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 1000 * 60 * 60 * 24 * 30 },
  })
);
app.use(express.static(path.join(__dirname, 'public')));

app.use(attachUser);
app.use(i18nMiddleware);

// Site-wide settings (name/tagline) available to every view.
app.use(async (req, res, next) => {
  try {
    const rows = await db.all('SELECT * FROM settings');
    const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    res.locals.siteName = settings.site_name || res.locals.t('site.name');
    res.locals.siteTagline = settings.site_tagline || res.locals.t('site.tagline');
    next();
  } catch (err) {
    next(err);
  }
});

app.use(require('./routes/pages'));
app.use(require('./routes/auth'));
app.use(require('./routes/books'));
app.use(require('./routes/articles'));
app.use(require('./routes/orders'));
app.use(require('./routes/profile'));
app.use(require('./routes/search'));
app.use(require('./routes/admin'));

app.use((req, res) => {
  res.status(404).render('error', {
    title: res.locals.t('errors.not_found_title'),
    message: res.locals.t('errors.not_found_message'),
  });
});

app.use((err, req, res, next) => {
  console.error(err);
  const t = res.locals.t || ((key) => key);
  const message =
    err.message === 'INVALID_IMAGE_TYPE' || err.message === 'INVALID_DOCUMENT_TYPE'
      ? t('errors.invalid_file_type')
      : err.code === 'LIMIT_FILE_SIZE'
      ? t('errors.file_too_large')
      : t('errors.server_message');
  res.locals.t = t;
  res.locals.lang = res.locals.lang || 'en';
  res.locals.dir = res.locals.dir || 'ltr';
  res.locals.siteName = res.locals.siteName || 'Bookshelf';
  res.locals.siteTagline = res.locals.siteTagline || '';
  res.status(500).render('error', { title: t('errors.server_title'), message });
});

// Creates the admin account (or promotes/repairs it) on every boot, reading
// credentials from ADMIN_EMAIL / ADMIN_PASSWORD. Safe to run on every start —
// there's no separate seed script to remember to run on a free-tier host
// with no shell access.
async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').toLowerCase().trim();
  const password = process.env.ADMIN_PASSWORD || '';
  if (!email || !password) return;
  const hash = bcrypt.hashSync(password, 10);
  const existing = await db.get('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) {
    await db.run(`UPDATE users SET role = 'admin', status = 'active', password_hash = ? WHERE id = ?`, [hash, existing.id]);
  } else {
    await db.run(`INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')`, [
      process.env.ADMIN_NAME || 'Site Admin',
      email,
      hash,
    ]);
  }
}

const PORT = process.env.PORT || 3000;

(async function start() {
  try {
    await db.initSchema();
    await seedAdmin();
    app.listen(PORT, () => {
      console.log(`Book platform running on http://localhost:${PORT}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
})();
