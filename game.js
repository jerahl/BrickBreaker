/* ============================================================
   BRICK BREAKER
   A canvas brick-breaker with random levels, power-ups & power-downs.
   ============================================================ */
(() => {
  "use strict";

  // ---------- Canvas & constants ----------
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const W = canvas.width;   // 800
  const H = canvas.height;  // 600

  const PADDLE_Y = H - 40;
  const PADDLE_BASE_W = 120;
  const PADDLE_H = 14;
  const BALL_R = 8;
  const BASE_BALL_SPEED = 6;

  // Brick grid
  const COLS = 11;
  const BRICK_GAP = 6;
  const GRID_TOP = 70;
  const SIDE_PAD = 24;
  const BRICK_W = (W - SIDE_PAD * 2 - BRICK_GAP * (COLS - 1)) / COLS;
  const BRICK_H = 24;

  // Drop physics
  const DROP_SPEED = 2.6;
  const DROP_W = 26;
  const DROP_H = 26;

  // Brick colors keyed by hit points (HP)
  const BRICK_COLORS = {
    1: "#4fd1ff",
    2: "#5cf08a",
    3: "#ffd25c",
    4: "#ff8a5c",
    5: "#ff5d8f",
  };

  // ---------- Power-up / power-down catalog ----------
  // good: true => power-up (player wants it). false => power-down (avoid).
  const POWERS = {
    expand:   { good: true,  color: "#5cf08a", label: "WIDE",   icon: "↔", duration: 12 },
    multi:    { good: true,  color: "#4fd1ff", label: "MULTI",  icon: "✦", duration: 0  },
    slow:     { good: true,  color: "#9d7cff", label: "SLOW",   icon: "🐌", duration: 10 },
    life:     { good: true,  color: "#ff5d8f", label: "+LIFE",  icon: "♥", duration: 0  },
    laser:    { good: true,  color: "#ffd25c", label: "LASER",  icon: "⊥", duration: 12 },
    sticky:   { good: true,  color: "#5cffe0", label: "CATCH",  icon: "◖", duration: 12 },
    shrink:   { good: false, color: "#ff7043", label: "SHRINK", icon: "><", duration: 10 },
    fast:     { good: false, color: "#ff3b6b", label: "FAST",   icon: "»", duration: 8  },
    reverse:  { good: false, color: "#c44dff", label: "REVERSE",icon: "⇄", duration: 8  },
  };

  // ---------- Game state ----------
  const game = {
    state: "menu",      // menu | running | paused | levelclear | dead | gameover
    score: 0,
    lives: 3,
    level: 1,
    best: Number(localStorage.getItem("bb-best") || 0),
  };

  let paddle, balls, bricks, drops, lasers, particles;
  let effects;        // active timed effects -> {key: endTimeSeconds}
  let reverseControls = false;
  let lastTime = 0;

  // ---------- Input ----------
  const input = { left: false, right: false, mouseX: null, launch: false };

  // ---------- Helpers ----------
  const rand = (a, b) => a + Math.random() * (b - a);
  const randInt = (a, b) => Math.floor(rand(a, b + 1));
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ============================================================
  //  ENTITIES
  // ============================================================
  function makePaddle() {
    return {
      w: PADDLE_BASE_W,
      h: PADDLE_H,
      x: (W - PADDLE_BASE_W) / 2,
      y: PADDLE_Y,
      laserCooldown: 0,
    };
  }

  function makeBall(x, y, stuck = false) {
    const angle = rand(-Math.PI / 4, Math.PI / 4) - Math.PI / 2; // upward-ish
    return {
      x, y, r: BALL_R,
      dx: Math.cos(angle) * BASE_BALL_SPEED,
      dy: Math.sin(angle) * BASE_BALL_SPEED,
      speed: BASE_BALL_SPEED,
      stuck,
      stickOffset: 0,
    };
  }

  // ============================================================
  //  RANDOM LEVEL GENERATION
  //  Picks a pattern, fills bricks, scatters power-up payloads.
  // ============================================================
  function generateLevel(level) {
    const rows = clamp(4 + Math.floor(level / 2), 4, 9);
    const maxHp = clamp(1 + Math.floor(level / 2), 1, 5);
    const patterns = ["full", "checker", "pyramid", "diamond", "gaps", "columns", "random"];
    const pattern = patterns[randInt(0, patterns.length - 1)];

    const grid = [];
    for (let r = 0; r < rows; r++) {
      grid[r] = [];
      for (let c = 0; c < COLS; c++) {
        grid[r][c] = shouldPlace(pattern, r, c, rows) ? 1 : 0;
      }
    }

    // Convert placed cells into brick objects with HP + power payloads.
    const list = [];
    let placedCount = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < COLS; c++) {
        if (!grid[r][c]) continue;
        placedCount++;
        // Higher rows (closer to top) tend to be tougher.
        const rowFactor = 1 - r / rows;
        let hp = clamp(1 + Math.round(rowFactor * (maxHp - 1) + rand(-0.5, 0.8)), 1, maxHp);
        list.push({
          x: SIDE_PAD + c * (BRICK_W + BRICK_GAP),
          y: GRID_TOP + r * (BRICK_H + BRICK_GAP),
          w: BRICK_W,
          h: BRICK_H,
          hp,
          maxHp: hp,
          power: null, // assigned below
        });
      }
    }

    // Scatter power-ups & power-downs across ~22% of bricks.
    const dropCount = Math.max(3, Math.round(placedCount * 0.22));
    const keys = Object.keys(POWERS);
    const shuffled = list.slice().sort(() => Math.random() - 0.5);
    for (let i = 0; i < dropCount && i < shuffled.length; i++) {
      // Bias toward good drops (~65% good).
      const goodKeys = keys.filter((k) => POWERS[k].good);
      const badKeys = keys.filter((k) => !POWERS[k].good);
      const pool = Math.random() < 0.65 ? goodKeys : badKeys;
      shuffled[i].power = pool[randInt(0, pool.length - 1)];
    }

    return list;
  }

  function shouldPlace(pattern, r, c, rows) {
    const mid = (COLS - 1) / 2;
    switch (pattern) {
      case "full":     return true;
      case "checker":  return (r + c) % 2 === 0;
      case "pyramid":  return Math.abs(c - mid) <= (rows - r);
      case "diamond": {
        const span = Math.min(r, rows - 1 - r) + 2;
        return Math.abs(c - mid) <= span;
      }
      case "gaps":     return c % 3 !== 1;
      case "columns":  return c % 2 === 0;
      case "random":   return Math.random() < 0.78;
      default:         return true;
    }
  }

  // ============================================================
  //  LIFECYCLE
  // ============================================================
  function startGame() {
    game.score = 0;
    game.lives = 3;
    game.level = 1;
    game.state = "running";
    loadLevel();
    hideOverlay();
  }

  function loadLevel() {
    paddle = makePaddle();
    balls = [makeBall(W / 2, PADDLE_Y - BALL_R - 1, true)];
    balls[0].stickOffset = 0;
    bricks = generateLevel(game.level);
    drops = [];
    lasers = [];
    particles = [];
    effects = {};
    reverseControls = false;
    updateHUD();
    renderEffectChips();
  }

  function nextLevel() {
    game.level++;
    game.state = "running";
    loadLevel();
    hideOverlay();
  }

  function loseLife() {
    game.lives--;
    updateHUD();
    if (game.lives <= 0) {
      gameOver();
    } else {
      // Reset paddle/ball & clear all effects for a clean restart.
      paddle = makePaddle();
      balls = [makeBall(W / 2, PADDLE_Y - BALL_R - 1, true)];
      drops = [];
      lasers = [];
      effects = {};
      reverseControls = false;
      renderEffectChips();
      game.state = "running";
    }
  }

  function gameOver() {
    game.state = "gameover";
    saveBest();
    showOverlay("GAME OVER", `You reached level ${game.level} with ${game.score} points.`, "PLAY AGAIN");
  }

  function levelClear() {
    game.state = "levelclear";
    game.score += 100; // level clear bonus
    saveBest();
    showOverlay("LEVEL " + game.level + " CLEAR", "+100 bonus. Get ready for the next wave!", "NEXT LEVEL");
  }

  function saveBest() {
    if (game.score > game.best) {
      game.best = game.score;
      localStorage.setItem("bb-best", String(game.best));
    }
    updateHUD();
  }

  // ============================================================
  //  POWER EFFECTS
  // ============================================================
  function applyPower(key) {
    const def = POWERS[key];
    const now = performance.now() / 1000;

    switch (key) {
      case "expand":
        paddle.w = Math.min(PADDLE_BASE_W * 1.7, 220);
        break;
      case "shrink":
        paddle.w = Math.max(PADDLE_BASE_W * 0.6, 64);
        break;
      case "multi": {
        const source = balls[0] || makeBall(paddle.x + paddle.w / 2, paddle.y - BALL_R);
        for (let i = 0; i < 2; i++) {
          const b = makeBall(source.x, source.y, false);
          const ang = rand(-Math.PI * 0.75, -Math.PI * 0.25);
          b.dx = Math.cos(ang) * source.speed;
          b.dy = Math.sin(ang) * source.speed;
          b.speed = source.speed;
          balls.push(b);
        }
        break;
      }
      case "life":
        game.lives++;
        updateHUD();
        break;
      case "slow":
        balls.forEach((b) => scaleBallSpeed(b, 0.7));
        break;
      case "fast":
        balls.forEach((b) => scaleBallSpeed(b, 1.4));
        break;
      case "reverse":
        reverseControls = true;
        break;
      case "laser":
      case "sticky":
        // handled via timed effect flag
        break;
    }

    // Register timed effects so they expire and show a HUD chip.
    if (def.duration > 0) {
      effects[key] = now + def.duration;
      // expand & shrink are mutually exclusive on the paddle.
      if (key === "expand") delete effects.shrink;
      if (key === "shrink") delete effects.expand;
    }
    renderEffectChips();
  }

  function scaleBallSpeed(b, factor) {
    b.speed = clamp(b.speed * factor, 3, 13);
    const mag = Math.hypot(b.dx, b.dy) || 1;
    b.dx = (b.dx / mag) * b.speed;
    b.dy = (b.dy / mag) * b.speed;
  }

  function expireEffect(key) {
    switch (key) {
      case "expand":
      case "shrink":
        paddle.w = PADDLE_BASE_W;
        break;
      case "slow":
        balls.forEach((b) => scaleBallSpeed(b, 1 / 0.7));
        break;
      case "fast":
        balls.forEach((b) => scaleBallSpeed(b, 1 / 1.4));
        break;
      case "reverse":
        reverseControls = false;
        break;
    }
    delete effects[key];
    renderEffectChips();
  }

  function updateEffects() {
    const now = performance.now() / 1000;
    for (const key of Object.keys(effects)) {
      if (now >= effects[key]) expireEffect(key);
    }
  }

  // ============================================================
  //  UPDATE
  // ============================================================
  function update(dt) {
    if (game.state !== "running") return;

    updateEffects();
    updatePaddle();
    updateBalls();
    updateDrops();
    updateLasers();
    updateParticles();

    if (bricks.length === 0) levelClear();
  }

  function updatePaddle() {
    const speed = 9;
    if (input.mouseX !== null) {
      const target = input.mouseX - paddle.w / 2;
      const aimed = reverseControls ? (W - input.mouseX) - paddle.w / 2 : target;
      paddle.x = aimed;
    } else {
      let dir = 0;
      if (input.left) dir -= 1;
      if (input.right) dir += 1;
      if (reverseControls) dir *= -1;
      paddle.x += dir * speed;
    }
    paddle.x = clamp(paddle.x, 0, W - paddle.w);

    if (paddle.laserCooldown > 0) paddle.laserCooldown--;
    // Fire lasers automatically while the laser power is active.
    if (effects.laser && paddle.laserCooldown <= 0) {
      lasers.push({ x: paddle.x + 8, y: paddle.y });
      lasers.push({ x: paddle.x + paddle.w - 8, y: paddle.y });
      paddle.laserCooldown = 18;
    }
  }

  function updateBalls() {
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];

      if (b.stuck) {
        b.x = paddle.x + paddle.w / 2 + b.stickOffset;
        b.y = paddle.y - b.r - 1;
        if (input.launch) {
          b.stuck = false;
          const ang = rand(-Math.PI * 0.7, -Math.PI * 0.3);
          b.dx = Math.cos(ang) * b.speed;
          b.dy = Math.sin(ang) * b.speed;
        }
        continue;
      }

      b.x += b.dx;
      b.y += b.dy;

      // Walls
      if (b.x - b.r < 0) { b.x = b.r; b.dx = Math.abs(b.dx); }
      if (b.x + b.r > W) { b.x = W - b.r; b.dx = -Math.abs(b.dx); }
      if (b.y - b.r < 0) { b.y = b.r; b.dy = Math.abs(b.dy); }

      // Bottom -> lose ball
      if (b.y - b.r > H) {
        balls.splice(i, 1);
        continue;
      }

      ballPaddleCollision(b);
      ballBrickCollision(b);
    }

    if (balls.length === 0 && game.state === "running") {
      loseLife();
    }
  }

  function ballPaddleCollision(b) {
    if (
      b.y + b.r >= paddle.y &&
      b.y - b.r <= paddle.y + paddle.h &&
      b.x >= paddle.x &&
      b.x <= paddle.x + paddle.w &&
      b.dy > 0
    ) {
      if (effects.sticky) {
        b.stuck = true;
        b.stickOffset = clamp(b.x - (paddle.x + paddle.w / 2), -paddle.w / 2 + 6, paddle.w / 2 - 6);
        return;
      }
      // Reflect angle based on where it hit the paddle.
      const hit = (b.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2); // -1..1
      const angle = hit * (Math.PI / 3); // up to 60deg
      b.dx = Math.sin(angle) * b.speed;
      b.dy = -Math.abs(Math.cos(angle) * b.speed);
      b.y = paddle.y - b.r - 1;
    }
  }

  function ballBrickCollision(b) {
    for (let i = 0; i < bricks.length; i++) {
      const br = bricks[i];
      if (
        b.x + b.r > br.x &&
        b.x - b.r < br.x + br.w &&
        b.y + b.r > br.y &&
        b.y - b.r < br.y + br.h
      ) {
        // Determine bounce axis via shallowest overlap.
        const overlapLeft = b.x + b.r - br.x;
        const overlapRight = br.x + br.w - (b.x - b.r);
        const overlapTop = b.y + b.r - br.y;
        const overlapBottom = br.y + br.h - (b.y - b.r);
        const minX = Math.min(overlapLeft, overlapRight);
        const minY = Math.min(overlapTop, overlapBottom);
        if (minX < minY) b.dx = -b.dx;
        else b.dy = -b.dy;

        damageBrick(i, br);
        break; // one brick per frame per ball
      }
    }
  }

  function damageBrick(index, br) {
    br.hp--;
    game.score += 10;
    spawnParticles(br.x + br.w / 2, br.y + br.h / 2, BRICK_COLORS[br.maxHp] || "#fff", 6);
    if (br.hp <= 0) {
      game.score += 15;
      if (br.power) spawnDrop(br.x + br.w / 2, br.y + br.h / 2, br.power);
      bricks.splice(index, 1);
    }
    updateHUD();
  }

  function spawnDrop(x, y, power) {
    drops.push({ x: x - DROP_W / 2, y: y - DROP_H / 2, power });
  }

  function updateDrops() {
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.y += DROP_SPEED;
      // Caught by paddle?
      if (
        d.y + DROP_H >= paddle.y &&
        d.y <= paddle.y + paddle.h &&
        d.x + DROP_W >= paddle.x &&
        d.x <= paddle.x + paddle.w
      ) {
        applyPower(d.power);
        const def = POWERS[d.power];
        game.score += def.good ? 25 : 0;
        spawnParticles(d.x + DROP_W / 2, paddle.y, def.color, 14);
        drops.splice(i, 1);
        updateHUD();
        continue;
      }
      if (d.y > H) drops.splice(i, 1);
    }
  }

  function updateLasers() {
    for (let i = lasers.length - 1; i >= 0; i--) {
      const l = lasers[i];
      l.y -= 11;
      if (l.y < 0) { lasers.splice(i, 1); continue; }
      // Hit a brick?
      for (let j = 0; j < bricks.length; j++) {
        const br = bricks[j];
        if (l.x > br.x && l.x < br.x + br.w && l.y < br.y + br.h && l.y > br.y) {
          damageBrick(j, br);
          lasers.splice(i, 1);
          break;
        }
      }
    }
  }

  function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x, y,
        dx: rand(-3, 3),
        dy: rand(-3, 3),
        life: 1,
        color,
      });
    }
  }

  function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.dx;
      p.y += p.dy;
      p.dy += 0.12;
      p.life -= 0.03;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  // ============================================================
  //  RENDER
  // ============================================================
  function render() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    if (!bricks) return; // nothing to draw before a game starts
    drawBricks();
    drawDrops();
    drawLasers();
    drawParticles();
    drawPaddle();
    drawBalls();
    if (game.state === "running" && balls.some((b) => b.stuck)) drawLaunchHint();
  }

  function drawBackground() {
    // subtle vignette grid
    ctx.fillStyle = "rgba(255,255,255,0.02)";
    for (let gx = 0; gx < W; gx += 40) ctx.fillRect(gx, 0, 1, H);
    for (let gy = 0; gy < H; gy += 40) ctx.fillRect(0, gy, W, 1);
  }

  function drawBricks() {
    for (const br of bricks) {
      const base = BRICK_COLORS[br.hp] || "#4fd1ff";
      ctx.fillStyle = base;
      roundRect(br.x, br.y, br.w, br.h, 5);
      ctx.fill();
      // highlight
      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fillRect(br.x + 3, br.y + 3, br.w - 6, 4);
      // power marker
      if (br.power) {
        ctx.fillStyle = POWERS[br.power].good ? "rgba(255,255,255,0.9)" : "rgba(0,0,0,0.55)";
        ctx.font = "bold 12px system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("?", br.x + br.w / 2, br.y + br.h / 2 + 1);
      }
    }
  }

  function drawPaddle() {
    const grad = ctx.createLinearGradient(paddle.x, 0, paddle.x + paddle.w, 0);
    if (effects.sticky) {
      grad.addColorStop(0, "#5cffe0"); grad.addColorStop(1, "#4fd1ff");
    } else if (effects.laser) {
      grad.addColorStop(0, "#ffd25c"); grad.addColorStop(1, "#ff8a5c");
    } else {
      grad.addColorStop(0, "#4fd1ff"); grad.addColorStop(1, "#6ee7ff");
    }
    ctx.fillStyle = grad;
    roundRect(paddle.x, paddle.y, paddle.w, paddle.h, 7);
    ctx.fill();
    if (effects.laser) {
      ctx.fillStyle = "#ffec99";
      ctx.fillRect(paddle.x + 6, paddle.y - 4, 4, 4);
      ctx.fillRect(paddle.x + paddle.w - 10, paddle.y - 4, 4, 4);
    }
  }

  function drawBalls() {
    for (const b of balls) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "#4fd1ff";
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  function drawDrops() {
    for (const d of drops) {
      const def = POWERS[d.power];
      ctx.fillStyle = def.color;
      roundRect(d.x, d.y, DROP_W, DROP_H, 6);
      ctx.fill();
      ctx.fillStyle = def.good ? "#06131f" : "#ffffff";
      ctx.font = "bold 14px system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(def.icon, d.x + DROP_W / 2, d.y + DROP_H / 2 + 1);
    }
  }

  function drawLasers() {
    ctx.fillStyle = "#ffec99";
    for (const l of lasers) ctx.fillRect(l.x - 1.5, l.y, 3, 12);
  }

  function drawParticles() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  function drawLaunchHint() {
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.font = "14px system-ui";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Press SPACE or CLICK to launch", W / 2, paddle.y - 40);
  }

  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  // ============================================================
  //  HUD & OVERLAY
  // ============================================================
  const el = {
    score: document.getElementById("score"),
    level: document.getElementById("level"),
    lives: document.getElementById("lives"),
    best: document.getElementById("best"),
    overlay: document.getElementById("overlay"),
    overlayTitle: document.getElementById("overlay-title"),
    overlayText: document.getElementById("overlay-text"),
    overlayBtn: document.getElementById("overlay-btn"),
    legend: document.getElementById("legend"),
    effects: document.getElementById("active-effects"),
  };

  function updateHUD() {
    el.score.textContent = game.score;
    el.level.textContent = game.level;
    el.lives.textContent = game.lives;
    el.best.textContent = game.best;
  }

  function showOverlay(title, text, btn) {
    el.overlayTitle.textContent = title;
    el.overlayText.textContent = text;
    el.overlayBtn.textContent = btn;
    el.overlay.classList.remove("hidden");
  }

  function hideOverlay() {
    el.overlay.classList.add("hidden");
  }

  function renderEffectChips() {
    if (!effects) { el.effects.innerHTML = ""; return; }
    const now = performance.now() / 1000;
    el.effects.innerHTML = "";
    for (const key of Object.keys(effects)) {
      const def = POWERS[key];
      const remain = Math.ceil(effects[key] - now);
      const chip = document.createElement("div");
      chip.className = "effect-chip";
      chip.style.color = def.color;
      chip.textContent = `${def.icon} ${def.label} ${remain > 0 ? remain + "s" : ""}`.trim();
      el.effects.appendChild(chip);
    }
  }

  function buildLegend() {
    const order = ["expand", "multi", "slow", "life", "laser", "sticky", "shrink", "fast", "reverse"];
    el.legend.innerHTML = "";
    for (const key of order) {
      const def = POWERS[key];
      const row = document.createElement("div");
      row.className = "legend-row";
      const dot = document.createElement("span");
      dot.className = "legend-dot";
      dot.style.background = def.color;
      const label = document.createElement("span");
      label.innerHTML = `<b>${def.label}</b> — ${def.good ? "power-up" : "power-down"}`;
      row.appendChild(dot);
      row.appendChild(label);
      el.legend.appendChild(row);
    }
  }

  // ============================================================
  //  INPUT HANDLERS
  // ============================================================
  function canvasScaleX() {
    return canvas.width / canvas.getBoundingClientRect().width;
  }

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = (e.clientX - rect.left) * canvasScaleX();
  });

  canvas.addEventListener("mouseleave", () => { input.mouseX = null; });

  canvas.addEventListener("touchmove", (e) => {
    e.preventDefault();
    const rect = canvas.getBoundingClientRect();
    input.mouseX = (e.touches[0].clientX - rect.left) * canvasScaleX();
  }, { passive: false });

  canvas.addEventListener("mousedown", () => triggerLaunch());
  canvas.addEventListener("touchstart", (e) => { e.preventDefault(); triggerLaunch(); }, { passive: false });

  function triggerLaunch() {
    if (game.state === "running") {
      input.launch = true;
      setTimeout(() => (input.launch = false), 50);
    }
  }

  document.addEventListener("keydown", (e) => {
    switch (e.key) {
      case "ArrowLeft": case "a": case "A": input.left = true; input.mouseX = null; break;
      case "ArrowRight": case "d": case "D": input.right = true; input.mouseX = null; break;
      case " ": case "Spacebar":
        e.preventDefault();
        triggerLaunch();
        break;
      case "p": case "P": togglePause(); break;
    }
  });

  document.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") input.left = false;
    if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") input.right = false;
  });

  function togglePause() {
    if (game.state === "running") {
      game.state = "paused";
      showOverlay("PAUSED", "Take a breather.", "RESUME");
    } else if (game.state === "paused") {
      game.state = "running";
      hideOverlay();
    }
  }

  el.overlayBtn.addEventListener("click", () => {
    switch (game.state) {
      case "menu":
      case "gameover":
        startGame();
        break;
      case "levelclear":
        nextLevel();
        break;
      case "paused":
        game.state = "running";
        hideOverlay();
        break;
    }
  });

  // ============================================================
  //  MAIN LOOP
  // ============================================================
  function loop(timestamp) {
    const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    update(dt);
    render();
    if (game.state === "running") renderEffectChips();

    requestAnimationFrame(loop);
  }

  // ---------- Init ----------
  buildLegend();
  updateHUD();
  requestAnimationFrame(loop);
})();
