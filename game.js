(() => {
  "use strict";

  const CANVAS_SIZE = 960;
  const GRID_SIZE = 9;
  const TILE_SIZE = CANVAS_SIZE / GRID_SIZE;

  const TARGET_FPS = 60;
  const FRAME_DURATION = 1000 / TARGET_FPS; // ms per frame (~16.67ms)
  const MAX_DT = 0.05; // clamp delta time to 50ms max

  const LEVEL_TIME_LIMIT = 60; // seconds per level before GAME_OVER

  const GameState = Object.freeze({
    MENU: "MENU",
    PLAYING: "PLAYING",
    LEVEL_COMPLETE: "LEVEL_COMPLETE",
    GAME_OVER: "GAME_OVER",
    VICTORY: "VICTORY"
  });

  const TileType = Object.freeze({
    STRAIGHT: "STRAIGHT",
    CORNER: "CORNER",
    T_JUNCTION: "T_JUNCTION",
    CROSS: "CROSS",
    ENTRANCE: "ENTRANCE",
    EXIT: "EXIT",
    LOCKED: "LOCKED"
  });

  // Base doorway connections at step = 0 (0 degrees)
  const BASE_DOORWAYS = Object.freeze({
    [TileType.STRAIGHT]: { top: true, right: false, bottom: true, left: false },
    [TileType.CORNER]: { top: true, right: true, bottom: false, left: false },
    [TileType.T_JUNCTION]: { top: true, right: true, bottom: false, left: true },
    [TileType.CROSS]: { top: true, right: true, bottom: true, left: true },
    [TileType.ENTRANCE]: { top: false, right: true, bottom: false, left: false },
    [TileType.EXIT]: { top: true, right: false, bottom: false, left: true },
    [TileType.LOCKED]: { top: false, right: false, bottom: false, left: false }
  });

  function computeDoorways(type, step) {
    const base = BASE_DOORWAYS[type] || BASE_DOORWAYS[TileType.LOCKED];
    let { top, right, bottom, left } = base;
    const steps = ((step % 4) + 4) % 4;
    for (let i = 0; i < steps; i++) {
      // Rotate 90 degrees clockwise
      const prevTop = top;
      top = left;
      left = bottom;
      bottom = right;
      right = prevTop;
    }
    return { top, right, bottom, left };
  }

  const ROTATE_DURATION = 0.18; // 180ms rotation animation

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  let particles = [];
  let screenShakeTime = 0;
  let screenShakeMagnitude = 0;

  // Ambient floating dust motes
  const dustMotes = Array.from({ length: 28 }, () => ({
    x: Math.random() * CANVAS_SIZE,
    y: Math.random() * CANVAS_SIZE,
    r: 1.2 + Math.random() * 2.2,
    vx: (Math.random() - 0.5) * 10,
    vy: -6 - Math.random() * 10,
    alpha: 0.15 + Math.random() * 0.25
  }));

  function triggerScreenShake(duration = 0.22, magnitude = 7) {
    screenShakeTime = Math.max(screenShakeTime, duration);
    screenShakeMagnitude = Math.max(screenShakeMagnitude, magnitude);
  }

  function spawnAlignmentSparks(cx, cy) {
    for (let i = 0; i < 14; i++) {
      const angle = (Math.PI * 2 * i) / 14 + Math.random() * 0.3;
      const speed = 70 + Math.random() * 110;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: 2 + Math.random() * 2.5,
        color: i % 2 === 0 ? "#22d3ee" : "#fde047",
        life: 0,
        maxLife: 0.35 + Math.random() * 0.2
      });
    }
  }

  function spawnVictoryConfetti() {
    const colors = ["#38bdf8", "#34d399", "#facc15", "#f472b6", "#a78bfa", "#fb923c"];
    for (let i = 0; i < 80; i++) {
      particles.push({
        x: CANVAS_SIZE * 0.2 + Math.random() * CANVAS_SIZE * 0.6,
        y: CANVAS_SIZE * 0.15 + Math.random() * 80,
        vx: (Math.random() - 0.5) * 260,
        vy: -120 - Math.random() * 180,
        r: 4 + Math.random() * 4,
        color: colors[i % colors.length],
        gravity: 320,
        confetti: true,
        life: 0,
        maxLife: 1.4 + Math.random() * 0.9
      });
    }
  }

  function updateDustMotes(dt) {
    for (const m of dustMotes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.y < -8) {
        m.y = CANVAS_SIZE + 8;
        m.x = Math.random() * CANVAS_SIZE;
      }
      if (m.x < -8) m.x = CANVAS_SIZE + 8;
      if (m.x > CANVAS_SIZE + 8) m.x = -8;
    }
  }

  function drawDustMotes() {
    ctx.save();
    for (const m of dustMotes) {
      ctx.fillStyle = `rgba(226, 232, 240, ${m.alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function spawnGoldenDust(tile) {
    const rows = tileGrid.length || 1;
    const cols = tileGrid[0]?.length || 1;
    const cellW = CANVAS_SIZE / cols;
    const cellH = CANVAS_SIZE / rows;
    const size = Math.min(cellW, cellH);
    const x = tile.col * cellW + (cellW - size) / 2;
    const y = tile.row * cellH + (cellH - size) / 2;
    const inset = Math.max(10, size * 0.08);
    const puffsPerEdge = 2;

    for (let i = 0; i < puffsPerEdge; i++) {
      const f = (i + 0.5) / puffsPerEdge;
      const edgePoints = [
        { px: x + f * size, py: y + inset, vx: (Math.random() - 0.5) * 10, vy: 8 + Math.random() * 8 },
        { px: x + f * size, py: y + size - inset, vx: (Math.random() - 0.5) * 10, vy: -8 - Math.random() * 8 },
        { px: x + inset, py: y + f * size, vx: 8 + Math.random() * 8, vy: (Math.random() - 0.5) * 10 },
        { px: x + size - inset, py: y + f * size, vx: -8 - Math.random() * 8, vy: (Math.random() - 0.5) * 10 }
      ];
      for (const p of edgePoints) {
        particles.push({
          x: p.px,
          y: p.py,
          vx: p.vx,
          vy: p.vy,
          r: 1.5 + Math.random() * 1.8,
          color: "rgba(251, 191, 36, 0.55)",
          life: 0,
          maxLife: 0.22 + Math.random() * 0.14
        });
      }
    }
  }

  const DIRS = [
    { key: "top", opp: "bottom", dr: -1, dc: 0 },
    { key: "right", opp: "left", dr: 0, dc: 1 },
    { key: "bottom", opp: "top", dr: 1, dc: 0 },
    { key: "left", opp: "right", dr: 0, dc: -1 }
  ];

  let energyResult = { visited: new Set(), reachedExit: false, pathEdges: [], orderedPath: [] };
  let energyPulseTime = 0;

  // Glowing orb glide state triggered when ENTRANCE connects to EXIT
  let orbState = {
    active: false,
    points: [],
    segmentIndex: 0,
    segmentT: 0,
    speed: 3.4, // tiles per second
    trail: []
  };

  function getCellCenter(row, col) {
    const rows = tileGrid.length || 1;
    const cols = tileGrid[0]?.length || 1;
    const cellW = CANVAS_SIZE / cols;
    const cellH = CANVAS_SIZE / rows;
    return { x: col * cellW + cellW / 2, y: row * cellH + cellH / 2 };
  }

  function startOrbSequence() {
    if (orbState.active || state !== GameState.PLAYING) return;
    if (!energyResult.reachedExit || energyResult.orderedPath.length < 2) return;

    orbState.active = true;
    orbState.points = energyResult.orderedPath.map((t) => getCellCenter(t.row, t.col));
    orbState.segmentIndex = 0;
    orbState.segmentT = 0;
    orbState.trail = [orbState.points[0]];
  }

  function updateOrb(dt) {
    if (!orbState.active) return;

    orbState.segmentT += orbState.speed * dt;
    while (orbState.segmentT >= 1 && orbState.segmentIndex < orbState.points.length - 1) {
      orbState.segmentT -= 1;
      orbState.segmentIndex += 1;
    }

    if (orbState.segmentIndex >= orbState.points.length - 1) {
      const endPt = orbState.points[orbState.points.length - 1];
      orbState.trail.push(endPt);
      orbState.active = false;
      score += calculateLevelBonus();
      totalGameSeconds += elapsedSeconds;
      if (levelIndex + 1 < 3) {
        setState(GameState.LEVEL_COMPLETE);
      } else {
        setState(GameState.VICTORY);
      }
      return;
    }

    const a = orbState.points[orbState.segmentIndex];
    const b = orbState.points[orbState.segmentIndex + 1];
    const x = a.x + (b.x - a.x) * orbState.segmentT;
    const y = a.y + (b.y - a.y) * orbState.segmentT;
    orbState.trail.push({ x, y });
    if (orbState.trail.length > 26) orbState.trail.shift();
  }

  function drawCuteElement(x, y, radius, isEscaping) {
    const bob = isEscaping ? Math.sin(energyPulseTime * 16) * 2 : Math.sin(energyPulseTime * 4) * 2.5;
    const cy = y + bob;
    const blinking = Math.sin(energyPulseTime * 1.9) > 0.96;

    ctx.save();
    // Soft outer body
    ctx.fillStyle = isEscaping ? "#6ee7b7" : "#bae6fd";
    ctx.strokeStyle = isEscaping ? "#059669" : "#0284c7";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Soft forehead highlight
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.beginPath();
    ctx.ellipse(x - radius * 0.28, cy - radius * 0.34, radius * 0.26, radius * 0.14, -0.5, 0, Math.PI * 2);
    ctx.fill();

    // Rosy cheeks
    ctx.fillStyle = "rgba(244, 114, 182, 0.55)";
    ctx.beginPath();
    ctx.ellipse(x - radius * 0.42, cy + radius * 0.14, radius * 0.18, radius * 0.11, 0, 0, Math.PI * 2);
    ctx.ellipse(x + radius * 0.42, cy + radius * 0.14, radius * 0.18, radius * 0.11, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes (with occasional cute blink)
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    if (blinking) {
      ctx.beginPath();
      ctx.moveTo(x - radius * 0.38, cy - radius * 0.08);
      ctx.lineTo(x - radius * 0.18, cy - radius * 0.08);
      ctx.moveTo(x + radius * 0.18, cy - radius * 0.08);
      ctx.lineTo(x + radius * 0.38, cy - radius * 0.08);
      ctx.stroke();
    } else {
      const eyeR = Math.max(2.6, radius * 0.16);
      ctx.beginPath();
      ctx.arc(x - radius * 0.28, cy - radius * 0.08, eyeR, 0, Math.PI * 2);
      ctx.arc(x + radius * 0.28, cy - radius * 0.08, eyeR, 0, Math.PI * 2);
      ctx.fill();

      // Tiny white eye sparkles
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x - radius * 0.32, cy - radius * 0.13, eyeR * 0.38, 0, Math.PI * 2);
      ctx.arc(x + radius * 0.24, cy - radius * 0.13, eyeR * 0.38, 0, Math.PI * 2);
      ctx.fill();
    }

    // Smile (big happy grin when escaping!)
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (isEscaping) {
      ctx.arc(x, cy + radius * 0.1, radius * 0.24, 0.1 * Math.PI, 0.9 * Math.PI, false);
    } else {
      ctx.arc(x, cy + radius * 0.12, radius * 0.18, 0.18 * Math.PI, 0.82 * Math.PI, false);
    }
    ctx.stroke();

    ctx.restore();
  }

  function drawOrb() {
    if (!orbState.trail.length || (!orbState.active && state === GameState.PLAYING)) return;

    ctx.save();
    // Glowing light trail
    if (orbState.trail.length > 1) {
      for (let i = 1; i < orbState.trail.length; i++) {
        const p0 = orbState.trail[i - 1];
        const p1 = orbState.trail[i];
        const alpha = i / orbState.trail.length;
        ctx.strokeStyle = `rgba(52, 211, 153, ${(alpha * 0.65).toFixed(3)})`;
        ctx.lineWidth = 4 + alpha * 12;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
    }

    // Cute escaping buddy head
    const head = orbState.trail[orbState.trail.length - 1];
    drawCuteElement(head.x, head.y, 19, true);
    ctx.restore();
  }

  // Crimson sentinel drones patrolling lanes via loop
  let drones = [];
  let occupiedTileKeys = new Set();

  function aabbOverlaps(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function spawnSentinelDrone(waypoints, speed = 120, size = 38) {
    if (!waypoints.length) return;
    const start = waypoints[0];
    drones.push({
      x: start.x,
      y: start.y,
      w: size,
      h: size,
      waypoints,
      waypointIndex: 1 % waypoints.length,
      speed
    });
  }

  function computeOccupiedTiles() {
    const occupied = new Set();
    const gridSize = tileGrid.length;
    if (!gridSize || !drones.length) return occupied;
    const cellSize = CANVAS_SIZE / gridSize;

    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < tileGrid[r].length; c++) {
        const tileBox = {
          x: c * cellSize + 6,
          y: r * cellSize + 6,
          w: cellSize - 12,
          h: cellSize - 12
        };
        for (const d of drones) {
          const droneBox = { x: d.x - d.w / 2, y: d.y - d.h / 2, w: d.w, h: d.h };
          if (aabbOverlaps(droneBox, tileBox)) {
            occupied.add(`${r},${c}`);
            break;
          }
        }
      }
    }
    return occupied;
  }

  function setsEqual(a, b) {
    if (a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }

  function updateDrones(dt) {
    if (!drones.length || state !== GameState.PLAYING) return;

    for (const d of drones) {
      const target = d.waypoints[d.waypointIndex];
      const dx = target.x - d.x;
      const dy = target.y - d.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= d.speed * dt + 1) {
        d.x = target.x;
        d.y = target.y;
        d.waypointIndex = (d.waypointIndex + 1) % d.waypoints.length;
      } else {
        d.x += (dx / dist) * d.speed * dt;
        d.y += (dy / dist) * d.speed * dt;
      }
    }

    const nextOccupied = computeOccupiedTiles();
    if (!setsEqual(nextOccupied, occupiedTileKeys)) {
      const hadActivePath = energyResult.visited.size > 1;
      occupiedTileKeys = nextOccupied;
      findConnectedPathBFS();
      if (hadActivePath && !energyResult.reachedExit) {
        SoundFX.warning();
        triggerScreenShake(0.2, 6);
      }
    }
  }

  function drawDrones() {
    if (!drones.length) return;
    const pulse = 0.5 + 0.5 * Math.sin(energyPulseTime * 8);

    ctx.save();
    for (const d of drones) {
      // Pulsing crimson warning ring
      const ringR = d.w * (0.85 + pulse * 0.35);
      ctx.beginPath();
      ctx.arc(d.x, d.y, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(239, 68, 68, ${(0.35 + pulse * 0.5).toFixed(3)})`;
      ctx.shadowColor = "rgba(239, 68, 68, 0.9)";
      ctx.shadowBlur = 12 + pulse * 10;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Drone body (crimson sentinel diamond/hex)
      ctx.fillStyle = "#dc2626";
      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.w * 0.48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Glowing sensor eye
      ctx.fillStyle = "#fef2f2";
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.w * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function findConnectedPathBFS() {
    const visited = new Set();
    const pathEdges = [];
    let startTile = null;

    for (let r = 0; r < tileGrid.length; r++) {
      for (let c = 0; c < tileGrid[r].length; c++) {
        if (tileGrid[r][c].type === TileType.ENTRANCE) {
          startTile = tileGrid[r][c];
          break;
        }
      }
      if (startTile) break;
    }

    if (!startTile) {
      energyResult = { visited, reachedExit: false, pathEdges };
      return energyResult;
    }

    const startKey = `${startTile.row},${startTile.col}`;
    if (occupiedTileKeys.has(startKey)) {
      energyResult = { visited, reachedExit: false, pathEdges };
      return energyResult;
    }

    const queue = [startTile];
    const parent = new Map();
    visited.add(startKey);
    let reachedExit = false;
    let exitTile = null;

    while (queue.length > 0) {
      const curr = queue.shift();
      if (curr.type === TileType.EXIT) {
        reachedExit = true;
        exitTile = curr;
      }

      for (const d of DIRS) {
        if (!curr.doorways[d.key]) continue;
        const nr = curr.row + d.dr;
        const nc = curr.col + d.dc;
        const nKey = `${nr},${nc}`;
        if (occupiedTileKeys.has(nKey)) continue; // Sentinel drone seals occupied doorways and breaks BFS
        const neighbor = tileGrid[nr]?.[nc];
        if (!neighbor || !neighbor.doorways[d.opp]) continue;

        pathEdges.push({ from: curr, to: neighbor });

        if (!visited.has(nKey)) {
          visited.add(nKey);
          parent.set(nKey, curr);
          queue.push(neighbor);
        }
      }
    }

    const orderedPath = [];
    if (reachedExit && exitTile) {
      let node = exitTile;
      while (node) {
        orderedPath.unshift(node);
        node = parent.get(`${node.row},${node.col}`) || null;
      }
    }

    energyResult = { visited, reachedExit, pathEdges, orderedPath };
    if (reachedExit) {
      startOrbSequence();
    }
    return energyResult;
  }

  function drawEnergyFlow() {
    if (!energyResult.visited.size) return;

    const pulse = 0.55 + 0.45 * Math.sin(energyPulseTime * 5);
    const color = energyResult.reachedExit ? "#10b981" : "#22d3ee";
    const glowColor = energyResult.reachedExit ? "rgba(16, 185, 129, 0.85)" : "rgba(34, 211, 238, 0.85)";

    ctx.save();
    ctx.lineCap = "round";
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = Math.max(4, TILE_SIZE * 0.075);

    // Draw pulsing energy beam between exact connected room centers
    ctx.beginPath();
    for (const edge of energyResult.pathEdges) {
      const p1 = getCellCenter(edge.from.row, edge.from.col);
      const p2 = getCellCenter(edge.to.row, edge.to.col);
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
    }
    ctx.stroke();

    // Draw only ONE cute element (at ENTRANCE while building the path; orbState glides it when connected)
    if (!orbState.active && energyResult.visited.size > 0) {
      const firstKey = energyResult.visited.values().next().value;
      const [r, c] = firstKey.split(",").map(Number);
      const center = getCellCenter(r, c);
      drawCuteElement(center.x, center.y, 19, false);
    }

    ctx.restore();
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.gravity) p.vy += p.gravity * dt;
      p.vx *= 0.92;
      p.vy *= p.confetti ? 0.985 : 0.92;
    }
  }

  function drawParticles() {
    if (!particles.length) return;
    ctx.save();
    for (const p of particles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color || "#fbbf24";
      if (p.confetti) {
        ctx.fillRect(p.x - p.r / 2, p.y - p.r / 2, p.r, p.r * 0.65);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.6 + 0.4 * alpha), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function createTile(row, col, type, step = 0) {
    const normalizedStep = ((step % 4) + 4) % 4;
    const initialAngle = normalizedStep * (Math.PI / 2);
    return {
      row,
      col,
      type,
      doorways: computeDoorways(type, normalizedStep),
      step: normalizedStep,
      visualAngle: initialAngle,
      targetAngle: initialAngle,
      animStartAngle: initialAngle,
      animElapsed: 0,
      scale: 1,
      isSpinning: false
    };
  }

  function rotateTile(tile, dir = 1) {
    if (!tile || tile.isSpinning) return false;
    if (tile.type === TileType.LOCKED) {
      SoundFX.locked();
      return false;
    }
    tile.step = (tile.step + dir + 4) % 4;
    tile.doorways = computeDoorways(tile.type, tile.step);
    tile.animStartAngle = tile.visualAngle;
    tile.targetAngle += dir * (Math.PI / 2);
    tile.animElapsed = 0;
    tile.isSpinning = true;
    SoundFX.rotate();
    return true;
  }

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hudLevel = document.getElementById("hud-level");
  const hudRotations = document.getElementById("hud-rotations");
  const hudTime = document.getElementById("hud-time");
  const hudScore = document.getElementById("hud-score");
  const btnRotLeft = document.getElementById("btn-rot-left");
  const btnRotRight = document.getElementById("btn-rot-right");
  const btnMute = document.getElementById("btn-mute");
  const btnMenu = document.getElementById("btn-menu");
  const btnReset = document.getElementById("btn-reset");

  // Web Audio API synthesizer (zero external files)
  const SoundFX = (() => {
    let audioCtx = null;
    let muted = false;

    function ensureContext() {
      if (muted) return null;
      if (!audioCtx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        audioCtx = new AudioCtx();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    }

    function playTone(freq, duration, type = "sine", volume = 0.14, endFreq = null, delay = 0) {
      const ac = ensureContext();
      if (!ac) return;
      const now = ac.currentTime + delay;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    return {
      isMuted: () => muted,
      toggleMute: () => {
        muted = !muted;
        if (btnMute) btnMute.textContent = muted ? "🔇" : "🔊";
        return muted;
      },
      rotate: () => playTone(260, 0.11, "triangle", 0.12, 420),
      locked: () => {
        playTone(110, 0.12, "sawtooth", 0.09, 85);
        playTone(95, 0.1, "square", 0.05, 75, 0.06);
      },
      align: () => {
        playTone(523.25, 0.16, "sine", 0.12, 659.25);
        playTone(783.99, 0.22, "triangle", 0.09, null, 0.07);
      },
      warning: () => playTone(220, 0.14, "sawtooth", 0.07, 150),
      victory: () => {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, i) => playTone(n, 0.28, "triangle", 0.14, null, i * 0.1));
      },
      fail: () => {
        playTone(300, 0.2, "sawtooth", 0.11, 220);
        playTone(210, 0.35, "sawtooth", 0.11, 120, 0.18);
      }
    };
  })();

  if (btnMute) {
    btnMute.addEventListener("click", () => SoundFX.toggleMute());
  }

  // Legend:
  // '#' = wall, '.' = floor, 'P' = player, 'S' = star, 'G' = goal
  // Level 01: 3x3 single-screen training grid (no timer, entrance left, exit right, solvable in 4 rotations CW)
  const LEVEL_01 = {
    name: "Level 01 — Training",
    size: 3,
    timeLimit: null, // No timer on training level
    tiles: [
      [
        { type: TileType.CORNER, step: 2 },
        { type: TileType.CORNER, step: 0 },     // Needs 1 CW -> step 1 (right+bottom)
        { type: TileType.CORNER, step: 1 }      // Needs 1 CW -> step 2 (left+bottom)
      ],
      [
        { type: TileType.ENTRANCE, step: 0 },   // Entrance on left, connects right
        { type: TileType.CORNER, step: 1 },     // Needs 2 CW -> step 3 (top+left)
        { type: TileType.EXIT, step: 0 }        // Exit on right, connects top
      ],
      [
        { type: TileType.LOCKED, step: 0 },
        { type: TileType.STRAIGHT, step: 1 },
        { type: TileType.T_JUNCTION, step: 2 }
      ]
    ]
  };

  // Automated guidance steps for Level 01 (auto-advances as each tile reaches targetStep)
  const LEVEL_01_GUIDANCE = [
    {
      row: 1,
      col: 1,
      targetStep: 3,
      hint: "Step 1/3: Click the center room twice (CW) to turn the path upward."
    },
    {
      row: 0,
      col: 1,
      targetStep: 1,
      hint: "Step 2/3: Click the top-middle room (CW) to link it to the right."
    },
    {
      row: 0,
      col: 2,
      targetStep: 2,
      hint: "Step 3/3: Click the top-right room (CW) to connect down to the EXIT!"
    }
  ];

  function getCurrentGuidanceStep() {
    if (levelIndex !== 0 || state !== GameState.PLAYING || orbState.active) return null;
    for (const step of LEVEL_01_GUIDANCE) {
      const tile = tileGrid[step.row]?.[step.col];
      if (tile && tile.step !== step.targetStep) {
        return step;
      }
    }
    return null;
  }

  function drawGuidanceOverlay() {
    const step = getCurrentGuidanceStep();
    if (!step) return;

    const gridSize = tileGrid.length || 3;
    const cellSize = CANVAS_SIZE / gridSize;
    const cx = step.col * cellSize + cellSize / 2;
    const cy = step.row * cellSize + cellSize / 2;
    const pulse = 0.5 + 0.5 * Math.sin(energyPulseTime * 6);

    ctx.save();

    // Clean pulsing golden ring around the next tile to click
    const ringRadius = cellSize * (0.37 + pulse * 0.025);
    ctx.beginPath();
    ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(250, 204, 21, ${(0.65 + pulse * 0.3).toFixed(3)})`;
    ctx.lineWidth = Math.max(3, cellSize * 0.018);
    ctx.setLineDash([12, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Neat curved clockwise rotation arrow
    const arrowR = cellSize * 0.2;
    const startA = -Math.PI * 0.75;
    const endA = Math.PI * 0.2;
    ctx.beginPath();
    ctx.arc(cx, cy, arrowR, startA, endA, false);
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = Math.max(4, cellSize * 0.024);
    ctx.lineCap = "round";
    ctx.stroke();

    // Tangent-aligned arrowhead at endA (pointing clockwise)
    const ax = cx + Math.cos(endA) * arrowR;
    const ay = cy + Math.sin(endA) * arrowR;
    const tangentAngle = endA + Math.PI / 2;
    const headLen = Math.max(12, cellSize * 0.068);
    const headW = headLen * 0.58;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(tangentAngle);
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.moveTo(headLen * 0.65, 0);
    ctx.lineTo(-headLen * 0.5, -headW);
    ctx.lineTo(-headLen * 0.5, headW);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Bottom hint banner
    const bannerH = 56;
    const bannerW = CANVAS_SIZE - 48;
    const bannerX = 24;
    const bannerY = CANVAS_SIZE - bannerH - 20;

    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(bannerX, bannerY, bannerW, bannerH, 10);
    } else {
      ctx.rect(bannerX, bannerY, bannerW, bannerH);
    }
    ctx.fill();
    ctx.stroke();

    const targetTile = tileGrid[step.row]?.[step.col];
    const cwClicksLeft = targetTile ? (step.targetStep - targetTile.step + 4) % 4 : 1;
    const hintText =
      cwClicksLeft === 1
        ? `${step.hint.replace(" twice (CW)", " (CW)")} (1 click left)`
        : `${step.hint} (${cwClicksLeft} clicks left)`;

    ctx.fillStyle = "#fef08a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 19px system-ui, -apple-system, sans-serif";
    ctx.fillText(hintText, CANVAS_SIZE / 2, bannerY + bannerH / 2);

    ctx.restore();
  }

  function loadLevel01() {
    tileGrid = [];
    drones = [];
    occupiedTileKeys = new Set();
    for (let r = 0; r < LEVEL_01.size; r++) {
      const row = [];
      for (let c = 0; c < LEVEL_01.size; c++) {
        const spec = LEVEL_01.tiles[r][c];
        row.push(createTile(r, c, spec.type, spec.step));
      }
      tileGrid.push(row);
    }
    selectedRow = 1;
    selectedCol = 1;
    rotations = 0;
    elapsedSeconds = 0;
    remainingSeconds = Infinity;
    findConnectedPathBFS();
    updateHud();
  }

  // Level 02: 4x4 grid with fair 75s timer and one steady sentinel drone patrolling the center lane
  // Scrambled to require moderate (~6-8) rotations to link (1,0) ENTRANCE -> (2,3) EXIT
  const LEVEL_02 = {
    name: "Level 02 — Center Lane",
    size: 4,
    timeLimit: 75,
    tiles: [
      [
        { type: TileType.CORNER, step: 2 },
        { type: TileType.STRAIGHT, step: 0 },
        { type: TileType.CORNER, step: 3 },
        { type: TileType.LOCKED, step: 0 }
      ],
      [
        { type: TileType.ENTRANCE, step: 0 },   // Open right -> (1,1)
        { type: TileType.CORNER, step: 1 },     // Needs 2 CW -> step 3 (top+left) or 1 CW -> step 2 (left+bottom)
        { type: TileType.STRAIGHT, step: 0 },   // Needs 1 CW -> step 1 (left+right)
        { type: TileType.CORNER, step: 2 }      // Needs 3 CW / 1 CCW -> step 1? Use bottom+left = step 2
      ],
      [
        { type: TileType.CORNER, step: 3 },
        { type: TileType.T_JUNCTION, step: 3 }, // Needs 2 CW -> step 1 (top+right+bottom)
        { type: TileType.CORNER, step: 0 },     // Needs 3 CW / 1 CCW -> step 3 (top+left)
        { type: TileType.EXIT, step: 0 }        // Open top & left
      ],
      [
        { type: TileType.LOCKED, step: 0 },
        { type: TileType.CORNER, step: 0 },     // Needs 1 CW -> step 1 (right+bottom) / top+right = step 0
        { type: TileType.STRAIGHT, step: 0 },   // Needs 1 CW -> step 1 (left+right)
        { type: TileType.CORNER, step: 1 }      // Needs 2 CW -> step 3 (top+left)
      ]
    ]
  };

  function loadLevel02() {
    tileGrid = [];
    drones = [];
    occupiedTileKeys = new Set();
    for (let r = 0; r < LEVEL_02.size; r++) {
      const row = [];
      for (let c = 0; c < LEVEL_02.size; c++) {
        const spec = LEVEL_02.tiles[r][c];
        row.push(createTile(r, c, spec.type, spec.step));
      }
      tileGrid.push(row);
    }

    // One steady sentinel drone patrolling the center lane vertically
    const cell = CANVAS_SIZE / LEVEL_02.size;
    const centerColX = cell * 1.5;
    spawnSentinelDrone(
      [
        { x: centerColX, y: cell * 0.5 },
        { x: centerColX, y: cell * 3.5 }
      ],
      95,
      40
    );

    selectedRow = 1;
    selectedCol = 1;
    rotations = 0;
    elapsedSeconds = 0;
    remainingSeconds = LEVEL_02.timeLimit;
    occupiedTileKeys = computeOccupiedTiles();
    findConnectedPathBFS();
    updateHud();
  }

  // Level 03: 5x4 grid, 90s timer, two locked anchor rooms, two synchronized sentinel drones on separate lanes
  const LEVEL_03 = {
    name: "Level 03 — Dual Lanes",
    rows: 5,
    cols: 4,
    timeLimit: 90,
    tiles: [
      [
        { type: TileType.CORNER, step: 1 },
        { type: TileType.STRAIGHT, step: 0 },
        { type: TileType.T_JUNCTION, step: 2 },
        { type: TileType.LOCKED, step: 0 }      // Locked anchor room 1
      ],
      [
        { type: TileType.ENTRANCE, step: 0 },
        { type: TileType.CROSS, step: 0 },
        { type: TileType.CORNER, step: 2 },
        { type: TileType.STRAIGHT, step: 1 }
      ],
      [
        { type: TileType.STRAIGHT, step: 1 },
        { type: TileType.T_JUNCTION, step: 1 },
        { type: TileType.CROSS, step: 0 },
        { type: TileType.CORNER, step: 0 }
      ],
      [
        { type: TileType.LOCKED, step: 0 },     // Locked anchor room 2
        { type: TileType.CORNER, step: 0 },
        { type: TileType.STRAIGHT, step: 0 },
        { type: TileType.EXIT, step: 0 }
      ],
      [
        { type: TileType.CORNER, step: 3 },
        { type: TileType.STRAIGHT, step: 1 },
        { type: TileType.T_JUNCTION, step: 0 },
        { type: TileType.CORNER, step: 2 }
      ]
    ]
  };

  function loadLevel03() {
    tileGrid = [];
    drones = [];
    occupiedTileKeys = new Set();
    for (let r = 0; r < LEVEL_03.rows; r++) {
      const row = [];
      for (let c = 0; c < LEVEL_03.cols; c++) {
        const spec = LEVEL_03.tiles[r][c];
        row.push(createTile(r, c, spec.type, spec.step));
      }
      tileGrid.push(row);
    }

    // Two synchronized sentinel drones patrolling separate vertical lanes in opposite phase
    const cellW = CANVAS_SIZE / LEVEL_03.cols;
    const cellH = CANVAS_SIZE / LEVEL_03.rows;
    spawnSentinelDrone(
      [
        { x: cellW * 1.5, y: cellH * 0.5 },
        { x: cellW * 1.5, y: cellH * 4.5 }
      ],
      105,
      38
    );
    spawnSentinelDrone(
      [
        { x: cellW * 2.5, y: cellH * 4.5 },
        { x: cellW * 2.5, y: cellH * 0.5 }
      ],
      105,
      38
    );

    selectedRow = 1;
    selectedCol = 1;
    rotations = 0;
    elapsedSeconds = 0;
    remainingSeconds = LEVEL_03.timeLimit;
    occupiedTileKeys = computeOccupiedTiles();
    findConnectedPathBFS();
    updateHud();
  }

  const LEVELS = [
    [
      "#########",
      "#P..#...#",
      "#...#.S.#",
      "#.#.#.#.#",
      "#.#...#.#",
      "#.#.###.#",
      "#...S...#",
      "###...#G#",
      "#########"
    ],
    [
      "#########",
      "#P#...#G#",
      "#.#.#.#.#",
      "#...#S..#",
      "###.#.###",
      "#S..#...#",
      "#.#.###.#",
      "#...S...#",
      "#########"
    ]
  ];

  let state = GameState.MENU;
  let levelIndex = 0;
  let grid = [];
  let player = { x: 1, y: 1 };
  let stars = [];
  let totalStars = 0;
  let collectedStars = 0;
  let goal = { x: 7, y: 7 };
  let rotations = 0;
  let score = 0;
  let elapsedSeconds = 0;
  let totalGameSeconds = 0;
  let remainingSeconds = LEVEL_TIME_LIMIT;

  // Smooth room rotation state (radians)
  let targetAngle = 0;
  let currentAngle = 0;
  let orientation = 0; // 0, 1, 2, 3 (90 deg steps clockwise)

  let victoryMapAnimTime = 0;

  function setState(nextState) {
    if (state !== nextState) {
      if (nextState === GameState.LEVEL_COMPLETE || nextState === GameState.VICTORY) {
        SoundFX.victory();
        spawnVictoryConfetti();
        if (nextState === GameState.VICTORY) {
          victoryMapAnimTime = 0;
        }
      } else if (nextState === GameState.GAME_OVER) {
        SoundFX.fail();
        triggerScreenShake(0.28, 9);
      }
    }
    state = nextState;
    updateHud();
  }

  function loadLevel(index, nextState = GameState.PLAYING) {
    levelIndex = ((index % 3) + 3) % 3;
    orbState = {
      active: false,
      points: [],
      segmentIndex: 0,
      segmentT: 0,
      speed: 3.4,
      trail: []
    };
    particles = [];
    screenShakeTime = 0;
    screenShakeMagnitude = 0;
    targetAngle = 0;
    currentAngle = 0;
    orientation = 0;

    if (levelIndex === 0) loadLevel01();
    else if (levelIndex === 1) loadLevel02();
    else loadLevel03();

    setState(nextState);
  }

  let lastLevelBreakdown = { base: 500, timeBonus: 0, moveBonus: 0, total: 0 };

  function calculateLevelBonus() {
    const base = 500;
    const timeBonus = Number.isFinite(remainingSeconds) ? Math.floor(Math.max(0, remainingSeconds) * 10) : 200;
    const moveBonus = Math.max(0, 300 - rotations * 15);
    const total = base + timeBonus + moveBonus;
    lastLevelBreakdown = { base, timeBonus, moveBonus, total };
    return total;
  }

  function updateHud() {
    hudLevel.textContent = `${levelIndex + 1}/3`;
    hudRotations.textContent = String(rotations);
    if (hudScore) hudScore.textContent = String(score);

    hudTime.classList.remove("timer-warning", "timer-training");
    if (levelIndex === 0 || !Number.isFinite(remainingSeconds)) {
      hudTime.textContent = "TRAINING";
      hudTime.classList.add("timer-training");
    } else {
      const displayTime = Math.max(0, remainingSeconds);
      const mins = String(Math.floor(displayTime / 60)).padStart(2, "0");
      const secs = String(Math.floor(displayTime % 60)).padStart(2, "0");
      hudTime.textContent = `${mins}:${secs}`;
      if (displayTime < 15) {
        hudTime.classList.add("timer-warning");
      }
    }
  }

  function rotateRoom(dir) {
    // dir: -1 = counter-clockwise (Q), +1 = clockwise (E)
    if (state !== GameState.PLAYING) return;
    orientation = (orientation + dir + 4) % 4;
    targetAngle += dir * (Math.PI / 2);
    rotations += 1;
    updateHud();
  }

  function screenDirToGridDir(dx, dy) {
    // Rotate input vector inversely to room orientation so arrows always move visually on screen
    let gx = dx;
    let gy = dy;
    for (let i = 0; i < orientation; i++) {
      const nx = gy;
      const ny = -gx;
      gx = nx;
      gy = ny;
    }
    return { dx: gx, dy: gy };
  }

  function tryMove(screenDx, screenDy) {
    if (state !== GameState.PLAYING) return;
    const { dx, dy } = screenDirToGridDir(screenDx, screenDy);
    const nx = player.x + dx;
    const ny = player.y + dy;

    if (nx < 0 || ny < 0 || nx >= GRID_SIZE || ny >= GRID_SIZE) return;
    if (grid[ny][nx] === 1) return;

    player.x = nx;
    player.y = ny;

    for (const star of stars) {
      if (!star.collected && star.x === player.x && star.y === player.y) {
        star.collected = true;
        collectedStars += 1;
      }
    }

    if (player.x === goal.x && player.y === goal.y && collectedStars === totalStars) {
      if (levelIndex + 1 < LEVELS.length) {
        setState(GameState.LEVEL_COMPLETE);
      } else {
        setState(GameState.VICTORY);
      }
    }

    updateHud();
  }

  function getTileAtCanvasPos(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;
    const rows = tileGrid.length;
    const cols = tileGrid[0]?.length || 0;
    if (!rows || !cols) return null;
    const cellW = canvas.width / cols;
    const cellH = canvas.height / rows;
    const col = Math.floor(x / cellW);
    const row = Math.floor(y / cellH);
    if (row < 0 || col < 0 || row >= rows || col >= cols) return null;
    return tileGrid[row]?.[col] || null;
  }

  function handlePointerRotate(e, dir) {
    if (state !== GameState.PLAYING || orbState.active) return;
    const tile = getTileAtCanvasPos(e.clientX, e.clientY);
    if (!tile) return;
    selectedRow = tile.row;
    selectedCol = tile.col;
    if (rotateTile(tile, dir)) {
      rotations += 1;
      updateHud();
    }
  }

  canvas.addEventListener("click", (e) => {
    if (orbState.active) return;
    if (state !== GameState.PLAYING && overlayButtonRect) {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = (e.clientX - rect.left) * (canvas.width / rect.width);
      const y = (e.clientY - rect.top) * (canvas.height / rect.height);
      const b = overlayButtonRect;
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        if (state === GameState.MENU) setState(GameState.PLAYING);
        else if (state === GameState.LEVEL_COMPLETE) loadLevel(levelIndex + 1, GameState.PLAYING);
        else if (state === GameState.GAME_OVER) loadLevel(levelIndex, GameState.PLAYING);
        else if (state === GameState.VICTORY) {
          score = 0;
          loadLevel(0, GameState.PLAYING);
        }
        return;
      }
    }
    handlePointerRotate(e, 1); // Left-click: 90 deg clockwise
  });

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    handlePointerRotate(e, -1); // Right-click: 90 deg counter-clockwise
  });

  function moveCursor(dCol, dRow) {
    if (state !== GameState.PLAYING) return;
    selectedCol = Math.max(0, Math.min(GRID_SIZE - 1, selectedCol + dCol));
    selectedRow = Math.max(0, Math.min(GRID_SIZE - 1, selectedRow + dRow));
  }

  function rotateSelectedTile(dir = 1) {
    if (state !== GameState.PLAYING) return;
    const tile = tileGrid[selectedRow]?.[selectedCol];
    if (rotateTile(tile, dir)) {
      rotations += 1;
      updateHud();
    }
  }

  let tileGrid = [];
  let selectedRow = 0;
  let selectedCol = 0;

  function buildTileGrid() {
    tileGrid = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      const row = [];
      for (let c = 0; c < GRID_SIZE; c++) {
        const isWall = grid[r]?.[c] === 1;
        const type = isWall ? TileType.LOCKED : TileType.CORNER;
        row.push(createTile(r, c, type, 0));
      }
      tileGrid.push(row);
    }
    selectedRow = player.y;
    selectedCol = player.x;
    findConnectedPathBFS();
  }

  function handleKeyDown(e) {
    if (orbState.active) return;
    const key = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      e.preventDefault();
    }

    if (state === GameState.MENU) {
      if (key === "enter" || key === " ") setState(GameState.PLAYING);
      return;
    }

    if (state === GameState.LEVEL_COMPLETE) {
      if (key === "enter" || key === " ") loadLevel(levelIndex + 1, GameState.PLAYING);
      return;
    }

    if (state === GameState.GAME_OVER) {
      if (key === "enter" || key === " " || key === "r") loadLevel(levelIndex, GameState.PLAYING);
      return;
    }

    if (state === GameState.VICTORY) {
      if (key === "enter" || key === " " || key === "r") loadLevel(0, GameState.PLAYING);
      return;
    }

    if (key === "m") {
      SoundFX.toggleMute();
      return;
    }
    if (key === "q") rotateRoom(-1);
    else if (key === "e") rotateRoom(1);
    else if (key === "r") restartCurrentLevel();
    else if (key === " " || key === "enter") rotateSelectedTile(1);
    else if (key === "arrowup" || key === "w") {
      moveCursor(0, -1);
      tryMove(0, -1);
    } else if (key === "arrowdown" || key === "s") {
      moveCursor(0, 1);
      tryMove(0, 1);
    } else if (key === "arrowleft" || key === "a") {
      moveCursor(-1, 0);
      tryMove(-1, 0);
    } else if (key === "arrowright" || key === "d") {
      moveCursor(1, 0);
      tryMove(1, 0);
    }
  }

  function restartCurrentLevel() {
    orbState = {
      active: false,
      points: [],
      segmentIndex: 0,
      segmentT: 0,
      speed: 3.4,
      trail: []
    };
    particles = [];
    drones = [];
    occupiedTileKeys = new Set();
    screenShakeTime = 0;
    screenShakeMagnitude = 0;
    rotations = 0;
    elapsedSeconds = 0;
    if (levelIndex === 0) {
      loadLevel01();
      setState(GameState.PLAYING);
    } else if (levelIndex === 1) {
      loadLevel02();
      setState(GameState.PLAYING);
    } else if (levelIndex === 2) {
      loadLevel03();
      setState(GameState.PLAYING);
    } else {
      loadLevel(levelIndex, GameState.PLAYING);
    }
  }

  btnRotLeft.addEventListener("click", () => rotateRoom(-1));
  btnRotRight.addEventListener("click", () => rotateRoom(1));
  if (btnMenu) {
    btnMenu.addEventListener("click", () => {
      orbState.active = false;
      setState(GameState.MENU);
    });
  }
  btnReset.addEventListener("click", () => restartCurrentLevel());
  window.addEventListener("keydown", handleKeyDown);

  function drawStar(cx, cy, outerR, innerR) {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawLockIcon(cx, cy, size) {
    const bodyW = size * 0.34;
    const bodyH = size * 0.28;
    const bodyX = cx - bodyW / 2;
    const bodyY = cy - bodyH * 0.2;
    const shackleR = bodyW * 0.32;

    ctx.save();

    // Shackle (metallic arc)
    ctx.beginPath();
    ctx.arc(cx, bodyY, shackleR, Math.PI, 0, false);
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = Math.max(3, size * 0.045);
    ctx.lineCap = "round";
    ctx.stroke();

    // Inner shackle highlight
    ctx.beginPath();
    ctx.arc(cx, bodyY, shackleR, Math.PI * 1.15, Math.PI * 1.65, false);
    ctx.strokeStyle = "#f1f5f9";
    ctx.lineWidth = Math.max(1.5, size * 0.018);
    ctx.stroke();

    // Metallic body gradient
    const grad = ctx.createLinearGradient(bodyX, bodyY, bodyX + bodyW, bodyY + bodyH);
    grad.addColorStop(0, "#94a3b8");
    grad.addColorStop(0.45, "#e2e8f0");
    grad.addColorStop(0.55, "#64748b");
    grad.addColorStop(1, "#475569");

    ctx.fillStyle = grad;
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(bodyX, bodyY, bodyW, bodyH, size * 0.04);
    } else {
      ctx.rect(bodyX, bodyY, bodyW, bodyH);
    }
    ctx.fill();
    ctx.stroke();

    // Keyhole
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(cx, bodyY + bodyH * 0.42, size * 0.036, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(cx - size * 0.016, bodyY + bodyH * 0.42, size * 0.032, bodyH * 0.3);

    ctx.restore();
  }

  function drawRoomTile(tile, x, y, size) {
    const cx = x + size / 2;
    const cy = y + size / 2;
    const pad = Math.max(2, size * 0.03);
    const inner = size - pad * 2;
    const corridorW = size * 0.34;
    const halfCorridor = corridorW / 2;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tile.visualAngle);
    ctx.scale(tile.scale || 1, tile.scale || 1);
    ctx.translate(-cx, -cy);

    // Lift shadow & subtle glow while the room is spinning
    if (tile.isSpinning) {
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fillRect(x + pad + 4, y + pad + 6, inner, inner);
      ctx.restore();
    }

    // 1. Dark stone room wall base
    const stoneGrad = ctx.createLinearGradient(x, y, x + size, y + size);
    if (tile.type === TileType.ENTRANCE) {
      stoneGrad.addColorStop(0, "#0c4a6e");
      stoneGrad.addColorStop(0.5, "#15324b");
      stoneGrad.addColorStop(1, "#0b1e2e");
    } else if (tile.type === TileType.EXIT) {
      stoneGrad.addColorStop(0, "#064e3b");
      stoneGrad.addColorStop(0.5, "#0d352c");
      stoneGrad.addColorStop(1, "#081f1a");
    } else {
      stoneGrad.addColorStop(0, "#242c3d");
      stoneGrad.addColorStop(0.5, "#1a2232");
      stoneGrad.addColorStop(1, "#121826");
    }
    ctx.fillStyle = stoneGrad;
    ctx.fillRect(x + pad, y + pad, inner, inner);

    // Outer bevel stroke (clean crisp border for ENTRANCE and EXIT)
    if (tile.type === TileType.ENTRANCE || tile.type === TileType.EXIT) {
      const isEnt = tile.type === TileType.ENTRANCE;
      ctx.strokeStyle = isEnt ? "#38bdf8" : "#34d399";
      ctx.lineWidth = 3;
      ctx.strokeRect(x + pad + 1.5, y + pad + 1.5, inner - 3, inner - 3);
    } else {
      ctx.strokeStyle = tile.isSpinning ? "#7dd3fc" : "#334155";
      ctx.lineWidth = tile.isSpinning ? 2.5 : 2;
      ctx.strokeRect(x + pad + 1, y + pad + 1, inner - 2, inner - 2);
    }

    // 2. Warm recessed corridors for open doorways (from base doorways before visual rotation)
    const base = BASE_DOORWAYS[tile.type] || BASE_DOORWAYS[TileType.LOCKED];
    const hasAnyDoor = base.top || base.right || base.bottom || base.left;

    if (hasAnyDoor) {
      const warmGrad = ctx.createRadialGradient(cx, cy, corridorW * 0.1, cx, cy, size * 0.52);
      warmGrad.addColorStop(0, "#7c5c3e");
      warmGrad.addColorStop(0.55, "#59412d");
      warmGrad.addColorStop(1, "#3b2a1e");
      ctx.fillStyle = warmGrad;

      // Central junction
      ctx.fillRect(cx - halfCorridor, cy - halfCorridor, corridorW, corridorW);

      if (base.top) ctx.fillRect(cx - halfCorridor, y + pad, corridorW, size / 2 - pad);
      if (base.bottom) ctx.fillRect(cx - halfCorridor, cy, corridorW, size / 2 - pad);
      if (base.left) ctx.fillRect(x + pad, cy - halfCorridor, size / 2 - pad, corridorW);
      if (base.right) ctx.fillRect(cx, cy - halfCorridor, size / 2 - pad, corridorW);

      // 3. Glowing doorway sockets on open edges
      const socketColor =
        tile.type === TileType.ENTRANCE
          ? "#38bdf8"
          : tile.type === TileType.EXIT
            ? "#34d399"
            : "#fbbf24";

      const drawSocket = (sx, sy, w, h) => {
        ctx.fillStyle = socketColor;
        ctx.fillRect(sx, sy, w, h);
      };

      const socketDepth = Math.max(4, size * 0.06);
      const socketLen = corridorW * 0.72;
      if (base.top) drawSocket(cx - socketLen / 2, y + pad, socketLen, socketDepth);
      if (base.bottom) drawSocket(cx - socketLen / 2, y + size - pad - socketDepth, socketLen, socketDepth);
      if (base.left) drawSocket(x + pad, cy - socketLen / 2, socketDepth, socketLen);
      if (base.right) drawSocket(x + size - pad - socketDepth, cy - socketLen / 2, socketDepth, socketLen);
    }

    // 4. Inner shadows around the stone frame for depth
    ctx.strokeStyle = "rgba(0, 0, 0, 0.55)";
    ctx.lineWidth = Math.max(4, size * 0.055);
    ctx.strokeRect(x + pad + 3, y + pad + 3, inner - 6, inner - 6);

    ctx.restore();

    // 5. Metallic lock icon on non-rotatable (LOCKED) tiles (kept upright)
    if (tile.type === TileType.LOCKED) {
      drawLockIcon(cx, cy, size);
    }

    // 6. Crisp upright ENTRANCE / EXIT labels so start and goal are unmistakable
    if (tile.type === TileType.ENTRANCE || tile.type === TileType.EXIT) {
      const isEntrance = tile.type === TileType.ENTRANCE;
      const label = isEntrance ? "ENTRANCE" : "EXIT";
      const badgeColor = isEntrance ? "#0284c7" : "#059669";
      const borderColor = isEntrance ? "#7dd3fc" : "#6ee7b7";
      const badgeW = Math.min(size * 0.72, isEntrance ? 128 : 90);
      const badgeH = Math.max(24, size * 0.14);
      const badgeX = cx - badgeW / 2;
      const badgeY = y + size - pad - badgeH - 8;

      ctx.save();
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 6);
      else ctx.rect(badgeX, badgeY, badgeW, badgeH);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = borderColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `800 ${Math.max(11, Math.round(size * 0.068))}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(label, cx, badgeY + badgeH / 2);
      ctx.restore();
    }
  }

  function render() {
    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Background
    ctx.fillStyle = "#0b1120";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    ctx.save();
    if (screenShakeTime > 0) {
      const sx = (Math.random() - 0.5) * 2 * screenShakeMagnitude;
      const sy = (Math.random() - 0.5) * 2 * screenShakeMagnitude;
      ctx.translate(sx, sy);
    }

    // Draw the real rotating room tiles from tileGrid
    const rows = tileGrid.length;
    const cols = tileGrid[0]?.length || 0;
    if (rows && cols) {
      const cellW = CANVAS_SIZE / cols;
      const cellH = CANVAS_SIZE / rows;
      const size = Math.min(cellW, cellH);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const tile = tileGrid[r][c];
          const x = c * cellW + (cellW - size) / 2;
          const y = r * cellH + (cellH - size) / 2;
          drawRoomTile(tile, x, y, size);

          // Highlight currently selected tile cursor
          if (r === selectedRow && c === selectedCol && state === GameState.PLAYING) {
            ctx.save();
            ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
            ctx.lineWidth = 4;
            ctx.strokeRect(x + 4, y + 4, size - 8, size - 8);
            ctx.restore();
          }

          // Sealed tint if occupied by a sentinel drone
          if (occupiedTileKeys.has(`${r},${c}`)) {
            ctx.save();
            ctx.fillStyle = "rgba(220, 38, 38, 0.22)";
            ctx.fillRect(x + 4, y + 4, size - 8, size - 8);
            ctx.restore();
          }
        }
      }
    }

    ctx.restore();

    drawDustMotes();
    drawEnergyFlow();
    drawDrones();
    drawOrb();
    drawParticles();
    drawGuidanceOverlay();

  function formatTime(secs) {
    const s = Math.max(0, Math.round(secs));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
  }

  // State overlays
    overlayButtonRect = null;
    if (state === GameState.MENU) {
      drawMenuOverlay();
    } else if (state === GameState.LEVEL_COMPLETE) {
      drawPanelOverlay(
        `LEVEL ${levelIndex + 1} COMPLETE!`,
        `Time taken: ${formatTime(elapsedSeconds)}`,
        "NEXT LEVEL",
        "#10b981"
      );
    } else if (state === GameState.GAME_OVER) {
      drawPanelOverlay(
        "GAME OVER",
        "Time ran out! Give it another shot.",
        "TRY AGAIN",
        "#ef4444"
      );
    } else if (state === GameState.VICTORY) {
      drawVictoryMapOverlay();
    }
  }

  let overlayButtonRect = null;

  function drawOverlayButton(cx, cy, w, h, label, accentColor) {
    const x = cx - w / 2;
    const y = cy - h / 2;
    overlayButtonRect = { x, y, w, h };

    ctx.fillStyle = accentColor;
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, 12);
    } else {
      ctx.rect(x, y, w, h);
    }
    ctx.fill();

    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "800 22px system-ui, -apple-system, sans-serif";
    ctx.fillText(label, cx, cy);
  }

  function drawMenuOverlay() {
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#38bdf8";
    ctx.font = "800 62px system-ui, -apple-system, sans-serif";
    ctx.fillText("ROTATING ROOMS", CANVAS_SIZE / 2, CANVAS_SIZE / 2 - 140);

    // Controls box
    const boxW = 540;
    const boxH = 160;
    const boxX = (CANVAS_SIZE - boxW) / 2;
    const boxY = CANVAS_SIZE / 2 - 65;
    ctx.fillStyle = "rgba(30, 41, 59, 0.9)";
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(boxX, boxY, boxW, boxH, 12);
    else ctx.rect(boxX, boxY, boxW, boxH);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 19px system-ui, -apple-system, sans-serif";
    ctx.fillText("Left-Click / Space / Enter — Rotate CW 90°", CANVAS_SIZE / 2, boxY + 42);
    ctx.fillText("Right-Click — Rotate CCW 90°", CANVAS_SIZE / 2, boxY + 80);
    ctx.fillText("Arrows / WASD — Move   •   M — Mute   •   R — Restart", CANVAS_SIZE / 2, boxY + 118);

    drawOverlayButton(CANVAS_SIZE / 2, CANVAS_SIZE / 2 + 150, 220, 58, "PLAY", "#38bdf8");
    ctx.restore();
  }

  function formatTime(secs) {
    const s = Math.max(0, Math.round(secs));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
  }

  function drawVictoryMapOverlay() {
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#facc15";
    ctx.font = "800 54px system-ui, -apple-system, sans-serif";
    ctx.fillText("ALL LEVELS COMPLETE!", CANVAS_SIZE / 2, CANVAS_SIZE / 2 - 170);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 24px system-ui, -apple-system, sans-serif";
    ctx.fillText(`Total time: ${formatTime(totalGameSeconds)}`, CANVAS_SIZE / 2, CANVAS_SIZE / 2 - 110);

    // Animated stepping-stones journey map: Level 1 -> Level 2 -> Level 3
    const mapY = CANVAS_SIZE / 2 - 10;
    const nodeXs = [CANVAS_SIZE * 0.25, CANVAS_SIZE * 0.5, CANVAS_SIZE * 0.75];
    const labels = ["LEVEL 1", "LEVEL 2", "LEVEL 3"];
    const subLabels = ["3×3 Training", "4×4 Center Lane", "5×4 Dual Lanes"];

    const t = victoryMapAnimTime;

    // Animated connecting emerald stepping-stone segments
    ctx.lineCap = "round";
    ctx.lineWidth = 8;
    // Track background
    ctx.strokeStyle = "rgba(51, 65, 85, 0.8)";
    ctx.beginPath();
    ctx.moveTo(nodeXs[0], mapY);
    ctx.lineTo(nodeXs[2], mapY);
    ctx.stroke();

    // Segment 1 -> 2 (0.4s to 1.0s) with animated stepping dots
    const seg1 = Math.max(0, Math.min(1, (t - 0.4) / 0.6));
    if (seg1 > 0) {
      ctx.strokeStyle = "#10b981";
      ctx.setLineDash([10, 12]);
      ctx.lineDashOffset = -t * 28;
      ctx.beginPath();
      ctx.moveTo(nodeXs[0], mapY);
      ctx.lineTo(nodeXs[0] + (nodeXs[1] - nodeXs[0]) * seg1, mapY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Segment 2 -> 3 (1.2s to 1.8s) with animated stepping dots
    const seg2 = Math.max(0, Math.min(1, (t - 1.2) / 0.6));
    if (seg2 > 0) {
      ctx.strokeStyle = "#10b981";
      ctx.setLineDash([10, 12]);
      ctx.lineDashOffset = -t * 28;
      ctx.beginPath();
      ctx.moveTo(nodeXs[1], mapY);
      ctx.lineTo(nodeXs[1] + (nodeXs[2] - nodeXs[1]) * seg2, mapY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Stepping stone pop-in nodes (staggered at 0.0s, 0.9s, 1.7s) + gentle celebratory bob
    const nodeStarts = [0.0, 0.9, 1.7];
    for (let i = 0; i < 3; i++) {
      const nx = nodeXs[i];
      const p = Math.max(0, Math.min(1, (t - nodeStarts[i]) / 0.35));
      const pop = p === 0 ? 0 : p < 0.7 ? (p / 0.7) * 1.15 : 1.15 - ((p - 0.7) / 0.3) * 0.15;
      const stoneBob = t >= 1.8 ? Math.sin((t - 1.8) * 5 + i * 1.2) * 5 : 0;

      // Base stone placeholder
      ctx.fillStyle = "#1e293b";
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(nx, mapY + stoneBob, 42, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (pop > 0) {
        ctx.save();
        ctx.translate(nx, mapY + stoneBob);
        ctx.scale(pop, pop);

        // 2D stepping stone shadow underneath
        ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
        ctx.beginPath();
        ctx.ellipse(0, 44, 34, 10, 0, 0, Math.PI * 2);
        ctx.fill();

        // 2D stone rim
        ctx.fillStyle = "#047857";
        ctx.beginPath();
        ctx.arc(0, 6, 42, 0, Math.PI * 2);
        ctx.fill();

        // 2D stone top surface
        ctx.fillStyle = "#10b981";
        ctx.strokeStyle = "#6ee7b7";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, 42, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Checkmark
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 6;
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(-14, 2);
        ctx.lineTo(-3, 13);
        ctx.lineTo(16, -11);
        ctx.stroke();

        ctx.restore();
      }

      // Label below node
      ctx.globalAlpha = p > 0 ? 1 : 0.45;
      ctx.fillStyle = "#f1f5f9";
      ctx.font = "800 20px system-ui, -apple-system, sans-serif";
      ctx.fillText(labels[i], nx, mapY + 70);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "500 15px system-ui, -apple-system, sans-serif";
      ctx.fillText(subLabels[i], nx, mapY + 94);
      ctx.globalAlpha = 1;
    }

    // Cute buddy hopping along the stepping stones, then dancing happily on Level 3!
    let buddyX = nodeXs[0];
    let buddyY = mapY - 58;
    let danceAngle = 0;
    let isDancing = false;
    if (t >= 0.4 && t < 1.0) {
      buddyX = nodeXs[0] + (nodeXs[1] - nodeXs[0]) * seg1;
      buddyY = mapY - 58 - Math.sin(seg1 * Math.PI) * 34;
    } else if (t >= 1.0 && t < 1.2) {
      buddyX = nodeXs[1];
    } else if (t >= 1.2 && t < 1.8) {
      buddyX = nodeXs[1] + (nodeXs[2] - nodeXs[1]) * seg2;
      buddyY = mapY - 58 - Math.sin(seg2 * Math.PI) * 34;
    } else if (t >= 1.8) {
      isDancing = true;
      const dtDance = t - 1.8;
      buddyX = nodeXs[2] + Math.sin(dtDance * 6) * 10;
      buddyY = mapY - 58 - Math.abs(Math.sin(dtDance * 7.5)) * 24;
      danceAngle = Math.sin(dtDance * 8) * 0.22;
    }

    ctx.save();
    ctx.translate(buddyX, buddyY);
    ctx.rotate(danceAngle);
    if (isDancing) {
      // Cute waving arms & dancing little legs
      const wave = Math.sin(t * 14) * 10;
      const kick = Math.sin(t * 14) * 6;
      ctx.strokeStyle = "#6ee7b7";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      // Arms
      ctx.moveTo(-24, -2);
      ctx.lineTo(-42, -16 + wave);
      ctx.moveTo(24, -2);
      ctx.lineTo(42, -16 - wave);
      // Legs
      ctx.moveTo(-10, 24);
      ctx.lineTo(-14 + kick, 38);
      ctx.moveTo(10, 24);
      ctx.lineTo(14 - kick, 38);
      ctx.stroke();
    }
    drawCuteElement(0, 0, 28, true);
    ctx.restore();

    drawOverlayButton(CANVAS_SIZE / 2, CANVAS_SIZE / 2 + 165, 250, 58, "PLAY AGAIN", "#facc15");
    ctx.restore();
  }

  function drawPanelOverlay(title, subtitle, buttonLabel, accentColor) {
    ctx.save();
    ctx.fillStyle = "rgba(15, 23, 42, 0.84)";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = accentColor;
    ctx.font = "800 58px system-ui, -apple-system, sans-serif";
    ctx.fillText(title, CANVAS_SIZE / 2, CANVAS_SIZE / 2 - 70);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 26px system-ui, -apple-system, sans-serif";
    ctx.fillText(subtitle, CANVAS_SIZE / 2, CANVAS_SIZE / 2 - 8);

    drawOverlayButton(CANVAS_SIZE / 2, CANVAS_SIZE / 2 + 78, 250, 58, buttonLabel, accentColor);
    ctx.restore();
  }

  let lastFrameTime = performance.now();
  let hudTick = 0;

  function update(dt) {
    if (state === GameState.PLAYING) {
      elapsedSeconds += dt;
      remainingSeconds = Math.max(0, remainingSeconds - dt);
      if (remainingSeconds <= 0) {
        setState(GameState.GAME_OVER);
      }

      hudTick += dt;
      if (hudTick >= 0.25) {
        hudTick = 0;
        updateHud();
      }
    }

    // Smooth angle interpolation for room and individual tiles
    const diff = targetAngle - currentAngle;
    currentAngle += diff * Math.min(1, dt * 12);
    if (Math.abs(diff) < 0.001) currentAngle = targetAngle;

    // Smooth 180ms cubic ease-out rotation with 1.06 scale bounce
    for (let r = 0; r < tileGrid.length; r++) {
      for (let c = 0; c < tileGrid[r].length; c++) {
        const tile = tileGrid[r][c];
        if (!tile.isSpinning) continue;
        tile.animElapsed += dt;
        const t = Math.min(1, tile.animElapsed / ROTATE_DURATION);
        const eased = easeOutCubic(t);
        tile.visualAngle = tile.animStartAngle + (tile.targetAngle - tile.animStartAngle) * eased;
        tile.scale = 1 + 0.06 * Math.sin(t * Math.PI);
        if (t >= 1) {
          tile.visualAngle = tile.targetAngle;
          tile.scale = 1;
          tile.isSpinning = false;
          spawnGoldenDust(tile);
          findConnectedPathBFS();
        }
      }
    }

    if (screenShakeTime > 0) {
      screenShakeTime = Math.max(0, screenShakeTime - dt);
    }
    if (state === GameState.VICTORY) {
      victoryMapAnimTime += dt;
    }
    energyPulseTime += dt;
    updateDustMotes(dt);
    updateDrones(dt);
    if (state === GameState.PLAYING && !orbState.active) {
      occupiedTileKeys = computeOccupiedTiles();
      findConnectedPathBFS();
    }
    updateOrb(dt);
    updateParticles(dt);
  }

  function loop(now) {
    requestAnimationFrame(loop);

    const frameElapsed = now - lastFrameTime;
    if (frameElapsed < FRAME_DURATION) return;

    // Preserve frame cadence and clamp delta time to prevent large simulation jumps
    lastFrameTime = now - (frameElapsed % FRAME_DURATION);
    const dt = Math.min(frameElapsed / 1000, MAX_DT);

    update(dt);
    render();
  }

  loadLevel(0, GameState.MENU);
  requestAnimationFrame(loop);
})();
