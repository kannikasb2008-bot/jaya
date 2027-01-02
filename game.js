const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const GAME_WIDTH = 480;
const GAME_HEIGHT = 720;

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.max(1, Math.round(rect.width * dpr));
  const targetH = Math.max(1, Math.round(rect.height * dpr));

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  ctx.setTransform(canvas.width / GAME_WIDTH, 0, 0, canvas.height / GAME_HEIGHT, 0, 0);
}

window.addEventListener("resize", resizeCanvas);
resizeCanvas();

// HUD elements
const scoreEl = document.getElementById("score");
const bestScoreEl = document.getElementById("best-score");
const comboEl = document.getElementById("combo");
const speedEl = document.getElementById("speed");
const livesEl = document.getElementById("lives");
const boostFillEl = document.getElementById("boostFill");
const boostPercentEl = document.getElementById("boostPercent");
const finalScoreEl = document.getElementById("finalScore");

// Overlays & buttons
const startOverlay = document.getElementById("startOverlay");
const instructionsOverlay = document.getElementById("instructionsOverlay");
const pauseOverlay = document.getElementById("pauseOverlay");
const gameOverOverlay = document.getElementById("gameOverOverlay");
const startBtn = document.getElementById("startBtn");
const instructionsBtn = document.getElementById("instructionsBtn");
const backToMenuBtn = document.getElementById("backToMenuBtn");
const resumeBtn = document.getElementById("resumeBtn");
const restartBtn = document.getElementById("restartBtn");
const levelButtons = document.querySelectorAll(".level-btn");
const colorButtons = document.querySelectorAll(".color-btn");

const LEVELS = {
  easy: { baseSpeed: 280, spawnRate: 1.3 },
  normal: { baseSpeed: 340, spawnRate: 1.05 },
  hard: { baseSpeed: 420, spawnRate: 0.8 },
};
let selectedLevel = "easy";

const COLORS = [
  { name: "RED", hex: "#ff3b30", glow: "rgba(255, 59, 48, 0.55)" },
  { name: "BLUE", hex: "#00b4ff", glow: "rgba(0, 180, 255, 0.55)" },
  { name: "GREEN", hex: "#22c55e", glow: "rgba(34, 197, 94, 0.55)" },
  { name: "YELLOW", hex: "#ffe600", glow: "rgba(255, 230, 0, 0.55)" },
];

const LANES = 4;
const ROAD_PADDING = 54;
const ROAD_WIDTH = GAME_WIDTH - ROAD_PADDING * 2;
const LANE_WIDTH = ROAD_WIDTH / LANES;

const BEST_KEY = "color_boost_best_score";

let state = "start"; // start | playing | paused | gameover
let score = 0;
let bestScore = Number(localStorage.getItem(BEST_KEY) || 0);
let combo = 1;
let lives = 3;
let baseSpeed = 320;
let currentSpeed = 320;
let boostMeter = 0;
let boostTimer = 0;
let mismatchTimer = 0;
let invulnTimer = 0;
let roadOffset = 0;
let spawnTimer = 0;
let padTimer = 0;
let lastTime = 0;

const keys = {
  left: false,
  right: false,
  up: false,
  down: false,
};

const player = {
  x: laneCenter(1),
  y: GAME_HEIGHT - 120,
  vx: 0,
  vy: 0,
  width: 44,
  height: 76,
  colorIndex: 0,
};

let traffic = [];
let boostPads = [];
let particles = [];
let floatingTexts = [];

bestScoreEl.textContent = bestScore;

function laneCenter(lane) {
  return ROAD_PADDING + LANE_WIDTH * lane + LANE_WIDTH / 2;
}

function setPlayerColor(index) {
  player.colorIndex = index;
  colorButtons.forEach((btn, i) => {
    btn.classList.toggle("active", i === index);
  });
}

function cycleColor() {
  setPlayerColor((player.colorIndex + 1) % COLORS.length);
}

function resetGame() {
  const cfg = LEVELS[selectedLevel];
  score = 0;
  combo = 1;
  lives = 3;
  baseSpeed = cfg.baseSpeed;
  currentSpeed = cfg.baseSpeed;
  boostMeter = 0;
  boostTimer = 0;
  mismatchTimer = 0;
  invulnTimer = 0;
  spawnTimer = cfg.spawnRate * 0.6;
  padTimer = 1.0;
  traffic = [];
  boostPads = [];
  particles = [];
  floatingTexts = [];
  player.x = laneCenter(1);
  player.y = GAME_HEIGHT - 120;
  player.vx = 0;
  player.vy = 0;
  setPlayerColor(0);
  updateHUD();
}

function startGame() {
  resetGame();
  state = "playing";
  startOverlay.classList.remove("visible");
  pauseOverlay.classList.remove("visible");
  gameOverOverlay.classList.remove("visible");
}

function togglePause() {
  if (state === "playing") {
    state = "paused";
    pauseOverlay.classList.add("visible");
  } else if (state === "paused") {
    state = "playing";
    pauseOverlay.classList.remove("visible");
  }
}

function endGame() {
  state = "gameover";
  const rounded = Math.floor(score);
  if (rounded > bestScore) {
    bestScore = rounded;
    localStorage.setItem(BEST_KEY, String(bestScore));
    bestScoreEl.textContent = bestScore;
  }
  finalScoreEl.textContent = rounded;
  gameOverOverlay.classList.add("visible");
}

function updateHUD() {
  scoreEl.textContent = Math.floor(score);
  comboEl.textContent = `x${combo}`;
  speedEl.textContent = `${Math.round(currentSpeed * 0.45)} km/h`;
  livesEl.textContent = "♥".repeat(Math.max(0, lives)) || "—";
  const pct = Math.round(boostMeter);
  boostFillEl.style.width = `${pct}%`;
  boostPercentEl.textContent = `${pct}%`;
}

function spawnTraffic() {
  const lane = Math.floor(Math.random() * LANES);
  // Avoid overlapping another car near the top
  const blocked = traffic.some((c) => c.lane === lane && c.y < 140);
  if (blocked) return;

  const palette = ["#64748b", "#94a3b8", "#e11d48", "#f97316", "#38bdf8"];
  traffic.push({
    lane,
    x: laneCenter(lane),
    y: -90,
    width: 44,
    height: 76,
    speed: 140 + Math.random() * 110,
    color: palette[Math.floor(Math.random() * palette.length)],
  });
}

function spawnBoostPad() {
  const lane = Math.floor(Math.random() * LANES);
  const colorIndex = Math.floor(Math.random() * COLORS.length);
  boostPads.push({
    lane,
    x: laneCenter(lane),
    y: -50,
    width: LANE_WIDTH * 0.82,
    height: 32,
    colorIndex,
  });
}

function emitParticles(x, y, color, count = 14) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 60 + Math.random() * 180;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.45 + Math.random() * 0.25,
      maxLife: 0.7,
      color,
      size: 3 + Math.random() * 4,
    });
  }
}

function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return (
    Math.abs(ax - bx) * 2 < aw + bw &&
    Math.abs(ay - by) * 2 < ah + bh
  );
}

function update(dt) {
  if (state !== "playing") return;

  // Gradually ramp base speed
  baseSpeed = Math.min(540, baseSpeed + dt * 6);

  let targetSpeed = baseSpeed;
  if (keys.up) targetSpeed += 120;
  if (keys.down) targetSpeed -= 110;
  if (boostTimer > 0) {
    boostTimer -= dt;
    targetSpeed += 220;
    if (Math.random() < 0.6) {
      emitParticles(
        player.x + (Math.random() - 0.5) * 20,
        player.y + player.height / 2,
        COLORS[player.colorIndex].hex,
        2
      );
    }
  }
  boostMeter = Math.max(0, boostMeter - dt * 6);
  if (mismatchTimer > 0) mismatchTimer = Math.max(0, mismatchTimer - dt);
  if (invulnTimer > 0) invulnTimer -= dt;

  currentSpeed += (targetSpeed - currentSpeed) * Math.min(1, dt * 8);

  // Smooth 4-way movement within playable road area
  const moveSpeedX = 340;
  const moveSpeedY = 280;
  const targetVx = (keys.right ? 1 : 0) * moveSpeedX - (keys.left ? 1 : 0) * moveSpeedX;
  const targetVy = (keys.down ? 1 : 0) * moveSpeedY - (keys.up ? 1 : 0) * moveSpeedY;

  player.vx += (targetVx - player.vx) * Math.min(1, dt * 14);
  player.vy += (targetVy - player.vy) * Math.min(1, dt * 14);

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  const minX = ROAD_PADDING + player.width / 2 + 4;
  const maxX = ROAD_PADDING + ROAD_WIDTH - player.width / 2 - 4;
  const minY = player.height / 2 + 24;
  const maxY = GAME_HEIGHT - player.height / 2 - 20;

  player.x = Math.max(minX, Math.min(maxX, player.x));
  player.y = Math.max(minY, Math.min(maxY, player.y));

  // Road scroll & score
  roadOffset = (roadOffset + currentSpeed * dt) % 60;
  score += (currentSpeed * dt * 0.08) * combo;

  // Spawning
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnTraffic();
    spawnTimer = Math.max(0.42, 1.15 - (baseSpeed - 320) / 500);
  }

  padTimer -= dt;
  if (padTimer <= 0) {
    spawnBoostPad();
    padTimer = 1.3 + Math.random() * 0.9;
  }

  // Update boost pads
  for (let i = boostPads.length - 1; i >= 0; i--) {
    const pad = boostPads[i];
    pad.y += currentSpeed * dt;

    if (
      rectsOverlap(
        player.x,
        player.y,
        player.width,
        player.height,
        pad.x,
        pad.y,
        pad.width,
        pad.height
      )
    ) {
      if (pad.colorIndex === player.colorIndex) {
        boostMeter = Math.min(100, boostMeter + 25);
        boostTimer = 2.0;
        combo = Math.min(8, combo + 1);
        score += 100 * combo;
        emitParticles(pad.x, pad.y, COLORS[pad.colorIndex].hex, 18);
      } else {
        // Different color gate: prevent boost charging and show mismatch feedback
        boostTimer = 0;
        combo = 1;
        mismatchTimer = 0.45;
        emitParticles(pad.x, pad.y, "#ff3b30", 16);
        floatingTexts.push({
          x: pad.x,
          y: pad.y,
          text: "MISMATCH!",
          color: "#ff3b30",
          life: 0.75,
          maxLife: 0.75,
        });
      }
      boostPads.splice(i, 1);
      continue;
    }

    if (pad.y > GAME_HEIGHT + 60) {
      boostPads.splice(i, 1);
    }
  }

  // Update traffic
  for (let i = traffic.length - 1; i >= 0; i--) {
    const car = traffic[i];
    car.y += (currentSpeed - car.speed * 0.45) * dt;

    if (
      invulnTimer <= 0 &&
      rectsOverlap(
        player.x,
        player.y,
        player.width - 6,
        player.height - 6,
        car.x,
        car.y,
        car.width - 6,
        car.height - 6
      )
    ) {
      if (boostTimer > 0) {
        // Smash through traffic while boosting!
        score += 150 * combo;
        emitParticles(car.x, car.y, COLORS[player.colorIndex].hex, 22);
        traffic.splice(i, 1);
        continue;
      } else {
        lives -= 1;
        combo = 1;
        invulnTimer = 1.4;
        emitParticles(player.x, player.y, "#ff3b30", 22);
        traffic.splice(i, 1);
        if (lives <= 0) {
          updateHUD();
          endGame();
          return;
        }
        continue;
      }
    }

    if (car.y > GAME_HEIGHT + 100) {
      traffic.splice(i, 1);
    }
  }

  // Update particles
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }

  // Update floating feedback texts
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.y -= 55 * dt;
    ft.life -= dt;
    if (ft.life <= 0) floatingTexts.splice(i, 1);
  }

  updateHUD();
}

function drawRoad() {
  // Colorful gradient roadside background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, GAME_HEIGHT);
  bgGrad.addColorStop(0, "#1d1147");
  bgGrad.addColorStop(0.5, "#0f2c4c");
  bgGrad.addColorStop(1, "#143d3b");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

  // Scrolling roadside scenery (trees & neon posts)
  const sceneryStep = 120;
  const sceneryOffset = (roadOffset * 2) % sceneryStep;
  for (let y = -sceneryStep + sceneryOffset; y < GAME_HEIGHT + sceneryStep; y += sceneryStep) {
    // Left shoulder tree/orb
    ctx.fillStyle = "#00d9ff";
    ctx.beginPath();
    ctx.arc(22, y, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#7c3aed";
    ctx.beginPath();
    ctx.arc(22, y + 6, 7, 0, Math.PI * 2);
    ctx.fill();

    // Right shoulder tree/orb
    ctx.fillStyle = "#ff2e93";
    ctx.beginPath();
    ctx.arc(GAME_WIDTH - 22, y + 50, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffe600";
    ctx.beginPath();
    ctx.arc(GAME_WIDTH - 22, y + 56, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Asphalt road
  const roadGrad = ctx.createLinearGradient(ROAD_PADDING, 0, ROAD_PADDING + ROAD_WIDTH, 0);
  roadGrad.addColorStop(0, "#171c30");
  roadGrad.addColorStop(0.5, "#212842");
  roadGrad.addColorStop(1, "#171c30");
  ctx.fillStyle = roadGrad;
  ctx.fillRect(ROAD_PADDING, 0, ROAD_WIDTH, GAME_HEIGHT);

  // Alternating colorful racing curbs
  const curbHeight = 30;
  const curbOffset = roadOffset % (curbHeight * 2);
  for (let y = -curbHeight * 2 + curbOffset; y < GAME_HEIGHT + curbHeight; y += curbHeight) {
    const isEven = Math.floor((y - curbOffset) / curbHeight) % 2 === 0;
    ctx.fillStyle = isEven ? "#ff2e93" : "#ffe600";
    ctx.fillRect(ROAD_PADDING - 8, y, 8, curbHeight);
    ctx.fillRect(ROAD_PADDING + ROAD_WIDTH, y, 8, curbHeight);
  }

  // Dashed lane dividers
  ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
  ctx.lineWidth = 3;
  ctx.setLineDash([28, 32]);
  ctx.lineDashOffset = -roadOffset;

  for (let i = 1; i < LANES; i++) {
    const x = ROAD_PADDING + LANE_WIDTH * i;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, GAME_HEIGHT);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function drawPlayerCar(x, y, w, h, colorObj, tilt, isBoosting, isAccelerating) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  // Neon underglow
  ctx.shadowColor = colorObj.glow;
  ctx.shadowBlur = isBoosting ? 28 : 16;

  // Boost energy aura
  if (isBoosting) {
    ctx.strokeStyle = colorObj.hex;
    ctx.lineWidth = 2.5;
    ctx.globalAlpha = 0.55 + Math.sin(performance.now() * 0.02) * 0.25;
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.8, h * 0.65, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // Animated dual exhaust flames
  const flameLen = isBoosting ? 26 + Math.random() * 14 : isAccelerating ? 16 + Math.random() * 8 : 8 + Math.random() * 5;
  ctx.fillStyle = isBoosting ? "#ffffff" : colorObj.hex;
  ctx.beginPath();
  ctx.moveTo(-w * 0.24, h / 2 - 2);
  ctx.lineTo(-w * 0.14, h / 2 + flameLen);
  ctx.lineTo(-w * 0.04, h / 2 - 2);
  ctx.moveTo(w * 0.04, h / 2 - 2);
  ctx.lineTo(w * 0.14, h / 2 + flameLen);
  ctx.lineTo(w * 0.24, h / 2 - 2);
  ctx.fill();

  // Headlight cones
  ctx.shadowBlur = 0;
  const coneGrad = ctx.createLinearGradient(0, -h / 2, 0, -h / 2 - 70);
  coneGrad.addColorStop(0, "rgba(255, 255, 255, 0.28)");
  coneGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 8, -h / 2);
  ctx.lineTo(-w / 2 - 10, -h / 2 - 70);
  ctx.lineTo(w / 2 + 10, -h / 2 - 70);
  ctx.lineTo(w / 2 - 8, -h / 2);
  ctx.closePath();
  ctx.fill();

  // Main aerodynamic chassis
  ctx.shadowColor = colorObj.glow;
  ctx.shadowBlur = isBoosting ? 24 : 14;
  ctx.fillStyle = colorObj.hex;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, [14, 14, 8, 8]);
  ctx.fill();

  // Center racing stripe
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(9, 11, 18, 0.35)";
  ctx.fillRect(-5, -h / 2 + 2, 10, h - 4);

  // Cockpit windshield
  ctx.fillStyle = "#0b1020";
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 7, -h / 2 + 16, w - 14, 20, 6);
  ctx.fill();

  // Windshield highlight
  ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 9, -h / 2 + 18, w - 18, 6, 3);
  ctx.fill();

  // Rear spoiler
  ctx.fillStyle = "#0f172a";
  ctx.beginPath();
  ctx.roundRect(-w / 2 - 2, h / 2 - 11, w + 4, 7, 3);
  ctx.fill();

  // Headlights
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-w / 2 + 6, -h / 2 + 3, 9, 4);
  ctx.fillRect(w / 2 - 15, -h / 2 + 3, 9, 4);

  ctx.restore();
}

function drawCar(x, y, w, h, color, glow = null, isPlayer = false) {
  ctx.save();
  ctx.translate(x, y);

  if (glow) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = 18;
  }

  // Body
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 10);
  ctx.fill();

  // Windshield
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#0b1020";
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 6, isPlayer ? -h / 2 + 14 : h / 2 - 28, w - 12, 16, 4);
  ctx.fill();

  // Headlights / Taillights
  ctx.fillStyle = isPlayer ? "#ffffff" : "#ff3b30";
  const lightY = isPlayer ? -h / 2 + 3 : h / 2 - 7;
  ctx.fillRect(-w / 2 + 6, lightY, 8, 4);
  ctx.fillRect(w / 2 - 14, lightY, 8, 4);

  ctx.restore();
}

function draw() {
  ctx.save();
  if (mismatchTimer > 0) {
    const shake = mismatchTimer * 12;
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }

  drawRoad();

  // Colored racing gates
  for (const pad of boostPads) {
    const c = COLORS[pad.colorIndex];
    const left = pad.x - pad.width / 2;
    const right = pad.x + pad.width / 2;
    const top = pad.y - pad.height / 2;

    ctx.save();
    ctx.shadowColor = c.glow;
    ctx.shadowBlur = 16;

    // Translucent gate energy field
    ctx.fillStyle = c.glow;
    ctx.globalAlpha = 0.28;
    ctx.fillRect(left + 4, top + 6, pad.width - 8, pad.height - 8);
    ctx.globalAlpha = 1;

    // Left & right gate posts
    ctx.fillStyle = c.hex;
    ctx.beginPath();
    ctx.roundRect(left, top, 8, pad.height, 4);
    ctx.roundRect(right - 8, top, 8, pad.height, 4);
    ctx.fill();

    // Overhead archway bar
    ctx.beginPath();
    ctx.roundRect(left - 2, top, pad.width + 4, 8, 4);
    ctx.fill();

    // Directional chevron inside gate
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(pad.x - 9, pad.y + 7);
    ctx.lineTo(pad.x, pad.y - 2);
    ctx.lineTo(pad.x + 9, pad.y + 7);
    ctx.stroke();
    ctx.restore();
  }

  // Traffic
  for (const car of traffic) {
    drawCar(car.x, car.y, car.width, car.height, car.color, null, false);
  }

  // Player
  if (invulnTimer <= 0 || Math.floor(invulnTimer * 12) % 2 === 0) {
    const activeColor = COLORS[player.colorIndex];
    const tilt = Math.max(-0.22, Math.min(0.22, player.vx * 0.0006));
    drawPlayerCar(
      player.x,
      player.y,
      player.width,
      player.height,
      activeColor,
      tilt,
      boostTimer > 0,
      keys.up
    );
  }

  // Particles
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Floating feedback texts
  for (const ft of floatingTexts) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
    ctx.font = "800 15px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = ft.color;
    ctx.shadowColor = "rgba(0, 0, 0, 0.8)";
    ctx.shadowBlur = 6;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }

  // Red mismatch flash overlay
  if (mismatchTimer > 0) {
    ctx.fillStyle = `rgba(255, 59, 48, ${mismatchTimer * 0.45})`;
    ctx.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
  }

  ctx.restore();
}

function loop(timestamp) {
  const dt = Math.min(0.05, (timestamp - lastTime) / 1000 || 0);
  lastTime = timestamp;

  update(dt);
  draw();
  requestAnimationFrame(loop);
}

// Input handling
window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
    keys.left = true;
  } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
    keys.right = true;
  } else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
    keys.up = true;
  } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
    keys.down = true;
  } else if (e.key === " ") {
    e.preventDefault();
    if (state === "playing") cycleColor();
  } else if (e.key === "1") {
    setPlayerColor(0);
  } else if (e.key === "2") {
    setPlayerColor(1);
  } else if (e.key === "3") {
    setPlayerColor(2);
  } else if (e.key === "4") {
    setPlayerColor(3);
  } else if (e.key === "p" || e.key === "P") {
    togglePause();
  } else if (e.key === "r" || e.key === "R") {
    if (state === "gameover") startGame();
  }
});

window.addEventListener("keyup", (e) => {
  if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") keys.left = false;
  if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") keys.right = false;
  if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") keys.up = false;
  if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") keys.down = false;
});

colorButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    setPlayerColor(Number(btn.dataset.color));
  });
});

levelButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedLevel = btn.dataset.level;
    levelButtons.forEach((b) => b.classList.toggle("active", b === btn));
  });
});

instructionsBtn.addEventListener("click", () => {
  startOverlay.classList.remove("visible");
  instructionsOverlay.classList.add("visible");
});

backToMenuBtn.addEventListener("click", () => {
  instructionsOverlay.classList.remove("visible");
  startOverlay.classList.add("visible");
});

startBtn.addEventListener("click", startGame);
resumeBtn.addEventListener("click", togglePause);
relevelButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedLevel = btn.dataset.level;
    levelButtons.forEach((b) => b.classList.toggle("active", b === btn));
  });
});

instructionsBtn.addEventListener("click", () => {
  startOverlay.classList.remove("visible");
  instructionsOverlay.classList.add("visible");
});

backToMenuBtn.addEventListener("click", () => {
  instructionsOverlay.classList.remove("visible");
  startOverlay.classList.add("visible");
});

startBtn.addEventListener("click", startGame);

requestAnimationFrame(loop);
