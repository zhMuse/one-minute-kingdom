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

// --- 階段二：道歉、八卦去重、編年史、舊存檔遷移 ---
import { migrateState } from "../src/memory.js";

// 說謊被抓後：沒道歉門檻高，道歉後 trust>=3 即可
s = freshState();
applyAction(s, "roland", "chat"); applyAction(s, "roland", "gift"); applyAction(s, "roland", "lie");
settleLoop(s); // caughtLie, trust = 1+2+1-3 = 1
ok(s.npcs.roland.flags.caughtLie && !supportsGate(s, "roland"), "caught lie blocks");
applyAction(s, "roland", "apologize"); applyAction(s, "roland", "help");
ok(s.npcs.roland.trust === 3 && supportsGate(s, "roland"), "apology + help restores support");

// 同一輪對米拉送禮+幫忙，艾達只聽一次好話（去重），且記下來源
s = freshState();
applyAction(s, "mira", "gift"); applyAction(s, "mira", "help");
settleLoop(s);
ok(s.npcs.ada.trust === 1 && s.npcs.ada.heard.kind === 1, "gossip deduped per loop");
ok(s.npcs.ada.lastGossipFrom === "mira", "gossip source remembered");

// 編年史記錄行為與事件
ok(s.chronicle.some(e => e.kind === "gift" && e.npc === "mira"), "chronicle gift");
ok(s.chronicle.some(e => e.kind === "heardKind" && e.npc === "ada" && e.from === "mira"), "chronicle gossip");

// v1 舊存檔遷移不丟記憶
const old = { loop: 7, won: false, npcs: { roland: { trust: 3, fear: 0, debt: 1, meetings: 4, lastSeenLoop: 6, flags: { met: true } } },
  stats: { gifts: 2 }, pendingGossip: [] };
const migrated = migrateState(JSON.parse(JSON.stringify(old)));
ok(migrated.loop === 7 && migrated.npcs.roland.trust === 3, "migrate keeps memory");
ok(migrated.npcs.ada && migrated.chronicle.length === 0 && migrated.stats.apologies === 0, "migrate fills new fields");
ok(migrateState(null).loop === 1, "migrate garbage -> fresh");

console.log(`memory.test stage2: ${n} assertions passed total`);
