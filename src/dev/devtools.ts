/**
 * Dev mode — test & balance tools.
 *
 * Enabled when:
 *   - running `npm run dev` (import.meta.env.DEV), or
 *   - URL has `?dev` (persisted to localStorage; `?dev=0` disables)
 *
 * Toggle panel with the ` (backtick) key or the DEV button.
 * Also exposes `window.vertex` in the console: { game, state, eco, skip(sec) }.
 */
import { SHAPE_IDS, SHAPES } from '../data/shapes';
import { SKILLS } from '../data/skills';
import * as eco from '../core/economy';
import { fmt, fmtTime } from '../core/format';
import type { Game } from '../core/game';
import { clearSave, exportSave, importSave, saveState } from '../core/save';
import { h, setText } from '../ui/dom';

const DEV_KEY = 'vertex.dev';

export function devEnabled(): boolean {
  const q = new URLSearchParams(location.search).get('dev');
  if (q !== null) {
    if (q === '0') localStorage.removeItem(DEV_KEY);
    else localStorage.setItem(DEV_KEY, '1');
  }
  return import.meta.env.DEV || localStorage.getItem(DEV_KEY) === '1';
}

export class DevTools {
  private panel = document.getElementById('dev-panel')!;
  private info!: HTMLElement;
  private speedBtns: HTMLButtonElement[] = [];
  private pauseBtn!: HTMLButtonElement;
  private fps = 0;
  private frames = 0;
  private fpsT = 0;

  constructor(private game: Game) {
    const btn = document.getElementById('btn-dev')!;
    btn.hidden = false;
    btn.addEventListener('click', () => this.toggle());
    window.addEventListener('keydown', (e) => {
      if (e.key === '`') this.toggle();
    });
    this.panel.hidden = localStorage.getItem('vertex.dev.open') !== '1';
    this.build();
    Object.assign(window, {
      vertex: { game, eco, get state() { return game.state; }, skip: (sec: number) => game.simulate(sec) },
    });
  }

  toggle(): void {
    this.panel.hidden = !this.panel.hidden;
    localStorage.setItem('vertex.dev.open', this.panel.hidden ? '0' : '1');
  }

  private build(): void {
    const g = this.game;
    const s = () => g.state;
    const btn = (label: string, fn: () => void, title?: string) => {
      const b = h('button', { text: label, title });
      b.addEventListener('click', fn);
      return b;
    };
    const section = (title: string, ...kids: Node[]) =>
      h('div', { class: 'dev-section' }, [h('div', { class: 'dev-title', text: title }), h('div', { class: 'dev-row' }, kids)]);

    // Time
    this.pauseBtn = btn('Pause', () => {
      g.dev.paused = !g.dev.paused;
    });
    const speeds = [1, 2, 5, 10, 50];
    this.speedBtns = speeds.map((v) =>
      btn(`${v}×`, () => {
        g.dev.speed = v;
      }),
    );
    const skips: [string, number][] = [['+10s', 10], ['+1m', 60], ['+10m', 600], ['+1h', 3600]];

    // Builds
    const instant = h('input', { attrs: { type: 'checkbox' } });
    instant.addEventListener('change', () => (g.dev.instantBuild = instant.checked));
    const instantLabel = h('label', { class: 'dev-check' }, [instant, ' instant builds']);

    // Shapes
    const shapeBtns = SHAPE_IDS.flatMap((id) => [
      btn(`+10 ${SHAPES[id].name}`, () => (s().shapes[id] += 10)),
    ]);

    this.info = h('pre', { class: 'dev-info' });

    this.panel.append(
      h('div', { class: 'dev-header' }, [h('strong', { text: 'DEV MODE' }), btn('×', () => this.toggle())]),
      section('Time', this.pauseBtn, ...this.speedBtns),
      section('Skip (simulated)', ...skips.map(([l, sec]) => btn(l, () => g.simulate(sec)))),
      section('Construct', instantLabel, btn('Finish builds', () => g.completeBuilds())),
      section(
        'Energy / Insight',
        btn('+100 E', () => (s().energy += 100)),
        btn('+10K E', () => (s().energy += 1e4)),
        btn('+1M E', () => (s().energy += 1e6)),
        btn('+10 ◇', () => (s().insight += 10)),
        btn('+100 ◇', () => (s().insight += 100)),
      ),
      section('Shapes', ...shapeBtns),
      section(
        'Unlock',
        btn('Reveal all', () => g.revealAll()),
        btn('Max Lattice', () => {
          // Max every finite node; give endless nodes 5 ranks.
          for (const n of SKILLS) s().skills[n.id] = n.maxRank || 5;
          s().skillRev++;
          g.revealAll();
          g.update(0);
        }),
        btn('Clear Lattice', () => {
          s().skills = {};
          s().skillRev++;
        }),
        btn('Pulse +1', () => s().pulseLevel++),
      ),
      section(
        'Save',
        btn('Save now', () => saveState(s())),
        btn('Copy export', () => {
          void navigator.clipboard.writeText(exportSave(s()));
        }),
        btn('Import…', () => {
          const code = prompt('Paste save code');
          if (!code) return;
          try {
            saveState(importSave(code));
            location.reload();
          } catch {
            alert('Invalid save code');
          }
        }),
        btn('Log state', () => console.log(structuredClone(s()))),
        btn('RESET', () => {
          if (!confirm('Wipe save and restart?')) return;
          (window as unknown as { __vertexNoSave: boolean }).__vertexNoSave = true;
          clearSave();
          location.reload();
        }),
      ),
      this.info,
    );
  }

  /** Called every frame. */
  frame(dt: number): void {
    this.frames++;
    this.fpsT += dt;
    if (this.fpsT >= 0.5) {
      this.fps = Math.round(this.frames / this.fpsT);
      this.frames = 0;
      this.fpsT = 0;
    }
    if (this.panel.hidden) return;
    const g = this.game;
    const st = g.state;
    setText(this.pauseBtn, g.dev.paused ? 'Resume' : 'Pause');
    this.pauseBtn.classList.toggle('on', g.dev.paused);
    this.speedBtns.forEach((b, i) => b.classList.toggle('on', [1, 2, 5, 10, 50][i] === g.dev.speed));
    setText(
      this.info,
      [
        `fps        ${this.fps}`,
        `play time  ${fmtTime(st.stats.playTime)}`,
        `E/s        ${fmt(eco.energyPerSecond(st))}`,
        `dots/s     ${fmt(eco.pulseRate(st))}`,
        `clicks     ${st.stats.clicks}   taps ${st.stats.taps}`,
        `built      ${SHAPE_IDS.map((id) => `${id[0]}:${fmt(st.stats.built[id])}`).join(' ')}`,
        `insight    earned ${fmt(st.stats.insightEarned)}`,
        `lattice    ${Object.keys(st.skills).length}/${SKILLS.length} nodes, ${st.stats.skillsBought} ranks`,
        `◇/min      ${fmt(eco.insightRate(st) * 60)}`,
      ].join('\n'),
    );
  }
}
