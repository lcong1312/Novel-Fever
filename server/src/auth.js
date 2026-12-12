import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {randomBytes, randomUUID} from 'node:crypto';
import bcrypt from 'bcryptjs';
import {query, transaction} from './db.js';
import {assert, hash, json, ok, string} from './utils.js';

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

export function publicUser(user) {
  const settings = json(user.settings || '{}');
  return {id: String(user.id), email: user.email, name: user.name, avatar: settings.avatar,
    phone: settings.phone, sex: settings.sex, birthday: settings.birthday,
    level: 1 + Math.floor(user.score / 100), exp: user.score, score: user.score,
    tokens: user.tokens, ballot: user.ballot};
}
async function issueSession(user, req) {
  const token = randomBytes(32).toString('base64url');
  const refreshToken = randomBytes(48).toString('base64url');
  const sessionId = randomUUID();
  await query(`INSERT INTO nf_sessions (id,user_id,token_hash,refresh_hash,device,ip,expires_at,refresh_expires_at)
    VALUES (?,?,?,?,?,?,DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 DAY),DATE_ADD(UTC_TIMESTAMP(), INTERVAL 90 DAY))`,
  [sessionId, user.id, hash(token), hash(refreshToken), String(req.body?.device_name || req.headers['user-agent'] || 'Novel Fever').slice(0,200), String(req.ip).slice(0,64)]);
  return {token, access_token: token, refresh_token: refreshToken, expires_in: 2592000, user: publicUser(user)};
}

export async function identify(req, _res, next) {
  try {
    const token = req.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{40,100})$/)?.[1];
    if (token) {
      const rows = await query(`SELECT u.*, s.id AS session_id FROM nf_sessions s JOIN nf_users u ON u.id=s.user_id
        WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP()`, [hash(token)]);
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
    const result = await query('INSERT INTO nf_users (email,name,password_hash,settings) VALUES (?,?,?,?)',[email,name,passwordHash,'{}']);
    const [user] = await query('SELECT * FROM nf_users WHERE id=?',[result.insertId]);
    ok(res, await issueSession(user,req));
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') { res.status(409); return res.json({success:false,message:'Email đã được đăng ký.'}); }
    throw error;
  }
});
const dummyHash = await bcrypt.hash(randomBytes(32).toString('hex'),12);
auth.post('/auth/login', limiter, async (req,res) => {
  const email = emailOf(req.body.email);
  const password = string(req.body.password,200);
  const [user] = await query('SELECT * FROM nf_users WHERE email=?',[email]);
  const valid = await bcrypt.compare(password,user?.password_hash || dummyHash);
  assert(user && valid,401,'Email hoặc mật khẩu không đúng.');
  ok(res,await issueSession(user,req));
});
auth.post('/auth/refresh', limiter, async (req,res) => {
  const refresh = string(req.body.refresh_token,100);
  const session = await transaction(async connection => {
    const [row] = await query(`SELECT * FROM nf_sessions WHERE refresh_hash=? AND refresh_expires_at>UTC_TIMESTAMP() FOR UPDATE`,[hash(refresh)],connection);
    assert(row,401,'Phiên đăng nhập đã hết hạn.');
    await query('DELETE FROM nf_sessions WHERE id=?',[row.id],connection);
    return row;
  });
  const [user] = await query('SELECT * FROM nf_users WHERE id=?',[session.user_id]);
  assert(user,401,'Tài khoản không tồn tại.');
  ok(res,await issueSession(user,req));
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
auth.post('/account/security',required,async (req,res) => {
  // Changing an email does not transfer credentials or existing library entries.
  const email = emailOf(req.body.email);
  await query('UPDATE nf_users SET email=? WHERE id=?',[email,req.user.id]); ok(res);
});
auth.post('/auth/change-password',required,limiter,async (req,res) => {
  assert(await bcrypt.compare(string(req.body.old_password,200),req.user.password_hash),403,'Mật khẩu hiện tại không đúng.');
  const passwordHash = await bcrypt.hash(passwordOf(req.body.new_password),12);
  await transaction(async connection => {
    await query('UPDATE nf_users SET password_hash=? WHERE id=?',[passwordHash,req.user.id],connection);
    await query('DELETE FROM nf_sessions WHERE user_id=? AND id<>?',[req.user.id,req.user.session_id],connection);
  });
  ok(res);
});
auth.post('/auth/destroy',required,async (req,res) => {
  await query('DELETE FROM nf_users WHERE id=?',[req.user.id]); ok(res);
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
