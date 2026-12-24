/* CSB ERP · POS — service worker.
 *
 * Deliberately minimal. It caches NOTHING: every page, every Supabase call (sales, PINs, stock) and every
 * update you upload goes straight to the network, exactly as in a normal browser tab.
 * Its only job: when a page cannot be opened because there is no internet, show a clear bilingual message
 * instead of the browser's error page. Unsent sales stay safe on the device (they are kept by index.html).
 */
const VERSION = 'csb-sw-2';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);   // nothing of ours is cached; clean up anything left over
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

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.mode !== 'navigate' || r.method !== 'GET') return;          // data, scripts, images: untouched (browser handles them)
  e.respondWith((async () => {
    try { return await fetch(r); }                                    // always the newest page from the server
    catch (err) { return new Response(OFFLINE, {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}}); }
  })());
});
