import {randomBytes} from 'node:crypto';
import {spawn, execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buffer} from 'node:stream/consumers';
import mysql from 'mysql2/promise';
import {ZipFile} from 'yazl';
import {grantEpubAccess} from '../src/epubSchema.js';

export async function makeEpub(
  count,
  {
    title = 'Nhật ký trên đảo',
    author = 'Tác giả thử',
    change = 0,
    prefix = '',
    bad = false,
    metadata = '',
    manifest = '',
    front = '',
    guide = '',
    files = {},
  } = {},
) {
  const zip = new ZipFile();
  const add = (name, body) => zip.addBuffer(Buffer.from(body), name);
  add('mimetype', 'application/epub+zip');
  add(
    'META-INF/container.xml',
    '<container><rootfiles><rootfile full-path="OPS/content.opf"/></rootfiles></container>',
  );
  const ids = Array.from({length: count}, (_, i) => i + 1);
  add(
    'OPS/content.opf',
    `<package xmlns:dc="http://purl.org/dc/elements/1.1/">
    <metadata><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator>${metadata}</metadata>
    <manifest>${manifest}
      <item id="toc" properties="nav" href="toc.xhtml" media-type="application/xhtml+xml"/>
      ${[...ids]
        .reverse()
        .map(i => `<item id="c${i}" href="Text/part%20${i}.xhtml" media-type="application/xhtml+xml"/>`)
        .join('')}
    </manifest>
    <spine>${front}<itemref idref="toc"/>${ids.map(i => `<itemref idref="c${i}"/>`).join('')}</spine>${guide}
  </package>`,
  );
  add('OPS/toc.xhtml', '<nav epub:type="toc"><a href="Text/part%201.xhtml">Khởi đầu</a></nav>');
  for (const [name, data] of Object.entries(files)) add('OPS/' + name, data);
  for (const i of ids) {
    if (bad && i === count) continue;
    add(
      'OPS/Text/part ' + i + '.xhtml',
      `<html><head><title>Ignored</title></head>
      <body><h1>Chương ${i}: Ngày ${i}</h1><p>${prefix}Gió &amp; nắng.</p><script>ignored</script>
      <p>${i === change ? 'Bản khác' : 'Ngày mới'} ${i}.</p></body></html>`,
    );
  }
  zip.end();
  return buffer(zip.outputStream);
}

// Only copy table structures. Use the same limited privileges as the real API.
export async function sandbox(port = 18795) {
  const key = randomBytes(6).toString('hex');
  const database = 'nf_epub_test_' + key,
    user = 'et_' + key,
    pass = randomBytes(24).toString('hex');
  const admin = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    password: process.env.MYSQL_ADMIN_PASSWORD || '',
    charset: 'utf8mb4',
  });
  const account = "'" + user + "'@'127.0.0.1'";
  let created = false,
    granted = false,
    child,
    coverRoot;
  async function close() {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    try {
      if (granted) await admin.query('DROP USER ' + account);
      if (created) await admin.query('DROP DATABASE ' + database);
    } finally {
      await admin.end();
      if (coverRoot) await rm(coverRoot, {recursive: true, force: true});
    }
  }
  try {
    coverRoot = await mkdtemp(join(tmpdir(), 'nf-epub-covers-'));
    await admin.query('CREATE DATABASE ' + database + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    created = true;
    await admin.query('USE ' + database);
    for (const table of ['novels', 'chapters'])
      await admin.query('CREATE TABLE ' + table + ' LIKE macthu.' + table);
    // CREATE TABLE LIKE copies indexes but omits foreign keys.
    await admin.query(
      'ALTER TABLE chapters ADD FOREIGN KEY (novel_id) REFERENCES novels(id) ON DELETE CASCADE',
    );
    const env = {
      ...process.env,
      DB_NAME: database,
      DB_HOST: '127.0.0.1',
      DB_PORT: '3306',
      DB_USER: 'root',
      DB_PASSWORD: process.env.MYSQL_ADMIN_PASSWORD || '',
      PORT: String(port),
      HOST: '127.0.0.1',
      COVER_ROOT: coverRoot,
      CIT_VOICE_WARMUP: '0',
    };
    execFileSync(process.execPath, ['src/migrate.js'], {env, windowsHide: true});
    await admin.query('CREATE USER ' + account + ' IDENTIFIED BY ?', [pass]);
    granted = true;
    for (const table of ['novels', 'chapters'])
      await admin.query('GRANT SELECT ON ' + database + '.' + table + ' TO ' + account);
    for (const table of [
      'nf_users',
      'nf_sessions',
      'nf_records',
      'nf_library',
      'nf_claims',
      'nf_book_stats',
      'nf_daily_views',
    ]) {
      await admin.query('GRANT SELECT,INSERT,UPDATE,DELETE ON ' + database + '.' + table + ' TO ' + account);
    }
    await grantEpubAccess(admin, database, user);
    child = spawn(process.execPath, ['src/index.js'], {
      env: {...env, DB_USER: user, DB_PASSWORD: pass},
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(() => {
        throw new Error('Test server stopped');
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Test server unavailable')), 12000).unref(),
      ),
    ]);
    return {base: 'http://127.0.0.1:' + port + '/api', admin, close, coverRoot};
  } catch (error) {
    await close();
    throw error;
  }
}
