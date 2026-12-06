import { chunkIds } from "./batch.ts";
import { systemClock, type Clock } from "./clock.ts";
import { defaultRateLimiter, type RateLimiter } from "./rate-limiter.ts";
import {
  SERVER_HOSTS,
  type ClientStats,
  type HistorySeries,
  type PriceRow,
  type ServerId,
  type TimeScale,
} from "./types.ts";

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** Raised when the server keeps throttling: stop instead of risking a temporary ban. */
export class RateLimitError extends ApiError {
  constructor(message: string) {
    super(message, 429);
    this.name = "RateLimitError";
  }
}

export interface ClientOptions {
  server?: ServerId;
  baseUrl?: string;
  fetch?: typeof fetch;
  clock?: Clock;
  /** Share one limiter between all clients: the server limits per IP. */
  limiter?: RateLimiter;
  maxRetries?: number;
  /** Consecutive 429 answers tolerated before giving up. */
  maxConsecutiveThrottles?: number;
  /** Observability hook for throttling and retries. */
  onEvent?: (event: ClientEvent) => void;
}

export type ClientEvent =
  | { type: "throttled"; resetAt: number; waitMs: number }
  | { type: "retry"; attempt: number; reason: string };

const REQUEST_HEADERS = {
  // Without Accept-Encoding the API allows only one request per five minutes.
  "Accept-Encoding": "gzip, deflate",
  Accept: "application/json",
} as const;

const MAX_THROTTLE_WAIT_MS = 10 * 60_000;

/** Reads "100 requests per minute and 300 requests per 5 minutes" from the spec description. */
export function parseDeclaredLimits(description: string): { perMinute: number; perFiveMinutes: number } | null {
  const text = description.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const m = /(\d+)\s+requests?\s+per\s+minute\s+and\s+(\d+)\s+requests?\s+per\s+5\s+minutes/i.exec(text);
  if (!m) return null;
  return { perMinute: Number(m[1]), perFiveMinutes: Number(m[2]) };
}

/** Converts an API timestamp (UTC, no zone suffix) to epoch ms; the unset marker becomes null. */
export function parseApiDate(value: unknown): number | null {
  if (typeof value !== "string" || value.startsWith("0001-")) return null;
  const t = Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`);
  return Number.isFinite(t) ? t : null;
}

function parseThrottleReset(res: Response, body: string): number | null {
  const header = res.headers.get("RateLimit-Reset");
  if (header) {
    const n = Number(header);
    if (Number.isFinite(n) && n > 0) return n > 1e12 ? n : n * 1000;
  }
  const m = /resets at (\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)/i.exec(body);
  if (m) {
    const t = Date.parse(`${m[1]}T${m[2]}Z`);
    if (Number.isFinite(t)) return t;
  }
  return null;
}

const looksThrottled = (body: string) => /^\s*Throttled/i.test(body);

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}
function numeric(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

export class AlbionApiClient {
  readonly baseUrl: string;
  readonly stats: ClientStats = { requests: 0, retries: 0, throttled: 0, bytes: 0 };
  private readonly fetchImpl: typeof fetch;
  private readonly clock: Clock;
  private readonly limiter: RateLimiter;
  private readonly maxRetries: number;
  private readonly maxConsecutiveThrottles: number;
  private readonly onEvent: (event: ClientEvent) => void;

  constructor(options: ClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? SERVER_HOSTS[options.server ?? "europe"]).replace(/\/+$/, "");
    // Browsers refuse to call a detached fetch, so wrap it.
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    this.clock = options.clock ?? systemClock;
    this.limiter = options.limiter ?? defaultRateLimiter(this.clock);
    this.maxRetries = options.maxRetries ?? 4;
    this.maxConsecutiveThrottles = options.maxConsecutiveThrottles ?? 3;
    this.onEvent = options.onEvent ?? (() => undefined);
  }

  async getPrices(
    ids: readonly string[],
    opts: { locations: readonly string[]; qualities?: readonly number[] },
  ): Promise<PriceRow[]> {
    const query = this.query({ locations: opts.locations, qualities: opts.qualities });
    const rows: PriceRow[] = [];
    for (const chunk of chunkIds(ids, `${this.baseUrl}/api/v2/stats/prices/${query}`.length)) {
      const data = await this.requestJson(`${this.baseUrl}/api/v2/stats/prices/${chunk.join(",")}${query}`);
      if (!Array.isArray(data)) throw new ApiError("Unexpected prices payload", 200);
      for (const r of data) rows.push(this.toPriceRow(r));
    }
    return rows;
  }

  async getHistory(
    ids: readonly string[],
    opts: {
      locations: readonly string[];
      qualities?: readonly number[];
      timeScale?: TimeScale;
      date?: string;
      endDate?: string;
    },
  ): Promise<HistorySeries[]> {
    const query = this.query({
      locations: opts.locations,
      qualities: opts.qualities,
      "time-scale": opts.timeScale === undefined ? undefined : [opts.timeScale],
      date: opts.date === undefined ? undefined : [opts.date],
      end_date: opts.endDate === undefined ? undefined : [opts.endDate],
    });
    const series: HistorySeries[] = [];
    for (const chunk of chunkIds(ids, `${this.baseUrl}/api/v2/stats/history/${query}`.length)) {
      const data = await this.requestJson(`${this.baseUrl}/api/v2/stats/history/${chunk.join(",")}${query}`);
      if (!Array.isArray(data)) throw new ApiError("Unexpected history payload", 200);
      for (const s of data) series.push(this.toHistorySeries(s));
    }
    return series;
  }

  /** Compares the limits declared by the server with the ones configured locally. */
  async readDeclaredLimits(): Promise<{ perMinute: number; perFiveMinutes: number } | null> {
    const spec = await this.requestJson(`${this.baseUrl}/api/v2/swagger_doc`);
    const description = typeof spec === "object" && spec !== null ? (spec as { info?: { description?: unknown } }).info?.description : "";
    return parseDeclaredLimits(str(description));
  }

  private query(params: Record<string, readonly (string | number)[] | undefined>): string {
    const parts: string[] = [];
    for (const [key, values] of Object.entries(params)) {
      if (!values || values.length === 0) continue;
      parts.push(`${key}=${values.map((v) => encodeURIComponent(String(v))).join(",")}`);
    }
    return parts.length > 0 ? `?${parts.join("&")}` : "";
  }

  private toPriceRow(r: unknown): PriceRow {
    const o = (typeof r === "object" && r !== null ? r : {}) as Record<string, unknown>;
    return {
      itemId: str(o["item_id"]),
      city: str(o["city"]),
      quality: numeric(o["quality"]),
      sellMin: numeric(o["sell_price_min"]),
      sellMinDate: parseApiDate(o["sell_price_min_date"]),
      sellMax: numeric(o["sell_price_max"]),
      sellMaxDate: parseApiDate(o["sell_price_max_date"]),
      buyMin: numeric(o["buy_price_min"]),
      buyMinDate: parseApiDate(o["buy_price_min_date"]),
      buyMax: numeric(o["buy_price_max"]),
      buyMaxDate: parseApiDate(o["buy_price_max_date"]),
    };
  }

  private toHistorySeries(s: unknown): HistorySeries {
    const o = (typeof s === "object" && s !== null ? s : {}) as Record<string, unknown>;
    const points = Array.isArray(o["data"]) ? o["data"] : [];
    return {
      itemId: str(o["item_id"]),
      location: str(o["location"]),
      quality: numeric(o["quality"]),
      data: points.map((p) => {
        const q = (typeof p === "object" && p !== null ? p : {}) as Record<string, unknown>;
        return {
          itemCount: numeric(q["item_count"]),
          avgPrice: numeric(q["avg_price"]),
          timestamp: parseApiDate(q["timestamp"]) ?? 0,
        };
      }),
    };
  }

  private async requestJson(url: string): Promise<unknown> {
    let consecutiveThrottles = 0;
    let attempt = 0;
    for (;;) {
      await this.limiter.acquire();
      this.stats.requests += 1;

      let res: Response;
      let body: string;
      try {
        res = await this.fetchImpl(url, { headers: REQUEST_HEADERS });
        body = await res.text();
      } catch (err) {
        if (attempt >= this.maxRetries) throw err;
        await this.backoff(++attempt, err instanceof Error ? err.message : "network error");
        continue;
      }
      this.stats.bytes += body.length;

      if (res.status === 429 || (res.ok && looksThrottled(body))) {
        this.stats.throttled += 1;
        consecutiveThrottles += 1;
        const now = this.clock.now();
        const resetAt = parseThrottleReset(res, body) ?? now + 60_000;
        const waitMs = Math.min(Math.max(resetAt - now, 1000) + 1000, MAX_THROTTLE_WAIT_MS);
        this.onEvent({ type: "throttled", resetAt, waitMs });
        if (consecutiveThrottles >= this.maxConsecutiveThrottles) {
          throw new RateLimitError(`Throttled ${consecutiveThrottles} times in a row, stopping`);
        }
        this.limiter.pauseUntil(now + waitMs);
        continue;
      }
      consecutiveThrottles = 0;

      if (res.status >= 500) {
        if (attempt >= this.maxRetries) throw new ApiError(`Server error ${res.status}`, res.status);
        await this.backoff(++attempt, `HTTP ${res.status}`);
        continue;
      }
      if (!res.ok) throw new ApiError(`Request failed with ${res.status}`, res.status);

      try {
        return JSON.parse(body);
      } catch {
        throw new ApiError("Response is not valid JSON", res.status);
      }
    }
  }

  private async backoff(attempt: number, reason: string): Promise<void> {
    this.stats.retries += 1;
    this.onEvent({ type: "retry", attempt, reason });
    await this.clock.sleep(1000 * 2 ** (attempt - 1));
  }
}
