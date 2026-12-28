import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {randomBytes, randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
import {query, transaction} from './db.js';
import {assert, hash, json, ok, string} from './utils.js';
import {checkReaderRequest, readerHash, readerSessionHash, writeReaderCookie} from './readerSession.js';

export const auth = Router();
const limiter = rateLimit({windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({success: false, message: 'Thử lại sau ít phút.'})});
const emailOf = value => {
  const email = string(value, 254).toLowerCase();
  assert(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 422, 'Email không hợp lệ.');
  return email;
};
const passwordOf = value => {
  assert(typeof value === 'string' && value.length >= 8 && Buffer.byteLength(value) <= 72, 422, 'Mật khẩu cần ít nhất 8 ký tự và tối đa 72 byte.');
  return value;
};
async function confirmPassword(user, value) {
  assert(typeof value === 'string' && value.length && Buffer.byteLength(value) <= 72,
    422, 'Vui lòng nhập mật khẩu hiện tại.');
  assert(await bcrypt.compare(value,user.password_hash),403,'Mật khẩu hiện tại không đúng.');
}

// Compare the password outside the transaction. Recheck the account and
// session under lock before acting on that confirmation.
function changeAccount(user, update) {
  return transaction(async connection => {
    const [current] = await query('SELECT password_hash,email FROM nf_users WHERE id=? FOR UPDATE',[user.id],connection);
    assert(current && current.password_hash===user.password_hash && current.email===user.email,401,'Vui lòng đăng nhập lại.');
    const [session] = await query('SELECT id FROM nf_sessions WHERE id=? AND user_id=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE',
      [user.session_id,user.id],connection);
    assert(session,401,'Vui lòng đăng nhập lại.');
    await update(connection);
  });
}

export function canListen(user) {
  return user?.isactive === 1 || user?.isactive === true;
}

export function publicUser(user) {
  const settings = json(user.settings || '{}');
  return {id: String(user.id), email: user.email, name: user.name, avatar: settings.avatar, isactive: canListen(user), role:user.role===1 ? 1 : 0,
    phone: settings.phone, sex: settings.sex, birthday: settings.birthday,
    level: 1 + Math.floor(user.score / 100), exp: user.score, score: user.score,
    tokens: user.tokens, ballot: user.ballot};
}
async function issueSession(user, req, connection, web = false) {
  const token = randomBytes(32).toString('base64url');
  const refreshToken = randomBytes(48).toString('base64url');
  const sessionId = randomUUID();
  await query(`INSERT INTO nf_sessions (id,user_id,token_hash,refresh_hash,device,ip,expires_at,refresh_expires_at)
    VALUES (?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY),DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? DAY))`,
  [sessionId, user.id, web ? readerHash(token) : hash(token), hash(refreshToken),
    web ? 'Trình đọc web' : String(req.body?.device_name || req.headers['user-agent'] || 'Novel Fever').slice(0,200),
    String(req.ip).slice(0,64), web ? 1 : 30, web ? 1 : 90],connection);
  if (web) return {token,isactive:canListen(user)};
  return {token, access_token: token, refresh_token: refreshToken, expires_in: 2592000, user: publicUser(user)};
}

export async function identify(req, _res, next) {
  try {
    const web = ['/reader/session','/reader/logout'].includes(req.path) ||
      (req.path.startsWith('/tts/') && req.get('x-reader') !== undefined);
    const token = req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{40,100})$/)?.[1];
    const digest = web ? readerSessionHash(req) : token && hash(token);
    if (digest) {
      // The voice gate must see live activation, but needs no password or settings.
      const columns = web || req.path.startsWith('/tts/') ? 'u.id,u.isactive' : 'u.*';
      const rows = await query(`SELECT ${columns}, s.id AS session_id FROM nf_sessions s JOIN nf_users u ON u.id=s.user_id
        WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP()`, [digest]);
      req.user = rows[0];
    }
    next();
  } catch (error) { next(error); }
}
export function required(req, _res, next) {
  try { assert(req.user, 401, 'Vui lòng đăng nhập lại.'); next(); } catch (error) { next(error); }
}

auth.post('/auth/register', limiter, async (req,res) => {
  const email = emailOf(req.body.email);
  const password = passwordOf(req.body.password);
  const name = string(req.body.name || email.split('@')[0],100);
  const passwordHash = await bcrypt.hash(password,12);
  try {
    const session = await transaction(async connection => {
      const result = await query('INSERT INTO nf_users (email,name,password_hash,settings) VALUES (?,?,?,?)',[email,name,passwordHash,'{}'],connection);
      const [user] = await query('SELECT * FROM nf_users WHERE id=?',[result.insertId],connection);
      return issueSession(user,req,connection);
    });
    ok(res, session);
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') { res.status(409); return res.json({success:false,message:'Email đã được đăng ký.'}); }
    throw error;
  }
});
const dummyHash = await bcrypt.hash(randomBytes(32).toString('hex'),12);
async function signIn(req,web) {
  const email = emailOf(req.body.email);
  const password = req.body.password;
  assert(typeof password==='string' && password.length && Buffer.byteLength(password)<=72,
    401,'Email hoặc mật khẩu không đúng.');
  const [user] = await query('SELECT * FROM nf_users WHERE email=?',[email]);
  const valid = await bcrypt.compare(password,user?.password_hash || dummyHash);
  assert(user && valid,401,'Email hoặc mật khẩu không đúng.');
  return transaction(async connection => {
    // The user may have changed their password while bcrypt was running.
    const [current] = await query('SELECT * FROM nf_users WHERE id=? FOR UPDATE',[user.id],connection);
    assert(current && current.password_hash===user.password_hash && current.email===user.email,401,'Vui lòng đăng nhập lại.');
    return issueSession(current,req,connection,web);
  });
}
auth.post('/auth/login', limiter, async (req,res) => {
  ok(res,await signIn(req,false));
});
auth.post('/reader/login', limiter, async (req,res) => {
  checkReaderRequest(req);
  const {token,isactive}=await signIn(req,true);
  writeReaderCookie(req,res,token);
  ok(res,{isactive});
});
auth.get('/reader/session', (req,res) => {
  checkReaderRequest(req);
  ok(res,{authenticated:Boolean(req.user),isactive:canListen(req.user)});
});
auth.post('/reader/logout',async (req,res) => {
  checkReaderRequest(req);
  if (req.user) await query('DELETE FROM nf_sessions WHERE id=? AND user_id=?',[req.user.session_id,req.user.id]);
  writeReaderCookie(req,res,null);
  ok(res);
});
auth.post('/auth/refresh', limiter, async (req,res) => {
  const refresh = string(req.body.refresh_token,100);
  const session = await transaction(async connection => {
    const [row] = await query('SELECT user_id FROM nf_sessions WHERE refresh_hash=?',[hash(refresh)],connection);
    assert(row,401,'Phiên đăng nhập đã hết hạn.');
    // Lock user before session, as in password and email changes. Consume and
    // replace in the same transaction so revocation cannot leave a new login.
    const [user] = await query('SELECT * FROM nf_users WHERE id=? FOR UPDATE',[row.user_id],connection);
    assert(user,401,'Tài khoản không tồn tại.');
    const removed = await query('DELETE FROM nf_sessions WHERE user_id=? AND refresh_hash=? AND refresh_expires_at>UTC_TIMESTAMP()',[user.id,hash(refresh)],connection);
    assert(removed.affectedRows===1,401,'Phiên đăng nhập đã hết hạn.');
    return issueSession(user,req,connection);
  });
  ok(res,session);
});
auth.post('/auth/logout',required,async (req,res) => {
  await query('DELETE FROM nf_sessions WHERE id=?',[req.user.session_id]); ok(res);
});
auth.get('/account',required,(req,res) => ok(res,publicUser(req.user)));
auth.get('/account/setting',required,(req,res) => ok(res,{...json(req.user.settings),name:req.user.name}));
auth.patch(['/account','/account/setting'],required,async (req,res) => {
  const settings = json(req.user.settings);
  for (const key of ['bio','phone','birthday','sex','theme','fontSize','readingMode','notifications']) {
    if (req.body[key] !== undefined) {
      assert(JSON.stringify(req.body[key]).length <= 2000,422,'Cài đặt quá dài.');
      settings[key] = req.body[key];
    }
  }
  const name = req.body.name === undefined ? req.user.name : string(req.body.name,100);
  await query('UPDATE nf_users SET name=?,settings=? WHERE id=?',[name,JSON.stringify(settings),req.user.id]);
  const [user] = await query('SELECT * FROM nf_users WHERE id=?',[req.user.id]);
  ok(res,publicUser(user));
});
auth.post('/account/security',required,limiter,async (req,res) => {
  await confirmPassword(req.user,req.body.current_password);
  const email = emailOf(req.body.email);
  await changeAccount(req.user,async connection => {
    await query('UPDATE nf_users SET email=? WHERE id=?',[email,req.user.id],connection);
    await query('DELETE FROM nf_sessions WHERE user_id=? AND id<>?',[req.user.id,req.user.session_id],connection);
  });
  ok(res);
});
auth.post('/auth/change-password',required,limiter,async (req,res) => {
  await confirmPassword(req.user,req.body.old_password);
  const passwordHash = await bcrypt.hash(passwordOf(req.body.new_password),12);
  await changeAccount(req.user,async connection => {
    await query('UPDATE nf_users SET password_hash=? WHERE id=?',[passwordHash,req.user.id],connection);
    await query('DELETE FROM nf_sessions WHERE user_id=? AND id<>?',[req.user.id,req.user.session_id],connection);
  });
  ok(res);
});
auth.post('/auth/destroy',required,limiter,async (req,res) => {
  await confirmPassword(req.user,req.body.current_password);
  await changeAccount(req.user,connection => query('DELETE FROM nf_users WHERE id=?',[req.user.id],connection));
  ok(res);
});
auth.get('/account/devices',required,async (req,res) => {
  const rows = await query('SELECT id,device,ip,updated_at FROM nf_sessions WHERE user_id=? AND refresh_expires_at>UTC_TIMESTAMP() ORDER BY updated_at DESC',[req.user.id]);
  const devices = rows.map(row => ({...row,current:row.id === req.user.session_id}));
  ok(res,devices,{devices});
});
auth.delete('/account/devices',required,async (req,res) => {
  await query('DELETE FROM nf_sessions WHERE id=? AND user_id=?',[string(req.body.device_id,36),req.user.id]); ok(res);
});
auth.get('/users/:id',async (req,res) => {
  const [user] = await query('SELECT id,name,score FROM nf_users WHERE id=?',[string(req.params.id,20)]);
  assert(user,404,'Không tìm thấy người dùng.');
  ok(res,{id:String(user.id),name:user.name,score:user.score});
});
auth.post('/users/impersonate',required,(_req,res) => res.status(403).json({success:false,message:'Không cho phép đăng nhập thay người dùng khác.'}));
auth.post(['/auth/forgot-password','/auth/resend-verification','/auth/callback/google','/auth/callback/facebook','/auth/callback/apple'],limiter,(_req,res) => {
  res.status(503).json({success:false,message:'Tích hợp email và đăng nhập mạng xã hội chưa được cấu hình.'});
});
