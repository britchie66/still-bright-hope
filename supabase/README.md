# Still Bright Hope podcast

This standalone Edge Function is independent of Expo/EAS. No migrations, write access,
cron, or mobile release are required. The public endpoint reads with the anonymous
key under existing RLS. Never substitute a service role key.

Run offline from the repository root with Node 24 and libxml2:

    node supabase/feed.test.mjs > /tmp/still-bright-feed.xml && xmllint --noout /tmp/still-bright-feed.xml

For a separate staging project only, configure PODCAST_ARTWORK_URL with a public
square RGB JPEG or PNG (1400–3000 pixels, no transparency). Confirm the default
SUPABASE_URL and SUPABASE_ANON_KEY are available. Use the Supabase CLI with an
explicit staging project ref to deploy only podcast-feed. No automatic deployment
is configured here. Verify anonymous reads of the selected columns and public
devotional_audio objects with synthetic records. The URL is
https://PROJECT.supabase.co/functions/v1/podcast-feed (replace PROJECT).
Check GET and HEAD without authentication, XML content type, artwork, episode links,
audio HEAD byte counts and Range: bytes=0-1 responses (206). Validate the staging XML
against https://podcasters.apple.com/support/823-podcast-requirements before release.

Each uncached request checks the latest 100 published rows with non-null audio URLs
due by Eastern calendar date, newest first. Duplicate public paths keep the newest
row. Use permanent same-project public URLs and accurate audio content types and
lengths. Missing (404), unsupported or empty objects are omitted. Other storage
errors, no usable episodes, missing artwork configuration or query failures return
503 to avoid publishing a misleading empty feed. Check storage permissions and
metadata if this happens. Check latency at full volume before launch. Cache headers
allow 5 minutes in clients and 15 minutes in shared caches where supported.
Confirm the show credit, clean rating, artwork and time zone before release.
