/*
 * 환경 변수에서 서버 설정을 읽는다.
 *
 * 비밀 값(POSTBACK_HMAC_KEY, ADMIN_TOKEN)은 있는지 여부만 로그에 남기고 값은 어디에도 찍지 않는다.
 * ALLOWED_UNIT_IDS와 CURRENCY_MAP은 기본값이 비어 있다. 설정하지 않으면 포스트백을 적립하지 않고 거절해,
 * 설정을 빠뜨린 채 띄워도 아무 유닛·재화나 적립되지 않게 한다.
 * 대응표는 일반 객체라 currency_id가 "toString"·"__proto__" 같은 기본 속성 이름이면 프로토타입 값이 잡힌다.
 * 그래서 Object.fromEntries로 만들고(자기 속성 "__proto__"도 그대로 둔다) gameCurrencyOf로 자기 속성만 찾는다.
 * MAX_CURRENCY_COUNT는 포스트백(적립함 항목) 하나의 개수 상한이다. 위쪽 끝은 Android 샘플 앱이 항목 하나의
 * 개수를 Int(32비트)로 받는 데 맞췄다. 앱은 여러 항목을 더한 합계와 잔액을 Long으로 다룬다.
 */
import path from "node:path";

export const GAME_CURRENCIES = ["fuel", "gem", "basket"] as const;
export type GameCurrency = (typeof GAME_CURRENCIES)[number];

const MAX_PORT = 65_535;
const MAX_INT32 = 2_147_483_647;
export const DEFAULT_MAX_CURRENCY_COUNT = 1_000_000;

export type Config = {
  port: number;
  maxCurrencyCount: number;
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
  const entries: [string, GameCurrency][] = [];
  for (const [currencyId, gameCurrency] of Object.entries(parsed)) {
    if (!isGameCurrency(gameCurrency)) {
      throw new Error(
        `CURRENCY_MAP의 ${currencyId} 값은 ${GAME_CURRENCIES.join("|")} 중 하나여야 합니다`,
      );
    }
    entries.push([currencyId, gameCurrency]);
  }
  return Object.fromEntries(entries);
}

export function gameCurrencyOf(
  map: Record<string, GameCurrency>,
  currencyId: string,
): GameCurrency | undefined {
  return Object.hasOwn(map, currencyId) ? map[currencyId] : undefined;
}

function parseList(raw: string | undefined): string[] {
  if (raw === undefined) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

function parsePositiveInteger(
  name: string,
  raw: string | undefined,
  defaultValue: number,
  max: number,
): number {
  if (raw === undefined || raw.trim() === "") return defaultValue;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0 || value > max) {
    throw new Error(`${name}는 1 이상 ${max} 이하 정수여야 합니다: ${raw}`);
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const dataDir = env.DATA_DIR?.trim() || "./data";
  return {
    port: parsePositiveInteger("PORT", env.PORT, 8080, MAX_PORT),
    maxCurrencyCount: parsePositiveInteger(
      "MAX_CURRENCY_COUNT",
      env.MAX_CURRENCY_COUNT,
      DEFAULT_MAX_CURRENCY_COUNT,
      MAX_INT32,
    ),
    dbPath: path.join(dataDir, "rewards.db"),
    postbackHmacKey: env.POSTBACK_HMAC_KEY ?? "",
    adminToken: env.ADMIN_TOKEN ?? "",
    allowedUnitIds: parseList(env.ALLOWED_UNIT_IDS),
    currencyMap: parseCurrencyMap(env.CURRENCY_MAP),
    logLevel: env.LOG_LEVEL === "silent" ? "silent" : "info",
  };
}
