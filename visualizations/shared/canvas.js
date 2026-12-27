/* Shared Canvas + course_maintenance runtime bridge for uniCourse_mechanics */
(() => {
  const params = new URLSearchParams(window.location.search);
  const isEmbed = params.get("embed") === "1";
  if (isEmbed) {
    document.documentElement.dataset.embed = "1";
  }

  function detectInitialTheme() {
    const attr = document.documentElement.dataset.theme;
    if (attr === "light" || attr === "dark") return attr;
    if (!isEmbed) {
      try {
        const stored = window.localStorage.getItem("starlight-theme");
        if (stored === "light" || stored === "dark") return stored;
      } catch {}
    }
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches) {
      return "light";
    }
    return "dark";
  }

  const themeListeners = new Set();
  const visibleListeners = new Set();

  let lastNotifiedTheme = null;
  function notifyTheme(theme) {
    if (theme !== "light" && theme !== "dark") return;
    if (theme === lastNotifiedTheme) return;
    lastNotifiedTheme = theme;
    themeListeners.forEach((fn) => fn(theme));
  }

  function applyTheme(theme) {
    if (theme !== "light" && theme !== "dark") return;
    if (document.documentElement.dataset.theme !== theme) {
      document.documentElement.dataset.theme = theme;
    }
    notifyTheme(theme);
  }

  applyTheme(detectInitialTheme());

  const PALETTES = {
    dark: {
      bg: "#0c1017",
      surface: "#181e29",
      surface2: "#202837",
      gridMajor: "rgba(148, 163, 184, 0.22)",
      gridMinor: "rgba(148, 163, 184, 0.09)",
      axis: "rgba(203, 213, 225, 0.55)",
      text: "#eef2f8",
      textMuted: "#9aa7bd",
      blue: "#60a5fa",
      red: "#f87171",
      green: "#4ade80",
      amber: "#fbbf24",
      orange: "#fb923c",
      purple: "#c084fc",
      cyan: "#22d3ee",
      teal: "#2dd4bf",
      slate: "#64748b",
      badgeBg: "rgba(24, 30, 41, 0.9)",
      badgeBorder: "rgba(148, 163, 184, 0.3)",
      handleRing: "rgba(255, 255, 255, 0.9)",
    },
    light: {
      bg: "#fafcff",
      surface: "#ffffff",
      surface2: "#eef2f7",
      gridMajor: "rgba(51, 65, 85, 0.16)",
      gridMinor: "rgba(51, 65, 85, 0.07)",
      axis: "rgba(30, 41, 59, 0.55)",
      text: "#141b27",
      textMuted: "#526179",
      blue: "#2563eb",
      red: "#dc2626",
      green: "#16a34a",
      amber: "#d97706",
      orange: "#ea580c",
      purple: "#9333ea",
      cyan: "#0891b2",
      teal: "#0d9488",
      slate: "#64748b",
      badgeBg: "rgba(255, 255, 255, 0.92)",
      badgeBorder: "rgba(100, 116, 139, 0.35)",
      handleRing: "rgba(15, 23, 42, 0.85)",
    },
  };

  function getPalette() {
    const t = document.documentElement.dataset.theme === "light" ? "light" : "dark";
    return PALETTES[t];
  }

  let lastHeight = 0;
  function reportHeight() {
    if (!isEmbed || !window.parent || window.parent === window) return;
    const shell = document.querySelector(".viz-shell") || document.body;
    const h = Math.ceil(shell.getBoundingClientRect().height + 18);
    if (h > 100 && Math.abs(h - lastHeight) >= 2) {
      lastHeight = h;
      try {
        window.parent.postMessage(
          { type: "course-visualization:resize", height: h },
          window.location.origin
        );
      } catch {}
    }
  }

  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || !event.data || typeof event.data !== "object") {
      return;
    }
    const { type, theme, lang } = event.data;
    if (type === "course-visualization:theme" || type === "course-visualization:visible") {
      if (lang) document.documentElement.lang = lang;
      if (theme) applyTheme(theme);
      if (type === "course-visualization:visible") {
        visibleListeners.forEach((fn) => fn());
        requestAnimationFrame(reportHeight);
      }
    }
  });

  if (typeof MutationObserver !== "undefined") {
    new MutationObserver(() => {
      const t = document.documentElement.dataset.theme;
      if (t === "light" || t === "dark") {
        notifyTheme(t);
      }
    }).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
  }

  function setupStandaloneHeader() {
    if (isEmbed) return;
    const shell = document.querySelector(".viz-shell");
    if (!shell || shell.querySelector(".viz-standalone-header")) return;
    const header = document.createElement("div");
    header.className = "viz-standalone-header";
    const title = document.createElement("h1");
    title.className = "viz-standalone-title";
    title.textContent = document.title || "Interactive Visualization";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "viz-btn";
    const syncLabel = () => {
      const cur = document.documentElement.dataset.theme === "light" ? "light" : "dark";
      toggle.textContent = cur === "light" ? "Dark theme" : "Light theme";
    };
    syncLabel();
    themeListeners.add(syncLabel);
    toggle.addEventListener("click", () => {
      const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
      try {
        window.localStorage.setItem("starlight-theme", next);
      } catch {}
      applyTheme(next);
    });
    header.append(title, toggle);
    shell.prepend(header);
  }

  function initBridge() {
    setupStandaloneHeader();
    if (isEmbed && window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: "course-visualization:ready" }, window.location.origin);
      } catch {}
      const shell = document.querySelector(".viz-shell") || document.body;
      if (typeof ResizeObserver !== "undefined") {
        new ResizeObserver(() => reportHeight()).observe(shell);
      }
      requestAnimationFrame(reportHeight);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initBridge, { once: true });
  } else {
    initBridge();
  }

  function setupCanvas(canvas, drawFn) {
    const ctx = canvas.getContext("2d");
    const state = { width: 640, height: 360, dpr: 1, ctx };

    function resize() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      state.width = rect.width;
      state.height = rect.height;
      state.dpr = dpr;
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return true;
    }

    function redraw() {
      if (state.width <= 0 || state.height <= 0) {
        if (!resize()) return;
      }
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      drawFn(ctx, state.width, state.height, getPalette());
    }

    resize();
    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => {
        if (resize()) redraw();
      }).observe(canvas);
    }
    window.addEventListener("resize", () => {
      if (resize()) redraw();
    });
    themeListeners.add(() => redraw());
    visibleListeners.add(() => {
      if (resize()) redraw();
    });

    requestAnimationFrame(() => {
      if (resize()) redraw();
    });

    return {
      get width() { return state.width; },
      get height() { return state.height; },
      ctx,
      redraw,
      resize,
    };
  }

  function pointerPos(canvas, e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function attachDrag(canvas, handlers) {
    let activeId = null;
    canvas.addEventListener("pointerdown", (e) => {
      const pos = pointerPos(canvas, e);
      const started = handlers.onDown ? handlers.onDown(pos, e) : false;
      if (started) {
        activeId = e.pointerId;
        try { canvas.setPointerCapture(e.pointerId); } catch {}
        e.preventDefault();
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      const pos = pointerPos(canvas, e);
      if (activeId === e.pointerId) {
        if (handlers.onDrag) handlers.onDrag(pos, e);
        e.preventDefault();
      } else if (handlers.onHover) {
        handlers.onHover(pos, e);
      }
    });
    const endDrag = (e) => {
      if (activeId === e.pointerId) {
        activeId = null;
        try { canvas.releasePointerCapture(e.pointerId); } catch {}
        if (handlers.onUp) handlers.onUp(pointerPos(canvas, e), e);
      }
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
    canvas.addEventListener("pointerleave", (e) => {
      if (activeId === null && handlers.onLeave) handlers.onLeave(e);
    });
  }

  function clearBg(ctx, w, h, P) {
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, w, h);
  }

  function drawCartesianGrid(ctx, ox, oy, scale, w, h, P, opts = {}) {
    const step = opts.step || 1;
    const pxStep = step * scale;
    if (!Number.isFinite(pxStep) || pxStep <= 0) return;
    const minX = Math.floor(-ox / pxStep) - 1;
    const maxX = Math.ceil((w - ox) / pxStep) + 1;
    const minY = Math.floor(-(h - oy) / pxStep) - 1;
    const maxY = Math.ceil(oy / pxStep) + 1;

    ctx.save();
    // Minor grid (half step)
    if (opts.minor !== false && pxStep >= 36) {
      ctx.strokeStyle = P.gridMinor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = minX * 2; i <= maxX * 2; i++) {
        if (i % 2 === 0) continue;
        const x = ox + i * (pxStep / 2);
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let j = minY * 2; j <= maxY * 2; j++) {
        if (j % 2 === 0) continue;
        const y = oy - j * (pxStep / 2);
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
    }

    // Major grid
    ctx.strokeStyle = P.gridMajor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = minX; i <= maxX; i++) {
      const x = ox + i * pxStep;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let j = minY; j <= maxY; j++) {
      const y = oy - j * pxStep;
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();

    // Axes
    ctx.strokeStyle = P.axis;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, oy);
    ctx.lineTo(w, oy);
    ctx.moveTo(ox, 0);
    ctx.lineTo(ox, h);
    ctx.stroke();

    // Tick numbers
    if (opts.labels !== false) {
      ctx.fillStyle = P.textMuted;
      ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (let i = minX; i <= maxX; i++) {
        if (i === 0) continue;
        const x = ox + i * pxStep;
        if (x < 14 || x > w - 14) continue;
        ctx.fillText(String(i * step), x, Math.min(h - 14, Math.max(4, oy + 5)));
      }
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (let j = minY; j <= maxY; j++) {
        if (j === 0) continue;
        const y = oy - j * pxStep;
        if (y < 12 || y > h - 12) continue;
        ctx.fillText(String(j * step), Math.max(20, Math.min(w - 6, ox - 6)), y);
      }
      ctx.fillStyle = P.textMuted;
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "bottom";
      ctx.fillText("x", w - 8, Math.min(h - 6, Math.max(18, oy - 6)));
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("y", Math.min(w - 16, Math.max(8, ox + 8)), 8);
    }
    ctx.restore();
  }

  function drawArrow(ctx, x1, y1, x2, y2, opts = {}) {
    const color = opts.color || "#60a5fa";
    const width = opts.width || 3;
    const headLen = opts.headLen || Math.max(10, width * 3.2);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const ux = dx / len;
    const uy = dy / len;
    const hl = Math.min(headLen, len * 0.45);
    const hw = hl * 0.52;

    ctx.save();
    if (opts.alpha != null) ctx.globalAlpha = opts.alpha;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    if (opts.dash) ctx.setLineDash(opts.dash);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2 - ux * hl * 0.72, y2 - uy * hl * 0.72);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - ux * hl - uy * hw, y2 - uy * hl + ux * hw);
    ctx.lineTo(x2 - ux * hl + uy * hw, y2 - uy * hl - ux * hw);
    ctx.closePath();
    ctx.fill();

    if (opts.label) {
      const side = opts.labelSide != null ? opts.labelSide : -1;
      const offset = opts.labelOffset != null ? opts.labelOffset : 18;
      const t = opts.labelT != null ? opts.labelT : 0.5;
      const mx = x1 + dx * t;
      const my = y1 + dy * t;
      const px = -uy * side * offset;
      const py = ux * side * offset;
      drawBadge(ctx, opts.label, mx + px, my + py, {
        color,
        bg: opts.labelBg,
        border: opts.labelBorder,
      });
    }
    ctx.restore();
  }

  function drawBadge(ctx, text, cx, cy, opts = {}) {
    const P = getPalette();
    ctx.save();
    ctx.font = opts.font || "650 12px ui-monospace, SFMono-Regular, Menlo, monospace";
    const metrics = ctx.measureText(text);
    const padX = opts.padX != null ? opts.padX : 7;
    const bw = metrics.width + padX * 2;
    const bh = opts.height || 22;
    const x = cx - bw / 2;
    const y = cy - bh / 2;
    const r = opts.radius != null ? opts.radius : 6;
    ctx.beginPath();
    ctx.roundRect(x, y, bw, bh, r);
    ctx.fillStyle = opts.bg || P.badgeBg;
    ctx.fill();
    ctx.strokeStyle = opts.border || P.badgeBorder;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = opts.color || P.text;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
  }

  function drawHandle(ctx, x, y, opts = {}) {
    const P = getPalette();
    const r = opts.radius || 7.5;
    const color = opts.color || P.blue;
    ctx.save();
    if (opts.active || opts.hover) {
      ctx.beginPath();
      ctx.arc(x, y, r + 6, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = opts.active ? 0.28 : 0.16;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = P.handleRing;
    ctx.stroke();
    ctx.restore();
  }

  function drawRightAngle(ctx, x, y, ux, uy, vx, vy, size, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + ux * size, y + uy * size);
    ctx.lineTo(x + (ux + vx) * size, y + (uy + vy) * size);
    ctx.lineTo(x + vx * size, y + vy * size);
    ctx.stroke();
    ctx.restore();
  }

  function fmt(n, digits = 2) {
    const v = Math.abs(n) < 1e-9 ? 0 : n;
    return v.toFixed(digits);
  }

  window.MechanicsViz = {
    isEmbed,
    getPalette,
    applyTheme,
    reportHeight,
    setupCanvas,
    pointerPos,
    attachDrag,
    clearBg,
    drawCartesianGrid,
    drawArrow,
    drawBadge,
    drawHandle,
    drawRightAngle,
    fmt,
    onTheme: (fn) => themeListeners.add(fn),
    onVisible: (fn) => visibleListeners.add(fn),
  };
})();
