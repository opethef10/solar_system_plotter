/*
 * Polar chart of the solar system, drawn as SVG (replaces the Plotly chart).
 *
 *   const chart = SolarChart.create(svgElement);
 *   chart.render(frame, geocentric);   // frame: one element of SolarSystem.computeSolarSystem()
 *
 * The radius of a body follows its index in the data (the order, not the distance), the angle is the
 * heliocentric longitude or the geocentric right ascension, counterclockwise from the right.
 */
(function (global) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  const SIZE = 600;          // viewBox width and height
  const C = SIZE / 2;        // centre
  const R = 262;             // pixel radius of the outer ring
  const R_MAX = 9;           // data radius at the outer ring

  // Drawn radius of each icon, in viewBox pixels (Saturn's ring reaches further out)
  const ICON_RADIUS = {
    Sun: 15, Mercury: 6, Venus: 8.5, Earth: 9, Moon: 6, Mars: 7.5,
    Jupiter: 12.5, Saturn: 10, Uranus: 8.5, Neptune: 8.5,
  };
  const ICON_REACH = { ...ICON_RADIUS, Saturn: 20, Uranus: 10 };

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

  // Shifted by one so the bodies nearest the centre don't crowd it: 0 -> centre, 9 -> outer ring
  const toPx = r => (r === 0 ? 0 : ((r + 1) / (R_MAX + 1)) * R);
  const deg = rad => (rad * 180) / Math.PI;

  function formatAngle(rad, geocentric) {
    if (!geocentric) return `${deg(rad).toFixed(1)}° longitude`;
    const totalMinutes = Math.round((rad / (2 * Math.PI)) * 24 * 60) % (24 * 60);
    return `RA ${Math.floor(totalMinutes / 60)}h ${String(totalMinutes % 60).padStart(2, '0')}m`;
  }

  /** The bodies drawn in a view: { label, r, angle, scale } */
  function bodiesOf(frame, geocentric) {
    const list = frame.planets.map(p => geocentric
      ? { label: p.geocentric_label, r: p.geo_radius, angle: p.ra, scale: 1 }
      : { label: p.heliocentric_label, r: p.radius, angle: p.hlon, scale: 1 });
    // The observer sits at the centre of the geocentric view
    if (geocentric) list.push({ label: 'Earth', r: 0, angle: 0, scale: 0.75 });
    return list;
  }

  function create(svg) {
    svg.setAttribute('viewBox', `0 0 ${SIZE} ${SIZE}`);
    svg.innerHTML = `<defs>${DEFS}</defs>`;
    const grid = el('g', { class: 'grid' }, svg);
    const bodiesLayer = el('g', { class: 'bodies' }, svg);
    const labelsLayer = el('g', { class: 'labels' }, svg);   // above every body, so none is hidden
    let builtFor = null;   // "geocentric|zoom" the grid and bodies were built for
    let nodes = {};        // label -> { g, label, title, reach }

    function buildGrid(radii, geocentric) {
      grid.replaceChildren();
      el('circle', { cx: C, cy: C, r: R, fill: 'url(#g-disc)' }, grid);
      // Spokes and angle labels every 45° (3h of right ascension)
      for (let a = 0; a < 360; a += 15) {
        const rad = (a * Math.PI) / 180;
        const cos = Math.cos(rad), sin = -Math.sin(rad);
        if (a % 45 === 0) {
          el('line', { x1: C, y1: C, x2: C + R * cos, y2: C + R * sin, class: 'spoke' }, grid);
          const t = el('text', { x: C + (R + 19) * cos, y: C + (R + 19) * sin, class: 'tick-label' }, grid);
          t.textContent = geocentric ? `${a / 15}h` : `${a}°`;
        } else {
          el('line', { x1: C + (R - 5) * cos, y1: C + (R - 5) * sin, x2: C + R * cos, y2: C + R * sin, class: 'tick' }, grid);
        }
      }
      for (const r of radii) {
        if (r > 0) el('circle', { cx: C, cy: C, r: toPx(r), class: 'orbit' }, grid);
      }
      el('circle', { cx: C, cy: C, r: R, class: 'rim' }, grid);
    }

    function build(bodies, geocentric, zoom) {
      buildGrid(bodies.map(b => b.r), geocentric);
      bodiesLayer.replaceChildren();
      labelsLayer.replaceChildren();
      nodes = {};
      // Draw the outer bodies first so the inner ones (and the Sun's glow) stay readable
      for (const b of [...bodies].sort((x, y) => y.r - x.r)) {
        const g = el('g', { class: 'body' }, bodiesLayer);
        const title = el('title', {}, g);
        el('use', { href: `#p-${b.label}`, transform: `scale(${b.scale * zoom})` }, g);
        // A body at the centre (the Sun, or the Earth in the geocentric view) is not labelled
        let label = null;
        if (b.r > 0) {
          label = el('text', { class: 'body-label' }, labelsLayer);
          label.textContent = b.label;
        }
        nodes[b.label] = { g, label, title, reach: (ICON_REACH[b.label] || 8) * b.scale * zoom };
      }
    }

    function render(frame, geocentric) {
      const bodies = bodiesOf(frame, geocentric);
      // On a small screen the whole chart shrinks, so draw the icons larger to keep them visible
      const width = svg.getBoundingClientRect().width;
      const zoom = width > 0 && width < 480 ? 1.3 : 1;
      const key = `${geocentric}|${zoom}`;
      if (builtFor !== key) {
        build(bodies, geocentric, zoom);
        builtFor = key;
      }
      for (const b of bodies) {
        const n = nodes[b.label];
        const px = toPx(b.r);
        const ux = Math.cos(b.angle), uy = -Math.sin(b.angle);
        const x = C + px * ux, y = C + px * uy;
        n.g.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
        if (n.label) {
          // Put the label on the outer side of the body, anchored so the text grows away from it
          const off = n.reach + 6;
          let anchor = ux > 0.35 ? 'start' : ux < -0.35 ? 'end' : 'middle';
          let lx = x + ux * off, ly = y + uy * (off + 4);
          // Near the left or right edge the text would leave the chart: put it below the body
          const width = n.label.getComputedTextLength();
          if ((anchor === 'start' && lx + width > SIZE - 2) || (anchor === 'end' && lx - width < 2)) {
            anchor = 'middle';
            lx = x;
            ly = y + off + 6;
          }
          n.label.setAttribute('x', lx.toFixed(2));
          n.label.setAttribute('y', ly.toFixed(2));
          n.label.setAttribute('text-anchor', anchor);
        }
        n.title.textContent = b.r === 0 ? b.label : `${b.label}: ${formatAngle(b.angle, geocentric)}`;
      }
    }

    return { render };
  }

  global.SolarChart = { create };
})(typeof globalThis !== 'undefined' ? globalThis : this);
