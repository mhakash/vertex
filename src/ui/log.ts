/**
 * The Log tab: every toast-worthy event (reveals, discoveries, proofs, quests), newest first, with the
 * play time it happened at, so a toast that slipped by can still be read. Lines added since the tab
 * was last looked at are marked.
 */
import { fmtTime } from '../core/format';
import type { Game } from '../core/game';
import type { LogEntry, LogKind } from '../core/state';
import { iconSvg } from '../render/geometry';
import { glyph, h } from './dom';

const GLYPH: Record<LogKind, string> = { reveal: '✦', discover: '?', proof: '✳', quest: '§' };

export class EventLog {
  private list = h('div', { class: 'log-list' });
  private empty = h('div', { class: 'quest-note', text: 'Nothing has happened yet.' });
  /** What's drawn: the newest entry and the count (the log only grows at the end; old lines drop off the front). */
  private drawnLast: LogEntry | null = null;
  private drawnLen = -1;
  /** The newest entry the player has seen in the tab; later ones are marked new. */
  private seen: LogEntry | null;
  private wasVisible = false;

  constructor(
    private game: Game,
    pane: HTMLElement,
  ) {
    pane.append(this.empty, this.list);
    this.seen = game.state.log.at(-1) ?? null; // earlier sessions count as read
  }

  get count(): number {
    return this.game.state.log.length;
  }

  /** Every UI tick; draws only while the tab is visible and the log has changed. */
  update(visible: boolean): void {
    const log = this.game.state.log;
    if (!visible) {
      // Leaving the tab: everything shown so far is now read.
      if (this.wasVisible) {
        this.seen = log.at(-1) ?? null;
        this.drawnLen = -1; // redraw on return so the marks clear
      }
      this.wasVisible = false;
      return;
    }
    this.wasVisible = true;
    const last = log.at(-1) ?? null;
    if (last === this.drawnLast && log.length === this.drawnLen) return;
    this.drawnLast = last;
    this.drawnLen = log.length;
    this.empty.hidden = log.length > 0;
    const seenAt = this.seen ? log.lastIndexOf(this.seen) : -1;
    const rows: HTMLElement[] = [];
    for (let i = log.length - 1; i >= 0; i--) rows.push(this.row(log[i], i > seenAt));
    this.list.replaceChildren(...rows);
  }

  private row(e: LogEntry, fresh: boolean): HTMLElement {
    const icon = e.shape ? iconSvg(e.shape, 14) : h('span', { class: 'log-glyph', text: glyph(GLYPH[e.kind]) });
    return h('div', { class: `log-row log-${e.kind}${fresh ? ' new' : ''}` }, [
      h('span', { class: 'log-icon' }, [icon]),
      h('span', { class: 'log-text', text: e.text }),
      h('span', { class: 'log-time', text: fmtTime(e.t), title: 'Play time' }),
    ]);
  }
}
