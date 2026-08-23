const fs = require('fs');
const path = require('path');
const { createClient } = require('@libsql/client');

if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN) {
  console.error(
    'Missing TURSO_DATABASE_URL / TURSO_AUTH_TOKEN environment variables. ' +
      'Create a free database at https://turso.tech and set these two variables.'
  );
}

const client = createClient({
  url: process.env.TURSO_DATABASE_URL,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

// Thin async wrapper matching the shape of the old synchronous better-sqlite3
// calls (db.run / db.get / db.all) so route code stays easy to follow.
async function run(sql, args = []) {
  const result = await client.execute({ sql, args });
  return { lastInsertRowid: result.lastInsertRowid, changes: result.rowsAffected };
}

async function get(sql, args = []) {
  const result = await client.execute({ sql, args });
  return result.rows[0] || null;
}

async function all(sql, args = []) {
  const result = await client.execute({ sql, args });
  return result.rows;
}

async function initSchema() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  const statements = schema
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const statement of statements) {
    await client.execute(statement);
  }

  const categoryCount = await get('SELECT COUNT(*) AS c FROM categories');
  if (categoryCount.c === 0) {
    const defaults = [
      ['fiction', 'Fiction', 'روايات'],
      ['non-fiction', 'Non-fiction', 'غير روائي'],
      ['education', 'Education', 'تعليم'],
      ['technology', 'Technology', 'تقنية'],
      ['religion', 'Religion', 'دين'],
      ['poetry', 'Poetry', 'شعر'],
      ['children', 'Children', 'أطفال'],
      ['business', 'Business', 'أعمال'],
    ];
    for (const row of defaults) {
      await run('INSERT INTO categories (slug, name_en, name_ar) VALUES (?, ?, ?)', row);
    }
  }
}

module.exports = { run, get, all, initSchema, client };
