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
import { QUEST_NODE } from '../ui/quests';
import { SHAPE_IDS, SHAPES } from '../data/shapes';
import { SKILLS } from '../data/skills';
import * as eco from '../core/economy';
import { fmt, fmtTime } from '../core/format';
import type { Game } from '../core/game';
import { clearSave, exportSave, importSave, saveState } from '../core/save';
import { h, setText } from '../ui/dom';
import { perf } from '../perf';

const DEV_KEY = 'vertex.dev';
const RECT_KEY = 'vertex.dev.rect';
const MIN_W = 220;
const MIN_H = 120;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  min: boolean;
}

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

  constructor(private game: Game) {
    const btn = document.getElementById('btn-dev')!;
    btn.hidden = false;
    btn.addEventListener('click', () => this.toggle());
    window.addEventListener('keydown', (e) => {
      if (e.key === '`') this.toggle();
    });
    this.panel.hidden = localStorage.getItem('vertex.dev.open') !== '1';
    this.build();
    this.applyRect();
    window.addEventListener('resize', () => this.applyRect());
    Object.assign(window, {
      vertex: { game, eco, get state() { return game.state; }, skip: (sec: number) => game.simulate(sec) },
    });
  }

  toggle(): void {
    this.panel.hidden = !this.panel.hidden;
    localStorage.setItem('vertex.dev.open', this.panel.hidden ? '0' : '1');
    if (!this.panel.hidden) this.applyRect();
  }

  // ───────────── floating window: drag, resize, minimize ─────────────
  //
  // Pointer events (not CSS `resize`) so it works with touch on iPad/phones.

  private rect: Rect = this.loadRect();

  private loadRect(): Rect {
    const def: Rect = { x: 12, y: window.innerHeight - 12 - Math.min(520, window.innerHeight * 0.7), w: 330, h: Math.min(520, window.innerHeight * 0.7), min: false };
    try {
      return { ...def, ...JSON.parse(localStorage.getItem(RECT_KEY) ?? '{}') };
    } catch {
      return def;
    }
  }

  /** Clamp into the viewport (it may have rotated or shrunk) and apply. */
  private applyRect(): void {
    const r = this.rect;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    r.w = Math.max(MIN_W, Math.min(r.w, vw - 8));
    r.h = Math.max(MIN_H, Math.min(r.h, vh - 8));
    // Keep it fully on screen (after rotation too), with the header always reachable.
    r.x = Math.max(0, Math.min(r.x, vw - r.w));
    r.y = Math.max(0, Math.min(r.y, vh - (r.min ? 40 : r.h)));
    const st = this.panel.style;
    st.left = `${r.x}px`;
    st.top = `${r.y}px`;
    st.width = `${r.w}px`;
    st.height = r.min ? '' : `${r.h}px`;
    this.panel.classList.toggle('min', r.min);
  }

  private saveRect(): void {
    localStorage.setItem(RECT_KEY, JSON.stringify(this.rect));
  }

  /** Track one pointer from `el` and report the movement since pointerdown. */
  private dragHandle(el: HTMLElement, onMove: (dx: number, dy: number, start: Rect) => void): void {
    el.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const sx = e.clientX;
      const sy = e.clientY;
      const start = { ...this.rect };
      const move = (ev: PointerEvent) => {
        onMove(ev.clientX - sx, ev.clientY - sy, start);
        this.applyRect();
      };
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
        this.saveRect();
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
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

    // Lattice diagnostics: switch parts of the tree off to find what costs frames on a device
    // (Safari's paint cost can't be measured from JS). Each adds a `diag-*` class on #lattice.
    const diags: [string, string, string][] = [
      ['guides', 'Rings', 'dashed ring guides and branch names'],
      ['edges', 'Edges', 'lines between nodes'],
      ['text', 'Text', 'node labels, glyphs, levels'],
      ['pips', 'Pips', 'rank dots around nodes'],
      ['anim', 'Anims', 'all CSS animations and transitions'],
      ['card', 'Card fx', "the card's shadow and see-through background"],
      ['bg', 'Backdrop', "the overlay's radial gradient"],
      ['layer', 'GPU layer', 'the tree as its own GPU layer (off = old behaviour)'],
    ];
    const diagBtns = diags.map(([key, label, what]) => {
      const b = btn(label, () => {
        const on = b.classList.toggle('on');
        document.getElementById('lattice')?.classList.toggle(`diag-no-${key}`, !on);
      }, `Show/hide ${what}`);
      b.classList.add('on');
      return b;
    });

    this.info = h('pre', { class: 'dev-info' });

    const minBtn = btn('–', () => {
      this.rect.min = !this.rect.min;
      this.applyRect();
      this.saveRect();
    }, 'Minimize / restore');
    const header = h('div', { class: 'dev-header', title: 'Drag to move' }, [
      h('strong', { text: 'DEV MODE' }),
      h('span', { class: 'dev-header-btns' }, [minBtn, btn('×', () => this.toggle(), 'Close (`)')]),
    ]);
    this.dragHandle(header, (dx, dy, s0) => {
      this.rect.x = s0.x + dx;
      this.rect.y = s0.y + dy;
    });
    const grip = h('div', { class: 'dev-grip', title: 'Drag to resize' });
    this.dragHandle(grip, (dx, dy, s0) => {
      this.rect.w = s0.w + dx;
      this.rect.h = s0.h + dy;
    });

    const body = h('div', { class: 'dev-body' });
    this.panel.append(header, body, grip);
    body.append(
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
      section('Lattice parts (off = hidden, to find what costs fps)', ...diagBtns),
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
        'Quests',
        btn('Open board', () => {
          s().revealed.quests = true;
          if (QUEST_NODE) s().skills[QUEST_NODE] = 1;
          s().skillRev++;
          g.fillBoard();
        }),
        btn('Solve board', () => g.solveQuests()),
        btn('Clear quests', () => {
          s().quests = { active: {}, done: {} };
          s().skillRev++;
          g.fillBoard();
        }),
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
  frame(): void {
    if (this.panel.hidden) return;
    const g = this.game;
    const st = g.state;
    setText(this.pauseBtn, g.dev.paused ? 'Resume' : 'Pause');
    this.pauseBtn.classList.toggle('on', g.dev.paused);
    this.speedBtns.forEach((b, i) => b.classList.toggle('on', [1, 2, 5, 10, 50][i] === g.dev.speed));
    setText(
      this.info,
      [
        `fps        ${perf.fps.toFixed(0)}   js ${perf.workAvg.toFixed(2)}ms avg, ${perf.workMax.toFixed(1)}ms max\n           worst frame gap ${perf.gapMax.toFixed(0)}ms (last 1s), ${perf.gapPeak.toFixed(0)}ms (last 5s)${g.state.settings.powerSaver ? '   (power saver)' : ''}`,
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
