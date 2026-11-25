/*
 * 팀 나누기 화면(추첨 페이지의 한 탭). 계산은 TeamCore, 이 파일은 그리기만 한다.
 * 다른 엔진과 같은 모양(setEntries · options · destroy)을 따르되, START 대신 자기 버튼을 쓴다.
 * 명단 전체를 쓰고(팀은 모두가 들어가야 하므로) 결과 리스트에는 남기지 않는다.
 */
(function (root) {
  "use strict";
  const { el, store, toast } = root.Common;
  const { colorFor } = root.DrawEngines;
  const SAVE_KEY = "team-settings";

  class TeamMaker {
    constructor(stage, ui) {
      this.stage = stage;
      this.ui = ui;
      this.noButton = true;
      this.showsTier = true; // 명단에 티어 칸을 보여 달라는 표시
      this.isTeam = true;    // 추첨공 개수·중복 당첨 방지·결과 리스트는 팀 나누기에 필요 없어 숨긴다
      const saved = store.get(SAVE_KEY, {});
      this.teamCount = Math.min(10, Math.max(2, Number(saved.teamCount) || 2));
      this.balanced = saved.balanced !== false;
      this.teams = null;
      this.timers = [];
      this.help = "명단의 티어(1이 가장 강함)를 보고 팀마다 티어가 고르게 섞이도록 무작위로 나눕니다. 티어는 명단 줄의 티어 칸, 붙여 넣기 '홍길동#2', 엑셀·CSV의 '티어' 열로 넣을 수 있어요. 팀 인원은 최대 1명 차이로 맞추고, 혼자인 팀이 생기면 팀 수를 줄여 나눕니다.";
      this.renderEmpty();
    }

    saveSettings() { store.set(SAVE_KEY, { teamCount: this.teamCount, balanced: this.balanced }); }

    options() {
      const countSelect = el("select", { "aria-label": "팀 수" },
        Array.from({ length: 9 }, (_, i) => i + 2).map((n) => el("option", { value: n, selected: n === this.teamCount }, `${n}팀`)));
      countSelect.addEventListener("change", () => { this.teamCount = Number(countSelect.value); this.saveSettings(); });
      const balanceBox = el("input", { type: "checkbox", checked: this.balanced });
      balanceBox.addEventListener("change", () => { this.balanced = balanceBox.checked; this.saveSettings(); });
      const makeBtn = el("button", { class: "btn primary", type: "button", onclick: () => this.make() }, "팀 나누기");
      const copyBtn = el("button", { class: "btn small", type: "button", onclick: () => this.copy() }, "복사");
      return [countSelect, el("label", { class: "inline", title: "켜면 티어를 보고 팀끼리 실력이 비슷하게, 끄면 인원만 맞춰 섞습니다" }, balanceBox, " 팀 균형"), makeBtn, copyBtn];
    }

    setEntries() { /* 명단은 make()를 누를 때 ui.allEntries()로 읽는다 */ }

    renderEmpty() {
      this.stage.replaceChildren(el("div", { class: "team-empty muted" }, "팀 수를 고르고 '팀 나누기'를 누르세요."));
    }

    make() {
      const players = this.ui.allEntries().map((e) => ({ name: e.name, tier: e.tier ?? null }));
      // 혼자 남는 팀이 생기면 팀 수를 줄여 2명 이상씩 묶는다(고른 팀 수 설정은 그대로 둔다)
      const teamCount = root.TeamCore.fitTeamCount(players.length, this.teamCount);
      try {
        this.teams = root.TeamCore.splitTeams(players, teamCount, { balanced: this.balanced });
      } catch (err) { toast(err.message); return; }
      if (teamCount < this.teamCount) toast(`${players.length}명이라 혼자인 팀이 생기지 않게 ${teamCount}팀으로 나눴어요`);
      this.render();
      this.ui.status(`${players.length}명 → ${teamCount}팀`);
    }

    /** 팀 카드를 그리고, 팀원을 한 명씩 나눠 주듯 보여 준다. */
    render() {
      this.timers.forEach(clearTimeout);
      this.timers = [];
      const cards = this.teams.map((team) => {
        const counts = root.TeamCore.tierCounts(team);
        const tierText = [1, 2, 3, 4, 5].filter((t) => counts[t]).map((t) => `${t}티어 ${counts[t]}`).join(" · ") || "티어 미지정";
        const list = el("ul", { class: "team-members" });
        return {
          team, list,
          node: el("div", { class: "team-card", style: `--team:${colorFor(team.index)}` },
            el("div", { class: "team-head" }, el("b", {}, `${team.index + 1}팀`), el("span", {}, `${team.members.length}명`)),
            list,
            el("div", { class: "team-foot muted" }, tierText)),
        };
      });
      this.stage.replaceChildren(el("div", { class: "team-grid" }, cards.map((c) => c.node)));
      // 한 바퀴씩 돌며 각 팀에 한 명씩 나타나게 한다
      const rounds = Math.max(...this.teams.map((t) => t.members.length));
      let step = 0;
      for (let r = 0; r < rounds; r++) {
        for (const c of cards) {
          const member = c.team.members[r];
          if (!member) continue;
          this.timers.push(setTimeout(() => {
            c.list.append(el("li", {}, member.tier ? el("span", { class: `tier t${member.tier}` }, member.tier) : el("span", { class: "tier none" }, "-"), member.name));
            this.ui.tick();
          }, 60 * step++));
        }
      }
    }

    async copy() {
      if (!this.teams) { toast("먼저 팀을 나눠 주세요"); return; }
      const text = this.teams.map((t) => `${t.index + 1}팀: ${t.members.map((m) => m.name).join(", ")}`).join("\n");
      try { await navigator.clipboard.writeText(text); toast("팀 편성을 복사했습니다"); } catch { toast("복사하지 못했습니다"); }
    }

    destroy() { this.timers.forEach(clearTimeout); }
  }

  root.DrawEngines.TeamMaker = TeamMaker;
})(window);
