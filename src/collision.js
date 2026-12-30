// 《一分鐘王國》碰撞 — 純邏輯，無 DOM / Three.js 依賴，可單元測試。
// 設計取捨（查證後歸納）：
// - 不引入物理引擎：場景是靜態道具 + 一個玩家，圓形玩家對圓形/旋轉盒障礙物
//   的最小平移向量（MTV）推出就足夠，且能自然沿牆滑動。
//   https://paprika3d.com/docs/guides/threejs-collision-detection-without-physics-engine
//   （分軸解析、touching is not overlapping 的原則同樣適用：推出後留 skin 微距，
//    下一幀沿牆移動不會被誤判重疊而彈開。）
// - 移動切小步（substep ≤ 0.15），疾跑 8.2 u/s × 最大 dt 0.05 = 0.41 u/幀
//   也不會穿過木桶（r≈0.39）這類薄障礙。
// 障礙物兩種：{ kind:"circle", x, z, r } 與 { kind:"box", x, z, hw, hd, ry }
// （box 為可旋轉的 OBB，hw/hd 為半寬/半深，ry 為 Y 軸旋轉角，與場景一致）。

export const PLAYER_RADIUS = 0.45;
const SKIN = 0.001;
const MAX_STEP = 0.15;

export function circle(x, z, r) { return { kind: "circle", x, z, r }; }
export function box(x, z, hw, hd, ry = 0) { return { kind: "box", x, z, hw, hd, ry }; }

// 圓心 (x,z) 半徑 r 與單一障礙物的穿透向量；未重疊回傳 null。
// 回傳 { px, pz }：把圓心加上此向量即可剛好脫離（+skin）。
export function penetration(x, z, r, c) {
  if (c.kind === "circle") {
    const dx = x - c.x, dz = z - c.z;
    const rr = r + c.r;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rr * rr) return null;
    const d = Math.sqrt(d2);
    if (d < 1e-6) return { px: rr + SKIN, pz: 0 }; // 圓心重合：任意方向推出
    const push = (rr - d + SKIN) / d;
    return { px: dx * push, pz: dz * push };
  }
  // box：轉到盒子本地座標，在本地做圓 vs AABB。
  // Three.js rotation.y=ry：world.x = lx·cos + lz·sin，world.z = -lx·sin + lz·cos；
  // 反變換即 lx = dx·cos - dz·sin，lz = dx·sin + dz·cos（與 houseDetail 一致）。
  const cos = Math.cos(c.ry), sin = Math.sin(c.ry);
  const dx = x - c.x, dz = z - c.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const qx = Math.max(-c.hw, Math.min(c.hw, lx));
  const qz = Math.max(-c.hd, Math.min(c.hd, lz));
  let plx, plz;
  if (qx === lx && qz === lz) {
    // 圓心在盒內：沿穿透最淺的本地軸推出到盒面外再加半徑。
    const ex = c.hw - Math.abs(lx), ez = c.hd - Math.abs(lz);
    if (ex < ez) { plx = Math.sign(lx || 1) * (ex + r + SKIN); plz = 0; }
    else { plx = 0; plz = Math.sign(lz || 1) * (ez + r + SKIN); }
  } else {
    const ex = lx - qx, ez = lz - qz;
    const d2 = ex * ex + ez * ez;
    if (d2 >= r * r) return null;
    const d = Math.sqrt(d2);
    const push = (r - d + SKIN) / d;
    plx = ex * push; plz = ez * push;
  }
  // 本地推出向量轉回世界座標（同 houseDetail 的正變換）。
  return { px: plx * cos + plz * sin, pz: -plx * sin + plz * cos };
}

// 把位置推出所有障礙物（迭代處理相鄰障礙互相擠壓，最多 4 輪）。
export function resolve(x, z, r, colliders) {
  for (let iter = 0; iter < 4; iter++) {
    let moved = false;
    for (const c of colliders) {
      const p = penetration(x, z, r, c);
      if (p) { x += p.px; z += p.pz; moved = true; }
    }
    if (!moved) break;
  }
  return { x, z };
}

// 移動並滑牆：小步前進，每步推出。回傳新位置。
// bounds（可選）：{ maxR, minZ } 廣場圓形邊界與城門牆面，沿用舊規則。
export function moveWithCollision(x, z, dx, dz, r, colliders, bounds = null) {
  const dist = Math.hypot(dx, dz);
  const steps = Math.max(1, Math.ceil(dist / MAX_STEP));
  const sx = dx / steps, sz = dz / steps;
  for (let i = 0; i < steps; i++) {
    x += sx; z += sz;
    const out = resolve(x, z, r, colliders);
    x = out.x; z = out.z;
    if (bounds) {
      const pr = Math.hypot(x, z);
      if (pr > bounds.maxR) { x *= bounds.maxR / pr; z *= bounds.maxR / pr; }
      if (z < bounds.minZ) z = bounds.minZ;
    }
  }
  return { x, z };
}
