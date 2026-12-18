/* 모든 페이지가 함께 쓰는 도구: 난수, DOM 만들기, 저장소, 테마, 상단 메뉴. */
(function (root) {
  "use strict";

  // ---------- 난수 ----------
  // Math.random 대신 crypto를 쓴다. 추첨 결과를 예측하기 어렵게 하기 위해서다.
  function cryptoUint32() {
    const buf = new Uint32Array(1);
    root.crypto.getRandomValues(buf);
    return buf[0];
  }

  /** 0 이상 max 미만 정수. 나머지 연산 편향(modulo bias)을 없애려고 범위를 넘는 값은 버린다. */
  function randomInt(max, source = cryptoUint32) {
    if (max <= 0) throw new Error("max must be positive");
    const limit = Math.floor(0x100000000 / max) * max;
    let value;
    do { value = source(); } while (value >= limit);
    return value % max;
  }

  /** 0 이상 1 미만 실수(32비트 두 개로 53비트 정밀도). */
  function randomFloat(source = cryptoUint32) {
    const high = source() >>> 5;
    const low = source() >>> 6;
    return (high * 67108864 + low) / 9007199254740992;
  }

  function shuffle(list, rng = randomInt) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = rng(i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /** items 중 하나를 weightOf(item) 비율로 고른다. */
  function weightedPick(items, weightOf, floatRng = randomFloat) {
    const total = items.reduce((sum, item) => sum + weightOf(item), 0);
    if (total <= 0) return null;
    let point = floatRng() * total;
    for (const item of items) {
      point -= weightOf(item);
      if (point < 0) return item;
    }
    return items[items.length - 1];
  }

  // ---------- DOM ----------
  /** el("div", {class: "a", onclick: fn}, "글자", childNode) — innerHTML을 쓰지 않아 XSS를 막는다. */
  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs || {})) {
      if (value === null || value === undefined || value === false) continue;
      if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
      else if (key === "class") node.className = value;
      else if (key === "dataset") Object.assign(node.dataset, value);
      else if (key in node && typeof value !== "string") node[key] = value;
      else node.setAttribute(key, value === true ? "" : value);
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.append(child instanceof Node ? child : String(child));
    }
    return node;
  }

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

  // ---------- 저장소 ----------
  // 사파리 사생활 보호 모드 등에서 localStorage가 예외를 던질 수 있어 감싼다.
  const store = {
    get(key, fallback) {
      try {
        const raw = root.localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch { return fallback; }
    },
    set(key, value) {
      try { root.localStorage.setItem(key, JSON.stringify(value)); } catch { /* 저장 실패는 무시 */ }
    },
  };

  // ---------- 테마·메뉴 ----------
  // [주소, 이름] 또는 [이름, [[주소, 이름], ...]] — 두 번째 꼴은 펼치는 묶음 메뉴
  const PAGES = [
    ["index.html", "홈"],
    ["명일방주", [
      ["ark.html#op", "랜덤 편성"],
      ["ark.html#is", "통합 전략 뽑기"],
      ["gacha.html", "헤드헌팅"],
    ]],
    ["saju.html", "사주"],
    ["tarot.html", "타로"],
    ["omikuji.html", "오미쿠지"],
    ["santong.html", "산통점"],
    ["동아리 · 크루", [
      ["group.html", "궁합 보기"],
      ["draw.html#team", "팀 나누기"],
    ]],
    ["draw.html", "뽑기"],
    ["csv.html", "CSV 편집"],
    ["게임", [
      ["chess.html", "증강 체스"],
      ["janggi.html", "증강 장기"],
      ["othello.html", "오셀로"],
      ["blackjack.html", "블랙잭"],
      ["rummy.html", "타일 러미"],
      ["gachasim.html", "가챠 시뮬레이터"],
    ]],
  ];

  function applyTheme(theme) {
    if (theme) document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
  }

  function mountHeader() {
    const here = location.pathname.split("/").pop() || "index.html";
    const page = (href) => href.split("#")[0];
    const link = ([href, label]) => el("a", { href, class: page(href) === here ? "active" : null }, label);
    const group = ([label, items]) => {
      const box = el("details", { class: "nav-group" },
        el("summary", { class: items.some(([href]) => page(href) === here) ? "active" : null }, label),
        el("div", { class: "nav-menu" }, items.map(link)));
      // 메뉴를 고르거나 바깥을 누르면 닫는다
      box.addEventListener("click", (e) => { if (e.target.closest("a")) box.open = false; });
      document.addEventListener("click", (e) => { if (!box.contains(e.target)) box.open = false; });
      return box;
    };
    const nav = el("nav", { class: "site-nav" },
      PAGES.map((item) => (Array.isArray(item[1]) ? group(item) : link(item))));
    const themeButton = el("button", {
      class: "theme-btn", type: "button", title: "라이트/다크 전환",
      onclick() {
        const dark = document.documentElement.dataset.theme
          ? document.documentElement.dataset.theme === "dark"
          : root.matchMedia("(prefers-color-scheme: dark)").matches;
        const next = dark ? "light" : "dark";
        applyTheme(next);
        store.set("theme", next);
      },
    }, "◐");
    document.body.prepend(el("header", { class: "site-header" },
      el("a", { class: "brand", href: "index.html" }, "앤스 실험실"), nav, themeButton));
  }

  function toast(message) {
    const box = el("div", { class: "toast" }, message);
    document.body.append(box);
    setTimeout(() => box.classList.add("show"), 10);
    setTimeout(() => { box.classList.remove("show"); setTimeout(() => box.remove(), 300); }, 2200);
  }

  const api = { randomInt, randomFloat, shuffle, weightedPick, el, $, $$, store, applyTheme, mountHeader, toast, cryptoUint32 };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Common = api;

  if (typeof document !== "undefined") {
    applyTheme(store.get("theme", null));
    document.addEventListener("DOMContentLoaded", mountHeader);
    // 설정 창: [data-dialog="#id"]를 누르면 열고, [data-close]·바깥 누르기로 닫는다.
    // [data-proxy="#btn"]은 그 버튼을 대신 누르고 창을 닫는다(예: 설정 창 안의 '새 게임').
    document.addEventListener("click", (e) => {
      const opener = e.target.closest("[data-dialog]");
      if (opener) { const d = document.querySelector(opener.dataset.dialog); if (d && d.showModal) d.showModal(); return; }
      const dlg = e.target.closest("dialog");
      if (e.target.tagName === "DIALOG") { e.target.close(); return; } // 바깥(배경) 누르기
      const proxy = e.target.closest("[data-proxy]");
      if (proxy) { const t = document.querySelector(proxy.dataset.proxy); if (t) t.click(); }
      if (dlg && (e.target.closest("[data-close]") || proxy)) dlg.close();
    });
  }
})(typeof window !== "undefined" ? window : globalThis);
