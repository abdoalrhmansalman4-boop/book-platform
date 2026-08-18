const db = require('../db/database');

// Loads the logged-in user (if any) onto req.user / res.locals.user on every request.
function attachUser(req, res, next) {
  if (req.session && req.session.userId) {
    const user = db
      .prepare(
        'SELECT id, name, email, role, bio, avatar, contact_whatsapp, contact_phone, contact_email, contact_other, status FROM users WHERE id = ?'
      )
      .get(req.session.userId);
    if (user && user.status === 'active') {
      req.user = user;
    } else {
      req.session.destroy(() => {});
    }
  }
  res.locals.user = req.user || null;
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    req.session.returnTo = req.originalUrl;
    return res.redirect('/login');
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      req.session.returnTo = req.originalUrl;
      return res.redirect('/login');
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).render('error', {
        title: res.locals.t('errors.forbidden_title'),
        message: res.locals.t('errors.forbidden_message'),
      });
    }
    next();
  };
}

function requireGuest(req, res, next) {
  if (req.user) return res.redirect('/');
  next();
}

module.exports = { attachUser, requireAuth, requireRole, requireGuest };
