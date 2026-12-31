// 理論單圈頁：節次、區段比較、影片跳轉
// ---------- 理論單圈 page ----------
function tpSes() {
  let s = sesById(S.anaSid);
  if (!s || !theoLaps(s).length) s = S.ses.find((o) => theoLaps(o).length) || s || S.ses[0];
  if (s) S.anaSid = s.id;
  return s;
}
function renderTPlaps() {
  const el = $("#tplaps"),
    s = tpSes(),
    T0 = TVS[0];
  if (!s) {
    el.innerHTML = "";
    return;
  }
  const th = s.laps.find((l) => l.theo);
  const rows = s.laps
    .filter((L) => typeof L.n === "number")
    .map((L) => {
      const gap = L.timed && L !== s.best ? "+" + (L.time - s.best.time).toFixed(2) : "";
      const sc = Array.from({ length: s.nsec }, (_, j) => {
        const v = L.secs[j];
        return `<td${v && v === s.bsec[j] ? ' class="pb"' : ""}>${v ? v.toFixed(2) : ""}</td>`;
      }).join("");
      return `<tr class="lp${L === s.best ? " best" : ""}${!L.timed ? " untimed" : ""}${T0.lap === L.id ? " cur" : ""}" data-tl="${L.id}" title="左邊影片用這一圈"><td>${esc(L.n)}</td><td class="lt">${fmt(L.time)}${L.timed ? "" : "*"}</td><td>${gap}</td>${sc}</tr>`;
    })
    .join("");
  setTimeout(renderTfnd);
  el.innerHTML = `<div class="scroll" style="display:block"><table><thead><tr><th>圈</th><th>圈速</th><th>差距</th>${Array.from({ length: s.nsec }, (_, j) => `<th>S${j + 1}</th>`).join("")}</tr></thead><tbody>${rows}${th ? `<tr class="th"><td>理論</td><td>${fmt(th.time)}</td><td></td>${Array.from({ length: s.nsec }, (_, j) => `<td>${(s.bsec[j] || 0).toFixed(2)}</td>`).join("")}</tr>` : ""}</tbody></table></div><p class="note">紫色為該節最快分段。點一列換左邊影片對應的圈（底線為目前這圈）。</p>`;
}
function renderTP() {
  if (typeof TVS === "undefined" || !TVS.length) return;
  const s = tpSes(),
    [T0, T1] = TVS;
  $("#tpses").innerHTML =
    S.ses
      .map(
        (o) =>
          `<button data-tps="${o.id}" class="${s && o.id === s.id ? "on" : ""}"${theoLaps(o).length ? "" : " disabled"}>${esc(o.info.driver || "未命名")}<small>${esc(o.info.date)} ${esc(o.info.time)} · 最快 ${fmt(o.best.time)}${(o.laps.find((l) => l.theo) || {}).time ? " · 理論 " + fmt(o.laps.find((l) => l.theo).time) : ""}</small></button>`,
      )
      .join("") || '<div class="empty">尚未載入檔案。</div>';
  if (!s) {
    renderTPlaps();
    return;
  }
  if (!lapById(T0.lap) || lapById(T0.lap).s !== s) T0.lap = s.best.id;
  T1.theo = theoLaps(s).length ? s.id : null;
  T1.lap = null;
  T0.sel.innerHTML = s.laps
    .filter((l) => typeof l.n === "number")
    .map(
      (l) =>
        `<option value="${l.id}"${l.id === T0.lap ? " selected" : ""}>第 ${l.n} 圈 ${l.timed ? fmt(l.time) : "（未計時）"}${l === s.best ? " 最快" : ""}</option>`,
    )
    .join("");
  renderTPlaps();
  vStatus(T0);
  if (T1.theo) vStatus(T1);
  else {
    T1.st.textContent = "這一節沒有完整的分段資料";
    T1.st.className = "st warn";
  }
}
$("#tpses").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tps]");
  if (!b) return;
  S.anaSid = b.dataset.tps;
  TVS.forEach((V) => {
    V.ownPP = performance.now() + 400;
    V.v.pause();
  });
  renderAna();
  renderTP();
});
$("#tplaps").addEventListener("click", (e) => {
  const r = e.target.closest("[data-tl]");
  if (!r) return;
  const T0 = TVS[0];
  T0.lap = r.dataset.tl;
  T0.sel.value = T0.lap;
  T0.tk = 0;
  renderTPlaps();
  vStatusAll();
  if (vReady(T0)) jumpStart();
});
$("#tvplay").addEventListener("click", () => $("#vplay").click());
$("#tvstart").addEventListener("click", () => $("#vstart").click());
$(".trates").addEventListener("click", (e) => {
  const b = e.target.closest("[data-r]");
  if (!b) return;
  const m = document.querySelector(`.rates:not(.trates) [data-r="${b.dataset.r}"]`);
  if (m) m.click();
  document.querySelectorAll(".trates button").forEach((x) => x.classList.toggle("on", x === b));
});
$("#txslot").addEventListener("change", (e) => {
  $("#txlayl").hidden = e.target.value !== "sbs";
});
// ---- corner-by-corner: the left video's lap vs the theoretical lap (each sector's chosen lap) ----
function tfFind() {
  const s = tpSes(),
    T0 = TVS[0];
  if (!s || !s.nsec || !theoLaps(s).length) return null;
  const F = vLap(T0) && vLap(T0).s === s ? vLap(T0) : s.best,
    P = tPick(s),
    laps = theoLaps(s),
    out = [],
    G = theoSegs(s, 0);
  const ax = (R, L) => (L._axb = L._axb || {})[R.id] || (L._axb[R.id] = alignTo(R, L));
  for (let j = 0; j < s.nsec; j++) {
    const B = laps.find((l) => l.n === P[j]) || F,
      k = { n: j + 1 },
      tL = F.secs.slice(0, j).reduce((a, v) => a + v, 0),
      tT = G[j] ? G[j].acc : tL;
    if (B === F) {
      out.push({ k, j, B, same: true, tL, tT });
      continue;
    }
    const x = ax(B, F),
      dl = new Float64Array(F.D.n);
    for (let i = 0; i < F.D.n; i++) dl[i] = F.D.t[i] - interp(B.D.d, B.D.t, x[i]);
    const w = secWin(B)[j];
    if (!w) continue;
    const Fv = { D: F.D, x, delta: dl },
      st = secStats(B, Fv, w);
    st.loss = (F.secs[j] || 0) - (B.secs[j] || 0);
    // corners of the left lap whose apex is in this sector, each matched to the same corner of lap B and kept inside the sector
    const CB = corners(B),
      cs = [];
    for (const c of corners(F)) {
      const xa = interp(F.D.t, x, F.D.t[c.ia]);
      if (xa < w.d0 || xa >= w.d1 || !CB.length) continue;
      const kb = CB.reduce((a, o) => (Math.abs(o.da - xa) < Math.abs(a.da - xa) ? o : a), CB[0]);
      const kc = { ...kb, d0: Math.max(kb.d0, w.d0), d1: Math.min(kb.d1, w.d1) };
      if (kc.d1 - kc.d0 < 5) continue;
      const cst = cornerStats(B, Fv, kc);
      cs.push({ n: c.n, st: cst, tx: cornerText(cst) });
    }
    out.push({ k, j, B, st, tx: secText(st), tL, tT, cs });
  }
  return { F, s, R: out };
}
function renderTfnd() {
  const el = $("#tfnd");
  if (!el || $("#tpage").hidden) return;
  const Q = tfFind();
  if (!Q) {
    el.innerHTML = '<div class="empty">這一節沒有完整的分段資料。</div>';
    $("#tfsub").textContent = "";
    return;
  }
  const { F, R } = Q,
    sg = (v) => (v > 0 ? "+" : v < 0 ? "−" : "±") + Math.abs(v).toFixed(3) + " s",
    fv = (v) => (isFinite(v) ? v.toFixed(1) : "–"),
    tot = R.filter((o) => !o.same).reduce((a, o) => a + o.st.loss, 0);
  $("#tfsub").textContent = `左邊第 ${F.n} 圈 ${fmt(F.time)} vs 理論圈 · 合計 ${sg(tot)}`;
  el.innerHTML = R.map((o) =>
    o.same
      ? `<button class="fc" data-tft="${o.tL.toFixed(3)}" data-tft2="${o.tT.toFixed(3)}" data-tfn="${o.k.n}"><i class="dot c-ok" style="background:currentColor"></i><b>S${o.k.n}</b><span class="c-ok" style="font-weight:600">理論圈這段就是用這一圈</span><span class="fl c-ok">±0.000 s ▸</span></button>`
      : `<button class="fc" data-tft="${o.tL.toFixed(3)}" data-tft2="${o.tT.toFixed(3)}" data-tfn="${o.k.n}"><i class="dot c-${o.tx.cls}" style="background:currentColor"></i><b>S${o.k.n}</b><span class="c-${o.tx.cls}" style="font-weight:600">${esc(o.tx.main)}</span><span class="fl c-${o.tx.cls}">${sg(o.st.loss)} ▸</span><small>對比理論圈用的第 ${o.B.n} 圈 · 段內最低速 ${fv(o.st.vc)} / ${fv(o.st.vr)} km/h · 段末 ${fv(o.st.ec)} / ${fv(o.st.er)}${o.st.db != null ? ` · 煞車點${Math.abs(o.st.db) < 1 ? "相同" : (o.st.db < 0 ? "早 " : "晚 ") + Math.abs(o.st.db).toFixed(0) + " m"}` : ""}${o.tx.rest.length ? " · " + o.tx.rest.join("、") : ""}${o.cs && o.cs.length ? `<span class="tcs">${o.cs.map((c) => `<span><b>T${c.n}</b><i class="c-${c.tx.cls}" style="font-style:normal;font-weight:600">${sg(c.st.loss)}</i> ${esc(c.tx.main)}${c.st.db != null && Math.abs(c.st.db) >= 1 ? ` · 煞車點${c.st.db < 0 ? "早 " : "晚 "}${Math.abs(c.st.db).toFixed(0)} m` : ""} · 最低速 ${fv(c.st.vc)} / ${fv(c.st.vr)}</span>`).join("")}</span>` : ""}</small></button>`,
  ).join("");
}
// jump both theo-page videos to the same in-lap time
function tvJump(t, msg, t2) {
  const [T0, T1] = TVS;
  if (!vReady(T0)) {
    $("#tvmsg").textContent = "先在左邊選擇這一節的影片並對齊 1 號彎煞車點";
    return false;
  }
  t = Math.max(0, t);
  t2 = Math.max(0, t2 ?? t);
  S.master = T0;
  T0.toff = 0;
  T1.toff = t2 - t;
  for (const [V, x] of [
    [T0, t],
    [T1, t2],
  ])
    if (vReady(V)) {
      V.pend = null;
      V.hold = false;
      const { vt, k } = slotVT(V, Math.min(x, slotLen(V)));
      V.tk = k;
      setT(V, Math.max(0, vt));
    }
  S.cur = curFromSlot(T0, Math.min(t, slotLen(T0)));
  S._sc = S.cur;
  draw();
  $("#tvmsg").textContent = msg || "";
  return true;
}
$("#tfnd").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tft]");
  if (!b) return;
  if (tvJump(+b.dataset.tft, `S${b.dataset.tfn} 起點`, +b.dataset.tft2)) {
    document.querySelectorAll("#tfnd .fc").forEach((x) => x.classList.toggle("on", x === b));
  }
});
TVS[1].ts.addEventListener("change", () => setTimeout(renderTfnd));
TVS[1].ts.addEventListener("click", (e) => {
  if (e.target.closest("[data-tbest]")) setTimeout(renderTfnd);
});
