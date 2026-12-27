const $ = id => document.getElementById(id);
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const NOMINATIM = 'https://nominatim.openstreetmap.org/', WEATHER = 'https://api.open-meteo.com/v1/forecast';
const wait = ms => new Promise(r => setTimeout(r, ms));
let job = 0, zones = null;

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

const shown = { town: null, weather: null };
function draw() {
  const time = z => { const c = GEO.clock(z); return ['Local time', c.time, c.date]; };
  facts('herefacts', zones?.[0] ? [time(zones[0])] : []);
  const rows = [], { town, weather } = shown;
  if (town) rows.push([town.label, `${town.name}, ${country(town.cc)}`, `${GEO.num(town.km)} km ${GEO.compass(town.dir)} of the point`]);
  if (zones?.[1]) rows.push(time(zones[1]));
  if (weather) rows.push(['Weather now', `${Math.round(weather.temperature_2m)} °C`, `${GEO.sky(weather.weather_code)}, wind ${Math.round(weather.wind_speed_10m)} km/h from the ${GEO.compass(weather.wind_direction_10m)}`]);
  facts('therefacts', rows);
}
setInterval(() => zones && draw(), 15000);

async function show(here, name, mine) {
  const id = ++job, there = GEO.antipode(here), stale = () => id !== job;
  shown.town = shown.weather = null;
  zones = mine ? [Intl.DateTimeFormat().resolvedOptions().timeZone] : null;
  document.querySelector('#here .tag').textContent = mine ? 'You are here' : 'Your place';
  $('herename').textContent = name || 'Looking up the name…'; $('herecoords').textContent = GEO.coords(here);
  $('therename').textContent = 'Checking for land…'; $('therecoords').textContent = GEO.coords(there);
  $('msg').textContent = 'Looking up the opposite point…';
  layers.forEach(l => l.clearLayers());
  mark(layers[0], here, '', 'Your place'); mark(layers[1], there, 'opp', 'Opposite point');
  hereMap.setView(here, 5, { animate: false });
  draw();

  const q = i => [here, there].map(p => p[i].toFixed(3)).join(',');
  const weather = get(`${WEATHER}?latitude=${q(0)}&longitude=${q(1)}&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m&timezone=auto`).catch(() => null);
  weather.then(w => { if (w && !stale()) { zones = w.map(x => x.timezone); shown.weather = w[1].current; draw(); } });
  const opposite = addressAt(there);
  if (!name) addressAt(here).then(a => { if (!stale()) $('herename').textContent = GEO.ground(a, 1).name || (a === undefined ? 'Name not available' : 'Unnamed place'); });

  const [address, w] = await Promise.all([opposite, weather]);
  if (stale()) return;
  const g = GEO.ground(address, w ? w[1].elevation : NaN);
  $('therename').textContent = g.land ? g.name || 'On land' : g.land === false ? 'In the sea' : 'Land or sea not known';
  if (!g.land) {
    const t = GEO.nearest(there, TOWNS);
    shown.town = { ...t, dir: GEO.bearing(there, t.at), label: g.land === false ? 'Nearest town' : 'Nearest coastal town' };
    const lon = there[1] + GEO.wrap(t.at[1] - there[1]); // the short way round, across the date line if needed
    for (const turn of TURNS) {
      L.polyline([[there[0], there[1] + turn], [t.at[0], lon + turn]], { color: '#0b2a4a', weight: 2, dashArray: '6 6', interactive: false }).addTo(layers[1]);
      L.circleMarker([t.at[0], lon + turn], { radius: 6, color: '#fff', weight: 2, fillColor: '#0b2a4a', fillOpacity: 1 }).bindTooltip(t.name, { permanent: true, direction: 'top', offset: [0, -6] }).addTo(layers[1]);
    }
    const dy = Math.abs(t.at[0] - there[0]), dx = Math.abs(lon - there[1]);
    const zoom = thereMap.getBoundsZoom([[Math.max(there[0] - dy, -85), there[1] - dx], [Math.min(there[0] + dy, 85), there[1] + dx]], false, [40, 40]);
    thereMap.setView(there, Math.max(2, Math.min(zoom, 9)), { animate: false });
  } else thereMap.setView(there, 8, { animate: false });
  draw();
  const missing = [address === undefined && 'place names', !w && 'time and weather'].filter(Boolean).join(', ');
  $('msg').textContent = missing ? `Could not load: ${missing}. Check your connection and try again.` : '';
}

$('form').addEventListener('submit', async e => {
  e.preventDefault();
  const text = $('q').value.trim();
  if (!text) return void ($('msg').textContent = 'Type a place, an address, or coordinates first.');
  $('q').blur();
  const at = GEO.parse(text);
  if (at) return show(at);
  const id = ++job;
  $('msg').textContent = `Searching for ${text}…`;
  try {
    const [hit] = await lookup('search', { q: text, limit: 1 });
    if (id !== job) return;
    if (!hit) return void ($('msg').textContent = `No place found for ${text}. Check the spelling or add the country.`);
    show([+hit.lat, +hit.lon], hit.display_name.split(', ').filter((x, i, all) => i === 0 || i === all.length - 1).join(', '));
  } catch { if (id === job) $('msg').textContent = 'The place search did not answer. Try again, or type coordinates.'; }
});

function locate() {
  if (!navigator.geolocation) return void ($('msg').textContent = 'This browser cannot give a location. Type a place instead.');
  const id = ++job;
  $('locate').disabled = true; $('msg').textContent = 'Finding your location…';
  const done = f => p => { $('locate').disabled = false; if (id === job) f(p); };
  navigator.geolocation.getCurrentPosition(
    done(p => show([p.coords.latitude, p.coords.longitude], '', true)),
    done(e => { $('msg').textContent = e.code === 1 ? 'Location is blocked for this page. Allow it in your browser settings, or type a place.' : 'Your location could not be found. Try again, or type a place.'; }),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}
$('locate').addEventListener('click', locate);
// Start with the current location at once when permission was given earlier. Never prompt without a tap.
navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted' && job === 0) locate(); }, () => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
