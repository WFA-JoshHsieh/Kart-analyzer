// 分頁切換、refresh、圖表與賽道圖的滑鼠操作、檔案拖放
// ---------- tabs ----------
function setTab(t) {
  document.querySelectorAll(".tabs [data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === t));
  const th = t === "theo";
  $("#tpage").hidden = !th;
  document.querySelector("main.app").hidden = th;
  if (typeof SSP !== "undefined") {
    SSP.style.visibility = th ? "hidden" : "";
  }
  if (typeof SSP2 !== "undefined") SSP2.style.visibility = th ? "hidden" : "";
  if (typeof useGrp === "function") useGrp(th ? TVS : VM);
  if (th) {
    renderAna();
    renderTP();
  } else {
    vStatusAll();
    if (typeof placeSsp === "function") placeSsp();
    draw();
  }
}
document.querySelector(".tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (b) setTab(b.dataset.tab);
});
function refresh() {
  prep();
  renderSide();
  renderSec();
  renderChips();
  renderSect();
  renderSlots();
  renderAna();
  renderFnd();
  renderTP();
  draw();
  saveState();
}
const ro2 = new ResizeObserver(() => draw());

function bindChart(cv) {
  let dr = null;
  const toX = (e) => {
    const r = cv.getBoundingClientRect(),
      [v0, v1] = S.view;
    return v0 + ((e.clientX - r.left - PL) / (r.width - PL - PR)) * (v1 - v0);
  };
  cv.addEventListener("pointermove", (e) => {
    if (S.pin) return;
    S.cur = Math.max(S.view[0], Math.min(S.view[1], toX(e)));
    draw();
  });
  cv.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") {
      dr = toX(e);
    }
  });
  cv.addEventListener("pointerup", (e) => {
    if (dr != null) {
      const b = toX(e),
        a = dr;
      dr = null;
      if (Math.abs(b - a) > (S.view[1] - S.view[0]) * 0.02) {
        S.view = [Math.max(0, Math.min(a, b)), Math.min(axMax(), Math.max(a, b))];
        draw();
      } else {
        S.pin = !S.pin;
        S.cur = Math.max(S.view[0], Math.min(S.view[1], b));
        draw();
      }
    }
  });
  cv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const R = axMax(),
        c = toX(e),
        [v0, v1] = S.view,
        f = Math.max(0.8, Math.min(1.25, Math.exp(wheelDY(e) * (e.ctrlKey ? 0.01 : 0.0025))));
      let a = c - (c - v0) * f,
        b = c + (v1 - c) * f;
      if (b - a >= R) {
        a = 0;
        b = R;
      }
      a = Math.max(0, a);
      b = Math.min(R, b);
      if (b - a > (S.ax === "t" ? 1 : 20)) S.view = [a, b];
      draw();
    },
    { passive: false },
  );
  cv.addEventListener("dblclick", () => {
    S.view = [0, axMax()];
    draw();
  });
}
{
  const cv = $("#map"),
    pts = new Map();
  let drag = null,
    pinch = null;
  const zoomAt = (mx, my, f) => {
    const z = Math.max(1, Math.min(80, M.z * f));
    f = z / M.z;
    M.ox = mx - (mx - M.ox) * f;
    M.oy = my - (my - M.oy) * f;
    M.z = z;
    if (M.z === 1) {
      M.ox = M.oy = 0;
    }
    draw();
  };
  const rel = (e) => {
    const r = cv.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  S.zoomAt = zoomAt;
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, rel(e));
    if (pts.size === 1) drag = { p: rel(e), ox: M.ox, oy: M.oy, m: false, rot: e.shiftKey ? M.rot : null };
    else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: M.z };
      drag = null;
    }
  });
  cv.addEventListener("pointermove", (e) => {
    const p = rel(e);
    if (pts.has(e.pointerId)) pts.set(e.pointerId, p);
    if (pinch && pts.size === 2) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (pinch.z * d) / pinch.d / M.z);
      return;
    }
    if (drag && pts.size === 1) {
      const dx = p[0] - drag.p[0],
        dy = p[1] - drag.p[1];
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.m = true;
      if (drag.m) {
        if (drag.rot != null) {
          const r = cv.getBoundingClientRect(),
            cx = r.width / 2,
            cy = r.height / 2,
            a0 = Math.atan2(drag.p[1] - cy, drag.p[0] - cx),
            a1 = Math.atan2(p[1] - cy, p[0] - cx);
          M.rot = (((drag.rot + ((a1 - a0) * 180) / Math.PI) % 360) + 360) % 360;
          draw();
          return;
        }
        M.follow = false;
        syncTools();
        M.ox = drag.ox + dx;
        M.oy = drag.oy + dy;
        draw();
        return;
      }
    }
    const R = lapById(S.ref);
    if (!R || !S.P || (drag && drag.m) || S.pin) return;
    let bd = 1e9,
      bi = -1;
    for (let i = 0; i < R.D.n; i++) {
      const [px, py] = S.P(R.D.lat[i], R.D.lon[i]);
      const d = (px - p[0]) ** 2 + (py - p[1]) ** 2;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    if (bd < 900) {
      S.cur = (S.ax === "t" ? R.D.t : R.D.d)[bi];
      draw();
    }
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (!pts.size) {
      if (drag && drag.rot != null && drag.m) {
        LY.rot = Math.round(M.rot);
        saveLY();
      }
      drag = null;
    }
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
  cv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const [mx, my] = rel(e);
      zoomAt(mx, my, Math.max(0.8, Math.min(1.25, Math.exp(-wheelDY(e) * (e.ctrlKey ? 0.012 : 0.0025)))));
    },
    { passive: false },
  );
  cv.addEventListener("gesturestart", (e) => e.preventDefault());
  cv.addEventListener("gesturechange", (e) => {
    e.preventDefault();
    if (Math.abs(e.rotation) > 2) {
      M.rot = (((M.rot + (e.rotation - (cv._gr || 0))) % 360) + 360) % 360;
      cv._gr = e.rotation;
      draw();
    }
  });
  cv.addEventListener("gestureend", () => {
    cv._gr = 0;
    LY.rot = M.rot;
    saveLY();
  });
  cv.addEventListener("dblclick", () => {
    M.z = 1;
    M.ox = M.oy = 0;
    M.follow = false;
    secOn(-1);
    syncTools();
    draw();
  });
}
function syncTools() {
  document.querySelectorAll(".mtools [data-mt]").forEach((b) => {
    const t = b.dataset.mt;
    b.classList.toggle("on", (t === "follow" && M.follow) || (t === "dc" && M.dc));
  });
}
document.querySelector(".mtools").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mt]");
  if (!b) return;
  const t = b.dataset.mt,
    cv = $("#map"),
    w = cv.clientWidth,
    h = cv.clientHeight;
  if (t === "in") S.zoomAt(w / 2, h / 2, 1.5);
  if (t === "out") S.zoomAt(w / 2, h / 2, 1 / 1.5);
  if (t === "reset") {
    M.z = 1;
    M.ox = M.oy = 0;
    M.follow = false;
    M.rot = 0;
    LY.rot = 0;
    saveLY();
    secOn(-1);
  }
  if (t === "follow") {
    M.follow = !M.follow;
    if (M.follow) {
      M.z = Math.max(M.z, 6);
      if (S.cur == null) S.cur = S.view[0];
    }
  }
  if (t === "rl" || t === "rr") {
    M.rot = (((M.rot + (t === "rr" ? 15 : -15)) % 360) + 360) % 360;
    LY.rot = M.rot;
    saveLY();
    if (M.z > 1 && S.secOn >= 0) fitSec(S.secOn);
  }
  if (t === "dc") {
    M.dc = !M.dc;
    LY.mdc = M.dc;
    saveLY();
  }
  syncTools();
  draw();
});
syncTools();
document.querySelector(".pn[data-p=laps]").addEventListener("change", (e) => {
  if (e.target.id === "onlysel") {
    LY.onlySel = e.target.checked;
    saveLY();
    renderSide();
  }
});
document.querySelector(".pn[data-p=laps]").addEventListener("click", (e) => {
  const c = e.target.closest("[data-col]");
  if (c) {
    LY.ses = LY.ses || {};
    LY.ses[c.dataset.col] = !LY.ses[c.dataset.col];
    saveLY();
    renderSide();
    return;
  }
  if (e.target.id === "sescol") {
    const all = S.ses.every((s) => LY.ses && LY.ses[s.label]);
    LY.ses = {};
    if (!all) S.ses.forEach((s) => (LY.ses[s.label] = true));
    saveLY();
    renderSide();
    return;
  }
  const rm = e.target.closest("[data-rm]");
  if (rm) {
    const id = rm.dataset.rm;
    (async () => {
      if (!S.sample) {
        if (!(await askOk("移除「" + sesById(id).label + "」？存在這個瀏覽器裡的這份數據也會一起刪除。")))
          return;
        quiet(DB.delSes(id));
      }
      S.ses = S.ses.filter((s) => s.id !== id);
      S.sel = S.sel.filter((x) => !x.startsWith(id + "-"));
      if (!lapById(S.ref)) {
        S.ref = S.sel[0] || (S.ses[0] && S.ses[0].best.id) || null;
        if (S.ref && !S.sel.includes(S.ref)) S.sel.push(S.ref);
      }
      S.view = null;
      S.cur = null;
      refresh();
    })();
    return;
  }
  const rf = e.target.closest("[data-ref]");
  if (rf) {
    const L = lapById(rf.dataset.ref);
    addSel(L, true);
    S.view = null;
    const f = vidFollow(L);
    refresh();
    if (f) jumpStart();
    return;
  }
  const tr = e.target.closest("tr.lp");
  if (tr) toggle(lapById(tr.dataset.id));
});
$("#chips").addEventListener("click", (e) => {
  const ax = e.target.closest("[data-ax]");
  if (ax) {
    S.ax = ax.dataset.ax;
    S.view = null;
    S.cur = null;
    refresh();
    return;
  }
  const b = e.target.closest("[data-ch]");
  if (!b) return;
  const k = b.dataset.ch;
  S.on = S.on.includes(k) ? S.on.filter((x) => x !== k) : [...S.on, k];
  LY.chOn = S.on;
  saveLY();
  renderChips();
  draw();
});
function secOn(j) {
  S.secOn = j;
  document
    .querySelectorAll("#secbar button")
    .forEach((x) => x.classList.toggle("on", +x.dataset.sec === j && j >= 0));
}
function fitSec(j) {
  fitRange(S.secD[j], S.secD[j + 1]);
}
function fitRange(d0, d1) {
  const R = lapById(S.ref),
    cv = $("#map");
  if (!R || !cv.clientWidth) return;
  proj();
  const D = R.D;
  let a = 1e9,
    b = -1e9,
    c = 1e9,
    d = -1e9;
  for (let i = 0; i < D.n; i++) {
    if (D.d[i] < d0 || D.d[i] > d1) continue;
    const [x, y] = S.base(D.lat[i], D.lon[i]);
    a = Math.min(a, x);
    b = Math.max(b, x);
    c = Math.min(c, y);
    d = Math.max(d, y);
  }
  if (!(b > a)) return;
  const w = cv.clientWidth,
    h = cv.clientHeight,
    z = Math.max(1, Math.min(80, Math.min((w - 70) / (b - a), (h - 70) / (d - c))));
  M.z = z;
  M.ox = w / 2 - ((a + b) / 2) * z;
  M.oy = h / 2 - ((c + d) / 2) * z;
  M.follow = false;
  syncTools();
}
$("#secbar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-sec]");
  if (!b) return;
  let j = +b.dataset.sec;
  if (j >= 0 && S.secOn === j) j = -1;
  const X = S.secX;
  const pd = S.ax === "t" ? 1 : 15;
  S.view = j < 0 ? [0, axMax()] : [Math.max(0, X[j] - pd), Math.min(axMax(), X[j + 1] + pd)];
  secOn(j);
  if (j < 0) {
    M.z = 1;
    M.ox = M.oy = 0;
  } else fitSec(j);
  draw();
});
$("#fi").addEventListener("change", (e) => {
  loadFiles([...e.target.files]);
  e.target.value = "";
});
$("#clr").addEventListener("click", async () => {
  if (
    S.ses.length &&
    !S.sample &&
    !(await askOk(
      "清除全部數據？存在這個瀏覽器裡的數據、影片對齊與記住的影片都會刪除，無法復原。需要保留的話請先「匯出備份」。",
    ))
  )
    return;
  quiet(DB.clear());
  ALN = {};
  VS.forEach((V) => (V.offs = {}));
  hideAsk();
  S.ses = [];
  S.sel = [];
  S.ref = null;
  S.view = null;
  S.cur = null;
  S.sample = false;
  status("已清除。");
  refresh();
});
let dc = 0;
addEventListener("dragenter", (e) => {
  e.preventDefault();
  dc++;
  $("#drop").classList.add("on");
});
addEventListener("dragleave", () => {
  if (--dc <= 0) {
    dc = 0;
    $("#drop").classList.remove("on");
  }
});
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault();
  dc = 0;
  $("#drop").classList.remove("on");
  if (e.dataTransfer.files.length) loadFiles([...e.dataTransfer.files]);
});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  CC = {};
  renderSide();
  renderSect();
  draw();
});
new MutationObserver(() => {
  CC = {};
  renderSide();
  renderSect();
  draw();
}).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
