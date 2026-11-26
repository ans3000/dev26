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

  const HEX = /^#?[0-9a-f]{6}$/i;
  const normHex = (v) => `#${String(v).trim().replace(/^#/, "").toLowerCase()}`;

  /** 넣은 RGB 색들. 칩을 누르면 뺀다. */
  function renderColors() {
    const chips = colors.map((c) => el("span", {
      class: "chip", title: `${V.colorInfo(c).name} 계열 · ${V.colorElement(c)} 기운 · 눌러서 빼기`,
      onclick() { colors = colors.filter((x) => x !== c); renderColors(); },
    }, el("i", { style: `display:inline-block;width:.8em;height:.8em;border-radius:50%;border:1px solid var(--line);vertical-align:-.05em;margin-right:.3em;background:${c}` }),
    `${c.toUpperCase()} ${V.colorInfo(c).name} · ${V.colorElement(c)} ✕`));
    $("#vt-colors").replaceChildren(...(chips.length ? chips : [el("span", { class: "muted" }, "아직 없음")]));
  }

  /** 팔레트에서 고른 색의 RGB 값과 오행을 옆에 보여 준다. */
  function showPicked() {
    const c = $("#vt-colorPick").value;
    const info = V.colorInfo(c);
    $("#vt-colorNow").textContent = `${c.toUpperCase()} · ${info.name} 계열 · ${info.element}`;
  }

  function addColor() {
    const c = normHex($("#vt-colorPick").value);
    if (!colors.includes(c)) colors = [...colors, c];
    renderColors();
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
      species: $("#vt-species").value, colors, flavorOn: $("#vt-flavor").checked,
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
    $("#vt-gender").value = ["남", "여", "무성"].includes(v.daewoonGender) ? v.daewoonGender : "여";
    $("#vt-species").value = VT.flavor_correction.species_element[v.species] ? v.species : "";
    $("#vt-flavor").checked = v.flavorOn !== false;
    // 예전 이름 칩('분홍' 등)은 버리고 RGB만 남긴다
    colors = (v.colors || []).filter((c) => HEX.test(c)).map(normHex);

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
    const au = r.audience;
    const stemLabel = (fs) => `${S.STEMS[fs][0]}${S.STEMS[fs][2]} 일간(${D.dayMaster[S.STEMS[fs][0]].image})`;
    const animals = (list) => list.map((b) => `${S.BRANCHES[b][3]}띠`).join(" · ") || "없음";
    blocks.push(section(`시청자 궁합 · 전체 시청자 ♥ ${name}`,
      el("div", { class: "compat-score" }, el("div", { class: "compat-ring", style: `--p:${au.overall}` }, el("b", {}, au.overall)),
        el("div", {},
          el("p", {}, el("b", {}, "전체 평균"), " — 60일주 시청자 모두와 일간·일지로 맞춰 본 평균 점수"),
          el("p", {}, el("b", {}, "찰떡 시청자"), ` — ${au.best.map((b) => `${stemLabel(b.stem)} ${b.score}점`).join(", ")}`),
          el("p", {}, el("b", {}, "티격태격 시청자"), ` — ${au.worst.map((b) => `${stemLabel(b.stem)} ${b.score}점`).join(", ")}`))),
      el("div", { style: "margin-top:.6rem" }, au.byStem.map((b) => el("div", { class: "bar-row", style: "grid-template-columns:5.5rem 1fr 3rem" },
        el("b", {}, `${S.STEMS[b.stem][0]}${S.STEMS[b.stem][2]} 일간`),
        el("div", { class: "bar" }, el("i", { style: `width:${b.score}%;background:${EL_COLOR[S.STEMS[b.stem][2]]}` })),
        el("span", {}, `${b.score}점`)))),
      el("p", {}, el("b", {}, "잘 맞는 띠"), ` — ${animals(au.zodiac.good)}`),
      el("p", {}, el("b", {}, "부딪히기 쉬운 띠"), ` — ${animals(au.zodiac.bad)}`),
      au.heal.length ? el("p", {}, el("b", {}, "기운 충전"), ` — ${au.heal.join("·")} 기운이 부족한 시청자에게 ${au.healText}`) : null,
      el("p", { class: "muted" }, "띠는 버튜버 연지 기준, 일간 유형은 시청자 사주의 일간(태어난 날의 천간)입니다.")));
    blocks.push(el("p", { class: "warn" }, `버튜버 프로필 기반 오락 콘텐츠입니다. ${r.disclaimer}`));
    $("#report").replaceChildren(...blocks);
  }

  // ---------- 시작 ----------
  fillOptions();
  writeInput(store.get(SAVE_KEY, null));
  syncMode();
  $("#vt-mode").addEventListener("change", syncMode);
  showPicked();
  $("#vt-colorPick").addEventListener("input", showPicked);
  $("#vt-colorAdd").addEventListener("click", addColor);
  $("#vtForm").addEventListener("submit", (e) => {
    e.preventDefault();
    $("#vtError").textContent = "";
    try {
      const input = readInput();
      const result = V.analyzeCharacter(input, D);
      store.set(SAVE_KEY, input);
      render(result);
      if (window.innerWidth < 860) $("#report").scrollIntoView({ behavior: "smooth" });
    } catch (err) {
      $("#vtError").textContent = err.message;
    }
  });
})();
