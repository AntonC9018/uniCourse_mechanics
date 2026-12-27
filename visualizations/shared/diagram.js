/* Interactive lesson scenes: Diagram.scene() builds the page around one SVG diagram with MathML labels
   and draggable, keyboard-operable points. See ../README.md.
   World space has its origin at the view's (ox, oy) pixel, y up, and `unit` pixels per unit.
   With `down: true` in the view, y grows down, as in grid and screen space. */
const Diagram = (() => {
  const TAU = Math.PI * 2;
  const ENEMY_RADIUS = 18, PLAYER_RADIUS = 14; // px
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const wrapAngle = (a) => a - TAU * Math.round(a / TAU);
  const polar = (a, r = 1) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  const add = (a, b, scale = 1) => ({ x: a.x + b.x * scale, y: a.y + b.y * scale });
  const smoothstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const format = (x) => (Math.abs(x) < 0.005 ? 0 : x).toFixed(2).replace("-", "−");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const math = (() => {
    const id = (s, color = "") => `<mi class="${color}">${s}</mi>`;
    const accent = (s, mark, color) => `<mover accent="true" class="${color}"><mi>${s}</mi><mo stretchy="false">${mark}</mo></mover>`;
    return {
      id,
      op: (s) => `<mo>${s}</mo>`,
      unitVector: (s, color) => accent(s, "^", color),
      vector: (s, color) => accent(s, "→", color),
      length: (x, color = "") => `<mrow class="${color}"><mo stretchy="false">|</mo>${x}<mo stretchy="false">|</mo></mrow>`,
      cos: (x, color = "") => `<mrow class="${color}"><mi>cos</mi><mo>&#8289;</mo>${x}</mrow>`,
      component: (s, axis, color = "") => `<msub class="${color}"><mi>${s}</mi><mi>${axis}</mi></msub>`,
      /** Two pieces of markup above each other, as a column vector. */
      column: (x, y, color = "") => `<span class="column ${color}"><span>${x}</span><span>${y}</span></span>`,
      paren: (x) => `<mrow><mo stretchy="false">(</mo>${x}<mo stretchy="false">)</mo></mrow>`,
      frac: (a, b, color = "") => `<mfrac class="${color}"><mrow>${a}</mrow><mrow>${b}</mrow></mfrac>`,
      render: (x) => `<math displaystyle="true">${x}</math>`,
    };
  })();

  /** options: { view(w, h) -> {ox, oy, unit, down}, draw(diagram) } */
  function create(host, { view, draw }) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("aria-hidden", "true");
    host.append(svg);
    const labels = new Map(), handles = [];
    let markup = "", used = new Set(), taken = [];

    const g = {
      width: 0, height: 0, ox: 0, oy: 0, unit: 1, down: false,
      /** Turns world y into pixel y, which grows down, and back. */
      flip: (y) => (g.down ? y : -y),
      toPixel: (p) => ({ x: g.ox + p.x * g.unit, y: g.oy + g.flip(p.y) * g.unit }),
      add(svgMarkup) { markup += svgMarkup; },
      line(a, b, color, width, extra = "") {
        a = g.toPixel(a); b = g.toPixel(b);
        g.add(`<path d="M${a.x} ${a.y}L${b.x} ${b.y}" stroke="var(--${color})" stroke-width="${width}" fill="none" ${extra}/>`);
      },
      /** `gap` stops the arrow that many pixels short of `to`. */
      arrow(from, to, color, { width = 3.5, head = 14, gap = 0, opacity = 1 } = {}) {
        const a = g.toPixel(from), b = g.toPixel(to), full = Math.hypot(b.x - a.x, b.y - a.y), length = full - gap;
        if (length <= 1) return;
        head = Math.min(head, length);
        const ux = (b.x - a.x) / full, uy = (b.y - a.y) / full, half = head * 0.46;
        const tx = a.x + ux * length, ty = a.y + uy * length, nx = tx - ux * head, ny = ty - uy * head;
        g.add(`<g opacity="${opacity}"><path d="M${a.x} ${a.y}L${nx} ${ny}" stroke="var(--${color})" stroke-width="${width}"/>
          <path d="M${tx} ${ty}L${nx - uy * half} ${ny + ux * half}L${nx + uy * half} ${ny - ux * half}Z" fill="var(--${color})"/></g>`);
      },
      /** Path data of an arc around `center`; the radius is in pixels. */
      arcPath(from, to, radius, center = { x: 0, y: 0 }) {
        const c = g.toPixel(center), p = (a) => `${c.x + Math.cos(a) * radius} ${c.y - Math.sin(a) * radius}`;
        return `M${p(from)}A${radius} ${radius} 0 ${Math.abs(to - from) > Math.PI ? 1 : 0} ${to > from ? 0 : 1} ${p(to)}`;
      },
      /** Lines at whole units, with stronger axes through the origin. */
      grid() {
        let d = "";
        for (let x = Math.ceil(-g.ox / g.unit); x * g.unit < g.width - g.ox; x++) if (x) d += `M${g.ox + x * g.unit} 0V${g.height}`;
        for (let y = Math.ceil(-g.oy / g.unit); y * g.unit < g.height - g.oy; y++) if (y) d += `M0 ${g.oy + y * g.unit}H${g.width}`;
        g.add(`<path d="${d}" stroke="var(--line)" opacity=".4"/>
          <path d="M${g.ox} 0V${g.height}M0 ${g.oy}H${g.width}" stroke="var(--line)" stroke-width="1.5"/>`);
      },
      /** x first, then y: how to get from one point to another along the axes. */
      legs(from, to, color, opacity = 1) {
        if (!opacity) return;
        const corner = { x: to.x, y: from.y }, style = `stroke-dasharray="5 4" opacity="${opacity}"`;
        g.line(from, corner, color, 2.5, style);
        g.line(corner, to, color, 2.5, style);
      },
      /** The open circle that marks a draggable point. */
      knob(at, { color = "ink", opacity = 1 } = {}) {
        const p = g.toPixel(at);
        g.add(`<circle cx="${p.x}" cy="${p.y}" r="6" fill="var(--bg)" stroke="var(--${color})" stroke-width="2.5" opacity="${opacity}"/>`);
      },
      /** `look` turns the enemy, `gaze` its pupils. */
      enemy(at, look, gaze = look, { opacity = 1 } = {}) {
        const e = g.toPixel(at), pupil = polar(gaze, 1.7);
        const eyes = [0.55, -0.55].map((a) => {
          const q = polar(look + a, 10.5);
          return `<circle cx="${e.x + q.x}" cy="${e.y - q.y}" r="4" fill="#fff"/>
            <circle cx="${e.x + q.x + pupil.x}" cy="${e.y - q.y - pupil.y}" r="2" fill="#15181e"/>`;
        }).join("");
        g.add(`<g opacity="${opacity}"><circle cx="${e.x}" cy="${e.y}" r="${ENEMY_RADIUS}" fill="var(--enemy)"/>${eyes}</g>`);
      },
      /** A disc `radius` pixels wide with a letter; `soft` makes it a see-through copy. */
      disc(at, color, { radius = PLAYER_RADIUS, text = "", soft = false, opacity = 1 } = {}) {
        const p = g.toPixel(at);
        g.add(`<circle cx="${p.x}" cy="${p.y}" r="${radius}" fill="var(--${color})" fill-opacity="${soft ? 0.2 : 1}"
          stroke="var(--${color})" stroke-width="${soft ? 2 : 0}" opacity="${opacity}"/>`);
        if (text) g.text(at, text, { color: "on-player", size: Math.min(17, radius * 1.2), italic: true, opacity });
      },
      /** Plain text in the picture, for numbers and letters that belong to it; dx and dy are in pixels. */
      text(at, text, { color = "dim", size = 13, dx = 0, dy = 0, anchor = "middle", italic = false, bold = false, opacity = 1 } = {}) {
        const p = g.toPixel(at);
        g.add(`<text x="${p.x + dx}" y="${p.y + dy}" dy=".35em" text-anchor="${anchor}" font-size="${size}" fill="var(--${color})" opacity="${opacity}"
          ${italic ? `font-family="serif" font-style="italic"` : ""} ${bold ? `font-weight="700"` : ""}>${text}</text>`);
      },
      /** A filled rectangle between two world points. */
      box(from, to, color, { fill = 0.25, stroke = 0, inset = 0, corner = 0, opacity = 1, extra = "" } = {}) {
        const a = g.toPixel(from), b = g.toPixel(to);
        g.add(`<rect x="${Math.min(a.x, b.x) + inset}" y="${Math.min(a.y, b.y) + inset}" width="${Math.max(0, Math.abs(b.x - a.x) - 2 * inset)}" height="${Math.max(0, Math.abs(b.y - a.y) - 2 * inset)}"
          rx="${corner}" fill="var(--${color})" fill-opacity="${fill}" stroke="var(--${color})" stroke-width="${stroke}" opacity="${opacity}" ${extra}/>`);
      },
      /** `ring` is the opacity of the circle that shows the player is seen. */
      player(at, { ring = 0, opacity = 1 } = {}) {
        const p = g.toPixel(at);
        g.add(`<g opacity="${opacity}"><circle cx="${p.x}" cy="${p.y}" r="${PLAYER_RADIUS + 6}" fill="none" stroke="var(--player)" stroke-width="2.5" opacity="${ring}"/>
          <circle cx="${p.x}" cy="${p.y}" r="${PLAYER_RADIUS}" fill="var(--player)"/>
          <text x="${p.x}" y="${p.y + 5.5}" text-anchor="middle" font-family="serif" font-style="italic" font-size="17" fill="var(--on-player)">P</text></g>`);
      },
      /** Label places on both sides of the line between two points. */
      beside(from, to, gap = 6) {
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        return [0.5, 0.62, 0.38, 0.75].flatMap((s) => [1, -1].map((side) =>
          ({ at: add(from, add(to, from, -1), s), toward: angle + side * Math.PI / 2, gap })));
      },
      /** Whether the point is in the figure, `margin` pixels clear of its edge. */
      inside(at, margin) {
        const p = g.toPixel(at);
        return p.x >= margin && p.y >= margin && p.x <= g.width - margin && p.y <= g.height - margin;
      },
      /** Reserves a disc that labels must stay off. */
      block(at, radius) {
        const p = g.toPixel(at);
        taken.push({ x: p.x, y: p.y, w: radius, h: radius });
      },
      /** Puts a label at the first free place, or the least crowded one. A place is a world point `at`;
          with `toward`, the label sits next to that point in that direction, `gap` pixels clear of it. Without places, the label is hidden. */
      label(key, markupText, places, { opacity = 1, color = "" } = {}) {
        if (!places.length) return; // redraw() hides labels that aren't placed
        let el = labels.get(key);
        if (!el) {
          el = document.createElement("div");
          el.className = `label ${color}`;
          el.innerHTML = math.render(markupText);
          labels.set(key, el);
          host.insertBefore(el, handles[0]?.el ?? null);
        }
        used.add(key);
        const w = el.offsetWidth / 2 + 1, h = el.offsetHeight / 2 + 1;
        let best = null;
        for (const { at, toward, gap = 0 } of places) {
          const p = g.toPixel(at);
          if (toward !== undefined) {
            const ux = Math.cos(toward), uy = g.flip(Math.sin(toward));
            const reach = gap + Math.min(w / Math.max(Math.abs(ux), 1e-6), h / Math.max(Math.abs(uy), 1e-6));
            p.x += ux * reach; p.y += uy * reach;
          }
          const box = { x: clamp(p.x, w, g.width - w), y: clamp(p.y, h, g.height - h), w, h };
          const overlap = taken.reduce((sum, o) => sum +
            Math.max(0, Math.min(box.x + w, o.x + o.w) - Math.max(box.x - w, o.x - o.w)) *
            Math.max(0, Math.min(box.y + h, o.y + o.h) - Math.max(box.y - h, o.y - o.h)), 0);
          if (!best || overlap < best.overlap) best = { ...box, overlap };
          if (overlap === 0) break;
        }
        taken.push(best);
        el.style.opacity = opacity;
        el.style.transform = `translate(${best.x}px, ${best.y}px) translate(-50%, -50%)`;
      },
      /** position() -> world point; drag(point); key(dx, dy) for arrow keys; describe() -> {value, text};
          `suggest` marks the point the interaction hint demonstrates;
          drop() -> world point where the point glides when it is let go */
      handle({ name, color, min, max, position, drag, key, describe, drop, suggest = false }) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "handle";
        el.style.setProperty("--tone", `var(--${color})`);
        el.setAttribute("role", "slider");
        el.setAttribute("aria-label", name);
        el.setAttribute("aria-valuemin", min);
        el.setAttribute("aria-valuemax", max);
        let grip = null; // pointer offset from the point, so it doesn't jump on grab
        const pointer = (e) => {
          const r = host.getBoundingClientRect();
          return { x: (e.clientX - r.left - g.ox) / g.unit, y: g.flip(e.clientY - r.top - g.oy) / g.unit };
        };
        el.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          const m = pointer(e), p = position();
          grip = { x: p.x - m.x, y: p.y - m.y };
          el.setPointerCapture(e.pointerId);
        });
        el.addEventListener("pointermove", (e) => {
          if (!grip) return;
          const m = pointer(e);
          drag({ x: m.x + grip.x, y: m.y + grip.y });
        });
        for (const type of ["pointerup", "pointercancel"]) el.addEventListener(type, () => {
          if (!grip) return;
          grip = null;
          if (!drop) return;
          const from = position(), to = drop();
          let part = reducedMotion ? 1 : 0;
          const glide = () => {
            if (grip) return; // grabbed again
            part = Math.min(1, part + 0.12);
            drag(part === 1 ? to : add(from, add(to, from, -1), smoothstep(part)));
            if (part < 1) requestAnimationFrame(glide);
          };
          glide();
        });
        el.addEventListener("keydown", (e) => {
          const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
          if (!step) return;
          e.preventDefault();
          key(step[0], g.down ? -step[1] : step[1]);
        });
        // The site's interaction hint moves the point along with its hand.
        el.dataset.hint = "drag";
        el.toggleAttribute("data-hint-first", suggest);
        let rest = null;
        el.addEventListener("visualization-hint", ({ detail: { phase, dx, dy } }) => {
          if (phase === "start") rest = position();
          if (phase === "move") drag({ x: rest.x + dx / g.unit, y: rest.y + g.flip(dy) / g.unit });
        });
        handles.push({ el, position, describe });
        host.append(el);
      },
      /** Nearest point that keeps a disc of `margin` pixels in the figure and `clearance` pixels off `other`. */
      keepInside(p, { margin, clearance, other = { x: 0, y: 0 } }) {
        const m = margin / g.unit, dx = p.x - other.x, dy = p.y - other.y;
        const away = polar(Math.atan2(dy, dx), Math.max(clearance / g.unit, Math.hypot(dx, dy)));
        const q = { x: other.x + away.x, y: other.y + away.y };
        const top = g.flip(-g.oy) / g.unit, bottom = g.flip(g.height - g.oy) / g.unit;
        return {
          x: clamp(q.x, -g.ox / g.unit + m, (g.width - g.ox) / g.unit - m),
          y: clamp(q.y, Math.min(top, bottom) + m, Math.max(top, bottom) - m),
        };
      },
      redraw() {
        g.width = host.clientWidth; g.height = host.clientHeight;
        if (!g.width) return; // inside a closed <details>
        Object.assign(g, view(g.width, g.height));
        markup = ""; used = new Set(); taken = [];
        draw(g);
        svg.innerHTML = markup;
        for (const [key, el] of labels) if (!used.has(key)) el.style.opacity = 0;
        for (const { el, position, describe } of handles) {
          const p = g.toPixel(position()), { value, text } = describe();
          el.style.transform = `translate(${p.x}px, ${p.y}px)`;
          el.setAttribute("aria-valuenow", Math.round(value));
          el.setAttribute("aria-valuetext", text);
        }
      },
    };
    new ResizeObserver(() => g.redraw()).observe(host);
    return g;
  }

  /** Sizes the figure so the whole scene fits the free screen height. In a lesson, lesson-embed.js sends that height. */
  function fitScreen(host, { min, max }) {
    const root = document.documentElement, shell = host.closest(".viz-shell");
    const embedded = root.dataset.embed === "1";
    root.toggleAttribute("data-fit-screen", true);
    let available = 0;
    const fit = () => {
      if (!available || !shell.offsetHeight) return;
      const room = () => available - (shell.offsetHeight - host.offsetHeight) - 18; // 18: page padding, as in bridge.js
      root.toggleAttribute("data-tight", false);
      if (room() < 190) root.toggleAttribute("data-tight", true);
      host.style.height = `${clamp(Math.floor(room()), min, max)}px`;
    };
    if (embedded) {
      addEventListener("message", (e) => {
        if (e.origin !== location.origin || e.data?.type !== "scene:available-height" || e.data.height === available) return;
        available = e.data.height;
        fit();
      });
    } else {
      // Only a width change counts: a phone's toolbar sliding away must not resize the picture.
      let width = 0;
      const measure = () => { if (innerWidth !== width) { width = innerWidth; available = innerHeight; fit(); } };
      addEventListener("resize", measure);
      addEventListener("DOMContentLoaded", measure);
    }
    new ResizeObserver(fit).observe(shell);
  }

  /** Runs step(dt) every frame until it returns false; the returned function wakes it again. */
  function animator(step) {
    let last = 0, running = false;
    const frame = (now) => {
      running = step(clamp(now - last, 0, 50)); // a frame can be stamped earlier than the wake-up
      last = now;
      if (running) requestAnimationFrame(frame);
    };
    return () => {
      if (running) return;
      running = true;
      last = performance.now();
      requestAnimationFrame(frame);
    };
  }

  /** Moves `value` towards `target`; returns `target` itself on arrival. */
  const approach = (value, target, dt) =>
    reducedMotion || Math.abs(target - value) < 0.01 ? target : value + (target - value) * (1 - Math.exp(-dt / 70));

  /** Links the term buttons in `formula` to one fixed explanation slot with ‹ › buttons.
      terms: { key: { name, parts, formula, text } }, in reading order; `parts` is what a term highlights.
      wake() must lead to step(dt) calls, which fade `visibility`. */
  function explainer({ terms, formula, explanation, wake }) {
    const parts = [...new Set(Object.values(terms).flatMap((term) => term.parts))];
    const keys = Object.keys(terms), buttons = formula.querySelectorAll("[data-term]");
    // Browsers break lines between a formula and the comma or full stop after it.
    const unbroken = (text) => text.replace(/<math(?:(?!<math)[^])*?<\/math>[.,:;]/g, `<span class="together">$&</span>`);
    // All explanations share one grid cell, so its height never changes.
    explanation.innerHTML = `<button type="button" class="step" aria-label="Previous explanation">‹</button>
      <div class="stack" aria-live="polite">${keys.map((key) => `<div data-explains="${key}">
        <div class="explained">${math.render(terms[key].formula)}</div><p>${unbroken(terms[key].text)}</p></div>`).join("")}</div>
      <button type="button" class="step" aria-label="Next explanation">›</button>`;

    let current = keys[0]; // explanation on show
    let hovered = null;    // term under the mouse
    let pinned = false;    // whether `current` is highlighted in the picture
    const visibility = Object.fromEntries(parts.map((p) => [p, 1]));
    const focus = () => hovered ?? (pinned ? current : null);

    function sync() {
      const shown = hovered ?? current;
      for (const el of explanation.querySelectorAll("[data-explains]")) el.classList.toggle("shown", el.dataset.explains === shown);
      for (const el of buttons) {
        el.classList.toggle("shown", el.dataset.term === shown);
        el.setAttribute("aria-pressed", pinned && el.dataset.term === current);
      }
      wake();
    }
    const select = (key) => { pinned = !(pinned && key === current); current = key; sync(); };
    for (const el of buttons) {
      const key = el.dataset.term;
      // Only a mouse that moves: after a reload it may just rest on a symbol.
      el.addEventListener("pointermove", (e) => {
        if (e.pointerType === "mouse" && hovered !== key && (e.movementX || e.movementY)) { hovered = key; sync(); }
      });
      el.addEventListener("pointerleave", () => { hovered = null; sync(); });
      el.addEventListener("click", () => select(key));
    }
    explanation.querySelectorAll(".step").forEach((el, i) => el.addEventListener("click", () => {
      const next = keys.indexOf(current) + (i ? 1 : -1);
      pinned = false;
      select(keys[(next + keys.length) % keys.length]);
    }));
    document.addEventListener("pointerdown", (e) => {
      if (pinned && !e.target.closest("[data-term], .handle, .explanation")) { pinned = false; sync(); }
    });

    return {
      visibility, focus, sync,
      /** Fades the parts; returns whether it needs more frames. */
      step(dt) {
        let moving = false;
        for (const part of parts) {
          const target = !focus() || terms[focus()].parts.includes(part) ? 1 : 0.15;
          visibility[part] = approach(visibility[part], target, dt);
          moving ||= visibility[part] !== target;
        }
        return moving;
      },
    };
  }

  /** A demonstration that plays once when `host` comes into view: play(t) with t from 0 to 1. stop() ends it.
      It is over before the site's interaction hint starts, after 4 seconds. */
  function intro(host, { delay = 500, length = 2600, ease = smoothstep, play, wake }) {
    let time = Infinity;
    if (!reducedMotion) {
      const seen = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        seen.disconnect();
        if (time === Infinity) { time = 0; wake(); }
      }, { threshold: 0.6 });
      seen.observe(host);
    }
    return {
      stop() { time = -Infinity; },
      step(dt) {
        if (!(time >= 0 && time < delay + length)) return false;
        time += dt;
        play(ease(clamp((time - delay) / length, 0, 1)));
        return true;
      },
    };
  }

  /** The row with a play button and a bar to drag through time; with `steps`, also a button for one step.
      `play` is described at scene(); change(t) shows the moment t, from 0 to 1. */
  function timeline(el, { play: { length = 3000, steps, pace = 700, get }, change, wake, onUse }) {
    const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}" fill="currentColor"/></svg>`;
    const PLAY = icon("M7 4.5v15l12-7.5z"), PAUSE = icon("M6.5 5h4v14h-4zM13.5 5h4v14h-4z");
    el.innerHTML = `<button type="button" class="play"></button><input type="range" min="0" max="1" step="any" aria-label="Time">
      ${steps ? `<button type="button" class="next" aria-label="One step">${icon("M5 4.5v15l10-7.5zM16 5h3v14h-3z")}</button>` : ""}`;
    const button = el.querySelector(".play"), bar = el.querySelector("input");
    let time = 1, goal = null; // goal: where the playing stops
    const now = () => get?.() ?? time, count = () => Math.max(1, steps?.() ?? 1);
    const show = (t) => { time = t; change(t); };
    const run = (to) => { goal = to; sync(); wake(); };
    let playing = null;
    function sync() {
      bar.value = now();
      bar.style.setProperty("--part", now());
      if (playing === (goal !== null)) return;
      playing = goal !== null;
      button.innerHTML = playing ? PAUSE : PLAY;
      button.setAttribute("aria-label", playing ? "Pause" : "Play");
    }
    const use = (action) => () => { onUse(); action(); };
    button.addEventListener("click", use(() => {
      if (goal !== null) { goal = null; sync(); return; }
      show(now() >= 0.999 ? 0 : now());
      run(1);
    }));
    el.querySelector(".next")?.addEventListener("click", use(() => {
      const n = count(), from = now() >= 0.999 ? 0 : now();
      show(from);
      run(Math.min(1, (Math.floor(from * n + 0.001) + 1) / n));
    }));
    bar.addEventListener("input", use(() => { goal = null; show(Number(bar.value)); }));
    return {
      sync, show,
      /** Back to the finished picture, for when something else in it is changed. */
      rest() { goal = null; if (!get) show(1); },
      step(dt) {
        if (goal === null) return false;
        const t = Math.min(goal, now() + dt / (steps ? pace * count() : length));
        if (t === goal) goal = null;
        show(t);
        return goal !== null;
      },
    };
  }

  /** Builds the page of a scene and runs it. Options:
      terms        { key: { name, parts, formula, text } }, see explainer()
      formula      (term, value, point) -> markup. term(key, symbol) is a symbol that opens its explanation;
                   value(key, { color, widest }) is a cell showing values()[key]. `widest` is its longest text:
                   the cell is always that wide, so nothing moves when the number changes. point(name, color, widest) is
                   a column vector of two such cells, "0.00" wide by default; a minus hangs into the padding. It shows
                   the values name + "x" and name + "y"
      values       () -> { key: text }
      verdict      () -> text of the line below the formula (optional)
      view, draw   see create(); draw(g, show, faded) gets the opacity of each part, and the values of `fades`
      fades        { key: (focus) -> boolean }: values that glide to 1 while true, else to 0; focus = highlighted term
      intro        (t) -> changes the state, for t from 0 to 1: a demonstration that plays once
      play         { set, length, steps, pace, get }: adds a play button and a time bar, for scenes about something that happens over
                   time. set(t) changes the state to the moment t; 1 is the finished picture, which any drag returns to.
                   It takes `length` ms, or `pace` ms for each of steps() steps. get() -> t is for scenes where a
                   point stands for the time. Without `intro`, it also plays once at the start
      Returns { figure, handle, start }: add the points with handle(), then call start(). */
  function scene({ terms, formula, values, verdict, view, draw, fades = {}, intro: open, play }) {
    const shell = document.createElement("main");
    shell.className = "viz-shell";
    shell.innerHTML = `<div class="diagram"></div>
      ${play ? `<div class="timeline"></div>` : ""}
      <div class="formula"></div>
      ${verdict ? `<p class="verdict"></p>` : ""}
      <section class="explanation" aria-label="Explanation"></section>`;
    document.body.prepend(shell);
    const find = (selector) => shell.querySelector(selector);
    const host = find(".diagram"), formulaEl = find(".formula"), verdictEl = find(".verdict");

    const value = (key, { color = "", widest = "" } = {}) =>
      `<span class="value ${color}"><span data-value="${key}"></span><span class="widest" aria-hidden="true">${widest}</span></span>`;
    formulaEl.innerHTML = formula(
      (key, symbol) => `<button type="button" class="term" data-term="${key}" data-hint="tap" aria-pressed="false" aria-label="${terms[key].name}">${symbol.startsWith("<span") ? symbol : math.render(symbol)}</button>`,
      value,
      (name, color = "", widest = "0.00") => math.column(value(name + "x", { widest }), value(name + "y", { widest }), color));
    const outputs = formulaEl.querySelectorAll("[data-value]");

    const faded = Object.fromEntries(Object.keys(fades).map((key) => [key, 0]));
    const figure = create(host, { view, draw: (g) => draw(g, explain.visibility, faded) });
    const wake = animator((dt) => {
      let moving = opening.step(dt);
      moving = time?.step(dt) || moving;
      moving = explain.step(dt) || moving;
      for (const key in fades) {
        const target = fades[key](explain.focus()) ? 1 : 0;
        faded[key] = approach(faded[key], target, dt);
        moving ||= faded[key] !== target;
      }
      figure.redraw();
      return moving;
    });
    const explain = explainer({ terms, formula: formulaEl, explanation: find(".explanation"), wake });
    const time = play && timeline(find(".timeline"), { play, wake, onUse: () => opening.stop(), change(t) { play.set(t); update(); } });
    const opening = open || !play ? intro(host, { wake, play(t) { open?.(t); update(); } })
      : intro(host, { wake, play: time.show, length: 2900, ease: (t) => t });
    fitScreen(host, { min: play ? 122 : 145, max: 420 });

    const write = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    function update() {
      const texts = values();
      for (const el of outputs) write(el, texts[el.dataset.value]);
      if (verdict) write(verdictEl, verdict());
      time?.sync();
      figure.redraw();
      wake();
    }
    const interact = (change) => (...args) => { opening.stop(); time?.rest(); change(...args); update(); };

    return {
      figure,
      /** Adds a draggable point, see handle() in create(). drag and key only change the state. */
      handle: (options) => figure.handle({ ...options, drag: interact(options.drag), key: interact(options.key) }),
      start() { explain.sync(); update(); },
    };
  }

  /** A resizable circle: its radius drawn as a dashed line with a point on the rim to drag.
      `circle` is the scene's state for it, { radius, angle }; the angle is where the point sits.
      Call draw() and label() inside the scene's draw, and addHandle() with the other points. */
  function radiusControl({ figure, handle }, { circle, center = () => ({ x: 0, y: 0 }), name, color = "a", min, max, step }) {
    /** The point keeps its direction, unless the figure's border is in the way. */
    const rim = () => {
      const at = (turn) => add(center(), polar(circle.angle + turn, circle.radius));
      return at([0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.2, -2.2, Math.PI].find((turn) => figure.inside(at(turn), 10)) ?? 0);
    };
    const resize = (radius) => { circle.radius = clamp(radius, min, max); };
    return {
      draw({ opacity, glow = 0 }) {
        const c = figure.toPixel(center()), edge = rim();
        figure.add(`<circle cx="${c.x}" cy="${c.y}" r="${circle.radius * figure.unit}" fill="var(--${color})" fill-opacity="${0.1 + 0.12 * glow}"
          stroke="var(--${color})" stroke-width="2.5" opacity="${opacity}"/>`);
        figure.line(center(), edge, color, 2, `stroke-dasharray="4 4" opacity="${opacity}"`);
        figure.knob(edge, { color, opacity });
        figure.block(edge, 8);
      },
      label(symbol, opacity) { figure.label(name, symbol, figure.beside(center(), rim()), { opacity }); },
      addHandle: () => handle({
        name, color, min, max, position: rim,
        drag(p) {
          const out = add(p, center(), -1);
          circle.angle = Math.atan2(out.y, out.x);
          resize(Math.hypot(out.x, out.y));
        },
        key: (x, y) => resize(circle.radius + (x + y) * step),
        describe: () => ({ value: circle.radius, text: format(circle.radius) }),
      }),
    };
  }

  /** A grid of cells with (0, 0) in the top-left corner and y down. `columns` and `rows` may change later;
      `extent` is the part of the plane to fit in the figure, and `margin` the pixels around it. */
  function board({ columns, rows, origin = { x: 0, y: 0 }, extent = { left: 0, top: 0, right: columns, bottom: rows },
    margin = { left: 24, top: 24, right: 24, bottom: 8 } }) {
    const b = {
      columns, rows,
      /** Views of several boards in one figure come from the first one. */
      view(w, h) {
        const across = extent.right - extent.left, along = extent.bottom - extent.top;
        const unit = Math.min((w - margin.left - margin.right) / across, (h - margin.top - margin.bottom) / along);
        return {
          unit, down: true,
          ox: margin.left + (w - margin.left - margin.right - across * unit) / 2 - extent.left * unit,
          oy: margin.top + (h - margin.top - margin.bottom - along * unit) / 2 - extent.top * unit,
        };
      },
      cell: (p) => ({ x: Math.floor(p.x), y: Math.floor(p.y) }),
      center: (cell) => ({ x: cell.x + 0.5, y: cell.y + 0.5 }),
      has: (cell) => cell.x >= 0 && cell.y >= 0 && cell.x < b.columns && cell.y < b.rows,
      keep: (p) => ({ x: clamp(p.x, 0.2, b.columns - 0.2), y: clamp(p.y, 0.2, b.rows - 0.2) }),
      /** The lines, with numbers along the top and the left side; the numbers of the cell `at` stand out. */
      draw(g, { at = null, numbers = true, colors = ["v", "a"], opacity = 1 } = {}) {
        const place = (x, y) => add(origin, { x, y });
        g.box(place(0, 0), place(b.columns, b.rows), "ink", { fill: 0.035, opacity });
        const line = (p, q) => g.line(p, q, "line", 1.5, `stroke-linecap="square" opacity="${opacity}"`);
        for (let x = 0; x <= b.columns; x++) line(place(x, 0), place(x, b.rows));
        for (let y = 0; y <= b.rows; y++) line(place(0, y), place(b.columns, y));
        if (!numbers) return;
        for (let x = 0; x < b.columns; x++) g.text(place(x + 0.5, 0), x, { dy: -12, color: at?.x === x ? colors[0] : "dim", bold: at?.x === x, opacity });
        for (let y = 0; y < b.rows; y++) g.text(place(0, y + 0.5), y, { dx: -12, color: at?.y === y ? colors[1] : "dim", bold: at?.y === y, opacity });
      },
      fill: (g, cell, color, options = {}) => g.box(add(origin, cell), add(origin, { x: cell.x + 1, y: cell.y + 1 }), color, { inset: 1.5, corner: 3, ...options }),
      /** A thing that sits in a cell. It follows the pointer, and glides to the middle of its cell when let go.
          `spot` is { point }; taken() -> the cells where it can't be left. */
      addToken({ handle }, { spot, name, color, suggest = false, taken = () => [] }) {
        const isFree = (cell) => b.has(cell) && !taken().some((other) => other.x === cell.x && other.y === cell.y);
        handle({
          name, color, suggest, min: 0, max: b.columns - 1, position: () => spot.point,
          drag(p) { spot.point = b.keep(p); },
          drop() {
            let best = null, least = Infinity;
            for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.columns; x++) {
              const c = b.center({ x, y }), away = Math.hypot(c.x - spot.point.x, c.y - spot.point.y);
              if (away < least && isFree({ x, y })) { best = c; least = away; }
            }
            return best;
          },
          key(x, y) {
            const cell = add(b.cell(spot.point), { x, y });
            if (isFree(cell)) spot.point = b.center(cell);
          },
          describe() { const cell = b.cell(spot.point); return { value: cell.x, text: `column ${cell.x}, row ${cell.y}` }; },
        });
      },
    };
    return b;
  }

  const integer = (x) => String(x).replace("-", "−");

  return { scene, radiusControl, board, integer, math, ENEMY_RADIUS, PLAYER_RADIUS, add, clamp, wrapAngle, polar, format };
})();
