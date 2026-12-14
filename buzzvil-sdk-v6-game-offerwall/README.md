# 게임 오퍼월 연동 샘플 (Android + 매체 서버)

게임 안에서 버즈빌 오퍼월을 열고, 사용자가 광고에 참여해 받은 보상을 게임 재화로 지급하는 흐름 전체를 담은 샘플입니다. Android 앱 하나와 매체 서버 하나로 되어 있습니다.

앱만 붙여서는 보상이 지급되지 않습니다. 사용자가 광고 참여를 마치면 버즈빌 서버가 매체 서버로 "이 사용자에게 이 재화를 몇 개 지급하라"는 요청을 보냅니다. 이 요청을 포스트백이라고 부릅니다. 매체 서버는 포스트백이 정말 버즈빌이 보낸 것인지 서명으로 확인하고, 같은 보상이 두 번 지급되지 않게 막은 뒤 지급해야 합니다.

이 문서에서 쓰는 말은 아래와 같습니다.

- **오퍼월(혜택 허브)**: 버즈빌 SDK가 띄우는 광고 목록 화면입니다. SDK와 버즈빌 문서에서는 혜택 허브(Benefit Hub)라고 부릅니다.
- **유닛**: 광고를 내보내는 지면 하나를 가리키는 버즈빌의 단위입니다. 오퍼월마다 유닛 id가 하나 있고, 포스트백에 `unit_id`로 들어옵니다.
- **적립함**: 이 샘플 서버가 포스트백으로 받은 보상을 앱이 받아 갈 때까지 쌓아 두는 곳입니다.
- **연료·보석·바구니**: 이 샘플이 가정한 게임 재화 세 가지입니다. 서버 설정에서는 `fuel`, `gem`, `basket`으로 씁니다.

## 시작하기 전에 버즈빌 담당 매니저에게 받을 것

| 받을 것 | 쓰는 곳 |
| --- | --- |
| 앱 id | Android 앱의 `buzzvilAppId` |
| 오퍼월 유닛 id와 유닛별 포스트백 HMAC 키 | 서버의 `POSTBACK_HMAC_KEYS`. 키는 서버에만 둡니다 |
| 재화별 `currency_id` 값 | 서버의 `CURRENCY_MAP` |

HMAC 키는 유닛마다 등록됩니다. 보통 한 앱의 유닛은 같은 키를 쓰지만, 앱이 다르면 키가 다를 수 있습니다. 그래서 서버는 포스트백의 `unit_id`로 그 유닛의 키를 골라 서명을 확인합니다. 유닛을 여럿 받으면 유닛마다 키를 넣고, 같은 키면 같은 값을 여러 번 적습니다. `unit_id`는 서명에 들어가지 않으므로 키를 고르는 데만 쓰고, 지급할 값을 정하는 데는 쓰지 않습니다.

## 매체가 버즈빌에 먼저 알려 줄 것

버즈빌이 앱마다 재화표와 혜택 허브 표시 설정을 등록해야 게임 오퍼월이 켜집니다. 아래를 담당 매니저에게 먼저 보내 주세요.

| 알려 줄 것 | 쓰이는 곳 |
| --- | --- |
| 재화 목록과 재화마다 이름·아이콘 | 혜택 허브에서 사용자가 고르는 재화 |
| 재화마다 포인트 1당 재화 개수(교환비) | `currency_count` 계산 |
| 재화마다 한 번에 줄 최대 개수 | `currency_count`의 1회 상한 |
| 기본 재화 | 사용자가 재화를 고른 적이 없을 때 지급할 재화 |
| 포스트백을 받을 주소 | 이 샘플 서버라면 `https://api.your-game.com/postback`처럼 서버 주소 뒤에 `/postback`을 붙인 주소 |

## 연동 흐름

```mermaid
sequenceDiagram
    autonumber
    participant App as 게임 앱
    participant SDK as 버즈빌 SDK
    participant Hub as 오퍼월(혜택 허브)
    participant Buzzvil as 버즈빌 서버
    participant Server as 매체 서버

    App->>SDK: initialize(앱 id), 끝나면 login(게임 계정 id)
    App->>SDK: BuzzBenefitHub.show()
    SDK->>Hub: 오퍼월 화면 열기
    Hub->>Buzzvil: 사용자가 광고에 참여
    Buzzvil->>Server: POST /postback (transaction_id, user_id, currency_id, currency_count, c ...)
    Server->>Server: 유닛 확인, 서명 c 확인, transaction_id 중복 확인
    Server->>Server: currency_id를 게임 재화로 바꿔 적립함에 쌓기
    Server-->>Buzzvil: 200 OK
    App->>Server: GET /api/users/{게임 계정 id}/inbox (주기적으로)
    App->>Server: POST /api/users/{게임 계정 id}/inbox/claim (claimId, 항목 id)
    Server-->>App: 받아 간 보상 목록
    App->>App: 연료·보석·바구니 지급
```

앱이 SDK에 로그인할 때 넘긴 게임 계정 id가 포스트백의 `user_id`로 그대로 돌아옵니다. 서버는 이 값으로 어느 계정에 지급할지 정합니다. 그래서 SDK 로그인에는 게임 서버가 아는 계정 id를 넘겨야 합니다. 게임 안에서 계정이 바뀌면 `BuzzvilSdk.logout()`으로 SDK에서 로그아웃한 뒤 새 계정 id로 다시 로그인해야, 그 뒤 보상이 새 `user_id`로 옵니다. 이 샘플 앱은 계정 전환이 없어 이 코드를 넣지 않았습니다.

사용자가 혜택 허브에서 받을 재화를 고르면 그 재화의 `currency_id`로 포스트백이 오고, 고른 적이 없으면 기본 재화의 `currency_id`로 옵니다.

게임 계정 id는 1~255자면 어떤 글자든 받습니다. 글자 수는 바이트가 아니라 유니코드 문자 수로 셉니다. 다만 `.`과 `..`은 받지 않습니다. 주소 경로에 넣으면 현재·상위 폴더로 풀려(`%2E`로 바꿔 넣어도 같습니다) 적립함 주소가 달라지기 때문입니다. 포스트백과 적립함 경로가 같은 규칙을 써야, 포스트백으로 적립한 보상을 앱이 꺼내 갈 수 있습니다. 앱은 주소에 id를 넣을 때 경로 인코딩(Android `Uri.encode`)을 씁니다. 폼 인코딩(`URLEncoder.encode`)은 공백을 `+`로 바꿔 다른 id가 됩니다.

## 보상 받아 가기(claim)

claim은 서버가 적립함 항목을 "받아 간 것"으로 표시하고 앱이 그 보상을 지급하는 두 단계라, 그 사이에 끊기면 보상이 사라질 수 있습니다. 끊기는 경우는 둘입니다. 서버가 표시를 마쳤는데 응답이 앱에 닿지 않을 때(응답 유실, 시간 초과)와, 응답을 받기 전에 사용자가 화면을 닫을 때입니다. 다시 claim해도 서버는 이미 받아 간 항목이라 돌려주지 않습니다.

그래서 같은 claim 요청을 여러 번 보내도 결과가 같게(멱등) 만듭니다.

1. 앱이 claim마다 새 `claimId`(UUID)를 만들고, claim을 만든 게임 계정 id, 보낼 항목 id와 함께 **요청을 보내기 전에** 기기에 저장합니다. 저장하지 못하면 요청을 보내지 않습니다.
2. 앱이 저장해 둔 계정 id의 주소로 `claimId`와 항목 id를 보냅니다. 그사이 로그인한 계정이 바뀌어도 원래 계정으로 받습니다.
3. 서버는 처음 보는 `claimId`면 그 사용자에 묶어 기록하고, 항목들에 `claimId`를 적어 돌려줍니다. 이미 본 `claimId`면 그때 적은 항목을 그대로 다시 돌려주고, 그사이 새로 적립된 항목은 섞지 않습니다. 다른 사용자에 묶인 `claimId`면 409로 거절합니다.
4. 앱은 응답을 받으면 재화 더하기, 지급을 끝낸 `claimId` 기록, 저장해 둔 claim 지우기를 한 번에 저장합니다. 지급을 끝낸 `claimId`가 다시 오면 더하지 않습니다. 저장하지 못하면 claim을 남겨 두고 다시 묻습니다.
5. 2~4 사이에 끊겼으면 저장해 둔 claim으로 2번부터 다시 합니다. 화면을 열 때와 "받은 보상 가져오기"를 누를 때 둘 다 다시 묻습니다. 버튼은 저장해 둔 claim을 먼저 마친 뒤 적립함을 다시 읽어, 남은 항목을 새 claim으로 이어 보냅니다.
6. 서버는 claim 한 번에 항목 100개까지 받습니다. 받을 항목이 그보다 많으면 앱이 100개씩 나눠, 묶음마다 `claimId`를 따로 만들어 1번부터 차례로 보냅니다.

저장해 둔 claim은 서버가 "다시 보내도 결과가 같다"고 밝힌 오류일 때만 지웁니다. 이 샘플 서버는 400과 함께 `invalid_user_id`, `invalid_json`, `invalid_claim_request`를 돌려줄 때입니다. 그 밖의 4xx(인증을 붙였을 때 세션 만료 401·403, 프록시가 낸 404·408·429)와 5xx, 연결 실패는 나중에 풀릴 수 있으므로 남겨 두고 다시 보냅니다. 지우면 서버가 이미 받아 간 것으로 표시한 보상을 잃습니다.

409 `claim_id_in_use`는 `claimId`가 다른 계정에 묶였다는 뜻입니다. 앱이 claim을 만든 계정 id로 다시 보내고 `claimId`를 UUID로 만들면 생기지 않습니다. 그래도 생기면 앱은 claim을 지우지 않고 오류를 보이며, 그 claim을 마칠 때까지 새 claim을 보내지 않습니다. 보상을 몰래 버리지 않기 위해서이니, 서버의 `claims` 기록으로 원인을 찾으세요.

Kotlin 코루틴을 쓴다면 `catch (e: Exception)`이 화면 종료로 생긴 `CancellationException`까지 삼키지 않게 그 예외는 다시 던집니다. 삼키면 닫힌 화면을 갱신하거나 실패 알림을 띄우려 합니다. 보상 손실은 위의 `claimId`가 막습니다.

## 포스트백

버즈빌은 `application/x-www-form-urlencoded` 형식의 POST로 보냅니다. 필드 대부분은 버즈빌의 [매체사 포인트 적립 포스트백 API 연동 가이드](https://buzzvil.atlassian.net/wiki/spaces/BDG/pages/1756004654/API)와 같고, 게임 오퍼월처럼 재화가 여럿인 포스트백에는 `currency_id`와 `currency_count`가 더 붙습니다. 아래에서 "가이드"는 이 문서를 말합니다.

이 샘플 서버는 form 본문만 읽습니다. 유닛 설정으로 JSON 본문이나 AES 암호화(필드가 `data` 하나로 옴)를 켜면 필수 필드를 찾지 못해 400을 돌려줍니다. form 형식에 암호화하지 않는 유닛을 기준으로 만들었으니, 유닛의 포스트백 형식은 매니저와 확인하세요.

| 필드 | 뜻 | 서명에 들어가나 |
| --- | --- | --- |
| `transaction_id` | 보상 한 건의 id. 버즈빌이 다시 보내도 같은 값입니다. 경로에 따라 32자를 넘을 수 있으니 저장 열은 64자 이상 넉넉히 둡니다. 이 샘플은 길이를 제한하지 않습니다 | 예, 1번째 |
| `user_id` | SDK 로그인에 쓴 게임 계정 id. 1~255자(유니코드 문자 수), `.`·`..` 제외 | 예, 2번째 |
| `point` | 포인트 값. 게임 재화 지급에는 쓰지 않지만 서명에 들어가므로 받은 값을 그대로 씁니다 | 예, 3번째 |
| `event_at` | 보상 시각. 1970년 1월 1일부터 센 초 | 예, 4번째 |
| `currency_id` | 지급할 재화의 id. 사용자가 허브에서 고른 재화이고, 고른 적이 없으면 기본 재화입니다. 값은 매니저에게 받습니다 | 예, 5번째 |
| `currency_count` | 지급할 재화 개수. `point`에 교환비를 곱해 내림한 값이고, 1회 상한에 걸리면 그보다 작게 옵니다. 그래서 `point`로 다시 계산해 맞는지 검증하지 마세요. 이 샘플도 서명만 확인하고 다시 계산하지 않습니다 | 예, 6번째 |
| `unit_id` | 광고가 나온 유닛 id | 아니요 |
| `title` | 참여한 광고 이름. 비어 있을 수 있습니다 | 아니요 |
| `c` | 서명 | - |
| `action_type`, `revenue_type`, `campaign_id`, `extra`, `custom2`~`custom4` | 참여 방식, 광고 유형, 캠페인 id, 추가 정보, 가이드의 추가 값 필드. 오지 않을 수도 있어 없어도 처리해야 합니다 | 아니요 |

### 서명 형식

서명 `c`는 HMAC-SHA256으로 만듭니다. HMAC은 버즈빌과 매체만 아는 키로 글에 서명하는 방식이라, 키를 모르는 사람은 맞는 서명을 만들 수 없습니다. 다중 재화 포스트백은 아래 두 번째 줄의 글에 서명하고, 결과를 64자 16진수(hex) 문자열로 보냅니다. 키는 받은 문자열 그대로 쓰고 base64 풀기 같은 변환을 하지 않습니다. 값 사이에는 띄어쓰기 없이 `:`만 들어갑니다.

```
가이드의 일반 포스트백:  transaction_id:user_id:point:event_at
게임 오퍼월(다중 재화):  transaction_id:user_id:point:event_at:currency_id:currency_count
```

가이드의 예시 코드는 첫 줄처럼 네 값만 씁니다. 게임 오퍼월 포스트백에 그대로 쓰면 서명이 맞지 않으니 `:currency_id:currency_count`를 붙이세요.

### 응답 코드

버즈빌은 200, 204, 409를 지급 성공으로 봅니다. 그 밖의 응답이면 같은 `transaction_id`로 1분, 10분, 1시간, 3시간, 24시간 간격으로 최대 5번 다시 보냅니다. 이 샘플 서버는 아래처럼 응답하고, 거절할 때는 응답 본문에 까닭(`rejected_unit`, `rejected_signature` 등)을 씁니다.

| 경우 | 응답 | 까닭 |
| --- | --- | --- |
| 새로 적립 | 200 `OK` | |
| 이미 적립한 `transaction_id` | 200 `OK` | 이미 지급했으므로 성공으로 알립니다. 409를 써도 됩니다 |
| 필수 필드 없음, 개수가 양의 정수가 아님, `user_id`가 255자를 넘거나 `.`·`..`임 | 400 `bad_request` | |
| `POSTBACK_HMAC_KEYS`에 없는 유닛 | 403 `rejected_unit` | |
| 서명 없음, 형식이 틀림, 값이 맞지 않음 | 403 `rejected_signature` | |
| `user_id`를 뺀 서명 값에 `:`가 있음 | 403 `rejected_signature` | 서명이 맞아도 거절합니다. 까닭은 "보안 체크리스트"의 `:` 항목을 보세요. `/admin/postbacks`에는 `ambiguous_field`로 남습니다 |
| 본문이 16KiB를 넘음 | 413 | |
| `CURRENCY_MAP`에 없는 `currency_id` | 422 `unknown_currency` | 설정을 고쳐 서버를 다시 시작하면 다음 재시도 때 적립됩니다 |
| 개수가 `MAX_CURRENCY_COUNT`(포스트백 한 건 기준, 기본 1,000,000)를 넘음 | 422 `count_over_limit` | 정상 포스트백이면 상한을 올려 다시 시작하면 다음 재시도 때 적립됩니다 |
| `POSTBACK_HMAC_KEYS`에서 그 유닛의 키가 빈 값 | 503 `rejected_no_key` | 키를 넣고 다시 시작하면 다음 재시도 때 적립됩니다 |

422·503은 버즈빌이 다시 보내는 동안 고쳐야 적립됩니다. 마지막 재시도가 지나면 버즈빌은 더 보내지 않으니, 늦어도 첫 시도 뒤 24시간 안에 고치세요. 그 안에 고치지 못했으면 버즈빌 담당 매니저에게 `transaction_id`를 알려 문의하세요.

지급하지 못했는데 200을 돌려주면 버즈빌은 성공으로 보고 다시 보내지 않습니다. 지급하지 못했으면 반드시 200이 아닌 코드를 돌려주세요.

## 보안 체크리스트

이 샘플을 다른 언어로 옮길 때도 아래는 모두 지켜야 합니다.

- [ ] HMAC 키는 서버 환경 변수에만 둡니다. 앱, 저장소, 로그에 넣지 않습니다.
- [ ] 서명 `c`가 없거나 틀린 포스트백은 지급하지 않습니다.
- [ ] 서명은 걸리는 시간이 입력과 상관없이 같은 비교 함수로 확인합니다. Node는 `crypto.timingSafeEqual`, Java는 `MessageDigest.isEqual`이 그런 함수입니다. 문자열 `==` 비교는 앞 글자가 맞을수록 오래 걸려, 응답 시간으로 서명을 한 글자씩 맞혀 볼 수 있습니다.
- [ ] `transaction_id`에 DB 유니크 제약을 걸어, 같은 포스트백이 두 번 와도 한 번만 지급합니다. "있는지 조회한 뒤 없으면 저장"으로 나눠 하면 동시에 온 두 요청이 모두 조회를 통과할 수 있으니 제약으로 막습니다.
- [ ] 지급할 계정, 재화, 개수는 서명에 들어간 값(`user_id`, `currency_id`, `currency_count`)에서만 가져옵니다. 서명에 들어가지 않는 필드(`title` 등)로 지급량을 정하지 않습니다.
- [ ] `user_id`를 뺀 서명 값(`transaction_id`, `point`, `event_at`, `currency_id`, `currency_count`)에 `:`가 있으면 거절합니다. 서명할 글은 값을 `:`로 잇기만 하므로 값 경계가 글에 남지 않습니다. 예를 들어 `user_id`가 `evil:alice`인 보상의 서명을, `transaction_id`를 `T1:evil`로, `user_id`를 `alice`로 나눠 보내도 같은 글이 되어 서명이 맞고 `alice`에게 새 거래로 적립됩니다. 나머지 다섯 값에 `:`가 없으면 글을 나누는 방법이 하나뿐이라, 매체마다 형식이 다른 `user_id`에는 `:`를 허용해도 됩니다.
- [ ] 약속한 유닛 id에서 온 포스트백만 받습니다.
- [ ] claim은 앱이 만든 `claimId`를 받아 처음 보낸 사용자에 묶고, 같은 `claimId`가 다시 오면 그때 가져간 항목만 돌려줍니다. 다른 사용자가 같은 `claimId`를 보내면 거절합니다.
- [ ] 서명을 확인하지 못한 포스트백은 받은 값을 로그·DB에 남기지 않습니다. 누구나 보낼 수 있어 저장 공간을 채울 수 있습니다.
- [ ] 포스트백 주소는 HTTPS로 받고, 가이드의 "IP Whitelist 추가" 절에 적힌 버즈빌 서버 IP에서 온 요청만 받도록 방화벽을 둡니다.

## 폴더 구성

| 경로 | 내용 |
| --- | --- |
| `android/` | Kotlin 앱. 버즈빌 SDK v6.10.2 |
| `android/.../GameOfferwallApp.kt` | SDK 초기화와 로그인 |
| `android/.../MainActivity.kt` | 오퍼월 열기, 적립함 확인, 보상 받아 가기, 적립 내역 열기 |
| `android/.../RewardServer.kt` | 매체 서버 적립함 API 호출 |
| `android/.../Wallet.kt` | 게임 재화 지갑, 끊긴 claim 기록, claim을 버릴지 정하는 규칙. `android/app/src/test/`에 JVM 단위 테스트 |
| `server/` | Node.js 매체 서버. TypeScript, Hono 웹 프레임워크, SQLite |
| `server/src/signature.ts` | 포스트백 서명 확인 |
| `server/src/postback.ts` | 포스트백 처리 순서와 응답 코드 |
| `server/src/user-id.ts` | 포스트백과 적립함이 함께 쓰는 게임 계정 id 규칙 |
| `server/src/db.ts` | 받은 포스트백 기록, 적립함, claim |

## 실행하기

### 1. 매체 서버

Node.js 22.13 이상과 pnpm이 필요합니다.

```sh
cd server
pnpm install
cp .env.example .env   # 매니저에게 받은 값으로 채웁니다
pnpm dev               # http://localhost:8080
pnpm test              # 서명, 중복 거래, 재화 대응, 개수 상한, 적립함·claim 다시 묻기, 설정 읽기 시험
```

| 환경 변수 | 기본값 | 뜻 |
| --- | --- | --- |
| `POSTBACK_HMAC_KEYS` | `{}` | 받을 유닛 id를 그 유닛의 HMAC 키로 잇는 JSON. 예: `{"유닛 id 1":"키 A","유닛 id 2":"키 A","다른 앱의 유닛 id":"키 B"}`. 표에 없는 유닛은 모두 거절합니다 |
| `CURRENCY_MAP` | `{}` | `currency_id`를 게임 재화(`fuel`, `gem`, `basket`)로 잇는 JSON |
| `MAX_CURRENCY_COUNT` | `1000000` | 포스트백(적립함 항목) 한 건의 재화 개수 상한. 넘으면 422로 돌려줍니다. 앱이 항목 하나의 개수를 32비트 정수로 받아 2147483647까지 넣을 수 있습니다. 여러 항목의 합계와 잔액은 앱이 64비트 정수로 더합니다 |
| `ADMIN_TOKEN` | 빈 값 | `/admin/postbacks` 토큰. 비어 있으면 그 경로는 404입니다 |
| `PORT` | `8080` | 서버가 듣는 포트 |
| `DATA_DIR` | `./data` | SQLite 파일을 둘 폴더 |
| `LOG_LEVEL` | `info` | `silent`이면 로그를 끕니다 |

| 경로 | 뜻 |
| --- | --- |
| `POST /postback` | 버즈빌 포스트백 |
| `GET /api/users/{게임 계정 id}/inbox` | 아직 받아 가지 않은 보상 목록. 항목마다 `id`가 있습니다 |
| `POST /api/users/{게임 계정 id}/inbox/claim` | 본문 `{"claimId":"<UUID>","ids":[1,2]}`. 적립함 항목 `id`를 받아 간 것으로 표시하고 그 항목을 돌려줍니다. 같은 `claimId`로 다시 오면 같은 항목을 다시 돌려주고, 다른 사용자가 쓴 `claimId`면 409 `claim_id_in_use`입니다. `claimId`는 영문·숫자·`_`·`-` 64자 이하, `ids`는 100개 이하이고, 어기면 400 `invalid_claim_request`, 본문이 JSON이 아니면 400 `invalid_json`입니다 |
| `GET /admin/postbacks?limit=20` | 최근 포스트백 기록. 헤더 `Authorization: Bearer <ADMIN_TOKEN>`. 서명을 확인하지 못한 요청은 `raw`가 `null`이고 결과·시각·본문 크기만 있습니다 |
| `GET /healthz` | 상태 확인 |

Docker로 띄울 수도 있습니다. 아래 명령은 `server/` 안이 아니라 샘플 폴더(`buzzvil-sdk-v6-game-offerwall/`)에서 실행합니다.

```sh
docker build -t game-offerwall-server server/
docker run --read-only --tmpfs /tmp -v game-offerwall-data:/data -p 8080:8080 --env-file server/.env -e DATA_DIR=/data game-offerwall-server
```

`-e DATA_DIR=/data`는 지우지 마세요. `.env.example`을 복사한 `.env`에는 로컬용 `DATA_DIR=./data`가 있어, 이 값이 이미지의 `/data`를 덮으면 읽기 전용 컨테이너가 DB 폴더를 만들지 못하고 멈춥니다.

### 2. Android 앱

JDK 17과 Android SDK 36이 필요합니다. target API는 36, 버즈빌 SDK는 6.10.2입니다. `android/local.properties`에 앱 id와 서버 주소를 적고 빌드합니다. 이 파일은 git에 올리지 않습니다. Gradle 옵션 `-PbuzzvilAppId=... -PrewardServerUrl=...`로 넘겨도 됩니다.

```properties
buzzvilAppId=YOUR_APP_ID
rewardServerUrl=http://10.0.2.2:8080
```

```sh
cd android
./gradlew test assembleDebug   # 지갑·claim 규칙 단위 테스트와 디버그 빌드
```

서버 주소 기본값 `http://10.0.2.2:8080`은 에뮬레이터에서 본 내 컴퓨터입니다. 실제 기기에서는 같은 네트워크의 컴퓨터 IP나 https 서버 주소를 씁니다. 디버그 빌드만 http를 허용하고, 배포판은 https 주소를 써야 합니다.

SDK 초기화는 비동기로 끝나므로 로그인은 초기화가 끝난 뒤 해야 합니다. 이 샘플은 `GameOfferwallApp.kt`에서 `BuzzvilSdk.initialize`의 마지막 인자(초기화가 끝나면 불리는 함수) 안에서 로그인합니다. 로그인이 아직 안 됐으면 오퍼월을 열 때 한 번 더 로그인하되, 초기화가 끝나기 전이면 로그인하지 않고 잠시 뒤 다시 누르라고 알립니다.

### 3. 광고 참여 없이 흐름 시험하기

서버에 서명한 포스트백을 직접 보내, 앱이 보상을 받아 가는지 볼 수 있습니다. 아래 명령에서 네 곳을 바꿔 씁니다.

- `KEY`: `.env`의 `POSTBACK_HMAC_KEYS`에서 아래 유닛에 넣은 키
- `USER_ID`: 앱 화면 맨 아래에 나오는 게임 계정 id
- `YOUR_UNIT_ID`: `.env`의 `POSTBACK_HMAC_KEYS`에 넣은 유닛 id
- `YOUR_CURRENCY_ID_1`: `CURRENCY_MAP`에서 `fuel`에 이은 `currency_id`

`tx-test-1`은 시험용 거래 id, `1765594800`은 시험용 보상 시각입니다. 샘플 서버는 보상 시각으로 거절하지 않습니다.

```sh
KEY='시험용 HMAC 키'
USER_ID='앱의 게임 계정 id'
MSG="tx-test-1:${USER_ID}:0:1765594800:YOUR_CURRENCY_ID_1:3"
C=$(printf %s "$MSG" | openssl dgst -sha256 -hmac "$KEY" -r | cut -d' ' -f1)
curl -X POST http://localhost:8080/postback \
  --data-urlencode transaction_id=tx-test-1 --data-urlencode "user_id=${USER_ID}" \
  --data-urlencode point=0 --data-urlencode event_at=1765594800 \
  --data-urlencode unit_id=YOUR_UNIT_ID \
  --data-urlencode currency_id=YOUR_CURRENCY_ID_1 --data-urlencode currency_count=3 \
  --data-urlencode "c=${C}"
```

5초 안에 앱 화면의 "가져올 보상"이 1건으로 바뀌고, "받은 보상 가져오기"를 누르면 연료가 3 늘어납니다. 같은 명령을 한 번 더 보내도 보상은 늘지 않습니다.

첫 실제 포스트백이 오면 `/admin/postbacks` 응답의 `raw.currency_id`(받은 필드 원문의 `currency_id`)가 `CURRENCY_MAP`에 넣은 값과 같은지 확인하세요.

## 샘플이 하지 않는 것

실제 서비스에서는 아래를 채워야 합니다.

- **적립함 API에 사용자 인증이 없습니다.** 남의 게임 계정 id를 알면 그 사람 보상을 받아 갈 수 있습니다. 게임 로그인 세션으로 주소의 계정 id가 요청한 본인인지 확인해야 합니다.
- **재화를 기기에 저장합니다.** 재화를 서버가 관리하는 게임이면 claim을 처리하는 서버가 게임 계정에 바로 더하고, 앱은 결과만 보여 주는 편이 안전합니다. claim이 중간에 끊긴 경우는 "보상 받아 가기(claim)"의 `claimId`로 다시 물어 메우지만, 앱을 지우거나 기기 데이터를 지우면 저장해 둔 `claimId`와 재화가 함께 사라집니다.
- **포스트백 기록을 지우지 않습니다.** 서명을 확인하지 못한 요청은 원문 대신 요약만 남기지만 요청마다 한 줄씩 쌓입니다. 방화벽으로 버즈빌 서버 IP만 받고, 오래된 기록은 따로 정리하세요.
- **claim 기록을 지우지 않습니다.** `claims` 테이블에 claim마다, `credits` 테이블에 적립마다 한 줄씩 쌓입니다. 정리할 때는 가져간 `credits` 줄을 먼저 지우고 그 claim의 `claims` 줄을 지웁니다. `credits`가 `claims`를 외래 키로 가리켜 거꾸로는 지워지지 않습니다. 지울 기간은 두 가지를 따져 정하세요.
  - `credits`의 `transaction_id`가 같은 포스트백의 두 번 적립을 막습니다. 버즈빌이 같은 포스트백을 다시 보낼 수 있는 기간보다 오래 둡니다.
  - 앱은 지급을 마치거나, 다시 보내도 소용없는 오류를 받기 전까지 대기 claim을 지우지 않습니다. 오래 열지 않은 앱이 이미 지운 claim을 다시 물으면 빈 결과를 받고 그 보상을 잃습니다.
- **적립함을 5초마다 확인합니다.** 앱이 화면에 떠 있는 동안만 확인하지만, 사용자가 많으면 오퍼월을 닫고 돌아왔을 때만 확인하는 편이 서버 부담이 적습니다.

## English summary

This sample shows an end-to-end game offerwall integration. The Android app opens the Buzzvil Benefit Hub with Buzzvil SDK v6. When a user completes an ad, Buzzvil sends a server-to-server postback with `currency_id` and `currency_count`. The publisher server verifies the HMAC-SHA256 signature (hex) over `transaction_id:user_id:point:event_at:currency_id:currency_count`, credits each `transaction_id` only once, and keeps the reward in an inbox until the app claims it. Claims are idempotent: the app saves a `claimId` together with the account id before sending it, and the server binds the `claimId` to that user and returns the same items for the same `claimId`, so a claim cut off by a lost response or a closed screen can be retried without losing or doubling rewards. The app drops a saved claim only when the server returns an error it marks as permanent (400 with `invalid_user_id`, `invalid_json` or `invalid_claim_request`); any other 4xx, 5xx or network failure keeps the claim for another try. Note that multi-currency postbacks append `:currency_id:currency_count` to the four-field message described in the general postback guide.
