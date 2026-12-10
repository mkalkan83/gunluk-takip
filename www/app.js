'use strict';

const $ = (id) => document.getElementById(id);
const TIMEOUT = 12000;

const NEWS_FEEDS = [
  { name: 'TRT Haber', url: 'https://www.trthaber.com/manset_articles.rss' },
  { name: 'AA', url: 'https://www.aa.com.tr/tr/rss/default?cat=guncel' },
  { name: 'BBC Türkçe', url: 'https://feeds.bbci.co.uk/turkce/rss.xml' },
];
const MAX_NEWS = 10;

// ---------- yardımcılar ----------
async function getText(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}
const getJSON = async (url) => JSON.parse(await getText(url));
const parseXML = (s) => new DOMParser().parseFromString(s, 'text/xml');
const fmtTL = (n) => n.toLocaleString('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' ₺';
const save = (k, v) => localStorage.setItem(k, JSON.stringify({ t: Date.now(), v }));
const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const hhmm = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

// ---------- döviz ----------
async function fetchRates() {
  try {
    const xml = parseXML(await getText('https://www.tcmb.gov.tr/kurlar/today.xml'));
    const pick = (code) => {
      const c = xml.querySelector(`Currency[Kod="${code}"]`);
      return parseFloat(c.querySelector('ForexSelling').textContent);
    };
    const date = xml.querySelector('Tarih_Date')?.getAttribute('Tarih') || '';
    return { usd: pick('USD'), eur: pick('EUR'), src: `TCMB döviz satış${date ? ' · ' + date : ''}` };
  } catch (e) {
    const j = await getJSON('https://open.er-api.com/v6/latest/USD');
    return { usd: j.rates.TRY, eur: j.rates.TRY / j.rates.EUR, src: 'open.er-api.com (yedek kaynak)' };
  }
}
function showRates(d, cachedAt) {
  $('usd').textContent = fmtTL(d.usd);
  $('eur').textContent = fmtTL(d.eur);
  $('rate-src').textContent = d.src + (cachedAt ? ` · çevrimdışı, ${hhmm(cachedAt)} verisi` : '');
}

// ---------- hava ----------
const WMO = {
  0: ['☀️', 'Açık'], 1: ['🌤️', 'Az bulutlu'], 2: ['⛅', 'Parçalı bulutlu'], 3: ['☁️', 'Kapalı'],
  45: ['🌫️', 'Sisli'], 48: ['🌫️', 'Kırağılı sis'],
  51: ['🌦️', 'Hafif çisenti'], 53: ['🌦️', 'Çisenti'], 55: ['🌦️', 'Yoğun çisenti'],
  56: ['🌧️', 'Dondurucu çisenti'], 57: ['🌧️', 'Dondurucu çisenti'],
  61: ['🌧️', 'Hafif yağmur'], 63: ['🌧️', 'Yağmur'], 65: ['🌧️', 'Kuvvetli yağmur'],
  66: ['🌧️', 'Dondurucu yağmur'], 67: ['🌧️', 'Dondurucu yağmur'],
  71: ['🌨️', 'Hafif kar'], 73: ['🌨️', 'Kar'], 75: ['❄️', 'Yoğun kar'], 77: ['🌨️', 'Kar taneleri'],
  80: ['🌦️', 'Sağanak'], 81: ['🌧️', 'Sağanak'], 82: ['⛈️', 'Şiddetli sağanak'],
  85: ['🌨️', 'Kar sağanağı'], 86: ['❄️', 'Yoğun kar sağanağı'],
  95: ['⛈️', 'Gök gürültülü'], 96: ['⛈️', 'Dolu'], 99: ['⛈️', 'Şiddetli dolu'],
};
const wmo = (c) => WMO[c] || ['🌡️', ''];

function getPosition() {
  const opts = { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 };
  const Geo = window.Capacitor?.Plugins?.Geolocation;
  if (Geo && window.Capacitor.isNativePlatform?.()) {
    return (async () => {
      try {
        const p = await Geo.checkPermissions();
        if (p.location !== 'granted' && p.coarseLocation !== 'granted') await Geo.requestPermissions();
      } catch (_) { /* izin ekranı açılamadı, yine de dene */ }
      const pos = await Geo.getCurrentPosition(opts);
      return { lat: pos.coords.latitude, lon: pos.coords.longitude };
    })();
  }
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('Konum desteklenmiyor'));
    navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lon: p.coords.longitude }), rej, opts);
  });
}

async function fetchWeather() {
  let pos, note = '';
  try {
    pos = await getPosition();
    save('pos', pos);
  } catch (e) {
    const c = load('pos');
    if (!c) throw new Error('Konum alınamadı. Konum iznini ve GPS\'i açıp yenileyin.');
    pos = c.v;
    note = 'Konum alınamadı, son bilinen konum kullanılıyor.';
  }
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${pos.lat}&longitude=${pos.lon}` +
    '&current=temperature_2m,apparent_temperature,weather_code' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=auto&forecast_days=2';
  const [w, place] = await Promise.all([getJSON(u), fetchPlace(pos).catch(() => '')]);
  return { w, place, note };
}
async function fetchPlace({ lat, lon }) {
  const j = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=tr`);
  return [j.locality || j.city, j.principalSubdivision].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ');
}
function showWeather({ w, place, note }, cachedAt) {
  $('place').textContent = place ? '· ' + place : '';
  const c = w.current;
  const [ci, cd] = wmo(c.weather_code);
  $('now').innerHTML = `Şu an <b>${Math.round(c.temperature_2m)}°</b> ${ci} ${cd} <span class="muted">· hissedilen ${Math.round(c.apparent_temperature)}°</span>`;
  ['Bugün', 'Yarın'].forEach((label, i) => {
    const d = w.daily;
    const [icon, desc] = wmo(d.weather_code[i]);
    const rain = d.precipitation_probability_max?.[i];
    $('d' + i).innerHTML = `
      <div class="t">${label}</div>
      <div class="icon">${icon}</div>
      <span class="hi">${Math.round(d.temperature_2m_max[i])}°</span>
      <span class="lo"> / ${Math.round(d.temperature_2m_min[i])}°</span>
      <div class="desc">${desc}${rain != null ? ` · yağış %${rain}` : ''}</div>`;
  });
  $('weather-msg').textContent = [note, cachedAt ? `Çevrimdışı, ${hhmm(cachedAt)} verisi` : ''].filter(Boolean).join(' ');
}

// ---------- haberler ----------
async function fetchFeed(feed) {
  const xml = parseXML(await getText(feed.url));
  return [...xml.querySelectorAll('item')].slice(0, 10).map((it, idx) => ({
    title: it.querySelector('title')?.textContent.trim(),
    link: it.querySelector('link')?.textContent.trim(),
    date: Date.parse(it.querySelector('pubDate')?.textContent || '') || 0,
    src: feed.name,
    rank: idx,
  })).filter((n) => n.title && n.link);
}
async function fetchNews() {
  const results = await Promise.allSettled(NEWS_FEEDS.map(fetchFeed));
  const lists = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!lists.length) throw new Error('Haber kaynaklarına ulaşılamadı.');
  // Her kaynaktan sırayla birer manşet al (kaynakların kendi manşet sırası korunur)
  const out = [], seen = new Set();
  for (let i = 0; out.length < MAX_NEWS && i < 10; i++) {
    for (const l of lists) {
      const n = l[i];
      if (n && !seen.has(n.title) && out.length < MAX_NEWS) { seen.add(n.title); out.push(n); }
    }
  }
  return out;
}
function showNews(items, cachedAt) {
  const ol = $('news');
  ol.innerHTML = '';
  for (const n of items) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = n.link;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = n.title;
    const s = document.createElement('span');
    s.className = 'src';
    s.textContent = n.src + (n.date ? ' · ' + hhmm(n.date) : '');
    li.append(a, s);
    ol.append(li);
  }
  $('news-msg').textContent = cachedAt ? `Çevrimdışı, ${hhmm(cachedAt)} verisi` : '';
}

// ---------- yükleme ----------
async function section(key, fetcher, show, msgId) {
  try {
    const v = await fetcher();
    save(key, v);
    show(v);
  } catch (e) {
    const c = load(key);
    if (c) show(c.v, c.t);
    else $(msgId).textContent = e.message || 'Veri alınamadı.';
  }
}

let busy = false;
async function refresh() {
  if (busy) return;
  busy = true;
  $('refresh').classList.add('spin');
  $('today').textContent = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  await Promise.all([
    section('rates', fetchRates, showRates, 'rate-src'),
    section('weather', fetchWeather, showWeather, 'weather-msg'),
    section('news', fetchNews, showNews, 'news-msg'),
  ]);
  $('updated').textContent = 'Son güncelleme: ' + hhmm(Date.now());
  $('refresh').classList.remove('spin');
  busy = false;
}

// Önbellekteki verileri hemen göster, sonra yenile
function showCached() {
  const r = load('rates'); if (r) showRates(r.v, r.t);
  const w = load('weather'); if (w) showWeather(w.v, w.t);
  const n = load('news'); if (n) showNews(n.v, n.t);
}

// Aşağı çekerek yenileme
(function pullToRefresh() {
  let startY = null, dy = 0;
  const main = $('app'), hint = $('pull');
  window.addEventListener('touchstart', (e) => { startY = window.scrollY === 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (startY == null) return;
    dy = Math.max(0, e.touches[0].clientY - startY);
    main.style.transform = `translateY(${Math.min(dy / 2.5, 60)}px)`;
    hint.style.opacity = dy > 120 ? 1 : 0;
  }, { passive: true });
  window.addEventListener('touchend', () => {
    main.style.transform = '';
    hint.style.opacity = 0;
    if (startY != null && dy > 120) refresh();
    startY = null;
  });
})();

$('refresh').addEventListener('click', refresh);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const r = load('rates');
    if (!r || Date.now() - r.t > 15 * 60 * 1000) refresh();
  }
});
showCached();
refresh();
