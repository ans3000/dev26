/*
 * 팀 나누기(순수 로직). 티어 1이 가장 강하고 5가 가장 약하다. 티어가 없으면 '미지정'.
 * 균형 모드: 강한 티어부터 한 명씩 넣는다. 받을 팀은
 *   ① 이 티어를 가장 적게 가진 팀 → ② 그중 사람이 가장 적은 팀 → ③ 그중 전력 합이 가장 약한 팀 → ④ 무작위.
 *   ①이 먼저라 같은 티어는 팀마다 최대 1명 차이로 고르게 퍼진다.
 * 어느 모드든 팀 인원은 최대 1명 차이를 넘지 않는다(남는 사람은 서로 다른 팀에 1명씩, 균형 모드면 약한 팀부터).
 */
(function (root) {
  "use strict";
  const Common = root.Common || (typeof require !== "undefined" ? require("./common.js") : null);

  const TIER_POWER = { 1: 5, 2: 4, 3: 3, 4: 2, 5: 1 };
  const UNSET_POWER = 3; // 티어 미지정은 중간(3티어)만큼으로 친다
  const powerOf = (p) => TIER_POWER[p.tier] ?? UNSET_POWER;

  /**
   * players: [{name, tier(1~5|null)}], teamCount: 2~10.
   * balanced=false면 티어를 보지 않고 섞어서 인원만 고르게 나눈다.
   */
  function splitTeams(players, teamCount, { balanced = true, rng = Common.randomInt } = {}) {
    if (teamCount < 2 || teamCount > 10) throw new Error("팀은 2~10개만 만들 수 있습니다");
    if (players.length < teamCount) throw new Error(`${teamCount}팀을 만들려면 최소 ${teamCount}명이 필요합니다`);
    const teams = Array.from({ length: teamCount }, (_, i) => ({ index: i, members: [], power: 0 }));
    const tierKey = (p) => p.tier ?? "none";
    const countOf = (team, key) => team.members.filter((m) => tierKey(m) === key).length;
    /** 후보 팀 중 score가 가장 작은 팀들만 남긴다. */
    const keepMin = (list, score) => { const best = Math.min(...list.map(score)); return list.filter((t) => score(t) === best); };

    // 인원은 팀마다 최대 1명 차이: 모두 base명씩, 남는 extra명은 서로 다른 팀에 1명씩 더 넣는다
    const base = Math.floor(players.length / teamCount);
    const extra = players.length % teamCount;
    const canTake = (t) => t.members.length < base
      || (t.members.length === base && teams.filter((x) => x.members.length > base).length < extra);

    const order = balanced
      // 티어 1 → 5 → 미지정 순서. 같은 티어끼리는 섞는다
      ? [1, 2, 3, 4, 5, null].flatMap((t) => Common.shuffle(players.filter((p) => (p.tier ?? null) === t), rng))
      : Common.shuffle(players, rng);
    for (const player of order) {
      let candidates = teams.filter(canTake);
      if (balanced) candidates = keepMin(candidates, (t) => countOf(t, tierKey(player)));
      candidates = keepMin(candidates, (t) => t.members.length);
      if (balanced) candidates = keepMin(candidates, (t) => t.power);
      const team = candidates[rng(candidates.length)];
      team.members.push(player);
      team.power += powerOf(player);
    }
    // 한 팀 안에서는 강한 티어부터 보이게 정렬
    for (const t of teams) t.members.sort((a, b) => (a.tier ?? 9) - (b.tier ?? 9));
    return teams;
  }

  /**
   * 혼자인 팀이 생기지 않게 팀 수를 맞춘다. 예: 5명을 4팀 → 2팀(3·2명).
   * 3명 이하는 어떻게 나눠도 1명 팀이 생기므로 2팀으로 둔다.
   */
  function fitTeamCount(playerCount, teamCount) {
    return Math.max(2, Math.min(teamCount, Math.floor(playerCount / 2)));
  }

  /** 팀마다 티어별 인원 수. */
  function tierCounts(team) {
    const counts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, none: 0 };
    for (const m of team.members) counts[m.tier ?? "none"] += 1;
    return counts;
  }

  /** 가장 센 팀과 가장 약한 팀의 전력 차이(작을수록 균형). */
  function powerGap(teams) {
    const powers = teams.map((t) => t.power);
    return Math.max(...powers) - Math.min(...powers);
  }

  const api = { splitTeams, fitTeamCount, tierCounts, powerGap, powerOf, TIER_POWER };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TeamCore = api;
})(typeof window !== "undefined" ? window : globalThis);
