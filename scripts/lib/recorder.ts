/**
 * Shared harness for the demo videos (scripts/demo*.ts): starts Vite and headless Chrome
 * with a fresh profile, records frames (Chrome's screencast) and the game's own sound
 * (every Web Audio connection to the speakers is mirrored into a MediaRecorder), runs a
 * scripted tour, then merges both into an MP4 with ffmpeg.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'vite';
import { chromium, type Page } from 'playwright-core';

export const OUT = '.demo';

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

/**
 * A visible cursor: headless Chrome draws none, so viewers couldn't tell what was clicked.
 * A soft dot follows the mouse and rings out on every press.
 */
const CURSOR = () => {
  addEventListener('DOMContentLoaded', () => {
    const dot = document.createElement('div');
    dot.id = 'demo-cursor';
    document.body.append(dot);
    const put = (e: MouseEvent) => (dot.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`);
    addEventListener('mousemove', put, { capture: true, passive: true });
    addEventListener(
      'mousedown',
      (e) => {
        put(e);
        dot.classList.add('down');
        const ring = document.createElement('div');
        ring.className = 'demo-click';
        ring.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
        document.body.append(ring);
        setTimeout(() => ring.remove(), 700);
      },
      { capture: true },
    );
    addEventListener('mouseup', () => dot.classList.remove('down'), { capture: true });
  });
};

const DEMO_CSS = `
  #btn-dev, #dev-panel { display: none !important; }
  #demo-cap { position: fixed; left: 50%; top: 104px; transform: translateX(-50%); z-index: 300;
    font: 500 21px/1.2 system-ui, sans-serif; letter-spacing: .16em; text-transform: uppercase;
    color: #e8f4ff; text-shadow: 0 0 18px rgba(140,190,255,.55); opacity: 0; transition: opacity .6s;
    pointer-events: none; white-space: nowrap; text-align: center; }
  #demo-cap small { display: block; margin-top: 8px; font-size: 13px; letter-spacing: .12em; opacity: .7; text-transform: none; }
  #demo-cap.on { opacity: .94; }
  #demo-cursor { position: fixed; left: -9px; top: -9px; width: 18px; height: 18px; border-radius: 50%;
    z-index: 400; pointer-events: none; transform: translate(-100px, -100px);
    background: radial-gradient(circle, rgba(255,255,255,.95) 0 3px, rgba(170,210,255,.35) 4px, rgba(170,210,255,0) 9px);
    box-shadow: 0 0 0 1.5px rgba(220,235,255,.55); transition: width .12s, height .12s, left .12s, top .12s; }
  #demo-cursor.down { width: 14px; height: 14px; left: -7px; top: -7px; }
  .demo-click { position: fixed; left: -4px; top: -4px; width: 8px; height: 8px; border-radius: 50%;
    z-index: 399; pointer-events: none; border: 1.5px solid rgba(200,225,255,.9);
    animation: demo-click .65s ease-out forwards; }
  @keyframes demo-click { to { scale: 6; opacity: 0; } }`;

export interface Tour {
  page: Page;
  W: number;
  H: number;
  wait(ms: number): Promise<void>;
  /** Run `fn(window.vertex, arg)` in the page (the dev console handle: state, game, eco). */
  v<T, A = undefined>(fn: (v: any, arg: A) => T, arg?: A): Promise<T>;
  /** Big caption at the top; `sub` is a smaller second line. Empty text hides it. */
  caption(text: string, sub?: string): Promise<void>;
}

export interface RecordOptions {
  name: string;
  width?: number;
  height?: number;
  /** Device pixel ratio: renders the same layout with sharper pixels. */
  scale?: number;
}

export async function record(opts: RecordOptions, tour: (t: Tour) => Promise<void>): Promise<void> {
  const W = opts.width ?? 1280;
  const H = opts.height ?? 720;
  const scale = opts.scale ?? 1;
  mkdirSync(OUT, { recursive: true });

  const server = await createServer({ server: { port: 0, strictPort: false }, logLevel: 'error' });
  await server.listen();
  const url = server.resolvedUrls!.local[0];

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: scale });
  // tsx compiles with keepNames, so functions sent to the page as source call esbuild's `__name` helper.
  await context.addInitScript({ content: 'window.__name = (f) => f;' });
  await context.addInitScript(AUDIO_TAP);
  await context.addInitScript(CURSOR);
  const page = await context.newPage();

  /** Frames from Chrome's screencast (JPEG + wall-clock time), written to disk as they arrive. */
  const FRAMES = `${OUT}/frames-${opts.name}`;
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

  const t: Tour = {
    page,
    W,
    H,
    wait: (ms) => page.waitForTimeout(ms),
    v: (fn, arg) => page.evaluate(`(${fn.toString()})(window.vertex, ${JSON.stringify(arg ?? null)})`) as Promise<any>,
    caption: (text, sub = '') =>
      page.evaluate(
        ([t, s]) => {
          let c = document.getElementById('demo-cap');
          if (!c) {
            c = document.createElement('div');
            c.id = 'demo-cap';
            document.body.append(c);
          }
          c.classList.remove('on');
          const el = c;
          setTimeout(
            () => {
              el.textContent = t;
              if (s) {
                const sm = document.createElement('small');
                sm.textContent = s;
                el.append(sm);
              }
              if (t) el.classList.add('on');
            },
            t ? 350 : 0,
          );
        },
        [text, sub],
      ),
  };

  let tStart = 0;
  try {
    await page.goto(url);
    await page.addStyleTag({ content: DEMO_CSS });
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 90,
      maxWidth: W * scale,
      maxHeight: H * scale,
      everyNthFrame: 1,
    });
    await t.wait(600);
    tStart = Date.now();
    await tour(t);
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
    const rel = (f: string) => f.slice(OUT.length + 1);
    const list = shown
      .map((f, i) => `file '${rel(f.file)}'\nduration ${(((shown[i + 1]?.t ?? tEnd) - f.t) / 1000).toFixed(4)}`)
      .join('\n');
    const listFile = `${OUT}/frames-${opts.name}.txt`;
    writeFileSync(listFile, `${list}\nfile '${rel(shown[shown.length - 1].file)}'\n`);
    const t0 = shown[0].t;
    const out = `${OUT}/${opts.name}.mp4`;
    const dur = ((tEnd - t0) / 1000).toFixed(2);
    const args = ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile];
    if (audio) {
      writeFileSync(`${OUT}/${opts.name}.webm`, Buffer.from(audio.b64, 'base64'));
      // The audio starts at the first sound: place it on the trimmed video timeline.
      const delayMs = Math.max(0, Math.round(audio.start - t0));
      args.push(
        '-i', `${OUT}/${opts.name}.webm`,
        '-filter_complex', `[1:a]adelay=${delayMs}|${delayMs},apad,loudnorm=I=-18:TP=-1.5:LRA=11,afade=t=out:st=${(Number(dur) - 2).toFixed(2)}:d=2[a]`,
        '-map', '0:v', '-map', '[a]', '-c:a', 'aac', '-b:a', '192k',
      );
    }
    const fadeOut = (Number(dur) - 1.5).toFixed(2);
    args.push('-vf', `fade=t=in:d=0.6,fade=t=out:st=${fadeOut}:d=1.5`);
    args.push('-t', dur, '-r', '30', '-c:v', 'libx264', '-crf', '18', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-shortest', out);
    execFileSync('ffmpeg', args, { stdio: 'inherit' });
    rmSync(FRAMES, { recursive: true, force: true });
    rmSync(listFile, { force: true });
    console.log(`${audio ? 'with' : 'WITHOUT'} sound · ${shown.length} frames (${(shown.length / Number(dur)).toFixed(1)} fps) · ${dur}s → ${out}`);
    if (errors.length) console.log('page errors:', errors.join(' | '));
  }
}
