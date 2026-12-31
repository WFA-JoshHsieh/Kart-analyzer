// 共用小工具、版面設定 LY、狀態 S、通道清單 CH、顏色
const $ = (s) => document.querySelector(s);
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const LK = "alfano-layout-v1";
let LY = {};
try {
  LY = JSON.parse(localStorage.getItem(LK)) || {};
} catch (e) {}
const saveLY = () => {
  try {
    localStorage.setItem(LK, JSON.stringify(LY));
  } catch (e) {}
};
const S = {
  col: {},
  gfix: true,
  ax: "d",
  ses: [],
  sel: [],
  ref: null,
  view: null,
  cur: null,
  on: ["spd", "delta", "off", "rpm", "glat", "glon", "t1"],
  sample: false,
};
const CH = [
  { k: "spd", n: "速度", u: "km/h", f: 1 },
  { k: "delta", n: "時間差", u: "秒", f: 2 },
  { k: "off", n: "走線偏移", u: "m（相對基準圈，偏左為正）", f: 1 },
  { k: "rpm", n: "轉速", u: "rpm", f: 0 },
  { k: "glat", n: "側向 G", u: "g（右彎為正）", f: 2 },
  { k: "glon", n: "縱向 G", u: "g（加速為正）", f: 2 },
  { k: "t1", n: "水溫 T1", u: "°C", f: 1 },
  { k: "hdg", n: "航向", u: "度", f: 0 },
  { k: "alt", n: "高度", u: "m", f: 0 },
];
const isDark = () => {
  const t = document.documentElement.dataset.theme;
  return t ? t === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
};
const PAL = () =>
  isDark()
    ? ["#ff5a4e", "#46a8ff", "#ffd23f", "#34d399", "#c38cff", "#ff9f43", "#ff6fb5", "#e8e6df"]
    : ["#d7261e", "#1769d1", "#a67c00", "#0d8f62", "#8636d6", "#cf5f0a", "#c2187a", "#3d4148"];
const NC = 8;
const col = (L) => PAL()[(S.col && S.col[L.id] != null ? S.col[L.id] : S.sel.indexOf(L.id)) % NC];
const freeCol = (id, from = -1) => {
  const used = new Set(S.sel.filter((x) => x !== id).map((x) => S.col[x]));
  for (let k = from + 1; k < NC; k++) if (!used.has(k)) return k;
  return null;
};
const probe = document.createElement("i");
probe.style.display = "none";
document.body.append(probe);
let CC = {};
const css = (v) =>
  CC[v] || (CC[v] = ((probe.style.color = `var(${v})`), getComputedStyle(probe).color || "#888"));
const fmt = (s) => {
  if (s == null || !isFinite(s)) return "–";
  const m = Math.floor(s / 60),
    r = s - m * 60;
  return m ? m + ":" + r.toFixed(2).padStart(5, "0") : r.toFixed(2);
};
const status = (t) => ($("#status").textContent = t);
