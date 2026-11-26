/* 사주 화면: 입력을 읽어 SajuCore로 계산하고 보고서를 그린다. */
(function () {
  "use strict";
  const { el, $, store } = Common;
  const S = SajuCore;
  const D = window.SAJU_DATA;
  const SAVE_KEY = "saju-input-v1";
  const POS_LABEL = { hour: "시주", day: "일주", month: "월주", year: "연주" };
  const ORDER = ["hour", "day", "month", "year"]; // 전통 표기는 오른쪽에서 왼쪽: 시 일 월 연

  // ---------- 입력 ----------
  // 두 사람 입력 칸은 id 앞에 붙는 글자(prefix)만 다르다: 나 = "", 상대 = "p-"
  const field = (prefix, id) => $(`#${prefix}${id}`);
  const radio = (prefix, name) => document.querySelector(`input[name="${prefix}${name}"]:checked`).value;

  function fillCities(prefix) {
    const select = field(prefix, "city");
    for (const [name, lon] of Object.entries(D.cities)) select.append(el("option", { value: lon }, `${name} (동경 ${lon}°)`));
    select.append(el("option", { value: "135" }, "기타 / 해외 (보정 없음, 동경 135°)"));
  }

  function readPerson(prefix) {
    const unknownTime = field(prefix, "unknownTime").checked;
    const time = field(prefix, "time").value || "12:00";
    const [h, m] = time.split(":").map(Number);
    return {
      name: field(prefix, "name").value.trim(),
      gender: radio(prefix, "gender"), calendar: radio(prefix, "cal"), leap: field(prefix, "leap").checked,
      year: Number(field(prefix, "year").value), month: Number(field(prefix, "month").value), day: Number(field(prefix, "day").value),
      hour: unknownTime ? null : h, minute: unknownTime ? null : m, unknownTime, time,
      longitude: Number(field(prefix, "city").value),
      // 계산 옵션은 두 사람이 같이 쓴다
      trueSolar: $("#trueSolar").checked, jasiMode: $("#jasiMode").value,
    };
  }

  function writePerson(prefix, v) {
    if (!v) return;
    field(prefix, "name").value = v.name || "";
    document.querySelector(`input[name="${prefix}gender"][value="${v.gender}"]`).checked = true;
    document.querySelector(`input[name="${prefix}cal"][value="${v.calendar}"]`).checked = true;
    field(prefix, "leap").checked = v.leap;
    field(prefix, "year").value = v.year; field(prefix, "month").value = v.month; field(prefix, "day").value = v.day;
    field(prefix, "time").value = v.time || "12:00"; field(prefix, "unknownTime").checked = v.unknownTime;
    field(prefix, "city").value = String(v.longitude);
    if (!prefix) { $("#trueSolar").checked = v.trueSolar; $("#jasiMode").value = v.jasiMode; }
  }

  function syncForm() {
    for (const prefix of ["", "p-"]) {
      field(prefix, "leapWrap").classList.toggle("hidden", radio(prefix, "cal") !== "lunar");
      field(prefix, "time").disabled = field(prefix, "unknownTime").checked;
    }
  }

  // ---------- 계산 ----------
  function analyze(input) {
    if (input.year < 1901 || input.year > 2099) throw new Error("1901~2099년만 계산할 수 있습니다");
    const solar = input.calendar === "lunar"
      ? S.lunarToSolar(input.year, input.month, input.day, input.leap, D.lunarMonths)
      : validSolar(input);
    const pillars = S.calcPillars({ ...input, ...solar }, D);
    const idx = pillars.indexes;
    return {
      input, solar, pillars,
      lunar: S.solarToLunar(solar.year, solar.month, solar.day, D.lunarMonths),
      counts: S.elementCounts(idx),
      ys: S.yongsin(idx),
      sinsal: S.sinsal(idx, D.sinsalRules),
      daewoon: S.daewoon(pillars, input.gender, D),
    };
  }

  function validSolar({ year, month, day }) {
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) throw new Error("없는 날짜입니다");
    return { year, month, day };
  }

  // ---------- 보고서 ----------
  const section = (title, ...children) => el("section", { class: "panel" }, el("h2", {}, title), ...children);
  const elOfStem = (i) => S.STEMS[i % 10][2];
  const elOfBranch = (i) => S.BRANCHES[i % 12][2];

  function wongukTable(r) {
    const idx = r.pillars.indexes;
    const dayStem = idx.day % 10;
    const cell = (pos, fn) => el("td", { class: "sub" }, idx[pos] === null ? "" : fn(idx[pos]));
    const charCell = (pos, isStem) => {
      if (idx[pos] === null) return el("td", { class: "char", style: "border:1px dashed var(--line)" }, "?", el("small", {}, "미상"));
      const item = isStem ? S.STEMS[idx[pos] % 10] : S.BRANCHES[idx[pos] % 12];
      return el("td", { class: `char el-${item[2]}` }, item[1], el("small", {}, `${item[0]} · ${item[2]}`));
    };
    const rows = [
      el("tr", {}, ORDER.map((p) => el("th", {}, POS_LABEL[p]))),
      el("tr", {}, ORDER.map((p) => cell(p, (i) => (p === "day" ? "일간(나)" : S.tenGod(dayStem, i % 10))))),
      el("tr", {}, ORDER.map((p) => charCell(p, true))),
      el("tr", {}, ORDER.map((p) => charCell(p, false))),
      el("tr", {}, ORDER.map((p) => cell(p, (i) => S.tenGod(dayStem, S.mainHidden(i % 12))))),
      el("tr", {}, ORDER.map((p) => cell(p, (i) => S.twelveStage(dayStem, i % 12)))),
      el("tr", {}, ORDER.map((p) => cell(p, (i) => `지장간 ${S.HIDDEN[i % 12].map(([s]) => S.STEMS[s][0]).join("")}`))),
    ];
    return el("table", { class: "wonguk" }, rows);
  }

  function summary(r) {
    const { input, solar, lunar, pillars } = r;
    const animal = S.BRANCHES[pillars.indexes.year % 12][3];
    const timeText = input.unknownTime ? "시간 모름" : input.time;
    const items = [
      ["양력", `${solar.year}-${String(solar.month).padStart(2, "0")}-${String(solar.day).padStart(2, "0")} ${timeText}`],
      ["음력", lunar ? `${lunar.year}년 ${lunar.leap ? "윤" : ""}${lunar.month}월 ${lunar.day}일` : "-"],
      ["띠", `${animal}띠 — ${D.zodiac[animal] || ""}`],
      ["시간 보정", `${input.trueSolar ? `진태양시(경도 ${input.longitude}°)` : "보정 없음"} · UTC+${formatOffset(pillars.offset)}${pillars.offset !== 9 ? " (서머타임/옛 표준시 반영)" : ""}`],
    ];
    const box = el("dl", { class: "kv" }, items.flatMap(([k, v]) => [el("dt", {}, k), el("dd", {}, v)]));
    const parts = [box];
    if (pillars.boundaryWarning) {
      parts.push(el("p", { class: "warn" }, `${pillars.boundaryWarning.jeol} 절입 시각과 ${Math.abs(pillars.boundaryWarning.minutes)}분 차이입니다. 월주(입춘이면 연주도)가 바뀔 수 있어 한국천문연구원 절기 시각으로 다시 확인하세요.`));
    }
    if (input.unknownTime) parts.push(el("p", { class: "warn" }, "시주가 없으면 자녀운·말년운·대운 시작 나이의 정확도가 떨어집니다."));
    return parts;
  }

  const formatOffset = (h) => `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}`;

  function personality(r) {
    const idx = r.pillars.indexes;
    const dm = D.dayMaster[S.STEMS[idx.day % 10][0]];
    const ilju = D.ilju[idx.day];
    return [
      el("p", {}, el("b", {}, `일간 ${S.STEMS[idx.day % 10][0]}(${S.STEMS[idx.day % 10][1]}) — ${dm.image}`)),
      el("p", {}, `장점: ${dm.strength}`), el("p", {}, `주의: ${dm.weakness}`),
      el("p", {}, `어울리는 일: ${dm.fit.join(", ")}`),
      el("p", {}, el("b", {}, `일주 ${ilju.name}(${S.ganjiHanja(idx.day)}) — ${ilju.keyword}`)),
      el("p", {}, ilju.text),
      el("p", { class: "muted" }, `납음 ${ilju.napeum} · 일지 십신 ${ilju.day_branch_ten_god} · 12운성 ${ilju.twelve_stage}`),
    ];
  }

  const EL_COLOR = { 목: "#3f9a4f", 화: "#d9483b", 토: "#d8a73a", 금: "#a7a9b0", 수: "#24334a" };
  function elements(r) {
    const total = Object.values(r.counts).reduce((a, b) => a + b, 0);
    const bars = S.ELEMENTS.map((e) => el("div", { class: "bar-row" },
      el("b", {}, e), el("div", { class: "bar" }, el("i", { style: `width:${(r.counts[e] / total) * 100}%;background:${EL_COLOR[e]}` })),
      el("span", {}, `${r.counts[e]}개`)));
    const notes = S.ELEMENTS.flatMap((e) => {
      if (r.counts[e] >= 3) return [el("p", {}, `${e} 과다: ${D.elementBalance[e].excess}`)];
      if (r.counts[e] === 0) return [el("p", {}, `${e} 부족: ${D.elementBalance[e].lack}`)];
      return [];
    });
    return [...bars, ...(notes.length ? notes : [el("p", { class: "muted" }, "크게 넘치거나 빠진 오행이 없습니다.")])];
  }

  function tenGodGroups(r) {
    const g = r.ys.strength.groups;
    const total = Object.values(g).reduce((a, b) => a + b, 0);
    const meaning = { 비겁: "나·동료", 식상: "표현·재능", 재성: "재물·현실", 관성: "직장·규칙", 인성: "학문·도움" };
    return Object.entries(g).map(([k, v]) => el("div", { class: "bar-row", style: "grid-template-columns:5.5rem 1fr 3.2rem" },
      el("b", {}, `${k}`, el("span", { class: "muted" }, ` ${meaning[k]}`)), el("div", { class: "bar" }, el("i", { style: `width:${(v / total) * 100}%;background:var(--accent)` })),
      el("span", {}, `${Math.round((v / total) * 100)}%`)));
  }

  function sinsalList(r) {
    if (!r.sinsal.length) return [el("p", { class: "muted" }, "두드러진 신살이 없습니다.")];
    return r.sinsal.map((s) => el("p", {}, el("b", {}, s.name), ` (${s.where.map((p) => POS_LABEL[p]).join(", ")}) — ${D.sinsalText[s.name] || ""}`));
  }

  function strengthBlock(r) {
    const { strength: st, gyeokguk: gk, johu: jh, eokbu } = r.ys;
    const flags = [["득령", st.deukryeong], ["득지", st.deukji], ["득세", st.deukse], ["통근", st.rooted]];
    return [
      el("p", {}, el("b", {}, `${st.level}`), ` — 나를 돕는 기운 비율 ${Math.round(st.ratio * 100)}%`),
      el("div", { class: "tag-list" }, flags.map(([k, v]) => el("span", {}, `${k} ${v ? "○" : "×"}`))),
      el("p", {}, el("b", {}, `격국: ${gk.normal}`), ` — ${D.gyeokgukMeaning[gk.normal] || ""}`),
      gk.special.length ? el("p", { class: "muted" }, `특수격 후보: ${gk.special.map((s) => s.name).join(", ")}`) : null,
      el("p", {}, `조후(${jh.season}생): ${jh.element} 기운(${jh.stems}) — ${jh.reason}${jh.urgent ? " · 조후가 급한 계절" : ""}`),
      el("p", {}, `억부: ${eokbu.method} → ${eokbu.group}(${eokbu.element})`),
      el("p", {}, el("b", {}, `용신 후보 오행: ${r.ys.element}`)),
    ];
  }

  function daewoonBlock(r) {
    const thisYear = new Date().getFullYear();
    const dw = r.daewoon;
    const cards = dw.list.map((d) => el("div", { class: thisYear >= d.year && thisYear < d.year + 10 ? "now" : "" },
      el("span", {}, `${d.age}세~`), el("b", {}, S.ganjiHanja(d.idx)), el("span", {}, d.name)));
    return [el("p", { class: "muted" }, `${dw.direction} · 대운 시작 약 ${dw.startAgeExact.toFixed(1)}세 (출생 후 절입까지 날수 ÷ 3)`), el("div", { class: "daewoon" }, cards)];
  }

  /** 올해 · 내년 · 내후년 운세 카드. */
  function yearsBlock(r) {
    const thisYear = new Date().getFullYear();
    const cards = [0, 1, 2].map((offset) => {
      const f = S.yearFortune(r.pillars.indexes, thisYear + offset, r.ys.element, r.daewoon);
      const label = ["올해", "내년", "내후년"][offset];
      return el("div", { class: `year-card${offset === 0 ? " now" : ""}` },
        el("h3", {}, `${label} · ${f.year}년 ${f.name}(${f.hanja})`),
        el("div", { class: "stars", title: `흐름 점수 ${f.score}` }, "★".repeat(f.stars) + "☆".repeat(5 - f.stars)),
        el("p", { style: "margin:.3rem 0" }, el("b", {}, `${f.stemGod} · ${f.branchGod}`), ` — ${f.text}`),
        el("p", { class: "muted", style: "margin:0" }, `${D.tenGods[f.stemGod].meaning}`),
        el("ul", {}, (f.notes.length ? f.notes : ["큰 충돌 없이 무난한 흐름"]).map((n) => el("li", {}, n))),
        el("p", { class: "muted", style: "margin:.4rem 0 0;font-size:.82rem" }, `${f.daewoon ? `대운 ${f.daewoon} 안에서 · ` : ""}${f.samjae ? `${f.samjae} · ` : ""}입춘(2월 4일 무렵)부터 바뀝니다`));
    });
    return [el("div", { class: "year-cards" }, cards),
      el("p", { class: "muted" }, "별점은 그해 오행과 용신, 일지와의 합·충·형, 삼재를 단순 합산한 흐름 참고용입니다.")];
  }

  function luckyBlock(r) {
    const info = D.elementsInfo[r.ys.element];
    return [el("dl", { class: "kv" },
      el("dt", {}, "용신 오행"), el("dd", {}, `${r.ys.element}(${info.hanja})`),
      el("dt", {}, "색"), el("dd", {}, info.color.join(", ")),
      el("dt", {}, "방향"), el("dd", {}, info.direction),
      el("dt", {}, "숫자"), el("dd", {}, info.number.join(", ")),
      el("dt", {}, "키워드"), el("dd", {}, info.keyword.join(", ")))];
  }

  function renderReport(r) {
    const title = r.input.name ? `${r.input.name}님의 사주` : "사주 원국";
    $("#report").replaceChildren(
      section(title, wongukTable(r), ...summary(r)),
      section("성격 (일간 · 일주)", ...personality(r)),
      section("오행 분포", ...elements(r)),
      section("십신 분포", ...tenGodGroups(r)),
      section("신살", ...sinsalList(r)),
      section("신강·신약 · 격국 · 용신", ...strengthBlock(r)),
      section("대운 흐름", ...daewoonBlock(r)),
      section("올해 · 내년 · 내후년 운세", ...yearsBlock(r)),
      section("행운의 색 · 방향 · 숫자", ...luckyBlock(r)),
      el("p", { class: "muted" }, D.disclaimer));
  }

  // 버튜버 화면(vtuber-app.js)이 같은 표·칸 모양을 쓰도록 꺼내 둔다
  window.SajuView = { section, wongukTable, elementsBars: (counts) => elements({ counts }), readSavedMe: () => store.get(SAVE_KEY, null), analyze };

  // ---------- 궁합 ----------
  function renderCompat(me, partner) {
    const names = { a: me.input.name || "나", b: partner.input.name || "상대" };
    const c = S.compatibility(me.pillars.indexes, partner.pillars.indexes, D.gunghap, names);
    const pillarsText = (r) => ORDER.filter((p) => r.pillars.indexes[p] !== null).reverse()
      .map((p) => S.ganjiName(r.pillars.indexes[p])).join(" ");
    const thisYear = new Date().getFullYear();
    const together = [0, 1].map((offset) => {
      const year = thisYear + offset;
      const fa = S.yearFortune(me.pillars.indexes, year, me.ys.element, me.daewoon);
      const fb = S.yearFortune(partner.pillars.indexes, year, partner.ys.element, partner.daewoon);
      return el("p", {}, el("b", {}, `${year}년 ${fa.name}`), ` — ${names.a}: ${fa.stemGod}(${"★".repeat(fa.stars)}) · ${names.b}: ${fb.stemGod}(${"★".repeat(fb.stars)})`);
    });
    $("#report").replaceChildren(
      section(`${names.a} ♥ ${names.b} 궁합`,
        el("div", { class: "compat-score" },
          el("div", { class: "compat-ring", style: `--p:${c.score}` }, el("b", {}, c.score)),
          el("div", {}, el("h2", { style: "margin:0" }, c.grade), el("p", {}, c.summary),
            el("p", { class: "muted" }, `${names.a}: ${pillarsText(me)} · ${names.b}: ${pillarsText(partner)}`)))),
      section("항목별 풀이", el("p", { class: "muted" }, `기본 ${c.base}점에서 더하고 뺍니다.`),
        ...c.parts.map((part) => el("div", { class: `compat-part ${part.score > 0 ? "plus" : part.score < 0 ? "minus" : ""}` },
          el("span", { class: "pt" }, `${part.score > 0 ? "+" : ""}${Math.round(part.score * 10) / 10}`),
          el("b", {}, part.part), part.relation ? el("span", { class: "muted" }, ` ${part.relation}`) : null,
          el("p", { style: "margin:.2rem 0 0" }, part.text)))),
      section("두 사람 오행", ...S.ELEMENTS.map((e) => el("div", { class: "bar-row", style: "grid-template-columns:2.5rem 1fr 1fr" },
        el("b", {}, e), el("span", {}, `${names.a} ${"●".repeat(c.counts.a[e]) || "-"}`), el("span", {}, `${names.b} ${"●".repeat(c.counts.b[e]) || "-"}`)))),
      section("올해 · 내년 두 사람 흐름", ...together),
      el("p", { class: "muted" }, D.gunghap.texts.disclaimer));
  }

  // ---------- 시작 ----------
  const MODES = ["saju", "compat", "vtuber"];
  let mode = MODES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "saju";
  function setMode(next) {
    mode = next;
    $("#sajuForm").classList.toggle("hidden", mode === "vtuber");
    $("#vtForm").classList.toggle("hidden", mode !== "vtuber");
    document.querySelectorAll("#sajuTabs button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    $("#partnerBox").classList.toggle("hidden", mode !== "compat");
    $("#formTitle").textContent = mode === "compat" ? "내 출생 정보" : "출생 정보";
    $("#submitBtn").textContent = mode === "compat" ? "궁합 보기" : "사주 보기";
    history.replaceState(null, "", mode === "saju" ? "#" : `#${mode}`);
  }

  fillCities("");
  fillCities("p-");
  writePerson("", store.get(SAVE_KEY, null));
  writePerson("p-", store.get(`${SAVE_KEY}-partner`, null));
  syncForm();
  setMode(mode);
  document.querySelectorAll("#sajuTabs button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
  $("#sajuForm").addEventListener("change", syncForm);
  $("#sajuForm").addEventListener("submit", (e) => {
    e.preventDefault();
    $("#formError").textContent = "";
    try {
      const meInput = readPerson("");
      const me = analyze(meInput);
      store.set(SAVE_KEY, meInput);
      if (mode === "compat") {
        const partnerInput = readPerson("p-");
        let partner;
        try { partner = analyze(partnerInput); } catch (err) { throw new Error(`상대: ${err.message}`); }
        store.set(`${SAVE_KEY}-partner`, partnerInput);
        renderCompat(me, partner);
      } else {
        renderReport(me);
      }
      if (window.innerWidth < 860) $("#report").scrollIntoView({ behavior: "smooth" });
    } catch (err) {
      $("#formError").textContent = err.message;
    }
  });

  // 결과(내 사주·궁합·버튜버)가 그려지면 위에 이미지 저장·복사 버튼을 붙인다
  window.Snapshot.attachBar($("#report"), (box) => Boolean(box.querySelector("section.panel h2")), () => {
    const h2 = $("#report section.panel h2");
    const title = h2 ? h2.textContent : "사주 결과";
    return { title, nodes: [$("#report")], filename: `사주_${title}` };
  });
})();
