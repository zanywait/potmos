/* POTMOS — 서비스 워커 (홈 화면 앱 설치 + 앱 껍데기 오프라인 캐시)
   - 앱 화면(/ · index.html)은 "저장본 먼저"(라운드 573): 저장해 둔 판으로 바로 열고 새 판은 뒤에서 받아 다음 실행 때 반영. 처음 열 때만 네트워크를 기다린다.
   - 아이콘/매니페스트 등 정적 파일은 "캐시 우선".
   - API·다른 도메인 요청은 건드리지 않는다(서버 연결 시 데이터가 캐시되지 않도록).
   배포 후 캐시를 강제로 새로 받게 하려면 VERSION 만 올리면 된다. */
const VERSION = 'potmos-v555';
// 라운드 168: 내장 에셋(assets/emb · 이름 = 내용 해시라 바뀌지 않음)은 버전과 따로 오래 두는 캐시 — 앱을 업데이트해도 다시 받지 않는다
const EMB = 'potmos-emb-1';
const isEmb = (p) => /\/assets\/emb\/[0-9a-f]{12}\.(webp|png|jpg|mp3)$/i.test(p);
/* 라운드 340(대표님 2026-11-18 '다이어트'): 설치 · 업데이트 때 전체(약 40MB · 4세계)를 미리 받던 것을 없앰.
   그림은 처음 볼 때 받아 두고(아래 fetch), 앱이 '와이파이 · 데이터 절약 아님 · 쉬는 때'에 입장한 세계 + 공통 몫만 목록으로 보내면(warm 메시지) 아직 없는 것만 하나씩 받음 */
let warming = null, pausedUntil = 0;   /* 라운드 561(대표님 12-07 20:29 '끊기지 않게'): 앱이 '지금 만지는 중'이라고 알리면 그동안 받기를 멈춤(1.2초 뒤 저절로 이어 받음) */
const waitIdle = async () => { let n = 0; while(Date.now() < pausedUntil && n++ < 300) await new Promise(r => setTimeout(r, 100)); };
async function warmEmb(files, sig){
  let k = 0, bad = 0;
  try{
    const c = await caches.open(EMB);
    const cv = await caches.open(VERSION);   /* 라운드 369: 퀴즈 · 여행 배경 · 도움말 그림(이름이 그대로라 버전 캐시에 · 새 버전이면 다시 받음) */
    for(const f of files){
      if(/^assets\/(quiz|explore|help)\/[\w-]+\.(webp|png|jpg)$/i.test(f)){ const u = './' + f; if(await caches.match(u)) continue; try{ const res = await fetch(u); if(res.ok) await cv.put(u, res); }catch(e){} continue; }
      if(!/^[0-9a-f]{12}\.(webp|png|jpg|mp3)$/i.test(f)) continue; const u = './assets/emb/' + f; if(await c.match(u)) continue; await waitIdle(); try{ const res = await fetch(u); if(res.ok) await c.put(u, res); else bad++; }catch(e){ bad++; }
      if(++k % 4 === 0) await new Promise(r => setTimeout(r, 120)); }   /* 라운드 558(12번): 네 개마다 잠깐 쉼 — 앱 요청 · 그림과 통신 · 저장을 다투지 않게 */
    if(sig && !bad){ const cs = await self.clients.matchAll({ type:'window' }); cs.forEach(x => x.postMessage({ type:'warmDone', sig })); }   /* 다 받음 → 앱이 기억(다음부터 안 훑음) */
  }catch(e){}
}
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'warmPause') { pausedUntil = Date.now() + 1200; return; }
  if (d.type === 'warm' && Array.isArray(d.files)) { if (warming) return; warming = warmEmb(d.files.slice(0, 2000), typeof d.sig === 'string' ? d.sig.slice(0, 200) : '').finally(() => { warming = null; }); e.waitUntil(warming); }
});
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/badge-96.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/mark-whisky.png', './icons/mark-wine.png', './icons/mark-watch.png', './icons/mark-vehicle.png', './icons/mark-wonders.png',   /* 라운드 589: 알림 오른쪽 그림 */
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      /* 라운드 576: 앱 화면은 한 번만 받아 두 이름에 넣음(예전 = './' 와 './index.html' 을 따로 받아 처음 접속 때 0.8MB 를 더 받음 · 그림과 회선을 다툼)
         · cache:'no-cache' = 브라우저가 방금 받은 것과 같으면 304(거의 0) · 새 판이면 새로 */
      .then((c) => Promise.all([
        fetch('./', { cache: 'no-cache', credentials: 'same-origin' }).then((res) => (res && res.ok && !res.redirected ? Promise.all([c.put('./', res.clone()), c.put('./index.html', res)]) : null)).catch(() => {}),
        ...SHELL.filter((u) => u !== './' && u !== './index.html').map((u) => c.add(u).catch(() => {})),
      ]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== EMB).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (/^\/ops(\/|$)/.test(url.pathname)) return;   /* 라운드 84: 운영 콘솔(PWA)은 자기 서비스 워커가 맡는다 — 앱 캐시(index.html)에 섞이지 않게 */

  // 라운드 37: 공개 약관 페이지(refund.html 등)는 그대로 네트워크에서 — 앱 화면(index.html) 캐시에 섞이지 않게
  if (req.mode === 'navigate' && /\/[a-z]+\.html$/i.test(url.pathname) && !/\/index\.html$/i.test(url.pathname)) {
    // 라운드 471(2026-11-28 외부 점검 보고 '발견 사항 07'): 오프라인일 때 약관 대신 앱 화면(index.html)이 열리던 것 → 연결이 필요하다는 안내 페이지
    e.respondWith(fetch(req).catch(() => new Response('<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>POTMOS</title></head>'
      + '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0d14;color:#e9e4d8;font-family:system-ui,sans-serif;text-align:center;padding:24px">'
      + '<div><p style="font-size:17px;margin:0 0 8px">인터넷 연결이 필요해요</p><p style="font-size:14px;opacity:.7;margin:0 0 20px">약관 · 정책 문서는 연결된 뒤에 볼 수 있어요.</p>'
      + '<a href="./" style="color:#d8b56a">앱으로 돌아가기</a></div></body></html>', { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } })));
    return;
  }
  /* 라운드 573(대표님 12-09 '출발'): 앱 화면(/ · /index.html)은 저장해 둔 판으로 바로 열고, 새 판은 뒤에서 받아 다음 실행 때 적용
     (예전 = 네트워크 먼저 → 열 때마다 서버 확인 · 배포 뒤엔 2.4MB 를 다 받을 때까지 빈 화면). 처음 열 때(저장본 없음)만 네트워크를 기다림.
     점검 모드 · 세션 · 데이터는 서버 응답이라 그대로 바로 걸림. 새 서비스 워커가 들어오면 ResumeGuard 가 새로 고침(라운드 551 = 돌아올 때 · 라운드 608 = 켠 직후 30초 안에도). */
  if (req.mode === 'navigate' && /\/(index\.html)?$/i.test(url.pathname)) {
    const net = fetch('./', { cache: 'no-cache', credentials: 'same-origin' }).then((res) => {   /* 라운드 576: './' 로 받음 = 브라우저가 이미 받아 둔 것과 같은 주소라 바뀌지 않았으면 304 */
      if (res && res.ok && !res.redirected && /text\/html/i.test(res.headers.get('content-type') || '')) {
        const copy = res.clone(), copy2 = res.clone(); return caches.open(VERSION).then((c) => Promise.all([c.put('./index.html', copy), c.put('./', copy2)])).then(() => res, () => res);
      }
      return res;
    });
    e.waitUntil(net.catch(() => {}));
    e.respondWith(caches.match('./index.html').then((hit) => hit || net.then((res) => (res && res.ok ? res : caches.match('./').then((r) => r || res))))
      .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')).then((r) => r || Response.error())));
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)); }
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  if (isEmb(url.pathname)) {   /* 라운드 168: 내장 에셋 = 오래 두는 캐시 우선 · 네트워크가 한 번 끊겨도 한 번 더 받아 본다 */
    e.respondWith(caches.open(EMB).then((c) => c.match(req, { ignoreSearch:true }).then((hit) => hit || fetch(req).catch(() => fetch(req)).then((res) => {
      if (res && res.ok && !url.search) c.put(req, res.clone());
      return res;
    }))));
    return;
  }
  const isStatic = /\.(png|jpe?g|webp|svg|ico|webmanifest|mp3)$/i.test(url.pathname);   /* 라운드 166: 그 밖의 정적 파일도 캐시 우선 */
  if (!isStatic) return;
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }))
  );
});

/* 라운드 112: 휴대폰 푸시 알림 — 서버(Web Push · aes128gcm)가 보낸 { title, body, tag, url } 을 알림으로 띄우고, 누르면 앱을 연다 */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const title = d.title || 'POTMOS';
  /* 라운드 566(대표님 12-08 '알림이 작동 안 해'): 받아서 띄운 결과를 열려 있는 앱 화면과 서버에 알림 — 서버는 '보냄'인데 폰에 안 뜰 때 어디서 사라졌는지 알 수 있게(확인표 n 만 보냄) */
  const tell = (stage, err) => Promise.all([
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => cs.forEach((c) => c.postMessage({ type: 'pushGot', stage, err: err || '', tag: d.tag || '', n: d.n || '' }))).catch(() => {}),
    (d.n && typeof d.ack === 'string' && /^https:\/\//.test(d.ack))
      ? fetch(d.ack + '?n=' + encodeURIComponent(d.n) + '&s=' + stage + (err ? '&e=' + encodeURIComponent(err) : ''), { method: 'POST', mode: 'no-cors', keepalive: true }).catch(() => {}) : null,
  ]);
  /* 라운드 589: 서버가 정한 우리 그림(./icons/mark-*.png)만 · 라운드 590(대표님 12-09 22:45): icon 'none' = 오른쪽 그림 없음(세계 알림) · 그 밖 = 팟모스 로고 */
  const opt = { body: d.body || '', tag: d.tag || 'potmos', renotify: !!d.tag, badge: './icons/badge-96.png', data: { url: d.url || './' }, vibrate: [80, 40, 80] };
  if (d.icon !== 'none') opt.icon = (typeof d.icon === 'string' && /^\.\/icons\/mark-[a-z]+\.png$/.test(d.icon)) ? d.icon : './icons/icon-192.png';
  e.waitUntil(self.registration.showNotification(title, opt).then(() => tell('shown'), (err) => tell('error', String((err && err.message) || err).slice(0, 80))));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.location.href).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const same = list.find((c) => c.url.split('#')[0] === url) || list[0];
    if (same) { try { same.navigate && same.url.split('#')[0] !== url && same.navigate(url); } catch (err) {} return same.focus(); }
    return self.clients.openWindow(url);
  }));
});
