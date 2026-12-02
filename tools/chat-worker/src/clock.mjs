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

export function resolveClientInstant(clientNow, serverMs = Date.now()) {
  const raw = clientNow && typeof clientNow === "object" ? clientNow : null;
  const iso = raw && String(raw.iso_local || raw.iso || "").trim();
  if (iso) {
    const d = new Date(iso);
    if (Number.isFinite(d.getTime())) return d;
  }
  const unix = raw && Number(raw.unix);
  if (Number.isFinite(unix)) return new Date(unix * 1000);
  const offMin = raw && Number(raw.offset_minutes);
  if (Number.isFinite(offMin)) {
    const utc = new Date(serverMs);
    return new Date(utc.getTime() + offMin * 60_000);
  }
  return null;
}

function formatParts(date, question) {
  const y = date.getFullYear();
  const mo = date.getMonth() + 1;
  const d = date.getDate();
  const h = date.getHours();
  const mi = date.getMinutes();
  const wd = date.getDay();
  const weekday = WEEKDAY_ZH[wd] || String(wd);
  const dateLine = `${y}年${mo}月${d}日（星期${weekday}）`;
  const timeLine = `${pad(h)}:${pad(mi)}`;
  const parts = [];
  parts.push("这是对照你设备上的本地时钟（不是猜的，也没有上网查）。");
  if (wantsDate(question)) parts.push(`今天的日期：${dateLine}。`);
  if (wantsTime(question)) parts.push(`现在大约是：${timeLine}。`);
  if (parts.length === 1) parts.push(`今天的日期：${dateLine}；现在大约是 ${timeLine}。`);
  return parts.join("\n");
}

export function answerClock(question, clientNow, serverMs = Date.now()) {
  if (!isClockQuestion(question)) return null;
  const instant = resolveClientInstant(clientNow, serverMs);
  if (instant) return formatParts(instant, question);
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