/* 가챠 시뮬레이터 화면. 로직은 gachasim-core.js. */
(function () {
  "use strict";
  const { $, el, store } = Common;
  const G = GachaSimCore;
  const KEY = "gachasim";
  const saved = store.get(KEY, {}) || {};
  const cfg = { game: saved.game || "wuwa", banner: saved.banner || "char", fast: !!saved.fast };
  const states = saved.states || {}; // "game:banner" → 상태
  const id = () => cfg.game + ":" + cfg.banner;
  const game = () => G.GAMES[cfg.game];
  const banner = () => game().banners[cfg.banner];
  const state = () => (states[id()] ||= G.newState());
  const save = () => {
    // 기록은 최고 등급 최근 200개만 남긴다
    for (const k in states) if (states[k].history.length > 200) states[k].history = states[k].history.slice(-200);
    store.set(KEY, { ...cfg, states });
  };

  const fmt = (n) => n.toLocaleString("ko-KR");
  const pct = (a, b) => (b ? ((a / b) * 100).toFixed(2) + "%" : "-");

  function card(r, b, g) {
    const name = r.kind === "topF" ? "당첨" : r.kind === "topS" ? "픽뚫" : "꽝";
    const cls = "gs-card " + r.tier + (r.kind === "topF" ? " feat" : "");
    const tag = r.tier === "top" ? (r.spark ? "천장 확정" : r.guaranteed ? "확정 당첨" : "") : "";
    return el("div", { class: cls },
      el("span", { class: "gs-star" }, g.tiers[r.tier]),
      el("span", { class: "gs-name" }, name),
      r.pity ? el("small", {}, r.pity + "회째") : "",
      tag ? el("em", {}, tag) : "");
  }

  function renderResults(results) {
    const box = $("#results");
    if (results.length > 10) {
      // 픽업까지: 최고·중간 등급만 보여 주고 나머지는 개수로
      const keep = results.filter((r) => r.tier === "top");
      box.replaceChildren(
        el("p", { class: "gs-sum" }, `${fmt(results.length)}회 뽑음 · 최고 등급 ${keep.length}개 · ${game().tiers.mid} ${results.filter((r) => r.tier === "mid").length}개`),
        el("div", { class: "gs-grid" }, ...keep.map((r) => card(r, banner(), game()))));
      return;
    }
    box.replaceChildren(el("div", { class: "gs-grid" }, ...results.map((r, i) => {
      const c = card(r, banner(), game());
      if (!cfg.fast) c.style.animationDelay = i * 70 + "ms";
      return c;
    })));
  }

  function render() {
    const g = game(), b = banner(), s = state(), t = b.top;
    $("#title").textContent = `${g.short} · ${b.label}`;
    $("#game").value = cfg.game; $("#banner").value = cfg.banner; $("#fast").checked = cfg.fast;
    $("#pull1").hidden = !!b.tenOnly;
    const cur = b.currency || g.currency, per = b.perPull || g.perPull;
    $("#status").textContent = `${g.tiers.top} 지금 확률 ${(G.rate(t, s.topPity + 1) * 100).toFixed(1)}%`;

    const rows = [
      ["천장", `${s.topPity} / ${t.hard}`],
      t.guarantee ? ["다음 " + g.tiers.top, s.topGuar ? "픽업 확정" : (t.featured >= 1 ? "100% 픽업" : `픽업 ${t.featured * 100}%`)] : ["픽업 확률", `${t.featured * 100}%`],
      t.spark ? [`${t.spark}회 확정`, s.sparkUsed || s.gotFeatured ? "사용함(이번 배너)" : `${s.bannerPulls} / ${t.spark}`] : null,
      b.mid.hard ? [`${g.tiers.mid} 확정까지`, `${b.mid.hard - s.midPity}회`] : null,
    ].filter(Boolean);
    const bar = el("div", { class: "gs-bar" }, el("i", { style: `width:${Math.min(100, (s.topPity / t.hard) * 100)}%` + (t.softStart && s.topPity >= t.softStart - 1 ? ";background:var(--danger)" : "") }));
    $("#pity").replaceChildren(bar, el("dl", { class: "gs-dl" }, ...rows.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)])));

    const c = s.counts, tops = c.topF + c.topS;
    $("#stats").replaceChildren(el("dl", { class: "gs-dl" },
      el("dt", {}, "총 뽑기"), el("dd", {}, `${fmt(s.total)}회`),
      el("dt", {}, cur), el("dd", {}, fmt(s.total * per)),
      el("dt", {}, `당첨 / ${g.tiers.top} 전체`), el("dd", {}, `${c.topF} / ${tops}`),
      el("dt", {}, `${g.tiers.top} 비율`), el("dd", {}, pct(tops, s.total)),
      el("dt", {}, `${g.tiers.mid}`), el("dd", {}, `${c.midF + c.midS} (${pct(c.midF + c.midS, s.total)})`),
      el("dt", {}, "당첨 1번당"), el("dd", {}, c.topF ? `${(s.total / c.topF).toFixed(1)}회` : "-")));

    $("#hist").replaceChildren(...s.history.slice().reverse().slice(0, 60).map((h) =>
      el("li", { class: h.featured ? "feat" : "" }, `${h.no}회째 · ${h.pity}회 만에 · ${h.featured ? "당첨" : "픽뚫"}${h.spark ? " (확정)" : ""}`)));
    $("#notes").replaceChildren(...g.notes.map((n) => el("li", {}, n)),
      el("li", { class: "muted" }, "소프트 천장(확률 상승 구간)은 공식 공개가 없어 커뮤니티 집계와 공식 종합 확률에 맞춘 추정값입니다."));
  }

  function run(fn) {
    const r = fn(state());
    states[id()] = r.state;
    save(); renderResults(r.results); render();
    const top = r.results.filter((x) => x.tier === "top");
    if (top.some((x) => x.kind === "topF")) Common.toast?.("🎉 당첨!");
  }

  $("#pull1").onclick = () => run((s) => G.pull(s, banner(), 1));
  $("#pull10").onclick = () => run((s) => G.pull(s, banner(), 10));
  $("#pullF").onclick = () => run((s) => G.pullUntilFeatured(s, banner()));
  $("#game").onchange = (e) => { cfg.game = e.target.value; save(); $("#results").replaceChildren(); render(); };
  $("#banner").onchange = (e) => { cfg.banner = e.target.value; save(); $("#results").replaceChildren(); render(); };
  $("#fast").onchange = (e) => { cfg.fast = e.target.checked; save(); };
  $("#bannerBtn").onclick = () => { states[id()] = G.newBanner(state(), cfg.game, cfg.banner); save(); render(); Common.toast?.("새 배너로 넘어갔습니다"); };
  $("#resetBtn").onclick = () => { if (!confirm("이 게임·배너의 기록을 모두 지울까요?")) return; states[id()] = G.newState(); save(); $("#results").replaceChildren(); render(); };
  render();
})();
