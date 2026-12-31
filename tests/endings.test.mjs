import assert from "node:assert";
import { freshState, migrateState } from "../src/memory.js";
import { endingFor, epilogueFor, recordEnding, ENDING_IDS } from "../src/endings.js";

let n = 0; const ok = (c, msg) => { assert.ok(c, msg); n++; };
const NAMES = { roland: "羅蘭", ada: "艾達", barto: "巴托", cole: "柯爾", mira: "米拉", tom: "湯姆" };
const base = () => { const s = freshState(); s.loop = 5; return s; };

// 九種結局都存在且文字完整
ok(ENDING_IDS.length === 9, "9 endings defined");

// 預設旅人
ok(endingFor(base()).id === "traveler", "default traveler");

// 眾望所歸：四關鍵 trust>=4、傳話者>=2、無謊無嚇；說過一次謊就不算
let s = base();
for (const id of ["roland", "ada", "barto", "cole"]) s.npcs[id].trust = 4;
s.npcs.mira.trust = 2; s.npcs.tom.trust = 2;
ok(endingFor(s).id === "beloved", "beloved when all trust high clean");
s.stats.lies = 1;
ok(endingFor(s).id !== "beloved", "one lie breaks beloved");

// 贖罪優先於騙子：說謊被抓 + 道歉兩次 → redemption，不是 liar
s = base(); s.stats.lies = 3; s.stats.apologies = 2;
s.npcs.roland.flags.caughtLie = true;
ok(endingFor(s).id === "redemption", "redemption beats liar after apologies");
// 沒道歉的說謊者 → liar
s = base(); s.stats.lies = 3;
ok(endingFor(s).id === "liar", "liar without apology");
// 道歉但沒傷過人（無 caughtLie/brokePromise）不觸發贖罪
s = base(); s.stats.apologies = 3;
ok(endingFor(s).id === "traveler", "apology without wound is not redemption");

// 恐懼：scares>=3 或全員 fear 總和>=8；恐懼優先於說謊
s = base(); s.stats.scares = 3; s.stats.lies = 4;
ok(endingFor(s).id === "fear", "fear beats liar");
s = base(); for (const id of Object.keys(s.npcs)) s.npcs[id].fear = 2;
ok(endingFor(s).id === "fear", "total fear >= 8 triggers fear ending");

// 守約 / 慷慨
s = base(); s.stats.kept = 2;
ok(endingFor(s).id === "promise", "promise keeper");
s.stats.broken = 1; s.stats.gifts = 4;
ok(endingFor(s).id === "generous", "broken promise falls through to generous");

// 速度：loop<=3 速通、loop>=10 耐心；行為標籤優先於速度
s = base(); s.loop = 3;
ok(endingFor(s).id === "swift", "swift at loop 3");
s.stats.gifts = 4;
ok(endingFor(s).id === "generous", "generous beats swift");
s = base(); s.loop = 10;
ok(endingFor(s).id === "patient", "patient at loop 10");

// 尾聲卡：六人齊全、引用具體記憶、優先序正確
s = base();
Object.assign(s.npcs.roland.flags, { met: true, caughtLie: true, gotGift: true });
Object.assign(s.npcs.cole.flags, { met: true, warned: true });
Object.assign(s.npcs.mira.flags, { met: true, gotGift: true });
s.npcs.tom.fear = 3; s.npcs.tom.flags.met = true;
s.npcs.ada.trust = 5; s.npcs.ada.flags.met = true;
// barto 從未見過
const epi = epilogueFor(s, NAMES);
ok(epi.length === 6, "epilogue has 6 cards");
ok(epi[0].text.includes("謊話"), "caughtLie epilogue wins over gift");
ok(epi[3].text.includes("鐘響前"), "warned epilogue for cole");
ok(epi[4].text.includes("乾燥花"), "gift epilogue for mira is personalized");
ok(epi[5].text.includes("聽過你的可怕"), "fear epilogue for tom without scared flag");
ok(epi[1].text.includes("自己人"), "high trust epilogue for ada");
ok(epi[2].text.includes("從未見過你"), "never-met epilogue for barto");

// 結局收集：新結局回 true、重複回 false、舊存檔遷移補欄位
s = base();
ok(recordEnding(s, "fear") === true, "record new ending");
ok(recordEnding(s, "fear") === false, "duplicate ending not new");
ok(s.endingsSeen.length === 1, "collection size 1");
const old = migrateState({ version: 2, loop: 4, npcs: {}, stats: {} });
ok(Array.isArray(old.endingsSeen), "migrate adds endingsSeen");

console.log(`endings.test: ${n} assertions passed`);
