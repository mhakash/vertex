# Pitfalls learned (don't repeat)

## Performance, heat, iPad
- Low-end target: the owner's **iPad 6th gen (2018, A10, 2 GB RAM)**. Desktop Chrome / `npm run perf` don't show its costs; profile with the dev panel's "Lattice parts" switches and "worst frame gap".
- SVG filters re-render whenever anything inside moves. Never a filter per stage layer/instance: all glow goes inside the one `glow-stage` group. No endless CSS `filter`/`drop-shadow` animations. Run `npm run perf` before/after visual changes.
- Lattice on Safari: no SVG filters (`drop-shadow`, `url(#…)`) in the tree (CPU on every nearby repaint); glow via stroke width/opacity. No `stroke-dasharray` on long paths like ring guides (~800 ms stalls).
- Don't toggle `display`/`hidden` on overlay elements during play; use `visibility`/`opacity` so they keep their layer.
- Don't read layout (`getBoundingClientRect`, `offsetWidth`) in per-frame code; cache on open/resize or use `ResizeObserver`.

## Layout
- `#panels` is `display: contents` on wide screens (three grid columns) and the single scroll area under a pinned stage at ≤900px.
- The stage always spans the whole layout *under* the panels, which fade into it (`--inv-w`/`--menu-w` offset the SVG center). ≥901px: desktop + tablet landscape (slimmer panels ≤1280px); ≤900px: menu sheet with Build/Forms tabs (`#sheet-tabs`, once both revealed).
- The constructor is pinned: `#menu` doesn't scroll, `#tab-content` does (and `#inventory` in the tabbed phone sheet). Slots are chips (container query stacks them when narrow); 6 must fit one row on a phone.
- No `backdrop-filter` (blurs the animated stage on the CPU each frame). Don't make `#layout` or the page scroll on small screens: the stage stays visible.
- z-index: Lattice 50, toasts 80, dev panel 100.

## UI and text
- Scrollbars are hidden everywhere (`scrollbar-width: none` + `::-webkit-scrollbar`); scroll areas still need `overflow-y: auto`. Don't add visible scrollbars back.
- Android Chrome paints a tap-highlight box over the tapped element (the whole stage SVG): keep `-webkit-tap-highlight-color: transparent` on `html`.
- iOS renders ✳ ⚡ etc. as colour emoji unless followed by U+FE0E: use `glyph()` (`ui/dom.ts`) or an SVG icon.
- Changing numbers in buttons need a fixed width, not just `tabular-nums` (string length changes).
- Toasts capped at 4; bulk actions (dev tools, reveal all) can spam them.
- Progress bars need per-frame updates + `jobProgress` interpolation, or they stutter at the 20 Hz tick.
- Rounding can produce "1000.0B": `fmt()` rolls over to the next suffix.

## Audio
- Chrome on Android doesn't count a touch `pointerdown` as a user gesture: unlock audio on `pointerup`/`touchend`/`click` too, or it stays silent.
- Low constant sine drones (55–165 Hz) sound like fan noise. >~1.2 kHz, triangle/square waves and fast attacks feel harsh. Cap ambient ranges (one version climbed to ~20 kHz with discoveries).
- Repeated build sounds pile up with many slots: automated starts are silent (`auto` flag), sounds throttled (`throttle()`).

## Economy and simulator
- Dots producing Energy made Energy unlimited; they produce 0.
- Reveals need several builds of the previous tier. A bot with no sensed goal must build toward the next reveal (`explore()` in `sim.ts`) or it stalls (with Euclid maxed, Triangles lose Energy vs their 3 Lines).
- The bot reserves only the goal's *direct* ingredients; reserving the recursive tree stopped it investing or selling and distorted conclusions.
