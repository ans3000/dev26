/*
 * 추첨 명단 읽기: 붙여 넣은 글, txt, csv, xlsx.
 * - 글: 줄바꿈 · 쉼표 · 탭 · 세미콜론 · 슬래시로 나눈다. "이름*3" 은 추첨공 3개.
 * - 표(csv/xlsx): '이름/name' 열을 찾고, 옆에 숫자 열(추첨 횟수·응모 수 등)이 있으면 추첨공 개수로 쓴다.
 *   전화번호처럼 생긴 열은 쓰지 않는다.
 * 외부 라이브러리 없이 xlsx(zip + XML)를 직접 푼다. 오프라인에서도 돌아가게 하려는 것이다.
 */
(function (root) {
  "use strict";

  const NAME_HEADER = /^(이름|성명|name|names|닉네임|nickname|nick|참가자|참여자|응모자|아이디|id|당첨자|사람)$/i;
  const TIER_HEADER = /^(티어|tier|등급|랭크|rank|레벨|lv|level|실력)$/i;
  const WEIGHT_HEADER = /(추첨|응모|횟수|개수|갯수|수량|count|weight|ticket|티켓|공|기회|점수|포인트|point|entries|entry|회)/i;
  const PHONE = /^(\+?82[-\s]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}$|^\d{2,3}-\d{3,4}-\d{4}$/;
  const MAX_WEIGHT = 10000;

  const clean = (s) => String(s ?? "").replace(/ /g, " ").trim();
  const isPhone = (s) => PHONE.test(clean(s)) || /^\d{9,}$/.test(clean(s).replace(/[-\s]/g, ""));
  const isCount = (s) => /^\d{1,5}$/.test(clean(s)) && Number(s) <= MAX_WEIGHT;

  // ---------- 글 ----------
  function parseText(text) {
    return clean(text).split(/[\n\r,\t;/]+/).map(clean).filter(Boolean).map((token) => {
      let name = token;
      let weight = 1;
      let tier = null;
      // 뒤에 붙은 '*3'(추첨공)과 '#2'(팀 나누기 티어)를 순서와 상관없이 떼어 낸다
      for (let i = 0; i < 2; i++) {
        const w = name.match(/^(.+?)\s*[*×]\s*(\d{1,5})$/);
        if (w) { name = clean(w[1]); weight = Math.max(1, Number(w[2])); continue; }
        const t = name.match(/^(.+?)\s*#\s*([1-5])$/);
        if (t) { name = clean(t[1]); tier = Number(t[2]); }
      }
      return tier ? { name, weight, tier } : { name, weight };
    });
  }

  // ---------- CSV ----------
  /** 따옴표 안의 쉼표·줄바꿈을 지키는 CSV 파서. 구분자는 첫 줄에서 쉼표/탭/세미콜론 중 많은 쪽. */
  function parseCsv(text) {
    const firstLine = text.split(/\r?\n/)[0] || "";
    const delimiter = [",", "\t", ";"].reduce((best, d) => (firstLine.split(d).length > firstLine.split(best).length ? d : best), ",");
    const rows = [];
    let row = [];
    let field = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
        else if (ch === '"') quoted = false;
        else field += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === delimiter) { row.push(field); field = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += ch;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((c) => clean(c)));
  }

  // ---------- 표 → 명단 ----------
  /**
   * rows(2차원 배열)에서 이름 열과 추첨공 열을 찾는다.
   * 돌려주는 값: { entries, info } — info는 화면에 "어떤 열을 썼는지" 알려 주는 문장.
   */
  function parseTable(rows) {
    rows = rows.map((r) => r.map(clean));
    const headerRow = rows.findIndex((r, i) => i < 10 && r.some((c) => NAME_HEADER.test(c)));
    let nameCol;
    let start;
    let headers = null;
    if (headerRow >= 0) {
      headers = rows[headerRow];
      nameCol = headers.findIndex((c) => NAME_HEADER.test(c));
      start = headerRow + 1;
    } else {
      // 머리글이 없으면: 숫자·전화번호가 아닌 글자가 가장 많은 열을 이름 열로 본다
      const width = Math.max(...rows.map((r) => r.length));
      const textScore = (col) => rows.filter((r) => r[col] && !isCount(r[col]) && !isPhone(r[col])).length;
      nameCol = 0;
      for (let c = 1; c < width; c++) if (textScore(c) > textScore(nameCol)) nameCol = c;
      start = 0;
    }
    const body = rows.slice(start).filter((r) => r[nameCol]);
    // 티어 열은 추첨공 열 후보에서 빼야 숫자 열이 헷갈리지 않는다
    const tierCol = headers ? headers.findIndex((c) => TIER_HEADER.test(c)) : -1;
    const weightCol = findWeightColumn(body, headers, nameCol, tierCol);
    const entries = body.map((r) => {
      const entry = { name: r[nameCol], weight: weightCol >= 0 && isCount(r[weightCol]) ? Math.max(0, Number(r[weightCol])) : 1 };
      const tier = tierCol >= 0 ? Number(String(r[tierCol]).replace(/[^0-9]/g, "")) : 0;
      if (tier >= 1 && tier <= 5) entry.tier = tier;
      return entry;
    }).filter((e) => e.weight > 0 && !isPhone(e.name));
    const nameLabel = headers ? `'${headers[nameCol]}' 열` : `${nameCol + 1}번째 열`;
    const weightLabel = weightCol < 0 ? "추첨공 열 없음(모두 1개)" : `추첨공: ${headers && headers[weightCol] ? `'${headers[weightCol]}'` : `${weightCol + 1}번째`} 열`;
    return { entries, info: `이름: ${nameLabel} · ${weightLabel}${tierCol >= 0 ? ` · 티어: '${headers[tierCol]}' 열` : ""}` };
  }

  /** 추첨공 열: 머리글이 '횟수/응모/count…' 인 숫자 열 → 없으면 이름 바로 오른쪽(다음 왼쪽) 숫자 열. 전화번호 열은 뺀다. */
  function findWeightColumn(body, headers, nameCol, tierCol = -1) {
    if (!body.length) return -1;
    const width = Math.max(...body.map((r) => r.length));
    const numericCol = (c) => {
      const values = body.map((r) => r[c]).filter(Boolean);
      return values.length >= body.length * 0.6 && values.every(isCount) && !values.some(isPhone);
    };
    if (headers) {
      for (let c = 0; c < width; c++) {
        if (c !== nameCol && c !== tierCol && headers[c] && WEIGHT_HEADER.test(headers[c]) && !/전화|연락|phone|tel|번호/i.test(headers[c]) && numericCol(c)) return c;
      }
    }
    for (const c of [nameCol + 1, nameCol - 1]) {
      if (c !== tierCol && c >= 0 && c < width && numericCol(c) && !(headers && /전화|연락|phone|tel|번호|순번|no\.?$|^#$/i.test(headers[c] || ""))) return c;
    }
    return -1;
  }

  // ---------- XLSX ----------
  async function unzip(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    let eocd = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 66000); i--) {
      if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error("xlsx 파일이 아니거나 손상되었습니다");
    const count = view.getUint16(eocd + 10, true);
    let pointer = view.getUint32(eocd + 16, true);
    const files = new Map();
    const decoder = new TextDecoder();
    for (let n = 0; n < count; n++) {
      const method = view.getUint16(pointer + 10, true);
      const compressedSize = view.getUint32(pointer + 20, true);
      const nameLength = view.getUint16(pointer + 28, true);
      const extraLength = view.getUint16(pointer + 30, true);
      const commentLength = view.getUint16(pointer + 32, true);
      const localOffset = view.getUint32(pointer + 42, true);
      const name = decoder.decode(bytes.subarray(pointer + 46, pointer + 46 + nameLength));
      files.set(name, { method, compressedSize, localOffset });
      pointer += 46 + nameLength + extraLength + commentLength;
    }
    return async (name) => {
      const entry = files.get(name);
      if (!entry) return null;
      const o = entry.localOffset;
      const dataStart = o + 30 + view.getUint16(o + 26, true) + view.getUint16(o + 28, true);
      const data = bytes.subarray(dataStart, dataStart + entry.compressedSize);
      if (entry.method === 0) return decoder.decode(data);
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      return new Response(stream).text();
    };
  }

  const decodeXml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, "&");
  const textOf = (xml) => [...xml.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1])).join("");
  const colIndex = (ref) => ref.replace(/\d+/g, "").split("").reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

  /** 첫 번째 시트를 2차원 배열로. */
  async function parseXlsx(buffer) {
    const read = await unzip(buffer);
    const shared = [...((await read("xl/sharedStrings.xml")) || "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
    const workbook = (await read("xl/workbook.xml")) || "";
    const rels = (await read("xl/_rels/workbook.xml.rels")) || "";
    const firstSheetRid = (workbook.match(/<sheet\b[^>]*r:id="([^"]+)"/) || [])[1];
    const target = firstSheetRid && (rels.match(new RegExp(`<Relationship\\b[^>]*Id="${firstSheetRid}"[^>]*Target="([^"]+)"`)) ||
      rels.match(new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${firstSheetRid}"`)) || [])[1];
    const sheetPath = target ? (target.startsWith("/") ? target.slice(1) : `xl/${target}`) : "xl/worksheets/sheet1.xml";
    const sheet = (await read(sheetPath)) || (await read("xl/worksheets/sheet1.xml"));
    if (!sheet) throw new Error("시트를 찾지 못했습니다");
    const rows = [];
    for (const rowMatch of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const row = [];
      for (const cell of rowMatch[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = cell[1];
        const inner = cell[2] || "";
        const ref = (attrs.match(/\br="([A-Z]+\d+)"/) || [])[1];
        const type = (attrs.match(/\bt="(\w+)"/) || [])[1];
        const raw = (inner.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let value = "";
        if (type === "s") value = shared[Number(raw)] ?? "";
        else if (type === "inlineStr") value = textOf(inner);
        else if (raw !== undefined) value = decodeXml(raw);
        row[ref ? colIndex(ref) : row.length] = value;
      }
      rows.push(Array.from(row, (v) => v ?? ""));
    }
    return rows;
  }

  // ---------- 파일 ----------
  /** 한국 엑셀이 저장한 csv는 EUC-KR(CP949)인 경우가 많아, UTF-8로 안 읽히면 다시 읽는다. */
  function decodeText(buffer) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^﻿/, ""); }
    catch { return new TextDecoder("euc-kr").decode(buffer); }
  }

  async function parseFile(name, buffer) {
    const ext = (name.split(".").pop() || "").toLowerCase();
    if (ext === "xlsx" || ext === "xlsm") return parseTable(await parseXlsx(buffer));
    if (ext === "xls") throw new Error("옛 엑셀(.xls)은 지원하지 않습니다. 엑셀에서 .xlsx 또는 .csv로 저장해 주세요");
    const text = decodeText(buffer);
    if (ext === "csv" || ext === "tsv") return parseTable(parseCsv(text));
    return { entries: parseText(text), info: "줄바꿈 · 쉼표 · 탭 · 슬래시로 나눔" };
  }

  /** 같은 이름은 추첨공을 합친다. */
  function mergeEntries(entries) {
    const map = new Map();
    for (const e of entries) {
      const prev = map.get(e.name);
      const tier = e.tier ?? prev?.tier ?? null;
      map.set(e.name, { name: e.name, weight: (prev?.weight || 0) + e.weight, ...(tier ? { tier } : {}) });
    }
    return [...map.values()];
  }

  const api = { parseText, parseCsv, parseTable, parseXlsx, parseFile, mergeEntries, isPhone, decodeText };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DrawParse = api;
})(typeof window !== "undefined" ? window : globalThis);
