'use strict';

const $ = (id) => document.getElementById(id);
const TIMEOUT = 12000;

// Türkiye haberleri: Mynet (ilk çalışan adres kullanılır)
const MYNET_FEEDS = [
  'https://www.mynet.com/haber/rss/gununozeti',
  'https://www.mynet.com/haber/rss/sondakika',
  'https://www.mynet.com/haber/rss/guncel',
];
// Uluslararası kaynaklar
const WORLD_FEEDS = [
  { name: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { name: 'The Guardian', url: 'https://www.theguardian.com/world/rss' },
  { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
  { name: 'DW', url: 'https://rss.dw.com/rdf/rss-en-top' },
];
// Galatasaray haberleri: Google Haberler araması (son 2 gün)
const GS_FEED = 'https://news.google.com/rss/search?q=' + encodeURIComponent('Galatasaray futbol when:2d') + '&hl=tr&gl=TR&ceid=TR:tr';
const MAX_GS_NEWS = 3;
const MAX_TR_NEWS = 5;
const MAX_WORLD_NEWS = 5;

// ---------- yardımcılar ----------
const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
};
async function getText(url, headers) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const r = await fetch(url, { signal: ctrl.signal, cache: 'no-store', headers: headers || {} });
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

// ---------- altın ----------
async function fetchGold() {
  try {
    const j = await getJSON('https://finans.truncgil.com/v4/today.json');
    const g = j.GRA || j['gram-altin'] || Object.values(j).find((v) => v && /gram alt/i.test(v.Name || ''));
    const num = (x) => parseFloat(String(x).replace(/\./g, '').replace(',', '.'));
    const v = typeof g.Selling === 'number' ? g.Selling : (String(g.Selling).includes(',') ? num(g.Selling) : parseFloat(g.Selling));
    if (!v) throw new Error('gram altın yok');
    return { gram: v, src: 'Truncgil Finans' };
  } catch (e) {
    // Yedek: ons altın (USD) × USD/TRY ÷ 31,1035
    const [x, r] = await Promise.all([getJSON('https://api.gold-api.com/price/XAU'), getJSON('https://open.er-api.com/v6/latest/USD')]);
    return { gram: (x.price * r.rates.TRY) / 31.1035, src: 'ons fiyatından hesaplandı' };
  }
}
function showGold(d, cachedAt) {
  $('gold').textContent = d.gram.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₺';
  $('gold-src').textContent = 'Gram altın: ' + d.src + (cachedAt ? ` · çevrimdışı, ${hhmm(cachedAt)} verisi` : '');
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
function mixFeeds(lists, max) {
  // Her kaynaktan sırayla birer manşet al (kaynakların kendi manşet sırası korunur)
  const out = [], seen = new Set();
  for (let i = 0; out.length < max && i < 10; i++) {
    for (const l of lists) {
      const n = l[i];
      if (n && !seen.has(n.title) && out.length < max) { seen.add(n.title); out.push(n); }
    }
  }
  return out;
}
async function fetchMynet() {
  for (const url of MYNET_FEEDS) {
    try {
      const items = await fetchFeed({ name: 'Mynet', url });
      if (items.length) return items;
    } catch (_) { /* sıradaki adresi dene */ }
  }
  throw new Error('Mynet');
}
async function fetchGalatasaray() {
  const items = await fetchFeed({ name: 'Google Haberler', url: GS_FEED });
  const since = Date.now() - 2 * 864e5, seen = new Set(), out = [];
  for (const n of items) {
    const m = n.title.match(/^(.*)\s+-\s+([^-]+)$/); // "Başlık - Kaynak"
    const title = m ? m[1].trim() : n.title;
    const key = title.toLocaleLowerCase('tr-TR').slice(0, 40);
    if ((n.date && n.date < since) || seen.has(key)) continue;
    seen.add(key);
    out.push({ ...n, title, src: m ? m[2].trim() : n.src });
    if (out.length >= MAX_GS_NEWS) break;
  }
  return out;
}
async function fetchNews() {
  const [tr, gs, ...world] = await Promise.allSettled([fetchMynet(), fetchGalatasaray(), ...WORLD_FEEDS.map(fetchFeed)]);
  const worldLists = world.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const res = {
    tr: tr.status === 'fulfilled' ? tr.value.slice(0, MAX_TR_NEWS) : [],
    world: mixFeeds(worldLists, MAX_WORLD_NEWS),
    gs: gs.status === 'fulfilled' ? gs.value : [],
  };
  if (!res.tr.length && !res.world.length) throw new Error('Haber kaynaklarına ulaşılamadı.');
  // Bir taraf boş gelirse önbellekteki o tarafı koru
  const old = load('news')?.v;
  if (old && !Array.isArray(old)) {
    if (!res.tr.length) res.tr = old.tr || [];
    if (!res.world.length) res.world = old.world || [];
  }
  return res;
}
function renderNewsList(ol, items, emptyMsg) {
  ol.innerHTML = '';
  if (!items.length) { ol.innerHTML = `<li class="muted">${emptyMsg}</li>`; return; }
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
}
function showNews(data, cachedAt) {
  if (Array.isArray(data)) data = { tr: data, world: [] }; // eski önbellek biçimi
  renderNewsList($('news'), data.tr || [], 'Mynet haberleri alınamadı.');
  renderNewsList($('world-news'), data.world || [], 'Dünya haberleri alınamadı.');
  const gs = data.gs || [];
  $('gs-box').hidden = !gs.length; // önemli haber yoksa bölüm gizlenir
  renderNewsList($('gs-news'), gs, '');
  $('news-msg').textContent = cachedAt ? `Çevrimdışı, ${hhmm(cachedAt)} verisi` : '';
}

// ---------- vizyondaki filmler ----------
const MAX_MOVIES = 5;
const BP = 'https://www.beyazperde.com';
const parseHTML = (s) => new DOMParser().parseFromString(s, 'text/html');

async function fetchMovieList() {
  const doc = parseHTML(await getText(BP + '/filmler/vizyondakiler/', BROWSER_HEADERS));
  const links = [...doc.querySelectorAll('a.meta-title-link, .meta-title a')];
  const out = [], seen = new Set();
  for (const a of links) {
    const href = a.getAttribute('href') || '';
    if (!/\/filmler\/film-\d+/.test(href) || seen.has(href)) continue;
    seen.add(href);
    const card = a.closest('.card, li, article') || a.parentElement;
    const img = card?.querySelector('img');
    const poster = img && (img.getAttribute('data-src') || img.getAttribute('src'));
    const info = card?.querySelector('.meta-body-info')?.textContent.replace(/\s+/g, ' ').trim() || '';
    out.push({
      title: a.textContent.trim(),
      url: new URL(href, BP).href,
      poster: poster && !poster.startsWith('data:') ? poster : '',
      info,
    });
    if (out.length >= MAX_MOVIES) break;
  }
  if (!out.length) throw new Error('Vizyon listesi okunamadı.');
  return out;
}

async function originalTitle(movie) {
  try {
    const doc = parseHTML(await getText(movie.url, BROWSER_HEADERS));
    for (const el of doc.querySelectorAll('.meta-body-item, .item, li, div, span')) {
      const t = el.textContent.replace(/\s+/g, ' ').trim();
      const m = t.match(/^Orijinal ad[ıi]\s*:?\s*(.+)$/i);
      if (m && m[1].length < 120) return m[1].trim();
    }
  } catch (_) { /* yok say */ }
  return null;
}

async function imdbSearch(q) {
  const clean = q.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return null;
  const j = await getJSON(`https://v3.sg.media-imdb.com/suggestion/${clean[0]}/${encodeURIComponent(clean)}.json`);
  const year = new Date().getFullYear();
  const hits = (j.d || []).filter((d) => /^tt/.test(d.id) && (!d.qid || d.qid === 'movie' || d.qid === 'tvMovie'));
  return hits.find((d) => d.y && d.y >= year - 2) || null;
}

async function imdbRating(id) {
  const cache = load('imdb:' + id);
  if (cache && Date.now() - cache.t < 12 * 3600 * 1000) return cache.v;
  const html = await getText(`https://www.imdb.com/title/${id}/`, BROWSER_HEADERS);
  const m = html.match(/"aggregateRating"\s*:\s*\{[^}]*?"ratingValue"\s*:\s*"?([\d.]+)/);
  const v = m ? parseFloat(m[1]) : null;
  save('imdb:' + id, v);
  return v;
}

async function enrichMovie(movie) {
  try {
    let hit = await imdbSearch(movie.title).catch(() => null);
    if (!hit) {
      const orig = await originalTitle(movie);
      if (orig) hit = await imdbSearch(orig).catch(() => null);
    }
    if (hit) {
      movie.imdbId = hit.id;
      movie.imdbTitle = hit.l;
      if (!movie.poster && hit.i?.imageUrl) movie.poster = hit.i.imageUrl;
      movie.rating = await imdbRating(hit.id).catch(() => null);
    }
  } catch (_) { /* puan olmadan göster */ }
  return movie;
}

async function fetchMovies() {
  const list = await fetchMovieList();
  return Promise.all(list.map(enrichMovie));
}

function showMovies(items, cachedAt) {
  const ol = $('movies');
  ol.innerHTML = '';
  for (const m of items) {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    if (m.poster) img.src = m.poster;
    const info = document.createElement('div');
    info.className = 'info';
    const a = document.createElement('a');
    a.href = m.imdbId ? `https://m.imdb.com/title/${m.imdbId}/` : m.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = m.title;
    const sub = document.createElement('span');
    sub.className = 'sub';
    sub.textContent = [m.imdbTitle && m.imdbTitle !== m.title ? m.imdbTitle : '', m.info].filter(Boolean).join(' · ');
    info.append(a, sub);
    const badge = document.createElement('div');
    badge.className = 'imdb';
    badge.innerHTML = '<small>IMDb</small>';
    badge.append(m.rating ? m.rating.toFixed(1) : '–');
    li.append(img, info, badge);
    ol.append(li);
  }
  $('movies-msg').textContent = 'Kaynak: Beyazperde, IMDb' + (cachedAt ? ` · çevrimdışı, ${hhmm(cachedAt)} verisi` : '');
}


// ---------- ekran rengi ----------
const THEMES = {
  gece:    { name: 'Gece',    bg: '#0f1419', card: '#1a222c', card2: '#222c38', text: '#e8edf2', muted: '#8a97a6', accent: '#4fa3ff' },
  acik:    { name: 'Açık',    bg: '#f2f4f7', card: '#ffffff', card2: '#eef1f5', text: '#18202a', muted: '#66727f', accent: '#1f6feb' },
  lacivert:{ name: 'Lacivert',bg: '#0b1736', card: '#13244f', card2: '#1b2f63', text: '#eaf0ff', muted: '#9fb0d6', accent: '#7fb2ff' },
  orman:   { name: 'Orman',   bg: '#0f1d17', card: '#17291f', card2: '#1f3629', text: '#e6f2ea', muted: '#8fae9b', accent: '#4cc38a' },
  mor:     { name: 'Mor',     bg: '#1a1029', card: '#26183b', card2: '#31204b', text: '#f1eafd', muted: '#ad9cc9', accent: '#b98cff' },
  gunbatimi:{ name: 'Gün batımı', bg: '#2a1410', card: '#3a1d17', card2: '#4a261e', text: '#fff0ea', muted: '#d2a89b', accent: '#ff8a5c' },
  kum:     { name: 'Kum',     bg: '#f6efe3', card: '#fffaf1', card2: '#f1e6d3', text: '#2d2418', muted: '#7d6c55', accent: '#c26a1b' },
};
function applyTheme(key) {
  const t = THEMES[key] || THEMES.gece;
  const r = document.documentElement.style;
  r.setProperty('--bg', t.bg); r.setProperty('--card', t.card); r.setProperty('--card2', t.card2);
  r.setProperty('--text', t.text); r.setProperty('--muted', t.muted); r.setProperty('--accent', t.accent);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', t.bg);
  localStorage.setItem('theme', key);
  document.querySelectorAll('.swatch').forEach((b) => b.classList.toggle('on', b.dataset.k === key));
}
(function themePicker() {
  const box = $('themes');
  for (const [k, t] of Object.entries(THEMES)) {
    const b = document.createElement('button');
    b.className = 'swatch';
    b.dataset.k = k;
    b.innerHTML = `<i style="background: linear-gradient(135deg, ${t.bg} 50%, ${t.accent} 50%)"></i>`;
    b.append(t.name);
    b.addEventListener('click', () => applyTheme(k));
    box.append(b);
  }
  $('theme-btn').addEventListener('click', () => { box.hidden = !box.hidden; });
  applyTheme(localStorage.getItem('theme') || 'gece');
})();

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
    section('gold', fetchGold, showGold, 'gold-src'),
    section('weather', fetchWeather, showWeather, 'weather-msg'),
    section('news', fetchNews, showNews, 'news-msg'),
    section('movies', fetchMovies, showMovies, 'movies-msg'),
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
  const g = load('gold'); if (g) showGold(g.v, g.t);
  const m = load('movies'); if (m) showMovies(m.v, m.t);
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
