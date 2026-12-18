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

  /** 카드 패널. ui = { offers, phase: "pick"|"target"|"move"|"wait", chosen, onPick(id), onSkip(), onCancel() } */
  function renderPanel(box, ui) {
    box.replaceChildren();
    if (ui.phase === "wait") { box.append(el("p", { class: "muted" }, "상대 차례에는 증강을 고를 수 없습니다.")); return; }
    if (ui.phase === "move") { box.append(el("p", { class: "muted" }, ui.done ? `이번 턴 증강: ${ui.done}. 이제 말을 움직이세요.` : "이번 턴 증강을 건너뛰었습니다. 말을 움직이세요.")); return; }
    if (ui.phase === "target") {
      const def = A.LIST[ui.chosen];
      box.append(el("p", { class: "aug-guide" }, `${def.icon} ${def.name}: ${def.type === "field" ? "판에서 효과를 깔 칸을" : "판에서 능력을 줄 내 말을"} 누르세요.`),
        el("button", { class: "btn small", type: "button", onclick: ui.onCancel }, "다른 카드 고르기"));
      return;
    }
    box.append(el("div", { class: "aug-cards" }, ui.offers.map((id) => {
      const d = A.LIST[id];
      return el("button", { class: `aug-card ${d.type}`, type: "button", onclick: () => ui.onPick(id) },
        el("span", { class: "aug-icon" }, d.icon), el("b", {}, d.name),
        el("small", {}, { ability: "말 능력", instant: "말 강화", global: "소환", field: "칸 효과" }[d.type]),
        el("span", { class: "aug-desc" }, d.desc));
    })), el("button", { class: "btn small", type: "button", onclick: ui.onSkip }, "이번 턴은 건너뛰기"));
  }

  /** 기보에 남길 문장. */
  function logText(who, lastAug, nameOf) {
    const d = A.LIST[lastAug.id];
    return `${who}: ${d.icon} ${d.name} → ${nameOf(lastAug.sq)}`;
  }

  root.AugmentUI = { badges, fieldMark, renderPanel, logText };
})(window);
