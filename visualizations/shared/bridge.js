/* Connects a scene to the course site: theme, height and visibility; adds the header when it's opened by itself. */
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
})();
