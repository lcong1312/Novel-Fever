// One-time upgrade of an existing local installation, using the same
// deployment account as provision-local.mjs. Never run the API as root.
import mysql from 'mysql2/promise';
import {epubSchema, grantEpubAccess, ensureUserRole} from '../src/epubSchema.js';

const connection = await mysql.createConnection({
  host: '127.0.0.1',
  user: 'root',
  password: process.env.MYSQL_ADMIN_PASSWORD || '',
  database: 'macthu',
  charset: 'utf8mb4',
});
try {
  await ensureUserRole(connection);
  await connection.query(epubSchema);
  await grantEpubAccess(connection);
  console.log('EPUB import schema and permissions ready.');
} finally {
  await connection.end();
}
