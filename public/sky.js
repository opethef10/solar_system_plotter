/*
 * Astronomy beyond the plotted positions, from astronomy-engine (global `Astronomy`):
 *
 *   Sky.frameAt(date)            solar.js frame + retrograde flags and the Moon's phase angle
 *   Sky.bodyDetails(name, date)  distances, light time, constellation, brightness, elongation, phase
 *   Sky.constellationRing(date)  the IAU constellations along the ecliptic (13, with Ophiuchus)
 *   Sky.upcomingEvents(date)     oppositions, conjunctions, elongations, eclipses, seasons...
 *
 * `date` is always a JS Date at 00:00 UTC; angles are in radians unless a name says otherwise.
 */
(function (global) {
  'use strict';

  const A = global.Astronomy || require('astronomy-engine');
  const S = global.SolarSystem || require('./solar.js');

  const TWO_PI = 2 * Math.PI;
  const DAY_MS = 86400000;
  const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
  const OUTER = ['Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];

  const normalize = rad => ((rad % TWO_PI) + TWO_PI) % TWO_PI;
  const wrapPi = rad => normalize(rad + Math.PI) - Math.PI;  // into [-π, π)

  // ---- Frames -------------------------------------------------------------------------------

  const ROT_EQJ_ECL = A.Rotation_EQJ_ECL();

  /** Geometric geocentric ecliptic longitude from heliocentric vectors (no light-time: cheap). */
  function geoEclipticLongitude(body, earth, time) {
    const d = new A.Vector(body.x - earth.x, body.y - earth.y, body.z - earth.z, time);
    const v = A.RotateVector(ROT_EQJ_ECL, d);
    return Math.atan2(v.y, v.x);
  }

  /** Is the planet moving backwards (westwards) against the stars, as seen from the Earth? */
  function isRetrograde(name, t0, t1, earth0, earth1) {
    const body = A.Body[name];
    const l0 = geoEclipticLongitude(A.HelioVector(body, t0), earth0, t0);
    const l1 = geoEclipticLongitude(A.HelioVector(body, t1), earth1, t1);
    return wrapPi(l1 - l0) < 0;
  }

  function frameAt(date) {
    const frame = S.solarSystemData(date);
    const t0 = A.MakeTime(date);
    const t1 = A.MakeTime(new Date(date.getTime() + DAY_MS));
    const earth0 = A.HelioVector(A.Body.Earth, t0);
    const earth1 = A.HelioVector(A.Body.Earth, t1);
    for (const p of frame.planets) {
      p.retrograde = PLANETS.includes(p.name) && isRetrograde(p.name, t0, t1, earth0, earth1);
    }
    frame.time = date.getTime();
    // 0° = full, 180° = new
    frame.moonPhaseAngle = A.Illumination(A.Body.Moon, t0).phase_angle;
    return frame;
  }

  // ---- Details of one body ------------------------------------------------------------------

  function bodyDetails(name, date) {
    const t = A.MakeTime(date);
    const body = A.Body[name];
    const out = { name };
    out.helioDist = name === 'Sun' ? 0 : A.HelioDistance(body, t);
    if (name === 'Earth') return out;

    const geo = A.GeoVector(body, t, true);
    out.geoDist = geo.Length();
    out.lightMinutes = (out.geoDist / A.C_AUDAY) * 1440;
    const eq = A.EquatorFromVector(geo);   // J2000, which Constellation() expects
    out.constellation = A.Constellation(eq.ra, eq.dec).name;

    const illumination = A.Illumination(body, t);
    out.magnitude = illumination.mag;
    if (name !== 'Sun') {
      out.phase = illumination.phase_fraction;
      const elongation = A.Elongation(body, t);
      out.elongation = elongation.elongation;          // degrees from the Sun
      out.visibility = elongation.visibility;          // 'morning' or 'evening'
    }
    if (PLANETS.includes(name)) {
      const t1 = A.MakeTime(new Date(date.getTime() + DAY_MS));
      out.retrograde = isRetrograde(name, t, t1, A.HelioVector(A.Body.Earth, t), A.HelioVector(A.Body.Earth, t1));
    }
    return out;
  }

  // ---- Constellations along the ecliptic ----------------------------------------------------

  const ringCache = new Map();

  /**
   * The constellations the ecliptic (of date) passes through, using the official IAU boundaries.
   * Returns [{ symbol, name, lon0, lon1, ra0, ra1 }]: each segment runs from lon0 to lon1 in
   * ecliptic longitude of date, and from ra0 to ra1 in right ascension of date; lon1 > lon0 and
   * ra1 > ra0 even when a segment crosses 0 (then the end is above 2π).
   * Precession moves the boundaries ~1.4° a century, so results are cached per decade.
   */
  function constellationRing(date) {
    const decade = Math.round(date.getUTCFullYear() / 10);
    if (ringCache.has(decade)) return ringCache.get(decade);

    const ref = new Date(0);
    ref.setUTCFullYear(decade * 10, 0, 1);
    const t = A.MakeTime(ref);
    const toJ2000 = A.Rotation_ECT_EQJ(t);
    const toEquatorOfDate = A.Rotation_ECT_EQD(t);
    const pointAt = lon => new A.Vector(Math.cos(lon), Math.sin(lon), 0, t);
    const raAt = lon => {
      const v = A.RotateVector(toEquatorOfDate, pointAt(lon));
      return normalize(Math.atan2(v.y, v.x));
    };

    const STEPS = 1440;  // every 0.25°
    const samples = [];
    for (let i = 0; i < STEPS; i++) {
      const eq = A.EquatorFromVector(A.RotateVector(toJ2000, pointAt((i / STEPS) * TWO_PI)));
      samples.push(A.Constellation(eq.ra, eq.dec));
    }
    // Start at a boundary so no segment is split across the end of the list
    let first = samples.findIndex((s, i) => i > 0 && s.symbol !== samples[i - 1].symbol);
    if (first < 0) first = 0;

    const segments = [];
    for (let k = 0; k < STEPS; k++) {
      const i = (first + k) % STEPS;
      const sample = samples[i];
      const last = segments[segments.length - 1];
      if (last && last.symbol === sample.symbol) continue;
      // The boundary lies between this sample and the previous one
      const lon = normalize(((i - 0.5) / STEPS) * TWO_PI);
      segments.push({ symbol: sample.symbol, name: sample.name, lon0: lon, ra0: raAt(lon) });
    }
    segments.forEach((seg, i) => {
      const next = segments[(i + 1) % segments.length];
      seg.lon1 = next.lon0 + (next.lon0 <= seg.lon0 ? TWO_PI : 0);
      seg.ra1 = next.ra0 + (next.ra0 <= seg.ra0 ? TWO_PI : 0);
    });
    ringCache.set(decade, segments);
    return segments;
  }

  // ---- Upcoming events ----------------------------------------------------------------------

  const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);

  /** Calls search(from) repeatedly, one day after each result, until a result is past endUt. */
  function eachUntil(search, from, endUt, onFound) {
    let t = from;
    for (let i = 0; i < 40; i++) {
      const found = search(t);
      if (!found || found.ut > endUt) return;
      onFound(found);
      t = found.AddDays(1);
    }
  }

  /**
   * Events within `days` after `date`, sorted by date:
   * [{ date: Date, title, kind, body }] where kind is one of
   * 'opposition', 'conjunction', 'elongation', 'eclipse', 'moon', 'season'.
   */
  function upcomingEvents(date, days = 365) {
    const start = A.MakeTime(date);
    const endUt = start.ut + days;
    const events = [];
    const add = (time, title, kind, body) => {
      if (time.ut >= start.ut && time.ut <= endUt) events.push({ date: time.date, title, kind, body });
    };
    // A search can fail near the ends of the supported range (years 1 and 9999): skip that kind
    const attempt = fn => { try { fn(); } catch (e) { console.warn('Event search failed:', e); } };

    attempt(() => {
      const nm = A.SearchMoonPhase(0, start, 40);
      if (nm) add(nm, 'New Moon', 'moon', 'Moon');
      const fm = A.SearchMoonPhase(180, start, 40);
      if (fm) add(fm, 'Full Moon', 'moon', 'Moon');
    });
    attempt(() => {
      for (let e = A.SearchLunarEclipse(start); e.peak.ut <= endUt; e = A.NextLunarEclipse(e.peak)) {
        add(e.peak, `${capitalize(e.kind)} lunar eclipse`, 'eclipse', 'Moon');
      }
    });
    attempt(() => {
      for (let e = A.SearchGlobalSolarEclipse(start); e.peak.ut <= endUt; e = A.NextGlobalSolarEclipse(e.peak)) {
        add(e.peak, `${capitalize(e.kind)} solar eclipse`, 'eclipse', 'Sun');
      }
    });
    attempt(() => {
      const year = date.getUTCFullYear();
      for (const y of [year, year + 1]) {
        if (y > 9999) continue;
        const s = A.Seasons(y);
        add(s.mar_equinox, 'March equinox', 'season', 'Sun');
        add(s.jun_solstice, 'June solstice', 'season', 'Sun');
        add(s.sep_equinox, 'September equinox', 'season', 'Sun');
        add(s.dec_solstice, 'December solstice', 'season', 'Sun');
      }
    });
    // Relative longitude 0: the planet and the Earth on the same side of the Sun
    for (const name of OUTER) {
      attempt(() => eachUntil(t => A.SearchRelativeLongitude(A.Body[name], 0, t), start, endUt,
        t => add(t, `${name} at opposition`, 'opposition', name)));
      attempt(() => eachUntil(t => A.SearchRelativeLongitude(A.Body[name], 180, t), start, endUt,
        t => add(t, `${name} in conjunction with the Sun`, 'conjunction', name)));
    }
    for (const name of ['Mercury', 'Venus']) {
      attempt(() => eachUntil(t => A.SearchRelativeLongitude(A.Body[name], 0, t), start, endUt,
        t => add(t, `${name} at inferior conjunction`, 'conjunction', name)));
      attempt(() => eachUntil(t => A.SearchRelativeLongitude(A.Body[name], 180, t), start, endUt,
        t => add(t, `${name} at superior conjunction`, 'conjunction', name)));
      attempt(() => eachUntil(t => A.SearchMaxElongation(A.Body[name], t).time, start, endUt, t => {
        const e = A.Elongation(A.Body[name], t);
        add(t, `${name} at greatest elongation, ${Math.round(e.elongation)}° (${e.visibility} sky)`, 'elongation', name);
      }));
    }
    events.sort((a, b) => a.date - b.date);
    return events;
  }

  const api = { frameAt, bodyDetails, constellationRing, upcomingEvents, PLANETS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.Sky = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
