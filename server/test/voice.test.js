import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {mkdtemp,readdir,rm,stat,writeFile,utimes} from 'node:fs/promises';
import {setImmediate as flush} from 'node:timers/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createVoiceRouter} from '../src/voice.js';
import {warmupBatches} from '../src/voiceWarmup.js';
import {createVoiceCache} from '../src/voiceCache.js';

test('voice cache scans once, protects a full batch and reconciles external changes',async t=>{
  const cache=await mkdtemp(join(tmpdir(),'novel-audio-index-'));
  t.after(()=>rm(cache,{recursive:true,force:true}));
  const paths=['a','b','c','d','e'].map(c=>join(cache,c.repeat(64)+'.m4a'));
  const unrelated=join(cache,'keep.txt');
  await Promise.all([...paths.slice(0,3),unrelated].map(file=>writeFile(file,'1234')));
  await utimes(paths[0],1,1);
  let calls=0, time=1;
  const record=createVoiceCache(cache,8,{now:()=>time,inspect:path=>{calls++;return stat(path);}});
  await record(paths.slice(1,3));
  await assert.rejects(stat(paths[0]),{code:'ENOENT'});
  assert.equal(calls,5);
  await writeFile(paths[3],'5678');
  await record([paths[3]]);
  assert.equal(calls,6);
  await assert.rejects(stat(paths[1]),{code:'ENOENT'});
  await writeFile(paths[3],'12345678');
  await record([paths[3]]);
  await assert.rejects(stat(paths[2]),{code:'ENOENT'});
  await writeFile(paths[4],'new');
  time+=1800001;
  await record([paths[4]]);
  assert.deepEqual((await readdir(cache)).sort(),['e'.repeat(64)+'.m4a','keep.txt']);
});

const cuda = {status:'ok',device:'cuda',backend:'pytorch',engine:'VieNeu-TTS-v3-Turbo (GPU)'};
const cold = {available:true,graphs:0,max_graphs:8,used_gb:0.6,effective_limit_gb:6};
const preset = [{id:'private',isCloned:true},{id:'builtin',isCloned:false}];
function activeUser(req,_res,next) {
  req.user={id:1,isactive:1};
  next();
}
function testWav() {
  const bytes=Buffer.alloc(64);
  bytes.write('RIFF');
  bytes.write('WAVE',8);
  return bytes;
}

test('warm-up stays within the CIT graph and memory limits',()=>{
  for (const limits of [{available:false},{graphs:1},{max_graphs:0},{effective_limit_gb:1}]) {
    assert.deepEqual(warmupBatches({...cold,...limits}),[]);
  }
  assert.equal(warmupBatches({...cold,max_graphs:1}).length,1);
  assert.equal(warmupBatches({...cold,effective_limit_gb:1.5}).length,1);
  assert.equal(warmupBatches({...cold,effective_limit_gb:2.5}).length,2);
  const batches=warmupBatches(cold);
  assert.deepEqual(batches.map(texts=>texts.length),[1,4,4]);
  assert.ok(batches[1].every(text=>text.length<=256));
  assert.ok(batches[2].every(text=>text.length>256 && text.length<=300));
});

test('warm-up waits for CUDA, uses presets, skips hot graphs and recovers after a CIT restart',async t=>{
  const cache=await mkdtemp(join(tmpdir(),'novel-warm-'));
  t.after(()=>rm(cache,{recursive:true,force:true}));
  t.mock.timers.enable({apis:['setTimeout']});
  const passes=[];
  let health={status:'loading'}, graphs=0;
  const fetcher=async (url,options)=>{
    if (url.pathname==='/health') return Response.json(health);
    if (url.pathname==='/api/gpu/memory') return Response.json({...cold,graphs});
    if (url.pathname==='/voices') return Response.json(preset);
    const {voice_id,texts}=JSON.parse(options.body);
    passes.push([url.pathname,voice_id]);
    graphs++;
    return texts ? Response.json({clips:texts.map(()=>testWav().toString('base64'))}) : new Response(testWav());
  };
  const stop=createVoiceRouter({fetcher,cache}).startWarmup();
  t.after(stop);
  await flush();
  const tick=async ms=>{t.mock.timers.tick(ms);await flush();};
  health={...cuda,device:'cpu'};
  await tick(5000);
  assert.deepEqual(passes,[]);
  health=cuda;
  await tick(30000);
  assert.deepEqual(passes,[
    ['/api/tts/generate','builtin'],
    ['/api/tts/narration-batch','builtin'],
    ['/api/tts/narration-batch','builtin'],
  ]);
  await tick(30000);
  assert.equal(passes.length,3);
  graphs=0;
  await tick(30000);
  assert.equal(passes.length,6);
  stop();
  graphs=0;
  await tick(30000);
  assert.equal(passes.length,6);
  assert.deepEqual(await readdir(cache),[]);
});

test('a failed warm-up releases the GPU queue for an arriving chapter request',async t=>{
  const cache=await mkdtemp(join(tmpdir(),'novel-warm-queue-'));
  t.after(()=>rm(cache,{recursive:true,force:true}));
  let finishWarmup;
  const pending=new Promise(resolve=>{finishWarmup=resolve;});
  const texts=[];
  const fetcher=async (url,options)=>{
    if (url.pathname==='/health') return Response.json(cuda);
    if (url.pathname==='/api/gpu/memory') return Response.json(cold);
    if (url.pathname==='/voices') return Response.json(preset);
    texts.push(JSON.parse(options.body).text);
    return texts.length===1 ? pending : new Response(testWav());
  };
  const router=createVoiceRouter({cache,fetcher,chapterQuery:async()=>[{content:'Chương một.'}]});
  const app=express();
  app.use(express.json(),activeUser,router);
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  t.after(router.startWarmup());
  await flush();
  const base='http://127.0.0.1:'+server.address().port;
  const response=await fetch(base+'/tts/jobs',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({chapter_id:1,text:'Chương một.'})});
  let {data:job}=await response.json();
  assert.equal(job.status,'queued');
  assert.equal(texts.length,1);
  finishWarmup(new Response('invalid WAV'));
  for(let n=0;n<100 && job.status!=='ready';n++) {
    await new Promise(resolve=>setTimeout(resolve,10));
    job=(await (await fetch(base+'/tts/jobs/'+job.id)).json()).data;
  }
  assert.equal(job.status,'ready');
  assert.deepEqual(texts.slice(1),['Chương một.']);
  assert.deepEqual(await readdir(cache),[job.id+'.wav']);
});

test('CIT bridge validates chapter text, hides cloned voices, queues, caches and serves seekable AI WAV',async t=>{
  const cache=await mkdtemp(join(tmpdir(),'novel-cit-'));
  let generations=0;
  const bytes=Buffer.alloc(64); bytes.write('RIFF'); bytes.write('WAVE',8);
  const fetcher=async (url,options)=>{
    assert.equal(url.hostname,'127.0.0.1');
    assert.equal(options.headers?.['X-Forwarded-For'],undefined);
    if (url.pathname==='/health') return Response.json({status:'ok',engine:'test-model'});
    if (url.pathname==='/voices') return Response.json([{id:'builtin',name:'Built in',isCloned:false},{id:'private',name:'Private clone',isCloned:true}]);
    assert.equal(url.pathname,'/api/tts/generate');
    assert.equal(JSON.parse(options.body).voice_id,'builtin');
    ++generations;
    await new Promise(resolve=>setTimeout(resolve,30));
    return new Response(bytes,{headers:{'Content-Type':'audio/wav'}});
  };
  const app=express(); app.use(express.json());
  let allowed=true;
  app.use('/api',(req,res,next)=>allowed ? activeUser(req,res,next) : next(),
    createVoiceRouter({fetcher,cache,chapterQuery:async ()=>[{content:'The chapter contains a sentence. And another sentence.'}]}));
  app.use((error,_req,res,_next)=>res.status(error.status || 500).json({message:error.message}));
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(async ()=>{await new Promise(resolve=>server.close(resolve));await rm(cache,{recursive:true,force:true});});
  const base=`http://127.0.0.1:${server.address().port}/api`;
  const post=body=>fetch(`${base}/tts/jobs`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const voices=await (await fetch(`${base}/tts/voices`)).json();
  assert.deepEqual(voices.data.voices.map(v=>v.id),['builtin']);
  assert.equal((await post({chapter_id:'macthu-chapter-1',text:'unrelated text'})).status,422);
  assert.equal((await post({chapter_id:'macthu-chapter-1',text:'The chapter',voice_id:'private'})).status,422);
  const body={chapter_id:'macthu-chapter-1',text:'The chapter',voice_id:'builtin'};
  const first=await post(body);assert.equal(first.status,202);
  let {data:job}=await first.json();
  assert.equal((await (await post(body)).json()).data.id,job.id);
  while (job.status!=='ready') {await new Promise(resolve=>setTimeout(resolve,10));job=(await (await fetch(`${base}/tts/jobs/${job.id}`)).json()).data;}
  assert.equal((await post(body)).status,200); assert.equal(generations,1);
  const audio=await fetch(`${base}${job.audio_url}`,{headers:{Range:'bytes=0-11'}});
  assert.equal(audio.status,206);assert.equal(audio.headers.get('x-ai-generated'),'true');
  assert.equal((await audio.arrayBuffer()).byteLength,12);
  assert.match(audio.headers.get('cache-control'),/no-store/);
  assert.match(audio.headers.get('vary'),/Authorization/i);
  assert.equal((await fetch(`${base}/tts/audio/not-a-hash`)).status,404);
  allowed=false;
  assert.equal((await fetch(base+job.audio_url,{headers:{Range:'bytes=0-11'}})).status,401);
  assert.equal((await post(body)).status,401);
  assert.equal(generations,1);
});

test('CIT bridge refuses a nonlocal upstream',()=>{
  assert.throws(()=>createVoiceRouter({origin:'https://example.com'}),/local/);
});

test('chapter batches share one inference pass, deduplicate clips and keep segment order',async t=>{
  const cache=await mkdtemp(join(tmpdir(),'novel-batch-'));
  const passes=[];
  const fetcher=async(url,options)=>{
    if(url.pathname==='/health') return Response.json({status:'ok',engine:'batch-test'});
    if(url.pathname==='/voices') return Response.json([{id:'builtin',isCloned:false}]);
    assert.equal(url.pathname,'/api/tts/narration-batch');
    const {texts}=JSON.parse(options.body);
    passes.push(texts);
    return Response.json({clips:texts.map(text=>{
      const bytes=Buffer.alloc(64);bytes.write('RIFF');bytes.write('WAVE',8);bytes.write(text,44);
      return bytes.toString('base64');
    })});
  };
  const app=express();app.use(express.json());
  app.use(activeUser,createVoiceRouter({cache,fetcher,chapterQuery:async()=>[{content:'Alpha Beta Gamma'}]}));
  app.use((err,_req,res,_next)=>res.status(err.status || 500).end());
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await rm(cache,{recursive:true,force:true});});
  const base='http://127.0.0.1:'+server.address().port;
  const post=texts=>fetch(base+'/tts/jobs/batch',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chapter_id:1,texts})});
  assert.equal((await post(['Alpha','Unknown'])).status,422);
  const texts=['Alpha','Beta','Alpha','Gamma'];
  const requests=await Promise.all([post(texts),post(texts)]);
  const [first,second]=await Promise.all(requests.map(async r=>(await r.json()).data));
  assert.deepEqual(first.map(j=>j.id),second.map(j=>j.id));
  for(let i=0;i<texts.length;i++){
    const path=base+'/tts/jobs/'+first[i].id;
    let job=first[i];
    for(let n=0;n<100 && job.status!=='ready';n++){await new Promise(r=>setTimeout(r,10));job=(await(await fetch(path)).json()).data;}
    assert.equal(job.status,'ready');
    const audio=Buffer.from(await(await fetch(base+job.audio_url)).arrayBuffer());
    assert.equal(audio.subarray(44,44+texts[i].length).toString(),texts[i]);
  }
  assert.deepEqual(passes,[['Alpha','Beta','Gamma']]);
});
