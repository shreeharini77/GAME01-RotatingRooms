(() => {
  "use strict";

  const CANVAS_SIZE = 960;
  const GRID_SIZE = 9;
  const TILE_SIZE = CANVAS_SIZE / GRID_SIZE;

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const hudLevel = document.getElementById("hud-level");
  const hudRotations = document.getElementById("hud-rotations");
  const hudStars = document.getElementById("hud-stars");
  const hudTime = document.getElementById("hud-time");
  const btnRotLeft = document.getElementById("btn-rot-left");
  const btnRotRight = document.getElementById("btn-rot-right");
  const btnReset = document.getElementById("btn-reset");

  // Legend:
  // '#' = wall, '.' = floor, 'P' = player, 'S' = star, 'G' = goal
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

  let levelIndex = 0;
  let grid = [];
  let player = { x: 1, y: 1 };
  let stars = [];
  let totalStars = 0;
  let collectedStars = 0;
  let goal = { x: 7, y: 7 };
  let rotations = 0;
  let elapsedSeconds = 0;
  let won = false;

  // Smooth room rotation state (radians)
  let targetAngle = 0;
  let currentAngle = 0;
  let orientation = 0; // 0, 1, 2, 3 (90 deg steps clockwise)

  function loadLevel(index) {
    levelIndex = index % LEVELS.length;
    const raw = LEVELS[levelIndex];
    grid = [];
    stars = [];
    collectedStars = 0;
    rotations = 0;
    elapsedSeconds = 0;
    won = false;
    targetAngle = 0;
    currentAngle = 0;
    orientation = 0;

    for (let y = 0; y < GRID_SIZE; y++) {
      const row = [];
      for (let x = 0; x < GRID_SIZE; x++) {
        const ch = raw[y][x];
        if (ch === "#") {
          row.push(1);
        } else {
          row.push(0);
          if (ch === "P") player = { x, y };
          if (ch === "S") stars.push({ x, y, collected: false });
          if (ch === "G") goal = { x, y };
        }
      }
      grid.push(row);
    }
    totalStars = stars.length;
    updateHud();
  }

  function updateHud() {
    hudLevel.textContent = String(levelIndex + 1);
    hudRotations.textContent = String(rotations);
    hudStars.textContent = `${collectedStars}/${totalStars}`;
    const mins = String(Math.floor(elapsedSeconds / 60)).padStart(2, "0");
    const secs = String(Math.floor(elapsedSeconds % 60)).padStart(2, "0");
    hudTime.textContent = `${mins}:${secs}`;
  }

  function rotateRoom(dir) {
    // dir: -1 = counter-clockwise (Q), +1 = clockwise (E)
    if (won) return;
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
    if (won) return;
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
      won = true;
    }

    updateHud();
  }

  function handleKeyDown(e) {
    const key = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      e.preventDefault();
    }

    if (key === "q") rotateRoom(-1);
    else if (key === "e") rotateRoom(1);
    else if (key === "r") loadLevel(levelIndex);
    else if (key === "arrowup" || key === "w") tryMove(0, -1);
    else if (key === "arrowdown" || key === "s") tryMove(0, 1);
    else if (key === "arrowleft" || key === "a") tryMove(-1, 0);
    else if (key === "arrowright" || key === "d") tryMove(1, 0);
    else if (key === "enter" && won) loadLevel(levelIndex + 1);
  }

  btnRotLeft.addEventListener("click", () => rotateRoom(-1));
  btnRotRight.addEventListener("click", () => rotateRoom(1));
  btnReset.addEventListener("click", () => loadLevel(levelIndex));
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

  function render() {
    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Background
    ctx.fillStyle = "#0b1120";
    ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    ctx.save();
    ctx.translate(CANVAS_SIZE / 2, CANVAS_SIZE / 2);
    ctx.rotate(currentAngle);
    ctx.translate(-CANVAS_SIZE / 2, -CANVAS_SIZE / 2);

    // Tiles
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const px = x * TILE_SIZE;
        const py = y * TILE_SIZE;

        if (grid[y][x] === 1) {
          ctx.fillStyle = "#1e293b";
          ctx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
          ctx.strokeStyle = "#334155";
          ctx.lineWidth = 2;
          ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6);
        } else {
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
        }
      }
    }

    // Goal
    const goalUnlocked = collectedStars === totalStars;
    const gx = goal.x * TILE_SIZE + TILE_SIZE / 2;
    const gy = goal.y * TILE_SIZE + TILE_SIZE / 2;
    ctx.fillStyle = goalUnlocked ? "#10b981" : "#475569";
    ctx.beginPath();
    ctx.arc(gx, gy, TILE_SIZE * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = goalUnlocked ? "#6ee7b7" : "#64748b";
    ctx.lineWidth = 4;
    ctx.stroke();

    // Stars
    ctx.fillStyle = "#facc15";
    for (const star of stars) {
      if (star.collected) continue;
      const sx = star.x * TILE_SIZE + TILE_SIZE / 2;
      const sy = star.y * TILE_SIZE + TILE_SIZE / 2;
      drawStar(sx, sy, TILE_SIZE * 0.24, TILE_SIZE * 0.11);
    }

    // Player
    const plx = player.x * TILE_SIZE + TILE_SIZE / 2;
    const ply = player.y * TILE_SIZE + TILE_SIZE / 2;
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(plx, ply, TILE_SIZE * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.restore();

    // Win overlay
    if (won) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      ctx.fillStyle = "#f1f5f9";
      ctx.textAlign = "center";
      ctx.font = "800 54px system-ui, -apple-system, sans-serif";
      ctx.fillText("ROOM CLEARED", CANVAS_SIZE / 2, CANVAS_SIZE / 2 - 20);

      ctx.fillStyle = "#94a3b8";
      ctx.font = "600 24px system-ui, -apple-system, sans-serif";
      ctx.fillText("Press Enter for next level", CANVAS_SIZE / 2, CANVAS_SIZE / 2 + 34);
    }
  }

  let lastTime = performance.now();
  let hudTick = 0;

  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (!won) {
      elapsedSeconds += dt;
      hudTick += dt;
      if (hudTick >= 0.25) {
        hudTick = 0;
        updateHud();
      }
    }

    // Smooth angle interpolation
    const diff = targetAngle - currentAngle;
    currentAngle += diff * Math.min(1, dt * 12);
    if (Math.abs(diff) < 0.001) currentAngle = targetAngle;

    render();
    requestAnimationFrame(loop);
  }

  loadLevel(0);
  requestAnimationFrame(loop);
})();
