// 選圈、基準圈、對齊前處理、內插
function allLaps() {
  return S.ses.flatMap((s) => s.laps);
}
const lapById = (id) => allLaps().find((l) => l.id === id);
function addSel(L, asRef) {
  if (!S.sel.includes(L.id)) {
    S.sel.push(L.id);
    while (S.sel.length > 6) {
      const i = S.sel.findIndex((x) => x !== S.ref && x !== L.id);
      delete S.col[S.sel[i]];
      S.sel.splice(i, 1);
    }
    S.col[L.id] = freeCol(L.id) ?? 0;
  }
  if (asRef || !S.ref) S.ref = L.id;
}
function cycleCol(L) {
  if (!S.sel.includes(L.id)) {
    toggle(L);
    return;
  }
  const k = freeCol(L.id, S.col[L.id]);
  if (k == null) {
    if (L.id === S.ref && S.sel.length === 1) {
      S.col[L.id] = freeCol(L.id) ?? 0;
      S.ep++;
      refresh();
      return;
    }
    toggle(L);
    return;
  }
  S.col[L.id] = k;
  S.ep++;
  renderSide();
  renderSect();
  draw();
}
function toggle(L) {
  if (S.sel.includes(L.id)) {
    if (L.id === S.ref && S.sel.length === 1) return;
    S.sel = S.sel.filter((x) => x !== L.id);
    delete S.col[L.id];
    if (S.ref === L.id) {
      S.ref = S.sel[0];
      S.view = null;
    }
    refresh();
  } else {
    addSel(L);
    const f = vidFollow(L);
    refresh();
    if (f) jumpStart();
  }
}
function vidFollow(L) {
  if (L.theo || typeof VS === "undefined") return false;
  const V = VS.find((V) => !V.theo && V.url && V.offs[L.s.id] != null);
  if (!V) return false;
  V.lap = L.id;
  return true;
}

function prep() {
  const R = lapById(S.ref);
  if (!R) return;
  const rl = R.D.len;
  const kc = Math.cos((R.D.lat[0] * Math.PI) / 180),
    RX = Float64Array.from(R.D.lon, (v) => v * 111320 * kc),
    RY = Float64Array.from(R.D.lat, (v) => v * 110574),
    rn = R.D.n;
  for (const L of sel()) {
    const D = L.D,
      n = D.n;
    L.shift = [0, 0];
    L.plat = D.lat;
    L.plon = D.lon;
    if (L === R) {
      L.x = Float64Array.from(D.d);
      L.off = new Float64Array(n);
      L.flat = Float64Array.from(D.lat);
      L.flon = Float64Array.from(D.lon);
    } else {
      const run = (sx, sy) => {
        const x = new Float64Array(n),
          off = new Float64Array(n),
          fla = new Float64Array(n),
          flo = new Float64Array(n);
        let jp = 0,
          px = 0,
          a11 = 0,
          a12 = 0,
          a22 = 0,
          b1 = 0,
          b2 = 0;
        for (let i = 0; i < n; i++) {
          const qx = D.lon[i] * 111320 * kc + sx,
            qy = D.lat[i] * 110574 + sy;
          let bd = 1e18,
            bj = jp,
            bu = 0;
          for (let j = Math.max(0, jp - 8); j <= Math.min(rn - 2, jp + 60); j++) {
            const ax = RX[j],
              ay = RY[j],
              vx = RX[j + 1] - ax,
              vy = RY[j + 1] - ay,
              l2 = vx * vx + vy * vy || 1;
            let u = ((qx - ax) * vx + (qy - ay) * vy) / l2;
            u = Math.max(0, Math.min(1, u));
            const dx = ax + u * vx - qx,
              dy = ay + u * vy - qy,
              dd = dx * dx + dy * dy;
            if (dd < bd) {
              bd = dd;
              bj = j;
              bu = u;
            }
          }
          jp = bj;
          px = Math.max(px, R.D.d[bj] + bu * (R.D.d[bj + 1] - R.D.d[bj]));
          x[i] = px;
          const vx = RX[bj + 1] - RX[bj],
            vy = RY[bj + 1] - RY[bj],
            fx = RX[bj] + bu * vx,
            fy = RY[bj] + bu * vy,
            ln = Math.hypot(vx, vy) || 1,
            nx = -vy / ln,
            ny = vx / ln,
            o = nx * (qx - fx) + ny * (qy - fy);
          off[i] = o;
          fla[i] = fy / 110574;
          flo[i] = fx / (111320 * kc);
          if (Math.abs(o) < 8) {
            a11 += nx * nx;
            a12 += nx * ny;
            a22 += ny * ny;
            b1 += nx * o;
            b2 += ny * o;
          }
        }
        const det = a11 * a22 - a12 * a12;
        return {
          x,
          off,
          fla,
          flo,
          tx: det ? -(a22 * b1 - a12 * b2) / det : 0,
          ty: det ? -(a11 * b2 - a12 * b1) / det : 0,
        };
      };
      let sx = 0,
        sy = 0,
        r = run(0, 0);
      if (S.gfix)
        for (let it = 0; it < 4; it++) {
          sx += r.tx;
          sy += r.ty;
          const m = Math.hypot(sx, sy);
          if (m > 8) {
            sx *= 8 / m;
            sy *= 8 / m;
          }
          r = run(sx, sy);
          if (Math.hypot(r.tx, r.ty) < 0.02) break;
        }
      L.x = r.x;
      L.off = r.off;
      L.flat = r.fla;
      L.flon = r.flo;
      L.shift = [sx, sy];
      if (sx || sy) {
        L.plat = Float64Array.from(D.lat, (v) => v + sy / 110574);
        L.plon = Float64Array.from(D.lon, (v) => v + sx / (111320 * kc));
      }
    }
    L.delta = new Float64Array(n);
    for (let i = 0; i < n; i++) L.delta[i] = D.t[i] - interp(R.D.d, R.D.t, L.x[i]);
  }
  S.secD = [0];
  S.secT = [0];
  for (let i = 1; i < R.D.n; i++)
    if (R.D.sec[i] !== R.D.sec[i - 1]) {
      S.secD.push(R.D.d[i]);
      S.secT.push(R.D.t[i]);
    }
  S.secD.push(rl);
  S.secT.push(R.D.t[R.D.n - 1]);
  S.secX = S.ax === "t" ? S.secT : S.secD;
  S.ep = (S.ep || 0) + 1;
  if (!S.view) S.view = [0, axMax()];
}
function bs(a, x) {
  let lo = 0,
    hi = a.length - 1;
  if (x <= a[0]) return 0;
  if (x >= a[hi]) return hi - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    a[m] <= x ? (lo = m) : (hi = m);
  }
  return lo;
}
function interp(xs, ys, x) {
  const i = bs(xs, x);
  const x0 = xs[i],
    x1 = xs[i + 1] ?? x0;
  const f = x1 > x0 ? Math.min(1, Math.max(0, (x - x0) / (x1 - x0))) : 0;
  return ys[i] + (ys[i + 1] - ys[i] || 0) * f;
}
const sel = () => S.sel.map(lapById).filter(Boolean);
const xa = (L) => (S.ax === "t" ? L.D.t : L.x);
const axMax = () => (S.ax === "t" ? Math.max(...sel().map((l) => l.D.t[l.D.n - 1])) : lapById(S.ref).D.len);
const axl = (v) => (S.ax === "t" ? +v.toFixed(1) + " s" : Math.round(v) + " m");
const arr = (L, k) => (k === "delta" ? L.delta : k === "off" ? L.off : L.D[k]);
const lapName = (L) => (L.theo ? L.s.info.driver + " 理論最佳" : L.s.info.driver + " 第 " + L.n + " 圈");
