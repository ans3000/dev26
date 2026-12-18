/*
 * CSV 읽기·쓰기 — 순수 로직(node로 테스트).
 * 따옴표로 감싼 칸(쉼표·줄바꿈·"" 포함)을 다루고, 표는 늘 직사각형(모든 줄의 칸 수가 같게)으로 맞춘다.
 */
(function (root) {
  "use strict";

  /** 구분자 추측: 첫 몇 줄에서 따옴표 밖에 가장 고르게 많이 나오는 것. */
  function detectDelimiter(text) {
    const lines = text.split(/\r\n|\n|\r/).filter((l) => l.length).slice(0, 10);
    let best = ",", bestScore = 0;
    for (const d of [",", "\t", ";", "|"]) {
      const counts = lines.map((l) => countOutsideQuotes(l, d));
      const min = Math.min(...counts);
      if (min > bestScore) { bestScore = min; best = d; }
    }
    return best;
  }

  function countOutsideQuotes(line, d) {
    let n = 0, q = false;
    for (const ch of line) { if (ch === '"') q = !q; else if (ch === d && !q) n++; }
    return n;
  }

  /** 글 → 2차원 배열. */
  function parse(text, delimiter) {
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // BOM
    const d = delimiter || detectDelimiter(text);
    const rows = [];
    let row = [], cell = "", i = 0, quoted = false;
    const endCell = () => { row.push(cell); cell = ""; };
    const endRow = () => { endCell(); rows.push(row); row = []; };
    while (i < text.length) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i += 2; continue; }
          quoted = false; i++; continue;
        }
        cell += ch; i++; continue;
      }
      if (ch === '"' && cell === "") { quoted = true; i++; continue; }
      if (ch === d) { endCell(); i++; continue; }
      if (ch === "\r" || ch === "\n") {
        endRow();
        i += ch === "\r" && text[i + 1] === "\n" ? 2 : 1;
        continue;
      }
      cell += ch; i++;
    }
    if (cell !== "" || row.length) endRow();
    return normalize(rows);
  }

  /** 모든 줄의 칸 수를 맞춘다(최소 1×1). */
  function normalize(rows) {
    const width = Math.max(1, ...rows.map((r) => r.length));
    const out = rows.length ? rows : [[""]];
    return out.map((r) => r.concat(Array(width - r.length).fill("")));
  }

  function quote(value, d) {
    const s = value == null ? "" : String(value);
    return /["\r\n]/.test(s) || s.includes(d) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  /** 2차원 배열 → 글. 끝의 빈 줄·빈 칸은 잘라 낸다(trim: false면 그대로). */
  function stringify(rows, delimiter = ",", { trim = true, eol = "\r\n" } = {}) {
    let data = rows;
    if (trim) {
      let h = data.length;
      while (h > 1 && data[h - 1].every((v) => v === "")) h--;
      data = data.slice(0, h);
      let w = Math.max(1, ...data.map((r) => { let k = r.length; while (k > 0 && r[k - 1] === "") k--; return k; }));
      data = data.map((r) => r.slice(0, w));
    }
    return data.map((r) => r.map((v) => quote(v, delimiter)).join(delimiter)).join(eol);
  }

  /** 열 이름: 0 → A, 25 → Z, 26 → AA */
  function colName(i) {
    let s = "";
    for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  }

  const api = { parse, stringify, detectDelimiter, normalize, colName };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.CsvCore = api;
})(typeof window !== "undefined" ? window : globalThis);
