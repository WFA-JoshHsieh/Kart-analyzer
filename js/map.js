// 賽道圖、G-G 圖、讀數、重畫排程、分段比較表
const wheelDY = (e) => e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
const M = { z: 1, ox: 0, oy: 0, follow: false, mode: "line", ex: 1, rot: 0, dc: true };
function proj() {
  const R = lapById(S.ref),
    D = R.D,
    cv = $("#map"),
    w = cv.clientWidth,
    h = cv.clientHeight;
  let a = 1e9,
    b = -1e9,
    c = 1e9,
    d = -1e9;
  const k = Math.cos((D.lat[0] * Math.PI) / 180),
    th = (M.rot * Math.PI) / 180,
    cs = Math.cos(th),
    sn = Math.sin(th);
  let cx = 0,
    cy = 0;
  for (let i = 0; i < D.n; i++) {
    cx += D.lon[i] * 111320 * k;
    cy += D.lat[i] * 110574;
  }
  cx /= D.n;
  cy /= D.n;
  const rt = (X, Y) => {
    X -= cx;
    Y -= cy;
    return [X * cs - Y * sn, X * sn + Y * cs];
  };
  for (let i = 0; i < D.n; i++) {
    const [X, Y] = rt(D.lon[i] * 111320 * k, D.lat[i] * 110574);
    a = Math.min(a, X);
    b = Math.max(b, X);
    c = Math.min(c, Y);
    d = Math.max(d, Y);
  }
  const s = Math.min((w - 30) / (b - a), (h - 30) / (d - c)),
    ox = (w - (b - a) * s) / 2,
    oy = (h - (d - c) * s) / 2;
  S.ppm = s * M.z;
  const base = (la, lo) => {
    const [X, Y] = rt(lo * 111320 * k, la * 110574);
    return [ox + (X - a) * s, h - oy - (Y - c) * s];
  };
  S.base = base;
  return (la, lo) => {
    const q = base(la, lo);
    return [q[0] * M.z + M.ox, q[1] * M.z + M.oy];
  };
}
function curPt(l) {
  const la = interp(xa(l), l.plat || l.D.lat, S.cur),
    lo = interp(xa(l), l.plon || l.D.lon, S.cur);
  if (M.mode !== "line" || M.ex === 1 || l.id === S.ref) return [la, lo];
  const fa = interp(xa(l), l.flat, S.cur),
    fo = interp(xa(l), l.flon, S.cur);
  return [fa + (la - fa) * M.ex, fo + (lo - fo) * M.ex];
}
function lateral(l, R) {
  const [la, lo] = curPt(l),
    k = Math.cos((la * Math.PI) / 180),
    qx = lo * 111320 * k,
    qy = la * 110574,
    D = R.D;
  let bd = 1e18,
    v = 0;
  for (let j = 0; j < D.n - 1; j++) {
    const ax = D.lon[j] * 111320 * k,
      ay = D.lat[j] * 110574,
      vx = D.lon[j + 1] * 111320 * k - ax,
      vy = D.lat[j + 1] * 110574 - ay,
      l2 = vx * vx + vy * vy || 1;
    let u = Math.max(0, Math.min(1, ((qx - ax) * vx + (qy - ay) * vy) / l2));
    const dx = qx - ax - u * vx,
      dy = qy - ay - u * vy,
      dd = dx * dx + dy * dy;
    if (dd < bd) {
      bd = dd;
      v = (vx * dy - vy * dx) / Math.sqrt(l2);
    }
  }
  return v;
}
function drawMap() {
  if (!$("#map").clientWidth) return;
  const cv = $("#map"),
    [x, w, h] = canvasCtx(cv),
    R = lapById(S.ref);
  if (!R) return;
  const D = R.D,
    [v0, v1] = S.view;
  if (M.follow && S.cur != null) {
    proj();
    const q = S.base(...curPt(R));
    M.ox = w / 2 - q[0] * M.z;
    M.oy = h / 2 - q[1] * M.z;
  }
  const P = proj();
  S.P = P;
  {
    const FC = M.dc ? fcmp() : null,
      lg = $("#mleg"),
      DR =
        S.gfix && M.mode === "line"
          ? sel()
              .filter((l) => l.id !== S.ref && l.shift)
              .map((l) => `${esc(lapName(l))} 已扣除 GPS 整體漂移 ${Math.hypot(...l.shift).toFixed(1)} m`)
          : [],
      t =
        (FC
          ? `<i></i>${esc(lapName(FC))} 對 基準：<b style="color:#16a34a">綠＝較快</b>　<b style="color:#e5484d">紅＝較慢</b>（顏色越深差越多）`
          : "") + (DR.length ? (FC ? "<br>" : "") + DR.join("<br>") : "");
    if (lg.innerHTML !== t) lg.innerHTML = t;
  }
  const A = S.ax === "t" ? D.t : D.d;
  const X0 = x;
  const FC = M.dc ? fcmp() : null,
    buf = layer(
      cv,
      [baseKey(cv), M.z, M.ox, M.oy, M.mode, M.ex, M.rot, FC && FC.id, S.ep].join("|"),
      w,
      h,
      (x) => {
        let mn = 1e9,
          mx = 0;
        for (let i = 0; i < D.n; i++) {
          mn = Math.min(mn, D.spd[i]);
          mx = Math.max(mx, D.spd[i]);
        }
        const ex = M.mode === "line" ? M.ex : 1,
          ll = (L, i) => {
            const la = (L.plat || L.D.lat)[i],
              lo = (L.plon || L.D.lon)[i];
            return ex === 1 || L === R || !L.flat
              ? [la, lo]
              : [L.flat[i] + (la - L.flat[i]) * ex, L.flon[i] + (lo - L.flon[i]) * ex];
          };
        const path = (L, from, to) => {
          x.beginPath();
          for (let i = from; i <= to; i++) {
            const [px, py] = P(...ll(L, i));
            i > from ? x.lineTo(px, py) : x.moveTo(px, py);
          }
        };
        x.lineCap = x.lineJoin = "round";
        x.lineWidth = Math.max(12, 8 * S.ppm);
        x.strokeStyle = css("--ln");
        path(R, 0, D.n - 1);
        x.stroke();
        if (FC) {
          const bw = x.lineWidth,
            dl = (v) => interp(FC.x, FC.delta, v),
            Q = new Int8Array(D.n);
          for (let i = 0; i < D.n; i++) {
            const d = D.d[i],
              r = (dl(d + 15) - dl(d - 15)) / 30,
              f = Math.max(-1, Math.min(1, r / 0.003));
            Q[i] = Math.round(f * 3);
          }
          x.lineCap = "butt";
          x.lineJoin = "round";
          x.lineWidth = bw;
          let i0 = 0;
          for (let i = 1; i <= D.n; i++) {
            if (i < D.n && Q[i] === Q[i0]) continue;
            const q = Q[i0];
            if (q) {
              x.strokeStyle =
                q > 0
                  ? `rgba(229,72,77,${(0.2 + 0.27 * q).toFixed(2)})`
                  : `rgba(22,163,74,${(0.2 - 0.27 * q).toFixed(2)})`;
              x.beginPath();
              for (let j = Math.max(0, i0 - 1); j <= Math.min(D.n - 1, i); j++) {
                const [a1, b1] = P(D.lat[j], D.lon[j]);
                j > Math.max(0, i0 - 1) ? x.lineTo(a1, b1) : x.moveTo(a1, b1);
              }
              x.stroke();
            }
            i0 = i;
          }
          x.lineCap = "round";
        }
        if (M.mode === "speed") {
          x.lineWidth = Math.max(5, Math.min(14, 1.5 * S.ppm));
          for (let i = 1; i < D.n; i++) {
            const inV = A[i] >= v0 && A[i - 1] <= v1;
            const f = (D.spd[i] - mn) / (mx - mn || 1);
            x.strokeStyle = `hsla(${f * 130},85%,${isDark() ? 55 : 45}%,${inV ? 1 : 0.18})`;
            const [a1, b1] = P(D.lat[i - 1], D.lon[i - 1]),
              [a2, b2] = P(D.lat[i], D.lon[i]);
            x.beginPath();
            x.moveTo(a1, b1);
            x.lineTo(a2, b2);
            x.stroke();
          }
        } else {
          for (const l of [...sel()].reverse()) {
            const xs = xa(l);
            let f = 0,
              t = l.D.n - 1;
            while (f < t && xs[f] < v0) f++;
            while (t > f && xs[t] > v1) t--;
            x.strokeStyle = col(l);
            x.lineWidth = l.id === S.ref ? 2.6 : 2;
            x.globalAlpha = 0.25;
            path(l, 0, l.D.n - 1);
            x.stroke();
            x.globalAlpha = 1;
            path(l, Math.max(0, f - 1), t);
            x.stroke();
          }
        }
        x.font = "600 13px Barlow,sans-serif";
        x.textAlign = "center";
        x.textBaseline = "middle";
        S.secD.slice(0, -1).forEach((s, j) => {
          const i = bs(D.d, s);
          const [px, py] = P(D.lat[i], D.lon[i]);
          x.fillStyle = j ? css("--ink") : "#d7261e";
          x.beginPath();
          x.arc(px, py, j ? 4 : 6, 0, 7);
          x.fill();
          x.fillStyle = css("--mu");
          x.fillText(j ? "S" + (j + 1) : "起終點", px + (px > w / 2 ? -30 : 30), py);
        });
        {
          let cx = 0,
            cy = 0;
          for (let i = 0; i < D.n; i++) {
            const q = P(D.lat[i], D.lon[i]);
            cx += q[0];
            cy += q[1];
          }
          cx /= D.n;
          cy /= D.n;
          x.font = "700 12px Barlow,sans-serif";
          x.textAlign = "center";
          x.textBaseline = "middle";
          for (const k of corners(R)) {
            const [px, py] = P(D.lat[k.ia], D.lon[k.ia]);
            let ux = px - cx,
              uy = py - cy;
            const l = Math.hypot(ux, uy) || 1;
            const lx = px + (ux / l) * (Math.max(12, 5 * S.ppm) + 10),
              ly = py + (uy / l) * (Math.max(12, 5 * S.ppm) + 10),
              t = "T" + k.n,
              tw = x.measureText(t).width + 8;
            x.fillStyle = css("--pn");
            x.globalAlpha = 0.85;
            x.fillRect(lx - tw / 2, ly - 8, tw, 16);
            x.globalAlpha = 1;
            x.fillStyle = S.fcn === k.n ? css("--acc") : css("--ink");
            x.fillText(t, lx, ly);
          }
        }
        x.textAlign = "left";
        x.fillStyle = css("--mu");
        x.font = "12px Barlow,sans-serif";

        if (M.mode === "line" && M.ex > 1) {
          x.fillStyle = css("--acc");
          x.font = "600 13px Barlow,sans-serif";
          x.fillText(`差異放大 ×${M.ex}（示意，偏移被放大）`, 8, 18);
          x.font = "12px Barlow,sans-serif";
          x.fillStyle = css("--mu");
        }
        if (M.mode === "speed") {
          x.fillText(`慢 ${mn.toFixed(0)}`, 8, h - 12);
          const g = x.createLinearGradient(60, 0, 140, 0);
          g.addColorStop(0, `hsl(0,85%,50%)`);
          g.addColorStop(0.5, `hsl(65,85%,50%)`);
          g.addColorStop(1, `hsl(130,85%,45%)`);
          x.fillStyle = g;
          x.fillRect(60, h - 16, 80, 8);
          x.fillStyle = css("--mu");
          x.fillText(`快 ${mx.toFixed(0)} km/h`, 146, h - 12);
        }
        const want = 80 / S.ppm,
          sb = nice(want) > want * 1.4 ? nice(want) / 2 : nice(want);
        const bw = sb * S.ppm;
        x.strokeStyle = css("--ink");
        x.lineWidth = 2;
        x.beginPath();
        x.moveTo(w - 12 - bw, h - 10);
        x.lineTo(w - 12, h - 10);
        x.moveTo(w - 12 - bw, h - 15);
        x.lineTo(w - 12 - bw, h - 5);
        x.moveTo(w - 12, h - 15);
        x.lineTo(w - 12, h - 5);
        x.stroke();
        x.fillStyle = css("--ink");
        x.textAlign = "right";
        x.fillText((sb < 1 ? sb.toFixed(1) : Math.round(sb)) + " m", w - 12, h - 22);
      },
    );
  X0.drawImage(buf, 0, 0, w, h);
  if (S.cur != null) {
    const L = sel();
    const pts = L.map((l) => P(...curPt(l)));
    if (M.mode === "line" && L.length > 1) {
      x.textAlign = "left";
      x.font = "600 13px Barlow,sans-serif";
      L.forEach((l, i) => {
        if (l.id === S.ref) return;
        const v = interp(xa(l), l.off, S.cur);
        x.fillStyle = col(l);
        x.fillText(
          `${lapName(l)} 距基準走線：${Math.abs(v) < 0.05 ? "重疊" : (v > 0 ? "左 " : "右 ") + Math.abs(v).toFixed(1) + " m"}`,
          10,
          h - 12 - (L.length - 1 - i) * 18,
        );
      });
    }
    {
      const dm = S.ax === "t" ? interp(R.D.t, R.D.d, S.cur) : S.cur,
        q = P(...curPt(R)),
        tx = `${Math.round(dm)} m`;
      x.font = "600 12px Barlow,sans-serif";
      const tw = x.measureText(tx).width + 12,
        bx = Math.min(w - tw - 4, q[0] + 12),
        by = Math.max(4, q[1] - 28);
      x.fillStyle = css("--ink");
      x.beginPath();
      x.roundRect ? x.roundRect(bx, by, tw, 20, 6) : x.rect(bx, by, tw, 20);
      x.fill();
      x.fillStyle = css("--pn");
      x.textAlign = "left";
      x.textBaseline = "middle";
      x.fillText(tx, bx + 6, by + 10);
    }
    L.forEach((l, i) => {
      const [px, py] = pts[i];
      x.fillStyle = col(l);
      x.strokeStyle = css("--pn");
      x.lineWidth = 2;
      x.beginPath();
      x.arc(px, py, M.z > 3 ? 5 : 7, 0, 7);
      x.fill();
      x.stroke();
    });
  }
}
function drawGG() {
  if (!$("#gg").clientWidth) return;
  const cv = $("#gg"),
    [X0, w, h] = canvasCtx(cv),
    L = sel();
  const cx = w / 2,
    cy = h / 2,
    r = Math.min(w, h) / 2 - 16,
    G = 2.5,
    s = r / G;
  const [v0, v1] = S.view;
  X0.drawImage(
    layer(cv, baseKey(cv), w, h, (x) => {
      x.strokeStyle = css("--ln");
      x.fillStyle = css("--mu");
      x.font = "12px Barlow,sans-serif";
      x.lineWidth = 1;
      for (const g of [1, 2]) {
        x.beginPath();
        x.arc(cx, cy, g * s, 0, 7);
        x.stroke();
        x.fillText(g + "g", cx + g * s * 0.71 + 3, cy - g * s * 0.71 - 3);
      }
      x.beginPath();
      x.moveTo(cx - r, cy);
      x.lineTo(cx + r, cy);
      x.moveTo(cx, cy - r);
      x.lineTo(cx, cy + r);
      x.stroke();
      x.textAlign = "center";
      x.fillText("加速", cx, 12);
      x.fillText("煞車", cx, h - 4);
      x.textAlign = "left";
      x.fillText("左", 4, cy - 6);
      x.textAlign = "right";
      x.fillText("右", w - 4, cy - 6);
      x.globalAlpha = 0.45;
      for (const l of L) {
        x.fillStyle = col(l);
        const xs = xa(l);
        for (let i = 0; i < l.D.n; i++)
          if (xs[i] >= v0 && xs[i] <= v1) {
            x.fillRect(cx + l.D.glat[i] * s - 1.5, cy - l.D.glon[i] * s - 1.5, 3, 3);
          }
      }
      x.globalAlpha = 1;
    }),
    0,
    0,
    w,
    h,
  );
  const x = X0;
  if (S.cur != null)
    for (const l of L) {
      x.fillStyle = col(l);
      x.strokeStyle = css("--pn");
      x.lineWidth = 2;
      x.beginPath();
      x.arc(cx + interp(xa(l), l.D.glat, S.cur) * s, cy - interp(xa(l), l.D.glon, S.cur) * s, 6, 0, 7);
      x.fill();
      x.stroke();
    }
}
function readout() {
  const L = sel(),
    c = S.cur;
  $("#cbar").innerHTML = L.length
    ? `<b>${c == null ? "將游標移到圖表上" : axl(c)}</b>${S.pin ? '<span style="color:var(--acc)">已鎖定游標（點圖表解鎖）</span>' : ""}` +
      L.map(
        (l) =>
          `<span><span class="sw" style="background:${col(l)};border-color:${col(l)}"></span>${esc(lapName(l))} ${fmt(l.time)}${S.ref === l.id ? " ★" : ""}${c != null ? (S.ax === "t" ? " · " + Math.round(interp(l.D.t, l.D.d, c)) + " m" : " · " + fmt(interp(l.x, l.D.t, c))) : ""}</span>`,
      ).join("")
    : "";
  for (const ch of CH) {
    const g = $("#cv-" + ch.k);
    if (g)
      g.innerHTML =
        c == null
          ? ""
          : L.slice(0, 3)
              .map((l) => {
                const v = interp(xa(l), arr(l, ch.k), c);
                return `<span style="color:${col(l)};font-weight:600">${isFinite(v) ? v.toFixed(Math.min(ch.f, 1)) : "–"}</span>`;
              })
              .join(" ");
  }
  for (const ch of CH) {
    const e = $("#rv-" + ch.k);
    if (!e) continue;
    e.innerHTML =
      c == null
        ? ""
        : L.map((l) => {
            let v = interp(xa(l), arr(l, ch.k), c);
            return `<span style="color:${col(l)};font-weight:600">${ch.k === "delta" && v > 0 ? "+" : ""}${isFinite(v) ? v.toFixed(ch.f) : "–"}</span>`;
          }).join(" ");
  }
}
let raf = 0;
function draw() {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    if (!sel().length || !S.view) {
      $("#cbar").innerHTML = "";
      for (const q of ["#map", "#gg"]) canvasCtx($(q));
      return;
    }
    drawMap();
    drawGG();
    document.querySelectorAll("#charts canvas").forEach(drawChart);
    readout();
    if (typeof VS !== "undefined") VS.forEach(alignLabel);
    if (!playing() && S.cur !== S._sc) {
      S._sc = S.cur;
      syncVideos();
    }
  });
}
function secTimes(L) {
  const n = L.s.nsec;
  if (L.theo) return L.s.bsec;
  if (L.secs.length && L.secs.every((v) => v > 0)) return L.secs;
  const D = L.D,
    b = [0];
  for (let i = 1; i < D.n; i++) if (D.sec[i] !== D.sec[i - 1]) b.push(D.t[i]);
  b.push(L.time);
  return b.slice(1).map((v, j) => v - b[j]);
}
function renderSect() {
  const L = sel(),
    R = lapById(S.ref),
    el = $("#sct");
  if (!L.length || !R) {
    el.innerHTML = "";
    return;
  }
  const T = L.map(secTimes),
    rt = secTimes(R),
    n = Math.max(...T.map((t) => t.length));
  const cell = (v, r, best, me) => {
    if (!(v > 0)) return "<td>–</td>";
    const d = v - r;
    return `<td class="${Math.abs(v - best) < 1e-6 ? "bb" : ""}">${fmt(v)}${r > 0 && !me && L.length > 1 ? `<span class="dt ${d < -0.005 ? "fa" : d > 0.005 ? "sl" : ""}">${d > 0 ? "+" : ""}${d.toFixed(2)}</span>` : ""}</td>`;
  };
  const rows = Array.from({ length: n }, (_, j) => {
    const best = Math.min(...T.map((t) => t[j]).filter((v) => v > 0));
    return `<tr><td>S${j + 1}</td>${L.map((l, i) => cell(T[i][j], rt[j], best, l.id === S.ref)).join("")}</tr>`;
  }).join("");
  const bl = Math.min(...L.map((l) => l.time));
  el.innerHTML = `<div class="scroll"><table><thead><tr><th>分段</th>${L.map((l) => `<th><span class="sw" style="background:${col(l)};border-color:${col(l)}"></span>${esc(lapName(l))}${S.ref === l.id ? " ★" : ""}</th>`).join("")}</tr></thead><tbody>${rows}<tr><td><b>全圈</b></td>${L.map((l) => cell(l.time, R.time, bl, l.id === S.ref)).join("")}</tr></tbody></table></div>`;
}
