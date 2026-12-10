import './style.css';
import { SHAPES, SHAPE_IDS } from './data/shapes';
import { Game, TICK } from './core/game';
import { loadState, saveState } from './core/save';
import { Synth } from './audio/synth';
import { Stage } from './render/stage';
import { UI } from './ui/ui';
import { DevTools, devEnabled } from './dev/devtools';

const AUTOSAVE_SEC = 10;
const MAX_STEPS_PER_FRAME = 2000;

const game = new Game(loadState());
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
game.events.on('fail', () => synth.error());

// Audio can only start after a user gesture.
window.addEventListener('pointerdown', () => synth.unlock(), { capture: true });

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

  stage.frame(now / 1000);
  ui.frame();

  uiTimer += dt;
  if (uiTimer >= 0.1) {
    ui.update();
    uiTimer = 0;
  }
  synth.ambient(dt, SHAPE_IDS.filter((id) => game.state.revealed[id]).length);
  dev?.frame(dt);
  requestAnimationFrame(frame);
}

ui.update();
requestAnimationFrame(frame);
