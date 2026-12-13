/*
 * HTTP 경로.
 *
 * - POST /postback: 버즈빌 포스트백(application/x-www-form-urlencoded).
 * - GET /api/users/:id/inbox, POST /api/users/:id/inbox/claim: 앱이 적립함을 보고 가져간다.
 *   이 샘플은 사용자 인증을 넣지 않았다. 실제 서비스는 게임 로그인 세션으로 :id가 요청한 본인인지 확인해야 한다(README "한계").
 * - GET /admin/postbacks: ADMIN_TOKEN이 있을 때만 열린다. Authorization: Bearer <토큰>.
 * - GET /healthz: 상태 확인.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { type Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Config } from "./config.js";
import type { Ledger } from "./db.js";
import type { Logger } from "./logger.js";
import { handlePostback } from "./postback.js";

const KIB = 1024;
const POSTBACK_MAX_BYTES = 16 * KIB;
const CLAIM_MAX_BYTES = 8 * KIB;
const CLAIM_MAX_IDS = 100;
const ADMIN_DEFAULT_LIMIT = 20;
const ADMIN_MAX_LIMIT = 200;
const USER_ID_PATTERN = /^[A-Za-z0-9._:@-]{1,255}$/;

export type AppDeps = {
  config: Config;
  ledger: Ledger;
  logger: Logger;
};

function tooLarge(c: Context) {
  return c.json({ error: "payload_too_large" }, 413);
}

function sameSecret(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

function isClaimIds(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= CLAIM_MAX_IDS &&
    value.every((v) => Number.isSafeInteger(v) && v > 0)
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
    return c.json(
      { ok: dbOk, postbackKeyConfigured: config.postbackHmacKey !== "" },
      dbOk ? 200 : 503,
    );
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
    if (!USER_ID_PATTERN.test(c.req.param("id") ?? "")) {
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
      const ids = (body as { ids?: unknown } | null)?.ids;
      if (!isClaimIds(ids)) {
        return c.json(
          { error: "ids는 양의 정수 배열(최대 100개)이어야 합니다" },
          400,
        );
      }
      return c.json({ claimed: ledger.claimUnclaimed(c.req.param("id"), ids) });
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
