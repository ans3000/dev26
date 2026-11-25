/*
 * 버튜버·RP 캐릭터 사주(순수 로직). 규칙은 saju-data/json/vtuber_rp_saju.json 을 따른다.
 * - 캐릭터 뒤의 실제 인물 정보는 받지 않는다. 공식 설정 생일·나이·데뷔 시각만 쓴다.
 * - 캐릭터 출생지는 가상이라 경도 보정(진태양시)을 끈다.
 */
(function (root) {
  "use strict";
  const S = root.SajuCore || (typeof require !== "undefined" ? require("./saju-core.js") : null);

  const pad = (n) => String(n).padStart(2, "0");
  const mod = (n, m) => ((n % m) + m) % m;
  const MIN_YEAR = 1901; // 절기·음력 표가 덮는 범위
  const MAX_YEAR = 2099;
  const isLeap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

  /**
   * 입력 → 사주를 낼 날짜·시각. 빈 값은 missing_data_rules대로 채우고, 무엇을 채웠는지 flags에 남긴다.
   * input: { mode, month, day, birthYear, loreAge, ageFixed, refYear, birthHour, birthMinute, debut:{year,month,day,hour,minute} }
   */
  function resolveBirth(input) {
    const flags = [];
    const debut = input.debut;
    if (input.mode === "debut") {
      if (!debut) throw new Error("데뷔 사주는 데뷔 일시가 필요합니다");
      return { ...debut, flags: ["데뷔 순간을 '채널이 태어난 순간'으로 봄"] };
    }
    let { month, day } = input;
    if (!month || !day) {
      if (!debut) throw new Error("설정 생일이나 데뷔 일시 중 하나는 있어야 합니다");
      ({ month, day } = debut);
      flags.push("설정 생일이 없어 데뷔 날짜를 생일로 사용");
    }
    const year = resolveYear(input, month, day, flags);
    if (month === 2 && day === 29 && !isLeap(year)) { day = 28; flags.push("2월 29일 → 평년이라 2월 28일 사용"); }
    else if (day > lastDay(year, month)) { day = lastDay(year, month); flags.push(`없는 날짜 → ${month}월 ${day}일로 보정`); }

    let hour = null;
    let minute = null;
    if (input.birthHour !== null && input.birthHour !== undefined) { hour = input.birthHour; minute = input.birthMinute || 0; }
    else if (input.mode === "hybrid" && debut) { hour = debut.hour; minute = debut.minute; flags.push("시주는 데뷔 방송 시각으로 채움(하이브리드)"); }
    else flags.push("설정 시각이 없어 시주 없이 삼주로 봄");
    return { year, month, day, hour, minute, flags };
  }

  /** 출생 연도: 설정 연도 → 설정 나이 역산 → 데뷔 연도 순서. */
  function resolveYear(input, month, day, flags) {
    if (input.birthYear) return input.birthYear;
    const debut = input.debut;
    const age = input.loreAge;
    if (age !== null && age !== undefined && age !== "") {
      const ref = input.ageFixed || !input.refYear ? (debut ? debut.year : input.refYear) : input.refYear;
      if (!ref) throw new Error("설정 나이를 쓰려면 데뷔 일시나 기준 연도가 필요합니다");
      const whole = Math.trunc(age);
      let year = ref - whole;
      // 보통 나이면 기준일(데뷔일)에 생일이 아직 안 지났을 때 1년 더 뺀다.
      // 200세 이상은 데이터 규칙대로 '기준 연도 - (나이 mod 60)'만 쓴다(예: 2024년 1000살 → 1984)
      const birthdayNotYet = debut && ref === debut.year && (month > debut.month || (month === debut.month && day > debut.day));
      if (Math.abs(whole) < 200 && birthdayNotYet) year -= 1;
      if (year >= MIN_YEAR && year <= MAX_YEAR) {
        flags.push(`${input.ageFixed ? "나이 고정형 " : ""}${whole.toLocaleString()}세(${ref}년 기준) → ${year}년생으로 계산`);
        return year;
      }
      // 달력 표(1901~2099) 밖이면: 60갑자는 60년마다 돌아오므로 같은 간지가 되는 가까운 연도로 바꾼다.
      // -200세(미래에서 온 캐릭터)부터 지구 나이(약 45억 살)까지 같은 방법으로 처리된다
      const proxy = ref - mod(ref - year, 60);
      flags.push(`${whole.toLocaleString()}세 → 실제 출생 ${year.toLocaleString()}년은 달력 밖이라, 같은 간지인 ${proxy}년으로 계산(60년 주기)`);
      return proxy;
    }
    if (debut) { flags.push("나이 미상 → 데뷔 연도를 출생 연도로 사용"); return debut.year; }
    throw new Error("출생 연도·설정 나이·데뷔 일시 중 하나는 있어야 합니다");
  }

  /** 종족·테마색 연출 보정(원국에는 넣지 않음). 더하는 양은 최대 max_total. */
  function flavorCounts(counts, species, colors, rules) {
    const w = rules.weight;
    const extra = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
    const reasons = [];
    const sp = rules.species_element[species];
    if (sp) {
      if (extra[sp.primary] !== undefined) extra[sp.primary] += w.species_primary;
      if (extra[sp.secondary] !== undefined) extra[sp.secondary] += w.species_secondary;
      reasons.push(`${species}: ${sp.reason || `${sp.primary}`}`);
    }
    for (const c of colors) {
      const el = rules.color_element[c];
      if (el) { extra[el] += w.theme_color_each; reasons.push(`${c} → ${el}`); }
    }
    const total = Object.values(extra).reduce((a, b) => a + b, 0);
    const scale = total > w.max_total ? w.max_total / total : 1;
    const after = {};
    for (const e of S.ELEMENTS) after[e] = counts[e] + extra[e] * scale;
    return { after, reasons };
  }

  const strongest = (counts) => S.ELEMENTS.reduce((best, e) => (counts[e] > counts[best] ? e : best), S.ELEMENTS[0]);

  /** 팬 궁합(vtuber_rp_saju.json fan_match_rules): 기본 40 + 일간 + 일지 + 오행 보완, 0~100. */
  function fanMatch(fan, character, rules) {
    const parts = [];
    const fs = fan.day % 10, cs = character.day % 10;
    // scoring 배열 순서: 0 천간합 · 1 생함 · 2 같은 오행 · 3 상극. 이 표엔 '천간충'이 따로 없어 상극으로 본다
    const STEM_RULE = { combine: 0, generate: 1, same: 2, control: 3, clash: 3 };
    const stem = rules.scoring[STEM_RULE[S.dayStemRelation(fs, cs)]];
    parts.push({ part: "일간", score: stem.score, text: stem.text });
    const rel = S.branchRelationsAll(fan.day % 12, character.day % 12);
    let branch = null;
    if (rel.includes("육합") || rel.includes("삼합")) branch = rules.scoring[4];
    else if (rel.includes("충")) branch = rules.scoring[5];
    else if (rel.includes("원진")) branch = rules.scoring[6];
    if (branch) parts.push({ part: "일지", score: branch.score, text: branch.text });
    const fc = S.elementCounts(fan), cc = S.elementCounts(character);
    const filled = S.ELEMENTS.filter((e) => fc[e] === 0 && cc[e] >= 2);
    if (filled.length) parts.push({ part: "오행 보완", score: rules.scoring[7].score, text: `${rules.scoring[7].text} (${filled.join("·")})` });
    const score = Math.max(rules.clamp[0], Math.min(rules.clamp[1], rules.base + parts.reduce((s, p) => s + p.score, 0)));
    return { score, parts };
  }

  /** 오늘 이후 가장 가까운 데뷔 기념일(연·월·일)과 몇 주년인지. */
  function nextAnniversary(debut, today) {
    let year = today.getFullYear();
    const passed = today.getMonth() + 1 > debut.month || (today.getMonth() + 1 === debut.month && today.getDate() > debut.day);
    if (passed) year += 1;
    const day = debut.month === 2 && debut.day === 29 && !isLeap(year) ? 28 : debut.day;
    return { year, month: debut.month, day, nth: year - debut.year };
  }

  /**
   * 전체 분석. data = SAJU_DATA(vtuber, gunghap 포함). fanIdx는 팬(사용자) 원국 index 또는 null.
   * daewoonGender: "남" | "여" | "순행" | "역행"(무성·기타는 방향을 직접 고른다)
   */
  function analyzeCharacter(input, data, { fanIdx = null, today = new Date() } = {}) {
    const V = data.vtuber;
    const birth = resolveBirth(input);
    if (birth.year < 1901 || birth.year > 2099) throw new Error(`계산 연도 ${birth.year}년은 범위(1901~2099) 밖입니다`);
    const pillars = S.calcPillars({ ...birth, longitude: 135, trueSolar: false, jasiMode: "tong" }, data);
    const idx = pillars.indexes;
    const yearYang = idx.year % 2 === 0;
    const g = input.daewoonGender;
    const gender = g === "순행" ? (yearYang ? "남" : "여") : g === "역행" ? (yearYang ? "여" : "남") : g;
    const ys = S.yongsin(idx);
    const counts = S.elementCounts(idx);
    const flavor = input.flavorOn ? flavorCounts(counts, input.species, input.colors || [], V.flavor_correction) : null;
    const contentEl = strongest(flavor ? flavor.after : counts);
    const groups = ys.strength.groups;
    const styleGroup = Object.keys(groups).reduce((a, b) => (groups[b] > groups[a] ? b : a));
    const stage = S.twelveStage(idx.day % 10, idx.day % 12);
    const dw = S.daewoon(pillars, gender, data);

    let debutPillars = null;
    let anniversary = null;
    if (input.debut) {
      debutPillars = S.calcPillars({ ...input.debut, longitude: 135, trueSolar: false, jasiMode: "tong" }, data).indexes;
      const ann = nextAnniversary(input.debut, today);
      const annMonth = S.calcPillars({ year: ann.year, month: ann.month, day: ann.day, hour: 12, minute: 0, longitude: 135, trueSolar: false }, data).indexes.month;
      anniversary = { ...ann, fortune: S.yearFortune(idx, ann.year, ys.element, dw), monthName: S.ganjiName(annMonth), monthGod: S.tenGod(idx.day % 10, annMonth % 10) };
    }
    return {
      input, birth, pillars, idx, ys, counts, flavor, dw,
      style: { group: styleGroup, text: V.stream_style_by_ten_god_group[styleGroup] },
      content: { element: contentEl, list: V.content_by_strong_element[contentEl] },
      concept: { stage, keyword: V.concept_by_day_stage.table[stage] },
      debutPillars, anniversary,
      fan: fanIdx ? fanMatch(fanIdx, idx, V.fan_match_rules) : null,
      disclaimer: V.meta.disclaimer,
    };
  }

  const api = { resolveBirth, flavorCounts, fanMatch, nextAnniversary, analyzeCharacter, pad };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.VtuberCore = api;
})(typeof window !== "undefined" ? window : globalThis);
