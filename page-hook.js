// 제타 페이지 "안쪽"(MAIN world)에서 실행되는 스크립트.
// 제타 코드가 서버에 요청을 보내는 길목(window.fetch)에 서서
//  1) 제타가 받아오는 메시지 데이터를 같이 보고
//  2) 제타가 쓰는 요청 정보(출입증 포함)를 빌려 전체 대화를 직접 불러온다.
//  3) 이 방에서 쓰는 내 프로필 사진 주소를 찾아 둔다.
// 출입증(authorization) 값은 이 파일 밖으로 절대 내보내지 않는다.
(() => {
  if (window.__zetaMcHooked) return;
  window.__zetaMcHooked = true;

  const API_ORIGIN = "https://api.zeta-ai.io";
  const MESSAGES_PATH = /^\/v1\/rooms\/([\w-]+)\/messages$/;
  const PROFILE_PATH = /^\/v1\/rooms\/([\w-]+)\/user-plot-chat-profiles\/me$/; // 이 방의 내 프로필
  const IMAGE_ORIGIN = "https://image.zeta-ai.io";
  const PAGE_LIMIT = 20;
  const MAX_PAGES = 500; // 안전장치: 최대 500페이지(약 1만 개 메시지)
  const PAGE_DELAY_MS = 250; // 서버에 부담을 주지 않도록 페이지 사이에 잠깐 쉼

  const originalFetch = window.fetch;
  let savedHeaders = null;
  let currentRun = 0; // 새 요청이 오면 이전 요청은 멈춘다
  const profileImages = new Map(); // 방 번호 → 내 프로필 사진 주소(크기 옵션 뺀 원본), 없으면 null

  const post = (payload) =>
    window.postMessage({ source: "zeta-mc-main", ...payload }, location.origin);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // 응답 JSON에서 필요한 정보만 남긴다 (내 메시지와 캐릭터 메시지 모두)
  function pickMessages(data) {
    return (data?.messages || [])
      .filter((m) => m?.sender?.type === "USER" || m?.sender?.type === "BOT")
      .map((m) => ({
        id: m.id,
        role: m.sender.type,
        time: m.messageTime,
        // 한 메시지는 여러 조각(대사, 지문)으로 나뉘어 있다
        parts: (m.contents || [])
          .filter((c) => c?.type === "TEXT" && typeof c.text === "string" && c.text.trim())
          .map((c) => ({
            speaker: typeof c.speakerName === "string" ? c.speakerName.trim() : "",
            position: c.position || "",
            text: c.text.trim(),
          })),
      }))
      .filter((m) => m.id && m.parts.length > 0);
  }

  // 프로필 응답 안에서 사진 주소를 찾는다. 응답 모양을 몰라도 되도록 전체를 훑는다.
  // 제타 이미지 서버의 프로필 사진만 인정하고, 기본 이미지는 "사진 없음"으로 본다.
  function findProfileImage(data) {
    const found = [];
    const visit = (value, key, depth) => {
      if (depth > 8 || value == null) return;
      if (typeof value === "string") {
        let url;
        try {
          url = new URL(value, IMAGE_ORIGIN);
        } catch {
          return;
        }
        const isImage = /^\/(profile-image|user-chat-profile-image)\/[\w./-]+\.(png|jpe?g|webp|gif)$/i.test(url.pathname);
        if (url.origin === IMAGE_ORIGIN && isImage) found.push({ key, url: url.origin + url.pathname });
        return;
      }
      if (typeof value === "object") {
        for (const [k, v] of Object.entries(value)) visit(v, k, depth + 1);
      }
    };
    visit(data, "", 0);
    // 이름에 image/profile이 들어간 항목을 먼저 고른다
    const best = found.find((f) => /image|profile/i.test(f.key)) || found[0];
    if (!best || /default-profile/i.test(best.url)) return null;
    return best.url;
  }

  function rememberProfile(roomId, data) {
    const image = findProfileImage(data);
    profileImages.set(roomId, image);
    post({ type: "PROFILE", roomId, image });
  }

  // 패널이 사진을 물어보면: 이미 본 응답이 있으면 그대로, 없으면 직접 한 번 불러온다
  async function sendProfile(roomId) {
    if (profileImages.has(roomId)) return post({ type: "PROFILE", roomId, image: profileImages.get(roomId) });
    if (!savedHeaders) return;
    try {
      const res = await originalFetch(`${API_ORIGIN}/v1/rooms/${roomId}/user-plot-chat-profiles/me`, {
        headers: savedHeaders,
      });
      if (res.ok) rememberProfile(roomId, await res.json());
    } catch {
      // 사진은 꾸밈 요소라 실패해도 조용히 넘어간다
    }
  }

  // --- 1) 길목에서 엿듣기 ---
  window.fetch = async function (input, init) {
    const response = await originalFetch.apply(this, arguments);
    try {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.origin === API_ORIGIN) {
        const headers = new Headers(input instanceof Request ? input.headers : undefined);
        new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
        if (headers.has("authorization")) savedHeaders = headers;

        const match = url.pathname.match(MESSAGES_PATH);
        if (match && response.ok) {
          response
            .clone()
            .json()
            .then((data) =>
              post({ type: "MESSAGES", roomId: match[1], messages: pickMessages(data) })
            )
            .catch(() => {});
        }

        const profile = url.pathname.match(PROFILE_PATH);
        if (profile && response.ok) {
          response
            .clone()
            .json()
            .then((data) => rememberProfile(profile[1], data))
            .catch(() => {});
        }
      }
    } catch {
      // 엿듣기에 실패해도 제타 동작에는 영향을 주지 않는다
    }
    return response;
  };

  // --- 2) 전체 대화 직접 불러오기 ---
  async function fetchPage(roomId, cursor) {
    const url = new URL(`${API_ORIGIN}/v1/rooms/${roomId}/messages`);
    url.searchParams.set("limit", String(PAGE_LIMIT));
    if (cursor) url.searchParams.set("cursor", cursor);
    const res = await originalFetch(url, { headers: savedHeaders });
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  async function fetchAll(roomId) {
    const run = ++currentRun;
    const isStale = () => run !== currentRun;
    if (!savedHeaders) {
      post({
        type: "ERROR",
        roomId,
        message: "아직 제타의 요청을 보지 못했어요. 페이지를 새로고침한 뒤 다시 눌러 주세요.",
      });
      return;
    }

    const seen = new Set();
    let pages = 0;
    let truncated = false;

    // 한 페이지를 처리하고, 처음 보는 메시지가 몇 개였는지 돌려준다
    const handle = (data) => {
      pages++;
      let fresh = 0;
      for (const m of data?.messages || []) {
        if (m?.id && !seen.has(m.id)) {
          seen.add(m.id);
          fresh++;
        }
      }
      post({ type: "MESSAGES", roomId, messages: pickMessages(data) });
      post({ type: "PROGRESS", roomId, pages, total: seen.size });
      return fresh;
    };

    try {
      const first = await fetchPage(roomId, null);
      if (isStale()) return;
      handle(first);

      // 커서가 어느 쪽이 과거인지 확실하지 않으므로 양쪽 모두 끝까지 따라간다
      for (const key of ["nextCursor", "prevCursor"]) {
        let cursor = first?.[key];
        while (cursor) {
          if (pages >= MAX_PAGES) {
            truncated = true;
            break;
          }
          await sleep(PAGE_DELAY_MS);
          if (isStale()) return;
          const data = await fetchPage(roomId, cursor);
          if (isStale()) return;
          if (handle(data) === 0) break;
          cursor = data?.[key];
        }
      }
      post({ type: "DONE", roomId, pages, total: seen.size, truncated });
    } catch (e) {
      if (isStale()) return;
      const message =
        e.status === 401
          ? "로그인 정보가 만료된 것 같아요. 페이지를 새로고침한 뒤 다시 눌러 주세요."
          : `불러오는 중 문제가 생겼어요 (${e.message}).`;
      post({ type: "ERROR", roomId, message });
    }
  }

  // 익스텐션 패널(content.js)의 요청 받기
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "zeta-mc") return;
    const { type, roomId } = event.data;
    if (typeof roomId !== "string" || !/^[\w-]+$/.test(roomId)) return;
    if (type === "FETCH_ALL") fetchAll(roomId);
    if (type === "FETCH_PROFILE") sendProfile(roomId);
  });
})();
