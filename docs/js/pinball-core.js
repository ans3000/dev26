/*
 * 핀볼 게임 — 물리와 규칙(node로 테스트). 추첨용 핀볼(draw-pinball.js)과는 별개다.
 * 판은 420 × 720. 공은 원, 벽은 두께 없는 선분, 플리퍼는 돌아가는 막대(캡슐)로 다룬다.
 */
(function (root) {
  "use strict";
  const W = 420, H = 720, R = 9;
  const DT = 1 / 600, GRAVITY = 900, MAX_SPEED = 1500;
  const LANE = { left: 376, right: 410, floor: 700, top: 150 }; // 오른쪽 발사 통로
  const BALLS = 3, SAVE_TIME = 10; // 공 개수, 발사 뒤 이 시간(초) 안에 빠지면 한 번 돌려준다
  const FLIPPER = { len: 62, r: 7, rest: 0.49, up: -0.5, speed: 18 };

  // 위쪽 둥근 천장: 가운데 (210, 210), 반지름 200
  const arch = [];
  for (let i = 0; i <= 28; i++) {
    const a = Math.PI + (Math.PI * i) / 28;
    arch.push([210 + 200 * Math.cos(a), 210 + 200 * Math.sin(a)]);
  }
  const line = (points, opt = {}) => points.slice(1).map((p, i) => ({ x1: points[i][0], y1: points[i][1], x2: p[0], y2: p[1], ...opt }));
  const mirror = (points) => points.map(([x, y]) => [386 - x, y]); // 통로를 뺀 놀이 구역(10~376)의 가운데가 193

  const guide = [[44, 505], [44, 590], [112, 634]];
  const slingBody = [[78, 500], [78, 565], [122, 595]];
  const WALLS = [
    ...line(arch), ...line([[10, 210], [10, H + 40]]), ...line([[LANE.right, 210], [LANE.right, LANE.floor]]),
    ...line([[LANE.left, LANE.top], [LANE.left, H + 40]]), ...line([[LANE.left, LANE.floor], [LANE.right, LANE.floor]], { bounce: 0.15 }),
    ...line(guide), ...line(mirror(guide)), ...line(slingBody), ...line(mirror(slingBody)),
  ];
  const SLINGS = [slingBody, mirror(slingBody)].map((p) => ({ x1: p[0][0], y1: p[0][1], x2: p[2][0], y2: p[2][1] }));
  // 통로 위 한쪽 문: 통로에서 나갈 수만 있다
  const GATE = { x1: LANE.left, y1: 90, x2: LANE.left, y2: LANE.top };
  const BUMPERS = [{ x: 128, y: 230, r: 25 }, { x: 258, y: 230, r: 25 }, { x: 193, y: 315, r: 25 }];
  const TARGETS = [345, 385, 425].flatMap((y) => [
    { x1: 17, y1: y - 14, x2: 17, y2: y + 14 }, { x1: 369, y1: y - 14, x2: 369, y2: y + 14 }]);
  const LANES = [{ x: 133, y: 120 }, { x: 193, y: 105 }, { x: 253, y: 120 }]; // 지나가면 켜지는 위쪽 등
  const SCORE = { bumper: 100, sling: 20, target: 500, targets: 5000, lane: 200, lanes: 2000 };

  const flipper = (x, side) => ({ x, y: 640, side, angle: FLIPPER.rest, omega: 0 });
  /** 플리퍼 끝. angle은 수평에서 아래로 잰 각도, side 1이면 오른쪽으로 뻗는다(왼쪽 플리퍼). */
  const tip = (f) => ({ x: f.x + f.side * FLIPPER.len * Math.cos(f.angle), y: f.y + FLIPPER.len * Math.sin(f.angle) });

  function create(rand = Math.random) {
    const g = {
      rand, score: 0, balls: BALLS, mult: 1, over: false, time: 0, saveUntil: 0, saved: false, still: 0,
      flippers: [flipper(118, 1), flipper(268, -1)], keys: { left: false, right: false }, charge: null,
      targets: TARGETS.map(() => false), lanes: LANES.map(() => false), ball: null,
      events: [], // 화면 효과용: { type, x, y, index }
    };
    toPlunger(g);
    return g;
  }

  function toPlunger(g) {
    g.ball = { x: (LANE.left + LANE.right) / 2, y: LANE.floor - R, vx: 0, vy: 0 };
    g.saved = false; g.saveUntil = 0; g.still = 0;
  }
  const inLane = (g) => g.ball.x > LANE.left && g.ball.y > LANE.top;
  const ready = (g) => !g.over && inLane(g) && g.ball.y > LANE.floor - R - 3 && Math.abs(g.ball.vy) < 40;

  /** 발사. power 0~1. 너무 약하면 통로를 못 넘고 되돌아온다. */
  function launch(g, power) {
    if (!ready(g)) return false;
    g.ball.vy = -(850 + 550 * Math.max(0, Math.min(1, power)) + g.rand() * 30);
    if (!g.saved) g.saveUntil = g.time + SAVE_TIME;
    return true;
  }

  function add(g, points, type, x, y, index) {
    g.score += points * g.mult;
    g.events.push({ type, x, y, index, points: points * g.mult });
  }

  /** 선분 위에서 (x, y)와 가장 가까운 점과 그 거리. */
  function nearest(s, x, y) {
    const dx = s.x2 - s.x1, dy = s.y2 - s.y1;
    const t = Math.max(0, Math.min(1, ((x - s.x1) * dx + (y - s.y1) * dy) / (dx * dx + dy * dy)));
    const px = s.x1 + dx * t, py = s.y1 + dy * t;
    return { px, py, d: Math.hypot(x - px, y - py) };
  }

  /**
   * 공이 점 (px, py)에서 reach 안에 들어왔으면 밀어내고 튕긴다. 부딪친 속력을 돌려준다(닿지 않았으면 -1).
   * bounce 반발 정도, kick 최소로 튕겨 나갈 속도, sx·sy는 부딪친 면의 속도(플리퍼).
   */
  function hit(b, px, py, d, reach, bounce, kick = 0, sx = 0, sy = 0) {
    if (d >= reach || d === 0) return -1;
    const nx = (b.x - px) / d, ny = (b.y - py) / d;
    b.x = px + nx * reach; b.y = py + ny * reach;
    const vn = (b.vx - sx) * nx + (b.vy - sy) * ny;
    if (vn >= 0) return 0;
    const out = Math.max(-vn * bounce, kick);
    b.vx += (out - vn) * nx; b.vy += (out - vn) * ny;
    return -vn;
  }
  const hitLine = (b, s, bounce, kick) => { const n = nearest(s, b.x, b.y); return hit(b, n.px, n.py, n.d, R, bounce, kick); };

  function moveFlippers(g) {
    g.flippers.forEach((f, i) => {
      const goal = (i ? g.keys.right : g.keys.left) ? FLIPPER.up : FLIPPER.rest;
      const next = goal < f.angle ? Math.max(goal, f.angle - FLIPPER.speed * DT) : Math.min(goal, f.angle + FLIPPER.speed * DT);
      f.omega = (next - f.angle) / DT;
      f.angle = next;
    });
  }

  function step(g) {
    const b = g.ball;
    g.time += DT;
    moveFlippers(g);
    b.vy += GRAVITY * DT;
    const speed = Math.hypot(b.vx, b.vy);
    if (speed > MAX_SPEED) { b.vx *= MAX_SPEED / speed; b.vy *= MAX_SPEED / speed; }
    const oldX = b.x;
    b.x += b.vx * DT; b.y += b.vy * DT;

    for (const w of WALLS) hitLine(b, w, w.bounce === undefined ? 0.5 : w.bounce);
    // 문: 놀이 구역(왼쪽)에 있던 공만 막는다
    if (oldX < GATE.x1 && b.y < GATE.y2) hitLine(b, GATE, 0.5);
    BUMPERS.forEach((p, i) => {
      if (hit(b, p.x, p.y, Math.hypot(b.x - p.x, b.y - p.y), R + p.r, 0.8, 430) > 0) add(g, SCORE.bumper, "bumper", p.x, p.y, i);
    });
    SLINGS.forEach((s, i) => {
      const n = nearest(s, b.x, b.y);
      const soft = Math.abs(b.vx) + Math.abs(b.vy) < 60; // 살살 닿으면 튕기지 않는다
      if (hit(b, n.px, n.py, n.d, R, 0.6, soft ? 0 : 380) > 0 && !soft) add(g, SCORE.sling, "sling", n.px, n.py, i);
    });
    TARGETS.forEach((t, i) => {
      if (hitLine(b, t, 0.5) > 30 && !g.targets[i]) {
        g.targets[i] = true;
        add(g, SCORE.target, "target", t.x1, (t.y1 + t.y2) / 2, i);
        finishSet(g, g.targets, SCORE.targets, "targets");
      }
    });
    LANES.forEach((l, i) => {
      if (!g.lanes[i] && Math.hypot(b.x - l.x, b.y - l.y) < 20) {
        g.lanes[i] = true;
        add(g, SCORE.lane, "lane", l.x, l.y, i);
        finishSet(g, g.lanes, SCORE.lanes, "lanes");
      }
    });
    for (const f of g.flippers) {
      const end = tip(f), n = nearest({ x1: f.x, y1: f.y, x2: end.x, y2: end.y }, b.x, b.y);
      // 각도가 늘면 끝이 내려간다: 왼쪽 플리퍼는 화면 시계 방향, 오른쪽은 반대
      const w = f.omega * f.side;
      hit(b, n.px, n.py, n.d, R + FLIPPER.r, 0.35, 0, -w * (n.py - f.y), w * (n.px - f.x));
    }
    unstick(g);
    if (b.y > H + 20) drain(g);
  }

  /** 한 묶음을 다 켜면 보너스와 함께 배수가 오른다(최대 5배). */
  function finishSet(g, list, bonus, type) {
    if (!list.every(Boolean)) return;
    add(g, bonus, type, 193, 400, 0);
    list.fill(false);
    g.mult = Math.min(5, g.mult + 1);
  }

  /** 어딘가에 멈춰 선 공을 살짝 튕긴다. 플리퍼로 잡고 있을 때와 발사 대기 중에는 두지 않는다. */
  function unstick(g) {
    const b = g.ball;
    const idle = Math.hypot(b.vx, b.vy) < 25 && !inLane(g) && !g.keys.left && !g.keys.right;
    g.still = idle ? g.still + DT : 0;
    if (g.still > 1.5) { b.vx = (g.rand() - 0.5) * 300; b.vy = -250; g.still = 0; }
  }

  function drain(g) {
    if (g.time < g.saveUntil) {
      toPlunger(g);
      g.saved = true; // 돌려받은 공은 다시 지켜 주지 않는다
      g.events.push({ type: "save", x: 193, y: 600 });
      return;
    }
    g.balls--; g.mult = 1;
    g.events.push({ type: "drain", x: 193, y: 700 });
    if (g.balls <= 0) { g.over = true; return; }
    toPlunger(g);
  }

  /** 실제 시간 sec만큼 진행. 남는 조각 시간은 다음으로 넘긴다. */
  function advance(g, sec) {
    g.rest = (g.rest || 0) + sec;
    while (g.rest >= DT && !g.over) { g.rest -= DT; step(g); }
  }

  const api = { W, H, R, BALLS, LANE, FLIPPER, WALLS, SLINGS, GATE, BUMPERS, TARGETS, LANES, create, launch, ready, advance, step, tip, DT };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.PinballCore = api;
})(typeof window !== "undefined" ? window : globalThis);
