import { BUILDABLE, GROUP_NAMES, SHAPES, SHAPE_IDS, type ShapeGroup, type ShapeId } from '../data/shapes';
import { DISCOVERED_BY, SKILL_MAP } from '../data/skills';
import { REVEALS } from '../data/reveals';
import * as sk from '../core/skills';
import { Lattice } from './lattice';
import * as eco from '../core/economy';
import { fmt, fmtInt, fmtShort, fmtTime } from '../core/format';
import type { Game } from '../core/game';
import type { Synth } from '../audio/synth';
import { iconSvg, svg } from '../render/geometry';
import { glyph, h, reveal, setText } from './dom';
import { QuestBoard } from './quests';
import { EventLog } from './log';

type Tab = 'build' | 'quests' | 'log';

interface InvRow {
  row: HTMLElement;
  count: HTMLElement;
  sell: HTMLButtonElement;
}

/** The Forms pop-up (one, shared): opened by tapping a row, floats beside it like the Lattice card. */
interface InvCard {
  root: HTMLElement;
  icon: HTMLElement;
  name: HTMLElement;
  meta: HTMLElement;
  flavor: HTMLElement;
  each: HTMLElement;
  total: HTMLElement;
  sellInfo: HTMLElement;
  sellBtns: HTMLElement;
  sellAll: HTMLButtonElement[];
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

/** A constructor slot as a small chip (icon, time, bar); ⟲ and ✕ live in its tap menu. */
interface SlotRow {
  row: HTMLButtonElement;
  icon: HTMLElement;
  label: HTMLElement;
  time: HTMLElement;
  bar: HTMLElement;
  /** Shape whose icon is shown (null = empty). */
  shape: ShapeId | null;
}

interface SlotMenu {
  root: HTMLElement;
  title: HTMLElement;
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
  private openInv: ShapeId | null = null;
  private invCard!: InvCard;
  private cards = new Map<ShapeId, ShapeRow>();
  /** "?" rows for shapes that are sensed but not yet discovered. */
  private mysteries = new Map<ShapeId, { row: HTMLButtonElement; sub: HTMLElement; node: string }>();
  /** "Something is near" rows: what to build (lifetime) before the next form is sensed. */
  private nearHints = new Map<ShapeId, { row: HTMLButtonElement; need: { id: ShapeId; n: number; el: HTMLElement; text: HTMLElement }[] }>();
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
  private slotMenu!: SlotMenu;
  private menuSlot = -1;
  private tabBtns = {} as Record<Tab, HTMLButtonElement>;
  private tabPanes = {} as Record<Tab, HTMLElement>;
  private sheetTabs!: HTMLElement;
  private sheetBtns: HTMLButtonElement[] = [];
  private tab: Tab = 'build';
  private quests!: QuestBoard;
  private eventLog!: EventLog;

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
    // Announcements go through the event log (core/log.ts), so the Log tab keeps every toast.
    game.events.on('log', (e) => this.toast(e.text));
    game.events.on('fail', (e) => this.toast(e.reason, 'warn'));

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
      const sell = h('button', {
        class: 'btn-sell',
        title: `Dissolve 1 ${def.name} into ${def.sellValue} Insight\nShift: ×10   Alt: all`,
        text: `◇${def.sellValue}`,
      });
      sell.hidden = true;
      sell.addEventListener('click', (e) => {
        e.stopPropagation(); // selling isn't a tap on the row (which opens its card)
        const n = e.altKey ? Infinity : e.shiftKey ? 10 : 1;
        this.game.sell(id, n);
      });

      const row = h('div', { class: `inv-row inv-${id}`, attrs: { role: 'button', tabindex: '0' } }, [
        iconSvg(id),
        h('span', { class: 'inv-name', text: def.plural }),
        count,
        sell,
      ]);
      row.style.setProperty('--c', def.color);
      const toggle = () => this.toggleInv(id);
      row.addEventListener('click', toggle);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      });
      row.hidden = true;
      root.append(row);
      this.inv.set(id, { row, count, sell });
    }
    this.buildInvCard();
    // Re-anchor while the list scrolls under it.
    root.addEventListener('scroll', () => this.placeInvCard(), { passive: true });
    $('panels').addEventListener('scroll', () => this.placeInvCard(), { passive: true });
    window.addEventListener('resize', () => this.placeInvCard());
  }

  private buildInvCard(): void {
    const icon = h('div', { class: 'ld-icon' });
    const name = h('div', { class: 'ld-name' });
    const meta = h('div', { class: 'ld-meta' });
    const flavor = h('div', { class: 'ld-flavor' });
    const each = h('div', { class: 'ld-effect' });
    const total = h('div', { class: 'ld-effect inv-total' });
    const sellInfo = h('div', { class: 'ld-effect' });
    const sellAll = ([1, 10, Infinity] as const).map((n) => {
      const b = h('button', { class: 'inv-btn', text: n === 1 ? 'Dissolve 1' : n === 10 ? '×10' : 'All' });
      b.addEventListener('click', () => this.openInv && this.game.sell(this.openInv, n));
      return b;
    });
    const sellBtns = h('div', { class: 'inv-detail-btns' }, sellAll);
    const close = h('button', { class: 'inv-card-close', text: '✕', title: 'Close' });
    close.addEventListener('click', () => this.closeInv());
    // Closed with a class (visibility), never display:none: the card keeps its layer (see pitfalls).
    const root = h('div', { class: 'inv-card closed' }, [
      h('div', { class: 'ld-head' }, [icon, h('div', { class: 'inv-card-title' }, [name, meta]), close]),
      flavor,
      h('div', { class: 'ld-section', text: 'Output' }),
      each,
      total,
      sellInfo,
      sellBtns,
    ]);
    $('app').append(root);
    this.invCard = { root, icon, name, meta, flavor, each, total, sellInfo, sellBtns, sellAll };

    // A tap anywhere else (not on the card or a Forms row) closes it; so does Escape.
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.openInv) return;
        const t = e.target as Element;
        if (!t.closest('.inv-card, .inv-row')) this.closeInv();
      },
      { capture: true },
    );
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.openInv) this.closeInv();
    });
  }

  /** One card at a time; tapping the open row again closes it. */
  private toggleInv(id: ShapeId): void {
    if (this.openInv === id) return this.closeInv();
    if (this.openInv) this.inv.get(this.openInv)!.row.classList.remove('open');
    this.openInv = id;
    this.inv.get(id)!.row.classList.add('open');
    const c = this.invCard;
    const def = SHAPES[id];
    c.root.style.setProperty('--c', def.color);
    c.icon.replaceChildren(iconSvg(id, 30));
    setText(c.name, def.name);
    setText(c.flavor, def.description);
    this.updateInvCard();
    c.root.classList.remove('closed', 'pop');
    void c.root.offsetWidth; // restart the pop animation
    c.root.classList.add('pop');
    this.placeInvCard();
  }

  private closeInv(): void {
    if (!this.openInv) return;
    this.inv.get(this.openInv)!.row.classList.remove('open');
    this.openInv = null;
    this.invCard.root.classList.add('closed');
  }

  private updateInvCard(): void {
    const id = this.openInv;
    if (!id) return;
    const s = this.game.state;
    const c = this.invCard;
    const n = s.shapes[id];
    const each = eco.shapeProduction(s, id);
    const prod = SHAPES[id].production > 0;
    setText(c.meta, `${fmtInt(n)} owned`);
    setText(c.each, prod ? `+${fmt(each)} Energy/s each` : 'Produces no Energy itself');
    setText(c.total, prod && n >= 1 ? `+${fmt(each * Math.floor(n))} Energy/s in total` : '');
    const canSell = !!s.revealed.sell && SHAPES[id].sellValue > 0;
    setText(c.sellInfo, canSell ? `Dissolves into ◇${fmt(eco.sellValue(s, id))} Insight each` : '');
    c.sellBtns.hidden = !canSell;
    c.sellAll[0].disabled = n < 1;
    c.sellAll[1].disabled = n < 10;
    c.sellAll[2].disabled = n < 1;
  }

  /**
   * Float the card beside its row: to the right of the Forms panel when there's room
   * (desktop, tablet), else above the row, else below; always kept on screen.
   * Reads layout only on open, scroll and resize, never per frame.
   */
  private placeInvCard(): void {
    const id = this.openInv;
    if (!id) return;
    const card = this.invCard.root;
    const row = this.inv.get(id)!.row.getBoundingClientRect();
    if (row.height === 0) return this.closeInv(); // its tab was switched away
    const panel = $('inventory').getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = card.offsetWidth;
    const hgt = card.offsetHeight;
    const m = 10;
    let x: number;
    let y: number;
    if (panel.right + m + w <= vw - m && panel.width < vw * 0.6) {
      x = panel.right + m;
      y = row.top + row.height / 2 - hgt / 2;
    } else {
      x = (vw - w) / 2;
      y = row.top - hgt - m >= m ? row.top - hgt - m : row.bottom + m;
    }
    x = Math.max(m, Math.min(vw - w - m, x));
    y = Math.max(m, Math.min(vh - hgt - m, y));
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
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
    if (!this.slotMenu) this.buildSlotMenu();
    while (this.slots.length < s.slots.length) {
      const i = this.slots.length;
      const icon = h('span', { class: 'slot-icon' }, [h('span', { class: 'slot-empty' })]);
      const label = h('span', { class: 'slot-label' });
      const time = h('span', { class: 'slot-time' });
      const bar = h('span', { class: 'slot-bar-fill' });
      const row = h('button', { class: 'slot' }, [
        h('span', { class: 'slot-in' }, [icon, label, time]),
        h('span', { class: 'slot-rep', text: '⟲' }),
        h('span', { class: 'slot-bar' }, [bar]),
      ]);
      row.addEventListener('click', () => this.toggleSlotMenu(i));
      this.slotWrap.append(row);
      this.slots.push({ row, icon, label, time, bar, shape: null });
    }
  }

  private buildSlotMenu(): void {
    const title = h('div', { class: 'slot-menu-title' });
    const repeat = h('button', { class: 'slot-menu-btn', title: 'Start this build again each time it finishes' });
    const cancel = h('button', { class: 'slot-menu-btn', text: '✕ Cancel', title: 'Full refund' });
    repeat.addEventListener('click', () => {
      this.game.toggleRepeat(this.menuSlot);
      this.updateSlotMenu();
    });
    cancel.addEventListener('click', () => {
      this.game.cancelBuild(this.menuSlot);
      this.closeSlotMenu();
    });
    const root = h('div', { class: 'slot-menu closed' }, [title, h('div', { class: 'slot-menu-btns' }, [repeat, cancel])]);
    $('app').append(root);
    this.slotMenu = { root, title, repeat, cancel };
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (this.menuSlot >= 0 && !(e.target as Element).closest('.slot-menu, .slot')) this.closeSlotMenu();
      },
      { capture: true },
    );
    window.addEventListener('keydown', (e) => e.key === 'Escape' && this.closeSlotMenu());
    $('panels').addEventListener('scroll', () => this.closeSlotMenu(), { passive: true });
    window.addEventListener('resize', () => this.closeSlotMenu());
  }

  /**
   * A slot's menu is useful while it builds (repeat / cancel) and, once repeat is unlocked, when it's idle
   * after a build: quick builds (a Line takes 3 s) finish before a player can tap them, so repeat has to be
   * switchable afterwards too.
   */
  private slotMenuUsable(i: number): boolean {
    const s = this.game.state;
    const slot = s.slots[i];
    return !!slot && (!!slot.job || (eco.canRepeat(s) && !!slot.last));
  }

  /** Tap a chip: its menu (repeat / cancel). */
  private toggleSlotMenu(i: number): void {
    if (this.menuSlot === i) return this.closeSlotMenu();
    if (!this.slotMenuUsable(i)) return this.closeSlotMenu();
    this.menuSlot = i;
    this.updateSlotMenu();
    const m = this.slotMenu.root;
    m.classList.remove('closed');
    const chip = this.slots[i].row.getBoundingClientRect();
    const w = m.offsetWidth;
    const hgt = m.offsetHeight;
    const x = Math.max(8, Math.min(window.innerWidth - w - 8, chip.left + chip.width / 2 - w / 2));
    const below = chip.bottom + 6;
    const y = below + hgt <= window.innerHeight - 8 ? below : chip.top - hgt - 6;
    m.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    this.slots.forEach((r, k) => r.row.classList.toggle('menu', k === i));
  }

  private closeSlotMenu(): void {
    if (this.menuSlot < 0) return;
    this.menuSlot = -1;
    this.slotMenu.root.classList.add('closed');
    this.slots.forEach((r) => r.row.classList.remove('menu'));
  }

  private updateSlotMenu(): void {
    const i = this.menuSlot;
    if (i < 0) return;
    const s = this.game.state;
    const slot = s.slots[i];
    if (!this.slotMenuUsable(i)) return this.closeSlotMenu();
    const m = this.slotMenu;
    const job = slot.job;
    setText(
      m.title,
      job ? `${SHAPES[job.shape].name} · ${fmtTime(Math.max(0, job.duration - job.elapsed))}`
      : slot.repeat ? `Waiting for ${SHAPES[slot.last!].name}`
      : `Last: ${SHAPES[slot.last!].name}`,
    );
    m.repeat.hidden = !eco.canRepeat(s);
    setText(m.repeat, slot.repeat ? '⟲ Repeat: on' : '⟲ Repeat: off');
    m.repeat.classList.toggle('on', slot.repeat);
    m.cancel.hidden = !job;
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
    const questPane = mk('quests', 'Quests');
    const logPane = mk('log', 'Log');
    this.quests = new QuestBoard(this.game, questPane, (id) => this.lattice.focus(id));
    this.eventLog = new EventLog(this.game, logPane);
    this.tabBtns.quests.hidden = true; // shown once quests are sensed
    this.tabBtns.log.hidden = true; // shown once something has been logged
    nav.hidden = true; // shown once there's a second tab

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
          onClick: () => {
            // A far goal (the Sphere) is sensed long before its node can show: nothing to open yet.
            if (sk.visibility(this.game.state, SKILL_MAP[node]) !== 'hidden') this.lattice.focus(node);
          },
        });
        setText(m.sub, `Discover it in the Lattice ${glyph('✳')}`);
        buildPane.append(m.row);
        this.mysteries.set(id, { row: m.row, sub: m.sub, node });
      }

      // Before a form is sensed: say what to build to sense it, without naming it.
      const rule = REVEALS.find((r) => r.key === id && r.built);
      const built = rule ? (Object.entries(rule.built!) as [ShapeId, number][]) : [];
      if (built.length && !built.some(([k]) => k === id)) {
        const n = makeRow({
          cls: 'row-shape row-near',
          icon: h('span', { class: 'row-glyph row-glyph-mystery', text: '…' }),
          title: 'Something is near',
          tooltip: 'Build these (all-time totals) and a new form will be sensed.',
          onClick: () => {},
        });
        const need = built.map(([k, c]) => {
          const text = h('span');
          const el = h('span', { class: 'chip', title: `Build ${c} ${SHAPES[k].plural} in total` }, [iconSvg(k, 12), text]);
          return { id: k, n: c, el, text };
        });
        n.sub.append(h('span', { text: 'Build ' }), ...need.map((x) => x.el));
        buildPane.append(n.row);
        this.nearHints.set(id, { row: n.row, need });
      }
    }

    this.setTab('build');
  }

  /** Small screens: Build and Forms share the menu sheet as two tabs (CSS shows one at a time). */
  private buildSheetTabs(): void {
    const panels = $('panels');
    this.sheetTabs = $('sheet-tabs');
    // Build and Quests are the menu's own tabs (its tab row is hidden here), Forms is the inventory.
    const mk = (label: string, forms: boolean, tab: Tab | null) => {
      const b = h('button', { class: 'tab', text: label });
      b.addEventListener('click', () => {
        panels.classList.toggle('show-forms', forms);
        if (tab) this.setTab(tab);
        this.syncSheetTabs();
        panels.scrollTop = 0;
      });
      this.sheetBtns.push(b);
      this.sheetTabs.append(b);
      return b;
    };
    mk('Build', false, 'build');
    mk('Forms', true, null);
    mk('Quests', false, 'quests').hidden = true;
    mk('Log', false, 'log').hidden = true;
    this.syncSheetTabs();
  }

  private syncSheetTabs(): void {
    const [build, forms, quests, log] = this.sheetBtns;
    if (!log) return;
    const showForms = $('panels').classList.contains('show-forms');
    build.classList.toggle('active', !showForms && this.tab === 'build');
    forms.classList.toggle('active', showForms);
    quests.classList.toggle('active', !showForms && this.tab === 'quests');
    log.classList.toggle('active', !showForms && this.tab === 'log');
  }

  private setTab(tab: Tab): void {
    this.tab = tab;
    for (const t of Object.keys(this.tabBtns) as Tab[]) {
      this.tabBtns[t].classList.toggle('active', t === tab);
      this.tabPanes[t].hidden = t !== tab;
    }
    this.syncSheetTabs();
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
    if (this.lattice.isOpen) {
      this.closeInv(); // it would float above the Lattice
      return;
    }

    // Inventory
    reveal(this.invTitle, !!rv.dot);
    for (const id of SHAPE_IDS) {
      const r = this.inv.get(id)!;
      reveal(r.row, (!!rv[id] && sk.isKnown(s, id)) || s.shapes[id] >= 1);
      setText(r.count, fmtInt(s.shapes[id]));
      reveal(r.sell, !!rv.sell && SHAPES[id].sellValue > 0);
      setText(r.sell, `◇${fmtShort(eco.sellValue(s, id))}`);
      r.sell.disabled = s.shapes[id] < 1;
    }
    this.updateInvCard();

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
      const waiting = !job && auto && slot.repeat && slot.last ? slot.last : null;
      const shape = job?.shape ?? waiting;
      if (shape !== r.shape) {
        r.shape = shape;
        r.icon.replaceChildren(shape ? iconSvg(shape, 16) : h('span', { class: 'slot-empty' }));
        if (shape) r.bar.style.background = SHAPES[shape].color;
      }
      setText(r.label, job ? SHAPES[job.shape].name : waiting ? 'Waiting' : 'Idle');
      setText(r.time, job ? fmtTime(Math.max(0, job.duration - job.elapsed)) : '');
      r.row.classList.toggle('busy', !!job);
      r.row.classList.toggle('waiting', !!waiting);
      r.row.classList.toggle('repeat', auto && slot.repeat);
      r.row.title = job ? `${SHAPES[job.shape].name}: tap for repeat / cancel`
        : waiting ? `Waiting to repeat ${SHAPES[waiting].name}`
        : auto && slot.last ? `Idle: tap to repeat ${SHAPES[slot.last].name}`
        : 'Idle';
    });
    this.updateSlotMenu();

    // Shape rows
    const hasFree = this.game.freeSlot() >= 0;
    for (const { head, ids } of this.groupHeads.values()) reveal(head, ids.some((id) => rv[id] && sk.isKnown(s, id)));
    for (const id of BUILDABLE) {
      const c = this.cards.get(id)!;
      const known = sk.isKnown(s, id);
      const mystery = this.mysteries.get(id);
      if (mystery) {
        reveal(mystery.row, !!rv[id] && !known);
        if (!mystery.row.hidden) {
          // Sensed but its Lattice node can't show yet (the Sphere needs every other form first).
          const far = sk.visibility(s, SKILL_MAP[mystery.node]) === 'hidden';
          mystery.row.classList.toggle('far', far);
          setText(mystery.sub, far ? 'Far away: keep discovering new forms' : `Discover it in the Lattice ${glyph('✳')}`);
        }
      }
      const near = this.nearHints.get(id);
      if (near) {
        const show = !rv[id] && near.need.every((x) => !!rv[x.id] && sk.isKnown(s, x.id));
        reveal(near.row, show);
        if (show) for (const x of near.need) {
          const have = Math.min(s.stats.built[x.id], x.n);
          setText(x.text, `${fmtInt(have)}/${fmtInt(x.n)}`);
          x.el.classList.toggle('done', have >= x.n);
        }
      }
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

    // Quests: the tab appears when they're sensed; a dot marks a quest ready to claim.
    const hasLog = this.eventLog.count > 0;
    reveal($('tabs'), !!rv.quests || hasLog);
    reveal(this.tabBtns.quests, !!rv.quests);
    reveal(this.tabBtns.log, hasLog);
    reveal(this.sheetBtns[3], hasLog);
    const ready = this.quests.readyCount() > 0;
    this.tabBtns.quests.classList.toggle('badge', ready && this.tab !== 'quests');
    const questSheet = this.sheetBtns[2];
    reveal(questSheet, !!rv.quests);
    questSheet.classList.toggle('badge', ready && !questSheet.classList.contains('active'));
    const showForms = $('panels').classList.contains('show-forms');
    this.quests.update(this.tab === 'quests' && !showForms);
    this.eventLog.update(this.tab === 'log' && !showForms);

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
