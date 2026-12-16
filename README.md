# 💖 심쿵 모먼트 / 이 사람 어때? 기능

[제타(zeta-ai.io)](https://zeta-ai.io)에서 나눈 대화를 Claude가 읽고, 캐릭터가 나를 어떻게 보는지 정리해 주는 크롬 익스텐션입니다. 내가 실제로 보낸 채팅을 원문 그대로 근거로 붙여 보여줍니다.

> 버전 0.4.4 · 개인 테스트용 (크롬 웹 스토어에 올리지 않고 직접 설치해서 씁니다)

## 기능

제타 채팅방 오른쪽의 **관계 분석** 버튼을 누르면 화면 가운데에 패널이 열립니다. 캐릭터를 한 명 고르고 분석하면 두 탭이 채워집니다.

| 탭 | 보여주는 것 |
|---|---|
| **심쿵 모먼트** | 대화를 시간·장소가 바뀌는 지점마다 "사건"으로 나누고, 캐릭터의 마음이 크게 움직인 사건을 티켓 모양 카드로 보여줍니다. 카드에는 사건 제목·날짜·장소, 상황 요약, 그때 내가 한 말, 그 순간 캐릭터의 속마음이 들어갑니다. |
| **이 사람 어때?** | 맨 위에 나를 요약하는 키워드 5~10개(예: `#갓생러` `#회피형`)를 보여주고, 그 아래 관찰 노트 카드로 캐릭터가 보는 내 모습을 보여줍니다. 진지한 대화보다 평소 말투나 생활처럼 일상적인 말을 근거로 삼고, 긍정적인 인식과 함께 중립·부정적인 인식도 섞습니다. |

- **원문 박제:** 카드에 나오는 내 채팅은 Claude가 쓴 글이 아니라, 익스텐션이 원래 대화에서 그대로 꺼낸 글입니다. 그래서 내가 하지 않은 말이 근거로 나올 수 없습니다.
- **`*별표*` 처리:** 제타에서 `*...*` 사이의 글은 대사가 아니라 행동·상황 묘사입니다. 캐릭터는 이 글을 들을 수 없고, 그 안에서 눈에 보이는 행동만 알 수 있다는 전제로 분석합니다.
- **정리 모델 선택:** 대화를 나눠 읽는 단계는 항상 Claude Haiku 5.5가 합니다. 마지막 정리는 Haiku 5.5(저렴함)와 Opus 5.5(표현이 더 섬세할 수 있음) 중에서 고릅니다. 결과는 방마다, 모델마다 마지막 하나씩 저장되어 버튼으로 바꿔 볼 수 있습니다.

## 시스템 요구사항

| 항목 | 요구사항 | 이유 |
|---|---|---|
| 브라우저 | **Google Chrome 116 이상** (데스크톱) | `manifest.json`의 `minimum_chrome_version`. 아래 필수 기능들이 들어 있는 버전입니다. 되도록 **최신 버전**을 권장합니다(개발과 테스트는 최신 버전에서 했습니다). |
| 익스텐션 규격 | Manifest V3 | 크롬의 현재 익스텐션 규격 |
| 사용하는 크롬 기능 | 페이지 안쪽 스크립트 `world: "MAIN"`(Chrome 111+), 모듈 방식 백그라운드 `type: "module"`(92+), CSS `:has()`(105+) | 116이면 모두 지원 |
| 있으면 쓰는 기능 | 저장소 접근 제한 `chrome.storage.local.setAccessLevel` | 구버전 크롬(123에서 확인)에는 없습니다. v0.4.4부터는 없으면 건너뛰고 실행합니다. v0.4.3까지는 이 경우 "잠시만요..."에서 멈췄습니다. |
| 운영체제 | macOS, Windows, Linux 중 데스크톱 크롬이 돌아가는 곳 | 모바일 크롬은 익스텐션을 지원하지 않음 |
| 제타 계정 | 로그인된 제타 계정과 채팅방 | 익스텐션은 로그인한 상태의 제타 화면 위에서 동작 |
| Claude API 키 | [Claude Console](https://platform.claude.com/settings/keys)에서 발급한 키와 충전된 잔액 | Claude Pro/Max 같은 구독과는 별개로, 쓴 만큼 결제됩니다 |
| 인터넷 연결 | `zeta-ai.io`, `api.zeta-ai.io`, `api.anthropic.com`에 접속 가능해야 함 | |

**설치하는 데는 Node.js나 다른 프로그램이 필요 없습니다.** 필요한 라이브러리(공식 Anthropic SDK)가 `vendor/` 폴더에 이미 들어 있어서, 폴더를 크롬에 불러오기만 하면 됩니다.

개발 중 확인한 환경은 아래와 같습니다.

| 항목 | 버전 |
|---|---|
| Google Chrome | 158 (macOS) |
| Anthropic TypeScript SDK (`@anthropic-ai/sdk`) | 1.19.0, 브라우저용으로 하나의 파일로 묶어 `vendor/anthropic-sdk.js`에 포함 |
| Claude 모델 | `claude-haiku-5-5`, `claude-opus-5-5` |

Edge, Whale 같은 다른 크로미움 기반 브라우저에서도 동작할 가능성이 높지만 확인하지 않았습니다.

## 설치하기

1. 이 폴더(`zeta-my-chat`)를 컴퓨터의 적당한 곳에 둡니다. 설치 후에도 크롬이 이 폴더를 계속 읽으므로 지우거나 옮기지 마세요.
2. 크롬 주소창에 `chrome://extensions`를 입력합니다.
3. 오른쪽 위 **개발자 모드**를 켭니다.
4. **압축해제된 확장 프로그램을 로드합니다**를 누르고 이 폴더를 고릅니다. (`manifest.json`이 들어 있는 폴더를 고르면 됩니다.)
5. 목록에 **Zeta 관계 분석 (테스트)**가 나타나면 설치가 끝난 것입니다.

> 크롬이 "개발자 모드 확장 프로그램을 사용 중지하세요"라는 안내를 띄울 수 있습니다. 직접 설치한 익스텐션에서는 흔한 안내이니 닫으면 됩니다.

### 코드를 고친 뒤 다시 적용하기

1. `chrome://extensions`에서 이 익스텐션의 새로고침 버튼(↻)을 누릅니다.
2. 열려 있는 제타 탭도 새로고침합니다.

권한(`manifest.json`의 `permissions`, `host_permissions`)이 바뀐 경우에는 크롬이 다시 허용해 달라고 할 수 있습니다.

## 처음 사용하기

### 1. API 키 저장 (처음 한 번)

1. [Claude Console](https://platform.claude.com/settings/keys)에서 API 키를 발급하고 소액을 충전합니다.
2. 제타 채팅방에서 오른쪽 **관계 분석** 버튼을 누르고 **설정 열기**를 누릅니다. 또는 `chrome://extensions`에서 이 익스텐션의 **세부정보 → 확장 프로그램 옵션**을 엽니다.
3. 키를 붙여넣고 **확인하고 저장**을 누릅니다. 이때 키가 맞는지 비용이 들지 않는 요청으로 확인합니다.

키는 이 브라우저 안에만 저장되고 Anthropic 서버로만 보내집니다. 키를 다른 곳(채팅, 메신저 등)에 붙여넣지 마세요.

### 2. 분석하기

1. 분석할 제타 채팅방에 들어가서 **관계 분석** 버튼을 누릅니다.
2. **키를 저장했어요 → 대화 불러오기**를 누릅니다. 이 방의 대화를 처음부터 모두 불러옵니다.
3. 대사가 많은 순서로 캐릭터 후보가 나오면 한 명을 고르고 **예상 비용 확인**을 누릅니다.
   - **이 버튼을 누르는 순간부터 이 방의 대화 내용이 Anthropic 서버로 전송됩니다.** (토큰 수를 세기 위해서입니다.)
4. 마지막 정리를 할 모델(Haiku 또는 Opus)을 고르고, 예상 비용을 확인한 뒤 **분석 시작**을 누릅니다.
5. 끝나면 **심쿵 모먼트**와 **이 사람 어때?** 탭에서 결과를 봅니다.

- 분석 중에 탭을 닫거나 새로고침하거나 **취소**를 누르면 바로 멈추고, 그 뒤로는 비용이 들지 않습니다.
- 결과는 저장되므로 나중에 패널을 다시 열어도 볼 수 있습니다. **다시 분석**을 누르면 같은 모델의 이전 결과는 새 결과로 바뀝니다.

### 예상 비용

메시지 600개(약 10만 토큰) 정도의 대화를 한 번 분석할 때의 어림값입니다. 실제 비용은 대화 길이와 Claude가 생각하는 양에 따라 달라지며, 분석이 끝나면 결과 아래에 실제 비용이 표시됩니다.

| 정리 모델 | 예상 비용 |
|---|---|
| Haiku 5.5 | 약 $0.03 |
| Opus 5.5 | 약 $0.34 |

요금(100만 토큰당): Haiku 5.5는 한 번에 보내는 양이 10만 토큰 이하일 때 입력 $0.10 / 출력 $0.50, 넘으면 $0.50 / $2.50입니다. Opus 5.5는 입력 $4 / 출력 $20입니다. 그래서 대화를 약 4만 토큰씩 나눠 읽어 Haiku의 낮은 요금 구간 안에 머물게 합니다.

## 시스템 아키텍처

### 구성 요소

```mermaid
flowchart LR
    subgraph Zeta["제타 탭 (zeta-ai.io)"]
        direction TB
        ZetaApp["제타 웹사이트"]
        Hook["page-hook.js<br/>페이지 안쪽(MAIN)에서 실행<br/>제타의 fetch를 감싸 대화 데이터 수집"]
        Content["content.js<br/>패널 뼈대 + 메시지 보관"]
        Relation["relation.js<br/>탭과 카드 화면"]
        ZetaApp -. "fetch 호출" .-> Hook
        Hook -- "window.postMessage<br/>(메시지 데이터만, 로그인 정보 제외)" --> Content
        Content -- "globalThis.zetaMc" --> Relation
    end

    subgraph Ext["익스텐션 내부"]
        direction TB
        BG["background.js<br/>백그라운드(서비스 워커)<br/>API 키 사용은 여기서만"]
        Analysis["analysis.js<br/>나눠 읽기 → 정리<br/>근거 번호 검증"]
        SDK["vendor/anthropic-sdk.js<br/>공식 Anthropic SDK 1.19.0"]
        Options["options.html / options.js<br/>API 키 설정 화면"]
        Store[("chrome.storage.local<br/>API 키, 분석 결과")]
        BG --> Analysis --> SDK
        Options -- "SAVE_KEY" --> BG
        BG <--> Store
    end

    ZetaAPI["api.zeta-ai.io<br/>제타 대화 API"]
    Claude["api.anthropic.com<br/>Claude API"]

    Hook -- "전체 대화 페이지별 요청<br/>(제타의 인증 헤더를 빌려 씀)" --> ZetaAPI
    Relation -- "chrome.runtime 메시지 / 포트<br/>GET_STATE · ESTIMATE · ANALYZE" --> BG
    SDK -- "HTTPS (스트리밍)" --> Claude
```

| 파일 | 실행 위치 | 하는 일 |
|---|---|---|
| `manifest.json` | — | 익스텐션 설정: 권한, 어떤 페이지에 어떤 스크립트를 넣을지 |
| `page-hook.js` | 제타 페이지 안쪽 (MAIN world) | 제타가 쓰는 `window.fetch`를 감싸서 대화 데이터를 보고, 제타의 인증 헤더를 빌려 방의 전체 대화를 페이지 단위로 불러옵니다. 인증 값은 이 파일 밖으로 내보내지 않습니다. |
| `content.js` | 익스텐션 전용 공간 (isolated world) | 오른쪽 버튼과 패널 뼈대를 만들고, 받은 메시지를 보관하고, 방 이동을 감지합니다. |
| `relation.js` | 익스텐션 전용 공간 | 탭, 분석 단계 화면, 결과 카드를 그립니다. 대화와 분석 글은 모두 글자로만 넣어서(`textContent`) HTML로 해석되지 않게 합니다. |
| `styles.css` | 제타 페이지 | 패널, 티켓 카드, 관찰 노트, 키워드 필 모양 |
| `background.js` | 백그라운드 (서비스 워커, ES 모듈) | API 키 저장·확인, 비용 계산과 분석 실행, 결과 저장, 오류를 쉬운 말로 바꾸기. 분석 중에는 크롬이 백그라운드를 끄지 않도록 20초마다 깨웁니다. |
| `analysis.js` | 백그라운드 | Claude에게 보내는 지시문과 답 형식(JSON schema), 대화 나누기, 사건 잇기, 근거 번호 검증 |
| `options.html`, `options.js` | 익스텐션 설정 페이지 | API 키 입력, 확인, 삭제 |
| `vendor/anthropic-sdk.js` | 백그라운드 | 공식 Anthropic TypeScript SDK를 브라우저용 파일 하나로 묶은 것 (라이선스: `vendor/anthropic-sdk.LICENSE.txt`, Apache 2.0) |

### 분석 흐름

```mermaid
sequenceDiagram
    actor U as 사용자
    participant P as 패널 (relation.js)
    participant H as page-hook.js
    participant B as background.js + analysis.js
    participant C as Claude API

    U->>P: 대화 불러오기
    P->>H: FETCH_ALL (방 번호)
    loop 처음 메시지까지 (최대 500페이지)
        H->>H: api.zeta-ai.io에 다음 페이지 요청
        H-->>P: MESSAGES (나와 캐릭터의 메시지)
    end
    U->>P: 캐릭터 선택 → 예상 비용 확인
    P->>B: ESTIMATE (대화 전체)
    B->>C: count_tokens (토큰 수 세기, 무료)
    B-->>P: 나눠 읽을 횟수, 모델별 예상 비용
    U->>P: 정리 모델 선택 → 분석 시작
    P->>B: ANALYZE
    loop 대화 구간마다 (약 4만 토큰씩)
        B->>C: Haiku 5.5 — 사건 나누기, 심쿵 후보, 일상 발언 후보, 구간 인상
        C-->>B: JSON (메시지 번호로만 근거 표시)
        B-->>P: PROGRESS
    end
    B->>C: Haiku 또는 Opus 5.5 — 심쿵 모먼트, 인식 카드, 키워드 정리
    C-->>B: JSON
    B->>B: 번호 검증 후 원문 꺼내기, 결과 저장
    B-->>P: RESULT
    P-->>U: 심쿵 모먼트 / 이 사람 어때? 탭
```

1. **나눠 읽기 (항상 Haiku 5.5):** 대화를 약 4만 토큰씩 나누되, 내 메시지 바로 앞에서만 잘라서 "내 말 → 캐릭터 반응"이 갈라지지 않게 합니다. 구간마다 사건 경계, 심쿵 모먼트 후보, 일상 발언 후보, 그 구간의 전체 인상을 받습니다. 앞 구간의 마지막 사건을 함께 알려줘서 구간 경계를 넘는 사건을 하나로 이어 붙입니다.
2. **정리 (Haiku 또는 Opus 5.5):** 후보와 사건 요약, 캐릭터 말투 예시를 모아 카드 내용을 씁니다.
3. **검증:** Claude는 근거를 메시지 번호로만 답합니다. 후보 목록에 없는 번호, 내 메시지가 아닌 번호, 다른 사건의 번호는 버립니다. 근거가 하나도 남지 않은 카드도 버립니다. 화면에 보이는 내 채팅은 익스텐션이 원본에서 꺼낸 글입니다.
4. 한 구간을 Claude가 거절하거나 오류가 나면 그 구간만 빼고 계속합니다. 결과 아래에 빠진 날짜와 메시지 수를 알려줍니다.

Claude에게는 adaptive thinking, 정해진 JSON 형식으로 답하게 하는 structured outputs, 스트리밍을 사용합니다. 지시문은 모두 [analysis.js](analysis.js)에 있습니다.

### 저장되는 데이터

모두 이 브라우저의 `chrome.storage.local`에만 저장됩니다. 제타 페이지는 이 저장소를 읽을 수 없습니다. 지원하는 크롬에서는 제타 탭에서 도는 익스텐션 스크립트도 읽지 못하게 한 번 더 막습니다(`TRUSTED_CONTEXTS`).

| 키 | 내용 |
|---|---|
| `apiKey` | Claude API 키 |
| `relation:{방 번호}` | 그 방의 마지막 분석 결과 (정리: Haiku) |
| `relation:{방 번호}:opus` | 그 방의 마지막 분석 결과 (정리: Opus) |

대화 원문은 저장하지 않습니다. 결과 카드에 박제된 내 채팅만 결과와 함께 저장됩니다.

## 개인정보와 보안

- **예상 비용 확인** 또는 **분석 시작**을 누를 때만 그 방의 대화가 Anthropic으로 전송됩니다. 그 전에는 아무것도 보내지 않습니다.
- 제타의 로그인 정보(인증 헤더)는 제타 서버로 가는 요청에만 쓰이고, 패널이나 Anthropic으로 넘어가지 않습니다.
- API 키는 백그라운드와 설정 화면에서만 다룹니다.
- 키를 지우려면 설정 화면에서 **저장된 키 삭제**를 누릅니다. 결과까지 모두 지우려면 익스텐션을 삭제하면 됩니다.

## 문제 해결

| 증상 | 해결 |
|---|---|
| 오른쪽에 **관계 분석** 버튼이 안 보임 | 제타 탭을 새로고침합니다. `chrome://extensions`에서 익스텐션이 켜져 있는지 확인합니다. |
| "익스텐션이 업데이트됐어요. 페이지를 새로고침해 주세요." | 익스텐션을 다시 불러온 뒤 제타 탭을 새로고침하지 않은 경우입니다. 제타 탭을 새로고침합니다. |
| "익스텐션이 응답하지 않아요" | 크롬을 최신 버전으로 업데이트합니다. 익스텐션 폴더에 `vendor/anthropic-sdk.js`를 포함한 모든 파일이 있는지도 확인합니다. |
| "응답이 없어요" (대화 불러오기 중) | 제타 탭을 새로고침한 뒤 다시 시도합니다. 제타에 로그인되어 있는지 확인합니다. |
| "API 키가 올바르지 않아요" | 설정에서 키를 다시 확인하고 저장합니다. |
| "API 잔액이 부족해요" | Claude Console에서 충전합니다. |
| "요청 한도에 걸렸어요" | 잠시 뒤 다시 시도합니다. 새 계정은 분당 요청 한도가 낮을 수 있습니다. |
| "Claude가 이 대화를 분석하지 못했어요" | 수위가 높은 내용이 많으면 Claude가 분석을 거절할 수 있습니다. |
| 이전 결과가 사라짐 | v0.4 이전 형식의 결과는 새 화면에서 보이지 않습니다. 다시 분석합니다. |

## 알려진 한계

- 제타의 내부 데이터 형식(`api.zeta-ai.io/v1/rooms/{방}/messages`)에 맞춰 만들었습니다. 제타가 이 형식을 바꾸면 대화를 불러오지 못할 수 있습니다.
- 한 방에서 최대 500페이지(메시지 약 1만 개)까지만 불러옵니다. 넘으면 불러온 만큼만 분석하고 화면에 알려줍니다.
- 캐릭터 1명이 나를 보는 시선만 분석합니다.
- 분석 중에는 제타 탭을 열어 두어야 합니다.
- 분석 결과는 Claude가 대화를 해석한 것이라 매번 조금씩 달라질 수 있습니다.

## 개발 참고: SDK 다시 묶기

`vendor/anthropic-sdk.js`를 새 버전 SDK로 바꾸고 싶을 때만 필요합니다. 평소 사용이나 코드 수정에는 필요 없습니다.

- 필요한 것: Node.js 20 이상, npm
- 확인한 버전: `@anthropic-ai/sdk` 1.19.0, `esbuild` 0.28.2

```bash
mkdir sdk-build && cd sdk-build && npm init -y && npm install @anthropic-ai/sdk esbuild
```

```bash
echo 'export { default, default as Anthropic } from "@anthropic-ai/sdk";' > entry.js
```

```bash
npx esbuild entry.js --bundle --minify --format=esm --platform=browser --target=chrome111 --legal-comments=inline --outfile=anthropic-sdk.js
```

만든 `anthropic-sdk.js`를 이 폴더의 `vendor/`에 덮어쓰고, SDK 패키지의 `LICENSE` 파일도 `vendor/anthropic-sdk.LICENSE.txt`로 함께 바꿉니다. 그다음 익스텐션을 다시 불러와 분석이 정상적으로 되는지 확인합니다.
