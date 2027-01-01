// 版面：欄位、拖曳、寬高、全螢幕
const ICW = (w) =>
    `<svg width="22" height="14" viewBox="0 0 22 14" aria-hidden="true"><rect x="1" y="1" width="20" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="3" y="3" width="${((16 * w) / 6).toFixed(1)}" height="8" rx="1" fill="currentColor"/></svg>`,
  ICMIN =
    '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 7h10" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  ICMAX =
    '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="2" y="2" width="10" height="10" rx="1" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
const VIZ = $("#viz"),
  DEF = [...document.querySelectorAll(".pn")].map((p) => [p.dataset.p, p.dataset.w, p.parentNode.id]);
const RM = matchMedia("(prefers-reduced-motion: reduce)");
let flipUntil = 0;
function flip(fn) {
  const P = [...document.querySelectorAll(".pn")],
    F = new Map(P.map((p) => [p, p.getBoundingClientRect()]));
  fn();
  if (RM.matches) return;
  flipUntil = performance.now() + 260;
  for (const p of P) {
    const a = F.get(p),
      b = p.getBoundingClientRect(),
      dx = a.left - b.left,
      dy = a.top - b.top,
      sx = a.width / (b.width || 1);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(sx - 1) < 0.01) continue;
    p.animate(
      [
        { transform: `translate(${dx}px,${dy}px)`, transformOrigin: "top left" },
        { transform: "none", transformOrigin: "top left" },
      ],
      { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
  }
}
function updPn(p) {
  p.style.gridColumn = `span ${p.dataset.w}`;
  if (!p.querySelector(":scope>.wr")) {
    const r = document.createElement("div");
    r.className = "wr";
    r.title = "拖曳調整寬度（雙擊還原）";
    p.append(r);
  }
  masonry(p);
  const m = p.classList.contains("min"),
    b = p.querySelector(".pm");
  b.innerHTML = m ? ICMAX : ICMIN;
  b.title = b.ariaLabel = m ? "展開" : "收合";
}
const SIDE = $("#side"),
  RIGHT = $("#right"),
  COLS = { side: SIDE, viz: VIZ, right: RIGHT },
  DEF3 = { side: ["laps"], viz: ["vid", "map", "gg", "sct"], right: ["charts"] },
  DEF3W = { map: 8, gg: 4 },
  WIDE = matchMedia("(min-width:1280px)");
const is3 = () => LY.cols === 3 && WIDE.matches,
  pnById = (id) => document.querySelector(`.pn[data-p="${id}"]`),
  pnIds = (C) => [...C.querySelectorAll(".pn")].map((p) => p.dataset.p);
function sideFull() {
  document.body.classList.toggle("sideempty", !SIDE.querySelector(".pn"));
  document.body.classList.toggle("rightempty", !RIGHT.querySelector(".pn"));
  placeSsp();
}
// masonry: each panel spans as many 4px grid rows as its height needs, so short panels pack under each other
function masonry(p) {
  if (!p || p.parentNode !== VIZ) {
    if (p) p.style.gridRowEnd = "";
    return;
  }
  const h = p.getBoundingClientRect().height;
  p.style.gridRowEnd = `span ${Math.max(1, Math.ceil((h + 12) / 4))}`;
}
const MRO = new ResizeObserver((es) => {
  for (const e of es) masonry(e.target);
});
document.querySelectorAll(".pn").forEach((p) => MRO.observe(p));
// width drag: snap to twelfths of the main area
{
  let wd = null,
    tip = null;
  const colW = () => (VIZ.clientWidth - 11 * 12) / 12;
  document.addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".wr");
    if (!h) return;
    e.preventDefault();
    const p = h.closest(".pn");
    wd = { p, h, x0: p.getBoundingClientRect().left };
    h.classList.add("on");
    h.setPointerCapture(e.pointerId);
    tip = document.createElement("div");
    tip.className = "wtip";
    document.body.append(tip);
  });
  document.addEventListener("pointermove", (e) => {
    if (!wd) return;
    const c = colW(),
      n = Math.max(2, Math.min(12, Math.round((e.clientX - wd.x0 + 12) / (c + 12))));
    tip.textContent = `${n}/12`;
    tip.style.left = e.clientX + 12 + "px";
    tip.style.top = e.clientY - 28 + "px";
    if (+wd.p.dataset.w !== n) {
      wd.p.dataset.w = n;
      updPn(wd.p);
      draw();
    }
  });
  const up = () => {
    if (!wd) return;
    wd.h.classList.remove("on");
    const K = is3() ? "w3" : "w";
    LY[K] = LY[K] || {};
    LY[K][wd.p.dataset.p] = wd.p.dataset.w;
    LY.wv = 12;
    saveLY();
    tip.remove();
    wd = null;
    draw();
  };
  document.addEventListener("pointerup", up);
  document.addEventListener("pointercancel", up);
  document.addEventListener("dblclick", (e) => {
    const h = e.target.closest(".wr");
    if (!h) return;
    const p = h.closest(".pn"),
      d = DEF.find((x) => x[0] === p.dataset.p),
      K = is3() ? "w3" : "w";
    p.dataset.w = is3() ? DEF3W[p.dataset.p] || 12 : d[1];
    updPn(p);
    if (LY[K]) delete LY[K][p.dataset.p];
    saveLY();
    draw();
  });
}
// side column splitter
const SSP = document.createElement("div");
SSP.className = "ssp";
SSP.title = "拖曳調整左欄寬度（雙擊還原）";
document.body.append(SSP);
const SSP2 = document.createElement("div");
SSP2.className = "ssp ssp2";
SSP2.title = "拖曳調整右欄寬度（雙擊還原）";
document.body.append(SSP2);
function setSW(w, right) {
  const v = right ? "--rw3" : is3() ? "--sw3" : "--sw";
  w = Math.max(220, Math.min(Math.round(innerWidth * (right || is3() ? 0.32 : 0.6)), w));
  document.querySelector(".app").style.setProperty(v, w + "px");
  placeSsp();
}
function placeSsp() {
  const pos = (E, r, x) => {
    E.style.left = x + "px";
    E.style.top = Math.max(0, r.top) + "px";
    E.style.height = Math.max(0, Math.min(innerHeight, r.bottom) - Math.max(0, r.top)) + "px";
  };
  const r = SIDE.getBoundingClientRect();
  pos(SSP, r, r.right + 1);
  const q = RIGHT.getBoundingClientRect();
  SSP2.style.display = is3() && RIGHT.querySelector(".pn") ? "block" : "none";
  pos(SSP2, q, q.left - 13);
}
addEventListener("scroll", placeSsp, { passive: true });
addEventListener("resize", placeSsp);
new ResizeObserver(placeSsp).observe(SIDE);
for (const [E, right] of [
  [SSP, false],
  [SSP2, true],
]) {
  let sd = null;
  const C = () => (right ? RIGHT : SIDE),
    key = () => (right ? "rw3" : is3() ? "sw3" : "sw");
  E.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    sd = { x: e.clientX, w: C().getBoundingClientRect().width };
    E.classList.add("on");
    E.setPointerCapture(e.pointerId);
  });
  E.addEventListener("pointermove", (e) => {
    if (sd) {
      setSW(sd.w + (right ? -1 : 1) * (e.clientX - sd.x), right);
      draw();
    }
  });
  const up = () => {
    if (!sd) return;
    sd = null;
    E.classList.remove("on");
    LY[key()] = Math.round(C().getBoundingClientRect().width);
    saveLY();
    draw();
  };
  E.addEventListener("pointerup", up);
  E.addEventListener("pointercancel", up);
  E.addEventListener("dblclick", () => {
    document.querySelector(".app").style.removeProperty("--" + key());
    delete LY[key()];
    saveLY();
    placeSsp();
    draw();
  });
}
new ResizeObserver(placeSsp).observe(RIGHT);
function applyLY() {
  if (LY.dv !== 3) {
    for (const k of ["order", "sideOrder", "o3", "w", "w3", "cols"]) delete LY[k];
    LY.dv = 3;
    saveLY();
  }
  const three = is3();
  document.body.classList.toggle("c3", three);
  $("#lycols").textContent = three ? "改為兩欄" : "改為三欄";
  const put = (ids, C) =>
    (ids || []).forEach((id) => {
      const p = pnById(id);
      if (p) C.append(p);
    });
  if (three) {
    const O = LY.o3 || DEF3,
      seen = new Set(Object.values(O).flat());
    for (const k in COLS) put(O[k], COLS[k]);
    put(
      DEF.map((d) => d[0]).filter((id) => !seen.has(id)),
      VIZ,
    );
  } else {
    DEF.forEach(([id, , c]) => put([id], COLS[c]));
    put(LY.order, VIZ);
    put(LY.sideOrder, SIDE);
  }
  if (LY.w && LY.wv !== 12) {
    LY.w = {};
    LY.w3 = {};
    LY.wv = 12;
  }
  const A = document.querySelector(".app");
  ["sw", "sw3", "rw3"].forEach((k) => A.style.removeProperty("--" + k));
  if (three) {
    if (LY.sw3) A.style.setProperty("--sw3", LY.sw3 + "px");
    if (LY.rw3) A.style.setProperty("--rw3", LY.rw3 + "px");
  } else if (LY.sw) A.style.setProperty("--sw", LY.sw + "px");
  sideFull();
  document.querySelectorAll(".pn").forEach((p) => {
    const id = p.dataset.p,
      Wm = three ? LY.w3 : LY.w;
    p.dataset.w =
      Wm && Wm[id] ? Wm[id] : three ? DEF3W[id] || 12 : (DEF.find((d) => d[0] === id) || [, 12])[1];
    p.classList.toggle("min", !!(LY.min && LY.min[id]));
    updPn(p);
  });
}
$("#lycols").addEventListener("click", () => {
  LY.cols = is3() ? 2 : 3;
  saveLY();
  applyLY();
  document.querySelectorAll(".pn").forEach(masonry);
  placeSsp();
  draw();
});
WIDE.addEventListener("change", () => {
  applyLY();
  placeSsp();
  draw();
});
function vTools() {
  document.body.classList.toggle("novt", LY.vt === false);
  $("#vtools").textContent = LY.vt === false ? "顯示對齊與匯出工具" : "隱藏對齊與匯出工具";
}
$("#vtools").addEventListener("click", () => {
  LY.vt = LY.vt === false;
  saveLY();
  vTools();
  draw();
});
vTools();
document.addEventListener("click", (e) => {
  const p = e.target.closest(".pn");
  if (!p || !e.target.closest(".ph")) return;
  const id = p.dataset.p;
  if (e.target.closest(".pm") || e.target.closest("h3")) {
    flip(() => {
      p.classList.toggle("min");
      updPn(p);
    });
    LY.min = LY.min || {};
    LY.min[id] = p.classList.contains("min");
  } else return;
  saveLY();
  draw();
});
{
  let dr = null,
    px = 0,
    py = 0;
  const place = () => {
    const el = document.elementFromPoint(px, py);
    if (!el) return;
    const t = el.closest(".pn");
    for (const C of [SIDE, RIGHT]) C.classList.toggle("dropok", C.contains(el) && dr.parentNode !== C);
    if (performance.now() < flipUntil) return;
    if (t && t !== dr) {
      const C = t.parentNode,
        r = t.getBoundingClientRect(),
        hz = r.width < C.clientWidth * 0.9,
        before = hz ? px < r.left + r.width / 2 : py < r.top + r.height / 2;
      if (before) {
        if (t.previousElementSibling !== dr) flip(() => C.insertBefore(dr, t));
      } else if (t.nextElementSibling !== dr) flip(() => C.insertBefore(dr, t.nextElementSibling));
      return;
    }
    if (!t) {
      const c = el.closest("#side,#viz,#right");
      if (c && dr.parentNode !== c)
        flip(() => {
          c.append(dr);
          sideFull();
        });
    }
  };
  const tick = () => {
    if (!dr) return;
    const m = 70,
      v = innerHeight;
    if (py < m) scrollBy(0, -Math.ceil((m - py) / 4));
    else if (py > v - m) scrollBy(0, Math.ceil((py - (v - m)) / 4));
    place();
    requestAnimationFrame(tick);
  };
  document.addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".hd");
    if (!h) return;
    e.preventDefault();
    dr = h.closest(".pn");
    dr.classList.add("drag");
    document.body.classList.add("dragging");
    h.setPointerCapture(e.pointerId);
    px = e.clientX;
    py = e.clientY;
    requestAnimationFrame(tick);
  });
  document.addEventListener("pointermove", (e) => {
    if (!dr) return;
    px = e.clientX;
    py = e.clientY;
  });
  const end = () => {
    if (!dr) return;
    document.querySelectorAll(".pn").forEach(masonry);
    dr.classList.remove("drag");
    document.body.classList.remove("dragging");
    dr = null;
    SIDE.classList.remove("dropok");
    RIGHT.classList.remove("dropok");
    sideFull();
    if (is3()) LY.o3 = { side: pnIds(SIDE), viz: pnIds(VIZ), right: pnIds(RIGHT) };
    else {
      LY.order = pnIds(VIZ);
      LY.sideOrder = pnIds(SIDE);
    }
    saveLY();
    draw();
  };
  document.addEventListener("pointerup", end);
  document.addEventListener("pointercancel", end);
}
$("#lyreset").addEventListener("click", () => {
  const keep = { onlySel: LY.onlySel, wv: 12, dv: 3 };
  setH("map", null);
  setH("gg", null);
  setH("charts", null);
  LY = keep;
  saveLY();
  applyLY();
  vTools();
  renderSide();
  draw();
});
{
  let cz = null;
  document.addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".chz");
    if (!h) return;
    e.preventDefault();
    const cv = h.parentElement.querySelector("canvas");
    cz = { h, cv, k: h.dataset.chz, y: e.clientY, h0: cv.clientHeight };
    h.classList.add("on");
    h.setPointerCapture(e.pointerId);
  });
  document.addEventListener("pointermove", (e) => {
    if (!cz) return;
    const v = Math.max(50, Math.min(320, Math.round(cz.h0 + e.clientY - cz.y)));
    cz.cv.style.height = v + "px";
    LY.chH = LY.chH || {};
    LY.chH[cz.k] = v;
    draw();
  });
  const up = () => {
    if (!cz) return;
    cz.h.classList.remove("on");
    cz = null;
    saveLY();
  };
  document.addEventListener("pointerup", up);
  document.addEventListener("pointercancel", up);
  document.addEventListener("dblclick", (e) => {
    const h = e.target.closest(".chz");
    if (!h) return;
    h.parentElement.querySelector("canvas").style.height = "";
    if (LY.chH) delete LY.chH[h.dataset.chz];
    saveLY();
    draw();
  });
}
function setH(id, h) {
  if (id === "charts") {
    LY.h = LY.h || {};
    const C = $("#charts");
    if (h != null && LY.chH) {
      LY.chH = {};
      C.querySelectorAll("canvas").forEach((c) => (c.style.height = ""));
    }
    if (h == null) {
      delete LY.h.charts;
      C.style.removeProperty("--chh");
    } else {
      h = Math.max(56, Math.min(260, Math.round(h)));
      LY.h.charts = h;
      C.style.setProperty("--chh", h + "px");
    }
    saveLY();
    draw();
    return;
  }
  const c = $("#" + id);
  LY.h = LY.h || {};
  if (h == null) {
    delete LY.h[id];
    c.style.height = "";
    c.style.aspectRatio = "";
    c.style.maxHeight = "";
  } else {
    h = Math.max(140, Math.min(Math.round(innerHeight * 0.92), h));
    LY.h[id] = h;
    c.style.height = h + "px";
    c.style.maxHeight = "none";
    if (id === "gg") c.style.aspectRatio = "auto";
  }
  saveLY();
  syncTools();
  draw();
}
{
  let rz = null;
  document.addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".rz");
    if (!h) return;
    e.preventDefault();
    const c = $("#" + h.dataset.rz),
      h0 =
        h.dataset.rz === "charts"
          ? (c.querySelector("canvas") || { clientHeight: 96 }).clientHeight
          : c.clientHeight;
    rz = {
      id: h.dataset.rz,
      y: e.clientY,
      h0,
      el: h,
      k: h.dataset.rz === "charts" ? 1 / Math.max(1, c.querySelectorAll("canvas").length) : 1,
    };
    h.classList.add("on");
    h.setPointerCapture(e.pointerId);
  });
  document.addEventListener("pointermove", (e) => {
    if (rz) setH(rz.id, rz.h0 + (e.clientY - rz.y) * rz.k);
  });
  const up = () => {
    if (rz) {
      rz.el.classList.remove("on");
      rz = null;
    }
  };
  document.addEventListener("pointerup", up);
  document.addEventListener("pointercancel", up);
}
for (const id of ["map", "gg", "charts"]) if (LY.h && LY.h[id]) setH(id, LY.h[id]);
applyLY();
try {
  if (LY.govsz) $("#govsz").value = LY.govsz;
} catch (e) {}
$("#govsz").addEventListener("change", (e) => {
  LY.govsz = e.target.value;
  saveLY();
});
if (LY.fnd) setTimeout(() => fndOpen(true));
S.gfix = true;
if (isFinite(LY.rot)) M.rot = +LY.rot;
if (LY.mdc === false) M.dc = false;
syncTools();
if (Array.isArray(LY.chOn)) S.on = LY.chOn.filter((k) => CH.some((c) => c.k === k));
// fullscreen with a theater fallback
function fsExit() {
  const t = document.querySelector(".theater");
  if (t) {
    t.classList.remove("theater");
    document.body.style.overflow = "";
  }
  fsLabels();
  draw();
}
function fsCharts() {
  const box = $("#vbox"),
    H = $("#vfsch"),
    C = $("#charts");
  if (!box || !H || !C) return;
  const on = document.fullscreenElement === box || box.classList.contains("theater");
  C._home = C._home || { p: C.parentNode, n: C.nextElementSibling };
  if (on && C.parentNode !== H) {
    H.append(C);
    H.hidden = false;
  } else if (!on && C.parentNode === H) {
    C._home.p.insertBefore(C, C._home.n);
    H.hidden = true;
  }
}
function fsAna() {
  const box = $("#tvbox"),
    H = $("#tvana"),
    A = $("#ana");
  if (!box || !H || !A) return;
  const on = document.fullscreenElement === box || box.classList.contains("theater");
  A._home = A._home || { p: A.parentNode, n: A.nextElementSibling };
  if (on && A.parentNode !== H) {
    H.append(A);
    H.hidden = false;
  } else if (!on && A.parentNode === H) {
    A._home.p.insertBefore(A, A._home.n);
    H.hidden = true;
  }
}
function fsLabels() {
  fsCharts();
  fsAna();
  document.querySelectorAll("[data-fs]").forEach((b) => {
    const el = $("#" + b.dataset.fs),
      on = document.fullscreenElement === el || el.classList.contains("theater");
    b.textContent = on ? "✕ 離開全螢幕" : b.dataset.sm ? "⛶ 放大" : "⛶ 全螢幕";
  });
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-fs]");
  if (!b) return;
  const el = $("#" + b.dataset.fs);
  if (document.fullscreenElement === el) {
    document.exitFullscreen().catch(() => {});
    return;
  }
  if (el.classList.contains("theater")) {
    fsExit();
    return;
  }
  try {
    if (!el.requestFullscreen) throw 0;
    await el.requestFullscreen();
  } catch (err) {
    el.classList.add("theater");
    document.body.style.overflow = "hidden";
  }
  fsLabels();
  draw();
});
document.addEventListener("fullscreenchange", () => {
  fsLabels();
  draw();
});
document.addEventListener("dblclick", async (e) => {
  const v = e.target.closest(".vw video");
  if (!v) return;
  e.preventDefault();
  const box = v.parentElement;
  if (document.fullscreenElement === box) {
    document.exitFullscreen().catch(() => {});
    return;
  }
  if (box.classList.contains("theater")) {
    fsExit();
    return;
  }
  try {
    await box.requestFullscreen();
  } catch (err) {
    box.classList.add("theater");
    document.body.style.overflow = "hidden";
  }
  fsLabels();
  draw();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.querySelector(".theater")) fsExit();
});
{
  const C = $("#charts");
  let dr = null,
    py = 0;
  const fl = (fn) => {
    const P = [...C.children],
      F = new Map(P.map((p) => [p, p.getBoundingClientRect().top]));
    fn();
    if (RM.matches) return;
    flipUntil = performance.now() + 220;
    for (const p of P) {
      const d = F.get(p) - p.getBoundingClientRect().top;
      if (Math.abs(d) > 1)
        p.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], {
          duration: 220,
          easing: "cubic-bezier(.2,.8,.2,1)",
        });
    }
  };
  const place = () => {
    if (performance.now() < flipUntil) return;
    const r0 = C.getBoundingClientRect();
    const el = document.elementFromPoint(r0.left + r0.width / 2, py)?.closest(".ch");
    if (!el || el === dr || el.parentNode !== C) return;
    const r = el.getBoundingClientRect(),
      before = py < r.top + r.height / 2;
    if (before) {
      if (el.previousElementSibling !== dr) fl(() => C.insertBefore(dr, el));
    } else if (el.nextElementSibling !== dr) fl(() => C.insertBefore(dr, el.nextElementSibling));
  };
  const tick = () => {
    if (!dr) return;
    const m = 70,
      v = innerHeight;
    if (py < m) scrollBy(0, -Math.ceil((m - py) / 4));
    else if (py > v - m) scrollBy(0, Math.ceil((py - (v - m)) / 4));
    place();
    requestAnimationFrame(tick);
  };
  C.addEventListener("pointerdown", (e) => {
    const h = e.target.closest(".chd");
    if (!h) return;
    e.preventDefault();
    e.stopPropagation();
    dr = h.closest(".ch");
    dr.classList.add("drag");
    h.setPointerCapture(e.pointerId);
    py = e.clientY;
    requestAnimationFrame(tick);
  });
  C.addEventListener("pointermove", (e) => {
    if (dr) py = e.clientY;
  });
  const end = () => {
    if (!dr) return;
    dr.classList.remove("drag");
    dr = null;
    const vis = [...C.children].map((x) => x.dataset.k),
      all = chOrd();
    let i = 0;
    LY.chOrder = all.map((k) => (vis.includes(k) ? vis[i++] : k));
    saveLY();
    renderChips();
    draw();
  };
  C.addEventListener("pointerup", end);
  C.addEventListener("pointercancel", end);
}
