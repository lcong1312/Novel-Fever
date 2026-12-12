import {Router} from 'express';
import {query,transaction} from './db.js';
import {required} from './auth.js';
import {getNovel,getChapterRow} from './catalog.js';
import {publicCatalogCache} from './catalogCache.js';
import {assert,bookId,chapterId,filter,id,json,number,ok,pageOf,pagination,string} from './utils.js';

export const community = Router();
async function addRecord(kind,user,target,payload,connection) {
  const result = await query('INSERT INTO nf_records (kind,user_id,target,payload) VALUES (?,?,?,?)',
    [kind,user,String(target),JSON.stringify(payload)],connection);
  return {id:String(result.insertId),...payload};
}
function unpack(row) { return {...json(row.payload),id:String(row.id),user:{id:String(row.user_id),name:row.user_name},created_at:row.created_at}; }
async function records(req,kind,target,privateList=false) {
  const paging = pageOf(req);
  const where = ['r.kind=?']; const args = [kind];
  if (target !== undefined) { where.push('r.target=?'); args.push(String(target)); }
  if (privateList) { where.push('r.user_id=?'); args.push(req.user.id); }
  const condition = where.join(' AND ');
  const [{total}] = await query(`SELECT COUNT(*) AS total FROM nf_records r WHERE ${condition}`,args);
  const rows = await query(`SELECT r.*,u.name AS user_name FROM nf_records r JOIN nf_users u ON u.id=r.user_id
    WHERE ${condition} ORDER BY r.id DESC LIMIT ${paging.limit} OFFSET ${paging.offset}`,args);
  return {data:rows.map(unpack),pagination:pagination(Number(total),paging)};
}
async function commentTarget(req) {
  const chapter = req.body.chapter_id || req.query.chapter_id || (filter(req,'object_type') === 'Chapter' ? filter(req,'object_id') : null);
  if (chapter) {
    const row = await getChapterRow(chapter,req.body.book_id ? id(req.body.book_id) : undefined);
    return {target:chapterId(row.id),book_id:bookId(row.novel_id),chapter_id:chapterId(row.id)};
  }
  const novel = await getNovel(req.body.book_id || req.query.book_id || filter(req,'object_id'));
  return {target:bookId(novel.id),book_id:bookId(novel.id)};
}
community.get('/comments',async (req,res) => {
  const {target} = await commentTarget(req);
  const result = await records(req,'comment',target);
  ok(res,result.data,{comments:result.data,pagination:result.pagination});
});
community.post('/comments',required,async (req,res) => {
  const target = await commentTarget(req);
  const content = string(req.body.content,5000);
  ok(res,await addRecord('comment',req.user.id,target.target,{...target,content,user:{id:String(req.user.id),name:req.user.name}}));
});
community.get('/reviews',async (req,res) => {
  const novel = await getNovel(req.query.book_id);
  const result = await records(req,'review',bookId(novel.id));
  ok(res,result.data,{reviews:result.data,pagination:result.pagination});
});
community.post('/reviews',required,async (req,res) => {
  const novel = await getNovel(req.body.book_id);
  const payload = {book_id:bookId(novel.id),content:string(req.body.content,10000),
    score:number(req.body.score_overall,1,5),character_score:number(req.body.score_character,1,5),
    world_score:number(req.body.score_world,1,5),story_score:number(req.body.score_story,1,5),user:{id:String(req.user.id),name:req.user.name}};
  const data = await transaction(async connection => {
    await query('SELECT id FROM nf_users WHERE id=? FOR UPDATE',[req.user.id],connection);
    const [existing] = await query("SELECT id FROM nf_records WHERE kind='review' AND user_id=? AND target=?",[req.user.id,payload.book_id],connection);
    if (existing) {
      await query('UPDATE nf_records SET payload=? WHERE id=?',[JSON.stringify(payload),existing.id],connection);
      return {id:String(existing.id),...payload};
    }
    return addRecord('review',req.user.id,payload.book_id,payload,connection);
  });
  ok(res,data);
});
community.post('/likes',required,async (req,res) => {
  const kind = req.body.chapter_id ? 'chapter' : string(req.body.likeable_type,20).toLowerCase();
  assert(['chapter','book','comment','review'].includes(kind),422,'Loại tương tác không hợp lệ.');
  let target = req.body.chapter_id || req.body.likeable_id;
  if (kind === 'chapter') target = chapterId((await getChapterRow(target)).id);
  else if (kind === 'book') target = bookId((await getNovel(target)).id);
  else {
    const [row] = await query('SELECT id FROM nf_records WHERE id=? AND kind=?',[id(target),kind]);
    assert(row,404,'Không tìm thấy nội dung.'); target = String(row.id);
  }
  const liked = await transaction(async connection => {
    await query('SELECT id FROM nf_users WHERE id=? FOR UPDATE',[req.user.id],connection);
    const key = `${kind}:${target}`;
    const [row] = await query("SELECT id FROM nf_records WHERE kind='like' AND user_id=? AND target=?",[req.user.id,key],connection);
    if (row) { await query('DELETE FROM nf_records WHERE id=?',[row.id],connection); return false; }
    await addRecord('like',req.user.id,key,{},connection); return true;
  });
  publicCatalogCache.invalidate();
  ok(res,{liked});
});
community.post('/translate_rate',required,async (req,res) => {
  const novel = await getNovel(req.body.book_id);
  if (req.body.chapter_id) await getChapterRow(req.body.chapter_id,novel.id);
  const target = req.body.chapter_id || bookId(novel.id);
  const payload = {book_id:bookId(novel.id),chapter_id:req.body.chapter_id,rate:number(req.body.rate,1,5)};
  await transaction(async connection => {
    await query('SELECT id FROM nf_users WHERE id=? FOR UPDATE',[req.user.id],connection);
    await query("DELETE FROM nf_records WHERE kind='rating' AND user_id=? AND target=?",[req.user.id,target],connection);
    await addRecord('rating',req.user.id,target,payload,connection);
  });
  ok(res,payload);
});
community.post('/reports',required,async (req,res) => {
  if (req.body.book_id) await getNovel(req.body.book_id);
  if (req.body.chapter_id) await getChapterRow(req.body.chapter_id,req.body.book_id ? id(req.body.book_id) : undefined);
  ok(res,await addRecord('report',req.user.id,req.body.chapter_id || req.body.book_id || '',
    {book_id:req.body.book_id,chapter_id:req.body.chapter_id,reason:string(req.body.reason,5000),status:'open'}));
});
community.get('/tickets',required,async (req,res) => {
  const result = await records(req,'ticket',undefined,true);
  ok(res,result.data,{tickets:result.data,pagination:result.pagination});
});
community.post('/tickets',required,async (req,res) => ok(res,await addRecord('ticket',req.user.id,'',
  {title:string(req.body.subject,200),body:string(req.body.content,10000),status:'open'})));
community.get('/notifications',required,async (req,res) => {
  const result = await records(req,'notification',undefined,true); ok(res,result.data,{pagination:result.pagination});
});
community.patch('/notification',required,async (req,res) => {
  const notificationId = id(req.body.id);
  const [row] = await query("SELECT * FROM nf_records WHERE id=? AND user_id=? AND kind='notification'",[notificationId,req.user.id]);
  assert(row,404,'Không tìm thấy thông báo.');
  await query('UPDATE nf_records SET payload=? WHERE id=?',[JSON.stringify({...json(row.payload),read:true}),notificationId]); ok(res);
});
community.get('/chat/rooms',required,async (req,res) => {
  const result = await records(req,'chat',undefined,true); ok(res,result.data,{pagination:result.pagination});
});
community.get('/account/transactions',required,async (req,res) => {
  const result = await records(req,'transaction',undefined,true);
  ok(res,result.data,{transactions:result.data,pagination:result.pagination});
});
community.get('/auth/balance',required,(req,res) => ok(res,{tokens:req.user.tokens,score:req.user.score,ballot:req.user.ballot}));
community.get('/auth/ballot',required,(req,res) => ok(res,{ballot:req.user.ballot}));
const tasks = [{id:'daily-login',title:'Đăng nhập mỗi ngày',description:'Nhận thưởng một lần mỗi ngày (UTC).',reward:10},
  {id:'daily-reading',title:'Đọc truyện mỗi ngày',description:'Lưu tiến độ đọc trong ngày để nhận thưởng.',reward:20}];
community.get('/tasks',required,async (req,res) => {
  const claims = await query('SELECT task_id FROM nf_claims WHERE user_id=? AND claim_day=UTC_DATE()',[req.user.id]);
  const result = tasks.map(task => ({...task,completed:claims.some(row => row.task_id === task.id)}));
  ok(res,result,{tasks:result});
});
community.post('/my-tasks',required,async (req,res) => {
  const task = tasks.find(item => item.id === req.body.task_id); assert(task,404,'Không tìm thấy nhiệm vụ.');
  await transaction(async connection => {
    await query('SELECT id FROM nf_users WHERE id=? FOR UPDATE',[req.user.id],connection);
    const [claimed] = await query('SELECT task_id FROM nf_claims WHERE user_id=? AND task_id=? AND claim_day=UTC_DATE()',[req.user.id,task.id],connection);
    assert(!claimed,409,'Bạn đã nhận thưởng hôm nay.');
    if (task.id === 'daily-reading') {
      const [entry] = await query('SELECT novel_id FROM nf_library WHERE user_id=? AND chapter_id IS NOT NULL AND updated_at>=UTC_DATE() LIMIT 1',[req.user.id],connection);
      assert(entry,422,'Hãy đọc và lưu tiến độ một chương trước.');
    }
    await query('INSERT INTO nf_claims (user_id,task_id,claim_day) VALUES (?,?,UTC_DATE())',[req.user.id,task.id],connection);
    await query('UPDATE nf_users SET score=score+?,ballot=ballot+1 WHERE id=?',[task.reward,req.user.id],connection);
    await addRecord('transaction',req.user.id,task.id,{title:task.title,amount:task.reward,currency:'score'},connection);
  }); ok(res,{reward:task.reward});
});
community.post('/votes',required,async (req,res) => {
  const novel = await getNovel(req.body.book_id);
  const amount = number(req.body.ballots_count ?? 1,1,1000); assert(Number.isInteger(amount),422,'Số phiếu phải là số nguyên.');
  await transaction(async connection => {
    const result = await query('UPDATE nf_users SET ballot=ballot-? WHERE id=? AND ballot>=?',[amount,req.user.id,amount],connection);
    assert(result.affectedRows,422,'Không đủ phiếu đề cử.');
    await query('INSERT INTO nf_book_stats (novel_id,votes) VALUES (?,?) ON DUPLICATE KEY UPDATE votes=votes+VALUES(votes)',[novel.id,amount],connection);
    await addRecord('vote',req.user.id,bookId(novel.id),{amount},connection);
  }); publicCatalogCache.invalidate(); ok(res,{book_id:bookId(novel.id),amount});
});
const gifts = [{id:'flower',name:'Hoa',price:10},{id:'coffee',name:'Cà phê',price:30},{id:'heart',name:'Trái tim',price:50}];
community.get('/gifts',(_req,res) => ok(res,gifts));
community.post('/books/gifts/donate',required,async (req,res) => {
  const novel = await getNovel(req.body.book_id);
  const gift = gifts.find(item => item.id === req.body.gift_type || item.name === req.body.gift_type);
  assert(gift,422,'Quà tặng không hợp lệ.');
  const amount = number(req.body.amount ?? 1,1,100); assert(Number.isInteger(amount),422,'Số lượng phải là số nguyên.');
  const cost = gift.price * amount;
  await transaction(async connection => {
    const result = await query('UPDATE nf_users SET tokens=tokens-? WHERE id=? AND tokens>=?',[cost,req.user.id,cost],connection);
    assert(result.affectedRows,422,'Không đủ xu.');
    await query('INSERT INTO nf_book_stats (novel_id,gifts) VALUES (?,?) ON DUPLICATE KEY UPDATE gifts=gifts+VALUES(gifts)',[novel.id,cost],connection);
    await addRecord('gift',req.user.id,bookId(novel.id),{gift:gift.id,amount,cost},connection);
    await addRecord('transaction',req.user.id,bookId(novel.id),{title:`Tặng ${gift.name}`,amount:-cost,currency:'tokens'},connection);
  }); publicCatalogCache.invalidate(); ok(res,{amount,cost});
});
community.post('/account/exchange-balance',required,async (req,res) => {
  const amount = number(req.body.amount,1,1000000); assert(Number.isInteger(amount),422,'Số điểm phải là số nguyên.');
  await transaction(async connection => {
    const result = await query('UPDATE nf_users SET score=score-?,tokens=tokens+? WHERE id=? AND score>=?',[amount,amount,req.user.id,amount],connection);
    assert(result.affectedRows,422,'Không đủ điểm để đổi xu.');
    await addRecord('transaction',req.user.id,'exchange',{title:'Đổi điểm sang xu',amount,currency:'tokens'},connection);
  }); ok(res,{amount});
});
community.get(['/books/ranks','/books/fans'],async (req,res) => {
  const novel = await getNovel(filter(req,'book_id'));
  const rows = await query(`SELECT r.user_id,u.name,SUM(CAST(JSON_UNQUOTE(JSON_EXTRACT(r.payload,'$.cost')) AS UNSIGNED)) AS score
    FROM nf_records r JOIN nf_users u ON u.id=r.user_id WHERE r.kind='gift' AND r.target=? GROUP BY r.user_id,u.name ORDER BY score DESC LIMIT 100`,[bookId(novel.id)]);
  ok(res,rows.map(row => ({...row,id:String(row.user_id)})));
});
community.post('/tracking',required,async (req,res) => {
  assert(JSON.stringify(req.body).length <= 4000,422,'Dữ liệu quá lớn.');
  ok(res,await addRecord('tracking',req.user.id,'',req.body));
});
community.post(['/auth/upgrade','/auth/redeem'],required,(_req,res) => res.status(503).json({success:false,message:'Thanh toán, VIP và mã quà tặng chưa được cấu hình. Truyện local được đọc miễn phí.'}));
community.post('/attachments',required,(_req,res) => res.status(503).json({success:false,message:'Tải tệp đính kèm chưa được bật.'}));
community.get('/faqs',(_req,res) => ok(res,[{id:'reading',question:'Có thể đọc ngoại tuyến không?',answer:'Tải chương trong ứng dụng. Tiến độ sẽ được đồng bộ khi đăng nhập và có mạng.'},{id:'account',question:'Tài khoản cũ có dùng được không?',answer:'Hãy đăng ký tài khoản mới trên máy chủ novel.nexflow.click. Tài khoản dịch vụ cũ không được chuyển sang.'}]));
community.get('/init',(_req,res) => ok(res,{name:'Novel Fever Local',registration:true,free_reading:true,
  features:{email:false,social_login:false,payments:false,attachments:false},source:'macthu',api_version:1}));
