/* CSB ERP · POS — service worker.
 *
 * Pages (index.html, order.html, status.html) always come from the network first, so an update you upload is used
 * at once. A copy of each page, the Supabase library and the fonts is kept, so a refresh or a tablet restart with
 * no internet still opens the till (the restaurant's data then comes from the snapshot index.html keeps on the device).
 * Supabase calls (sales, PINs, stock) are never touched by this worker. Videos are not cached.
 * If a page was never opened online on this device, the bilingual "No internet" page is shown instead.
 */
const VERSION = 'csb-sw-3';
const SHELL = 'csb-shell-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== SHELL) await caches.delete(k);   // keep only the current app-shell cache
  await self.clients.claim();
})()));

const OFFLINE = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>No internet · CSB POS</title><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#111827;color:#f3f4f6;font:17px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans Arabic",Tahoma,sans-serif;padding:24px;box-sizing:border-box}
.c{max-width:520px;text-align:center}h1{font-size:26px;margin:0 0 8px}p{margin:0 0 14px;color:#d1d5db}.ar{direction:rtl;margin-top:26px;padding-top:22px;border-top:1px solid #374151}
button{margin-top:10px;min-height:56px;padding:0 28px;border:0;border-radius:14px;background:#f59e0b;color:#111827;font:700 18px system-ui,sans-serif;cursor:pointer}
</style></head><body><div class="c">
<h1>No internet connection</h1><p>The register opens again as soon as the connection is back. Sales that were not sent yet are safe on this device and are sent automatically.</p>
<div class="ar"><h1>لا يوجد اتصال بالإنترنت</h1><p>يفتح النظام مرة أخرى فور عودة الاتصال. المبيعات التي لم تُرسل بعد محفوظة على هذا الجهاز وتُرسل تلقائيًا.</p></div>
<p id="q" hidden style="margin-top:18px;padding:12px 14px;border-radius:12px;background:#1f2937;color:#fde68a"></p>
<button onclick="location.reload()">Try again · حاول مرة أخرى</button></div>
<script>addEventListener('online', () => location.reload());
// how many changes wait in the app's outbox on this device (read only: never creates the outbox database)
try { const r = indexedDB.open('csb-outbox');
  r.onupgradeneeded = () => r.transaction.abort();
  r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains('batches')) return d.close();
    const c = d.transaction('batches').objectStore('batches').count();
    c.onsuccess = () => { const n = c.result; d.close(); if (!n) return; const q = document.getElementById('q'); q.hidden = false;
      q.innerHTML = n + (n === 1 ? ' change is' : ' changes are') + ' waiting on this device and will be sent automatically.<br><span dir="rtl">' + n + ' تغييرات محفوظة على هذا الجهاز بانتظار الإرسال تلقائيًا.</span>'; }; };
} catch (e) {}
</script></body></html>`;

const LIBS = /^https:\/\/(cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@|fonts\.googleapis\.com\/|fonts\.gstatic\.com\/)/;
const pageKey = u => { const x = new URL(u); return x.origin + (x.pathname.endsWith('/') ? x.pathname + 'index.html' : x.pathname); };

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const url = new URL(r.url);
  if (r.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(r);
        if (res && res.ok && url.origin === self.location.origin) { const c = await caches.open(SHELL); await c.put(pageKey(r.url), res.clone()); }
        return res;
      } catch (err) {
        const hit = await caches.match(pageKey(r.url));
        if (hit) return hit;                                              // no internet: open the saved copy of the page
        return new Response(OFFLINE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
      }
    })());
    return;
  }
  // the Supabase library and fonts: use the saved copy, refresh it in the background
  if (LIBS.test(r.url) || (url.origin === self.location.origin && url.pathname === '/vendor/supabase.js')) {   // (the second: the local test server's copy)
    e.respondWith((async () => {
      const c = await caches.open(SHELL), hit = await c.match(r.url);
      const net = fetch(r).then(res => { if (res && (res.ok || res.type === 'opaque')) c.put(r.url, res.clone()); return res; }).catch(() => null);
      return hit || (await net) || new Response('', { status: 504 });
    })());
    return;
  }
  // icons and the manifest of this site: network first, saved copy when offline
  if (url.origin === self.location.origin && /\.(png|svg|ico|webmanifest|json)$/.test(url.pathname) && !url.pathname.includes('/videos/')) {
    e.respondWith((async () => {
      const c = await caches.open(SHELL);
      try { const res = await fetch(r); if (res && res.ok) c.put(r.url, res.clone()); return res; }
      catch (err) { return (await c.match(r.url)) || new Response('', { status: 504 }); }
    })());
  }
  // everything else (Supabase data, videos, payments): untouched
});
