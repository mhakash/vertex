import { BUILDABLE, GROUP_NAMES, SHAPES, SHAPE_IDS, type ShapeGroup, type ShapeId } from '../data/shapes';
import { DISCOVERED_BY, SKILL_MAP, discoveryOf } from '../data/skills';
import * as sk from '../core/skills';
import { Lattice } from './lattice';
import * as eco from '../core/economy';
import { fmt, fmtInt, fmtTime } from '../core/format';
import type { Game } from '../core/game';
import type { Synth } from '../audio/synth';
import { iconSvg, svg } from '../render/geometry';
import { glyph, h, reveal, setText } from './dom';

type Tab = 'build';

interface InvRow {
  row: HTMLElement;
  count: HTMLElement;
  rate: HTMLElement;
  sell: HTMLButtonElement;
}

/** The Lattice mark: eight spokes around a hub, drawn (a ✳ character renders as emoji on iOS). */
function latticeIcon(): SVGSVGElement {
  const s = svg('svg', { width: 14, height: 14, viewBox: '-8 -8 16 16', class: 'lattice-icon' });
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4;
    const [x, y] = [Math.cos(a) * 6.5, Math.sin(a) * 6.5];
    svg('line', { x1: -x, y1: -y, x2: x, y2: y }, s);
  }
  svg('circle', { r: 2 }, s);
  return s;
}

/** A compact, fully clickable menu row. */
interface Row {
  row: HTMLButtonElement;
  meta: HTMLElement;
  sub: HTMLElement;
  cost: HTMLElement;
  costSub: HTMLElement;
}

interface ShapeRow extends Row {
  chips: { id: ShapeId; n: number; el: HTMLElement }[];
}

function makeRow(o: { cls: string; icon: Node; title: string; tooltip: string; onClick: () => void }): Row {
  const meta = h('span', { class: 'row-meta' });
  const sub = h('span', { class: 'row-sub' });
  const cost = h('span', { class: 'row-cost' });
  const costSub = h('span', { class: 'row-cost-sub' });
  const row = h('button', { class: `row ${o.cls}`, title: o.tooltip }, [
    h('span', { class: 'row-icon' }, [o.icon]),
    h('span', { class: 'row-main' }, [h('span', { class: 'row-title' }, [h('span', { text: o.title }), meta]), sub]),
    h('span', { class: 'row-side' }, [cost, costSub]),
  ]);
  row.hidden = true;
  row.addEventListener('click', o.onClick);
  return { row, meta, sub, cost, costSub };
}

/** ready = can do it now; busy = blocked only by a full constructor. */
function setRowState(row: HTMLElement, ready: boolean, busy: boolean): void {
  row.classList.toggle('ready', ready);
  row.classList.toggle('busy', busy);
  row.setAttribute('aria-disabled', String(!ready));
}

interface SlotRow {
  row: HTMLElement;
  label: HTMLElement;
  bar: HTMLElement;
  repeat: HTMLButtonElement;
  cancel: HTMLButtonElement;
}

const $ = (id: string) => document.getElementById(id)!;

export class UI {
  private energyVal!: HTMLElement;
  private energyRate!: HTMLElement;
  private energyBox!: HTMLElement;
  private insightBox!: HTMLElement;
  private insightVal!: HTMLElement;
  private inv = new Map<ShapeId, InvRow>();
  private invTitle!: HTMLElement;
  private cards = new Map<ShapeId, ShapeRow>();
  /** "?" rows for shapes that are sensed but not yet discovered. */
  private mysteries = new Map<ShapeId, HTMLButtonElement>();
  private pulse!: Row;
  readonly lattice: Lattice;
  private latticeBtn!: HTMLButtonElement;
  /** Research progress on the Lattice button, so it's visible while the Lattice is closed. */
  private latticeTimer!: HTMLElement;
  private latticeBar!: HTMLElement;
  private tempo!: Row;
  private groupHeads = new Map<ShapeGroup, { head: HTMLElement; ids: ShapeId[] }>();
  private genHead!: HTMLElement;
  private slotWrap!: HTMLElement;
  private slots: SlotRow[] = [];
  private tabBtns = {} as Record<Tab, HTMLButtonElement>;
  private tabPanes = {} as Record<Tab, HTMLElement>;
  private sheetTabs!: HTMLElement;

  constructor(
    private game: Game,
    synth: Synth,
  ) {
    this.lattice = new Lattice(game);
    this.buildTop();
    this.buildInventory();
    this.buildConstructor();
    this.buildTabs();
    this.buildSheetTabs();
    game.events.on('reveal', (e) => e.message && this.toast(e.message));
    game.events.on('fail', (e) => this.toast(e.reason, 'warn'));
    game.events.on('skill', (e) => {
      const n = SKILL_MAP[e.id];
      // Only announce new nodes; further ranks are shown by the node's burst animation.
      const shape = discoveryOf(n);
      if (shape) this.toast(`Discovered: ${SHAPES[shape].name}`);
      else if (e.rank === 1) this.toast(`Proven: ${n.name}`);
    });

    const mute = $('btn-mute');
    const syncMute = () => mute.classList.toggle('off', game.state.settings.muted);
    mute.addEventListener('click', () => {
      game.state.settings.muted = !game.state.settings.muted;
      synth.setMuted(game.state.settings.muted);
      syncMute();
    });
    syncMute();

    const amb = $('btn-ambient');
    const syncAmb = () => amb.classList.toggle('off', !game.state.settings.ambient);
    amb.addEventListener('click', () => {
      game.state.settings.ambient = !game.state.settings.ambient;
      synth.ambientOn = game.state.settings.ambient;
      syncAmb();
    });
    syncAmb();

    const power = $('btn-power');
    const syncPower = () => power.classList.toggle('off', !game.state.settings.powerSaver);
    power.addEventListener('click', () => {
      game.state.settings.powerSaver = !game.state.settings.powerSaver;
      game.state.settings.powerSaverChosen = true;
      syncPower();
    });
    syncPower();
  }

  // ───────────────────────── construction ─────────────────────────

  private buildTop(): void {
    const res = $('resources');
    this.energyVal = h('span', { class: 'res-val' });
    this.energyRate = h('span', { class: 'res-rate' });
    this.energyBox = h('div', { class: 'res res-energy' }, [h('span', { class: 'res-label', text: 'Energy' }), this.energyVal, this.energyRate]);
    this.insightVal = h('span', { class: 'res-val' });
    this.insightBox = h('div', { class: 'res res-insight' }, [h('span', { class: 'res-label', text: 'Insight ◇' }), this.insightVal]);
    this.energyBox.hidden = true;
    this.insightBox.hidden = true;
    res.append(this.energyBox, this.insightBox);
    this.latticeTimer = h('span', { class: 'lattice-btn-timer' });
    this.latticeBar = h('span', { class: 'lattice-btn-bar' });
    this.latticeBtn = h('button', { class: 'lattice-btn', title: 'Open the Lattice (L)' }, [
      h('span', { class: 'lattice-btn-icon' }, [latticeIcon()]),
      h('span', { text: 'Lattice' }),
      this.latticeTimer,
      this.latticeBar,
    ]);
    this.latticeBtn.hidden = true;
    this.latticeBtn.addEventListener('click', () => this.lattice.toggle());
    // Its own spot beside the top-right buttons, not after the resources: the Energy and
    // Insight numbers change width all the time and would keep pushing it around.
    $('topbar').insertBefore(this.latticeBtn, document.querySelector('#topbar .top-actions'));
  }

  private buildInventory(): void {
    const root = $('inventory');
    this.invTitle = h('h2', { text: 'Forms' });
    this.invTitle.hidden = true;
    root.append(this.invTitle);
    for (const id of SHAPE_IDS) {
      const def = SHAPES[id];
      const count = h('span', { class: 'inv-count' });
      const rate = h('span', { class: 'inv-rate' });
      const sell = h('button', {
        class: 'btn-sell',
        title: `Dissolve 1 ${def.name} into ${def.sellValue} Insight\nShift: ×10   Alt: all`,
        text: `◇${def.sellValue}`,
      });
      sell.hidden = true;
      sell.addEventListener('click', (e) => {
        const n = e.altKey ? Infinity : e.shiftKey ? 10 : 1;
        this.game.sell(id, n);
      });
      const row = h('div', { class: `inv-row inv-${id}` }, [
        iconSvg(id),
        h('div', { class: 'inv-main' }, [h('span', { class: 'inv-name', text: def.plural }), rate]),
        count,
        sell,
      ]);
      row.hidden = true;
      root.append(row);
      this.inv.set(id, { row, count, rate, sell });
    }
  }

  private buildConstructor(): void {
    const root = $('constructor');
    root.hidden = true;
    root.append(h('h2', { text: 'Constructor' }));
    this.slotWrap = h('div', { class: 'slots' });
    root.append(this.slotWrap);
  }

  private syncSlotRows(): void {
    const s = this.game.state;
    while (this.slots.length < s.slots.length) {
      const i = this.slots.length;
      const label = h('span', { class: 'slot-label' });
      const bar = h('div', { class: 'slot-bar-fill' });
      const repeat = h('button', { class: 'icon-btn slot-repeat', text: '⟲', title: 'Repeat this build automatically' });
      const cancel = h('button', { class: 'icon-btn slot-cancel', text: '✕', title: 'Cancel (full refund)' });
      repeat.addEventListener('click', () => this.game.toggleRepeat(i));
      cancel.addEventListener('click', () => this.game.cancelBuild(i));
      const row = h('div', { class: 'slot' }, [
        h('div', { class: 'slot-head' }, [label, h('div', { class: 'slot-actions' }, [repeat, cancel])]),
        h('div', { class: 'slot-bar' }, [bar]),
      ]);
      this.slotWrap.append(row);
      this.slots.push({ row, label, bar, repeat, cancel });
    }
  }

  private buildTabs(): void {
    const nav = $('tabs');
    const content = $('tab-content');
    const mk = (tab: Tab, label: string) => {
      const b = h('button', { class: 'tab', text: label });
      b.addEventListener('click', () => this.setTab(tab));
      nav.append(b);
      this.tabBtns[tab] = b;
      const pane = h('div', { class: `pane pane-${tab}` });
      content.append(pane);
      this.tabPanes[tab] = pane;
      return pane;
    };
    const buildPane = mk('build', 'Build');
    nav.hidden = true;

    // Generators (top: always relevant)
    this.genHead = h('h3', { class: 'pane-head', text: 'Generators' });
    buildPane.append(this.genHead);
    this.pulse = makeRow({
      cls: 'row-pulse',
      icon: iconSvg('dot', 26),
      title: 'Pulse',
      tooltip: 'A steady rhythm that creates Dots on its own.',
      onClick: () => this.game.buyPulse(),
    });
    this.tempo = makeRow({
      cls: 'row-tempo',
      icon: h('span', { class: 'row-glyph row-glyph-tempo', text: '♩' }),
      title: 'Tempo',
      tooltip: 'Quickens every build slot.',
      onClick: () => this.game.buyTempo(),
    });
    buildPane.append(this.pulse.row, this.tempo.row);

    // Shape rows, grouped
    for (const id of BUILDABLE) {
      const def = SHAPES[id];
      if (!this.groupHeads.has(def.group)) {
        const head = h('h3', { class: 'pane-head', text: GROUP_NAMES[def.group] });
        head.hidden = true;
        buildPane.append(head);
        this.groupHeads.set(def.group, { head, ids: [] });
      }
      this.groupHeads.get(def.group)!.ids.push(id);
      const r = makeRow({
        cls: `row-shape row-${id}`,
        icon: iconSvg(id, 26),
        title: def.name,
        tooltip: `${def.description}\n+${fmt(def.production)} Energy/s each`,
        onClick: () => this.game.startBuild(id),
      });
      const chips = (Object.entries(def.recipe) as [ShapeId, number][]).map(([k, n]) => ({
        id: k,
        n,
        el: h('span', { class: 'chip', title: `${n} ${SHAPES[k].plural}` }, [iconSvg(k, 12), h('span', { text: `${n}` })]),
      }));
      r.sub.append(...chips.map((c) => c.el), h('span', { class: 'row-yield', text: `+${fmt(def.production)}/s` }));
      buildPane.append(r.row);
      this.cards.set(id, { ...r, chips });

      const node = DISCOVERED_BY[id];
      if (node) {
        const m = makeRow({
          cls: 'row-shape row-mystery',
          icon: h('span', { class: 'row-glyph row-glyph-mystery', text: '?' }),
          title: 'Unknown form',
          tooltip: 'Something new is taking shape. Prove it in the Lattice to learn what it is.',
          onClick: () => this.lattice.focus(node),
        });
        setText(m.sub, `Discover it in the Lattice ${glyph('✳')}`);
        buildPane.append(m.row);
        this.mysteries.set(id, m.row);
      }
    }

    this.setTab('build');
  }

  /** Small screens: Build and Forms share the menu sheet as two tabs (CSS shows one at a time). */
  private buildSheetTabs(): void {
    const panels = $('panels');
    this.sheetTabs = $('sheet-tabs');
    const btns: HTMLButtonElement[] = [];
    const mk = (label: string, forms: boolean) => {
      const b = h('button', { class: 'tab', text: label });
      b.addEventListener('click', () => {
        panels.classList.toggle('show-forms', forms);
        for (const x of btns) x.classList.toggle('active', x === b);
        panels.scrollTop = 0;
      });
      btns.push(b);
      this.sheetTabs.append(b);
    };
    mk('Build', false);
    mk('Forms', true);
    btns[0].classList.add('active');
  }

  private setTab(tab: Tab): void {
    for (const t of Object.keys(this.tabBtns) as Tab[]) {
      this.tabBtns[t].classList.toggle('active', t === tab);
      this.tabPanes[t].hidden = t !== tab;
    }
  }

  // ───────────────────────── per-frame update ─────────────────────────

  update(): void {
    const s = this.game.state;
    const rv = s.revealed;

    // Resources
    reveal(this.energyBox, !!rv.energy);
    setText(this.energyVal, fmt(s.energy));
    setText(this.energyRate, `+${fmt(eco.energyPerSecond(s))}/s`);
    reveal(this.insightBox, !!rv.sell);
    setText(this.insightVal, fmt(s.insight));

    // Lattice
    reveal(this.latticeBtn, !!rv.lattice);
    this.latticeBtn.classList.toggle('badge', !this.lattice.isOpen && sk.anySkillAffordable(s));
    this.latticeBtn.classList.toggle('active', this.lattice.isOpen);
    this.lattice.update();

    // The Lattice covers the panels: updating them would only repaint what nobody sees
    // (noticeable on low-end iPads). They catch up within 0.1 s of closing it.
    if (this.lattice.isOpen) return;

    // Inventory
    reveal(this.invTitle, !!rv.dot);
    for (const id of SHAPE_IDS) {
      const r = this.inv.get(id)!;
      reveal(r.row, (!!rv[id] && sk.isKnown(s, id)) || s.shapes[id] >= 1);
      setText(r.count, fmtInt(s.shapes[id]));
      const prod = eco.shapeProduction(s, id);
      setText(r.rate, prod > 0 ? `+${fmt(prod)} E/s` : '');
      reveal(r.sell, !!rv.sell && SHAPES[id].sellValue > 0);
      setText(r.sell, `◇${fmt(eco.sellValue(s, id))}`);
      r.sell.disabled = s.shapes[id] < 1;
    }

    // Constructor
    reveal($('constructor'), !!rv.line);
    // Tabs only once there's something on both sides.
    const tabs = !!rv.dot && !!rv.line;
    if (tabs === this.sheetTabs.hidden) {
      reveal(this.sheetTabs, tabs);
      $('panels').classList.toggle('tabbed', tabs);
    }
    this.syncSlotRows();
    const auto = eco.canRepeat(s);
    s.slots.forEach((slot, i) => {
      const r = this.slots[i];
      const job = slot.job;
      if (job) {
        const left = Math.max(0, job.duration - job.elapsed);
        setText(r.label, `${SHAPES[job.shape].name} · ${fmtTime(left)}`);
        r.bar.style.background = SHAPES[job.shape].color;
      } else {
        setText(r.label, slot.repeat && slot.last ? `Waiting for ${SHAPES[slot.last].name}…` : 'Idle');
      }
      r.row.classList.toggle('busy', !!job);
      r.repeat.hidden = !auto;
      r.repeat.classList.toggle('on', slot.repeat);
      r.cancel.hidden = !job;
    });

    // Shape rows
    const hasFree = this.game.freeSlot() >= 0;
    for (const { head, ids } of this.groupHeads.values()) reveal(head, ids.some((id) => rv[id] && sk.isKnown(s, id)));
    for (const id of BUILDABLE) {
      const c = this.cards.get(id)!;
      const known = sk.isKnown(s, id);
      const mystery = this.mysteries.get(id);
      if (mystery) reveal(mystery, !!rv[id] && !known);
      reveal(c.row, !!rv[id] && known);
      if (c.row.hidden) continue;
      setText(c.meta, `×${fmtInt(s.shapes[id])}`);
      for (const ch of c.chips) ch.el.classList.toggle('short', s.shapes[ch.id] < ch.n);
      const cost = eco.energyCost(s, id);
      setText(c.cost, `${fmt(cost)} E`);
      c.cost.classList.toggle('short', s.energy < cost);
      setText(c.costSub, fmtTime(this.game.dev.instantBuild ? 0 : eco.buildTime(s, id)));
      const afford = eco.canAfford(s, id);
      setRowState(c.row, afford && hasFree, !hasFree);
    }

    // Pulse
    reveal(this.genHead, !!rv.pulse);
    reveal(this.pulse.row, !!rv.pulse);
    if (!this.pulse.row.hidden) {
      const cost = eco.pulseCost(s);
      const rate = eco.pulseRate(s);
      setText(this.pulse.meta, `Lv ${s.pulseLevel}`);
      setText(this.pulse.sub, `${fmt(rate)} → ${fmt(eco.pulseRate(s, s.pulseLevel + 1))} Dots/s`);
      setText(this.pulse.cost, `${fmt(cost)} E`);
      this.pulse.cost.classList.toggle('short', s.energy < cost);
      setText(this.pulse.costSub, s.pulseLevel ? 'amplify' : 'start');
      setRowState(this.pulse.row, s.energy >= cost, false);
    }

    // Tempo
    reveal(this.tempo.row, !!rv.tempo);
    if (!this.tempo.row.hidden) {
      const cost = eco.tempoCost(s);
      setText(this.tempo.meta, `Lv ${s.tempoLevel}`);
      setText(this.tempo.sub, `Build speed ×${eco.tempoSpeed(s).toFixed(2)} → ×${eco.tempoSpeed(s, s.tempoLevel + 1).toFixed(2)}`);
      setText(this.tempo.cost, `${fmt(cost)} E`);
      this.tempo.cost.classList.toggle('short', s.energy < cost);
      setText(this.tempo.costSub, 'quicken');
      setRowState(this.tempo.row, s.energy >= cost, false);
    }

  }

  /** Every animation frame: only cheap, smooth things (progress bars). */
  frame(): void {
    const s = this.game.state;
    const r = s.research;
    this.latticeBtn.classList.toggle('proving', !!r);
    if (r) {
      this.latticeBar.style.transform = `scaleX(${this.game.researchProgress(r).toFixed(4)})`;
      setText(this.latticeTimer, fmtTime(Math.max(0, r.duration - r.elapsed)));
      this.latticeBtn.title = `Proving ${SKILL_MAP[r.node].name} — open the Lattice (L)`;
    }
    if (this.lattice.isOpen) return; // slot bars are under the overlay
    s.slots.forEach((slot, i) => {
      const r = this.slots[i];
      if (!r) return;
      const p = slot.job ? this.game.jobProgress(slot.job) : 0;
      r.bar.style.transform = `scaleX(${p.toFixed(4)})`;
    });
  }

  toast(msg: string, kind: 'info' | 'warn' = 'info'): void {
    const root = $('toasts');
    if (kind === 'warn' && root.lastElementChild?.textContent === msg) return;
    const el = h('div', { class: `toast toast-${kind}`, text: msg });
    root.append(el);
    // Keep at most 4 on screen.
    while (root.childElementCount > 4) root.firstElementChild!.remove();
    setTimeout(() => el.classList.add('out'), kind === 'warn' ? 1400 : 3800);
    setTimeout(() => el.remove(), kind === 'warn' ? 1900 : 4400);
  }
}
