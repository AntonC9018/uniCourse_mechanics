/* The orthographic camera: a part of the world on the left, and what the screen shows of it on the right.
   02_world_to_screen.html goes from left to right, 02_screen_to_world.html (`inverse`) from right to left.
   As in Unity, y grows upwards on both sides. */
function cameraScene({ inverse }) {
  const { math: m, add, clamp, format, integer } = Diagram;
  const WORLD = { x: 7, y: 5 }, SCREEN = { x: 320, y: 180 }, GAP = 0.9, WIDE = 5, FEWEST = 48, MOST = 100;
  const PIXEL = WIDE / SCREEN.x, LEFT = WORLD.x + GAP, LOW = (WORLD.y - SCREEN.y * PIXEL) / 2; // the screen in the figure
  // camera: the middle of the box; s: pixels per world unit; p: the point in the world
  const state = { camera: { x: 3.5, y: 2.5 }, s: 64, p: { x: 4.5, y: 3.2 } };
  const box = () => ({ x: SCREEN.x / state.s, y: SCREEN.y / state.s });
  const corner = () => add(state.camera, box(), -0.5);
  const toScreen = (p) => { const c = corner(); return { x: (p.x - c.x) * state.s, y: (p.y - c.y) * state.s }; };
  const toWorld = (q) => add(corner(), q, 1 / state.s);
  const onGlass = (p) => { const q = toScreen(p); return { x: LEFT + q.x * PIXEL, y: LOW + q.y * PIXEL }; };

  const sub = (name, of, color) => `<msub class="${color}"><mi>${name}</mi><mi>${of}</mi></msub>`;
  const pW = sub("p", "W", "c-player"), pS = sub("p", "S", "c-d"), c = m.id("c", "c-a"), s = m.id("s", "c-v");
  const world = { name: "Position in the world", parts: ["world"], formula: inverse ? pW + m.op("=") + c + m.op("+") + pS + m.op("/") + s : pW,
    text: inverse ? `The place in the scene that is under the mouse. Its z is lost: many points in the scene end up on the same pixel.` : `Where the object is in the scene, in world units.` };
  const screen = { name: "Position on the screen", parts: ["screen"], formula: inverse ? pS : pS + m.op("=") + m.paren(pW + m.op("−") + c) + m.op("·") + s,
    text: inverse ? `Where the mouse is, in pixels. In Unity they are counted from the bottom left.` : `Where it is drawn, in pixels. In Unity they are counted from the bottom left, so y isn't flipped.` };
  const TERMS = {
    ...(inverse ? { world } : { screen }),
    corner: { name: "Corner of the camera", parts: ["box"], formula: c + m.op("=") + "<mtext>camera</mtext>" + m.op("−") + "<mtext>half of the box</mtext>",
      text: `The bottom left corner of what the camera sees. It becomes pixel 0, 0.` },
    size: { name: "Pixels per unit", parts: ["box"], formula: s + m.op("=") + "<mtext>screen height</mtext>" + m.op("/") + "<mtext>box height</mtext>",
      text: `How many pixels one world unit takes. A larger box fits more on the screen, so everything looks smaller.` },
    ...(inverse ? { screen } : { world }),
  };

  const scene = Diagram.scene({
    terms: TERMS,
    formula(term, value, point) {
      const op = (x) => m.render(m.op(x)), open = m.render(`<mo stretchy="false">(</mo>`), close = m.render(`<mo stretchy="false">)</mo>`);
      const w = point("w", "c-player"), q = point("q", "c-d", "−000"), k = point("c", "c-a"), size = value("s", { widest: "000", color: "c-v" });
      return inverse
        ? `<span class="row">${term("world", pW)}${op("=")}${term("corner", c)}${op("+")}${term("screen", pS)}${op("/")}${term("size", s)}</span>
          <span class="row">${w}${op("=")}${k}${op("+")}${q}${op("/")}${size}</span>`
        : `<span class="row">${term("screen", pS)}${op("=")}${open}${term("world", pW)}${op("−")}${term("corner", c)}${close}${op("·")}${term("size", s)}</span>
          <span class="row">${q}${op("=")}${open}${w}${op("−")}${k}${close}${op("·")}${size}</span>`;
    },
    values() {
      const { p, s } = state, k = corner(), q = toScreen(p);
      return { wx: format(p.x), wy: format(p.y), qx: integer(Math.round(q.x)), qy: integer(Math.round(q.y)), cx: format(k.x), cy: format(k.y), s: integer(s) };
    },
    view(w, h) {
      const across = LEFT + WIDE, unit = Math.min((w - 16) / across, (h - 40) / WORLD.y);
      return { unit, ox: (w - across * unit) / 2, oy: (h + WORLD.y * unit) / 2 + 8 };
    },
    draw,
    // The camera moves over the scene, and the picture on the screen moves the other way.
    intro(t) { state.camera = { x: 2.7 + 0.8 * t, y: 1.9 + 0.6 * t }; if (inverse) state.p = toWorld({ x: 224, y: 135 }); },
  });
  const { figure, handle, start } = scene;

  /** The things in the world, drawn once on each side; `at` places them, `scale` is their size. */
  function things(g, at, scale) {
    let d = "";
    const line = (a, b) => { a = g.toPixel(at(a)); b = g.toPixel(at(b)); d += `M${a.x} ${a.y}L${b.x} ${b.y}`; };
    for (let x = 0; x <= WORLD.x; x++) line({ x, y: 0 }, { x, y: WORLD.y });
    for (let y = 0; y <= WORLD.y; y++) line({ x: 0, y }, { x: WORLD.x, y });
    g.add(`<path d="${d}" stroke="var(--line)" stroke-width="1.2" fill="none"/>`);
    for (const [x, y] of [[2, 1], [5, 1], [1, 3], [5, 3]]) g.box(at({ x: x + 0.12, y: y + 0.12 }), at({ x: x + 0.88, y: y + 0.88 }), "enemy", { fill: 0.5, corner: 3 * scale });
  }

  function draw(g, show) {
    const k = corner(), b = box(), end = add(k, b), glass = [{ x: LEFT, y: LOW }, { x: LEFT + WIDE, y: LOW + SCREEN.y * PIXEL }];
    g.text({ x: 0, y: WORLD.y }, "world", { anchor: "start", dy: -11, size: 14, color: "ink" });
    g.text({ x: LEFT, y: glass[1].y }, "screen", { anchor: "start", dy: -11, size: 14, color: "ink" });
    g.box({ x: 0, y: 0 }, WORLD, "ink", { fill: 0.03 });
    things(g, (p) => p, 1);
    // What the camera sees
    g.box(k, end, "a", { fill: 0.16, stroke: 2.5, opacity: show.box });
    const a = g.toPixel({ x: LEFT, y: glass[1].y }), z = g.toPixel({ x: LEFT + WIDE, y: LOW });
    g.box(...glass, "a", { fill: 0.1 });
    g.add(`<clipPath id="glass"><rect x="${a.x}" y="${a.y}" width="${z.x - a.x}" height="${z.y - a.y}"/></clipPath><g clip-path="url(#glass)">`);
    things(g, onGlass, state.s * PIXEL);
    g.add("</g>");
    g.box(...glass, "a", { fill: 0, stroke: 2.5 });
    // The same corner on both sides
    g.line({ x: end.x, y: end.y }, { x: LEFT, y: glass[1].y }, "a", 1.2, `stroke-dasharray="3 5" opacity="${0.6 * show.box}"`);
    g.line({ x: end.x, y: k.y }, { x: LEFT, y: LOW }, "a", 1.2, `stroke-dasharray="3 5" opacity="${0.6 * show.box}"`);

    const q = onGlass(state.p), radius = Math.min(9, g.unit * 0.24), seen = visible();
    g.arrow(k, state.p, "player", { width: 2.5, head: 10, gap: radius, opacity: show.world });
    if (seen) g.arrow({ x: LEFT, y: LOW }, q, "d", { width: 2.5, head: 10, gap: radius, opacity: show.screen });
    g.disc(k, "a", { radius: 4.5, opacity: show.box });
    g.disc({ x: LEFT, y: LOW }, "a", { radius: 4.5, opacity: show.box });
    g.disc(state.p, "player", { radius, opacity: show.world });
    if (seen) g.disc(q, "d", { radius, opacity: show.screen });
    g.knob(state.camera, { color: "a", opacity: show.box });
    g.knob(end, { color: "v", opacity: show.box });
    g.text({ x: LEFT, y: LOW }, "0, 0", { anchor: "start", dy: 12, size: 11 });
    g.text({ x: LEFT + WIDE, y: LOW }, SCREEN.x, { anchor: "end", dy: 12, size: 11 });

    g.block(state.p, radius); g.block(state.camera, 7); g.block(end, 7);
    if (seen) g.block(q, radius);
    const around = (at, gap) => [0.8, 2.4, -0.8, -2.4, 0, Math.PI].map((toward) => ({ at, toward, gap }));
    g.label("w", pW, around(state.p, radius + 1), { opacity: show.world });
    g.label("s", pS, seen ? around(q, radius + 1) : [], { opacity: show.screen });
    g.label("c", c, [-2.4, 2.4, -0.8].map((toward) => ({ at: k, toward, gap: 4 })), { opacity: show.box });
  }

  /* Points */
  function visible() {
    const q = toScreen(state.p), slack = 1e-6;
    return q.x >= -slack && q.y >= -slack && q.x <= SCREEN.x + slack && q.y <= SCREEN.y + slack;
  }
  const MARGIN = 0.15;
  /** Changes the camera. The mouse stays where it is on the screen, so the point under it changes. */
  const film = (change) => (...args) => {
    const mouse = toScreen(state.p);
    change(...args);
    const b = box();
    state.camera = { x: clamp(state.camera.x, b.x / 2, WORLD.x - b.x / 2), y: clamp(state.camera.y, b.y / 2, WORLD.y - b.y / 2) };
    if (inverse) state.p = toWorld(mouse);
  };
  const shift = film((p) => { state.camera = p; });
  const zoom = film((s) => {
    const k = corner(); // the bottom left corner stays
    state.s = Math.round(clamp(s, Math.max(FEWEST, SCREEN.x / (WORLD.x - k.x), SCREEN.y / (WORLD.y - k.y)) + 0.49, MOST));
    state.camera = add(k, box(), 0.5);
  });
  const movePoint = (p) => { state.p = { x: clamp(p.x, MARGIN, WORLD.x - MARGIN), y: clamp(p.y, MARGIN, WORLD.y - MARGIN) }; };
  const moveMouse = (q) => { state.p = toWorld({ x: clamp(q.x, 0, SCREEN.x), y: clamp(q.y, 0, SCREEN.y) }); };
  const place = (p) => `x ${format(p.x)}, y ${format(p.y)}`;
  handle({
    name: "Camera", color: "a", min: 0, max: WORLD.x, position: () => state.camera,
    drag: shift, key: (x, y) => shift(add(state.camera, { x, y }, 0.1)),
    describe: () => ({ value: state.camera.x, text: place(state.camera) }),
  });
  handle({
    name: "Size of the box", color: "v", min: FEWEST, max: MOST, position: () => add(corner(), box()),
    drag: (p) => { const k = corner(), b = add(p, k, -1); zoom(2 / (Math.max(0.1, b.x) / SCREEN.x + Math.max(0.1, b.y) / SCREEN.y)); },
    key: (x, y) => zoom(state.s - (x + y) * 2),
    describe: () => ({ value: state.s, text: `${state.s} pixels per unit` }),
  });
  if (inverse) handle({
    name: "Mouse", color: "d", suggest: true, min: 0, max: SCREEN.x, position: () => onGlass(state.p),
    drag: (p) => moveMouse({ x: (p.x - LEFT) / PIXEL, y: (p.y - LOW) / PIXEL }), key: (x, y) => moveMouse(add(toScreen(state.p), { x, y }, 5)),
    describe: () => ({ value: toScreen(state.p).x, text: `${Math.round(toScreen(state.p).x)}, ${Math.round(toScreen(state.p).y)} pixels` }),
  });
  else handle({
    name: "Object", color: "player", suggest: true, min: 0, max: WORLD.x, position: () => state.p,
    drag: movePoint, key: (x, y) => movePoint(add(state.p, { x, y }, 0.1)),
    describe: () => ({ value: state.p.x, text: place(state.p) }),
  });
  start();
}
