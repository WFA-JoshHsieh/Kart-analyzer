// 影片上的儀表（overlay）
// ---------- gauge overlay ----------
function theoRows(segs, K, acc) {
  return segs.map((g, k) => {
    const sb = g.l.s.bsec[g.j];
    return k < K
      ? { n: "S" + (g.j + 1), lap: g.l.n, v: g.l.secs[g.j], d: g.l.secs[g.j] - sb }
      : k === K
        ? { n: "S" + (g.j + 1), lap: g.l.n, live: acc - g.acc }
        : { n: "S" + (g.j + 1), lap: g.l.n };
  });
}
function lapAtSession(s, ts) {
  let st = 0;
  for (const l of s.laps.filter((o) => typeof o.n === "number").sort((a, b) => a.n - b.n)) {
    if (ts >= st && ts < st + l.time) return [l, ts - st];
    st += l.time;
  }
  return [null, 0];
}
function ovPath(L, bx, by, bw, bh) {
  const k = [bx, by, bw, bh].join(),
    c = L._ovp;
  if (c && c.k === k) return c;
  const D = L.D,
    kc = Math.cos((D.lat[0] * Math.PI) / 180);
  let a = 1e9,
    b = -1e9,
    cc = 1e9,
    d = -1e9;
  for (let i = 0; i < D.n; i++) {
    const X = D.lon[i] * kc,
      Y = D.lat[i];
    a = Math.min(a, X);
    b = Math.max(b, X);
    cc = Math.min(cc, Y);
    d = Math.max(d, Y);
  }
  const sc = Math.min(bw / (b - a), bh / (d - cc)),
    ox = bx + (bw - (b - a) * sc) / 2,
    oy = by + (bh - (d - cc) * sc) / 2;
  const pt = (la, lo) => [ox + (lo * kc - a) * sc, oy + bh - (oy - by) * 2 - (la - cc) * sc + (oy - by)];
  const p = new Path2D();
  for (let i = 0; i < D.n; i++) {
    const [x, y] = pt(D.lat[i], D.lon[i]);
    i ? p.lineTo(x, y) : p.moveTo(x, y);
  }
  p.closePath();
  return (L._ovp = { k, p, pt });
}
function secRows(L, t) {
  const s = L.s,
    n = s.nsec;
  if (!n) return null;
  let sc = L.secs.length === n && L.secs.every((v) => v > 0) ? L.secs : null;
  if (!sc) {
    const D = L.D,
      b = [0];
    for (let i = 1; i < D.n; i++) if (D.sec[i] !== D.sec[i - 1]) b.push(D.t[i]);
    b.push(L.time);
    if (b.length !== n + 1) return null;
    sc = b.slice(1).map((v, j) => v - b[j]);
  }
  let c = 0;
  return sc.map((v, j) => {
    const a = c;
    c += v;
    return t >= c
      ? { n: "S" + (j + 1), v, d: v - s.bsec[j] }
      : t >= a
        ? { n: "S" + (j + 1), live: t - a }
        : { n: "S" + (j + 1) };
  });
}
// time the LEFT slot needs to reach the place where lap Lr is at in-lap time tin
function posTime(VL, Lr, tin) {
  const ax = (R, L) => (R === L ? L.D.d : (L._axb = L._axb || {})[R.id] || (L._axb[R.id] = alignTo(R, L)));
  if (!isT(VL)) {
    const Ll = vLap(VL);
    if (!Ll) return null;
    const x = interp(Lr.D.t, ax(Ll, Lr), tin);
    return interp(Ll.D.d, Ll.D.t, x);
  }
  const G = tSegsV(VL);
  if (!G || !G.length) return null;
  let best = null,
    bd = 1e9;
  for (const g of G) {
    const x = interp(Lr.D.t, ax(g.l, Lr), tin),
      d0 = interp(g.l.D.t, g.l.D.d, g.pre),
      d1 = interp(g.l.D.t, g.l.D.d, g.pre + g.l.secs[g.j]),
      miss = x < d0 ? d0 - x : x > d1 ? x - d1 : 0;
    if (miss < bd) {
      bd = miss;
      best = g.acc + Math.max(0, Math.min(g.l.secs[g.j], interp(g.l.D.d, g.l.D.t, x) - g.pre));
    }
  }
  return best;
}
function pairDelta(tnow, Lr, tin) {
  const VL = VS[0];
  if (!vReady(VL)) return null;
  const p = posTime(VL, Lr, tin);
  return p == null || !isFinite(p) ? null : tnow - p;
}
function bestDelta(L, t, tnow) {
  const F = L.s.best;
  if (!F || (F === L && tnow == null)) return 0;
  const xa = (L._axb = L._axb || {})[F.id] || (L._axb[F.id] = alignTo(F, L));
  const x = interp(L.D.t, xa, t);
  return (tnow ?? t) - interp(F.D.d, F.D.t, x);
}
function gauge(cv, L, t, o = {}) {
  const W = cv.clientWidth,
    H = cv.clientHeight,
    r = devicePixelRatio || 1;
  if (!W || !H) return;
  if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) {
    cv.width = Math.round(W * r);
    cv.height = Math.round(H * r);
  }
  const x = cv.getContext("2d");
  x.setTransform(r, 0, 0, r, 0, 0);
  x.clearRect(0, 0, W, H);
  if (!L) return;
  gaugeDraw(x, W, H, L, t, o);
}
function gaugeDraw(x, W, H, L, t, o = {}) {
  x.save();
  const D = L.D,
    m = +($("#govsz")?.value || 1),
    s = Math.max(0.42, Math.min(2.6, Math.min(W / 1280, H / 720))) * m,
    tt = Math.max(0, Math.min(D.t[D.n - 1], t)),
    pad = 26 * s,
    pb = o.exp ? 24 * s : Math.max(22 * s, 46),
    F = `'Barlow Condensed',Barlow,sans-serif`,
    OR = "#ff7a1a";
  const v = interp(D.t, D.spd, tt),
    rp = interp(D.t, D.rpm, tt),
    gx = interp(D.t, D.glat, tt),
    gy = interp(D.t, D.glon, tt),
    wt = interp(D.t, D.t1, tt);
  const sh = (on) => {
    x.shadowColor = on ? "rgba(0,0,0,.65)" : "transparent";
    x.shadowBlur = on ? 8 * s : 0;
    x.shadowOffsetY = on ? 1 * s : 0;
  };
  const txt = (t2, X, Y, font, col = "#fff", al = "left") => {
    x.font = font;
    x.fillStyle = col;
    x.textAlign = al;
    x.fillText(t2, X, Y);
  };
  const pill = (bx, by, bw, bh) => {
    x.fillStyle = "rgba(15,22,34,.72)";
    x.beginPath();
    x.roundRect ? x.roundRect(bx, by, bw, bh, bh * 0.28) : x.rect(bx, by, bw, bh);
    x.fill();
  };
  x.textBaseline = "alphabetic";
  sh(true);
  // top-left: label + big lap timer + best
  txt(o.label || "", pad, pad + 16 * s, `600 ${17 * s}px Barlow,sans-serif`, "rgba(255,255,255,.85)");
  txt(fmt(o.tshow ?? tt), pad, pad + 76 * s, `700 ${64 * s}px ${F}`);
  if (L.s.best)
    txt(
      `最快 ${fmt(L.s.best.time)}`,
      pad,
      pad + 102 * s,
      `600 ${17 * s}px Barlow,sans-serif`,
      "rgba(255,255,255,.75)",
    );
  sh(false);
  // top-center: delta pill + sector chips
  if (o.base) {
    const bw = 210 * s,
      bh = 44 * s,
      bx = (W - bw) / 2,
      by = pad - 6 * s;
    pill(bx, by, bw, bh);
    x.textBaseline = "middle";
    txt("DELTA", bx + 18 * s, by + bh / 2, `700 ${15 * s}px Barlow,sans-serif`, "rgba(255,255,255,.7)");
    txt("基準", bx + bw - 18 * s, by + bh / 2 + 1 * s, `700 ${24 * s}px Barlow,sans-serif`, "#fff", "right");
    x.textBaseline = "alphabetic";
  }
  if (o.delta != null && isFinite(o.delta)) {
    const bw = 210 * s,
      bh = 44 * s,
      bx = (W - bw) / 2,
      by = pad - 6 * s;
    pill(bx, by, bw, bh);
    x.textBaseline = "middle";
    txt(
      o.dlab || "DELTA",
      bx + 18 * s,
      by + bh / 2,
      `700 ${15 * s}px Barlow,sans-serif`,
      "rgba(255,255,255,.7)",
    );
    txt(
      (o.delta > 0 ? "+" : o.delta < 0 ? "−" : "±") + Math.abs(o.delta).toFixed(2),
      bx + bw - 18 * s,
      by + bh / 2 + 1 * s,
      `700 ${28 * s}px ${F}`,
      o.delta < -0.005 ? "#34d399" : o.delta > 0.005 ? "#ff5a4e" : "#fff",
      "right",
    );
    x.textBaseline = "alphabetic";
  }
  if (o.rows && o.rows.length) {
    const n = o.rows.length,
      cw = (o.rows[0].lap ? 84 : 70) * s,
      ch = 26 * s,
      gp = 5 * s,
      tw = n * cw + (n - 1) * gp,
      sx = (W - tw) / 2,
      sy = pad + 46 * s;
    x.textBaseline = "middle";
    o.rows.forEach((q, i) => {
      const cx = sx + i * (cw + gp),
        done = q.v != null,
        live = q.live != null;
      x.fillStyle = done
        ? q.d <= 0.005
          ? "rgba(140,80,230,.85)"
          : "rgba(200,55,45,.8)"
        : live
          ? "rgba(255,255,255,.92)"
          : "rgba(15,22,34,.5)";
      x.beginPath();
      x.roundRect ? x.roundRect(cx, sy, cw, ch, 6 * s) : x.rect(cx, sy, cw, ch);
      x.fill();
      const t2 = done
        ? q.d <= 0.005
          ? q.v.toFixed(2)
          : "+" + q.d.toFixed(2)
        : live
          ? q.live.toFixed(1)
          : "";
      txt(
        (q.lap ? `${q.n}·L${q.lap}` : q.n) + (t2 ? " " + t2 : ""),
        cx + cw / 2,
        sy + ch / 2 + 1 * s,
        `700 ${14 * s}px ${F}`,
        live ? "#111" : done ? "#fff" : "rgba(255,255,255,.55)",
        "center",
      );
    });
    x.textBaseline = "alphabetic";
  }
  // bottom row baseline
  const base = H - pb;
  // speed arc gauge
  const R = 72 * s,
    cx = pad + R + 4 * s,
    cy = base - R - 6 * s,
    a0 = Math.PI * 0.75,
    a1 = Math.PI * 2.25,
    fr = Math.max(0, Math.min(1, v / 100));
  x.lineCap = "round";
  x.lineWidth = 8 * s;
  x.strokeStyle = "rgba(255,255,255,.28)";
  x.beginPath();
  x.arc(cx, cy, R, a0, a1);
  x.stroke();
  x.strokeStyle = OR;
  x.beginPath();
  x.arc(cx, cy, R, a0, a0 + (a1 - a0) * fr);
  x.stroke();
  x.lineWidth = 2 * s;
  x.strokeStyle = "rgba(255,255,255,.55)";
  for (let k = 0; k <= 10; k++) {
    const a = a0 + ((a1 - a0) * k) / 10;
    x.beginPath();
    x.moveTo(cx + Math.cos(a) * (R - 15 * s), cy + Math.sin(a) * (R - 15 * s));
    x.lineTo(cx + Math.cos(a) * (R - 10 * s), cy + Math.sin(a) * (R - 10 * s));
    x.stroke();
  }
  sh(true);
  x.textBaseline = "middle";
  txt(Math.round(v), cx, cy - 4 * s, `700 ${50 * s}px ${F}`, "#fff", "center");
  txt("KM/H", cx, cy + 24 * s, `600 ${13 * s}px Barlow,sans-serif`, "rgba(255,255,255,.8)", "center");
  txt(
    `${Math.round(rp).toLocaleString()} RPM`,
    cx,
    cy + 50 * s,
    `700 ${17 * s}px ${F}`,
    rp >= 12000 ? "#ff5a4e" : "#fff",
    "center",
  );
  sh(false);
  // g circle
  const gr = 58 * s,
    gcx = cx + R + gr + 34 * s,
    gcy = cy;
  x.lineWidth = 1.2 * s;
  x.strokeStyle = "rgba(255,255,255,.4)";
  for (const k of [1, 0.66, 0.33]) {
    x.beginPath();
    x.arc(gcx, gcy, gr * k, 0, 7);
    x.stroke();
  }
  x.beginPath();
  x.moveTo(gcx - gr, gcy);
  x.lineTo(gcx + gr, gcy);
  x.moveTo(gcx, gcy - gr);
  x.lineTo(gcx, gcy + gr);
  x.stroke();
  const G = 1.8,
    px = gcx + Math.max(-1, Math.min(1, gx / G)) * gr,
    py = gcy - Math.max(-1, Math.min(1, gy / G)) * gr;
  x.strokeStyle = OR;
  x.lineWidth = 3 * s;
  x.beginPath();
  x.moveTo(gcx, gcy);
  x.lineTo(px, py);
  x.stroke();
  x.fillStyle = OR;
  x.strokeStyle = "#fff";
  x.lineWidth = 2 * s;
  x.beginPath();
  x.arc(px, py, 7 * s, 0, 7);
  x.fill();
  x.stroke();
  sh(true);
  txt(
    `${Math.abs(gx).toFixed(1)}G 側向 · ${gy.toFixed(1)}G 縱向`,
    gcx,
    base + 4 * s,
    `600 ${12 * s}px Barlow,sans-serif`,
    "rgba(255,255,255,.85)",
    "center",
  );
  txt(
    isFinite(wt) ? `水溫 ${wt.toFixed(1)}°C` : "",
    gcx,
    cy - gr - 12 * s,
    `600 ${13 * s}px Barlow,sans-serif`,
    wt >= 65 ? "#ffb020" : "rgba(255,255,255,.85)",
    "center",
  );
  sh(false);
  // map (bottom-right), outline only
  const ms = Math.min(210 * s, H * 0.36),
    mx = W - pad - ms,
    my = base - ms;
  // speed trace (bottom-center)
  const tx0 = gcx + gr + 40 * s,
    tx1 = mx - 30 * s,
    th = 120 * s,
    ty1 = base - 8 * s,
    ty0 = ty1 - th,
    T = D.t[D.n - 1],
    RC = "#5ad1ff";
  if (tx1 - tx0 > 120 * s) {
    const X = (tt2) => tx0 + (tt2 / T) * (tx1 - tx0),
      lo = 30,
      hi = 100,
      Y = (vv) => ty1 - ((Math.max(lo, Math.min(hi, vv)) - lo) / (hi - lo)) * th;
    x.lineWidth = 1;
    x.strokeStyle = "rgba(255,255,255,.18)";
    for (const g of [40, 60, 80, 100]) {
      x.beginPath();
      x.moveTo(tx0, Y(g));
      x.lineTo(tx1, Y(g));
      x.stroke();
      sh(true);
      txt(g, tx0 - 6 * s, Y(g), `600 ${11 * s}px Barlow,sans-serif`, "rgba(255,255,255,.7)", "right");
      sh(false);
    }
    sh(true);
    txt("時速 · KM/H", tx0, ty0 - 12 * s, `700 ${12 * s}px Barlow,sans-serif`, "rgba(255,255,255,.85)");
    txt("轉速 · RPM", tx1, ty0 - 12 * s, `700 ${12 * s}px Barlow,sans-serif`, RC, "right");
    sh(false);
    for (let i = 1; i < D.n; i++)
      if (D.sec[i] !== D.sec[i - 1]) {
        const sx2 = X(D.t[i]);
        x.strokeStyle = "rgba(255,255,255,.35)";
        x.beginPath();
        x.moveTo(sx2, ty0);
        x.lineTo(sx2, ty1);
        x.stroke();
        sh(true);
        txt(
          "S" + D.sec[i],
          sx2 + 4 * s,
          ty0 + 10 * s,
          `700 ${11 * s}px Barlow,sans-serif`,
          "rgba(255,255,255,.8)",
        );
        sh(false);
      }
    const ic = bs(D.t, tt);
    x.beginPath();
    x.moveTo(X(0), ty1);
    for (let i = 0; i <= ic; i++) x.lineTo(X(D.t[i]), Y(D.spd[i]));
    x.lineTo(X(tt), Y(v));
    x.lineTo(X(tt), ty1);
    x.closePath();
    const gd = x.createLinearGradient(0, ty0, 0, ty1);
    gd.addColorStop(0, "rgba(255,122,26,.75)");
    gd.addColorStop(1, "rgba(255,122,26,.15)");
    x.fillStyle = gd;
    x.fill();
    x.lineWidth = 1.6 * s;
    x.strokeStyle = "rgba(255,255,255,.75)";
    x.beginPath();
    for (let i = 0; i < D.n; i++) {
      i ? x.lineTo(X(D.t[i]), Y(D.spd[i])) : x.moveTo(X(D.t[i]), Y(D.spd[i]));
    }
    x.stroke();
    x.strokeStyle = OR;
    x.lineWidth = 2.4 * s;
    x.beginPath();
    for (let i = 0; i <= ic; i++) {
      i ? x.lineTo(X(D.t[i]), Y(D.spd[i])) : x.moveTo(X(D.t[i]), Y(D.spd[i]));
    }
    x.lineTo(X(tt), Y(v));
    x.stroke();
    {
      let rl = 1e9,
        rh = 0;
      for (let i = 0; i < D.n; i++)
        if (isFinite(D.rpm[i]) && D.rpm[i] > 0) {
          rl = Math.min(rl, D.rpm[i]);
          rh = Math.max(rh, D.rpm[i]);
        }
      if (rh > rl) {
        rl = Math.floor(rl / 1000) * 1000;
        rh = Math.ceil(rh / 1000) * 1000;
        const YR = (r2) => ty1 - ((Math.max(rl, Math.min(rh, r2)) - rl) / (rh - rl)) * th;
        sh(true);
        for (const g of [rl, rh])
          txt(g / 1000 + "k", tx1 + 6 * s, YR(g), `600 ${11 * s}px Barlow,sans-serif`, RC, "left");
        sh(false);
        x.lineWidth = 1.3 * s;
        x.strokeStyle = "rgba(90,209,255,.4)";
        x.beginPath();
        for (let i = 0; i < D.n; i++) {
          i ? x.lineTo(X(D.t[i]), YR(D.rpm[i])) : x.moveTo(X(D.t[i]), YR(D.rpm[i]));
        }
        x.stroke();
        x.lineWidth = 2 * s;
        x.strokeStyle = RC;
        x.beginPath();
        for (let i = 0; i <= ic; i++) {
          i ? x.lineTo(X(D.t[i]), YR(D.rpm[i])) : x.moveTo(X(D.t[i]), YR(D.rpm[i]));
        }
        x.lineTo(X(tt), YR(rp));
        x.stroke();
        x.fillStyle = RC;
        x.beginPath();
        x.arc(X(tt), YR(rp), 3.5 * s, 0, 7);
        x.fill();
      }
    }
    x.strokeStyle = "#fff";
    x.lineWidth = 2 * s;
    x.beginPath();
    x.moveTo(X(tt), ty0);
    x.lineTo(X(tt), ty1);
    x.stroke();
    sh(true);
    txt(Math.round(v), X(tt) - 5 * s, ty0 - 1 * s, `700 ${15 * s}px ${F}`, "#fff", "right");
    txt(Math.round(rp).toLocaleString(), X(tt) + 5 * s, ty0 - 1 * s, `700 ${13 * s}px ${F}`, RC, "left");
    sh(false);
  }
  const mp = ovPath(L, mx, my, ms, ms);
  sh(true);
  x.lineWidth = 3.2 * s;
  x.strokeStyle = "rgba(255,255,255,.92)";
  x.lineJoin = "round";
  x.stroke(mp.p);
  sh(false);
  for (let i = 1; i < D.n; i++)
    if (D.sec[i] !== D.sec[i - 1]) {
      const [a1x, a1y] = mp.pt(D.lat[i], D.lon[i]),
        [b1x, b1y] = mp.pt(D.lat[Math.min(D.n - 1, i + 1)], D.lon[Math.min(D.n - 1, i + 1)]);
      let nx = -(b1y - a1y),
        ny = b1x - a1x;
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      x.strokeStyle = OR;
      x.lineWidth = 3 * s;
      x.beginPath();
      x.moveTo(a1x - nx * 8 * s, a1y - ny * 8 * s);
      x.lineTo(a1x + nx * 8 * s, a1y + ny * 8 * s);
      x.stroke();
    }
  const [qx, qy] = mp.pt(interp(D.t, D.lat, tt), interp(D.t, D.lon, tt));
  x.fillStyle = OR;
  x.strokeStyle = "#fff";
  x.lineWidth = 2 * s;
  x.beginPath();
  x.arc(qx, qy, 7 * s, 0, 7);
  x.fill();
  x.stroke();
  sh(true);
  x.textBaseline = "alphabetic";
  txt(
    L.s.info.track || "",
    mx + ms,
    my - 8 * s,
    `700 ${13 * s}px Barlow,sans-serif`,
    "rgba(255,255,255,.85)",
    "right",
  );
  sh(false);
  x.restore();
}
{
  const last = new WeakMap();
  const fr = () => {
    requestAnimationFrame(fr);
    const on = $("#govon").checked,
      sz = $("#govsz").value;
    for (const V of VS) {
      const c = V.el.querySelector(".gov"),
        rd = vReady(V),
        key = [
          on,
          sz,
          V.v.currentTime,
          c.clientWidth,
          c.clientHeight,
          V.lap,
          V.theo,
          vReady(VS[0]) && vReady(VS[1]) && (V.i ? VS[0].lap + "|" + VS[0].theo + "|" + vOff(VS[0]) : ""),
          rd && (isT(V) ? JSON.stringify(TP.pick[V.theo]) + tSrc(V).o : vOff(V)),
        ].join();
      if (last.get(c) === key) continue;
      last.set(c, key);
      if (!on || !rd) {
        c.getContext("2d").clearRect(0, 0, c.width, c.height);
        continue;
      }
      const pair = V.i < 2 && vReady(VS[0]) && vReady(VS[1]),
        pd = (o, tnow, Lr, tin) => {
          if (!pair) return o;
          if (V.i === 0) return { ...o, delta: null, base: true };
          const d = pairDelta(tnow, Lr, tin);
          return d == null ? o : { ...o, delta: d, dlab: "vs 左" };
        };
      if (isT(V)) {
        const t = slotT(V),
          I = slotInfo(V, t);
        gauge(
          c,
          I.L,
          I.tin,
          pd(
            {
              label: `理論圈 S${I.g.j + 1}・第 ${I.g.l.n} 圈`,
              tshow: t,
              rows: theoRows(I.G, I.k, t),
              delta: bestDelta(I.L, I.tin, t),
            },
            t,
            I.L,
            I.tin,
          ),
        );
        continue;
      }
      const L0 = vLap(V),
        [L, t] = lapAtSession(L0.s, V.v.currentTime - vOff(V));
      gauge(
        c,
        L,
        t,
        L
          ? pd(
              {
                label: `${L.s.info.driver} 第 ${L.n} 圈`,
                rows: secRows(L, t),
                delta: L.timed ? bestDelta(L, t) : null,
              },
              t,
              L,
              t,
            )
          : {},
      );
    }
  };
  requestAnimationFrame(fr);
}
