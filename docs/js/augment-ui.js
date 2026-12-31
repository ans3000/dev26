/*
 * 증강 화면 조각(증강 체스·증강 장기 공용). 규칙은 AugmentCore, 판 그리기는 각 게임 화면.
 * 한 판의 흐름: 내 차례 → 증강 카드 3장 중 고르기(대상이 필요하면 판에서 누르기) 또는 건너뛰기 → 수 두기.
 */
(function (root) {
  "use strict";
  const { el } = Common;
  const A = AugmentCore;

  /** 말 위 능력 아이콘들. */
  function badges(s, sq) {
    const list = (s.aug && s.aug[sq] || []).filter((a) => a.until === undefined || a.until > s.ply);
    if (!list.length) return null;
    return el("span", { class: "aug-badges", title: list.map((a) => A.LIST[a.id].name + (a.until ? ` (${Math.ceil((a.until - s.ply) / 2)}턴 남음)` : "")).join(", ") },
      list.map((a) => el("i", {}, A.LIST[a.id].icon)));
  }

  /** 칸 효과 표시. mine = 내 진영 글자. */
  function fieldMark(s, sq, mine) {
    const f = s.field && s.field[sq];
    if (!f || (f.until !== undefined && f.until <= s.ply)) return null;
    const def = A.LIST[f.id];
    const left = f.until ? ` · ${Math.ceil((f.until - s.ply) / 2)}턴 남음` : "";
    return el("span", { class: `aug-field ${f.id} ${f.side === mine ? "mine" : "theirs"}`, title: `${f.side === mine ? "내" : "상대"} ${def.name}${left}` }, def.icon);
  }

  /** 카드 패널. ui = { offers, phase: "pick"|"target"|"move"|"wait", chosen, desc(id)?, onPick(id), onSkip(), onCancel() } */
  function renderPanel(box, ui) {
    box.replaceChildren();
    if (ui.phase === "wait") { box.append(el("p", { class: "muted" }, "상대 차례에는 증강을 고를 수 없습니다.")); return; }
    if (ui.phase === "none") { box.append(el("p", { class: "muted" }, ui.note || "이번 턴에는 증강이 없습니다.")); return; }
    if (ui.phase === "move") { box.append(el("p", { class: "muted" }, ui.done ? `이번 턴 증강: ${ui.done}. 이제 말을 움직이세요.` : "이번 턴 증강을 건너뛰었습니다. 말을 움직이세요.")); return; }
    if (ui.phase === "target") {
      const def = A.LIST[ui.chosen];
      const what = { field: "효과를 깔 칸을", enemy: "마법을 맞힐 상대 말을", area: "마법을 떨어뜨릴 가운데 칸을(둘레 3×3)", revive: "되살릴 빈칸을", instant: ui.chosen === "promote" ? "강화할 내 말을" : "내 말을" }[def.type] || "능력을 줄 내 말을";
      box.append(el("p", { class: "aug-guide" }, `${def.icon} ${def.name}: 판에서 ${what} 누르세요.`),
        el("button", { class: "btn small", type: "button", onclick: ui.onCancel }, "다른 카드 고르기"));
      return;
    }
    box.append(el("div", { class: "aug-cards" }, ui.offers.map((id) => {
      const d = A.LIST[id];
      return el("button", { class: `aug-card ${d.type} ${d.rarity}`, type: "button", onclick: () => ui.onPick(id) },
        el("span", { class: "aug-icon" }, d.icon), el("b", {}, d.name),
        el("small", {}, `${A.RARITY[d.rarity].name} · ${KIND[d.type]}`),
        el("span", { class: "aug-desc" }, ui.desc ? ui.desc(id) : d.desc));
    })), el("button", { class: "btn small", type: "button", onclick: ui.onSkip }, "이번 턴은 건너뛰기"));
  }

  const KIND = { ability: "말 능력", instant: "말 강화", global: "즉시", field: "칸 효과", enemy: "방해 마법", area: "범위 마법", revive: "부활" };

  /** 기보에 남길 문장. nameOf(sq, piece?)는 칸·말 이름. */
  function logText(who, last, nameOf) {
    const d = A.LIST[last.id];
    let text = `${who}: ${d.icon} ${d.name}`;
    if (last.removed && last.removed.length) text += ` → ${last.removed.map((r) => nameOf(r.sq, r.piece)).join(", ")} 쓰러짐`;
    else if (last.frozen && last.frozen.length) text += ` → ${last.frozen.length}개 얼림`;
    else if (last.id === "blizzard") text += " → 빗나감";
    else if (last.up) text += ` → ${nameOf(last.sq)} ${A.LIST[last.up].icon}${A.LIST[last.up].name}`;
    else if (last.to !== undefined) text += ` → ${nameOf(last.to)} 밀려남`;
    else if (last.piece) text += ` → ${nameOf(last.sq, last.piece)} 부활`;
    else if (last.sq !== null && last.sq !== undefined) text += ` → ${nameOf(last.sq)}`;
    return text;
  }

  /** 범위 마법 미리보기에 쓸 3×3 칸들. */
  const areaOf = (sq, geo) => new Set(A.around(sq, geo));

  /** 난이도 1~10 목록을 채운다. saved는 저장해 둔 값(예전 easy/normal/hard도 받는다). */
  function fillLevels(select, saved) {
    const names = { 1: "입문", 5: "보통", 10: "최강" };
    const now = BoardAI.levelOf(saved);
    select.replaceChildren(...Object.keys(BoardAI.LEVELS).map((n) =>
      el("option", { value: n, selected: +n === now }, names[n] ? `${n} · ${names[n]}` : n)));
  }

  /** 컴퓨터의 생각(steps)을 화면이 멈추지 않게 조금씩 돌린다. alive()가 거짓이 되면 버린다. */
  function runThink(steps, alive, done) {
    const slice = () => {
      if (!alive()) return;
      const until = performance.now() + 30;
      let r;
      do r = steps.next(); while (!r.done && performance.now() < until);
      if (r.done) done(r.value);
      else setTimeout(slice, 0);
    };
    slice();
  }

  root.AugmentUI = { fillLevels, runThink, badges, fieldMark, renderPanel, logText, areaOf, KIND };
})(window);
