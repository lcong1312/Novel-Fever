import {sandbox} from './epubFixture.js';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';

const db = await sandbox(18799);
try {
  const [[{db: name}]] = await db.admin.query('SELECT DATABASE() AS db');
  assert.match(name, /^nf_epub_test_[a-f0-9]{12}$/);
  const password = randomBytes(18).toString('base64url');
  for (const user of ['active', 'inactive']) {
    const r = await fetch(db.base + '/auth/register', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({email: user + '@example.invalid', password}),
    });
    assert.equal(r.status, 200);
  }
  await db.admin.query("UPDATE nf_users SET isactive=1 WHERE email='active@example.invalid'");
  for (const id of [19, 22, 26]) {
    const title = id === 19 ? 'Bến gió mùa' : 'Nhật ký mùa hạ ' + id;
    await db.admin.query(
      "INSERT INTO novels (id,slug,title,author,description,source,genres,total_chapters,source_total,last_pos,chapters_saved,added_at,last_sync) VALUES (?,?,?,?,?,?,'Tiên hiệp',102,102,102,102,UTC_TIMESTAMP(),UTC_TIMESTAMP())",
      [
        id,
        'epub-' + id,
        title,
        'Tác giả thử',
        'Hành trình của những người bạn nhỏ. '.repeat(12),
        'Import Epub',
      ],
    );
    const content =
      'Trên bến cũ, cánh buồm no gió đưa con thuyền rời xa. Con sóng nhẹ xô bên bờ cát trắng.\n\n'.repeat(
        11,
      );
    const rows = Array.from({length: 102}, (_, i) => [
      id,
      i + 1,
      (i === 1 ? 'Chương 2: ' : '') + 'Ngày ' + (i + 1),
      content + (i + 1),
      100,
      new Date(),
    ]);
    await db.admin.query('INSERT INTO chapters(novel_id,pos,title,content,words,fetched_at) VALUES ?', [
      rows,
    ]);
  }
  const proc = spawn(process.env.PYTHON || 'python', ['-X', 'utf8', 'test/reader_browser.py'], {
    stdio: 'inherit',
    windowsHide: true,
    env: {...process.env, READER_TEST_PASSWORD: password},
  });
  const [code] = await once(proc, 'exit');
  process.exitCode = code ?? 1;
} finally {
  await db.close();
}
