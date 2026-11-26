/*
 * 버튜버 사주(순수 로직). 규칙은 saju-data/json/vtuber_rp_saju.json 을 따른다.
 * - 캐릭터 뒤의 실제 인물 정보는 받지 않는다. 공식 프로필의 생일·나이·데뷔 시각만 쓴다.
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
      if (!debut) throw new Error("생일이나 데뷔 일시 중 하나는 있어야 합니다");
      ({ month, day } = debut);
      flags.push("생일이 없어 데뷔 날짜를 생일로 사용");
    }
    const year = resolveYear(input, month, day, flags);
    if (month === 2 && day === 29 && !isLeap(year)) { day = 28; flags.push("2월 29일 → 평년이라 2월 28일 사용"); }
    else if (day > lastDay(year, month)) { day = lastDay(year, month); flags.push(`없는 날짜 → ${month}월 ${day}일로 보정`); }

    let hour = null;
    let minute = null;
    if (input.birthHour !== null && input.birthHour !== undefined) { hour = input.birthHour; minute = input.birthMinute || 0; }
    else if (input.mode === "hybrid" && debut) { hour = debut.hour; minute = debut.minute; flags.push("시주는 데뷔 방송 시각으로 채움(하이브리드)"); }
    else flags.push("태어난 시각이 없어 시주 없이 삼주로 봄");
    return { year, month, day, hour, minute, flags };
  }

  /** 출생 연도: 출생 연도 → 나이 역산 → 데뷔 연도 순서. */
  function resolveYear(input, month, day, flags) {
    if (input.birthYear) return input.birthYear;
    const debut = input.debut;
    const age = input.loreAge;
    if (age !== null && age !== undefined && age !== "") {
      const ref = input.ageFixed || !input.refYear ? (debut ? debut.year : input.refYear) : input.refYear;
      if (!ref) throw new Error("나이를 쓰려면 데뷔 일시나 기준 연도가 필요합니다");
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
    throw new Error("출생 연도·나이·데뷔 일시 중 하나는 있어야 합니다");
  }

  /**
   * 테마색 기준표: 이름 붙은 색과 오행. 고른 RGB는 사람 눈 기준 색차(CIEDE2000)로 가장 가까운 색을 찾는다.
   * 오행은 vtuber 데이터의 color_element를 따른다(빨강·분홍·주황 = 화, 노랑·갈색·베이지 = 토,
   * 흰·은·회·금색 = 금, 검정·남색·보라 = 수, 초록·청록·하늘·파랑 = 목). 표에 없는 계열은 가장 가까운 쪽으로 넣었다.
   */
  const PALETTE = [
    // 화: 빨강·분홍·주황
    ["빨강", "#e60012", "화"], ["진빨강", "#b3001b", "화"], ["다홍", "#e34234", "화"], ["와인", "#722f37", "화"],
    ["버건디", "#800020", "화"], ["장미", "#c21e56", "화"], ["체리", "#de3163", "화"], ["분홍", "#ffb6c1", "화"],
    ["연분홍", "#ffd1dc", "화"], ["벚꽃", "#fde4ec", "화"], ["로즈핑크", "#f4a6b7", "화"], ["더스티핑크", "#d8a1a4", "화"],
    ["핫핑크", "#ff69b4", "화"], ["딥핑크", "#ff1493", "화"], ["마젠타", "#ff00ff", "화"], ["푸크시아", "#d1007a", "화"],
    ["자주", "#9b1b5a", "화"], ["코랄", "#ff7f50", "화"], ["연어", "#fa8072", "화"], ["주황", "#ff8c00", "화"],
    ["귤", "#ffa500", "화"], ["진주황", "#e65c00", "화"], ["살구", "#fbceb1", "화"], ["피치", "#ffdab9", "화"],
    ["벽돌", "#b22222", "화"], ["라이트마젠타", "#ff80ff", "화"],
    // 토: 노랑·갈색·베이지
    ["노랑", "#ffd400", "토"], ["레몬", "#fff44f", "토"], ["연노랑", "#fff5a5", "토"], ["크림", "#fffdd0", "토"],
    ["겨자", "#d4a017", "토"], ["황토", "#cc7722", "토"], ["갈색", "#8b4513", "토"], ["밤색", "#6b3e26", "토"],
    ["초콜릿", "#4e2a14", "토"], ["카멜", "#c19a6b", "토"], ["탠", "#d2b48c", "토"], ["베이지", "#f5f5dc", "토"],
    ["모래", "#e0c9a6", "토"], ["카키", "#c3b091", "토"], ["올리브", "#808000", "토"], ["모카", "#8a6f5a", "토"], ["적갈색", "#a0522d", "토"],
    // 금: 흰색·은색·회색·금색
    ["흰색", "#ffffff", "금"], ["아이보리", "#fffff0", "금"], ["플래티넘", "#e5e4e2", "금"], ["연회색", "#d3d3d3", "금"],
    ["은색", "#c0c0c0", "금"], ["회색", "#808080", "금"], ["진회색", "#505050", "금"], ["차콜", "#36454f", "금"],
    ["금색", "#d4af37", "금"], ["샴페인골드", "#e3c77f", "금"], ["로즈골드", "#b76e79", "금"], ["청회색", "#8a9aa9", "금"],
    // 수: 검정·남색·보라
    ["검정", "#000000", "수"], ["먹색", "#1c1c1c", "수"], ["남색", "#000080", "수"], ["미드나잇블루", "#191970", "수"],
    ["짙은남색", "#0b1a3a", "수"], ["보라", "#800080", "수"], ["바이올렛", "#8f00ff", "수"], ["퍼플", "#6a0dad", "수"],
    ["인디고", "#4b0082", "수"], ["연보라", "#c8a2c8", "수"], ["라벤더", "#b57edc", "수"], ["연라벤더", "#e6e6fa", "수"],
    ["플럼", "#8e4585", "수"], ["오키드", "#da70d6", "수"], ["가지", "#3b0a45", "수"],
    ["청보라", "#7b68ee", "수"], ["슬레이트블루", "#6a5acd", "수"], ["어두운남색", "#2e2e5c", "수"], ["다크슬레이트블루", "#483d8b", "수"],
    // 목: 초록·청록·하늘·파랑
    ["초록", "#00a650", "목"], ["진초록", "#006400", "목"], ["숲", "#228b22", "목"], ["연두", "#9acd32", "목"],
    ["라임", "#bfff00", "목"], ["민트", "#aaf0d1", "목"], ["연민트", "#d5f5e3", "목"], ["에메랄드", "#50c878", "목"],
    ["올리브그린", "#556b2f", "목"], ["세이지", "#9caf88", "목"], ["청록", "#008080", "목"], ["터키석", "#40e0d0", "목"],
    ["시안", "#00ffff", "목"], ["아쿠아마린", "#7fffd4", "목"], ["하늘색", "#87ceeb", "목"], ["연하늘", "#cde9ff", "목"],
    ["파랑", "#0000ff", "목"], ["코발트", "#0047ab", "목"], ["로열블루", "#4169e1", "목"], ["스틸블루", "#4682b4", "목"],
    ["파스텔블루", "#aec6cf", "목"], ["세룰리안", "#007ba7", "목"], ["군청", "#1e3a8a", "목"],
  ];

  function hexToLab(hex) {
    const n = parseInt(hex.replace("#", ""), 16);
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const [r, g, b] = [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)];
    const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
    const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
    const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }

  /** CIEDE2000 색차. */
  function deltaE(l1, l2) {
    const rad = Math.PI / 180;
    const [L1, a1, b1] = l1, [L2, a2, b2] = l2;
    const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
    const Cm7 = ((C1 + C2) / 2) ** 7;
    const G = 0.5 * (1 - Math.sqrt(Cm7 / (Cm7 + 25 ** 7)));
    const a1p = a1 * (1 + G), a2p = a2 * (1 + G);
    const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
    const hp = (a, b) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) / rad + 360) % 360);
    const h1p = hp(a1p, b1), h2p = hp(a2p, b2);
    const dL = L2 - L1, dC = C2p - C1p;
    let dh = 0;
    if (C1p * C2p !== 0) { dh = h2p - h1p; if (dh > 180) dh -= 360; else if (dh < -180) dh += 360; }
    const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin((dh / 2) * rad);
    const Lm = (L1 + L2) / 2, Cm = (C1p + C2p) / 2;
    let hm = h1p + h2p;
    if (C1p * C2p !== 0) hm = Math.abs(h1p - h2p) > 180 ? (h1p + h2p + (h1p + h2p < 360 ? 360 : -360)) / 2 : (h1p + h2p) / 2;
    const T = 1 - 0.17 * Math.cos((hm - 30) * rad) + 0.24 * Math.cos(2 * hm * rad) + 0.32 * Math.cos((3 * hm + 6) * rad) - 0.2 * Math.cos((4 * hm - 63) * rad);
    const SL = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2);
    const SC = 1 + 0.045 * Cm, SH = 1 + 0.015 * Cm * T;
    const Cm7p = Cm ** 7;
    const RT = -2 * Math.sqrt(Cm7p / (Cm7p + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * rad);
    return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
  }

  const PALETTE_LAB = PALETTE.map(([name, hex, element]) => ({ name, hex, element, lab: hexToLab(hex) }));

  /** RGB(#rrggbb) → { name: 가장 가까운 색 이름, element, hex }. 형식이 틀리면 null. */
  function colorInfo(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    const lab = hexToLab(m[1]);
    let best = null, bestD = Infinity;
    for (const p of PALETTE_LAB) { const d = deltaE(lab, p.lab); if (d < bestD) { bestD = d; best = p; } }
    return { name: best.name, element: best.element, hex: `#${m[1].toLowerCase()}` };
  }

  const colorElement = (hex) => colorInfo(hex)?.element ?? null;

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
      const el = rules.color_element[c] || colorElement(c);
      const info = rules.color_element[c] ? null : colorInfo(c);
      if (el) { extra[el] += w.theme_color_each; reasons.push(info ? `${c}(${info.name}) → ${el}` : `${c} → ${el}`); }
    }
    const total = Object.values(extra).reduce((a, b) => a + b, 0);
    const scale = total > w.max_total ? w.max_total / total : 1;
    const after = {};
    for (const e of S.ELEMENTS) after[e] = counts[e] + extra[e] * scale;
    return { after, reasons };
  }

  const strongest = (counts) => S.ELEMENTS.reduce((best, e) => (counts[e] > counts[best] ? e : best), S.ELEMENTS[0]);

  /**
   * 시청자 전체 궁합: 한 사람이 아니라 60일주 시청자 모두와 fan_match_rules(일간 + 일지)로 맞춰 본다.
   * overall = 60일주 평균, byStem = 일간(10유형)별 평균, zodiac = 버튜버 연지 기준 띠별 합·충,
   * heal = 버튜버가 많이 가진 오행(2개 이상) → 그 기운이 부족한 시청자에게 충전.
   */
  function audienceMatch(character, rules) {
    const STEM_RULE = { combine: 0, generate: 1, same: 2, control: 3, clash: 3 };
    const cs = character.day % 10, cb = character.day % 12;
    const clamp = (v) => Math.max(rules.clamp[0], Math.min(rules.clamp[1], v));
    const branchScore = (b) => {
      const rel = S.branchRelationsAll(b, cb);
      if (rel.includes("육합") || rel.includes("삼합")) return rules.scoring[4].score;
      if (rel.includes("충")) return rules.scoring[5].score;
      if (rel.includes("원진")) return rules.scoring[6].score;
      return 0;
    };
    const byStem = [];
    let sum = 0;
    for (let fs = 0; fs < 10; fs++) {
      const stem = rules.scoring[STEM_RULE[S.dayStemRelation(fs, cs)]];
      let stemSum = 0;
      for (let fb = fs % 2; fb < 12; fb += 2) stemSum += clamp(rules.base + stem.score + branchScore(fb)); // 일간·일지 음양이 같은 6개
      byStem.push({ stem: fs, score: Math.round(stemSum / 6), text: stem.text });
      sum += stemSum;
    }
    const yb = character.year % 12;
    const zodiac = { good: [], bad: [] };
    for (let b = 0; b < 12; b++) {
      const rel = S.branchRelationsAll(b, yb);
      if (rel.includes("육합") || rel.includes("삼합")) zodiac.good.push(b);
      else if (rel.includes("충") || rel.includes("원진")) zodiac.bad.push(b);
    }
    const cc = S.elementCounts(character);
    const heal = S.ELEMENTS.filter((e) => cc[e] >= 2);
    const ranked = [...byStem].sort((x, y) => y.score - x.score || x.stem - y.stem);
    return { overall: Math.round(sum / 60), byStem, best: ranked.slice(0, 3), worst: ranked.slice(-2).reverse(), zodiac, heal, healText: rules.scoring[7].text };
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
   * 전체 분석. data = SAJU_DATA(vtuber, gunghap 포함).
   * daewoonGender: "남" | "여" | "무성"(무성은 대운을 항상 순행으로 본다)
   */
  function analyzeCharacter(input, data, { today = new Date() } = {}) {
    const V = data.vtuber;
    const birth = resolveBirth(input);
    if (birth.year < 1901 || birth.year > 2099) throw new Error(`계산 연도 ${birth.year}년은 범위(1901~2099) 밖입니다`);
    const pillars = S.calcPillars({ ...birth, longitude: 135, trueSolar: false, jasiMode: "tong" }, data);
    const idx = pillars.indexes;
    const yearYang = idx.year % 2 === 0;
    const g = input.daewoonGender;
    const gender = g === "무성" ? (yearYang ? "남" : "여") : g === "남" ? "남" : "여";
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
      audience: audienceMatch(idx, V.fan_match_rules),
      disclaimer: V.meta.disclaimer,
    };
  }

  const api = { resolveBirth, colorElement, colorInfo, PALETTE, flavorCounts, audienceMatch, nextAnniversary, analyzeCharacter, pad };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.VtuberCore = api;
})(typeof window !== "undefined" ? window : globalThis);
