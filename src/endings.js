// 《一分鐘王國》結局分支 + NPC 尾聲 — 純邏輯，無 DOM / Three.js 依賴，可單元測試。
//
// 設計依據（2027-01-01 夜查證）：
// - 結局應是整段行為的總結、由累積的關係/行為軸決定，而非最後一個選單：
//   http://andradepsa.github.io/dragonfly-game/articles/multiple-endings-modular-epilogue-ending-distribution-narrative-design/
// - NPC 反應要引用玩家做過的具體事（哪個 flag），不是泛用台詞：
//   https://polylusion.com/blog/timesyncers-dev-consequences
// - 主線結局少量完整版 + 每位角色一張模組化尾聲卡，組合出個人化結尾（同上第一篇）。
//
// 判定優先序刻意安排：先看「關係狀態」（眾望/贖罪/恐懼），再看「行為標籤」
// （說謊/守約/慷慨），最後看速度（速通/耐心），都沒有才是旅人結局。
// 這樣同樣說過謊的人，道歉贖罪後拿到的是贖罪結局，不是騙子結局——
// 王國記得的，是你最後成為什麼樣的人。

export const ENDINGS = {
  beloved: {
    title: "眾望所歸",
    subtitle: "BELOVED OF THE KINGDOM",
    lines: [
      "四個人推開城門時，沒有一個人猶豫。艾達說，這是她等了一輩子的一分鐘。",
      "門外的風吹進來，鐘樓的指針第一次走過了整點。王國的人們決定，門就開著吧——反正你會回來。",
    ],
  },
  redemption: {
    title: "遲來的歉意",
    subtitle: "A LATE APOLOGY",
    lines: [
      "你傷過人，也親口道過歉。城門開啟時，羅蘭拍了拍你的肩：「記得教訓的人，值得放行。」",
      "王國沒有忘記你做過的事——但他們選擇記得的，是你回頭的那一分鐘。",
    ],
  },
  fear: {
    title: "以恐懼開門",
    subtitle: "THE GATE OF FEAR",
    lines: [
      "門開了。沒有歡呼，只有四個人讓開的路，和不敢看你的眼睛。",
      "你走出王國時，湯姆在你背後小聲說：「他走了。……他不會回來了吧？」沒人回答。",
    ],
  },
  liar: {
    title: "騙子國王",
    subtitle: "THE LIAR KING",
    lines: [
      "城門在謊言的重量下緩緩開啟。巴托數著你欠他的帳，數到一半，笑了：「算了，反正都是假的。」",
      "你帶著一整個王國的信任離開——雖然那份信任，從來不曾真的存在。",
    ],
  },
  promise: {
    title: "守約者",
    subtitle: "THE PROMISE KEEPER",
    lines: [
      "「他說到做到。」羅蘭在城門前這樣介紹你，像在宣讀一條新的王國法律。",
      "柯爾把鐘繩交到你手裡：「下一分鐘，換你決定它怎麼走。」",
    ],
  },
  generous: {
    title: "慷慨的陌生人",
    subtitle: "THE GENEROUS STRANGER",
    lines: [
      "你給出去的蘋果與花，比王國一個月的收成還多。米拉把最後一朵花別在城門上。",
      "「陌生人，」艾達說，「你讓這一分鐘，變得像一輩子那麼長。」",
    ],
  },
  swift: {
    title: "三分鐘的奇蹟",
    subtitle: "A THREE-MINUTE MIRACLE",
    lines: [
      "快得不可思議——王國還沒來得及懷疑你，城門已經開了。",
      "湯姆追著你跑出城門：「等等！你到底是怎麼做到的？」風把答案吹散了。",
    ],
  },
  patient: {
    title: "耐心的旅人",
    subtitle: "THE PATIENT TRAVELER",
    lines: [
      "你陪王國走過了許多個一分鐘，多到連柯爾都不再怕鐘聲了。",
      "城門開啟時，黃昏的光和你第一次醒來時一模一樣——但這一次，時間開始往前走了。",
    ],
  },
  traveler: {
    title: "一分鐘的旅人",
    subtitle: "THE ONE-MINUTE TRAVELER",
    lines: [
      "四個人一起推開了城門，黃昏的光湧進廣場。",
      "你離開時回頭看了一眼。王國的人們揮著手——他們會記得你，就像記得每一個一分鐘。",
    ],
  },
};

export const ENDING_IDS = Object.keys(ENDINGS);

const KEY = ["roland", "ada", "barto", "cole"];
const ALL = [...KEY, "mira", "tom"];

// 依 state（stats + 每位 NPC 記憶 + 循環數）判定結局。回傳 {id, ...ENDINGS[id]}。
export function endingFor(state) {
  const s = state.stats;
  const mem = (id) => state.npcs[id] || { trust: 0, fear: 0, debt: 0, flags: {} };
  const totalFear = ALL.reduce((sum, id) => sum + (mem(id).fear || 0), 0);
  const wounded = ALL.some((id) => mem(id).flags.caughtLie || mem(id).flags.brokePromise);
  const beloved =
    KEY.every((id) => mem(id).trust >= 4) &&
    mem("mira").trust >= 2 && mem("tom").trust >= 2 &&
    s.scares === 0 && s.lies === 0;

  let id = "traveler";
  if (beloved) id = "beloved";
  else if (s.apologies >= 2 && wounded) id = "redemption";
  else if (s.scares >= 3 || totalFear >= 8) id = "fear";
  else if (s.lies >= 3 && s.lies > s.kept) id = "liar";
  else if (s.kept >= 2 && s.broken === 0) id = "promise";
  else if (s.gifts >= 4) id = "generous";
  else if (state.loop <= 3) id = "swift";
  else if (state.loop >= 10) id = "patient";
  return { id, ...ENDINGS[id] };
}

// 每位 NPC 的尾聲：引用他實際記得的具體事，優先序由重到輕。
// 回傳 [{id, text}]，順序固定為名冊順序，給 UI 配頭像渲染。
// 同一 flag 套在不同人身上要有不同寫法，否則六張卡會像複製貼上（QA 截圖抓到的）。
const SCARED_LINE = {
  roland: "羅蘭握劍的手在你經過時緊了緊。守衛長不怕敵人，怕的是看不懂的人。",
  ada: "艾達沒有看你。她活了這麼久，第一次希望自己記性差一點。",
  barto: "巴托把帳本合上，笑得很客氣——那是他對危險客人專用的笑。",
  cole: "柯爾躲在鐘樓的影子裡。比起鐘聲，他現在更怕你。",
  mira: "米拉抱緊了花籃。花店的門，那天關得比平常早。",
  tom: "湯姆跑得比平常快。這次不是傳八卦，是逃跑。",
};
const GIFT_LINE = {
  roland: "羅蘭把你送的東西收進值勤的小櫃子，說那是「證物」——嘴硬的人都這樣。",
  ada: "艾達把你送的東西放在窗邊，每天醒來第一眼就看見。",
  barto: "巴托在帳本裡記了一筆：「欠陌生人一份情，不收利息。」這是他最高的讚美。",
  cole: "柯爾把你送的東西掛在鐘繩旁邊，說這樣鐘聲聽起來比較不孤單。",
  mira: "米拉把你送的東西做成了乾燥花，夾在她最喜歡的那本書裡。",
  tom: "湯姆逢人就炫耀你送的東西，好像那是從城外帶回來的寶藏。",
};
const EPILOGUE_RULES = [
  ["caughtLie", (n) => `${n}還記得那句謊話。門開了，他沒有說原諒——但他讓你過去了。`],
  ["brokePromise", (n) => `${n}記得你失約的那一分鐘。他說，下次見面，先把話說完再走。`],
  ["scared", (n, id) => SCARED_LINE[id] || `${n}看見你時還是會退一步。`],
  ["warned", (n) => `${n}說，鐘響前有人提醒他的感覺，他一輩子都不會忘。`],
  ["keptPromise", (n) => `${n}逢人便說：那個人答應的事，真的做到了。`],
  ["apologized", (n) => `${n}收下了你的道歉，把它和傷口一起收好——都記得，但不再疼了。`],
  ["gotGift", (n, id) => GIFT_LINE[id] || `${n}還留著你送的東西。`],
  ["helped", (n) => `${n}欠你的人情還沒還清。他說，門外若有難處，記得回來找他。`],
];

export function epilogueFor(state, names) {
  return ALL.map((id) => {
    const m = state.npcs[id] || { trust: 0, fear: 0, debt: 0, heard: { kind: 0, cruel: 0 }, flags: {} };
    const name = names[id] || id;
    for (const [flag, make] of EPILOGUE_RULES) {
      if (m.flags[flag]) return { id, text: make(name, id) };
    }
    if (m.fear >= 2) return { id, text: `${name}聽過你的可怕。城門開啟時，他站在最遠的地方。` };
    if (m.trust >= 4) return { id, text: `${name}把你當成了自己人。他說，王國的門，永遠為你留一條縫。` };
    if (m.trust >= 2) return { id, text: `${name}笑著送你離開。這一分鐘裡的善意，他都記得。` };
    if (m.heard && m.heard.kind > 0) return { id, text: `${name}聽說了你的好。雖然不熟，他還是對你點了點頭。` };
    if (m.flags.met) return { id, text: `${name}記得你的臉，僅此而已。有些一分鐘，就是這樣輕輕過去的。` };
    return { id, text: `${name}從未見過你。王國的傳說裡，你只是城門開啟那天的一個名字。` };
  });
}

// 結局收集：state.endingsSeen 是已看過的結局 id 陣列（舊存檔由 migrate 補）。
// 回傳 true 表示這是新收集到的結局。
export function recordEnding(state, endingId) {
  if (!Array.isArray(state.endingsSeen)) state.endingsSeen = [];
  if (state.endingsSeen.includes(endingId)) return false;
  state.endingsSeen.push(endingId);
  return true;
}
