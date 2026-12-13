/*
 * 한 줄 JSON 로그를 표준 출력으로 낸다.
 * 비밀 값(HMAC 키, 관리 토큰, 서명 c)은 부르는 쪽에서 넣지 않는다.
 */
export type LogFields = Record<string, unknown>;

export type Logger = {
  info: (fields: LogFields) => void;
  warn: (fields: LogFields) => void;
  error: (fields: LogFields) => void;
};

export function createLogger(level: "info" | "silent"): Logger {
  if (level === "silent") {
    const noop = () => {};
    return { info: noop, warn: noop, error: noop };
  }
  const write = (lvl: string, fields: LogFields) => {
    process.stdout.write(
      `${JSON.stringify({ time: new Date().toISOString(), level: lvl, ...fields })}\n`,
    );
  };
  return {
    info: (f) => write("info", f),
    warn: (f) => write("warn", f),
    error: (f) => write("error", f),
  };
}
