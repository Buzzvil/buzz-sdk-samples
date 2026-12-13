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

  it("256자인 사용자 id는 400을 돌려준다", async () => {
    const { app } = setup();

    const res = await app.request(`/api/users/${"a".repeat(256)}/inbox`);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_user_id" });
  });

  it("255자인 한글 사용자 id는 바이트가 255를 넘어도 받는다", async () => {
    const { app } = setup();

    const res = await app.request(
      `/api/users/${encodeURIComponent("가".repeat(255))}/inbox`,
    );

    expect(res.status).toBe(200);
  });

  it.each([
    ["':'", "kakao:12345"],
    ["'+'와 공백", "player+1 two"],
    ["'/'", "guild/42"],
    ["한글", "용사김철수"],
    ["'%'", "100%win"],
    ["'.'", "a.b..c"],
  ])(
    "%s가 든 사용자 id도 포스트백으로 적립한 보상을 적립함에서 보고 가져간다",
    async (_label, userId) => {
      const { app } = setup();
      const postback = await sendSignedPostback(app, { user_id: userId });

      const inbox = await app.request(
        `/api/users/${encodeURIComponent(userId)}/inbox`,
      );
      const claimed = await claim(app, encodeURIComponent(userId), [1]);

      expect(postback.status).toBe(200);
      const inboxBody = (await inbox.json()) as { items: { id: number }[] };
      expect(inboxBody.items.map((i) => i.id)).toEqual([1]);
      const claimedBody = (await claimed.json()) as {
        claimed: { amount: number }[];
      };
      expect(claimedBody.claimed.map((i) => i.amount)).toEqual([3]);
    },
  );
});
