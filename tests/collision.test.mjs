// 碰撞純邏輯測試：node tests/collision.test.mjs
import { circle, box, penetration, resolve, moveWithCollision, PLAYER_RADIUS } from "../src/collision.js";

let n = 0;
const ok = (cond, msg) => { n++; if (!cond) throw new Error("FAIL: " + msg); };
const near = (a, b, eps = 0.01) => Math.abs(a - b) < eps;
const R = PLAYER_RADIUS;

// 圓 vs 圓：未重疊不推、重疊推出到剛好相切
ok(penetration(5, 0, R, circle(0, 0, 1)) === null, "circle far: no penetration");
{
  const p = penetration(1.2, 0, R, circle(0, 0, 1));
  ok(p && near(1.2 + p.px, 1 + R, 0.01) && near(p.pz, 0), "circle push-out to tangent");
}
{
  const p = penetration(0, 0, R, circle(0, 0, 1)); // 圓心重合不 NaN
  ok(p && Number.isFinite(p.px + p.pz), "concentric circles resolve");
}

// 盒（軸對齊）：正面、邊角、盒內
ok(penetration(0, 3, R, box(0, 0, 2, 2)) === null, "box far: no penetration");
{
  const p = penetration(0, 2.2, R, box(0, 0, 2, 2));
  ok(p && near(2.2 + p.pz, 2 + R, 0.01) && near(p.px, 0), "box face push-out");
}
{
  const p = penetration(0.3, 0, R, box(0, 0, 2, 1)); // 圓心在盒內，沿最淺軸（z）推出
  ok(p && near(Math.abs(p.pz), 1 + R, 0.01) && near(p.px, 0), "inside box: shallowest axis");
}
{
  // 邊角：圓心在角外側斜向，推出方向沿角到圓心連線
  const p = penetration(2.3, 2.3, R, box(0, 0, 2, 2));
  const x = 2.3 + p.px, z = 2.3 + p.pz;
  ok(p && near(Math.hypot(x - 2, z - 2), R, 0.01), "box corner push-out");
}

// 旋轉盒（45 度）：盒子本地 +x 面朝向世界 (cos, -sin) 方向
{
  const ry = Math.PI / 4;
  const c = box(0, 0, 3, 1, ry);
  // 本地 (3.2, 0) → 世界 (3.2cos, -3.2sin)
  const wx = 3.2 * Math.cos(ry), wz = -3.2 * Math.sin(ry);
  const p = penetration(wx, wz, R, c);
  ok(p !== null, "rotated box: penetration detected on local +x face");
  const out = resolve(wx, wz, R, [c]);
  ok(penetration(out.x, out.z, R, c) === null, "rotated box: resolved outside");
  // 本地 (0, 2) → 世界 (2sin, 2cos)，離盒面 1 > R，不應碰撞
  ok(penetration(2 * Math.sin(ry), 2 * Math.cos(ry), R, c) === null, "rotated box: clear side no hit");
}

// 沿牆滑動：斜向撞牆，平行分量保留、垂直分量被擋
{
  const wall = [box(0, -5, 10, 1)]; // z=-4 是牆面
  const out = moveWithCollision(0, -3, 2, -2, R, wall);
  ok(near(out.x, 2, 0.02), "slide: parallel movement kept");
  ok(near(out.z, -4 + R, 0.02), "slide: stopped at wall face");
}
// 貼牆移動不被彈開（touching is not overlapping）
{
  const wall = [box(0, -5, 10, 1)];
  const out = moveWithCollision(0, -4 + R + 0.001, 3, 0, R, wall);
  ok(near(out.x, 3, 0.02) && near(out.z, -4 + R + 0.001, 0.02), "touching wall: slides freely");
}
// 疾跑一幀位移不穿木桶（小步防穿透）
{
  const barrel = [circle(0, 0, 0.39)];
  const out = moveWithCollision(-0.41, 0, 0.82, 0, R, barrel); // 直衝木桶中心
  ok(out.x < 0 && near(out.x, -(0.39 + R), 0.02), "no tunneling through barrel");
}
// 兩障礙夾角：推出後同時脫離兩者
{
  const cs = [circle(0, 0, 1), circle(1.6, 0, 1)];
  const out = resolve(0.8, 0.6, R, cs);
  ok(cs.every(c => penetration(out.x, out.z, R, c) === null), "corner of two circles resolved");
}
// 邊界：廣場圓 + 城門牆
{
  const out = moveWithCollision(19, 0, 5, 0, R, [], { maxR: 20.2, minZ: -20.4 });
  ok(near(Math.hypot(out.x, out.z), 20.2, 0.02), "plaza bound clamps radius");
  const out2 = moveWithCollision(0, -19, 0, -5, R, [], { maxR: 30, minZ: -20.4 });
  ok(near(out2.z, -20.4, 0.02), "gate wall bound clamps z");
  // 實際參數下圓邊界先擋住（與舊版行為一致）
  const out3 = moveWithCollision(0, -19, 0, -5, R, [], { maxR: 20.2, minZ: -20.4 });
  ok(near(out3.z, -20.2, 0.02), "plaza circle bound hits before gate wall");
}
// 無障礙直線移動原樣通過
{
  const out = moveWithCollision(1, 2, 0.3, -0.4, R, []);
  ok(near(out.x, 1.3) && near(out.z, 1.6), "free movement unchanged");
}

console.log(`collision.test: ${n} assertions passed`);
