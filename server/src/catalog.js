import {Router} from 'express';
import {readFile} from 'node:fs/promises';
import {query} from './db.js';
import {CATALOG_TTL_MS,ChapterMetrics,publicCatalogCache} from './catalogCache.js';
import {assert, bookId, chapterId, filter, id, ok, pageOf, pagination} from './utils.js';

export const catalog = Router();
const taxonomy = JSON.parse(await readFile(new URL('./taxonomy.json',import.meta.url),'utf8'));
// Bound server-side execution too: a disconnected client must not leave an
// abandoned full-index scan competing with the next refresh (MariaDB 10.4).
const chapterMetrics=new ChapterMetrics(()=>query('SET STATEMENT max_statement_time=15 FOR SELECT novel_id,COUNT(*) AS chapter_count,MAX(pos) AS latest_index FROM chapters GROUP BY novel_id'));
export function startCatalogMaintenance() {
  // A full-catalog chapter sort/filter needs a snapshot; ordinary lists never do.
  // Stop refreshing it after that feature has been idle to avoid constant disk scans.
  const refresh=()=>{
    if (chapterMetrics.snapshot && Date.now()-chapterMetrics.lastUsed<60000)
      void chapterMetrics.refresh().catch(error=>console.error('Chapter metrics refresh:',error.code || error.message));
  };
  const timer=setInterval(refresh,20000); timer.unref();
  return ()=>clearInterval(timer);
}
// Hydration runs only AFTER the small page of IDs has been selected.
export async function getNovelsByIds(ids,{card=false}={}) {
  if (!ids.length) return new Map();
  const rows=await query(`SELECT n.id,n.slug,n.title,n.author,n.cover,n.status,n.genres,n.last_sync,n.added_at,
    ${card ? 'LEFT(n.description,300) AS description_preview' : 'n.description'},
    COALESCE(s.views,0) AS view_count,COALESCE(s.votes,0) AS vote_count,
    (SELECT COUNT(*) FROM nf_records r WHERE r.kind='like' AND r.target=CONCAT('book:macthu-book-',n.id)) AS like_count
    FROM novels n LEFT JOIN nf_book_stats s ON n.id=s.novel_id WHERE n.id IN (${ids.map(()=>'?').join(',')})`,ids);
  const counts=await query(`SELECT novel_id,COUNT(*) chapter_count,MAX(pos) latest_index
    FROM chapters FORCE INDEX (uq_novel_pos) WHERE novel_id IN (${ids.map(()=>'?').join(',')}) GROUP BY novel_id`,ids);
  const metrics=new Map(counts.map(row=>[Number(row.novel_id),row]));
  return new Map(rows.map(row=>[Number(row.id),{...row,...(metrics.get(Number(row.id)) || {chapter_count:0,latest_index:0})}]));
}
const genresOf = row => (row.genres || '').split(/[,;|]/).map(s => s.trim()).filter(Boolean);
export function normalizeBook(row) {
  return {id:bookId(row.id),slug:row.slug,name:row.title,title:row.title,
    author:{id:row.author,name:row.author},author_name:row.author,cover:row.cover,
    ...('description_preview' in row ? {description_preview:row.description_preview || ''} : {description:row.description || ''}),
    status_name:row.status,status:/hoàn|hoan|complete/i.test(row.status) ? 2 : /dừng|dung|pause/i.test(row.status) ? 3 : 1,
    kind:1,kind_name:'Chuyển ngữ',sex:1,price:0,
    genres:genresOf(row).map(name => ({id:Object.entries(taxonomy).find(([,v]) => v === name)?.[0] || name,name})),
    chapter_count:Number(row.chapter_count || 0),latest_index:Number(row.latest_index || 0),
    new_chap_at:row.last_sync || row.added_at,updated_at:row.last_sync || row.added_at,
    view_count:Number(row.view_count || 0),vote_count:Number(row.vote_count || 0),like_count:Number(row.like_count || 0)};
}
export async function getNovel(value) {
  const novelId = id(value);
  const row = (await getNovelsByIds([novelId])).get(novelId);
  assert(row,404,'Không tìm thấy truyện.');
  return row;
}
export async function getChapterRow(value, novelId) {
  const [row] = await query('SELECT id,novel_id,pos,title,words,fetched_at FROM chapters WHERE id=?',[id(value,'chapter')]);
  assert(row && (novelId === undefined || row.novel_id === novelId),404,'Không tìm thấy chương thuộc truyện này.');
  return row;
}
function normalizeChapter(row) {
  return {id:chapterId(row.id),book_id:bookId(row.novel_id),name:row.title,index:row.pos,
    created_at:row.fetched_at,price:0,status:'published',words:row.words};
}
async function loadList(req) {
  const requestedAt=Date.now();
  const paging = pageOf(req);
  const conditions = []; const args = [];
  const keyword = filter(req,'keyword');
  if (keyword) {
    conditions.push('(n.title LIKE ? OR n.author LIKE ?)');
    const value = `%${String(keyword).slice(0,200)}%`; args.push(value,value);
  }
  const author = filter(req,'author_id') || filter(req,'author');
  if (author) { conditions.push('n.author=?'); args.push(String(author)); }
  const status = filter(req,'status');
  if (status) {
    const states = String(status).split(',').map(s => ({1:'Còn tiếp',2:'Hoàn thành',3:'Tạm dừng'})[s]).filter(Boolean);
    if (states.length) { conditions.push(`n.status IN (${states.map(() => '?').join(',')})`); args.push(...states); }
  }
  const genre = filter(req,'genres.id') || filter(req,'tags.id') || filter(req,'genre');
  if (genre) {
    const names = String(genre).split(',').map(v => taxonomy[v] || v).slice(0,20);
    conditions.push(`(${names.map(() => 'n.genres LIKE ?').join(' OR ')})`);
    args.push(...names.map(v => `%${v}%`));
  }
  for (const [key, supported] of [['kind','1'],['gender','1']]) {
    if (filter(req,key) && !String(filter(req,key)).split(',').includes(supported)) conditions.push('1=0');
  }
  const type = req.path === '/books/ranking' ? req.query['filter[type]'] : filter(req,'type');
  if (type && !String(type).split(',').includes('free')) conditions.push('1=0');
  const chapter = filter(req,'chapter');
  let chapterBounds;
  if (chapter) {
    const bounds = String(chapter).split(',').map(Number);
    if (bounds.length >= 2 && bounds.every(Number.isFinite)) {
      chapterBounds=[Math.min(...bounds),Math.max(...bounds)];
    }
  }
  const days = Number(filter(req,'date'));
  if (Number.isFinite(days) && days > 0) { conditions.push('n.added_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY)'); args.push(Math.min(3650,days)); }
  if (req.path === '/books/suggests' && req.query.book_id) { conditions.push('n.id<>?'); args.push(id(req.query.book_id)); }
  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  const sorts = {'-new_chap_at':'n.last_sync DESC,n.id DESC','-created_at':'n.added_at DESC,n.id DESC',
    '-published_at':'n.added_at DESC,n.id DESC','-view_count':'COALESCE(s.views,0) DESC,n.id DESC',
    '-vote_count':'COALESCE(s.votes,0) DESC,n.id DESC',name:'n.title ASC,n.id ASC','books.name':'n.title ASC,n.id ASC','-id':'n.id DESC'};
  const rankingSort = {view:'COALESCE(s.views,0)',vote:'COALESCE(s.votes,0)',like:'COALESCE(l.like_count,0)',gift:'COALESCE(s.gifts,0)'}[req.query.type];
  const isRanking=req.path==='/books/ranking';
  const join=` LEFT JOIN nf_book_stats s ON n.id=s.novel_id${isRanking && req.query.type==='like' ?
    " LEFT JOIN (SELECT target,COUNT(*) AS like_count FROM nf_records WHERE kind='like' GROUP BY target) l ON l.target=CONCAT('book:macthu-book-',n.id)" : ''}`;
  const countSort=['-chapter_count','-latest_index'].includes(req.query.sort);
  const order = isRanking && rankingSort ? `${rankingSort} DESC,n.id DESC` : sorts[req.query.sort] || sorts['-new_chap_at'];
  let ids,total,metrics,validUntil=requestedAt+CATALOG_TTL_MS;
  if (chapterBounds || countSort) {
    metrics=await chapterMetrics.get();
    validUntil=Math.min(validUntil,metrics.asOf+CATALOG_TTL_MS);
    const candidates=await query(`SELECT n.id FROM novels n${join}${where} ORDER BY ${order}`,args);
    let matching=candidates.filter(row=>{
      const count=metrics.values.get(Number(row.id))?.chapter_count || 0;
      return !chapterBounds || (count>=chapterBounds[0] && count<=chapterBounds[1]);
    });
    if (countSort) {
      const field=req.query.sort==='-latest_index' ? 'latest_index' : 'chapter_count';
      matching.sort((a,b)=>(metrics.values.get(Number(b.id))?.[field] || 0)-(metrics.values.get(Number(a.id))?.[field] || 0) || Number(b.id)-Number(a.id));
    }
    total=matching.length; ids=matching.slice(paging.offset,paging.offset+paging.limit).map(row=>Number(row.id));
  } else {
    [{total}]=await query(`SELECT COUNT(*) AS total FROM novels n${where}`,args);
    ids=(await query(`SELECT n.id FROM novels n${join}${where} ORDER BY ${order} LIMIT ${paging.limit} OFFSET ${paging.offset}`,args)).map(row=>Number(row.id));
  }
  const card=req.query.view==='card';
  const hydrated=await getNovelsByIds(ids,{card});
  const books=ids.filter(value=>hydrated.has(value)).map(value=>normalizeBook(hydrated.get(value)));
  return {validUntil,body:{success:true,data:books,...(card ? {} : {books}),pagination:pagination(Number(total),paging)}};
}
async function list(req,res) {
  const key=JSON.stringify(['list',req.path,Object.entries(req.query).sort(([a],[b])=>a.localeCompare(b))]);
  const result=await publicCatalogCache.remember(key,()=>loadList(req),{expiresAt:value=>value.validUntil});
  res.json({...result.body,catalog_ttl_ms:Math.max(0,result.validUntil-Date.now())});
}
catalog.get(['/books','/books/suggests','/books/ranking','/topboxes'],list);
catalog.get('/books/options',(_req,res) => ok(res,{status:[{id:1,name:'Còn tiếp'},{id:2,name:'Hoàn thành'},{id:3,name:'Tạm dừng'}],kind:[{id:1,name:'Chuyển ngữ'}],type:[{id:'free',name:'Miễn phí'}]}));
catalog.get(['/genres','/tags'],async (_req,res) => {
  const values=await publicCatalogCache.remember('genres',async()=>{
    const rows=await query('SELECT DISTINCT genres FROM novels');
    const names=[...new Set(rows.flatMap(genresOf))].sort();
    return names.map(name=>({id:Object.entries(taxonomy).find(([,v])=>v===name)?.[0] || name,name}));
  });
  ok(res,values);
});
catalog.get('/books/:id',async (req,res) => {
  const row = await getNovel(req.params.id);
  await query('INSERT INTO nf_book_stats (novel_id,views) VALUES (?,1) ON DUPLICATE KEY UPDATE views=views+1',[row.id]);
  const book = normalizeBook(row);
  if (req.user) {
    const [entry] = await query('SELECT following FROM nf_library WHERE user_id=? AND novel_id=?',[req.user.id,row.id]);
    book.following = Boolean(entry?.following);
  }
  ok(res,book);
});
catalog.get('/chapters',async (req,res) => {
  const novelId = id(filter(req,'book_id'));
  const paging = pageOf(req,1000);
  const total=await publicCatalogCache.remember(`chapter-count:${novelId}`,async()=>Number((await query('SELECT COUNT(*) AS total FROM chapters WHERE novel_id=?',[novelId]))[0].total));
  const rows = await query(`SELECT id,novel_id,pos,title,words,fetched_at FROM chapters
    WHERE novel_id=? ORDER BY pos ASC LIMIT ${paging.limit} OFFSET ${paging.offset}`,[novelId]);
  const chapters = rows.map(normalizeChapter);
  ok(res,chapters,{chapters,pagination:pagination(Number(total),paging)});
});
async function chapterDetail(req,res) {
  const [row] = await query('SELECT id,novel_id,pos,title,words,fetched_at,content FROM chapters WHERE id=?',[id(req.params.id || req.query.chapter_id,'chapter')]);
  assert(row,404,'Không tìm thấy chương.');
  assert(row.content,404,'Chương này chưa có nội dung trong dữ liệu local.');
  ok(res,{...normalizeChapter(row),content:row.content,content_format:'plain'});
}
catalog.get('/chapters/:id',chapterDetail);
catalog.get('/chapter_detail',chapterDetail);
