import express from 'express';
import helmet from 'helmet';
import {rateLimit} from 'express-rate-limit';
import {pool,query} from './db.js';
import {auth,identify} from './auth.js';
import {catalog,startCatalogMaintenance} from './catalog.js';
import {gzip} from 'node:zlib';
import {library} from './library.js';
import {community} from './community.js';
import {createVoiceRouter} from './voice.js';

export const app = express();
app.disable('x-powered-by');
// Only the connector on loopback may supply forwarded client headers.
app.set('trust proxy','loopback');
app.use(helmet());
app.use(express.json({limit:'64kb'}));
// Compress JSON only; audio keeps its existing Range/streaming behavior.
app.use((req,res,next)=>{
  const original=res.json.bind(res);
  res.json=body=>{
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
    res.vary('Accept-Encoding');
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
  res.set('Cache-Control','no-store');
  next();
});
app.get(['/health','/api/health'],async (_req,res) => {
  await query('SELECT 1');
  res.json({success:true,status:'ok',service:'novel-fever-api'});
});
app.use('/api',rateLimit({windowMs:60*1000,limit:1200,standardHeaders:'draft-8',legacyHeaders:false,
  handler:(_req,res) => res.status(429).json({success:false,message:'Quá nhiều yêu cầu. Vui lòng thử lại sau.'})}));
app.use('/api',identify,auth,community,catalog,library,createVoiceRouter());
app.use((_req,res) => res.status(404).json({success:false,message:'Không tìm thấy API.'}));
app.use((error,req,res,_next) => {
  const status = error.status || (error.code === 'ER_DUP_ENTRY' ? 409 : 500);
  if (status >= 500) console.error(new Date().toISOString(),req.method,req.path,error.code || error.message);
  res.status(status).json({success:false,message:status >= 500 ? 'Máy chủ tạm thời không khả dụng.' : error.code === 'ER_DUP_ENTRY' ? 'Thông tin đã tồn tại.' : error.message});
});
const stopCatalogMaintenance=await startCatalogMaintenance();
const server = app.listen(Number(process.env.PORT || 8787),process.env.HOST || '127.0.0.1',() => {
  console.log(`Novel Fever API listening on ${process.env.HOST || '127.0.0.1'}:${process.env.PORT || 8787}`);
});
async function stop() {
  stopCatalogMaintenance();
  server.close(async () => { await pool.end(); process.exit(0); });
  setTimeout(() => process.exit(1),10000).unref();
}
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
