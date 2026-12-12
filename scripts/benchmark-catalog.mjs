import {writeFile} from 'node:fs/promises';

const args=process.argv.slice(2);
const option=(name,fallback)=>args.includes(name)?args[args.indexOf(name)+1]:fallback;
const base=option('--base','http://127.0.0.1:8787/api').replace(/\/$/,'');
const samples=Math.max(2,Math.min(30,Number(option('--samples','10'))));
const paths=[
  '/books?view=card&limit=20&sort=-new_chap_at',
  '/books?view=card&limit=6&sort=-vote_count',
  '/topboxes?view=card&limit=9',
  '/books/ranking?view=card&type=view&limit=20',
  '/books?view=card&sort=-chapter_count&limit=20',
  '/books?view=card&filter[keyword]=Hoang&limit=20',
];
async function measure(path) {
  const start=performance.now();
  const response=await fetch(base+path,{signal:AbortSignal.timeout(20000),headers:{'Accept-Encoding':'gzip'}});
  const body=await response.text();
  if (!response.ok) throw new Error(`${path}: ${response.status} ${body}`);
  const payload=JSON.parse(body);
  return {ms:Math.round(performance.now()-start),decodedBytes:Buffer.byteLength(body),wireBytes:Number(response.headers.get('content-length')),encoding:response.headers.get('content-encoding'),count:payload.data?.length,remainingTtlMs:payload.catalog_ttl_ms};
}
const results=[];
for(const path of paths) {
  const first=await measure(path),repeated=[];
  for(let i=0;i<samples;i++) repeated.push(await measure(path));
  const times=repeated.map(value=>value.ms).sort((a,b)=>a-b);
  const concurrent=await Promise.all(Array.from({length:5},()=>measure(path)));
  const result={path,first,warmP50Ms:times[Math.ceil(times.length*0.5)-1],warmP95Ms:times[Math.ceil(times.length*0.95)-1],concurrentMaxMs:Math.max(...concurrent.map(value=>value.ms))};
  results.push(result); console.log(JSON.stringify(result));
}
const output={measuredAt:new Date().toISOString(),base,samples,results};
if (args.includes('--output')) await writeFile(option('--output'),JSON.stringify(output,null,2)+'\n');
