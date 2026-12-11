import { SHAPES } from '../data/shapes';
import { SKILL_MAP, discoveryOf } from '../data/skills';
import { QUEST_MAP } from '../data/quests';
import type { Game } from './game';

/** Entries kept in the save; the oldest drop off. A full run logs ~250, so this keeps nearly all of it. */
export const LOG_CAP = 400;

/**
 * Turns game events into log lines (the UI toasts each one as it's added). Lives in core so the
 * messages are the same wherever the game runs; time skips mute events, so they log nothing.
 */
export function attachLog(game: Game): void {
  const ev = game.events;
  ev.on('reveal', (e) => e.message && game.log({ kind: 'reveal', text: e.message }));
  ev.on('skill', (e) => {
    const n = SKILL_MAP[e.id];
    // Only new nodes; further ranks are shown by the node's burst animation.
    const shape = discoveryOf(n);
    if (shape) game.log({ kind: 'discover', text: `Discovered: ${SHAPES[shape].name}`, shape });
    else if (e.rank === 1) game.log({ kind: 'proof', text: `Proven: ${n.name}` });
  });
  ev.on('questNew', (e) => game.log({ kind: 'quest', text: `New quest: ${QUEST_MAP[e.id].name}` }));
  ev.on('questDone', (e) => game.log({ kind: 'quest', text: `Solved: ${QUEST_MAP[e.id].name}` }));
}
