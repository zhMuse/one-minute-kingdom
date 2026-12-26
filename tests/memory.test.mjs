import assert from "node:assert";
import { freshState, applyAction, settleLoop, supportsGate, gateReady, titleFor } from "../src/memory.js";

let n = 0; const ok = (c, msg) => { assert.ok(c, msg); n++; };

// 初見聊天 +1 信任，第二次不再加
let s = freshState();
applyAction(s, "roland", "meet"); applyAction(s, "roland", "chat");
ok(s.npcs.roland.trust === 1, "first chat +1");
applyAction(s, "roland", "meet"); applyAction(s, "roland", "chat");
ok(s.npcs.roland.trust === 1, "repeat chat no farm");

// 送禮讓關鍵人物支持；八卦下一輪傳到艾達
s = freshState();
applyAction(s, "mira", "meet"); applyAction(s, "mira", "gift");
ok(s.npcs.mira.trust === 2, "gift +2");
settleLoop(s);
ok(s.npcs.ada.trust === 1, "gossip mira->ada +1 next loop");
ok(s.loop === 2, "loop increments");

// 承諾未兌現 → 重置結算扣信任且擋支持
s = freshState();
applyAction(s, "roland", "meet"); applyAction(s, "roland", "chat"); applyAction(s, "roland", "gift"); applyAction(s, "roland", "promise");
ok(supportsGate(s, "roland"), "chat+gift supports");
settleLoop(s);
ok(s.npcs.roland.flags.brokePromise, "broken promise flag");
ok(!supportsGate(s, "roland"), "broken promise blocks support");

// 承諾兌現
s = freshState();
applyAction(s, "cole", "promise"); applyAction(s, "cole", "keepPromise"); applyAction(s, "cole", "help");
ok(s.npcs.cole.trust === 3 && supportsGate(s, "cole"), "kept promise + help supports");
settleLoop(s);
ok(!s.npcs.cole.flags.brokePromise, "kept promise not broken at settle");

// 說謊當下 +1，下一輪被拆穿 -3 並擋支持（對傳話者與關鍵人物皆然）
for (const victim of ["mira", "roland"]) {
  s = freshState();
  applyAction(s, victim, "lie");
  ok(s.npcs[victim].trust === 1, `lie +1 now (${victim})`);
  settleLoop(s);
  ok(s.npcs[victim].flags.caughtLie && s.npcs[victim].trust === -2, `lie caught next loop (${victim})`);
}

// 恐嚇傳播
s = freshState();
applyAction(s, "tom", "scare");
settleLoop(s);
ok(s.npcs.barto.fear === 1 && s.npcs.roland.trust === -1, "cruel gossip spreads");

// 四人支持 → 城門可開；稱號
s = freshState();
for (const id of ["roland", "ada", "barto", "cole"]) { applyAction(s, id, "gift"); applyAction(s, id, "help"); }
ok(gateReady(s), "gate ready when all four support");
ok(titleFor(s) === "慷慨的陌生人", "title by gifts");

console.log(`memory.test: ${n} assertions passed`);
