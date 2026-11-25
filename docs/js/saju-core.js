/*
 * 사주 계산(순수 로직). code/saju_calc.py · analysis.py 를 옮겼다.
 * 절입 시각은 미리 계산된 표(SAJU_DATA.jeolgi, KST 고정)를 쓴다. 천문 계산을 다시 하지 않기 위해서다.
 * 시간은 모두 'UTC 기준 밀리초'로 다룬다. 브라우저 시간대에 영향받지 않게 하려는 것이다.
 */
(function (root) {
  "use strict";

  const STEMS = [["갑", "甲", "목", "양"], ["을", "乙", "목", "음"], ["병", "丙", "화", "양"], ["정", "丁", "화", "음"], ["무", "戊", "토", "양"],
    ["기", "己", "토", "음"], ["경", "庚", "금", "양"], ["신", "辛", "금", "음"], ["임", "壬", "수", "양"], ["계", "癸", "수", "음"]];
  const BRANCHES = [["자", "子", "수", "쥐"], ["축", "丑", "토", "소"], ["인", "寅", "목", "호랑이"], ["묘", "卯", "목", "토끼"], ["진", "辰", "토", "용"],
    ["사", "巳", "화", "뱀"], ["오", "午", "화", "말"], ["미", "未", "토", "양"], ["신", "申", "금", "원숭이"], ["유", "酉", "금", "닭"],
    ["술", "戌", "토", "개"], ["해", "亥", "수", "돼지"]];
  const ELEMENTS = ["목", "화", "토", "금", "수"];
  const TWELVE_STAGES = ["장생", "목욕", "관대", "건록", "제왕", "쇠", "병", "사", "묘", "절", "태", "양"];
  const JANGSAENG_BRANCH = { 0: 11, 2: 2, 4: 2, 6: 5, 8: 8, 1: 6, 3: 9, 5: 9, 7: 0, 9: 3 };
  const MONTH_NO_OF_JEOL = { 입춘: 1, 경칩: 2, 청명: 3, 입하: 4, 망종: 5, 소서: 6, 입추: 7, 백로: 8, 한로: 9, 입동: 10, 대설: 11, 소한: 12 };
  // 지장간(천간 index, 일수) 여기 → 중기 → 정기
  const HIDDEN = {
    0: [[8, 10], [9, 20]], 1: [[9, 9], [7, 3], [5, 18]], 2: [[4, 7], [2, 7], [0, 16]], 3: [[0, 10], [1, 20]],
    4: [[1, 9], [9, 3], [4, 18]], 5: [[4, 7], [6, 7], [2, 16]], 6: [[2, 10], [5, 9], [3, 11]], 7: [[3, 9], [1, 3], [5, 18]],
    8: [[4, 7], [8, 7], [6, 16]], 9: [[6, 10], [7, 20]], 10: [[7, 9], [3, 3], [4, 18]], 11: [[4, 7], [0, 7], [8, 16]],
  };
  const POSITION_WEIGHT = { year_stem: 1, month_stem: 1, hour_stem: 1, year_branch: 1, month_branch: 3, day_branch: 1.5, hour_branch: 1 };
  const GROUP_OF = { 비견: "비겁", 겁재: "비겁", 식신: "식상", 상관: "식상", 편재: "재성", 정재: "재성", 편관: "관성", 정관: "관성", 편인: "인성", 정인: "인성" };
  const STEM_COMBINE = { "0,5": "토", "1,6": "금", "2,7": "수", "3,8": "목", "4,9": "화" };
  const SEASON_OF_BRANCH = { 2: "봄", 3: "봄", 4: "봄", 5: "여름", 6: "여름", 7: "여름", 8: "가을", 9: "가을", 10: "가을", 11: "겨울", 0: "겨울", 1: "겨울" };
  const JOHU = {
    목: { 봄: ["화", "병·계", "기운이 넘쳐 화로 꽃피우고 수로 뿌리를 적신다"], 여름: ["수", "계", "마른 나무에 물"], 가을: ["수", "임·정", "금에 다치니 수로 이어 준다"], 겨울: ["화", "병", "언 나무를 녹인다"] },
    화: { 봄: ["수", "임", "목이 키운 불을 알맞게 조절"], 여름: ["수", "임·계", "과열을 식힌다"], 가을: ["목", "갑", "꺼져 가는 불에 땔감"], 겨울: ["목", "갑·병", "꺼지기 쉬운 불을 살린다"] },
    토: { 봄: ["화", "병·갑", "언 땅을 녹이고 일군다"], 여름: ["수", "계·임", "마른 땅을 적신다"], 가을: ["화", "병", "기운이 빠지니 불로 돕는다"], 겨울: ["화", "병·정", "언 땅을 데운다"] },
    금: { 봄: ["토", "무·정", "약한 쇠를 흙이 키운다"], 여름: ["수", "임·기", "녹는 쇠를 식힌다"], 가을: ["화", "정", "강한 쇠를 불로 단련"], 겨울: ["화", "병·정", "차가운 쇠를 데운다"] },
    수: { 봄: ["금", "경", "빠져나가는 물에 수원"], 여름: ["금", "경·신", "마르는 물에 수원"], 가을: ["토", "무", "넘치는 물에 제방"], 겨울: ["화", "병·무", "얼어붙은 물을 녹이고 막는다"] },
  };
  const URGENT_JOHU = new Set([5, 6, 7, 11, 0, 1]);
  const HOUR = 3600000;
  const DAY = 86400000;
  const mod = (n, m) => ((n % m) + m) % m;

  const ganjiName = (i) => STEMS[i % 10][0] + BRANCHES[i % 12][0];
  const ganjiHanja = (i) => STEMS[i % 10][1] + BRANCHES[i % 12][1];
  function ganjiIndex(stem, branch) {
    for (let i = 0; i < 60; i++) if (i % 10 === stem && i % 12 === branch) return i;
    return null;
  }
  const utc = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi);

  // ---------- 시간대 ----------
  /** 한국 시계 시각 → 그 순간의 UTC 오프셋(시간). 서머타임·옛 표준시(UTC+8:30)를 표로 반영한다. */
  function koreaOffsetHours(localMs, transitions) {
    const parsed = transitions.map((t) => {
      const [h, m] = t.new_offset.split(":").map(Number);
      const [date, time] = t.utc.split(" ");
      const [y, mo, d] = date.split("-").map(Number);
      const [hh, mm] = time.split(":").map(Number);
      return { at: utc(y, mo, d, hh, mm), offset: h + m / 60 };
    });
    const offsetAt = (utcMs) => {
      let offset = 8 + 28 / 60; // 1908년 이전 서울 지방평균시(약 UTC+8:28)
      for (const t of parsed) if (t.at <= utcMs) offset = t.offset;
      return offset;
    };
    const first = offsetAt(localMs - 9 * HOUR);
    return offsetAt(localMs - first * HOUR);
  }

  // ---------- 절기 ----------
  /** 양력 연도의 12절 시각(KST 고정 밀리초) 목록. */
  function jeolTimes(year, jeolgi) {
    const table = jeolgi[String(year)];
    if (!table) return [];
    return Object.entries(table).map(([name, text]) => {
      const [md, hm] = text.split(" ");
      const [mo, d] = md.split("-").map(Number);
      const [h, mi] = hm.split(":").map(Number);
      return { name, at: utc(year, mo, d, h, mi), monthNo: MONTH_NO_OF_JEOL[name], year };
    }).sort((a, b) => a.at - b.at);
  }

  function nearbyJeols(kstMs, jeolgi) {
    const year = new Date(kstMs).getUTCFullYear();
    return [...jeolTimes(year - 1, jeolgi), ...jeolTimes(year, jeolgi), ...jeolTimes(year + 1, jeolgi)];
  }

  // ---------- 음력 ----------
  function lunarToSolar(year, month, day, leap, lunarMonths) {
    const row = lunarMonths.find((m) => m.y === year && m.m === month && Boolean(m.leap) === Boolean(leap));
    if (!row) throw new Error("그런 음력 달이 없습니다(윤달 여부를 확인하세요)");
    if (day < 1 || day > row.days) throw new Error(`${year}년 ${leap ? "윤" : ""}${month}월은 ${row.days}일까지입니다`);
    const [y, mo, d] = row.start.split("-").map(Number);
    const ms = utc(y, mo, d) + (day - 1) * DAY;
    const date = new Date(ms);
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
  }

  function solarToLunar(year, month, day, lunarMonths) {
    const target = utc(year, month, day);
    let found = null;
    for (const m of lunarMonths) {
      const [y, mo, d] = m.start.split("-").map(Number);
      if (utc(y, mo, d) <= target) found = { m, start: utc(y, mo, d) }; else break;
    }
    if (!found) return null;
    return { year: found.m.y, month: found.m.m, day: Math.round((target - found.start) / DAY) + 1, leap: Boolean(found.m.leap) };
  }

  // ---------- 십신·12운성 ----------
  function tenGod(dayStem, otherStem) {
    const me = STEMS[dayStem];
    const other = STEMS[otherStem];
    const gap = mod(ELEMENTS.indexOf(other[2]) - ELEMENTS.indexOf(me[2]), 5);
    const names = [["비견", "겁재"], ["식신", "상관"], ["편재", "정재"], ["편관", "정관"], ["편인", "정인"]];
    return names[gap][me[3] === other[3] ? 0 : 1];
  }
  const mainHidden = (branch) => HIDDEN[branch][HIDDEN[branch].length - 1][0];

  function twelveStage(stem, branch) {
    const start = JANGSAENG_BRANCH[stem];
    const step = stem % 2 === 0 ? mod(branch - start, 12) : mod(start - branch, 12);
    return TWELVE_STAGES[step];
  }

  function gongmang(dayIdx) {
    const first = mod(dayIdx - (dayIdx % 10) + 10, 12);
    return [first, (first + 1) % 12];
  }

  // ---------- 네 기둥 ----------
  /**
   * input: { year, month, day, hour, minute (hour가 null이면 시 모름), longitude, trueSolar, jasiMode }
   * 양력·한국 시계 기준 값을 받는다.
   */
  function calcPillars(input, data) {
    const hourKnown = input.hour !== null && input.hour !== undefined;
    const localMs = utc(input.year, input.month, input.day, hourKnown ? input.hour : 12, hourKnown ? input.minute || 0 : 0);
    const offset = koreaOffsetHours(localMs, data.dstTransitions);
    const utcMs = localMs - offset * HOUR;
    const kstMs = utcMs + 9 * HOUR;

    const jeols = nearbyJeols(kstMs, data.jeolgi);
    const passed = jeols.filter((j) => j.at <= kstMs);
    if (!passed.length) throw new Error("1900~2100년 사이 날짜만 계산할 수 있습니다");
    const current = passed[passed.length - 1];
    const sajuYear = current.monthNo === 12 ? current.year - 1 : current.year;
    const monthNo = current.monthNo;

    const yearIdx = mod(sajuYear - 4, 60);
    const monthStem = mod((yearIdx % 10 % 5) * 2 + 2 + (monthNo - 1), 10); // 오호둔
    const monthIdx = ganjiIndex(monthStem, mod(monthNo + 1, 12));

    // 진태양시: UTC + 경도/15. 끄면 한국 표준시(동경 135도) 기준.
    const longitude = input.trueSolar === false ? 135 : input.longitude;
    const solarMs = utcMs + (longitude / 15) * HOUR;
    const solar = new Date(solarMs);
    const after23 = hourKnown && solar.getUTCHours() >= 23;
    let dayNumber = Math.floor(solarMs / DAY);
    if (after23 && input.jasiMode !== "ya") dayNumber += 1;
    const dayIdx = mod(dayNumber + 2440588 + 49, 60); // 1970-01-01 = 율리우스 일수 2440588

    let hourIdx = null;
    if (hourKnown) {
      const hourBranch = Math.floor((solar.getUTCHours() * 60 + solar.getUTCMinutes() + 60) / 120) % 12;
      const stemBase = after23 && input.jasiMode === "ya" ? (dayIdx + 1) % 60 : dayIdx;
      hourIdx = ganjiIndex(mod((stemBase % 10 % 5) * 2 + hourBranch, 10), hourBranch);
    }

    const boundary = jeols.find((j) => Math.abs(kstMs - j.at) <= 10 * 60000);
    return {
      indexes: { year: yearIdx, month: monthIdx, day: dayIdx, hour: hourIdx },
      sajuYear, monthNo, offset, kstMs, solarMs, hourKnown,
      boundaryWarning: boundary ? { jeol: boundary.name, minutes: Math.round((kstMs - boundary.at) / 60000) } : null,
    };
  }

  // ---------- 분석(analysis.py) ----------
  function* weightedStems(idx) {
    for (const pos of ["year", "month", "day", "hour"]) {
      const pillar = idx[pos];
      if (pillar === null || pillar === undefined) continue;
      if (pos !== "day") yield [pillar % 10, POSITION_WEIGHT[`${pos}_stem`]];
      const parts = HIDDEN[pillar % 12];
      const total = parts.reduce((s, [, d]) => s + d, 0);
      for (const [stem, days] of parts) yield [stem, POSITION_WEIGHT[`${pos}_branch`] * (days / total)];
    }
  }

  function strength(idx) {
    const dayStem = idx.day % 10;
    const groups = { 비겁: 0, 식상: 0, 재성: 0, 관성: 0, 인성: 0 };
    for (const [stem, w] of weightedStems(idx)) groups[GROUP_OF[tenGod(dayStem, stem)]] += w;
    const total = Object.values(groups).reduce((a, b) => a + b, 0);
    const ratio = (groups.비겁 + groups.인성) / total;
    const helps = (stem) => ["비겁", "인성"].includes(GROUP_OF[tenGod(dayStem, stem)]);
    const present = ["year", "month", "day", "hour"].filter((p) => idx[p] !== null && idx[p] !== undefined);
    const level = ratio >= 0.75 ? "극신강" : ratio >= 0.55 ? "신강" : ratio >= 0.45 ? "중화" : ratio >= 0.25 ? "신약" : "극신약";
    return {
      ratio, level, groups,
      deukryeong: helps(mainHidden(idx.month % 12)),
      deukji: helps(mainHidden(idx.day % 12)),
      deukse: ["year", "month", "hour"].filter((p) => present.includes(p)).filter((p) => helps(idx[p] % 10)).length >= 2,
      rooted: present.some((p) => HIDDEN[idx[p] % 12].some(([s]) => GROUP_OF[tenGod(dayStem, s)] === "비겁")),
    };
  }

  function gyeokguk(idx, st) {
    const dayStem = idx.day % 10;
    const special = [];
    if (st.ratio >= 0.85 && st.groups.관성 < 0.5) special.push({ name: "종왕격(종강격) 후보", follow: "비겁" });
    if (st.ratio <= 0.15 && !st.rooted) {
      const dominant = ["식상", "재성", "관성"].reduce((a, b) => (st.groups[b] > st.groups[a] ? b : a));
      special.push({ name: `${{ 식상: "종아격", 재성: "종재격", 관성: "종살격" }[dominant]} 후보`, follow: dominant });
    }
    for (const pos of ["month", "hour"]) {
      if (idx[pos] === null || idx[pos] === undefined) continue;
      const key = [dayStem, idx[pos] % 10].sort((a, b) => a - b).join(",");
      const result = STEM_COMBINE[key];
      if (result && BRANCHES[idx.month % 12][2] === result) special.push({ name: `화기격(${result}) 후보`, follow: result });
    }
    const shown = new Set(["year", "month", "hour"].filter((p) => idx[p] !== null && idx[p] !== undefined).map((p) => idx[p] % 10));
    const order = HIDDEN[idx.month % 12].map(([s]) => s).reverse(); // 정기 → 중기 → 여기
    const chosen = order.find((s) => shown.has(s)) ?? order[0];
    const god = tenGod(dayStem, chosen);
    const name = god === "비견" ? "건록격" : god === "겁재" ? (dayStem % 2 === 0 ? "양인격" : "월겁격") : `${god}격`;
    return { normal: name, byStem: STEMS[chosen][0], revealed: shown.has(chosen), special };
  }

  function johu(idx) {
    const branch = idx.month % 12;
    const season = SEASON_OF_BRANCH[branch];
    const [element, stems, reason] = JOHU[STEMS[idx.day % 10][2]][season];
    return { season, element, stems, reason, urgent: URGENT_JOHU.has(branch) };
  }

  function yongsin(idx) {
    const st = strength(idx);
    const gk = gyeokguk(idx, st);
    const jh = johu(idx);
    const g = st.groups;
    let group;
    let method;
    if (gk.special.length) { group = gk.special[0].follow; method = "특수격(따라가는 기운)"; }
    else if (st.ratio >= 0.5) { group = g.비겁 >= g.인성 ? "관성" : "재성"; method = "억부(신강: 힘을 빼거나 누른다)"; }
    else { group = g.관성 >= Math.max(g.재성, g.식상) ? "인성" : "비겁"; method = "억부(신약: 돕는다)"; }
    const dayEl = ELEMENTS.indexOf(STEMS[idx.day % 10][2]);
    const groupElement = { 비겁: 0, 식상: 1, 재성: 2, 관성: 3, 인성: 4 };
    const eokbuEl = group in groupElement ? ELEMENTS[(dayEl + groupElement[group]) % 5] : group;
    return { strength: st, gyeokguk: gk, johu: jh, eokbu: { method, group, element: eokbuEl }, element: jh.urgent ? jh.element : eokbuEl };
  }

  function elementCounts(idx) {
    const counts = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
    for (const i of Object.values(idx)) {
      if (i === null || i === undefined) continue;
      counts[STEMS[i % 10][2]] += 1;
      counts[BRANCHES[i % 12][2]] += 1;
    }
    return counts;
  }

  // ---------- 신살 ----------
  const GROUP3 = { 신자진: [8, 0, 4], 인오술: [2, 6, 10], 사유축: [5, 9, 1], 해묘미: [11, 3, 7] };
  const groupOfBranch = (b) => Object.keys(GROUP3).find((k) => GROUP3[k].includes(b));
  const branchByName = (name) => BRANCHES.findIndex((b) => b[0] === name);

  function sinsal(idx, rules) {
    const dayStem = STEMS[idx.day % 10][0];
    const pillars = ["year", "month", "day", "hour"].filter((p) => idx[p] !== null && idx[p] !== undefined);
    const branchesOf = pillars.map((p) => ({ pos: p, b: idx[p] % 12 }));
    const found = [];
    const addByBranchTable = (name, targets) => {
      const hits = branchesOf.filter(({ b }) => targets.includes(BRANCHES[b][0])).map((x) => x.pos);
      if (hits.length) found.push({ name, where: hits });
    };
    for (const name of ["천을귀인", "문창귀인", "양인", "홍염살"]) {
      const value = rules[name].table[dayStem];
      if (value) addByBranchTable(name, value.split(""));
    }
    for (const name of ["도화살", "역마살", "화개살"]) {
      const bases = [idx.year % 12, idx.day % 12];
      const targets = [...new Set(bases.map((b) => rules[name].table[groupOfBranch(b)]))];
      addByBranchTable(name, targets);
    }
    const baekho = pillars.filter((p) => rules.백호살.pillars.includes(ganjiName(idx[p])));
    if (baekho.length) found.push({ name: "백호살", where: baekho });
    if (rules.괴강살.pillars.includes(ganjiName(idx.day))) found.push({ name: "괴강살", where: ["day"] });
    const gm = gongmang(idx.day);
    const gmHits = branchesOf.filter(({ pos, b }) => pos !== "day" && gm.includes(b)).map((x) => x.pos);
    if (gmHits.length) found.push({ name: "공망", where: gmHits });
    return found;
  }

  // ---------- 대운·세운 ----------
  function daewoon(pillars, gender, data, count = 10) {
    const forward = (gender === "남") === (pillars.indexes.year % 2 === 0);
    const jeols = nearbyJeols(pillars.kstMs, data.jeolgi).map((j) => j.at);
    const target = forward ? Math.min(...jeols.filter((t) => t > pillars.kstMs)) : Math.max(...jeols.filter((t) => t <= pillars.kstMs));
    const days = Math.abs(target - pillars.kstMs) / DAY;
    const startAge = Math.max(1, Math.round(days / 3));
    const step = forward ? 1 : -1;
    const birthYear = new Date(pillars.kstMs).getUTCFullYear();
    return {
      direction: forward ? "순행" : "역행",
      startAgeExact: days / 3,
      list: Array.from({ length: count }, (_, n) => {
        const idx = mod(pillars.indexes.month + step * (n + 1), 60);
        return { idx, name: ganjiName(idx), age: startAge + n * 10, year: birthYear + startAge + n * 10 - 1 };
      }),
    };
  }

  /** 그 해(입춘 기준)의 세운 간지. */
  const yearGanji = (year) => mod(year - 4, 60);

  // ---------- 지지 관계 ----------
  const SIX_COMBINE = ["0,1", "2,11", "3,10", "4,9", "5,8", "6,7"];
  const THREE_COMBINE = [[8, 0, 4], [11, 3, 7], [2, 6, 10], [5, 9, 1]];
  const WONJIN = ["0,7", "1,6", "2,9", "3,8", "4,11", "5,10"];
  const HARM = ["0,7", "1,6", "2,5", "3,4", "8,11", "9,10"];
  const PUNISH = [[2, 5], [5, 8], [2, 8], [1, 10], [10, 7], [1, 7], [0, 3]]; // 인사신·축술미·자묘
  const SELF_PUNISH = [4, 6, 9, 11]; // 진·오·유·해 자형
  const pairKey = (a, b) => [a, b].sort((x, y) => x - y).join(",");

  /** 운세용: 두 지지 사이의 관계 전부(합·충·형·해·원진). */
  function branchRelationsAll(a, b) {
    const key = pairKey(a, b);
    const found = [];
    if (SIX_COMBINE.includes(key)) found.push("육합");
    if (a !== b && THREE_COMBINE.some((set) => set.includes(a) && set.includes(b))) found.push("삼합");
    if (mod(a - b, 12) === 6) found.push("충");
    if (PUNISH.some(([x, y]) => pairKey(x, y) === key) || (a === b && SELF_PUNISH.includes(a))) found.push("형");
    if (HARM.includes(key)) found.push("해");
    if (WONJIN.includes(key)) found.push("원진");
    return found;
  }

  const GENERATES = { 목: "화", 화: "토", 토: "금", 금: "수", 수: "목" };
  const CONTROLS = { 목: "토", 토: "수", 수: "화", 화: "금", 금: "목" };

  // ---------- 연도별 운세 ----------
  const SAMJAE_STAGE = ["들삼재", "눌삼재", "날삼재"];
  /** 띠(연지) 기준 삼재: 삼합 그룹마다 정해진 세 해. */
  function samjae(birthYearBranch, yearBranch) {
    const groups = { 신자진: [2, 3, 4], 해묘미: [5, 6, 7], 인오술: [8, 9, 10], 사유축: [11, 0, 1] };
    const group = Object.keys(GROUP3).find((k) => GROUP3[k].includes(birthYearBranch));
    const i = groups[group].indexOf(yearBranch);
    return i >= 0 ? SAMJAE_STAGE[i] : null;
  }

  const GOD_GROUP_TEXT = {
    비겁: { good: "동료·경쟁 운. 독립하거나 새로 시작하기 좋다", care: "고집과 경쟁으로 돈이 새기 쉽다" },
    식상: { good: "표현·재능 운. 창작·발표·취미가 빛난다", care: "말실수와 과로를 조심" },
    재성: { good: "재물·현실 운. 돈과 성과가 따라온다", care: "욕심을 부리면 지출도 커진다" },
    관성: { good: "직장·명예 운. 자리·책임·인정이 생긴다", care: "압박과 스트레스가 커질 수 있다" },
    인성: { good: "공부·도움 운. 자격·문서·윗사람 도움", care: "생각만 많고 행동이 늦어질 수 있다" },
  };

  /**
   * 한 해의 운세. 점수는 단순 규칙의 합이라 '흐름 참고용'이다.
   * +: 그해 오행이 용신이거나 용신을 생함, 일지와 합 / -: 용신을 극함, 일지와 충·형·원진, 삼재
   */
  function yearFortune(idx, year, yong, dw) {
    const yIdx = yearGanji(year);
    const dayStem = idx.day % 10;
    const stemGod = tenGod(dayStem, yIdx % 10);
    const branchGod = tenGod(dayStem, mainHidden(yIdx % 12));
    const yearEls = [STEMS[yIdx % 10][2], BRANCHES[yIdx % 12][2]];
    let score = 0;
    const notes = [];
    for (const el of new Set(yearEls)) {
      if (el === yong) { score += 2; notes.push(`${el} 기운이 용신이라 힘을 받는다`); }
      else if (GENERATES[el] === yong) { score += 1; notes.push(`${el} 기운이 용신(${yong})을 돕는다`); }
      else if (CONTROLS[el] === yong) { score -= 1; notes.push(`${el} 기운이 용신(${yong})을 누른다`); }
    }
    const withDay = branchRelationsAll(idx.day % 12, yIdx % 12);
    const withYear = branchRelationsAll(idx.year % 12, yIdx % 12);
    if (withDay.some((r) => r === "육합" || r === "삼합")) { score += 1; notes.push("일지와 합: 사람·인연이 모인다"); }
    if (withDay.includes("충")) { score -= 2; notes.push("일지와 충: 이사·이직·관계 변화가 크다"); }
    if (withDay.some((r) => r === "형" || r === "원진")) { score -= 1; notes.push(`일지와 ${withDay.filter((r) => r === "형" || r === "원진").join("·")}: 다툼·예민함 주의`); }
    if (withYear.includes("충")) notes.push("띠와 충: 집안·환경 변화가 생기기 쉽다");
    const sj = samjae(idx.year % 12, yIdx % 12);
    if (sj) { score -= 1; notes.push(`${sj}: 무리한 확장보다 지키기`); }
    const group = GROUP_OF[stemGod];
    const stars = Math.max(1, Math.min(5, 3 + Math.round(score / 2)));
    const activeDw = dw ? dw.list.find((d) => year >= d.year && year < d.year + 10) : null;
    return {
      year, idx: yIdx, name: ganjiName(yIdx), hanja: ganjiHanja(yIdx), stemGod, branchGod, group,
      text: score >= 0 ? GOD_GROUP_TEXT[group].good : GOD_GROUP_TEXT[group].care,
      notes, score, stars, samjae: sj, daewoon: activeDw ? activeDw.name : null,
      relations: { day: withDay, year: withYear },
    };
  }

  // ---------- 궁합 (tools/data/gunghap-data.json 규칙) ----------
  const STEM_CLASH = ["0,6", "1,7", "2,8", "3,9"]; // 갑경·을신·병임·정계
  const clampTo = (v, { min, max }) => Math.max(min, Math.min(max, v));
  const byNamePair = (pairs) => pairs.map(([x, y]) => pairKey(branchByName(x), branchByName(y)));
  const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? "");

  /** 일간 비교: priority 순서대로 보고 처음 맞는 하나만 쓴다. */
  function dayStemRelation(a, b) {
    const key = pairKey(a, b);
    const ea = STEMS[a][2], eb = STEMS[b][2];
    if (STEM_COMBINE[key]) return "combine";
    if (STEM_CLASH.includes(key)) return "clash";
    if (GENERATES[ea] === eb || GENERATES[eb] === ea) return "generate";
    if (ea === eb) return "same";
    return "control";
  }

  /** 두 지지 사이에 성립하는 관계 키 목록(sixCombine, clash, punishment …). */
  function branchKeys(a, b, rel) {
    const key = pairKey(a, b);
    const keys = [];
    if (SIX_COMBINE.includes(key)) keys.push("sixCombine");
    if (a !== b && THREE_COMBINE.some((set) => set.includes(a) && set.includes(b))) keys.push("tripleCombine");
    if (a === b) keys.push("same");
    if (mod(a - b, 12) === 6) keys.push("clash");
    const pun = rel.punishment;
    const punPairs = [...pun.triple.flatMap((t) => byNamePair(t.pairs)), ...byNamePair(pun.mutual.map((m) => m.pair))];
    const selfPunish = a === b && pun.self.map(branchByName).includes(a); // 진진·오오·유유·해해
    if (punPairs.includes(key) || selfPunish) keys.push("punishment");
    if (byNamePair(rel.resentment.pairs).includes(key)) keys.push("resentment");
    if (byNamePair(rel.harm.pairs).includes(key)) keys.push("harm");
    if (byNamePair(rel.destruction.pairs).includes(key)) keys.push("destruction");
    return keys;
  }

  /** 오행 보완: 양방향으로 채워 주기 + 둘 다 많은 오행은 감점. 결과는 scoreLimit로 자른다. */
  function elementBalanceScore(ca, cb, rules, names, texts) {
    const levelOf = (n) => rules.levels.find((l) => n >= l.min && n <= l.max).key;
    let score = 0;
    const lines = [];
    const directions = [[ca, cb, names.b, names.a], [cb, ca, names.a, names.b]]; // [받는 쪽, 주는 쪽, 주는 이름, 받는 이름]
    for (const [mine, theirs, giver, receiver] of rules.applyBothDirections ? directions : directions.slice(0, 1)) {
      for (const el of ELEMENTS) {
        for (const rule of rules.rules.filter((r) => r.partnerMinCount !== undefined)) {
          if (levelOf(mine[el]) === rule.myLevel && theirs[el] >= rule.partnerMinCount) {
            score += rule.score;
            lines.push(fill(texts[rule.key], { giver, receiver, element: el }));
          }
        }
      }
    }
    const both = rules.rules.find((r) => r.key === "bothStrong");
    for (const el of ELEMENTS) {
      if (both && levelOf(ca[el]) === both.myLevel && levelOf(cb[el]) === both.partnerLevel) {
        score += both.score;
        lines.push(fill(texts.bothStrong, { element: el }));
      }
    }
    return { score: clampTo(score, rules.scoreLimit), lines: lines.length ? lines : [texts.none] };
  }

  /**
   * 두 사람 궁합. a, b: 네 기둥 index(시주 null 가능), names: {a, b}, g: gunghap-data.json 전체.
   * 점수 = 기본 + 일간 + 지지(자리 가중치) + 십성(양방향) + 오행 보완, 0~100으로 자른다.
   */
  function compatibility(a, b, g, names = { a: "나", b: "상대" }) {
    const sc = g.scoring;
    const parts = [];

    const stemKey = dayStemRelation(a.day % 10, b.day % 10);
    parts.push({
      part: "일간", relation: `${STEMS[a.day % 10][0]} ↔ ${STEMS[b.day % 10][0]} · ${sc.dayStem.labels[stemKey]}`,
      score: sc.dayStem.scores[stemKey], text: g.texts.dayStem[stemKey],
    });

    for (const pos of ["day", "month", "year"]) {
      const keys = branchKeys(a[pos] % 12, b[pos] % 12, g.branchRelations);
      const values = keys.map((k) => sc.branch.scores[k]);
      // 좋은 관계 중 가장 큰 것 하나 + 나쁜 관계 중 가장 큰 감점 하나. 자형(같은 글자)은 same과 punishment 둘 다 들어간다
      const best = Math.max(0, ...values.filter((v) => v > 0));
      const worst = Math.min(0, ...values.filter((v) => v < 0));
      const weight = sc.branch.pillarWeights[pos];
      const used = keys.filter((k) => sc.branch.scores[k] === best || sc.branch.scores[k] === worst);
      parts.push({
        part: { day: "일지", month: "월지", year: "연지(띠)" }[pos],
        relation: `${BRANCHES[a[pos] % 12][0]} ↔ ${BRANCHES[b[pos] % 12][0]} · ${used.length ? used.map((k) => sc.branch.labels[k].split(" ")[0]).join("·") : "특별한 관계 없음"}`,
        score: (best + worst) * weight,
        text: `${g.texts.pillar[pos]} ${used.length ? used.map((k) => g.texts.branch[k]).join(" ") : g.texts.branch.none}`,
      });
    }

    const godAB = tenGod(a.day % 10, b.day % 10); // 상대(b)가 나(a)에게 어떤 십성인지
    const godBA = tenGod(b.day % 10, a.day % 10);
    parts.push({
      part: "십성", relation: `${names.b} → ${names.a}: ${godAB} · ${names.a} → ${names.b}: ${godBA}`,
      score: sc.tenGod.scores[godAB] + sc.tenGod.scores[godBA],
      text: `${names.a}님에게 ${g.texts.tenGod[godAB]} ${names.b}님에게 ${g.texts.tenGod[godBA]}`,
    });

    const eb = elementBalanceScore(elementCounts(a), elementCounts(b), g.elementBalance, names, g.texts.elementBalance);
    parts.push({ part: "오행 보완", relation: "", score: eb.score, text: eb.lines.join(" ") });

    const total = Math.round(clampTo(sc.baseScore + parts.reduce((s, p) => s + p.score, 0), sc.totalLimit));
    const grade = sc.grades.find((gr) => total >= gr.min && total <= gr.max);
    return { score: total, grade: grade.name, summary: grade.summary, parts, base: sc.baseScore, counts: { a: elementCounts(a), b: elementCounts(b) } };
  }

  const api = {
    STEMS, BRANCHES, ELEMENTS, HIDDEN, ganjiName, ganjiHanja, ganjiIndex, koreaOffsetHours, jeolTimes,
    lunarToSolar, solarToLunar, tenGod, mainHidden, twelveStage, gongmang, calcPillars, strength, gyeokguk,
    johu, yongsin, elementCounts, sinsal, daewoon, yearGanji, branchByName,
    branchRelationsAll, samjae, yearFortune, compatibility, dayStemRelation, branchKeys,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SajuCore = api;
})(typeof window !== "undefined" ? window : globalThis);
