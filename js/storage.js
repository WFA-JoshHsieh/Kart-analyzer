// 本機儲存（IndexedDB）與載入檔案
// ---------- local storage (IndexedDB) ----------
// sessions: {id,name,addedAt,buf,setup} — buf is the original .alf2 file; setup is reserved for kart settings (no UI yet) and is kept by backups
// kv: 'state' (selection), 'aligns' (video name|size -> {session id: offset}), 'video0'/'video1' (file handles)
const DB = {
  p: null,
  open() {
    return (
      this.p ||
      (this.p = new Promise((ok, no) => {
        const r = indexedDB.open("kart-analyzer", 1);
        r.onupgradeneeded = () => {
          r.result.createObjectStore("sessions", { keyPath: "id" });
          r.result.createObjectStore("kv");
        };
        r.onsuccess = () => {
          r.result.onversionchange = () => r.result.close();
          ok(r.result);
        };
        r.onerror = () => no(r.error);
      }))
    );
  },
  async tx(st, mode, fn) {
    const db = await this.open();
    return new Promise((ok, no) => {
      const t = db.transaction(st, mode),
        q = fn(t);
      t.oncomplete = () => ok(q && q.result);
      t.onabort = t.onerror = () => no(t.error || new Error("儲存失敗"));
    });
  },
  all() {
    return this.tx("sessions", "readonly", (t) => t.objectStore("sessions").getAll());
  },
  addSes(list) {
    return this.tx("sessions", "readwrite", (t) => {
      list.forEach((r) => t.objectStore("sessions").put(r));
    });
  },
  delSes(id) {
    return this.tx("sessions", "readwrite", (t) => {
      t.objectStore("sessions").delete(id);
    });
  },
  get(k) {
    return this.tx("kv", "readonly", (t) => t.objectStore("kv").get(k));
  },
  set(k, v) {
    return this.tx("kv", "readwrite", (t) => {
      t.objectStore("kv").put(v, k);
    });
  },
  del(k) {
    return this.tx("kv", "readwrite", (t) => {
      t.objectStore("kv").delete(k);
    });
  },
  clear() {
    return this.tx(["sessions", "kv"], "readwrite", (t) => {
      t.objectStore("sessions").clear();
      t.objectStore("kv").clear();
    });
  },
};
const quiet = (p) => p.catch((e) => console.warn("storage", e));
// id from the file's content, so the same file is never stored twice and saved selections and alignments stay valid
function fileId(buf) {
  let a = 0xdeadbeef,
    b = 0x41c6ce57;
  for (const c of new Uint8Array(buf)) {
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return "s" + (a >>> 0).toString(36) + (b >>> 0).toString(36) + buf.byteLength.toString(36);
}
async function parseBuf(buf, name) {
  const s = parseSession(await unzip(buf), name, fileId(buf));
  if (!s.laps.length) throw new Error(name + " 裡沒有圈數資料");
  return s;
}
async function loadBuf(buf, name) {
  const s = await parseBuf(buf, name),
    old = sesById(s.id);
  if (old) return old;
  S.ses.push(s);
  return s;
}
function dropSample() {
  if (S.sample) {
    S.ses = [];
    S.sel = [];
    S.col = {};
    S.ref = null;
    S.sample = false;
  }
}
let booted = false;
function saveState() {
  if (!booted || S.sample) return;
  quiet(
    DB.set("state", {
      sel: S.sel,
      ref: S.ref,
      col: S.col,
      pick: TP.pick,
      slots: VM.map((V) => ({ lap: V.lap, theo: V.theo })),
    }),
  );
}
async function loadFiles(list) {
  const bk = list.find((f) => /\.json$/i.test(f.name));
  if (bk) {
    importBackup(bk);
    return;
  }
  await boot;
  const ok = [],
    bad = [],
    rec = [];
  for (const f of list) {
    try {
      status("讀取 " + f.name + "…");
      const buf = await f.arrayBuffer(),
        s = await parseBuf(buf, f.name);
      dropSample();
      const old = sesById(s.id);
      if (!old) {
        S.ses.push(s);
        rec.push({ id: s.id, name: f.name, addedAt: Date.now() + rec.length, buf, setup: null });
      }
      ok.push(old || s);
    } catch (e) {
      bad.push(f.name + "：" + e.message);
      console.error(e);
    }
  }
  if (ok.length) {
    for (const s of ok) addSel(s.best, !S.ref);
    S.view = null;
    refresh();
  }
  let msg = ok.length ? "已載入 " + ok.map((s) => s.label).join("、") : "";
  if (rec.length)
    try {
      await DB.addSes(rec);
      navigator.storage?.persist?.().catch(() => {});
    } catch (e) {
      msg += "（無法保存在瀏覽器，下次要重新匯入：" + ((e && e.message) || e) + "）";
    }
  if (bad.length) msg += (msg ? "；" : "") + "無法讀取 " + bad.join("；");
  if (msg) status(msg);
}
