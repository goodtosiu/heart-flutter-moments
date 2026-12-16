// 관계 분석 패널: "심쿵 모먼트"와 "이 사람 어때?" 두 탭을, 내 채팅 원문을 근거로 보여준다.
// 실제 분석은 background.js가 하고, 여기서는 순서대로 화면만 바꾼다.
(() => {
  const app = globalThis.zetaMc;
  if (!app) return; // 채팅창 iframe 등 패널이 없는 곳

  const MAX_CANDIDATES = 8;
  const RELOAD_HINT = "익스텐션이 업데이트됐어요. 페이지를 새로고침해 주세요.";
  const REPLY_TIMEOUT_MS = 10_000; // 백그라운드가 이 시간 동안 답이 없으면 고장으로 본다
  const NO_REPLY_HINT =
    "익스텐션이 응답하지 않아요. 크롬을 최신 버전으로 업데이트하고, 익스텐션 폴더에 빠진 파일이 없는지 확인해 주세요.";
  // 마지막 정리 단계에 쓸 수 있는 모델 (analysis.js의 WRITERS와 같은 이름)
  const WRITERS = [
    { key: "haiku", label: "Haiku", note: "저렴함" },
    { key: "opus", label: "Opus", note: "표현이 더 섬세할 수 있음" },
  ];
  const writerLabel = (key) => WRITERS.find((w) => w.key === key)?.label ?? key;

  let view = { name: "loading" };
  let job = null; // 진행 중인 분석 { roomId, character, writer, port, progress }

  // --- 화면 조각 만들기 (대화와 분석 결과는 항상 글자로만 넣는다) ---
  function el(tag, className, ...children) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children.filter((c) => c != null));
    return node;
  }
  function button(label, onClick, className = "zeta-mc-primary") {
    const node = el("button", className, label);
    node.type = "button";
    node.addEventListener("click", onClick);
    return node;
  }

  const formatDate = (time) => {
    const date = new Date(time);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("ko-KR", { month: "long", day: "numeric" });
  };
  // 이름 끝 글자에 받침이 있으면 "과", 없으면 "와" (예: 하룬과, 지혜와)
  const withName = (name = "") => {
    const code = name.charCodeAt(name.length - 1) - 0xac00;
    return `${name}${code >= 0 && code < 11172 && code % 28 !== 0 ? "과" : "와"}`;
  };
  const formatCost = (cost) => (cost < 0.01 ? "$0.01 미만" : `약 $${cost.toFixed(2)}`);

  function show(next) {
    view = next;
    render();
  }

  // --- 백그라운드와 대화하기 ---
  async function send(message) {
    let timer;
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error(NO_REPLY_HINT)), REPLY_TIMEOUT_MS);
    });
    const reply = (async () => {
      try {
        return await chrome.runtime.sendMessage(message);
      } catch {
        throw new Error(RELOAD_HINT);
      }
    })();
    try {
      return await Promise.race([reply, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  // 요청 하나를 보내고 끝날 때까지 기다린다. onStart로 연결을 넘겨 취소할 수 있게 한다.
  function request(payload, { onStart, onProgress } = {}) {
    return new Promise((resolve, reject) => {
      let port;
      try {
        port = chrome.runtime.connect({ name: "relation" });
      } catch {
        return reject(new Error(RELOAD_HINT));
      }
      onStart?.(port);
      port.onMessage.addListener((message) => {
        if (message.type === "PROGRESS") return onProgress?.(message.progress);
        port.disconnect();
        if (message.type === "ERROR") reject(new Error(message.message));
        else resolve(message);
      });
      port.onDisconnect.addListener(() => reject(new Error("분석이 중간에 멈췄어요. 다시 시도해 주세요.")));
      port.postMessage(payload);
    });
  }

  // 기다리는 동안 방을 옮겼으면 결과를 화면에 반영하지 않는다
  async function step(task) {
    const roomId = app.getRoomId();
    const isHere = () => app.getRoomId() === roomId;
    try {
      await task(roomId, isHere);
    } catch (e) {
      if (isHere()) show({ name: "error", message: e.message });
    }
  }

  // --- 단계별 동작 ---
  const refresh = () =>
    step(async (roomId, isHere) => {
      if (!roomId) return show({ name: "noRoom" });
      if (job?.roomId === roomId) return show({ name: "running" });
      show({ name: "loading" });
      const state = await send({ type: "GET_STATE", roomId });
      if (!isHere()) return;
      if (Object.keys(state.results).length > 0) showResults(state.results);
      else show({ name: state.hasKey ? "start" : "needKey" });
    });

  // 저장된 결과들을 보여준다. 고른 모델이 없으면 가장 최근 결과부터.
  function showResults(results, writer) {
    const latest = Object.values(results).sort((a, b) => b.createdAt - a.createdAt)[0];
    show({ name: "result", results, writer: results[writer] ? writer : latest.writer });
  }

  const collect = () =>
    step(async (roomId, isHere) => {
      const state = await send({ type: "GET_STATE", roomId });
      if (!isHere()) return;
      if (!state.hasKey) return show({ name: "needKey" });
      show({ name: "busy", message: "대화를 처음부터 모두 불러오는 중이에요..." });
      const { truncated } = await app.loadAll();
      if (!isHere()) return;

      const messages = app.getMessages().map(({ role, time, parts }) => ({ role, time, parts }));
      const counts = new Map();
      for (const m of messages) {
        if (m.role !== "BOT") continue;
        for (const p of m.parts) {
          if (p.position === "LEFT" && p.speaker) counts.set(p.speaker, (counts.get(p.speaker) || 0) + 1);
        }
      }
      const candidates = [...counts].sort((a, b) => b[1] - a[1]).slice(0, MAX_CANDIDATES);
      if (!messages.some((m) => m.role === "USER")) throw new Error("이 방에서 내가 보낸 채팅을 찾지 못했어요.");
      if (candidates.length === 0) throw new Error("대사가 있는 캐릭터를 찾지 못했어요.");
      show({ name: "pick", messages, candidates, character: candidates[0][0], truncated, results: state.results });
    });

  const checkCost = (picked) =>
    step(async (roomId, isHere) => {
      show({ name: "busy", message: "예상 비용을 계산하는 중이에요..." });
      const res = await request({ type: "ESTIMATE", messages: picked.messages });
      if (!isHere()) return;
      if (res.type === "NEED_KEY") return show({ name: "needKey" });
      show({ ...picked, name: "confirm", estimate: res.estimate, writer: picked.writer || "haiku" });
    });

  const runAnalysis = ({ messages, character, estimate, writer }) =>
    step(async (roomId, isHere) => {
      if (job) throw new Error("다른 방의 분석이 진행 중이에요. 끝난 뒤 다시 시도해 주세요.");
      const current = (job = { roomId, character, writer, progress: null });
      show({ name: "running" });
      try {
        const res = await request(
          { type: "ANALYZE", roomId, character, writer, messages, charsPerToken: estimate.charsPerToken },
          {
            onStart: (port) => (current.port = port),
            onProgress: (progress) => {
              current.progress = progress;
              if (isHere() && view.name === "running") render();
            },
          }
        );
        job = null;
        if (!isHere()) return;
        if (res.type === "NEED_KEY") return show({ name: "needKey" });
        const state = await send({ type: "GET_STATE", roomId }); // 다른 모델의 결과도 함께 보여주기 위해
        if (isHere()) showResults({ ...state.results, [writer]: res.result }, writer);
      } finally {
        if (job === current) job = null;
      }
    });

  function cancel() {
    job?.port?.disconnect(); // 연결을 끊으면 백그라운드가 분석을 멈춘다
    job = null;
    refresh();
  }

  // --- 화면 그리기 ---
  function progressText(progress) {
    if (progress?.step === "write") return `찾은 장면들을 카드로 정리하는 중이에요... (${writerLabel(job?.writer)})`;
    if (progress?.step === "read") return `대화를 읽는 중이에요... (${progress.current}/${progress.total})`;
    return "분석을 준비하는 중이에요...";
  }

  // --- 아이콘 (Tabler Icons, MIT 라이선스의 선 그림을 그대로 옮김) ---
  const ICONS = {
    heart: ["M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572"],
    notes: ["M5 3m0 2a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2z", "M9 7l6 0", "M9 11l6 0", "M9 15l4 0"],
    pin: ["M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0", "M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z"],
    clip: ["M15 7l-6.5 6.5a1.5 1.5 0 0 0 3 3l6.5 -6.5a3 3 0 0 0 -6 -6l-6.5 6.5a4.5 4.5 0 0 0 9 9l6.5 -6.5"],
  };
  function icon(name) {
    const NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("zeta-mc-icon");
    for (const d of ICONS[name]) {
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  }

  // --- 탭 ---
  const TABS = [
    { key: "moments", label: "심쿵 모먼트", icon: "heart" },
    { key: "traits", label: "이 사람 어때?", icon: "notes" },
  ];
  let tab = "moments";

  function renderTabs() {
    app.tabs.replaceChildren(
      ...TABS.map((t) => {
        const node = button("", () => {
          tab = t.key;
          render();
        }, "zeta-mc-tab");
        node.role = "tab";
        node.dataset.tab = t.key;
        node.setAttribute("aria-selected", String(tab === t.key));
        node.append(icon(t.icon), t.label);
        return node;
      })
    );
  }

  // --- 결과 카드 ---
  const voiceText = (text) => `“${text.replace(/^["“”']+|["“”']+$/g, "")}”`;
  const timeOf = (time) => new Date(time).getTime() || Infinity;
  const byTime = (getTime) => (a, b) => {
    const [x, y] = [getTime(a), getTime(b)];
    return x === y ? 0 : x - y;
  };

  // 박제된 내 채팅 하나 (원문 그대로)
  function quoteNode(quote) {
    const date = formatDate(quote.time);
    return el("div", "zeta-mc-quote", el("span", "zeta-mc-quote-label", date ? `나 · ${date}` : "나"), quote.text);
  }

  function eventLabel(event) {
    if (event.place) return `사건 ${event.no} · ${event.place}에서 한 말`;
    return event.title ? `사건 ${event.no} · ${event.title}` : `사건 ${event.no}`;
  }

  // 심쿵 모먼트: 시간 순서로 이어지는 사건 티켓
  function momentNode(m) {
    const meta = [m.event && `사건 ${m.event.no}`, formatDate(m.quotes[0].time), m.event?.place].filter(Boolean);
    return el(
      "div",
      "zeta-mc-moment",
      el("span", "zeta-mc-node", icon("heart")),
      el(
        "article",
        "zeta-mc-ticket",
        el(
          "div",
          "zeta-mc-ticket-top",
          el("p", "zeta-mc-meta", meta.join(" · ")),
          el("p", "zeta-mc-card-title", m.title),
          el("p", "zeta-mc-summary", m.summary)
        ),
        el("div", "zeta-mc-perforation"),
        el(
          "div",
          "zeta-mc-ticket-bottom",
          ...m.quotes.map(quoteNode),
          el("p", "zeta-mc-heart-voice", icon("heart"), el("span", "", voiceText(m.innerVoice)))
        )
      )
    );
  }

  // 이 사람 어때?: 관찰 노트
  function perceptionNode(p, index) {
    return el(
      "article",
      "zeta-mc-note-card",
      el("div", "zeta-mc-note-head", el("span", "zeta-mc-tag", `관찰 ${index + 1}`), icon("clip")),
      el("p", "zeta-mc-card-title", p.title),
      el("p", "zeta-mc-note-voice", voiceText(p.innerVoice)),
      ...p.evidence.flatMap((e) => [e.event && el("span", "zeta-mc-chip", icon("pin"), eventLabel(e.event)), quoteNode(e)])
    );
  }

  // 이 방에서 쓰는 내 프로필 사진. 채팅창은 64px짜리를 쓰지만 여기서는 크게 보여주므로 256px로 받는다
  // (레티나 화면에서 88px 원을 선명하게 채우는 크기). 실패하면 원본(768px)으로 한 번 더 시도하고, 그래도 안 되면 뺀다.
  const AVATAR_OPTIONS = "?w=256&q=85&f=webp";
  const brokenImages = new Set();
  function avatarNode() {
    const base = app.getProfileImage();
    if (!base || brokenImages.has(base)) return null;
    const img = document.createElement("img");
    img.className = "zeta-mc-avatar";
    img.alt = "내 프로필 사진";
    img.src = base + AVATAR_OPTIONS;
    img.addEventListener("error", () => {
      if (img.src !== base) {
        img.src = base;
      } else {
        brokenImages.add(base);
        img.remove();
      }
    });
    return img;
  }

  // 나를 한눈에 요약하는 키워드 필. 색으로 긍정/중립/부정을 구분한다.
  const TONE_LABELS = { positive: "긍정적인 인식", neutral: "중립적인 인식", negative: "부정적인 인식" };
  function keywordPills(keywords) {
    return el(
      "div",
      "zeta-mc-pills",
      ...keywords.map(({ text, tone }) => {
        const pill = el("span", `zeta-mc-pill zeta-mc-pill-${tone}`, text);
        pill.title = TONE_LABELS[tone] ?? "";
        return pill;
      })
    );
  }

  // 결과가 2개 이상이면 모델별로 바꿔 볼 수 있는 버튼을 보여준다
  function writerSwitch() {
    const saved = WRITERS.filter((w) => view.results[w.key]);
    if (saved.length < 2) return null;
    return el(
      "div",
      "zeta-mc-switch",
      ...saved.map((w) => {
        const node = button(`정리: ${w.label}`, () => show({ ...view, writer: w.key }), "zeta-mc-btn");
        node.setAttribute("aria-pressed", String(w.key === view.writer));
        return node;
      })
    );
  }

  function heading(tabKey, text, count) {
    const { icon: iconName } = TABS.find((t) => t.key === tabKey);
    return el("p", `zeta-mc-heading zeta-mc-tab-heading`, icon(iconName), text, el("span", "zeta-mc-note", count));
  }

  function resultNodes() {
    const result = view.results[view.writer];
    app.container.dataset.tab = tab; // 탭마다 제목 아이콘 색을 다르게
    const nodes = [writerSwitch()];
    if (tab === "moments") {
      const moments = [...result.moments].sort(byTime((m) => timeOf(m.quotes[0].time)));
      nodes.push(heading("moments", `${result.character}의 심쿵 모먼트`, `${moments.length}개`));
      if (moments.length === 0) nodes.push(el("p", "zeta-mc-empty", "아직 심쿵 모먼트를 찾지 못했어요."));
      else nodes.push(el("div", "zeta-mc-timeline", ...moments.map(momentNode)));
    } else {
      const firstTime = (p) => Math.min(...p.evidence.map((e) => timeOf(e.time)));
      const perceptions = [...result.perceptions].sort(byTime(firstTime));
      nodes.push(
        el(
          "div",
          "zeta-mc-me",
          avatarNode(),
          heading("traits", `${result.character}의 눈에 비친 나`, `관찰 ${perceptions.length}개`),
          result.keywords?.length ? keywordPills(result.keywords) : null
        )
      );
      if (perceptions.length === 0) nodes.push(el("p", "zeta-mc-empty", "아직 나를 보여주는 말을 찾지 못했어요."));
      else nodes.push(...perceptions.map(perceptionNode));
    }
    for (const s of result.skipped) {
      const from = formatDate(s.from);
      const to = formatDate(s.to);
      const range = from === to ? from : `${from}~${to}`;
      const why = s.reason === "refusal" ? "Claude가 분석을 거절해서" : "오류가 나서";
      nodes.push(el("p", "zeta-mc-warn", `${range} 대화 ${s.count}개는 ${why} 빠졌어요.`));
    }
    nodes.push(
      el(
        "p",
        "zeta-mc-note",
        `${new Date(result.createdAt).toLocaleString("ko-KR")} · 메시지 ${result.messageCount}개 · 정리 ${writerLabel(result.writer)} · 비용 ${formatCost(result.usage.cost)}`
      ),
      button("다시 분석", collect, "zeta-mc-btn")
    );
    return nodes;
  }

  function pickNodes() {
    const list = view.candidates.map(([name, count]) => {
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "zeta-mc-character";
      input.checked = name === view.character;
      input.addEventListener("change", () => (view.character = name));
      return el("label", "zeta-mc-choice", input, name, el("span", "zeta-mc-note", `대사 ${count}개`));
    });
    return [
      el("p", "zeta-mc-heading", "누구의 속마음이 궁금한가요?"),
      ...list,
      view.truncated && el("p", "zeta-mc-warn", "대화가 너무 길어 일부만 불러왔어요. 불러온 만큼만 분석합니다."),
      button("예상 비용 확인", () => checkCost(view)),
      el("p", "zeta-mc-note", "누르면 이 방의 대화 내용이 Anthropic(Claude) 서버로 전송됩니다."),
    ];
  }

  const views = {
    noRoom: () => [el("p", "zeta-mc-empty", "채팅방에 들어가면 분석할 수 있어요.")],
    loading: () => [el("p", "zeta-mc-empty", "잠시만요...")],
    busy: () => [el("p", "zeta-mc-empty", view.message)],
    needKey: () => [
      el("p", "zeta-mc-heading", "먼저 Claude API 키가 필요해요"),
      el("p", "", "설정 화면에서 키를 한 번만 저장하면 됩니다."),
      button("설정 열기", () => step(() => send({ type: "OPEN_OPTIONS" }))),
      button("키를 저장했어요", refresh, "zeta-mc-btn"),
    ],
    start: () => [
      el("p", "zeta-mc-heading", "이 캐릭터는 나를 어떻게 생각할까?"),
      el("p", "", "대화를 모두 읽고 심쿵 모먼트와, 캐릭터 눈에 비친 내 모습을 내 채팅을 근거로 보여드려요."),
      button("대화 불러오기", collect),
    ],
    pick: pickNodes,
    confirm: () => [
      el("p", "zeta-mc-heading", `${withName(view.character)}의 관계 분석`),
      el("p", "", `메시지 ${view.messages.length}개를 Haiku가 ${view.estimate.chunks}번에 나눠 읽습니다.`),
      el("p", "", "마지막 정리는 어떤 모델로 할까요?"),
      ...WRITERS.map(({ key, label, note }) => {
        const input = document.createElement("input");
        input.type = "radio";
        input.name = "zeta-mc-writer";
        input.checked = key === view.writer;
        input.addEventListener("change", () => show({ ...view, writer: key }));
        return el(
          "label",
          "zeta-mc-choice",
          input,
          label,
          el("span", "zeta-mc-note", `${note} · 예상 ${formatCost(view.estimate.costs[key])}`)
        );
      }),
      view.results?.[view.writer] &&
        el("p", "zeta-mc-note", `이 방의 이전 ${writerLabel(view.writer)} 결과는 새 결과로 바뀌어요.`),
      button("분석 시작", () => runAnalysis(view)),
      button("취소", refresh, "zeta-mc-btn"),
    ],
    running: () => [
      el("p", "zeta-mc-heading", `${withName(job?.character)}의 관계 분석 중 (정리: ${writerLabel(job?.writer)})`),
      el("p", "", progressText(job?.progress)),
      el("p", "zeta-mc-note", "이 탭을 닫거나 새로고침하면 분석이 멈춰요."),
      button("취소", cancel, "zeta-mc-btn"),
    ],
    result: resultNodes,
    error: () => [el("p", "zeta-mc-warn", view.message), button(view.message === NO_REPLY_HINT ? "다시 시도" : "돌아가기", refresh, "zeta-mc-btn")],
  };

  function render() {
    renderTabs();
    app.container.replaceChildren(...views[view.name]().filter(Boolean));
  }

  app.onRoomChange(refresh);
  // 사진 주소를 늦게 알게 되면 "이 사람 어때?" 화면을 다시 그린다
  app.onProfileChange(() => {
    if (view.name === "result" && tab === "traits") render();
  });
  refresh();
})();
