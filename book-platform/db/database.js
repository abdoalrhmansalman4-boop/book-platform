const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'platform.sqlite');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// Seed default categories once, if the table is empty.
const categoryCount = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
if (categoryCount === 0) {
  const insert = db.prepare(
    'INSERT INTO categories (slug, name_en, name_ar) VALUES (?, ?, ?)'
  );
  const defaults = [
    ['fiction', 'Fiction', 'روايات'],
    ['non-fiction', 'Non-fiction', 'غير روائي'],
    ['education', 'Education', 'تعليم'],
    ['technology', 'Technology', 'تقنية'],
    ['religion', 'Religion', 'دين'],
    ['poetry', 'Poetry', 'شعر'],
    ['children', "Children", 'أطفال'],
    ['business', 'Business', 'أعمال'],
  ];
  const insertMany = db.transaction((rows) => {
    for (const row of rows) insert.run(...row);
  });
  insertMany(defaults);
}

module.exports = db;
