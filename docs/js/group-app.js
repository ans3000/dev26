/* 단체 궁합 화면: 최대 12명, 한 사람마다 나머지 전원과의 궁합(n×(n-1)개)과 순위. 사주 화면과 따로 저장한다. */
(function () {
  "use strict";
  const { el, $, store } = Common;
  const S = SajuCore;
  const D = window.SAJU_DATA;
  const { analyze, section, whyLine, easyWhy, detailParts } = SajuExplain;
  const SAVE_KEY = "group-gunghap-v1";
  const OPT_KEY = "group-gunghap-opt-v1";

  const GROUP_MAX = 12;
  const LINE_RE = /^(.*?)\s*(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:\s+(\d{1,2}):(\d{2}))?\s*(남|여)?\s*$/;

  /** 한 줄 "이름 1995-03-14 14:30 여" → analyze 입력. 시각·성별은 생략 가능. */
  function parseGroupLine(line, n) {
    const m = LINE_RE.exec(line);
    if (!m) throw new Error(`${n}번째 줄 형식이 맞지 않습니다: ${line}`);
    const [, name, y, mo, d, h, mi, gender] = m;
    const unknownTime = h === undefined;
    if (!unknownTime && (Number(h) > 23 || Number(mi) > 59)) throw new Error(`${n}번째 줄 시각이 맞지 않습니다: ${h}:${mi}`);
    return {
      name: name.trim() || `사람${n}`, gender: gender || "남", calendar: "solar", leap: false,
      year: Number(y), month: Number(mo), day: Number(d),
      hour: unknownTime ? null : Number(h), minute: unknownTime ? null : Number(mi), unknownTime, time: unknownTime ? "12:00" : `${h}:${mi}`,
      longitude: Object.values(D.cities)[0],
      trueSolar: $("#g-trueSolar").checked, jasiMode: $("#g-jasiMode").value,
    };
  }

  function readGroup() {
    const lines = $("#groupText").value.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) throw new Error("2명 이상 적어 주세요");
    if (lines.length > GROUP_MAX) throw new Error(`최대 ${GROUP_MAX}명까지 볼 수 있습니다 (지금 ${lines.length}명)`);
    const seen = new Map();
    return lines.map((line, i) => {
      const input = parseGroupLine(line, i + 1);
      try { return analyze(input); } catch (err) { throw new Error(`${i + 1}번째 줄(${input.name}): ${err.message}`); }
    }).map((p) => { // 이름이 겹치면 구분 번호를 붙인다
      const count = (seen.get(p.input.name) || 0) + 1;
      seen.set(p.input.name, count);
      if (count > 1) p.input.name = `${p.input.name}${count}`;
      return p;
    });
  }

  /**
   * 모든 사람 → 모든 사람 궁합(n×(n-1)개)과 순위를 계산한다.
   * 방향마다 따로 계산한다: 풀이 글(십성·오행 보완)은 누구 입장에서 보느냐에 따라 달라진다.
   */
  function groupStats(people) {
    const n = people.length;
    const dir = people.map((pa, i) => people.map((pb, j) => (i === j ? null : (() => {
      const names = { a: pa.input.name, b: pb.input.name };
      return { i, j, names, c: S.compatibility(pa.pillars.indexes, pb.pillars.indexes, D.gunghap, names) };
    })())));
    const rankBy = (list, key) => list.forEach((x, k) => { x.rank = k && key(list[k - 1]) === key(x) ? list[k - 1].rank : k + 1; });
    // 쌍 순위: 두 사람의 점수(양쪽 평균)로 한 줄씩
    const pairs = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) pairs.push({ i, j, names: dir[i][j].names, c: dir[i][j].c, score: (dir[i][j].c.score + dir[j][i].c.score) / 2 });
    }
    pairs.sort((x, y) => y.score - x.score);
    rankBy(pairs, (x) => x.score);
    // 사람마다: 나머지 n-1명과의 결과를 점수 순으로
    const per = people.map((p, i) => {
      const list = dir[i].filter(Boolean).sort((x, y) => y.c.score - x.c.score);
      rankBy(list, (x) => x.c.score);
      return { i, name: p.input.name, list, avg: list.reduce((s, x) => s + x.c.score, 0) / list.length };
    });
    const byAvg = [...per].sort((a, b) => b.avg - a.avg);
    rankBy(byAvg, (x) => x.avg.toFixed(1));
    return { dir, pairs, per, byAvg };
  }

  const heat = (score) => `background:hsl(${Math.round(score * 1.2)} 70% 82%);color:#2d2f36`;
  const medal = (rank) => ["🥇", "🥈", "🥉"][rank - 1] || `${rank}위`;

  /** 결과 한 줄: 보이는 줄에 점수·등급·이유 한 줄, 누르면 쉬운 풀이와 자세한 풀이. */
  function resultRow(label, rank, c) {
    return el("details", { class: "group-pair", style: "margin:.35rem 0" },
      el("summary", {}, el("b", { style: "display:inline-block;min-width:2.8rem" }, medal(rank)), `${label} `,
        el("b", {}, `${c.score}점`), el("span", { class: "muted" }, ` · ${c.grade}`),
        el("div", { class: "muted", style: "margin:.15rem 0 0 2.8rem;font-size:.9rem" }, whyLine(c))),
      el("div", { style: "padding:.2rem 0 .4rem 1rem" },
        el("p", { class: "muted", style: "margin:.3rem 0" }, c.summary),
        ...easyWhy(c),
        el("details", { style: "margin-top:.5rem" }, el("summary", {}, "자세한 풀이 (용어 · 점수)"), ...detailParts(c))));
  }

  function renderGroup(people) {
    const { dir, pairs, per, byAvg } = groupStats(people);
    const n = people.length;
    const toggleAll = (open) => document.querySelectorAll("#report details.group-pair").forEach((d) => { d.open = open; });
    const matrix = el("table", { class: "group-matrix", style: "border-collapse:collapse;font-size:.85rem" },
      el("tr", {}, el("th", { style: "padding:.2rem .4rem;font-size:.75rem" }, "행 → 열"), ...people.map((p) => el("th", { style: "padding:.2rem .4rem" }, p.input.name))),
      ...people.map((p, i) => el("tr", {}, el("th", { style: "padding:.2rem .4rem;text-align:left" }, p.input.name),
        ...people.map((_, j) => (i === j
          ? el("td", { style: "text-align:center;color:var(--muted)" }, "-")
          : el("td", { style: `text-align:center;padding:.25rem .45rem;font-weight:700;${heat(dir[i][j].c.score)}` }, dir[i][j].c.score))))));
    $("#report").replaceChildren(
      section(`단체 궁합 · ${n}명, 결과 ${n * (n - 1)}개`,
        el("p", { class: "muted" }, `한 사람마다 나머지 ${n - 1}명과의 궁합을 그 사람 입장에서 모두 봅니다 (${n}×${n - 1} = ${n * (n - 1)}개). 줄을 누르면 왜 그런 점수인지 풀이가 열립니다.`),
        el("div", { class: "row" },
          el("button", { class: "btn small", type: "button", onclick: () => toggleAll(true) }, "풀이 모두 펼치기"),
          el("button", { class: "btn small", type: "button", onclick: () => toggleAll(false) }, "모두 접기"))),
      section("사람별 궁합 순위 (평균 점수)",
        el("p", { class: "muted" }, "나머지 사람 전체와의 평균 궁합이 높은 순서입니다."),
        ...byAvg.map((p) => el("div", { class: "compat-part" },
          el("span", { class: "pt" }, `${p.avg.toFixed(1)}점`),
          el("b", {}, `${medal(p.rank)} ${p.name}`),
          el("p", { style: "margin:.2rem 0 0" }, `제일 잘 맞는 사람: ${p.list[0].names.b}(${p.list[0].c.score}점) · 제일 안 맞는 사람: ${p.list[p.list.length - 1].names.b}(${p.list[p.list.length - 1].c.score}점)`)))),
      section(`최고의 짝 순위 · ${pairs.length}쌍`,
        el("p", { class: "muted" }, "두 사람을 한 쌍으로 묶어 점수가 높은 순서입니다."),
        ...pairs.map((p) => resultRow(`${p.names.a} ♥ ${p.names.b}`, p.rank, p.c))),
      ...per.map((p) => section(`${p.name}의 궁합 · ${p.list.length}명`,
        ...p.list.map((x) => resultRow(`${p.name} → ${x.names.b}`, x.rank, x.c)))),
      section("궁합 점수표", el("p", { class: "muted" }, "행의 사람 입장에서 열의 사람과 본 점수입니다."), el("div", { style: "overflow-x:auto" }, matrix)),
      el("p", { class: "muted" }, D.gunghap.texts.disclaimer));
  }

  // ---------- 시작 ----------
  const opt = store.get(OPT_KEY, null);
  if (opt) { $("#g-trueSolar").checked = opt.trueSolar; $("#g-jasiMode").value = opt.jasiMode; }
  $("#groupText").value = store.get(SAVE_KEY, null) ?? store.get("saju-input-v1-group", "") // 사주 페이지 탭 시절 저장값을 이어 받는다;
  $("#groupForm").addEventListener("submit", (e) => {
    e.preventDefault();
    $("#groupError").textContent = "";
    try {
      const people = readGroup();
      store.set(SAVE_KEY, $("#groupText").value);
      store.set(OPT_KEY, { trueSolar: $("#g-trueSolar").checked, jasiMode: $("#g-jasiMode").value });
      renderGroup(people);
      if (window.innerWidth < 860) $("#report").scrollIntoView({ behavior: "smooth" });
    } catch (err) {
      $("#groupError").textContent = err.message;
    }
  });

  window.Snapshot.attachBar($("#report"), (box) => Boolean(box.querySelector("section.panel h2")), () => {
    const h2 = $("#report section.panel h2");
    const title = h2 ? h2.textContent : "단체 궁합";
    return { title, nodes: [$("#report")], filename: "단체궁합" };
  });
})();
