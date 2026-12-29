// 《一分鐘王國》表情系統 — 純邏輯，可單元測試。
// 做法（查證後歸納）：表情不是換一張臉，而是眉角/眉高/眼開合/嘴角/嘴寬/腮紅
// 一組參數的預設值，渲染端逐參數平滑追趕目標；至少同時動眉+眼+嘴才讀得出來。
// 參考：https://skillmd.com/skills/gobha-me/toon2d-expression-rig
//       https://www.clayvr.com/animate-a-3d-face
// 參數約定：
//   browAngle  +1 = 眉內側下壓（生氣）/ -1 = 眉內側上抬（擔憂、難過）
//   browHeight +1 = 眉整體上抬 / -1 = 下壓
//   eyeOpen    1 = 平常 / >1 瞪大 / <1 眯眼
//   mouthCurve +1 = 微笑 / -1 = 嘴角下垂；mouthWidth 為寬度倍率
//   blush      0..1 腮紅強度；headTilt 為頭側傾（弧度，正負表方向）

export const EXPRESSIONS = {
  neutral:  { browAngle: 0,    browHeight: 0,    eyeOpen: 1,    mouthCurve: 0.25, mouthWidth: 1,    blush: 0.55, headTilt: 0 },
  curious:  { browAngle: -0.25, browHeight: 0.55, eyeOpen: 1.18, mouthCurve: 0.42, mouthWidth: 0.85, blush: 0.6,  headTilt: 0.07 },
  warm:     { browAngle: -0.15, browHeight: 0.3,  eyeOpen: 0.82, mouthCurve: 1,    mouthWidth: 1.3,  blush: 1,    headTilt: 0.05 },
  trusting: { browAngle: -0.2,  browHeight: 0.42, eyeOpen: 0.92, mouthCurve: 0.85, mouthWidth: 1.18, blush: 0.9,  headTilt: -0.04 },
  wary:     { browAngle: 0.45,  browHeight: -0.25, eyeOpen: 0.78, mouthCurve: -0.25, mouthWidth: 0.85, blush: 0.25, headTilt: -0.06 },
  hurt:     { browAngle: -0.85, browHeight: 0.35, eyeOpen: 0.85, mouthCurve: -0.9, mouthWidth: 0.8,  blush: 0.2,  headTilt: 0.1 },
  angry:    { browAngle: 1,     browHeight: -0.7, eyeOpen: 0.72, mouthCurve: -0.75, mouthWidth: 0.9,  blush: 0.1,  headTilt: 0 },
  fearful:  { browAngle: -0.7,  browHeight: 0.85, eyeOpen: 1.45, mouthCurve: -0.65, mouthWidth: 0.62, blush: 0.05, headTilt: -0.08 },
};

// 依 NPC 記憶決定表情，優先序與 greeting() 台詞分層一致：
// 被騙/失約的心結 > 願意開門 > 初見 > 恐懼 > 聽過壞話 > 信任 > 平常。
// supports 由呼叫端用 supportsGate() 算好傳入，保持本模組不依賴 memory.js。
export function expressionForMemory(memory, supports = false) {
  const m = memory || {};
  const f = m.flags || {};
  let name = "neutral";
  if (f.caughtLie) name = f.apologized ? "hurt" : "angry";
  else if (f.brokePromise && (m.trust ?? 0) < 2) name = "hurt";
  else if (supports) name = "trusting";
  else if (!f.met) name = "curious";
  else if ((m.fear ?? 0) >= 2) name = "fearful";
  else if (m.heard && m.heard.cruel > 0 && (m.trust ?? 0) < 1) name = "wary";
  else if ((m.trust ?? 0) >= 2) name = "warm";
  else if ((m.trust ?? 0) <= -2) name = "wary";
  return { name, ...EXPRESSIONS[name] };
}

// 逐參數平滑追趕（frame-rate independent 的指數趨近），rate 為 1/秒。
export function dampExpression(current, target, dt, rate = 7) {
  const k = 1 - Math.exp(-rate * Math.max(0, dt));
  const out = { ...current };
  for (const key of Object.keys(EXPRESSIONS.neutral)) {
    const from = typeof current[key] === "number" ? current[key] : EXPRESSIONS.neutral[key];
    out[key] = from + (target[key] - from) * k;
  }
  return out;
}
