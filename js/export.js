// 匯出影片（錄製、碼率、並排）
// ---------- export video with overlay ----------
// saveBlob / saveFile 在 env.js
let lastClip = null;
function renderExp() {
  const m = $("#xslot").value,
    A = $("#xa"),
    B = $("#xb"),
    lab = [A, B].map((e) => e.closest("label"));
  const V = m === "sbs" ? null : VM[+m],
    L = V && vLap(V),
    range = !!L;
  lab.forEach((l) => (l.hidden = !range));
  $("#xlayl").hidden = m !== "sbs";
  $("#xnote").textContent =
    m === "sbs"
      ? "兩邊各錄目前選的那一圈（或理論圈），以圈內時間同步；右邊儀表的 DELTA 以左邊為基準；聲音取自左邊（音量 25%）"
      : "";
  if (!range) {
    A.innerHTML = B.innerHTML = "";
    return;
  }
  const laps = L.s.laps.filter((l) => typeof l.n === "number").sort((a, b) => a.n - b.n),
    cur = A.options.length ? +A.value : L.n,
    curB = +B.value || L.n;
  const opt = (v) =>
    laps
      .map(
        (l) =>
          `<option value="${l.n}"${l.n === v ? " selected" : ""}>第 ${l.n} 圈${l.timed ? " " + fmt(l.time) : ""}</option>`,
      )
      .join("");
  const a0 = laps.some((l) => l.n === cur) ? cur : L.n;
  A.innerHTML = opt(a0);
  B.innerHTML = opt(B.options.length === 0 || !laps.some((l) => l.n === curB) ? a0 : Math.max(curB, a0));
}
$("#xslot").addEventListener("change", () => {
  $("#xa").innerHTML = "";
  $("#xb").innerHTML = "";
  renderExp();
});
$("#xa").addEventListener("change", () => {
  if (+$("#xb").value < +$("#xa").value) $("#xb").value = $("#xa").value;
});
VS.forEach((V) =>
  V.sel.addEventListener("change", () =>
    setTimeout(() => {
      $("#xa").innerHTML = "";
      $("#xb").innerHTML = "";
      renderExp();
    }),
  ),
);
const XS = { busy: false, stop: false };
// tracks: [{url,segs:[{a,b}],ov:(videoTime,segIndex)=>{L,t,o},audio}] — one track fills the frame, two go side by side
async function exportClip({ tracks, filename, stEl, lay }) {
  const set = (h) => {
    stEl.innerHTML = h;
  };
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
    set("這個瀏覽器不支援錄製，請用 Chrome 或 Edge");
    return;
  }
  XS.busy = true;
  XS.stop = false;
  VS.forEach((o) => vPause(o));
  const mk = (url) => {
    const v = document.createElement("video");
    v.src = url;
    v.playsInline = true;
    v.preload = "auto";
    return v;
  };
  const ready = (v) =>
    new Promise((r, j) => {
      if (v.readyState >= 1) return r();
      v.onloadedmetadata = r;
      v.onerror = () => j(new Error("影片無法讀取"));
    });
  const seekTo = (v, t) =>
    new Promise((r) => {
      t = Math.max(0, t);
      if (Math.abs(v.currentTime - t) < 0.001 && v.readyState >= 2) return r();
      const to = setTimeout(r, 4000);
      v.addEventListener(
        "seeked",
        () => {
          clearTimeout(to);
          const w = () => (v.readyState >= 2 ? r() : setTimeout(w, 20));
          w();
        },
        { once: true },
      );
      v.currentTime = t;
    });
  // each track has two hidden players: one plays, the other waits at the start of the next jump
  const T = tracks.map((tr) => ({ ...tr, P: [mk(tr.url), mk(tr.url)] }));
  let ac = null,
    chunks = [],
    rec = null,
    mt = "",
    ext = "webm";
  try {
    await Promise.all(T.flatMap((t) => t.P.map(ready)));
    let W, H;
    if (T.length === 1) {
      const v = T[0].P[0],
        vw = v.videoWidth,
        vh = v.videoHeight,
        k = Math.min(1, 1920 / Math.max(vw, vh), 1080 / Math.min(vw, vh));
      W = Math.round((vw * k) / 2) * 2;
      H = Math.round((vh * k) / 2) * 2;
      T[0].box = [0, 0, W, H];
    } else if (lay === "tb") {
      const cw = 1080,
        ar = Math.max(...T.map((t) => t.P[0].videoHeight / t.P[0].videoWidth)),
        ch = Math.min(960, Math.round((cw * ar) / 2) * 2);
      W = cw;
      H = ch * T.length;
      T.forEach((t, i) => (t.box = [0, i * ch, cw, ch]));
    } else {
      const cw = 960,
        ar = Math.max(...T.map((t) => t.P[0].videoHeight / t.P[0].videoWidth));
      H = Math.min(1080, Math.round((cw * ar) / 2) * 2);
      W = cw * T.length;
      T.forEach((t, i) => (t.box = [i * cw, 0, cw, H]));
    }
    const cv = document.createElement("canvas");
    cv.width = W;
    cv.height = H;
    const x = cv.getContext("2d");
    x.fillStyle = "#000";
    x.fillRect(0, 0, W, H);
    const stream = cv.captureStream(30);
    try {
      ac = new AudioContext();
      const dst = ac.createMediaStreamDestination();
      const vol = ac.createGain();
      vol.gain.value = 0.25;
      vol.connect(dst);
      const mute = ac.createGain();
      mute.gain.value = 0;
      mute.connect(dst);
      T.forEach((t) => t.P.forEach((v) => ac.createMediaElementSource(v).connect(t.audio ? vol : mute)));
      dst.stream.getAudioTracks().forEach((a) => stream.addTrack(a));
    } catch (e) {}
    const types = [
      "video/mp4;codecs=avc1.640028,mp4a.40.2",
      "video/mp4;codecs=avc1,mp4a",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm",
    ];
    mt = types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
    ext = mt.includes("mp4") ? "mp4" : "webm";
    const dur = Math.max(...T.map((t) => t.segs.reduce((a, g) => a + Math.max(0, g.b - g.a), 0))) + 1,
      vbps = Math.round(Math.max(3e6, (99 * 8 * 1048576) / Math.max(60, dur) - 128e3));
    XS.vbps = vbps;
    rec = new MediaRecorder(stream, {
      mimeType: mt || undefined,
      videoBitsPerSecond: vbps,
      audioBitsPerSecond: 128e3,
    });
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    for (const t of T) {
      const runs = [];
      t.segs.forEach((g, i) => {
        const r = runs[runs.length - 1];
        if (r && Math.abs(g.a - t.segs[r.last].b) < 0.15) {
          r.last = i;
          r.b = g.b;
        } else runs.push({ first: i, last: i, a: g.a, b: g.b });
      });
      Object.assign(t, {
        runs,
        ri: 0,
        k2: runs[0].first,
        cur: t.P[0],
        spare: t.P[1],
        doneT: 0,
        fin: false,
        total: t.segs.reduce((a, g) => a + (g.b - g.a), 0),
      });
      await seekTo(t.cur, runs[0].a);
      if (runs[1]) seekTo(t.spare, runs[1].a);
    }
    const total = Math.max(...T.map((t) => t.total));
    const draw1 = (t) => {
      const [bx, by, bw, bh] = t.box,
        v = t.cur,
        k = Math.min(bw / v.videoWidth, bh / v.videoHeight),
        dw = v.videoWidth * k,
        dh = v.videoHeight * k,
        dx = bx + (bw - dw) / 2,
        dy = by + (bh - dh) / 2;
      x.drawImage(v, dx, dy, dw, dh);
      if (t.ov) {
        const q = t.ov(v.currentTime, t.k2);
        if (q && q.L) {
          x.save();
          x.beginPath();
          x.rect(dx, dy, dw, dh);
          x.clip();
          x.translate(dx, dy);
          gaugeDraw(x, dw, dh, q.L, q.t, { ...q.o, exp: true });
          x.restore();
        }
      }
    };
    const sep = () => {
      if (T.length > 1) {
        x.fillStyle = "#000";
        for (let i = 1; i < T.length; i++)
          lay === "tb"
            ? x.fillRect(0, (i * H) / T.length - 2, W, 4)
            : x.fillRect((i * W) / T.length - 2, 0, 4, H);
      }
    };
    T.forEach(draw1);
    sep();
    rec.start(1000);
    const t0 = performance.now();
    T.forEach((t) => t.cur.play().catch(() => {}));
    let lastUi = 0;
    await new Promise((res) => {
      const step = () => {
        if (XS.stop) {
          res();
          return;
        }
        const now = performance.now(),
          wall = (now - t0) / 1000;
        for (const t of T) {
          if (t.fin) continue;
          const R = t.runs[t.ri],
            c = t.cur.currentTime;
          while (t.k2 < R.last && c >= t.segs[t.k2].b) t.k2++;
          if (c >= R.b - 0.01 || t.cur.ended) {
            t.doneT += R.b - R.a;
            t.ri++;
            if (t.ri >= t.runs.length) {
              t.fin = true;
              t.cur.pause();
              draw1(t);
              continue;
            }
            const old = t.cur;
            t.cur = t.spare;
            t.spare = old;
            old.pause();
            t.k2 = t.runs[t.ri].first;
            t.cur.play().catch(() => {});
            if (t.runs[t.ri + 1]) seekTo(t.spare, t.runs[t.ri + 1].a);
          }
          if (T.length > 1) {
            const el = t.doneT + Math.max(0, t.cur.currentTime - t.runs[t.ri].a),
              d = wall - el,
              want = Math.abs(d) < 0.04 ? 1 : d > 0 ? 1.06 : 0.94;
            if (t.cur.playbackRate !== want) t.cur.playbackRate = want;
          }
          draw1(t);
        }
        sep();
        const el = Math.max(
            ...T.map((t) => (t.fin ? t.total : t.doneT + Math.max(0, t.cur.currentTime - t.runs[t.ri].a))),
          ),
          p = Math.min(1, el / total);
        if (now - lastUi > 250) {
          lastUi = now;
          set(
            `<progress value="${p.toFixed(3)}"></progress>錄製中 ${Math.round(p * 100)}%（${Math.round(el)} / ${Math.round(total)} 秒）<button id="xcancel" style="min-height:30px;padding:2px 10px;font-size:13px">取消</button>`,
          );
        }
        for (const t of T) {
          if (t.fin) continue;
          const c = t.cur.currentTime;
          if (c !== t.lc) {
            t.lc = c;
            t.lm = now;
          } else if (now - (t.lm || now) > 3000 && !t.kick) {
            t.kick = 1;
            t.cur.play().catch(() => {});
          } else if (now - (t.lm || now) > 8000) {
            XS.stop = true;
            set("匯出失敗：影片播放停住了，請重新整理後再試一次");
            res();
            return;
          }
          if (c !== t.lc2) {
            t.lc2 = c;
            t.kick = 0;
          }
        }
        if (T.every((t) => t.fin)) {
          res();
          return;
        }
        nxt(step);
      };
      const nxt = (f) => {
        let d = 0;
        const g = () => {
          if (!d) {
            d = 1;
            f();
          }
        };
        setTimeout(g, 40);
        if (!document.hidden) requestAnimationFrame(g);
      };
      step();
    });
    T.forEach((t) => t.P.forEach((v) => v.pause()));
    if (rec.state !== "inactive")
      await new Promise((r) => {
        rec.onstop = r;
        rec.stop();
      });
  } catch (e) {
    XS.stop = true;
    set("匯出失敗：" + esc((e && e.message) || e));
  } finally {
    XS.busy = false;
    try {
      ac && ac.close();
    } catch (e) {}
    T.forEach((t) =>
      t.P.forEach((v) => {
        v.removeAttribute("src");
        v.load();
      }),
    );
  }
  if (XS.stop) {
    if (!/匯出失敗/.test(stEl.textContent)) set("已取消");
    return;
  }
  const blob = new Blob(chunks, { type: mt || "video/webm" }),
    name = filename + "." + ext;
  if (DLP) {
    set(`完成（${(blob.size / 1048576).toFixed(1)} MB），請在跳出的視窗確認存檔…`);
    try {
      await saveFile(blob, name);
      set(`已存檔：${esc(name)}`);
    } catch (e) {
      set(e && e.code === "declined" ? "已取消存檔" : "存檔失敗：" + esc((e && e.message) || e));
    }
    return;
  }
  if (lastClip) URL.revokeObjectURL(lastClip);
  lastClip = saveBlob(blob, name);
  set(
    `完成（${(blob.size / 1048576).toFixed(1)} MB），已開始下載。沒有跳出下載的話請按 <a href="${lastClip}" download="${esc(name)}">下載影片</a>`,
  );
}
// build one export track from a slot: a lap range (normal) or the theoretical lap, with extra seconds before/after
function slotTrack(V, pd, a, b, govOn, pair, custom) {
  const pdl = (o, tnow, Lr, tin) =>
    !pair
      ? o
      : V.i === 0
        ? { ...o, delta: null, base: true }
        : ((d) => (d == null ? o : { ...o, delta: d, dlab: "vs 左" }))(pairDelta(tnow, Lr, tin));
  if (isT(V)) {
    const src = tSrc(V),
      s = sesById(V.theo);
    if (!src) return { err: `${sideName(V)}的理論圈還沒有可用的影片（先對齊這一節）` };
    const G0 = tSegsV(V),
      segs = (custom || G0.map((g, i) => ({ ...g, gi: i }))).map((g) => ({ ...g }));
    segs[0].a -= pd;
    segs[segs.length - 1].b += pd;
    return {
      url: src.url,
      segs,
      name: `${s.info.driver} 理論圈 ${fmt(theoTot(s))}`,
      ov: govOn
        ? (vt, k2) => {
            const g = segs[k2],
              tl = Math.max(0, Math.min(g.l.secs[g.j], vt - g.a0)),
              tin = g.pre + tl;
            return {
              L: g.l,
              t: tin,
              o: pdl(
                {
                  label: `理論圈 S${g.j + 1}・第 ${g.l.n} 圈`,
                  tshow: g.acc + tl,
                  rows: theoRows(G0, g.gi ?? k2, g.acc + tl),
                  delta: bestDelta(g.l, tin, g.acc + tl),
                },
                g.acc + tl,
                g.l,
                tin,
              ),
            };
          }
        : null,
    };
  }
  const L = vLap(V),
    o = vOff(V);
  if (!V.url || !L || o == null) return { err: `${sideName(V)}影片要先選好圈並對齊` };
  const s0 = L.s,
    la = s0.laps.find((l) => l.n === (a ?? L.n)),
    lb = s0.laps.find((l) => l.n === (b ?? L.n));
  return {
    url: V.url,
    segs: [{ a: o + lapStart(la) - pd, b: o + lapStart(lb) + lb.time + pd }],
    name: `${s0.info.driver} ${s0.info.time.replace(":", "")} L${la.n}${lb !== la ? "-L" + lb.n : ""}`,
    ov: govOn
      ? (vt) => {
          const [Lx, t] = lapAtSession(s0, vt - o);
          return Lx
            ? {
                L: Lx,
                t,
                o: pdl(
                  {
                    label: `${Lx.s.info.driver} 第 ${Lx.n} 圈`,
                    rows: secRows(Lx, t),
                    delta: Lx.timed ? bestDelta(Lx, t) : null,
                  },
                  t,
                  Lx,
                  t,
                ),
              }
            : null;
        }
      : null,
  };
}
document.addEventListener("click", async (e) => {
  if (e.target.id === "xcancel") {
    XS.stop = true;
    return;
  }
  const b = e.target.closest(".xgo");
  if (!b || XS.busy) return;
  const stEl = b.parentElement.querySelector(".xst");
  const govOn = $("#govon").checked,
    safe = (t) =>
      String(t)
        .replace(/[^\p{L}\p{N} ._-]/gu, "")
        .trim() || "kart",
    m = $("#xslot").value,
    pd = +$("#xpad").value;
  if (b.dataset.x === "theo") {
    const tm = $("#txslot").value,
      tp = +$("#tvpad").value;
    if (tm === "sbs") {
      const tr = TVS.map((V, i) => ({
        ...slotTrack(V, tp, null, null, govOn, true, i === 1 && vReady(TVS[0]) ? tvSbsSegs() : null),
        audio: i === 0,
      }));
      const bad = tr.find((t) => t.err);
      if (bad) {
        stEl.textContent = bad.err;
        return;
      }
      await exportClip({
        tracks: tr,
        filename: safe(`${tr[0].name} vs ${tr[1].name}`),
        stEl,
        lay: $("#txlay").value,
      });
      return;
    }
    const t = slotTrack(TVS[+tm], tp, null, null, govOn);
    if (t.err) {
      stEl.textContent =
        TVS[0].lap && vOff(TVS[0]) != null ? t.err : "先在左邊選擇這一節的影片並對齊 1 號彎煞車點";
      return;
    }
    await exportClip({ tracks: [{ ...t, audio: true }], filename: safe(t.name), stEl });
    return;
  }
  if (m === "sbs") {
    const tr = VS.map((V, i) => ({ ...slotTrack(V, pd, null, null, govOn, true), audio: i === 0 }));
    const bad = tr.find((t) => t.err);
    if (bad) {
      stEl.textContent = bad.err;
      return;
    }
    await exportClip({
      tracks: tr,
      filename: safe(`${tr[0].name} vs ${tr[1].name}`),
      stEl,
      lay: $("#xlay").value,
    });
    return;
  }
  const V = VM[+m];
  const t = slotTrack(V, pd, isT(V) ? null : +$("#xa").value, isT(V) ? null : +$("#xb").value, govOn);
  if (t.err) {
    stEl.textContent = t.err;
    return;
  }
  await exportClip({ tracks: [{ ...t, audio: true }], filename: safe(t.name), stEl });
});
