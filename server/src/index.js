import express from 'express';
import {readerAssets} from './readerAssets.js';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import {pool,query} from './db.js';
import {auth,identify} from './auth.js';
import {catalog,startCatalogMaintenance} from './catalog.js';
import {gzip} from 'node:zlib';
import {library} from './library.js';
import {epub} from './epubRoutes.js';
import {epubAdmin} from './epubAdmin.js';
import {community} from './community.js';
import {createVoiceRouter} from './voice.js';
import {HttpError} from './utils.js';

export const app = express();
app.disable('x-powered-by');
// Only the connector on loopback may supply forwarded client headers.
app.set('trust proxy','loopback');
app.use(helmet({
  contentSecurityPolicy: {directives: {
    'base-uri': ["'none'"],
    'connect-src': ["'self'"],
    'form-action': ["'none'"],
    'font-src': ["'self'"],
    'img-src': ["'self'"],
    'frame-src': ["'none'"],
    'worker-src': ["'none'"],
    'manifest-src': ["'self'"],
    'frame-ancestors': ["'none'"],
    'object-src': ["'none'"],
    'style-src': ["'self'"],
    'media-src': ["'self'",'blob:'],
  }},
  frameguard: {action:'deny'},
  referrerPolicy: {policy:'no-referrer'},
}));
app.use((_req,res,next)=>{
  res.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  next();
});
app.use(readerAssets);
app.use((_req,res,next)=>{
  res.set('Cache-Control','no-store');
  next();
});
app.use(express.json({limit:'64kb'}));
// Compress JSON only; audio keeps its existing Range/streaming behavior.
app.use((req,res,next)=>{
  const original=res.json.bind(res);
  res.json=body=>{
    if (req.method!=='GET' || req.user || res.statusCode>=400) return original(body);
    const accepts=String(req.headers['accept-encoding'] || '');
    res.vary('Accept-Encoding');
    const acceptsGzip=accepts.split(',').some(part=>{
      const [encoding,...parameters]=part.trim().split(';');
      const quality=parameters.map(value=>value.trim()).find(value=>value.startsWith('q='));
      return encoding==='gzip' && (!quality || Number(quality.slice(2))>0);
    });
    if (!acceptsGzip) return original(body);
    const json=JSON.stringify(body);
    if (Buffer.byteLength(json)<1024) return original(body);
    gzip(json,(error,bytes)=>{
      if (error) return next(error);
      res.set({'Content-Type':'application/json; charset=utf-8','Content-Encoding':'gzip'}).send(bytes);
    });
    return res;
  };
  next();
});
app.use((req,res,next) => {
  req.body ||= {};
  next();
});
app.get(['/health','/api/health'],async (_req,res) => {
  await query('SELECT 1');
  res.json({success:true,status:'ok',service:'novel-fever-api'});
});
app.use('/api',rateLimit({windowMs:60*1000,limit:1200,standardHeaders:'draft-8',legacyHeaders:false,
  handler:(_req,res) => res.status(429).json({success:false,message:'Quá nhiều yêu cầu. Vui lòng thử lại sau.'})}));
const voice = createVoiceRouter();
app.use('/api',identify,auth,epub,epubAdmin,community,catalog,library,voice);
app.use((_req,res) => res.status(404).json({success:false,message:'Không tìm thấy API.'}));
app.use((error,req,res,next) => {
  if (res.headersSent) return next(error);
  const status = error.status || (error.code === 'ER_DUP_ENTRY' ? 409 : 500);
  if (status >= 500) console.error(new Date().toISOString(),req.method,req.route?.path,error.code || error.name);
  // Only return messages deliberately authored for users. Parser and I/O errors
  // can include pieces of the request body or absolute filesystem paths.
  const message = status >= 500 ? 'Máy chủ tạm thời không khả dụng.'
    : error instanceof HttpError ? error.message
    : error.code === 'ER_DUP_ENTRY' ? 'Thông tin đã tồn tại.'
    : status === 413 ? 'Dữ liệu gửi lên quá lớn.'
    : status === 404 ? 'Không tìm thấy dữ liệu.'
    : 'Yêu cầu không hợp lệ.';
  res.status(status).json({success:false,message});
});
const stopCatalogMaintenance=await startCatalogMaintenance();
const stopVoiceWarmup=process.env.CIT_VOICE_WARMUP==='0' ? undefined : voice.startWarmup();
const server = app.listen(Number(process.env.PORT || 8787),process.env.HOST || '127.0.0.1',() => {
  console.log(`Novel Fever API listening on ${process.env.HOST || '127.0.0.1'}:${process.env.PORT || 8787}`);
});
async function stop() {
  stopVoiceWarmup?.();
  stopCatalogMaintenance();
  server.close(async () => { await pool.end(); process.exit(0); });
  setTimeout(() => process.exit(1),10000).unref();
}
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
