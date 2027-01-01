// 《一分鐘王國》劇情互動（階段七）— 純邏輯，無 DOM / Three.js 依賴，可單元測試。
// 設計依據見 docs/STORY.md：知識解鎖跨 NPC 選項、態度三選一鎖定、關係邊影響事件。
// 對話是資料圖（節點/選項/條件/副作用），副作用付在選項上，狀態存在 UI 之外。

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// NPC 之間的關係邊（-3..3）：初始有好有壞，玩家可挑撥惡化或調解修復。
export const RELATION_KEYS = ["cole_roland", "barto_roland", "mira_ada", "tom_barto", "ada_roland"];
const FRESH_RELATIONS = { cole_roland: -1, barto_roland: -1, mira_ada: 2, tom_barto: 0, ada_roland: 0 };

export function freshStory() {
  return {
    knowledge: {}, // secretId -> true，玩家知道的秘密（跨循環持久）
    relations: { ...FRESH_RELATIONS },
    threads: {}, // npcId -> { probed: 次數, outcome: "comfort"|"provoke"|"threaten"|null }
    mediated: {}, // crossId -> true，跨 NPC 調解只生效一次
  };
}

export function ensureStory(state) {
  if (!state.story || typeof state.story !== "object") state.story = freshStory();
  const s = state.story, f = freshStory();
  s.knowledge = s.knowledge || {};
  s.relations = Object.assign({ ...f.relations }, s.relations || {});
  s.threads = s.threads || {};
  s.mediated = s.mediated || {};
  return s;
}

function thread(state, id) {
  const s = ensureStory(state);
  if (!s.threads[id]) s.threads[id] = { probed: 0, outcome: null };
  return s.threads[id];
}

function log(state, kind, npc, from = null) {
  state.chronicle.push({ loop: state.loop, kind, npc, ...(from ? { from } : {}) });
  if (state.chronicle.length > 40) state.chronicle.splice(0, state.chronicle.length - 40);
}

function bump(state, id, dTrust = 0, dFear = 0, dDebt = 0) {
  const m = state.npcs[id];
  m.trust = clamp(m.trust + dTrust, -5, 5);
  m.fear = clamp(m.fear + dFear, 0, 5);
  m.debt = clamp(m.debt + dDebt, -3, 3);
}
function relate(state, key, delta) {
  const s = ensureStory(state);
  s.relations[key] = clamp((s.relations[key] ?? 0) + delta, -3, 3);
  return s.relations[key];
}

// 每位 NPC 的個人支線：追問標籤、被擋下的提示、秘密、態度三選一的台詞與後果。
export const THREADS = {
  roland: {
    secret: "roland_fear", probeLabel: "追問：你為什麼守著這扇門？",
    deflect: "「守衛不需要理由。」他握緊了劍柄，指節發白。\n（他還不信任你。先讓他記得你的好，再來追問。）",
    deflectAgain: "「我說過了。守衛不需要理由。」他別過頭去。",
    reveal: "他沉默了很久。\n「……鎖上這扇門的人，是我。年輕時我怕門外的世界，親手把它鎖了。現在我更怕——怕門打開，外面什麼都沒有，我守了一輩子的，只是自己的膽小。」",
    comfort: { label: "安慰他：怕，不丟臉", relation: ["ada_roland", 1],
      reply: "他的肩膀鬆了下來。\n「……這句話，我等了幾十年。謝謝你。如果門外什麼都沒有，至少我們一起看。」" },
    provoke: { label: "挑撥：柯爾說你根本不敢開門", relation: ["cole_roland", -1],
      reply: "他的臉沉了下來。\n「柯爾？那個連鐘聲都怕的人，也敢說我？」\n（羅蘭與柯爾之間的裂痕更深了。）" },
    threaten: { label: "威脅：不開門，我就把你的膽小說出去", relation: ["ada_roland", -1],
      reply: "他盯著你，眼神像結了冰。\n「……你記住了我的秘密，就是為了這個。好，我欠你一次。但別指望我再信任你。」" },
  },
  ada: {
    secret: "ada_letter", probeLabel: "追問：你兒子後來怎麼了？",
    deflect: "「哎呀，老人家的事有什麼好說的。」她笑著，眼神卻飄向城門。\n（她還不信任你。先讓她記得你的好，再來追問。）",
    deflectAgain: "「別問了，孩子。」她輕輕搖頭。",
    reveal: "她從懷裡摸出一封泛黃的信。\n「我兒子離開王國那年，我寫了這封信，卻沒敢交給他。幾十年了，我每天都想著——如果門開了，他會不會站在門外，怪我當年沒留他。」",
    comfort: { label: "安慰她：他會想收到這封信的", relation: ["mira_ada", 1],
      reply: "她握住你的手，眼眶紅了。\n「好孩子……如果門開了，你陪奶奶把信送出去，好不好？」" },
    provoke: { label: "挑撥：是羅蘭鎖門，才讓你兒子回不來", relation: ["ada_roland", -1],
      reply: "她的笑容消失了。\n「羅蘭……是啊，是他鎖的門。我怎麼一直沒敢怪他呢。」\n（艾達看羅蘭的眼神，變了。）" },
    threaten: { label: "威脅：把信給我，不然我告訴大家", relation: ["mira_ada", -1],
      reply: "她把信緊緊按在胸口，退後一步。\n「你……你怎麼能拿這個威脅一個老人家。拿去吧。但我會記得的。」" },
  },
  barto: {
    secret: "barto_ledger", probeLabel: "追問：你的帳本為什麼從不離身？",
    deflect: "「生意人的帳本，怎麼能給人看！」他把帳本抱得更緊了。\n（他還不信任你。先讓他記得你的好，再來追問。）",
    deflectAgain: "「說了不能看就是不能看！」",
    reveal: "他左右看了看，壓低聲音。\n「帳本最後一頁，記著我欠羅蘭一條命。年輕時他救過我，我發誓還他一筆天大的錢。門一開，外面的世界進來，我怕他來討債——我怕我還不起。」",
    comfort: { label: "安慰他：羅蘭救你，不是為了討債", relation: ["barto_roland", 1],
      reply: "他愣了半晌，苦笑出來。\n「……也許吧。那傢伙從沒提過。是我自己，把救命之恩記成了債。」" },
    provoke: { label: "挑撥：湯姆說你的帳本裡有見不得人的東西", relation: ["tom_barto", -1],
      reply: "他的臉漲紅了。\n「湯姆那小子！我早就知道他嘴巴不牢！」\n（巴托看湯姆的眼神，充滿了懷疑。）" },
    threaten: { label: "威脅：不幫我，我就把欠債的事告訴羅蘭", relation: ["barto_roland", -1],
      reply: "他的笑容僵在臉上。\n「……好，好。你贏了。這筆帳，我記你頭上。」" },
  },
  cole: {
    secret: "cole_rope", probeLabel: "追問：鐘聲為什麼讓你這麼怕？",
    deflect: "「沒、沒什麼！鐘聲很正常！」他說話時一直瞄著鐘樓。\n（他還不信任你。先讓他記得你的好，再來追問。）",
    deflectAgain: "「真的沒什麼……別問了。」",
    reveal: "他把你拉到一邊，聲音發抖。\n「鐘繩快斷了。我檢查過，纖維只剩一半。鐘一旦掉下來……我跟羅蘭說過，他說我在胡思亂想。每分鐘的鐘響，我都在等它斷。」",
    comfort: { label: "安慰他：我陪你一起想辦法", relation: ["cole_roland", 1],
      reply: "他的眼淚差點掉下來。\n「真的？你相信我？……謝謝。光是有人相信，我就沒那麼怕了。」" },
    provoke: { label: "挑撥：羅蘭根本不在乎你的死活", relation: ["cole_roland", -1],
      reply: "他的臉色白了。\n「是、是啊……他只在乎那扇門。鐘掉下來，他也不會管我。」\n（柯爾與羅蘭之間，裂痕更深了。）" },
    threaten: { label: "威脅：不聽我的，我就去敲鐘", relation: ["cole_roland", -1],
      reply: "他整個人縮了起來。\n「不要！求你不要！我什麼都聽你的……」" },
  },
  mira: {
    secret: "mira_flower", probeLabel: "追問：你花店裡那朵乾花是誰的？",
    deflect: "「那、那個啊，是……秘密！」她把乾花藏到身後。\n（她還不信任你。先讓她記得你的好，再來追問。）",
    deflectAgain: "「都說了是秘密嘛……」",
    reveal: "她小心翼翼地捧出那朵乾花。\n「這是艾達奶奶的兒子離開那天，掉在花店門口的。我一直留著，想著有一天門開了，他回來，我就把花還給他。奶奶不知道……我怕她難過。」",
    comfort: { label: "安慰她：奶奶會很感動的", relation: ["mira_ada", 1],
      reply: "她眼睛亮了起來。\n「真的嗎？你覺得我應該告訴奶奶？……好，下次見到她，我就說。」" },
    provoke: { label: "挑撥：艾達奶奶其實早就知道了，她在裝糊塗", relation: ["mira_ada", -1],
      reply: "她愣住了。\n「奶奶……早就知道了？那她為什麼不說？她是不是在怪我？」\n（米拉開始躲著艾達奶奶了。）" },
    threaten: { label: "威脅：把乾花給我，不然我告訴奶奶", relation: ["mira_ada", -1],
      reply: "她的眼淚在眼眶裡打轉。\n「你怎麼這樣……給你。但我會跟奶奶說，你欺負我。」" },
  },
  tom: {
    secret: "tom_coin", probeLabel: "追問：你口袋裡那枚金幣是哪來的？",
    deflect: "「什、什麼金幣？我沒有！」他把口袋捂得死死的。\n（他還不信任你。先讓他記得你的好，再來追問。）",
    deflectAgain: "「都說沒有了！」他跑開兩步，又停下來偷看你。",
    reveal: "他垂下頭，踢著石子。\n「……是巴托攤子上的。我本來只想看看，結果……我每天都想還回去，又怕他打我。他要是知道了，肯定再也不讓我靠近攤子了。」",
    comfort: { label: "安慰他：還回去，我陪你去", relation: ["tom_barto", 1],
      reply: "他抬起頭，眼睛亮亮的。\n「真的？你陪我？……好！那我就不怕了！」" },
    provoke: { label: "挑撥：巴托早就知道是你偷的，他在等你自投羅網", relation: ["tom_barto", -1],
      reply: "他的臉刷地白了。\n「他、他知道了？！那我完了……我再也不敢去攤子那邊了。」" },
    threaten: { label: "威脅：金幣給我，不然我告訴巴托", relation: ["tom_barto", -1],
      reply: "他把金幣塞給你，轉身就跑。\n「給你給你！你跟大人一樣壞！」" },
  },
};

// 跨 NPC 調解：知道 A 的秘密，去找 B 提起——知識解鎖的選項，形成一個環。
export const CROSS = {
  roland: { needs: "cole_rope", from: "cole", relation: ["cole_roland", 2],
    label: "告訴羅蘭：柯爾的鐘繩快斷了，他需要你",
    reply: "羅蘭的表情凝固了。\n「鐘繩……他說的是真的？」他望向鐘樓，久久不語。\n「……我去看看。如果是真的，我欠那小子一個道歉。」\n（柯爾與羅蘭的關係修復了。）" },
  cole: { needs: "roland_fear", from: "roland", relation: ["cole_roland", 2],
    label: "告訴柯爾：羅蘭其實也怕，他不是不在乎你",
    reply: "柯爾瞪大了眼睛。\n「羅蘭……也怕？他那麼大個人……」他低下頭，小聲說：「那我……我去跟他說鐘繩的事。他會聽的，對不對？」\n（柯爾與羅蘭的關係修復了。）" },
  ada: { needs: "mira_flower", from: "mira", relation: ["mira_ada", 1],
    label: "告訴艾達：米拉留著你兒子掉的那朵花",
    reply: "艾達的手停在半空。\n「那孩子……留了這麼多年？」她望向花店的方向，眼眶濕了。\n「傻孩子。我得去抱抱她。」" },
  mira: { needs: "ada_letter", from: "ada", relation: ["mira_ada", 1],
    label: "告訴米拉：艾達奶奶寫了一封沒寄出的信",
    reply: "米拉捂住嘴。\n「奶奶也一直留著……我們兩個，都在等同一個人回來。」她擦擦眼睛，「我要去陪奶奶。」" },
  barto: { needs: "tom_coin", from: "tom", relation: ["tom_barto", 2],
    label: "告訴巴托：湯姆想把金幣還你，他怕你打他",
    reply: "巴托愣住了，隨即大笑。\n「一枚金幣？那小子怕成這樣？」他搖搖頭，「叫他回來吧。我請他吃蘋果——他欠我的，用跑腿還。」\n（湯姆與巴托的關係修復了。）" },
  tom: { needs: "barto_ledger", from: "barto", relation: ["tom_barto", 1],
    label: "告訴湯姆：巴托自己也欠著一筆還不起的債",
    reply: "湯姆眨眨眼。\n「巴托也欠債？……原來大人也怕還不起啊。」他摸摸口袋，「那我把金幣還他，他應該……不會太兇吧。」" },
};

export function knowsSecret(state, npcId) {
  return !!ensureStory(state).knowledge[THREADS[npcId].secret];
}
export function threadOutcome(state, npcId) {
  return ensureStory(state).threads[npcId]?.outcome || null;
}

// 追問：信任 >=1 或見過 >=3 次才揭露；否則擋下給提示（重複追問台詞變短）。
export function probe(state, npcId) {
  const t = THREADS[npcId];
  if (!t) throw new Error("unknown npc " + npcId);
  const th = thread(state, npcId);
  if (knowsSecret(state, npcId)) return { revealed: true, already: true, text: null };
  const m = state.npcs[npcId];
  if (m.trust >= 1 || m.meetings >= 3) {
    ensureStory(state).knowledge[t.secret] = true;
    log(state, "secret", npcId);
    return { revealed: true, already: false, text: t.reveal };
  }
  const again = th.probed > 0;
  th.probed++;
  return { revealed: false, text: again ? t.deflectAgain : t.deflect };
}

// 態度三選一：選定鎖定，後果寫進記憶與關係邊，不能換態度刷好感。
export function chooseAttitude(state, npcId, attitude) {
  const t = THREADS[npcId];
  const th = thread(state, npcId);
  if (!knowsSecret(state, npcId)) return null;
  if (th.outcome) return null; // 已鎖定
  const a = t[attitude];
  if (!a) throw new Error("unknown attitude " + attitude);
  th.outcome = attitude;
  if (attitude === "comfort") { bump(state, npcId, 2, -1, 0); state.stats.comforts = (state.stats.comforts || 0) + 1; }
  if (attitude === "provoke") { bump(state, npcId, -1, 0, 0); state.stats.provokes = (state.stats.provokes || 0) + 1; }
  if (attitude === "threaten") { bump(state, npcId, -2, 2, 1); state.stats.threats = (state.stats.threats || 0) + 1; }
  if (a.relation) relate(state, a.relation[0], a.relation[1]);
  log(state, attitude === "comfort" ? "comfort" : attitude === "provoke" ? "provoke" : "threatenSecret", npcId);
  return { text: a.reply, attitude };
}

// 跨 NPC 調解選項是否可用（知道秘密且未調解過）。
export function crossOption(state, npcId) {
  const c = CROSS[npcId];
  if (!c) return null;
  const s = ensureStory(state);
  if (!s.knowledge[c.needs] || s.mediated[npcId]) return null;
  return c;
}

export function mediate(state, npcId) {
  const c = crossOption(state, npcId);
  if (!c) return null;
  ensureStory(state).mediated[npcId] = true;
  bump(state, npcId, 1, 0, 0);
  bump(state, c.from, 1, 0, 0);
  relate(state, c.relation[0], c.relation[1]);
  state.stats.mediations = (state.stats.mediations || 0) + 1;
  log(state, "mediate", npcId, c.from);
  return { text: c.reply };
}

// 定點事件文字依關係改變：玩家介入真的改變 NPC 之間的走向。
export function storyEventText(state, eventId, fallback) {
  const r = ensureStory(state).relations;
  if (eventId === "miraGossip") {
    if (r.mira_ada >= 3) return "米拉跑去抱住艾達奶奶——她們之間沒有秘密了";
    if (r.mira_ada <= 0) return "米拉遠遠看著艾達奶奶，猶豫著不敢靠近……";
  }
  if (eventId === "tomSprint") {
    if (r.tom_barto >= 2) return "湯姆衝過廣場，直奔巴托的攤子——他不怕他了";
    if (r.tom_barto <= -2) return "湯姆繞了遠路，躲著巴托的攤子跑過去";
  }
  if (eventId === "bellWarn") {
    if (r.cole_roland >= 2) return "鐘樓預響了——羅蘭走到柯爾身邊，陪他一起聽";
    if (r.cole_roland <= -2) return "鐘樓預響了！柯爾在發抖，羅蘭遠遠看著，沒有過去……";
  }
  return fallback;
}
