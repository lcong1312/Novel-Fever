import {before, after, test} from 'node:test';
import assert from 'node:assert/strict';
import {sandbox, makeEpub} from './epubFixture.js';
import {buffer} from 'node:stream/consumers';
import {ZipFile} from 'yazl';

let db, owner, other;
async function api(path, token, body, method) {
  const form = body instanceof FormData;
  const response = await fetch(db.base + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: {
      ...(token ? {Authorization: 'Bearer ' + token} : {}),
      ...(body && !form ? {'Content-Type': 'application/json'} : {}),
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  });
  return {...(await response.json()), status: response.status};
}
async function stage(token, n, options = {}) {
  const data = new FormData();
  data.append('file', new Blob([options.bytes || (await makeEpub(n, options))]), 'test.epub');
  return api('/imports/epub', token, data);
}
async function preview(token, n, action, options) {
  const res = await stage(token, n, options);
  assert.equal(res.status, 200, res.message);
  assert.equal(res.data.action, action);
  assert.equal(res.data.count, n);
  return res.data;
}
const confirm = (token, p) => api('/imports/epub/' + p.key + '/confirm', token, {action: p.action});
async function commit(token, p) {
  const result = await confirm(token, p);
  assert.equal(result.status, 200, result.message);
  return result.data.book;
}
const chapters = async id => (await api('/chapters?view=compact&book_id=' + id)).data;
before(async () => {
  db = await sandbox();
  for (const name of ['owner', 'other']) {
    const session = await api('/auth/register', null, {
      email: name + '@example.invalid',
      password: 'Example-test-258',
      role: 1,
    });
    assert.equal(session.data.user.role, 0);
    if (name === 'owner') owner = session.data.token;
    else other = session.data.token;
  }
});
after(async () => {
  await db?.close();
});

test('unauthenticated, corrupt or incomplete EPUBs never write to the catalog', async () => {
  assert.equal((await stage(null, 2)).status, 401);
  assert.equal((await stage(owner, 1, {bytes: Buffer.from('bad')})).status, 422);
  assert.equal((await stage(owner, 2, {bad: true})).status, 422);
  const p = await preview(owner, 2, 'create');
  assert.equal((await api('/imports/epub/' + p.key, owner, undefined, 'DELETE')).status, 200);
  assert.equal((await confirm(owner, p)).status, 404);
  assert.equal((await db.admin.query('SELECT id FROM novels'))[0].length, 0);
});

test('create from spine, strip markup, bookmark only the importer and ignore equal/shorter editions', async () => {
  const p = await preview(owner, 4, 'create');
  assert.equal((await confirm(other, p)).status, 404);
  const book = await commit(owner, p);
  assert.equal(book.source, 'Import Epub');
  assert.equal(book.chapter_count, 4);
  assert.equal((await api('/bookmarks', other)).data.length, 0);
  assert.equal((await api('/bookmarks', owner)).data[0].book.id, book.id);
  const original = await chapters(book.id);
  assert.deepEqual(
    original.map(c => c.name),
    ['Ngày 1', 'Ngày 2', 'Ngày 3', 'Ngày 4'],
  );
  assert.equal((await api('/chapters/' + original[0].id)).data.content, 'Gió & nắng.\n\nNgày mới 1.');
  for (const n of [4, 2]) {
    const kept = await commit(other, await preview(other, n, 'keep', {change: 2}));
    assert.equal(kept.id, book.id);
    assert.equal(kept.chapter_count, 4);
  }
  assert.equal((await api('/bookmarks', other)).data.length, 1);
  assert.deepEqual(await chapters(book.id), original);
});

test('matching last three chapters append only the tail, and stale previews are rejected', async () => {
  const original = await chapters('macthu-book-1');
  const stale = await preview(owner, 6, 'append');
  const book = await commit(other, await preview(other, 5, 'append', {prefix: '  ', change: 1}));
  assert.equal(book.chapter_count, 5);
  assert.deepEqual((await chapters(book.id)).slice(0, 4), original);
  assert.equal((await confirm(owner, stale)).status, 409);
});

test('only the creator can replace their own edition, other reader progress follows the new chapter', async () => {
  const original = await chapters('macthu-book-1');
  assert.equal(
    (
      await api('/readings', other, {
        book_id: 'macthu-book-1',
        chapter_id: original[1].id,
        scroll_offset: 12,
      })
    ).status,
    200,
  );
  assert.equal((await stage(other, 6, {change: 3})).status, 403);
  const p = await preview(owner, 6, 'replace', {change: 3});
  assert.equal((await confirm(owner, {...p, action: 'append'})).status, 409);
  const book = await commit(owner, p);
  const next = await chapters(book.id);
  assert.equal(next.length, 6);
  assert.ok(next.every(c => !original.some(row => row.id === c.id)));
  const reading = (await api('/readings', other)).data[0];
  assert.equal(reading.chapter_id, next[1].id);
  assert.equal(reading.scroll_offset, 0);
  assert.equal((await confirm(owner, p)).status, 404);
});

test('role is read from MySQL at confirmation, and only 1 can replace shared content', async () => {
  await db.admin.query('DELETE FROM nf_epub_books WHERE novel_id=1');
  const options = {change: 6};
  await api('/account', other, {role: 1}, 'PATCH');
  assert.equal((await stage(other, 7, options)).status, 403);
  await db.admin.query('UPDATE nf_users SET role=1 WHERE id=2');
  const p = await preview(other, 7, 'replace', options);
  await db.admin.query('UPDATE nf_users SET role=2 WHERE id=2');
  assert.equal((await confirm(other, p)).status, 403);
  await db.admin.query('UPDATE nf_users SET role=1 WHERE id=2');
  assert.equal((await commit(other, await preview(other, 7, 'replace', options))).chapter_count, 7);
});

test('failed chapter insert rolls back DELETE, cached content and reading links', async () => {
  const before = await chapters('macthu-book-1');
  const p = await preview(other, 8, 'replace', {change: 5});
  await db.admin.query(
    "CREATE TRIGGER fixture_failure BEFORE INSERT ON chapters FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test rollback'",
  );
  try {
    assert.equal((await confirm(other, p)).status, 500);
    assert.equal((await db.admin.query('SELECT COUNT(*) n FROM chapters'))[0][0].n, 7);
    assert.deepEqual(await chapters('macthu-book-1'), before);
    assert.equal((await api('/readings', other)).data[0].chapter_id, before[1].id);
  } finally {
    await db.admin.query('DROP TRIGGER fixture_failure');
  }
});

test('books with the same title and distinct authors stay separate', async () => {
  const p = await preview(owner, 2, 'create', {author: 'Nhà văn khác'});
  assert.notEqual((await commit(owner, p)).id, 'macthu-book-1');
});

test('EPUB 2 NCX anchors split a shared XHTML file and preserve its last paragraph', async () => {
  const zip = new ZipFile();
  const add = (path, xml) => zip.addBuffer(Buffer.from(xml), path);
  add('META-INF/container.xml', '<container><rootfile full-path="content.opf"/></container>');
  add(
    'content.opf',
    `<package><metadata><title>Hành trình</title></metadata><manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="main" href="novel.xhtml" media-type="application/xhtml+xml"/>
    </manifest><spine toc="ncx"><itemref idref="main"/></spine></package>`,
  );
  add(
    'toc.ncx',
    `<ncx><navMap>
    <navPoint><navLabel><text>Chương 1: Đi</text></navLabel><content src="novel.xhtml#a"/></navPoint>
    <navPoint><navLabel><text>Chương 2: Về</text></navLabel><content src="novel.xhtml#b"/></navPoint>
    </navMap></ncx>`,
  );
  add('novel.xhtml', '<html><body><p id="a">Bắt đầu.</p><p id="b">Đến nơi.</p><p>Hết.</p></body></html>');
  zip.end();
  const p = await preview(owner, 2, 'create', {bytes: await buffer(zip.outputStream)});
  const book = await commit(owner, p);
  const rows = await chapters(book.id);
  assert.deepEqual(
    rows.map(row => row.name),
    ['Đi', 'Về'],
  );
  assert.equal((await api('/chapters/' + rows[1].id)).data.content, 'Đến nơi.\n\nHết.');
});

test('large imports split MySQL writes and return the next catalog page', async () => {
  const p = await preview(other, 1001, 'create', {
    title: 'Truyện dài',
    prefix: 'Chuyến đi xa. '.repeat(90),
  });
  const book = await commit(other, p);
  assert.equal(book.chapter_count, 1001);
  const page = await api('/chapters?view=compact&limit=1000&page=2&book_id=' + book.id);
  assert.equal(page.data.length, 1);
  assert.equal(page.data[0].index, 1001);
  assert.equal(page.data[0].name, 'Ngày 1001');
});

const adminPath = '/admin/epubs';
const remove = (token, book) => api(adminPath + '/' + book.id, token, {revision: book.revision}, 'DELETE');

test('only role 1 can list imported books and protected shared titles cannot be deleted', async () => {
  assert.equal((await api(adminPath)).status, 401);
  assert.equal((await api(adminPath, owner)).status, 403);
  const page = await api(adminPath + '?limit=2', other);
  assert.equal(page.status, 200, page.message);
  assert.equal(page.pagination.total, 4);
  assert.equal(page.pagination.next, 2);
  assert.equal(page.data.length, 2);
  const shared = (await api(adminPath + '?page=2&limit=2', other)).data.find(b => b.id === 'macthu-book-1');
  assert.equal(shared.can_delete, false);
  assert.equal(shared.revision, undefined);
  assert.equal((await remove(other, {...shared, revision: 'forged'})).status, 403);
  assert.equal((await chapters(shared.id)).length, 7);
  assert.deepEqual((await db.admin.query('SELECT id FROM nf_deletable_epubs WHERE id=1'))[0], []);
  await db.admin.query("UPDATE novels SET source='Other' WHERE id=1");
  try {
    assert.equal((await api(adminPath, other)).pagination.total, 3);
    assert.equal((await remove(other, shared)).status, 404);
  } finally {
    await db.admin.query("UPDATE novels SET source='Import Epub' WHERE id=1");
  }
});

test('the owner cannot delete and stale confirmations are rejected after a role or chapter change', async () => {
  const result = await api(adminPath + '?q=' + encodeURIComponent('Nhà văn khác'), other);
  assert.equal(result.pagination.total, 1);
  const [book] = result.data;
  assert.ok(book.can_delete && book.revision);
  assert.equal((await remove(null, book)).status, 401);
  assert.equal((await remove(owner, book)).status, 403);
  await db.admin.query('UPDATE nf_users SET role=2 WHERE id=2');
  try {
    assert.equal((await api(adminPath, other)).status, 403);
    assert.equal((await remove(other, book)).status, 403);
  } finally {
    await db.admin.query('UPDATE nf_users SET role=1 WHERE id=2');
  }
  await commit(owner, await preview(owner, 3, 'append', {author: 'Nhà văn khác'}));
  assert.equal((await remove(other, book)).status, 409);
  assert.equal((await chapters(book.id)).length, 3);
});

test('admin deletion of an EPUB creation is atomic, clears chapters, discussion and libraries, preserves other titles', async () => {
  const [book] = (await api(adminPath + '?q=' + encodeURIComponent('Hành trình'), other)).data;
  const novelId = Number(book.id.split('-').pop());
  const [chapter] = await chapters(book.id);
  const [[counts]] = await db.admin.query('SELECT COUNT(*) n FROM nf_library WHERE novel_id=?', [novelId]);
  assert.equal(counts.n, 1);
  await db.admin.query(
    "INSERT INTO nf_records(kind,user_id,target,payload) VALUES ('comment',1,?,?),('like',1,?,'{}'),('gift',1,?,'{}')",
    [chapter.id, JSON.stringify({book_id: book.id}), 'chapter:' + chapter.id, book.id],
  );
  await db.admin.query(
    "CREATE TRIGGER block_delete BEFORE DELETE ON novels FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test rollback'",
  );
  try {
    assert.equal((await remove(other, book)).status, 500);
    assert.equal((await db.admin.query('SELECT id FROM nf_records'))[0].length, 3);
    assert.equal((await chapters(book.id)).length, 2);
  } finally {
    await db.admin.query('DROP TRIGGER block_delete');
  }
  const response = await remove(other, book);
  assert.equal(response.status, 200, response.message);
  assert.equal(response.data.book_id, book.id);
  assert.equal((await remove(other, book)).status, 404);
  for (const table of ['chapters', 'nf_library', 'nf_epub_books'])
    assert.deepEqual(
      (await db.admin.query('SELECT novel_id FROM ' + table + ' WHERE novel_id=?', [novelId]))[0],
      [],
    );
  assert.deepEqual((await db.admin.query('SELECT kind FROM nf_records'))[0], [{kind: 'gift'}]);
  assert.equal((await api('/chapters/' + chapter.id)).status, 404);
  assert.equal((await chapters('macthu-book-1')).length, 7);
  assert.equal((await api(adminPath, other)).pagination.total, 3);
});
