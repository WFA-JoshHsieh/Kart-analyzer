// 讀取 .alf2：解壓縮、每圈資料、單位換算
async function unzip(buf) {
  const dv = new DataView(buf);
  let e = buf.byteLength - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("不是有效的 .alf2 檔");
  const n = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const out = {};
  const td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const m = dv.getUint16(p + 10, true),
      cs = dv.getUint32(p + 20, true),
      nl = dv.getUint16(p + 28, true),
      el = dv.getUint16(p + 30, true),
      cl = dv.getUint16(p + 32, true),
      lo = dv.getUint32(p + 42, true);
    const name = td.decode(new Uint8Array(buf, p + 46, nl));
    p += 46 + nl + el + cl;
    const d0 = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true);
    const data = new Uint8Array(buf, d0, cs);
    let raw;
    if (m === 0) raw = data;
    else if (m === 8)
      raw = new Uint8Array(
        await new Response(
          new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")),
        ).arrayBuffer(),
      );
    else continue;
    out[name.split("/").pop()] = td.decode(raw);
  }
  return out;
}

function parseLap(text, ms) {
  const ls = text.split(/\r?\n/).filter((l) => l.trim());
  const h = ls[0].split(",").map((s) => s.trim());
  const ix = (k) => h.indexOf(k);
  const rows = ls.slice(1).map((l) => l.split(",").map(Number));
  const N = rows.length;
  const A = () => new Float64Array(N);
  const D = {
    n: N,
    t: A(),
    d: A(),
    spd: A(),
    rpm: A(),
    hdg: A(),
    t1: A(),
    lat: A(),
    lon: A(),
    alt: A(),
    glat: A(),
    glon: A(),
    sec: A(),
    la2: A(),
    lo2: A(),
    sp2: A(),
  };
  const c = {
    sec: ix("Partiel"),
    rpm: ix("RPM"),
    spd: ix("Speed GPS"),
    hdg: ix("Orientation"),
    t1: ix("T1"),
    lat: ix("Lat."),
    lon: ix("Lon."),
    alt: ix("Altitude"),
    gx: ix("Gf. X"),
    gy: ix("Gf. Y"),
    a2: ix("Lat. 25Hz"),
    o2: ix("Lon. 25Hz"),
    s2: ix("Speed GPS 25Hz"),
  };
  const w16 = (v) => (v > 32767 ? v - 65536 : v);
  const g = (r, i, k = 1) => (i < 0 ? NaN : r[i] / k);
  const dt = ms ? ms / 1000 / N : 0.1;
  rows.forEach((r, i) => {
    D.t[i] = i * dt;
    D.sec[i] = g(r, c.sec);
    D.rpm[i] = g(r, c.rpm);
    D.spd[i] = g(r, c.spd, 10);
    D.hdg[i] = g(r, c.hdg, 100);
    D.t1[i] = g(r, c.t1, 10);
    D.lat[i] = g(r, c.lat, 1e6);
    D.lon[i] = g(r, c.lon, 1e6);
    D.alt[i] = g(r, c.alt);
    D.la2[i] = D.lat[i] + w16(g(r, c.a2)) / 1e6;
    D.lo2[i] = D.lon[i] + w16(g(r, c.o2)) / 1e6;
    D.sp2[i] = g(r, c.s2, 10);
    D.glat[i] = (g(r, c.gx) - 1000) / 77;
    D.glon[i] = (1000 - g(r, c.gy)) / 100;
  });
  for (const k of ["glat", "glon"]) {
    const a = D[k],
      b = Float64Array.from(a);
    for (let i = 1; i < N - 1; i++) a[i] = (b[i - 1] + b[i] + b[i + 1]) / 3;
  }
  for (let i = 1; i < N; i++) {
    const k = Math.cos((D.lat[i] * Math.PI) / 180);
    D.d[i] =
      D.d[i - 1] + Math.hypot((D.lat[i] - D.lat[i - 1]) * 110574, (D.lon[i] - D.lon[i - 1]) * 111320 * k) ||
      D.d[i - 1];
  }
  D.len = D.d[N - 1] || 1;
  return D;
}

function parseSession(F, fname, sid) {
  const K = Object.keys(F);
  const info = { file: fname, driver: "", track: "", date: "", time: "", sn: "" };
  const summ = {};
  let nsec = 0;
  const sk = K.find((k) => /^SN\d+.*\.csv$/i.test(k));
  if (sk) {
    const ls = F[sk].split(/\r?\n/).filter((l) => l.trim());
    const h = ls[0].split(",");
    Object.assign(info, {
      date: h[0],
      time: h[1],
      sn: h[3],
      track: (h[4] || "").replace(/\*/g, "").trim(),
      driver: h[5],
    });
    const cols = ls[1].split(",").map((s) => s.trim());
    for (const l of ls.slice(2)) {
      const v = l.split(",").map(Number);
      const o = {};
      cols.forEach((c, i) => (o[c] = v[i]));
      if (o.lap) summ[o.lap] = o;
    }
    for (let j = 1; j <= 6; j++) if (Object.values(summ).some((o) => o["time partiel " + j] > 0)) nsec = j;
  } else {
    const m = fname.match(/SN(\d+)_(\d\d)(\d\d)(\d\d)_(\d\d)H(\d\d)_(.+?)__/);
    if (m)
      Object.assign(info, {
        sn: m[1],
        date: m[2] + "-" + m[3] + "-20" + m[4],
        time: m[5] + ":" + m[6],
        driver: m[7],
      });
  }
  const s = { id: sid, info, laps: [], nsec };
  const lk = K.map((k) => [k, k.match(/^LAP_(\d+)_/)])
    .filter((x) => x[1])
    .sort((a, b) => a[1][1] - b[1][1]);
  for (const [k, m] of lk) {
    const n = +m[1],
      o = summ[n];
    const ms = o && o["time lap"] > 0 ? o["time lap"] : null;
    const D = parseLap(F[k], ms);
    s.laps.push({
      id: sid + "-" + n,
      s,
      n,
      D,
      time: ms ? ms / 1000 : D.n * 0.1,
      timed: !!ms,
      secs: o ? Array.from({ length: nsec }, (_, j) => o["time partiel " + (j + 1)] / 1000) : [],
      vb: o ? o.Vbattery : null,
    });
  }
  if (F["lap_theorique.csv"]) {
    const t = F["lap_theorique.csv"];
    const ms = +t.split(",")[0];
    const D = parseLap("Partiel" + t.slice(t.indexOf(",")), ms);
    s.laps.push({ id: sid + "-T", s, n: "T", theo: true, D, time: ms / 1000, timed: false, secs: [] });
  }
  if (F["meteo.txt"]) {
    const m = {};
    F["meteo.txt"].split(/\r?\n/).forEach((l) => {
      const p = l.split(":");
      if (p.length > 1) m[p[0].trim()] = p.slice(1).join(":").trim();
    });
    info.meteo = m;
  }
  if (F["info software.txt"]) info.sw = F["info software.txt"].replace(/\s+/g, " ").trim();
  const tl = s.laps.filter((l) => l.timed);
  s.best = tl.length ? tl.reduce((a, b) => (b.time < a.time ? b : a)) : s.laps[0];
  s.bsec = Array.from({ length: nsec }, (_, j) => Math.min(...tl.map((l) => l.secs[j]).filter((v) => v > 0)));
  for (const L of s.laps) {
    const D = L.D;
    let mx = 0,
      mn = 1e9,
      rp = 0,
      tt = 0;
    for (let i = 0; i < D.n; i++) {
      mx = Math.max(mx, D.spd[i]);
      mn = Math.min(mn, D.spd[i]);
      rp = Math.max(rp, D.rpm[i]);
      tt = Math.max(tt, D.t1[i]);
    }
    L.st = { mx, mn, rp, tt };
  }
  s.label = (info.driver || "未命名") + (info.time ? " " + info.time : "");
  return s;
}
