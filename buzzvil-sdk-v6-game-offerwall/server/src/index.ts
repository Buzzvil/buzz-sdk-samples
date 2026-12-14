/*
 * 서버 진입점. 설정을 읽고 장부를 연 뒤 PORT에서 듣는다.
 * SIGTERM을 받으면 새 요청을 멈추고 DB를 닫는다.
 */
import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig, unitsWithoutKey } from "./config.js";
import { Ledger } from "./db.js";
import { createLogger } from "./logger.js";

const config = loadConfig();
const logger = createLogger(config.logLevel);
const ledger = new Ledger(config.dbPath);
const app = createApp({ config, ledger, logger });

const unitIds = Object.keys(config.postbackHmacKeys);
const missingSettings = [
  unitIds.length === 0 && "POSTBACK_HMAC_KEYS",
  Object.keys(config.currencyMap).length === 0 && "CURRENCY_MAP",
].filter((name): name is string => typeof name === "string");
if (missingSettings.length > 0) {
  logger.warn({
    event: "startup",
    message: "설정이 비어 있어 포스트백을 적립하지 못합니다",
    missingSettings,
  });
}
const keylessUnits = unitsWithoutKey(config.postbackHmacKeys);
if (keylessUnits.length > 0) {
  logger.warn({
    event: "startup",
    message: "HMAC 키가 빈 유닛의 포스트백은 503으로 돌려줍니다",
    unitsWithoutKey: keylessUnits,
  });
}

const server = serve({ fetch: app.fetch, port: config.port }, (info) => {
  logger.info({
    event: "startup",
    port: info.port,
    dbPath: config.dbPath,
    unitIds,
    currencyMap: config.currencyMap,
    maxCurrencyCount: config.maxCurrencyCount,
    adminEnabled: config.adminToken !== "",
  });
});

const shutdown = () => {
  logger.info({ event: "shutdown" });
  server.close(() => {
    ledger.close();
    process.exit(0);
  });
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
