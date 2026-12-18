/*
 * 핀볼 맵 모음. 맵은 '장치 목록'일 뿐이고, 움직임·충돌은 draw-pinball.js가 맡는다.
 * 장치 종류
 *   walls    고정 벽(선분)            pegs     못·범퍼(원)
 *   spinners 회전 막대(arms=2면 십자)  sliders  좌우로 왕복하는 막대
 *   gates    주기적으로 열리는 문      warps    빨려 들어가면 다른 곳으로 순간이동(구슬당 최대 2번)
 *   boosters 지나가면 밀어 주는 가속판
 */
(function (root) {
  "use strict";
  const W = 700;
  const rand = () => root.Common.randomFloat();

  // ---------- 맵 만들기 도구 ----------
  function createMap(height) {
    const finishY = height - 120;
    const m = { height, finishY, walls: [], pegs: [], spinners: [], sliders: [], gates: [], warps: [], boosters: [] };
    wall(m, 20, 0, 20, height); wall(m, W - 20, 0, W - 20, height); wall(m, 20, 0, W - 20, 0);
    // 결승선 바로 위 깔때기: 마지막 순간에 자리싸움이 일어나게 입구를 좁힌다
    wall(m, 20, finishY - 160, W / 2 - 60, finishY - 20); wall(m, W - 20, finishY - 160, W / 2 + 60, finishY - 20);
    wall(m, 20, height, W - 20, height);
    return m;
  }
  const wall = (m, x1, y1, x2, y2, t = 4, e = 0.45) => m.walls.push({ x1, y1, x2, y2, t, e });
  const peg = (m, x, y, r = 6, e = 0.55) => m.pegs.push({ x, y, r, e });
  const bumper = (m, x, y, r = 22) => m.pegs.push({ x, y, r, e: 1.05, bumper: true, flash: 0 });
  const spinner = (m, x, y, len, w, arms = 1) => m.spinners.push({ x, y, len, a: rand() * Math.PI, w, arms });
  const slider = (m, x, y, len, amp, speed) => m.sliders.push({ x, y, len, amp, speed, phase: rand() * Math.PI * 2, cx: x, vx: 0 });
  /** period초마다 open초 동안 열리는 문. */
  const gate = (m, x1, y1, x2, y2, period, open) => m.gates.push({ x1, y1, x2, y2, period, open, phase: rand() * period });
  const warp = (m, x, y, r, tx, ty) => m.warps.push({ x, y, r, tx, ty });
  const booster = (m, x, y, r, vx, vy) => m.boosters.push({ x, y, r, vx, vy });

  function pegField(m, top, bottom, gapX = 62, gapY = 52, r = 6) {
    let row = 0;
    for (let y = top; y < bottom; y += gapY, row++) {
      for (let x = 50 + (row % 2) * (gapX / 2); x < W - 40; x += gapX) peg(m, x, y, r);
    }
  }

  /** 양옆에서 가운데로 모이는 깔때기. 목 너비는 구슬 3개쯤(60px). */
  function funnel(m, top, depth, neck = 30) {
    wall(m, 20, top, W / 2 - neck, top + depth);
    wall(m, W - 20, top, W / 2 + neck, top + depth);
  }

  // ---------- 기존 맵 3개 ----------
  const MAPS = {
    classic: {
      label: "클래식 핀볼",
      build() {
        const m = createMap(3300);
        pegField(m, 300, 860);
        for (let i = 0; i < 5; i++) {
          const y = 960 + i * 120;
          if (i % 2 === 0) { wall(m, 20, y, W - 170, y + 60); spinner(m, W - 95, y + 70, 60, 3.2); }
          else { wall(m, W - 20, y, 170, y + 60); spinner(m, 95, y + 70, 60, -3.2); }
        }
        [[180, 1640], [350, 1700], [520, 1640], [260, 1820], [440, 1820], [350, 1960], [150, 1980], [550, 1980]].forEach(([x, y]) => bumper(m, x, y));
        spinner(m, 200, 2120, 80, 2.4); spinner(m, 500, 2120, 80, -2.4);
        funnel(m, 2230, 150, 40);
        spinner(m, W / 2, 2420, 50, 4.5);
        pegField(m, 2500, 2960, 58, 48);
        return m;
      },
    },
    maze: {
      label: "지그재그 미로",
      build() {
        const m = createMap(3900);
        pegField(m, 300, 700, 56, 46);
        // 선반을 번갈아 놓고, 반대편 좁은 틈마다 빠른 회전 막대를 둔다
        for (let i = 0; i < 7; i++) {
          const y = 800 + i * 160;
          const left = i % 2 === 0;
          wall(m, left ? 20 : W - 20, y, left ? W - 150 : 150, y + 100);
          spinner(m, left ? W - 82 : 82, y + 85, 30, left ? 6 : -6);
          peg(m, left ? 230 : W - 230, y - 40, 7);
          peg(m, left ? 420 : W - 420, y - 30, 7);
        }
        pegField(m, 1980, 2340, 60, 50, 7);
        // 다섯 갈래 통로: 통로마다 다른 함정
        const lanes = [20, 152, 284, 416, 548, 680];
        for (let i = 1; i < lanes.length - 1; i++) wall(m, lanes[i], 2420, lanes[i], 2860);
        const mid = (i) => (lanes[i] + lanes[i + 1]) / 2;
        gate(m, lanes[0] + 6, 2600, lanes[1] - 6, 2600, 3, 1.1);
        spinner(m, mid(1), 2620, 50, 5);
        bumper(m, mid(2), 2600, 26);
        booster(m, mid(3), 2560, 30, 0, 900);
        for (let k = 0; k < 4; k++) peg(m, mid(4) + (k % 2 ? 22 : -22), 2520 + k * 70, 8);
        pegField(m, 2950, 3400, 54, 46);
        spinner(m, W / 2, 3470, 70, 3, 2);
        return m;
      },
    },
    blackhole: {
      label: "블랙홀 워프",
      build() {
        const m = createMap(3700);
        pegField(m, 300, 900);
        // 1차 블랙홀: 앞서가던 구슬도 빨려 들어가면 위로 되돌아간다
        warp(m, 200, 1200, 26, 350, 320); warp(m, 500, 1200, 26, 350, 320);
        [[200, 1130], [500, 1130], [350, 1260]].forEach(([x, y]) => bumper(m, x, y, 20));
        spinner(m, 120, 1380, 70, 3); spinner(m, 580, 1380, 70, -3);
        pegField(m, 1480, 2100, 64, 54);
        // 2차 블랙홀: 중간쯤으로 되돌린다
        warp(m, 140, 2300, 24, 350, 1500); warp(m, 350, 2350, 24, 350, 1500); warp(m, 560, 2300, 24, 350, 1500);
        spinner(m, 245, 2460, 60, 4, 2); spinner(m, 455, 2460, 60, -4, 2);
        funnel(m, 2560, 160, 45);
        pegField(m, 2780, 3200, 58, 48);
        // 결승 직전 마지막 블랙홀
        warp(m, W / 2, 3300, 22, 350, 2600);
        return m;
      },
    },
    piston: {
      label: "피스톤 공장",
      build() {
        const m = createMap(3800);
        pegField(m, 300, 560);
        // 줄마다 막대 두 개가 서로 다른 속도로 좌우로 움직여 틈이 계속 바뀐다
        for (let i = 0; i < 14; i++) {
          const y = 680 + i * 190;
          slider(m, 190, y, 110, 120, 1.2 + (i % 3) * 0.5);
          slider(m, 510, y + 40, 110, 120, -(1.0 + (i % 4) * 0.4));
          peg(m, 60, y + 100, 8); peg(m, W - 60, y + 100, 8);
          if (i % 3 === 2) bumper(m, W / 2, y + 110, 18);
        }
        pegField(m, 3360, 3520, 58, 46);
        return m;
      },
    },
    casino: {
      label: "범퍼 카지노",
      build() {
        const m = createMap(3600);
        // 촘촘한 범퍼 숲: 튕길 때마다 순위가 뒤집힌다
        for (let row = 0; row < 9; row++) {
          for (let x = 80 + (row % 2) * 60; x < W - 50; x += 120) bumper(m, x, 380 + row * 100, 18);
        }
        booster(m, 120, 1350, 34, 400, -500); booster(m, 580, 1350, 34, -400, -500);
        spinner(m, W / 2, 1450, 120, 2.5, 2);
        pegField(m, 1620, 2000, 56, 46);
        slider(m, W / 2, 2120, 160, 180, 1.4);
        for (let row = 0; row < 5; row++) {
          for (let x = 110 + (row % 2) * 80; x < W - 60; x += 160) bumper(m, x, 2260 + row * 110, 22);
        }
        spinner(m, 180, 2900, 70, 4); spinner(m, 520, 2900, 70, -4);
        pegField(m, 3000, 3300, 60, 48);
        return m;
      },
    },
    bottleneck: {
      label: "병목 깔때기",
      build() {
        const m = createMap(4000);
        // 깔때기 6단: 목마다 십자 회전 막대가 구슬을 한 줄로 세운다
        for (let i = 0; i < 6; i++) {
          const top = 300 + i * 560;
          funnel(m, top, 220, 32);
          spinner(m, W / 2, top + 270, 40, (i % 2 ? -1 : 1) * (3 + i * 0.4), 2);
          pegField(m, top + 340, top + 520, 64, 56, 7);
          if (i % 2) { bumper(m, 140, top + 420, 20); bumper(m, W - 140, top + 420, 20); }
        }
        return m;
      },
    },
    fork: {
      label: "운명의 갈림길",
      build() {
        const m = createMap(3900);
        pegField(m, 300, 520);
        // 가운데 벽으로 두 길을 나눈다. 왼쪽은 길지만 안전, 오른쪽은 빠르지만 블랙홀 위험
        wall(m, W / 2, 600, W / 2, 2900);
        peg(m, W / 2, 585, 10);
        for (let i = 0; i < 12; i++) {
          const y = 680 + i * 180;
          const fromWall = i % 2 === 0;
          wall(m, fromWall ? 20 : W / 2, y, fromWall ? W / 2 - 70 : 90, y + 50);
        }
        for (let i = 0; i < 6; i++) {
          const y = 700 + i * 360;
          booster(m, W / 2 + 90 + (i % 2) * 170, y, 28, 0, 700);
          peg(m, W / 2 + 60 + (i % 2 ? 0 : 200), y + 120, 9);
          if (i % 2) warp(m, W / 2 + 170, y + 220, 24, W / 2 + 170, 640);
          spinner(m, W / 2 + 175, y + 300, 60, 4);
        }
        funnel(m, 2960, 160, 50);
        spinner(m, W / 2, 3170, 60, 5, 2);
        pegField(m, 3240, 3560, 58, 48);
        return m;
      },
    },
    finalgate: {
      label: "최후의 관문",
      build() {
        const m = createMap(3900);
        pegField(m, 300, 800);
        for (let i = 0; i < 4; i++) slider(m, W / 2, 900 + i * 160, 140, 190, 1 + i * 0.35);
        [[150, 1600], [350, 1560], [550, 1600], [250, 1720], [450, 1720]].forEach(([x, y]) => bumper(m, x, y));
        spinner(m, 180, 1880, 80, 3, 2); spinner(m, 520, 1880, 80, -3, 2);
        pegField(m, 2000, 2500, 60, 50);
        // 관문: 전원이 문 앞에 모였다가 열리는 순간 한꺼번에 쏟아진다
        funnel(m, 2600, 200, 120);
        gate(m, W / 2 - 120, 2800, W / 2 + 120, 2800, 5, 1.2);
        spinner(m, W / 2, 2900, 90, 6);
        warp(m, 120, 3150, 22, 350, 2500); warp(m, 580, 3150, 22, 350, 2500);
        pegField(m, 3000, 3560, 56, 48);
        return m;
      },
    },
  };

  // ---------- 3배 길이 + 매번 다른 장애물 ----------
  const BORDER_WALLS = 6; // createMap이 깔아 두는 테두리·결승 깔때기 벽 수
  const BAND = 600;       // 코스 사이에 끼우는 무작위 장애물 구간 높이
  const REPEAT = 3;
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const between = (a, b) => a + rand() * (b - a);

  /** 맵에서 장치가 차지하는 가장 아래 y. */
  function deepest(m) {
    let y = 0;
    for (const w of m.walls.slice(BORDER_WALLS)) y = Math.max(y, w.y1, w.y2);
    for (const p of m.pegs) y = Math.max(y, p.y + p.r);
    for (const s of m.spinners) y = Math.max(y, s.y + s.len);
    for (const s of m.sliders) y = Math.max(y, s.y);
    for (const g of m.gates) y = Math.max(y, g.y1, g.y2);
    for (const k of m.warps.concat(m.boosters)) y = Math.max(y, k.y + k.r);
    return y;
  }

  /** src의 장치(테두리 제외)를 dy만큼 내려서 m에 더한다. 블랙홀 도착점도 같은 코스 안으로 옮긴다. */
  function copyInto(m, src, dy) {
    const down = (o, ...keys) => { const c = { ...o }; for (const k of keys) c[k] += dy; return c; };
    for (const w of src.walls.slice(BORDER_WALLS)) m.walls.push(down(w, "y1", "y2"));
    for (const p of src.pegs) m.pegs.push(down(p, "y"));
    for (const s of src.spinners) m.spinners.push(down(s, "y"));
    for (const s of src.sliders) m.sliders.push(down(s, "y"));
    for (const g of src.gates) m.gates.push(down(g, "y1", "y2"));
    for (const k of src.warps) m.warps.push(down(k, "y", "ty"));
    for (const k of src.boosters) m.boosters.push(down(k, "y"));
  }

  /** 무작위 장애물 한 덩어리: top부터 h 높이 안에 놓는다. */
  const SECTIONS = [
    function pegs(m, top, h) { pegField(m, top, top + h, between(54, 70), between(44, 56), between(6, 8)); },
    function bumpers(m, top, h) {
      const spots = [];
      for (let tries = 0; spots.length < 5 && tries < 60; tries++) {
        const x = between(90, W - 90), y = between(top + 25, top + h - 25);
        if (spots.every(([a, b]) => Math.hypot(a - x, b - y) > 95)) spots.push([x, y]);
      }
      spots.forEach(([x, y]) => bumper(m, x, y, between(16, 24)));
    },
    function spinners(m, top, h) {
      const n = 2 + Math.floor(rand() * 2), gap = (W - 40) / n;
      for (let i = 0; i < n; i++) spinner(m, 20 + gap * (i + 0.5), top + h / 2, Math.min(gap / 2 - 14, between(45, 80)), (rand() < 0.5 ? -1 : 1) * between(2.2, 5), rand() < 0.4 ? 2 : 1);
    },
    function sliders(m, top, h) {
      slider(m, between(200, 260), top + h * 0.3, between(90, 130), between(110, 160), between(1, 2));
      slider(m, between(440, 500), top + h * 0.75, between(90, 130), between(110, 160), -between(1, 2));
    },
    function funnelSpin(m, top, h) {
      const depth = Math.min(150, h - 70);
      funnel(m, top, depth, between(34, 50));
      spinner(m, W / 2, top + depth + 45, 42, (rand() < 0.5 ? -1 : 1) * between(3, 5), 2);
    },
    function boostLane(m, top, h) {
      for (let k = 0; k < 6; k++) peg(m, between(70, W - 70), between(top + 15, top + h - 15), 8);
      const left = rand() < 0.5;
      booster(m, left ? 140 : W - 140, top + h / 2, 32, left ? 650 : -650, 250);
      bumper(m, W / 2, top + h * 0.35, 20);
    },
  ];

  function randomBand(m, top) {
    const half = BAND / 2;
    let prev = null;
    for (let i = 0; i < 2; i++) { // 서로 다른 덩어리 두 개
      let kind;
      do kind = pick(SECTIONS); while (kind === prev);
      prev = kind;
      kind(m, top + i * half + 40, half - 80);
    }
  }

  /** 원래 맵 코스를 REPEAT번 이어 붙이고, 사이사이에 무작위 장애물 구간을 끼운다(돌릴 때마다 다시 만든다). */
  function extended(base) {
    const first = base();
    const top = 260, bottom = deepest(first) + 40;
    const len = bottom - top, tail = first.height - bottom;
    const m = createMap(top + REPEAT * len + (REPEAT - 1) * BAND + tail);
    for (let k = 0; k < REPEAT; k++) {
      const offset = k * (len + BAND);
      copyInto(m, k === 0 ? first : base(), offset); // 복사본마다 회전 막대 각도 등은 새로 무작위
      if (k < REPEAT - 1) randomBand(m, bottom + offset);
    }
    return m;
  }

  for (const def of Object.values(MAPS)) {
    const base = def.build;
    def.buildBase = base;
    def.build = () => extended(base);
  }

  root.PinballMaps = { W, MAPS };
})(typeof window !== "undefined" ? window : globalThis);
