import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {query, transaction} from './db.js';
import {assert, hash, bookId} from './utils.js';
import {chapterSignature} from './epub.js';
import {saveEpubCover, removeEpubCover} from './epubCover.js';
import {getNovel, normalizeBook, invalidateImportedCatalog} from './catalog.js';

const identity = s =>
  String(s || '')
    .normalize('NFC')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLowerCase();
export const epubSource = 'Import Epub';
const changed = 'Truyện đã thay đổi. Hãy chọn lại EPUB để kiểm tra phiên bản mới.';
async function matchBook(book, connection) {
  // Filter again in JS so accent-insensitive collations cannot merge distinct names.
  const rows = await query(
    "SELECT id,title,author FROM novels WHERE REGEXP_REPLACE(TRIM(title),'[[:space:]]+',' ')=?",
    [book.title],
    connection,
  );
  const candidates = rows.filter(row => identity(row.title) === identity(book.title));
  const exact = candidates.filter(row => identity(row.author) === identity(book.author));
  const possible = exact.length ? exact : candidates.filter(row => !row.author || !book.author);
  assert(possible.length <= 1, 409, 'Có nhiều truyện cùng tên. Hãy kiểm tra tên tác giả trong EPUB.');
  return possible[0];
}

export async function planImport(book, userId, connection) {
  const count = book.signatures.length;
  const found = await matchBook(book, connection);
  const plan = {title: book.title, author: book.author, count, existing: 0, action: 'create'};
  if (!found) return plan;
  const lock = connection ? ' FOR UPDATE' : '';
  const [current] = await query(
    `SELECT n.id,n.title,n.author,LEFT(c.content,2048) AS intro
     FROM novels n LEFT JOIN chapters c ON c.novel_id=n.id AND c.pos=1 AND c.title=n.title AND n.source=?
     WHERE n.id=?` + lock,
    [epubSource, found.id],
    connection,
  );
  assert(current && current.title === found.title && current.author === found.author, 409, changed);
  const [stats] = await query(
    'SELECT COUNT(*) AS total,MAX(pos) AS lastPos,MIN(pos) AS firstPos FROM chapters WHERE novel_id=?',
    [found.id],
    connection,
  );
  // Earlier imports stored the publisher's information page at position 1.
  // Compare actual chapters but keep all stored positions and reading links.
  const offset = /^Epub tạo bởi:[^\n]*\n[\s\S]*\nGiới thiệu truyện\n/iu.test(current.intro || '') ? 1 : 0;
  const existing = Number(stats.total) - offset;
  Object.assign(plan, {novelId: found.id, existing, offset, author: current.author || book.author});
  if (count <= existing) return {...plan, action: 'keep'};
  if (!existing) return {...plan, action: 'append'};
  const tail = await query(
    'SELECT pos,title,content FROM chapters WHERE novel_id=? AND pos>? ORDER BY pos DESC LIMIT 3' + lock,
    [found.id, offset],
    connection,
  );
  const matches =
    stats.firstPos === 1 &&
    stats.lastPos === existing + offset &&
    tail.length === Math.min(3, existing) &&
    tail.every(row => chapterSignature(row) === book.signatures[row.pos - offset - 1]);
  if (matches) return {...plan, action: 'append'};
  const [owner] = await query(
    'SELECT owner_id FROM nf_epub_books WHERE novel_id=?' + lock,
    [found.id],
    connection,
  );
  const [account] = await query('SELECT role FROM nf_users WHERE id=?' + lock, [userId], connection);
  assert(
    account?.role === 1 || owner?.owner_id === userId,
    403,
    'Các chương cuối khác nhau. Chỉ quản trị viên hoặc người đã tạo truyện này mới được thay nội dung.',
  );
  return {...plan, action: 'replace', revision: hash(JSON.stringify(tail.map(chapterSignature)))};
}

async function insertChapters(connection, novelId, file, book, skip, offset) {
  const input = createReadStream(file, {encoding: 'utf8'});
  const lines = createInterface({input, crlfDelay: Infinity});
  let pos = 0,
    params = [],
    bytes = 0;
  async function flush() {
    if (!params.length) return;
    const tuples = Array(params.length / 5)
      .fill('(?,?,?,?,?,UTC_TIMESTAMP())')
      .join(',');
    await query(
      'INSERT INTO chapters(novel_id,pos,title,content,words,fetched_at) VALUES ' + tuples,
      params,
      connection,
    );
    bytes = 0;
    params = [];
  }
  try {
    for await (const line of lines) {
      pos++;
      if (pos <= skip) continue;
      const chapter = JSON.parse(line);
      assert(
        chapterSignature(chapter) === book.signatures[pos - 1],
        409,
        'Nội dung tạm đã thay đổi, hãy nhập lại EPUB.',
      );
      const size = Buffer.byteLength(line);
      // The local MySQL instance accepts packets up to 1 MiB.
      if (bytes + size > 768 * 1024 || params.length >= 500) await flush();
      params.push(
        novelId,
        pos + offset,
        chapter.title || 'Chương ' + pos,
        chapter.content,
        chapter.content.split(/\s+/u).length,
      );
      bytes += size;
    }
    assert(pos === book.signatures.length, 409, 'Chưa nhận đủ chương từ EPUB.');
    await flush();
  } finally {
    lines.close();
    input.destroy();
  }
}

// Re-import can repair titles created before the server read EPUB metadata.
// A bookmark or an append by another reader must not edit a shared book.
async function missingMetadata(connection, novelId, userId, book) {
  if (!book.description && !book.genres && !book.status && !book.cover) return;
  const [row] = await query(
    `SELECT n.description,n.genres,n.status,n.cover,n.cover_path
     FROM novels n JOIN nf_epub_books e ON e.novel_id=n.id JOIN nf_users u ON u.id=?
     WHERE n.id=? AND n.source=? AND (e.owner_id=u.id OR u.role=1) FOR UPDATE`,
    [userId, novelId, epubSource],
    connection,
  );
  if (!row) return;
  const changes = {};
  for (const key of ['description', 'genres', 'status']) {
    if (!row[key]?.trim() && book[key]) changes[key] = book[key];
  }
  if (!row.cover?.trim() && !row.cover_path?.trim() && book.cover) {
    changes.cover_path = await saveEpubCover(novelId, book.cover);
  }
  if (Object.keys(changes).length) return changes;
}

export async function commitImport({book, plan, file}, user) {
  let metadata, coverId;
  const id = await transaction(async connection => {
    const [session] = await query(
      'SELECT id FROM nf_sessions WHERE id=? AND user_id=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE',
      [user.session_id, user.id],
      connection,
    );
    assert(session, 401, 'Vui lòng đăng nhập lại.');
    const verified = await planImport(book, user.id, connection);
    assert(
      verified.action === plan.action &&
        verified.existing === plan.existing &&
        verified.offset === plan.offset &&
        verified.novelId === plan.novelId &&
        verified.revision === plan.revision,
      409,
      changed,
    );
    const {action, existing, offset = 0} = verified;
    const count = verified.count + offset;
    let novelId = verified.novelId;
    if (action === 'create') {
      const slug = 'epub-' + hash(JSON.stringify([identity(book.title), identity(book.author)]));
      const added = await query(
        `INSERT INTO novels(slug,title,author,source,total_chapters,source_total,last_pos,chapters_saved,added_at,last_sync)
        VALUES(?,?,?,?,?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
        [slug, book.title, book.author, epubSource, count, count, count, count],
        connection,
      );
      novelId = added.insertId;
      await query('INSERT INTO nf_epub_books(novel_id,owner_id) VALUES(?,?)', [novelId, user.id], connection);
    }
    if (action !== 'keep') {
      let readers = [];
      if (action === 'replace') {
        readers = await query(
          `SELECT l.user_id,c.pos FROM nf_library l JOIN chapters c ON c.id=l.chapter_id
          WHERE l.novel_id=? AND c.pos>? FOR UPDATE`,
          [novelId, offset],
          connection,
        );
        const deleted = await query(
          'DELETE FROM chapters WHERE novel_id=? AND pos>?',
          [novelId, offset],
          connection,
        );
        assert(deleted.affectedRows === existing, 409, changed);
      }
      await insertChapters(connection, novelId, file, book, action === 'append' ? existing : 0, offset);
      // DELETE clears the chapter foreign keys. Restore each reader at the
      // same numbered chapter, without applying offsets to different text.
      for (const reader of readers) {
        await query(
          `UPDATE nf_library l JOIN chapters c ON c.novel_id=l.novel_id AND c.pos=?
          SET l.chapter_id=c.id,l.scroll_offset=0,l.scroll_percent=0,l.progress_updated_at=UTC_TIMESTAMP(3)
          WHERE l.user_id=? AND l.novel_id=?`,
          [Math.min(count, Math.max(1, reader.pos)), reader.user_id, novelId],
          connection,
        );
      }
      await query(
        `UPDATE novels SET source=?,total_chapters=?,source_total=?,last_pos=?,chapters_saved=?,last_sync=UTC_TIMESTAMP()
        WHERE id=?`,
        [epubSource, count, count, count, count, novelId],
        connection,
      );
    }
    metadata = await missingMetadata(connection, novelId, user.id, book);
    if (metadata) {
      coverId = novelId;
      const assignments = Object.keys(metadata)
        .map(key => key + '=?')
        .join(',');
      await query(
        'UPDATE novels SET ' + assignments + ' WHERE id=?',
        [...Object.values(metadata), novelId],
        connection,
      );
    }
    await query(
      `INSERT INTO nf_library(user_id,novel_id,bookmarked) VALUES(?,?,1)
      ON DUPLICATE KEY UPDATE bookmarked=1,updated_at=UTC_TIMESTAMP(3)`,
      [user.id, novelId],
      connection,
    );
    return novelId;
  }).catch(async error => {
    if (metadata?.cover_path) await removeEpubCover(coverId, metadata.cover_path);
    throw error;
  });
  if (plan.action !== 'keep' || metadata) invalidateImportedCatalog();
  return {action: plan.action, book: normalizeBook(await getNovel(bookId(id)))};
}
