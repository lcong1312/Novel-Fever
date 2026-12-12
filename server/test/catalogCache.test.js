import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CatalogCache,ChapterMetrics} from '../src/catalogCache.js';

test('public cache shares concurrent loads, expires from request start and never caches errors',async()=>{
  let now=0,calls=0,finish;
  const cache=new CatalogCache({now:()=>now});
  const load=()=>{calls++;return new Promise(resolve=>{finish=resolve;});};
  const first=cache.remember('same',load),second=cache.remember('same',load);
  await Promise.resolve(); assert.equal(calls,1);
  now=5000; finish({books:[1]}); assert.deepEqual(await first,await second);
  now=29999; assert.deepEqual(await cache.remember('same',()=>{throw Error('cached');}),{books:[1]});
  now=30000; assert.deepEqual(await cache.remember('same',async()=>({books:[2]})),{books:[2]});
  await assert.rejects(cache.remember('failure',async()=>{throw Error('offline');}));
  assert.equal(await cache.remember('failure',async()=>42),42);
});

test('cache is bounded and invalidated in-flight responses cannot repopulate it',async()=>{
  const cache=new CatalogCache({maxEntries:2,maxBytes:100});
  let finish;
  const old=cache.remember('old',()=>new Promise(resolve=>{finish=resolve;}));
  await Promise.resolve(); cache.invalidate(); finish('old'); await old;
  assert.equal(await cache.remember('old',async()=> 'new'),'new');
  await cache.remember('two',async()=>2); await cache.remember('three',async()=>3);
  assert.equal(cache.entries.size,2);
  await cache.remember('huge',async()=> 'x'.repeat(200)); assert.equal(cache.entries.has('huge'),false);
});

test('metric dependencies cannot extend a catalog response past their expiration',async()=>{
  let now=10000,calls=0;
  const cache=new CatalogCache({now:()=>now});
  const load=async()=>{calls++;return {value:calls,validUntil:12000};};
  await cache.remember('metrics',load,{expiresAt:value=>value.validUntil});
  now=12001; await cache.remember('metrics',load,{expiresAt:value=>value.validUntil});
  assert.equal(calls,2); assert.equal(cache.entries.has('metrics'),false);
});

test('chapter snapshots coalesce refreshes, use real counts and do not return expired data on failure',async()=>{
  let now=0,calls=0,fail=false;
  const metrics=new ChapterMetrics(async()=>{
    calls++; if(fail) throw Error('database unavailable');
    return [{novel_id:7,chapter_count:540,latest_index:600}];
  },{now:()=>now});
  const [a,b]=await Promise.all([metrics.get(),metrics.get()]);
  assert.equal(calls,1); assert.equal(a,b); assert.equal(a.values.get(7).chapter_count,540);
  now=20001; await metrics.get(); await metrics.refresh(); assert.equal(calls,2);
  fail=true; now=50002; await assert.rejects(metrics.get());
  fail=false; assert.equal((await metrics.get()).asOf,50002);
});
