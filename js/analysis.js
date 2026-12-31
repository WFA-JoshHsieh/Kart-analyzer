// 對齊到基準圈、最快圈 vs 理論圈、彎道與區段分析
function alignTo(R, L) {
  const kc = Math.cos((R.D.lat[0] * Math.PI) / 180),
    RX = Float64Array.from(R.D.lon, (v) => v * 111320 * kc),
    RY = Float64Array.from(R.D.lat, (v) => v * 110574),
    rn = R.D.n,
    D = L.D,
    x = new Float64Array(D.n);
  let jp = 0,
    px = 0;
  for (let i = 0; i < D.n; i++) {
    const qx = D.lon[i] * 111320 * kc,
      qy = D.lat[i] * 110574;
    let bd = 1e18,
      bj = jp,
      bu = 0;
    for (let j = Math.max(0, jp - 8); j <= Math.min(rn - 2, jp + 60); j++) {
      const ax = RX[j],
        ay = RY[j],
        vx = RX[j + 1] - ax,
        vy = RY[j + 1] - ay,
        l2 = vx * vx + vy * vy || 1;
      let u = Math.max(0, Math.min(1, ((qx - ax) * vx + (qy - ay) * vy) / l2));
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
  }
  return x;
}
function anaAxis(L, xsF) {
  const D = L.D,
    n = D.n,
    bi = [0];
  for (let i = 1; i < n; i++) if (D.sec[i] !== D.sec[i - 1]) bi.push(i);
  bi.push(n - 1);
  if (bi.length !== xsF.length || !L.secs.length) return null;
  const sd = new Float64Array(n);
  for (let i = 1; i < n; i++)
    sd[i] = sd[i - 1] + ((D.spd[i] + D.spd[i - 1]) / 2 / 3.6) * (D.t[i] - D.t[i - 1]);
  const x = new Float64Array(n),
    t = new Float64Array(n);
  let T = 0;
  for (let j = 0; j < bi.length - 1; j++) {
    const a = bi[j],
      b = bi[j + 1],
      ta = D.t[a],
      tb = D.t[b],
      sa = sd[a],
      sb = sd[b],
      st = L.secs[j] ?? tb - ta;
    for (let i = a; i <= b; i++) {
      const f = sb > sa ? (sd[i] - sa) / (sb - sa) : 0;
      x[i] = xsF[j] + f * (xsF[j + 1] - xsF[j]);
      t[i] = T + (tb > ta ? (D.t[i] - ta) / (tb - ta) : 0) * st;
    }
    T += st;
  }
  for (let i = 1; i < n; i++) if (x[i] < x[i - 1]) x[i] = x[i - 1];
  return { x, t };
}
function analyze(s) {
  const laps = theoLaps(s);
  if (!laps.length) return null;
  const F = s.best,
    n = s.nsec,
    FD = F.D,
    m = S.bm || "rpm";
  const bestLap = (j) => laps.reduce((a, b) => (b.secs[j] < a.secs[j] ? b : a));
  const xs = [0];
  for (let i = 1; i < FD.n; i++) if (FD.sec[i] !== FD.sec[i - 1]) xs.push(FD.d[i]);
  xs.push(FD.len);
  const AF = anaAxis(F, xs);
  if (!AF) return null;
  const FX = AF.x,
    FT = AF.t;
  const ev = brakeEv(F).map((e) => ({ ...e, x: interp(FD.t, FX, e[m]), xmin: null }));
  ev.forEach((e, k) => {
    const x2 = k + 1 < ev.length ? ev[k + 1].x : FD.len;
    let mn = 1e9,
      xm = e.x;
    for (let i = 0; i < FD.n; i++) {
      if (FX[i] < e.x || FX[i] > x2) continue;
      if (FD.spd[i] < mn) {
        mn = FD.spd[i];
        xm = FX[i];
      }
    }
    e.xmin = xm;
  });
  const secs = [];
  for (let j = 0; j < n; j++) {
    const B = bestLap(j),
      a = xs[j],
      b = xs[j + 1] ?? FD.len,
      loss = F.secs[j] - B.secs[j],
      sec = { j, B, loss, a, b, items: [] };
    secs.push(sec);
    if (B === F) continue;
    const AB = anaAxis(B, xs);
    if (!AB) continue;
    const xB = AB.x,
      tF = (x) => interp(FX, FT, x),
      tB = (x) => interp(xB, AB.t, x),
      vF = (x) => interp(FX, FD.spd, x),
      vB = (x) => interp(xB, B.D.spd, x);
    const segLoss = (x1, x2) => tF(x2) - tF(x1) - (tB(x2) - tB(x1));
    const hot = (x1, x2) => {
      const W = 40;
      if (x2 - x1 < W + 5) return null;
      let best = null;
      for (let x = x1; x + W <= x2; x += 5) {
        const l = segLoss(x, x + W);
        if (!best || l > best.loss)
          best = {
            a: x,
            b: x + W,
            loss: l,
            vF: (W / (tF(x + W) - tF(x))) * 3.6,
            vB: (W / (tB(x + W) - tB(x))) * 3.6,
          };
      }
      return best;
    };
    const rng = (arr, xa, x1, x2, f) => {
      let r = f === "min" ? 1e9 : -1e9;
      for (let i = 0; i < arr.length; i++) {
        if (xa[i] < x1 || xa[i] > x2) continue;
        r = f === "min" ? Math.min(r, arr[i]) : Math.max(r, arr[i]);
      }
      return r;
    };
    const evB = brakeEv(B).map((e) => {
      const i = bs(B.D.t, e[m]);
      return xB[i];
    });
    const inS = ev.filter((e) => e.x >= a - 5 && e.x < b - 5);
    let bnd = [a, ...inS.map((e) => Math.max(a, e.x - 30)), b].filter(
      (v, i, A) => i === 0 || v > A[i - 1] + 5,
    );
    if (inS.length && bnd[1] > a + 10)
      sec.items.push({
        kind: "str",
        x1: a,
        x2: bnd[1],
        loss: segLoss(a, bnd[1]),
        hot: hot(a, bnd[1]),
        vF: rng(FD.spd, FX, a, bnd[1], "max"),
        vB: rng(B.D.spd, xB, a, bnd[1], "max"),
      });
    inS.forEach((e, k) => {
      const x1 = Math.max(a, e.x - 30),
        x2 = k + 1 < inS.length ? Math.max(a, inS[k + 1].x - 30) : b,
        ci = ev.indexOf(e) + 1;
      const bx = evB.reduce((p, c) => (Math.abs(c - e.x) < Math.abs(p - e.x) ? c : p), 1e9),
        brk = Math.abs(bx - e.x) < 35 ? bx - e.x : null;
      const top = [rng(FD.spd, FX, e.x - 60, e.x + 5, "max"), rng(B.D.spd, xB, e.x - 60, e.x + 5, "max")],
        mn = [rng(FD.spd, FX, e.x, x2, "min"), rng(B.D.spd, xB, e.x, x2, "min")],
        xe = Math.min(e.xmin + 50, x2),
        ex = [vF(xe), vB(xe)];
      sec.items.push({
        kind: "cor",
        ci,
        x: e.x,
        x1,
        x2,
        loss: segLoss(x1, x2),
        hot: hot(x1, x2),
        brk,
        top,
        mn,
        ex,
      });
    });
    if (!inS.length)
      sec.items.push({
        kind: "str",
        x1: a,
        x2: b,
        loss: segLoss(a, b),
        hot: hot(a, b),
        vF: rng(FD.spd, FX, a, b, "max"),
        vB: rng(B.D.spd, xB, a, b, "max"),
      });
  }
  return {
    F,
    theo: s.laps.find((l) => l.theo),
    secs,
    gap: F.time - secs.reduce((a, c) => a + c.B.secs[c.j], 0),
  };
}
function why(it) {
  const r = [];
  const h = it.hot,
    hs = () => {
      if (it.loss > 0.04 && h && h.loss > 0.025)
        r.push(
          `主要掉在 ${Math.round(h.a)}–${Math.round(h.b)} m（${h.loss.toFixed(2)} 秒，這段平均速度${h.vF < h.vB ? "低" : "高"} ${Math.abs(h.vB - h.vF).toFixed(1)} km/h）`,
        );
    };
  if (it.kind === "str") {
    const d = it.vF - it.vB;
    if (d < -0.8) r.push(`直線極速低 ${(-d).toFixed(1)} km/h（前一個彎出彎較慢）`);
    hs();
    return r;
  }
  if (it.brk != null && Math.abs(it.brk) >= 3)
    r.push(it.brk > 0 ? `煞車早了 ${it.brk.toFixed(0)} m` : `煞車晚了 ${(-it.brk).toFixed(0)} m`);
  const dt = it.top[0] - it.top[1],
    dm = it.mn[0] - it.mn[1],
    de = it.ex[0] - it.ex[1];
  if (dt < -1) r.push(`進彎前速度低 ${(-dt).toFixed(1)}`);
  if (dm < -1) r.push(`彎中最低速低 ${(-dm).toFixed(1)}`);
  else if (dm > 1.5 && it.loss > 0.04)
    r.push(`彎中速度高 ${dm.toFixed(1)} 但出彎吃虧（可能太晚煞車或衝太深）`);
  if (de < -1) r.push(`出彎速度低 ${(-de).toFixed(1)}`);
  hs();
  return r;
}
function renderAna() {
  const el = $("#ana"),
    sl = $("#anases");
  if (!S.ses.length) {
    el.innerHTML = "";
    sl.innerHTML = "";
    return;
  }
  if (!S.ses.some((s) => s.id === S.anaSid)) S.anaSid = (lapById(S.ref) || S.ses[0].best).s.id;
  sl.innerHTML = S.ses
    .map((s) => `<option value="${s.id}"${s.id === S.anaSid ? " selected" : ""}>${esc(s.label)}</option>`)
    .join("");
  const s = S.ses.find((x) => x.id === S.anaSid),
    A = analyze(s);
  if (!A) {
    el.innerHTML = '<p class="note">這一節沒有完整的分段時間。</p>';
    return;
  }
  const mx = Math.max(0.05, ...A.secs.map((c) => c.loss)),
    f = (v) => (v > 0 ? "+" : "") + v.toFixed(2);
  const tips = A.secs
    .flatMap((c) => c.items.filter((it) => it.loss > 0.04).map((it) => ({ c, it, w: why(it) })))
    .sort((a, b) => b.it.loss - a.it.loss)
    .slice(0, 3);
  const nm = (it) => (it.kind === "str" ? "分段起點直線" : `煞車區 ${it.ci}（約 ${Math.round(it.x)} m）`);
  el.innerHTML = `<div class="big"><div>最快圈（第 ${A.F.n} 圈）<b>${fmt(A.F.time)}</b></div><div>理論最佳<b>${fmt(A.F.time - A.gap)}</b></div><div class="lose">差距<b>${f(A.gap)}</b></div></div>
 <div class="bars">${A.secs.map((c) => `<div class="bar"><b>S${c.j + 1}</b>${c.B === A.F ? '<span><i class="ok"></i></span>' : `<span><i style="width:${((c.loss / mx) * 100).toFixed(1)}%"></i></span>`}<span>${c.B === A.F ? '<span class="gain">✓ 已是最佳</span>' : `<span class="lose">${f(c.loss)}</span> 對比第 ${c.B.n} 圈`}</span></div>`).join("")}</div>
 ${tips.length ? `<div><b>最值得改進的地方</b><ol class="tip">${tips.map((t) => `<li>S${t.c.j + 1} ${nm(t.it)}：損失 <span class="lose">${t.it.loss.toFixed(2)} 秒</span>${t.w.length ? "，" + t.w.join("、") : ""}（對比第 ${t.c.B.n} 圈）</li>`).join("")}</ol></div>` : ""}
 ${A.secs
   .map(
     (
       c,
     ) => `<div class="sec"><h4>S${c.j + 1}<small>${c.B === A.F ? "最快圈這段就是最佳分段" : `最快圈 ${c.B === A.F ? "" : fmt(A.F.secs[c.j])} vs 第 ${c.B.n} 圈 ${fmt(c.B.secs[c.j])}，差 <span class="lose">${f(c.loss)}</span>`}</small><button data-cmp="${c.j}">在影片看這段</button></h4>
  ${
    c.items.length
      ? `<div class="scroll"><table><thead><tr><th>位置</th><th>時間</th><th>煞車點</th><th>進彎速度</th><th>彎中最低</th><th>出彎速度</th><th>判讀</th></tr></thead><tbody>${c.items
          .map((it) => {
            const w = why(it);
            const pair = (a) => (a ? `${a[0].toFixed(1)} <span class="v">/ ${a[1].toFixed(1)}</span>` : "");
            return `<tr><td>${nm(it)}</td><td class="${it.loss > 0.03 ? "lose" : it.loss < -0.03 ? "gain" : ""}">${f(it.loss)}</td><td>${it.kind === "cor" && it.brk != null ? (Math.abs(it.brk) < 1 ? "相同" : (it.brk > 0 ? "早 " : "晚 ") + Math.abs(it.brk).toFixed(0) + " m") : "–"}</td><td>${it.kind === "cor" ? pair(it.top) : pair([it.vF, it.vB])}</td><td>${it.kind === "cor" ? pair(it.mn) : "–"}</td><td>${it.kind === "cor" ? pair(it.ex) : "–"}</td><td class="why">${it.loss < -0.03 ? '<span class="gain">這裡比較好</span>' + (w.length ? "；" + w.join("、") : "") : Math.abs(it.loss) <= 0.03 ? "差不多" : w.join("、") || "差異分散，看曲線"}</td></tr>`;
          })
          .join("")}</tbody></table></div>`
      : ""
  }</div>`,
   )
   .join("")}
 <p class="note">速度欄為「最快圈 / 對比圈」，單位 km/h；時間正值代表最快圈在這裡比較慢。對比圈是這一段跑出最佳分段的那一圈。煞車點依「${(S.bm || "rpm") === "rpm" ? "轉速下降" : "時速下降"}」判斷（可在影片分析區切換）。數據為 10Hz，煞車點約 ±2–3 m、時間約 ±0.02 秒。</p>`;
}

$("#ana").addEventListener("click", (e) => {
  const b = e.target.closest("[data-cmp]");
  if (!b) return;
  const j = +b.dataset.cmp,
    T0 = TVS[0],
    L = vLap(T0);
  if (!L) return;
  const G = tSegsV(TVS[1]);
  if (
    tvJump(
      L.secs.slice(0, j).reduce((a, v) => a + v, 0),
      `S${j + 1} 起點`,
      G && G[j] ? G[j].acc : undefined,
    )
  ) {
    const tv = $("#tvbox");
    tv.scrollIntoView({ behavior: RM.matches ? "auto" : "smooth", block: "start" });
  }
});

// ---------- corners (on the reference lap) and per-corner findings ----------
function corners(R) {
  if (R._cn) return R._cn;
  const D = R.D,
    n = D.n,
    v = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s2 = 0,
      c = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
      s2 += D.spd[j];
      c++;
    }
    v[i] = s2 / c;
  }
  const H = 6,
    C = [];
  let up = true,
    pk = 0,
    tr = 0;
  for (let i = 1; i < n; i++) {
    if (up) {
      if (v[i] > v[pk]) pk = i;
      else if (v[i] < v[pk] - H) {
        up = false;
        tr = i;
      }
    } else {
      if (v[i] < v[tr]) tr = i;
      else if (v[i] > v[tr] + H) {
        C.push({ e: pk, a: tr });
        up = true;
        pk = i;
      }
    }
  }
  const out = C.map((c, k) => {
    const nx = k + 1 < C.length ? C[k + 1].e : n - 1;
    let ex = c.a;
    for (let i = c.a; i <= nx; i++) if (v[i] > v[ex]) ex = i;
    return {
      n: k + 1,
      i0: c.e,
      ia: c.a,
      ix: ex,
      i1: nx,
      d0: D.d[c.e],
      da: D.d[c.a],
      dx: D.d[ex],
      d1: D.d[nx],
    };
  });
  return (R._cn = out);
}
function fcmp() {
  const R = lapById(S.ref);
  if (!R) return null;
  let c = lapById(S.fcmp);
  if (!c || c === R || !S.sel.includes(c.id)) c = sel().find((l) => l !== R && l.x && l.delta);
  return c && c.x && c.delta ? c : null;
}
function cornerStats(R, c, k) {
  const D = R.D,
    cd = c.D,
    dl = (x) => interp(c.x, c.delta, x),
    rng = (L, a, b) => {
      const X = L === R ? D.d : L.x,
        I = [];
      for (let i = 0; i < L.D.n; i++) if (X[i] >= a && X[i] <= b) I.push(i);
      return I;
    };
  const loss = dl(k.d1) - dl(k.d0),
    mn = (L, I) => {
      let m = 1e9,
        at = 0;
      const X = L === R ? D.d : L.x;
      for (const i of I)
        if (L.D.spd[i] < m) {
          m = L.D.spd[i];
          at = X[i];
        }
      return [m, at];
    };
  const IR = rng(R, k.d0, k.d1),
    IC = rng(c, k.d0, k.d1),
    [vr, ar] = mn(R, IR),
    [vc, ac] = IC.length ? mn(c, IC) : [NaN, NaN];
  const bp = (L) => {
      const X = L === R ? D.d : L.x;
      for (const e of brakeEv(L)) {
        const t = e[S.bm || "rpm"],
          x = interp(L.D.t, X, t);
        if (x >= k.d0 - 5 && x <= k.da + 5) return x;
      }
      return null;
    },
    br = bp(R),
    bc = bp(c);
  const ve = (L, x) => {
      const X = L === R ? D.d : L.x;
      return interp(X, L.D.spd, x);
    },
    xm = k.da + (k.dx - k.da) * 0.6,
    er = ve(R, xm),
    ec = ve(c, xm);
  return {
    loss,
    vr,
    vc,
    ar,
    ac,
    br,
    bc,
    db: br != null && bc != null ? bc - br : null,
    dv: vc - vr,
    da: ac - ar,
    de: ec - er,
    er,
    ec,
  };
}
function secWin(R) {
  if (R._sw) return R._sw;
  const D = R.D,
    b = [0];
  for (let i = 1; i < D.n; i++) if (D.sec[i] !== D.sec[i - 1]) b.push(D.d[i]);
  b.push(D.len || D.d[D.n - 1]);
  return (R._sw = b.slice(0, -1).map((d0, j) => {
    const d1 = b[j + 1];
    let m = 1e9,
      da = d0;
    for (let i = 0; i < D.n; i++)
      if (D.d[i] >= d0 && D.d[i] <= d1 && D.spd[i] < m) {
        m = D.spd[i];
        da = D.d[i];
      }
    return { n: j + 1, j, d0, d1, da, dx: d1 };
  }));
}
// stats for one sector: corner stats on the sector window, exit speed taken at the sector end
function secStats(R, c, w) {
  const st = cornerStats(R, c, { ...w, da: Math.min(w.d1, w.da + 20) }),
    X = c.x,
    at = w.d1 - 2;
  st.er = interp(R.D.d, R.D.spd, at);
  st.ec = interp(X, c.D.spd, at);
  st.de = st.ec - st.er;
  if (st.db != null && Math.abs(st.db) > 30) {
    st.db = null;
  }
  if (Math.abs(st.da) > 30) st.da = 0;
  return st;
}
function secText(st) {
  const t = cornerText(st),
    f = (x) =>
      x
        .replace("出彎", "段末速度")
        .replace("彎中最低速", "段內最低速")
        .replace("彎中速度", "段內最低速")
        .replace("這彎", "這段");
  return { ...t, main: f(t.main), rest: t.rest.map(f) };
}
function cornerText(st) {
  const B = [],
    G = [],
    f = (v, u, d = 1) => Math.abs(v).toFixed(d) + u;
  if (st.de <= -1.5) B.push("出彎慢 " + f(st.de, " km/h"));
  else if (st.de >= 1.5) G.push("出彎快 " + f(st.de, " km/h"));
  if (st.dv <= -1.5) B.push("彎中最低速低 " + f(st.dv, " km/h"));
  else if (st.dv >= 1.5) G.push("彎中速度高 " + f(st.dv, " km/h"));
  if (st.db != null && st.db <= -4) B.push("煞車太早 " + f(st.db, " m", 0));
  else if (st.db != null && st.db >= 4) (st.dv <= -1.5 ? B : G).push("煞車較晚 " + f(st.db, " m", 0));
  if (st.da <= -5) B.push("最低速點太早 " + f(st.da, " m", 0));
  else if (st.da >= 5) B.push("最低速點較晚 " + f(st.da, " m", 0));
  const cls = st.loss < -0.02 ? "good" : st.loss <= 0.02 ? "ok" : st.loss <= 0.08 ? "lose" : "big";
  const main =
    cls === "good"
      ? G[0] || "這彎比較快"
      : cls === "ok"
        ? B[0] && st.loss > 0
          ? B[0]
          : G[0] || "和基準差不多"
        : B[0] || "整段都慢一點";
  return { cls, main, rest: [...B, ...G].filter((t) => t !== main && !/^煞車/.test(t)) };
}
function renderFnd() {
  const el = $("#fnd");
  if (!el || $("#fndov").hidden) return;
  const R = lapById(S.ref),
    L = sel();
  if (!R) {
    el.innerHTML = '<div class="empty">尚未載入檔案。</div>';
    return;
  }
  const c = fcmp(),
    K = secWin(R),
    opts = L.filter((l) => l !== R && l.x && l.delta);
  if (!c) {
    el.innerHTML = `<div class="empty">在圈速表再選一圈，就能逐段和基準圈（${esc(lapName(R))}）比較。</div>`;
    return;
  }
  const rows = K.map((k) => ({ k, st: secStats(R, c, k) })).map((o) => ({ ...o, tx: secText(o.st) }));
  const tot = rows.reduce((a, o) => a + o.st.loss, 0),
    lose = rows
      .filter((o) => o.st.loss > 0.02)
      .sort((a, b) => b.st.loss - a.st.loss)
      .slice(0, 3);
  const sg = (v) => (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v).toFixed(3) + " s",
    fmtv = (v) => (isFinite(v) ? v.toFixed(1) : "–");
  el.innerHTML = `<div class="fh"><label>比較 <select id="fsel">${opts.map((l) => `<option value="${l.id}"${l === c ? " selected" : ""}>${esc(lapName(l))} ${fmt(l.time)}</option>`).join("")}</select></label><span>vs 基準 ${esc(lapName(R))} ★</span></div>
 <div class="lg"><span><i style="background:#3b82f6"></i>優勢</span><span><i style="background:#16a34a"></i>穩定</span><span><i style="background:#ea8a00"></i>掉時間</span><span><i style="background:#e5484d"></i>大幅損失</span></div>
 <div class="tot">${K.length} 段合計 <b>${sg(tot)}</b>${lose.length ? `　最該改進：${lose.map((o) => "S" + o.k.n).join("、")}` : ""}</div>
 ${rows.map((o) => `<button class="fc${S.fcn === o.k.n ? " on" : ""}" data-fc="${o.k.n}"><i class="dot c-${o.tx.cls}" style="background:currentColor"></i><b>S${o.k.n}</b><span class="c-${o.tx.cls}" style="font-weight:600">${esc(o.tx.main)}</span><span class="fl c-${o.tx.cls}">${sg(o.st.loss)} ▸</span><small>段內最低速 ${fmtv(o.st.vc)} / ${fmtv(o.st.vr)} km/h · 段末 ${fmtv(o.st.ec)} / ${fmtv(o.st.er)}${o.st.db != null ? ` · 煞車點${Math.abs(o.st.db) < 1 ? "相同" : (o.st.db < 0 ? "早 " : "晚 ") + Math.abs(o.st.db).toFixed(0) + " m"}` : ""}${o.tx.rest.length ? " · " + o.tx.rest.join("、") : ""}</small></button>`).join("")}
 <p class="note">左邊數字是比較圈、右邊是基準圈。區段用碼表資料裡的分段（S1、S2…），時間是這一段的時間差；煞車點是這一段裡第一個煞車點。</p>`;
}
function fndOpen(on) {
  $("#fndov").hidden = !on;
  const b = $("#fndbtn");
  b.classList.toggle("on", on);
  b.setAttribute("aria-expanded", on);
  LY.fnd = on;
  saveLY();
  if (on) renderFnd();
}
$("#fndbtn").addEventListener("click", () => fndOpen($("#fndov").hidden));
$("#fndx").addEventListener("click", () => fndOpen(false));
document.addEventListener("change", (e) => {
  if (e.target.id === "fsel") {
    S.fcmp = e.target.value;
    S.fcn = null;
    renderFnd();
    draw();
  }
});
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-fc]");
  if (!b) return;
  const R = lapById(S.ref),
    k = secWin(R).find((o) => o.n === +b.dataset.fc);
  if (!k) return;
  const tv = (d) => (S.ax === "t" ? interp(R.D.d, R.D.t, d) : d),
    pd = 12;
  S.view = [Math.max(0, tv(k.d0 - pd)), Math.min(axMax(), tv(k.d1 + pd))];
  S.cur = tv(k.d0);
  S.pin = false;
  S.fcn = k.n;
  if (typeof secOn === "function") secOn(-1);
  if (typeof fitRange === "function") fitRange(k.d0 - pd, k.d1 + pd);
  document.querySelectorAll(".fc").forEach((x) => x.classList.toggle("on", x === b));
  draw();
});
