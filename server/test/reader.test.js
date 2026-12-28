import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {request as httpRequest} from 'node:http';
import {json} from 'node:stream/consumers';
import {sandbox, makeEpub} from './epubFixture.js';
import {writeReaderCookie, checkReaderRequest} from '../src/readerSession.js';

let db, origin, credentials, bearer;
const request = (path, {cookie, body, headers = {}, web = true} = {}) =>
  fetch(db.base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(web ? {'X-Reader': '1', origin} : {}),
      ...(cookie ? {cookie} : {}),
      ...(body ? {'Content-Type': 'application/json'} : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
before(async () => {
  db = await sandbox(18798);
  origin = new URL(db.base).origin;
  credentials = {email: 'web@example.invalid', password: 'Temporary-test-reader-123'};
  const account = await request('/auth/register', {web: false, body: credentials});
  bearer = (await account.json()).data.token;
});
after(async () => {
  await db?.close();
});

test('reader resources are same-origin, support compression and revalidate HTML', async () => {
  const r = await fetch(origin + '/');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /form-action 'none'/);
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  assert.match(await r.text(), /Đọc Truyện/);
  const script = origin + '/reader.js?v=11';
  const js = await fetch(script, {headers: {'Accept-Encoding': 'gzip'}});
  assert.equal(js.headers.get('content-encoding'), 'gzip');
  assert.match(js.headers.get('cache-control'), /max-age=86400/);
  const plain = await fetch(script, {headers: {'Accept-Encoding': 'gzip;q=0'}});
  assert.equal(plain.headers.get('content-encoding'), null);
  assert.equal(await js.text(), await plain.text());
  assert.equal((await fetch(origin + '/reader-icon.png')).status, 200);
});

test('the production cookie is host-only and secure even behind the tunnel', () => {
  const headers = {
    host: 'doctruyen.nexflow.click',
    origin: 'https://doctruyen.nexflow.click',
    'x-reader': '1',
  };
  const req = {method: 'POST', get: key => headers[key], is: () => true};
  checkReaderRequest(req);
  let args;
  writeReaderCookie(
    req,
    {
      cookie: (...a) => {
        args = a;
      },
    },
    'example',
  );
  assert.deepEqual(args, [
    '__Host-reader',
    'example',
    {path: '/', secure: true, httpOnly: true, sameSite: 'strict'},
  ]);
  headers.origin = 'http://doctruyen.nexflow.click';
  assert.throws(() => checkReaderRequest(req), {status: 403});
});

test('the HTTPS reader session survives a proxy hop, expires in one day and is cleared on logout', async () => {
  // All traffic terminates in the disposable local server. Model the incoming Host/Origin
  // headers after TLS termination, including the real Express cookie serialization.
  const host = 'doctruyen.nexflow.click';
  function viaProxy(path, body, cookie) {
    return new Promise((resolve, reject) => {
      const req = httpRequest(
        db.base + path,
        {
          method: body ? 'POST' : 'GET',
          headers: {
            host,
            origin: 'https://' + host,
            'Sec-Fetch-Site': 'same-origin',
            'X-Reader': '1',
            ...(cookie ? {cookie} : {}),
            ...(body ? {'Content-Type': 'application/json'} : {}),
          },
        },
        res => {
          json(res).then(
            payload =>
              resolve({
                status: res.statusCode,
                data: payload.data,
                setCookie: res.headers['set-cookie']?.[0],
              }),
            reject,
          );
        },
      );
      req.on('error', reject);
      req.end(body && JSON.stringify(body));
    });
  }
  const login = await viaProxy('/reader/login', credentials);
  assert.equal(login.status, 200);
  assert.deepEqual(Object.keys(login.data), ['isactive']);
  const [cookie, ...attributes] = login.setCookie.split('; ');
  assert.equal(cookie.split('=')[0], '__Host-reader');
  assert.deepEqual(attributes.sort(), ['HttpOnly', 'Path=/', 'SameSite=Strict', 'Secure']);
  const state = async () => (await viaProxy('/reader/session', undefined, cookie)).data.authenticated;
  assert.equal(await state(), true);
  const [[session]] = await db.admin.query(
    "SELECT id,TIMESTAMPDIFF(SECOND,UTC_TIMESTAMP(),expires_at) AS ttl FROM nf_sessions WHERE device='Trình đọc web'",
  );
  assert.ok(session.ttl > 86300 && session.ttl <= 86400);
  await db.admin.query('UPDATE nf_sessions SET expires_at=UTC_TIMESTAMP()-INTERVAL 1 SECOND WHERE id=?', [
    session.id,
  ]);
  assert.equal(await state(), false);
  const logout = await viaProxy('/reader/logout', {}, cookie);
  assert.equal(logout.status, 200);
  assert.match(logout.setCookie, /^__Host-reader=;.*Expires=.*HttpOnly; Secure; SameSite=Strict/);
});

test('web session is private, scoped to voice and revocable independently of the app', async () => {
  const login = opts => request('/reader/login', {body: credentials, ...opts});
  assert.equal((await login({web: false})).status, 403);
  assert.equal((await login({headers: {origin: 'https://other.example.invalid'}})).status, 403);
  const r = await login();
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const setCookie = r.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  assert.deepEqual((await r.json()).data, {isactive: false});
  const cookie = setCookie.split(';')[0];
  const opts = {cookie};
  const status = async () => (await (await request('/reader/session', opts)).json()).data;
  assert.deepEqual(await status(), {authenticated: true, isactive: false});
  assert.equal((await request('/account', opts)).status, 401);
  assert.equal((await request('/admin/epubs', opts)).status, 401);
  assert.equal((await request('/tts/access', {cookie, web: false})).status, 401);
  assert.equal((await request('/tts/access', opts)).status, 403);
  await db.admin.query('UPDATE nf_users SET isactive=1 WHERE email=?', [credentials.email]);
  assert.equal((await request('/tts/access', opts)).status, 200);
  assert.equal(
    (await request('/tts/access', {cookie, headers: {'Sec-Fetch-Site': 'cross-site'}})).status,
    403,
  );
  const app = {web: false, headers: {Authorization: 'Bearer ' + bearer}};
  assert.equal((await request('/tts/access', app)).status, 200);
  assert.equal(
    (await request('/reader/logout', {cookie, body: {}, headers: {origin: 'null'}})).status,
    403,
  );
  assert.equal((await status()).authenticated, true);
  const logout = await request('/reader/logout', {cookie, body: {}});
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /Expires=/i);
  assert.equal((await status()).authenticated, false);
  assert.equal((await request('/tts/access', opts)).status, 401);
  assert.equal((await request('/tts/access', app)).status, 200);
});

test('one web request returns exactly the selected chapter and list position, including gaps', async () => {
  const form = new FormData();
  form.append('file', new Blob([await makeEpub(102)]), 'test.epub');
  const headers = {Authorization: 'Bearer ' + bearer};
  const preview = await fetch(db.base + '/imports/epub', {method: 'POST', headers, body: form});
  const {key} = (await preview.json()).data;
  const result = await request('/imports/epub/' + key + '/confirm', {
    body: {action: 'create'},
    headers,
    web: false,
  });
  assert.equal(result.status, 200);
  const {book} = (await result.json()).data;
  const novelId = book.id.split('-').pop();
  await db.admin.query('DELETE FROM chapters WHERE novel_id=? AND pos=2', [novelId]);
  const read = offset => request('/reader/books/' + novelId + '/chapters/' + offset, {web: false});
  for (const offset of [0, 1, 99, 100]) {
    const r = await read(offset);
    assert.equal(r.status, 200);
    const data = (await r.json()).data;
    assert.equal(data.book.id, book.id);
    assert.equal(data.book.chapter_count, 101);
    assert.equal(data.book.has_local_cover, false);
    assert.equal(data.book.description, undefined);
    assert.equal(data.chapter.index, offset ? offset + 2 : 1);
    assert.equal(data.chapter.book_id, book.id);
    assert.equal(data.chapter.content, 'Gió & nắng.\n\nNgày mới ' + data.chapter.index + '.');
  }
  assert.equal((await read(101)).status, 404);
  assert.equal((await read('-1')).status, 400);
  assert.equal((await read('abc')).status, 400);
  for (const sort of ['-chapter_count', '-latest_index']) {
    const filtered = await request('/books?view=card&filter[chapter]=101,101&sort=' + sort);
    const {data} = await filtered.json();
    assert.equal(data.length, 1);
    assert.equal(data[0].chapter_count, 101);
    assert.equal(data[0].latest_index, 102);
  }
  assert.equal(
    Number(
      (await db.admin.query('SELECT views FROM nf_book_stats WHERE novel_id=?', [novelId]))[0][0].views,
    ),
    4,
  );
});
