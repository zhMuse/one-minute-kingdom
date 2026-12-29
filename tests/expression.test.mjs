import assert from "node:assert";
import { EXPRESSIONS, expressionForMemory, dampExpression } from "../src/expression.js";
import { freshMemory } from "../src/memory.js";

let n = 0;
const check = (cond, msg) => { assert.ok(cond, msg); n++; };

// 每種表情都同時動眉+眼+嘴（只動一處讀不出情緒）
for (const [name, e] of Object.entries(EXPRESSIONS)) {
  if (name === "neutral") continue;
  check(Math.abs(e.browAngle - EXPRESSIONS.neutral.browAngle) > 0.1, `${name} brow`);
  check(Math.abs(e.eyeOpen - 1) > 0.05, `${name} eyes`);
  check(Math.abs(e.mouthCurve - EXPRESSIONS.neutral.mouthCurve) > 0.1, `${name} mouth`);
}

// 記憶 → 表情分層
const mem = (patch = {}) => Object.assign(freshMemory(), patch);
check(expressionForMemory(mem()).name === "curious", "unmet is curious");
check(expressionForMemory(mem({ flags: { met: true } })).name === "neutral", "met neutral");
check(expressionForMemory(mem({ trust: 3, flags: { met: true } })).name === "warm", "trust warm");
check(expressionForMemory(mem({ trust: 3, flags: { met: true } }), true).name === "trusting", "supports trusting");
check(expressionForMemory(mem({ fear: 3, flags: { met: true } })).name === "fearful", "fear fearful");
check(expressionForMemory(mem({ flags: { met: true, caughtLie: true } })).name === "angry", "caught lie angry");
check(expressionForMemory(mem({ flags: { met: true, caughtLie: true, apologized: true } })).name === "hurt", "apology softens to hurt");
check(expressionForMemory(mem({ trust: 0, flags: { met: true, brokePromise: true } })).name === "hurt", "broken promise hurt");
check(expressionForMemory(mem({ trust: 3, flags: { met: true, brokePromise: true } })).name === "warm", "recovered trust warm again");
check(expressionForMemory(mem({ trust: 0, heard: { kind: 0, cruel: 2 }, flags: { met: true } })).name === "wary", "heard cruel wary");
check(expressionForMemory(mem({ trust: -3, flags: { met: true } })).name === "wary", "deep distrust wary");
check(expressionForMemory(null).name === "curious", "null memory safe");
// 心結優先於願意開門（道歉後 trust 夠高才 supports，但臉上仍留著受傷）
check(expressionForMemory(mem({ trust: 4, flags: { met: true, caughtLie: true, apologized: true } }), true).name === "hurt", "hurt outranks trusting");

// 平滑追趕：不跳變、會收斂、dt=0 不動
const start = { ...EXPRESSIONS.neutral };
const target = EXPRESSIONS.fearful;
const step = dampExpression(start, target, 1 / 60);
check(step.eyeOpen > start.eyeOpen && step.eyeOpen < target.eyeOpen, "damp moves partway");
let cur = start;
for (let i = 0; i < 600; i++) cur = dampExpression(cur, target, 1 / 60);
check(Math.abs(cur.eyeOpen - target.eyeOpen) < 0.001, "damp converges");
check(Math.abs(cur.mouthCurve - target.mouthCurve) < 0.001, "damp converges mouth");
const frozen = dampExpression(start, target, 0);
check(frozen.eyeOpen === start.eyeOpen, "dt=0 no move");

console.log(`expression.test: ${n} assertions passed`);
