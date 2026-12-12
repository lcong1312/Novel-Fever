import {Router} from 'express';
import {query} from './db.js';
import {required} from './auth.js';
import {getNovel,getNovelsByIds,getChapterRow,normalizeBook} from './catalog.js';
import {bookId,chapterId,id,number,ok,pageOf,pagination} from './utils.js';

export const library = Router();
library.use(['/bookmarks','/readings','/subscriptions','/unlocks'],required);
library.get(['/bookmarks','/readings','/subscriptions'],async (req,res) => {
  const paging = pageOf(req);
  const clause = req.path === '/readings' ? 'chapter_id IS NOT NULL' : req.path === '/subscriptions' ? 'following=1' : 'bookmarked=1';
  const [{total}] = await query(`SELECT COUNT(*) AS total FROM nf_library WHERE user_id=? AND ${clause}`,[req.user.id]);
  const rows = await query(`SELECT l.*,c.pos AS chapter_index FROM nf_library l LEFT JOIN chapters c ON c.id=l.chapter_id
    WHERE l.user_id=? AND l.${clause} ORDER BY l.updated_at DESC,l.novel_id DESC LIMIT ${paging.limit} OFFSET ${paging.offset}`,[req.user.id]);
  const novels=await getNovelsByIds(rows.map(row=>Number(row.novel_id)));
  const entries = rows.filter(row=>novels.has(Number(row.novel_id))).map(row => ({
    book:normalizeBook(novels.get(Number(row.novel_id))),book_id:bookId(row.novel_id),
    chapter_id:row.chapter_id ? chapterId(row.chapter_id) : undefined,
    chapter_index:row.chapter_index,scroll_offset:row.scroll_offset,scroll_percent:row.scroll_percent,
    bookmarked:Boolean(row.bookmarked),following:Boolean(row.following),updated_at:row.progress_updated_at || row.updated_at,
  }));
  const key = req.path.slice(1);
  ok(res,entries,{[key]:entries,pagination:pagination(Number(total),paging)});
});
library.post(['/bookmarks','/subscriptions'],async (req,res) => {
  const novel = await getNovel(req.body.book_id);
  const column = req.path === '/bookmarks' ? 'bookmarked' : 'following';
  await query(`INSERT INTO nf_library (user_id,novel_id,${column}) VALUES (?,?,1)
    ON DUPLICATE KEY UPDATE ${column}=1,updated_at=UTC_TIMESTAMP(3)`,[req.user.id,novel.id]);
  ok(res,{book_id:bookId(novel.id)});
});
library.delete(['/bookmarks','/subscriptions','/readings'],async (req,res) => {
  const novelId = id(req.body.book_id || req.query.book_id);
  const assignment = req.path === '/readings' ? 'chapter_id=NULL,scroll_offset=0,scroll_percent=0' : req.path === '/bookmarks' ? 'bookmarked=0' : 'following=0';
  await query(`UPDATE nf_library SET ${assignment},updated_at=UTC_TIMESTAMP(3) WHERE user_id=? AND novel_id=?`,[req.user.id,novelId]);
  ok(res);
});
library.post('/readings',async (req,res) => {
  const novelId = id(req.body.book_id);
  const chapter = await getChapterRow(req.body.chapter_id,novelId);
  const offset = number(req.body.scroll_offset ?? 0,0,100000000);
  const percent = number(req.body.scroll_percent ?? 0,0,1);
  const timestamp = req.body.updated_at ? new Date(req.body.updated_at).getTime() : Date.now();
  const updatedAt = new Date(number(timestamp,0,Date.now()+300000)).toISOString().slice(0,23).replace('T',' ');
  await query(`INSERT INTO nf_library (user_id,novel_id,chapter_id,scroll_offset,scroll_percent,updated_at,progress_updated_at) VALUES (?,?,?,?,?,?,?)
    ON DUPLICATE KEY UPDATE chapter_id=IF(progress_updated_at IS NULL OR VALUES(progress_updated_at)>=progress_updated_at,VALUES(chapter_id),chapter_id),
    scroll_offset=IF(progress_updated_at IS NULL OR VALUES(progress_updated_at)>=progress_updated_at,VALUES(scroll_offset),scroll_offset),
    scroll_percent=IF(progress_updated_at IS NULL OR VALUES(progress_updated_at)>=progress_updated_at,VALUES(scroll_percent),scroll_percent),
    updated_at=GREATEST(updated_at,VALUES(updated_at)),
    progress_updated_at=GREATEST(COALESCE(progress_updated_at,VALUES(progress_updated_at)),VALUES(progress_updated_at))`,[req.user.id,novelId,chapter.id,offset,percent,updatedAt,updatedAt]);
  ok(res,{book_id:bookId(novelId),chapter_id:chapterId(chapter.id),scroll_offset:offset,scroll_percent:percent});
});
library.post('/unlocks',async (req,res) => {
  const chapter = await getChapterRow(req.body.chapter_id);
  ok(res,{chapter_id:chapterId(chapter.id),unlocked:true,price:0});
});
