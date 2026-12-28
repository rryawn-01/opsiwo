const $ = id => document.getElementById(id);
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const NOMINATIM = 'https://nominatim.openstreetmap.org/', WEATHER = 'https://api.open-meteo.com/v1/forecast';
const wait = ms => new Promise(r => setTimeout(r, ms));
let job = 0, zones = null, blocked = false;

async function get(url, tries = 3) {
  for (let i = 1; ; i++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw Error(r.status); return await r.json(); }
    catch (e) { if (i >= tries) throw e; await wait(1200 * i); }
  }
}
// OpenStreetMap's place search allows one request per second, so these run one after another.
let line = Promise.resolve();
const lookup = (path, params) => {
  const run = line.then(() => get(`${NOMINATIM}${path}?${new URLSearchParams({ format: 'jsonv2', 'accept-language': 'en', ...params })}`));
  line = run.catch(() => {}).then(() => wait(1100));
  return run;
};
// The address at a point, null when nothing is there, undefined when the service could not be reached.
const addressAt = ([lat, lon]) => lookup('reverse', { lat: lat.toFixed(5), lon: lon.toFixed(5), zoom: 10 }).then(r => r.address || null, () => undefined);

const maps = ['heremap', 'theremap'].map(id => {
  const m = L.map(id, { minZoom: 2, maxZoom: 18 });
  L.tileLayer(TILES, { maxZoom: 18, attribution: CREDIT }).addTo(m);
  return m;
});
const [hereMap, thereMap] = maps, layers = maps.map(m => L.layerGroup().addTo(m));
hereMap.setView([25, 0], 2); thereMap.setView(GEO.antipode([25, 0]), 2);
let moving = false;
const link = (from, to) => from.on('move', () => {
  if (moving) return;
  moving = true;
  const c = from.getCenter();
  to.setView(GEO.antipode([c.lat, c.lng]), from.getZoom(), { animate: false });
  moving = false;
});
link(hereMap, thereMap); link(thereMap, hereMap);

const TURNS = [-360, 0, 360]; // the map repeats sideways, so markers do too
const mark = (group, [lat, lon], cls, label) => TURNS.forEach(t => L.marker([lat, lon + t], { icon: L.divIcon({ className: 'dot ' + cls, iconSize: [22, 22] }), title: label, alt: label }).addTo(group));

function facts(id, rows) {
  $(id).replaceChildren(...rows.map(([term, main, more]) => {
    const div = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'), b = document.createElement('b');
    dt.textContent = term; b.textContent = main; dd.append(b, more || ''); div.append(dt, dd);
    return div;
  }));
}
const country = cc => { try { return new Intl.DisplayNames('en-GB', { type: 'region' }).of(cc); } catch { return cc; } };

// The nearest town to a point on land: the point's own cell first, then every cell that could hold a closer one.
async function townOnLand(at) {
  let best = GEO.nearest(at, TOWNS);
  const seen = new Set();
  for (const reach of [() => 0, () => best.km]) {
    const cells = GEO.cellsAround(at, reach()).filter(c => CELLS.has(c) && !seen.has(c));
    cells.forEach(c => seen.add(c));
    for (const list of await Promise.all(cells.map(c => get(`towns/${c}.json`)))) { const t = GEO.nearest(at, list); if (t && t.km < best.km) best = t; }
  }
  return best;
}
const townFor = async (at, land) => {
  let t = GEO.nearest(at, TOWNS), label = land === false ? 'Nearest town' : 'Nearest coastal town';
  if (land) try { t = await townOnLand(at); label = 'Nearest town'; } catch {}
  return { ...t, label, dir: GEO.bearing(at, t.at) };
};

let miles = false;
try { miles = localStorage.getItem('opsiwo-units') === 'mi'; } catch {}
document.querySelectorAll('#units input').forEach(i => {
  i.checked = (i.value === 'mi') === miles;
  i.addEventListener('change', () => { miles = i.value === 'mi'; try { localStorage.setItem('opsiwo-units', i.value); } catch {} draw(); });
});

const shown = [{}, {}]; // here, then opposite
function draw() {
  const time = z => { const c = GEO.clock(z); return ['Local time', c.time, c.date]; };
  ['herefacts', 'therefacts'].forEach((id, i) => {
    const rows = [], { town, weather } = shown[i];
    if (town) rows.push([town.label, `${town.name}, ${country(town.cc)}`, `${GEO.far(town.km, miles)} ${GEO.compass(town.dir)}`]);
    if (zones?.[i]) rows.push(time(zones[i]));
    if (weather) rows.push(['Weather now', GEO.temp(weather.temperature_2m, miles), `${GEO.sky(weather.weather_code)}, ${GEO.compass(weather.wind_direction_10m)} wind ${GEO.speed(weather.wind_speed_10m, miles)}`]);
    facts(id, rows);
  });
}
setInterval(() => zones && draw(), 15000);

async function show(here, name, mine) {
  const id = ++job, there = GEO.antipode(here), stale = () => id !== job;
  shown.forEach(s => { s.town = s.weather = null; });
  zones = mine ? [Intl.DateTimeFormat().resolvedOptions().timeZone] : null;
  blocked = false; document.body.classList.remove('start'); maps.forEach(m => m.invalidateSize());
  $('herename').textContent = name || '…'; $('herecoords').textContent = GEO.coords(here);
  $('therename').textContent = '…'; $('therecoords').textContent = GEO.coords(there);
  $('msg').textContent = '';
  layers.forEach(l => l.clearLayers());
  mark(layers[0], here, '', 'Your place'); mark(layers[1], there, 'opp', 'Opposite point');
  hereMap.setView(here, 5, { animate: false });
  draw();

  const q = i => [here, there].map(p => p[i].toFixed(3)).join(',');
  const weather = get(`${WEATHER}?latitude=${q(0)}&longitude=${q(1)}&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m&timezone=auto`).catch(() => null);
  weather.then(w => { if (w && !stale()) { zones = w.map(x => x.timezone); shown.forEach((s, i) => { s.weather = w[i].current; }); draw(); } });
  const opposite = addressAt(there);
  const origin = name ? Promise.resolve({ land: true }) : Promise.all([addressAt(here), weather]).then(([a, w]) => a === undefined ? { land: null, name: 'Name unavailable' } : a ? { land: true, name: GEO.ground(a, 1).name || 'Unnamed place' } : { ...GEO.ground(a, w ? w[0].elevation : NaN) });
  origin.then(async g => {
    if (stale()) return;
    if (!name) $('herename').textContent = g.name || (g.land === false ? 'In the sea' : 'Unnamed place');
    const t = await townFor(here, g.land);
    if (!stale()) { shown[0].town = t; draw(); }
  });

  const [address, w] = await Promise.all([opposite, weather]);
  if (stale()) return;
  const g = GEO.ground(address, w ? w[1].elevation : NaN);
  $('therename').textContent = g.land ? g.name || 'On land' : g.land === false ? 'In the sea' : 'Land or sea unknown';
  const t = await townFor(there, g.land);
  if (stale()) return;
  shown[1].town = t;
  if (!g.land) {
    const lon = there[1] + GEO.wrap(t.at[1] - there[1]); // the short way round, across the date line if needed
    for (const turn of TURNS) {
      L.polyline([[there[0], there[1] + turn], [t.at[0], lon + turn]], { color: '#0b2a4a', weight: 2, dashArray: '6 6', interactive: false }).addTo(layers[1]);
      L.circleMarker([t.at[0], lon + turn], { radius: 6, color: '#fff', weight: 2, fillColor: '#0b2a4a', fillOpacity: 1 }).bindTooltip(t.name, { permanent: true, direction: 'top', offset: [0, -6] }).addTo(layers[1]);
    }
    const dy = Math.abs(t.at[0] - there[0]), dx = Math.abs(lon - there[1]);
    const zoom = thereMap.getBoundsZoom([[Math.max(there[0] - dy, -85), there[1] - dx], [Math.min(there[0] + dy, 85), there[1] + dx]], false, [60, 110]);
    thereMap.setView(there, Math.max(2, Math.min(zoom, 9)), { animate: false });
  } else thereMap.setView(there, 8, { animate: false });
  draw();
  const missing = [address === undefined && 'place names', !w && 'time and weather'].filter(Boolean).join(', ');
  $('msg').textContent = missing ? `Not loaded: ${missing}.` : '';
}

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const text = $('q').value.trim();
  if (!text) return void ($('msg').textContent = 'Type a place or coordinates.');
  $('q').blur();
  const at = GEO.parse(text);
  if (at) return show(at);
  const id = ++job; blocked = false;
  $('msg').textContent = 'Searching…';
  try {
    const [hit] = await lookup('search', { q: text, limit: 1 });
    if (id !== job) return;
    if (!hit) return void ($('msg').textContent = `${text}: not found.`);
    show([+hit.lat, +hit.lon], hit.display_name.split(', ').filter((x, i, all) => i === 0 || i === all.length - 1).join(', '));
  } catch { if (id === job) $('msg').textContent = 'Search unavailable. Try again.'; }
});

// macOS and Windows let a page open their location settings. iOS and Android do not.
const SETTINGS = /Windows/.test(navigator.userAgent) ? 'ms-settings:privacy-location' : /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2 ? 'x-apple.systempreferences:com.apple.preference.security?Privacy_LocationServices' : '';
function unblock() {
  if (/iPhone|iPad|iPod|Android/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)) return 'Location blocked. Type a place.';
  return /Chrome|Firefox/.test(navigator.userAgent) ? 'Location blocked. Site permission: icon left of the web address.' : 'Location blocked. Site permission: Safari > Settings > Websites > Location.';
}

function locate() {
  if (!navigator.geolocation) return void ($('msg').textContent = 'No location in this browser. Type a place.');
  const id = ++job;
  $('locate').disabled = true; $('msg').textContent = 'Locating…';
  const done = f => p => { $('locate').disabled = false; if (id === job) f(p); };
  navigator.geolocation.getCurrentPosition(
    done(p => show([p.coords.latitude, p.coords.longitude], '', true)),
    done(e => { blocked = e.code === 1; $('msg').textContent = blocked ? unblock() : 'Location not found. Try again.';
      if (blocked && SETTINGS) { const a = document.createElement('a'); a.href = SETTINGS; a.className = 'button'; a.textContent = 'Open location settings'; a.onclick = () => window.addEventListener('blur', () => window.addEventListener('focus', retry, { once: true }), { once: true }); $('msg').prepend(a, ' '); } }),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}
$('locate').addEventListener('click', locate);
locate(); // the browser asks for permission here unless it was already given or blocked
// Continue without another tap once the setting has been changed.
const retry = () => { if (blocked && !$('locate').disabled) locate(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) retry(); });
navigator.permissions?.query({ name: 'geolocation' }).then(p => { p.onchange = () => { if (p.state !== 'denied') retry(); }; }, () => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
