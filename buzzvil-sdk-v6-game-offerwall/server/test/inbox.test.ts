import { describe, expect, it } from "vitest";
import {
  OTHER_USER_ID,
  sendSignedPostback,
  setup,
  USER_ID,
} from "./helpers.js";

type App = ReturnType<typeof setup>["app"];
type Item = { id: number; currency: string; amount: number };

const CLAIM_ID = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const OTHER_CLAIM_ID = "9b2f1c3a-0d4e-4f5a-8b6c-7d8e9f0a1b2c";

function userPath(userId: string): string {
  return `/api/users/${encodeURIComponent(userId)}`;
}

function claim(app: App, userId: string, body: unknown) {
  return app.request(`${userPath(userId)}/inbox/claim`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function claimedOf(res: Response): Promise<[number, string, number][]> {
  const body = (await res.json()) as { claimed: Item[] };
  return body.claimed.map((i) => [i.id, i.currency, i.amount]);
}

describe("적립함", () => {
  it("아직 가져가지 않은 적립 목록을 돌려준다", async () => {
    const { app } = setup();
    await sendSignedPostback(app, {
      transaction_id: "tx-a",
      currency_id: "1002",
      currency_count: "2",
    });

    const res = await app.request(`${userPath(USER_ID)}/inbox`);

    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Item[] };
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

    const res = await claim(app, USER_ID, { claimId: CLAIM_ID, ids: [1, 2] });

    expect(res.status).toBe(200);
    expect(await claimedOf(res)).toEqual([
      [1, "fuel", 3],
      [2, "basket", 4],
    ]);
    expect(ledger.inbox(USER_ID)).toEqual([]);
  });

  it("같은 claimId로 다시 claim하면 처음 가져간 항목을 그대로 다시 돌려준다", async () => {
    const { app } = setup();
    await sendSignedPostback(app, { transaction_id: "tx-a" });
    await claim(app, USER_ID, { claimId: CLAIM_ID, ids: [1] });

    const retried = await claim(app, USER_ID, { claimId: CLAIM_ID, ids: [1] });

    expect(retried.status).toBe(200);
    expect(await claimedOf(retried)).toEqual([[1, "fuel", 3]]);
  });

  it("같은 claimId를 다시 보내면 그사이 새로 적립된 항목은 섞지 않고 적립함에 남긴다", async () => {
    const { app, ledger } = setup();
    await sendSignedPostback(app, { transaction_id: "tx-a" });
    await claim(app, USER_ID, { claimId: CLAIM_ID, ids: [1] });
    await sendSignedPostback(app, {
      transaction_id: "tx-b",
      currency_id: "1002",
      currency_count: "5",
    });

    const retried = await claim(app, USER_ID, {
      claimId: CLAIM_ID,
      ids: [1, 2],
    });

    expect(await claimedOf(retried)).toEqual([[1, "fuel", 3]]);
    expect(ledger.inbox(USER_ID).map((i) => i.id)).toEqual([2]);
  });

  it("이미 다른 claimId로 가져간 항목은 새 claimId로 다시 가져가지 못한다", async () => {
    const { app } = setup();
    await sendSignedPostback(app);
    await claim(app, USER_ID, { claimId: CLAIM_ID, ids: [1] });

    const second = await claim(app, USER_ID, {
      claimId: OTHER_CLAIM_ID,
      ids: [1],
    });

    expect(await second.json()).toEqual({ claimed: [] });
  });

  it("다른 사용자 id로는 남의 항목을 claim하지 못한다", async () => {
    const { app, ledger } = setup();
    await sendSignedPostback(app);

    const res = await claim(app, OTHER_USER_ID, {
      claimId: CLAIM_ID,
      ids: [1],
    });

    expect(await res.json()).toEqual({ claimed: [] });
    expect(ledger.inbox(USER_ID).map((i) => i.id)).toEqual([1]);
  });

  it("다른 사용자가 쓴 claimId를 보내면 409를 돌려주고 그 사용자의 항목을 돌려주지 않는다", async () => {
    const { app } = setup();
    await sendSignedPostback(app);
    await claim(app, USER_ID, { claimId: CLAIM_ID, ids: [1] });

    const res = await claim(app, OTHER_USER_ID, {
      claimId: CLAIM_ID,
      ids: [1],
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "claim_id_in_use" });
  });

  it("claimId가 없으면 400을 돌려주고 항목을 가져가지 않는다", async () => {
    const { app, ledger } = setup();
    await sendSignedPostback(app);

    const res = await claim(app, USER_ID, { ids: [1] });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_claim_request" });
    expect(ledger.inbox(USER_ID).map((i) => i.id)).toEqual([1]);
  });

  it("claim 도중 오류가 나면 가져간 표시를 되돌려 항목이 적립함에 남는다", async () => {
    const { app, ledger } = setup();
    await sendSignedPostback(app);
    const unbindable = {} as unknown as number;

    expect(() => ledger.claim(USER_ID, CLAIM_ID, [1, unbindable])).toThrow();

    expect(ledger.inbox(USER_ID).map((i) => i.id)).toEqual([1]);
  });

  it("claim 도중 오류가 나면 claimId 기록도 남기지 않아 그 claimId가 누구에게도 묶이지 않는다", async () => {
    const { app, ledger } = setup();
    await sendSignedPostback(app);
    const unbindable = {} as unknown as number;

    expect(() => ledger.claim(USER_ID, CLAIM_ID, [unbindable])).toThrow();
    const reusedByOther = ledger.claim(OTHER_USER_ID, CLAIM_ID, []);

    expect(reusedByOther).toEqual({ ok: true, items: [] });
  });

  it("NUL 문자가 든 계정 id도 자기 claimId로 다시 물으면 같은 항목을 돌려준다", async () => {
    const { app } = setup();
    const userId = "player\u0000one";
    await sendSignedPostback(app, { user_id: userId });

    const first = await claim(app, userId, { claimId: CLAIM_ID, ids: [1] });
    const retried = await claim(app, userId, { claimId: CLAIM_ID, ids: [1] });

    expect(await claimedOf(first)).toEqual([[1, "fuel", 3]]);
    expect(retried.status).toBe(200);
    expect(await claimedOf(retried)).toEqual([[1, "fuel", 3]]);
  });

  it("ids가 양의 정수 배열이 아니면 400을 돌려준다", async () => {
    const { app } = setup();

    const res = await claim(app, USER_ID, { claimId: CLAIM_ID, ids: ["1"] });

    expect(res.status).toBe(400);
  });

  it("ids가 100개를 넘으면 400을 돌려준다", async () => {
    const { app } = setup();
    const ids = Array.from({ length: 101 }, (_, i) => i + 1);

    const res = await claim(app, USER_ID, { claimId: CLAIM_ID, ids });

    expect(res.status).toBe(400);
  });

  it("claim 본문이 8KiB를 넘으면 413을 돌려준다", async () => {
    const { app } = setup();

    const res = await claim(app, USER_ID, {
      claimId: CLAIM_ID,
      ids: [1],
      padding: "x".repeat(8 * 1024),
    });

    expect(res.status).toBe(413);
  });

  it("256자인 사용자 id는 400을 돌려준다", async () => {
    const { app } = setup();

    const res = await app.request(`${userPath("a".repeat(256))}/inbox`);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid_user_id" });
  });

  it("255자인 한글 사용자 id는 바이트가 255를 넘어도 받는다", async () => {
    const { app } = setup();

    const res = await app.request(`${userPath("가".repeat(255))}/inbox`);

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

      const inbox = await app.request(`${userPath(userId)}/inbox`);
      const claimed = await claim(app, userId, { claimId: CLAIM_ID, ids: [1] });

      expect(postback.status).toBe(200);
      const inboxBody = (await inbox.json()) as { items: Item[] };
      expect(inboxBody.items.map((i) => i.id)).toEqual([1]);
      expect(await claimedOf(claimed)).toEqual([[1, "fuel", 3]]);
    },
  );
});
