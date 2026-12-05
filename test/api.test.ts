import assert from "node:assert/strict";
import { test } from "node:test";
import { chunkIds } from "../src/api/batch.ts";
import { AlbionApiClient, RateLimitError, parseApiDate, parseDeclaredLimits } from "../src/api/client.ts";
import type { Clock } from "../src/api/clock.ts";
import { RateLimiter } from "../src/api/rate-limiter.ts";

const START = Date.UTC(2026, 11, 5, 22, 0, 0);

function fakeClock(): Clock & { elapsed(): number } {
  let t = START;
  return {
    now: () => t,
    sleep: async (ms) => {
      t += Math.max(0, ms);
    },
    elapsed: () => t - START,
  };
}

function limiterFor(clock: Clock) {
  return new RateLimiter({ minIntervalMs: 1500, perMinute: 90, perFiveMinutes: 270, clock });
}

const row = {
  item_id: "T4_MAIN_SWORD",
  city: "Caerleon",
  quality: 1,
  sell_price_min: 9000,
  sell_price_min_date: "2026-12-05T13:05:00",
  sell_price_max: 0,
  sell_price_max_date: "0001-01-01T00:00:00",
  buy_price_min: 0,
  buy_price_min_date: "0001-01-01T00:00:00",
  buy_price_max: 0,
  buy_price_max_date: "0001-01-01T00:00:00",
};

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

function scripted(responses: (Response | Error)[], seen: { url: string; headers: Headers }[] = []): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    seen.push({ url: String(input), headers: new Headers(init?.headers) });
    const next = responses.shift();
    if (!next) throw new Error("no scripted response left");
    if (next instanceof Error) throw next;
    return next;
  }) as typeof fetch;
}

test("chunkIds keeps every url under the limit and preserves order", () => {
  const ids = Array.from({ length: 500 }, (_, i) => `T4_ITEM_NUMBER_${i}@1`);
  const fixed = 160;
  const chunks = chunkIds(ids, fixed, 4000);
  assert.deepEqual(chunks.flat(), ids);
  for (const c of chunks) assert.ok(fixed + c.join(",").length <= 4000);
  assert.ok(chunks.length > 1);
});

test("chunkIds rejects unsafe ids and oversized ids", () => {
  assert.throws(() => chunkIds(["T4_SWORD?x=1"], 100), /Invalid item id/);
  assert.throws(() => chunkIds(["A".repeat(200)], 100, 250), /too long/);
});

test("limiter spaces request starts by the minimum interval", async () => {
  const clock = fakeClock();
  const limiter = limiterFor(clock);
  for (let i = 0; i < 10; i += 1) await limiter.acquire();
  assert.equal(clock.elapsed(), 9 * 1500);
});

test("limiter enforces the per-minute cap", async () => {
  const clock = fakeClock();
  const limiter = new RateLimiter({ minIntervalMs: 0, perMinute: 3, perFiveMinutes: 100, clock });
  for (let i = 0; i < 4; i += 1) await limiter.acquire();
  assert.equal(clock.elapsed(), 60_000);
});

test("limiter honours an explicit pause", async () => {
  const clock = fakeClock();
  const limiter = limiterFor(clock);
  limiter.pauseUntil(START + 30_000);
  await limiter.acquire();
  assert.equal(clock.elapsed(), 30_000);
});

test("getPrices sends gzip headers, builds the url and normalises rows", async () => {
  const seen: { url: string; headers: Headers }[] = [];
  const clock = fakeClock();
  const client = new AlbionApiClient({ fetch: scripted([ok([row])], seen), clock, limiter: limiterFor(clock) });
  const rows = await client.getPrices(["T4_MAIN_SWORD", "T4_MAIN_SWORD@1"], { locations: ["Black Market", "Caerleon"], qualities: [1] });

  assert.equal(seen.length, 1);
  assert.match(seen[0]!.headers.get("accept-encoding") ?? "", /gzip/);
  assert.equal(
    seen[0]!.url,
    "https://europe.albion-online-data.com/api/v2/stats/prices/T4_MAIN_SWORD,T4_MAIN_SWORD@1?locations=Black%20Market,Caerleon&qualities=1",
  );
  assert.equal(rows[0]?.sellMin, 9000);
  assert.equal(rows[0]?.sellMinDate, Date.UTC(2026, 11, 5, 13, 5, 0));
  assert.equal(rows[0]?.buyMaxDate, null);
});

test("429 waits until RateLimit-Reset then retries", async () => {
  const clock = fakeClock();
  const reset = String((START + 20_000) / 1000);
  const throttled = new Response("Throttled", { status: 429, headers: { "RateLimit-Reset": reset } });
  const client = new AlbionApiClient({ fetch: scripted([throttled, ok([row])]), clock, limiter: limiterFor(clock) });
  const rows = await client.getPrices(["T4_MAIN_SWORD"], { locations: ["Caerleon"] });
  assert.equal(rows.length, 1);
  assert.equal(client.stats.throttled, 1);
  assert.ok(clock.elapsed() >= 20_000, `waited ${clock.elapsed()} ms`);
});

test("throttle message in the body is understood even with a 200 status", async () => {
  const clock = fakeClock();
  const body = "Throttled, be nice to the server! Throttle resets at 2026-12-05 22:01:00 +0000!";
  const client = new AlbionApiClient({ fetch: scripted([new Response(body, { status: 200 }), ok([row])]), clock, limiter: limiterFor(clock) });
  await client.getPrices(["T4_MAIN_SWORD"], { locations: ["Caerleon"] });
  assert.equal(client.stats.throttled, 1);
  assert.ok(clock.elapsed() >= 60_000);
});

test("gives up after repeated throttling instead of hammering the server", async () => {
  const clock = fakeClock();
  const responses = Array.from({ length: 5 }, () => new Response("Throttled", { status: 429 }));
  const client = new AlbionApiClient({ fetch: scripted(responses), clock, limiter: limiterFor(clock), maxConsecutiveThrottles: 3 });
  await assert.rejects(client.getPrices(["T4_MAIN_SWORD"], { locations: ["Caerleon"] }), RateLimitError);
  assert.equal(client.stats.requests, 3);
});

test("server errors are retried with backoff, client errors are not", async () => {
  const clock = fakeClock();
  const retrying = new AlbionApiClient({
    fetch: scripted([new Response("", { status: 503 }), new Error("socket hang up"), ok([row])]),
    clock,
    limiter: limiterFor(clock),
  });
  const rows = await retrying.getPrices(["T4_MAIN_SWORD"], { locations: ["Caerleon"] });
  assert.equal(rows.length, 1);
  assert.equal(retrying.stats.retries, 2);

  const failing = new AlbionApiClient({ fetch: scripted([new Response("nope", { status: 404 })]), clock, limiter: limiterFor(clock) });
  await assert.rejects(failing.getPrices(["T4_MAIN_SWORD"], { locations: ["Caerleon"] }), { status: 404 });
});

test("getHistory maps series and passes the time scale", async () => {
  const seen: { url: string; headers: Headers }[] = [];
  const clock = fakeClock();
  const payload = [{ location: "Black Market", item_id: "T4_MAIN_SWORD", quality: 1, data: [{ item_count: 59, avg_price: 8973, timestamp: "2026-11-05T00:00:00" }] }];
  const client = new AlbionApiClient({ fetch: scripted([ok(payload)], seen), clock, limiter: limiterFor(clock) });
  const series = await client.getHistory(["T4_MAIN_SWORD"], { locations: ["Black Market"], qualities: [1], timeScale: 24 });
  assert.match(seen[0]!.url, /\/stats\/history\/T4_MAIN_SWORD\?locations=Black%20Market&qualities=1&time-scale=24$/);
  assert.deepEqual(series[0]?.data[0], { itemCount: 59, avgPrice: 8973, timestamp: Date.UTC(2026, 10, 5) });
});

test("parseDeclaredLimits reads the limits from the spec description", () => {
  const html = "<ul><li>100 requests per minute and 300 requests per 5 minutes, per IP.</li></ul>";
  assert.deepEqual(parseDeclaredLimits(html), { perMinute: 100, perFiveMinutes: 300 });
  assert.equal(parseDeclaredLimits("nothing here"), null);
});

test("parseApiDate treats the API timestamps as UTC and the unset marker as null", () => {
  assert.equal(parseApiDate("2026-12-05T13:05:00"), Date.UTC(2026, 11, 5, 13, 5, 0));
  assert.equal(parseApiDate("0001-01-01T00:00:00"), null);
  assert.equal(parseApiDate(undefined), null);
});
