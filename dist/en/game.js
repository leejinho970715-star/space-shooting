import { advance, height, interval, newFlight, ships, width } from './rules.mjs';
import { createSound } from './sound.js';

const get = id => document.getElementById(id);
const field = get('field');
const context = field.getContext('2d');
const sound = createSound();
const controls = {};
const keys = new Set();
const touchMoves = new Map();
const touchShots = new Set();
const art = [];
const particles = [];
const stars = Array.from({ length: 56 }, () => ({
  x: Math.random() * width, y: Math.random() * height, depth: .35 + Math.random() * 1.4,
}));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bestKey = 'space-shooting-best-v1';
let best = 0;
try { best = Math.max(0, Number(localStorage.getItem(bestKey)) || 0); } catch { /* Storage is optional. */ }
let flight = newFlight();
let scene;
let mode = 'intro';
let muted = false;
let drag = null;
let lastFrame = 0;
let accumulator = 0;
let bannerUntil = 0;
let ready = false;
let singleShot = false;
let hudStamp = '';
const pad = (value, length = 2) => String(value).padStart(length, '0');
const clock = seconds => `${pad(Math.floor(seconds / 60))}:${pad(Math.floor(seconds % 60))}`;
const preview = [
  { x: 365, y: 175, z: 35, kind: 1, bank: -.3 },
  { x: 450, y: 229, z: -42, kind: 2, bank: -.19 },
  { x: 330, y: 113, z: -140, kind: 3, bank: .2 },
];

function setMode(next) {
  mode = next;
  get('intro').hidden = mode !== 'intro';
  get('paused').hidden = mode !== 'paused';
  get('results').hidden = mode !== 'results';
  get('pause').hidden = mode !== 'playing';
  get('touch-actions').hidden = mode !== 'playing';
  get('banner').hidden = mode !== 'playing';
  keys.clear();
  touchMoves.clear();
  touchShots.clear();
  drag = null;
  singleShot = false;
  controls.target = null;
  accumulator = 0;
  sound.mode(mode);
  const focus = { playing: field, paused: get('resume'), results: get('retry') }[mode];
  focus?.focus({ preventScroll: true });
}

function refreshHud() {
  const elapsed = Math.floor(flight.time);
  const stamp = [elapsed, flight.wave, flight.score, flight.life, best].join('/');
  if (stamp === hudStamp) return;
  hudStamp = stamp;
  get('score').textContent = pad(flight.score, 6);
  get('best').textContent = pad(Math.max(best, flight.score), 6);
  get('life').textContent = Array.from({ length: 3 }, (_, i) => i < flight.life ? '■' : '□').join(' ');
  get('life').setAttribute('aria-label', `Hull ${flight.life}`);
  get('wave').textContent = `WAVE ${pad(flight.wave)}`;
  get('clock').textContent = clock(elapsed);
  get('next').textContent = `${interval - elapsed % interval}s`;
  get('progress').value = elapsed % interval;
}

function run() {
  if (!ready) return;
  sound.unlock();
  sound.fx('wave');
  flight = newFlight();
  particles.length = 0;
  bannerUntil = 2;
  get('banner').textContent = 'WAVE 01';
  setMode('playing');
  refreshHud();
}

function finish() {
  if (flight.score > best) {
    best = flight.score;
    try { localStorage.setItem(bestKey, String(best)); } catch { /* Storage is optional. */ }
  }
  get('final-score').textContent = pad(flight.score, 6);
  get('summary').textContent = `Survived ${clock(flight.time)} · WAVE ${pad(flight.wave)} · Downed ${flight.kills} ships`;
  setMode('results');
}

function explode(event) {
  const count = reduced ? 6 : event.type === 'hit' ? 6 : 23;
  for (let i = 0; i < count; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 26 + Math.random() * 170;
    particles.push({
      x: event.x, y: event.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      color: event.color ?? '#ffb890', size: 2 + Math.random() * 5, life: .21 + Math.random() * .5,
    });
  }
}

function simulate(dt) {
  const left = keys.has('ArrowLeft') || keys.has('KeyA') || [...touchMoves.values()].includes(-1);
  const right = keys.has('ArrowRight') || keys.has('KeyD') || [...touchMoves.values()].includes(1);
  controls.direction = Number(right) - Number(left);
  controls.fire = singleShot || keys.has('Space') || drag !== null || touchShots.size > 0;
  advance(flight, dt, controls);
  singleShot = false;
  for (const event of flight.events) {
    sound.fx(event.type);
    if (event.type === 'wave') {
      bannerUntil = flight.time + 2.2;
      get('banner').textContent = `WAVE ${pad(flight.wave)} · Enemy reinforcements`;
    }
    if (event.x !== undefined) explode(event);
  }
  for (const piece of particles) {
    piece.x += piece.vx * dt;
    piece.y += piece.vy * dt;
    piece.life -= dt;
  }
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    if (particles[i].life <= 0) particles.splice(i, 1);
  }
  get('banner').hidden = flight.time >= bannerUntil;
  refreshHud();
  if (flight.over) finish();
}

function drawSprite(entity) {
  const sprite = art[entity.kind ?? 0];
  if (!sprite) return;
  const size = ships[entity.kind ?? 0].size * (1 + (entity.z ?? 30) / 740);
  context.save();
  context.translate(entity.x, entity.y);
  context.rotate(entity.bank * .23);
  context.scale(1 - Math.abs(entity.bank) * .21, 1);
  context.drawImage(sprite, -size / 2, -size / 2, size, size);
  context.restore();
}

function draw(time) {
  context.clearRect(0, 0, width, height);
  const inIntro = mode === 'intro';
  const player = inIntro
    ? { x: 400, y: 493 + (reduced ? 0 : Math.sin(time * 1.4) * 10), bank: -.35, z: 240 }
    : flight.player;
  const enemies = inIntro ? preview : flight.enemies;
  const visible = inIntro || (!flight.over && (player.guard <= 0 || reduced || Math.floor(player.guard * 12) % 2 === 0));
  const rendered3d = scene?.draw(player, enemies, visible);
  const drift = inIntro ? time * 17 : flight.drift * 27;
  context.fillStyle = '#b4ecff';
  for (const star of stars) {
    context.globalAlpha = star.depth * .25;
    const y = (star.y + (reduced ? 0 : drift * star.depth)) % height;
    context.fillRect(star.x, y, star.depth > 1.35 ? 2 : 1, star.depth * 2);
  }
  context.globalAlpha = 1;
  if (!rendered3d) {
    for (const enemy of enemies) drawSprite(enemy);
    if (visible) drawSprite(player);
  }
  if (inIntro) return;
  for (const shot of flight.lasers) {
    context.fillStyle = '#32b9ec65';
    context.fillRect(shot.x - 5, shot.y - 15, 10, 27);
    context.fillStyle = '#d0fff8';
    context.fillRect(shot.x - 2, shot.y - 17, 4, 22);
  }
  for (const shot of flight.threats) {
    context.fillStyle = shot.color;
    context.fillRect(shot.x - 4, shot.y - 4, 8, 10);
    context.fillStyle = '#fffaef';
    context.fillRect(shot.x - 2, shot.y - 3, 4, 7);
  }
  for (const enemy of enemies) {
    if (!enemy.hit) continue;
    context.fillStyle = '#fff2a8';
    context.fillRect(enemy.x - 9, enemy.y - 1, 18, 2);
    context.fillRect(enemy.x - 1, enemy.y - 9, 2, 18);
  }
  for (const piece of particles) {
    if (piece.life <= 0) continue;
    context.globalAlpha = Math.min(1, piece.life * 3);
    context.fillStyle = piece.color;
    context.fillRect(piece.x, piece.y, piece.size, piece.size);
  }
  context.globalAlpha = 1;
}

function frame(now) {
  const delta = Math.min(.1, (now - (lastFrame || now)) / 1000);
  lastFrame = now;
  if (mode === 'playing') {
    accumulator += delta;
    while (accumulator >= 1 / 120 && mode === 'playing') {
      accumulator -= 1 / 120;
      simulate(1 / 120);
    }
  }
  draw(now / 1000);
  requestAnimationFrame(frame);
}

function bindControls() {
  const pause = () => { if (mode === 'playing') setMode('paused'); };
  const resume = () => { if (mode === 'paused') setMode('playing'); };
  for (const id of ['start', 'restart', 'retry']) get(id).addEventListener('click', run);
  get('pause').addEventListener('click', pause);
  get('resume').addEventListener('click', resume);
  get('guide-button').addEventListener('click', () => { pause(); get('guide').showModal(); });
  get('sound').addEventListener('click', () => {
    muted = !muted;
    sound.mute(muted);
    get('sound').textContent = muted ? 'Sound off' : 'Sound on';
    get('sound').setAttribute('aria-pressed', String(muted));
  });
  const activation = event => {
    if (!event.isTrusted) return;
    sound.unlock();
  };
  document.addEventListener('pointerup', activation, { capture: true, once: true });
  document.addEventListener('keydown', activation, { capture: true, once: true });
  document.addEventListener('click', event => { if (event.target.closest('button')) sound.fx('ui'); });
  document.addEventListener('keydown', event => {
    if (get('guide').open || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Escape' || event.code === 'KeyP') {
      if (!event.repeat && mode === 'playing') pause();
      else if (!event.repeat && mode === 'paused') resume();
      return;
    }
    if (mode !== 'playing' || !['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space'].includes(event.code)) return;
    if (event.code === 'Space' && event.target.closest('button')) return;
    event.preventDefault();
    keys.add(event.code);
    if (event.code === 'Space' && !event.repeat) singleShot = true;
  });
  document.addEventListener('keyup', event => keys.delete(event.code));
  window.addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  const track = event => {
    const rect = field.getBoundingClientRect();
    controls.target = (event.clientX - rect.left) * width / rect.width;
  };
  field.addEventListener('pointerdown', event => {
    if (mode !== 'playing' || event.button !== 0 || drag !== null) return;
    singleShot = true;
    drag = event.pointerId;
    field.setPointerCapture(drag);
    track(event);
  });
  field.addEventListener('pointermove', event => { if (drag === event.pointerId) track(event); });
  for (const id of ['touch-left', 'touch-right', 'touch-fire']) {
    get(id).addEventListener('pointerdown', event => {
      if (mode !== 'playing' || event.button !== 0) return;
      get(id).setPointerCapture(event.pointerId);
      if (id === 'touch-fire') {
        touchShots.add(event.pointerId);
        singleShot = true;
      }
      else touchMoves.set(event.pointerId, id === 'touch-left' ? -1 : 1);
    });
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    document.addEventListener(type, event => {
      touchMoves.delete(event.pointerId);
      touchShots.delete(event.pointerId);
      if (drag === event.pointerId) {
        drag = null;
        controls.target = null;
      }
    });
  }
}

async function boot() {
  bindControls();
  refreshHud();
  requestAnimationFrame(frame);
  const image = new Image();
  image.src = './art/sprites.png';
  try { await image.decode(); }
  catch {
    get('start').textContent = 'Loading failed';
    get('load-message').textContent = 'Images failed to load. Refresh the page.';
    get('load-message').hidden = false;
    return;
  }
  const cell = image.width / 2;
  for (let i = 0; i < 4; i += 1) {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 128;
    tile.getContext('2d').drawImage(image, i % 2 * cell, Math.floor(i / 2) * cell, cell, cell, 0, 0, 128, 128);
    art.push(tile);
  }
  ready = true;
  get('start').disabled = false;
  get('start').textContent = 'Launch';
  try {
    const { createFlightView } = await import('./flight-view.js');
    scene = createFlightView(field, art);
  } catch { /* The canvas still renders the full game without WebGL. */ }
}

void boot();
