/**
 * Browser smoke test — starts a Vite dev server, drives the game in headless
 * Chrome, asserts the core flows work and there are no page errors, and saves
 * screenshots to .smoke/ for visual review.
 *
 *   npm run smoke
 *
 * Requires Google Chrome installed (uses playwright-core with channel 'chrome').
 * Each run uses a fresh browser profile, so it never touches your own save.
 */
import { mkdirSync } from 'node:fs';
import { createServer } from 'vite';
import { chromium, type Page } from 'playwright-core';

const OUT = '.smoke';
mkdirSync(OUT, { recursive: true });

const server = await createServer({ server: { port: 0, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls!.local[0];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('404') && errors.push(m.text()));

let failed = 0;
function check(name: string, ok: boolean, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`);
  if (!ok) failed++;
}
const state = (p: Page) => p.evaluate(() => (window as any).vertex.state);
const shot = (name: string) => page.screenshot({ path: `${OUT}/${name}.png` });

try {
  await page.goto(url);
  await page.waitForTimeout(400);
  await shot('01-start');

  // 1. Spark → dots
  const stage = (await page.locator('#stage').boundingBox())!;
  for (let i = 0; i < 12; i++) {
    await page.mouse.click(stage.x + stage.width / 2, stage.y + stage.height / 2);
    await page.waitForTimeout(40);
  }
  let s = await state(page);
  check('spark creates dots', s.shapes.dot >= 12, `dots=${s.shapes.dot}`);

  // 2. Build a line through the menu row
  await page.locator('.row-line').click();
  s = await state(page);
  check('build starts from menu row', s.slots[0].job?.shape === 'line');
  await page.evaluate(() => (window as any).vertex.game.completeBuilds());
  await page.waitForTimeout(300);
  s = await state(page);
  check('build completes', s.shapes.line >= 1);
  await shot('02-first-line');

  // 3. Lattice opens after a few lines: open, select a node, buy a rank
  check('lattice hidden after one line', await page.locator('.lattice-btn').isHidden());
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => {
      const v = (window as any).vertex;
      v.state.energy += 50;
      v.state.shapes.dot += 2;
    });
    await page.locator('.row-line').click();
    await page.evaluate(() => (window as any).vertex.game.completeBuilds());
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(200);
  check('lattice button revealed', await page.locator('.lattice-btn').isVisible());
  await page.locator('.lattice-btn').click();
  await page.waitForTimeout(300);
  const node = (await page.locator('.lat-node[data-node="point_density"]').boundingBox())!;
  await page.mouse.click(node.x + node.width / 2, node.y + node.height / 2);
  await page.evaluate(() => ((window as any).vertex.state.energy += 50));
  await page.waitForTimeout(200);
  await page.locator('.ld-btn').click();
  s = await state(page);
  check('proving starts a timed research', s.research?.node === 'point_density' && !(s.skills.point_density > 0));
  check('research shows on the node', (await page.locator('.lat-node[data-node="point_density"].researching').count()) === 1);
  await page.evaluate(() => (window as any).vertex.game.completeBuilds()); // also finishes research
  await page.waitForTimeout(300);
  s = await state(page);
  check('lattice node purchase', (s.skills.point_density ?? 0) === 1 && s.research === null);
  await shot('03-lattice-early');
  // Esc closes the open card first, then the Lattice.
  await page.keyboard.press('Escape');
  check('Esc closes the card first', (await page.locator('.lattice-detail').isHidden()) && (await page.locator('#lattice').isVisible()));
  await page.keyboard.press('Escape');
  check('lattice closes with Esc', await page.locator('#lattice').isHidden());

  // 3b. Discovery: a sensed shape is a "?" until it's proven in the Lattice
  await page.evaluate(() => {
    const v = (window as any).vertex;
    v.state.stats.built.line = 8;
    v.state.shapes.line = 10;
    v.state.energy = 500;
  });
  await page.waitForTimeout(1200);
  check('sensed shape shows as unknown', (await page.locator('.row-mystery').first().isVisible()) && (await page.locator('.row-triangle').isHidden()));
  await shot('03b-unknown-form');
  await page.locator('.row-mystery').first().click();
  await page.waitForTimeout(300);
  check('unknown row opens its Lattice node', (await page.locator('.lat-node[data-node="closure"].selected').count()) === 1);
  await shot('03c-discovery-node');
  const card = (await page.locator('.lattice-detail').boundingBox())!;
  const nodeBox = (await page.locator('.lat-node[data-node="closure"]').boundingBox())!;
  check('card sits next to its node', Math.abs(card.x - (nodeBox.x + nodeBox.width)) < 60 || Math.abs(card.x + card.width - nodeBox.x) < 60,
    `card x=${Math.round(card.x)} node x=${Math.round(nodeBox.x)}`);
  await page.locator('.ld-btn').click();
  await page.evaluate(() => (window as any).vertex.game.completeBuilds());
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check('discovery makes the shape buildable', await page.locator('.row-triangle').isVisible());

  // 3c. Quests: sensed early (Quests tab + sealed hint), opened by a Lattice node, claim consumes the goods
  check('quests tab shown once sensed', await page.locator('#tabs .tab', { hasText: 'Quests' }).isVisible());
  await page.locator('#tabs .tab', { hasText: 'Quests' }).click();
  await page.waitForTimeout(300);
  check('sealed board points to the Lattice', await page.locator('.quest-hint').isVisible());
  await page.evaluate(() => {
    const v = (window as any).vertex;
    v.state.skills.problems = 1;
    v.state.skillRev++;
  });
  await page.waitForTimeout(400);
  check('board fills with quests', (await page.locator('.quest').count()) >= 2, `cards=${await page.locator('.quest').count()}`);
  await page.evaluate(() => {
    const v = (window as any).vertex;
    v.state.shapes.line = 7;
  });
  await page.waitForTimeout(300);
  await shot('03d-quests');
  const e0 = (await state(page)).energy;
  await page.locator('.quest', { hasText: 'Two Points Make a Line' }).locator('.quest-btn').click();
  s = await state(page);
  check('claiming delivers shapes and pays the reward', s.quests.done.first_lines !== undefined && s.shapes.line === 2 && s.energy > e0,
    `lines=${s.shapes.line} energy ${Math.round(e0)}→${Math.round(s.energy)}`);
  // 3d. Log: every announcement (reveals, discoveries, quests) is kept, newest first
  await page.locator('#tabs .tab', { hasText: 'Log' }).click();
  await page.waitForTimeout(300);
  const logText = await page.locator('.log-list').innerText();
  check('log keeps announcements', logText.includes('Discovered: Triangle') && logText.includes('Solved: Two Points Make a Line')
    && logText.includes('The Lattice opens'), `rows=${await page.locator('.log-row').count()}`);
  check('log is newest first', logText.indexOf('Solved:') < logText.indexOf('Discovered:'));
  await shot('03e-log');
  await page.locator('#tabs .tab', { hasText: 'Build' }).click();

  // 4. Late game: every shape on stage, full lattice
  await page.evaluate(() => {
    const v = (window as any).vertex;
    v.game.revealAll();
    Object.assign(v.state.shapes, {
      dot: 300, line: 60, triangle: 40, square: 20, pentagon: 12, hexagon: 10, tetrahedron: 8,
      cube: 6, octahedron: 5, icosahedron: 4, dodecahedron: 3, circle: 3, sphere: 1,
      golden_spiral: 3, penrose: 2, koch: 2, sierpinski: 2, mandelbrot: 1,
      tesseract: 2, cell24: 1, cell600: 1, hypersphere: 1,
    });
    v.state.energy = 1e7;
  });
  await page.waitForTimeout(1500);
  const layers = await page.evaluate(() =>
    [...document.querySelectorAll('.layer')].map((l) => `${l.getAttribute('class')!.split('-')[1]}:${l.children.length}`),
  );
  check('all shape layers render', layers.every((l) => !l.endsWith(':0')), layers.join(' '));
  await shot('04-late-stage');

  // 5. Sell
  const before = (await state(page)).insight;
  await page.locator('.inv-line .btn-sell').click();
  s = await state(page);
  check('selling grants insight', s.insight > before);

  // 6. Dev: max lattice, view it
  await page.keyboard.press('`');
  await page.locator('#dev-panel button', { hasText: 'Max Lattice' }).click();
  await page.locator('.lattice-btn').click();
  await page.waitForTimeout(400);
  await shot('05-lattice-full');

  check('no page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  check('smoke run', false, String(e));
} finally {
  await browser.close();
  await server.close();
}

console.log(`\nScreenshots in ${OUT}/`);
process.exit(failed ? 1 : 0);
