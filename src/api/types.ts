export type ServerId = "europe" | "west" | "east";

export const SERVER_HOSTS: Readonly<Record<ServerId, string>> = {
  europe: "https://europe.albion-online-data.com",
  west: "https://west.albion-online-data.com",
  east: "https://east.albion-online-data.com",
};

/** Prices as returned by /stats/prices, with dates converted to epoch milliseconds (UTC). */
export interface PriceRow {
  itemId: string;
  city: string;
  quality: number;
  sellMin: number;
  sellMinDate: number | null;
  sellMax: number;
  sellMaxDate: number | null;
  buyMin: number;
  buyMinDate: number | null;
  buyMax: number;
  buyMaxDate: number | null;
}

export interface HistoryPoint {
  itemCount: number;
  avgPrice: number;
  timestamp: number;
}

export interface HistorySeries {
  itemId: string;
  location: string;
  quality: number;
  data: HistoryPoint[];
}

export type TimeScale = 1 | 6 | 24;

export interface ClientStats {
  requests: number;
  retries: number;
  throttled: number;
  bytes: number;
}
