/*
 * 버즈빌 포스트백 서명(c) 확인.
 *
 * c = hex(HMAC-SHA256(HMAC 키, "transaction_id:user_id:point:event_at:currency_id:currency_count")).
 * 단일 재화 포스트백은 앞 네 값만 쓰고, 다중 재화(게임 오퍼월)는 currency_id·currency_count가 뒤에 붙는다.
 * 키는 받은 글자 그대로 쓴다.
 *
 * 서명할 글은 값을 ":"로 잇기만 하므로, 값 안에 ":"가 있으면 같은 글을 다른 값 묶음으로 나눌 수 있다.
 * 예: 서명된 "T:alice:1:E:gem:1"을 transaction_id "T:alice", user_id "1", point "E", event_at ""로 보내도
 * 같은 글이 되어 서명이 맞고, 다른 사용자에게 새 거래로 적립된다. 그래서 ":"가 든 값은 서명과 상관없이 거절한다.
 *
 * 비교는 hex를 풀어 바이트끼리 timingSafeEqual로 해서, 응답 시간으로 서명을 한 글자씩 맞혀 보는 공격을 막는다.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

const SEPARATOR = ":";
const HEX_SHA256 = /^[0-9a-fA-F]{64}$/;

export const SIGNED_FIELDS = [
  "transaction_id",
  "user_id",
  "point",
  "event_at",
  "currency_id",
  "currency_count",
] as const;

export type SignedFields = Record<(typeof SIGNED_FIELDS)[number], string>;

export type SignatureCheck =
  | "ok"
  | "missing"
  | "malformed"
  | "ambiguous_field"
  | "mismatch";

export function signaturePayload(fields: SignedFields): string {
  return SIGNED_FIELDS.map((name) => fields[name]).join(SEPARATOR);
}

export function sign(key: string, fields: SignedFields): string {
  return createHmac("sha256", key)
    .update(signaturePayload(fields), "utf8")
    .digest("hex");
}

export function verifySignature(
  key: string,
  fields: SignedFields,
  c: string | undefined,
): SignatureCheck {
  if (c === undefined || c.trim() === "") return "missing";
  if (SIGNED_FIELDS.some((name) => fields[name].includes(SEPARATOR))) {
    return "ambiguous_field";
  }
  const given = c.trim();
  if (!HEX_SHA256.test(given)) return "malformed";
  const expected = Buffer.from(sign(key, fields), "hex");
  return timingSafeEqual(expected, Buffer.from(given, "hex"))
    ? "ok"
    : "mismatch";
}
