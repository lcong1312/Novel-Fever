import {test} from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createVoiceRouter} from '../src/voice.js';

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
  app.use('/api',createVoiceRouter({fetcher,cache,chapterQuery:async ()=>[{content:'The chapter contains a sentence. And another sentence.'}]}));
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
  assert.equal((await fetch(`${base}/tts/audio/not-a-hash`)).status,404);
});

test('CIT bridge refuses a nonlocal upstream',()=>{
  assert.throws(()=>createVoiceRouter({origin:'https://example.com'}),/local/);
});
