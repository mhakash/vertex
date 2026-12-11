/**
 * Feature demo — a ~90 s tour at real speed that shows off the animations and the newer
 * features: split constructors, edge-by-edge outlines, discovery in the Lattice with timed
 * research, 4D wireframes, the Forms pop-up card and dissolving, the Quests board with its
 * claim celebration, the Log, and the Hypersphere. Records to .demo/vertex-features.mp4.
 *
 *   npm run demo:features            (DEMO_SHOTS=1 also saves a still per scene to .demo/shots)
 *
 * Unlike the first demo it never fast-forwards: builds and research get short durations
 * of their own, so every animation plays at its natural pace.
 */
import { mkdirSync } from 'node:fs';
import { record, OUT, type Tour } from './lib/recorder';

const SHOTS = process.env.DEMO_SHOTS === '1';

await record({ name: 'vertex-features', width: 1280, height: 720, scale: 1.5 }, async (t) => {
  const { page, wait, v, caption } = t;
  if (SHOTS) mkdirSync(`${OUT}/shots`, { recursive: true });
  const shot = async (name: string) => SHOTS && page.screenshot({ path: `${OUT}/shots/${name}.png` });

  // ── cursor helpers: glide like a hand would, then click ──
  let mx = t.W / 2;
  let my = t.H + 40;
  const glide = async (x: number, y: number, speed = 1) => {
    const d = Math.hypot(x - mx, y - my);
    await page.mouse.move(x, y, { steps: Math.max(4, Math.round(d / (28 * speed))) });
    mx = x;
    my = y;
  };
  const clickAt = async (x: number, y: number, speed = 1) => {
    await glide(x, y, speed);
    await wait(90);
    await page.mouse.down();
    await wait(60);
    await page.mouse.up();
  };
  const click = async (sel: string, speed = 1) => {
    const el = page.locator(sel).first();
    await el.waitFor({ state: 'visible', timeout: 4000 });
    // Rows further down the menu: scroll them into view the way a player would, smoothly.
    const inView = await el.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return r.top >= 90 && r.bottom <= innerHeight - 10;
    });
    if (!inView) {
      await el.evaluate((e) => e.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      await wait(750);
    }
    const b = (await el.boundingBox())!;
    await clickAt(b.x + b.width / 2, b.y + b.height / 2, speed);
  };
  const center = async () => {
    const b = (await page.locator('#stage .spark-hit').boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  /** Tap one of the shapes orbiting on the stage (one that isn't under the panels). */
  const tapShape = async (id: string) => {
    const find = () =>
      page.evaluate((id) => {
        const inv = document.getElementById('inventory')!.getBoundingClientRect();
        const menu = document.getElementById('menu')!.getBoundingClientRect();
        const pts = [...document.querySelectorAll(`#stage .layer-${id} > g`)]
          .map((g) => g.getBoundingClientRect())
          .filter((r) => r.width > 0)
          .map((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }))
          .filter((p) => p.x > inv.right + 30 && p.x < menu.left - 30 && p.y > 140 && p.y < innerHeight - 60);
        return pts[Math.floor(Math.random() * pts.length)] ?? null;
      }, id);
    const p = await find();
    if (!p) return;
    await glide(p.x, p.y, 1.6);
    const q = (await find()) ?? p; // it kept orbiting while the cursor travelled
    await clickAt(q.x, q.y, 3);
  };

  /** Start a build from the menu and give it its own duration (seconds), so it plays out on camera. */
  const build = async (id: string, secs: number) => {
    await click(`#menu .row-${id}`);
    await v(
      (v, a) => {
        for (const sl of v.state.slots) if (sl.job?.shape === a.id && sl.job.elapsed < 0.6) sl.job.duration = a.secs;
      },
      { id, secs },
    );
  };
  const tab = (name: string) => click(`#tabs .tab:text-is("${name}")`);

  // ════ 1. A single point ════
  await caption('Begin with a single point');
  let c = await center();
  await glide(c.x, c.y + 30);
  for (let i = 0; i < 13; i++) {
    await clickAt(c.x + (Math.random() - 0.5) * 10, c.y + (Math.random() - 0.5) * 10, 2);
    await wait(i < 4 ? 420 : 230);
  }
  await wait(900);
  await shot('01-point');

  // ════ 2. Lines, and the shapes hum when touched ════
  await caption('Join points into lines', 'every build draws itself, consuming what it is made of');
  await v((v) => {
    v.state.shapes.dot += 30;
    v.state.energy += 60;
  });
  await build('line', 2.4);
  await wait(2900);
  await build('line', 2.0);
  await wait(800);
  await tapShape('dot');
  await wait(400);
  await tapShape('dot');
  await wait(1200);
  await build('line', 1.8);
  await wait(600);
  await tapShape('dot');
  await wait(1700);
  await shot('02-lines');

  // ════ 3. Discovery: an unknown form, proven in the Lattice ════
  await caption('Unknown forms are discovered in the Lattice');
  await v((v) => {
    const s = v.state;
    s.stats.built.line = 8;
    s.shapes.line = 12;
    s.shapes.dot = 60;
    s.energy = 900;
    s.insight = 40;
    v.game.checkReveals();
  });
  await wait(1800);
  await click('#menu .row-mystery');
  await wait(1400);
  await shot('03-lattice-card');
  await click('.ld-btn');
  await v((v) => v.state.research && (v.state.research.duration = 4.8));
  await caption('Proving takes time', 'the idea constructs itself, then the form is revealed');
  await wait(5600);
  await shot('03-discovered');
  // A short look around the tree with the keyboard camera.
  await page.keyboard.down('d');
  await wait(700);
  await page.keyboard.up('d');
  await page.keyboard.down('s');
  await wait(500);
  await page.keyboard.up('s');
  await wait(500);
  await page.keyboard.press('Escape');
  await wait(250);
  await page.keyboard.press('Escape');
  await wait(600);

  // ════ 4. Constructors side by side: the center point splits ════
  await caption('Run builds side by side', 'the point splits — one per constructor');
  await v((v) => {
    const s = v.state;
    Object.assign(s.skills, { automaton: 1, parallel: 1, tessellation: 1, closure: 1, right_angle: 1, five_fold: 1, point_density: 2, euclid: 1 });
    s.skillRev++;
    Object.assign(s.stats.built, { line: 40, triangle: 30, square: 8, pentagon: 2 });
    Object.assign(s.shapes, { dot: 220, line: 40, triangle: 20, square: 6, pentagon: 1 });
    s.energy = 2.4e4;
    s.insight = 160;
    v.game.checkReveals();
  });
  await wait(1400);
  await build('triangle', 5.5);
  await wait(700);
  await build('square', 6.5);
  await wait(700);
  await build('pentagon', 7.5);
  await wait(1800);
  await shot('04-split');
  // Repeat from the slot chip.
  await click('#constructor .slot');
  await wait(900);
  await click('.slot-menu-btn');
  await wait(900);
  await page.keyboard.press('Escape');
  await wait(3800);
  await shot('04-merge');
  await wait(1200);

  // ════ 5. Solids, edge by edge ════
  await caption('Solids draw edge by edge', 'in step with the build timer');
  await v((v) => {
    const s = v.state;
    for (const sl of s.slots) sl.repeat = false;
    Object.assign(s.skills, { six_around_one: 1, depth: 1, volume: 1, mirror: 1, crowded_corners: 1, quintessence: 1 });
    s.skillRev++;
    Object.assign(s.stats.built, { triangle: 80, square: 30, pentagon: 20, hexagon: 8, tetrahedron: 10, cube: 4, octahedron: 3, icosahedron: 2, dodecahedron: 1 });
    Object.assign(s.shapes, { dot: 400, line: 60, triangle: 60, square: 30, pentagon: 22, hexagon: 8, tetrahedron: 6, cube: 3, octahedron: 3, icosahedron: 2, dodecahedron: 1 });
    s.energy = 8e6;
    s.insight = 2400;
    v.game.checkReveals();
  });
  await wait(1500);
  await build('cube', 6);
  await wait(500);
  await build('icosahedron', 6.6);
  await wait(500);
  await build('dodecahedron', 7.2);
  await wait(3200);
  await shot('05-solids');
  await wait(4400);

  // ════ 6. Beyond the Sphere: the fourth dimension ════
  await caption('Beyond the Sphere', 'fractals, patterns, and true 4D wireframes');
  await v((v) => {
    const s = v.state;
    Object.assign(s.stats.built, {
      circle: 6, sphere: 3, golden_spiral: 4, penrose: 3, koch: 3, sierpinski: 2, mandelbrot: 2, tesseract: 3, cell24: 2,
    });
    Object.assign(s.shapes, {
      dot: 600, line: 80, triangle: 80, square: 40, pentagon: 30, hexagon: 14, tetrahedron: 10, cube: 40, octahedron: 50,
      icosahedron: 6, dodecahedron: 4, circle: 3, sphere: 2, golden_spiral: 2, penrose: 2, koch: 2, sierpinski: 1, mandelbrot: 1,
      tesseract: 2, cell24: 1,
    });
    s.energy = 4.2e11;
    s.insight = 9e5;
    v.game.revealAll();
    v.game.checkReveals();
  });
  await wait(1600);
  await build('tesseract', 6.5);
  await wait(500);
  await build('cell24', 7.5);
  await wait(500);
  await build('mandelbrot', 7);
  await wait(3000);
  await tapShape('cube');
  await wait(500);
  await tapShape('tesseract');
  await wait(3000);
  await shot('06-4d');
  await wait(1500);

  // ════ 7. Forms: tap a row for its card, dissolve into Insight ════
  await caption('Tap a form for its card', 'dissolve shapes into Insight ◇');
  await click('#inventory .inv-octahedron');
  await wait(1600);
  await shot('07-card');
  await click('.inv-card .inv-btn:text-is("×10")');
  await wait(1300);
  await click('.inv-card .inv-btn:text-is("×10")');
  await wait(1400);
  await click('#inventory .inv-cube');
  await wait(1200);
  await click('.inv-card .inv-btn:text-is("×10")');
  await wait(1500);
  await page.keyboard.press('Escape');
  await wait(500);

  // ════ 8. Quests: claim with a celebration ════
  await caption('Quests reward every feature', 'deliver, claim, celebrate');
  await v((v) => {
    const s = v.state;
    s.revealed.quests = true;
    s.skills.problems = 1;
    s.skillRev++;
    s.quests = { active: {}, done: {} };
    v.game.fillBoard();
  });
  await wait(400);
  await tab('Quests');
  await wait(1600);
  await shot('08-quests');
  await click('.quest-btn:visible');
  await wait(700);
  await shot('08-celebrate');
  await wait(2100);
  // A second one comes due while you watch: Pulse reaches level 2.
  await v((v) => (v.state.pulseLevel = 2));
  await wait(1400);
  if (await page.locator('.quest-btn:visible').count()) {
    await click('.quest-btn:visible');
    await wait(2800);
  }
  await shot('08-claimed');

  // ════ 9. The Log keeps every announcement ════
  await caption('Nothing is missed', 'the Log keeps every reveal, discovery and proof');
  await tab('Log');
  await wait(1200);
  await shot('09-log');
  const log = (await page.locator('.log-list').boundingBox())!;
  await glide(log.x + log.width / 2, log.y + 120);
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, 70);
    await wait(260);
  }
  await wait(900);
  await tab('Build');
  await wait(600);

  // ════ 10. The Hypersphere ════
  // Clear the plane first: whole stacks dissolve at once, and the higher forms are left orbiting.
  await caption('Dissolve the plane', 'everything flows back as Insight ◇');
  await v((v) => {
    const s = v.state;
    Object.assign(s.shapes, { tesseract: 6, cell24: 5, cell600: 3 });
    s.stats.built.cell600 = 2;
    s.energy = 4e13;
  });
  for (const id of ['line', 'triangle', 'square', 'pentagon', 'hexagon', 'tetrahedron', 'octahedron']) {
    await v((v, id) => v.game.sell(id, Infinity), id);
    await wait(420);
  }
  await wait(1600);
  await caption('Toward the Hypersphere');
  c = await center();
  await wait(600);
  await build('hypersphere', 7);
  await glide(c.x + 220, c.y + 160, 0.6);
  await wait(7600);
  await shot('10-hypersphere');
  await caption('Vertex');
  await wait(4200);
});
