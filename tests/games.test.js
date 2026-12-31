// 게임(증강 체스·증강 장기·핀볼·테트리스) 규칙·컴퓨터 테스트.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const JS = path.join(__dirname, "..", "docs", "js");
const Chess = require(path.join(JS, "chess-core.js"));
const Janggi = require(path.join(JS, "janggi-core.js"));
const BoardAI = require(path.join(JS, "board-ai.js"));
const Pinball = require(path.join(JS, "pinball-core.js"));
const Tetris = require(path.join(JS, "tetris-core.js"));
const Aug = require(path.join(JS, "augment-core.js"));

const perft = (s, d) => (d ? Chess.legalMoves(s).reduce((n, m) => n + perft(Chess.makeMove(s, m), d - 1), 0) : 1);

test("체스: 수 생성이 표준 perft 값과 같다", () => {
  assert.equal(perft(Chess.initial(), 3), 8902);
  // 캐슬링·앙파상·승진이 섞인 국면(Kiwipete)
  const kiwi = Chess.fromFEN("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq -");
  assert.equal(perft(kiwi, 2), 2039);
  assert.equal(perft(Chess.fromFEN("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - -"), 3), 2812);
});

test("체스: 체크메이트·스테일메이트를 알아보고, 컴퓨터가 메이트 한 수를 찾는다", () => {
  const fool = Chess.fromFEN("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq -");
  assert.deepEqual([Chess.status(fool).result, Chess.status(fool).winner], ["checkmate", "b"]);
  assert.equal(Chess.status(Chess.fromFEN("7k/5Q2/6K1/8/8/8/8/8 b - -")).result, "stalemate");
  const mateIn1 = Chess.fromFEN("6k1/5ppp/8/8/8/8/8/R5K1 w - -");
  const m = Chess.bestMove(mateIn1, 6, () => 0);
  assert.equal(Chess.status(Chess.makeMove(mateIn1, m)).result, "checkmate");
});

test("장기: 시작 배치와 말 움직임(마·상 멱, 포 뛰어넘기, 궁성 대각선)", () => {
  const s = Janggi.initial();
  assert.equal(s.board.filter(Boolean).length, 32);
  const from = (sq) => Janggi.legalMoves(s).filter((m) => m.from === sq).map((m) => m.to).sort((a, b) => a - b);
  // 초 왼쪽 마(9줄 1칸 = 82): 앞(8줄 1칸)이 비어 7줄 0칸(63)·2칸(65)으로 간다
  assert.deepEqual(from(82), [63, 65]);
  // 상(9줄 2칸 = 83): 왼쪽 길은 포(7줄 1칸)에 막히고, 오른쪽 끝(6줄 4칸)은 자기 졸이라 못 간다
  assert.deepEqual(from(83), []);
  // 졸을 비키면 상이 6줄 4칸으로 갈 수 있다
  const open = { ...s, board: s.board.slice() };
  open.board[6 * 9 + 4] = null;
  assert.ok(Janggi.legalMoves(open).some((m) => m.from === 83 && m.to === 6 * 9 + 4));
  // 포는 처음에 넘을 말이 없으면 못 움직인다(앞에 졸이 없는 줄)
  assert.deepEqual(from(7 * 9 + 1), []);
  // 궁은 궁성 안에서 가운데에서 8방향 중 빈 곳으로
  assert.equal(from(8 * 9 + 4).length, 6); // 위·좌·우·아래 + 위 대각선 2칸(아래 대각선은 사 자리)
  // 빈 판에서 궁성 모서리의 차는 대각선으로 반대편 모서리까지 간다
  const b = Array(90).fill(null);
  b[0 * 9 + 3] = "cR"; b[8 * 9 + 4] = "cK"; b[1 * 9 + 3] = "hK";
  const rook = Janggi.legalMoves({ board: b, turn: "c", ply: 0 }).filter((m) => m.from === 3).map((m) => m.to);
  assert.ok(rook.includes(1 * 9 + 4) && rook.includes(2 * 9 + 5));
});

test("장기: 외통이면 끝나고, 컴퓨터는 잡을 수 있는 차를 잡는다", () => {
  const b = Array(90).fill(null);
  b[0 * 9 + 4] = "hK"; b[1 * 9 + 3] = "cR"; b[1 * 9 + 5] = "cR"; b[2 * 9 + 4] = "cR"; b[9 * 9 + 4] = "cK";
  b[0 * 9 + 3] = "cP"; b[0 * 9 + 5] = "cP";
  const st = Janggi.status({ board: b, turn: "h", ply: 10 });
  assert.equal(st.over, true);
  assert.equal(st.winner, "c");
  const g = Array(90).fill(null);
  g[1 * 9 + 4] = "hK"; g[8 * 9 + 4] = "cK"; g[5 * 9 + 0] = "hR"; g[5 * 9 + 7] = "cR";
  const m = Janggi.bestMove({ board: g, turn: "h", ply: 0 }, 6, () => 0);
  assert.equal(m.to, 5 * 9 + 7);
});

test("증강: 능력이 수 생성에 더해지고 말을 따라가며, 철갑은 잡히지 않는다", () => {
  // 체스: 폰에 도약을 주면 나이트처럼 뛴다
  let s = Chess.applyAugment(Chess.initial(), "leap", 52); // e2 폰
  const leaps = Chess.legalMoves(s).filter((m) => m.from === 52).map((m) => Chess.sqName(m.to)).sort();
  assert.deepEqual(leaps, ["c3", "d4", "e3", "e4", "f4", "g3"]);
  s = Chess.makeMove(s, Chess.legalMoves(s).find((m) => m.from === 52 && Chess.sqName(m.to) === "d4"));
  assert.ok(Aug.has(s, 35, "leap") && !s.aug[52]); // 능력이 d4로 옮겨감
  // 철갑 말은 잡을 수 없다
  const g = Chess.fromFEN("4k3/8/8/3p4/4P3/8/8/4K3 w - -");
  const shielded = Object.assign({}, g, { turn: "b" });
  const withShield = Object.assign(Chess.applyAugment(shielded, "shield", 27), { turn: "w" });
  assert.ok(Chess.legalMoves(g).some((m) => m.capture));
  assert.ok(!Chess.legalMoves(withShield).some((m) => m.capture));
});

test("증강: 함정은 상대 말을 없애고, 진급·증원이 판을 바꾼다", () => {
  let s = Chess.initial();
  s = Chess.applyAugment(Object.assign({}, s, { turn: "b" }), "trap", 36); // 흑이 e4에 함정
  s = Object.assign({}, s, { turn: "w" });
  s = Chess.makeMove(s, Chess.legalMoves(s).find((m) => m.from === 52 && m.to === 36)); // e2-e4
  assert.equal(s.board[36], null);
  assert.equal(s.field[36], undefined);
  const j = Janggi.applyAugment(Janggi.initial(), "promote", 6 * 9 + 0); // 졸 강화: 앞 대각선
  assert.equal(j.board[6 * 9 + 0], "cP");
  assert.ok(Janggi.legalMoves(j).some((m) => m.from === 54 && m.to === 46), "강화된 졸은 앞 대각선으로");
  const before = Janggi.initial().board.filter(Boolean).length;
  assert.equal(Janggi.applyAugment(Janggi.initial(), "summon", null).board.filter(Boolean).length, before + 1);
  assert.equal(Aug.offer(Janggi.initial(), Janggi.RULES).length, 3);
});

test("증강: 컴퓨터끼리 증강을 쓰며 끝까지 둘 수 있다", () => {
  for (const G of [Chess, Janggi]) {
    let s = G.initial(), n = 0;
    while (!G.status(s).over && n < 40) {
      const pick = G.aiAugment(s, G.offerAugments(s), 1);
      if (pick) s = pick.state;
      s = G.makeMove(s, G.bestMove(s, 1));
      n++;
    }
    assert.ok(n > 0);
  }
});

test("증강 마법: 파이어볼은 폰만, 밀치기는 한 칸 뒤로", () => {
  const s = Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq -");
  const f = Chess.applyAugment(s, "fireball", 11); // d7 폰
  assert.deepEqual(f.lastAug.removed, [{ sq: 11, piece: "bP" }]);
  assert.ok(!Chess.augmentTargets(s, "fireball").includes(1), "나이트는 파이어볼 대상이 아님");
  // 밀치기: 흑 폰 e5(28) → e6(20)
  const g = Chess.fromFEN("4k3/8/8/4p3/8/8/8/4K3 w - -");
  const p = Chess.applyAugment(g, "push", 28);
  assert.equal(p.board[20], "bP");
  assert.equal(p.board[28], null);
  for (const id of ["meteor", "thunder", "lightning"]) assert.ok(!Aug.IDS.includes(id), id + " 카드는 빠짐");
});

test("증강 강화: 폰·나이트·비숍·룩마다 다른 능력", () => {
  const ups = Object.values(Chess.RULES.upgrade);
  assert.equal(new Set(ups).size, 4);
  const moves = (fen, sq) => {
    const s = Chess.applyAugment(Chess.fromFEN(fen), "promote", sq);
    return Chess.legalMoves(s).filter((m) => m.from === sq).map((m) => Chess.sqName(m.to)).sort();
  };
  // 비숍 d4: 원래 대각선 + 상하좌우 한 칸
  assert.ok(["d5", "d3", "c4", "e4"].every((x) => moves("4k3/8/8/8/3B4/8/8/4K3 w - -", 35).includes(x)));
  // 룩 d4: 대각선 한 칸
  assert.ok(["c5", "e5", "c3", "e3"].every((x) => moves("4k3/8/8/8/3R4/8/8/4K3 w - -", 35).includes(x)));
  // 나이트 d4: 두 칸 직선 뛰기
  assert.ok(["d6", "d2", "b4", "f4"].every((x) => moves("4k3/8/8/8/3N4/8/8/4K3 w - -", 35).includes(x)));
  // 폰 d4: 옆 한 칸 + 앞 잡기
  const pm = moves("4k3/8/8/3p4/3P4/8/8/4K3 w - -", 35);
  assert.deepEqual(pm, ["c4", "d5", "e4"]);
  assert.equal(Chess.augmentTargets(Chess.fromFEN("4k3/8/8/8/3Q4/8/8/4K3 w - -"), "promote").length, 0, "퀸·킹은 강화 불가");
  assert.match(Chess.augmentDesc("promote"), /나이트/);
});

test("증강: 증강으로 상대 왕을 바로 노리게 할 수 없고, 왕이 잡히면 끝난다", () => {
  // 백 룩 a1, 흑 킹 h8: 룩에 망루(대각선 한 칸)를 줘도 킹을 노리지 않지만, 흑 킹 b2 옆이면 안 된다
  const g = Chess.fromFEN("8/8/8/8/8/8/1k6/R3K3 w - -");
  assert.ok(!Chess.augmentTargets(g, "promote").includes(56), "강화하면 바로 킹을 노리게 됨");
  assert.ok(!Chess.augmentTargets(g, "step").includes(56));
  // 킹이 없는 쪽 차례면 진다
  const taken = Chess.fromFEN("8/8/8/8/8/8/8/R3K3 b - -");
  const st = Chess.status(taken);
  assert.ok(st.over && st.result === "kingTaken" && st.winner === "w");
  assert.equal(Chess.legalMoves(taken).length, 0);
  // 킹을 잡는 수가 있으면 컴퓨터는 잡는다
  const eat = Object.assign(Chess.fromFEN("8/8/8/8/8/8/1k6/R3K3 b - -"), { turn: "w", aug: { 56: [{ id: "upRook" }] } });
  const m = Chess.bestMove(eat, 3, () => 0);
  assert.equal(m.to, 49);
  // 장기도 궁이 없으면 끝
  const j = Janggi.initial();
  const jb = j.board.slice(); jb[jb.indexOf("hK")] = null;
  const js = Janggi.status(Object.assign({}, j, { board: jb, turn: "h" }));
  assert.ok(js.over && js.result === "kingTaken" && js.winner === "c");
});

test("증강 마법: 빙결된 말은 움직이지도 체크하지도 못하고, 힐로 풀린다", () => {
  // 흑 룩(a8)이 백 킹(a1)을 체크 중 → 백이 룩을 얼리면(같은 수 안에서) 체크가 풀린다
  const g = Chess.fromFEN("r3k3/8/8/8/8/8/8/K7 w - -");
  assert.ok(Chess.inCheck(g));
  const iced = Chess.applyAugment(g, "iceArrow", 0);
  assert.ok(!Chess.inCheck(iced), "얼어 있는 룩은 공격하지 못함");
  const blackTurn = Chess.makeMove(iced, Chess.legalMoves(iced).find((m) => m.to === 57)); // 킹 b1로 피함
  assert.ok(!Chess.augmentTargets(Chess.makeMove(iced, Chess.legalMoves(iced).find((m) => m.to === 48)), "heal").includes(0), "풀자마자 킹을 노리면 힐 불가");
  assert.ok(!Chess.legalMoves(blackTurn).some((m) => m.from === 0), "흑 차례에도 얼어 있어 못 움직임");
  const healed = Chess.applyAugment(blackTurn, "heal", 0);
  assert.ok(Chess.legalMoves(healed).some((m) => m.from === 0), "힐로 풀림");
});

test("증강: 가시는 잡은 말도 쓰러뜨리고, 소생은 잡힌 가장 강한 말을 되살린다", () => {
  // 흑 폰(d5)에 가시, 백 폰(e4)이 잡으면 백 폰도 사라진다
  let s = Chess.fromFEN("4k3/8/8/3p4/4P3/8/8/4K3 b - -");
  s = Object.assign(Chess.applyAugment(s, "thorns", 27), { turn: "w" });
  s = Chess.makeMove(s, Chess.legalMoves(s).find((m) => m.from === 36 && m.to === 27));
  assert.equal(s.board[27], null);
  // 퀸과 나이트를 잃은 백이 소생하면 퀸이 아니라 나이트가 1·2랭크 빈칸에
  const lost = Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1B1KBNR w KQkq -");
  const at = Chess.augmentTargets(lost, "revive");
  assert.ok(at.length > 0 && at.every((sq) => sq >> 3 >= 6));
  const r = Chess.applyAugment(lost, "revive", 59);
  assert.equal(r.board[59], "wN");
  assert.equal(Chess.augmentTargets(Chess.initial(), "revive").length, 0, "잃은 말이 없으면 소생 불가");
});

test("증강: 카드 등급 비율(일반이 전설보다 훨씬 자주)", () => {
  const count = {};
  let seed = 1;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const s = Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq -");
  for (let i = 0; i < 3000; i++) for (const id of Aug.offer(s, Chess.RULES, rand, 1)) count[Aug.LIST[id].rarity] = (count[Aug.LIST[id].rarity] || 0) + 1;
  assert.ok(count.common > count.rare && count.rare > count.epic && count.epic > 0, JSON.stringify(count));
});

// ---------- 컴퓨터 난이도 ----------
/** 재현 가능한 0~1 난수. */
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test("난이도: 1~10이 있고, 예전 저장값도 알아듣는다", () => {
  assert.deepEqual(Object.keys(BoardAI.LEVELS).map(Number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(["easy", "normal", "hard", "10", 1, null, "?", 11].map(BoardAI.levelOf), [3, 5, 7, 10, 1, 5, 5, 5]);
});

test("난이도: 모든 단계가 규칙에 맞는 수를 두고, 높은 단계는 시간 한도를 지킨다", () => {
  for (const G of [Chess, Janggi]) {
    const s = G.initial(), legal = G.legalMoves(s).map((m) => `${m.from}-${m.to}`);
    for (const level of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const m = G.bestMove(s, level, seeded(level));
      assert.ok(legal.includes(`${m.from}-${m.to}`), `난이도 ${level}`);
    }
    const start = Date.now();
    G.bestMove(s, 9);
    assert.ok(Date.now() - start < BoardAI.LEVELS[9].time + 3000);
  }
});

test("난이도: 높은 단계는 두 수 만에 끝내는 체크메이트를 찾는다", () => {
  let s = Chess.fromFEN("7k/8/8/8/8/8/R7/1R4K1 w - -"); // 룩 두 개로 몰기: 룩이 7랭크, 이어서 8랭크
  s = Chess.makeMove(s, Chess.bestMove(s, 8));
  s = Chess.makeMove(s, Chess.legalMoves(s)[0]);
  s = Chess.makeMove(s, Chess.bestMove(s, 8));
  assert.equal(Chess.status(s).result, "checkmate");
});

// 두 단계씩 떨어진 난이도끼리 붙여 높은 쪽이 앞서는지 본다
for (const [name, G, low, high] of [["체스", Chess, 1, 3], ["체스", Chess, 3, 5], ["장기", Janggi, 1, 3], ["장기", Janggi, 3, 5]]) {
  test(`난이도: ${name} ${high}단계가 ${low}단계를 이긴다`, () => {
    const rand = seeded(high * 100 + low);
    const lead = (s, side) => (G === Janggi ? G.score(s.board)[side] - G.score(s.board)[G.other(side)] : (s.turn === side ? 1 : -1) * G.evaluate(s));
    let wins = 0;
    for (let game = 0; game < 6; game++) {
      let s = G.initial();
      const strong = game % 2 ? s.turn : G.other(s.turn);
      for (let n = 0; n < 70 && !G.status(s).over; n++) s = G.makeMove(s, G.bestMove(s, s.turn === strong ? high : low, rand));
      const st = G.status(s);
      if (st.over ? st.winner === strong : lead(s, strong) > 0) wins++;
    }
    assert.ok(wins >= 4, `6판 중 ${wins}승`);
  });
}

// ---------- 핀볼 ----------
test("핀볼: 약하면 되돌아오고, 세게 쏘면 놀이 구역으로 나가 통로로 돌아오지 않는다", () => {
  const weak = Pinball.create(() => 0);
  Pinball.launch(weak, 0);
  Pinball.advance(weak, 6);
  assert.ok(Pinball.ready(weak), "발사대로 되돌아옴");
  assert.equal(weak.balls, Pinball.BALLS);
  const g = Pinball.create(() => 0.5);
  assert.ok(Pinball.launch(g, 1));
  assert.ok(!Pinball.launch(g, 1), "날아가는 공은 다시 쏠 수 없다");
  Pinball.advance(g, 1);
  assert.ok(g.ball.x < Pinball.LANE.left);
});

test("핀볼: 플리퍼가 공을 위로 쳐 올린다", () => {
  for (const [key, x] of [["left", 158], ["right", 228]]) {
    const g = Pinball.create(() => 0.5);
    Object.assign(g.ball, { x, y: 640, vx: 0, vy: 0 });
    g.keys[key] = true;
    let top = 720;
    for (let i = 0; i < 600; i++) { Pinball.step(g); top = Math.min(top, g.ball.y); }
    assert.ok(top < 450, `${key}: 최고 높이 ${top}`);
  }
});

test("핀볼: 아무렇게나 쳐도 공이 판을 벗어나지 않고 게임이 끝난다", () => {
  for (let seed = 1; seed <= 8; seed++) {
    const rand = seeded(seed * 77), g = Pinball.create(rand);
    let held = 0;
    while (!g.over && g.time < 900) {
      if (Pinball.ready(g)) Pinball.launch(g, rand());
      const b = g.ball;
      if (held <= 0 && b.y > 600 && b.y < 655 && b.vy > 0 && rand() < 0.02) held = 0.15;
      held -= Pinball.DT;
      g.keys.left = held > 0 && b.x < 193; g.keys.right = held > 0 && b.x >= 193;
      Pinball.step(g);
      assert.ok(b.x > 0 && b.x < Pinball.W && b.y > 0, `벗어남 ${b.x}, ${b.y}`);
    }
    assert.ok(g.over && g.score > 0 && g.balls === 0);
  }
});

// ---------- 테트리스 ----------
/** 조각 종류를 정해 둔 게임. */
function tetrisWith(kind) {
  const g = Tetris.create(1, (n) => n - 1);
  g.piece = { kind, rot: 0, r: 0, c: kind === "O" ? 4 : 3 };
  return g;
}

test("테트리스: 조각은 7개마다 종류별로 한 번씩 나온다", () => {
  const rand = seeded(9), g = Tetris.create(1, (n) => Math.floor(rand() * n));
  const seen = [g.piece.kind, ...g.queue].slice(0, 7);
  assert.deepEqual(seen.sort(), [...Tetris.KINDS].sort());
});

test("테트리스: 네 줄을 지우면 800점, 이어서 또 지우면 1.5배와 연속 보너스", () => {
  const g = tetrisWith("I");
  const fill = () => { for (let r = Tetris.H - 4; r < Tetris.H; r++) g.board[r] = Array(10).fill("J").map((k, c) => (c === 9 ? null : k)); };
  const dropRight = () => {
    g.piece = { kind: "I", rot: 0, r: 0, c: 3 };
    Tetris.rotate(g, 1);
    while (Tetris.move(g, 1));
    const cells = (Tetris.ghostRow(g) - g.piece.r) * 2, before = g.score;
    Tetris.hardDrop(g);
    return g.score - before - cells;
  };
  fill();
  assert.equal(dropRight(), 800);
  assert.equal(g.lines, 4);
  assert.ok(g.board.every((row) => row.every((x) => !x)), "판이 비었다");
  fill();
  assert.equal(dropRight(), 1250);
});

test("테트리스: 벽에 붙어도 회전하고, 홀드는 조각마다 한 번", () => {
  const g = tetrisWith("T");
  Tetris.rotate(g, 1);
  while (Tetris.move(g, -1));
  assert.ok(Tetris.rotate(g, 1), "벽차기");
  assert.ok(Tetris.cells(g.piece).every(([, c]) => c >= 0));
  assert.ok(Tetris.hold(g));
  assert.equal(g.hold, "T");
  assert.ok(!Tetris.hold(g));
  Tetris.hardDrop(g);
  assert.ok(Tetris.hold(g));
  assert.equal(g.piece.kind, "T");
});

test("테트리스: 바닥에 닿으면 0.5초 뒤 굳고, 계속 쌓으면 끝난다", () => {
  const g = tetrisWith("O");
  while (Tetris.softDrop(g));
  Tetris.tick(g, Tetris.LOCK_MS - 1);
  assert.equal(g.last, null);
  Tetris.tick(g, 1);
  assert.ok(g.last);
  for (let i = 0; i < 100 && !g.over; i++) Tetris.hardDrop(g);
  assert.ok(g.over);
  assert.ok(Tetris.fallMs(10) < Tetris.fallMs(1));
});
