import assert from "node:assert";
import { freshState, migrateState, applyAction } from "../src/memory.js";
import { probe, chooseAttitude, crossOption, mediate, knowsSecret, threadOutcome, storyEventText, THREADS } from "../src/story.js";

let n = 0; const ok = (c, msg) => { assert.ok(c, msg); n++; };

// 信任不足追問被擋下，重複追問台詞變短；聊過（信任+1）後揭露秘密
let s = freshState();
let r = probe(s, "cole");
ok(!r.revealed && !knowsSecret(s, "cole"), "probe blocked without trust");
const firstDeflect = r.text;
r = probe(s, "cole");
ok(!r.revealed && r.text !== firstDeflect && r.text.length < firstDeflect.length, "repeat probe shorter");
applyAction(s, "cole", "meet"); applyAction(s, "cole", "chat");
r = probe(s, "cole");
ok(r.revealed && knowsSecret(s, "cole"), "probe reveals after trust");
ok(s.chronicle.some(e => e.kind === "secret" && e.npc === "cole"), "chronicle secret");

// 安慰：信任+2、關係修復、態度鎖定不能換
const trustBefore = s.npcs.cole.trust, relBefore = s.story.relations.cole_roland;
const a = chooseAttitude(s, "cole", "comfort");
ok(a && s.npcs.cole.trust === trustBefore + 2, "comfort +2 trust");
ok(s.story.relations.cole_roland === relBefore + 1, "comfort repairs relation");
ok(threadOutcome(s, "cole") === "comfort", "outcome recorded");
ok(chooseAttitude(s, "cole", "threaten") === null, "attitude locked, cannot farm");

// 知道柯爾秘密 → 羅蘭對話解鎖調解；調解一次生效，雙方信任與關係上升
ok(crossOption(s, "roland")?.from === "cole", "knowledge unlocks cross option");
const rolandTrust = s.npcs.roland.trust;
const med = mediate(s, "roland");
ok(med && s.npcs.roland.trust === rolandTrust + 1, "mediate +1 trust target");
ok(s.story.relations.cole_roland >= 2, "mediate repairs relation to >=2");
ok(mediate(s, "roland") === null && crossOption(s, "roland") === null, "mediate once only");

// 定點事件文字依關係改變
ok(storyEventText(s, "bellWarn", "fallback").includes("羅蘭走到柯爾身邊"), "bell event reflects repaired relation");

// 挑撥惡化關係、威脅換人情但掉信任
s = freshState();
s.npcs.ada.trust = 2; probe(s, "ada");
chooseAttitude(s, "ada", "provoke");
ok(s.story.relations.ada_roland === -1 && s.npcs.ada.trust === 1, "provoke worsens relation");
s = freshState();
s.npcs.barto.trust = 2; probe(s, "barto");
chooseAttitude(s, "barto", "threaten");
ok(s.npcs.barto.trust === 0 && s.npcs.barto.debt === 1 && s.npcs.barto.fear === 2, "threaten: debt for trust+fear");

// 六人支線齊全、知識環閉合（每人的秘密都能解鎖某人的調解）
ok(Object.keys(THREADS).length === 6, "six threads");
s = freshState();
for (const id of Object.keys(THREADS)) { s.npcs[id].trust = 3; probe(s, id); }
for (const id of Object.keys(THREADS)) ok(crossOption(s, id), `cross unlocked for ${id}`);

// 舊存檔遷移補劇情欄位，不丟記憶
const old = { loop: 9, npcs: { roland: { trust: 3, flags: { met: true } } }, stats: { gifts: 2 } };
const mig = migrateState(JSON.parse(JSON.stringify(old)));
ok(mig.story && mig.story.relations.mira_ada === 2 && mig.npcs.roland.trust === 3, "migrate fills story");
ok(mig.stats.comforts === 0 && mig.stats.mediations === 0, "migrate fills story stats");

console.log(`story.test: ${n} assertions passed`);
