/*
 * 주사위 계산(화면 없음): 다면체 모양, 면 숫자, '이 면이 위로 오는' 회전.
 * 좌표: x 오른쪽, y 위, z 보는 사람 쪽(오른손 좌표). 화면에는 z를 버리는 정사영으로 그린다.
 */
(function (root) {
  "use strict";
  const PHI = (1 + Math.sqrt(5)) / 2;

  // ---------- 벡터 ----------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => scale(a, 1 / (len(a) || 1));

  // ---------- 3×3 행렬(행 우선 배열 9칸) ----------
  const mul = (A, B) => {
    const C = new Array(9);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
    return C;
  };
  const apply = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
  /** 단위 축 axis를 중심으로 angle만큼 도는 회전(로드리게스). */
  function axisAngle(axis, angle) {
    const [x, y, z] = norm(axis), c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
    return [t * x * x + c, t * x * y - s * z, t * x * z + s * y,
      t * x * y + s * z, t * y * y + c, t * y * z - s * x,
      t * x * z - s * y, t * y * z + s * x, t * z * z + c];
  }

  /**
   * 볼록 다면체의 꼭짓점만 주면 면을 찾는다: 세 점이 만드는 평면 바깥에 다른 점이 없으면 그 평면이 면.
   * 면 위의 점들은 바깥에서 볼 때 반시계 방향으로 정렬한다. (꼭짓점 20개 이하라 단순하게 다 따져도 빠르다)
   */
  function hullFaces(verts) {
    const EPS = 1e-6;
    const seen = new Set();
    const faces = [];
    for (let i = 0; i < verts.length; i++) for (let j = i + 1; j < verts.length; j++) for (let k = j + 1; k < verts.length; k++) {
      let n = cross(sub(verts[j], verts[i]), sub(verts[k], verts[i]));
      if (len(n) < EPS) continue;
      n = norm(n);
      let d = dot(n, verts[i]);
      let pos = 0, neg = 0;
      const on = [];
      verts.forEach((v, idx) => { const s = dot(n, v) - d; if (s > EPS) pos++; else if (s < -EPS) neg++; else on.push(idx); });
      if (pos && neg) continue;
      if (pos) { n = scale(n, -1); d = -d; } // 다른 점이 모두 안쪽(음수 쪽)이 되게 바깥 방향으로
      const key = [...on].sort((a, b) => a - b).join(",");
      if (seen.has(key)) continue;
      seen.add(key);
      const center = scale(on.reduce((s, idx) => add(s, verts[idx]), [0, 0, 0]), 1 / on.length);
      const a = norm(sub(verts[on[0]], center)), b = cross(n, a);
      on.sort((p, q) => {
        const vp = sub(verts[p], center), vq = sub(verts[q], center);
        return Math.atan2(dot(vp, b), dot(vp, a)) - Math.atan2(dot(vq, b), dot(vq, a));
      });
      faces.push({ idx: on, normal: n, center });
    }
    return faces;
  }

  /** 면 안쪽 원의 반지름(숫자 크기용)과 글자 '위' 방향(가장 먼 꼭짓점 쪽. 연 모양 d10은 뾰족한 끝). */
  function decorate(face, verts) {
    const pts = face.idx.map((i) => verts[i]);
    let inr = Infinity;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const e = norm(sub(q, p)), w = sub(face.center, p);
      inr = Math.min(inr, len(sub(w, scale(e, dot(w, e)))));
    });
    let far = pts[0], farD = -1;
    for (const p of pts) { const d2 = len(sub(p, face.center)); if (d2 > farD + 1e-6) { far = p; farD = d2; } }
    const toFar = sub(far, face.center);
    const up = norm(sub(toFar, scale(face.normal, dot(toFar, face.normal))));
    face.inr = inr;
    face.up = up;
    face.right = cross(up, face.normal);
    return face;
  }

  /** 마주 보는 면끼리 합이 같게(1↔n) 숫자를 붙인다. 마주 보는 면이 없는 d4는 차례대로. */
  function pairValues(faces) {
    const values = new Array(faces.length);
    const used = new Set();
    let lo = 1, hi = faces.length;
    faces.forEach((f, i) => {
      if (used.has(i)) return;
      used.add(i);
      values[i] = lo++;
      const j = faces.findIndex((g, jj) => !used.has(jj) && dot(f.normal, g.normal) < -0.999);
      if (j >= 0) { used.add(j); values[j] = hi--; }
    });
    return values;
  }

  // ---------- 모양 ----------
  function d10Verts() {
    // 오각 엇각기둥 쌍뿔(트래피조헤드론): 위·아래 꼭짓점 + 지그재그 띠 10개. 연 모양 면이 평평하려면 a = h(1-cos36°)/(1+cos36°)
    const h = 1, c36 = Math.cos(Math.PI / 5), a = (h * (1 - c36)) / (1 + c36);
    const v = [[0, 0, h], [0, 0, -h]];
    for (let k = 0; k < 5; k++) {
      const t1 = (k * 2 * Math.PI) / 5, t2 = t1 + Math.PI / 5;
      v.push([Math.cos(t1), Math.sin(t1), a], [Math.cos(t2), Math.sin(t2), -a]);
    }
    return v;
  }
  const signs = [-1, 1];
  const SHAPES = {
    d4: () => [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]],
    d6: () => signs.flatMap((x) => signs.flatMap((y) => signs.map((z) => [x, y, z]))),
    d8: () => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
    d10: d10Verts,
    d12: () => [
      ...signs.flatMap((x) => signs.flatMap((y) => signs.map((z) => [x, y, z]))),
      ...signs.flatMap((a) => signs.flatMap((b) => [[0, a / PHI, b * PHI], [a / PHI, b * PHI, 0], [a * PHI, 0, b / PHI]])),
    ],
    d20: () => signs.flatMap((a) => signs.flatMap((b) => [[0, a, b * PHI], [a, b * PHI, 0], [a * PHI, 0, b]])),
  };

  /**
   * 주사위 종류. size는 바깥 반지름 비율(모양마다 눈으로 비슷한 크기가 되게).
   * label(값) → 면에 쓸 글자, value(값) → 합계에 쓸 수.
   */
  // 실제 TRPG 주사위처럼 진한 색 + 흰 숫자(노란 d20만 검은 숫자)
  const TYPES = {
    d4: { name: "d4", title: "정사면체", shape: "d4", size: 1.3, color: "#2b2d33", ink: "#ffffff" },
    d6: { name: "d6", title: "정육면체", shape: "d6", size: 1.0, color: "#1f9a4a", ink: "#ffffff" },
    d8: { name: "d8", title: "정팔면체", shape: "d8", size: 1.12, color: "#6a35b8", ink: "#ffffff" },
    d10t: { name: "d10 십의 자리", short: "d10×10", title: "10면체 · 00~90", shape: "d10", size: 1.08, color: "#2167c9", ink: "#ffffff", tens: true },
    d10: { name: "d10 일의 자리", short: "d10", title: "10면체 · 0~9", shape: "d10", size: 1.08, color: "#e0402e", ink: "#ffffff", zero: true },
    d12: { name: "d12", title: "정십이면체", shape: "d12", size: 1.08, color: "#7a3b22", ink: "#ffffff" },
    d20: { name: "d20", title: "정이십면체", shape: "d20", size: 1.1, color: "#f2c21b", ink: "#1b1b1b" },
  };
  const TYPE_ORDER = ["d4", "d6", "d8", "d10t", "d10", "d12", "d20"];

  const cache = new Map();
  /**
   * 종류별 모양: { verts(바깥 반지름 1로 맞춤), faces[{idx, normal, center, inr, up, right, value, label}], picks }.
   * picks = 굴려서 나올 수 있는 결과. 보통은 면이지만, d4는 '위로 솟은 꼭짓점'의 숫자가 결과라 꼭짓점이다.
   */
  function solid(typeKey) {
    if (cache.has(typeKey)) return cache.get(typeKey);
    const type = TYPES[typeKey];
    const raw = SHAPES[type.shape]();
    const r = Math.max(...raw.map(len));
    const verts = raw.map((v) => scale(v, 1 / r));
    const faces = hullFaces(verts).map((f) => decorate(f, verts));
    const nums = pairValues(faces);
    faces.forEach((f, i) => {
      const n = nums[i];
      if (type.tens) { f.value = (n - 1) * 10; f.label = String((n - 1) * 10).padStart(2, "0"); }
      else if (type.zero) { f.value = n - 1; f.label = String(n - 1); }
      else { f.value = n; f.label = String(n); }
    });
    let picks = faces;
    if (type.shape === "d4") {
      // d4: 꼭짓점마다 숫자 1~4. 각 면에는 그 면 세 꼭짓점의 숫자를 모서리 쪽에 적는다(결과는 위 꼭짓점 숫자)
      picks = verts.map((v, i) => {
        const normal = norm(v);
        const helper = Math.abs(normal[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        const up = norm(cross(cross(normal, helper), normal));
        return { vertex: i, normal, up, right: cross(up, normal), value: i + 1, label: String(i + 1) };
      });
    }
    const s = { verts, faces, picks, type };
    cache.set(typeKey, s);
    return s;
  }

  /**
   * face(또는 d4 꼭짓점)가 정면(+z)을 보고 글자가 똑바로 서게 하는 회전. 행 = right, up, normal 이면 그 셋이 x, y, z로 간다.
   * spin(z축 기울기)과 tilt(위로 살짝 눕히기)로 '딱 정면' 대신 입체감 있게 놓는다.
   */
  function faceUpRotation(face, spin = 0, tilt = 0) {
    const base = [...face.right, ...face.up, ...face.normal];
    return mul(axisAngle([1, 0, 0], -tilt), mul(axisAngle([0, 0, 1], spin), base));
  }

  /** 굴린 결과들의 합. 십의 자리 d10과 일의 자리 d10이 하나씩 있으면 백분위(00+0 = 100)도 낸다. */
  function summarize(rolls) {
    const total = rolls.reduce((s, r) => s + r.value, 0);
    const tens = rolls.filter((r) => r.type === "d10t"), ones = rolls.filter((r) => r.type === "d10");
    const percentile = tens.length === 1 && ones.length === 1 ? (tens[0].value + ones[0].value) || 100 : null;
    return { total, percentile };
  }

  const api = { TYPES, TYPE_ORDER, solid, faceUpRotation, axisAngle, mul, apply, dot, norm, cross, summarize, hullFaces };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DiceCore = api;
})(typeof window !== "undefined" ? window : globalThis);
