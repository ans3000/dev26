/* 추첨 화면: 명단 관리, 엔진 전환, 당첨자 기록, 중복 당첨 방지. */
(function () {
  "use strict";
  const { el, $, $$, store, toast, weightedPick } = Common;
  const Engines = DrawEngines;
  const SAVE_KEY = "draw-v1";
  const ENGINE_CLASSES = { wheel: Engines.Wheel, garapon: Engines.Garapon, slot: Engines.Slot, pinball: Engines.Pinball, ladder: Engines.Ladder, lots: Engines.Lots, team: Engines.TeamMaker };

  const saved = store.get(SAVE_KEY, {});
  const state = {
    entries: saved.entries || DrawParse.parseText("아미야, 켈시, 엑시아, 텍사스, 스카디, 첸, 이프리트, 사리아"),
    winners: saved.winners || [],
    noDup: saved.noDup ?? true,
    sound: saved.sound ?? false,
    engineKey: saved.engineKey || "wheel",
    autoOn: saved.autoOn ?? false,
    autoCount: saved.autoCount || 5,
    engine: null,
    busy: false,
  };
  const save = () => store.set(SAVE_KEY, {
    entries: state.entries, winners: state.winners, noDup: state.noDup, sound: state.sound, engineKey: state.engineKey,
    autoOn: state.autoOn, autoCount: state.autoCount,
  });
  // 자동 진행: 룰렛·가라폰·슬롯(횟수 지정)과 사다리(횟수 없음). 핀볼·제비뽑기·팀 나누기는 없음
  const autoSupported = () => ["wheel", "garapon", "slot", "ladder"].includes(state.engineKey);
  const autoActive = () => state.autoOn && autoSupported();
  const autoHasCount = () => !(state.engine && state.engine.autoNoCount);
  let autoRun = null; // 자동 추첨 중이면 { cancel }

  /** 당첨된 사람들. 사다리는 한 결과에 여러 명(names), 제비 '꽝'(lose)은 당첨이 아니다. */
  const wonNames = () => new Set(state.winners.flatMap((w) => (w.lose || w.noPool ? [] : w.names || [w.name]))); // 제비(noPool)는 리스트가 내용이라 제외

  /** 아직 추첨 대상인 사람. 중복 방지가 켜져 있으면 당첨자를 뺀다. */
  function remaining() {
    if (!state.noDup) return state.entries;
    const won = wonNames();
    return state.entries.filter((e) => !won.has(e.name));
  }

  // ---------- 효과음(작은 '틱' 소리) ----------
  let audio = null;
  let lastTick = 0;
  function tick() {
    if (!state.sound) return;
    const now = performance.now();
    if (now - lastTick < 45) return; // 너무 잦으면 소리가 뭉개진다
    lastTick = now;
    try {
      audio = audio || new AudioContext();
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.frequency.value = 1400;
      gain.gain.setValueAtTime(0.06, audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.05);
      osc.connect(gain).connect(audio.destination);
      osc.start(); osc.stop(audio.currentTime + 0.05);
    } catch { /* 오디오를 못 쓰는 환경은 조용히 넘어간다 */ }
  }
  // 엔진이 앱에 부탁하는 일: 소리, 상태 글, 그리고 가라폰처럼 버튼 없이 시작하는 추첨
  const ui = {
    tick,
    status: (text) => { $("#stageStatus").textContent = text; },
    requestDraw: (play) => (autoRun ? Promise.resolve() : runDraw(play)), // 자동 추첨 중엔 손잡이 무시
    // 팀 나누기: 명단 전체를 쓴다(결과 리스트에는 남기지 않음)
    allEntries: () => state.entries,
  };

  // ---------- 그리기 ----------
  const MAX_ROWS = 1000; // 줄마다 입력칸이 있어 너무 많으면 화면이 느려진다

  let editing = null; // 고치는 중인 명단 줄 번호

  /** 보기 줄: 번호 · 이름 · (티어/추첨공 배지) · ×. 누르거나 Enter면 그 줄만 입력칸으로 바뀐다. */
  function viewRow(e, i, { won, showTier, teamMode }) {
    const badges = [];
    if (showTier && e.tier) badges.push(el("span", { class: "badge", title: "티어" }, `${e.tier}티어`));
    if (!teamMode && e.weight > 1) badges.push(el("span", { class: "badge", title: "추첨공 개수" }, `×${e.weight}`));
    return el("li", {
      class: `view${state.noDup && won.has(e.name) && !showTier ? " won" : ""}`, tabindex: "0", title: "눌러서 고치기",
      dataset: { i: String(i) },
      onclick: () => startEdit(i),
      onkeydown: (ev) => { if (ev.key === "Enter" && ev.target === ev.currentTarget) { ev.preventDefault(); startEdit(i); } },
    }, el("span", { class: "no" }, i + 1), el("span", { class: "nm" }, e.name), el("span", { class: "badges" }, badges),
    el("button", { class: "del", type: "button", title: "빼기", onclick: (ev) => { ev.stopPropagation(); removeEntry(i); } }, "×"));
  }

  /** 고치는 줄: 이름 · (티어) · 추첨공 입력칸. Enter나 줄 밖으로 나가면 저장, Esc는 취소. */
  function editRow(e, i, { showTier, teamMode }) {
    const nameInput = el("input", { type: "text", value: e.name, class: "nm", "aria-label": "이름" });
    const weightInput = teamMode ? null : el("input", { type: "number", min: "1", max: "10000", value: String(e.weight), title: "추첨공 개수", "aria-label": "추첨공 개수" });
    const tierSelect = showTier ? el("select", { title: "티어(1이 가장 강함)", "aria-label": "티어" },
      el("option", { value: "" }, "-"), [1, 2, 3, 4, 5].map((t) => el("option", { value: t, selected: e.tier === t }, String(t)))) : null;
    const li = el("li", { class: "editing" },
      el("span", { class: "no" }, i + 1), nameInput, tierSelect, weightInput,
      el("button", { class: "del", type: "button", title: "빼기", onclick: () => { editing = null; removeEntry(i); } }, "×"));
    li.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.isComposing) { ev.preventDefault(); commitEdit(i, li); }
      if (ev.key === "Escape") { editing = null; renderEntries(); }
    });
    // 다른 명단 줄을 눌러 나가면 저장하고 그 줄을 바로 고치게 한다
    li.addEventListener("focusout", (ev) => {
      if (li.contains(ev.relatedTarget)) return;
      const next = ev.relatedTarget && ev.relatedTarget.closest && ev.relatedTarget.closest("#entryList li.view");
      commitEdit(i, li, next ? state.entries[Number(next.dataset.i)]?.name : null);
    });
    return li;
  }

  function startEdit(i) {
    editing = i;
    renderEntries();
    const input = $("#entryList li.editing input.nm");
    if (input) { input.focus(); input.select(); }
  }

  /** 고친 값을 한 번에 저장한다(같은 이름이 되면 추첨공을 합친다). nextName이 있으면 그 줄을 이어서 고친다. */
  function commitEdit(i, li, nextName = null) {
    if (editing !== i) return;
    editing = null;
    const name = li.querySelector("input.nm").value.trim();
    if (!name) { removeEntry(i); return; }
    const { tier, ...rest } = state.entries[i];
    const entry = { ...rest, name };
    const weightInput = li.querySelector('input[type="number"]');
    if (weightInput) entry.weight = Math.max(1, Math.min(10000, Math.floor(Number(weightInput.value) || 1)));
    const tierSelect = li.querySelector("select");
    const newTier = tierSelect ? Number(tierSelect.value) || null : tier;
    if (newTier) entry.tier = newTier;
    state.entries[i] = entry;
    state.entries = DrawParse.mergeEntries(state.entries);
    refreshAll();
    if (nextName) {
      const j = state.entries.findIndex((x) => x.name === nextName);
      if (j >= 0) startEdit(j);
    }
  }

  /** 명단 = 하나의 목록. 보기 줄을 눌러 고치고 ×로 뺀다. */
  function renderEntries() {
    const won = wonNames();
    const total = state.entries.reduce((s, e) => s + e.weight, 0);
    // 팀 나누기는 한 사람 = 한 명이고 모두가 들어가므로 추첨공 개수·중복 당첨 방지가 필요 없다
    const teamMode = Boolean(state.engine && state.engine.isTeam);
    const lotsMode = Boolean(state.engine && state.engine.ownsPool);
    $("#entryCount").textContent = teamMode ? `${state.entries.length}명`
      : lotsMode ? `${state.entries.length}개 · 제비 ${total}장`
      : `${state.entries.length}명 · 추첨공 ${total}개 · 남은 ${remaining().length}명`;
    document.body.classList.toggle("team-mode", teamMode); // 설명도 탭에 맞는 것만 보이게
    $("#addWeight").classList.toggle("hidden", teamMode);
    $("#noDup").closest("label").classList.toggle("hidden", teamMode || lotsMode); // 제비는 뽑은 장이 상자에서 빠지는 것으로 충분
    $("#resultPanel").classList.toggle("hidden", teamMode); // 팀 편성은 화면의 팀 카드가 곧 결과
    // 팀 나누기 탭에서만 티어 칸을 보여 준다
    const showTier = Boolean(state.engine && state.engine.showsTier);
    $("#entryList").classList.toggle("with-tier", showTier);
    $("#entryList").classList.toggle("team-mode", teamMode);
    const opts = { won, showTier, teamMode };
    if (editing !== null && editing >= state.entries.length) editing = null;
    const rows = state.entries.slice(0, MAX_ROWS).map((e, i) => (i === editing ? editRow(e, i, opts) : viewRow(e, i, opts)));
    if (state.entries.length > MAX_ROWS) rows.push(el("li", { class: "empty" }, `… 외 ${state.entries.length - MAX_ROWS}명 (추첨에는 모두 들어갑니다)`));
    if (!rows.length) rows.push(el("li", { class: "empty" }, "리스트가 비었습니다. 위 칸에 이름을 넣거나 파일을 올리세요."));
    $("#entryList").replaceChildren(...rows);
  }

  // ---------- 명단 편집 ----------
  function addEntries(entries, info) {
    state.entries = DrawParse.mergeEntries([...state.entries, ...entries.filter((e) => e.name)]);
    $("#parseInfo").textContent = info ? `${info} → ${entries.length}명 추가` : "";
    refreshAll();
  }
  function removeEntry(i) { state.entries.splice(i, 1); refreshAll(); }

  /** 추가 칸의 글을 명단에 넣는다. "이름*3"이 아니면 옆 칸의 추첨공 개수를 쓴다. */
  function addFromText(text) {
    const weight = Math.max(1, Math.floor(Number($("#addWeight").value) || 1));
    const entries = DrawParse.parseText(text).map((e) => (e.weight > 1 ? e : { ...e, weight }));
    if (!entries.length) return;
    addEntries(entries, entries.length > 1 ? "붙여 넣은 글" : "");
    $("#addName").value = "";
  }

  const LOSE = Engines.LOSE || "꽝";
  /** 결과 한 건의 상세 줄: 사다리는 '이름 → 결과', 핀볼은 순위. 없으면 null. */
  function detailItems(w) {
    if (w.pairs) return w.pairs.map(([n, label]) => ({ text: `${n} → ${label}`, win: label !== LOSE }));
    if (w.order) return w.order.map((n, r) => ({ text: n, rank: `${r + 1}위 ${n}`, win: n === w.name }));
    return null;
  }
  const detailTitle = (w) => (w.pairs ? `사다리 결과 ${w.pairs.length}명` : `순위 ${w.order.length}명`);
  /** 상세 목록(당첨 강조). 결과 리스트·저장 이미지에서 같이 쓴다. */
  const detailList = (w, cls) => el("ol", { class: cls }, detailItems(w).map((it) => el("li", { class: it.win ? "win" : "" }, it.text)));
  /** 제비뽑기는 '이름 · 뽑은 제비'로 보여 준다. */
  const displayName = (w) => (w.lot ? `${w.lot}번 제비 · ${w.name}` : w.prize ? `${w.name} · ${w.prize}` : w.name);

  /** 결과 리스트: 순번 · 이름 · 방식/시간 · ×. 핀볼 순위·사다리 결과는 펼친 채로 보여 준다. */
  function renderWinners() {
    $("#resultCount").textContent = state.winners.length ? `${state.winners.length}건` : "";
    const rows = state.winners.map((w, i) => el("li", {},
      el("span", { class: "no" }, i + 1),
      el("span", { class: `nm${w.lose ? " lose" : ""}` }, displayName(w)),
      el("span", { class: "meta" }, `${w.method} · ${w.time}`),
      el("button", { class: "del", type: "button", title: "이 결과 지우기", onclick: () => removeResult(i) }, "×"),
      detailItems(w) ? el("details", { open: true }, el("summary", {}, detailTitle(w)), detailList(w, "")) : null));
    if (!rows.length) rows.push(el("li", { class: "empty" }, "아직 결과가 없습니다."));
    $("#winnerList").replaceChildren(...rows);
  }

  function removeResult(i) {
    if (state.busy) return;
    state.winners.splice(i, 1);
    refreshAll();
  }

  /** 엑셀에서 바로 열리게 BOM을 붙인 CSV로 내려받는다. 순위·사다리 결과가 있으면 한 사람당 한 줄. */
  function downloadCsv() {
    if (!state.winners.length) { toast("결과가 없습니다"); return; }
    const quote = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = state.winners.flatMap((w, i) => {
      if (w.pairs) return w.pairs.map(([n, label]) => [i + 1, w.method, w.time, "", n, label]);
      if (w.order) return w.order.map((n, r) => [i + 1, w.method, w.time, r + 1, n, n === w.name ? "당첨" : ""]);
      return [[i + 1, w.method, w.time, "", w.name, w.prize || "당첨"]];
    });
    const lines = [["순번", "방식", "시간", "순위", "이름", "결과"], ...rows].map((r) => r.map(quote).join(","));
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    window.Snapshot.download(blob, `추첨결과_${new Date().toISOString().slice(0, 10)}.csv`);
    toast("CSV를 저장했습니다");
  }

  /** 저장 버튼: 결과 이미지 미리보기 팝업에서 이미지 저장·복사 또는 CSV 저장을 고른다. */
  function openSaveDialog() {
    if (!state.winners.length) { toast("결과가 없습니다"); return; }
    const list = el("ol", { class: "snap-list" }, state.winners.map((w) =>
      el("li", {}, el("b", {}, displayName(w)), el("span", {}, [w.method, w.time].filter(Boolean).join(" · ")),
        detailItems(w) ? detailList(w, "order-list snap-order") : null)));
    window.Snapshot.openDialog({
      title: `추첨 결과 · ${state.winners.length}명`, filename: "추첨결과", width: 520,
      nodes: [el("section", { class: "panel" }, list)],
      extra: [{ label: "CSV 저장", onClick: downloadCsv }],
    });
  }


  const METHOD_LABEL = { wheel: "룰렛", garapon: "가라폰", slot: "슬롯머신", pinball: "핀볼", ladder: "사다리타기", lots: "제비뽑기" };

  function mountEngine() {
    if (state.engine) state.engine.destroy();
    $$("#engineTabs button").forEach((b) => b.classList.toggle("active", b.dataset.engine === state.engineKey));
    state.engine = new ENGINE_CLASSES[state.engineKey]($("#stage"), ui);
    $("#engineOptions").replaceChildren(...(state.engine.options ? state.engine.options() : []));
    $("#engineHelp").textContent = state.engine.help;
    ui.status(""); // 엔진이 setEntries에서 상태 글(제비 차례 등)을 쓸 수 있게 먼저 비운다
    state.engine.setEntries(remaining());
    setControls("idle");
    renderEntries(); // 티어 칸이 엔진에 따라 생기거나 사라진다
  }

  function refreshAll() { save(); renderEntries(); renderWinners(); if (!state.busy) state.engine.setEntries(remaining()); }

  // ---------- 추첨 ----------
  /**
   * 추첨 한 번을 돌린다. play(preset)은 엔진의 연출을 시작하고 결과로 끝나는 Promise.
   * 결과는 이름 또는 { name, order?(핀볼 순위), names?·pairs?(사다리), prize?·lose?(제비) }.
   * selfDecides 엔진(핀볼·사다리·제비)은 스스로 정하고, 나머지는 가중치(추첨공 수)로 먼저 뽑은 뒤 그 결과로 멈추는 연출을 한다.
   */
  async function runDraw(play) {
    if (state.busy) return;
    const pool = remaining();
    const ownsPool = Boolean(state.engine.ownsPool); // 제비뽑기: 리스트가 제비 내용이라 '남은 사람'을 따지지 않는다
    if (!state.entries.length) { toast("리스트를 먼저 넣어 주세요"); return; }
    if (!ownsPool && !pool.length) { toast("남은 참가자가 없습니다. 결과를 초기화하세요"); return; }
    state.busy = true;
    setControls("running");
    const preset = state.engine.selfDecides ? null : weightedPick(pool, (e) => e.weight);
    try {
      const result = await play(preset);
      const record = { ...(typeof result === "string" ? { name: result } : result), method: METHOD_LABEL[state.engineKey], time: new Date().toLocaleTimeString() };
      state.winners.push(record);
      save();
      renderWinners();
      renderEntries();
      showResult(record);
      return true;
    } finally {
      state.busy = false;
      setControls("idle");
    }
  }

  /** START 한 번: 돌기 시작. 다시 누르면(STOP) 멈추기 시작한다(룰렛·슬롯). */
  function onStartButton() {
    if (autoRun) { autoRun.cancel = true; setControls("running"); return; } // 지금 추첨까지만 하고 멈춘다
    if (!state.busy && autoActive()) { runAuto(); return; }
    if (!state.busy) {
      state.engine.setEntries(remaining());
      runDraw((preset) => state.engine.start(preset));
      if (state.busy && state.engine.canStop) setControls("stoppable");
    } else if (state.engine.canStop) {
      state.engine.stop();
      setControls("running");
    }
  }

  // ---------- 자동 추첨 ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** 엔진을 사람 손 없이 한 번 돌린다: 룰렛·슬롯은 잠시 뒤 스스로 STOP, 가라폰은 드럼을 저절로 돌린다. */
  function autoPlay(preset) {
    const engine = state.engine;
    const play = engine.autoStart ? engine.autoStart(preset) : engine.start(preset);
    if (engine.canStop) setTimeout(() => engine.stop(), 1200 + Math.random() * 800);
    return play;
  }

  /** START 한 번으로 정한 횟수만큼 연달아 추첨. 사이사이 당첨 팝업은 저절로 닫히고 마지막 것만 남는다. */
  async function runAuto() {
    const total = autoHasCount() ? state.autoCount : 1; // 사다리는 한 판
    autoRun = { cancel: false };
    setControls("auto");
    let done = 0;
    try {
      for (let i = 0; i < total && !autoRun.cancel; i++) {
        closeWinner(); // 이전 팝업을 닫고 엔진에 남은 명단을 다시 넣는다
        if (!(await runDraw(autoPlay))) break; // 남은 사람이 없으면 runDraw가 알려 주고 멈춘다
        done++;
        if (i < total - 1 && !autoRun.cancel) await sleep(1600); // 당첨 팝업을 잠깐 보여 준다
      }
    } finally {
      autoRun = null;
      setControls("idle");
    }
    if (done && autoHasCount()) toast(`자동 추첨 ${done}회 완료`);
  }

  function setControls(mode) {
    if (autoRun) mode = autoRun.cancel ? "running" : "auto"; // 자동 중엔 언제든 '자동 중지'를 누를 수 있게
    const start = $("#startBtn");
    start.classList.toggle("hidden", Boolean(state.engine.noButton) && !autoActive());
    start.textContent = mode === "auto" ? "자동 중지" : mode === "stoppable" ? "STOP" : "START";
    start.disabled = mode === "running";
    $("#autoControls").classList.toggle("hidden", !autoSupported());
    $("#autoCountWrap").classList.toggle("hidden", !state.autoOn || !autoHasCount()); // 횟수는 '자동'을 켰을 때만
    $("#autoOn").disabled = mode !== "idle";
    $("#autoCount").disabled = mode !== "idle";
    const running = mode !== "idle";
    $$("#engineTabs button").forEach((b) => { b.disabled = running; });
    $("#addBtn").disabled = running;
    $("#fileInput").disabled = running;
  }

  // ---------- 결과 팝업 + 꽃가루 ----------
  function showResult(w) {
    $("#resultLabel").textContent = w.lot ? `결과 · ${w.lot}번 제비` : w.prize ? `결과 · ${w.name}` : "결과";
    $("#winnerName").textContent = w.prize || w.name;
    // 핀볼 순위·사다리 결과가 있으면 목록도 보여 준다
    const items = detailItems(w);
    $("#orderList").classList.toggle("hidden", !items);
    $("#orderList").replaceChildren(...(items || []).map((it) => el("li", { class: it.win ? "win" : "" }, it.text)));
    $("#winnerModal").classList.remove("hidden");
    if (!w.lose) confetti();
    $("#closeModal").focus();
  }
  function closeWinner() {
    $("#winnerModal").classList.add("hidden");
    state.engine.setEntries(remaining());
  }

  function confetti() {
    const canvas = $("#confetti");
    const ctx = canvas.getContext("2d");
    canvas.width = innerWidth; canvas.height = innerHeight;
    const pieces = Array.from({ length: 160 }, () => ({
      x: innerWidth / 2, y: innerHeight / 2, vx: (Math.random() - 0.5) * 16, vy: Math.random() * -16 - 4,
      size: 5 + Math.random() * 6, color: `hsl(${Math.random() * 360} 85% 60%)`, spin: Math.random() * 6,
    }));
    let frame = 0;
    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of pieces) {
        p.vy += 0.35; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.spin += 0.2;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.spin); ctx.fillStyle = p.color; ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); ctx.restore();
      }
      if (++frame < 180 && !$("#winnerModal").classList.contains("hidden")) requestAnimationFrame(draw);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    draw();
  }

  // ---------- 파일 ----------
  async function onFile(file) {
    try {
      const buffer = await file.arrayBuffer();
      const { entries, info } = await DrawParse.parseFile(file.name, buffer);
      if (!entries.length) { toast("파일에서 이름을 찾지 못했습니다"); return; }
      addEntries(entries, `${file.name}: ${info}`);
    } catch (err) {
      toast(err.message || "파일을 읽지 못했습니다");
    }
  }

  function bindEvents() {
    $("#noDup").checked = state.noDup;
    $("#sound").checked = state.sound;
    $("#addBtn").addEventListener("click", () => addFromText($("#addName").value));
    $("#addName").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); addFromText($("#addName").value); } });
    // 여러 줄을 붙여 넣으면(한 줄 입력칸은 줄바꿈을 지워 버려서) 바로 나눠서 넣는다
    $("#addName").addEventListener("paste", (e) => {
      const text = e.clipboardData.getData("text");
      if (/[\n\r\t]/.test(text)) { e.preventDefault(); addFromText(text); }
    });
    $("#clearNames").addEventListener("click", () => {
      if (state.entries.length && !confirm("리스트를 전부 지울까요?")) return;
      state.entries = []; $("#parseInfo").textContent = ""; refreshAll();
    });
    $("#fileInput").addEventListener("change", (e) => { if (e.target.files[0]) onFile(e.target.files[0]); e.target.value = ""; });
    $("#noDup").addEventListener("change", (e) => { state.noDup = e.target.checked; refreshAll(); });
    $("#sound").addEventListener("change", (e) => { state.sound = e.target.checked; save(); });
    $("#autoOn").checked = state.autoOn;
    $("#autoCount").value = state.autoCount;
    $("#autoOn").addEventListener("change", (e) => { state.autoOn = e.target.checked; save(); if (!state.busy) setControls("idle"); });
    $("#autoCount").addEventListener("change", (e) => {
      state.autoCount = Math.max(1, Math.min(100, Math.floor(Number(e.target.value) || 1)));
      e.target.value = state.autoCount; save();
    });
    $("#resetWinners").addEventListener("click", () => {
      if (state.busy || !state.winners.length || !confirm("결과를 모두 지울까요? 모든 사람이 다시 추첨 대상이 됩니다.")) return;
      state.winners = []; refreshAll();
    });
    $("#saveWinners").addEventListener("click", openSaveDialog);
    $("#copyWinners").addEventListener("click", async () => {
      const text = state.winners.map((w, i) => {
        const items = detailItems(w);
        return `${i + 1}. ${displayName(w)}` + (items ? "\n" + items.map((it) => `   ${it.rank || it.text}`).join("\n") : "");
      }).join("\n");
      try { await navigator.clipboard.writeText(text); toast("결과 목록을 복사했습니다"); } catch { toast("복사하지 못했습니다"); }
    });
    $$("#engineTabs button").forEach((b) => b.addEventListener("click", () => {
      if (state.busy || b.dataset.engine === state.engineKey) return;
      // 다른 방식으로 넘어가면 결과를 비워 모두가 다시 추첨 대상이 되게 한다(방식마다 새로 시작)
      state.winners = [];
      state.engineKey = b.dataset.engine; mountEngine(); refreshAll();
    }));
    $("#startBtn").addEventListener("click", onStartButton);
    $("#closeModal").addEventListener("click", closeWinner);
    $("#winnerModal").addEventListener("click", (e) => { if (e.target.id === "winnerModal") closeWinner(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#winnerModal").classList.contains("hidden")) closeWinner(); });
  }

  bindEvents();
  mountEngine();
  refreshAll();
})();
