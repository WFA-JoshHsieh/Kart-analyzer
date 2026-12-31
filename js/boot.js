// 啟動：讀回上次資料、提示重新選影片、service worker
renderChips();
renderSide();

// ---------- offer last time's videos (needs a click: the browser only grants file access after one) ----------
const ASK = $("#vask");
function hideAsk(i) {
  ASK.querySelectorAll(i == null ? ".r" : `.r[data-i="${i}"]`).forEach((r) => r.remove());
  ASK.hidden = !ASK.querySelector(".r");
}
async function askVideos() {
  if (!window.showOpenFilePicker || ENV.framed) return;
  for (const V of VS) {
    const r = await DB.get("video" + V.i);
    if (!r || !r.handle || V.url) continue;
    const el = document.createElement("div");
    el.className = "r";
    el.dataset.i = V.i;
    el.innerHTML = `<span>要重新載入上次的影片嗎？${sideName(V)}：<b>${esc(r.name)}</b></span><button class="pl">重新載入</button><button>這次不用</button><span class="e"></span>`;
    const [yes, no] = el.querySelectorAll("button"),
      err = el.querySelector(".e");
    no.onclick = () => hideAsk(V.i);
    yes.onclick = async () => {
      try {
        if (
          (await r.handle.queryPermission({ mode: "read" })) !== "granted" &&
          (await r.handle.requestPermission({ mode: "read" })) !== "granted"
        ) {
          err.textContent = "沒有取得讀取權限，可以再按一次，或用「選擇影片」重選";
          return;
        }
        setVideo(V, await r.handle.getFile());
        hideAsk(V.i);
      } catch (e) {
        if (e.name === "NotFoundError") {
          err.textContent = "找不到這個檔案（可能已移動或刪除），請用「選擇影片」重選";
          yes.remove();
          quiet(DB.del("video" + V.i));
        } else err.textContent = "無法載入：" + e.message;
      }
    };
    ASK.append(el);
    ASK.hidden = false;
  }
}

// ---------- start: saved data, else samples.json if the site has one, else an empty page ----------
const boot = (async () => {
  let msg = "",
    rows = [];
  try {
    rows = (await DB.all()).sort((a, b) => a.addedAt - b.addedAt);
    ALN = (await DB.get("aligns")) || {};
    const bad = [];
    for (const r of rows)
      try {
        await loadBuf(r.buf, r.name);
      } catch (e) {
        bad.push(r.name);
        console.error(e);
      }
    if (S.ses.length) {
      const st = (await DB.get("state")) || {},
        has = (id) => typeof id === "string" && !!lapById(id);
      if (Array.isArray(st.sel)) S.sel = [...new Set(st.sel.filter(has))].slice(0, 6);
      if (isObj(st.col))
        for (const id of S.sel) if (Number.isInteger(st.col[id]) && st.col[id] >= 0) S.col[id] = st.col[id];
      if (isObj(st.pick)) for (const k in st.pick) if (isObj(st.pick[k])) TP.pick[k] = st.pick[k];
      S.ref = S.sel.includes(st.ref) ? st.ref : S.sel[0] || null;
      if (!S.ref)
        addSel(
          S.ses.map((s) => s.best).reduce((a, b) => (b.time < a.time ? b : a)),
          true,
        );
      if (Array.isArray(st.slots))
        VS.forEach((V, i) => {
          const q = st.slots[i];
          if (!q) return;
          V.autoFor = S.ses.map((s) => s.id).join();
          if (has(q.lap)) V.lap = q.lap;
          const T = sesById(q.theo);
          if (T && theoLaps(T).length) V.theo = T.id;
        });
      msg = `已載入上次的 ${S.ses.length} 節數據`;
    }
    if (bad.length) msg += (msg ? "；" : "") + "無法讀取已保存的 " + bad.join("、");
  } catch (e) {
    console.warn("storage", e);
    msg = "這個瀏覽器無法保存數據（可能是無痕模式），關閉後要重新匯入";
  }
  if (!rows.length)
    try {
      const r = await fetch("samples.json");
      if (!r.ok) throw 0;
      for (const f of await r.json()) await loadBuf(unb64(f.b64), f.name);
      S.sample = S.ses.length > 0;
      S.ses
        .map((s) => s.best)
        .sort((a, b) => a.time - b.time)
        .forEach((L, i) => addSel(L, i === 0));
      if (S.sample) msg = "目前顯示範例資料";
    } catch (e) {
      S.ses = [];
      S.sel = [];
      S.ref = null;
    }
  if (!S.ses.length)
    msg = (msg ? msg + "。" : "") + "還沒有數據：按「開啟 .alf2 檔」或把檔案拖進來，就能開始分析";
  try {
    msg = sessionStorage.getItem("kart.msg") || msg;
    sessionStorage.removeItem("kart.msg");
  } catch (e) {}
  booted = true;
  S.cur = null;
  refresh();
  status(msg);
  quiet(askVideos());
})();
// 離線用的 service worker 只在 GitHub 網頁版註冊
if ("serviceWorker" in navigator && location.protocol.startsWith("http") && !ENV.framed)
  navigator.serviceWorker.register("sw.js").catch((e) => console.warn("service worker", e));
