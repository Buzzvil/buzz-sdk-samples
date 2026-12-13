/*
 * 게임 계정 id(user_id) 규칙. 포스트백과 적립함 경로가 같은 규칙을 써야 적립한 보상을 앱이 꺼내 갈 수 있다.
 *
 * user_id는 매체가 SDK 로그인에 넘긴 값이라 형식이 매체마다 다르다. 그래서 글자 종류는 막지 않고
 * 버즈빌 가이드의 "최대 255자"만 지킨다. 글자 수는 바이트가 아니라 유니코드 문자(코드 포인트) 수로 센다.
 * 다만 "."과 ".."은 막는다. 주소 경로에 넣으면 URL 규칙상 현재·상위 폴더로 풀려(%2E로 바꿔 넣어도 같다)
 * 적립함 경로가 다른 주소가 되므로, 적립해도 앱이 꺼내 갈 수 없다.
 */
const USER_ID_MAX_CHARS = 255;
const DOT_SEGMENTS = new Set([".", ".."]);

export function isValidUserId(value: string): boolean {
  const chars = [...value].length;
  return chars >= 1 && chars <= USER_ID_MAX_CHARS && !DOT_SEGMENTS.has(value);
}
