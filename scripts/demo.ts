/**
 * Demo video — plays a scripted ~45 s tour of the game in headless Chrome and records
 * it with its sound to .demo/vertex-demo.mp4.
 *
 *   npm run demo
 *
 * Needs Google Chrome and ffmpeg (brew install ffmpeg). Fresh browser profile; never
 * touches your save. The sound is tapped from the
 * game's own Web Audio graph (everything connected to the speakers is also fed to a
 * MediaRecorder); frames come from Chrome's screencast. ffmpeg merges both.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import { chromium, type Page } from 'playwright-core';

const OUT = '.demo';
const W = 1280;
const H = 720;
mkdirSync(OUT, { recursive: true });

/** Runs in the page before the game: mirror every connection to the speakers into a recorder. */
const AUDIO_TAP = () => {
  const tap = { chunks: [] as Blob[], start: 0, rec: null as MediaRecorder | null };
  (window as any).__demoAudio = tap;
  const connect = AudioNode.prototype.connect as (...a: unknown[]) => unknown;
  (AudioNode.prototype as any).connect = function (this: AudioNode, dest: unknown, ...rest: unknown[]) {
    const r = connect.call(this, dest, ...rest);
    if (dest instanceof AudioDestinationNode) {
      const ctx = this.context as AudioContext & { __tap?: MediaStreamAudioDestinationNode };
      if (!ctx.__tap) {
        ctx.__tap = ctx.createMediaStreamDestination();
        const rec = new MediaRecorder(ctx.__tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 192000 });
        rec.ondataavailable = (e) => e.data.size && tap.chunks.push(e.data);
        rec.start(500);
        tap.rec = rec;
        tap.start = Date.now();
      }
      connect.call(this, ctx.__tap);
    }
    return r;
  };
};

/** A caption in the corner of the video (the game's own font and colors). */
const CAPTION_CSS = `
  #btn-dev, #dev-panel { display: none !important; }
  #demo-cap { position: fixed; left: 50%; top: 112px; transform: translateX(-50%); z-index: 200;
    font: 500 22px/1.2 system-ui, sans-serif; letter-spacing: .14em; text-transform: uppercase;
    color: #e8f4ff; text-shadow: 0 0 18px rgba(140,190,255,.55); opacity: 0; transition: opacity .6s;
    pointer-events: none; white-space: nowrap; }
  #demo-cap.on { opacity: .92; }`;

const server = await createServer({ server: { port: 0, strictPort: false }, logLevel: 'error' });
await server.listen();
const url = server.resolvedUrls!.local[0];

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const context = await browser.newContext({ viewport: { width: W, height: H } });
await context.addInitScript(AUDIO_TAP);
const page = await context.newPage();

/** Frames from Chrome's screencast (JPEG + wall-clock time), written to disk as they arrive. */
const FRAMES = `${OUT}/frames`;
rmSync(FRAMES, { recursive: true, force: true });
mkdirSync(FRAMES);
const frames: { file: string; t: number }[] = [];
const cdp = await context.newCDPSession(page);
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
  const file = `${FRAMES}/${String(frames.length).padStart(5, '0')}.jpg`;
  writeFileSync(file, Buffer.from(data, 'base64'));
  frames.push({ file, t: (metadata.timestamp ?? Date.now() / 1000) * 1000 });
  void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));

const wait = (ms: number) => page.waitForTimeout(ms);
/** Run `fn(window.vertex)` in the page (the dev console handle: state, game, eco). */
const v = <T>(fn: (v: any) => T) => page.evaluate(`(${fn.toString()})(window.vertex)`) as Promise<T>;
const caption = (text: string) =>
  page.evaluate((t) => {
    let c = document.getElementById('demo-cap');
    if (!c) {
      c = document.createElement('div');
      c.id = 'demo-cap';
      document.body.append(c);
    }
    c.classList.remove('on');
    const el = c;
    setTimeout(() => {
      el.textContent = t;
      if (t) el.classList.add('on');
    }, t ? 350 : 0);
  }, text);
const center = async (p: Page) => {
  const b = (await p.locator('#stage').boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const clickRow = async (sel: string) => {
  const row = page.locator(sel).first();
  if ((await row.isVisible()) && (await row.isEnabled())) await row.click({ timeout: 2000 }).catch(() => {});
};

let tStart = 0;
try {
  await page.goto(url);
  await page.addStyleTag({ content: CAPTION_CSS });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  await wait(600);
  tStart = Date.now();

  // ── 1. A single point (0–7 s) ──
  await caption('Begin with a single point');
  const c = await center(page);
  await page.mouse.move(c.x, c.y);
  for (let i = 0; i < 20; i++) {
    await page.mouse.click(c.x, c.y);
    await wait(i < 6 ? 330 : 200);
  }
  await wait(600);

  // ── 2. Build from the menu (7–15 s) ──
  await caption('Join points into shapes');
  await v((v) => {
    v.state.energy += 400;
    v.state.shapes.dot += 40;
    v.game.dev.speed = 5;
  });
  for (let i = 0; i < 6; i++) {
    await clickRow('.row-line');
    await wait(1050);
  }
  await v((v) => (v.game.dev.speed = 1));

  // ── 3. Ever more forms (15–24 s) ──
  await caption('Polygons, then solids');
  await v((v) => {
    const s = v.state;
    Object.assign(s.stats.built, { line: 40, triangle: 40, square: 24, pentagon: 6, hexagon: 4, tetrahedron: 3 });
    for (const n of ['closure', 'right_angle', 'five_fold', 'six_around_one', 'depth', 'volume', 'mirror']) s.skills[n] = 1;
    Object.assign(s.skills, { point_density: 1, rhythm: 2, compass: 1, euclid: 1 });
    s.skillRev++;
    Object.assign(s.shapes, { dot: 160, line: 30, triangle: 18, square: 10, pentagon: 6, hexagon: 4, tetrahedron: 3, cube: 2 });
    s.energy = 4e5;
    s.insight = 400;
  });
  await wait(1800);
  await clickRow('.row-cube');
  await wait(1400);
  for (let i = 0; i < 4; i++) {
    await page.mouse.click(c.x + (i % 2 ? 90 : -110), c.y + (i < 2 ? -70 : 80));
    await wait(450);
  }
  const sell = page.locator('.inv-triangle .btn-sell').first();
  for (let i = 0; i < 3; i++) {
    if (await sell.isVisible()) await sell.click();
    await wait(500);
  }
  await v((v) => v.game.completeBuilds());
  await wait(1600);

  // ── 4. The Lattice (24–35 s) ──
  await caption('The Lattice — prove new ideas');
  await page.locator('.lattice-btn').click();
  await wait(1300);
  const node = page.locator('.lat-node[data-node="point_density"]');
  let nb = (await node.boundingBox())!;
  await page.mouse.move(nb.x + nb.width / 2, nb.y + nb.height / 2, { steps: 12 });
  for (let i = 0; i < 6; i++) {
    await page.mouse.wheel(0, -120);
    await wait(90);
  }
  await wait(900);
  // A slow drag across the tree.
  await page.mouse.move(W * 0.55, H * 0.55);
  await page.mouse.down();
  await page.mouse.move(W * 0.4, H * 0.45, { steps: 40 });
  await page.mouse.up();
  await wait(700);
  nb = (await node.boundingBox())!;
  await page.mouse.click(nb.x + nb.width / 2, nb.y + nb.height / 2);
  await wait(1100);
  await v((v) => {
    v.state.energy = 1e8;
    v.state.insight = 1e5;
  });
  await page.locator('.ld-btn').click();
  await v((v) => (v.game.dev.speed = 6));
  await wait(2600);
  await v((v) => {
    v.game.completeBuilds();
    v.game.dev.speed = 1;
  });
  await wait(1500);
  await page.keyboard.press('Escape');
  await wait(250);
  await page.keyboard.press('Escape');
  await wait(400);

  // ── 5. Beyond the Sphere (35–46 s) ──
  await caption('Beyond the Sphere — into the fourth dimension');
  await v((v) => {
    const s = v.state;
    Object.assign(s.stats.built, {
      tetrahedron: 30, cube: 30, octahedron: 20, icosahedron: 20, dodecahedron: 10, circle: 10, sphere: 4,
      golden_spiral: 5, penrose: 5, koch: 5, sierpinski: 5, mandelbrot: 3, tesseract: 3, cell24: 2, cell600: 1,
    });
    Object.assign(s.shapes, {
      dot: 400, line: 70, triangle: 40, square: 22, pentagon: 14, hexagon: 10, tetrahedron: 8,
      cube: 6, octahedron: 5, icosahedron: 4, dodecahedron: 3, circle: 3, sphere: 1,
      golden_spiral: 3, penrose: 2, koch: 2, sierpinski: 2, mandelbrot: 1,
      tesseract: 2, cell24: 1, cell600: 1, hypersphere: 1,
    });
    s.energy = 3.9e12;
    s.insight = 1e6;
    v.game.checkReveals(); // the reveal chimes and toasts
    v.game.revealAll();
    v.game.dev.speed = 8;
  });
  await wait(1800);
  // One slot: start a build, finish it (its completion note), then the next.
  for (const id of ['sphere', 'tesseract', 'cell24']) {
    await clickRow(`.row-${id}`);
    await wait(900);
    await v((v) => v.game.completeBuilds());
    await wait(500);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    await page.mouse.click(c.x + Math.cos(a) * 150, c.y + Math.sin(a) * 110);
    await wait(550);
  }
  for (const id of ['line', 'square']) {
    const b = page.locator(`.inv-${id} .btn-sell`).first();
    if (await b.isVisible()) await b.click();
    await wait(600);
  }
  await v((v) => {
    v.game.completeBuilds(); // the build-complete notes
    v.game.dev.speed = 1;
  });
  await wait(2200);
  await caption('Vertex');
  await wait(4000);
} catch (e) {
  console.error('tour failed:', e);
} finally {
  const tEnd = Date.now();
  const audio = await page
    .evaluate(async () => {
      const tap = (window as any).__demoAudio;
      if (!tap?.rec) return null;
      await new Promise<void>((r) => {
        tap.rec.onstop = () => r();
        tap.rec.stop();
      });
      const buf = new Uint8Array(await new Blob(tap.chunks).arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return { b64: btoa(bin), start: tap.start as number };
    })
    .catch(() => null);
  await cdp.send('Page.stopScreencast').catch(() => {});
  await context.close();
  await browser.close();
  await server.close();

  // Frames arrive only when the page changes: hold each one until the next (concat durations).
  const shown = frames.filter((f) => f.t >= tStart - 50 && f.t <= tEnd);
  const list = shown
    .map((f, i) => `file '${f.file.slice(OUT.length + 1)}'\nduration ${(((shown[i + 1]?.t ?? tEnd) - f.t) / 1000).toFixed(4)}`)
    .join('\n');
  writeFileSync(`${OUT}/frames.txt`, `${list}\nfile '${shown[shown.length - 1].file.slice(OUT.length + 1)}'\n`);
  const t0 = shown[0].t;
  const out = `${OUT}/vertex-demo.mp4`;
  const dur = ((tEnd - t0) / 1000).toFixed(2);
  const args = ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${OUT}/frames.txt`];
  if (audio) {
    writeFileSync(`${OUT}/audio.webm`, Buffer.from(audio.b64, 'base64'));
    // The audio starts at the first click: place it on the trimmed video timeline.
    const delayMs = Math.max(0, Math.round(audio.start - t0));
    args.push('-i', `${OUT}/audio.webm`, '-filter_complex', `[1:a]adelay=${delayMs}|${delayMs},apad,loudnorm=I=-18:TP=-1.5:LRA=11,afade=t=out:st=${(Number(dur) - 2).toFixed(2)}:d=2[a]`, '-map', '0:v', '-map', '[a]', '-c:a', 'aac', '-b:a', '192k');
  }
  const fadeOut = (Number(dur) - 1.5).toFixed(2);
  args.push('-vf', `fade=t=in:d=0.6,fade=t=out:st=${fadeOut}:d=1.5`);
  args.push('-t', dur, '-r', '30', '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-shortest', out);
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
  rmSync(FRAMES, { recursive: true, force: true });
  console.log(`${audio ? 'with' : 'WITHOUT'} sound · ${shown.length} frames · ${dur}s → ${out}`);
  if (errors.length) console.log('page errors:', errors.join(' | '));
}
