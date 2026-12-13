import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createLogger } from "../src/logger.js";
import {
  postbackParams,
  sendPostback,
  sendSignedPostback,
  setup,
  sign,
  signWith,
  TEST_ADMIN_TOKEN,
  USER_ID,
} from "./helpers.js";

describe("포스트백 적립", () => {
  it("서명이 맞으면 대응표의 게임 재화로 적립하고 200 OK를 돌려준다", async () => {
    const { app, ledger } = setup();

    const res = await sendSignedPostback(app);

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("OK");
    expect(ledger.inbox(USER_ID)).toEqual([
      {
        id: 1,
        currency: "fuel",
        amount: 3,
        title: "퍼즐 게임 설치하고 3단계 깨기",
        eventAt: "1765594800",
        creditedAt: "2026-12-13T03:00:00.000Z",
      },
    ]);
  });

  it("대응표대로 세 재화를 연료·보석·바구니로 나눠 적립한다", async () => {
    const { app, ledger } = setup();

    await sendSignedPostback(app, {
      transaction_id: "tx-a",
      currency_id: "1001",
      currency_count: "3",
    });
    await sendSignedPostback(app, {
      transaction_id: "tx-b",
      currency_id: "1002",
      currency_count: "1",
    });
    await sendSignedPostback(app, {
      transaction_id: "tx-c",
      currency_id: "1003",
      currency_count: "7",
    });

    expect(ledger.inbox(USER_ID).map((i) => [i.currency, i.amount])).toEqual([
      ["fuel", 3],
      ["gem", 1],
      ["basket", 7],
    ]);
  });

  it("같은 transaction_id가 다시 오면 한 번만 적립하고 다시 온 것에도 200을 돌려준다", async () => {
    const { app, ledger } = setup();

    const first = await sendSignedPostback(app);
    const second = await sendSignedPostback(app);

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(ledger.inbox(USER_ID).length).toBe(1);
    expect(ledger.recentPostbacks(2).map((r) => r.result)).toEqual([
      "duplicate",
      "credited",
    ]);
  });

  it("개수를 바꿔 보낸 포스트백은 서명이 틀려 403으로 거절하고 적립하지 않는다", async () => {
    const { app, ledger } = setup();
    const p = postbackParams();
    const signedForThree = sign(p);

    const res = await sendPostback(
      app,
      { ...p, currency_count: "300" },
      signedForThree,
    );

    expect(res.status).toBe(403);
    expect(ledger.inbox(USER_ID)).toEqual([]);
    expect(ledger.recentPostbacks(1)[0]).toMatchObject({
      result: "rejected_signature",
      signatureCheck: "mismatch",
    });
  });

  it("다른 키로 만든 서명은 403으로 거절한다", async () => {
    const { app, ledger } = setup();
    const p = postbackParams();

    const res = await sendPostback(app, p, signWith("another-fake-key", p));

    expect(res.status).toBe(403);
    expect(ledger.inbox(USER_ID)).toEqual([]);
  });

  it("서명 c가 없으면 403으로 거절한다", async () => {
    const { app, ledger } = setup();

    const res = await sendPostback(app, postbackParams());

    expect(res.status).toBe(403);
    expect(ledger.recentPostbacks(1)[0]?.signatureCheck).toBe("missing");
  });

  it("서명된 글을 ':'가 든 다른 값 묶음으로 나눠 보내면 서명이 맞아도 403으로 거절한다", async () => {
    const { app, ledger } = setup();
    const signedForAttacker = postbackParams({
      user_id: `attacker:${USER_ID}`,
    });
    const c = sign(signedForAttacker);
    const reSplit = {
      ...signedForAttacker,
      transaction_id: `${signedForAttacker.transaction_id}:attacker`,
      user_id: USER_ID,
    };
    expect(sign(reSplit)).toBe(c);

    const res = await sendPostback(app, reSplit, c);

    expect(res.status).toBe(403);
    expect(ledger.inbox(USER_ID)).toEqual([]);
    expect(ledger.recentPostbacks(1)[0]?.signatureCheck).toBe(
      "ambiguous_field",
    );
  });

  it("대응표에 없는 currency_id는 적립하지 않고 422로 돌려줘 버즈빌이 다시 보내게 한다", async () => {
    const { app, ledger } = setup();

    const res = await sendSignedPostback(app, { currency_id: "9999" });

    expect(res.status).toBe(422);
    expect(ledger.inbox(USER_ID)).toEqual([]);
    expect(ledger.recentPostbacks(1)[0]?.result).toBe("unknown_currency");
  });

  it("허용 목록에 없는 유닛은 서명이 맞아도 403으로 거절한다", async () => {
    const { app, ledger } = setup();

    const res = await sendSignedPostback(app, { unit_id: "200000000000002" });

    expect(res.status).toBe(403);
    expect(ledger.inbox(USER_ID)).toEqual([]);
    expect(ledger.recentPostbacks(1)[0]?.result).toBe("rejected_unit");
  });

  it("HMAC 키가 비어 있으면 503으로 돌려줘 키를 넣은 뒤 재시도 때 적립되게 한다", async () => {
    const { app, ledger } = setup({ postbackHmacKey: "" });

    const res = await sendSignedPostback(app);

    expect(res.status).toBe(503);
    expect(ledger.inbox(USER_ID)).toEqual([]);
  });

  it("currency_count가 양의 정수가 아니면 400으로 거절한다", async () => {
    const { app, ledger } = setup();

    const res = await sendSignedPostback(app, { currency_count: "-5" });

    expect(res.status).toBe(400);
    expect(ledger.inbox(USER_ID)).toEqual([]);
  });

  it("MAX_CURRENCY_COUNT를 넘는 개수는 422로 돌려주고, 상한을 올려 다시 시작하면 같은 포스트백 재시도에 적립한다", async () => {
    const { app, ledger, config } = setup({ maxCurrencyCount: 10 });
    const first = await sendSignedPostback(app, { currency_count: "11" });
    const restarted = createApp({
      config: { ...config, maxCurrencyCount: 20 },
      ledger,
      logger: createLogger("silent"),
    });

    const retried = await sendSignedPostback(restarted, {
      currency_count: "11",
    });

    expect([first.status, await first.text()]).toEqual([
      422,
      "count_over_limit",
    ]);
    expect(retried.status).toBe(200);
    expect(ledger.inbox(USER_ID).map((i) => i.amount)).toEqual([11]);
  });

  it("개수가 MAX_CURRENCY_COUNT와 같으면 적립한다", async () => {
    const { app, ledger } = setup({ maxCurrencyCount: 10 });

    const res = await sendSignedPostback(app, { currency_count: "10" });

    expect(res.status).toBe(200);
    expect(ledger.inbox(USER_ID).map((i) => i.amount)).toEqual([10]);
  });

  it("필수 필드 transaction_id가 없으면 400을 돌려준다", async () => {
    const { app } = setup();
    const { transaction_id: _omitted, ...p } = postbackParams();

    const res = await sendPostback(app, p, "a".repeat(64));

    expect(res.status).toBe(400);
  });

  it("기록한 원문에는 서명 값 c가 들어가지 않는다", async () => {
    const { app, ledger } = setup();
    const p = postbackParams();

    await sendPostback(app, p, sign(p));

    expect(Object.keys(ledger.recentPostbacks(1)[0]?.raw ?? {}).sort()).toEqual(
      Object.keys(p).sort(),
    );
  });
});

describe("포스트백 기록 조회", () => {
  it("토큰이 맞으면 최근 포스트백을 새것부터 돌려준다", async () => {
    const { app } = setup();
    await sendSignedPostback(app, { transaction_id: "tx-a" });
    await sendSignedPostback(app, { transaction_id: "tx-b" });

    const res = await app.request("/admin/postbacks?limit=1", {
      headers: { authorization: `Bearer ${TEST_ADMIN_TOKEN}` },
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      postbacks: { transactionId: string }[];
    };
    expect(body.postbacks.map((r) => r.transactionId)).toEqual(["tx-b"]);
  });

  it("토큰이 틀리면 401을 돌려준다", async () => {
    const { app } = setup();

    const res = await app.request("/admin/postbacks", {
      headers: { authorization: "Bearer wrong" },
    });

    expect(res.status).toBe(401);
  });

  it("ADMIN_TOKEN이 비어 있으면 경로를 숨겨 404를 돌려준다", async () => {
    const { app } = setup({ adminToken: "" });

    const res = await app.request("/admin/postbacks", {
      headers: { authorization: "Bearer " },
    });

    expect(res.status).toBe(404);
  });
});
