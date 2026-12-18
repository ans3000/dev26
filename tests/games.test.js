// 게임(증강 체스·증강 장기·오셀로·블랙잭) 규칙·컴퓨터 테스트.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const JS = path.join(__dirname, "..", "docs", "js");
const Common = require(path.join(JS, "common.js"));
const Chess = require(path.join(JS, "chess-core.js"));
const Othello = require(path.join(JS, "othello-core.js"));
const Janggi = require(path.join(JS, "janggi-core.js"));
const Blackjack = require(path.join(JS, "blackjack-core.js"));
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
  const m = Chess.bestMove(mateIn1, "normal", () => 0);
  assert.equal(Chess.status(Chess.makeMove(mateIn1, m)).result, "checkmate");
});

test("오셀로: 시작 4수, 뒤집기, 끝까지 두면 64칸 이하로 끝난다", () => {
  const s = Othello.initial();
  assert.deepEqual(Othello.moves(s.board, 1).sort((a, b) => a - b), [19, 26, 37, 44]);
  const next = Othello.play(s, 19);
  assert.deepEqual(Othello.count(next.board), { black: 4, white: 1 });
  let g = Othello.initial(), n = 0;
  while (!g.over) { g = Othello.play(g, Othello.bestMove(g, n % 2 ? "easy" : "normal")); n++; }
  const c = Othello.count(g.board);
  assert.ok(c.black + c.white <= 64 && n <= 60);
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
  const m = Janggi.bestMove({ board: g, turn: "h", ply: 0 }, "normal", () => 0);
  assert.equal(m.to, 5 * 9 + 7);
});

test("블랙잭: 점수 계산(소프트 에이스)과 정산", () => {
  const c = (rank, suit = "S") => ({ rank, suit });
  assert.deepEqual(Blackjack.score([c(1), c(6)]), { total: 17, soft: true });
  assert.deepEqual(Blackjack.score([c(1), c(6), c(10)]), { total: 17, soft: false });
  assert.equal(Blackjack.isBlackjack([c(1), c(13)]), true);
  // 나·딜러·나·딜러 순으로 한 장씩: 나 10·9, 딜러 10·7 → 스탠드하면 19 대 17로 승리
  const s0 = Blackjack.create(100, (l) => l);
  s0.shoe = [c(10), c(10), c(9), c(7)].concat(Array(200).fill(c(2))).reverse();
  let s = Blackjack.deal(s0, 10, (l) => l);
  assert.equal(s.chips, 90);
  s = Blackjack.stand(s);
  assert.equal(s.phase, "done");
  assert.deepEqual(s.results, [{ outcome: "win", delta: 10 }]);
  assert.equal(s.chips, 110);
});

test("블랙잭: 기본 전략으로 많이 치면 칩이 맞게 오가고 하우스 엣지가 작다", () => {
  const shuffle = (list) => Common.shuffle(list);
  let s = Blackjack.create(1e9, shuffle), wagered = 0;
  const start = s.chips;
  for (let i = 0; i < 20000; i++) {
    s = Blackjack.deal(s, 10, shuffle);
    wagered += 10;
    while (s.phase === "play") {
      const a = Blackjack.advice(s);
      if (a === "double" || a === "split") wagered += 10;
      s = Blackjack[a](s);
    }
    assert.ok(s.results.length >= 1);
  }
  const edge = (s.chips - start) / wagered;
  assert.ok(edge > -0.04 && edge < 0.03, `edge ${edge}`);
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
  const j = Janggi.applyAugment(Janggi.initial(), "promote", 6 * 9 + 0); // 졸 → 마
  assert.equal(j.board[6 * 9 + 0], "cH");
  const before = Janggi.initial().board.filter(Boolean).length;
  assert.equal(Janggi.applyAugment(Janggi.initial(), "summon", null).board.filter(Boolean).length, before + 1);
  assert.equal(Aug.offer(Janggi.initial(), Janggi.RULES).length, 3);
});

test("증강: 컴퓨터끼리 증강을 쓰며 끝까지 둘 수 있다", () => {
  for (const G of [Chess, Janggi]) {
    let s = G.initial(), n = 0;
    while (!G.status(s).over && n < 40) {
      const pick = G.aiAugment(s, G.offerAugments(s));
      if (pick) s = pick.state;
      s = G.makeMove(s, G.bestMove(s, "easy"));
      n++;
    }
    assert.ok(n > 0);
  }
});

test("증강 마법: 파이어볼·메테오·썬더볼트·라이트닝", () => {
  const s = Chess.initial();
  // 백 차례에 흑 나이트(b8=1)를 파이어볼로
  const f = Chess.applyAugment(s, "fireball", 1);
  assert.equal(f.board[1], null);
  assert.deepEqual(f.lastAug.removed, [{ sq: 1, piece: "bN" }]);
  assert.ok(!Chess.augmentTargets(s, "fireball").includes(3), "퀸은 파이어볼 대상이 아님");
  assert.ok(!Chess.augmentTargets(s, "fireball").includes(4), "킹은 대상이 아님");
  // 메테오: d7(11) 둘레 3×3 → 흑 말 c8 d8 e8(킹 제외) c7 d7 e7 = 5개
  const m = Chess.applyAugment(s, "meteor", 11);
  assert.equal(m.lastAug.removed.length, 5);
  assert.equal(m.board[4], "bK");
  // 썬더볼트: 붙은 폰으로 번져 최대 3개
  const t = Chess.applyAugment(s, "thunder", 11);
  assert.equal(t.lastAug.removed.length, 3);
  assert.ok(t.lastAug.removed.every((r) => r.piece === "bP"));
  // 라이트닝: 무작위 상대 말 하나(왕 제외)
  const l = Chess.applyAugment(s, "lightning", null, () => 0);
  assert.equal(l.lastAug.removed.length, 1);
  assert.equal(l.lastAug.removed[0].piece[0], "b");
});

test("증강 마법: 빙결된 말은 움직이지도 체크하지도 못하고, 힐로 풀린다", () => {
  // 흑 룩(a8)이 백 킹(a1)을 체크 중 → 백이 룩을 얼리면(같은 수 안에서) 체크가 풀린다
  const g = Chess.fromFEN("r3k3/8/8/8/8/8/8/K7 w - -");
  assert.ok(Chess.inCheck(g));
  const iced = Chess.applyAugment(g, "iceArrow", 0);
  assert.ok(!Chess.inCheck(iced), "얼어 있는 룩은 공격하지 못함");
  const blackTurn = Chess.makeMove(iced, Chess.legalMoves(iced)[0]);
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
  // 퀸을 잃은 백이 소생하면 퀸이 1·2랭크 빈칸에
  const lost = Chess.fromFEN("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq -");
  const at = Chess.augmentTargets(lost, "revive");
  assert.ok(at.length > 0 && at.every((sq) => sq >> 3 >= 6));
  const r = Chess.applyAugment(lost, "revive", 59);
  assert.equal(r.board[59], "wQ");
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
