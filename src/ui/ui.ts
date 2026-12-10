import { BUILDABLE, SHAPES, SHAPE_IDS, type ShapeId } from '../data/shapes';
import { THEOREMS, type TheoremId } from '../data/theorems';
import * as eco from '../core/economy';
import { fmt, fmtInt, fmtTime } from '../core/format';
import type { Game } from '../core/game';
import type { Synth } from '../audio/synth';
import { iconSvg } from '../render/geometry';
import { h, reveal, setText } from './dom';

type Tab = 'build' | 'theorems';

interface InvRow {
  row: HTMLElement;
  count: HTMLElement;
  rate: HTMLElement;
  sell: HTMLButtonElement;
}

interface BuildCard {
  card: HTMLElement;
  owned: HTMLElement;
  chips: { id: ShapeId; n: number; el: HTMLElement }[];
  energy: HTMLElement;
  time: HTMLElement;
  btn: HTMLButtonElement;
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
  private cards = new Map<ShapeId, BuildCard>();
  private pulse!: { card: HTMLElement; level: HTMLElement; rate: HTMLElement; btn: HTMLButtonElement };
  private theorems = new Map<TheoremId, { card: HTMLElement; btn: HTMLButtonElement }>();
  private provenList!: HTMLElement;
  private slotWrap!: HTMLElement;
  private slots: SlotRow[] = [];
  private tabBtns = {} as Record<Tab, HTMLButtonElement>;
  private tabPanes = {} as Record<Tab, HTMLElement>;
  private tab: Tab = 'build';

  constructor(
    private game: Game,
    synth: Synth,
  ) {
    this.buildTop();
    this.buildInventory();
    this.buildConstructor();
    this.buildTabs();
    game.events.on('reveal', (e) => e.message && this.toast(e.message));
    game.events.on('fail', (e) => this.toast(e.reason, 'warn'));
    game.events.on('theorem', (e) => this.toast(`Proven: ${THEOREMS.find((t) => t.id === e.id)!.name}`));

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
    const thPane = mk('theorems', 'Theorems');
    nav.hidden = true;
    this.tabBtns.theorems.hidden = true;

    // Build cards
    for (const id of BUILDABLE) {
      const def = SHAPES[id];
      const owned = h('span', { class: 'card-owned' });
      const chips = (Object.entries(def.recipe) as [ShapeId, number][]).map(([k, n]) => ({
        id: k,
        n,
        el: h('span', { class: 'chip' }, [iconSvg(k, 14), h('span', { text: `${n}` })]),
      }));
      const energy = h('span', { class: 'chip chip-energy' });
      const time = h('span', { class: 'chip chip-time' });
      const btn = h('button', { class: 'btn-build', text: 'Build' });
      btn.addEventListener('click', () => this.game.startBuild(id));
      const card = h('div', { class: `card card-${id}` }, [
        h('div', { class: 'card-head' }, [iconSvg(id, 28), h('span', { class: 'card-title', text: def.name }), owned]),
        h('p', { class: 'card-desc', text: def.description }),
        h('div', { class: 'card-stats', text: `+${fmt(def.production)} E/s each` }),
        h('div', { class: 'chips' }, [...chips.map((c) => c.el), energy, time]),
        btn,
      ]);
      card.hidden = true;
      buildPane.append(card);
      this.cards.set(id, { card, owned, chips, energy, time, btn });
    }

    // Pulse generator
    const level = h('span', { class: 'card-owned' });
    const rate = h('div', { class: 'card-stats' });
    const btn = h('button', { class: 'btn-build' });
    btn.addEventListener('click', () => this.game.buyPulse());
    const card = h('div', { class: 'card card-pulse' }, [
      h('div', { class: 'card-head' }, [iconSvg('dot', 28), h('span', { class: 'card-title', text: 'Pulse' }), level]),
      h('p', { class: 'card-desc', text: 'A steady rhythm that creates Dots on its own.' }),
      rate,
      btn,
    ]);
    card.hidden = true;
    buildPane.append(card);
    this.pulse = { card, level, rate, btn };

    // Theorems
    for (const t of THEOREMS) {
      const btn = h('button', { class: 'btn-build', text: `Prove · ◇${t.cost}` });
      btn.addEventListener('click', () => this.game.buyTheorem(t.id));
      const card = h('div', { class: 'card card-theorem' }, [
        h('div', { class: 'card-head' }, [h('span', { class: 'card-title', text: t.name })]),
        h('p', { class: 'card-flavor', text: t.flavor }),
        h('div', { class: 'card-stats', text: t.effect }),
        btn,
      ]);
      card.hidden = true;
      thPane.append(card);
      this.theorems.set(t.id, { card, btn });
    }
    this.provenList = h('div', { class: 'proven' });
    thPane.append(this.provenList);

    this.setTab('build');
  }

  private setTab(tab: Tab): void {
    this.tab = tab;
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

    // Inventory
    reveal(this.invTitle, !!rv.dot);
    for (const id of SHAPE_IDS) {
      const r = this.inv.get(id)!;
      reveal(r.row, !!rv[id] || s.shapes[id] >= 1);
      setText(r.count, fmtInt(s.shapes[id]));
      const prod = eco.shapeProduction(s, id);
      setText(r.rate, prod > 0 ? `+${fmt(prod)} E/s` : '');
      reveal(r.sell, !!rv.sell && SHAPES[id].sellValue > 0);
      r.sell.disabled = s.shapes[id] < 1;
    }

    // Constructor
    reveal($('constructor'), !!rv.line);
    this.syncSlotRows();
    const auto = eco.has(s, 'automaton');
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

    // Tabs
    reveal($('tabs'), !!rv.theorems);
    reveal(this.tabBtns.theorems, !!rv.theorems);

    // Build cards
    const hasFree = this.game.freeSlot() >= 0;
    for (const id of BUILDABLE) {
      const c = this.cards.get(id)!;
      reveal(c.card, !!rv[id]);
      if (c.card.hidden) continue;
      setText(c.owned, `×${fmtInt(s.shapes[id])}`);
      for (const ch of c.chips) ch.el.classList.toggle('short', s.shapes[ch.id] < ch.n);
      const cost = eco.energyCost(s, id);
      setText(c.energy, `${fmt(cost)} E`);
      c.energy.classList.toggle('short', s.energy < cost);
      setText(c.time, fmtTime(this.game.dev.instantBuild ? 0 : eco.buildTime(s, id)));
      const afford = eco.canAfford(s, id);
      c.btn.disabled = !afford || !hasFree;
      setText(c.btn, !hasFree ? 'Constructor busy' : 'Build');
      c.card.classList.toggle('ready', afford && hasFree);
    }

    // Pulse
    reveal(this.pulse.card, !!rv.pulse);
    if (!this.pulse.card.hidden) {
      const cost = eco.pulseCost(s);
      setText(this.pulse.level, `Lv ${s.pulseLevel}`);
      setText(this.pulse.rate, `${fmt(eco.pulseRate(s))} Dots/s → ${fmt(eco.pulseRate(s) + 0.5)} Dots/s`);
      setText(this.pulse.btn, `${s.pulseLevel ? 'Amplify' : 'Start'} · ${fmt(cost)} E`);
      this.pulse.btn.disabled = s.energy < cost;
    }

    // Theorems
    let affordable = false;
    let proven = 0;
    for (const t of THEOREMS) {
      const c = this.theorems.get(t.id)!;
      const isProven = eco.has(s, t.id);
      reveal(c.card, !!rv.theorems && !isProven && t.reveal(s));
      c.btn.disabled = s.insight < t.cost;
      if (!c.card.hidden && s.insight >= t.cost) affordable = true;
      if (isProven) proven++;
    }
    if (this.provenList.dataset.count !== String(proven)) {
      this.provenList.dataset.count = String(proven);
      this.provenList.replaceChildren(
        h('h3', { text: 'Proven' }),
        ...THEOREMS.filter((t) => eco.has(s, t.id)).map((t) =>
          h('div', { class: 'proven-item', title: t.effect, text: `✓ ${t.name}` }),
        ),
      );
    }
    this.tabBtns.theorems.classList.toggle('badge', affordable && this.tab !== 'theorems');

  }

  /** Every animation frame: only cheap, smooth things (progress bars). */
  frame(): void {
    const s = this.game.state;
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
    setTimeout(() => el.classList.add('out'), kind === 'warn' ? 1400 : 3800);
    setTimeout(() => el.remove(), kind === 'warn' ? 1900 : 4400);
  }
}
