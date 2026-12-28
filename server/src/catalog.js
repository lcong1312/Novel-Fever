import {Router} from 'express';
import {catalogFacets,genderOf,genderSql,genreId,genreName,hasLabel,kindOf,kindSql,labelsOf,tagId,tagName} from './catalogFacets.js';
import {coverRoot,coverUrl,localCover} from './covers.js';
import {query,transaction} from './db.js';
import {CATALOG_TTL_MS,ChapterMetrics,publicCatalogCache} from './catalogCache.js';
import {assert, bookId, chapterId, filter, id, ok, pageOf, pagination} from './utils.js';

export const catalog = Router();

export function invalidateImportedCatalog() {
  publicCatalogCache.invalidate();
  chapterMetrics.invalidate();
  latestMetrics.invalidate();
}

const chapterStats = `(SELECT COUNT(*) FROM chapters c FORCE INDEX(idx_novel) WHERE c.novel_id=n.id) AS chapter_count,
    (SELECT c.pos FROM chapters c WHERE c.novel_id=n.id ORDER BY c.pos DESC LIMIT 1) AS latest_index`;
// Bound server-side execution too: a disconnected client must not leave an
// abandoned full-index scan competing with the next refresh (MariaDB 10.4).
// Range filters and count sorting need only the narrower novel_id index.
// Keep count and MAX(pos) in one snapshot when sorting by the actual last position.
const chapterMetrics=new ChapterMetrics(()=>query(`SET STATEMENT max_statement_time=15 FOR
  SELECT novel_id,COUNT(*) AS chapter_count FROM chapters FORCE INDEX(idx_novel) GROUP BY novel_id`));
const latestMetrics=new ChapterMetrics(()=>query(`SET STATEMENT max_statement_time=15 FOR
  SELECT novel_id,COUNT(*) AS chapter_count,MAX(pos) AS latest_index
  FROM chapters FORCE INDEX(uq_novel_pos) GROUP BY novel_id`));
export function startCatalogMaintenance() {
  // A full-catalog chapter sort/filter needs a snapshot; ordinary lists never do.
  // Stop refreshing it after that feature has been idle to avoid constant disk scans.
  const refresh=()=>{
    for (const metrics of [chapterMetrics,latestMetrics]) {
      if (metrics.snapshot && Date.now()-metrics.lastUsed<60000)
        void metrics.refresh().catch(error=>console.error('Chapter metrics refresh:',error.code || error.message));
    }
  };
  const timer=setInterval(refresh,20000); timer.unref();
  return ()=>clearInterval(timer);
}
// Hydration runs only AFTER the small page of IDs has been selected.
export async function getNovelsByIds(ids,{card=false}={}) {
  if (!ids.length) return new Map();
  const rows=await query(`SELECT n.id,n.slug,n.title,n.author,n.source,n.cover,n.cover_path,n.translated_pct,n.status,n.genres,n.last_sync,n.added_at,
    ${card ? 'LEFT(n.description,300) AS description_preview' : 'n.description'},
    ${chapterStats},
    COALESCE(s.views,0) AS view_count,COALESCE(s.votes,0) AS vote_count,
    (SELECT AVG(JSON_VALUE(r.payload,'$.score')) FROM nf_records r WHERE r.kind='review' AND r.target=CONCAT('macthu-book-',n.id)) AS review_score,
    (SELECT COUNT(*) FROM nf_records r WHERE r.kind='like' AND r.target=CONCAT('book:macthu-book-',n.id)) AS like_count
    FROM novels n LEFT JOIN nf_book_stats s ON n.id=s.novel_id WHERE n.id IN (${ids.map(()=>'?').join(',')})`,ids);
  return new Map(rows.map(row=>[Number(row.id),row]));
}
export function normalizeBook(row) {
  return {id:bookId(row.id),slug:row.slug,name:row.title,title:row.title,source:row.source,
    author:{id:row.author,name:row.author},author_name:row.author,cover:coverUrl(row),has_local_cover:Boolean(localCover(row.cover_path)),
    ...('description_preview' in row ? {description_preview:row.description_preview || ''} : {description:row.description || ''}),
    status_name:row.status || 'Chưa phân loại',status:!row.status ? null : /hoàn|hoan|complete/i.test(row.status) ? 2 : /dừng|dung|pause/i.test(row.status) ? 3 : 1,
    kind:({'Chuyển ngữ':1,'Sáng tác':2})[kindOf(row)],kind_name:kindOf(row),
    sex:({'Truyện nam':1,'Truyện nữ':2})[genderOf(row)],sex_name:genderOf(row),price:0,
    genres:labelsOf(row).map(name=>({id:genreId(name),name})),
    chapter_count:Number(row.chapter_count || 0),latest_index:Number(row.latest_index || 0),
    new_chap_at:row.last_sync || row.added_at,updated_at:row.last_sync || row.added_at,
    review_score:Number(row.review_score || 0),view_count:Number(row.view_count || 0),vote_count:Number(row.vote_count || 0),like_count:Number(row.like_count || 0)};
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
  if (req.query.readable === '1') {
    conditions.push('EXISTS (SELECT 1 FROM chapters c WHERE c.novel_id=n.id)');
  }
  const keyword = filter(req,'keyword');
  if (keyword) {
    conditions.push('(n.title LIKE ? OR n.author LIKE ?)');
    const value = `%${String(keyword).slice(0,200)}%`; args.push(value,value);
  }
  const author = filter(req,'author_id') || filter(req,'author');
  if (author) { conditions.push('n.author=?'); args.push(String(author)); }
  const selected=key=>String(filter(req,key) || '').split(',').map(v=>v.trim()).filter(Boolean);
  for (const [key,column,legacy] of [
    ['status',"COALESCE(NULLIF(n.status,''),'Chưa phân loại')",{1:'Còn tiếp',2:'Hoàn thành',3:'Tạm dừng'}],
    ['kind',kindSql,{1:'Chuyển ngữ',2:'Sáng tác'}],
    ['gender',genderSql,{1:'Truyện nam',2:'Truyện nữ'}],
  ]) {
    const values=selected(key);
    // Older ranking screens always send the default audience and catalog kind.
    if (req.path==='/books/ranking' && ['kind','gender'].includes(key) && values.includes('1')) continue;
    if (values.length) {
      conditions.push(`${column} IN (${values.map(()=>'?').join(',')})`);
      args.push(...values.map(v=>legacy[v] || v));
    }
  }
  for (const [key,resolveName] of [['genres.id',genreName],['tags.id',tagName],...['genre','character','world','school'].map(key=>[key,v=>v])]) {
    const values=selected(key);
    if (values.length) {
      conditions.push('('+values.map(()=>hasLabel).join(' OR ')+')');
      args.push(...values.map(resolveName));
    }
  }
  const type = req.path === '/books/ranking' ? req.query['filter[type]'] : filter(req,'type');
  if (type && !String(type).split(',').some(v=>['free','Miễn phí'].includes(v))) conditions.push('1=0');
  const bounds=selected('chapter').map(Number);
  const chapterRanges=[];
  for (let i=0;i+1<bounds.length;i+=2) chapterRanges.push([bounds[i],bounds[i+1]]);
  const days=Math.max(0,...selected('date').map(Number).filter(Number.isFinite));
  if (days>0) { conditions.push('n.added_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL ? DAY)'); args.push(Math.min(3650,days)); }
  if (req.path === '/books/suggests' && req.query.book_id) { conditions.push('n.id<>?'); args.push(id(req.query.book_id)); }
  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  const sorts = {'-new_chap_at':'n.last_sync DESC,n.id DESC','-created_at':'n.added_at DESC,n.id DESC',
    '-published_at':'n.added_at DESC,n.id DESC','-view_count':'COALESCE(s.views,0) DESC,n.id DESC',
    '-vote_count':'COALESCE(s.votes,0) DESC,n.id DESC',name:'n.title ASC,n.id ASC','books.name':'n.title ASC,n.id ASC','-id':'n.id DESC'};
  const rankingSorts = {view:'COALESCE(s.views,0)',vote:'COALESCE(s.votes,0)',like:'COALESCE(l.like_count,0)',gift:'COALESCE(s.gifts,0)'};
  const rankingSort = Object.hasOwn(rankingSorts,req.query.type) && rankingSorts[req.query.type];
  const isRanking=req.path==='/books/ranking';
  const period="created_at >= UTC_DATE() - INTERVAL 6 DAY";
  const aggregates={
    '-weekly_view_count':'SELECT novel_id,SUM(views) AS metric FROM nf_daily_views WHERE day >= UTC_DATE() - INTERVAL 6 DAY GROUP BY novel_id',
    '-bookmark_count':'SELECT novel_id,COUNT(*) AS metric FROM nf_library WHERE bookmarked=1 GROUP BY novel_id',
    '-weekly_vote_count':`SELECT target,SUM(JSON_VALUE(payload,'$.amount')) AS metric FROM nf_records WHERE kind='vote' AND ${period} GROUP BY target`,
    '-comment_count':"SELECT JSON_VALUE(payload,'$.book_id') AS target,COUNT(*) AS metric FROM nf_records WHERE kind='comment' GROUP BY target",
    '-weekly_comment_count':`SELECT JSON_VALUE(payload,'$.book_id') AS target,COUNT(*) AS metric FROM nf_records WHERE kind='comment' AND ${period} GROUP BY target`,
    '-review_score':"SELECT target,COUNT(*) AS metric FROM nf_records WHERE kind='review' GROUP BY target",
    review_score:"SELECT target,AVG(JSON_VALUE(payload,'$.score')) AS metric FROM nf_records WHERE kind='review' GROUP BY target",
  };
  const aggregate=Object.hasOwn(aggregates,req.query.sort) && aggregates[req.query.sort];
  let join='';
  if (aggregate) {
    const byId=['-weekly_view_count','-bookmark_count'].includes(req.query.sort);
    join=` LEFT JOIN (${aggregate}) m ON ${byId?'m.novel_id=n.id':"m.target=CONCAT('macthu-book-',n.id)"}`;
    sorts[req.query.sort]='COALESCE(m.metric,0) DESC,n.id DESC';
  }
  if (['-view_count','-vote_count'].includes(req.query.sort) || isRanking) join+=' LEFT JOIN nf_book_stats s ON n.id=s.novel_id';
  if (isRanking && req.query.type==='like') join+=" LEFT JOIN (SELECT target,COUNT(*) AS like_count FROM nf_records WHERE kind='like' GROUP BY target) l ON l.target=CONCAT('book:macthu-book-',n.id)";
  const countSort=['-chapter_count','-latest_index'].includes(req.query.sort);
  const order = isRanking && rankingSort ? `${rankingSort} DESC,n.id DESC`
    : Object.hasOwn(sorts,req.query.sort) ? sorts[req.query.sort] : sorts['-new_chap_at'];
  let ids,total,metrics,validUntil=requestedAt+CATALOG_TTL_MS;
  if (chapterRanges.length || countSort) {
    metrics=await (req.query.sort==='-latest_index' ? latestMetrics : chapterMetrics).get();
    validUntil=Math.min(validUntil,metrics.asOf+CATALOG_TTL_MS);
    const candidates=await query(`SELECT n.id FROM novels n${join}${where} ORDER BY ${order}`,args);
    let matching=candidates.filter(row=>{
      const count=metrics.values.get(Number(row.id))?.chapter_count || 0;
      return !chapterRanges.length || chapterRanges.some(([min,max])=>count>=min && count<=max);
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
catalog.get('/books/featured',async (_req,res)=>{
  const books=await publicCatalogCache.remember('featured',async()=>{
    const rows=await getNovelsByIds([19,22,26],{card:true});
    return [...rows.values()].filter(row=>row.chapter_count>0).map(normalizeBook);
  });
  ok(res,books);
});
catalog.get('/books/options',async (_req,res)=>{
  const facets=await publicCatalogCache.remember('facets',async()=>catalogFacets(await query('SELECT DISTINCT genres,status,(translated_pct>0) AS translated_pct FROM novels')));
  ok(res,{status:[{id:1,name:'Còn tiếp'},{id:2,name:'Hoàn thành'},{id:3,name:'Tạm dừng'}],kind:[{id:1,name:'Chuyển ngữ'}],type:[{id:'free',name:'Miễn phí'}],facets});
});
catalog.get(['/genres','/tags'],async (req,res)=>{
  const names=await publicCatalogCache.remember('genres',async()=>[...new Set((await query('SELECT DISTINCT genres FROM novels')).flatMap(labelsOf))].sort());
  ok(res,names.map(name=>({id:req.path==='/tags'?tagId(name):genreId(name),name})));
});
catalog.get('/covers/:id',async (req,res,next)=>{
  const [row]=await query('SELECT cover,cover_path FROM novels WHERE id=?',[id(req.params.id)]);
  const path=localCover(row?.cover_path);
  const fallback=()=>res.redirect(302,'/reader-icon.png');
  if (req.query.local==='1' && !path) return fallback();
  if (!path) return res.sendStatus(404);
  res.set('Cache-Control','public, max-age=86400');
  res.sendFile(path,{root:coverRoot},error=>{
    if (!error) return;
    if (!res.headersSent && error.status===404 && req.query.local==='1') {
      res.set('Cache-Control','no-store');
      return fallback();
    }
    if (!res.headersSent && error.status===404 && /^https?:\/\//i.test(row.cover)) return res.redirect(row.cover);
    next(error);
  });
});
async function recordView(novelId) {
  await transaction(async connection=>{
    await query('INSERT INTO nf_book_stats (novel_id,views) VALUES (?,1) ON DUPLICATE KEY UPDATE views=views+1',[novelId],connection);
    await query('INSERT INTO nf_daily_views (novel_id,day,views) VALUES (?,UTC_DATE(),1) ON DUPLICATE KEY UPDATE views=views+1',[novelId],connection);
  });
}
// The reader URL uses a zero-based position in the sorted table of contents.
// Select just the indexed ID at that offset, then fetch a single chapter body.
catalog.get('/reader/books/:book/chapters/:offset',async (req,res)=>{
  const novelId=id(req.params.book);
  const offset=req.params.offset;
  assert(/^(0|[1-9]\d{0,6})$/.test(offset),400,'Vị trí chương không hợp lệ.');
  const [row]=await query(`SELECT c.id,c.novel_id,c.pos,c.title,c.words,c.fetched_at,c.content,
    n.title AS book_title,n.author,n.genres,n.cover_path,
    (SELECT COUNT(*) FROM chapters WHERE novel_id=n.id) AS chapter_count
    FROM novels n JOIN chapters c ON c.novel_id=n.id
    WHERE n.id=? AND c.id=(SELECT id FROM chapters WHERE novel_id=? ORDER BY pos LIMIT 1 OFFSET ${Number(offset)})`,
    [novelId,novelId]);
  assert(row?.content,404,'Không tìm thấy nội dung chương này.');
  await recordView(novelId);
  ok(res,{
    book:{id:bookId(novelId),title:row.book_title,author_name:row.author,
      genres:labelsOf(row).map(name=>({name})),chapter_count:Number(row.chapter_count),
      has_local_cover:Boolean(localCover(row.cover_path))},
    chapter:{...normalizeChapter(row),content:row.content},
  });
});
catalog.get('/books/:id',async (req,res) => {
  const row = await getNovel(req.params.id);
  await recordView(row.id);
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
  const [total, chapters] = await Promise.all([
    publicCatalogCache.remember(`chapter-count:${novelId}`,async()=>Number((await query('SELECT COUNT(*) AS total FROM chapters WHERE novel_id=?',[novelId]))[0].total)),
    publicCatalogCache.remember(`chapter-page:${novelId}:${paging.limit}:${paging.page}`,async()=>{
      const rows = await query(`SELECT id,novel_id,pos,title,words,fetched_at FROM chapters
        WHERE novel_id=? ORDER BY pos ASC LIMIT ${paging.limit} OFFSET ${paging.offset}`,[novelId]);
      return rows.map(normalizeChapter);
    }),
  ]);
  // Keep the historical alias for older apps. New readers only decode one copy.
  ok(res,chapters,{...(req.query.view==='compact' ? {} : {chapters}),pagination:pagination(total,paging)});
});
async function chapterDetail(req,res) {
  const [row] = await query('SELECT id,novel_id,pos,title,words,fetched_at,content FROM chapters WHERE id=?',[id(req.params.id || req.query.chapter_id,'chapter')]);
  assert(row,404,'Không tìm thấy chương.');
  assert(row.content,404,'Chương này chưa có nội dung trong dữ liệu local.');
  ok(res,{...normalizeChapter(row),content:row.content,content_format:'plain'});
}
catalog.get('/chapters/:id',chapterDetail);
catalog.get('/chapter_detail',chapterDetail);
