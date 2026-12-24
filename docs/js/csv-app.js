/* CSV 편집기 화면. 읽기·쓰기는 CsvCore. 함수·수식 없이 값만 편집한다. */
(function () {
  "use strict";
  const { el, $, store } = Common;
  const X = CsvCore;
  const SAVE_KEY = "csv-doc";
  const NEW_ROWS = 30, NEW_COLS = 10, UNDO_MAX = 100;

  let rows, name = "새 문서.csv", delim = ",";
  let cur = { r: 0, c: 0 }, anchor = { r: 0, c: 0 };
  let editing = false, editOrig = "", dragging = false;
  let undoStack = [], redoStack = [], dirty = false, saveTimer = null;
  let cellEls = []; // [r][c] → td

  // ---------- 데이터 ----------
  const copyRows = (data) => data.map((r) => r.slice());
  const width = () => rows[0].length;
  const height = () => rows.length;
  const range = () => ({
    r1: Math.min(cur.r, anchor.r), r2: Math.max(cur.r, anchor.r),
    c1: Math.min(cur.c, anchor.c), c2: Math.max(cur.c, anchor.c),
  });

  function snapshot() {
    undoStack.push({ rows: copyRows(rows), cur: { ...cur }, anchor: { ...anchor } });
    if (undoStack.length > UNDO_MAX) undoStack.shift();
    redoStack = [];
  }

  function restore(from, to) {
    if (!from.length) return;
    to.push({ rows: copyRows(rows), cur: { ...cur }, anchor: { ...anchor } });
    const s = from.pop();
    rows = s.rows; cur = s.cur; anchor = s.anchor;
    changed(true);
  }

  /** 내용이 바뀐 뒤: 다시 그리고 잠시 뒤 자동 저장. */
  function changed(structure) {
    dirty = true;
    if (structure) renderGrid(); else renderSelection();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(autosave, 600);
    renderStatus();
  }

  function autosave() {
    try { // store.set은 실패를 숨기므로 직접 써서 용량 초과를 알아챈다
      localStorage.setItem(SAVE_KEY, JSON.stringify({ rows, name, delim }));
      $("#saveState").textContent = "자동 저장됨";
    } catch (e) {
      $("#saveState").textContent = "너무 커서 자동 저장 못 함 — 파일로 저장하세요";
    }
  }

  /** 필요하면 표를 늘린다. */
  function ensureSize(h, w) {
    const addCols = Math.max(0, w - width());
    if (addCols) for (const r of rows) r.push(...Array(addCols).fill(""));
    while (rows.length < h) rows.push(Array(width()).fill(""));
  }

  function setCell(r, c, v) {
    ensureSize(r + 1, c + 1);
    rows[r][c] = v;
    const td = cellEls[r] && cellEls[r][c];
    if (td) td.textContent = v; else return true; // 칸이 새로 생겼으면 다시 그려야 함
    return false;
  }

  // ---------- 그리기 ----------
  function renderGrid() {
    const grid = $("#grid");
    const head = el("tr", {}, el("th", { class: "corner", onclick: selectAll, title: "모두 선택" }),
      Array.from({ length: width() }, (_, c) => el("th", { class: "colh", dataset: { c } }, X.colName(c))));
    cellEls = [];
    const body = document.createDocumentFragment();
    for (let r = 0; r < height(); r++) {
      const tds = [];
      const tr = el("tr", {}, el("th", { class: "rowh", dataset: { r } }, r + 1));
      for (let c = 0; c < width(); c++) {
        const td = el("td", { dataset: { r, c } }, rows[r][c]);
        tds.push(td);
        tr.append(td);
      }
      cellEls.push(tds);
      body.append(tr);
    }
    grid.replaceChildren(el("thead", {}, head), el("tbody", {}, body));
    grid.classList.toggle("freeze", $("#freeze").checked);
    renderSelection();
  }

  let marked = [];
  function renderSelection() {
    for (const node of marked) node.classList.remove("in", "cur", "hl");
    marked = [];
    const { r1, r2, c1, c2 } = range();
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) {
      const td = cellEls[r] && cellEls[r][c];
      if (td) { td.classList.add("in"); marked.push(td); }
    }
    const curTd = cellEls[cur.r] && cellEls[cur.r][cur.c];
    if (curTd) { curTd.classList.add("cur"); marked.push(curTd); }
    const ths = $("#grid").querySelectorAll("th.colh, th.rowh");
    for (const th of ths) {
      const on = th.dataset.c !== undefined ? +th.dataset.c >= c1 && +th.dataset.c <= c2 : +th.dataset.r >= r1 && +th.dataset.r <= r2;
      if (on) { th.classList.add("hl"); marked.push(th); }
    }
    placeEditor();
    $("#addr").textContent = r1 === r2 && c1 === c2 ? X.colName(cur.c) + (cur.r + 1)
      : `${X.colName(c1)}${r1 + 1}:${X.colName(c2)}${r2 + 1}`;
    if (document.activeElement !== $("#valueBar")) $("#valueBar").value = rows[cur.r][cur.c];
    renderStatus();
  }

  function renderStatus() {
    const { r1, r2, c1, c2 } = range();
    const n = (r2 - r1 + 1) * (c2 - c1 + 1);
    $("#status").textContent = `${height()}행 × ${width()}열` + (n > 1 ? ` · ${r2 - r1 + 1}×${c2 - c1 + 1} 선택` : "");
    $("#docName").textContent = name + (dirty ? " *" : "");
    if (document.activeElement !== $("#nameInput")) $("#nameInput").value = name;
    $("#undoBtn").disabled = !undoStack.length;
    $("#redoBtn").disabled = !redoStack.length;
  }

  function scrollIntoView() {
    const td = cellEls[cur.r] && cellEls[cur.r][cur.c];
    if (!td) return;
    const wrap = $("#gridWrap"), head = 30, side = 46;
    const freezeH = $("#freeze").checked && cur.r > 0 ? (cellEls[0][0].offsetHeight || 0) : 0;
    if (td.offsetTop - head - freezeH < wrap.scrollTop) wrap.scrollTop = td.offsetTop - head - freezeH;
    else if (td.offsetTop + td.offsetHeight > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = td.offsetTop + td.offsetHeight - wrap.clientHeight;
    if (td.offsetLeft - side < wrap.scrollLeft) wrap.scrollLeft = td.offsetLeft - side;
    else if (td.offsetLeft + td.offsetWidth > wrap.scrollLeft + wrap.clientWidth) wrap.scrollLeft = td.offsetLeft + td.offsetWidth - wrap.clientWidth;
  }

  // ---------- 선택·이동 ----------
  function select(r, c, extend) {
    r = Math.max(0, Math.min(height() - 1, r));
    c = Math.max(0, Math.min(width() - 1, c));
    cur = { r, c };
    if (!extend) anchor = { r, c };
    renderSelection();
    scrollIntoView();
  }

  function selectAll() { anchor = { r: 0, c: 0 }; cur = { r: height() - 1, c: width() - 1 }; renderSelection(); }

  /** 끝 칸에서 더 가면 줄·칸을 늘린다(엑셀처럼 끝없이 쓸 수 있게). */
  function moveBy(dr, dc, extend) {
    const r = cur.r + dr, c = cur.c + dc;
    if (r >= height() || c >= width()) { ensureSize(r + 1, c + 1); renderGrid(); }
    select(r, c, extend);
  }

  // ---------- 편집 ----------
  // 입력칸(#editor)은 늘 현재 칸 위에 투명하게 떠서 키보드 포커스를 받는다.
  // 그래야 한글처럼 조합해서 치는 글자도 첫 글자부터 바로 칸에 들어간다.
  const ed = () => $("#editor");
  const focusGrid = () => ed().focus({ preventScroll: true });

  function placeEditor() {
    const td = cellEls[cur.r] && cellEls[cur.r][cur.c], e = ed();
    if (!td || editing) return;
    Object.assign(e.style, { left: td.offsetLeft + "px", top: td.offsetTop + "px", width: td.offsetWidth + "px", height: td.offsetHeight + "px", minWidth: td.offsetWidth + "px", minHeight: td.offsetHeight + "px" });
  }

  /** 편집 시작. keep: 원래 값을 두고 고치기(F2·두 번 누르기), 아니면 입력칸에 이미 친 글자로 덮어쓰기. */
  function startEdit(keep) {
    const e = ed();
    editing = true;
    editOrig = rows[cur.r][cur.c];
    if (keep) e.value = editOrig;
    e.classList.remove("idle");
    autoGrow();
    if (keep) { focusGrid(); e.setSelectionRange(e.value.length, e.value.length); }
  }

  function autoGrow() {
    const e = ed();
    e.style.height = "auto";
    e.style.height = Math.max(parseFloat(e.style.minHeight) || 0, e.scrollHeight) + "px";
    e.style.width = "auto";
    e.style.width = Math.max(parseFloat(e.style.minWidth) || 0, Math.min(480, e.scrollWidth + 4)) + "px";
  }

  function endEdit(save) {
    if (!editing) return;
    editing = false;
    const e = ed();
    const value = e.value;
    e.classList.add("idle");
    e.value = "";
    if (save && value !== editOrig) {
      snapshot();
      if (setCell(cur.r, cur.c, value)) renderGrid();
      changed(false);
    }
    placeEditor();
  }

  function clearRange() {
    const { r1, r2, c1, c2 } = range();
    snapshot();
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) setCell(r, c, "");
    changed(false);
  }

  // ---------- 행·열 ----------
  function insertRows(below) {
    const { r1, r2 } = range(), n = r2 - r1 + 1, at = below ? r2 + 1 : r1;
    snapshot();
    rows.splice(at, 0, ...Array.from({ length: n }, () => Array(width()).fill("")));
    anchor = { r: at, c: anchor.c }; cur = { r: at + n - 1, c: cur.c };
    changed(true);
  }
  function deleteRows() {
    const { r1, r2 } = range();
    snapshot();
    rows.splice(r1, r2 - r1 + 1);
    if (!rows.length) rows.push(Array(width()).fill(""));
    anchor = cur = { r: Math.min(r1, height() - 1), c: cur.c };
    changed(true);
  }
  function insertCols(right) {
    const { c1, c2 } = range(), n = c2 - c1 + 1, at = right ? c2 + 1 : c1;
    snapshot();
    for (const r of rows) r.splice(at, 0, ...Array(n).fill(""));
    anchor = { r: anchor.r, c: at }; cur = { r: cur.r, c: at + n - 1 };
    changed(true);
  }
  function deleteCols() {
    const { c1, c2 } = range();
    snapshot();
    for (const r of rows) { r.splice(c1, c2 - c1 + 1); if (!r.length) r.push(""); }
    anchor = cur = { r: cur.r, c: Math.min(c1, width() - 1) };
    changed(true);
  }

  // ---------- 복사·붙여넣기(엑셀과 같은 탭 구분) ----------
  function rangeText() {
    const { r1, r2, c1, c2 } = range();
    return X.stringify(rows.slice(r1, r2 + 1).map((r) => r.slice(c1, c2 + 1)), "\t", { trim: false, eol: "\n" });
  }

  function paste(text) {
    if (!text) return;
    const data = X.parse(text.replace(/\r?\n$/, ""), text.includes("\t") ? "\t" : delim);
    const { r1, c1 } = range();
    snapshot();
    const grow = r1 + data.length > height() || c1 + data[0].length > width();
    ensureSize(r1 + data.length, c1 + data[0].length);
    data.forEach((line, i) => line.forEach((v, j) => { rows[r1 + i][c1 + j] = v; }));
    anchor = { r: r1, c: c1 }; cur = { r: r1 + data.length - 1, c: c1 + data[0].length - 1 };
    changed(true);
    if (!grow) scrollIntoView();
  }

  // ---------- 파일 ----------
  function newDoc() {
    if (dirty && !confirm("지금 문서를 지우고 새로 만들까요? (파일로 저장하지 않은 내용은 사라집니다)")) return;
    load(Array.from({ length: NEW_ROWS }, () => Array(NEW_COLS).fill("")), "새 문서.csv", ",");
  }

  function load(data, fileName, d) {
    rows = X.normalize(data);
    // 빈칸이라도 화면을 채우게 조금 넉넉히
    ensureSize(Math.max(height() + 5, NEW_ROWS), Math.max(width() + 2, NEW_COLS));
    name = fileName; delim = d;
    $("#delim").value = d;
    cur = { r: 0, c: 0 }; anchor = { r: 0, c: 0 };
    undoStack = []; redoStack = []; dirty = false;
    renderGrid();
    autosave();
    renderStatus();
  }

  async function openFile(file) {
    const buf = await file.arrayBuffer();
    let text, enc = $("#encoding").value;
    if (enc === "auto") {
      try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); enc = "UTF-8"; }
      catch (e) { text = new TextDecoder("euc-kr").decode(buf); enc = "EUC-KR"; }
    } else text = new TextDecoder(enc).decode(buf);
    const d = /\.tsv$/i.test(file.name) ? "\t" : X.detectDelimiter(text);
    load(X.parse(text, d), file.name, d);
    Common.toast(`${file.name} 열기 (${enc}, ${height()}행)`);
  }

  function saveFile() {
    endEdit(true);
    const text = X.stringify(rows, delim);
    const bom = $("#bom").checked ? "\ufeff" : "";
    const blob = new Blob([bom + text], { type: delim === "\t" ? "text/tab-separated-values" : "text/csv" });
    const a = el("a", { href: URL.createObjectURL(blob), download: name.replace(/\.(csv|tsv|txt)$/i, "") + (delim === "\t" ? ".tsv" : ".csv") });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    dirty = false; renderStatus();
  }

  // ---------- 이벤트 ----------
  function cellAt(target) {
    const td = target.closest("td");
    return td ? { r: +td.dataset.r, c: +td.dataset.c } : null;
  }

  function bind() {
    const wrap = $("#gridWrap"), edEl = ed();

    wrap.addEventListener("mousedown", (e) => {
      if (e.target === edEl && editing) return;
      const th = e.target.closest("th");
      if (th && th.dataset.c !== undefined) { // 열 머리글: 열 전체
        endEdit(true); e.preventDefault();
        const c = +th.dataset.c;
        if (!e.shiftKey) anchor = { r: 0, c };
        cur = { r: height() - 1, c }; anchor.r = 0;
        renderSelection(); focusGrid(); return;
      }
      if (th && th.dataset.r !== undefined) { // 행 머리글: 줄 전체
        endEdit(true); e.preventDefault();
        const r = +th.dataset.r;
        if (!e.shiftKey) anchor = { r, c: 0 };
        cur = { r, c: width() - 1 }; anchor.c = 0;
        renderSelection(); focusGrid(); return;
      }
      const at = cellAt(e.target);
      if (!at) return;
      endEdit(true);
      e.preventDefault();
      focusGrid();
      select(at.r, at.c, e.shiftKey);
      dragging = true;
    });
    wrap.addEventListener("mouseover", (e) => {
      if (!dragging) return;
      const at = cellAt(e.target);
      if (at && (at.r !== cur.r || at.c !== cur.c)) { cur = at; renderSelection(); }
    });
    document.addEventListener("mouseup", () => { dragging = false; });
    wrap.addEventListener("dblclick", (e) => { if (cellAt(e.target)) startEdit(true); });

    // 칸을 고르고 있을 때(편집 전)의 키
    function idleKey(e) {
      const ctrl = e.ctrlKey || e.metaKey, k = e.key;
      const moves = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
      if (moves[k]) {
        e.preventDefault();
        if (ctrl) { // 끝까지
          const [dr, dc] = moves[k];
          select(dr ? (dr < 0 ? 0 : height() - 1) : cur.r, dc ? (dc < 0 ? 0 : width() - 1) : cur.c, e.shiftKey);
        } else moveBy(...moves[k], e.shiftKey);
      } else if (k === "Tab") { e.preventDefault(); moveBy(0, e.shiftKey ? -1 : 1, false); }
      else if (k === "Enter") { e.preventDefault(); moveBy(e.shiftKey ? -1 : 1, 0, false); }
      else if (k === "F2") { e.preventDefault(); startEdit(true); }
      else if (k === "Delete" || k === "Backspace") { e.preventDefault(); clearRange(); }
      else if (k === "Home") { e.preventDefault(); select(ctrl ? 0 : cur.r, 0, e.shiftKey); }
      else if (k === "End") { e.preventDefault(); select(ctrl ? height() - 1 : cur.r, width() - 1, e.shiftKey); }
      else if (k === "PageDown" || k === "PageUp") { e.preventDefault(); moveBy(k === "PageDown" ? 20 : -20, 0, e.shiftKey); }
      else if (ctrl && k.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? restore(redoStack, undoStack) : restore(undoStack, redoStack); }
      else if (ctrl && k.toLowerCase() === "y") { e.preventDefault(); restore(redoStack, undoStack); }
      else if (ctrl && k.toLowerCase() === "a") { e.preventDefault(); selectAll(); }
      else if (ctrl && k.toLowerCase() === "s") { e.preventDefault(); saveFile(); }
      // 나머지(글자)는 막지 않는다 → 입력칸에 들어가고 input 이벤트에서 편집이 시작된다
    }

    // 그냥 치면 덮어쓰며 편집 시작(한글 조합도 여기로)
    edEl.addEventListener("compositionstart", () => { if (!editing) startEdit(false); });
    edEl.addEventListener("input", () => { if (!editing) startEdit(false); else autoGrow(); });
    edEl.addEventListener("keydown", (e) => {
      if (!editing) { if (!e.isComposing) idleKey(e); return; }
      if (e.isComposing) return;
      if (e.key === "Enter" && !e.altKey && !e.shiftKey) { e.preventDefault(); endEdit(true); moveBy(1, 0, false); }
      else if (e.key === "Enter" && e.altKey) { // Alt+Enter: 칸 안 줄바꿈
        e.preventDefault();
        const p = edEl.selectionStart;
        edEl.value = edEl.value.slice(0, p) + "\n" + edEl.value.slice(edEl.selectionEnd);
        edEl.setSelectionRange(p + 1, p + 1); autoGrow();
      } else if (e.key === "Tab") { e.preventDefault(); endEdit(true); moveBy(0, e.shiftKey ? -1 : 1, false); }
      else if (e.key === "Escape") { e.preventDefault(); endEdit(false); }
    });
    edEl.addEventListener("blur", () => endEdit(true));

    edEl.addEventListener("copy", (e) => {
      if (editing) return;
      e.preventDefault(); e.clipboardData.setData("text/plain", rangeText());
    });
    edEl.addEventListener("cut", (e) => {
      if (editing) return;
      e.preventDefault(); e.clipboardData.setData("text/plain", rangeText()); clearRange();
    });
    edEl.addEventListener("paste", (e) => {
      if (editing) return;
      e.preventDefault(); paste(e.clipboardData.getData("text/plain"));
    });

    // 값 입력줄: 고치면 바로 칸에 반영
    const bar = $("#valueBar");
    bar.addEventListener("focus", () => { snapshot(); });
    bar.addEventListener("input", () => { if (setCell(cur.r, cur.c, bar.value)) renderGrid(); dirty = true; clearTimeout(saveTimer); saveTimer = setTimeout(autosave, 600); renderStatus(); });
    bar.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); moveBy(1, 0, false); focusGrid(); } });
    bar.addEventListener("blur", () => { const last = undoStack[undoStack.length - 1]; if (last && last.rows[cur.r] && last.rows[cur.r][cur.c] === bar.value) undoStack.pop(); renderStatus(); });

    const menu = $("#rcMenu");
    const hideMenu = () => { menu.hidden = true; };
    const showMenu = (x, y) => {
      menu.hidden = false;
      const w = menu.offsetWidth, h = menu.offsetHeight; // 화면 밖으로 나가지 않게
      menu.style.left = Math.min(x, innerWidth - w - 8) + "px";
      menu.style.top = Math.min(y, innerHeight - h - 8) + "px";
    };
    const on = (id, fn) => $(id).addEventListener("click", () => { hideMenu(); endEdit(true); fn(); focusGrid(); });
    // 표에서 오른쪽 클릭: 누른 칸이 선택 밖이면 그 칸을 고르고 메뉴를 연다
    wrap.addEventListener("contextmenu", (e) => {
      const at = cellAt(e.target);
      if (!at) return;
      e.preventDefault();
      endEdit(true);
      const { r1, r2, c1, c2 } = range();
      if (at.r < r1 || at.r > r2 || at.c < c1 || at.c > c2) select(at.r, at.c, false);
      showMenu(e.clientX, e.clientY);
    });
    $("#menuBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      if (!menu.hidden) return hideMenu();
      const b = e.currentTarget.getBoundingClientRect();
      showMenu(b.left, b.bottom + 4);
    });
    document.addEventListener("mousedown", (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target.id !== "menuBtn") hideMenu(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideMenu(); });
    on("#clearBtn", clearRange);
    on("#newBtn", newDoc);
    on("#openBtn", () => $("#fileInput").click());
    on("#saveBtn", saveFile);
    on("#toDrawBtn", () => { // 지금 내용을 바로 저장하고 뽑기 페이지에서 가져가게 한다
      if (editing) endEdit(true);
      clearTimeout(saveTimer); autosave();
      location.href = "draw.html?from=csv";
    });
    on("#undoBtn", () => restore(undoStack, redoStack));
    on("#redoBtn", () => restore(redoStack, undoStack));
    on("#rowAbove", () => insertRows(false));
    on("#rowBelow", () => insertRows(true));
    on("#rowDel", deleteRows);
    on("#colLeft", () => insertCols(false));
    on("#colRight", () => insertCols(true));
    on("#colDel", deleteCols);
    $("#fileInput").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) openFile(f); e.target.value = ""; });
    $("#delim").addEventListener("change", () => { delim = $("#delim").value; autosave(); });
    $("#freeze").addEventListener("change", () => { $("#grid").classList.toggle("freeze", $("#freeze").checked); store.set("csv-freeze", $("#freeze").checked); });
    $("#bom").addEventListener("change", () => store.set("csv-bom", $("#bom").checked));
    $("#nameInput").addEventListener("change", () => {
      const v = $("#nameInput").value.trim();
      if (v) { name = v; autosave(); renderStatus(); } else $("#nameInput").value = name;
    });
    // 파일을 끌어다 놓아 열기
    wrap.addEventListener("dragover", (e) => { e.preventDefault(); wrap.classList.add("drop"); });
    wrap.addEventListener("dragleave", () => wrap.classList.remove("drop"));
    wrap.addEventListener("drop", (e) => {
      e.preventDefault(); wrap.classList.remove("drop");
      const f = e.dataTransfer.files[0];
      if (f) openFile(f);
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("#freeze").checked = store.get("csv-freeze", true);
    $("#bom").checked = store.get("csv-bom", true);
    bind();
    const saved = store.get(SAVE_KEY, null);
    if (saved && Array.isArray(saved.rows) && saved.rows.length) {
      rows = X.normalize(saved.rows); name = saved.name || name; delim = saved.delim || ",";
      $("#delim").value = delim;
      renderGrid(); renderStatus();
      $("#saveState").textContent = "지난번 문서를 불러왔습니다";
    } else load(Array.from({ length: NEW_ROWS }, () => Array(NEW_COLS).fill("")), name, ",");
    focusGrid();
  });
})();
