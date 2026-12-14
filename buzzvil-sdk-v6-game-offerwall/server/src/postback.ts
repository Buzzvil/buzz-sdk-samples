/*
 * 버즈빌 포스트백 처리.
 *
 * 버즈빌은 200·204·409를 적립 성공으로 보고, 그 밖의 응답이면 같은 transaction_id로 최대 5번 다시 보낸다
 * (1분, 10분, 1시간, 3시간, 24시간 간격). 그래서
 * - 이미 적립한 transaction_id가 다시 오면 적립하지 않고 200을 돌려준다.
 * - 대응표에 없는 currency_id, MAX_CURRENCY_COUNT를 넘는 개수는 422로 돌려준다.
 *   설정을 고쳐 다시 띄우면 다음 재시도 때 적립된다.
 * - POSTBACK_HMAC_KEYS에 없는 유닛은 403으로 거절한다.
 * - 표에 있지만 키가 비어 있으면 503으로 돌려준다. 키를 넣고 다시 시작하면 재시도 때 적립된다.
 * 적립할 값은 모두 서명으로 확인한 필드(user_id, currency_id, currency_count)에서만 가져온다.
 * 서명을 확인하지 못한 요청은 누구나 보낼 수 있어, 로그와 DB 모두 받은 값 없이 결과·본문 크기만 남긴다.
 */
import { type Config, ownValueOf } from "./config.js";
import type { Ledger, PostbackResult } from "./db.js";
import type { Logger } from "./logger.js";
import {
  SIGNED_FIELDS,
  type SignedFields,
  verifySignature,
} from "./signature.js";
import { isValidUserId } from "./user-id.js";

const REQUIRED_FIELDS = [...SIGNED_FIELDS, "unit_id"] as const;

export type PostbackStatus = 200 | 400 | 403 | 422 | 503;

export type PostbackOutcome = {
  status: PostbackStatus;
  result: PostbackResult;
};

export type PostbackConfig = Pick<
  Config,
  "postbackHmacKeys" | "currencyMap" | "maxCurrencyCount"
>;

export type PostbackRequest = {
  fields: Record<string, string>;
  bodyBytes: number;
};

function parsePositiveCount(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function handlePostback(
  { fields, bodyBytes }: PostbackRequest,
  config: PostbackConfig,
  ledger: Ledger,
  logger: Logger,
): PostbackOutcome {
  const { c, ...raw } = fields;

  const finish = (
    signatureCheck: string,
    outcome: PostbackOutcome,
    detail: Record<string, unknown> = {},
  ): PostbackOutcome => {
    const verified = signatureCheck === "ok";
    const log = {
      event: "postback",
      ...(verified && {
        transaction_id: raw.transaction_id,
        user_id: raw.user_id,
        unit_id: raw.unit_id,
        currency_id: raw.currency_id,
        currency_count: raw.currency_count,
      }),
      body_bytes: bodyBytes,
      signature: signatureCheck,
      result: outcome.result,
      status: outcome.status,
      ...detail,
    };
    if (outcome.status === 200) logger.info(log);
    else logger.warn(log);
    ledger.logPostback({
      bodyBytes,
      transactionId: verified ? (raw.transaction_id ?? null) : null,
      userId: verified ? (raw.user_id ?? null) : null,
      raw: verified ? raw : null,
      signatureCheck,
      result: outcome.result,
      httpStatus: outcome.status,
    });
    return outcome;
  };

  const missing = REQUIRED_FIELDS.filter((name) => (raw[name] ?? "") === "");
  if (missing.length > 0) {
    return finish(
      "not_checked",
      { status: 400, result: "bad_request" },
      { missing },
    );
  }

  const hmacKey = ownValueOf(config.postbackHmacKeys, raw.unit_id ?? "");
  if (hmacKey === undefined) {
    return finish("not_checked", { status: 403, result: "rejected_unit" });
  }

  if (hmacKey === "") {
    return finish("no_key", { status: 503, result: "rejected_no_key" });
  }

  const signed = Object.fromEntries(
    SIGNED_FIELDS.map((name) => [name, raw[name] ?? ""]),
  ) as SignedFields;
  const signatureCheck = verifySignature(hmacKey, signed, c);
  if (signatureCheck !== "ok") {
    return finish(signatureCheck, {
      status: 403,
      result: "rejected_signature",
    });
  }

  if (!isValidUserId(signed.user_id)) {
    return finish(
      signatureCheck,
      { status: 400, result: "bad_request" },
      { invalid: "user_id" },
    );
  }

  const amount = parsePositiveCount(signed.currency_count);
  if (amount === null) {
    return finish(
      signatureCheck,
      { status: 400, result: "bad_request" },
      { invalid: "currency_count" },
    );
  }
  if (amount > config.maxCurrencyCount) {
    return finish(
      signatureCheck,
      { status: 422, result: "count_over_limit" },
      { max_currency_count: config.maxCurrencyCount },
    );
  }

  const currency = ownValueOf(config.currencyMap, signed.currency_id);
  if (currency === undefined) {
    return finish(signatureCheck, { status: 422, result: "unknown_currency" });
  }

  const isNew = ledger.insertCreditIfNew({
    transactionId: signed.transaction_id,
    userId: signed.user_id,
    currency,
    amount,
    sourceCurrencyId: signed.currency_id,
    title: raw.title ?? "",
    unitId: raw.unit_id ?? "",
    eventAt: signed.event_at,
  });
  return finish(
    signatureCheck,
    { status: 200, result: isNew ? "credited" : "duplicate" },
    { game_currency: currency },
  );
}
