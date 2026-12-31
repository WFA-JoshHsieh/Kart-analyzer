// 遙測曲線繪圖
function layer(cv, key, w, h, fn) {
  if (cv._k !== key) {
    const r = devicePixelRatio || 1,
      b = cv._b || (cv._b = document.createElement("canvas"));
    b.width = Math.round(w * r);
    b.height = Math.round(h * r);
    const y = b.getContext("2d");
    y.setTransform(r, 0, 0, r, 0, 0);
    fn(y);
    cv._k = key;
  }
  return cv._b;
}
const baseKey = (cv) =>
  [S.sel, S.ref, S.ax, S.view, cv.clientWidth, cv.clientHeight, isDark(), devicePixelRatio, S.ep].join("|");
function canvasCtx(cv) {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    r = devicePixelRatio || 1;
  if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) {
    cv.width = Math.round(w * r);
    cv.height = Math.round(h * r);
  }
  const x = cv.getContext("2d");
  x.setTransform(r, 0, 0, r, 0, 0);
  x.clearRect(0, 0, w, h);
  return [x, w, h];
}
const PL = 48,
  PR = 10,
  PT = 8,
  PB = 18;

function drawChart(cv) {
  if (!cv.clientWidth || !cv.clientHeight) return;
  const k = cv.dataset.k,
    [X0, w, h] = canvasCtx(cv),
    [v0, v1] = S.view,
    L = sel();
  if (!L.length) return;
  const X = (v) => PL + ((v - v0) / (v1 - v0)) * (w - PL - PR);
  const buf = layer(cv, k + baseKey(cv), w, h, (x) => {
    let lo = 1e9,
      hi = -1e9;
    for (const l of L) {
      const a = arr(l, k),
        xs = xa(l);
      for (let i = 0; i < l.D.n; i++)
        if (xs[i] >= v0 && xs[i] <= v1 && isFinite(a[i])) {
          lo = Math.min(lo, a[i]);
          hi = Math.max(hi, a[i]);
        }
    }
    if (k === "delta" || k === "off") {
      lo = Math.min(lo, 0);
      hi = Math.max(hi, 0);
    }
    if (!(hi > lo)) {
      hi = lo + 1;
    }
    const pd = (hi - lo) * 0.08;
    lo -= pd;
    hi += pd;
    cv._lo = lo;
    cv._hi = hi;
    const Y = (v) => PT + ((hi - v) / (hi - lo)) * (h - PT - PB);
    const mu = css("--mu"),
      ln = css("--ln");
    x.font = "12px Barlow,sans-serif";
    x.lineWidth = 1;
    const st = nice((hi - lo) / 4);
    x.fillStyle = mu;
    x.textAlign = "right";
    x.textBaseline = "middle";
    for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) {
      const y = Y(v);
      x.strokeStyle = ln;
      x.beginPath();
      x.moveTo(PL, y);
      x.lineTo(w - PR, y);
      x.stroke();
      x.fillText(+v.toFixed(3), PL - 6, y);
    }
    if (k === "delta" || k === "off") {
      x.strokeStyle = mu;
      x.beginPath();
      x.moveTo(PL, Y(0));
      x.lineTo(w - PR, Y(0));
      x.stroke();
    }
    x.setLineDash([3, 4]);
    x.textAlign = "center";
    x.textBaseline = "bottom";
    (S.secX || []).slice(1, -1).forEach((s) => {
      if (s < v0 || s > v1) return;
      x.strokeStyle = mu;
      x.beginPath();
      x.moveTo(X(s), PT);
      x.lineTo(X(s), h - PB);
      x.stroke();
    });
    x.setLineDash([]);
    x.textBaseline = "alphabetic";
    const ds = nice((v1 - v0) / 6);
    for (let v = Math.ceil(v0 / ds) * ds; v <= v1; v += ds) x.fillText(axl(v), X(v), h - 3);
    x.save();
    x.beginPath();
    x.rect(PL, 0, w - PL - PR, h);
    x.clip();
    for (const l of [...L].reverse()) {
      const a = arr(l, k),
        xs = xa(l);
      x.strokeStyle = col(l);
      x.lineWidth = l.id === S.ref ? 2.2 : 1.5;
      x.beginPath();
      let st2 = false;
      for (let i = 0; i < l.D.n; i++) {
        if (xs[i] < v0 && xs[i + 1] < v0) continue;
        if (xs[i - 1] > v1) break;
        const px = X(xs[i]),
          py = Y(a[i]);
        st2 ? x.lineTo(px, py) : x.moveTo(px, py);
        st2 = true;
      }
      x.stroke();
    }
    x.restore();
    if (k === "spd" || k === "rpm") {
      for (const l of L) {
        if (l.theo) continue;
        x.fillStyle = col(l);
        for (const bt of brakePts(l)) {
          const xv = S.ax === "t" ? bt : interp(l.D.t, l.x, bt);
          if (xv < v0 || xv > v1) continue;
          const px = X(xv);
          x.beginPath();
          x.moveTo(px - 5, PT);
          x.lineTo(px + 5, PT);
          x.lineTo(px, PT + 8);
          x.fill();
        }
      }
    }
  });
  X0.drawImage(buf, 0, 0, w, h);
  const x = X0,
    lo = cv._lo,
    hi = cv._hi,
    Y = (v) => PT + ((hi - v) / (hi - lo)) * (h - PT - PB);
  if (S.cur != null && S.cur >= v0 && S.cur <= v1) {
    x.save();
    x.beginPath();
    x.rect(PL, 0, w - PL - PR, h);
    x.clip();
    x.strokeStyle = css("--ink");
    x.lineWidth = S.pin ? 2 : 1;
    x.beginPath();
    x.moveTo(X(S.cur), 0);
    x.lineTo(X(S.cur), h - PB);
    x.stroke();
    for (const l of L) {
      x.fillStyle = col(l);
      x.beginPath();
      x.arc(X(S.cur), Y(interp(xa(l), arr(l, k), S.cur)), 3.5, 0, 7);
      x.fill();
    }
    x.restore();
  }
}
function nice(r) {
  const p = 10 ** Math.floor(Math.log10(r || 1)),
    n = r / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
}
