/** Device-local clock Q&A. Never uses web search. Prefer client_now from the browser. */

const WEEKDAY_ZH = ["日", "一", "二", "三", "四", "五", "六"];

export function isClockQuestion(raw) {
  const t = String(raw || "").trim();
  if (!t) return false;
  const lower = t.toLowerCase();
  if (t.includes("几点") || t.includes("几时") || t.includes("几点钟")) return true;
  if (t.includes("几号") || t.includes("几月几日") || t.includes("几月几号")) return true;
  if (t.includes("星期几") || t.includes("周几") || t.includes("礼拜几")) return true;
  if (t.includes("什么日子") || t.includes("哪天")) return true;
  if (t.includes("日期") && (t.includes("今天") || t.includes("现在") || t.includes("当前"))) return true;
  if (t.includes("今天是几") || t.includes("现在几")) return true;
  if (t.includes("现在") && t.includes("几") && (t.includes("点") || t.includes("时"))) return true;
  for (const key of ["what time is it", "what's the time", "what date is it", "what day is it"]) {
    if (lower.includes(key)) return true;
  }
  return false;
}

function wantsTime(text) {
  const t = String(text || "");
  const lower = t.toLowerCase();
  return t.includes("几点") || t.includes("几时") || t.includes("几点钟") || lower.includes("what time");
}

function wantsDate(text) {
  const t = String(text || "");
  const lower = t.toLowerCase();
  if (
    wantsTime(t) &&
    !(t.includes("几号") || t.includes("几月") || t.includes("星期") || t.includes("周几") || t.includes("日期") || t.includes("日子"))
  ) {
    return false;
  }
  if (t.includes("几号") || t.includes("几月") || t.includes("星期") || t.includes("周几") || t.includes("礼拜")) return true;
  if (t.includes("日期") || t.includes("日子") || t.includes("今天是几")) return true;
  return lower.includes("what date") || lower.includes("what day");
}

function pad(n) {
  return String(n).padStart(2, "0");
}

/** @typedef {{ y: number, mo: number, d: number, h: number, mi: number, wd: number }} WallClock */

/** Parse Godot iso_local: timezone-naive wall clock, never via Date(iso). */
export function parseIsoLocalWall(iso) {
  const m = String(iso || "")
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const h = Number(m[4]);
  const mi = Number(m[5]);
  const anchor = new Date(Date.UTC(y, mo - 1, d));
  return { y, mo, d, h, mi, wd: anchor.getUTCDay() };
}

/** UTC unix seconds + east-of-UTC offset minutes → wall clock (UTC getters on shifted ms). */
export function wallFromUnixOffset(unix, offsetMinutes) {
  const ms = unix * 1000 + offsetMinutes * 60_000;
  const d = new Date(ms);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
    wd: d.getUTCDay(),
  };
}

export function resolveClientWall(clientNow, serverMs = Date.now()) {
  const raw = clientNow && typeof clientNow === "object" ? clientNow : null;
  if (!raw) return null;
  const iso = String(raw.iso_local || "").trim();
  const wall = parseIsoLocalWall(iso);
  if (wall) return wall;
  const unix = Number(raw.unix);
  const offMin = Number(raw.offset_minutes);
  if (Number.isFinite(unix) && Number.isFinite(offMin)) {
    return wallFromUnixOffset(unix, offMin);
  }
  if (Number.isFinite(unix)) {
    const d = new Date(unix * 1000);
    return {
      y: d.getUTCFullYear(),
      mo: d.getUTCMonth() + 1,
      d: d.getUTCDate(),
      h: d.getUTCHours(),
      mi: d.getUTCMinutes(),
      wd: d.getUTCDay(),
    };
  }
  if (Number.isFinite(offMin)) {
    return wallFromUnixOffset(Math.floor(serverMs / 1000), offMin);
  }
  return null;
}

/** @param {WallClock} wall */
function formatParts(wall, question) {
  const weekday = WEEKDAY_ZH[wall.wd] || String(wall.wd);
  const dateLine = `${wall.y}年${wall.mo}月${wall.d}日（星期${weekday}）`;
  const timeLine = `${pad(wall.h)}:${pad(wall.mi)}`;
  const parts = [];
  parts.push("这是对照你设备上的本地时钟（不是猜的，也没有上网查）。");
  if (wantsDate(question)) parts.push(`今天的日期：${dateLine}。`);
  if (wantsTime(question)) parts.push(`现在大约是：${timeLine}。`);
  if (parts.length === 1) parts.push(`今天的日期：${dateLine}；现在大约是 ${timeLine}。`);
  return parts.join("\n");
}

export function answerClock(question, clientNow, serverMs = Date.now()) {
  if (!isClockQuestion(question)) return null;
  const wall = resolveClientWall(clientNow, serverMs);
  if (wall) return formatParts(wall, question);
  const utc = new Date(serverMs);
  const utcLine = `${utc.getUTCFullYear()}-${pad(utc.getUTCMonth() + 1)}-${pad(utc.getUTCDate())} ${pad(utc.getUTCHours())}:${pad(utc.getUTCMinutes())} UTC`;
  return (
    "我这边没有收到你设备上的时钟信息（可能是网页缓存了旧版客户端）。请刷新到最新版本后再问一次。\n" +
    `若急需参考，服务器当前时间大约是 ${utcLine}（UTC，不是你的本地时间）。`
  );
}

export function lastUserText(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m && m.role === "user" && String(m.content || "").trim()) return String(m.content).trim();
  }
  return "";
}