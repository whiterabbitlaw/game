/**
 * 联网检索（/v1/news）。默认关闭，由 NEWS_PROVIDER 决定能力：
 * open｜wiki｜rss 免密钥；brave 需 BRAVE_SEARCH_API_KEY（勿进仓库）。
 * 问题正文不会拼进 RSS URL；维基走公开 API。
 */

export const RSS_FEED = {
  id: "bbc-world",
  source: "BBC News",
  label: "BBC 世界新闻 RSS。这不是全网搜索，只含这一份公开标题源。",
  url: "https://feeds.bbci.co.uk/news/world/rss.xml",
  host: "feeds.bbci.co.uk",
};

const MAX_QUERY = 160;
const MAX_ITEMS = 6;
const MAX_REDIRECTS = 2;
const FETCH_MS = 8000;

const WIKI_BASES = ["https://zh.wikipedia.org/w/api.php", "https://en.wikipedia.org/w/api.php"];
const USER_AGENT = "qiyunju-chat/1.0 (networked Q&A; github.com/whiterabbitlaw/game)";

export function newsCapability(env) {
  const provider = String((env && env.NEWS_PROVIDER) || "").trim().toLowerCase();
  const hasBrave = Boolean(String((env && env.BRAVE_SEARCH_API_KEY) || "").trim());
  if (provider === "rss") {
    return {
      enabled: true,
      kind: "headlines",
      label: RSS_FEED.label,
      source: RSS_FEED.id,
    };
  }
  if (provider === "wiki") {
    return {
      enabled: true,
      kind: "wiki",
      label: "维基百科公开 API。返回摘要与条目链接，不是新闻频道，也不是全网搜索。",
      source: "wikipedia",
    };
  }
  if (provider === "open") {
    return {
      enabled: true,
      kind: "open",
      label: "维基百科公开摘要 + BBC 世界新闻标题。不是全网搜索；没有命中时不会编造。",
      sources: ["wikipedia", RSS_FEED.id],
    };
  }
  if (provider === "brave") {
    if (!hasBrave) {
      return {
        enabled: false,
        kind: "none",
        label: "Brave 搜索未配置",
        missing:
          "NEWS_PROVIDER=brave 但 Worker 未设置 BRAVE_SEARCH_API_KEY（Cloudflare 密钥，勿写入仓库或客户端）。",
      };
    }
    return {
      enabled: true,
      kind: "web",
      label: "Brave 搜索 API（需已配置密钥；有配额限制）",
      source: "brave",
    };
  }
  return {
    enabled: false,
    kind: "none",
    label: "未配置公开检索",
    missing:
      "Worker 变量 NEWS_PROVIDER 未设置。可选：open（维基+BBC 标题，免密钥）、wiki、rss；brave 需另行配置 BRAVE_SEARCH_API_KEY。",
  };
}

export function isBlockedTarget(rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return true;
  }
  if (url.protocol !== "https:") return true;
  if (url.username || url.password) return true;
  const host = url.hostname.toLowerCase().replace(/\.+$/, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host === "metadata.google.internal" || host.includes("metadata")) return true;
  if (host === "::1" || host === "[::1]") return true;
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const a = Number(v4[1]);
    const b = Number(v4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function sanitizeExcerpt(raw) {
  return String(raw || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 280);
}

export function parseRss(xml, nowMs) {
  const items = [];
  const chunks = String(xml || "").split(/<item\b/i).slice(1);
  for (const chunk of chunks) {
    if (items.length >= MAX_ITEMS) break;
    const title = sanitizeExcerpt(tag(chunk, "title"));
    const link = String(tag(chunk, "link") || "").trim();
    const published = String(tag(chunk, "pubDate") || "").trim();
    const excerpt = sanitizeExcerpt(tag(chunk, "description"));
    if (!title || isBlockedTarget(link)) continue;
    let host = "";
    try { host = new URL(link).hostname.toLowerCase(); } catch { continue; }
    const publishedMs = Date.parse(published);
    items.push({
      title,
      url: link,
      source: RSS_FEED.source,
      published: Number.isFinite(publishedMs) ? new Date(publishedMs).toISOString() : "",
      published_raw: published,
      excerpt,
      host,
      age_hours: Number.isFinite(publishedMs) && nowMs ? (nowMs - publishedMs) / 36e5 : null,
    });
  }
  return items;
}

export function coversQuery(items, query) {
  const tokens = queryTokens(query);
  if (!tokens.length) return [];
  return items.filter((item) => {
    const hay = (item.title + " " + item.excerpt).toLowerCase();
    return tokens.every((token) => hay.includes(token));
  });
}

export function queryTokens(query) {
  const text = String(query || "").toLowerCase();
  const latin = text.match(/[a-z0-9]{3,}/g) || [];
  const cjk = text.match(/[\u4e00-\u9fff]{2,}/g) || [];
  const stop = new Set(["什么", "是否", "已经", "今天", "刚刚", "最新", "新闻", "消息", "现在", "这个", "那个"]);
  return [...latin, ...cjk].map((t) => t.trim()).filter((t) => t && !stop.has(t)).slice(0, 6);
}

function tag(chunk, name) {
  const m = chunk.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"));
  return m ? m[1] : "";
}

async function fetchAllowlisted(url, hops) {
  if (isBlockedTarget(url)) throw new Error("blocked url");
  const host = new URL(url).hostname.toLowerCase();
  if (host !== RSS_FEED.host && hops === 0) throw new Error("feed host not allowlisted");
  if (host !== RSS_FEED.host && host !== "www.bbc.com" && host !== "bbc.co.uk" && !host.endsWith(".bbci.co.uk")) {
    throw new Error("redirect host not allowlisted");
  }
  const response = await fetch(url, {
    method: "GET",
    redirect: "manual",
    headers: { "Accept": "application/rss+xml, application/xml, text/xml" },
    signal: AbortSignal.timeout(FETCH_MS),
  });
  if (response.status >= 300 && response.status < 400) {
    if (hops >= MAX_REDIRECTS) throw new Error("too many redirects");
    const next = response.headers.get("Location");
    if (!next) throw new Error("redirect missing location");
    return fetchAllowlisted(new URL(next, url).toString(), hops + 1);
  }
  if (!response.ok) throw new Error("feed http " + response.status);
  const text = await response.text();
  if (text.length > 1_500_000) throw new Error("feed too large");
  return text;
}

export async function retrieveHeadlines(query, nowMs, fetchXml) {
  const q = String(query || "").trim().slice(0, MAX_QUERY);
  const loader = fetchXml || ((url) => fetchAllowlisted(url, 0));
  const xml = await loader(RSS_FEED.url);
  const items = parseRss(xml, nowMs || Date.now());
  const matched = coversQuery(items, q);
  return {
    enabled: true,
    kind: "headlines",
    label: RSS_FEED.label,
    source: RSS_FEED.id,
    query: q,
    retrieved_at: new Date(nowMs || Date.now()).toISOString(),
    covers: matched.length > 0,
    items: matched.length ? matched : items.slice(0, 3),
    note: matched.length
      ? "只转述标题源里能对上问题用词的条目，标题不是已经核实的结论。"
      : "这份标题源的最近条目对不上这个问题。不能据此确认，也没有改用别的搜索。",
  };
}

function wikiPageUrl(apiBase, title) {
  const host = new URL(apiBase).hostname;
  const slug = String(title || "").trim().replace(/ /g, "_");
  return `https://${host}/wiki/${encodeURIComponent(slug)}`;
}

function isWikiHost(host) {
  const h = String(host || "").toLowerCase();
  return h.endsWith(".wikipedia.org");
}

export async function searchWikipedia(query, fetchJson) {
  const q = String(query || "").trim().slice(0, MAX_QUERY);
  const loader =
    fetchJson ||
    (async (url) => {
      if (isBlockedTarget(url.split("?")[0])) throw new Error("blocked wiki");
      const res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(FETCH_MS),
      });
      if (!res.ok) throw new Error("wiki http " + res.status);
      return res.json();
    });
  const out = [];
  for (const base of WIKI_BASES) {
    const url = `${base}?action=query&list=search&srsearch=${encodeURIComponent(q)}&format=json&utf8=1&origin=*&srlimit=4`;
    let data;
    try {
      data = await loader(url);
    } catch {
      continue;
    }
    const hits = (data && data.query && data.query.search) || [];
    for (const hit of hits) {
      const title = sanitizeExcerpt(hit.title || "");
      const excerpt = sanitizeExcerpt(hit.snippet || "");
      const pageUrl = wikiPageUrl(base, title);
      if (!title || isBlockedTarget(pageUrl)) continue;
      out.push({
        title,
        url: pageUrl,
        source: base.includes("zh.") ? "维基百科（中文）" : "维基百科（英文）",
        published: "",
        excerpt,
        host: new URL(pageUrl).hostname,
        age_hours: null,
      });
      if (out.length >= MAX_ITEMS) break;
    }
    if (out.length) break;
  }
  return out;
}

export async function retrieveBrave(query, env) {
  const key = String((env && env.BRAVE_SEARCH_API_KEY) || "").trim();
  if (!key) return { enabled: false, items: [], error: "brave_key_missing" };
  const q = String(query || "").trim().slice(0, MAX_QUERY);
  const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=5`, {
    method: "GET",
    headers: { Accept: "application/json", "X-Subscription-Token": key, "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(FETCH_MS),
  });
  if (!res.ok) throw new Error("brave http " + res.status);
  const data = await res.json();
  const rows = (((data || {}).web || {}).results || []).slice(0, MAX_ITEMS);
  const items = [];
  for (const row of rows) {
    const url = String(row.url || "").trim();
    const title = sanitizeExcerpt(row.title || "");
    const excerpt = sanitizeExcerpt(row.description || "");
    if (!title || isBlockedTarget(url)) continue;
    items.push({
      title,
      url,
      source: "Brave",
      published: "",
      excerpt,
      host: new URL(url).hostname,
      age_hours: null,
    });
  }
  return {
    enabled: true,
    kind: "web",
    label: "Brave 搜索 API",
    source: "brave",
    query: q,
    retrieved_at: new Date().toISOString(),
    covers: items.length > 0,
    items,
    note: items.length ? "只转述返回的网页标题与摘要，不保证完整或最新。" : "没有搜到条目。",
  };
}

export async function retrieveOpen(query, nowMs, fetchXml, fetchJson) {
  const q = String(query || "").trim().slice(0, MAX_QUERY);
  const wiki = await searchWikipedia(q, fetchJson);
  let rssItems = [];
  try {
    const rss = await retrieveHeadlines(q, nowMs, fetchXml);
    rssItems = rss.items || [];
  } catch {
    rssItems = [];
  }
  const merged = dedupeItems([...wiki, ...rssItems]);
  const matched = coversQuery(merged, q);
  return {
    enabled: true,
    kind: "open",
    label: "维基百科公开摘要 + BBC 世界新闻标题。不是全网搜索。",
    sources: ["wikipedia", RSS_FEED.id],
    query: q,
    retrieved_at: new Date(nowMs || Date.now()).toISOString(),
    covers: matched.length > 0,
    items: matched.length ? matched.slice(0, MAX_ITEMS) : merged.slice(0, MAX_ITEMS),
    note: matched.length
      ? "条目来自维基或 BBC 标题源；标题不是已经核实的结论。"
      : "维基和 BBC 标题都没有对上这个问题。不能确认，也没有改用付费搜索。",
  };
}

function dedupeItems(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const url = String(item.url || "");
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push(item);
  }
  return out;
}

export async function answerNewsRequest(env, query, nowMs, fetchXml, fetchJson) {
  const capability = newsCapability(env);
  const q = String(query || "").trim().slice(0, MAX_QUERY);
  if (!q) return { ...capability, enabled: false, items: [], error: "query required" };
  if (!capability.enabled) return { ...capability, items: [], query: q, retrieved_at: new Date(nowMs || Date.now()).toISOString() };
  const provider = String((env && env.NEWS_PROVIDER) || "").trim().toLowerCase();
  try {
    if (provider === "brave") return await retrieveBrave(q, env);
    if (provider === "wiki") {
      const items = await searchWikipedia(q, fetchJson);
      return {
        ...capability,
        query: q,
        retrieved_at: new Date(nowMs || Date.now()).toISOString(),
        covers: items.length > 0,
        items,
        note: items.length ? "维基摘要，不当作新闻结论。" : "维基没有搜到相关条目。",
      };
    }
    if (provider === "open") return await retrieveOpen(q, nowMs, fetchXml, fetchJson);
    return await retrieveHeadlines(q, nowMs, fetchXml);
  } catch (err) {
    return {
      ...capability,
      items: [],
      covers: false,
      query: q,
      retrieved_at: new Date(nowMs || Date.now()).toISOString(),
      error: provider === "brave" ? "brave_unavailable" : provider === "wiki" ? "wiki_unavailable" : "feed_unavailable",
      note: String(err && err.message ? err.message : err).slice(0, 160),
    };
  }
}
