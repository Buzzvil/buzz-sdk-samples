import { describe, expect, it } from "vitest";
import {
  OTHER_USER_ID,
  sendSignedPostback,
  setup,
  USER_ID,
} from "./helpers.js";

function claim(
  app: ReturnType<typeof setup>["app"],
  userId: string,
  ids: unknown,
) {
  return app.request(`/api/users/${userId}/inbox/claim`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids }),
  });
}

describe("적립함", () => {
  it("아직 가져가지 않은 적립 목록을 돌려준다", async () => {
    const { app } = setup();
    await sendSignedPostback(app, {
      transaction_id: "tx-a",
      currency_id: "1002",
      currency_count: "2",
    });

    const res = await app.request(`/api/users/${USER_ID}/inbox`);

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      items: { id: number; currency: string; amount: number }[];
    };
    expect(body.items.map((i) => [i.id, i.currency, i.amount])).toEqual([
      [1, "gem", 2],
    ]);
  });

  it("claim하면 가져간 항목을 돌려주고 적립함에서 뺀다", async () => {
    const { app, ledger } = setup();
    await sendSignedPostback(app, { transaction_id: "tx-a" });
    await sendSignedPostback(app, {
      transaction_id: "tx-b",
      currency_id: "1003",
      currency_count: "4",
    });

    const res = await claim(app, USER_ID, [1, 2]);

    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      claimed: { currency: string; amount: number }[];
    };
    expect(body.claimed.map((i) => [i.currency, i.amount])).toEqual([
      ["fuel", 3],
      ["basket", 4],
    ]);
    expect(ledger.inbox(USER_ID)).toEqual([]);
  });

  it("같은 항목을 두 번 claim하면 두 번째는 빈 목록을 돌려준다", async () => {
    const { app } = setup();
    await sendSignedPostback(app);
    await claim(app, USER_ID, [1]);

    const second = await claim(app, USER_ID, [1]);

    expect(await second.json()).toEqual({ claimed: [] });
  });

  it("다른 사용자 id로는 남의 항목을 claim하지 못한다", async () => {
    const { app, ledger } = setup();
    await sendSignedPostback(app);

    const res = await claim(app, OTHER_USER_ID, [1]);

    expect(await res.json()).toEqual({ claimed: [] });
    expect(ledger.inbox(USER_ID).length).toBe(1);
  });

  it("ids가 양의 정수 배열이 아니면 400을 돌려준다", async () => {
    const { app } = setup();

    const res = await claim(app, USER_ID, ["1"]);

    expect(res.status).toBe(400);
  });

  it("허용하지 않은 글자가 든 사용자 id는 400을 돌려준다", async () => {
    const { app } = setup();

    const res = await app.request(
      `/api/users/${encodeURIComponent("a b")}/inbox`,
    );

    expect(res.status).toBe(400);
  });

  it("':'가 든 사용자 id도 자기 적립함을 받아 간다", async () => {
    const { app } = setup();
    const userId = "kakao:12345";
    await sendSignedPostback(app, { user_id: userId });

    const res = await claim(app, encodeURIComponent(userId), [1]);

    const body = (await res.json()) as { claimed: { amount: number }[] };
    expect(body.claimed.map((i) => i.amount)).toEqual([3]);
  });
});
