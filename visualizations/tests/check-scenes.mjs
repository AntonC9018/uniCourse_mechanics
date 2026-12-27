/* Drags every point of every Diagram scene around at laptop and phone sizes and reports what breaks:
   layout that moves, points out of reach, NaN, text that doesn't fit, labels on top of each other.
   Usage: node visualizations/tests/check-scenes.mjs [scene name part ...]   See ../README.md. */
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = process.env.SCENES ?? dirname(here);
const load = createRequire(join(process.env.PLAYWRIGHT_FROM ?? join(here, "../../course_maintenance/renderer"), "package.json"));
const { chromium } = load("playwright");

// Widths inside a lesson, and the screen height that is free there.
const SIZES = [
  { name: "laptop", width: 680, height: 590 },
  { name: "phone", width: 338, height: 515 },
  { name: "small phone", width: 323, height: 405 },
  { name: "narrow phone", width: 288, height: 460 },
];
const DRAGS = 60;           // per point
const CROWDED_LIMIT = 0.08; // share of positions where labels may touch; fonts differ between machines

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (request, response) => {
  try {
    const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
    const body = await readFile(join(root, path));
    response.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" }).end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const wanted = process.argv.slice(2), scenes = [];
for (const file of (await readdir(root)).filter((name) => name.endsWith(".html")).sort()) {
  if (wanted.length && !wanted.some((part) => file.includes(part))) continue;
  if ((await readFile(join(root, file), "utf8")).includes("shared/diagram.js")) scenes.push(file);
}

/** Runs in the page. Returns { problems: { text: count }, states, crowded }. */
async function exercise({ drags, height, motion }) {
  const problems = {}, report = (text) => { problems[text] = (problems[text] ?? 0) + 1; };
  const find = (selector) => document.querySelector(selector), all = (selector) => [...document.querySelectorAll(selector)];
  const frame = () => new Promise(requestAnimationFrame);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  postMessage({ type: "scene:available-height", height }, location.origin);
  await document.fonts.ready;
  await wait(100);

  const shell = find(".viz-shell"), figure = find(".diagram"), handles = all(".handle");
  /** Boxes of everything that must stay where it is. */
  const layout = () => {
    const base = shell.getBoundingClientRect(), boxes = new Map();
    for (const el of all(".diagram, .timeline, .timeline > *, .formula, .formula .term, .formula .value, .formula .column, .formula > *, .verdict, .explanation")) {
      const r = el.getBoundingClientRect();
      boxes.set(el, [r.x - base.x, r.y - base.y, r.width, r.height]);
    }
    return boxes;
  };
  const nameOf = (el) => el.dataset.term ?? el.querySelector("[data-value]")?.dataset.value ?? el.className ?? el.tagName;
  const initial = layout();
  let states = 0, crowded = 0;

  function check(action) {
    states++;
    for (const [el, box] of layout()) {
      const by = Math.max(...box.map((x, i) => Math.abs(x - initial.get(el)[i])));
      if (by > 0.6) { report(`layout moves (${nameOf(el)}) after ${action}`); break; }
    }
    if (/NaN|undefined|Infinity/.test(find(".diagram svg").innerHTML + find(".formula").textContent)) report(`NaN or undefined after ${action}`);
    const f = figure.getBoundingClientRect();
    for (const el of handles) {
      const r = el.getBoundingClientRect(), x = r.x + r.width / 2 - f.x, y = r.y + r.height / 2 - f.y;
      if (x < 0 || y < 0 || x > f.width || y > f.height) report(`"${el.ariaLabel}" out of the figure after ${action}`);
    }
    const labels = all(".diagram .label").filter((el) => Number(el.style.opacity) > 0.1).map((el) => el.getBoundingClientRect());
    const touch = labels.some((a, i) => labels.slice(i + 1).some((b) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2));
    if (touch) crowded++;
  }

  if (shell.offsetHeight + 18 > height + 1) report(`${shell.offsetHeight + 18}px high, but only ${height}px are free`);
  const s = shell.getBoundingClientRect();
  for (const el of all(".formula *, .explanation *")) {
    const r = el.getBoundingClientRect();
    if (r.width && (r.left < s.left - 1 || r.right > s.right + 1)) { report(`too wide: ${nameOf(el)}`); break; }
  }

  if (motion) {
    // The opening, and then the site's hint acting out a drag.
    const from = performance.now();
    let last = "", still = 0;
    while (still < 20 && performance.now() - from < 6000) {
      await frame();
      const now = find(".diagram svg").innerHTML;
      still = now === last && performance.now() - from > 900 && Number(find(".timeline input")?.value ?? 1) > 0.69 ? still + 1 : 0;
      last = now;
      check("the opening");
    }
    if (performance.now() - from > 4000) report("the opening is not over after 4 s, when the hint starts");
    const point = find("[data-hint-first]");
    if (!point) report("no point has suggest: true");
    else {
      const tell = (phase, dx = 0, dy = 0) => point.dispatchEvent(new CustomEvent("visualization-hint", { detail: { phase, dx, dy } }));
      const text = find(".formula").textContent;
      tell("start");
      for (let i = 0; i <= 10; i++) { tell("move", Math.sin(i / 10 * Math.PI) * 60, 0); await frame(); check("the hint"); }
      tell("end");
      if (find(".formula").textContent !== text) report("the hint leaves the scene changed");
      // A drag at a hand's speed, held near the corner: the point must follow smoothly.
      const f = figure.getBoundingClientRect(), r = point.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2, toX = f.right - 25, toY = f.top + 25;
      const send = (type, x, y) => point.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x, clientY: y }));
      let before = r;
      send("pointerdown", x, y);
      for (let i = 1; i <= 90; i++) {
        const part = Math.min(1, i / 40);
        if (part < 1) send("pointermove", x + (toX - x) * part, y + (toY - y) * part);
        await frame();
        const now = point.getBoundingClientRect();
        if (Math.hypot(now.x - before.x, now.y - before.y) > 30) report("the point jumps during a slow drag");
        before = now;
        check("a slow drag");
      }
      send("pointerup", toX, toY);
    }
    const play = find(".timeline .play");
    if (play) {
      const bar = find(".timeline input");
      play.click();
      const from = Number(bar.value);
      for (let i = 0; i < 30; i++) { await frame(); check("pressing play"); }
      if (Number(bar.value) === from) report("the play button does nothing");
      if (play.ariaLabel === "Pause") play.click();
      const paused = bar.value;
      await wait(100);
      if (bar.value !== paused) report("it doesn't pause");
    }
    return { problems, states, crowded };
  }

  const bar = find(".timeline input"), next = find(".timeline .next");
  const scrub = async () => {
    for (let i = 0; i <= 40; i++) { bar.value = i / 40; bar.dispatchEvent(new Event("input")); check("dragging the time"); }
    await frame();
  };
  if (bar) await scrub();
  next?.click();
  for (const el of all(".formula .term, .explanation .step")) { el.click(); await frame(); check("a tap on a symbol"); }
  document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));

  const send = (el, type, x, y) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, pointerId: 1, clientX: x, clientY: y }));
  for (let round = 0; round < drags; round++) for (const el of handles) {
    const f = figure.getBoundingClientRect(), r = el.getBoundingClientRect();
    const x = r.x + r.width / 2, y = r.y + r.height / 2;
    // Some drags end outside the figure.
    const toX = f.x + (random() * 1.3 - 0.15) * f.width, toY = f.y + (random() * 1.3 - 0.15) * f.height;
    send(el, "pointerdown", x, y);
    for (const part of [0.5, 1]) { send(el, "pointermove", x + (toX - x) * part, y + (toY - y) * part); check(`dragging "${el.ariaLabel}"`); }
    send(el, "pointerup", toX, toY);
    if (round % 4 === 0) {
      const key = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"][Math.floor(random() * 4)];
      el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    }
    await frame();
    check(`letting go of "${el.ariaLabel}"`);
    if (bar && round % 10 === 0) await scrub();
  }
  return { problems, states, crowded };
}

const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
let failed = false;

async function run(scene, size, motion) {
  const context = await browser.newContext({ viewport: { width: size.width, height: 900 }, reducedMotion: motion ? "no-preference" : "reduce" });
  const page = await context.newPage(), errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Made-up pointers can't be captured.
  await page.addInitScript(() => { Element.prototype.setPointerCapture = () => {}; });
  await page.goto(`${origin}/${scene}?embed=1`);
  const { problems, states, crowded } = await page.evaluate(exercise, { drags: DRAGS, height: size.height, motion });
  await context.close();
  if (crowded / states > CROWDED_LIMIT) problems["labels on top of each other"] = crowded;
  for (const message of errors) problems[`error: ${message}`] = 1;
  const lines = Object.entries(problems), where = `${scene}, ${size.name}${motion ? ", with animations" : ""}`;
  failed ||= lines.length > 0;
  console.log(`${lines.length ? "FAIL" : "ok  "} ${where}: ${states} positions, labels touch in ${crowded}`);
  for (const [text, count] of lines) console.log(`       ${text} (${count} of ${states})`);
}

/** Runs the jobs, a few at a time. */
const runAll = (jobs, atOnce) => Promise.all(Array.from({ length: atOnce }, async () => { while (jobs.length) await run(...jobs.shift()); }));
await runAll(scenes.flatMap((scene) => SIZES.map((size) => [scene, size, false])), 20);
// These measure time, so the machine must not be busy with the others.
await runAll(scenes.map((scene) => [scene, SIZES[1], true]), 4);
await browser.close();
server.close();
if (!scenes.length) { console.error("No scenes found."); failed = true; }
process.exit(failed ? 1 : 0);
