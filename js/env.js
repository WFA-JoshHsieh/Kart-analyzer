// 執行環境：GitHub 網頁版（一般瀏覽器分頁）或 Claude artifact（嵌在 claude.ai 頁面裡）。
// 只有這裡和用到 ENV / DLP / saveFile / askOk 的地方需要知道差別。
const ENV = {
  // claude.ai 會在 artifact 裡提供 window.claude
  artifact: !!(window.claude && typeof window.claude.use === "function"),
  // 被嵌在別的頁面裡時，瀏覽器不讓網頁開檔案選擇視窗，也可能擋掉 confirm()
  framed: (() => {
    try {
      return window.top !== window;
    } catch (e) {
      return true;
    }
  })(),
};
// artifact 裡的下載要透過 claude.ai；一般瀏覽器直接下載
let DLP = null;
try {
  if (ENV.artifact) DLP = window.claude.use("downloads");
} catch (e) {}
// 一般瀏覽器：用 <a download> 下載，回傳暫時的網址（用完要 revoke）
function saveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  return a.href;
}
// 存檔：artifact 裡透過 claude.ai（會跳出確認視窗），回傳 null；一般瀏覽器回傳下載網址
async function saveFile(blob, name) {
  if (DLP) {
    const dl = await DLP;
    await dl.save({ filename: name, data: blob });
    return null;
  }
  return saveBlob(blob, name);
}
// 確認對話框：一般分頁用瀏覽器的 confirm；嵌在別的頁面裡時改用頁面內的對話框
function askOk(msg) {
  if (!ENV.framed) return Promise.resolve(confirm(msg));
  return new Promise((ok) => {
    const d = document.createElement("dialog");
    d.className = "ask";
    d.innerHTML = `<p></p><div class="row"><button class="pl" value="y">確定</button><button value="n">取消</button></div>`;
    d.querySelector("p").textContent = msg;
    const done = (v) => {
      if (d.open) d.close();
      d.remove();
      ok(v);
    };
    d.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b) done(b.value === "y");
    });
    d.addEventListener("cancel", () => done(false));
    document.body.append(d);
    d.showModal();
  });
}
