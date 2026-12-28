import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {randomUUID} from 'node:crypto';
import {pool,query} from '../src/db.js';

const base = process.env.TEST_API_URL || 'http://127.0.0.1:18787/api';
let child;
let token;
let otherToken;
let refreshToken;
let novel;
let chapter;
const emails = [`api-test-${randomUUID()}@example.invalid`,`api-test-${randomUUID()}@example.invalid`];
const password = 'Test-password-9385!';

async function call(path,{method='GET',body,auth=token}={}) {
  const response = await fetch(`${base}${path}`,{method,headers:{...(body ? {'Content-Type':'application/json'} : {}),...(auth ? {Authorization:`Bearer ${auth}`} : {})},body:body ? JSON.stringify(body) : undefined});
  const payload = await response.json();
  return {...payload,status:response.status};
}
async function startTestServer() {
    child = spawn(process.execPath,['--env-file=.env','src/index.js'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'18787',CIT_VOICE_WARMUP:'0'},stdio:['ignore','pipe','pipe']});
    let errors = '';
    child.stderr.on('data',data => { errors += data; });
    await Promise.race([
      once(child.stdout,'data'),
      once(child,'exit').then(([code]) => { throw new Error(`API exited ${code}: ${errors}`); }),
      new Promise((_resolve,reject) => setTimeout(() => reject(new Error('API startup timed out')),10000).unref()),
    ]);
}
before(async () => {
  if (!process.env.TEST_API_URL) await startTestServer();
});
after(async () => {
  for (const email of emails) await query('DELETE FROM nf_users WHERE email=?',[email]);
  if (child) { child.kill(); await once(child,'exit'); }
  await pool.end();
});

test('health and catalog are served from local data',async () => {
  assert.equal((await call('/health',{auth:null})).status,200);
  const result = await call('/books?limit=100',{auth:null});
  assert.equal(result.status,200);
  assert.ok(result.books.length > 0);
  // New imports may have no chapters yet and can displace completed books from page one.
  const [fixture] = await query("SELECT novel_id FROM chapters WHERE content IS NOT NULL AND content<>'' ORDER BY id LIMIT 1");
  novel = (await call(`/books/macthu-book-${fixture.novel_id}`,{auth:null})).data;
  assert.match(novel.id,/^macthu-book-/);
  assert.match(novel.title,/[\p{L}]/u);
  assert.equal((await call('/books?filter[keyword]=%27%20OR%201%3D1--',{auth:null})).books.length,0);
  assert.equal((await call('/books/ranks?filter[book_id]='+novel.id,{auth:null})).status,200);
});
test('all chapter pages and plain UTF-8 content are available',async () => {
  const ids = new Set();
  let page = 1;
  do {
    const result = await call(`/chapters?book_id=${novel.id}&limit=1000&page=${page}`,{auth:null});
    assert.equal(result.status,200);
    assert.ok(result.chapters.every(row => !('content' in row)));
    chapter ||= result.chapters[0];
    result.chapters.forEach(row => ids.add(row.id));
    page = result.pagination.next;
  } while (page);
  assert.equal(ids.size,novel.chapter_count);
  const pagePath='/chapters?book_id='+novel.id+'&limit=100&page=1';
  const legacy=await call(pagePath,{auth:null});
  const compact=await call(pagePath+'&view=compact',{auth:null});
  assert.equal(compact.status,200);
  assert.deepEqual(compact.data,legacy.chapters);
  assert.deepEqual(compact.pagination,legacy.pagination);
  assert.equal('chapters' in compact,false);
  assert.ok(compact.data.length>0);
  const detail = await call(`/chapters/${chapter.id}`,{auth:null});
  assert.equal(detail.status,200);
  assert.equal(detail.data.content_format,'plain');
  assert.ok(detail.data.content.length > 20);
  assert.equal(detail.data.book_id,novel.id);
});

test('ranking types return source books ordered by the requested metric',async () => {
  const [{total}] = await query('SELECT COUNT(*) AS total FROM novels');
  for (const [type,metric] of [['view','view_count'],['vote','vote_count'],['like','like_count']]) {
    const result = await call(`/books/ranking?type=${type}&gender=1&kind=1&limit=20`,{auth:null});
    assert.equal(result.status,200);
    assert.equal(result.pagination.total,Number(total));
    assert.ok(result.books.length > 0);
    assert.ok(result.books.every((book,index) => index === 0 || result.books[index-1][metric] >= book[metric]));
    const next = await call(`/books/ranking?type=${type}&limit=20&page=2`,{auth:null});
    assert.ok(next.books.every(book => !result.books.some(first => first.id === book.id)));
  }
  const filtered = await call('/books?filter[type]=paid',{auth:null});
  assert.equal(filtered.books.length,0);
});

test('book descriptions match the source database in detail and catalog responses',async () => {
  const [source] = await query("SELECT id,description FROM novels WHERE CHAR_LENGTH(TRIM(description))>0 ORDER BY id LIMIT 1");
  assert.ok(source,'Expected an existing book description in the source database');
  const detail = await call(`/books/macthu-book-${source.id}`,{auth:null});
  assert.equal(detail.status,200);
  assert.equal(detail.data.description,source.description);
  const catalog = await call('/books?limit=100',{auth:null});
  const ids = catalog.books.map(book => Number(book.id.replace('macthu-book-','')));
  const rows = await query(`SELECT id,description FROM novels WHERE id IN (${ids.map(() => '?').join(',')})`,ids);
  for (const book of catalog.books) {
    const row = rows.find(item => `macthu-book-${item.id}` === book.id);
    assert.equal(book.description,row.description || '');
  }
});
test('compact cards preserve full detail descriptions and gzip keeps JSON readable',async()=>{
  const path=`/books?filter[keyword]=${encodeURIComponent(novel.title)}&limit=20`;
  const legacy=await call(path,{auth:null});
  const compact=await call(`${path}&view=card`,{auth:null});
  assert.ok(compact.catalog_ttl_ms>=0 && compact.catalog_ttl_ms<=30000);
  assert.ok(legacy.books.some(book=>book.id===novel.id));
  assert.equal(compact.books,undefined);
  const card=compact.data.find(book=>book.id===novel.id);
  assert.ok(card); assert.equal(card.description,undefined);
  assert.equal(card.description_preview,novel.description.slice(0,300));
  const detail=await call(`/books/${novel.id}`,{auth:null});
  assert.equal(detail.data.description,novel.description);
  const response=await fetch(`${base}/books?view=card&limit=20`,{headers:{'Accept-Encoding':'gzip'}});
  assert.equal(response.headers.get('content-encoding'),'gzip');
  assert.equal((await response.json()).data.length,20);
  const uncompressed=await fetch(`${base}/books?view=card&limit=20`,{headers:{'Accept-Encoding':'gzip;q=0'}});
  assert.equal(uncompressed.headers.get('content-encoding'),null); await uncompressed.arrayBuffer();
});

test('chapter-count filters and sorting use exact chapter statistics',async()=>{
  const result=await call('/books?view=card&sort=-chapter_count&limit=10',{auth:null});
  assert.equal(result.status,200);
  assert.ok(result.data.every((book,index)=>index===0 || result.data[index-1].chapter_count>=book.chapter_count));
  for(const book of result.data) {
    const [{count}]=await query('SELECT COUNT(*) AS count FROM chapters WHERE novel_id=?',[Number(book.id.replace('macthu-book-',''))]);
    assert.equal(book.chapter_count,Number(count));
  }
  const count=result.data[0].chapter_count;
  const filtered=await call(`/books?view=card&filter[chapter]=${count},${count}&sort=-chapter_count&limit=10`,{auth:null});
  assert.equal(filtered.status,200);
  assert.ok(filtered.data.length>0);
  assert.ok(filtered.data.every(book=>book.chapter_count===count));
});

test('registration/login issue sessions and reject wrong passwords',async () => {
  const result = await call('/auth/register',{method:'POST',auth:null,body:{email:emails[0],password,name:'Kiểm thử API',isactive:true}});
  assert.equal(result.status,200);
  token = result.data.token;
  assert.ok(token);
  assert.equal(result.data.user.name,'Kiểm thử API');
  assert.equal(result.data.user.isactive,false);
  assert.ok(!('password_hash' in result.data.user));
  assert.equal((await call('/auth/register',{method:'POST',auth:null,body:{email:emails[0],password}})).status,409);
  assert.equal((await call('/auth/login',{method:'POST',auth:null,body:{email:emails[0],password:'wrong-password'}})).status,401);
  const login = await call('/auth/login',{method:'POST',auth:null,body:{email:emails[0],password}});
  assert.equal(login.status,200);
  assert.equal(login.data.user.isactive,false);
  token = login.data.token;
  refreshToken = login.data.refresh_token;
  otherToken = (await call('/auth/register',{method:'POST',auth:null,body:{email:emails[1],password}})).data.token;
});

test('malformed requests return generic messages, with no-store and browser restrictions',async()=>{
  const response=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"password":"private-fixture" trailing'});
  assert.equal(response.status,400);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.equal(response.headers.get('x-frame-options'),'DENY');
  assert.deepEqual(await response.json(),{success:false,message:'Yêu cầu không hợp lệ.'});
});

test('account changes confirm the exact password and revoke other sessions',async()=>{
  const original = 'account-'+randomUUID()+'@example.invalid';
  const changed = 'new-'+randomUUID()+'@example.invalid';
  const credentials={email:original,password:'  Reader password with spaces  '};
  const post=(path,auth,body)=>call(path,{auth,body,method:'POST'});
  try {
    const created=await post('/auth/register',null,credentials);
    const login=await post('/auth/login',null,credentials);
    assert.equal(login.status,200);
    const current=login.data.token;
    assert.equal((await post('/account/security',current,{email:changed})).status,422);
    assert.equal((await post('/auth/destroy',current,{current_password:'different'})).status,403);
    assert.equal((await call('/account',{auth:current})).data.email,original);
    const confirmation={current_password:credentials.password};
    assert.equal((await post('/account/security',current,{email:changed,...confirmation})).status,200);
    assert.equal((await call('/account',{auth:created.data.token})).status,401);
    assert.equal((await call('/account',{auth:current})).data.email,changed);
    const nextPassword='New password after email change';
    assert.equal((await post('/auth/change-password',current,{old_password:credentials.password,new_password:nextPassword})).status,200);
    assert.equal((await post('/auth/destroy',current,confirmation)).status,403);
    assert.equal((await post('/auth/destroy',current,{current_password:nextPassword})).status,200);
    assert.equal((await call('/account',{auth:current})).status,401);
  } finally {
    await query('DELETE FROM nf_users WHERE email IN (?,?)',[original,changed]);
  }
});
test('all voice routes require a valid session and current activation including legacy clients',async () => {
  const hash='a'.repeat(64);
  for (const path of ['/tts/voices','/tts/access','/tts/jobs','/tts/jobs/batch','/tts/jobs/'+hash,
    '/tts/audio/'+hash,'/tts/audio/'+hash+'.m4a']) {
    const method=['/tts/jobs','/tts/jobs/batch'].includes(path)?'POST':'GET';
    const body=method==='POST'?{chapter_id:chapter.id,isactive:true}:undefined;
    for (const auth of [null,'x'.repeat(43),token]) {
      const denied=await call(path,{auth,method,body});
      assert.equal(denied.status,auth===token?403:401,path);
      assert.equal(denied.message,auth===token
        ? 'Hãy liên hệ Zalo 8434333196 để kích hoạt tài khoản.'
        : 'Vui lòng đăng nhập để nghe truyện.');
    }
  }
  assert.equal((await call('/account',{method:'PATCH',body:{isactive:true}})).data.isactive,false);
  await query('UPDATE nf_users SET isactive=1 WHERE email=?',[emails[0]]);
  try {
    assert.equal((await call('/account')).data.isactive,true);
    assert.equal((await call('/tts/access')).status,200);
    assert.equal((await call('/tts/jobs/'+hash)).status,404);
    assert.equal((await call('/tts/access',{auth:otherToken})).status,403);
  } finally {
    await query('UPDATE nf_users SET isactive=0 WHERE email=?',[emails[0]]);
  }
  assert.equal((await call('/tts/access')).status,403);
});
test('bookmarks and reading offsets persist and remain private to the account',async () => {
  assert.equal((await call('/bookmarks',{auth:null})).status,401);
  assert.equal((await call('/bookmarks',{method:'POST',body:{book_id:novel.id}})).status,200);
  assert.equal((await call('/bookmarks')).bookmarks[0].book.id,novel.id);
  const timestamp = new Date(Date.now()-1000).toISOString();
  const body = {book_id:novel.id,chapter_id:chapter.id,scroll_offset:1823,scroll_percent:0.625,updated_at:timestamp};
  assert.equal((await call('/readings',{method:'POST',body})).status,200);
  // A stale offline save must not replace a newer position.
  await call('/readings',{method:'POST',body:{...body,scroll_offset:10,scroll_percent:0.01,updated_at:'2020-01-01T00:00:00.000Z'}});
  const login = await call('/auth/login',{method:'POST',auth:null,body:{email:emails[0],password}});
  const entry = (await call('/readings',{auth:login.data.token})).readings[0];
  assert.equal(entry.chapter_id,chapter.id);
  assert.equal(entry.scroll_offset,1823);
  assert.equal(entry.scroll_percent,0.625);
  assert.equal(entry.book.id,novel.id);
  assert.equal((await call('/readings',{auth:otherToken})).readings.length,0);
  assert.equal((await call('/bookmarks',{auth:otherToken})).bookmarks.length,0);
  const otherBook = (await call('/books?limit=100')).books.find(row => row.id !== novel.id);
  if (otherBook) assert.equal((await call('/readings',{method:'POST',body:{...body,book_id:otherBook.id}})).status,404);
  assert.equal((await call('/bookmarks',{method:'DELETE',body:{book_id:novel.id}})).status,200);
  assert.equal((await call('/bookmarks')).bookmarks.length,0);
  assert.equal((await call('/readings')).readings.length,1);
});
test('restarting the API preserves sessions and the exact reading position', {skip:Boolean(process.env.TEST_API_URL)}, async () => {
  child.kill();
  await once(child,'exit');
  await startTestServer();
  assert.equal((await call('/account')).status,200);
  const entry = (await call('/readings')).readings[0];
  assert.equal(entry.chapter_id,chapter.id);
  assert.equal(entry.scroll_offset,1823);
  assert.equal(entry.scroll_percent,0.625);
});
test('comments, reviews, ratings, tickets and task rewards use durable records',async () => {
  assert.equal((await call('/comments',{method:'POST',body:{book_id:novel.id,content:'Bình luận kiểm thử'}})).status,200);
  const comments = await call('/comments?book_id='+novel.id);
  assert.equal(comments.status,200);
  assert.ok(comments.comments.some(row => row.content === 'Bình luận kiểm thử'));
  assert.equal((await call('/reviews',{method:'POST',body:{book_id:novel.id,content:'Đánh giá kiểm thử',score_overall:5,score_character:4,score_world:5,score_story:4}})).status,200);
  assert.equal((await call('/reviews?book_id='+novel.id)).reviews.length >= 1,true);
  assert.equal((await call('/translate_rate',{method:'POST',body:{book_id:novel.id,chapter_id:chapter.id,rate:4}})).status,200);
  assert.equal((await call('/tickets',{method:'POST',body:{subject:'Kiểm thử',content:'Nội dung hỗ trợ'}})).status,200);
  assert.equal((await call('/tickets')).tickets.length,1);
  const results = await Promise.all([1,2].map(() => call('/my-tasks',{method:'POST',body:{task_id:'daily-login'}})));
  assert.deepEqual(results.map(row => row.status).sort(),[200,409]);
  assert.equal((await call('/auth/balance')).data.score,10);
});
test('refresh tokens rotate, logout revokes access, impersonation is denied',async () => {
  assert.equal((await call('/users/impersonate',{method:'POST',body:{user_id:'1'}})).status,403);
  const renew = () => call('/auth/refresh',{method:'POST',auth:null,body:{refresh_token:refreshToken}});
  const results = await Promise.all([renew(),renew()]);
  assert.deepEqual(results.map(result=>result.status).sort(),[200,401]);
  const refreshed = results.find(result=>result.status===200);
  assert.equal((await call('/account')).status,401);
  token = refreshed.data.token;
  assert.equal((await call('/account')).status,200);
  assert.equal((await call('/auth/refresh',{method:'POST',auth:null,body:{refresh_token:refreshToken}})).status,401);
  assert.equal((await call('/auth/logout',{method:'POST'})).status,200);
  assert.equal((await call('/account')).status,401);
});

test('genre and school use separate namespaces and intersect before pagination',async()=>{
  const {data:{facets}}=await call('/books/options',{auth:null});
  assert.ok(facets.genre.includes('Tiên Hiệp'));
  assert.ok(facets.school.includes('Hệ Thống'));
  const paths=[
    new URLSearchParams({'filter[genre]':'Tiên Hiệp','filter[school]':'Hệ Thống'}),
    new URLSearchParams({'filter[genres.id]':'2','filter[tags.id]':'57'}),
  ];
  const [current,legacy]=await Promise.all(paths.map(params=>call('/books?limit=4&'+params,{auth:null})));
  assert.equal(current.status,200);
  assert.ok(current.books.length);
  assert.deepEqual(current.books.map(book=>book.id),legacy.books.map(book=>book.id));
  assert.equal(current.pagination.total,legacy.pagination.total);
  for (const book of current.books) {
    const labels=book.genres.map(genre=>genre.name);
    assert.ok(labels.includes('Tiên Hiệp') && labels.includes('Hệ Thống'));
  }
});
