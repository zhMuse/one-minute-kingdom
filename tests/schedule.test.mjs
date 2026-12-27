import assert from "node:assert";
import { scheduleAt, SCHEDULES, LOOP_EVENTS } from "../src/schedule.js";

let n = 0; const ok = (c, msg) => { assert.ok(c, msg); n++; };

// 每位 NPC 全程位置合法：廣場半徑內、不穿噴泉（半徑 3.9）
for (const id of Object.keys(SCHEDULES)) {
  for (let t = 0; t <= 60; t += 0.5) {
    const p = scheduleAt(id, t);
    ok(Math.hypot(p.x, p.z) <= 20.5, `${id}@${t} inside plaza`);
    ok(Math.hypot(p.x, p.z) >= 4.2, `${id}@${t} avoids fountain r=${Math.hypot(p.x, p.z).toFixed(2)}`);
  }
}
// 定點事件
ok(scheduleAt("tom", 23).sprint && scheduleAt("tom", 23).moving, "tom sprints at 20-26s");
ok(scheduleAt("tom", 26).x > 8, "tom crossed plaza by 26s");
ok(scheduleAt("cole", 52).panic, "cole panics after 50s");
ok(!scheduleAt("cole", 30).panic, "cole calm at 30s");
ok(scheduleAt("mira", 46).x < -5, "mira visits ada around 42-50s");
ok(scheduleAt("roland", 0).z === -17 && scheduleAt("roland", 60).z === -17, "roland starts/ends at gate");
ok(LOOP_EVENTS.every(e => e.at > 0 && e.at < 60), "loop events inside the minute");
assert.throws(() => scheduleAt("nobody", 0)); n++;

console.log(`schedule.test: ${n} assertions passed`);
