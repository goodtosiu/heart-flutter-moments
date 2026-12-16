// 익스텐션 패널의 뼈대와 데이터 담당 스크립트 (최상위 페이지 zeta-ai.io에서만 동작).
// - 화면 가운데에 뜨는 패널(탭 자리, 닫기 버튼, 내용 칸)을 만든다. 탭과 내용은 relation.js가 그린다.
// - page-hook.js가 보내 주는 메시지 데이터를 모아 둔다.
(() => {
  if (window.self !== window.top) return; // 채팅창 iframe 등에서는 할 일이 없다
  if (document.getElementById("zeta-mychat-panel")) return;

  // --- 데이터 보관 ---
  const getRoomId = () => location.pathname.split("/rooms/")[1]?.split("/")[0] || null;

  let currentRoomId = getRoomId();
  const store = new Map(); // 메시지 id → { id, role, time, ts, parts } (나와 캐릭터 모두)
  let loading = false;
  let pendingLoad = null; // 전체 불러오기가 끝나기를 기다리는 쪽에 알려줄 때 사용
  let watchdog = null;
  const roomListeners = [];
  const profileImages = new Map(); // 방 번호 → 내 프로필 사진 주소(없으면 null)
  const profileListeners = [];
  const isZetaImage = (url) => typeof url === "string" && url.startsWith("https://image.zeta-ai.io/");

  // 내 프로필 사진: 아직 모르면 page-hook.js에 물어보고 undefined를 돌려준다
  function getProfileImage() {
    if (!currentRoomId) return null;
    if (profileImages.has(currentRoomId)) return profileImages.get(currentRoomId);
    window.postMessage({ source: "zeta-mc", type: "FETCH_PROFILE", roomId: currentRoomId }, location.origin);
    return undefined;
  }

  function finishLoad(error, info) {
    clearTimeout(watchdog);
    loading = false;
    const pending = pendingLoad;
    pendingLoad = null;
    if (error) pending?.reject(new Error(error));
    else pending?.resolve(info);
  }

  // 30초 동안 아무 소식이 없으면 멈춘 것으로 본다
  function armWatchdog() {
    clearTimeout(watchdog);
    watchdog = setTimeout(() => finishLoad("응답이 없어요. 페이지를 새로고침한 뒤 다시 시도해 주세요."), 30_000);
  }

  // 이 방의 모든 메시지를 처음부터 다시 불러온다. 끝나면 { truncated }를 돌려준다.
  function loadAll() {
    resetIfRoomChanged();
    if (!currentRoomId) return Promise.reject(new Error("채팅방에 들어간 뒤 눌러 주세요."));
    if (pendingLoad) return pendingLoad.promise;
    loading = true;
    store.clear();
    const pending = {};
    pending.promise = new Promise((resolve, reject) => Object.assign(pending, { resolve, reject }));
    pendingLoad = pending;
    armWatchdog();
    window.postMessage({ source: "zeta-mc", type: "FETCH_ALL", roomId: currentRoomId }, location.origin);
    return pending.promise;
  }

  function resetIfRoomChanged() {
    const roomId = getRoomId();
    if (roomId !== currentRoomId) {
      currentRoomId = roomId;
      store.clear();
      finishLoad("채팅방이 바뀌어서 멈췄어요.");
      roomListeners.forEach((listener) => listener());
    }
  }

  function addMessages(messages) {
    for (const m of messages) {
      const ts = Date.parse(m.time);
      store.set(m.id, { ...m, ts: Number.isNaN(ts) ? 0 : ts });
    }
  }

  // 오래된 것 → 최신 순
  const sortedMessages = () =>
    [...store.values()].sort((a, b) => a.ts - b.ts || String(a.time).localeCompare(String(b.time)));

  // --- 패널 뼈대 ---
  const toggleBtn = document.createElement("button");
  toggleBtn.id = "zeta-mychat-toggle";
  toggleBtn.textContent = "관계 분석";

  const panel = document.createElement("aside");
  panel.id = "zeta-mychat-panel";
  panel.innerHTML = `
    <div class="zeta-mc-header">
      <div class="zeta-mc-tabs" role="tablist" id="zeta-mc-tabs"></div>
      <button class="zeta-mc-btn" id="zeta-mc-close">닫기</button>
    </div>
    <div class="zeta-mc-list" id="zeta-mc-relation"></div>
  `;
  document.body.appendChild(toggleBtn);
  document.body.appendChild(panel);

  toggleBtn.addEventListener("click", () => {
    resetIfRoomChanged();
    panel.classList.toggle("open");
  });
  panel.querySelector("#zeta-mc-close").addEventListener("click", () => {
    panel.classList.remove("open");
  });

  // --- page-hook.js가 보내는 데이터 받기 ---
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.source !== "zeta-mc-main") return;
    const data = event.data;
    resetIfRoomChanged();
    if (data.roomId && data.roomId !== currentRoomId) return;

    if (data.type === "PROFILE" && data.roomId) {
      profileImages.set(data.roomId, isZetaImage(data.image) ? data.image : null);
      if (data.roomId === currentRoomId) profileListeners.forEach((listener) => listener());
    } else if (data.type === "MESSAGES" && Array.isArray(data.messages)) {
      addMessages(data.messages);
    } else if (data.type === "PROGRESS" && loading) {
      armWatchdog();
    } else if (data.type === "DONE" && loading) {
      finishLoad(null, { truncated: Boolean(data.truncated) });
    } else if (data.type === "ERROR" && loading) {
      finishLoad(data.message);
    }
  });

  // 제타는 새로고침 없이 방을 이동하므로 주소 변화를 주기적으로 확인
  setInterval(resetIfRoomChanged, 1000);

  // relation.js가 쓰는 기능. 익스텐션 전용 공간이라 제타 페이지에서는 보이지 않는다.
  globalThis.zetaMc = {
    container: panel.querySelector("#zeta-mc-relation"),
    tabs: panel.querySelector("#zeta-mc-tabs"),
    getRoomId: () => currentRoomId,
    getMessages: sortedMessages,
    loadAll,
    onRoomChange: (listener) => roomListeners.push(listener),
    getProfileImage,
    onProfileChange: (listener) => profileListeners.push(listener),
  };
})();
