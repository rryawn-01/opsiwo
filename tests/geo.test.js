const test = require('node:test'), a = require('node:assert/strict'), G = require('../geo.js'), { TOWNS, CELLS } = require('../towns.js'), fs = require('node:fs');
const near = (x, y, e = 1e-6) => a.ok(Math.abs(x - y) < e, `${x} is not ${y}`);
test('antipode: Basel, the date line, Greenwich, and the poles', () => {
  const [lat, lon] = G.antipode([47.56, 7.59]); near(lat, -47.56); near(lon, -172.41);
  near(G.antipode([-20.2, 57.5])[1], -122.5); near(G.antipode([10, 180])[1], 0); near(Math.abs(G.antipode([0, 0])[1]), 180); near(G.antipode([90, 0])[0], -90);
});
test('antipode: twice returns the start, and it is half the globe away', () => { for (const p of [[47.56, 7.59], [-33.9, 151.2], [64.1, -21.9], [0, -78.5]]) { const q = G.antipode(p), r = G.antipode(q); near(r[0], p[0]); near(r[1], p[1]); near(G.km(p, q), Math.PI * 6371, .01); } });
test('coordinates: accepted forms', () => { for (const s of ['47.56, 7.59', '47.56 7.59', '47,56 7,59', '47,56; 7,59', '47,56, 7,59', '47.56N 7.59E', '47.56° N, 7.59° E', '47.56N7.59E', `47°33'36"N 7°35'24"E`, '47°33′36″N, 7°35′24″E']) { const p = G.parse(s); a.ok(p, s); near(p[0], 47.56); near(p[1], 7.59); } });
test('coordinates: signs and hemispheres', () => { a.deepEqual(G.parse('-20.5, 57.5'), [-20.5, 57.5]); a.deepEqual(G.parse('20.5 S 57.5 W'), [-20.5, -57.5]); a.deepEqual(G.parse('−20.5, −57.5'), [-20.5, -57.5]); a.deepEqual(G.parse('47,7'), [47, 7]); });
test('coordinates: places and impossible values are not coordinates', () => { for (const s of ['Basel', '4051', '4051 Basel', '95, 10', '10, 190', '-20 S 10 E', `47°75'N 7°E`, '1600 Pennsylvania Avenue', '']) a.equal(G.parse(s), null, s); });
test('nearest town: Basel, and across the date line', () => { const t = G.nearest([-47.56, -172.41], TOWNS); a.equal(t.name, 'Waitangi'); a.equal(t.cc, 'NZ'); a.ok(t.km > 480 && t.km < 540, t.km); a.equal(G.compass(G.bearing([-47.56, -172.41], t.at)), 'north-west'); a.ok(G.nearest([-17, -179.9], TOWNS).km < 400); });
test('towns: every row is usable', () => { for (const [cc, list] of Object.entries(TOWNS)) for (const row of list.split(';')) { const [n, la, lo, extra] = row.split('|'); a.ok(/^[A-Z]{2}$/.test(cc) && n && Math.abs(la) <= 90 && Math.abs(lo) <= 180 && lo !== '' && extra === undefined, cc + row); } });
test('land or sea', () => {
  a.deepEqual(G.ground({ city: 'Madrid', country: 'Spain' }, 602), { land: true, name: 'Madrid, Spain' });
  a.equal(G.ground({ country: 'New Zealand' }, 0).land, false); a.equal(G.ground(null, 0).land, false); a.equal(G.ground(null, NaN).land, false);
  a.equal(G.ground(undefined, NaN).land, null); a.equal(G.ground({ country: 'Chile' }, NaN).land, null); a.deepEqual(G.ground({ state: 'Gansu', country: 'China' }, 1500), { land: true, name: 'Gansu, China' });
});
test('wording', () => { a.equal(G.num(20015), "20'015"); a.equal(G.num(512.4), '512'); a.equal(G.num(1234567), "1'234'567"); a.equal(G.coords([-47.56, -172.41]), '47.5600° S, 172.4100° W'); a.equal(G.compass(359), 'north'); a.deepEqual(G.clock('Etc/GMT+11', new Date('2026-12-27T02:15:00Z')), { time: '15:15', date: 'Saturday 26.12.2026' }); });
test('direction from the poles', () => { a.equal(G.compass(G.bearing([90, 180], [78, 15])), 'south'); a.equal(G.compass(G.bearing([-90, 0], [-54, -68])), 'north'); });
const cell = c => JSON.parse(fs.readFileSync(`${__dirname}/../towns/${c}.json`, 'utf8'));
test('cells: every listed cell exists, and the date line and poles are covered', () => { a.deepEqual(fs.readdirSync(`${__dirname}/../towns`).map(f => f.replace('.json', '')).sort(), [...CELLS].sort()); a.deepEqual(G.cellsAround([47.56, 7.59], 1), ['45_5']); const d = G.cellsAround([-17, 179.9], 50); a.ok(d.includes('-20_175') && d.includes('-20_-180')); a.equal(G.cellsAround([89.9, 0], 50).filter(c => c.startsWith('85_')).length, 72); });
test('nearest town on land: cells give the same answer as every town together', () => {
  const all = [...CELLS].map(cell), full = p => all.map(t => G.nearest(p, t)).reduce((x, y) => y.km < x.km ? y : x);
  for (const p of [[47.56, 7.59], [-40.4168, 176.2965], [40, 100], [-25, 134], [65, -150], [23, 5], [-3, -65], [49.99, 9.99], [68, 179.5]]) {
    const start = G.nearest(p, TOWNS), near = G.cellsAround(p, start.km).filter(c => CELLS.has(c)).map(c => G.nearest(p, cell(c)));
    a.equal([start, ...near].reduce((x, y) => y.km < x.km ? y : x).km, full(p).km, String(p));
  }
});
test('units', () => { a.equal(G.far(514, false), '514 km'); a.equal(G.far(514, true), '319 mi'); a.equal(G.far(1.2, true), 'Under 1 mi'); a.equal(G.speed(56, true), '35 mph'); a.equal(G.speed(56, false), '56 km/h'); a.equal(G.temp(12, true), '54 °F'); a.equal(G.temp(-40, true), '-40 °F'); a.equal(G.temp(-0.3, false), '0 °C'); });
