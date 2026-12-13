import { describe, expect, it } from "vitest";
import { loadConfig, parseCurrencyMap } from "../src/config.js";

describe("CURRENCY_MAP 읽기", () => {
  it("currency_id를 게임 재화로 잇는 JSON 객체를 읽는다", () => {
    expect(parseCurrencyMap('{"heart":"fuel","star":"gem"}')).toEqual({
      heart: "fuel",
      star: "gem",
    });
  });

  it("currency_id가 '__proto__'여도 대응표의 자기 항목으로 읽는다", () => {
    const map = parseCurrencyMap('{"__proto__":"gem"}');

    expect(Object.entries(map)).toEqual([["__proto__", "gem"]]);
  });

  it("비어 있으면 빈 대응표가 된다", () => {
    expect(parseCurrencyMap("  ")).toEqual({});
  });

  it("JSON이 아니면 시작을 멈추도록 오류를 낸다", () => {
    expect(() => parseCurrencyMap("heart=fuel")).toThrow(SyntaxError);
  });

  it("JSON 배열이면 오류를 낸다", () => {
    expect(() => parseCurrencyMap('["fuel"]')).toThrow(
      "CURRENCY_MAP은 JSON 객체여야 합니다",
    );
  });

  it("게임 재화가 아닌 값이 있으면 어느 currency_id인지 알려 주는 오류를 낸다", () => {
    expect(() => parseCurrencyMap('{"heart":"coin"}')).toThrow(
      "CURRENCY_MAP의 heart 값은 fuel|gem|basket 중 하나여야 합니다",
    );
  });
});

describe("환경 변수 읽기", () => {
  it("비어 있는 환경이면 기본값을 쓴다", () => {
    expect(loadConfig({})).toEqual({
      port: 8080,
      maxCurrencyCount: 1_000_000,
      dbPath: "data/rewards.db",
      postbackHmacKey: "",
      adminToken: "",
      allowedUnitIds: [],
      currencyMap: {},
      logLevel: "info",
    });
  });

  it("MAX_CURRENCY_COUNT를 정수로 읽는다", () => {
    expect(loadConfig({ MAX_CURRENCY_COUNT: "5000" }).maxCurrencyCount).toBe(
      5000,
    );
  });

  it.each([["0"], ["1.5"], ["abc"], ["2147483648"]])(
    "MAX_CURRENCY_COUNT가 %s이면 오류를 낸다",
    (value) => {
      expect(() => loadConfig({ MAX_CURRENCY_COUNT: value })).toThrow(
        `MAX_CURRENCY_COUNT는 1 이상 2147483647 이하 정수여야 합니다: ${value}`,
      );
    },
  );

  it("PORT가 정수가 아니면 오류를 낸다", () => {
    expect(() => loadConfig({ PORT: "http" })).toThrow(
      "PORT는 1 이상 65535 이하 정수여야 합니다: http",
    );
  });

  it("ALLOWED_UNIT_IDS의 쉼표 사이 빈칸과 빈 항목을 걸러 낸다", () => {
    expect(
      loadConfig({ ALLOWED_UNIT_IDS: " 1001 , ,1002" }).allowedUnitIds,
    ).toEqual(["1001", "1002"]);
  });
});
