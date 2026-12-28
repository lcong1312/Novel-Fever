import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {query, transaction} from './db.js';
import {assert, hash, bookId} from './utils.js';
import {chapterSignature} from './epub.js';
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
    'SELECT id,title,author FROM novels WHERE id=?' + lock,
    [found.id],
    connection,
  );
  assert(current && current.title === found.title && current.author === found.author, 409, changed);
  const [stats] = await query(
    'SELECT COUNT(*) AS total,MAX(pos) AS lastPos,MIN(pos) AS firstPos FROM chapters WHERE novel_id=?',
    [found.id],
    connection,
  );
  const existing = Number(stats.total);
  Object.assign(plan, {novelId: found.id, existing, author: current.author || book.author});
  if (count <= existing) return {...plan, action: 'keep'};
  if (!existing) return {...plan, action: 'append'};
  const tail = await query(
    'SELECT pos,title,content FROM chapters WHERE novel_id=? ORDER BY pos DESC LIMIT 3' + lock,
    [found.id],
    connection,
  );
  const matches =
    stats.firstPos === 1 &&
    stats.lastPos === existing &&
    tail.length === Math.min(3, existing) &&
    tail.every(row => chapterSignature(row) === book.signatures[row.pos - 1]);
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

async function insertChapters(connection, novelId, file, book, skip) {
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
        pos,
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

export async function commitImport({book, plan, file}, user) {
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
        verified.novelId === plan.novelId &&
        verified.revision === plan.revision,
      409,
      changed,
    );
    const {action, count, existing} = verified;
    let novelId = verified.novelId;
    if (action === 'create') {
      const slug = 'epub-' + hash(JSON.stringify([identity(book.title), identity(book.author)]));
      const added = await query(
        `INSERT INTO novels(slug,title,author,description,source,total_chapters,source_total,last_pos,chapters_saved,added_at,last_sync)
        VALUES(?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(),UTC_TIMESTAMP())`,
        [slug, book.title, book.author, book.description, epubSource, count, count, count, count],
        connection,
      );
      novelId = added.insertId;
      await query(
        'INSERT INTO nf_epub_books(novel_id,owner_id) VALUES(?,?)',
        [novelId, user.id],
        connection,
      );
    }
    if (action !== 'keep') {
      let readers = [];
      if (action === 'replace') {
        readers = await query(
          `SELECT l.user_id,c.pos FROM nf_library l JOIN chapters c ON c.id=l.chapter_id
          WHERE l.novel_id=? FOR UPDATE`,
          [novelId],
          connection,
        );
        const deleted = await query('DELETE FROM chapters WHERE novel_id=?', [novelId], connection);
        assert(deleted.affectedRows === existing, 409, changed);
      }
      await insertChapters(connection, novelId, file, book, action === 'append' ? existing : 0);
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
    await query(
      `INSERT INTO nf_library(user_id,novel_id,bookmarked) VALUES(?,?,1)
      ON DUPLICATE KEY UPDATE bookmarked=1,updated_at=UTC_TIMESTAMP(3)`,
      [user.id, novelId],
      connection,
    );
    return novelId;
  });
  if (plan.action !== 'keep') invalidateImportedCatalog();
  return {action: plan.action, book: normalizeBook(await getNovel(bookId(id)))};
}
