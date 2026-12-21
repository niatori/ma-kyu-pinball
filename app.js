const app = document.getElementById("app");
const WIDTH = 800;
const HEIGHT = 1000;
const DRAW_WIDTH = 400;
const DRAW_HEIGHT = 500;
const DRAW_LIMITS = [390, 660, 990];
const SKILL_DISTANCE_LIMITS = DRAW_LIMITS;
const SKILL_TRAVEL_DISTANCE = 1000;
const MAX_SKILL_SCALE = 2.4;
const MAX_BALL_SPEED = 760;
const MAX_ADDED_BALLS = 30;
const BALL_SPAWN_INTERVAL = 10;
const BALL_RADIUS = 12;
const FLIPPER_Y = 816;
const FLIPPER_LENGTH = 102;
const FLIPPER_COLLISION_RADIUS = 10.5;
const MAX_PHYSICS_STEP = 1 / 240;
const WALL_SOUND_COOLDOWN = .24;
const MIN_WALL_IMPACT_SPEED = 140;
const LEFT_FLIPPER_PIVOT = 270;
const RIGHT_FLIPPER_PIVOT = 530;
const LAUNCHER_LEFT = 760;
const LAUNCHER_RIGHT = 798;
const LAUNCHER_CENTER = (LAUNCHER_LEFT + LAUNCHER_RIGHT) / 2;
const PLAYFIELD_RIGHT = 750;
const LOWER_GUARD_END = PLAYFIELD_RIGHT - 10;
const LAUNCHER_EXIT_Y = 250;
const GAME_OVER_Y = 990;
const DRAIN_HOLE = { x: 400, y: 875, radius: 27 };
const INNER_WALL = [
  { x: 78, y: 112 }, { x: 138, y: 180 }, { x: 138, y: 284 },
  { x: 116, y: 298 }, { x: 88, y: 286 }, { x: 67, y: 263 },
  { x: 51, y: 231 }, { x: 45, y: 194 }, { x: 50, y: 157 }, { x: 62, y: 130 }
];
const RETURN_GUIDES = ["left", "right"].map(createReturnGuide);
const LABELS = ["A", "B", "C"];
const COLORS = ["#55f3ff", "#ff52da", "#b8ff65"];
const STORAGE = "ma-kyu-pinball-v1";

let screen = "setup";
let strokes = [[], [], []];
let activeStroke = 0;
let drawing = false;
let game = null;
let animationFrame = 0;
let previousTime = 0;
let audioContext = null;
let musicNodes = [];
let musicTimer = 0;
let musicStep = 0;
let flippers = { left: false, right: false };
let savedTotals = loadTotals();
let activeTotalKey = "";
let nextBallId = 0;

function createReturnGuide(side) {
  const mirror = x => side === "left" ? x : WIDTH - x;
  const points = [];
  const curves = side === "left"
    ? [
      [[82, 692], [117, 731], [178, 758]],
      [[178, 758], [220, 790], [270, 816]]
    ]
    : [
      [[178, 758], [220, 790], [270, 816]]
    ];
  curves.forEach(([start, control, end]) => {
    for (let step = points.length ? 1 : 0; step <= 12; step++) {
      const t = step / 12;
      const inverse = 1 - t;
      points.push({
        x: mirror(inverse * inverse * start[0] + 2 * inverse * t * control[0] + t * t * end[0]),
        y: inverse * inverse * start[1] + 2 * inverse * t * control[1] + t * t * end[1]
      });
    }
  });
  return points;
}

function loadTotals() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE) || "{}");
    return data && typeof data === "object" ? data : {};
  } catch (error) {
    console.error("Could not read saved scores.", error);
    return {};
  }
}

function saveTotals() {
  try {
    localStorage.setItem(STORAGE, JSON.stringify(savedTotals));
  } catch (error) {
    console.error("Could not save scores.", error);
    toast("スコアを保存できませんでした。");
  }
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function strokeLength(points) {
  return points.slice(1).reduce((sum, point, index) => {
    const prev = points[index];
    return sum + Math.hypot(point.x - prev.x, point.y - prev.y);
  }, 0);
}

function strokeHash() {
  return strokes.map(points => points.map(p => `${Math.round(p.x / 5)},${Math.round(p.y / 5)}`).join(";")).join("|");
}

function renderSetup() {
  screen = "setup";
  cancelAnimationFrame(animationFrame);
  app.innerHTML = `
    <main class="shell">
      <header class="topbar">
        <a class="brand" href="#" aria-label="魔球ピンボール ホーム"><span class="brand-icon">✳</span><span><b>魔球ピンボール</b><small>NEON SKILL PINBALL</small></span></a>
        <div class="top-status"><span class="live-dot"></span> ARCADE MODE <span class="status-divider">/</span> 1 BALL</div>
      </header>
      <section class="intro">
        <div class="intro-copy">
          <div class="eyebrow"><span>01</span> DRAW YOUR MAGIC</div>
          <h1>描いた軌跡が、<br><em>魔球</em>になる。</h1>
          <p>３つの軌跡を描いて、ネオンピンボールに挑もう。スキル中はボールが線の通りに駆け抜け、ぶつかったターゲットの得点もそのまま獲得。</p>
          <div class="feature-list"><span>✦ 一筆書きスキルを登録</span><span>✦ バンパーでスコアアップ</span><span>✦ ハイスコアを保存</span></div>
        </div>
        <div class="setup-board-wrap"><canvas id="setup-board" width="${WIDTH}" height="${HEIGHT}" aria-label="ネオンピンボール台のプレビュー"></canvas><div class="board-caption">PINBALL TABLE <span>NO. 07</span></div></div>
      </section>
      <section class="skill-setup">
        <div class="section-title"><div><div class="eyebrow"><span>02</span> CREATE YOUR SKILLS</div><h2>魔球の軌跡を描こう</h2></div><p>ドラッグして一筆書き。線の長さはスキルごとに異なります。</p></div>
        <div class="draw-layout">
          <div class="draw-card">
            <div class="draw-toolbar"><div class="skill-tabs">${LABELS.map((label, i) => `<button class="skill-tab${i === activeStroke ? " active" : ""}" data-skill-tab="${i}" style="--skill:${COLORS[i]}"><b>${label}</b><span>${["SHORT", "MEDIUM", "LONG"][i]}</span></button>`).join("")}</div><button class="clear-btn" data-action="clear-stroke">消去 ↺</button></div>
            <div class="draw-canvas-wrap"><canvas id="draw-canvas" width="${DRAW_WIDTH}" height="${DRAW_HEIGHT}" aria-label="スキルの線を描く領域"></canvas><span class="draw-hint">ここに一筆書き</span><span class="draw-start">START ●</span></div>
            <div class="draw-meter"><span>線の長さ</span><div class="meter-track"><i id="meter-fill"></i></div><b id="meter-value">0 / ${DRAW_LIMITS[activeStroke]}</b></div>
          </div>
          <aside class="skill-guide">
            <div class="guide-head"><span class="guide-orbit">✧</span><div><b>SKILL BLUEPRINT</b><small>スキル設計図</small></div></div>
            <p class="guide-text">線の形は自由。長さの上限以内で、スタートからゴールまで一筆で描こう。</p>
            <div class="skill-guide-list">${LABELS.map((label, i) => `<div class="guide-row"><span style="color:${COLORS[i]}">${label}</span><div><b>スキル ${label}</b><small>上限 ${DRAW_LIMITS[i]} px　/　CT ${[5, 10, 15][i]} 秒</small></div><strong id="skill-state-${i}">未登録</strong></div>`).join("")}</div>
            <button class="launch-button" data-action="start" id="start-button" disabled><span>ピンボールを始める</span><b>↗</b></button>
            <small class="guide-foot">３つのスキルを登録するとプレイできます</small>
          </aside>
        </div>
      </section>
      <footer class="footer"><span>魔球ピンボール</span><span>FLIPPERS: ← → / SPACE</span></footer>
    </main>`;
  drawStaticBoard(document.getElementById("setup-board"));
  const canvas = document.getElementById("draw-canvas");
  paintStroke();
  canvas.addEventListener("pointerdown", beginStroke);
  canvas.addEventListener("pointermove", moveStroke);
  canvas.addEventListener("pointerup", endStroke);
  canvas.addEventListener("pointercancel", endStroke);
  app.querySelectorAll("[data-skill-tab]").forEach(button => button.addEventListener("click", () => {
    activeStroke = Number(button.dataset.skillTab);
    paintStroke();
  }));
  app.querySelector('[data-action="clear-stroke"]').addEventListener("click", () => {
    strokes[activeStroke] = [];
    paintStroke();
  });
  app.querySelector('[data-action="start"]').addEventListener("click", startGame);
}

function pointFromEvent(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(canvas.width, (event.clientX - rect.left) * canvas.width / rect.width)),
    y: Math.max(0, Math.min(canvas.height, (event.clientY - rect.top) * canvas.height / rect.height))
  };
}

function beginStroke(event) {
  const canvas = event.currentTarget;
  drawing = true;
  strokes[activeStroke] = [pointFromEvent(event, canvas)];
  canvas.setPointerCapture(event.pointerId);
  paintStroke();
}

function moveStroke(event) {
  if (!drawing) return;
  const canvas = event.currentTarget;
  const points = strokes[activeStroke];
  const coalesced = event.getCoalescedEvents?.();
  const samples = coalesced?.length ? coalesced : [event];
  for (const sample of samples) {
    const point = pointFromEvent(sample, canvas);
    const previous = points[points.length - 1];
    const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
    if (distance < 1) continue;
    const remaining = DRAW_LIMITS[activeStroke] - strokeLength(points);
    if (distance >= remaining) {
      const ratio = Math.max(0, remaining / distance);
      points.push({ x: previous.x + (point.x - previous.x) * ratio, y: previous.y + (point.y - previous.y) * ratio });
      drawing = false;
      break;
    }
    points.push(point);
  }
  paintStroke();
}

function endStroke() {
  drawing = false;
  paintStroke();
}

function paintStroke() {
  const canvas = document.getElementById("draw-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(48, 18);
  ctx.lineTo(352, 18);
  ctx.quadraticCurveTo(382, 18, 384, 48);
  ctx.lineTo(394, 470);
  ctx.quadraticCurveTo(395, 490, 375, 490);
  ctx.lineTo(25, 490);
  ctx.quadraticCurveTo(5, 490, 6, 470);
  ctx.lineTo(16, 48);
  ctx.quadraticCurveTo(18, 18, 48, 18);
  ctx.closePath();
  ctx.clip();
  ctx.fillStyle = "#101b28";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = "#26313c";
  ctx.lineWidth = 1;
  for (let x = 25; x < canvas.width; x += 25) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
  }
  for (let y = 25; y < canvas.height; y += 25) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
  }
  const points = strokes[activeStroke];
  if (points.length > 1) {
    ctx.beginPath();
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.strokeStyle = COLORS[activeStroke]; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.shadowColor = COLORS[activeStroke]; ctx.shadowBlur = 14; ctx.stroke(); ctx.shadowBlur = 0;
    ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(points[0].x, points[0].y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = COLORS[activeStroke]; ctx.beginPath(); ctx.arc(points[points.length - 1].x, points[points.length - 1].y, 5, 0, Math.PI * 2); ctx.fill();
  } else if (points.length === 1) {
    ctx.fillStyle = COLORS[activeStroke]; ctx.beginPath(); ctx.arc(points[0].x, points[0].y, 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  const frame = ctx;
  frame.beginPath();
  frame.moveTo(48, 18);
  frame.lineTo(352, 18);
  frame.quadraticCurveTo(382, 18, 384, 48);
  frame.lineTo(394, 470);
  frame.quadraticCurveTo(395, 490, 375, 490);
  frame.lineTo(25, 490);
  frame.quadraticCurveTo(5, 490, 6, 470);
  frame.lineTo(16, 48);
  frame.quadraticCurveTo(18, 18, 48, 18);
  frame.closePath();
  frame.strokeStyle = COLORS[activeStroke];
  frame.lineWidth = 3;
  frame.shadowColor = COLORS[activeStroke];
  frame.shadowBlur = 12;
  frame.stroke();
  frame.shadowBlur = 0;
  frame.fillStyle = "#718a96";
  frame.font = "9px monospace";
  frame.fillText("ROUND TOP LANE", 146, 12);
  document.querySelectorAll(".skill-tab").forEach((tab, i) => tab.classList.toggle("active", i === activeStroke));
  const length = Math.round(strokeLength(points));
  const fill = document.getElementById("meter-fill");
  const value = document.getElementById("meter-value");
  if (fill) fill.style.width = `${Math.min(100, length / DRAW_LIMITS[activeStroke] * 100)}%`;
  if (value) value.textContent = `${length} / ${DRAW_LIMITS[activeStroke]} px`;
  LABELS.forEach((_, i) => {
    const state = document.getElementById(`skill-state-${i}`);
    if (state) state.textContent = strokes[i].length > 1 ? `${Math.round(strokeLength(strokes[i]))} px` : "未登録";
  });
  const start = document.getElementById("start-button");
  if (start) start.disabled = !strokes.every(path => path.length >= 2 && strokeLength(path) >= 30);
  canvas.parentElement.classList.toggle("has-drawing", points.length > 1);
}

function drawStaticBoard(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  drawBoard(ctx, null, false);
}

function drawBoard(ctx, state, showEffects = true) {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  bg.addColorStop(0, "#0b111c"); bg.addColorStop(.55, "#111a27"); bg.addColorStop(1, "#080d16");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(82, 54);
  ctx.quadraticCurveTo(400, 18, 690, 54);
  ctx.quadraticCurveTo(730, 58, PLAYFIELD_RIGHT, 110);
  ctx.lineTo(PLAYFIELD_RIGHT, 212);
  ctx.quadraticCurveTo(741, 221, 735, 238);
  ctx.lineTo(735, 262);
  ctx.quadraticCurveTo(741, 279, PLAYFIELD_RIGHT, 286);
  ctx.lineTo(PLAYFIELD_RIGHT, 514);
  ctx.quadraticCurveTo(PLAYFIELD_RIGHT, 540, 715, 548);
  ctx.lineTo(660, 575);
  ctx.lineTo(PLAYFIELD_RIGHT, 620);
  ctx.lineTo(PLAYFIELD_RIGHT, 758);
  ctx.lineTo(400, 984);
  ctx.lineTo(54, 758);
  ctx.lineTo(54, 478);
  ctx.lineTo(22, 370);
  ctx.quadraticCurveTo(6, 300, 22, 225);
  ctx.lineTo(0, 142);
  ctx.quadraticCurveTo(0, 82, 82, 54);
  ctx.closePath();
  ctx.fillStyle = "#101b28"; ctx.fill();
  ctx.strokeStyle = "#03070d"; ctx.lineWidth = 16; ctx.stroke();
  ctx.strokeStyle = "#55f3ff"; ctx.lineWidth = 3; ctx.shadowColor = "#27dfff"; ctx.shadowBlur = 22; ctx.stroke(); ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.moveTo(78, 112);
  ctx.lineTo(138, 180);
  ctx.lineTo(138, 284);
  ctx.quadraticCurveTo(113, 308, 82, 286);
  ctx.quadraticCurveTo(43, 255, 45, 196);
  ctx.quadraticCurveTo(45, 144, 78, 112);
  ctx.closePath();
  ctx.fillStyle = "#03070d"; ctx.fill();
  ctx.strokeStyle = "#52677b"; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = "rgba(85,243,255,.55)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(64, 273); ctx.quadraticCurveTo(29, 217, 54, 158); ctx.stroke();
  ctx.strokeStyle = "rgba(85,243,255,.14)"; ctx.lineWidth = 1;
  for (let i = 1; i < 10; i++) {
    const y = 70 + i * 82, inset = (y - 48) * .05;
    ctx.beginPath(); ctx.moveTo(92 + inset, y); ctx.lineTo(PLAYFIELD_RIGHT - 12, y); ctx.stroke();
  }
  ctx.fillStyle = "#09101a";
  ctx.beginPath();
  ctx.moveTo(LAUNCHER_LEFT, 286);
  ctx.lineTo(LAUNCHER_LEFT, 170);
  ctx.quadraticCurveTo(LAUNCHER_LEFT, 126, LAUNCHER_CENTER, 126);
  ctx.quadraticCurveTo(LAUNCHER_RIGHT, 126, LAUNCHER_RIGHT, 170);
  ctx.lineTo(LAUNCHER_RIGHT, 890);
  ctx.lineTo(LAUNCHER_LEFT, 890);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#375366"; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(LAUNCHER_LEFT, 214);
  ctx.quadraticCurveTo(LAUNCHER_LEFT - 2, 222, PLAYFIELD_RIGHT, 232);
  ctx.moveTo(PLAYFIELD_RIGHT, 266);
  ctx.quadraticCurveTo(LAUNCHER_LEFT - 2, 278, LAUNCHER_LEFT, 286);
  ctx.moveTo(LAUNCHER_RIGHT, 170);
  ctx.quadraticCurveTo(LAUNCHER_RIGHT, 126, LAUNCHER_CENTER, 126);
  ctx.quadraticCurveTo(LAUNCHER_LEFT, 126, LAUNCHER_LEFT, 170);
  ctx.lineTo(LAUNCHER_LEFT, 214);
  ctx.moveTo(LAUNCHER_LEFT, 286); ctx.lineTo(LAUNCHER_LEFT, 890);
  ctx.lineTo(LAUNCHER_RIGHT, 890);
  ctx.lineTo(LAUNCHER_RIGHT, 170);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,.45)"; ctx.font = "8px sans-serif"; ctx.fillText("SHOOTER", LAUNCHER_LEFT + 2, 187);
  ctx.strokeStyle = "#718a96"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(LAUNCHER_LEFT + 4, 850); ctx.lineTo(LAUNCHER_RIGHT - 4, 850); ctx.stroke();
  ctx.strokeStyle = "#52677b"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(LAUNCHER_CENTER, 842);
  for (let i = 0; i < 6; i++) ctx.lineTo(i % 2 ? LAUNCHER_CENTER - 5 : LAUNCHER_CENTER + 5, 850 + i * 4);
  ctx.lineTo(LAUNCHER_CENTER, 884); ctx.stroke();
  ctx.fillStyle = "#263b49"; ctx.fillRect(LAUNCHER_LEFT + 4, 892, LAUNCHER_RIGHT - LAUNCHER_LEFT - 8, 10);
  ctx.strokeStyle = "#55f3ff"; ctx.lineWidth = 2; ctx.strokeRect(LAUNCHER_LEFT + 4, 892, LAUNCHER_RIGHT - LAUNCHER_LEFT - 8, 10);
  bumper(ctx, 275, 260, 42, "#55f3ff", "10");
  bumper(ctx, 425, 218, 48, "#ff52da", "20");
  bumper(ctx, 545, 310, 38, "#b8ff65", "10");
  bumper(ctx, 375, 390, 36, "#ffb84e", "15");
  target(ctx, 190, 450, "50", "#ff52da");
  target(ctx, 310, 490, "30", "#55f3ff");
  target(ctx, 475, 470, "50", "#b8ff65");
  target(ctx, 570, 540, "30", "#ffb84e");
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.arc(215 + i * 180, 130, 11, 0, Math.PI * 2); ctx.fillStyle = i === 1 ? "#ff52da" : "#55f3ff"; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 13; ctx.fill(); ctx.shadowBlur = 0;
  }
  ctx.strokeStyle = "#395064"; ctx.lineWidth = 6; ctx.lineCap = "round";
  RETURN_GUIDES.forEach(points => {
    ctx.beginPath();
    points.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
    ctx.stroke();
  });
  drawFlipper(ctx, "left", state && flippers.left, "#55f3ff");
  drawFlipper(ctx, "right", state && flippers.right, "#ff52da");
  ctx.strokeStyle = "#52677b"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(70, 862); ctx.lineTo(370, 862); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(430, 862); ctx.lineTo(LOWER_GUARD_END, 862); ctx.stroke();
  drawDrainHole(ctx);
  if (state) {
    const balls = state.balls?.length ? state.balls : [state.ball];
    const now = performance.now();
    state.effects = state.effects.filter(effect => now - effect.time < 820);
    state.skillEffects = (state.skillEffects || []).filter(effect => now - effect.time < effect.duration);
    if (showEffects) state.effects.forEach(effect => {
      const progress = (now - effect.time) / 820;
      const alpha = 1 - progress;
      ctx.save();
      ctx.globalAlpha = alpha;
      [0, 1].forEach(ring => {
        ctx.beginPath();
        ctx.arc(effect.x, effect.y, 14 + progress * (76 + ring * 24), 0, Math.PI * 2);
        ctx.strokeStyle = effect.color;
        ctx.lineWidth = ring ? 2 : 4;
        ctx.shadowColor = effect.color;
        ctx.shadowBlur = ring ? 12 : 22;
        ctx.stroke();
      });
      effect.particles.forEach(particle => {
        const distance = particle.speed * progress;
        const x = effect.x + Math.cos(particle.angle) * distance;
        const y = effect.y + Math.sin(particle.angle) * distance + progress * progress * 18;
        ctx.beginPath();
        ctx.arc(x, y, particle.size * (1 - progress * .65), 0, Math.PI * 2);
        ctx.fillStyle = particle.color;
        ctx.shadowColor = particle.color;
        ctx.shadowBlur = 10;
        ctx.fill();
      });
      ctx.restore();
    });
    if (showEffects) state.skillEffects.forEach(effect => drawSkillBurst(ctx, effect, now));
    if (showEffects && state.tableFlash) {
      const progress = (now - state.tableFlash.time) / 360;
      if (progress < 1) {
        ctx.fillStyle = `${state.tableFlash.color}${Math.round((1 - progress) * 30).toString(16).padStart(2, "0")}`;
        ctx.fillRect(96, 52, PLAYFIELD_RIGHT - 96, 844);
      } else {
        state.tableFlash = null;
      }
    }
    balls.forEach(ball => {
      if (showEffects && ball.skillAnimation) drawSkillAura(ctx, ball, now);
      if (ball.trail.length > 1) {
        const trailColor = ball.skillAnimation ? COLORS[ball.skillAnimation.skill] : "#55f3ff";
        ctx.save();
        ctx.beginPath();
        ball.trail.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.globalAlpha = .3;
        ctx.strokeStyle = trailColor;
        ctx.lineWidth = 20;
        ctx.shadowColor = trailColor;
        ctx.shadowBlur = 24;
        ctx.stroke();
        ctx.globalAlpha = .74;
        ctx.lineWidth = 8;
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fillStyle = "#fff"; ctx.shadowColor = ball.skillAnimation ? COLORS[ball.skillAnimation.skill] : "#55f3ff"; ctx.shadowBlur = 32; ctx.fill(); ctx.shadowBlur = 0;
    });
  }
  ctx.restore();
}

function drawSkillBurst(ctx, effect, now) {
  const progress = Math.min(1, (now - effect.time) / effect.duration);
  const alpha = 1 - progress;
  const color = COLORS[effect.skill];
  const radius = 14 + progress * (effect.phase === "start" ? 108 : 132);
  ctx.save();
  ctx.translate(effect.x, effect.y);
  ctx.rotate(progress * .45);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha;
  [0, 1, 2].forEach(ring => {
    ctx.beginPath();
    ctx.ellipse(0, 0, radius + ring * 9, radius * (.42 + ring * .08), ring * .38, 0, Math.PI * 2);
    ctx.strokeStyle = ring === 1 ? "#ffffff" : color;
    ctx.lineWidth = ring === 1 ? 2 : 3;
    ctx.shadowColor = color;
    ctx.shadowBlur = 20;
    ctx.stroke();
  });
  for (let ray = 0; ray < 12; ray++) {
    const angle = Math.PI * 2 * ray / 12;
    const inner = radius * (.58 + (ray % 3) * .06);
    const outer = inner + 18 + (ray % 4) * 7;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
    ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
    ctx.strokeStyle = ray % 3 ? color : "#ffffff";
    ctx.lineWidth = ray % 3 ? 2 : 3;
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.stroke();
  }
  effect.particles.forEach(particle => {
    const distance = particle.distance * progress;
    const x = Math.cos(particle.angle) * distance;
    const y = Math.sin(particle.angle) * distance;
    ctx.beginPath();
    ctx.arc(x, y, particle.size * (1 - progress * .75), 0, Math.PI * 2);
    ctx.fillStyle = particle.color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.fill();
  });
  ctx.restore();
}

function drawSkillAura(ctx, ball, now) {
  const color = COLORS[ball.skillAnimation.skill];
  const pulse = .5 + Math.sin(now / 46) * .5;
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.rotate(now / 900);
  ctx.globalCompositeOperation = "lighter";
  [0, 1].forEach(ring => {
    ctx.beginPath();
    ctx.ellipse(0, 0, ball.r + 12 + ring * 8, ball.r + 5 + ring * 4, ring * .4, 0, Math.PI * 2);
    ctx.strokeStyle = ring ? color : "#ffffff";
    ctx.globalAlpha = .48 + pulse * .32;
    ctx.lineWidth = ring ? 2 : 3;
    ctx.shadowColor = color;
    ctx.shadowBlur = 18 + pulse * 12;
    ctx.stroke();
  });
  ctx.restore();
}

function bumper(ctx, x, y, radius, color, label) {
  ctx.beginPath(); ctx.arc(x, y, radius + 8, 0, Math.PI * 2); ctx.strokeStyle = `${color}66`; ctx.lineWidth = 2; ctx.stroke();
  const gradient = ctx.createRadialGradient(x - 9, y - 10, 2, x, y, radius);
  gradient.addColorStop(0, "#fff"); gradient.addColorStop(.18, color); gradient.addColorStop(1, "#14202d");
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fillStyle = gradient; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.shadowColor = color; ctx.shadowBlur = 13; ctx.stroke(); ctx.shadowBlur = 0;
  ctx.fillStyle = "#fff"; ctx.font = "bold 13px sans-serif"; ctx.textAlign = "center"; ctx.fillText(label, x, y + 5); ctx.textAlign = "left";
}

function target(ctx, x, y, label, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-.22);
  ctx.fillStyle = "#152333"; ctx.fillRect(-39, -15, 78, 30);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.shadowColor = color; ctx.shadowBlur = 12; ctx.strokeRect(-39, -15, 78, 30); ctx.shadowBlur = 0;
  ctx.fillStyle = color; ctx.font = "bold 14px sans-serif"; ctx.textAlign = "center"; ctx.fillText(label, 0, 5);
  ctx.restore(); ctx.textAlign = "left";
}

function drawFlipper(ctx, side, active, color) {
  const { pivotX, pivotY, endX, endY } = flipperSegment(side, active);
  ctx.beginPath(); ctx.moveTo(pivotX, pivotY); ctx.lineTo(endX, endY);
  ctx.lineCap = "round"; ctx.lineWidth = 21; ctx.strokeStyle = "#182634"; ctx.stroke();
  ctx.lineWidth = 10; ctx.strokeStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 20; ctx.stroke(); ctx.shadowBlur = 0;
  const gradient = ctx.createLinearGradient(pivotX, pivotY, endX, endY);
  gradient.addColorStop(0, "#eafcff");
  gradient.addColorStop(.55, color);
  gradient.addColorStop(1, "#ffffff");
  ctx.lineWidth = 5; ctx.strokeStyle = gradient; ctx.stroke();
  ctx.beginPath(); ctx.arc(pivotX, pivotY, 13, 0, Math.PI * 2); ctx.fillStyle = "#e9fcff"; ctx.fill();
  ctx.beginPath(); ctx.arc(endX, endY, 5, 0, Math.PI * 2); ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = 14; ctx.fill(); ctx.shadowBlur = 0;
}

function drawDrainHole(ctx) {
  const { x, y, radius } = DRAIN_HOLE;
  ctx.beginPath();
  ctx.ellipse(x, y, radius + 7, radius * .62 + 5, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#263b49";
  ctx.fill();
  ctx.strokeStyle = "#7895a5"; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * .62, 0, 0, Math.PI * 2);
  const gradient = ctx.createRadialGradient(x, y - 3, 1, x, y, radius);
  gradient.addColorStop(0, "#020408"); gradient.addColorStop(1, "#101820");
  ctx.fillStyle = gradient; ctx.fill();
}

function flipperSegment(side, active) {
  const pivotX = side === "left" ? LEFT_FLIPPER_PIVOT : RIGHT_FLIPPER_PIVOT;
  const restAngle = side === "left" ? .35 : Math.PI - .35;
  const activeAngle = side === "left" ? -.55 : Math.PI + .55;
  const angle = active ? activeAngle : restAngle;
  return {
    pivotX,
    pivotY: FLIPPER_Y,
    endX: pivotX + Math.cos(angle) * FLIPPER_LENGTH,
    endY: FLIPPER_Y + Math.sin(angle) * FLIPPER_LENGTH
  };
}

function startGame() {
  if (!strokes.every(path => path.length >= 2 && strokeLength(path) >= 30)) return;
  activeTotalKey = strokeHash();
  if (savedTotals[activeTotalKey] === undefined) savedTotals[activeTotalKey] = 0;
  const firstBall = createBall(LAUNCHER_CENTER, 820, 0, 0, false, false);
  game = {
    score: 0, ball: firstBall, balls: [firstBall], addedBalls: 0, timeToNextBall: BALL_SPAWN_INTERVAL,
    effects: [], skillEffects: [], trail: firstBall.trail, tableFlash: null, leaderBallId: firstBall.id,
    cooldowns: [0, 0, 0], skillAnimation: null, hitLocks: new Set(), previousFlippers: { ...flippers }, running: true
  };
  screen = "play";
  renderPlay();
}

function createBall(x, y, vx, vy, launched = true, inLauncher = false) {
  return {
    id: nextBallId++, skillHeading: Math.random() * Math.PI * 2,
    x, y, vx, vy, r: BALL_RADIUS, launched, inLauncher, drained: false,
    hitLocks: new Set(), trail: [], skillAnimation: null, wallSoundCooldowns: {}
  };
}

function renderPlay() {
  cancelAnimationFrame(animationFrame);
  app.innerHTML = `
    <main class="shell game-shell">
      <header class="topbar"><a class="brand" href="#" aria-label="魔球ピンボール"><span class="brand-icon">✳</span><span><b>魔球ピンボール</b><small>NEON SKILL PINBALL</small></span></a><div class="play-score"><span>YOUR SCORE</span><b id="score">${game.score.toLocaleString()}</b></div><div class="top-status"><span class="live-dot"></span> LIVE <span id="ball-count">1 (+0/30)</span></div></header>
      <div class="play-layout">
        <section class="table-panel"><div class="table-heading"><div><div class="eyebrow"><span>03</span> LET'S PLAY</div><h1>魔球を放て。</h1></div><div class="multiplier"><span>TABLE</span><b>07</b></div></div>
          <div class="game-canvas-wrap"><canvas id="game-board" width="${WIDTH}" height="${HEIGHT}" aria-label="ピンボールゲーム盤"></canvas><div class="canvas-score"><span>SCORE</span><b id="canvas-score">${game.score.toLocaleString()}</b></div><div class="launch-overlay" id="launch-overlay"><b>READY</b><span>LAUNCH BALL</span><button data-action="launch" aria-label="ボールを発射">↑</button><small>SPACE / 発射ボタン</small></div><div class="skill-flash" id="skill-flash">MAGIC ✦</div></div>
          <div class="controls"><div class="flipper-controls"><button class="flip-control" data-flipper="left"><span>◀</span> LEFT <kbd>←</kbd></button><button class="flip-control" data-flipper="right">RIGHT <kbd>→</kbd><span>▶</span></button></div><div class="mobile-hint">フリッパーをタップしてボールを弾こう</div></div>
          <div class="skill-dock">${LABELS.map((label, i) => `<button class="skill-button" data-use-skill="${i}" style="--skill:${COLORS[i]}" disabled><span class="skill-label">${label}</span><span class="skill-name">SKILL ${label}</span><span class="skill-cooldown" id="cooldown-${i}">READY</span><i class="cooldown-bar" id="cooldown-bar-${i}"></i></button>`).join("")}</div>
        </section>
        <aside class="side-panel"><div class="panel-top"><span class="eyebrow"><span>✦</span> TABLE STATUS</span><span class="live-pill">● ACTIVE</span></div><div class="side-score"><small>RUN SCORE</small><b id="side-score">${game.score.toLocaleString()}</b><span>PTS</span></div><div class="side-divider"></div><h3>魔球スキル</h3><div class="side-skills">${LABELS.map((label, i) => `<div class="side-skill"><span style="color:${COLORS[i]}">${label}</span><div><b>スキル ${label}</b><small>CT ${[5, 10, 15][i]} SEC</small></div><div class="mini-path" id="mini-path-${i}"></div></div>`).join("")}</div><div class="score-note"><span>✧</span><p>スキルは発射済みの全ボールに同時発動。先頭球は描いた向き、他の球はランダムな向きで移動します。</p></div><button class="quit-button" data-action="end-game">ゲームを終了する <span>↗</span></button></aside>
      </div>
      <footer class="footer"><span>魔球ピンボール <i>©</i> ARCADE</span><span>FLIPPERS: ← → / SPACE TO LAUNCH</span></footer>
    </main>`;
  const canvas = document.getElementById("game-board");
  const ctx = canvas.getContext("2d");
  LABELS.forEach((_, i) => {
    const mini = document.getElementById(`mini-path-${i}`);
    const points = strokes[i];
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    mini.innerHTML = `<svg viewBox="0 0 64 32" preserveAspectRatio="none"><polyline points="${points.map(p => `${7 + (maxX === minX ? .5 : (p.x - minX) / (maxX - minX)) * 50},${4 + (maxY === minY ? .5 : (p.y - minY) / (maxY - minY)) * 24}`).join(" ")}" fill="none" stroke="${COLORS[i]}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  });
  canvas.addEventListener("click", () => {
    if (!game.ball.launched) launchBall();
  });
  app.querySelector('[data-action="launch"]').addEventListener("click", launchBall);
  app.querySelectorAll("[data-use-skill]").forEach(button => button.addEventListener("click", () => useSkill(Number(button.dataset.useSkill))));
  app.querySelectorAll("[data-flipper]").forEach(button => {
    const side = button.dataset.flipper;
    button.addEventListener("pointerdown", () => { flippers[side] = true; button.classList.add("pressed"); });
    ["pointerup", "pointerleave", "pointercancel"].forEach(type => button.addEventListener(type, () => { flippers[side] = false; button.classList.remove("pressed"); }));
  });
  app.querySelector('[data-action="end-game"]').addEventListener("click", finishGame);
  window.addEventListener("keydown", handleKeyDown);
  window.addEventListener("keyup", handleKeyUp);
  previousTime = performance.now();
  updateBallCountUI();
  animationFrame = requestAnimationFrame(gameLoop);
}

function launchBall() {
  if (!game || game.ball.launched) return;
  launchBallFromShooter(game.ball);
  document.getElementById("launch-overlay")?.classList.add("hidden");
  startAmbient();
  sound(620, .08, "triangle", .025);
}

function launchBallFromShooter(ball) {
  ball.x = LAUNCHER_CENTER;
  ball.y = 820;
  ball.vx = -14;
  ball.vy = -MAX_BALL_SPEED;
  ball.launched = true;
  ball.inLauncher = true;
  ball.drained = false;
  ball.skillAnimation = null;
  ball.trail = [];
}

function handleKeyDown(event) {
  if (screen !== "play") return;
  if (["ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault();
  if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") flippers.left = true;
  if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") flippers.right = true;
  if (event.key === " " && !game.ball.launched) launchBall();
  if (["1", "2", "3"].includes(event.key)) useSkill(Number(event.key) - 1);
}

function handleKeyUp(event) {
  if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") flippers.left = false;
  if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") flippers.right = false;
}

function useSkill(index) {
  if (!game || game.cooldowns[index] > 0) return;
  const activeBalls = game.balls.filter(ball => !ball.drained && ball.launched);
  if (!activeBalls.length || activeBalls.some(ball => ball.skillAnimation)) return;
  const path = strokes[index];
  if (path.length < 2) return;
  game.cooldowns[index] = [5, 10, 15][index];
  const origin = path[0];
  const length = strokeLength(path);
  const effectiveLength = Math.min(length, SKILL_DISTANCE_LIMITS[index]);
  const scale = Math.min(MAX_SKILL_SCALE, SKILL_TRAVEL_DISTANCE / Math.max(1, effectiveLength)) * effectiveLength / length;
  activeBalls.forEach(ball => {
    const rotation = ball.id === game.leaderBallId ? 0 : ball.skillHeading;
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const points = path.map((point, pointIndex) => {
      const dx = point.x - origin.x, dy = point.y - origin.y;
      const rotatedX = dx * cos - dy * sin;
      const rotatedY = dx * sin + dy * cos;
      return {
        x: pointIndex === 0 ? ball.x : Math.max(82, Math.min(PLAYFIELD_RIGHT - ball.r, ball.x + rotatedX * scale)),
        y: pointIndex === 0 ? ball.y : Math.max(70, Math.min(920, ball.y + rotatedY * scale))
      };
    });
    ball.skillAnimation = { skill: index, points, index: 0, progress: 0, speed: 740 };
    ball.hitLocks.clear();
    createSkillBurst(ball.x, ball.y, index, "start");
  });
  activateBall(game.ball);
  game.tableFlash = { color: COLORS[index], time: performance.now() };
  flashSkill(index);
  sound(260 + index * 70, .28, "sawtooth", .025);
  sound(520 + index * 110, .36, "sine", .035);
  sound(1040 + index * 150, .2, "triangle", .018);
}

function createSkillBurst(x, y, skill, phase) {
  const particles = Array.from({ length: 20 }, (_, particle) => ({
    angle: Math.PI * 2 * particle / 20 + (Math.random() - .5) * .18,
    distance: 45 + Math.random() * 105,
    size: 2 + Math.random() * 3,
    color: particle % 4 === 0 ? "#ffffff" : COLORS[skill]
  }));
  game.skillEffects.push({
    x, y, skill, phase, time: performance.now(),
    duration: phase === "start" ? 720 : 860, particles
  });
  if (game.skillEffects.length > 80) game.skillEffects.splice(0, game.skillEffects.length - 80);
}

function flashSkill(index) {
  const flash = document.getElementById("skill-flash");
  if (!flash) return;
  flash.textContent = `SKILL ${LABELS[index]} ✦`;
  flash.style.setProperty("--skill-color", COLORS[index]);
  flash.classList.remove("show");
  void flash.offsetWidth;
  flash.classList.add("show");
  setTimeout(() => flash.classList.remove("show"), 900);
}

function gameLoop(now) {
  if (screen !== "play" || !game) return;
  const dt = Math.min(.035, (now - previousTime) / 1000);
  previousTime = now;
  updateGame(dt);
  const canvas = document.getElementById("game-board");
  if (canvas) drawBoard(canvas.getContext("2d"), game);
  animationFrame = requestAnimationFrame(gameLoop);
}

function updateGame(dt) {
  game.cooldowns = game.cooldowns.map(time => Math.max(0, time - dt));
  const previousFlippers = game.previousFlippers;
  const activeBalls = game.balls.filter(ball => !ball.drained && ball.launched);
  if (!activeBalls.length) {
    game.previousFlippers = { ...flippers };
    updateCooldownUI();
    return;
  }

  game.timeToNextBall -= dt;
  while (game.addedBalls < MAX_ADDED_BALLS && game.timeToNextBall <= 0) {
    spawnExtraBall();
    game.addedBalls++;
    game.timeToNextBall += BALL_SPAWN_INTERVAL;
  }

  game.balls.forEach(ball => {
    if (ball.drained || !ball.launched) return;
    activateBall(ball);
    if (game.skillAnimation) updateSkill(dt);
    else updateBallPhysics(dt, previousFlippers);
    ball.hitLocks = game.hitLocks;
    ball.trail = game.trail;
    ball.skillAnimation = game.skillAnimation;
  });
  game.previousFlippers = { ...flippers };
  if (screen !== "play") return;

  collideBalls();
  game.balls = game.balls.filter(ball => !ball.drained);
  if (!game.balls.length) {
    finishGame();
    return;
  }
  if (!game.balls.some(ball => ball.id === game.leaderBallId)) {
    game.leaderBallId = game.balls[0].id;
  }
  game.ball = game.balls[0];
  activateBall(game.ball);
  updateBallCountUI();
  updateCooldownUI();
  updateScore();
}

function activateBall(ball) {
  game.ball = ball;
  game.hitLocks = ball.hitLocks;
  game.trail = ball.trail;
  game.skillAnimation = ball.skillAnimation;
}

function updateBallPhysics(dt, previousFlippers = flippers) {
  const ball = game.ball;
  const substepCount = Math.max(1, Math.ceil(dt / MAX_PHYSICS_STEP));
  const step = dt / substepCount;
  const previousPoses = {
    left: flipperSegment("left", previousFlippers.left),
    right: flipperSegment("right", previousFlippers.right)
  };
  const currentPoses = {
    left: flipperSegment("left", flippers.left),
    right: flipperSegment("right", flippers.right)
  };

  for (let index = 0; index < substepCount; index++) {
    const previousX = ball.x;
    const previousY = ball.y;
    const progressStart = index / substepCount;
    const progressEnd = (index + 1) / substepCount;
    tickWallSoundCooldowns(ball, step);
    ball.vy += (ball.inLauncher ? 380 : 600) * step;
    ball.x += ball.vx * step;
    ball.y += ball.vy * step;
    ball.vx *= Math.pow(.997, step * 60);
    ball.vy *= Math.pow(.999, step * 60);
    limitBallSpeed(ball);

    if (ball.inLauncher) {
      ball.x = LAUNCHER_CENTER;
      if (ball.y <= LAUNCHER_EXIT_Y && ball.vy < 0) {
        ball.inLauncher = false;
        ball.x = PLAYFIELD_RIGHT - ball.r * 3;
        ball.y = LAUNCHER_EXIT_Y;
        ball.vx = -220;
        ball.vy = -Math.abs(ball.vy) * .8;
        game.trail = [];
      }
    } else {
      collideTableWalls(ball);
    }

    if (!ball.inLauncher) {
      collideBumpers();
      collideTargets();
      collideReturnGuides();
      ["left", "right"].forEach(side => {
        const startPose = interpolateFlipperPose(previousPoses[side], currentPoses[side], progressStart);
        const endPose = interpolateFlipperPose(previousPoses[side], currentPoses[side], progressEnd);
        collideFlipper(
          side, flippers[side], previousX, previousY, startPose, endPose, step
        );
      });
    }
    if (!ball.inLauncher && collideDrainHole(ball)) return;
    if (!ball.inLauncher && ball.y >= GAME_OVER_Y) {
      ball.drained = true;
      return;
    }
  }
  game.trail.push({ x: ball.x, y: ball.y });
  if (game.trail.length > 7) game.trail.shift();
}

function tickWallSoundCooldowns(ball, dt) {
  Object.keys(ball.wallSoundCooldowns).forEach(surface => {
    ball.wallSoundCooldowns[surface] = Math.max(0, ball.wallSoundCooldowns[surface] - dt);
  });
}

function playWallImpact(ball, surface, impactSpeed) {
  if (impactSpeed < MIN_WALL_IMPACT_SPEED || ball.wallSoundCooldowns[surface] > 0) return;
  ball.wallSoundCooldowns[surface] = WALL_SOUND_COOLDOWN;
  sound(150 + Math.min(70, impactSpeed * .06), .028, "square", .005);
}

function collideTableWalls(ball) {
  const y = ball.y;
  let leftWall, leftSlope = 0;
  if (y < 142) {
    leftWall = Math.max(0, 82 - (y - 54) * 82 / 88);
    leftSlope = -82 / 88;
  } else if (y < 225) {
    leftWall = (y - 142) * 22 / 83;
    leftSlope = 22 / 83;
  } else if (y < 370) {
    leftWall = 22;
  } else if (y < 478) {
    leftWall = 22 + (y - 370) * 32 / 108;
    leftSlope = 32 / 108;
  } else if (y < 758) {
    leftWall = 54;
  }

  if (y >= 758) {
    const slope = 346 / 226;
    const boundary = 54 + (y - 758) * slope;
    resolveTableWall(ball, boundary, slope, "left-lower-wall");
  } else {
    resolveTableWall(ball, leftWall, leftSlope, "left-wall");
  }

  let rightWall = PLAYFIELD_RIGHT, rightSlope = 0;
  if (y >= 54 && y < 110) {
    rightWall = 690 + (y - 54) * 60 / 56;
    rightSlope = 60 / 56;
  } else if (y >= 514 && y < 548) {
    rightWall = 750 - (y - 514) * 35 / 34;
    rightSlope = -35 / 34;
  } else if (y >= 548 && y < 575) {
    rightWall = 715 - (y - 548) * 55 / 27;
    rightSlope = -55 / 27;
  } else if (y >= 575 && y < 620) {
    rightWall = 660 + (y - 575) * 90 / 45;
    rightSlope = 90 / 45;
  } else if (y >= 758) {
    const slope = -350 / 226;
    rightWall = PLAYFIELD_RIGHT + (y - 758) * slope;
    rightSlope = slope;
  }
  resolveTableWall(ball, rightWall, rightSlope, y >= 758 ? "right-lower-wall" : "right-wall", true);
  collideInnerWall(ball);

  if (ball.x >= 82 && ball.x <= 690) {
    const roof = 18 + .00036 * (ball.x - 400) ** 2;
    const slope = .00072 * (ball.x - 400);
    const nx = slope / Math.hypot(slope, 1);
    const ny = 1 / Math.hypot(slope, 1);
    const distance = (ball.y - roof) * ny;
    if (distance < ball.r) {
      const correction = ball.r - distance;
      ball.x -= nx * correction;
      ball.y += ny * correction;
      const normalSpeed = ball.vx * -nx + ball.vy * ny;
      if (normalSpeed < 0) {
        ball.vx += 1.84 * normalSpeed * nx;
        ball.vy -= 1.84 * normalSpeed * ny;
        playWallImpact(ball, "top-wall", -normalSpeed);
      }
    }
  }
}

function resolveTableWall(ball, boundary, slope, surface, rightSide = false) {
  if (!Number.isFinite(boundary)) return;
  const length = Math.hypot(1, slope);
  const nx = (rightSide ? -1 : 1) / length;
  const ny = (rightSide ? slope : -slope) / length;
  const distance = rightSide
    ? (boundary - ball.x) * -nx
    : (ball.x - boundary) * nx;
  if (distance >= ball.r) return;
  const correction = ball.r - distance;
  ball.x += nx * correction;
  ball.y += ny * correction;
  const normalSpeed = ball.vx * nx + ball.vy * ny;
  if (normalSpeed < 0) {
    ball.vx -= 1.84 * normalSpeed * nx;
    ball.vy -= 1.84 * normalSpeed * ny;
    playWallImpact(ball, surface, -normalSpeed);
  }
}

function collideInnerWall(ball) {
  const center = INNER_WALL.reduce((sum, point) => ({ x: sum.x + point.x / INNER_WALL.length, y: sum.y + point.y / INNER_WALL.length }), { x: 0, y: 0 });
  let nearest = null;
  for (let i = 0; i < INNER_WALL.length; i++) {
    const start = INNER_WALL[i], end = INNER_WALL[(i + 1) % INNER_WALL.length];
    const dx = end.x - start.x, dy = end.y - start.y;
    const t = Math.max(0, Math.min(1, ((ball.x - start.x) * dx + (ball.y - start.y) * dy) / (dx * dx + dy * dy)));
    const x = start.x + t * dx, y = start.y + t * dy;
    const distance = Math.hypot(ball.x - x, ball.y - y);
    if (!nearest || distance < nearest.distance) nearest = { x, y, distance, dx, dy };
  }
  if (!nearest || nearest.distance >= ball.r) return;
  let nx = ball.x - nearest.x, ny = ball.y - nearest.y;
  if (nearest.distance > 1e-6) {
    nx /= nearest.distance; ny /= nearest.distance;
  } else {
    const length = Math.hypot(nearest.dx, nearest.dy);
    nx = -nearest.dy / length; ny = nearest.dx / length;
    const midpointX = nearest.x, midpointY = nearest.y;
    if ((midpointX - center.x) * nx + (midpointY - center.y) * ny < 0) {
      nx = -nx; ny = -ny;
    }
  }
  const correction = ball.r - nearest.distance;
  ball.x += nx * correction; ball.y += ny * correction;
  const normalSpeed = ball.vx * nx + ball.vy * ny;
  if (normalSpeed < 0) {
    ball.vx -= 1.84 * normalSpeed * nx;
    ball.vy -= 1.84 * normalSpeed * ny;
    playWallImpact(ball, "inner-wall", -normalSpeed);
  }
}

function collideDrainHole(ball) {
  const dx = (ball.x - DRAIN_HOLE.x) / (DRAIN_HOLE.radius + ball.r * .5);
  const dy = (ball.y - DRAIN_HOLE.y) / (DRAIN_HOLE.radius * .62 + ball.r * .4);
  if (dx * dx + dy * dy > 1) return false;
  ball.drained = true;
  ball.skillAnimation = null;
  return true;
}

function spawnExtraBall() {
  const ball = createBall(LAUNCHER_CENTER, 820, 0, 0, false, false);
  launchBallFromShooter(ball);
  game.balls.push(ball);
  sound(520, .12, "triangle", .018);
}

function collideBalls() {
  for (let i = 0; i < game.balls.length; i++) {
    const first = game.balls[i];
    if (first.drained || first.inLauncher || first.skillAnimation) continue;
    for (let j = i + 1; j < game.balls.length; j++) {
      const second = game.balls[j];
      if (second.drained || second.inLauncher || second.skillAnimation) continue;
      let dx = second.x - first.x, dy = second.y - first.y;
      const distance = Math.hypot(dx, dy), minimum = first.r + second.r;
      if (distance >= minimum) continue;
      if (distance < 1e-6) {
        dx = 1;
        dy = 0;
      } else {
        dx /= distance;
        dy /= distance;
      }
      const overlap = minimum - distance;
      first.x -= dx * overlap * .5;
      first.y -= dy * overlap * .5;
      second.x += dx * overlap * .5;
      second.y += dy * overlap * .5;
      const relativeSpeed = (second.vx - first.vx) * dx + (second.vy - first.vy) * dy;
      if (relativeSpeed >= 0) continue;
      const impulse = -relativeSpeed * .92;
      first.vx -= impulse * dx;
      first.vy -= impulse * dy;
      second.vx += impulse * dx;
      second.vy += impulse * dy;
      limitBallSpeed(first);
      limitBallSpeed(second);
      sound(220, .035, "sine", .009);
    }
  }
}

const BUMPERS = [
  { x: 275, y: 260, r: 48, score: 100, color: "#55f3ff" },
  { x: 425, y: 218, r: 54, score: 200, color: "#ff52da" },
  { x: 545, y: 310, r: 44, score: 100, color: "#b8ff65" },
  { x: 375, y: 390, r: 42, score: 150, color: "#ffb84e" }
];
const TARGETS = [
  { x: 190, y: 450, w: 78, h: 30, score: 500, color: "#ff52da" },
  { x: 310, y: 490, w: 78, h: 30, score: 300, color: "#55f3ff" },
  { x: 475, y: 470, w: 78, h: 30, score: 500, color: "#b8ff65" },
  { x: 570, y: 540, w: 78, h: 30, score: 300, color: "#ffb84e" }
];

function collideBumpers() {
  const ball = game.ball;
  BUMPERS.forEach((bumper, i) => {
    const dx = ball.x - bumper.x, dy = ball.y - bumper.y, distance = Math.hypot(dx, dy), min = ball.r + bumper.r;
    const lock = `bumper-${i}`;
    if (!game.skillAnimation && distance > min + 12) game.hitLocks.delete(lock);
    if (distance >= min || distance === 0 || game.hitLocks.has(lock)) return;
    const nx = dx / distance, ny = dy / distance;
    ball.x = bumper.x + nx * (min + 1); ball.y = bumper.y + ny * (min + 1);
    const velocity = ball.vx * nx + ball.vy * ny;
    ball.vx = (ball.vx - 2 * velocity * nx) * 1.12;
    ball.vy = (ball.vy - 2 * velocity * ny) * 1.12;
    limitBallSpeed(ball);
    award(bumper.score, bumper.x, bumper.y, bumper.color, `bumper-${i}`);
    sound(340 + i * 120, .11, "triangle", .045);
  });
}

function collideTargets() {
  const ball = game.ball;
  TARGETS.forEach((target, i) => {
    const lock = `target-${i}`;
    const outside = Math.abs(ball.x - target.x) > target.w / 2 + ball.r + 10 || Math.abs(ball.y - target.y) > target.h / 2 + ball.r + 10;
    if (!game.skillAnimation && outside) game.hitLocks.delete(lock);
    if (game.hitLocks.has(lock)) return;
    if (Math.abs(ball.x - target.x) > target.w / 2 + ball.r || Math.abs(ball.y - target.y) > target.h / 2 + ball.r) return;
    if (game.skillAnimation) {
      award(target.score, ball.x, ball.y, target.color, `target-${i}`);
    } else {
      ball.vy = -Math.max(330, Math.abs(ball.vy) + 230);
      ball.vx += (ball.x - target.x) * 3;
      limitBallSpeed(ball);
      award(target.score, target.x, target.y, target.color, `target-${i}`);
      sound(760, .14, "sine", .05);
    }
  });
}

function collideReturnGuides() {
  resolveReturnGuideOverlaps(game.ball, true);
}

function resolveReturnGuideOverlaps(ball, bounce) {
  RETURN_GUIDES.forEach((points, guideIndex) => {
    for (let i = 1; i < points.length; i++) {
      const start = points[i - 1], end = points[i];
      const dx = end.x - start.x, dy = end.y - start.y;
      const t = Math.max(0, Math.min(1, ((ball.x - start.x) * dx + (ball.y - start.y) * dy) / (dx * dx + dy * dy)));
      const closestX = start.x + t * dx, closestY = start.y + t * dy;
      const offsetX = ball.x - closestX, offsetY = ball.y - closestY;
      const distance = Math.hypot(offsetX, offsetY), minimum = ball.r + 3;
      if (distance >= minimum) continue;
      const length = Math.hypot(dx, dy);
      let nx = distance ? offsetX / distance : -dy / length;
      let ny = distance ? offsetY / distance : dx / length;
      if (!distance && ball.vx * nx + ball.vy * ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      ball.x = closestX + nx * minimum;
      ball.y = closestY + ny * minimum;
      const towardGuide = ball.vx * nx + ball.vy * ny;
      if (bounce && towardGuide < 0) {
        const tangentVx = (ball.vx - towardGuide * nx) * .97;
        const tangentVy = (ball.vy - towardGuide * ny) * .97;
        const restitution = .82;
        ball.vx = tangentVx - restitution * towardGuide * nx;
        ball.vy = tangentVy - restitution * towardGuide * ny;
        limitBallSpeed(ball);
        playWallImpact(ball, `return-guide-${guideIndex}`, -towardGuide);
      }
    }
  });
}

function interpolateFlipperPose(start, end, progress) {
  return {
    pivotX: start.pivotX,
    pivotY: start.pivotY,
    endX: start.endX + (end.endX - start.endX) * progress,
    endY: start.endY + (end.endY - start.endY) * progress
  };
}

function closestPointOnSegment(x, y, startX, startY, endX, endY) {
  const dx = endX - startX;
  const dy = endY - startY;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((x - startX) * dx + (y - startY) * dy) / lengthSquared)) : 0;
  const closestX = startX + t * dx;
  const closestY = startY + t * dy;
  return { x: closestX, y: closestY, t, distance: Math.hypot(x - closestX, y - closestY) };
}

function collideFlipper(side, active, previousX, previousY, startPose, endPose, dt) {
  const ball = game.ball;
  const sampleCount = 3;
  let sweptContact = null;
  for (let sample = 0; sample <= sampleCount; sample++) {
    const progress = sample / sampleCount;
    const pose = interpolateFlipperPose(startPose, endPose, progress);
    const ballX = previousX + (ball.x - previousX) * progress;
    const ballY = previousY + (ball.y - previousY) * progress;
    const point = closestPointOnSegment(ballX, ballY, pose.pivotX, pose.pivotY, pose.endX, pose.endY);
    if (!sweptContact || point.distance < sweptContact.distance) {
      sweptContact = { ...point, ballX, ballY, pose };
    }
  }

  const minimumDistance = ball.r + FLIPPER_COLLISION_RADIUS;
  const lock = `flipper-${side}`;
  const currentPoint = closestPointOnSegment(ball.x, ball.y, endPose.pivotX, endPose.pivotY, endPose.endX, endPose.endY);
  const overlapping = currentPoint.distance < minimumDistance;
  if (!overlapping && currentPoint.distance > minimumDistance + 2) game.hitLocks.delete(lock);
  if (!overlapping && sweptContact.distance >= minimumDistance) return;

  const contact = overlapping
    ? { ...currentPoint, ballX: ball.x, ballY: ball.y, pose: endPose }
    : sweptContact;
  let nx = contact.ballX - contact.x;
  let ny = contact.ballY - contact.y;
  if (contact.distance < 1e-6) {
    const dx = contact.pose.endX - contact.pose.pivotX;
    const dy = contact.pose.endY - contact.pose.pivotY;
    const length = Math.hypot(dx, dy) || 1;
    nx = dy / length;
    ny = -dx / length;
    const surfaceVx = (endPose.endX - startPose.endX) * contact.t / dt;
    const surfaceVy = (endPose.endY - startPose.endY) * contact.t / dt;
    if ((ball.vx - surfaceVx) * nx + (ball.vy - surfaceVy) * ny > 0) {
      nx = -nx;
      ny = -ny;
    }
  } else {
    nx /= contact.distance;
    ny /= contact.distance;
  }
  if (overlapping) {
    ball.x = currentPoint.x + nx * (minimumDistance + .05);
    ball.y = currentPoint.y + ny * (minimumDistance + .05);
  }

  const surfaceVx = (endPose.endX - startPose.endX) * contact.t / dt;
  const surfaceVy = (endPose.endY - startPose.endY) * contact.t / dt;
  const relativeVx = ball.vx - surfaceVx;
  const relativeVy = ball.vy - surfaceVy;
  const normalSpeed = relativeVx * nx + relativeVy * ny;
  if (game.hitLocks.has(lock) || normalSpeed >= -15) return;
  game.hitLocks.add(lock);

  if (active) {
    const tipPower = Math.pow(contact.t, 1.35);
    const direction = side === "left" ? 1 : -1;
    ball.vx = ball.vx * .25 + surfaceVx * .25 + direction * (50 + tipPower * 130);
    ball.vy = -Math.max(320, Math.abs(ball.vy) * .25 + 360 + tipPower * 300 + Math.max(0, -surfaceVy) * .2);
    game.trail = [];
    createImpactEffect(ball.x, ball.y, side === "left" ? "#55f3ff" : "#ff52da");
    sound(310 + tipPower * 260, .14, "triangle", .07);
  } else {
    const restitution = .58;
    let tangentVx = relativeVx - normalSpeed * nx;
    let tangentVy = relativeVy - normalSpeed * ny;
    tangentVx *= .96;
    tangentVy *= .96;
    ball.vx = surfaceVx + tangentVx - restitution * normalSpeed * nx;
    ball.vy = surfaceVy + tangentVy - restitution * normalSpeed * ny;
    sound(190, .05, "square", .014);
  }
  limitBallSpeed(ball);
}

function limitBallSpeed(ball) {
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > MAX_BALL_SPEED) {
    const scale = MAX_BALL_SPEED / speed;
    ball.vx *= scale;
    ball.vy *= scale;
  }
}

function award(points, x, y, color, lock) {
  if (game.hitLocks.has(lock)) return;
  game.hitLocks.add(lock);
  game.score += points;
  updateScore();
  createImpactEffect(x, y, color);
}

function createImpactEffect(x, y, color) {
  const particles = Array.from({ length: 18 }, (_, index) => ({
    angle: Math.PI * 2 * index / 18 + (Math.random() - .5) * .24,
    speed: 48 + Math.random() * 110,
    size: 1.5 + Math.random() * 3,
    color: index % 3 === 0 ? "#ffffff" : color
  }));
  game.effects.push({ x, y, color, time: performance.now(), particles });
  game.tableFlash = { color, time: performance.now() };
}

function updateScore() {
  ["score", "canvas-score", "side-score"].forEach(id => {
    const element = document.getElementById(id);
    if (element) element.textContent = game.score.toLocaleString();
  });
}

function updateCooldownUI() {
  const skillPlaying = game.balls.some(ball => Boolean(ball.skillAnimation));
  game.cooldowns.forEach((time, i) => {
    const button = document.querySelector(`[data-use-skill="${i}"]`);
    const label = document.getElementById(`cooldown-${i}`);
    const bar = document.getElementById(`cooldown-bar-${i}`);
    if (button) button.disabled = !game.ball.launched || time > 0 || skillPlaying;
    if (label) label.textContent = time > 0 ? `${time.toFixed(1)}s` : "READY";
    if (bar) bar.style.transform = `scaleX(${Math.max(0, 1 - time / [5, 10, 15][i])})`;
  });
}

function updateBallCountUI() {
  const counter = document.getElementById("ball-count");
  if (counter) counter.textContent = `${game.balls.length} (+${game.addedBalls}/${MAX_ADDED_BALLS})`;
}

function updateSkill(dt) {
  const animation = game.skillAnimation, points = animation.points, ball = game.ball;
  let distanceRemaining = animation.speed * dt;
  while (distanceRemaining > 0 && animation.index < points.length - 1) {
    const from = points[animation.index], to = points[animation.index + 1];
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const step = Math.min(distanceRemaining, distance - animation.progress);
    animation.progress += step; distanceRemaining -= step;
    const t = distance === 0 ? 1 : animation.progress / distance;
    ball.x = from.x + (to.x - from.x) * t;
    ball.y = from.y + (to.y - from.y) * t;
    if (ball.y >= GAME_OVER_Y) {
      ball.drained = true;
      ball.skillAnimation = null;
      game.skillAnimation = null;
      return;
    }
    checkSkillHits();
    if (ball.drained) {
      ball.skillAnimation = null;
      game.skillAnimation = null;
      return;
    }
    if (animation.progress >= distance) { animation.index++; animation.progress = 0; }
  }
  game.trail.push({ x: ball.x, y: ball.y });
  if (game.trail.length > 12) game.trail.shift();
  if (animation.index >= points.length - 1) {
    ball.x = points[points.length - 1].x; ball.y = points[points.length - 1].y;
    adjustBallPosition();
    if (ball.drained) {
      game.skillAnimation = null;
      return;
    }
    createSkillBurst(ball.x, ball.y, animation.skill, "finish");
    game.tableFlash = { color: COLORS[animation.skill], time: performance.now() };
    game.skillAnimation = null;
    ball.skillAnimation = null;
    game.hitLocks.clear();
    game.trail = [];
  }
  updateScore();
}

function checkSkillHits() {
  const ball = game.ball;
  if (collideDrainHole(ball)) return;
  BUMPERS.forEach((bumper, i) => {
    if (Math.hypot(ball.x - bumper.x, ball.y - bumper.y) < ball.r + bumper.r) {
      award(bumper.score, ball.x, ball.y, bumper.color, `bumper-${i}`);
    }
  });
  TARGETS.forEach((target, i) => {
    if (Math.abs(ball.x - target.x) < target.w / 2 + ball.r && Math.abs(ball.y - target.y) < target.h / 2 + ball.r) {
      award(target.score, ball.x, ball.y, target.color, `target-${i}`);
    }
  });
}

function adjustBallPosition() {
  const ball = game.ball;
  ball.x = Math.max(ball.r, Math.min(PLAYFIELD_RIGHT - ball.r, ball.x));
  ball.y = Math.max(70, Math.min(GAME_OVER_Y - 1, ball.y));
  for (let pass = 0; pass < 5; pass++) {
    BUMPERS.forEach(bumper => {
      const dx = ball.x - bumper.x, dy = ball.y - bumper.y, distance = Math.hypot(dx, dy), minimum = ball.r + bumper.r + 2;
      if (distance < minimum) {
        const angle = distance ? Math.atan2(dy, dx) : -Math.PI / 2;
        ball.x = bumper.x + Math.cos(angle) * minimum;
        ball.y = bumper.y + Math.sin(angle) * minimum;
      }
    });
  }
  TARGETS.forEach(target => {
    if (Math.abs(ball.x - target.x) < target.w / 2 + ball.r && Math.abs(ball.y - target.y) < target.h / 2 + ball.r) {
      ball.y = target.y - target.h / 2 - ball.r - 2;
    }
  });
  resolveReturnGuideOverlaps(ball, false);
  ["left", "right"].forEach(side => {
    const { pivotX, pivotY, endX, endY } = flipperSegment(side, false);
    const dx = endX - pivotX, dy = endY - pivotY;
    const t = Math.max(0, Math.min(1, ((ball.x - pivotX) * dx + (ball.y - pivotY) * dy) / (dx * dx + dy * dy)));
    const closestX = pivotX + t * dx, closestY = pivotY + t * dy;
    const offsetX = ball.x - closestX, offsetY = ball.y - closestY;
    const distance = Math.hypot(offsetX, offsetY);
    if (distance > 0 && distance < ball.r + FLIPPER_COLLISION_RADIUS) {
      ball.x = closestX + offsetX / distance * (ball.r + FLIPPER_COLLISION_RADIUS + 1);
      ball.y = closestY + offsetY / distance * (ball.r + FLIPPER_COLLISION_RADIUS + 1);
    }
  });
  collideTableWalls(ball);
  if (collideDrainHole(ball)) return;
  ball.vx = 0; ball.vy = 120;
}

function finishGame() {
  if (!game || screen !== "play") return;
  stopAmbient();
  game.running = false;
  game.balls.forEach(ball => {
    ball.skillAnimation = null;
    ball.launched = false;
  });
  game.skillAnimation = null;
  game.totalScore = (savedTotals[activeTotalKey] || 0) + game.score;
  savedTotals[activeTotalKey] = game.totalScore;
  saveTotals();
  screen = "result";
  renderResult();
}

function renderResult() {
  cancelAnimationFrame(animationFrame);
  window.removeEventListener("keydown", handleKeyDown);
  window.removeEventListener("keyup", handleKeyUp);
  app.innerHTML = `
    <main class="shell result-shell"><header class="topbar"><a class="brand" href="#"><span class="brand-icon">✳</span><span><b>魔球ピンボール</b><small>NEON SKILL PINBALL</small></span></a><div class="top-status"><span class="live-dot"></span> GAME OVER</div></header>
      <section class="result-card"><div class="result-decoration">✦</div><div class="eyebrow"><span>04</span> RUN COMPLETE</div><h1>ナイスプレイ。</h1><p class="result-subtitle">魔球の軌跡がピンボール台を駆け抜けた。</p>
        <div class="result-scores"><div><span>今回のスコア</span><b>${game.score.toLocaleString()}<small>PTS</small></b></div><i></i><div><span>同じスキルでの合計</span><b class="total-score">${game.totalScore.toLocaleString()}<small>PTS</small></b></div></div>
        <div class="replay-title">もう一度プレイ</div><div class="replay-actions"><button class="replay-button primary-replay" data-action="same"><span class="replay-icon">↻</span><span><b>スキルそのままリプレイ</b><small>この魔球セットで再挑戦</small></span><i>→</i></button><button class="replay-button" data-action="new"><span class="replay-icon">✎</span><span><b>最初からリプレイ</b><small>新しい魔球を描いて挑戦</small></span><i>→</i></button></div>
        <div class="result-foot">SCORE SAVED LOCALLY <span>✦</span></div>
      </section><footer class="footer"><span>魔球ピンボール <i>©</i> ARCADE</span><span>THANKS FOR PLAYING</span></footer>
    </main>`;
  app.querySelector('[data-action="same"]').addEventListener("click", () => {
    savedTotals[activeTotalKey] = game.totalScore;
    startGame();
  });
  app.querySelector('[data-action="new"]').addEventListener("click", () => {
    strokes = [[], [], []];
    activeStroke = 0;
    renderSetup();
  });
}

function sound(frequency, duration, type = "sine", volume = .03) {
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === "suspended") audioContext.resume();
    const oscillator = audioContext.createOscillator(), gain = audioContext.createGain();
    oscillator.type = type; oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration);
    oscillator.connect(gain); gain.connect(audioContext.destination);
    oscillator.start(); oscillator.stop(audioContext.currentTime + duration);
  } catch (error) {
    console.warn("Audio playback is unavailable.", error);
  }
}

function startAmbient() {
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === "suspended") audioContext.resume();
    if (musicNodes.length) return;
    const master = audioContext.createGain();
    const filter = audioContext.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 520;
    master.gain.value = .22;
    filter.connect(master);
    master.connect(audioContext.destination);
    [110, 164.81, 220].forEach((frequency, index) => {
      const oscillator = audioContext.createOscillator();
      const volume = audioContext.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      volume.gain.value = index === 0 ? .012 : .007;
      oscillator.connect(volume);
      volume.connect(filter);
      oscillator.start();
      musicNodes.push(oscillator, volume);
    });
    musicNodes.push(filter, master);
    const melody = [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 349.23];
    musicStep = 0;
    musicTimer = window.setInterval(() => {
      if (audioContext.state !== "running") return;
      const note = melody[musicStep % melody.length];
      sound(note, .42, "sine", .01);
      if (musicStep % 4 === 0) sound(note / 2, .78, "triangle", .005);
      musicStep++;
    }, 520);
  } catch (error) {
    console.warn("Ambient music is unavailable.", error);
  }
}

function stopAmbient() {
  if (musicTimer) {
    window.clearInterval(musicTimer);
    musicTimer = 0;
  }
  musicNodes.forEach(node => {
    if (typeof node.stop === "function") {
      try { node.stop(); } catch (error) { console.warn("Could not stop ambient music cleanly.", error); }
    }
    if (typeof node.disconnect === "function") node.disconnect();
  });
  musicNodes = [];
}

function toast(message) {
  const existing = document.querySelector(".toast");
  existing?.remove();
  const element = document.createElement("div");
  element.className = "toast"; element.setAttribute("role", "status"); element.textContent = message;
  document.body.append(element);
  setTimeout(() => element.remove(), 3000);
}

renderSetup();
