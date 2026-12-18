/* 타일 러미 화면. 로직은 rummy-core.js. 사람은 0번, 컴퓨터는 1~3번. */
(function () {
  "use strict";
  const { $, el, store } = Common;
  const R = RummyCore;
  const NAMES = ["나", "컴퓨터 1", "컴퓨터 2", "컴퓨터 3"];
  const saved = store.get("rummy", {}) || {};
  const cfg = { level: saved.level || "normal", meld: saved.meld ?? 30, speed: saved.speed || 900 };
  const saveCfg = () => store.set("rummy", cfg);

  let g, start, work, sel = new Set(), fresh = new Set(), log = [], busy = false, sortBy = "color";

  function newGame() {
    g = R.newGame(Math.random, 4, Number(cfg.meld));
    log = ["새 게임을 시작했습니다. 내 차례입니다."];
    fresh = new Set();
    beginTurn();
  }

  function beginTurn() {
    start = g;
    work = { table: g.table.map((s) => s.slice()), rack: g.racks[0].slice() };
    sel = new Set();
    sortRack();
    render();
  }

  const myTurn = () => !g.over && g.turn === 0 && !busy;
  const playedNow = () => start.racks[0].filter((id) => !work.rack.includes(id));

  function sortRack() {
    const T = R.T;
    const k = sortBy === "num" ? (t) => (t.j ? 999 : t.n * 10 + t.c) : (t) => (t.j ? 999 : t.c * 100 + t.n);
    work.rack.sort((a, b) => k(T(a)) - k(T(b)) || a - b);
  }

  // ----------------------------------------------------------- 조작
  function clickTile(id, where) {
    if (!myTurn()) return;
    if (where === "table" && !start.melded[0] && !start.racks[0].includes(id)) {
      Common.toast("첫 등록 전에는 바닥 세트를 건드릴 수 없습니다.");
      return;
    }
    sel.has(id) ? sel.delete(id) : sel.add(id);
    render();
  }

  function take(ids) {
    work.rack = work.rack.filter((id) => !ids.includes(id));
    work.table = work.table.map((s) => s.filter((id) => !ids.includes(id)));
  }
  function tidy() {
    work.table = work.table.filter((s) => s.length).map((s) => (R.setInfo(s).ok ? R.setInfo(s).order : s));
  }

  function moveTo(index) {
    if (!myTurn() || !sel.size) return;
    const ids = [...sel];
    const target = index < 0 ? null : work.table[index];
    take(ids);
    if (target) target.push(...ids.filter((id) => !target.includes(id)));
    else work.table.push(ids);
    sel = new Set();
    tidy(); render();
  }

  function backToRack() {
    if (!myTurn()) return;
    const mine = [...sel].filter((id) => start.racks[0].includes(id) && !work.rack.includes(id));
    if (!mine.length) { Common.toast("이번 턴에 낸 내 타일만 패로 되돌릴 수 있습니다."); return; }
    take(mine);
    work.rack.push(...mine);
    sel = new Set(); tidy(); sortRack(); render();
  }

  function resetTurn() { if (myTurn()) beginTurn(); }

  function done() {
    if (!myTurn()) return;
    if (!playedNow().length) {
      g = R.drawPass(start, 0);
      const got = g.racks[0].find((id) => !start.racks[0].includes(id));
      fresh = new Set(got != null ? [got] : []);
      addLog(got != null ? `나: 1장 뽑았습니다(${label(got)}).` : "나: 넘겼습니다(더미 없음).");
      afterHuman();
      return;
    }
    const c = R.checkTurn(start, 0, work.table, work.rack);
    if (!c.ok) { Common.toast(c.msg); return; }
    g = R.commit(start, 0, work.table, work.rack);
    fresh = new Set();
    addLog(`나: ${c.played.length}장 냈습니다${c.meldValue ? ` (첫 등록 ${c.meldValue}점)` : ""}.`);
    afterHuman();
  }

  function afterHuman() {
    work = { table: g.table.map((s) => s.slice()), rack: g.racks[0].slice() };
    sel = new Set();
    sortRack(); render();
    runAI();
  }

  function runAI() {
    if (g.over) { endGame(); return; }
    if (g.turn === 0) { beginTurn(); return; }
    busy = true; render();
    setTimeout(() => {
      const p = g.turn;
      const a = R.aiPlay(g, p, cfg.level === "easy" ? "easy" : cfg.level);
      if (a.played.length && R.checkTurn(g, p, a.table, a.rack).ok) {
        const wasMelded = g.melded[p];
        const rearranged = a.table.length < g.table.length + 1 && g.table.some((s) => !a.table.some((t) => R.sig(t) === R.sig(s)));
        g = R.commit(g, p, a.table, a.rack);
        fresh = new Set(a.played);
        addLog(`${NAMES[p]}: ${a.played.length}장 냈습니다${!wasMelded ? " (첫 등록)" : rearranged ? " (바닥 재배치)" : ""}. 남은 패 ${g.racks[p].length}장`);
      } else {
        const hadPool = g.pool.length > 0;
        g = R.drawPass(g, p);
        addLog(`${NAMES[p]}: ${hadPool ? "1장 뽑았습니다" : "넘겼습니다"}. 남은 패 ${g.racks[p].length}장`);
      }
      busy = false;
      work = { table: g.table.map((s) => s.slice()), rack: g.racks[0].slice() };
      sortRack(); render();
      runAI();
    }, Number(cfg.speed));
  }

  function endGame() {
    const o = g.over;
    const lines = o.order.map((p, i) => `${i + 1}등 ${NAMES[p]} · 남은 ${o.penalties[p]}점 · 점수 ${o.scores[p] > 0 ? "+" : ""}${o.scores[p]}`);
    addLog(o.winner === 0 ? "🎉 내가 이겼습니다!" : `${NAMES[o.winner]} 승리.`);
    const st = store.get("rummy-stats", { play: 0, win: 0 }) || { play: 0, win: 0 };
    st.play++; if (o.winner === 0) st.win++;
    store.set("rummy-stats", st);
    work = { table: g.table.map((s) => s.slice()), rack: g.racks[0].slice() };
    render();
    $("#table").append(el("div", { class: "rm-result" },
      el("b", {}, o.winner === 0 ? "🎉 승리!" : `${NAMES[o.winner]} 승리`),
      el("small", {}, o.emptied ? "패를 모두 냈습니다." : "더미가 떨어져 남은 점수로 순위를 정했습니다."),
      el("ol", {}, ...lines.map((l) => el("li", {}, l))),
      el("small", {}, `전적 ${st.win}승 / ${st.play}판`),
      el("button", { class: "btn primary", type: "button", onclick: newGame }, "새 게임")));
  }

  // ----------------------------------------------------------- 그리기
  const label = (id) => { const t = R.T(id); return t.j ? "조커" : `${R.COLORS[t.c]} ${t.n}`; };
  function tile(id, where) {
    const t = R.T(id);
    const cls = ["rm-tile", t.j ? "joker" : "c" + t.c];
    if (sel.has(id)) cls.push("sel");
    if (fresh.has(id)) cls.push("fresh");
    if (where === "table" && g.turn === 0 && start.racks[0].includes(id)) cls.push("mine");
    return el("span", { class: cls.join(" "), title: label(id), onclick: (e) => { e.stopPropagation(); clickTile(id, where); } }, t.j ? "★" : String(t.n));
  }
  function addLog(s) { log.unshift(s); log = log.slice(0, 6); }

  function render() {
    $("#opps").replaceChildren(...[1, 2, 3].map((p) => el("div", { class: "rm-opp" + (g.turn === p && !g.over ? " active" : "") },
      el("b", {}, NAMES[p]),
      el("span", { class: "rm-backs" }, ...Array.from({ length: Math.min(g.racks[p].length, 20) }, () => el("i"))),
      el("small", {}, `${g.racks[p].length}장 · ${g.melded[p] ? "등록 ✓" : "등록 전"}`))));

    const tableEl = $("#table");
    tableEl.replaceChildren(...work.table.map((s, i) => el("div", {
      class: "rm-set" + (R.setInfo(s).ok ? "" : " bad") + (sel.size && myTurn() ? " target" : ""),
      onclick: () => moveTo(i),
    }, ...s.map((id) => tile(id, "table")))));
    if (myTurn()) tableEl.append(el("button", { class: "rm-set rm-new" + (sel.size ? " target" : ""), type: "button", onclick: () => moveTo(-1) }, "＋ 새 세트"));
    if (!work.table.length && !myTurn()) tableEl.append(el("p", { class: "muted" }, "바닥이 비어 있습니다."));

    $("#rack").replaceChildren(...work.rack.map((id) => tile(id, "rack")));
    $("#rack").classList.toggle("target", myTurn() && sel.size > 0 && [...sel].some((id) => !work.rack.includes(id) && start.racks[0].includes(id)));

    const played = myTurn() ? playedNow() : [];
    $("#doneBtn").textContent = played.length ? `내기 완료 (${played.length}장)` : "뽑고 넘기기";
    for (const b of ["#doneBtn", "#resetBtn", "#backBtn"]) $(b).disabled = !myTurn();
    let status;
    if (g.over) status = g.over.winner === 0 ? "승리!" : `${NAMES[g.over.winner]} 승리`;
    else if (g.turn !== 0) status = `${NAMES[g.turn]} 차례…`;
    else if (!start.melded[0]) {
      const v = work.table.filter((s) => !start.table.some((t) => R.sig(t) === R.sig(s)) && R.setInfo(s).ok).reduce((a, s) => a + R.setInfo(s).value, 0);
      status = `내 차례 · 첫 등록 ${v} / ${start.meldMin}점`;
    } else status = "내 차례";
    $("#status").textContent = status;
    $("#status").className = "game-status" + (g.over ? (g.over.winner === 0 ? " win" : " lose") : "");
    $("#info").textContent = `더미 ${g.pool.length}장 · 내 패 ${work.rack.length}장 · ${log[0] || ""}`;
    $("#info").title = log.join("\n");
    $("#level").value = cfg.level; $("#meld").value = String(cfg.meld); $("#speed").value = String(cfg.speed);
  }

  $("#doneBtn").onclick = done;
  $("#resetBtn").onclick = resetTurn;
  $("#backBtn").onclick = backToRack;
  $("#rack").onclick = (e) => { if (e.target === $("#rack")) backToRack(); };
  $("#sortNum").onclick = () => { sortBy = "num"; sortRack(); render(); };
  $("#sortColor").onclick = () => { sortBy = "color"; sortRack(); render(); };
  $("#newBtn").onclick = () => { if (busy) return; newGame(); };
  $("#level").onchange = (e) => { cfg.level = e.target.value; saveCfg(); };
  $("#meld").onchange = (e) => { cfg.meld = Number(e.target.value); saveCfg(); };
  $("#speed").onchange = (e) => { cfg.speed = Number(e.target.value); saveCfg(); };
  newGame();
})();
