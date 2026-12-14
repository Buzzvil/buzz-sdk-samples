/*
 * HTTP 경로. 경로마다 요청·응답 모양은 README "실행하기"에 있다.
 * 적립함 경로에는 사용자 인증이 없다. 실제 서비스는 게임 로그인 세션으로 :id가 요청한 본인인지 확인해야 한다
 * (README "샘플이 하지 않는 것").
 * 400 응답의 error 값(invalid_user_id, invalid_json, invalid_claim_request)은 다시 보내도 결과가 같은 오류라
 * 앱이 이 값을 보고 저장해 둔 claim을 지운다. 값을 바꾸면 앱의 ClaimPolicy도 함께 바꾼다.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type Config, unitsWithoutKey } from "./config.js";
import type { Ledger } from "./db.js";
import type { Logger } from "./logger.js";
import { handlePostback } from "./postback.js";
import { isValidUserId } from "./user-id.js";

const KIB = 1024;
const POSTBACK_MAX_BYTES = 16 * KIB;
const CLAIM_MAX_BYTES = 8 * KIB;
const CLAIM_MAX_IDS = 100;
const CLAIM_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const ADMIN_DEFAULT_LIMIT = 20;
const ADMIN_MAX_LIMIT = 200;

export type AppDeps = {
  config: Config;
  ledger: Ledger;
  logger: Logger;
};

type ClaimRequest = { claimId: string; ids: number[] };

function tooLarge(c: Context) {
  return c.json({ error: "payload_too_large" }, 413);
}

function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

function isClaimRequest(value: unknown): value is ClaimRequest {
  if (typeof value !== "object" || value === null) return false;
  const { claimId, ids } = value as Record<string, unknown>;
  return (
    typeof claimId === "string" &&
    CLAIM_ID_PATTERN.test(claimId) &&
    Array.isArray(ids) &&
    ids.length <= CLAIM_MAX_IDS &&
    ids.every((v) => Number.isSafeInteger(v) && v > 0)
  );
}

export function createApp({ config, ledger, logger }: AppDeps): Hono {
  const app = new Hono();

  app.onError((err, c) => {
    logger.error({
      event: "unhandled_error",
      path: c.req.path,
      message: err.message,
    });
    return c.json({ error: "internal_error" }, 500);
  });

  app.get("/healthz", (c) => {
    const dbOk = ledger.ping();
    const hmacKeys = config.postbackHmacKeys;
    const postbackKeyConfigured =
      Object.keys(hmacKeys).length > 0 &&
      unitsWithoutKey(hmacKeys).length === 0;
    return c.json({ ok: dbOk, postbackKeyConfigured }, dbOk ? 200 : 503);
  });

  app.post(
    "/postback",
    bodyLimit({ maxSize: POSTBACK_MAX_BYTES, onError: tooLarge }),
    async (c) => {
      const bodyBytes = (await c.req.arrayBuffer()).byteLength;
      const fields: Record<string, string> = {};
      for (const [name, value] of Object.entries(await c.req.parseBody())) {
        if (typeof value === "string") fields[name] = value;
      }
      const outcome = handlePostback(
        { fields, bodyBytes },
        config,
        ledger,
        logger,
      );
      return c.text(
        outcome.status === 200 ? "OK" : outcome.result,
        outcome.status,
      );
    },
  );

  const users = new Hono();
  users.use("/:id/*", async (c, next) => {
    if (!isValidUserId(c.req.param("id") ?? "")) {
      return c.json({ error: "invalid_user_id" }, 400);
    }
    await next();
  });

  users.get("/:id/inbox", (c) =>
    c.json({ items: ledger.inbox(c.req.param("id")) }),
  );

  users.post(
    "/:id/inbox/claim",
    bodyLimit({ maxSize: CLAIM_MAX_BYTES, onError: tooLarge }),
    async (c) => {
      let body: unknown;
      try {
        body = await c.req.json();
      } catch {
        return c.json({ error: "invalid_json" }, 400);
      }
      if (!isClaimRequest(body)) {
        return c.json({ error: "invalid_claim_request" }, 400);
      }
      const result = ledger.claim(c.req.param("id"), body.claimId, body.ids);
      if (!result.ok) return c.json({ error: result.reason }, 409);
      return c.json({ claimed: result.items });
    },
  );
  app.route("/api/users", users);

  app.get("/admin/postbacks", (c) => {
    if (config.adminToken === "") return c.notFound();
    const auth = c.req.header("authorization") ?? "";
    const given = auth.startsWith("Bearer ")
      ? auth.slice("Bearer ".length)
      : "";
    if (!sameSecret(given, config.adminToken)) {
      return c.json({ error: "unauthorized" }, 401);
    }
    const requested = Number(c.req.query("limit") ?? ADMIN_DEFAULT_LIMIT);
    const limit = Number.isInteger(requested)
      ? Math.min(Math.max(requested, 1), ADMIN_MAX_LIMIT)
      : ADMIN_DEFAULT_LIMIT;
    return c.json({ postbacks: ledger.recentPostbacks(limit) });
  });

  return app;
}
