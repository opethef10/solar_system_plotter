const form = document.getElementById('plot-form');
const dateInput = document.getElementById('date');
const todayBtn = document.getElementById('todayBtn');
const viewRadios = document.querySelectorAll('input[name="view"]');
const viewHint = document.getElementById('view-hint');
const gifCheckbox = document.getElementById('gif');
const animOptions = document.getElementById('anim-options');
const durationInput = document.getElementById('duration');
const intervalInput = document.getElementById('interval');
const errorText = document.getElementById('error-text');
const chartTitle = document.getElementById('chart-title');
const chartDate = document.getElementById('chart-date');
const player = document.getElementById('player');
const playBtn = document.getElementById('playBtn');
const scrub = document.getElementById('scrub');

const FRAME_MILLISECONDS = 50;
const chart = SolarChart.create(document.getElementById('plot'));

const today = () => new Date().toISOString().split('T')[0];
dateInput.value = today();

// Service worker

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

// Install button

let deferredPrompt;
const installBtn = document.getElementById('installBtn');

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

// Plotting

const state = {
  frames: [],
  index: 0,
  timer: null,
};

const isGeocentric = () => document.getElementById('view-geo').checked;

function drawFrame() {
  const frame = state.frames[state.index];
  if (!frame) return;
  chart.render(frame, isGeocentric());
  chartDate.textContent = frame.date; // ISO 8601, YYYY-MM-DD
  chartDate.dateTime = frame.date;
  scrub.value = state.index;
}

function updateViewText() {
  const geo = isGeocentric();
  chartTitle.textContent = geo ? 'Geocentric view' : 'Heliocentric view';
  viewHint.textContent = geo
    ? 'Geocentric: Earth at the centre, angles are right ascension.'
    : 'Heliocentric: Sun at the centre, angles are ecliptic longitude.';
}

function pause() {
  clearInterval(state.timer);
  state.timer = null;
  playBtn.classList.add('paused');
  playBtn.setAttribute('aria-label', 'Play');
}

function play() {
  pause();
  if (state.index >= state.frames.length - 1) state.index = 0; // replay from the start
  playBtn.classList.remove('paused');
  playBtn.setAttribute('aria-label', 'Pause');
  state.timer = setInterval(() => {
    if (state.index >= state.frames.length - 1) {
      pause();
      return;
    }
    state.index++;
    drawFrame();
  }, FRAME_MILLISECONDS);
}

function showError(message) {
  errorText.textContent = message;
  errorText.hidden = false;
}

function computeAndRenderPlot() {
  pause();
  let frames;
  try {
    frames = SolarSystem.computeSolarSystem({
      date: dateInput.value,
      gif: gifCheckbox.checked,
      duration: durationInput.value,
      interval: intervalInput.value,
    });
  } catch (error) {
    console.error('Error computing positions:', error);
    showError(error.message);
    return;
  }
  errorText.hidden = true;
  state.frames = frames;
  state.index = 0;
  scrub.max = frames.length - 1;
  player.hidden = frames.length < 2;
  drawFrame();
  if (frames.length > 1) play();
}

// Events

form.addEventListener('submit', (event) => {
  event.preventDefault();
  computeAndRenderPlot();
});

// A single date redraws straight away; an animation waits for the Start animation button
dateInput.addEventListener('change', () => {
  if (!gifCheckbox.checked && dateInput.value) computeAndRenderPlot();
});

todayBtn.addEventListener('click', () => {
  dateInput.value = today();
  dateInput.dispatchEvent(new Event('change'));
});

viewRadios.forEach(radio => radio.addEventListener('change', () => {
  updateViewText();
  drawFrame();
}));

gifCheckbox.addEventListener('change', () => {
  animOptions.disabled = !gifCheckbox.checked;
  // Leaving animation mode goes straight back to the chosen date
  if (!gifCheckbox.checked) computeAndRenderPlot();
});

playBtn.addEventListener('click', () => {
  if (state.timer) pause(); else play();
});

scrub.addEventListener('input', () => {
  pause();
  state.index = Number(scrub.value);
  drawFrame();
});

// The icon size depends on the chart's width (see chart.js), e.g. after rotating a phone
new ResizeObserver(drawFrame).observe(document.getElementById('plot'));

animOptions.disabled = !gifCheckbox.checked;
updateViewText();
computeAndRenderPlot();
