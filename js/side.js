// 節次（圈速表）、通道按鈕、分段按鈕
function renderSide() {
  const el = $("#sesbox");
  if (!S.ses.length) {
    el.innerHTML = '<div class="empty">尚未載入檔案。按上方「開啟 .alf2 檔」或直接把檔案拖進頁面。</div>';
    return;
  }
  {
    const os = $("#onlysel"),
      sc = $("#sescol");
    os.checked = !!LY.onlySel;
    sc.textContent = S.ses.every((s) => LY.ses && LY.ses[s.label]) ? "全部展開" : "全部收合";
  }
  el.innerHTML =
    (S.sample
      ? '<p class="note" style="margin:0 0 10px">目前顯示的是範例資料。開啟你自己的檔案會取代它。</p>'
      : "") +
    S.ses
      .map((s) => {
        const i = s.info,
          th = s.laps.find((l) => l.theo),
          m = i.meteo;
        const vb = s.laps.find((l) => l.vb)?.vb;
        const rows = s.laps
          .filter((L) => !LY.onlySel || S.sel.includes(L.id))
          .map((L) => {
            const on = S.sel.includes(L.id),
              c = on ? col(L) : "transparent",
              gap = L.timed && L !== s.best ? "+" + (L.time - s.best.time).toFixed(2) : "";
            const sc = Array.from({ length: s.nsec }, (_, j) => {
              const v = L.secs[j];
              return `<td${v && v === s.bsec[j] ? ' class="pb"' : ""}>${v ? v.toFixed(2) : ""}</td>`;
            }).join("");
            return `<tr class="lp${L === s.best ? " best" : ""}${!L.timed && !L.theo ? " untimed" : ""}" data-id="${L.id}"><td><span class="sw" style="background:${c};border-color:${on ? c : ""}"></span>${L.theo ? "理論" : esc(L.n)}<button class="rf${S.ref === L.id ? " on" : ""}" data-ref="${L.id}" title="設為基準圈" aria-label="設為基準圈">★</button></td><td class="lt">${fmt(L.time)}${L.timed || L.theo ? "" : "*"}</td><td>${gap}</td>${sc}<td>${L.st.mx.toFixed(1)}</td><td>${L.st.mn.toFixed(1)}</td><td>${L.st.rp | 0}</td><td>${L.st.tt.toFixed(1)}</td></tr>`;
          })
          .join("");
        const mn = LY.ses && LY.ses[s.label];
        return `<div class="card ses${mn ? " min" : ""}"><h2><span><button class="col" data-col="${esc(s.label)}" aria-label="收合或展開">${mn ? "▸" : "▾"}</button>${esc(i.driver || "未命名")}</span><button data-rm="${s.id}">移除</button></h2>
  <div class="meta">${esc(i.track)} · ${esc(i.date)} ${esc(i.time)} · SN ${esc(i.sn)}${i.sw ? " · " + esc(i.sw) : ""}</div>
  <div class="kp"><div>最快圈<b>${fmt(s.best.time)}</b></div>${th ? `<div>理論最佳<b>${fmt(th.time)}</b></div>` : ""}<div>圈數<b>${s.laps.filter((l) => l.timed).length}</b></div>${vb ? `<div>電池<b>${(vb / 1000).toFixed(2)} V</b></div>` : ""}${m && m.Temperature ? `<div>氣溫 / 濕度<b>${esc(m.Temperature)} / ${esc(m.Humidity || "")}</b></div>` : ""}</div>
  <div class="scroll"><table><thead><tr><th>圈</th><th>圈速</th><th>差距</th>${Array.from({ length: s.nsec }, (_, j) => `<th>S${j + 1}</th>`).join("")}<th>極速</th><th>最低速</th><th>最高轉</th><th>T1 最高</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
      })
      .join("") +
    '<p class="note">點一列加入或移除比較（最多 6 圈），★ 設為基準圈。紫色為該節最快分段，* 為未計時的出入站圈。</p>';
}

const chOrd = () => {
  const o = (LY.chOrder || []).filter((k) => CH.some((c) => c.k === k));
  return [...o, ...CH.map((c) => c.k).filter((k) => !o.includes(k))];
};
function renderChips() {
  $("#chips").innerHTML =
    `<span class="axt">X 軸<button data-ax="d" class="${S.ax === "d" ? "on" : ""}">距離</button><button data-ax="t" class="${S.ax === "t" ? "on" : ""}">時間</button></span>` +
    `<div class="chg">` +
    chOrd()
      .map((k) => CH.find((c) => c.k === k))
      .map(
        (c) =>
          `<button data-ch="${c.k}" class="chc${S.on.includes(c.k) ? " on" : ""}" title="點一下顯示或隱藏這張圖"><span class="cn">${c.n}</span><span class="cv" id="cv-${c.k}"></span></button>`,
      )
      .join("") +
    `</div>`;
  $("#charts").innerHTML = chOrd()
    .filter((k) => S.on.includes(k))
    .map((k) => CH.find((c) => c.k === k))
    .map(
      (c) =>
        `<div class="card ch" data-k="${c.k}"><div class="chh"><button class="chd" aria-label="拖曳以調整順序" title="拖曳以調整順序">⠿</button><b>${c.n}</b><span class="u">${c.u}</span><span id="rv-${c.k}"></span></div><canvas data-k="${c.k}"${LY.chH && LY.chH[c.k] ? ` style="height:${LY.chH[c.k]}px"` : ""}></canvas><div class="chz" data-chz="${c.k}" title="拖曳調整這張圖的高度（雙擊還原）"></div></div>`,
    )
    .join("");
  document.querySelectorAll("#charts canvas").forEach(bindChart);
  ro2.disconnect();
  document.querySelectorAll("#charts canvas,#map,#gg").forEach((c) => ro2.observe(c));
}
function renderSec() {
  const n = (S.secX || []).length - 1;
  $("#secbar").innerHTML = Array.from(
    { length: Math.max(0, n) },
    (_, j) => `<button data-sec="${j}">S${j + 1}</button>`,
  ).join("");
}
