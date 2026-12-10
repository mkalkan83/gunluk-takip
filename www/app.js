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
  const city = (j.principalSubdivision || j.city || '').replace(/\s+(İli|ili|Province)$/, '').trim();
  if (city) localStorage.setItem('city', city);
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
async function fetchNews() {
  const [tr, ...world] = await Promise.allSettled([fetchMynet(), ...WORLD_FEEDS.map(fetchFeed)]);
  const worldLists = world.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  const res = {
    tr: tr.status === 'fulfilled' ? tr.value.slice(0, MAX_TR_NEWS) : [],
    world: mixFeeds(worldLists, MAX_WORLD_NEWS),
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
  $('news-msg').textContent = cachedAt ? `Çevrimdışı, ${hhmm(cachedAt)} verisi` : '';
}

// ---------- şehirdeki etkinlikler ----------
const EVENT_CATS = { SPORT: '⚽ Spor', ART: '🎨 Sanat', THEATRE: '🎭 Tiyatro', MUSIC: '🎵 Konser' };
const MAX_EVENTS = 8;
async function fetchEvents() {
  const city = localStorage.getItem('city');
  if (!city) throw new Error('Şehir bilinmiyor; konum alınınca etkinlikler gelecek.');
  const q = new URLSearchParams({ q: '*:*', start: '0', rows: '300', wt: 'json', sort: 'start asc' });
  q.append('fq', 'start:[NOW TO NOW+7DAY]');
  q.append('fq', `city:"${city}"`);
  const j = await getJSON('https://www.biletix.com/solr/tr/select/?' + q.toString());
  // Solr alanları bazen dizi olarak gelir: ilk değeri metin olarak al
  const one = (v) => (Array.isArray(v) ? v[0] : v);
  const str = (v) => (one(v) == null ? '' : String(one(v)));
  const docs = (j.response?.docs || [])
    .map((d) => ({ name: str(d.name), venue: str(d.venue), start: str(d.start), category: str(d.category).toUpperCase(), eventid: str(d.eventid) }))
    .filter((d) => EVENT_CATS[d.category]);
  // Aynı etkinliğin farklı seanslarını birleştir, kategorileri dengeli dağıt
  const byCat = {}, seen = new Set();
  for (const d of docs) {
    const key = (d.name || '').toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    (byCat[d.category] = byCat[d.category] || []).push({
      name: d.name, venue: d.venue || '', start: Date.parse(d.start) || 0,
      cat: d.category, url: `https://www.biletix.com/etkinlik/${d.eventid}/TURKIYE/tr`,
    });
  }
  const order = ['SPORT', 'ART', 'THEATRE', 'MUSIC'];
  const out = [];
  for (let i = 0; out.length < MAX_EVENTS && i < 50; i++) {
    for (const c of order) {
      const e = byCat[c]?.[i];
      if (e && out.length < MAX_EVENTS) out.push(e);
    }
  }
  out.sort((a, b) => a.start - b.start);
  return { city, items: out };
}
function showEvents(d, cachedAt) {
  $('events-city').textContent = d.city ? '· ' + d.city : '';
  const ol = $('events');
  ol.innerHTML = '';
  if (!d.items.length) ol.innerHTML = '<li class="muted">Önümüzdeki 7 günde etkinlik bulunamadı.</li>';
  for (const e of d.items) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = e.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = e.name;
    const s = document.createElement('span');
    s.className = 'src';
    const when = e.start ? new Date(e.start).toLocaleString('tr-TR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    s.textContent = [EVENT_CATS[e.cat], when, e.venue].filter(Boolean).join(' · ');
    li.append(a, s);
    ol.append(li);
  }
  $('events-msg').textContent = 'Kaynak: Biletix' + (cachedAt ? ` · çevrimdışı, ${hhmm(cachedAt)} verisi` : '');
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


// ---------- yeni çıkan kitaplar ----------
const MAX_BOOKS = 5;
const DR = 'https://www.dr.com.tr';
const slugToTitle = (slug) => slug.split('-').map((w) => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1)).join(' ');

async function fetchBooks() {
  const doc = parseHTML(await getText(DR + '/kategori_/kitap/en-yeniler/10001/3', BROWSER_HEADERS));
  const out = [], seen = new Set();
  for (const a of doc.querySelectorAll('a[href*="urunno="]')) {
    const href = a.getAttribute('href') || '';
    const m = href.match(/\/kitap\/([^/]+)\/([^/]+)\/.*urunno=(\w+)/);
    if (!m || seen.has(m[3])) continue;
    // Kutu/set gibi aynı kitabın farklı baskılarını atla
    const base = m[1].replace(/-(tek-kitaplik-)?kutu.*$/, '');
    if (seen.has('t:' + base)) continue;
    seen.add(m[3]); seen.add('t:' + base);
    const card = a.closest('[class*="product"], li, article') || a.parentElement;
    const img = card?.querySelector('img');
    const poster = img && (img.getAttribute('data-src') || img.getAttribute('src'));
    const txt = (sel) => card?.querySelector(sel)?.textContent.replace(/\s+/g, ' ').trim() || '';
    const title = (a.textContent.replace(/\s+/g, ' ').trim()) || img?.getAttribute('alt') || slugToTitle(m[1]);
    out.push({
      title: title.length > 2 ? title : slugToTitle(m[1]),
      author: txt('a[href*="/yazar/"], [class*="author"], [class*="who"]') || slugToTitle(m[2]),
      publisher: txt('a[href*="/yayinevi/"], [class*="publisher"]'),
      poster: poster && !poster.startsWith('data:') ? new URL(poster, DR).href : '',
      url: new URL(href, DR).href,
    });
    if (out.length >= MAX_BOOKS) break;
  }
  if (!out.length) throw new Error('Kitap listesi okunamadı.');
  return out;
}

function showBooks(items, cachedAt) {
  const ol = $('books');
  ol.innerHTML = '';
  for (const b of items) {
    const li = document.createElement('li');
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    if (b.poster) img.src = b.poster;
    const info = document.createElement('div');
    info.className = 'info';
    const a = document.createElement('a');
    a.href = b.url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = b.title;
    const sub = document.createElement('span');
    sub.className = 'sub';
    sub.textContent = [b.author, b.publisher].filter(Boolean).join(' · ');
    info.append(a, sub);
    li.append(img, info);
    ol.append(li);
  }
  $('books-msg').textContent = 'Kaynak: D&R yeni çıkanlar' + (cachedAt ? ` · çevrimdışı, ${hhmm(cachedAt)} verisi` : '');
}


// ---------- comfort food tarifi (Google Trends) ----------
const COMFORT = ['çorba', 'corba', 'makarna', 'mantı', 'manti', 'börek', 'borek', 'pilav', 'köfte', 'kofte', 'kek', 'kurabiye',
  'sütlaç', 'sutlac', 'poğaça', 'pogaca', 'menemen', 'fasulye', 'karnıyarık', 'mercimek', 'lazanya', 'pizza', 'brownie',
  'sufle', 'keşkül', 'helva', 'gözleme', 'pişi', 'tarhana', 'puding', 'muhallebi', 'kazandibi', 'revani', 'tatlı', 'tatli',
  'güveç', 'kavurma', 'yahni', 'dolma', 'sarma', 'patates', 'krep', 'pankek', 'waffle', 'kumpir', 'hamburger', 'tost',
  'lahmacun', 'pide', 'baklava', 'şekerpare', 'kadayıf', 'aşure', 'salep', 'kokoreç', 'cheesecake', 'tiramisu', 'cookie'];
const TRENDS = 'https://trends.google.com/trends/api';
const trendsJSON = async (url) => JSON.parse((await getText(url, BROWSER_HEADERS)).replace(/^\)\]\}',?\s*/, ''));
const ymd = (d) => d.toISOString().slice(0, 10);

async function fetchRecipe() {
  const c = load('recipe'), last = +localStorage.getItem('recipe-fetched') || 0;
  if (c && Date.now() - last < 6 * 3600 * 1000) return c.v; // Google'ı yormamak için 6 saat önbellek
  await getText('https://trends.google.com/?geo=TR', BROWSER_HEADERS).catch(() => {}); // çerez al
  const end = new Date(), start = new Date(Date.now() - 10 * 864e5);
  const req = { comparisonItem: [{ keyword: 'tarifi', geo: 'TR', time: `${ymd(start)} ${ymd(end)}` }], category: 0, property: '' };
  const ex = await trendsJSON(`${TRENDS}/explore?hl=tr&tz=-180&req=${encodeURIComponent(JSON.stringify(req))}`);
  const w = (ex.widgets || []).find((x) => x.id === 'RELATED_QUERIES');
  if (!w) throw new Error('Google Trends yanıt vermedi.');
  const rel = await trendsJSON(`${TRENDS}/widgetdata/relatedsearches?hl=tr&tz=-180&req=${encodeURIComponent(JSON.stringify(w.request))}&token=${encodeURIComponent(w.token)}`);
  const top = (rel.default?.rankedList?.[0]?.rankedKeyword || []).map((k) => ({ q: k.query, v: k.value }));
  if (!top.length) throw new Error('Tarif sorgusu bulunamadı.');
  const isComfort = (q) => COMFORT.some((k) => q.toLocaleLowerCase('tr-TR').includes(k));
  const pick = top.find((k) => isComfort(k.q)) || top[0];
  localStorage.setItem('recipe-fetched', String(Date.now()));
  return { pick, top: top.slice(0, 5), range: `${start.toLocaleDateString('tr-TR')} – ${end.toLocaleDateString('tr-TR')}` };
}
function showRecipe(d, cachedAt) {
  const name = d.pick.q.replace(/\s*tarifi\s*/i, ' ').trim();
  const title = name.charAt(0).toLocaleUpperCase('tr-TR') + name.slice(1);
  const enc = encodeURIComponent(d.pick.q);
  $('recipe').innerHTML = '';
  const h = document.createElement('div');
  h.className = 'recipe-title';
  h.textContent = '🍲 ' + title;
  const links = document.createElement('div');
  links.className = 'recipe-links';
  for (const [label, url] of [
    ['Tarifi aç', `https://www.nefisyemektarifleri.com/ara/?s=${encodeURIComponent(name)}`],
    ['Videolu tarif', `https://www.youtube.com/results?search_query=${enc}`],
    ['Google', `https://www.google.com/search?q=${enc}`],
  ]) {
    const a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label;
    links.append(a);
  }
  const others = document.createElement('p');
  others.className = 'muted small';
  others.textContent = 'Diğer çok arananlar: ' + d.top.filter((k) => k.q !== d.pick.q).map((k) => k.q).join(', ');
  $('recipe').append(h, links, others);
  $('recipe-msg').textContent = `Kaynak: Google Trends, Türkiye, ${d.range}` + (cachedAt ? ` · çevrimdışı, ${hhmm(cachedAt)} verisi` : '');
}


// ---------- popüler tarifler (Nefis Yemek Tarifleri) ----------
const NYT = 'https://www.nefisyemektarifleri.com';
async function fetchPopular() {
  const doc = parseHTML(await getText(NYT + '/', BROWSER_HEADERS));
  const isRecipe = (href) => {
    try {
      const u = new URL(href, NYT);
      return u.hostname.endsWith('nefisyemektarifleri.com') &&
        /^\/[a-z0-9-]{8,}\/?$/.test(u.pathname) && !/(kategori|uye|ara|etiket|video|blog|iletisim|hakkimizda|gizlilik|tarif-ekle)/.test(u.pathname);
    } catch { return false; }
  };
  const collect = (root) => {
    const out = [], seen = new Set();
    for (const a of root.querySelectorAll('a[href]')) {
      const href = new URL(a.getAttribute('href'), NYT).href.split('?')[0];
      if (!isRecipe(href) || seen.has(href)) continue;
      const title = (a.getAttribute('title') || a.textContent || a.querySelector('img')?.alt || '').replace(/\s+/g, ' ').trim();
      if (title.length < 4) continue;
      seen.add(href);
      out.push({ title, url: href });
    }
    return out;
  };
  // "Popüler" ya da "En çok" başlıklı bölümü bul
  let items = [];
  for (const h of doc.querySelectorAll('h1, h2, h3, h4, .title, [class*="title"]')) {
    if (!/popüler|en çok|en cok|trend/i.test(h.textContent)) continue;
    let box = h.parentElement;
    for (let i = 0; i < 3 && box && collect(box).length < 3; i++) box = box.parentElement;
    if (box) items = collect(box);
    if (items.length >= 3) break;
  }
  if (items.length < 3) items = collect(doc);
  if (!items.length) throw new Error('Popüler tarifler okunamadı.');
  return items.slice(0, 5);
}
function showPopular(items, cachedAt) {
  const ol = $('popular');
  ol.innerHTML = '';
  for (const r of items) {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = r.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = r.title;
    li.append(a);
    ol.append(li);
  }
  $('popular-msg').textContent = cachedAt ? `Çevrimdışı, ${hhmm(cachedAt)} verisi` : '';
}

// ---------- günün tarifi ----------
function showDaily() {
  const day = Math.floor((Date.now() + 3 * 3600 * 1000) / 864e5); // Türkiye saatine göre gün
  const r = DAILY_RECIPES[day % DAILY_RECIPES.length];
  const box = $('daily');
  box.className = 'daily';
  box.innerHTML = '';
  const t = document.createElement('div');
  t.className = 'daily-title';
  t.textContent = '🍽️ ' + r.name;
  const tm = document.createElement('span');
  tm.className = 'muted small';
  tm.textContent = ' · ' + r.time;
  t.append(tm);
  const ul = document.createElement('ul');
  r.ing.forEach((x) => { const li = document.createElement('li'); li.textContent = x; ul.append(li); });
  const ol = document.createElement('ol');
  r.steps.forEach((x) => { const li = document.createElement('li'); li.textContent = x; ol.append(li); });
  const b1 = document.createElement('b'); b1.textContent = 'Malzemeler';
  const b2 = document.createElement('b'); b2.textContent = 'Yapılışı';
  box.append(t, b1, ul, b2, ol);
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
    section('weather', fetchWeather, showWeather, 'weather-msg')
      .then(() => section('events', fetchEvents, showEvents, 'events-msg')),
    section('news', fetchNews, showNews, 'news-msg'),
    section('movies', fetchMovies, showMovies, 'movies-msg'),
    section('books', fetchBooks, showBooks, 'books-msg'),
    section('recipe', fetchRecipe, showRecipe, 'recipe-msg'),
    section('popular', fetchPopular, showPopular, 'popular-msg'),
    Promise.resolve().then(showDaily),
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
  const ev = load('events'); if (ev) showEvents(ev.v, ev.t);
  const m = load('movies'); if (m) showMovies(m.v, m.t);
  const b = load('books'); if (b) showBooks(b.v, b.t);
  const rc = load('recipe'); if (rc) showRecipe(rc.v, rc.t);
  const pp = load('popular'); if (pp) showPopular(pp.v, pp.t);
  showDaily();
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
