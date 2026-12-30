// 新手引導純邏輯測試：node tests/tutorial.test.mjs
import { freshState, migrateState } from "../src/memory.js";
import { currentStep, tutorialEvent, skipTutorial, tutorialComplete } from "../src/tutorial.js";

let n = 0;
const ok = (cond, msg) => { n++; if (!cond) throw new Error("FAIL: " + msg); };

// 新玩家：一次只給一個目標，依核心循環順序
{
  const s = freshState();
  ok(currentStep(s).id === "move" && currentStep(s).index === 1, "starts at move");
  ok(currentStep(s, { touch: true }).text.includes("搖桿"), "touch wording");
  ok(tutorialEvent(s, "moved") === "move", "moved completes move");
  ok(tutorialEvent(s, "moved") === null, "repeat event is no-op");
  ok(currentStep(s).id === "talk" && currentStep(s).target === "nearestNpc", "then talk");
  tutorialEvent(s, "talked");
  // 送禮步：沒拿東西指去撿、拿了指去送
  ok(currentStep(s).id === "gift" && currentStep(s).target === "pickup", "gift: go pick up");
  const carrying = currentStep(s, { carrying: "flower" });
  ok(carrying.target === "nearestNpc" && carrying.icon === "flower", "gift: carrying points to npc");
  tutorialEvent(s, "gifted");
  // 提醒柯爾步：平時預告、45 秒後變緊急（just-in-time）
  ok(currentStep(s, { elapsed: 10 }).text.includes("50"), "warn: preview text");
  ok(currentStep(s, { elapsed: 46 }).text.includes("快去"), "warn: urgent text near bell");
  ok(currentStep(s).target === "cole", "warn targets cole");
  tutorialEvent(s, "warned");
  ok(currentStep(s).id === "gate" && currentStep(s).index === 5, "finally gate");
  ok(!tutorialComplete(s), "not complete before gate");
  tutorialEvent(s, "gateReady");
  ok(tutorialComplete(s) && currentStep(s) === null, "complete after gate");
}
// 跳過：之後不再顯示、事件不記錄
{
  const s = freshState();
  skipTutorial(s);
  ok(currentStep(s) === null && tutorialComplete(s), "skipped hides tutorial");
  ok(tutorialEvent(s, "moved") === null, "skipped ignores events");
}
// 亂序事件：先送禮也不會跳步（步驟仍依序顯示未完成的最前者）
{
  const s = freshState();
  tutorialEvent(s, "gifted");
  ok(currentStep(s).id === "move", "out-of-order gift does not skip move step");
  tutorialEvent(s, "moved"); tutorialEvent(s, "talked");
  ok(currentStep(s).id === "warn", "pre-done gift step is passed over");
}
// 老玩家存檔遷移：玩過多輪直接跳過；新存檔正常引導
{
  const old = freshState(); delete old.tutorial; old.loop = 7;
  migrateState(old);
  ok(old.tutorial.skipped === true && currentStep(old) === null, "veteran save skips tutorial");
  const young = freshState(); delete young.tutorial; young.loop = 1;
  migrateState(young);
  ok(young.tutorial.skipped === false && currentStep(young).id === "move", "new save keeps tutorial");
  const partial = freshState(); partial.tutorial = { done: { move: true } };
  migrateState(partial);
  ok(currentStep(partial).id === "talk", "partial tutorial save migrates");
}

console.log(`tutorial.test: ${n} assertions passed`);
