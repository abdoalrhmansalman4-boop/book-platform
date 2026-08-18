const fs = require('fs');
const path = require('path');

const SUPPORTED = ['en', 'ar'];
const DEFAULT_LANG = 'en';

const dictionaries = {};
for (const lang of SUPPORTED) {
  const file = path.join(__dirname, '..', 'locales', `${lang}.json`);
  dictionaries[lang] = JSON.parse(fs.readFileSync(file, 'utf8'));
}

// Resolves "a.b.c" against a nested dictionary object.
function lookup(dict, key) {
  return key.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), dict);
}

function translate(lang, key, vars) {
  let str = lookup(dictionaries[lang], key);
  if (str === undefined) str = lookup(dictionaries[DEFAULT_LANG], key);
  if (str === undefined) return key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replace(new RegExp(`{{${k}}}`, 'g'), v);
    }
  }
  return str;
}

function i18nMiddleware(req, res, next) {
  let lang = req.cookies && req.cookies.lang;

  if (!lang && req.user && req.user.language_pref) {
    lang = req.user.language_pref;
  }
  if (!SUPPORTED.includes(lang)) lang = DEFAULT_LANG;

  req.lang = lang;
  res.locals.lang = lang;
  res.locals.dir = lang === 'ar' ? 'rtl' : 'ltr';
  res.locals.otherLang = lang === 'ar' ? 'en' : 'ar';
  res.locals.t = (key, vars) => translate(lang, key, vars);
  next();
}

module.exports = { i18nMiddleware, SUPPORTED, DEFAULT_LANG, translate };
