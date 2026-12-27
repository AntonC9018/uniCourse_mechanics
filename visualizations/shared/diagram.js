/* SVG diagram with MathML labels and draggable, keyboard-operable points.
   World space has its origin at the view's (ox, oy) pixel, y up, and `unit` pixels per unit. */
const Diagram = (() => {
  const TAU = Math.PI * 2;
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const wrapAngle = (a) => a - TAU * Math.round(a / TAU);
  const polar = (a, r = 1) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });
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
      paren: (x) => `<mrow><mo stretchy="false">(</mo>${x}<mo stretchy="false">)</mo></mrow>`,
      frac: (a, b, color = "") => `<mfrac class="${color}"><mrow>${a}</mrow><mrow>${b}</mrow></mfrac>`,
      render: (x) => `<math displaystyle="true">${x}</math>`,
    };
  })();

  /** options: { view(w, h) -> {ox, oy, unit}, draw(diagram) } */
  function create(host, { view, draw }) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("aria-hidden", "true");
    host.append(svg);
    const labels = new Map(), handles = [];
    let markup = "", used = new Set(), taken = [];

    const g = {
      width: 0, height: 0, ox: 0, oy: 0, unit: 1,
      toPixel: (p) => ({ x: g.ox + p.x * g.unit, y: g.oy - p.y * g.unit }),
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
      /** Path data of an arc around the origin; the radius is in pixels. */
      arcPath(from, to, radius) {
        const p = (a) => `${g.ox + Math.cos(a) * radius} ${g.oy - Math.sin(a) * radius}`;
        return `M${p(from)}A${radius} ${radius} 0 ${Math.abs(to - from) > Math.PI ? 1 : 0} ${to > from ? 0 : 1} ${p(to)}`;
      },
      /** Reserves a disc that labels must stay off. */
      block(at, radius) {
        const p = g.toPixel(at);
        taken.push({ x: p.x, y: p.y, w: radius, h: radius });
      },
      /** Puts a label at the first free place, or the least crowded one. A place is a world point `at`;
          with `toward`, the label sits next to that point in that direction, `gap` pixels clear of it. */
      label(key, markupText, places, { opacity = 1, color = "" } = {}) {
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
            const ux = Math.cos(toward), uy = -Math.sin(toward);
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
      /** position() -> world point; drag(point); key(dx, dy) for arrow keys; describe() -> {value, text} */
      handle({ name, color, min, max, position, drag, key, describe }) {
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
          return { x: (e.clientX - r.left - g.ox) / g.unit, y: (g.oy - e.clientY + r.top) / g.unit };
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
        for (const type of ["pointerup", "pointercancel"]) el.addEventListener(type, () => { grip = null; });
        el.addEventListener("keydown", (e) => {
          const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
          if (!step) return;
          e.preventDefault();
          key(...step);
        });
        handles.push({ el, position, describe });
        host.append(el);
      },
      /** Nearest point that keeps a disc of `margin` pixels in the figure and `clearance` pixels off the origin. */
      keepInside(p, { margin, clearance }) {
        const m = margin / g.unit;
        const q = polar(Math.atan2(p.y, p.x), Math.max(clearance / g.unit, Math.hypot(p.x, p.y)));
        return {
          x: clamp(q.x, -g.ox / g.unit + m, (g.width - g.ox) / g.unit - m),
          y: clamp(q.y, (g.oy - g.height) / g.unit + m, g.oy / g.unit - m),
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
      const room = () => available - (shell.offsetHeight - host.offsetHeight) - 18; // 18: page padding, as in canvas.js
      root.toggleAttribute("data-tight", false);
      if (room() < min * 1.15) root.toggleAttribute("data-tight", true);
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
      running = step(Math.min(50, now - last));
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

  return { create, fitScreen, animator, math, clamp, wrapAngle, polar, smoothstep, format, reducedMotion };
})();
