/* Lesson pages: gives each scene the free screen height, and holds the ones that use it while scrolling.
   A scene opts in with <html data-fit-screen>; see fitScreen in diagram.js. */
(() => {
  const GAP = 4;             // px between the scene and the header or screen edge
  const HOLD = 90;           // px of extra scrolling while pinned: one turn of the wheel, more feels like the page's end
  const SEEN_AFTER = 350;    // ms a new scene holds the page
  const MOMENTUM = 3000;     // ms a flick may keep scrolling after the finger lifts

  const root = document.documentElement;
  // The smallest viewport, so nothing resizes when a phone's toolbar slides away.
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;width:0;height:100svh;top:0";

  /** Height covered by the fixed header and, on phones, the table of contents bar. */
  const coveredTop = () => Math.max(0, ...[...document.querySelectorAll("header.header, mobile-starlight-toc nav")]
    .filter((el) => el.offsetHeight).map((el) => el.getBoundingClientRect().bottom));

  const tracks = [];
  const documentOf = (track) => { try { return track.iframe.contentDocument; } catch { return null; } };

  function update(track) {
    const doc = documentOf(track);
    if (!doc?.documentElement?.hasAttribute("data-fit-screen") || !track.figure.offsetHeight) return;
    const covered = coveredTop(), free = probe.offsetHeight - covered;
    const frame = track.figure.offsetHeight - track.iframe.offsetHeight; // title bar and borders
    track.iframe.contentWindow.postMessage({ type: "scene:available-height", height: free - frame - 2 * GAP }, location.origin);

    const height = track.figure.offsetHeight;
    track.fits = height <= free;
    track.el.toggleAttribute("data-fits", track.fits);
    if (track.fits) {
      track.top = Math.round(covered + (free - height) / 2);
      track.hold = HOLD;
      const set = (name, px) => track.el.style.setProperty(name, `${Math.round(px)}px`);
      set("--scene-height", height);
      set("--scene-hold", track.hold);
      set("--scene-top", track.top);
    }
  }

  /* The gate: the first time a wheel or a flick reaches a scene, it stops there until the scene has been in
     view for a moment. Links, keys and the scrollbar are deliberate jumps and always pass. */
  let gestureAt = -Infinity, byTouch = false, lastY = scrollY;
  const gesture = (touch) => () => { gestureAt = performance.now(); byTouch = touch; };
  const listen = (target) => {
    target.addEventListener("wheel", gesture(false), { passive: true });
    target.addEventListener("touchmove", gesture(true), { passive: true });
  };

  function open(track) {
    track.seen = true;
    root.classList.remove("scene-gate");
  }

  function hold(track, y) {
    if (y !== scrollY) scrollTo({ top: y, behavior: "instant" });
    if (byTouch) root.classList.add("scene-gate");
    track.timer ??= setTimeout(() => open(track), SEEN_AFTER);
  }

  function onScroll() {
    const y = scrollY, from = lastY;
    lastY = y;
    if (y === from || performance.now() - gestureAt > MOMENTUM) return;
    for (const track of tracks) {
      if (track.seen || !track.fits || !track.figure.offsetHeight) continue;
      const start = Math.round(y + track.el.getBoundingClientRect().top - track.top), end = start + track.hold;
      const reached = y > from ? from <= start + 1 && y >= start : from >= end - 1 && y <= end;
      if (!reached && !track.timer) continue;
      lastY = y > from ? start : end;
      hold(track, lastY);
      return;
    }
  }

  document.body.append(probe);
  for (const figure of document.querySelectorAll(".course-visualization-scene")) {
    const el = document.createElement("div");
    el.className = "scene-track";
    figure.replaceWith(el);
    el.append(figure);
    const track = { el, figure, iframe: figure.querySelector("iframe") };
    tracks.push(track);
    new ResizeObserver(() => update(track)).observe(figure);
    track.iframe.addEventListener("load", () => {
      const doc = documentOf(track);
      if (doc) listen(doc);
      update(track);
    });
  }
  listen(window);
  addEventListener("scroll", onScroll, { passive: true });
  new ResizeObserver(() => tracks.forEach(update)).observe(probe);
  addEventListener("resize", () => tracks.forEach(update));
})();
