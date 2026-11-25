/* 버튜버 사주 화면. 계산은 VtuberCore, 표·칸 모양은 saju-app.js의 SajuView를 같이 쓴다. */
(function () {
  "use strict";
  const { el, $, store } = Common;
  const S = SajuCore;
  const V = VtuberCore;
  const D = window.SAJU_DATA;
  const VT = D.vtuber;
  const { section, wongukTable } = window.SajuView;
  const SAVE_KEY = "saju-vtuber-v1";
  const EL_COLOR = { 목: "#3f9a4f", 화: "#d9483b", 토: "#d8a73a", 금: "#a7a9b0", 수: "#24334a" };
  let colors = [];

  // ---------- 입력 ----------
  function fillOptions() {
    const species = $("#vt-species");
    species.append(el("option", { value: "" }, "선택 안 함"));
    // 인간·이세계 / 동물·수인 / 인외 묶음으로 보여 준다
    const groups = new Map();
    for (const [name, sp] of Object.entries(VT.flavor_correction.species_element)) {
      const g = sp.group || "기타";
      if (!groups.has(g)) groups.set(g, el("optgroup", { label: g }));
      groups.get(g).append(el("option", { value: name }, name));
    }
    species.append(...groups.values());
    renderColors();
  }

  function renderColors() {
    $("#vt-colors").replaceChildren(...Object.entries(VT.flavor_correction.color_element).map(([c, e]) => el("span", {
      class: `chip${colors.includes(c) ? " on" : ""}`, title: `${e} 기운`,
      onclick() { colors = colors.includes(c) ? colors.filter((x) => x !== c) : [...colors, c]; renderColors(); },
    }, c)));
  }

  const num = (id) => ($(id).value === "" ? null : Number($(id).value));

  function readInput() {
    const name = $("#vt-name").value.trim();
    if (!name) throw new Error("버튜버 이름을 넣어 주세요");
    const [bh, bm] = $("#vt-time").value ? $("#vt-time").value.split(":").map(Number) : [null, null];
    let debut = null;
    if ($("#vt-debutDate").value) {
      const [y, m, d] = $("#vt-debutDate").value.split("-").map(Number);
      const [h, mi] = ($("#vt-debutTime").value || "20:00").split(":").map(Number);
      debut = { year: y, month: m, day: d, hour: h, minute: mi };
    }
    return {
      name, mode: $("#vt-mode").value, month: num("#vt-month"), day: num("#vt-day"),
      birthYear: num("#vt-year"), loreAge: num("#vt-age"), ageFixed: $("#vt-ageFixed").checked,
      birthHour: bh, birthMinute: bm, debut, daewoonGender: $("#vt-gender").value,
      species: $("#vt-species").value, colors, flavorOn: $("#vt-flavor").checked, withFan: $("#vt-fan").checked,
      // 저장·복원용 원래 값
      raw: { time: $("#vt-time").value, debutDate: $("#vt-debutDate").value, debutTime: $("#vt-debutTime").value },
    };
  }

  function writeInput(v) {
    if (!v) return;
    $("#vt-name").value = v.name || ""; $("#vt-mode").value = v.mode || "character";
    $("#vt-month").value = v.month ?? ""; $("#vt-day").value = v.day ?? "";
    $("#vt-year").value = v.birthYear ?? ""; $("#vt-age").value = v.loreAge ?? ""; $("#vt-ageFixed").checked = Boolean(v.ageFixed);
    $("#vt-time").value = v.raw?.time || ""; $("#vt-debutDate").value = v.raw?.debutDate || ""; $("#vt-debutTime").value = v.raw?.debutTime || "20:00";
    // 예전에 저장된 종족이 목록에서 바뀌었으면(예: '엘프·정령·요정') 선택 안 함으로 둔다
    $("#vt-gender").value = v.daewoonGender || "여";
    $("#vt-species").value = VT.flavor_correction.species_element[v.species] ? v.species : "";
    $("#vt-flavor").checked = v.flavorOn !== false; $("#vt-fan").checked = v.withFan !== false;
    colors = v.colors || [];
    renderColors();
  }

  /** 데뷔 사주는 생일 칸을 쓰지 않으므로 흐리게 한다. */
  function syncMode() {
    document.querySelectorAll(".vt-birth").forEach((row) => row.classList.toggle("dim", $("#vt-mode").value === "debut"));
  }

  // ---------- 보고서 ----------
  const pillarText = (idx) => ["year", "month", "day", "hour"].map((k) => (idx[k] === null ? "?" : S.ganjiName(idx[k]))).join(" ");

  function elementBars(r) {
    const after = r.flavor ? r.flavor.after : null;
    const total = Object.values(after || r.counts).reduce((a, b) => a + b, 0);
    const rows = S.ELEMENTS.map((e) => el("div", { class: "bar-row", style: "grid-template-columns:2.5rem 1fr 6rem" },
      el("b", {}, e),
      el("div", { class: "bar" }, el("i", { style: `width:${((after ? after[e] : r.counts[e]) / total) * 100}%;background:${EL_COLOR[e]}` })),
      el("span", {}, after && after[e] !== r.counts[e] ? `${r.counts[e]} → ${after[e].toFixed(2)}` : `${r.counts[e]}개`)));
    const notes = r.flavor && r.flavor.reasons.length ? [el("p", { class: "muted" }, `연출 보정: ${r.flavor.reasons.join(" · ")}`)] : [];
    return [...rows, ...notes];
  }

  function render(r) {
    const dm = D.dayMaster[S.STEMS[r.idx.day % 10][0]];
    const name = r.input.name;
    const blocks = [
      section(`${name}의 버튜버 사주`,
        el("p", { class: "vt-summary" }, `「${r.concept.keyword}」 · ${dm.image}의 기운 · 추천 콘텐츠: ${r.content.list[0]}`),
        wongukTable({ pillars: { indexes: r.idx } }),
        el("p", { class: "muted" }, `계산한 날짜: ${r.birth.year}-${V.pad(r.birth.month)}-${V.pad(r.birth.day)}${r.birth.hour !== null ? ` ${V.pad(r.birth.hour)}:${V.pad(r.birth.minute)}` : ""} · 경도 보정 없음`),
        r.birth.flags.length ? el("ul", { class: "muted vt-flags" }, r.birth.flags.map((f) => el("li", {}, f))) : null),
      section("일간 성격",
        el("p", {}, el("b", {}, `일간 ${S.STEMS[r.idx.day % 10][0]}(${S.STEMS[r.idx.day % 10][1]}) — ${dm.image}`)),
        el("p", {}, `장점: ${dm.strength}`), el("p", {}, `주의: ${dm.weakness}`),
        el("p", {}, `일주 ${D.ilju[r.idx.day].name} — ${D.ilju[r.idx.day].keyword}. ${D.ilju[r.idx.day].text}`)),
      section(r.flavor ? "오행 (보정 전 → 후)" : "오행", ...elementBars(r)),
      section("방송 스타일 · 추천 콘텐츠 · 컨셉",
        el("p", {}, el("b", {}, `방송 스타일 (${r.style.group})`), ` — ${r.style.text}`),
        el("p", {}, el("b", {}, `추천 콘텐츠 (${r.content.element} 기운)`), ` — ${r.content.list.join(", ")}`),
        el("p", {}, el("b", {}, `컨셉 키워드 (일지 12운성 ${r.concept.stage})`), ` — ${r.concept.keyword}`)),
    ];
    if (r.debutPillars) {
      const debutDm = D.dayMaster[S.STEMS[r.debutPillars.day % 10][0]];
      blocks.push(section("데뷔 사주 (채널의 성격)",
        el("p", {}, `${pillarText(r.debutPillars)} — 채널 일간 ${S.STEMS[r.debutPillars.day % 10][0]}(${debutDm.image}): ${debutDm.strength}`)));
    }
    if (r.anniversary) {
      const a = r.anniversary;
      const f = a.fortune;
      blocks.push(section(`다음 기념일 활동운 · ${a.year}년 ${a.month}월 ${a.day}일 (${a.nth}주년)`,
        el("p", {}, el("b", {}, `${f.year}년 ${f.name}`), ` ${"★".repeat(f.stars)}${"☆".repeat(5 - f.stars)} — ${f.stemGod}: ${f.text}`),
        el("p", {}, `기념일 달 ${a.monthName}월 — ${a.monthGod}: ${D.tenGods[a.monthGod].meaning}`),
        el("ul", {}, (f.notes.length ? f.notes : ["큰 충돌 없이 무난한 흐름"]).map((n) => el("li", {}, n)))));
    }
    blocks.push(section(`대운 흐름 (${r.dw.direction})`, el("div", { class: "daewoon" },
      r.dw.list.slice(0, 8).map((d) => el("div", {}, el("span", {}, r.input.mode === "debut" ? `활동 ${d.age}년차~` : `${d.age}세~`), el("b", {}, S.ganjiHanja(d.idx)), el("span", {}, d.name))))));
    if (r.fan) {
      blocks.push(section(`팬 궁합 · 나 ♥ ${name}`,
        el("div", { class: "compat-score" }, el("div", { class: "compat-ring", style: `--p:${r.fan.score}` }, el("b", {}, r.fan.score)),
          el("div", {}, r.fan.parts.length ? r.fan.parts.map((p) => el("p", {}, el("b", {}, `${p.part} ${p.score > 0 ? "+" : ""}${p.score}`), ` ${p.text}`)) : el("p", {}, "두드러진 관계는 없지만 무난한 사이")))));
    } else if (r.input.withFan) {
      blocks.push(el("p", { class: "muted" }, "팬 궁합을 보려면 '내 사주' 탭에서 내 정보를 넣고 한 번 '사주 보기'를 눌러 주세요."));
    }
    blocks.push(el("p", { class: "warn" }, `버튜버 프로필 기반 오락 콘텐츠입니다. ${r.disclaimer}`));
    $("#report").replaceChildren(...blocks);
  }

  // ---------- 시작 ----------
  fillOptions();
  writeInput(store.get(SAVE_KEY, null));
  syncMode();
  $("#vt-mode").addEventListener("change", syncMode);
  $("#vtForm").addEventListener("submit", (e) => {
    e.preventDefault();
    $("#vtError").textContent = "";
    try {
      const input = readInput();
      let fanIdx = null;
      const me = window.SajuView.readSavedMe();
      if (input.withFan && me) fanIdx = window.SajuView.analyze(me).pillars.indexes;
      const result = V.analyzeCharacter(input, D, { fanIdx });
      store.set(SAVE_KEY, input);
      render(result);
      if (window.innerWidth < 860) $("#report").scrollIntoView({ behavior: "smooth" });
    } catch (err) {
      $("#vtError").textContent = err.message;
    }
  });
})();
