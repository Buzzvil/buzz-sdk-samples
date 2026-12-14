import { createHmac } from "node:crypto";
import { createApp } from "../src/app.js";
import type { Config } from "../src/config.js";
import { Ledger } from "../src/db.js";
import { createLogger } from "../src/logger.js";

export const TEST_KEY = "test-only-fake-hmac-key";
export const TEST_ADMIN_TOKEN = "test-only-fake-admin-token";
export const USER_ID = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
export const OTHER_USER_ID = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
export const TEST_UNIT_ID = "100000000000001";
export const FIXED_NOW = new Date("2026-12-13T03:00:00.000Z");

export function setup(overrides: Partial<Config> = {}) {
  const config: Config = {
    port: 0,
    maxCurrencyCount: 1_000_000,
    dbPath: ":memory:",
    postbackHmacKey: TEST_KEY,
    adminToken: TEST_ADMIN_TOKEN,
    allowedUnitIds: [TEST_UNIT_ID],
    currencyMap: { "1001": "fuel", "1002": "gem", "1003": "basket" },
    logLevel: "silent",
    ...overrides,
  };
  const ledger = new Ledger(":memory:", () => FIXED_NOW);
  const app = createApp({ config, ledger, logger: createLogger("silent") });
  return { app, ledger, config };
}

export type PostbackParams = Record<string, string>;

export function postbackParams(
  overrides: Partial<PostbackParams> = {},
): PostbackParams {
  return {
    user_id: USER_ID,
    point: "0",
    transaction_id: "tx-0001",
    event_at: "1765594800",
    unit_id: TEST_UNIT_ID,
    action_type: "a",
    revenue_type: "cpi",
    campaign_id: "98765",
    title: "퍼즐 게임 설치하고 3단계 깨기",
    extra: "{}",
    currency_id: "1001",
    currency_count: "3",
    ...overrides,
  };
}

export function signWith(key: string, p: PostbackParams): string {
  const message = [
    p.transaction_id,
    p.user_id,
    p.point,
    p.event_at,
    p.currency_id,
    p.currency_count,
  ].join(":");
  return createHmac("sha256", key).update(message, "utf8").digest("hex");
}

export function sign(p: PostbackParams): string {
  return signWith(TEST_KEY, p);
}

export function sendPostback(
  app: ReturnType<typeof setup>["app"],
  p: PostbackParams,
  c?: string,
) {
  const fields = c === undefined ? p : { ...p, c };
  return app.request("/postback", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
}

export async function sendSignedPostback(
  app: ReturnType<typeof setup>["app"],
  overrides: Partial<PostbackParams> = {},
) {
  const p = postbackParams(overrides);
  return sendPostback(app, p, sign(p));
}
