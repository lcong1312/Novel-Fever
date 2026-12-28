import {Router} from 'express';
import {required} from './auth.js';
import {invalidateImportedCatalog} from './catalog.js';
import {coverUrl} from './covers.js';
import {query, transaction} from './db.js';
import {epubSource} from './epubImport.js';
import {removeEpubCover} from './epubCover.js';
import {assert, bookId, hash, id, ok, pageOf, pagination} from './utils.js';

export const epubAdmin = Router();
const forbidden = 'Chỉ quản trị viên mới có quyền quản lý EPUB.';
const protectedBook = 'Truyện có sẵn trong kho được bảo vệ và không thể xóa.';
const notFound = 'Truyện không còn trong danh sách EPUB.';
const stale = 'Truyện đã thay đổi. Hãy tải lại danh sách trước khi xóa.';

epubAdmin.use('/admin/epubs', required, (req, res, next) => {
  assert(req.user.role === 1, 403, forbidden);
  res.set('Cache-Control', 'private, no-store').vary('Authorization');
  next();
});

const fields = `n.id,n.title,n.author,n.source,n.cover,n.cover_path,n.last_sync,
  e.novel_id AS created_id,
  (SELECT COUNT(*) FROM chapters c WHERE c.novel_id=n.id) AS chapter_count,
  (SELECT MAX(c.id) FROM chapters c WHERE c.novel_id=n.id) AS latest_id`;
const from = 'FROM novels n LEFT JOIN nf_epub_books e ON e.novel_id=n.id';

function revision(row) {
  return hash(
    JSON.stringify([row.id, row.title, row.author, row.last_sync, row.chapter_count, row.latest_id]),
  );
}

epubAdmin.get('/admin/epubs', async (req, res) => {
  const page = pageOf(req, 50);
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 150) : '';
  const where = `WHERE n.source=? ${q ? 'AND (LOCATE(?,n.title)>0 OR LOCATE(?,n.author)>0)' : ''}`;
  const args = q ? [epubSource, q, q] : [epubSource];
  const [[{total}], rows] = await Promise.all([
    query(`SELECT COUNT(*) AS total FROM novels n ${where}`, args),
    query(
      `SELECT ${fields},u.name AS owner_name ${from} LEFT JOIN nf_users u ON u.id=e.owner_id
      ${where} ORDER BY n.last_sync DESC,n.id DESC LIMIT ${page.limit} OFFSET ${page.offset}`,
      args,
    ),
  ]);
  const data = rows.map(row => ({
    id: bookId(row.id),
    name: row.title,
    author_name: row.author,
    cover: coverUrl(row),
    source: row.source,
    chapter_count: Number(row.chapter_count),
    owner_name: row.owner_name,
    can_delete: row.created_id !== null,
    revision: row.created_id !== null ? revision(row) : undefined,
  }));
  ok(res, data, {pagination: pagination(Number(total), page)});
});

// These records reference books or chapters by string IDs rather than foreign keys.
// Preserve reports and the financial/points history.
async function clearDiscussion(novelId, connection) {
  const target = bookId(novelId);
  const related = `r.kind IN ('comment','review','rating') AND
    (r.target=? OR JSON_VALUE(r.payload,'$.book_id')=?)`;
  await query(
    `DELETE l FROM nf_records l JOIN nf_records r
    ON l.target=CONCAT(r.kind,':',r.id)
    WHERE l.kind='like' AND ${related}`,
    [target, target],
    connection,
  );
  await query(
    `DELETE l FROM nf_records l JOIN chapters c
    ON l.target=CONCAT('chapter:macthu-chapter-',c.id)
    WHERE l.kind='like' AND c.novel_id=?`,
    [novelId],
    connection,
  );
  await query(
    `DELETE r FROM nf_records r WHERE (${related}) OR
    (r.kind='like' AND r.target=?)`,
    [target, target, 'book:' + target],
    connection,
  );
}

epubAdmin.delete('/admin/epubs/:bookId', async (req, res) => {
  const novelId = id(req.params.bookId);
  const cover = await transaction(async connection => {
    const [account] = await query(
      'SELECT role FROM nf_users WHERE id=? FOR UPDATE',
      [req.user.id],
      connection,
    );
    assert(account?.role === 1, 403, forbidden);
    const [session] = await query(
      `SELECT id FROM nf_sessions WHERE id=? AND user_id=?
      AND expires_at>UTC_TIMESTAMP() FOR UPDATE`,
      [req.user.session_id, req.user.id],
      connection,
    );
    assert(session, 401, 'Vui lòng đăng nhập lại.');
    const [row] = await query(
      `SELECT ${fields} ${from} WHERE n.id=? AND n.source=? FOR UPDATE`,
      [novelId, epubSource],
      connection,
    );
    assert(row, 404, notFound);
    assert(row.created_id !== null, 403, protectedBook);
    assert(req.body.revision === revision(row), 409, stale);
    await clearDiscussion(novelId, connection);
    // InnoDB cascades to chapters, personal libraries, ownership and view counters.
    const result = await query('DELETE FROM nf_deletable_epubs WHERE id=?', [novelId], connection);
    assert(result.affectedRows === 1, 409, stale);
    return row.cover_path;
  });
  invalidateImportedCatalog();
  await removeEpubCover(novelId, cover);
  ok(res, {book_id: bookId(novelId)});
});
