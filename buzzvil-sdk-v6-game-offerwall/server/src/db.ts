/*
 * SQLite 적립 장부. Node 내장 node:sqlite를 써서 네이티브 빌드 없이 돈다.
 *
 * - postbacks: 받은 포스트백과 처리 결과. 연동 확인용.
 *   서명을 확인한 포스트백만 원문(서명 c는 뺀다)을 남기고, 나머지는 결과·시각·본문 크기만 남긴다.
 * - credits: 적립 한 건 = 포스트백 한 건. transaction_id UNIQUE가 같은 포스트백의 두 번 적립을 막는다.
 *   claim_id가 비어 있으면 앱이 아직 가져가지 않은 항목(적립함)이다.
 * - claims: 앱이 보낸 claim 요청 하나. 앱이 claim_id를 만들어 보내고, 같은 claim_id로 다시 오면
 *   그때 가져간 항목을 그대로 다시 돌려준다. 응답을 받기 전에 앱이 꺼져도 다시 물어 지급을 마칠 수 있다.
 *   claim_id의 주인은 SQL 안에서 비교한다. Node 22의 node:sqlite는 TEXT를 읽을 때 NUL 문자에서 잘라,
 *   읽어 온 user_id를 JS에서 비교하면 NUL이 든 계정 id가 자기 claim을 다시 묻지 못한다.
 * 시각은 ISO 8601 UTC 문자열로 둔다. event_at은 버즈빌이 보낸 값(UNIX 초)을 그대로 둔다.
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { GameCurrency } from "./config.js";

export type PostbackResult =
  | "credited"
  | "duplicate"
  | "bad_request"
  | "rejected_unit"
  | "rejected_no_key"
  | "rejected_signature"
  | "unknown_currency"
  | "count_over_limit";

export type PostbackLogInput = {
  bodyBytes: number;
  transactionId: string | null;
  userId: string | null;
  raw: Record<string, string> | null;
  signatureCheck: string;
  result: PostbackResult;
  httpStatus: number;
};

export type PostbackLogRow = PostbackLogInput & {
  id: number;
  receivedAt: string;
};

export type CreditInput = {
  transactionId: string;
  userId: string;
  currency: GameCurrency;
  amount: number;
  sourceCurrencyId: string;
  title: string;
  unitId: string;
  eventAt: string;
};

export type InboxItem = {
  id: number;
  currency: GameCurrency;
  amount: number;
  title: string;
  eventAt: string;
  creditedAt: string;
};

export type ClaimResult =
  | { ok: true; items: InboxItem[] }
  | { ok: false; reason: "claim_id_in_use" };

type InboxRow = {
  id: number;
  currency: GameCurrency;
  amount: number;
  title: string;
  event_at: string;
  credited_at: string;
};

const INBOX_COLUMNS = "id, currency, amount, title, event_at, credited_at";

function toInboxItem(r: InboxRow): InboxItem {
  return {
    id: r.id,
    currency: r.currency,
    amount: r.amount,
    title: r.title,
    eventAt: r.event_at,
    creditedAt: r.credited_at,
  };
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS postbacks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  received_at TEXT NOT NULL,
  body_bytes INTEGER NOT NULL,
  transaction_id TEXT,
  user_id TEXT,
  raw_json TEXT,
  signature_check TEXT NOT NULL,
  result TEXT NOT NULL,
  http_status INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS claims (
  claim_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  claimed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  transaction_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  currency TEXT NOT NULL,
  amount INTEGER NOT NULL,
  source_currency_id TEXT NOT NULL,
  title TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  event_at TEXT NOT NULL,
  credited_at TEXT NOT NULL,
  claim_id TEXT REFERENCES claims(claim_id)
);
CREATE INDEX IF NOT EXISTS idx_credits_user_claim ON credits(user_id, claim_id);
CREATE INDEX IF NOT EXISTS idx_credits_claim ON credits(claim_id);
`;

type Clock = () => Date;

export class Ledger {
  private readonly db: DatabaseSync;
  private readonly now: Clock;

  constructor(dbPath: string, now: Clock = () => new Date()) {
    if (dbPath !== ":memory:") {
      mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.now = now;
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.db.exec(SCHEMA);
  }

  close(): void {
    this.db.close();
  }

  ping(): boolean {
    const row = this.db.prepare("SELECT 1 AS ok").get() as
      | { ok: number }
      | undefined;
    return row?.ok === 1;
  }

  logPostback(input: PostbackLogInput): void {
    this.db
      .prepare(
        `INSERT INTO postbacks
          (received_at, body_bytes, transaction_id, user_id, raw_json, signature_check, result, http_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        this.now().toISOString(),
        input.bodyBytes,
        input.transactionId,
        input.userId,
        input.raw === null ? null : JSON.stringify(input.raw),
        input.signatureCheck,
        input.result,
        input.httpStatus,
      );
  }

  recentPostbacks(limit: number): PostbackLogRow[] {
    const rows = this.db
      .prepare(
        `SELECT id, received_at, body_bytes, transaction_id, user_id, raw_json, signature_check, result, http_status
         FROM postbacks ORDER BY id DESC LIMIT ?`,
      )
      .all(limit) as Array<{
      id: number;
      received_at: string;
      body_bytes: number;
      transaction_id: string | null;
      user_id: string | null;
      raw_json: string | null;
      signature_check: string;
      result: PostbackResult;
      http_status: number;
    }>;
    return rows.map((r) => ({
      id: r.id,
      receivedAt: r.received_at,
      bodyBytes: r.body_bytes,
      transactionId: r.transaction_id,
      userId: r.user_id,
      raw:
        r.raw_json === null
          ? null
          : (JSON.parse(r.raw_json) as Record<string, string>),
      signatureCheck: r.signature_check,
      result: r.result,
      httpStatus: r.http_status,
    }));
  }

  insertCreditIfNew(input: CreditInput): boolean {
    const info = this.db
      .prepare(
        `INSERT INTO credits
          (transaction_id, user_id, currency, amount, source_currency_id, title, unit_id, event_at, credited_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(transaction_id) DO NOTHING`,
      )
      .run(
        input.transactionId,
        input.userId,
        input.currency,
        input.amount,
        input.sourceCurrencyId,
        input.title,
        input.unitId,
        input.eventAt,
        this.now().toISOString(),
      );
    return Number(info.changes) === 1;
  }

  inbox(userId: string): InboxItem[] {
    const rows = this.db
      .prepare(
        `SELECT ${INBOX_COLUMNS}
         FROM credits WHERE user_id = ? AND claim_id IS NULL ORDER BY id`,
      )
      .all(userId) as InboxRow[];
    return rows.map(toInboxItem);
  }

  claim(userId: string, claimId: string, ids: number[]): ClaimResult {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = this.claimInTransaction(userId, claimId, ids);
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  private claimInTransaction(
    userId: string,
    claimId: string,
    ids: number[],
  ): ClaimResult {
    const existing = this.db
      .prepare("SELECT user_id = ? AS same_user FROM claims WHERE claim_id = ?")
      .get(userId, claimId) as { same_user: number } | undefined;
    if (existing !== undefined && existing.same_user !== 1) {
      return { ok: false, reason: "claim_id_in_use" };
    }
    if (existing === undefined) {
      this.db
        .prepare(
          "INSERT INTO claims (claim_id, user_id, claimed_at) VALUES (?, ?, ?)",
        )
        .run(claimId, userId, this.now().toISOString());
      const take = this.db.prepare(
        `UPDATE credits SET claim_id = ?
         WHERE id = ? AND user_id = ? AND claim_id IS NULL`,
      );
      for (const id of ids) take.run(claimId, id, userId);
    }
    const rows = this.db
      .prepare(
        `SELECT ${INBOX_COLUMNS} FROM credits WHERE claim_id = ? ORDER BY id`,
      )
      .all(claimId) as InboxRow[];
    return { ok: true, items: rows.map(toInboxItem) };
  }
}
