// 익스텐션의 백그라운드. API 키를 다루고 Claude를 호출하는 일은 모두 여기서만 한다.
// 제타 페이지와 패널은 키를 볼 수 없고, 분석 결과만 전달받는다.
import Anthropic from "./vendor/anthropic-sdk.js";
import { analyze, estimate, AnalysisError, READ_MODEL, WRITERS, RESULT_VERSION } from "./analysis.js";

// 저장소(API 키 포함)를 제타 탭에서 도는 익스텐션 스크립트가 읽지 못하게 막는 추가 보호.
// 구버전 크롬(123에서 확인)에는 이 기능이 없어서, 있을 때만 쓴다.
// 없어도 제타 페이지 자체는 익스텐션 저장소를 읽을 수 없다.
chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });

// 방마다, 정리 모델마다 마지막 결과를 하나씩 저장한다.
// (v0.3.0까지는 모델 구분 없이 "relation:방번호"에 저장했고, 그건 Haiku 결과다)
const resultKey = (roomId, writer) => (writer === "haiku" ? `relation:${roomId}` : `relation:${roomId}:${writer}`);

async function getResults(roomId) {
  const keys = Object.keys(WRITERS).map((writer) => resultKey(roomId, writer));
  const saved = await chrome.storage.local.get(keys);
  const results = {};
  for (const writer of Object.keys(WRITERS)) {
    const result = saved[resultKey(roomId, writer)];
    // 예전 형식(v0.3) 결과는 새 화면으로 보여줄 수 없어 건너뛴다
    if (result?.version === RESULT_VERSION) results[writer] = result;
  }
  return results;
}

const getApiKey = async () => (await chrome.storage.local.get("apiKey")).apiKey || "";

const makeClient = (apiKey) =>
  // dangerouslyAllowBrowser: 사용자가 직접 넣은 본인 키를 백그라운드에서만 쓰므로 허용한다
  new Anthropic({ apiKey, maxRetries: 5, dangerouslyAllowBrowser: true });

const isTransient = (e) =>
  e instanceof Anthropic.APIConnectionError ||
  e instanceof Anthropic.RateLimitError ||
  e instanceof Anthropic.InternalServerError;

function explain(e) {
  if (e instanceof AnalysisError) {
    switch (e.message) {
      case "refusal":
      case "all_skipped":
        return "Claude가 이 대화를 분석하지 못했어요. 수위가 높은 내용이 있으면 거절될 수 있어요.";
      case "no_scenes":
        return "심쿵 모먼트나 나를 보여주는 말을 충분히 찾지 못했어요. 대화를 더 나눈 뒤 다시 시도해 주세요.";
      default:
        return "답변이 중간에 끊겼어요. 다시 시도해 주세요.";
    }
  }
  if (e instanceof Anthropic.AuthenticationError) return "API 키가 올바르지 않아요. 설정에서 키를 확인해 주세요.";
  if (e instanceof Anthropic.PermissionDeniedError) return "이 API 키로는 사용할 수 없어요. Claude Console에서 권한을 확인해 주세요.";
  if (e instanceof Anthropic.RateLimitError) return "요청 한도에 걸렸어요. 잠시 뒤 다시 시도해 주세요.";
  if (e instanceof Anthropic.APIConnectionError) return "Claude 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.";
  if (e instanceof Anthropic.APIError) {
    if (/credit balance/i.test(e.message)) return "API 잔액이 부족해요. Claude Console에서 충전해 주세요.";
    return `Claude 서버에서 오류가 났어요 (${e.status ?? "알 수 없음"}).`;
  }
  console.error(e);
  return "알 수 없는 문제가 생겼어요. 다시 시도해 주세요.";
}

// --- 짧은 요청 (키 확인, 저장된 결과 읽기) ---

const isOptionsPage = (sender) => sender.url?.startsWith(chrome.runtime.getURL("options.html"));

async function handleMessage(message, sender) {
  switch (message?.type) {
    case "GET_STATE": {
      return { hasKey: Boolean(await getApiKey()), results: await getResults(message.roomId) };
    }
    case "OPEN_OPTIONS":
      await chrome.runtime.openOptionsPage();
      return { ok: true };
    case "SAVE_KEY": {
      if (!isOptionsPage(sender)) return { ok: false };
      try {
        await makeClient(message.apiKey).models.retrieve(READ_MODEL); // 무료 요청으로 키가 맞는지만 확인
      } catch (e) {
        return { ok: false, error: explain(e) };
      }
      await chrome.storage.local.set({ apiKey: message.apiKey });
      return { ok: true };
    }
    default:
      return { ok: false };
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse, (e) => sendResponse({ ok: false, error: explain(e) }));
  return true; // 답을 나중에 보낸다는 표시
});

// --- 오래 걸리는 요청 (비용 확인, 분석) ---

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "relation") return;
  const controller = new AbortController();
  // 탭을 닫거나 취소하면 더 이상 비용이 들지 않게 바로 멈춘다
  port.onDisconnect.addListener(() => controller.abort());
  const send = (payload) => {
    if (!controller.signal.aborted) port.postMessage(payload);
  };

  port.onMessage.addListener(async (request) => {
    // 크롬은 30초 동안 조용한 백그라운드를 꺼 버리므로, 작업하는 동안 깨어 있게 한다
    const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), 20_000);
    try {
      const apiKey = await getApiKey();
      if (!apiKey) return send({ type: "NEED_KEY" });
      const client = makeClient(apiKey);
      const { signal } = controller;

      if (request.type === "ESTIMATE") {
        send({ type: "ESTIMATE", estimate: await estimate(client, request.messages, signal) });
      } else if (request.type === "ANALYZE") {
        const result = await analyze(client, {
          messages: request.messages,
          character: request.character,
          writer: request.writer,
          charsPerToken: request.charsPerToken,
          signal,
          isTransient,
          onProgress: (progress) => send({ type: "PROGRESS", progress }),
        });
        result.createdAt = Date.now();
        await chrome.storage.local.set({ [resultKey(request.roomId, result.writer)]: result });
        send({ type: "RESULT", result });
      }
    } catch (e) {
      if (!controller.signal.aborted) send({ type: "ERROR", message: explain(e) });
    } finally {
      clearInterval(keepAlive);
    }
  });
});
