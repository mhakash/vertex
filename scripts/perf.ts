/**
 * Power/perf benchmark — runs the game in Chrome and measures how much CPU it
 * burns per second of play in a few scenarios. Use it to catch regressions that
 * make laptops run hot (filters, endless CSS animations, extra rAF loops).
 *
 *   npm run perf                 # headless, 8s per scenario
 *   npm run perf -- --secs 15 --headed --power-saver
 *
 * Reported per scenario:
 *   cpu%     total CPU of all Chrome processes (renderer + GPU + browser), 100% = one core
 *   main%    renderer main-thread busy time (script + style + layout + paint)
 *   script%  of which JavaScript
 *   fps      frames the game actually rendered (capped: 60, or 30 in power saver)
 *
 * Absolute numbers differ by machine (headless rasterizes on the CPU, so paint
 * cost shows up as CPU there); compare runs on the same machine.
 */
import { createServer } from 'vite';
import { chromium, type CDPSession, type Page } from 'playwright-core';

const arg = (name: string) => process.argv.indexOf(`--${name}`);
const SECS = arg('secs') > 0 ? Number(process.argv[arg('secs') + 1]) : 8;
const HEADED = arg('headed') > 0;
const POWER_SAVER = arg('power-saver') > 0;

const server = await createServer({ server: { port: 0, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls!.local[0];

const browser = await chromium.launch({ channel: 'chrome', headless: !HEADED });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const cdp = await page.context().newCDPSession(page);
const bcdp = await browser.newBrowserCDPSession();
await cdp.send('Performance.enable');

async function totalCpu(b: CDPSession): Promise<number> {
  const info = (await b.send('SystemInfo.getProcessInfo')) as { processInfo: { cpuTime: number }[] };
  return info.processInfo.reduce((sum, p) => sum + p.cpuTime, 0);
}

async function metrics(): Promise<Record<string, number>> {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((m) => [m.name, m.value]));
}

/** `during` runs while measuring (e.g. a drag); it must stop once `until` has passed. */
async function measure(name: string, p: Page, during?: (until: number) => Promise<void>) {
  await p.waitForTimeout(1000); // settle
  const f0 = await p.evaluate(() => (window as any).vertexPerf?.frames ?? 0);
  const m0 = await metrics();
  const c0 = await totalCpu(bcdp);
  const t0 = Date.now();
  if (during) await during(t0 + SECS * 1000);
  else await p.waitForTimeout(SECS * 1000);
  const wall = (Date.now() - t0) / 1000;
  const c1 = await totalCpu(bcdp);
  const m1 = await metrics();
  const f1 = await p.evaluate(() => (window as any).vertexPerf?.frames ?? 0);
  const pct = (k: string) => (((m1[k] - m0[k]) / wall) * 100).toFixed(1).padStart(6);
  console.log(
    `${name.padEnd(22)} cpu ${(((c1 - c0) / wall) * 100).toFixed(1).padStart(6)}%   main ${pct('TaskDuration')}%   script ${pct('ScriptDuration')}%   fps ${((f1 - f0) / wall).toFixed(0).padStart(4)}`,
  );
}

try {
  await page.addInitScript(() => ((window as any).__vertexNoSave = true));
  await page.goto(url);
  await page.evaluate((ps) => ((window as any).vertex.state.settings.powerSaver = ps), POWER_SAVER);
  console.log(`Vertex perf — ${SECS}s per scenario${POWER_SAVER ? ', power saver' : ''}${HEADED ? ', headed' : ''}`);

  await measure('early (empty stage)', page);

  // Late game: every shape revealed, full crowds, all slots building.
  await page.evaluate(() => {
    const v = (window as any).vertex;
    v.game.revealAll();
    for (const id of Object.keys(v.state.shapes)) v.state.shapes[id] += 200;
    v.state.energy = 1e12;
    v.state.insight = 1e9;
  });
  await measure('late (full stage)', page);

  await page.keyboard.press('l');
  await measure('lattice open', page);
  // Tap a node (detail card shows), then tap empty space (card closes).
  await page.locator('.lat-node.open').first().click();
  await measure('lattice + card', page);
  const box = (await page.locator('.lattice-pan').boundingBox())!;
  await page.mouse.click(box.x + 30, box.y + box.height - 30);
  await measure('lattice, card closed', page);
  // Drag the tree around in circles (like a finger panning on a tablet).
  await measure('lattice drag', page, async (until) => {
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 0; Date.now() < until; i++) await page.mouse.move(cx + Math.cos(i / 10) * 150, cy + Math.sin(i / 10) * 150);
    await page.mouse.up();
  });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

} finally {
  await browser.close();
  await server.close();
}
