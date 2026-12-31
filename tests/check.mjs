// 不需要資料、也不用瀏覽器的檢查。每次推到 GitHub 會自動跑（.github/workflows/check.yml），
// 本機也可以跑：node tests/check.mjs
//
// 檢查項目：
// 1. 每個 js 檔語法正確
// 2. index.html 引用的 css / js 檔案都存在
// 3. sw.js 的離線清單（SHELL）包含 index.html 引用的每個檔案
// 4. 各 js 檔最外層的名稱沒有重複。這些檔案是一般 <script>，共用同一個全域範圍：
//    同名的 const / let 會讓整頁無法啟動，同名的 function 則會悄悄被後面的蓋掉。
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(join(root, "index.html"), "utf8");
const refs = [...html.matchAll(/(?:href|src)="((?:css|js)\/[^"]+)"/g)].map((m) => m[1]);
const jsFiles = refs.filter((f) => f.startsWith("js/"));
let bad = 0;
const fail = (msg) => {
  bad++;
  console.error("✗ " + msg);
};

for (const f of refs) if (!existsSync(join(root, f))) fail(`index.html 引用的 ${f} 不存在`);

for (const f of jsFiles) {
  try {
    execFileSync(process.execPath, ["--check", join(root, f)], { stdio: "pipe" });
  } catch (e) {
    fail(`${f} 語法錯誤：\n${e.stderr}`);
  }
}

const sw = readFileSync(join(root, "sw.js"), "utf8");
const shell = sw.match(/const SHELL = \[([\s\S]*?)\];/);
if (!shell) fail("sw.js 找不到 SHELL 清單");
else {
  const listed = new Set([...shell[1].matchAll(/'([^']+)'/g)].map((m) => m[1]));
  for (const f of refs) if (!listed.has(f)) fail(`sw.js 的 SHELL 沒有 ${f}（離線時會缺檔案；加進去並把版本號加一）`);
}

// top-level names: lines that start at column 0 with const/let/var/function/async function
const owner = new Map();
for (const f of jsFiles) {
  const src = readFileSync(join(root, f), "utf8");
  for (const m of src.matchAll(/^(?:async\s+)?(?:function\*?\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([^=;]+?)\s*=)/gm)) {
    const names = m[1] ? [m[1]] : m[2].replace(/[{}\[\]]/g, " ").split(/[\s,]+/).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n));
    for (const n of names) {
      if (owner.has(n) && owner.get(n) !== f) fail(`最外層名稱「${n}」在 ${owner.get(n)} 和 ${f} 都有定義`);
      else if (owner.has(n)) fail(`最外層名稱「${n}」在 ${f} 裡定義了兩次`);
      owner.set(n, f);
    }
  }
}

if (bad) {
  console.error(`\n${bad} 個問題`);
  process.exit(1);
}
console.log(`✓ ${jsFiles.length} 個 js、${refs.length - jsFiles.length} 個 css，檢查通過（最外層名稱 ${owner.size} 個）`);
