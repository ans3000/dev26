/*
 * 결과 화면 → PNG 이미지. 바깥 라이브러리 없이 SVG foreignObject로 그린다.
 * 1) 찍을 노드를 화면 밖 상자(.snap-host)에 복제해 놓고(애니메이션은 끔)
 * 2) 계산된 스타일을 인라인으로 옮겨 적은 뒤
 * 3) SVG 안에 넣어 canvas로 그리고 PNG로 바꾼다.
 * 이미지는 브라우저 안에서만 만들어지고 어디로도 보내지 않는다.
 *
 * Snapshot.openDialog({ title, nodes, filename, extra, heading }) — 미리보기 팝업(이미지 저장 + extra 버튼).
 * heading: false면 이미지 맨 위 제목 줄을 빼고 날짜는 아래쪽에 적는다(결과에 이미 제목이 있을 때).
 */
(function (root) {
  "use strict";
  const { el, toast } = root.Common;
  const XHTML = "http://www.w3.org/1999/xhtml";
  // 쓸모없이 크기만 키우는 속성은 뺀다(-webkit- 중 그림에 영향을 주는 몇 개는 남김)
  const KEEP_WEBKIT = new Set(["-webkit-text-fill-color", "-webkit-background-clip", "-webkit-line-clamp", "-webkit-box-orient", "-webkit-text-stroke"]);
  const SKIP = new Set(["animation", "transition", "cursor", "pointer-events", "user-select", "will-change"]);

  // ---------- 기본값(브라우저 기본 스타일) ----------
  let sandbox = null;
  const defaults = new Map();
  function defaultStyle(tag) {
    if (defaults.has(tag)) return defaults.get(tag);
    if (!sandbox) {
      sandbox = document.createElement("iframe");
      sandbox.setAttribute("aria-hidden", "true");
      sandbox.style.cssText = "position:fixed;left:-9999px;top:0;width:10px;height:10px;border:0;visibility:hidden";
      document.body.append(sandbox);
    }
    const doc = sandbox.contentDocument;
    const node = doc.createElement(tag);
    doc.body.append(node);
    const cs = doc.defaultView.getComputedStyle(node);
    const map = {};
    for (let i = 0; i < cs.length; i++) map[cs[i]] = cs.getPropertyValue(cs[i]);
    node.remove();
    defaults.set(tag, map);
    return map;
  }

  const usable = (name) => !name.startsWith("--") && !SKIP.has(name) && !name.startsWith("animation-") && !name.startsWith("transition-")
    && (!name.startsWith("-webkit-") || KEEP_WEBKIT.has(name));

  /** 기본값과 같고 부모 값과도 같은 속성은 적지 않는다(상속돼도 결과가 같으므로). */
  function styleText(cs, base, parentCs) {
    let out = "";
    for (let i = 0; i < cs.length; i++) {
      const name = cs[i];
      if (!usable(name)) continue;
      const value = cs.getPropertyValue(name);
      if (value === base[name] && (!parentCs || value === parentCs.getPropertyValue(name))) continue;
      out += `${name}:${value};`;
    }
    return out;
  }

  /** src(화면 밖 복제본)의 계산된 스타일을 dst(내보낼 복제본)에 인라인으로 옮긴다. */
  function inlineStyles(src, dst, pseudoRules, counter) {
    const cs = getComputedStyle(src);
    const parentCs = src.parentElement ? getComputedStyle(src.parentElement) : null;
    dst.setAttribute("style", styleText(cs, defaultStyle(src.tagName.toLowerCase()), parentCs) + "animation:none;transition:none;");
    let id = null; // ::before와 ::after가 같은 표시(data-snap)를 함께 쓴다
    for (const pseudo of ["::before", "::after"]) {
      const ps = getComputedStyle(src, pseudo);
      const content = ps.getPropertyValue("content");
      if (!content || content === "none" || content === "normal") continue;
      if (!id) { id = `s${counter.n++}`; dst.setAttribute("data-snap", id); }
      pseudoRules.push(`[data-snap="${id}"]${pseudo}{${styleText(ps, defaultStyle("span"), null)}content:${content};}`);
    }
    if (src.tagName === "CANVAS") {
      try {
        const img = document.createElement("img");
        img.src = src.toDataURL();
        img.setAttribute("style", dst.getAttribute("style"));
        dst.replaceWith(img);
        return;
      } catch { /* 그릴 수 없는 캔버스는 빈칸으로 둔다 */ }
    }
    const sKids = src.children, dKids = dst.children;
    for (let i = 0; i < sKids.length; i++) inlineStyles(sKids[i], dKids[i], pseudoRules, counter);
  }

  const today = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };

  /**
   * nodes를 한 장의 이미지로. 화면에 붙어 있는 노드는 그 너비를 쓰고, 새로 만든 노드는 width(기본 720)를 쓴다.
   * 결과: { blob(PNG, 실패하면 null), url(미리보기용), width, height }
   */
  async function capture({ nodes, title, width, heading = true }) {
    const live = nodes.find((n) => n.isConnected);
    const w = Math.round(Math.min(960, Math.max(340, width || (live ? live.getBoundingClientRect().width : 720))));
    const host = el("div", { class: "snap-host", style: `width:${w}px` },
      heading ? el("div", { class: "snap-head" }, el("b", {}, title), el("span", {}, today())) : null,
      ...nodes.map((n) => (n.isConnected ? n.cloneNode(true) : n)),
      el("div", { class: "snap-foot" }, heading ? "LAB26" : `${today()} · LAB26`));
    host.querySelectorAll("button, .no-snap, input[type=file]").forEach((n) => n.remove());
    document.body.append(host);
    try {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const height = Math.ceil(host.getBoundingClientRect().height);
      const out = host.cloneNode(true);
      const pseudoRules = [];
      inlineStyles(host, out, pseudoRules, { n: 0 });
      out.setAttribute("xmlns", XHTML);
      out.removeAttribute("class");
      out.style.position = "static";
      out.style.left = "0";
      out.style.top = "0";
      if (pseudoRules.length) out.prepend(el("style", {}, pseudoRules.join("")));
      const xhtml = new XMLSerializer().serializeToString(out);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${height}"><foreignObject x="0" y="0" width="100%" height="100%">${xhtml}</foreignObject></svg>`;
      const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      const img = new Image();
      await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = () => reject(new Error("이미지를 그리지 못했습니다")); img.src = svgUrl; });
      const scale = Math.min(2, Math.max(1, root.devicePixelRatio || 1)) * (height * w > 8e6 ? 0.5 : 1);
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext("2d");
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, w, height);
      let blob = null;
      try { blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png")); } catch { blob = null; } // 일부 사파리는 막는다
      return { blob, url: blob ? URL.createObjectURL(blob) : svgUrl, width: w, height };
    } finally {
      host.remove();
    }
  }

  function download(blob, filename) {
    const link = el("a", { href: URL.createObjectURL(blob), download: filename });
    document.body.append(link);
    link.click();
    setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 0);
  }

  const safeName = (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, "_").slice(0, 60);

  /**
   * 미리보기 팝업. extra = [{ label, onClick }] (예: CSV 저장).
   * nodes는 배열 또는 배열을 돌려주는 함수.
   */
  async function openDialog({ title, nodes, filename, extra = [], width, heading = true }) {
    const name = `${safeName(filename || title)}_${today()}`;
    const status = el("p", { class: "muted snap-status" }, "이미지를 만드는 중…");
    const preview = el("div", { class: "snap-preview" }, status);
    const buttons = el("div", { class: "snap-actions" });
    const close = () => { modal.remove(); document.removeEventListener("keydown", onKey); if (shot && shot.blob) URL.revokeObjectURL(shot.url); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    const modal = el("div", { class: "snap-modal", role: "dialog", "aria-modal": "true", "aria-label": "결과 저장",
      onclick(e) { if (e.target === modal) close(); } },
    el("div", { class: "snap-card" },
      el("div", { class: "snap-top" }, el("b", {}, "결과 저장"), el("button", { class: "btn small", type: "button", onclick: close, "aria-label": "닫기" }, "✕")),
      preview, buttons));
    document.body.append(modal);
    document.addEventListener("keydown", onKey);
    let shot = null;
    const extraButtons = extra.map((x) => el("button", { class: "btn", type: "button", onclick: () => x.onClick() }, x.label));
    buttons.append(...extraButtons);
    try {
      shot = await capture({ nodes: typeof nodes === "function" ? nodes() : nodes, title, width, heading });
      if (!modal.isConnected) return;
      preview.replaceChildren(el("img", { src: shot.url, alt: `${title} 결과 이미지` }));
      if (!shot.blob) {
        buttons.prepend(el("p", { class: "muted" }, "이 브라우저는 이미지 파일을 만들 수 없어요. 미리보기를 길게 눌러 저장해 주세요."));
        return;
      }
      buttons.prepend(el("button", { class: "btn primary", type: "button", onclick: () => { download(shot.blob, `${name}.png`); toast("이미지를 저장했습니다"); } }, "이미지 저장"));
    } catch (err) {
      status.textContent = `이미지를 만들지 못했습니다: ${err.message}`;
    }
  }

  /**
   * 결과가 그려질 때마다 상자 위에 '결과 이미지 저장' 버튼을 붙인다.
   * container: 결과가 들어가는 요소, hasResult(container): 결과가 있는지, getOptions(): openDialog 인자
   */
  function attachBar(container, hasResult, getOptions) {
    const bar = el("div", { class: "snap-bar no-snap" },
      el("button", { class: "btn small", type: "button", onclick: () => openDialog({ heading: false, ...getOptions() }) }, "🖼 결과 이미지 저장"));
    const sync = () => {
      const want = hasResult(container);
      if (want && container.firstElementChild !== bar) container.prepend(bar);
      else if (!want && bar.isConnected) bar.remove();
    };
    new MutationObserver(sync).observe(container, { childList: true });
    sync();
  }

  root.Snapshot = { capture, openDialog, attachBar, download };
})(window);
