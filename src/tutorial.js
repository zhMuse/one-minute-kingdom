// 《一分鐘王國》新手引導 — 純邏輯，無 DOM / Three.js 依賴，可單元測試。
// 設計取捨（查證後歸納）：
// - 一次只給一個目標、做中學（doing > reading），不用開場文字牆：
//   https://letsplaytest.com/guides/first-time-user-experience-games
//   （第一分鐘：快速拿到操控權、一個清楚目標、先教核心動作、早期成功回饋）
// - 即時提示（just-in-time）：柯爾那步在鐘響前才變緊急文字，
//   教的時機貼著第一次需要它的時刻。
// - 可跳過；老玩家存檔（已玩多輪）遷移時直接視為跳過，不打擾。
// 步驟順序即核心循環：移動 → 說話 → 送禮（八卦/人情）→ 提醒柯爾（定點事件）
// → 四人同意開門（目標）。

export const TUTORIAL_STEPS = ["move", "talk", "gift", "warn", "gate"];

export function freshTutorial() {
  return { done: {}, skipped: false, celebrated: false };
}

// 事件 → 完成對應步驟。回傳剛完成的步驟 id（給 UI 播回饋），否則 null。
// event: "moved" | "talked" | "gifted" | "warned" | "gateReady"
const EVENT_STEP = { moved: "move", talked: "talk", gifted: "gift", warned: "warn", gateReady: "gate" };
export function tutorialEvent(state, event) {
  const t = state.tutorial;
  if (!t || t.skipped) return null;
  const step = EVENT_STEP[event];
  if (!step || t.done[step]) return null;
  t.done[step] = true;
  return step;
}

export function skipTutorial(state) {
  if (state.tutorial) state.tutorial.skipped = true;
}

export function tutorialComplete(state) {
  const t = state.tutorial;
  return !t || t.skipped || TUTORIAL_STEPS.every(s => t.done[s]);
}

// 目前該顯示的引導（一次一個）。context: { touch, carrying, elapsed, gateReady }
// 回傳 { id, icon, text, index, total, target } 或 null（完成/跳過）。
// target 給場景端放光標： "nearestNpc" | "pickup" | "cole" | "gate" | null
export function currentStep(state, context = {}) {
  const t = state.tutorial;
  if (!t || t.skipped) return null;
  const { touch = false, carrying = null, elapsed = 0 } = context;
  const base = { index: 0, total: TUTORIAL_STEPS.length };
  for (let i = 0; i < TUTORIAL_STEPS.length; i++) {
    const id = TUTORIAL_STEPS[i];
    if (t.done[id]) continue;
    base.index = i + 1;
    switch (id) {
      case "move":
        return { ...base, id, icon: "bell", target: null,
          text: touch ? "拖動左下搖桿，走向廣場" : "用 WASD 移動，走向廣場" };
      case "talk":
        return { ...base, id, icon: "scroll", target: "nearestNpc",
          text: touch ? "走近一個人，點「互動」說話" : "走近一個人，按 E 說話" };
      case "gift":
        return carrying
          ? { ...base, id, icon: carrying, target: "nearestNpc",
              text: "把手上的東西送給一個人——他會記得" }
          : { ...base, id, icon: "apple", target: "pickup",
              text: "撿起噴泉邊的蘋果（或花店前的花）" };
      case "warn":
        return { ...base, id, icon: "bell", target: "cole",
          text: elapsed >= 45
            ? "鐘快響了！快去提醒柯爾摀住耳朵"
            : "第 50 秒鐘會預響——到時去提醒柯爾" };
      case "gate":
        return { ...base, id, icon: "gate", target: "gate",
          text: "讓守衛長、長老、商人、鐘樓匠都同意開門" };
    }
  }
  return null;
}
