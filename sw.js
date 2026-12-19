'use strict';
// 只保存公开首页的一个副本。绝不转存导航请求的 Cookie、认证头、查询参数或本地数据。
const HOME=new URL('/DAOHANG/',self.location.origin).href;
const STORE='DAOHANG-public-home-v1';
const homepage=url=>url===HOME||url===HOME+'index.html';
const enabled=self.registration.scope===HOME;
let pending;

async function readHome(){
  try{return await caches.match(HOME,{cacheName:STORE})}catch{return undefined}
}
async function downloadHome(){
  const response=await fetch(HOME,{
    mode:'same-origin',credentials:'omit',cache:'no-cache',redirect:'error',referrerPolicy:'no-referrer'
  });
  if(response.status!==200||response.type!=='basic'||response.url!==HOME||
     !/^text\/html\b/i.test(response.headers.get('Content-Type')||'')||
     /\b(?:no-store|private)\b/i.test(response.headers.get('Cache-Control')||'')||
     /\b(?:cookie|authorization)\b/i.test(response.headers.get('Vary')||''))return response;
  try{
    const store=await caches.open(STORE);
    const previous=await store.match(HOME);
    const tag=response.headers.get('ETag');
    if(tag&&previous?.headers.get('ETag')===tag)return response;
    const body=await response.clone().text();
    if(!body.includes('<title>航标</title>')||!body.includes('id="searchbar"')||
       !body.includes('id="grid"')||!body.includes('gugu-nav-config-v1')||
       !/<\/html>\s*$/i.test(body))return response;
    if(!previous||body!==await previous.text())await store.put(HOME,response.clone());
  }catch{/* 缓存不可写不影响在线使用。 */}
  return response;
}
function refresh(){
  // 重叠的窗口共用同一轮下载，避免慢请求覆盖新版。
  if(!pending)pending=downloadHome().finally(()=>{pending=null});
  return pending;
}
self.addEventListener('install',event=>{
  if(enabled)event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate',event=>{
  if(enabled)event.waitUntil(refresh().catch(()=>{}));
});
self.addEventListener('message',event=>{
  if(enabled&&event.data==='refresh-home'&&homepage(event.source?.url))event.waitUntil(refresh().catch(()=>{}));
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(!enabled||req.method!=='GET'||req.mode!=='navigate'||req.destination!=='document'||
     !homepage(req.url)||req.cache==='no-store'||req.headers.has('Range')||req.headers.has('Authorization'))return;
  const bypass=req.cache==='reload'||req.cache==='no-cache'||
    /no-cache/i.test(req.headers.get('Cache-Control')||'');
  const cached=readHome();
  const fresh=refresh();
  event.waitUntil(fresh.catch(()=>{}));
  event.respondWith((async()=>{
    const copy=await cached;
    if(copy&&!bypass)return copy;
    try{
      const next=await fresh;
      return copy&&!next.ok?copy:next.clone();
    }catch{
      if(copy)return copy;
      return fetch(req);
    }
  })());
});
