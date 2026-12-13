import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signaturePayload, verifySignature } from "../src/signature.js";
import { signWith } from "./helpers.js";

const KEY = "test-only-fake-hmac-key";
const fields = {
  transaction_id: "tx-0001",
  user_id: "user-1",
  point: "0",
  event_at: "1765594800",
  currency_id: "1002",
  currency_count: "5",
};

describe("서명 확인", () => {
  it("서명할 글은 여섯 값을 정해진 순서대로 ':'로 잇는다", () => {
    expect(signaturePayload(fields)).toBe("tx-0001:user-1:0:1765594800:1002:5");
  });

  it("Python hmac.new(key, msg, sha256).hexdigest()로 따로 만든 서명을 맞다고 본다", () => {
    const fromPython =
      "6fe62356043935b0f9a7b1d39d8160909a1cdceac498ad86dcb354a22dfa2025";
    expect(verifySignature(KEY, fields, fromPython)).toBe("ok");
  });

  it("같은 키로 만든 hex 서명은 맞다고 본다", () => {
    expect(verifySignature(KEY, fields, signWith(KEY, fields))).toBe("ok");
  });

  it("대문자 hex 서명도 맞다고 본다", () => {
    expect(
      verifySignature(KEY, fields, signWith(KEY, fields).toUpperCase()),
    ).toBe("ok");
  });

  it("개수를 바꾸면 서명이 틀렸다고 본다", () => {
    const c = signWith(KEY, fields);

    expect(verifySignature(KEY, { ...fields, currency_count: "500" }, c)).toBe(
      "mismatch",
    );
  });

  it("재화를 바꾸면 서명이 틀렸다고 본다", () => {
    const c = signWith(KEY, fields);

    expect(verifySignature(KEY, { ...fields, currency_id: "1001" }, c)).toBe(
      "mismatch",
    );
  });

  it("단일 재화 형식(앞 네 값만)으로 만든 서명은 다중 재화 포스트백에서 틀렸다고 본다", () => {
    const fourFieldOnly = createHmac("sha256", KEY)
      .update("tx-0001:user-1:0:1765594800")
      .digest("hex");

    expect(verifySignature(KEY, fields, fourFieldOnly)).toBe("mismatch");
  });

  it("64자 hex가 아니면 형식이 틀렸다고 본다", () => {
    expect(verifySignature(KEY, fields, "not-a-signature")).toBe("malformed");
  });

  it("서명이 비어 있으면 없다고 본다", () => {
    expect(verifySignature(KEY, fields, "")).toBe("missing");
    expect(verifySignature(KEY, fields, undefined)).toBe("missing");
  });

  it("user_id에 ':'가 있어도 서명이 맞으면 받는다", () => {
    const withColon = { ...fields, user_id: "kakao:12345" };

    expect(verifySignature(KEY, withColon, signWith(KEY, withColon))).toBe(
      "ok",
    );
  });

  it.each([
    "transaction_id",
    "point",
    "event_at",
    "currency_id",
    "currency_count",
  ] as const)("%s에 ':'가 있으면 서명이 맞아도 거절한다", (name) => {
    const withColon = { ...fields, [name]: `${fields[name]}:x` };

    expect(verifySignature(KEY, withColon, signWith(KEY, withColon))).toBe(
      "ambiguous_field",
    );
  });
});
