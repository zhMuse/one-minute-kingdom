// 《一分鐘王國》NPC 記憶系統 — 純邏輯，無 DOM / Three.js 依賴，可單元測試。
import { freshTutorial } from "./tutorial.js";
import { freshStory, ensureStory } from "./story.js";
export const KEY_NPCS = ["roland", "ada", "barto", "cole"];
export const GOSSIP_ROUTES = { mira: ["ada"], tom: ["barto", "roland"] };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function freshMemory() {
  return {
    trust: 0, fear: 0, debt: 0, meetings: 0, lastSeenLoop: -1,
    heard: { kind: 0, cruel: 0 }, lastGossipFrom: null,
    flags: {}, // met, gotGift, liedTo, caughtLie, promised, keptPromise, brokePromise, helped, scared, warned, apologized
  };
}

export function freshState() {
  const npcs = {};
  for (const id of ["roland", "ada", "barto", "cole", "mira", "tom"]) npcs[id] = freshMemory();
  return {
    version: 2, loop: 1, won: false, npcs,
    stats: { gifts: 0, lies: 0, promises: 0, kept: 0, broken: 0, helps: 0, scares: 0, apologies: 0, comforts: 0, provokes: 0, threats: 0, mediations: 0 },
    pendingGossip: [], // {from, to, kind} 下一輪生效
    chronicle: [], // {loop, kind, npc, from?} 王國記憶編年史（上限 40）
    tutorial: freshTutorial(), // 新手引導進度（階段五）
    endingsSeen: [], // 已收集的結局 id（階段六，見 endings.js）
    story: freshStory(), // 劇情互動：知識/關係/支線結局（階段七，見 story.js）
  };
}

// 舊存檔（v1）補齊新欄位，不丟記憶。
export function migrateState(state) {
  if (!state || typeof state !== "object" || !state.npcs) return freshState();
  const fresh = freshState();
  for (const id of Object.keys(fresh.npcs)) {
    state.npcs[id] = Object.assign(freshMemory(), state.npcs[id] || {});
    state.npcs[id].heard = Object.assign({ kind: 0, cruel: 0 }, state.npcs[id].heard || {});
    state.npcs[id].flags = state.npcs[id].flags || {};
  }
  state.stats = Object.assign(fresh.stats, state.stats || {});
  state.pendingGossip = state.pendingGossip || [];
  state.chronicle = state.chronicle || [];
  if (!Array.isArray(state.endingsSeen)) state.endingsSeen = [];
  ensureStory(state); // 階段七之前存檔補劇情欄位
  state.loop = state.loop || 1;
  if (!state.tutorial) {
    // 階段五之前就存在的存檔：玩過多輪的老玩家不打擾，直接視為跳過引導。
    state.tutorial = freshTutorial();
    if (state.loop > 2) state.tutorial.skipped = true;
  } else {
    state.tutorial = Object.assign(freshTutorial(), state.tutorial);
    state.tutorial.done = state.tutorial.done || {};
  }
  state.version = 2;
  return state;
}

function logChronicle(state, kind, npc, from = null) {
  state.chronicle.push({ loop: state.loop, kind, npc, ...(from ? { from } : {}) });
  if (state.chronicle.length > 40) state.chronicle.splice(0, state.chronicle.length - 40);
}

// 玩家行為 → 記憶變化。回傳給 UI 顯示的記憶提示文字（或 null）。
export function applyAction(state, npcId, action) {
  const m = state.npcs[npcId];
  if (!m) throw new Error("unknown npc " + npcId);
  const s = state.stats;
  switch (action) {
    case "meet":
      m.meetings++; m.lastSeenLoop = state.loop; m.flags.met = true;
      return null;
    case "chat":
      m.trust = clamp(m.trust + (m.meetings <= 1 ? 1 : 0), -5, 5);
      return m.meetings <= 1 ? "他記住了你的臉" : null;
    case "gift":
      m.trust = clamp(m.trust + 2, -5, 5); m.debt = clamp(m.debt + 1, -3, 3);
      m.flags.gotGift = true; s.gifts++; logChronicle(state, "gift", npcId);
      queueGossip(state, npcId, "kind");
      return "他會記得這份禮物";
    case "help":
      m.trust = clamp(m.trust + 1, -5, 5); m.debt = clamp(m.debt + 1, -3, 3);
      m.flags.helped = true; s.helps++; logChronicle(state, "help", npcId);
      queueGossip(state, npcId, "kind");
      return "他欠你一個人情";
    case "warn": // 鐘響前提醒柯爾
      m.trust = clamp(m.trust + 2, -5, 5); m.flags.warned = true; s.helps++; logChronicle(state, "warn", npcId);
      return "他記得你在鐘響前提醒他";
    case "lie":
      m.trust = clamp(m.trust + 1, -5, 5); m.flags.liedTo = true; s.lies++; logChronicle(state, "lie", npcId);
      queueGossip(state, npcId, "lie"); // 謊言會被傳出去，下一輪可能被抓
      return "他相信了你……暫時";
    case "promise":
      m.flags.promised = true; s.promises++; logChronicle(state, "promise", npcId);
      return "承諾被記下了——在這一分鐘內兌現";
    case "keepPromise":
      if (!m.flags.promised) return null;
      m.flags.promised = false; m.flags.keptPromise = true;
      m.trust = clamp(m.trust + 2, -5, 5); s.kept++; logChronicle(state, "keepPromise", npcId);
      return "你守住了承諾，他記得";
    case "scare":
      m.fear = clamp(m.fear + 2, 0, 5); m.trust = clamp(m.trust - 2, -5, 5);
      m.flags.scared = true; s.scares++; logChronicle(state, "scare", npcId);
      queueGossip(state, npcId, "cruel");
      return "他會記得這份恐懼";
    case "apologize":
      // 道歉不抹除記憶，但讓心結可用一般善意彌補（見 supportsGate）。
      if (m.flags.apologized && !m.flags.caughtLie && !m.flags.brokePromise) return null;
      m.flags.apologized = true; s.apologies++;
      m.trust = clamp(m.trust + 1, -5, 5);
      m.fear = clamp(m.fear - 1, 0, 5);
      logChronicle(state, "apologize", npcId);
      return "他記得你道過歉";
    default:
      throw new Error("unknown action " + action);
  }
}

function queueGossip(state, fromId, kind) {
  for (const to of GOSSIP_ROUTES[fromId] || []) {
    state.pendingGossip.push({ from: fromId, to, kind });
  }
  // 對傳話者本人做的好事/壞事，也會被傳話者帶出去：
  // 若行為對象是關鍵人物，傳話者目擊後同樣傳播給其他關鍵人物。
  if (KEY_NPCS.includes(fromId) && kind === "lie") {
    state.pendingGossip.push({ from: fromId, to: "tom", kind: "lie" }); // 湯姆耳尖，謊話傳得回來
  }
  if (KEY_NPCS.includes(fromId) && kind !== "lie") {
    for (const [talker, targets] of Object.entries(GOSSIP_ROUTES)) {
      for (const to of targets) if (to !== fromId) state.pendingGossip.push({ from: talker, to, kind, witnessed: fromId });
    }
  }
}

// 循環重置結算：未兌現承諾 → brokePromise；八卦生效；謊言被抓。
export function settleLoop(state) {
  const events = [];
  for (const [id, m] of Object.entries(state.npcs)) {
    if (m.flags.promised) {
      m.flags.promised = false; m.flags.brokePromise = true;
      m.trust = clamp(m.trust - 2, -5, 5); state.stats.broken++;
      events.push({ npc: id, kind: "brokePromise" }); logChronicle(state, "brokePromise", id);
    }
  }
  const seenGossip = new Set();
  for (const g of state.pendingGossip) {
    const key = `${g.from}>${g.to}:${g.kind}`;
    if (seenGossip.has(key)) continue; // 同一輪同一句八卦只傳一次，不重複疊加
    seenGossip.add(key);
    const target = state.npcs[g.to];
    if (g.kind === "kind") {
      target.trust = clamp(target.trust + 1, -5, 5);
      target.heard.kind++; target.lastGossipFrom = g.from;
      events.push({ npc: g.to, kind: "heardKind", from: g.from });
      logChronicle(state, "heardKind", g.to, g.from);
    } else if (g.kind === "cruel") {
      target.fear = clamp(target.fear + 1, 0, 5);
      target.trust = clamp(target.trust - 1, -5, 5);
      target.heard.cruel++; target.lastGossipFrom = g.from;
      events.push({ npc: g.to, kind: "heardCruel", from: g.from });
      logChronicle(state, "heardCruel", g.to, g.from);
    } else if (g.kind === "lie") {
      // 對傳話者說的謊會傳到關鍵人物耳中並被拆穿；
      // 對關鍵人物說的謊，傳話者也會聽說並回傳拆穿。
      const liarVictim = state.npcs[g.from];
      if (liarVictim.flags.liedTo && !liarVictim.flags.caughtLie) {
        liarVictim.flags.caughtLie = true;
        liarVictim.trust = clamp(liarVictim.trust - 3, -5, 5);
        events.push({ npc: g.from, kind: "caughtLie" }); logChronicle(state, "caughtLie", g.from, g.to);
      }
    }
  }
  state.pendingGossip = [];
  state.loop++;
  return events;
}

// 是否支持開門：信任>=3且無未解心結，或人情>=2。
export function supportsGate(state, npcId) {
  const m = state.npcs[npcId];
  if (m.flags.caughtLie || m.flags.brokePromise) {
    if (m.flags.apologized) return m.trust >= 3; // 道過歉：門檻回到一般信任
    return m.trust >= 4 && m.debt >= 2; // 沒道歉：心結要用更大的善意彌補
  }
  return m.trust >= 3 || m.debt >= 2;
}

export function gateReady(state) {
  return KEY_NPCS.every((id) => supportsGate(state, id));
}

export function titleFor(state) {
  const s = state.stats;
  if (s.lies >= 3 && s.lies > s.kept) return "騙子國王";
  if (s.scares >= 3) return "令人畏懼的人";
  if (s.kept >= 2 && s.broken === 0) return "守約者";
  if (s.gifts >= 4) return "慷慨的陌生人";
  return "一分鐘的旅人";
}
