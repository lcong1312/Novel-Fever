import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const encode = promisify(execFile);
import {mkdir,stat,writeFile,rename,readdir,unlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {query} from './db.js';
import {assert,id} from './utils.js';

const normalize = text => String(text || '').replace(/\s+/g,' ').trim();
export function createVoiceRouter({fetcher=fetch, chapterQuery=query,
  origin=process.env.CIT_VOICE_URL || 'http://127.0.0.1:8001',
  cache=resolve('runtime/voice-cache'), maxCacheBytes=1024*1024*1024}={}) {
  // This bridge calls only the documented synthesis API on loopback, never management APIs.
  const target = new URL(origin);
  assert(['127.0.0.1','localhost','[::1]'].includes(target.hostname),500,'CIT phải chạy trên máy chủ local.');
  const router=Router(), jobs=new Map(), queue=[];
  let busy=false, voiceCache, voiceExpires=0;
  const upstream=async (path,options={}) => {
    try {
      const response=await fetcher(new URL(path,target),{...options,signal:AbortSignal.timeout(180000)});
      assert(response.ok,503,'CIT Voice Studio chưa sẵn sàng. Vui lòng thử lại.');
      return response;
    } catch(error) {
      if (error.status) throw error;
      throw Object.assign(new Error('Không kết nối được CIT Voice Studio.'),{status:503});
    }
  };
  async function voices() {
    if (voiceCache && Date.now()<voiceExpires) return voiceCache;
    const health=await (await upstream('/health')).json();
    assert(health.status==='ok',503,'CIT đang nạp mô hình giọng đọc. Vui lòng thử lại.');
    const list=await (await upstream('/voices')).json();
    assert(Array.isArray(list),503,'Không lấy được danh sách giọng CIT.');
    voiceCache={engine:health.engine,voices:list.filter(v=>v.isCloned===false)
      .map(({id:voiceId,name,gender,region,description})=>({id:voiceId,name,gender,region,description}))};
    voiceExpires=Date.now()+30000;
    return voiceCache;
  }
  async function trimCache(keep) {
    const entries=await readdir(cache,{withFileTypes:true});
    const files=await Promise.all(entries.filter(e=>e.isFile() && /^[a-f0-9]{64}\.(wav|m4a)$/.test(e.name))
      .map(async e=>({path:join(cache,e.name),...(await stat(join(cache,e.name)))})));
    let total=files.reduce((sum,f)=>sum+f.size,0);
    for (const file of files.sort((a,b)=>a.mtimeMs-b.mtimeMs)) {
      if (total<=maxCacheBytes) break;
      if (file.path!==keep) {await unlink(file.path); total-=file.size;}
    }
  }
  async function drain() {
    if (busy) return;
    busy=true;
    try {
      while (queue.length) {
        const job=queue.shift(); job.status='generating';
        try {
          const response=await upstream('/api/tts/generate',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({text:job.text,voice_id:job.voice,speed:1,format:'wav',use_pronunciation_dict:true})});
          assert((response.headers.get('content-type') || '').includes('audio/'),503,'CIT trả về âm thanh không hợp lệ.');
          const bytes=Buffer.from(await response.arrayBuffer());
          assert(bytes.length>44 && bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WAVE',503,'CIT trả về WAV không hợp lệ.');
          await mkdir(cache,{recursive:true});
          if (job.aac) {
            const input=job.file+'.source.tmp';
            await writeFile(input,bytes);
            try {
              await encode(process.env.FFMPEG_PATH || 'ffmpeg', ['-nostdin','-y','-loglevel','error','-i',input,'-ac','1','-ar','24000','-c:a','aac','-b:a','48k','-movflags','+faststart','-f','mp4',job.file+'.tmp'],{timeout:60000,windowsHide:true});
            } finally {await unlink(input).catch(()=>{});}
          } else await writeFile(`${job.file}.tmp`,bytes);
          await rename(`${job.file}.tmp`,job.file);
          job.status='ready';
          await trimCache(job.file).catch(()=>{});
        } catch(error) {job.status='failed'; job.message=error.message;}
        delete job.text;
        job.finished=Date.now();
      }
    } finally {busy=false;}
  }
  const result=job=>({id:job.id,status:job.status,message:job.message,
    audio_url:job.status==='ready'?`/tts/audio/${job.id}${job.aac?'.m4a':''}`:undefined,ai_generated:true});
  router.get('/tts/voices',async (_req,res)=>res.json({success:true,data:await voices()}));
  router.post('/tts/jobs',rateLimit({windowMs:60000,limit:60,standardHeaders:'draft-8',legacyHeaders:false,
    handler:(_req,res)=>res.status(429).json({success:false,message:'Bạn tạo giọng quá nhanh. Vui lòng thử lại sau.'})}),async (req,res)=>{
    const chapter=id(req.body.chapter_id,'chapter'), text=normalize(req.body.text);
    assert(text.length>0 && text.length<=900,422,'Đoạn nghe phải có từ 1 đến 900 ký tự.');
    const [row]=await chapterQuery('SELECT content FROM chapters WHERE id=?',[chapter]);
    assert(row,404,'Không tìm thấy chương.');
    assert(normalize(row.content).includes(text),422,'Đoạn nghe phải thuộc nội dung chương.');
    const available=await voices();
    const aac=req.body.audio_format==='aac';
    const voice=(aac && !available.voices.some(v=>v.id===req.body.voice_id) ? undefined : req.body.voice_id) || available.voices[0]?.id;
    assert(available.voices.some(v=>v.id===voice),422,'Giọng đọc không có trong CIT Voice Studio.');
    const key=createHash('sha256').update(JSON.stringify([available.engine,chapter,voice,text])+(aac?'aac48':'')).digest('hex');
    const file=join(cache,`${key}.${aac?'m4a':'wav'}`);
    for (const [jobId,job] of jobs) if (job.finished && Date.now()-job.finished>3600000) jobs.delete(jobId);
    let job=jobs.get(key);
    if (job?.status==='ready' && !await stat(file).catch(()=>null)) {jobs.delete(key); job=undefined;}
    if (!job || job.status==='failed') {
      assert(queue.length<8 && jobs.size<3000,503,'Hàng đợi tạo giọng đang đầy. Vui lòng thử lại sau.');
      job={id:key,status:'queued',text,voice,file,aac};
      if (await stat(file).catch(()=>null)) {job.status='ready';job.finished=Date.now();delete job.text;}
      else queue.push(job);
      jobs.set(key,job); void drain();
    }
    res.status(job.status==='ready'?200:202).json({success:true,data:result(job)});
  });
  router.get('/tts/jobs/:id',(req,res)=>{
    const job=jobs.get(req.params.id); assert(job,404,'Phiên tạo giọng đã hết hạn. Hãy nhấn nghe lại.');
    res.json({success:true,data:result(job)});
  });
  router.get('/tts/audio/:id',async (req,res)=>{
    assert(/^[a-f0-9]{64}(?:\.m4a)?$/.test(req.params.id),404,'Không tìm thấy âm thanh.');
    const aac=req.params.id.endsWith('.m4a');
    const file=join(cache,aac?req.params.id:`${req.params.id}.wav`);
    assert(await stat(file).catch(()=>null),404,'Âm thanh đã hết hạn. Hãy tạo lại.');
    res.set({'X-AI-Generated':'true','Content-Type':aac?'audio/mp4':'audio/wav','Cache-Control':'private, max-age=3600'});
    res.sendFile(resolve(file));
  });
  return router;
}
