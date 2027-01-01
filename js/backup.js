// 備份匯出與匯入
// ---------- backup ----------
const b64 = (buf) =>
  new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result.slice(r.result.indexOf(",") + 1));
    r.onerror = () => no(r.error);
    r.readAsDataURL(new Blob([buf]));
  });
const unb64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)).buffer;
$("#bkout").addEventListener("click", async () => {
  try {
    const rows = await DB.all();
    if (!rows.length) {
      status("還沒有可備份的數據，請先匯入 .alf2 檔");
      return;
    }
    const sessions = [];
    for (const { buf, ...r } of rows) sessions.push({ ...r, b64: await b64(buf) });
    const d = new Date(),
      p = (n) => String(n).padStart(2, "0"),
      name = `kart-backup-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
    const u = await saveFile(
      new Blob(
        [
          JSON.stringify({
            app: "kart-analyzer",
            version: 1,
            exportedAt: d.toISOString(),
            sessions,
            state: (await DB.get("state")) || null,
            aligns: (await DB.get("aligns")) || {},
            layout: LY,
          }),
        ],
        { type: "application/json" },
      ),
      name,
    );
    if (u) setTimeout(() => URL.revokeObjectURL(u), 60000);
    status(`已匯出備份：${name}（${sessions.length} 節數據；影片檔不包含在內）`);
  } catch (e) {
    status("匯出備份失敗：" + ((e && e.message) || e));
  }
});
const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
// a backup is outside input: keep only values the page can use, so a bad file can't break later starts
function cleanLayout(l) {
  if (!isObj(l)) return null;
  const o = {},
    ids = DEF.map((d) => d[0]),
    keys = CH.map((c) => c.k);
  for (const [k, ok] of [
    ["order", ids],
    ["sideOrder", ids],
    ["chOrder", keys],
    ["chOn", keys],
  ])
    if (Array.isArray(l[k])) o[k] = l[k].filter((v) => ok.includes(v));
  for (const k of ["ses", "min"]) if (isObj(l[k])) o[k] = l[k];
  for (const [k, ok] of [
    ["w", (v) => [2, 3, 4, 6].includes(+v)],
    ["h", (v) => v >= 140 && v < 5000],
  ])
    if (isObj(l[k]))
      o[k] = Object.fromEntries(Object.entries(l[k]).filter(([id, v]) => ids.includes(id) && ok(v)));
  if (isObj(l.o3))
    o.o3 = Object.fromEntries(
      ["side", "viz", "right"].map((k) => [
        k,
        Array.isArray(l.o3[k]) ? l.o3[k].filter((v) => ids.includes(v)) : [],
      ]),
    );
  if (l.cols === 2 || l.cols === 3) o.cols = l.cols;
  for (const k of ["onlySel", "gfix", "vt"]) if (typeof l[k] === "boolean") o[k] = l[k];
  if (["0.8", "1", "1.3"].includes(l.govsz)) o.govsz = l.govsz;
  return o;
}
function cleanAligns(a) {
  const o = {};
  if (isObj(a))
    for (const [k, v] of Object.entries(a))
      if (isObj(v)) o[k] = Object.fromEntries(Object.entries(v).filter((e) => Number.isFinite(e[1])));
  return o;
}
async function importBackup(f) {
  await boot;
  try {
    status("讀取備份 " + f.name + "…");
    let j;
    try {
      j = JSON.parse(await f.text());
    } catch (e) {
      throw new Error("不是有效的 JSON 檔");
    }
    if (!isObj(j) || j.app !== "kart-analyzer" || !Array.isArray(j.sessions))
      throw new Error("這不是本程式匯出的備份檔");
    if (j.version !== 1) throw new Error("備份檔版本較新，請先更新網頁");
    // check every file before anything is written
    const have = new Map((await DB.all()).map((r) => [r.id, r])),
      put = [];
    let added = 0;
    for (const r of j.sessions) {
      const name = String(r.name || "未命名"),
        buf = unb64(r.b64),
        s = await parseBuf(buf, name),
        old = have.get(s.id),
        setup = isObj(r.setup) ? r.setup : null;
      if (!old) added++;
      if (!old || setup)
        put.push({
          id: s.id,
          name,
          addedAt: +r.addedAt || Date.now(),
          buf,
          setup: setup || (old && old.setup) || null,
        });
    }
    if (
      !(await askOk(
        `備份裡有 ${j.sessions.length} 節數據，其中 ${added} 節是新的。\n新的數據會加進來，現有數據不會刪除；版面與選圈會換成備份的設定。要匯入嗎？`,
      ))
    ) {
      status("已取消匯入備份");
      return;
    }
    await DB.addSes(put);
    await DB.set("aligns", { ...ALN, ...cleanAligns(j.aligns) });
    if (isObj(j.state)) await DB.set("state", j.state);
    const l = cleanLayout(j.layout);
    if (l) {
      LY = l;
      saveLY();
    }
    try {
      sessionStorage.setItem("kart.msg", `已匯入備份：新增 ${added} 節數據`);
    } catch (e) {}
    location.reload();
  } catch (e) {
    status("匯入備份失敗：" + ((e && e.message) || e));
  }
}
$("#bkin").addEventListener("change", (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (f) importBackup(f);
});
