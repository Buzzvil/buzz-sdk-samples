/*
 * 환경 변수에서 서버 설정을 읽는다.
 *
 * 비밀 값(POSTBACK_HMAC_KEY, ADMIN_TOKEN)은 있는지 여부만 로그에 남기고 값은 어디에도 찍지 않는다.
 * ALLOWED_UNIT_IDS와 CURRENCY_MAP은 기본값이 비어 있다. 설정하지 않으면 포스트백을 적립하지 않고 거절해,
 * 설정을 빠뜨린 채 띄워도 아무 유닛·재화나 적립되지 않게 한다.
 */
import path from "node:path";

export const GAME_CURRENCIES = ["fuel", "gem", "basket"] as const;
export type GameCurrency = (typeof GAME_CURRENCIES)[number];

export type Config = {
  port: number;
  dbPath: string;
  postbackHmacKey: string;
  adminToken: string;
  allowedUnitIds: string[];
  currencyMap: Record<string, GameCurrency>;
  logLevel: "info" | "silent";
};

function isGameCurrency(value: unknown): value is GameCurrency {
  return (
    typeof value === "string" &&
    (GAME_CURRENCIES as readonly string[]).includes(value)
  );
}

export function parseCurrencyMap(
  raw: string | undefined,
): Record<string, GameCurrency> {
  if (raw === undefined || raw.trim() === "") return {};
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("CURRENCY_MAP은 JSON 객체여야 합니다");
  }
  const map: Record<string, GameCurrency> = {};
  for (const [currencyId, gameCurrency] of Object.entries(parsed)) {
    if (!isGameCurrency(gameCurrency)) {
      throw new Error(
        `CURRENCY_MAP의 ${currencyId} 값은 ${GAME_CURRENCIES.join("|")} 중 하나여야 합니다`,
      );
    }
    map[currencyId] = gameCurrency;
  }
  return map;
}

function parseList(raw: string | undefined): string[] {
  if (raw === undefined) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

function parsePort(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return 8080;
  const port = Number(raw);
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`PORT가 양의 정수가 아닙니다: ${raw}`);
  }
  return port;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = env.DATA_DIR?.trim() || "./data";
  return {
    port: parsePort(env.PORT),
    dbPath: path.join(dataDir, "rewards.db"),
    postbackHmacKey: env.POSTBACK_HMAC_KEY ?? "",
    adminToken: env.ADMIN_TOKEN ?? "",
    allowedUnitIds: parseList(env.ALLOWED_UNIT_IDS),
    currencyMap: parseCurrencyMap(env.CURRENCY_MAP),
    logLevel: env.LOG_LEVEL === "silent" ? "silent" : "info",
  };
}
