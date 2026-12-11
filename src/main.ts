import './style.css';
import { SHAPES, SHAPE_IDS } from './data/shapes';
import { Game, TICK } from './core/game';
import { loadState, saveState } from './core/save';
import { Synth } from './audio/synth';
import { Stage } from './render/stage';
import { UI } from './ui/ui';
import { DevTools, devEnabled } from './dev/devtools';
import { perf } from './perf';

const AUTOSAVE_SEC = 10;
const MAX_STEPS_PER_FRAME = 2000;
/**
 * Frame-rate caps. ProMotion/120 Hz displays would otherwise draw twice as
 * often for no visible gain in a slow, drifting idle game. The small slack lets
 * a 60 Hz display hit every vsync despite timer jitter.
 */
const FPS_NORMAL = 60;
const FPS_SAVER = 30;
const FPS_SLACK_MS = 2;

const game = new Game(loadState());
// Phones and tablets run hot and on battery: power saver is on until the player picks for themselves.
if (!game.state.settings.powerSaverChosen && window.matchMedia('(pointer: coarse)').matches) {
  game.state.settings.powerSaver = true;
}
const synth = new Synth();
synth.muted = game.state.settings.muted;
synth.ambientOn = game.state.settings.ambient;

const stage = new Stage(document.getElementById('stage') as unknown as SVGSVGElement, game, synth);
const ui = new UI(game, synth);
const dev = devEnabled() ? new DevTools(game) : null;

// ── Sound bindings ──
game.events.on('buildStart', (e) => !e.auto && synth.buildStart(SHAPES[e.shape].tier));
game.events.on('buildComplete', (e) => synth.buildComplete(SHAPES[e.shape].tier));
game.events.on('sell', () => synth.sell());
game.events.on('skill', () => synth.skill());
game.events.on('researchStart', () => synth.buildStart(2));
game.events.on('pulse', () => synth.buildStart(0));
game.events.on('tempo', () => synth.buildStart(3));
game.events.on('reveal', (e) => e.message && synth.reveal());
game.events.on('questNew', () => synth.reveal());
game.events.on('questDone', () => synth.questSolved());
game.events.on('fail', () => synth.error());

// Audio can only start after a user gesture. pointerdown alone is enough on desktop and iOS,
// but Chrome on Android doesn't count a *touch* pointerdown as a gesture (only the end of the
// tap), so the context stayed suspended there. unlock() is cheap once running.
for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
  window.addEventListener(type, () => synth.unlock(), { capture: true, passive: true });
}

// iOS Safari ignores user-scalable=no in the viewport meta, so pinch-zoom is blocked here
// (double-tap zoom is handled by touch-action: manipulation in style.css).
for (const type of ['gesturestart', 'gesturechange']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}

// ── Save ──
const save = () => {
  if (!(window as unknown as { __vertexNoSave?: boolean }).__vertexNoSave) saveState(game.state);
};
setInterval(save, AUTOSAVE_SEC * 1000);
window.addEventListener('pagehide', save);

// ── Active-only play: nothing happens while the tab is hidden ──
let last = performance.now();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    save();
    synth.suspend();
  } else {
    last = performance.now(); // no catch-up
    synth.resume();
  }
});

// ── Main loop: fixed logic step + render every frame ──
let acc = 0;
let uiTimer = 0;

function frame(now: number) {
  requestAnimationFrame(frame);
  const saver = game.state.settings.powerSaver;
  const minGap = 1000 / (saver ? FPS_SAVER : FPS_NORMAL) - FPS_SLACK_MS;
  if (now - last < minGap) return;
  const work0 = performance.now();

  const dt = Math.min((now - last) / 1000, 0.25);
  last = now;

  if (!game.dev.paused) {
    acc += dt * game.dev.speed;
    let steps = 0;
    while (acc >= TICK && steps < MAX_STEPS_PER_FRAME) {
      game.update(TICK);
      acc -= TICK;
      steps++;
    }
    if (steps >= MAX_STEPS_PER_FRAME) acc = 0;
  }
  game.lag = game.dev.paused ? 0 : acc;

  // The Lattice overlay covers the stage completely: don't draw what nobody sees.
  stage.setGlow(!saver);
  if (document.body.classList.contains('power-saver') !== saver) document.body.classList.toggle('power-saver', saver);
  if (!ui.lattice.isOpen) stage.frame(now / 1000);
  ui.frame();

  uiTimer += dt;
  if (uiTimer >= 0.1) {
    ui.update();
    uiTimer = 0;
  }
  synth.ambient(dt, SHAPE_IDS.filter((id) => game.state.revealed[id]).length);
  dev?.frame();
  perf.frame(performance.now() - work0);
}

ui.update();
requestAnimationFrame(frame);
