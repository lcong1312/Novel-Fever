// Public catalog data only. Never store account responses or errors here.
export const CATALOG_TTL_MS = 30000;
export class CatalogCache {
  constructor({now=Date.now,maxEntries=256,maxBytes=8*1024*1024}={}) {
    this.now=now; this.maxEntries=maxEntries; this.maxBytes=maxBytes;
    this.entries=new Map(); this.inflight=new Map(); this.bytes=0; this.version=0;
  }
  async remember(key,load,{expiresAt=()=>Infinity}={}) {
    const cached=this.entries.get(key);
    if (cached && cached.expires>this.now()) {
      this.entries.delete(key); this.entries.set(key,cached); return cached.value;
    }
    if (cached) this.remove(key);
    if (this.inflight.has(key)) return this.inflight.get(key);
    const started=this.now(), version=this.version;
    const work=Promise.resolve().then(load).then(value=>{
      const expires=Math.min(started+CATALOG_TTL_MS,expiresAt(value));
      const bytes=Buffer.byteLength(JSON.stringify(value));
      if (this.version===version && expires>this.now() && bytes<=this.maxBytes) {
        this.remove(key); this.entries.set(key,{value,expires,bytes}); this.bytes+=bytes;
        while (this.entries.size>this.maxEntries || this.bytes>this.maxBytes) this.remove(this.entries.keys().next().value);
      }
      return value;
    }).finally(()=>{if(this.inflight.get(key)===work)this.inflight.delete(key);});
    this.inflight.set(key,work); return work;
  }
  remove(key) { const entry=this.entries.get(key); if(entry)this.bytes-=entry.bytes; this.entries.delete(key); }
  invalidate() { this.version++; this.entries.clear(); this.inflight.clear(); this.bytes=0; }
}

export class ChapterMetrics {
  invalidate() { this.snapshot=undefined; this.inflight=undefined; }
  constructor(load,{now=Date.now}={}) { this.load=load; this.now=now; this.snapshot=undefined; this.inflight=undefined; this.lastUsed=-Infinity; }
  refresh() {
    if (this.inflight) return this.inflight;
    const asOf=this.now();
    const work=Promise.resolve().then(this.load).then(rows=>{
      if (this.now()-asOf>=CATALOG_TTL_MS) throw Object.assign(new Error('Chapter metrics refresh exceeded freshness limit'),{status:503});
      const snapshot={asOf,values:new Map(rows.map(row=>[Number(row.novel_id),{
        chapter_count:Number(row.chapter_count),latest_index:Number(row.latest_index || 0),
      }]))};
      if(this.inflight===work) this.snapshot=snapshot;
      return snapshot;
    }).finally(()=>{if(this.inflight===work) this.inflight=undefined;});
    this.inflight=work;
    return work;
  }
  get() {
    this.lastUsed=this.now();
    if (this.snapshot && this.now()-this.snapshot.asOf<CATALOG_TTL_MS) {
      if (this.now()-this.snapshot.asOf>=20000) void this.refresh().catch(()=>{});
      return Promise.resolve(this.snapshot);
    }
    return this.refresh();
  }
}

export const publicCatalogCache=new CatalogCache();
