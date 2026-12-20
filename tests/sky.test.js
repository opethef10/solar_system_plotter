'use strict';
// Run with: npm test   (needs `npm install` once for astronomy-engine)
const test = require('node:test');
const assert = require('node:assert/strict');

const Sky = require('../public/sky.js');

const utc = (y, m, d) => {
  const date = new Date(0);
  date.setUTCFullYear(y, m - 1, d);
  return date;
};
const iso = date => date.toISOString().slice(0, 10);

test('frameAt adds retrograde flags and the Moon phase', () => {
  const frame = Sky.frameAt(utc(2027, 2, 19));   // Mars at opposition: retrograde
  const mars = frame.planets.find(p => p.name === 'Mars');
  assert.equal(mars.retrograde, true);
  assert.equal(frame.planets.find(p => p.name === 'Sun').retrograde, false);
  assert.ok(frame.moonPhaseAngle >= 0 && frame.moonPhaseAngle <= 180);

  const later = Sky.frameAt(utc(2027, 7, 1));
  assert.equal(later.planets.find(p => p.name === 'Mars').retrograde, false);
});

test('constellation ring has the 13 ecliptic constellations in order', () => {
  const ring = Sky.constellationRing(utc(2026, 12, 20));
  const symbols = ring.map(s => s.symbol);
  for (const s of ['Psc', 'Ari', 'Tau', 'Gem', 'Cnc', 'Leo', 'Vir', 'Lib', 'Sco', 'Oph', 'Sgr', 'Cap', 'Aqr']) {
    assert.ok(symbols.includes(s), `missing ${s}`);
  }
  const total = ring.reduce((sum, s) => sum + (s.lon1 - s.lon0), 0);
  assert.ok(Math.abs(total - 2 * Math.PI) < 1e-9, 'segments cover the circle');
  const totalRa = ring.reduce((sum, s) => sum + (s.ra1 - s.ra0), 0);
  assert.ok(Math.abs(totalRa - 2 * Math.PI) < 1e-9);
  // Ophiuchus lies between Scorpius and Sagittarius, around 248°-266°
  const oph = ring.find(s => s.symbol === 'Oph');
  assert.ok(Math.abs((oph.lon0 * 180) / Math.PI - 248) < 2);
  assert.ok(Math.abs((oph.lon1 * 180) / Math.PI - 266.5) < 2);
});

test('upcoming events include known 2027 events', () => {
  const events = Sky.upcomingEvents(utc(2026, 12, 20));
  const has = (title, date) => events.some(e => e.title.startsWith(title) && iso(e.date) === date);
  assert.ok(has('Mars at opposition', '2027-02-19'));
  assert.ok(has('Annular solar eclipse', '2027-02-06'));
  assert.ok(has('Penumbral lunar eclipse', '2027-02-20'));
  assert.ok(has('March equinox', '2027-03-20'));
  const sorted = events.every((e, i) => i === 0 || events[i - 1].date <= e.date);
  assert.ok(sorted, 'sorted by date');
  assert.ok(events.every(e => e.date >= utc(2026, 12, 20) && e.date <= utc(2027, 12, 21)));
});

test('body details', () => {
  const sun = Sky.bodyDetails('Sun', utc(2027, 1, 3));   // near perihelion
  assert.ok(Math.abs(sun.geoDist - 0.983) < 0.002);
  assert.ok(Math.abs(sun.lightMinutes - 8.18) < 0.05);
  assert.equal(sun.constellation, 'Sagittarius');
  const earth = Sky.bodyDetails('Earth', utc(2027, 1, 3));
  assert.ok(Math.abs(earth.helioDist - 0.983) < 0.002);
  const venus = Sky.bodyDetails('Venus', utc(2027, 1, 3));
  assert.ok(venus.phase > 0 && venus.phase < 1 && ['morning', 'evening'].includes(venus.visibility));
});

test('works near the ends of the date range', () => {
  for (const date of [utc(1, 1, 1), utc(9999, 12, 31)]) {
    const frame = Sky.frameAt(date);
    assert.ok(frame.planets.every(p => Number.isFinite(p.ra) && typeof p.retrograde === 'boolean'));
    assert.ok(Array.isArray(Sky.upcomingEvents(date)));
    assert.ok(Sky.constellationRing(date).length >= 13);
  }
});
