'use strict';

const $ = id => document.getElementById(id);

const DAY_MS = 86400000;
const FRAME_MS = 50;                 // playback: one step every 50 ms
const SPEEDS = [1, 5, 10, 30];      // days per step
const BODY_NAMES = ['Sun', 'Moon', 'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];
const KM_PER_AU = 149597870.7;

const parseDate = iso => SolarSystem.parseIsoDate(iso).getTime();
const isoOf = ms => new Date(ms).toISOString().slice(0, 10);
const todayMs = () => parseDate(new Date().toISOString().slice(0, 10));
const MIN_MS = parseDate('0001-01-01');
const MAX_MS = parseDate('9999-12-31');

const state = {
  time: todayMs(),
  pinnedDate: false,      // false: follow today (no date in the link)
  geocentric: false,
  zoom: 'all',
  zodiac: true,
  labels: true,
  speed: 5,
  reverse: false,
  selected: null,
  frame: null,
  timer: null,
};

const chart = SolarChart.create($('plot'), { onSelect: toggleSelected });

// ---- Service worker and install button -----------------------------------------------------

if ('serviceWorker' in navigator) {
  // sw.js is cache-first. When a new service worker takes over from an older one (e.g. right after a
  // deploy) reload once, so the page runs the new files instead of the previously cached ones.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  navigator.serviceWorker.register('/sw.js')
    .then(() => console.log('Service Worker Registered'))
    .catch(err => console.error('Service Worker registration failed:', err));
}

let deferredPrompt;
const installBtn = $('installBtn');

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installBtn.hidden = false;
});

installBtn.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  console.log(`User response to the install prompt: ${outcome}`);
  deferredPrompt = null;
  installBtn.hidden = true;
});

window.addEventListener('appinstalled', () => { installBtn.hidden = true; });

if (window.matchMedia('(display-mode: standalone)').matches) {
  installBtn.hidden = true;
}

// ---- Theme ---------------------------------------------------------------------------------

const themeBtn = $('themeBtn');

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeBtn.setAttribute('aria-checked', String(theme === 'light'));
  document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#eef1f8' : '#0a0e22';
}

themeBtn.addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('theme', theme); } catch (e) { /* private mode */ }
  applyTheme(theme);
  draw();
});

// Follow the system's theme until a theme is chosen here
matchMedia('(prefers-color-scheme: light)').addEventListener('change', e => {
  let saved = null;
  try { saved = localStorage.getItem('theme'); } catch (err) { /* private mode */ }
  if (!saved) applyTheme(e.matches ? 'light' : 'dark');
});

applyTheme(document.documentElement.dataset.theme);

// ---- Links: the state lives in the URL -----------------------------------------------------

function stateToQuery() {
  const p = new URLSearchParams();
  if (state.pinnedDate) p.set('date', isoOf(state.time));
  if (state.geocentric) p.set('view', 'geo');
  if (state.zoom === 'inner') p.set('zoom', 'inner');
  if (!state.zodiac) p.set('constellations', '0');
  if (!state.labels) p.set('names', '0');
  if (state.speed !== 5) p.set('speed', String(state.speed));
  if (state.reverse) p.set('reverse', '1');
  if (state.selected) p.set('body', state.selected);
  const query = p.toString();
  return query ? `?${query}` : '';
}

/** mode: 'push' adds a history entry (the back button returns), 'replace' updates the current one */
function updateURL(mode = 'replace') {
  const url = location.pathname + stateToQuery();
  if (url === location.pathname + location.search) return;
  history[mode === 'push' ? 'pushState' : 'replaceState'](null, '', url);
}

function readURL() {
  const p = new URLSearchParams(location.search);
  state.pinnedDate = false;
  state.time = todayMs();
  if (p.has('date')) {
    try {
      state.time = parseDate(p.get('date'));
      state.pinnedDate = true;
    } catch (e) {
      showError(`The link's date "${p.get('date')}" is not valid, so today is shown.`);
    }
  }
  state.geocentric = p.get('view') === 'geo';
  state.zoom = p.get('zoom') === 'inner' ? 'inner' : 'all';
  state.zodiac = p.get('constellations') !== '0';
  state.labels = p.get('names') !== '0';
  const speed = Number(p.get('speed'));
  state.speed = SPEEDS.includes(speed) ? speed : 5;
  state.reverse = p.get('reverse') === '1';
  state.selected = BODY_NAMES.includes(p.get('body')) ? p.get('body') : null;
}

window.addEventListener('popstate', () => {
  pause();
  readURL();
  syncControls();
  computeFrame();
  draw();
  scheduleEvents();
});

// ---- Drawing -------------------------------------------------------------------------------

const errorText = $('error-text');

function showError(message) {
  errorText.textContent = message;
  errorText.hidden = false;
}

function computeFrame() {
  state.frame = Sky.frameAt(new Date(state.time));
}

function draw() {
  if (!state.frame) return;
  chart.render(state.frame, {
    geocentric: state.geocentric,
    zoom: state.zoom,
    zodiac: state.zodiac ? Sky.constellationRing(new Date(state.time)) : null,
    selected: state.selected,
  });
  const iso = isoOf(state.time);
  $('date').value = iso;
  $('chart-date').textContent = iso;
  $('chart-date').dateTime = iso;
  updatePanels();
}

function updateViewText() {
  const geo = state.geocentric;
  $('chart-title').textContent = geo ? 'Geocentric view' : 'Heliocentric view';
  $('view-hint').textContent = geo
    ? 'Geocentric: Earth at the centre, angles are right ascension.'
    : 'Heliocentric: Sun at the centre, angles are ecliptic longitude.';
  const note = $('chart-note');
  // ↺ is shown in the names, so the note goes with them
  note.textContent = '↺ marks a planet in retrograde motion.';
  note.hidden = !geo || !state.labels;
  $('plot').classList.toggle('no-labels', !state.labels);
}

/** Moves to a date. history: 'push', 'replace' or 'none' (for the URL) */
function goTo(ms, { history = 'replace' } = {}) {
  state.time = Math.min(MAX_MS, Math.max(MIN_MS, ms));
  errorText.hidden = true;
  computeFrame();
  draw();
  updateURL(history);
  scheduleEvents();
}

function addMonths(ms, months) {
  const d = new Date(ms);
  const target = new Date(0);
  target.setUTCFullYear(d.getUTCFullYear(), d.getUTCMonth() + months, 1);
  const daysInMonth = new Date(0);
  daysInMonth.setUTCFullYear(target.getUTCFullYear(), target.getUTCMonth() + 1, 0);
  target.setUTCDate(Math.min(d.getUTCDate(), daysInMonth.getUTCDate()));   // 31 Jan + 1 month = 28/29 Feb
  return target.getTime();
}

function step(amount, unit) {
  pause();
  state.pinnedDate = true;
  const ms = unit === 'd' ? state.time + amount * DAY_MS : addMonths(state.time, unit === 'm' ? amount : 12 * amount);
  goTo(ms);
}

// ---- Playback ------------------------------------------------------------------------------

const playBtn = $('playBtn');

function setPlayButton(playing) {
  playBtn.classList.toggle('paused', !playing);
  playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
}

function tick() {
  const next = state.time + (state.reverse ? -1 : 1) * state.speed * DAY_MS;
  if (next < MIN_MS || next > MAX_MS) {
    pause();
    return;
  }
  state.time = next;
  computeFrame();
  draw();
  if (recording) recordFrame();
}

function play() {
  if (state.timer) return;
  state.pinnedDate = true;
  state.timer = setInterval(tick, FRAME_MS);
  setPlayButton(true);
}

function pause() {
  if (!state.timer) return;
  clearInterval(state.timer);
  state.timer = null;
  setPlayButton(false);
  if (recording) stopRecording();
  updatePanels(true);
  updateURL();
  scheduleEvents();
}

playBtn.addEventListener('click', () => (state.timer ? pause() : play()));

$('dirBtn').addEventListener('click', () => {
  state.reverse = !state.reverse;
  syncControls();
  updateURL();
});

document.querySelectorAll('[data-speed]').forEach(button => {
  button.addEventListener('click', () => {
    state.speed = Number(button.dataset.speed);
    syncControls();
    updateURL();
  });
});

// ---- Recording a video ---------------------------------------------------------------------

const recordBtn = $('recordBtn');
const VIDEO_TYPE = typeof MediaRecorder !== 'undefined' && HTMLCanvasElement.prototype.captureStream
  ? ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t))
  : null;
recordBtn.hidden = !VIDEO_TYPE;

let recording = null;   // { recorder, canvas, chunks, busy, start }

const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const APP_NAME = 'Solar System Viewer';
const logo = new Image();
logo.src = 'icons/logo-saturn.png';

/** Link to the view on screen, with its date even if that is today's */
function viewLink() {
  const wasPinned = state.pinnedDate;
  state.pinnedDate = true;
  const url = location.origin + location.pathname + stateToQuery();
  state.pinnedDate = wasPinned;
  return url;
}

/** Heights of the header (title and date) and the footer (app name and link) of an image */
const imageLayout = size => ({ header: Math.round(size * 0.09), footer: Math.round(size * 0.07) });

/** The chart on a canvas, with its title and date above and the app's name and website below */
async function composeImage(size) {
  const { header, footer } = imageLayout(size);
  const background = cssVar('--bg');
  const chartCanvas = await chart.toCanvas(size, background);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = header + size + footer;
  const ctx = canvas.getContext('2d');
  const pad = header * 0.4;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(chartCanvas, 0, header);

  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(header * 0.36)}px system-ui, sans-serif`;
  ctx.fillStyle = cssVar('--text');
  ctx.fillText($('chart-title').textContent, pad, header * 0.6);
  ctx.textAlign = 'right';
  ctx.fillStyle = cssVar('--accent-text');
  ctx.fillText(isoOf(state.time), size - pad, header * 0.6);

  // Footer: a line, the logo and name on the left, the link on the right
  const top = header + size;
  const mid = top + footer / 2;
  ctx.fillStyle = cssVar('--line');
  ctx.fillRect(pad, top, size - 2 * pad, Math.max(1, size / 800));
  let x = pad;
  if (logo.complete && logo.naturalWidth) {
    const h = footer * 0.6;
    ctx.drawImage(logo, x, mid - h / 2, h, h);
    x += h + footer * 0.18;
  }
  ctx.textAlign = 'left';
  ctx.fillStyle = cssVar('--text');
  ctx.font = `700 ${Math.round(footer * 0.3)}px system-ui, sans-serif`;
  ctx.fillText(APP_NAME, x, mid);
  const nameEnd = x + ctx.measureText(APP_NAME).width + footer * 0.4;
  // The website only (e.g. solar.onurarikan.dev), smaller if it doesn't fit
  const text = location.host;
  let fontSize = Math.round(footer * 0.27);
  ctx.font = `${fontSize}px system-ui, sans-serif`;
  while (fontSize > 8 && ctx.measureText(text).width > size - pad - nameEnd) {
    fontSize -= 1;
    ctx.font = `${fontSize}px system-ui, sans-serif`;
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = cssVar('--muted');
  ctx.fillText(text, size - pad, mid);
  return canvas;
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function recordFrame() {
  if (!recording || recording.busy) return;   // skip a frame rather than fall behind
  const rec = recording;
  rec.busy = true;
  try {
    const image = await composeImage(720);
    rec.canvas.getContext('2d').drawImage(image, 0, 0);
  } finally {
    rec.busy = false;
  }
}

async function startRecording() {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  const { header, footer } = imageLayout(720);
  canvas.height = header + 720 + footer;
  const recorder = new MediaRecorder(canvas.captureStream(1000 / FRAME_MS), { mimeType: VIDEO_TYPE });
  recording = { recorder, canvas, chunks: [], busy: false, start: state.time };
  const chunks = recording.chunks;
  recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  await recordFrame();
  recorder.start();
  recordBtn.setAttribute('aria-pressed', 'true');
  recordBtn.setAttribute('aria-label', 'Stop recording and save the video');
  play();
}

function stopRecording() {
  const rec = recording;
  recording = null;
  recordBtn.setAttribute('aria-pressed', 'false');
  recordBtn.setAttribute('aria-label', 'Record a video');
  const end = state.time;
  rec.recorder.onstop = () => {
    const ext = VIDEO_TYPE.startsWith('video/mp4') ? 'mp4' : 'webm';
    download(new Blob(rec.chunks, { type: VIDEO_TYPE }), `solar-system-${isoOf(rec.start)}-to-${isoOf(end)}.${ext}`);
    toast('Video saved');
  };
  rec.recorder.stop();
}

recordBtn.addEventListener('click', () => {
  if (recording) {
    pause();   // also stops the recording
  } else {
    startRecording().catch(err => {
      console.error(err);
      recording = null;
      toast('Recording is not available in this browser');
    });
  }
});

// ---- Share and save ------------------------------------------------------------------------

const toastEl = $('toast');
let toastTimer = null;

function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 2500);
}

const shareBtn = $('shareBtn');
shareBtn.hidden = !navigator.share;

shareBtn.addEventListener('click', async () => {
  try {
    await navigator.share({ title: APP_NAME, text: `The solar system on ${isoOf(state.time)}`, url: viewLink() });
  } catch (err) {
    if (err.name !== 'AbortError') toast('Could not share');
  }
});

$('copyBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(viewLink());
    toast('Link copied');
  } catch (err) {
    toast('Could not copy the link');
  }
});

$('saveBtn').addEventListener('click', async () => {
  try {
    const canvas = await composeImage(1200);
    // WebP where the browser can encode it (older Safari can't, and gives a PNG instead)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.92));
    const ext = blob.type === 'image/webp' ? 'webp' : 'png';
    download(blob, `solar-system-${isoOf(state.time)}.${ext}`);
  } catch (err) {
    console.error(err);
    toast('Could not save the image');
  }
});

// ---- Details card and positions table ------------------------------------------------------

const kmOf = au => `${Math.round(au * KM_PER_AU).toLocaleString('en')} km`;
const formatAu = au => (au < 0.01 ? kmOf(au) : `${au.toFixed(au < 10 ? 3 : 2)} AU`);

function formatDistance(au) {
  if (au < 0.01) return kmOf(au);
  return `${formatAu(au)} (${Math.round((au * KM_PER_AU) / 1e6).toLocaleString('en')} million km)`;
}

function formatLightTime(minutes) {
  if (minutes < 1) return `${(minutes * 60).toFixed(1)} seconds`;
  if (minutes < 60) return `${minutes.toFixed(1)} minutes`;
  return `${Math.floor(minutes / 60)} h ${Math.round(minutes % 60)} min`;
}

function formatRa(rad) {
  const total = Math.round((rad / (2 * Math.PI)) * 24 * 60) % (24 * 60);
  return `${Math.floor(total / 60)}h ${String(total % 60).padStart(2, '0')}m`;
}

function toggleSelected(name) {
  state.selected = state.selected === name ? null : name;
  draw();
  updatePanels(true);
  updateURL();
}

$('detailsClose').addEventListener('click', () => toggleSelected(state.selected));

function renderDetails(date) {
  const card = $('details');
  if (!state.selected) {
    card.hidden = true;
    return;
  }
  const d = Sky.bodyDetails(state.selected, date);
  card.hidden = false;
  $('details-name').textContent = d.name;
  const use = $('details-use');
  use.setAttribute('href', `#p-${d.name}`);
  // Fit the icon (Saturn's ring, the Sun's glow...) to the box
  const box = use.getBBox();
  if (box.width) {
    const side = Math.max(box.width, box.height) + 2;
    use.parentNode.setAttribute('viewBox', `${box.x + box.width / 2 - side / 2} ${box.y + box.height / 2 - side / 2} ${side} ${side}`);
  }
  const rows = [];
  if (d.name !== 'Sun') rows.push(['From the Sun', formatDistance(d.helioDist)]);
  if (d.name !== 'Earth') {
    rows.push(['From the Earth', formatDistance(d.geoDist)]);
    rows.push(['Its light takes', formatLightTime(d.lightMinutes)]);
    rows.push(['Seen in', d.constellation]);
    rows.push(['Brightness', `magnitude ${d.magnitude.toFixed(1)}`]);
  }
  if (d.elongation !== undefined) rows.push(['Angle from the Sun', `${d.elongation.toFixed(0)}°, ${d.visibility} sky`]);
  if (d.phase !== undefined && ['Moon', 'Mercury', 'Venus', 'Mars'].includes(d.name)) {
    rows.push(['Lit', `${Math.round(d.phase * 100)}%`]);
  }
  if (d.retrograde !== undefined) {
    rows.push(['Motion seen from the Earth', d.retrograde ? 'Retrograde (westwards)' : 'Direct (eastwards)']);
  }
  $('details-list').replaceChildren(...rows.map(([term, value]) => {
    const pair = document.createElement('div');   // one grid cell per term and value
    const dt = document.createElement('dt');
    dt.textContent = term;
    const dd = document.createElement('dd');
    dd.textContent = value;
    pair.append(dt, dd);
    return pair;
  }));
}

function renderTable(date) {
  const frame = state.frame;
  const rows = BODY_NAMES.map(name => {
    const d = Sky.bodyDetails(name, date);
    const helio = name === 'Sun' ? null : frame.planets.find(p => p.heliocentric_label === name);
    const geo = frame.planets.find(p => p.geocentric_label === name);
    const cells = [
      name,
      helio ? `${((helio.hlon * 180) / Math.PI).toFixed(1)}°` : '—',
      geo ? formatRa(geo.ra) : '—',
      name === 'Sun' ? '—' : formatAu(d.helioDist),
      name === 'Earth' ? '—' : formatAu(d.geoDist),
      d.constellation || '—',
      d.retrograde === undefined ? '—' : d.retrograde ? 'Retrograde' : 'Direct',
    ];
    const tr = document.createElement('tr');
    cells.forEach((text, i) => {
      const cell = document.createElement(i === 0 ? 'th' : 'td');
      if (i === 0) cell.scope = 'row';
      cell.textContent = text;
      tr.append(cell);
    });
    return tr;
  });
  document.querySelector('#positions tbody').replaceChildren(...rows);
}

let panelsUpdatedAt = 0;

/** The details card and the table; while playing at most four times a second */
function updatePanels(force = false) {
  const now = performance.now();
  if (!force && state.timer && now - panelsUpdatedAt < 250) return;
  panelsUpdatedAt = now;
  const date = new Date(state.time);
  renderDetails(date);
  if ($('table-details').open) renderTable(date);
}

$('table-details').addEventListener('toggle', () => updatePanels(true));

// ---- Upcoming events -----------------------------------------------------------------------

let eventsTimer = null;

/** The searches take ~50-100 ms: run them once the date has settled, not on every frame */
function scheduleEvents() {
  clearTimeout(eventsTimer);
  if (state.timer || !$('events').open) return;
  eventsTimer = setTimeout(renderEvents, 250);
}

function renderEvents() {
  const from = state.time;
  $('events-range').textContent = `in the year after ${isoOf(from)}`;
  let events = [];
  try {
    events = Sky.upcomingEvents(new Date(from));
  } catch (err) {
    console.error(err);
  }
  const items = events.map(event => {
    const iso = event.date.toISOString().slice(0, 10);
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'event';
    const dot = document.createElement('span');
    dot.className = `event-dot kind-${event.kind}`;
    const title = document.createElement('span');
    title.className = 'event-title';
    title.textContent = event.title;
    const time = document.createElement('time');
    time.dateTime = iso;
    time.textContent = iso;
    button.append(dot, title, time);
    button.addEventListener('click', () => {
      pause();
      state.pinnedDate = true;
      state.selected = event.body;
      goTo(parseDate(iso), { history: 'push' });
      updatePanels(true);
    });
    li.append(button);
    return li;
  });
  if (!items.length) {
    const li = document.createElement('li');
    li.className = 'hint';
    li.textContent = 'No events found.';
    items.push(li);
  }
  $('events-list').replaceChildren(...items);
}

$('events').addEventListener('toggle', scheduleEvents);

// ---- Form controls -------------------------------------------------------------------------

function syncControls() {
  $(state.geocentric ? 'view-geo' : 'view-helio').checked = true;
  $(state.zoom === 'inner' ? 'zoom-inner' : 'zoom-all').checked = true;
  $('zodiac').checked = state.zodiac;
  $('labels').checked = state.labels;
  document.querySelectorAll('[data-speed]').forEach(button => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.speed) === state.speed));
  });
  const dir = $('dirBtn');
  dir.setAttribute('aria-pressed', String(state.reverse));
  dir.title = state.reverse ? 'Playing backwards' : 'Play backwards';
  updateViewText();
}

$('controls').addEventListener('submit', e => e.preventDefault());

$('date').addEventListener('change', e => {
  if (!e.target.value) return;
  let ms;
  try {
    ms = parseDate(e.target.value);
  } catch (err) {
    showError(err.message);
    return;
  }
  pause();
  state.pinnedDate = true;
  goTo(ms, { history: 'push' });
});

$('todayBtn').addEventListener('click', () => {
  pause();
  state.pinnedDate = false;
  goTo(todayMs(), { history: 'push' });
});

document.querySelectorAll('[data-step]').forEach(button => {
  button.addEventListener('click', () => {
    const [, sign, unit] = /^(-?)1([dmy])$/.exec(button.dataset.step);
    step(sign ? -1 : 1, unit);
  });
});

const onOption = (name, apply) => document.querySelectorAll(`input[name="${name}"]`).forEach(input => {
  input.addEventListener('change', () => {
    apply(input.value);
    updateViewText();
    draw();
    updateURL();
  });
});
onOption('view', v => { state.geocentric = v === 'geo'; });
onOption('zoom', v => { state.zoom = v; });

$('labels').addEventListener('change', e => {
  state.labels = e.target.checked;
  updateViewText();
  updateURL();
});

$('zodiac').addEventListener('change', e => {
  state.zodiac = e.target.checked;
  draw();
  updateURL();
});

// Keyboard: ← → a day, ↑ ↓ a month, Page Up/Down a year, Space to play or pause
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest('input, select, textarea, dialog, [contenteditable="true"]')) return;
  const onButton = e.target.closest('button, a, summary, [role="button"]');
  switch (e.key) {
    case 'ArrowLeft': step(-1, 'd'); break;
    case 'ArrowRight': step(1, 'd'); break;
    case 'ArrowDown': step(-1, 'm'); break;
    case 'ArrowUp': step(1, 'm'); break;
    case 'PageDown': step(-1, 'y'); break;
    case 'PageUp': step(1, 'y'); break;
    case ' ':
      if (onButton) return;   // Space presses the focused button instead
      if (state.timer) pause(); else play();
      break;
    default: return;
  }
  e.preventDefault();
});

// ---- Start ---------------------------------------------------------------------------------

readURL();
syncControls();
computeFrame();
draw();
scheduleEvents();

// The icon size depends on the chart's width (see chart.js), e.g. after rotating a phone
new ResizeObserver(() => draw()).observe($('plot'));
