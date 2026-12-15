// 설정 화면: API 키를 확인하고 저장한다. 저장된 키는 화면에 다시 보여주지 않는다.
const input = document.getElementById("key");
const saveBtn = document.getElementById("save");
const removeBtn = document.getElementById("remove");
const statusEl = document.getElementById("status");

async function refresh() {
  const { apiKey } = await chrome.storage.local.get("apiKey");
  removeBtn.hidden = !apiKey;
  statusEl.textContent = apiKey ? "저장된 키가 있어요. 바꾸려면 새 키를 입력하세요." : "아직 저장된 키가 없어요.";
}

document.getElementById("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const apiKey = input.value.trim();
  if (!apiKey) return;
  saveBtn.disabled = true;
  statusEl.textContent = "키를 확인하는 중...";
  const res = await chrome.runtime.sendMessage({ type: "SAVE_KEY", apiKey });
  saveBtn.disabled = false;
  if (!res?.ok) {
    statusEl.textContent = res?.error || "저장하지 못했어요. 다시 시도해 주세요.";
    return;
  }
  input.value = "";
  await refresh();
  statusEl.textContent = "저장했어요! 제타 채팅방으로 돌아가 관계 분석을 시작해 보세요.";
});

removeBtn.addEventListener("click", async () => {
  await chrome.storage.local.remove("apiKey");
  await refresh();
});

refresh();
