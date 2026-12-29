import assert from "node:assert/strict";
import { feed } from "./functions/podcast-feed/index.js";

const origin = "https://example.supabase.co";
const env = key => ({
  SUPABASE_URL: origin, SUPABASE_ANON_KEY: "anon",
  PODCAST_ARTWORK_URL: "https://example.org/cover.jpg?a=1&b=2",
})[key];
const path = origin + "/storage/v1/object/public/devotional_audio/";
const row = { id: 42, title: "Hope & <joy> ☀\x01", subtitle: "It's here",
  scripture_reference: "John 1", published: true, publish_date: "2026-07-01",
  audio_url: path + "a b.mp3" };
const rows = [row, { ...row, id: 41 }, { ...row, published: false, audio_url: path+"draft.mp3" },
  { ...row, publish_date: "2026-07-02", audio_url: path+"future.mp3" },
  { ...row, audio_url: "https://other.example/a.mp3" }, { ...row, audio_url: null },
  { ...row, audio_url: path+"missing.mp3" }, { ...row, audio_url: path+"bad.html" },
  { ...row, id: 3, publish_date: "2026-01-01", audio_url: path+"winter.mp3" }];
async function mock(url, options) {
  if (url instanceof URL) {
    assert.equal(url.pathname, "/rest/v1/devotionals");
    assert.equal(url.searchParams.get("published"), "eq.true");
    assert.equal(url.searchParams.get("publish_date"), "lte.2026-07-01");
    assert.equal(url.searchParams.get("limit"), "100");
    assert.equal(options.headers.apikey, "anon");
    return Response.json(rows);
  }
  assert.equal(options.method, "HEAD");
  assert.equal(options.headers, undefined);
  assert.ok(["a%20b.mp3","winter.mp3","missing.mp3","bad.html"].includes(url.slice(path.length)));
  return new Response(null, { status: url.endsWith("missing.mp3") ? 404 : 200,
    headers: { "content-type": url.endsWith("html") ? "text/html" : "audio/mpeg",
      "content-length": "12345" } });
}
const run = (method, fetcher = mock) => feed(new Request(origin, { method }), env,
  fetcher, new Date("2026-07-02T03:59:59Z"));
const response = await run("GET");
assert.equal(response.status, 200);
const body = await response.text();
assert.equal(Buffer.byteLength(body), Number(response.headers.get("content-length")));
assert.equal(body.match(/<item>/g).length, 2);
assert.match(body, /Hope &amp; &lt;joy&gt; ☀<\/title>/);
assert.match(body, /01 Jul 2026 04:00:00 \+0000/);
assert.match(body, /01 Jan 2026 05:00:00 \+0000/);
assert.match(body, /a%20b.mp3" length="12345" type="audio\/mpeg"/);
assert.match(body, /devotional\/42<\/guid>/);
const head = await run("HEAD");
assert.equal(head.status, 200);
assert.equal(head.body, null);
assert.equal((await run("POST")).status, 405);
assert.equal((await run("GET", async () => Response.json([]))).status, 503);
assert.equal((await run("GET", async () => new Response(null, {status: 500}))).status, 503);
process.stdout.write(body);
