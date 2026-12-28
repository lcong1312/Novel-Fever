// Read-only rollout check. No account, chapter views or voice jobs are needed.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const directory = new URL('../reader/web/', import.meta.url);
const expectedHtml = await readFile(new URL('index.html', directory), 'utf8');
const references = Array.from(
  expectedHtml.matchAll(/(?:src|href)="(\/[\w.-]+\?v=\d+)"/g),
  match => match[1],
);
assert.ok(references.includes('/shelf.js?v=1') && references.length >= 5);

async function check(base) {
  const get = async (path, headers = {}) => {
    const response = await fetch(base + path, {
      headers,
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    assert.equal(response.status, 200, path + ' HTTP ' + response.status);
    return response;
  };
  const page = await get('/');
  const html = await page.text();
  const script = html.match(/src="(\/reader\.js\?v=\d+)"/)?.[1];
  assert.ok(script, 'Không tìm thấy mã trình đọc trong HTML.');
  const session = await get('/api/reader/session', {'X-Reader': '1'});
  assert.match(session.headers.get('cache-control') || '', /no-store/);
  assert.deepEqual((await session.json()).data, {authenticated: false, isactive: false});
  assert.match(page.headers.get('content-security-policy') || '', /form-action 'none'/);
  assert.ok(Number(script.split('=')[1]) >= 11, 'Trình đọc còn dùng phiên bản cũ.');
  // Check the bytes actually loaded by the browser, including modules and styles.
  // A stale edge cache can otherwise return an old script under an updated HTML page.
  await Promise.all(
    references.map(async path => {
      assert.ok(html.includes(path), 'HTML chưa liên kết tới ' + path);
      const filename = path.slice(1).split('?')[0];
      const [actual, expected] = await Promise.all([
        get(path)
          .then(r => r.arrayBuffer())
          .then(data => Buffer.from(data)),
        readFile(new URL(filename, directory)),
      ]);
      assert.ok(expected.equals(actual), 'Tệp khác bản đã kiểm thử ' + path);
      if (path === script) {
        assert.match(actual.toString(), /\/reader\/login/);
        assert.doesNotMatch(actual.toString(), /sessionStorage\.setItem/);
      }
    }),
  );
  console.log(base, script, references.length + ' assets OK');
}
const targets =
  process.argv[2] === '--local-test'
    ? ['http://127.0.0.1:18789']
    : ['http://127.0.0.1:8787', 'https://doctruyen.nexflow.click'];
await Promise.all(
  targets.map(async base => {
    try {
      await check(base);
    } catch (error) {
      console.error(base, error.message);
      process.exitCode = 1;
    }
  }),
);
