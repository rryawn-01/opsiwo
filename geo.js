// Geometry, coordinate reading, and wording. No network and no page access, so it can be tested on its own.
const GEO = (() => {
  const rad = d => d * Math.PI / 180, deg = r => r * 180 / Math.PI;
  const wrap = lon => ((lon + 180) % 360 + 360) % 360 - 180;
  const antipode = ([lat, lon]) => [lat === 0 ? 0 : -lat, wrap(lon + 180)];
  const km = ([a, b], [c, d]) => {
    const h = Math.sin(rad(c - a) / 2) ** 2 + Math.cos(rad(a)) * Math.cos(rad(c)) * Math.sin(rad(d - b) / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
  };
  // Every direction from a pole is the same, so it is set directly.
  const bearing = ([a, b], [c, d]) => a > 89.99 ? 180 : a < -89.99 ? 0 : (deg(Math.atan2(Math.sin(rad(d - b)) * Math.cos(rad(c)), Math.cos(rad(a)) * Math.sin(rad(c)) - Math.sin(rad(a)) * Math.cos(rad(c)) * Math.cos(rad(d - b)))) + 360) % 360;
  const compass = b => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(b / 45) % 8];

  const ONE = String.raw`([+-]?\d+(?:\.\d+)?)\s*°?\s*(?:(\d+(?:\.\d+)?)\s*'\s*)?(?:(\d+(?:\.\d+)?)\s*"\s*)?`;
  const PAIR = new RegExp(`^${ONE}([NS]?)(?:\\s*[,;]\\s*|\\s+|(?<=[NS]))${ONE}([EWO]?)$`);
  // Reads "47.56, 7.59", "47,56 7,59", "47.56N 7.59E", and 47°33'36"N 7°35'24"E. Returns null for anything else.
  function parse(text) {
    let s = text.trim().toUpperCase().replace(/[−–]/g, '-').replace(/[′’]/g, "'").replace(/[″”]/g, '"').replace(/''/g, '"');
    if (/^[+-]?\d+,\d+\s*°?\s*[NS]?\s*[\s;,]\s*[+-]?\d+,\d+\s*°?\s*[EWO]?$/.test(s)) s = s.replace(/(\d),(\d)/g, '$1.$2');
    const m = PAIR.exec(s);
    if (!m) return null;
    const value = (d, min = 0, sec = 0, side) => {
      if (min >= 60 || sec >= 60 || (side && /^[+-]/.test(d))) return NaN;
      const v = Math.abs(d) + min / 60 + sec / 3600;
      return d.startsWith('-') || side === 'S' || side === 'W' ? -v : v;
    };
    const lat = value(m[1], m[2], m[3], m[4]), lon = value(m[5], m[6], m[7], m[8]);
    return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? [lat, lon] : null;
  }

  function nearest(p, towns) {
    let best = null;
    for (const [cc, list] of Object.entries(towns)) for (const row of list.split(';')) {
      const [name, lat, lon] = row.split('|'), at = [+lat, +lon], d = km(p, at);
      if (!best || d < best.km) best = { name, cc, at, km: d };
    }
    return best;
  }

  // The 5 degree cells that can hold a town within d km of a point.
  function cellsAround([lat, lon], d) {
    const dy = deg(d / 6371) + .01, top = Math.max(Math.abs(lat - dy), Math.abs(lat + dy)), out = new Set();
    const dx = top >= 89 ? 180 : Math.min(180, deg(Math.asin(Math.min(1, Math.sin(d / 6371) / Math.cos(rad(lat))))) + .01);
    for (let a = Math.floor((lat - dy) / 5) * 5; a <= lat + dy; a += 5) for (let o = Math.floor((lon - dx) / 5) * 5; o <= lon + dx; o += 5) out.add(`${a}_${wrap(o)}`);
    return [...out];
  }

  const num = n => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, "'");
  // Values arrive in km, km/h, and °C. miles switches all three.
  const far = (km, miles) => { const d = miles ? km / 1.609344 : km, u = miles ? 'mi' : 'km'; return d < 1 ? `Under 1 ${u}` : `${num(d)} ${u}`; };
  const speed = (kmh, miles) => miles ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`;
  const temp = (c, miles) => `${Math.round(miles ? c * 9 / 5 + 32 : c) + 0} ${miles ? '°F' : '°C'}`;
  const coords = ([lat, lon]) => `${Math.abs(lat).toFixed(4)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(4)}° ${lon < 0 ? 'W' : 'E'}`;
  const clock = (zone, now = new Date()) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: zone, weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, x.value]));
    return { time: `${p.hour}:${p.minute}`, date: `${p.weekday} ${p.day}.${p.month}.${p.year}` };
  };

  const SKY = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Heavy snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail' };
  const sky = code => SKY[code] || 'Conditions unknown';

  // Land or sea. The map service also names a country for its coastal waters, so a country alone needs ground above sea level.
  // address: found address, null when the service has nothing there, undefined when it could not be asked.
  function ground(address, elevation) {
    const a = address || {}, local = a.city || a.town || a.village || a.municipality || a.hamlet;
    const name = [...new Set([local || a.county || a.state_district || a.state || a.region, a.country])].filter(Boolean).join(', ');
    if (Number.isFinite(elevation) ? elevation !== 0 : local) return { land: true, name };
    if (elevation === 0 || address === null) return { land: false, name: '' };
    return { land: null, name };
  }
  return { antipode, km, bearing, compass, parse, nearest, cellsAround, num, far, speed, temp, coords, clock, sky, ground, wrap };
})();
if (typeof module !== 'undefined') module.exports = GEO;
