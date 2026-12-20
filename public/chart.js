/*
 * Polar chart of the solar system, drawn as SVG.
 *
 *   const chart = SolarChart.create(svgElement, { onSelect(name) {} });
 *   chart.render(frame, {
 *     geocentric,          // false: around the Sun (ecliptic longitude); true: around the Earth (RA)
 *     zoom,                // 'all' or 'inner' (Sun, Moon, Mercury, Venus, Earth, Mars)
 *     zodiac,              // Sky.constellationRing(date) to draw the constellations, or null
 *     selected,            // name of the highlighted body, or null
 *   });
 *   chart.toCanvas(pixels, background)  // Promise of a <canvas> with the chart drawn on it
 *
 * `frame` comes from Sky.frameAt(). Orbits are evenly spaced in order (not to scale), and angles
 * run counterclockwise from the right.
 */
(function (global) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const SIZE = 600;          // viewBox width and height
  const C = SIZE / 2;        // centre
  const R = 262;             // pixel radius of the outer ring
  const BAND = 20;           // width of the constellation ring, inside the outer ring

  // Drawn radius of each icon, in viewBox pixels (Saturn's ring reaches further out)
  const ICON_RADIUS = {
    Sun: 15, Mercury: 6, Venus: 8.5, Earth: 9, Moon: 6, Mars: 7.5,
    Jupiter: 12.5, Saturn: 10, Uranus: 8.5, Neptune: 8.5,
  };
  const ICON_REACH = { ...ICON_RADIUS, Saturn: 20, Uranus: 10 };

  const INNER = new Set(['Sun', 'Moon', 'Mercury', 'Venus', 'Earth', 'Mars']);

  // Sphere with a light source at the upper left
  const sphere = (id, light, mid, dark) =>
    `<radialGradient id="${id}" cx="35%" cy="30%" r="75%">` +
    `<stop offset="0" stop-color="${light}"/><stop offset=".55" stop-color="${mid}"/>` +
    `<stop offset="1" stop-color="${dark}"/></radialGradient>`;
  const clip = (id, r) => `<clipPath id="${id}"><circle r="${r}"/></clipPath>`;
  const shade = r => `<circle r="${r}" fill="url(#g-shade)"/>`;

  const DEFS = `
    ${sphere('g-sun', '#fff7d6', '#ffc145', '#ff7a1a')}
    <radialGradient id="g-glow"><stop offset="0" stop-color="#ffb547" stop-opacity=".6"/>
      <stop offset=".5" stop-color="#ff9a3d" stop-opacity=".18"/><stop offset="1" stop-color="#ff9a3d" stop-opacity="0"/></radialGradient>
    <radialGradient id="g-shade" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#fff" stop-opacity=".22"/>
      <stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient>
    <radialGradient id="g-disc" r="50%"><stop offset="0" stop-color="#8ea0ff" stop-opacity=".07"/>
      <stop offset="1" stop-color="#8ea0ff" stop-opacity="0"/></radialGradient>
    ${sphere('g-mercury', '#e4e0db', '#9a948e', '#4b4642')}
    ${sphere('g-venus', '#fff3cf', '#eab968', '#9a6526')}
    ${sphere('g-earth', '#8fd4ff', '#2f7de1', '#163a87')}
    ${sphere('g-moon', '#f4f4f6', '#b3b3ba', '#5c5c66')}
    ${sphere('g-mars', '#ffb58e', '#dc552b', '#7c2410')}
    ${sphere('g-jupiter', '#f6e1c2', '#dcae82', '#8d5c36')}
    ${sphere('g-saturn', '#fdf0cc', '#e5c582', '#94733c')}
    ${sphere('g-uranus', '#e0fcff', '#86d9e6', '#2c8599')}
    ${sphere('g-neptune', '#a6c6ff', '#3d66e3', '#18288a')}
    ${clip('c-earth', 9)}${clip('c-venus', 8.5)}${clip('c-mars', 7.5)}${clip('c-jupiter', 12.5)}${clip('c-saturn', 10)}
    <clipPath id="c-ring-front"><rect x="-30" y="0" width="60" height="20"/></clipPath>

    <g id="p-Sun"><circle r="32" fill="url(#g-glow)"/><circle r="15" fill="url(#g-sun)"/></g>

    <g id="p-Mercury"><circle r="6" fill="url(#g-mercury)"/>
      <g fill="#000" fill-opacity=".2"><circle cx="-2" cy="-1" r="1.4"/><circle cx="2.2" cy="2" r="1"/><circle cx="1.4" cy="-3.2" r=".7"/></g></g>

    <g id="p-Venus"><circle r="8.5" fill="url(#g-venus)"/>
      <g clip-path="url(#c-venus)" fill="none"><path d="M-9-2.5q4.5 2.5 9 0t9 0" stroke="#fff" stroke-opacity=".35" stroke-width="2"/>
      <path d="M-9 3q4.5-2.5 9 0t9 0" stroke="#9a6526" stroke-opacity=".3" stroke-width="1.6"/></g>${shade(8.5)}</g>

    <g id="p-Earth"><circle r="9" fill="url(#g-earth)"/>
      <g clip-path="url(#c-earth)"><g fill="#5fc46c">
        <path d="M-7.5-3.5c1.5-3 5.5-3.5 6.5-1s-1.5 3.5-2.8 3.8-1 3.2-3 3.2-3-3-.7-6z"/>
        <path d="M1.5 1.5c2-1.2 5-.4 6 1.6s-.8 5-3 5.2-1.8-2-2.8-3-1.6-2.8-.2-3.8z"/>
        <path d="M2.5-8.2c2.2-.2 4.6.9 3.8 2.2s-3.6.4-3.8-2.2z"/></g>
        <path d="M-10 .5q4.5-2 9 0t10 0M-6 6q3-1.4 6 0" stroke="#fff" stroke-opacity=".6" stroke-width="1.1" fill="none" stroke-linecap="round"/>
      </g>${shade(9)}</g>

    <g id="p-Moon"><circle r="6" fill="url(#g-moon)"/>
      <g fill="#000" fill-opacity=".16"><circle cx="-1.8" cy="-1.5" r="1.6"/><circle cx="2" cy="1.6" r="1.1"/><circle cx="-.6" cy="3" r=".7"/><circle cx="2.4" cy="-2.4" r=".6"/></g></g>

    <g id="p-Mars"><circle r="7.5" fill="url(#g-mars)"/>
      <g clip-path="url(#c-mars)"><ellipse cy="-7" rx="4" ry="2" fill="#fff" fill-opacity=".9"/>
      <path d="M-6 1c2-1 3 1 5 .5s3-2 5 0 1 3-1 3-4 1-6 0-4-2-3-3.5z" fill="#5a1a0b" fill-opacity=".3"/></g>${shade(7.5)}</g>

    <g id="p-Jupiter"><circle r="12.5" fill="url(#g-jupiter)"/>
      <g clip-path="url(#c-jupiter)">
        <rect x="-13" y="-8" width="26" height="2.4" fill="#b5744a" fill-opacity=".75"/>
        <rect x="-13" y="-3.2" width="26" height="1.6" fill="#fff" fill-opacity=".4"/>
        <rect x="-13" y=".6" width="26" height="2.8" fill="#a5623c" fill-opacity=".7"/>
        <rect x="-13" y="6" width="26" height="1.8" fill="#c68a5c" fill-opacity=".65"/>
        <ellipse cx="4.2" cy="3.6" rx="2.8" ry="1.5" fill="#c4452b"/></g>${shade(12.5)}</g>

    <g id="p-Saturn"><g transform="rotate(-18)">
      <g fill="none"><ellipse rx="21" ry="5.6" stroke="#e6cf98" stroke-width="3.4" stroke-opacity=".9"/>
        <ellipse rx="15.5" ry="4" stroke="#b99d64" stroke-width="1.2"/></g>
      <circle r="10" fill="url(#g-saturn)"/>
      <g clip-path="url(#c-saturn)"><rect x="-11" y="-5" width="22" height="1.6" fill="#b8925a" fill-opacity=".55"/>
        <rect x="-11" y="1.5" width="22" height="2" fill="#fff" fill-opacity=".3"/></g>${shade(10)}
      <g fill="none" clip-path="url(#c-ring-front)"><ellipse rx="21" ry="5.6" stroke="#efdcaa" stroke-width="3.4"/>
        <ellipse rx="15.5" ry="4" stroke="#b99d64" stroke-width="1.2"/></g>
    </g></g>

    <g id="p-Uranus"><circle r="8.5" fill="url(#g-uranus)"/>
      <ellipse rx="2.6" ry="14" fill="none" stroke="#d6f8ff" stroke-opacity=".5" stroke-width="1" transform="rotate(8)"/>${shade(8.5)}</g>

    <g id="p-Neptune"><circle r="8.5" fill="url(#g-neptune)"/>
      <ellipse cx="-2" cy="2.2" rx="2.2" ry="1.2" fill="#0e1858" fill-opacity=".7"/>
      <path d="M-4-3.5q4-1.4 8 0" stroke="#fff" stroke-opacity=".4" stroke-width="1" fill="none" stroke-linecap="round"/>${shade(8.5)}</g>
  `;

  function el(tag, attrs, parent) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  }

  const deg = rad => (rad * 180) / Math.PI;
  const f2 = n => n.toFixed(2);
  const point = (angle, r) => [C + r * Math.cos(angle), C - r * Math.sin(angle)];

  function formatAngle(rad, geocentric) {
    if (!geocentric) return `${deg(rad).toFixed(1)}° longitude`;
    const totalMinutes = Math.round((rad / (2 * Math.PI)) * 24 * 60) % (24 * 60);
    return `RA ${Math.floor(totalMinutes / 60)}h ${String(totalMinutes % 60).padStart(2, '0')}m`;
  }

  /** The bodies drawn in a view: { label, r (order), angle, scale, retrograde } */
  function bodiesOf(frame, opts) {
    const geo = opts.geocentric;
    let list = frame.planets.map(p => geo
      ? { label: p.geocentric_label, r: p.geo_radius, angle: p.ra, scale: 1, retrograde: !!p.retrograde }
      : { label: p.heliocentric_label, r: p.radius, angle: p.hlon, scale: 1, retrograde: false });
    // The observer sits at the centre of the geocentric view
    if (geo) list.push({ label: 'Earth', r: 0, angle: 0, scale: 0.75, retrograde: false });
    if (opts.zoom === 'inner') list = list.filter(b => INNER.has(b.label));
    return list;
  }

  /** How far from the centre a body is drawn: evenly spaced, shifted by one so the bodies nearest
   *  the centre don't crowd it */
  function radiusFn(opts) {
    const outer = opts.zodiac ? R - BAND - 14 : R - 14;
    const maxR = opts.zoom === 'inner' ? 4 : 8;
    return b => (b.r === 0 ? 0 : (outer * (b.r + 1)) / (maxR + 1));
  }

  /** Annular sector between angles a0 < a1 and radii r0 < r1 */
  function sector(a0, a1, r0, r1) {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = point(a0, r1), [x1, y1] = point(a1, r1);
    const [x2, y2] = point(a1, r0), [x3, y3] = point(a0, r0);
    return `M${f2(x0)} ${f2(y0)}A${r1} ${r1} 0 ${large} 0 ${f2(x1)} ${f2(y1)}` +
      `L${f2(x2)} ${f2(y2)}A${r0} ${r0} 0 ${large} 1 ${f2(x3)} ${f2(y3)}Z`;
  }

  /** Arc for text along radius r, running left to right so the text is never upside down */
  function textArc(a0, a1, r) {
    const top = Math.sin((a0 + a1) / 2) >= 0;
    const [xa, ya] = point(top ? a1 : a0, r), [xb, yb] = point(top ? a0 : a1, r);
    return `M${f2(xa)} ${f2(ya)}A${r} ${r} 0 0 ${top ? 1 : 0} ${f2(xb)} ${f2(yb)}`;
  }

  /** The dark part of the Moon, with the Sun towards +x. Phase angle: 0° full, 180° new. */
  function moonShadow(r, phaseAngle) {
    const rx = Math.abs(Math.cos((phaseAngle * Math.PI) / 180)) * r;
    const gibbous = phaseAngle < 90;   // more than half lit: the terminator bulges into the dark half
    return `M0 ${-r}A${r} ${r} 0 0 0 0 ${r}A${f2(rx)} ${r} 0 0 ${gibbous ? 1 : 0} 0 ${-r}Z`;
  }

  function create(svg, handlers = {}) {
    svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
    svg.innerHTML = `<defs>${DEFS}</defs>`;
    const grid = el('g', { class: 'grid' }, svg);
    const ringLayer = el('g', { class: 'zodiac' }, svg);
    const bodiesLayer = el('g', { class: 'bodies' }, svg);
    const labelsLayer = el('g', { class: 'labels' }, svg);   // above every body, so none is hidden

    let builtFor = null;   // key of the options the chart was built for
    let builtRing = null;  // the constellation segments it was built with
    let radiusOf = null;
    let iconZoom = 1;
    let nodes = {};        // label -> { g, label, shadow, reach }

    function buildGrid(bodies, opts) {
      grid.replaceChildren();
      el('circle', { cx: C, cy: C, r: R, fill: 'url(#g-disc)' }, grid);
      const spokeEnd = opts.zodiac ? R - BAND : R;
      // Spokes and angle labels every 45° (3h of right ascension)
      for (let a = 0; a < 360; a += 15) {
        const rad = (a * Math.PI) / 180;
        const cos = Math.cos(rad), sin = -Math.sin(rad);
        if (a % 45 === 0) {
          el('line', { x1: C, y1: C, x2: C + spokeEnd * cos, y2: C + spokeEnd * sin, class: 'spoke' }, grid);
          const t = el('text', { x: C + (R + 19) * cos, y: C + (R + 19) * sin, class: 'tick-label' }, grid);
          t.textContent = opts.geocentric ? `${a / 15}h` : `${a}°`;
        } else if (!opts.zodiac) {
          el('line', { x1: C + (R - 5) * cos, y1: C + (R - 5) * sin, x2: C + R * cos, y2: C + R * sin, class: 'tick' }, grid);
        }
      }
      for (const b of bodies) {
        if (b.r > 0) el('circle', { cx: C, cy: C, r: f2(radiusOf(b)), class: 'orbit' }, grid);
      }
      el('circle', { cx: C, cy: C, r: R, class: 'rim' }, grid);
    }

    function buildRing(opts) {
      ringLayer.replaceChildren();
      if (!opts.zodiac) return;
      const r0 = R - BAND, mid = R - BAND / 2;
      const fontSize = iconZoom > 1 ? 14 : 10.5;   // as in styles.css (.zod-label)
      opts.zodiac.forEach((seg, i) => {
        const a0 = opts.geocentric ? seg.ra0 : seg.lon0;
        const a1 = opts.geocentric ? seg.ra1 : seg.lon1;
        el('path', { d: sector(a0, a1, r0, R), class: i % 2 ? 'zod-b' : 'zod-a' }, ringLayer);
        const [xa, ya] = point(a0, r0), [xb, yb] = point(a0, R);
        el('line', { x1: f2(xa), y1: f2(ya), x2: f2(xb), y2: f2(yb), class: 'zod-edge' }, ringLayer);
        // The full name if it fits, else the IAU abbreviation, else nothing
        const room = (a1 - a0) * mid;
        const fits = text => text.length * fontSize * 0.6 + 6 < room;
        const text = fits(seg.name) ? seg.name : fits(seg.symbol) ? seg.symbol : null;
        if (!text) return;
        const id = `zodiac-arc-${i}`;
        el('path', { id, d: textArc(a0, a1, mid), fill: 'none' }, ringLayer);
        const label = el('text', { class: 'zod-label' }, ringLayer);
        el('title', {}, label).textContent = seg.name;
        el('textPath', { href: `#${id}`, startOffset: '50%' }, label).append(text);
      });
    }

    function select(label) {
      if (handlers.onSelect) handlers.onSelect(label);
    }

    function build(bodies, opts) {
      buildGrid(bodies, opts);
      buildRing(opts);
      bodiesLayer.replaceChildren();
      labelsLayer.replaceChildren();
      nodes = {};
      // Draw the outer bodies first so the inner ones (and the Sun's glow) stay readable
      for (const b of [...bodies].sort((x, y) => y.r - x.r)) {
        const reach = (ICON_REACH[b.label] || 8) * b.scale * iconZoom;
        const g = el('g', { class: 'body', tabindex: 0, role: 'button' }, bodiesLayer);
        el('circle', { r: Math.max(reach, 14), class: 'hit' }, g);   // easier to tap
        el('circle', { r: f2(reach + 5), class: 'selection' }, g);
        el('use', { href: `#p-${b.label}`, transform: `scale(${b.scale * iconZoom})` }, g);
        const shadow = b.label === 'Moon' && opts.geocentric ? el('path', { class: 'moon-shadow' }, g) : null;
        el('title', {}, g);
        g.addEventListener('click', () => select(b.label));
        g.addEventListener('keydown', e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            select(b.label);
          }
        });
        // A body at the centre (the Sun, or the Earth in the geocentric view) is not labelled
        const label = b.r > 0 ? el('text', { class: 'body-label' }, labelsLayer) : null;
        nodes[b.label] = { g, label, shadow, reach, radius: (ICON_RADIUS[b.label] || 8) * b.scale * iconZoom };
      }
    }

    function render(frame, opts) {
      // On a small screen the whole chart shrinks, so draw the icons larger to keep them visible
      const width = svg.getBoundingClientRect().width;
      iconZoom = width > 0 && width < 480 ? 1.3 : 1;
      svg.classList.toggle('compact', iconZoom > 1);   // larger text too, see styles.css
      const bodies = bodiesOf(frame, opts);
      const key = [opts.geocentric, opts.zoom, !!opts.zodiac, iconZoom].join('|');
      if (builtFor !== key || builtRing !== opts.zodiac) {
        builtFor = key;
        builtRing = opts.zodiac;
        radiusOf = radiusFn(opts);
        build(bodies, opts);
      }

      const positions = {};
      for (const b of bodies) positions[b.label] = point(b.angle, radiusOf(b));
      for (const b of bodies) {
        const n = nodes[b.label];
        const [x, y] = positions[b.label];
        n.g.setAttribute('transform', `translate(${f2(x)} ${f2(y)})`);
        n.g.classList.toggle('selected', b.label === opts.selected);
        const where = b.r === 0 ? 'at the centre' : formatAngle(b.angle, opts.geocentric);
        const description = `${b.label}, ${where}${b.retrograde ? ', retrograde' : ''}`;
        n.g.setAttribute('aria-label', description);
        n.g.lastElementChild.textContent = description;   // the <title>, shown on hover

        if (n.label) {
          n.label.textContent = b.retrograde ? `${b.label} ↺` : b.label;
          n.label.classList.toggle('retro', b.retrograde);
          n.label.classList.toggle('selected', b.label === opts.selected);
          // Put the label on the outer side of the body, anchored so the text grows away from it,
          // unless it would run into the constellation ring: then on the inner side
          const off = n.reach + 6;
          const inward = opts.zodiac && Math.hypot(x - C, y - C) + off + 10 > R - BAND;
          const sign = inward ? -1 : 1;
          const ux = sign * Math.cos(b.angle), uy = -sign * Math.sin(b.angle);
          let anchor = ux > 0.35 ? 'start' : ux < -0.35 ? 'end' : 'middle';
          let lx = x + ux * off, ly = y + uy * (off + 4);
          // Near the left or right edge the text would leave the chart: put it below the body
          const textWidth = n.label.getComputedTextLength();
          if ((anchor === 'start' && lx + textWidth > SIZE - 2) || (anchor === 'end' && lx - textWidth < 2)) {
            anchor = 'middle';
            lx = x;
            ly = y + off + 6;
          }
          n.label.setAttribute('x', f2(lx));
          n.label.setAttribute('y', f2(ly));
          n.label.setAttribute('text-anchor', anchor);
        }
      }

      // The Moon's phase: its lit side faces the Sun
      const moon = nodes.Moon;
      if (moon && moon.shadow && positions.Sun && Number.isFinite(frame.moonPhaseAngle)) {
        const [mx, my] = positions.Moon, [sx, sy] = positions.Sun;
        moon.shadow.setAttribute('d', moonShadow(moon.radius, frame.moonPhaseAngle));
        moon.shadow.setAttribute('transform', `rotate(${f2(deg(Math.atan2(sy - my, sx - mx)))})`);
      }
    }

    const INLINE = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray',
      'stroke-linejoin', 'stroke-linecap', 'opacity', 'font-family', 'font-size', 'font-weight',
      'text-anchor', 'dominant-baseline', 'paint-order'];

    /** Draws the chart on a canvas of pixels x pixels (stylesheet rules are inlined first) */
    function toCanvas(pixels, background) {
      const clone = svg.cloneNode(true);
      const from = svg.querySelectorAll('*'), to = clone.querySelectorAll('*');
      from.forEach((node, i) => {
        const cs = getComputedStyle(node);
        to[i].setAttribute('style', INLINE.map(p => `${p}:${cs.getPropertyValue(p)}`).join(';'));
      });
      clone.setAttribute('width', pixels);
      clone.setAttribute('height', pixels);
      clone.setAttribute('xmlns', NS);
      const bg = document.createElementNS(NS, 'rect');
      bg.setAttribute('width', SIZE);
      bg.setAttribute('height', SIZE);
      bg.setAttribute('fill', background);
      clone.insertBefore(bg, clone.querySelector('.grid'));

      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }));
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = pixels;
          canvas.getContext('2d').drawImage(img, 0, 0, pixels, pixels);
          URL.revokeObjectURL(url);
          resolve(canvas);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error('Could not draw the chart as an image'));
        };
        img.src = url;
      });
    }

    return { render, toCanvas };
  }

  global.SolarChart = { create };
})(typeof globalThis !== 'undefined' ? globalThis : this);
