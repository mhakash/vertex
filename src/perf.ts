/**
 * Lightweight runtime performance counters, always on (a few adds per frame).
 * Read them from the dev panel, or from the console / `npm run perf` via
 * `window.vertexPerf`. "work" is the JS time our own frame callback takes;
 * style/layout/paint/GPU time comes on top and is what `npm run perf` measures.
 */
const WINDOW_SEC = 1;

class Perf {
  /** Frames rendered since page load (the perf script diffs this). */
  frames = 0;
  /** Frames per second over the last window. */
  fps = 0;
  /** Average and worst JS work per frame (ms) over the last window. */
  workAvg = 0;
  workMax = 0;

  private n = 0;
  private sum = 0;
  private max = 0;
  private t0 = performance.now();

  frame(workMs: number): void {
    this.frames++;
    this.n++;
    this.sum += workMs;
    if (workMs > this.max) this.max = workMs;
    const now = performance.now();
    const span = (now - this.t0) / 1000;
    if (span >= WINDOW_SEC) {
      this.fps = this.n / span;
      this.workAvg = this.sum / this.n;
      this.workMax = this.max;
      this.n = this.sum = this.max = 0;
      this.t0 = now;
    }
  }
}

export const perf = new Perf();
Object.assign(window, { vertexPerf: perf });
