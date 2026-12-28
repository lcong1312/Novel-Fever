import {Router} from 'express';
import {rateLimit} from 'express-rate-limit';
import {createHash} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const encode = promisify(execFile);
import {mkdir,stat,writeFile,rename,unlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {query} from './db.js';
import {assert,id} from './utils.js';
import {canListen} from './auth.js';
import {startVoiceWarmup} from './voiceWarmup.js';
import {createVoiceCache} from './voiceCache.js';

const normalize = text => String(text || '').replace(/\s+/g,' ').trim();
const activationMessage = 'Hãy liên hệ Zalo 8434333196 để kích hoạt tài khoản.';
export function createVoiceRouter({fetcher=fetch, chapterQuery=query,
  origin=process.env.CIT_VOICE_URL || 'http://127.0.0.1:8001',
  cache=resolve('runtime/voice-cache'), maxCacheBytes=1024*1024*1024}={}) {
  // Only read status and synthesize on loopback. Model changes belong to the supervisor.
  const target = new URL(origin);
  assert(['127.0.0.1','localhost','[::1]'].includes(target.hostname),500,'CIT phải chạy trên máy chủ local.');
  const router=Router(), jobs=new Map(), queue=[];
  let busy=false, voiceCache, voiceExpires=0, nextCleanup=0;
  const upstream=async (path,options={}) => {
    try {
      const response=await fetcher(new URL(path,target),{...options,redirect:'error',signal:AbortSignal.timeout(180000)});
      assert(response.ok,503,'CIT Voice Studio chưa sẵn sàng. Vui lòng thử lại.');
      return response;
    } catch(error) {
      if (error.status) throw error;
      throw Object.assign(new Error('Không kết nối được CIT Voice Studio.'),{status:503});
    }
  };
  async function voices(health) {
    if (!health && voiceCache && Date.now()<voiceExpires) return voiceCache;
    health ??= await (await upstream('/health')).json();
    assert(health.status==='ok',503,'CIT đang nạp mô hình giọng đọc. Vui lòng thử lại.');
    const list=await (await upstream('/voices')).json();
    assert(Array.isArray(list),503,'Không lấy được danh sách giọng CIT.');
    voiceCache={engine:health.engine,voices:list.filter(v=>v.isCloned===false)
      .map(({id:voiceId,name,gender,region,description})=>({id:voiceId,name,gender,region,description}))};
    voiceExpires=Date.now()+30000;
    return voiceCache;
  }
  const recordBatch = createVoiceCache(cache,maxCacheBytes);
  function validateWav(bytes) {
    assert(bytes.length>44 && bytes.subarray(0,4).toString()==='RIFF' && bytes.subarray(8,12).toString()==='WAVE',503,'CIT trả về WAV không hợp lệ.');
  }
  async function saveAudio(job,bytes) {
    validateWav(bytes);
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
  }
  async function synthesize(voice,texts) {
    if (texts.length===1) {
      const response=await upstream('/api/tts/generate',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({text:texts[0],voice_id:voice,speed:1,format:'wav',use_pronunciation_dict:true})});
      return [Buffer.from(await response.arrayBuffer())];
    }
    const response=await upstream('/api/tts/narration-batch',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({voice_id:voice,texts})});
    const payload=await response.json();
    assert(payload.clips?.length===texts.length,503,'CIT trả thiếu đoạn nghe.');
    return payload.clips.map(clip=>Buffer.from(clip,'base64'));
  }
  // Warm-up takes no queue slots, creates no jobs or files, and yields to
  // incoming readers between passes. Serialize it with normal GPU work.
  router.startWarmup = () => startVoiceWarmup({
    upstream,
    getVoice:async health=>(await voices(health)).voices[0]?.id,
    isBusy:()=>busy || queue.length>0,
    synthesize:async (voice,texts)=>{
      busy=true;
      try {
        (await synthesize(voice,texts)).forEach(validateWav);
      } finally {
        busy=false;
        if (queue.length) void drain();
      }
    },
  });
  async function drain() {
    if (busy) return;
    busy=true;
    let writing=Promise.resolve();
    try {
      for (;;) {
        if (!queue.length) {
          await writing;
          if (!queue.length) break;
        }
        const batch=[queue.shift()];
        while (batch.length<4 && queue[0]?.voice===batch[0].voice) batch.push(queue.shift());
        for (const job of batch) job.status='generating';
        try {
          const clips=await synthesize(batch[0].voice,batch.map(job=>job.text));
          // Overlap the next GPU pass with AAC encoding and cache maintenance.
          // At most one batch is being written and one batch synthesized.
          await writing;
          writing=Promise.all(batch.map(async (job,index)=>{
            try {await saveAudio(job,clips[index]);}
            catch(error) {
              console.error('Voice encoding failed',error.code || error.name);
              job.status='failed';
              await unlink(job.file+'.tmp').catch(()=>{});
            }
            finally {delete job.text;job.finished=Date.now();}
          })).then(()=>recordBatch(batch.filter(job=>job.status==='ready').map(job=>job.file)))
            .catch(error=>console.error('Voice cache maintenance failed',error.code || error.name));
        } catch(error) {
          console.error('Voice synthesis failed',error.code || error.name);
          for (const job of batch) {job.status='failed';delete job.text;job.finished=Date.now();}
        }
      }
    } finally {busy=false;}
  }
  const result=job=>({id:job.id,status:job.status,
    message:job.status==='failed'?'Không tạo được giọng đọc. Vui lòng thử lại.':undefined,
    audio_url:job.status==='ready'?`/tts/audio/${job.id}${job.aac?'.m4a':''}`:undefined,ai_generated:true});
  // identify reloads the account for every request, including cached and Range downloads.
  router.use('/tts',(req,res,next)=>{
    res.set('Cache-Control','private, no-store').vary('Authorization');
    assert(req.user,401,'Vui lòng đăng nhập để nghe truyện.');
    assert(canListen(req.user),403,activationMessage);
    next();
  });
  router.get('/tts/access',(_req,res)=>res.json({success:true,data:{isactive:true}}));
  router.get('/tts/voices',async (_req,res)=>res.json({success:true,data:await voices()}));
  router.post(['/tts/jobs','/tts/jobs/batch'],rateLimit({windowMs:60000,limit:60,standardHeaders:'draft-8',legacyHeaders:false,
    handler:(_req,res)=>res.status(429).json({success:false,message:'Bạn tạo giọng quá nhanh. Vui lòng thử lại sau.'})}),async (req,res)=>{
    const chapter=id(req.body.chapter_id,'chapter'), batched=req.path.endsWith('/batch');
    const input=batched?req.body.texts:[req.body.text];
    assert(Array.isArray(input) && input.length>0 && input.length<=4,422,'Lô nghe phải có 1 đến 4 đoạn.');
    assert(input.every(value=>typeof value==='string'),422,'Đoạn nghe phải là văn bản.');
    const texts=input.map(normalize);
    assert(texts.every(text=>text.length>0 && text.length<=900),422,'Đoạn nghe phải có từ 1 đến 900 ký tự.');
    const [row]=await chapterQuery('SELECT content FROM chapters WHERE id=?',[chapter]);
    assert(row,404,'Không tìm thấy chương.');
    const content=normalize(row.content);
    assert(texts.every(text=>content.includes(text)),422,'Đoạn nghe phải thuộc nội dung chương.');
    const available=await voices();
    const aac=req.body.audio_format==='aac';
    const voice=(aac && !available.voices.some(v=>v.id===req.body.voice_id) ? undefined : req.body.voice_id) || available.voices[0]?.id;
    assert(available.voices.some(v=>v.id===voice),422,'Giọng đọc không có trong CIT Voice Studio.');
    const entries=await Promise.all(texts.map(async text=>{
      const key=createHash('sha256').update(JSON.stringify([available.engine,chapter,voice,text])+(aac?'aac48':'')).digest('hex');
      const file=join(cache,`${key}.${aac?'m4a':'wav'}`);
      const previous=jobs.get(key);
      return {key,file,text,exists:await stat(file).catch(()=>null),previous};
    }));
    // Account for cache hits too. Never evict a queued or generating job.
    const now=Date.now();
    const requested=new Set(entries.map(entry=>entry.key));
    const additional=[...requested].filter(key=>!jobs.has(key)).length;
    if (now>=nextCleanup || jobs.size+additional>3000) {
      for (const [key,job] of jobs) {
        if (job.finished && !requested.has(key) &&
            (now-job.finished>3600000 || jobs.size+additional>3000)) jobs.delete(key);
      }
      nextCleanup=now+60000;
    }
    const missing=new Set(entries.filter(e=>!e.exists && !['queued','generating'].includes(jobs.get(e.key)?.status)).map(e=>e.key));
    assert(queue.length+missing.size<=32 && jobs.size+additional<=3000,503,'Hàng đợi tạo giọng đang đầy. Vui lòng thử lại sau.');
    const results=entries.map(({key,file,text,exists,previous})=>{
      let job=jobs.get(key);
      if (!job || job.status==='failed' || (job===previous && job.status==='ready' && !exists)) {
        job={id:key,status:exists?'ready':'queued',voice,file,aac};
        if (exists) job.finished=Date.now();
        else {job.text=text;queue.push(job);}
        jobs.set(key,job);
      }
      return result(job);
    });
    void drain();
    res.status(results.every(job=>job.status==='ready')?200:202).json({success:true,data:batched?results:results[0]});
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
    res.set({'X-AI-Generated':'true','Content-Type':aac?'audio/mp4':'audio/wav'});
    res.sendFile(resolve(file));
  });
  return router;
}
