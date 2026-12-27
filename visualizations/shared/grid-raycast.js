/* Shared interactive 2D Grid Raycast engine for orthogonal, diagonal & distance-limited scenes */
(() => {
  const V = window.MechanicsViz;

  const DIR_SETS = {
    orthogonal: [
      { label: "Right (1, 0)", dx: 1, dy: 0 },
      { label: "Up (0, -1)", dx: 0, dy: -1 },
      { label: "Left (-1, 0)", dx: -1, dy: 0 },
      { label: "Down (0, 1)", dx: 0, dy: 1 },
    ],
    diagonal: [
      { label: "Up-Right (1, -1)", dx: 1, dy: -1 },
      { label: "Up-Left (-1, -1)", dx: -1, dy: -1 },
      { label: "Down-Left (-1, 1)", dx: -1, dy: 1 },
      { label: "Down-Right (1, 1)", dx: 1, dy: 1 },
    ],
  };

  window.initGridRaycastScene = function initGridRaycastScene(config) {
    const mode = config.mode || "orthogonal"; // "orthogonal" | "diagonal" | "distance"
    const cols = config.cols || 7;
    const rows = config.rows || 5;
    const dirs = mode === "diagonal" ? DIR_SETS.diagonal : DIR_SETS.orthogonal;
    const showDistLimit = mode === "distance";

    const canvas = document.getElementById("canvas");
    const dirContainer = document.getElementById("dirButtons");
    const btnStep = document.getElementById("btnStep");
    const btnPlay = document.getElementById("btnPlay");
    const btnReset = document.getElementById("btnReset");
    const rngDist = document.getElementById("rngDist");
    const valDist = document.getElementById("valDist");
    const outDir = document.getElementById("outDir");
    const outStep = document.getElementById("outStep");
    const outResult = document.getElementById("outResult");
    const badgeState = document.getElementById("badgeState");

    let player = { ...config.player };
    let obstacles = new Set(config.obstacles.map(([x, y]) => `${x},${y}`));
    let dirIdx = 0;
    let maxDist = config.maxDist || 3;
    let shownSteps = 99;
    let playing = false;
    let timer = null;
    let draggingPlayer = false;
    let hoveredCell = null;

    function key(x, y) {
      return `${x},${y}`;
    }

    function traceRay(dir) {
      const steps = [];
      let cx = player.x;
      let cy = player.y;
      let dist = 0;
      let hit = null;
      let stoppedBy = "edge";

      while (true) {
        if (showDistLimit && dist >= maxDist) {
          stoppedBy = "limit";
          break;
        }
        cx += dir.dx;
        cy += dir.dy;
        if (cx < 0 || cx >= cols || cy < 0 || cy >= rows) {
          stoppedBy = "edge";
          break;
        }
        dist += 1;
        const isHit = obstacles.has(key(cx, cy));
        steps.push({ x: cx, y: cy, dist, hit: isHit });
        if (isHit) {
          hit = { x: cx, y: cy, dist };
          stoppedBy = "hit";
          break;
        }
      }
      return { steps, hit, stoppedBy };
    }

    function getLayout(w, h) {
      const cell = Math.min((w - 84) / cols, (h - 68) / rows, 62);
      const gw = cell * cols;
      const gh = cell * rows;
      return { ox: (w - gw) / 2, oy: (h - gh) / 2 + 6, cell, gw, gh };
    }

    function syncUI() {
      const dir = dirs[dirIdx];
      const tr = traceRay(dir);
      const count = Math.min(shownSteps, tr.steps.length);
      const visibleSteps = tr.steps.slice(0, count);
      const visibleHit = visibleSteps.find((s) => s.hit) || null;

      if (valDist) valDist.textContent = `${maxDist} cells`;
      outDir.textContent = `(${dir.dx}, ${dir.dy})`;
      outStep.textContent = showDistLimit
        ? `${count} / ${maxDist} max`
        : `${count} cell${count === 1 ? "" : "s"} checked`;

      if (visibleHit) {
        outResult.textContent = `Hit obstacle at (${visibleHit.x}, ${visibleHit.y}), dist = ${visibleHit.dist}`;
        badgeState.className = "viz-badge ok";
        badgeState.textContent = `HIT @ d=${visibleHit.dist}`;
      } else if (count < tr.steps.length) {
        const last = visibleSteps[visibleSteps.length - 1];
        outResult.textContent = last ? `Checking (${last.x}, ${last.y})...` : "Ready to cast";
        badgeState.className = "viz-badge warn";
        badgeState.textContent = "STEPPING";
      } else if (tr.stoppedBy === "limit") {
        outResult.textContent = `null (reached maxDistance = ${maxDist})`;
        badgeState.className = "viz-badge warn";
        badgeState.textContent = "MAX DIST";
      } else {
        outResult.textContent = "null (reached grid boundary)";
        badgeState.className = "viz-badge alert";
        badgeState.textContent = "NO HIT (EDGE)";
      }

      dirContainer.querySelectorAll("button").forEach((b, i) => {
        b.classList.toggle("active", i === dirIdx);
      });
    }

    const stage = V.setupCanvas(canvas, (ctx, w, h, P) => {
      V.clearBg(ctx, w, h, P);
      const L = getLayout(w, h);
      const dir = dirs[dirIdx];
      const tr = traceRay(dir);
      const count = Math.min(shownSteps, tr.steps.length);
      const visibleSteps = tr.steps.slice(0, count);
      const stepMap = new Map(visibleSteps.map((s) => [key(s.x, s.y), s]));

      // Draw cells
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const sx = L.ox + x * L.cell;
          const sy = L.oy + y * L.cell;
          const k = key(x, y);
          const stepInfo = stepMap.get(k);
          const isHov = hoveredCell && hoveredCell.x === x && hoveredCell.y === y;

          ctx.fillStyle = stepInfo
            ? stepInfo.hit
              ? P.green
              : P.cyan
            : isHov
            ? P.blue
            : P.surface;
          ctx.globalAlpha = stepInfo ? (stepInfo.hit ? 0.34 : 0.22) : isHov ? 0.14 : 0.9;
          ctx.fillRect(sx, sy, L.cell, L.cell);
          ctx.globalAlpha = 1;

          ctx.strokeStyle = stepInfo ? (stepInfo.hit ? P.green : P.cyan) : P.gridMajor;
          ctx.lineWidth = stepInfo ? 2 : 1.1;
          ctx.strokeRect(sx + 0.5, sy + 0.5, L.cell - 1, L.cell - 1);

          // Step distance number in corner
          if (stepInfo) {
            ctx.fillStyle = stepInfo.hit ? P.green : P.cyan;
            ctx.font = "700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace";
            ctx.textAlign = "right";
            ctx.textBaseline = "top";
            ctx.fillText(`d=${stepInfo.dist}`, sx + L.cell - 4, sy + 3);
          }

          // Coordinate faint label
          ctx.fillStyle = P.textMuted;
          ctx.globalAlpha = 0.55;
          ctx.font = "9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.textAlign = "left";
          ctx.textBaseline = "bottom";
          ctx.fillText(`${x},${y}`, sx + 4, sy + L.cell - 3);
          ctx.globalAlpha = 1;

          // Obstacle square
          if (obstacles.has(k)) {
            const pad = L.cell * 0.19;
            ctx.fillStyle = P.red;
            ctx.globalAlpha = 0.85;
            ctx.beginPath();
            ctx.roundRect(sx + pad, sy + pad, L.cell - pad * 2, L.cell - pad * 2, 6);
            ctx.fill();
            ctx.globalAlpha = 1;

            if (stepInfo && stepInfo.hit) {
              // Crisp green checkmark over hit obstacle
              const cx = sx + L.cell / 2;
              const cy = sy + L.cell / 2;
              ctx.strokeStyle = "#ffffff";
              ctx.lineWidth = 3.2;
              ctx.lineCap = "round";
              ctx.lineJoin = "round";
              ctx.beginPath();
              ctx.moveTo(cx - 9, cy);
              ctx.lineTo(cx - 2, cy + 7);
              ctx.lineTo(cx + 10, cy - 7);
              ctx.stroke();
            }
          }
        }
      }

      // Draw ray arrow from player along chosen direction
      const pCx = L.ox + (player.x + 0.5) * L.cell;
      const pCy = L.oy + (player.y + 0.5) * L.cell;
      const rayEnd =
        visibleSteps.length > 0
          ? {
              x: L.ox + (visibleSteps[visibleSteps.length - 1].x + 0.5) * L.cell,
              y: L.oy + (visibleSteps[visibleSteps.length - 1].y + 0.5) * L.cell,
            }
          : { x: pCx + dir.dx * L.cell * 0.65, y: pCy + dir.dy * L.cell * 0.65 };

      V.drawArrow(ctx, pCx, pCy, rayEnd.x, rayEnd.y, {
        color: P.green,
        width: 3,
        alpha: 0.85,
      });

      // Player square
      const pPad = L.cell * 0.17;
      const px = L.ox + player.x * L.cell + pPad;
      const py = L.oy + player.y * L.cell + pPad;
      ctx.fillStyle = P.amber;
      ctx.beginPath();
      ctx.roundRect(px, py, L.cell - pPad * 2, L.cell - pPad * 2, 8);
      ctx.fill();
      ctx.strokeStyle = P.handleRing;
      ctx.lineWidth = draggingPlayer ? 3 : 2;
      ctx.stroke();

      ctx.fillStyle = "#0b1220";
      ctx.font = "800 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("P", pCx, pCy + 0.5);
    });

    function stopPlay() {
      playing = false;
      if (timer) clearInterval(timer);
      timer = null;
      btnPlay.textContent = "Animate Ray";
    }

    function startPlay() {
      stopPlay();
      const tr = traceRay(dirs[dirIdx]);
      shownSteps = 0;
      playing = true;
      btnPlay.textContent = "Pause";
      syncUI();
      stage.redraw();
      timer = setInterval(() => {
        shownSteps += 1;
        if (shownSteps >= tr.steps.length) {
          shownSteps = tr.steps.length;
          stopPlay();
        }
        syncUI();
        stage.redraw();
      }, 320);
    }

    // Build direction buttons
    dirs.forEach((d, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "viz-btn" + (idx === 0 ? " active" : "");
      b.textContent = d.label;
      b.addEventListener("click", () => {
        dirIdx = idx;
        startPlay();
      });
      dirContainer.appendChild(b);
    });

    function cellAt(pos) {
      const L = getLayout(stage.width, stage.height);
      const gx = Math.floor((pos.x - L.ox) / L.cell);
      const gy = Math.floor((pos.y - L.oy) / L.cell);
      if (gx >= 0 && gx < cols && gy >= 0 && gy < rows) {
        return { x: gx, y: gy };
      }
      return null;
    }

    V.attachDrag(canvas, {
      onDown(pos) {
        const c = cellAt(pos);
        if (!c) return false;
        stopPlay();
        if (c.x === player.x && c.y === player.y) {
          draggingPlayer = true;
          canvas.style.cursor = "grabbing";
          stage.redraw();
          return true;
        }
        // Toggle obstacle on click
        const k = key(c.x, c.y);
        if (obstacles.has(k)) obstacles.delete(k);
        else obstacles.add(k);
        shownSteps = 99;
        syncUI();
        stage.redraw();
        return false;
      },
      onDrag(pos) {
        if (!draggingPlayer) return;
        const c = cellAt(pos);
        if (c && !obstacles.has(key(c.x, c.y))) {
          player = c;
          shownSteps = 99;
          syncUI();
          stage.redraw();
        }
      },
      onUp() {
        draggingPlayer = false;
        canvas.style.cursor = "default";
        stage.redraw();
      },
      onHover(pos) {
        const c = cellAt(pos);
        const changed =
          (c === null) !== (hoveredCell === null) ||
          (c && hoveredCell && (c.x !== hoveredCell.x || c.y !== hoveredCell.y));
        if (changed) {
          hoveredCell = c;
          canvas.style.cursor =
            c && c.x === player.x && c.y === player.y ? "grab" : c ? "pointer" : "default";
          stage.redraw();
        }
      },
      onLeave() {
        hoveredCell = null;
        canvas.style.cursor = "default";
        stage.redraw();
      },
    });

    btnStep.addEventListener("click", () => {
      stopPlay();
      const tr = traceRay(dirs[dirIdx]);
      if (shownSteps >= tr.steps.length) shownSteps = 0;
      else shownSteps += 1;
      syncUI();
      stage.redraw();
    });

    btnPlay.addEventListener("click", () => {
      if (playing) stopPlay();
      else startPlay();
    });

    btnReset.addEventListener("click", () => {
      stopPlay();
      player = { ...config.player };
      obstacles = new Set(config.obstacles.map(([x, y]) => `${x},${y}`));
      dirIdx = 0;
      maxDist = config.maxDist || 3;
      if (rngDist) rngDist.value = String(maxDist);
      shownSteps = 99;
      syncUI();
      stage.redraw();
    });

    if (rngDist) {
      rngDist.addEventListener("input", () => {
        stopPlay();
        maxDist = parseInt(rngDist.value, 10);
        shownSteps = 99;
        syncUI();
        stage.redraw();
      });
    }

    syncUI();
  };
})();
