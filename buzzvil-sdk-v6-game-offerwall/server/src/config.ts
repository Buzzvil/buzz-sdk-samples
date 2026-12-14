/*
 * 환경 변수에서 서버 설정을 읽는다.
 *
 * 비밀 값(POSTBACK_HMAC_KEYS의 키, ADMIN_TOKEN)은 있는지 여부만 로그에 남기고 값은 어디에도 찍지 않는다.
 * JSON.parse 오류 메시지는 입력 일부를 보여 주므로, 설정 JSON을 읽다 실패하면 원문 없는 메시지로 바꿔 던진다.
 * POSTBACK_HMAC_KEYS는 유닛 id → HMAC 키 표다. 버즈빌은 HMAC 키를 유닛마다 등록하고, 보통 한 앱의 유닛은
 * 같은 키를 쓰지만 앱이 다르면 키가 다를 수 있다. 그래서 키를 유닛마다 받고, 표에 있는 유닛만 포스트백을 받는다.
 * POSTBACK_HMAC_KEYS와 CURRENCY_MAP은 기본값이 비어 있다. 설정하지 않으면 포스트백을 적립하지 않고 거절해,
 * 설정을 빠뜨린 채 띄워도 아무 유닛·재화나 적립되지 않게 한다.
 * 두 표는 일반 객체라 키가 "toString"·"__proto__" 같은 기본 속성 이름이면 프로토타입 값이 잡힌다.
 * 그래서 Object.fromEntries로 만들고(자기 속성 "__proto__"도 그대로 둔다) ownValueOf로 자기 속성만 찾는다.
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
  postbackHmacKeys: Record<string, string>;
  adminToken: string;
  currencyMap: Record<string, GameCurrency>;
  logLevel: "info" | "silent";
};

function isGameCurrency(value: unknown): value is GameCurrency {
  return (
    typeof value === "string" &&
    (GAME_CURRENCIES as readonly string[]).includes(value)
  );
}

function parseJsonObject<T>(
  name: string,
  raw: string | undefined,
  isValue: (value: unknown) => value is T,
  valueRule: string,
): Record<string, T> {
  if (raw === undefined || raw.trim() === "") return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`${name} 값이 JSON이 아닙니다`);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${name} 값은 JSON 객체여야 합니다`);
  }
  const entries: [string, T][] = [];
  for (const [key, value] of Object.entries(parsed)) {
    if (!isValue(value)) {
      throw new Error(`${name}의 ${key} 값은 ${valueRule} 합니다`);
    }
    entries.push([key, value]);
  }
  return Object.fromEntries(entries);
}

export function parseCurrencyMap(
  raw: string | undefined,
): Record<string, GameCurrency> {
  return parseJsonObject(
    "CURRENCY_MAP",
    raw,
    isGameCurrency,
    `${GAME_CURRENCIES.join("|")} 중 하나여야`,
  );
}

export function parseHmacKeys(raw: string | undefined): Record<string, string> {
  return parseJsonObject(
    "POSTBACK_HMAC_KEYS",
    raw,
    (value): value is string => typeof value === "string",
    "문자열이어야",
  );
}

export function unitsWithoutKey(keys: Record<string, string>): string[] {
  return Object.keys(keys).filter((unitId) => keys[unitId] === "");
}

export function ownValueOf<T>(
  map: Record<string, T>,
  key: string,
): T | undefined {
  return Object.hasOwn(map, key) ? map[key] : undefined;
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
    postbackHmacKeys: parseHmacKeys(env.POSTBACK_HMAC_KEYS),
    adminToken: env.ADMIN_TOKEN ?? "",
    currencyMap: parseCurrencyMap(env.CURRENCY_MAP),
    logLevel: env.LOG_LEVEL === "silent" ? "silent" : "info",
  };
}
