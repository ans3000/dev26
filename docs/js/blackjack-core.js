/*
 * 블랙잭 — 순수 로직(node로 테스트). 딜러(컴퓨터)와 1:1.
 * 규칙: 4덱 슈(남은 카드가 1/4 아래면 새로 섞음), 딜러는 소프트 17에서 멈춤, 블랙잭 3:2,
 * 더블다운(첫 두 장), 스플릿(같은 숫자, 최대 4핸드, A 스플릿은 한 장씩만), 딜러 블랙잭은 바로 확인(피크).
 */
(function (root) {
  "use strict";

  const SUITS = ["S", "H", "D", "C"];
  const SUIT_MARK = { S: "♠", H: "♥", D: "♦", C: "♣" };
  const RANK_NAME = { 1: "A", 11: "J", 12: "Q", 13: "K" };
  const DECKS = 4, MAX_HANDS = 4;

  const cardValue = (c) => (c.rank === 1 ? 1 : Math.min(c.rank, 10));
  const label = (c) => SUIT_MARK[c.suit] + (RANK_NAME[c.rank] || c.rank);

  /** { total, soft }: 에이스 하나를 11로 셀 수 있으면 soft. */
  function score(cards) {
    let total = 0, aces = 0;
    for (const c of cards) { total += cardValue(c); if (c.rank === 1) aces++; }
    const soft = aces > 0 && total + 10 <= 21;
    return { total: soft ? total + 10 : total, soft };
  }
  const isBlackjack = (cards) => cards.length === 2 && score(cards).total === 21;

  function newShoe(shuffle) {
    const cards = [];
    for (let d = 0; d < DECKS; d++) for (const suit of SUITS) for (let rank = 1; rank <= 13; rank++) cards.push({ suit, rank });
    return shuffle(cards);
  }

  function create(chips, shuffle) {
    return { shoe: newShoe(shuffle), chips, hands: [], active: 0, dealer: [], phase: "bet", results: [], reshuffled: false };
  }

  const clone = (s) => ({ ...s, shoe: s.shoe.slice(), dealer: s.dealer.slice(), hands: s.hands.map((h) => ({ ...h, cards: h.cards.slice() })), results: s.results.slice() });

  /** 판 돈 bet으로 새 판을 연다. */
  function deal(s, bet, shuffle) {
    if (s.phase === "play") throw new Error("진행 중");
    if (!(bet > 0) || bet > s.chips) throw new Error("베팅 금액 오류");
    const n = clone(s);
    n.reshuffled = n.shoe.length < (DECKS * 52) / 4;
    if (n.reshuffled) n.shoe = newShoe(shuffle);
    n.chips -= bet;
    const take = () => n.shoe.pop();
    const p = [take()], d = [take()];
    p.push(take()); d.push(take());
    n.hands = [{ cards: p, bet, done: false, doubled: false, split: false }];
    n.active = 0; n.dealer = d; n.results = []; n.phase = "play";
    if (isBlackjack(d) || isBlackjack(p)) return settle(n); // 피크: 블랙잭이 있으면 바로 끝
    return n;
  }

  const current = (s) => s.hands[s.active];

  function canDouble(s) {
    const h = current(s);
    return s.phase === "play" && h.cards.length === 2 && s.chips >= h.bet && !(h.split && h.cards[0].rank === 1);
  }
  function canSplit(s) {
    const h = current(s);
    return s.phase === "play" && h.cards.length === 2 && cardValue(h.cards[0]) === cardValue(h.cards[1]) &&
      s.hands.length < MAX_HANDS && s.chips >= h.bet;
  }

  /** 다음 핸드로 넘어가고, 다 끝났으면 딜러가 둔다. */
  function advance(n) {
    while (n.active < n.hands.length && n.hands[n.active].done) n.active++;
    if (n.active < n.hands.length) {
      const h = n.hands[n.active];
      if (h.cards.length === 1) { h.cards.push(n.shoe.pop()); if (h.split && h.cards[0].rank === 1) h.done = true; } // 스플릿한 핸드의 두 번째 장
      if (score(h.cards).total >= 21) h.done = true;
      if (h.done) { n.active++; return advance(n); }
      return n;
    }
    return dealerPlay(n);
  }

  function hit(s) {
    const n = clone(s), h = current(n);
    h.cards.push(n.shoe.pop());
    if (score(h.cards).total >= 21) h.done = true;
    return advance(n);
  }

  function stand(s) {
    const n = clone(s);
    current(n).done = true;
    return advance(n);
  }

  function double(s) {
    if (!canDouble(s)) throw new Error("더블 불가");
    const n = clone(s), h = current(n);
    n.chips -= h.bet; h.bet *= 2; h.doubled = true;
    h.cards.push(n.shoe.pop());
    h.done = true;
    return advance(n);
  }

  function split(s) {
    if (!canSplit(s)) throw new Error("스플릿 불가");
    const n = clone(s), h = current(n);
    n.chips -= h.bet;
    const second = { cards: [h.cards.pop()], bet: h.bet, done: false, doubled: false, split: true };
    h.split = true;
    n.hands.splice(n.active + 1, 0, second);
    h.cards.push(n.shoe.pop());
    if (h.cards[0].rank === 1) { h.done = true; second.cards.push(n.shoe.pop()); second.done = true; } // A 스플릿: 한 장씩
    else if (score(h.cards).total >= 21) h.done = true;
    return advance(n);
  }

  function dealerPlay(n) {
    const live = n.hands.some((h) => score(h.cards).total <= 21);
    if (live) while (score(n.dealer).total < 17) n.dealer.push(n.shoe.pop());
    return settle(n);
  }

  /** 정산. result: blackjack(3:2) / win / push / lose, delta는 이번 판 손익. */
  function settle(n) {
    const d = score(n.dealer).total, dealerBJ = isBlackjack(n.dealer);
    n.results = n.hands.map((h) => {
      const p = score(h.cards).total, bj = !h.split && isBlackjack(h.cards);
      let outcome;
      if (bj && !dealerBJ) outcome = "blackjack";
      else if (dealerBJ) outcome = bj ? "push" : "lose";
      else if (p > 21) outcome = "lose";
      else if (d > 21 || p > d) outcome = "win";
      else outcome = p === d ? "push" : "lose";
      const back = { blackjack: h.bet * 2.5, win: h.bet * 2, push: h.bet, lose: 0 }[outcome];
      n.chips += back;
      h.done = true;
      return { outcome, delta: back - h.bet };
    });
    n.phase = "done";
    return n;
  }

  /** 기본 전략 조언(딜러 소프트 17 스탠드 기준, 간단판): "hit" | "stand" | "double" | "split". */
  function advice(s) {
    const h = current(s), up = cardValue(s.dealer[0]), upv = up === 1 ? 11 : up;
    const { total, soft } = score(h.cards);
    if (canSplit(s)) {
      const v = cardValue(h.cards[0]);
      if (v === 1 || v === 8) return "split";
      if ((v === 2 || v === 3 || v === 7) && upv <= 7) return "split";
      if (v === 6 && upv <= 6) return "split";
      if (v === 9 && upv <= 9 && upv !== 7) return "split";
    }
    const dbl = canDouble(s);
    if (soft) {
      if (total >= 19) return "stand";
      if (total === 18) return upv <= 6 && dbl && upv >= 3 ? "double" : upv <= 8 ? "stand" : "hit";
      if (dbl && upv >= 5 && upv <= 6) return "double";
      if (dbl && total >= 15 && upv === 4) return "double";
      return "hit";
    }
    if (total >= 17) return "stand";
    if (total >= 13) return upv <= 6 ? "stand" : "hit";
    if (total === 12) return upv >= 4 && upv <= 6 ? "stand" : "hit";
    if (total === 11) return dbl ? "double" : "hit";
    if (total === 10) return dbl && upv <= 9 ? "double" : "hit";
    if (total === 9) return dbl && upv >= 3 && upv <= 6 ? "double" : "hit";
    return "hit";
  }

  const api = { SUIT_MARK, RANK_NAME, DECKS, score, isBlackjack, cardValue, label, create, deal, hit, stand, double, split, canDouble, canSplit, current, advice };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.BlackjackCore = api;
})(typeof window !== "undefined" ? window : globalThis);
