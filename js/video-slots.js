// 影片欄位：載入、對齊、理論圈片段、狀態文字
const mkSlot = (el, i) => ({
  i,
  el,
  v: el.querySelector("video"),
  sel: el.querySelector("select"),
  st: el.querySelector(".st"),
  ts: el.querySelector(".tsecs"),
  url: null,
  offs: {},
  lap: null,
  theo: null,
  tk: 0,
  pend: null,
});
const VS = [...document.querySelectorAll(".slot[data-slot]")].map(mkSlot);
var VM = [...VS];
VM.forEach((V) => (V.grp = VM));
var TVS = [...document.querySelectorAll(".slot[data-tslot]")].map(mkSlot);
TVS.forEach((V) => (V.grp = TVS));
// the page on screen owns the global pair VS, so sync, overlay and export all work on it
function useGrp(G) {
  if (VS[0] === G[0]) return;
  VS.forEach((V) => {
    try {
      V.ownPP = performance.now() + 400;
      V.v.pause();
    } catch (e) {}
  });
  VS.splice(0, VS.length, ...G);
  setPB("▶ 同步播放");
}
function setPB(t) {
  $("#vplay").textContent = t;
  const b = $("#tvplay");
  if (b) b.textContent = t;
}
const TP = { pick: {} };
let PVOL = 0.05;
try {
  const v = parseFloat(localStorage.getItem("alf.vol"));
  if (v >= 0 && v <= 1) PVOL = v;
} catch (e) {}
// read the video track's codec from an MP4/MOV header (moov box) without loading the whole file
async function sniffCodec(f) {
  try {
    const rd = async (o, n) => new Uint8Array(await f.slice(o, o + n).arrayBuffer());
    let o = 0,
      m = null;
    for (let i = 0; i < 64 && o + 8 <= f.size; i++) {
      const h = await rd(o, 16),
        dv = new DataView(h.buffer);
      let sz = dv.getUint32(0);
      const ty = String.fromCharCode(h[4], h[5], h[6], h[7]);
      if (sz === 1) sz = Number(dv.getBigUint64(8));
      else if (sz === 0) sz = f.size - o;
      if (ty === "moov") {
        if (sz > 80e6) return null;
        m = await rd(o, sz);
        break;
      }
      if (sz < 8) return null;
      o += sz;
    }
    if (!m) return null;
    const N = {
      hvc1: "H.265",
      hev1: "H.265",
      avc1: "H.264",
      avc3: "H.264",
      av01: "AV1",
      vp09: "VP9",
      apch: "ProRes",
      apcn: "ProRes",
      apcs: "ProRes",
      ap4h: "ProRes",
    };
    for (let i = 0; i + 20 < m.length; i++)
      if (m[i] === 115 && m[i + 1] === 116 && m[i + 2] === 115 && m[i + 3] === 100) {
        const t = String.fromCharCode(m[i + 16], m[i + 17], m[i + 18], m[i + 19]);
        if (N[t]) return N[t] + " / " + t;
      }
    return null;
  } catch (e) {
    return null;
  }
}
const lapStart = (L) =>
  L.s.laps.filter((o) => typeof o.n === "number" && o.n < L.n).reduce((a, o) => a + o.time, 0);
const isT = (V) => !!V.theo;
const sesById = (id) => S.ses.find((s) => s.id === id);
const vLap = (V) => (isT(V) ? null : lapById(V.lap));
const vOff = (V) => {
  const L = vLap(V);
  return L ? V.offs[L.s.id] : undefined;
};
const sideName = (V) => (V.i ? "右邊" : "左邊");
// ---- theoretical lap = best sectors of one session, played from that session's aligned video ----
function tPick(s) {
  const laps = theoLaps(s),
    P = (TP.pick[s.id] = TP.pick[s.id] || {});
  for (let j = 0; j < s.nsec; j++)
    if (!laps.some((l) => l.n === P[j])) P[j] = laps.reduce((a, b) => (b.secs[j] < a.secs[j] ? b : a)).n;
  return P;
}
function theoSegs(s, o) {
  const laps = theoLaps(s);
  if (!laps.length) return [];
  const P = tPick(s);
  let acc = 0;
  return Array.from({ length: s.nsec }, (_, j) => {
    const l = laps.find((x) => x.n === P[j]),
      pre = l.secs.slice(0, j).reduce((a, b) => a + b, 0),
      a = o + lapStart(l) + pre,
      g = { l, j, a, a0: a, b: a + l.secs[j], pre, acc };
    acc += l.secs[j];
    return g;
  });
}
const theoTot = (s) => {
  const G = theoSegs(s, 0);
  return G.length ? G[G.length - 1].acc + G[G.length - 1].l.secs[G[G.length - 1].j] : 0;
};
function tSrc(V) {
  const sid = V.theo;
  if (!sid) return null;
  if (V.url && V.offs[sid] != null) return { url: V.url, o: V.offs[sid], W: V };
  const W = (V.grp || VS).find((W) => W !== V && W.url && W.offs[sid] != null);
  return W ? { url: W.url, o: W.offs[sid], W } : null;
}
function tSegsV(V) {
  const src = tSrc(V),
    s = sesById(V.theo);
  return src && s ? theoSegs(s, src.o) : null;
}
// ---- one "slot time" for both kinds: seconds since the start of the lap shown ----
const vReady = (V) => (isT(V) ? !!(tSrc(V) && tSegsV(V).length) : !!(V.url && vLap(V) && vOff(V) != null));
function slotLen(V) {
  if (isT(V)) {
    const G = tSegsV(V);
    return G && G.length ? G[G.length - 1].acc + G[G.length - 1].b - G[G.length - 1].a : 0;
  }
  const L = vLap(V);
  return L ? L.time : 0;
}
function tIdx(G, t) {
  let k = 0;
  while (k < G.length - 1 && t >= G[k + 1].acc) k++;
  return k;
}
function slotVT(V, t) {
  if (isT(V)) {
    const G = tSegsV(V),
      k = tIdx(G, t),
      g = G[k];
    return { vt: g.a + Math.max(0, Math.min(g.b - g.a, t - g.acc)), k };
  }
  const L = vLap(V);
  return { vt: vOff(V) + lapStart(L) + t, k: 0 };
}
function slotT(V) {
  const c = V.v.currentTime;
  if (isT(V)) {
    const G = tSegsV(V);
    let k = Math.min(V.tk || 0, G.length - 1);
    if (!(c >= G[k].a - 0.3 && c <= G[k].b + 0.3)) {
      const f = G.findIndex((g) => c >= g.a - 0.05 && c < g.b);
      if (f >= 0) k = f;
    }
    V.tk = k;
    const g = G[k];
    return g.acc + Math.max(0, Math.min(g.b - g.a, c - g.a));
  }
  const L = vLap(V);
  return c - vOff(V) - lapStart(L);
}
function slotInfo(V, t) {
  if (isT(V)) {
    const G = tSegsV(V),
      k = tIdx(G, t),
      g = G[k],
      tl = Math.max(0, Math.min(g.l.secs[g.j], t - g.acc));
    return { L: g.l, tin: g.pre + tl, g, k, G };
  }
  return { L: vLap(V), tin: t };
}
function curFromSlot(V, t) {
  const { L, tin } = slotInfo(V, t);
  if (S.ax === "t") return Math.max(0, t);
  const R = lapById(S.ref);
  return L.x
    ? interp(L.D.t, L.x, Math.max(0, tin))
    : interp(L.D.t, L.D.d, Math.max(0, tin)) * (R ? R.D.len / L.D.len : 1);
}
function tFromCursor(V) {
  if (!isT(V)) return lapTimeAtCursor(vLap(V));
  if (S.cur == null) return 0;
  const len = slotLen(V);
  if (S.ax === "t") return Math.min(S.cur, len);
  const G = tSegsV(V),
    X = S.secD || [];
  for (let j = 0; j < G.length && j + 1 < X.length; j++)
    if (S.cur < X[j + 1] || j === G.length - 1) {
      const f = Math.max(0, Math.min(1, (S.cur - X[j]) / (X[j + 1] - X[j] || 1)));
      return G[j].acc + f * (G[j].b - G[j].a);
    }
  return len;
}
function ensureSrc(V) {
  const want = isT(V) ? (tSrc(V) || {}).url : V.url,
    cur = V.v.getAttribute("src");
  if ((cur || null) === (want || null)) return;
  if (want) V.v.src = want;
  else {
    V.v.removeAttribute("src");
    V.v.load();
  }
}
function alignLabel(V) {
  const L = vLap(V),
    b = V.el.querySelector("[data-a=brake]");
  if (!b) return;
  let t = "對齊 1 號彎煞車點";
  if (L) {
    const E = brakeEv(L),
      k = V.bi ?? brakeIdx(L);
    if (E.length && k !== brakeIdx(L)) t = `對齊第 ${k + 1}/${E.length} 個煞車點`;
  }
  if (b.textContent !== t) b.textContent = t;
}
function renderTsecs(V) {
  const el = V.ts;
  if (!isT(V)) {
    if (el.innerHTML) el.innerHTML = "";
    return;
  }
  const s = sesById(V.theo),
    laps = theoLaps(s),
    P = tPick(s);
  const h =
    Array.from(
      { length: s.nsec },
      (_, j) =>
        `<label class="sg">S${j + 1}<select data-j="${j}">${laps.map((l) => `<option value="${l.n}"${l.n === P[j] ? " selected" : ""}>第 ${l.n} 圈 ${l.secs[j].toFixed(2)}${l.secs[j] === s.bsec[j] ? " ★" : ""}</option>`).join("")}</select></label>`,
    ).join("") + `<button data-tbest>全部改回最快分段</button>`;
  if (el.innerHTML !== h) el.innerHTML = h;
}
function vStatus(V) {
  ensureSrc(V);
  if (V.sel && V.grp !== TVS) {
    const L = isT(V) ? (sesById(V.theo) || { laps: [] }).laps.find((l) => l.theo) : vLap(V),
      on = L && S.sel.includes(L.id),
      c = on ? col(L) : "";
    V.sel.style.boxShadow = on ? `inset 7px 0 0 ${c}` : "";
    V.sel.style.paddingLeft = on ? "14px" : "";
    V.sel.style.borderColor = on ? c : "";
    V.sel.title = on ? "顏色與遙測曲線上這一圈相同" : "這一圈還沒加入圖表比較";
  }
  alignLabel(V);
  V.el.classList.toggle("tmode", isT(V));
  renderTsecs(V);
  setTimeout(() => {
    try {
      renderExp();
    } catch (e) {}
  });
  const src = isT(V) ? (tSrc(V) || {}).W : V;
  if (V.noVid && V.v.getAttribute("src")) {
    const c = src && src.codec;
    V.st.innerHTML = `<b>瀏覽器無法解碼此影片（多半是 H.265），請開啟 Chrome 硬體加速，或在相機改用 H.264</b>${c ? "（這支影片的編碼：" + esc(c) + "）" : ""}<br>硬體加速：Chrome「設定 › 系統」開啟「可用時使用圖形加速」後重開。也可以改用 Microsoft Edge（Windows 需安裝「HEVC 視訊延伸模組」），或用 HandBrake 把影片轉成 H.264。`;
    V.st.className = "st warn";
    return;
  }
  if (isT(V)) {
    const s = sesById(V.theo),
      src = tSrc(V);
    if (!src) {
      V.st.textContent =
        V.grp === TVS
          ? `先在左邊選擇 ${s.info.driver} 這一節的影片，並對齊 1 號彎煞車點`
          : `理論最佳圈要用 ${s.info.driver} 這一節的影片：先在任一邊選這一節某一圈的影片並完成對齊`;
      V.st.className = "st warn";
      return;
    }
    V.st.textContent =
      V.grp === TVS
        ? `理論最佳圈 ${fmt(theoTot(s))}，使用左邊影片的檔案與對齊；每段用哪一圈可在下方更改`
        : `理論最佳圈 ${fmt(theoTot(s))}，使用${src.W === V ? "這支" : sideName(src.W)}影片的檔案與對齊；每段用哪一圈可在下方更改`;
    V.st.className = "st ok";
    return;
  }
  const L = vLap(V);
  if (!V.url) {
    V.st.textContent = "尚未選擇影片";
    V.st.className = "st";
    return;
  }
  if (!L) {
    V.st.textContent = "請選擇這支影片對應的圈";
    V.st.className = "st";
    return;
  }
  const o = vOff(V);
  if (o == null) {
    V.st.textContent = `尚未對齊：把影片拉到第 ${L.n} 圈 1 號彎開始煞車的那一格，再按「對齊 1 號彎煞車點」`;
    V.st.className = "st";
  } else {
    V.st.textContent = `已對齊 ${L.s.info.driver} 這一節（偏移 ${o.toFixed(2)} 秒）`;
    V.st.className = "st ok";
  }
  if (V.codec) V.st.textContent += `（影片編碼 ${V.codec}）`;
}
const vStatusAll = () => {
  VM.forEach(vStatus);
  TVS.forEach((V) => {
    if (V.lap || V.theo || V.url) vStatus(V);
  });
  saveState();
};
function renderSlots() {
  const SL = sel().filter((l) => !l.theo),
    key = S.ses.map((s) => s.id).join();
  VM.forEach((V, i) => {
    if (V.theo && !sesById(V.theo)) V.theo = null;
    if (!lapById(V.lap) || lapById(V.lap).theo) V.lap = (SL[i] || SL[0] || {}).id || null;
    if (i === 1 && V.autoFor !== key) {
      V.autoFor = key;
      const L0 = lapById(VS[0].lap);
      if (!V.url && L0 && theoLaps(L0.s).length) V.theo = L0.s.id;
    }
    V.sel.innerHTML = S.ses
      .map(
        (s) =>
          `<optgroup label="${esc(s.label)}">${theoLaps(s).length ? `<option value="T:${s.id}"${V.theo === s.id ? " selected" : ""}>★ 理論最佳圈 ${fmt(theoTot(s))}</option>` : ""}${s.laps
            .filter((l) => typeof l.n === "number")
            .map(
              (l) =>
                `<option value="${l.id}"${!V.theo && l.id === V.lap ? " selected" : ""}>第 ${l.n} 圈 ${l.timed ? fmt(l.time) : "（未計時）"}${l === s.best ? " 最快" : ""}</option>`,
            )
            .join("")}</optgroup>`,
      )
      .join("");
    vStatus(V);
  });
}
function brakeEv(L) {
  if (L._be) return L._be;
  const D = L.D,
    n = D.n,
    v = D.spd,
    out = [];
  let last = 0,
    i = 0;
  while (i < n) {
    let pk = last;
    for (let j = last; j <= i; j++) if (v[j] > v[pk]) pk = j;
    if (v[pk] - v[i] >= 8) {
      let mn = i;
      while (mn + 1 < n && v[mn + 1] <= v[mn]) mn++;
      const a = Math.max(last, pk - 15);
      const on = (sig) => {
        const x = sig === "rpm" ? D.rpm : v,
          d = sig === "rpm" ? 500 : 2.5;
        let m = -1e9;
        for (let j = a; j <= mn; j++) {
          m = Math.max(m, x[j]);
          if (x[j] < m - d) return D.t[Math.max(a, j - 1)];
        }
        return D.t[pk];
      };
      out.push({ rpm: on("rpm"), spd: on("spd"), drop: v[pk] - v[mn], min: v[mn], top: v[pk] });
      last = mn;
      i = mn + 1;
    } else i++;
  }
  return (L._be = out);
}
function brakePts(L) {
  const m = S.bm || "rpm";
  return brakeEv(L).map((e) => e[m]);
}
const brakeT = (L) => {
  const E = brakeEv(L),
    k = E.findIndex((e) => e.drop >= 25);
  return k < 0 ? null : E[k][S.bm || "rpm"];
};
const brakeIdx = (L) =>
  Math.max(
    0,
    brakeEv(L).findIndex((e) => e.drop >= 25),
  );
function lapTimeAtCursor(L) {
  if (S.cur == null || !L) return 0;
  return S.ax === "t" ? Math.min(S.cur, L.time) : interp(L.x || L.D.d, L.D.t, S.cur);
}
function vPlay(V) {
  V.ownPP = performance.now() + 400;
  return V.v.play();
}
function vPause(V) {
  V.ownPP = performance.now() + 400;
  V.v.pause();
}
function setT(V, T) {
  const n = performance.now();
  V.ownUntil = n + 400;
  V.setAt = n;
  V._fw = null;
  V.v.currentTime = T;
}
function vSeek(V, t) {
  if (!vReady(V)) return;
  const { vt, k } = slotVT(V, t);
  V.tk = k;
  const T = Math.max(0, vt);
  if (Math.abs(V.v.currentTime - T) < 0.04) return;
  if (V.v.seeking) {
    V.pend = T;
    return;
  }
  setT(V, T);
}
let ALN = {};
function setVideo(V, f) {
  if (V.url) URL.revokeObjectURL(V.url);
  V.url = URL.createObjectURL(f);
  V.fkey = f.name + "|" + f.size;
  V.offs = { ...ALN[V.fkey] };
  V.noVid = null;
  V.pt0 = null;
  V.codec = null;
  sniffCodec(f).then((c) => {
    V.codec = c;
    vStatusAll();
  });
  if (isT(V) && V.offs[V.theo] == null) V.theo = null;
  renderSlots();
  vStatusAll();
  if (V.grp === TVS) renderTP();
}
function saveAlign(V) {
  if (!V.fkey || S.sample) return;
  ALN[V.fkey] = { ...V.offs };
  quiet(DB.set("aligns", ALN));
}
const initSlot = (V) => {
  V.v.addEventListener("seeked", () => {
    if (V.pend != null) {
      const T = V.pend;
      V.pend = null;
      setT(V, T);
    }
  });
  const inp = V.el.querySelector("input[type=file]");
  if (inp) {
    inp.addEventListener("change", (e) => {
      const f = e.target.files[0];
      if (f) {
        setVideo(V, f);
        if (V.grp !== TVS) {
          quiet(DB.del("video" + V.i));
          hideAsk(V.i);
        }
      }
      e.target.value = "";
    });
    if (window.showOpenFilePicker && !ENV.framed)
      inp.addEventListener("click", async (e) => {
        e.preventDefault();
        try {
          const [h] = await showOpenFilePicker({
            id: "kart-video",
            types: [
              {
                description: "影片",
                accept: { "video/*": [".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi", ".mts"] },
              },
            ],
          });
          setVideo(V, await h.getFile());
          if (V.grp !== TVS) {
            hideAsk(V.i);
            quiet(DB.set("video" + V.i, { handle: h, name: h.name }));
          }
        } catch (err) {
          if (err.name !== "AbortError") {
            V.st.textContent = "無法開啟影片：" + err.message;
            V.st.className = "st warn";
          }
        }
      });
  }
  V.v.addEventListener("error", () => {
    if (!V.v.getAttribute("src")) return;
    V.noVid = "err";
    vStatus(V);
  });
  V.v.addEventListener("loadedmetadata", () => {
    if (!V.v.videoWidth && !V.noVid) {
      V.noVid = "size";
      vStatus(V);
    }
  });
  V.v.addEventListener("timeupdate", () => {
    if (V.noVid || V.v.paused || !V.v.getVideoPlaybackQuality) return;
    const q = V.v.getVideoPlaybackQuality();
    if ((V.pt0 ??= V.v.currentTime) != null && V.v.currentTime - V.pt0 > 1.5 && q.totalVideoFrames === 0) {
      V.noVid = "frames";
      vStatus(V);
    }
  });
  V.v.addEventListener("emptied", () => {
    V.noVid = null;
    V.pt0 = null;
  });
  V.sel?.addEventListener("change", () => {
    const val = V.sel.value;
    V.tk = 0;
    if (val.startsWith("T:")) V.theo = val.slice(2);
    else {
      V.theo = null;
      V.lap = val;
      const L = lapById(val);
      if (V.grp === TVS) renderTPlaps();
      else if (L && !S.sel.includes(L.id)) {
        addSel(L);
        refresh();
      }
    }
    vStatusAll();
    if (vReady(V)) jumpStart();
    else if (!playing()) syncVideos();
  });
  V.ts.addEventListener("change", (e) => {
    const j = e.target.dataset.j;
    if (j == null || !isT(V)) return;
    tPick(sesById(V.theo))[j] = +e.target.value;
    vStatusAll();
    if (!playing()) vSeek(V, tFromCursor(V));
  });
  V.ts.addEventListener("click", (e) => {
    if (!e.target.closest("[data-tbest]") || !isT(V)) return;
    TP.pick[V.theo] = {};
    vStatusAll();
    if (!playing()) vSeek(V, tFromCursor(V));
  });
  V.v.volume = PVOL;
  V.el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || isT(V)) return;
    const L = vLap(V);
    if (!V.url) {
      V.st.textContent = "請先選擇影片";
      return;
    }
    const a = b.dataset.a;
    if (a === "clear") {
      if (L) {
        delete V.offs[L.s.id];
        saveAlign(V);
      }
      vPause(V);
      vStatusAll();
      return;
    }
    if (a === "brake" || a === "bprev" || a === "bnext") {
      if (!L) {
        V.st.textContent = "請先在上方選擇這支影片對應的圈";
        return;
      }
      const B = brakePts(L);
      if (!B.length) {
        V.st.textContent = "這一圈找不到明顯的煞車點，可改用另一種煞車點依據";
        V.st.className = "st warn";
        return;
      }
      if (V.bi == null || V.biLap !== L.id) {
        V.bi = brakeIdx(L);
        V.biLap = L.id;
      }
      const ev = (k) => brakeEv(L)[k],
        nm = (k) =>
          `第 ${L.n} 圈第 ${k + 1}/${B.length} 個煞車點（${ev(k).top.toFixed(0)}→${ev(k).min.toFixed(0)} km/h，圈內 ${B[k].toFixed(1)} 秒）`,
        at = (k) => (S.ax === "t" ? B[k] : interp(L.D.t, L.x || L.D.d, B[k]));
      if (a !== "brake") {
        V.bi = Math.max(0, Math.min(B.length - 1, V.bi + (a === "bnext" ? 1 : -1)));
        S.pin = true;
        S.cur = at(V.bi);
        S._sc = S.cur;
        alignLabel(V);
        if (vOff(V) != null) {
          setT(V, Math.max(0, vOff(V) + lapStart(L) + B[V.bi]));
          V.st.textContent = `影片已跳到${nm(V.bi)}。畫面若剛好在開始煞車，就不用再調；不對的話把影片拉到正確那一格，再按「${V.el.querySelector("[data-a=brake]").textContent}」。`;
        } else
          V.st.textContent = `游標已移到${nm(V.bi)}。把影片拉到這個煞車點開始煞車的那一格，再按「${V.el.querySelector("[data-a=brake]").textContent}」。`;
        V.st.className = "st warn";
        draw();
        return;
      }
      const t = B[V.bi];
      V.offs[L.s.id] = V.v.currentTime - lapStart(L) - t;
      saveAlign(V);
      S.pin = false;
      S.cur = at(V.bi);
      S._sc = S.cur;
      vStatusAll();
      V.st.textContent = `已對齊：影片此刻＝${nm(V.bi)}。同一節的其他圈已自動算好。`;
      V.st.className = "st ok";
      draw();
      return;
    }
    const d = +a;
    if (!isFinite(d)) return;
    setT(V, Math.max(0, V.v.currentTime + d));
    if (vOff(V) != null) {
      V.offs[L.s.id] += d;
      saveAlign(V);
    }
    vStatusAll();
  });
  V.v.addEventListener("play", () => {
    V.v.playbackRate = +$("#vrate").value;
    const user = performance.now() > (V.ownPP || 0);
    if (user) S.master = V;
    if (user && vReady(V)) {
      const t = slotT(V);
      for (const W of VS) {
        if (W === V || !vReady(W) || !W.v.paused) continue;
        const { vt, k } = slotVT(W, Math.max(0, Math.min(follow(W, V, t), slotLen(W))));
        W.tk = k;
        W.hold = false;
        setT(W, Math.max(0, vt));
        vPlay(W).catch(() => {});
      }
      setPB("⏸ 暫停");
    }
    loop();
  });
  V.v.addEventListener("pause", () => {
    V.v.playbackRate = +$("#vrate").value;
    if (performance.now() < (V.ownPP || 0)) {
      if (!playing()) setPB("▶ 同步播放");
      return;
    }
    for (const W of VS) if (W !== V && !W.v.paused) vPause(W);
    setPB("▶ 同步播放");
  });
  V.v.addEventListener("seeking", () => {
    if (performance.now() < (V.ownUntil || 0)) return;
    S.master = V;
    VS.forEach((W) => (W.toff = 0));
    if (!vReady(V) || S.pin) return;
    let t = slotT(V);
    if (!isT(V) && (t < -0.5 || t > slotLen(V) + 0.5)) return;
    t = Math.max(0, Math.min(slotLen(V), t));
    S.cur = curFromSlot(V, t);
    S._sc = S.cur;
    if (!playing())
      for (const W of VS) {
        if (W === V || !vReady(W)) continue;
        vSeek(W, Math.max(0, Math.min(follow(W, V, t), slotLen(W))));
      }
    draw();
  });
};
VS.forEach(initSlot);
TVS.forEach(initSlot);
