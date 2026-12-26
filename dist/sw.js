/* Keeps the whole app on the device. The build fills in the two marks. */
const CACHE = 'backrow-ed45a38904cd';
const FILES = ["./","./assets/Check-B5kqZJcB.js","./assets/Join-DQaZ8q5w.js","./assets/Live-BbaJPef2.js","./assets/MiniPlan-BB8wP5ew.js","./assets/Notes-DFl1Tk42.js","./assets/Report-BrrPy14d.js","./assets/RoomView-Ud8554BL.js","./assets/Rota-CjJ6Cdcd.js","./assets/School-CKmZUvz4.js","./assets/Sheet-DzXVgDnL.js","./assets/Sit-BtYV7TpY.js","./assets/Test-DbXWXyv0.js","./assets/Year-BVBeIbfB.js","./assets/besley-extra-wght-normal-BjKnrNdm.woff2","./assets/besley-latin-ext-wght-normal-DOLSWZ-A.woff2","./assets/besley-latin-wght-normal-Bshpr3Lv.woff2","./assets/bundler-Doy07xu5.js","./assets/card-DPWleOX7.js","./assets/check-BVRelbLb.js","./assets/dist-C9C7GTC3.js","./assets/engine.worker-BaIOHqAe.js","./assets/host-VLJppaFi.js","./assets/index-Ce_UPKkq.js","./assets/index-DjQjxIPP.css","./assets/libre-franklin-cyrillic-ext-wght-normal-BF3S9L6J.woff2","./assets/libre-franklin-cyrillic-wght-normal-Cg_ZRWti.woff2","./assets/libre-franklin-extra-wght-normal-CoZVA5Xr.woff2","./assets/libre-franklin-latin-ext-wght-normal-CmDdBRyW.woff2","./assets/libre-franklin-latin-wght-normal-DdsMD3nA.woff2","./assets/libre-franklin-vietnamese-wght-normal-C4iYTaSH.woff2","./assets/transport-DaAcJfX8.js","./icon.svg","./index.html","./manifest.webmanifest","./speech/alarm.wav","./speech/devoir.wav","./speech/divide.wav","./speech/essay.wav","./speech/examen.wav","./speech/leaf.wav","./speech/prova.wav","./speech/rhymes.mp3","./speech/test.wav"];
// Some hosts answer with "Vary: Origin". The files are the same either way.
const MATCH = { ignoreSearch: true, ignoreVary: true };

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('backrow-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    // Newest page when online, saved page when not.
    e.respondWith(fetch(e.request).catch(() => caches.match('./', MATCH).then((r) => r || caches.match('./index.html', MATCH))));
    return;
  }
  e.respondWith(caches.match(e.request, MATCH).then((hit) => hit || fetch(e.request)));
});
