// 同步播放（數據比較：圈內時間；理論單圈：每段重新對齊）
const playing = () => VS.some((V) => V.v.getAttribute("src") && !V.v.paused && !V.v.ended);
const vmsg = (t) => {
  $("#vmsg").textContent = t;
  const m = $("#tvmsg");
  if (m) m.textContent = t;
};
function syncVideos() {
  if (playing()) return;
  for (const V of VS) if (vReady(V)) vSeek(V, tFromCursor(V));
}
function jumpStart() {
  VS.forEach((V) => {
    vPause(V);
    V.toff = 0;
  });
  S.cur = 0;
  syncVideos();
  draw();
}
// where slot V should be when master P is at slot time t: on the 理論單圈 page by track position, elsewhere by in-lap time
// 理論單圈 page: both videos start every sector together; inside a sector both play at normal speed,
// so the theo lap pulls ahead; when the left video enters the next sector the theo video is pulled back to that sector's start
function tvSecMap(V, P, t) {
  const [T0, T1] = TVS,
    L = vLap(T0),
    G = tSegsV(T1);
  if (!L || !G || !G.length) return null;
  const SL = [0];
  for (let j = 0; j < L.secs.length; j++) SL.push(SL[j] + (L.secs[j] || 0));
  if (V === T1) {
    let j = 0;
    while (j < G.length - 1 && t >= SL[j + 1]) j++;
    return { v: G[j].acc + (t - SL[j]), j };
  }
  let j = 0;
  while (j < G.length - 1 && t >= G[j + 1].acc) j++;
  return { v: SL[j] + (t - G[j].acc), j };
}
// the same schedule as video pieces, for export: sector j of the theo lap, then (if it finished early) the start of sector j+1 until the left video gets there
function tvSbsSegs() {
  const [T0, T1] = TVS,
    L = vLap(T0),
    G = tSegsV(T1);
  const out = [];
  G.forEach((g, j) => {
    const ls = L.secs[j] || 0,
      ts = g.b - g.a,
      last = j === G.length - 1;
    if (last || ls <= ts) out.push({ ...g, gi: j, b: last ? g.b : g.a + ls });
    else {
      out.push({ ...g, gi: j });
      const n = G[j + 1];
      out.push({ ...n, gi: j + 1, b: n.a + (ls - ts) });
    }
  });
  return out;
}
function follow(V, P, t) {
  if (V !== P && V.grp === TVS && P.grp === TVS && vReady(V) && vReady(P)) {
    const m = tvSecMap(V, P, t);
    if (m) return m.v;
  }
  return t - (P.toff || 0) + (V.toff || 0);
}
function restartAll(P) {
  for (const V of VS)
    if (vReady(V)) {
      V.toff = 0;
      V.pend = null;
      const { vt, k } = slotVT(V, 0);
      V.tk = k;
      setT(V, Math.max(0, vt));
      if (V !== P && V.hold) {
        V.hold = false;
        vPlay(V).catch(() => {});
      }
    }
}
// a slot reached the end of its lap: wait for the others still playing, restart only when all are done
function lapEnd(P) {
  const W = VS.find((V) => V !== P && vReady(V) && !V.v.paused && !V.v.ended && slotT(V) < slotLen(V) - 0.05);
  if (W) {
    vPause(P);
    P.hold = true;
    S.master = W;
    return true;
  }
  restartAll(P);
  return false;
}
let looping = false,
  lastFix = 0,
  lastDraw = 0;
function loop() {
  if (looping) return;
  looping = true;
  const step = () => {
    const ok = (V) => V && vReady(V) && !V.v.paused;
    const P = VS[0] === TVS[0] && ok(TVS[0]) ? TVS[0] : ok(S.master) ? S.master : VS.find(ok);
    if (!P) {
      looping = false;
      return;
    }
    const r = +$("#vrate").value;
    let t;
    if (isT(P)) {
      const G = tSegsV(P);
      t = slotT(P);
      const g = G[P.tk];
      if (!P.v.seeking && P.v.currentTime >= g.b - 0.02) {
        if (P.tk < G.length - 1) {
          P.tk++;
          setT(P, G[P.tk].a);
          t = G[P.tk].acc;
        } else {
          if (lapEnd(P)) {
            requestAnimationFrame(step);
            return;
          }
          t = 0;
        }
      }
    } else {
      t = slotT(P);
      if (t > slotLen(P) + 0.3 || P.v.ended) {
        if (lapEnd(P)) {
          requestAnimationFrame(step);
          return;
        }
        t = 0;
      }
    }
    S.cur = curFromSlot(P, Math.max(0, Math.min(slotLen(P), t)));
    const now = performance.now(),
      fix = now - lastFix > 500;
    if (fix) lastFix = now;
    for (const V of VS) {
      if (V === P || !vReady(V) || V.v.paused || V.v.seeking) continue;
      const len = slotLen(V),
        tv = follow(V, P, t);
      if (tv >= len) {
        if (isT(V) || V.v.currentTime >= slotVT(V, len).vt) {
          vPause(V);
          V.hold = true;
        }
        continue;
      }
      if (V.grp === TVS && isT(V)) {
        const m = tvSecMap(V, P, t);
        if (m && m.j !== V._jl) {
          V._jl = m.j;
          const { vt, k } = slotVT(V, Math.max(0, tv));
          V.tk = k;
          setT(V, vt);
          continue;
        }
      }
      const { vt, k } = slotVT(V, Math.max(0, tv));
      if (isT(V) && k !== V.tk) {
        V.tk = k;
        setT(V, vt);
        continue;
      }
      if (fix && V.v.readyState >= 3) {
        const dr = vt - V.v.currentTime;
        if (Math.abs(dr) > (V.grp === TVS ? 0.5 : 1.5) && now - (V.setAt || 0) > 2500) setT(V, vt);
        else {
          let want;
          if (V.grp === TVS) {
            want = r;
          } else {
            const ad = Math.abs(dr);
            want = ad < 0.06 ? r : r * (dr > 0 ? (ad > 0.25 ? 1.25 : 1.08) : ad > 0.25 ? 0.8 : 0.92);
          }
          if (Math.abs(V.v.playbackRate - want) > 0.01) V.v.playbackRate = want;
        }
      }
    }
    if (now - lastDraw > 50) {
      lastDraw = now;
      draw();
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
$("#vplay").addEventListener("click", () => {
  const has = VS.filter((V) => V.v.getAttribute("src"));
  if (!has.length) {
    vmsg("請先選擇影片");
    return;
  }
  if (playing()) {
    VS.forEach((V) => vPause(V));
    setPB("▶ 同步播放");
    vmsg("");
    return;
  }
  const r = +$("#vrate").value,
    A = has.filter(vReady);
  if (!A.length) {
    vmsg("影片還沒對齊，先一起從目前位置播放；對齊後才會和數據同步");
    has.forEach((V) => {
      V.v.playbackRate = r;
      vPlay(V).catch((err) => vmsg("播放失敗：" + err.message));
    });
    setPB("⏸ 暫停");
    return;
  }
  vmsg(A.length < has.length ? "有一支影片還沒對齊，它會從目前位置自己播放" : "");
  const here =
    VS[0] === TVS[0] &&
    A.length === VS.length &&
    A.every((V) => {
      const t = slotT(V);
      return isFinite(t) && t >= -0.05 && t <= slotLen(V) - 0.2;
    });
  if (here) {
    A.forEach((V) => {
      V.pend = null;
      V.hold = false;
    });
    TVS[1].toff = slotT(TVS[1]) - slotT(TVS[0]);
    TVS[0].toff = 0;
    S.master = TVS[0];
  }
  if (S.cur == null) S.cur = 0;
  S.pin = false;
  if (!here) {
    for (const V of A) {
      V.toff = 0;
      V.pend = null;
      V.hold = false;
      const { vt, k } = slotVT(V, tFromCursor(V));
      V.tk = k;
      setT(V, Math.max(0, vt));
    }
    const [T0, T1] = TVS;
    if (VS[0] === T0 && vReady(T0) && vReady(T1)) {
      S.master = T0;
      const { vt, k } = slotVT(T1, Math.max(0, Math.min(follow(T1, T0, tFromCursor(T0)), slotLen(T1))));
      T1.tk = k;
      setT(T1, Math.max(0, vt));
    }
  }
  has.forEach((V) => {
    V.v.playbackRate = r;
    vPlay(V).catch((err) => vmsg("播放失敗：" + err.message));
  });
  setPB("⏸ 暫停");
  loop();
});
$("#vstart").addEventListener("click", () => {
  VS.forEach((V) => vPause(V));
  S.cur = 0;
  syncVideos();
  draw();
});
$("#bmode").addEventListener("change", (e) => {
  S.bm = e.target.value;
  VS.forEach((V) => (V.bi = 0));
  S.ep++;
  renderAna();
  draw();
});
document.querySelector(".rates").addEventListener("click", (e) => {
  const b = e.target.closest("[data-r]");
  if (!b) return;
  $("#vrate").value = b.dataset.r;
  document.querySelectorAll(".rates:not(.trates) button").forEach((x) => x.classList.toggle("on", x === b));
  VS.forEach((V) => (V.v.playbackRate = +b.dataset.r));
});
function theoLaps(s) {
  return s.laps.filter((l) => l.timed && l.secs.length && l.secs.every((v) => v > 0));
}
