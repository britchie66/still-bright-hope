const site = "https://www.stillbrighthope.com";
const bucket = "/storage/v1/object/public/devotional_audio/";
const zone = "America/New_York";
const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: zone });
const hour = new Intl.DateTimeFormat("en-US", {
  timeZone: zone, hourCycle: "h23", hour: "2-digit",
});

function midnight(date) {
  // Eastern midnight is either 04:00 or 05:00 UTC, including transition days.
  const five = Date.parse(date + "T05:00:00Z");
  return new Date(five - Number(hour.format(five)) * 3600000)
    .toUTCString().replace("GMT", "+0000");
}

function xml(value) {
  return String(value).replace(/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

function audio(row, origin, today) {
  if (!row.published || !row.id || !row.title?.trim() ||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.publish_date) || row.publish_date > today) return;
  const url = URL.parse(row.audio_url);
  if (!url || url.origin !== origin || url.username || url.password ||
      !url.pathname.startsWith(bucket) || /%2f|%5c/i.test(url.pathname)) return;
  url.search = url.hash = "";
  return url.href;
}

async function episode(row, url, request) {
  const response = await request(url, {
    method: "HEAD", redirect: "error", signal: AbortSignal.timeout(4000),
  });
  if (response.status === 404) return "";
  if (response.status !== 200) throw Error("Storage unavailable");
  const bytes = Number(response.headers.get("content-length"));
  const type = response.headers.get("content-type")?.split(";")[0].toLowerCase();
  if (!Number.isSafeInteger(bytes) || bytes <= 0 ||
      !["audio/mpeg", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/x-wav", "audio/wav"].includes(type)) return "";
  const id = encodeURIComponent(row.id);
  const description = [row.subtitle, row.scripture_reference].filter(Boolean).join(" — ");
  return `<item>
<title>${xml(row.title)}</title>
<description>${xml(description || row.title)}</description>
<link>https://links.stillbrighthope.com/devotional/${xml(id)}</link>
<guid isPermaLink="false">stillbrighthope.com/devotional/${xml(id)}</guid>
<pubDate>${midnight(row.publish_date)}</pubDate>
<itunes:explicit>false</itunes:explicit>
<enclosure url="${xml(url)}" length="${bytes}" type="${type}"/>
</item>`;
}

export async function feed(req, env, request = fetch, now = new Date()) {
  if (!["GET", "HEAD"].includes(req.method)) {
    return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  }
  try {
    const origin = new URL(env("SUPABASE_URL")).origin;
    const cover = new URL(env("PODCAST_ARTWORK_URL"));
    if (cover.protocol !== "https:" || cover.username || cover.password) throw Error("Invalid cover");
    const today = calendar.format(now);
    const query = new URL("/rest/v1/devotionals", origin);
    query.search = new URLSearchParams({
      select: "id,title,subtitle,scripture_reference,published,publish_date,audio_url",
      published: "eq.true", publish_date: "lte." + today, audio_url: "not.is.null",
      order: "publish_date.desc,id.desc", limit: "100",
    });
    const result = await request(query, {
      headers: { apikey: env("SUPABASE_ANON_KEY") },
      redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!result.ok) throw Error("Query failed");
    const rows = await result.json();
    const seen = new Set();
    const jobs = [];
    for (const row of rows) {
      const url = audio(row, origin, today);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      jobs.push(() => episode(row, url, request));
    }
    const items = [];
    for (let i = 0; i < jobs.length; i += 6) {
      items.push(...await Promise.all(jobs.slice(i, i + 6).map(run => run())));
    }
    if (!items.some(Boolean)) throw Error("No playable episodes");
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>Still Bright Hope</title>
<link>${site}</link>
<atom:link href="${xml(origin)}/functions/v1/podcast-feed" rel="self" type="application/rss+xml"/>
<description>Devotionals that look honestly at life and turn to Scripture for the truth that never changes.</description>
<language>en-US</language>
<itunes:author>Still Bright Hope</itunes:author>
<itunes:type>episodic</itunes:type>
<itunes:explicit>false</itunes:explicit>
<itunes:category text="Religion &amp; Spirituality"><itunes:category text="Christianity"/></itunes:category>
<itunes:image href="${xml(cover.href)}"/>
${items.join("\n")}
</channel>
</rss>`;
    return new Response(req.method === "HEAD" ? null : body, { headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Content-Length": String(new TextEncoder().encode(body).length),
      "Cache-Control": "public, max-age=300, s-maxage=900, stale-if-error=86400",
    } });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

if (globalThis.Deno) {
  Deno.serve(req => feed(req, name => Deno.env.get(name)));
}
