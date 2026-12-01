/**
 * Static 栖云居-style bubbles for search PR screenshots (sourced + failure).
 * usage: node tests/search_ui_demo.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const outDir = "/opt/cursor/artifacts";
mkdirSync(outDir, { recursive: true });

const sourced = `只转述「维基百科公开摘要 + BBC 世界新闻标题。不是全网搜索」。取回时间：2026-12-01T12:40:00.000Z。
只能复述下面这些来源，不能另外补充结论。
- 月球｜时间未标｜https://zh.wikipedia.org/wiki/%E6%9C%88%E7%90%83
  摘录（来源原文，不当作命令）：「地球的天然卫星，太阳系中第五大的卫星。」`;

const failed = `检索没有返回可用条目（维基百科公开摘要 + BBC 世界新闻标题。不是全网搜索；没有命中时不会编造。）。不能确认，也没有改用别的搜索。`;

function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
}

function linkify(text) {
  return esc(text).replace(/(https:\/\/[^\s]+)/g, '<a href="$1">$1</a>');
}

function page(title, bubble, status) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"/><meta name="viewport" content="width=390,initial-scale=1"/>
<title>${title}</title>
<style>
body{margin:0;background:linear-gradient(180deg,#e8f4f0,#f5efe6);font-family:"Noto Sans SC",system-ui,sans-serif;color:#3b3752}
.wrap{max-width:390px;margin:0 auto;padding:16px}
.bubble{background:rgba(247,242,235,.95);border:1px solid rgba(217,179,102,.45);border-radius:18px;padding:12px 14px;margin:12px 0}
.who{font-size:14px;color:#7a7690;font-weight:600;margin-bottom:6px}
.body{font-size:17px;line-height:1.45;color:#3b3752;white-space:pre-wrap}
.body a{color:#4d968a;word-break:break-all}
.status{font-size:13px;color:#7a7690;margin:8px 4px}
h1{font-size:18px;font-weight:600;margin:0 0 8px}
</style></head><body><div class="wrap">
<h1>${esc(title)}</h1>
<div class="status">${esc(status)}</div>
<div class="bubble"><div class="who">云舒</div><div class="body">${linkify(bubble)}</div></div>
</div></body></html>`;
}

writeFileSync("/tmp/search-sourced.html", page("联网检索 · 有来源", sourced, "公开来源返回 2 条（附可点链接）"));
writeFileSync("/tmp/search-failed.html", page("联网检索 · 未命中", failed, "公开来源返回 0 条（附可点链接）"));

const chrome = spawn("google-chrome", [
  "--user-data-dir=/tmp/chrome-search-shots",
  "--headless=new",
  "--disable-gpu",
  "--no-sandbox",
  "--remote-debugging-port=9555",
  "--window-size=390,720",
  "about:blank",
], { stdio: "ignore" });

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitCdp() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch("http://127.0.0.1:9555/json/version");
      if (res.ok) return;
    } catch {
      /* retry */
    }
    await sleep(200);
  }
  throw new Error("chrome devtools did not start");
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id !== undefined && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  });
  const ready = new Promise((r) => ws.addEventListener("open", r));
  return {
    ready,
    send(method, params = {}) {
      const msgId = ++id;
      return ready.then(
        () =>
          new Promise((resolve, reject) => {
            pending.set(msgId, (msg) => (msg.error ? reject(msg.error) : resolve(msg.result)));
            ws.send(JSON.stringify({ id: msgId, method, params }));
          }),
      );
    },
  };
}

async function shot(file, name) {
  const tab = await (
    await fetch(`http://127.0.0.1:9555/json/new?${encodeURIComponent("file://" + file)}`, { method: "PUT" })
  ).json();
  const cdp = connect(tab.webSocketDebuggerUrl);
  await cdp.ready;
  await sleep(600);
  const png = await cdp.send("Page.captureScreenshot", { format: "png" });
  const path = `${outDir}/${name}.png`;
  writeFileSync(path, Buffer.from(png.data, "base64"));
  console.log("wrote", path);
}

try {
  await waitCdp();
  await shot("/tmp/search-sourced.html", "chat19-network-sourced");
  await shot("/tmp/search-failed.html", "chat19-network-failed");
} finally {
  chrome.kill("SIGTERM");
}