# Writing a scene

`Diagram.scene()` in `shared/diagram.js` builds the page around one figure: formula, explanations,
fading, opening animation, fitting to the screen. A scene file holds only its own state, texts and
drawing. `01_enemy_sight.html` is a complete example.

The file is plain HTML that opens by itself, with no build step. Copy the `<head>` from there.
Keep the asset links literal, because the site hashes them, and keep this script order:

```html
<script src="./shared/bridge.js"></script>
<script src="./shared/diagram.js"></script>
<script>
  (() => {
    const { math: m, polar, format } = Diagram;
    const state = { angle: 1 };
    const a = m.id("α", "c-a");
    const { handle, start } = Diagram.scene({
      terms: { angle: { name: "Angle", parts: ["arrow"], formula: a, text: "Where it points." } },
      formula: (term, value) => term("angle", a) + value("angle", { widest: "−0.00" }),
      values: () => ({ angle: format(state.angle) }),
      view: (w, h) => ({ ox: w / 2, oy: h / 2, unit: h / 3 }),
      draw(g, show, { up }) {
        g.arrow({ x: 0, y: 0 }, polar(state.angle), "a", { width: 3 + up, opacity: show.arrow });
      },
      fades: { up: () => Math.sin(state.angle) > 0 },
      intro(t) { state.angle = 1 + t; },
    });
    handle({ name: "Direction", color: "a", min: -180, max: 180, position: () => polar(state.angle),
      drag(p) { state.angle = Math.atan2(p.y, p.x); },
      key(x, y) { state.angle += (y - x) * 0.05; },
      describe: () => ({ value: state.angle * 180 / Math.PI, text: format(state.angle) }) });
    start();
  })();
</script>
```

- The comment above `scene()` lists every option; `create()` has the drawing functions.
- `drag`, `key` and `intro` only change the state. The builder redraws and stops the intro.
- Call `start()` last: it draws the first frame, so everything `draw` uses must exist by then.
- If something happens over time, add `play`: a play button, a time bar, and a button for one step if
  there are `steps`. `03_wall_bounce.html` is smooth, `03_stuck_in_wall.html` goes in steps.
- `shared/camera.js` is the picture that `02_world_to_screen.html` and `02_screen_to_world.html` share.
- For a circle with a draggable radius, use `Diagram.radiusControl()`; `01_speed_cap.html` has one.
- For a grid of cells, use `Diagram.board()`: y grows down, and `addToken()` adds things that sit in
  a cell. `02_grid_basics.html` has both.
- Scene-specific layout goes in a `<style>` in the head. Reference each scene from a lesson.
- Give the handle worth trying first `suggest: true`: the site shows new readers how to drag it.

## Testing

```sh
npm ci --prefix course_maintenance/renderer   # once; brings Playwright
node visualizations/tests/check-scenes.mjs    # or add part of a scene's name
```

It finds every scene that uses `diagram.js`, drags all its points at laptop and phone sizes,
and fails when the layout moves, a point can't be reached, or something doesn't fit. CI runs it too.
`CHROMIUM` sets the browser to use, `PLAYWRIGHT_FROM` a folder that already has Playwright installed.
