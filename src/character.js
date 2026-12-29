/* 程序化角色建模（階段三）：對照 assets/portrait-*.jpg 的服裝與配件，
   以共享材質/幾何快取壓低成本；每位角色約 30 個零件。
   做法參考查證：模組化服裝槽位（頭/軀幹/腿/配件分開掛在同一骨架樞紐上）
   https://gamecrew.ai/techniques/three/modular-wardrobe-body-masking
   ——本專案無骨骼動畫，改用樞紐 Group（肩/髖/頭）達成同樣的分槽效果。 */
import { EXPRESSIONS, dampExpression } from "./expression.js";

const matCache = new Map();
function M(THREE, c, r = 0.85, extra = {}) {
  const key = `${c}|${r}|${extra.metalness || 0}|${extra.emissive || 0}`;
  if (!matCache.has(key))
    matCache.set(key, new THREE.MeshStandardMaterial({
      color: c, roughness: r, metalness: extra.metalness ?? 0.02,
      emissive: extra.emissive || 0x000000, emissiveIntensity: extra.emissiveIntensity || 0,
    }));
  return matCache.get(key);
}
const geoCache = new Map();
function G(THREE, kind, ...a) {
  const key = kind + a.join(",");
  if (!geoCache.has(key)) {
    const ctor = { sph: "SphereGeometry", cap: "CapsuleGeometry", box: "BoxGeometry",
                   cyl: "CylinderGeometry", cone: "ConeGeometry", tor: "TorusGeometry" }[kind];
    geoCache.set(key, new THREE[ctor](...a));
  }
  return geoCache.get(key);
}
function part(THREE, parent, geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

/* 每位角色的外觀規格：顏色對照頭像 */
const SPECS = {
  player: { h: 1.0, build: 1.0, skin: 0xf2c9a0, hair: 0x3a2a4a, top: 0x2a7a8c, trim: 0xf2b84a, pants: 0x4a3a5a, boots: 0x4a3420 },
  roland: { h: 1.06, build: 1.18, skin: 0xe8b98e, hair: 0x2a2a33, top: 0x3f5a8a, trim: 0xc23c3c, pants: 0x3a3f4a, boots: 0x2e2a26 },
  ada:    { h: 0.92, build: 1.02, skin: 0xf0c4a4, hair: 0xd8d3c8, top: 0x7a4a6e, trim: 0x9a6a9e, pants: 0x5a3a52, boots: 0x3a2a33 },
  barto:  { h: 1.0, build: 1.22, skin: 0xeec39c, hair: 0x4a3420, top: 0x9a6a2a, trim: 0x6e4a2a, pants: 0x5a4632, boots: 0x3c2c1c },
  cole:   { h: 0.95, build: 0.92, skin: 0xf2c9a0, hair: 0x7a5230, top: 0x4a6e5a, trim: 0xc49a2e, pants: 0x4a4238, boots: 0x3a2e22 },
  mira:   { h: 0.9, build: 0.88, skin: 0xf6d0ae, hair: 0x7a4a2a, top: 0xc25a7a, trim: 0xff9db0, pants: 0xa84a66, boots: 0x6e3a2a },
  tom:    { h: 0.78, build: 0.85, skin: 0xf0c49a, hair: 0x5a3c20, top: 0x5a8a3f, trim: 0x8a6a3a, pants: 0x6e5a3a, boots: 0x4a3826 },
};

function gear(THREE, parent, x, y, z, r, mat) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
  part(THREE, g, G(THREE, "tor", r, r * 0.32, 6, 14), mat);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const tooth = part(THREE, g, G(THREE, "box", r * 0.42, r * 0.42, r * 0.3), mat,
      Math.cos(a) * r * 1.18, Math.sin(a) * r * 1.18, 0);
    tooth.rotation.z = a;
  }
  return g;
}

export function makePerson(THREE, id) {
  const s = SPECS[id] || SPECS.player;
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);           // 呼吸/傾身樞紐
  const skin = M(THREE, s.skin, 0.62), top = M(THREE, s.top, 0.82),
        trim = M(THREE, s.trim, 0.8), hairM = M(THREE, s.hair, 0.92),
        pants = M(THREE, s.pants, 0.9), boots = M(THREE, s.boots, 0.7),
        leather = M(THREE, 0x5a3c20, 0.75), gold = M(THREE, 0xc49a2e, 0.35, { metalness: 0.75 }),
        steel = M(THREE, 0x9aa4b4, 0.32, { metalness: 0.85 });

  /* 腿（髖樞紐）+ 靴 */
  const legs = [];
  for (const sx of [-0.16, 0.16]) {
    const hip = new THREE.Group(); hip.position.set(sx * s.build, 0.86, 0); g.add(hip);
    part(THREE, hip, G(THREE, "cap", 0.125, 0.5, 4, 10), pants, 0, -0.36, 0);
    part(THREE, hip, G(THREE, "box", 0.2, 0.13, 0.34), boots, 0, -0.79, 0.06);   // 靴身+鞋尖
    part(THREE, hip, G(THREE, "cyl", 0.135, 0.15, 0.18, 10), boots, 0, -0.66, 0); // 靴筒
    legs.push(hip);
  }

  /* 軀幹：收腰圓筒 + 胸腔 + 腰帶 */
  const torso = part(THREE, body, G(THREE, "cyl", 0.3, 0.4, 0.78, 16), top, 0, 1.18, 0,
    s.build, 1, 0.8 * s.build);
  part(THREE, body, G(THREE, "sph", 0.33, 16, 12), top, 0, 1.46, 0.02, s.build, 0.82, 0.78 * s.build);
  const belt = part(THREE, body, G(THREE, "tor", 0.37, 0.065, 8, 20), leather, 0, 0.92, 0, s.build, 1, 1);
  belt.rotation.x = Math.PI / 2; belt.scale.z = 0.82 * s.build;
  part(THREE, body, G(THREE, "box", 0.15, 0.11, 0.05), gold, 0, 0.92, 0.32 * s.build);
  const collar = part(THREE, body, G(THREE, "tor", 0.2, 0.06, 8, 18), trim, 0, 1.6, 0);
  collar.rotation.x = Math.PI / 2 - 0.25;

  /* 手臂（肩樞紐）：袖 + 前臂 + 手 */
  const arms = [];
  for (const sx of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(sx * 0.4 * s.build, 1.5, 0); body.add(sh);
    part(THREE, sh, G(THREE, "sph", 0.155, 12, 10), top, 0, 0, 0);                    // 肩
    part(THREE, sh, G(THREE, "cap", 0.115, 0.34, 4, 10), top, sx * 0.03, -0.26, 0);    // 上臂袖
    part(THREE, sh, G(THREE, "cap", 0.095, 0.3, 4, 10), skin, sx * 0.05, -0.58, 0.01);// 前臂
    part(THREE, sh, G(THREE, "sph", 0.105, 10, 8), skin, sx * 0.06, -0.82, 0.02, 0.9, 1.1, 0.9); // 手
    sh.rotation.z = sx * 0.1;
    arms.push(sh);
  }
  const [armL, armR] = arms;

  /* 頭（樞紐在頸部）：臉、眼、眉、鼻、嘴、耳、頰 */
  const head = new THREE.Group(); head.position.y = 1.66; body.add(head);
  part(THREE, head, G(THREE, "sph", 0.29, 20, 16), skin, 0, 0.16, 0, 0.94, 1.05, 0.98);
  part(THREE, head, G(THREE, "sph", 0.16, 14, 10), skin, 0, -0.02, 0.1, 1.05, 0.8, 0.9); // 下巴/頰
  const eyes = [], brows = [], blushes = [];
  for (const sx of [-0.105, 0.105]) {
    const eye = part(THREE, head, G(THREE, "sph", 0.052, 10, 8), M(THREE, 0x241c2e, 0.35), sx, 0.2, 0.255, 0.85, 1.15, 0.6);
    part(THREE, head, G(THREE, "sph", 0.014, 6, 6), M(THREE, 0xffffff, 0.3), sx + 0.015, 0.225, 0.285);
    const brow = part(THREE, head, G(THREE, "box", 0.13, 0.036, 0.032), hairM, sx, 0.3, 0.26);
    brow.rotation.z = sx > 0 ? -0.12 : 0.12;
    brow.userData.side = Math.sign(sx); // 表情：內側下壓/上抬方向相反
    part(THREE, head, G(THREE, "sph", 0.075, 10, 8), skin, sx * 2.55, 0.14, 0, 0.45, 0.8, 0.7); // 耳
    const blush = part(THREE, head, G(THREE, "sph", 0.07, 10, 8), M(THREE, 0xf0a8a0, 0.8), sx * 1.55, 0.06, 0.21, 1, 0.65, 0.5); // 腮紅
    eyes.push(eye); brows.push(brow); blushes.push(blush);
  }
  part(THREE, head, G(THREE, "sph", 0.05, 10, 8), skin, 0, 0.1, 0.29, 0.8, 1.1, 0.9);      // 鼻
  const mouth = part(THREE, head, G(THREE, "tor", 0.068, 0.019, 6, 14, Math.PI * 0.8),
    M(THREE, 0xa85a52, 0.6), 0, 0.015, 0.255);
  mouth.rotation.z = Math.PI * 1.1;

  /* 角色專屬：髮型、帽子、服裝配件（對照頭像） */
  let cape = null, skirt = null;
  if (id === "roland") {
    const helm = part(THREE, head, G(THREE, "sph", 0.325, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), steel, 0, 0.2, -0.01);
    part(THREE, head, G(THREE, "tor", 0.32, 0.035, 8, 22), steel, 0, 0.31, -0.01).rotation.x = Math.PI / 2;
    part(THREE, head, G(THREE, "box", 0.07, 0.22, 0.04), steel, 0, 0.16, 0.3);              // 鼻衛
    for (let i = 0; i < 5; i++) {                                                            // 紅羽飾
      const a = (i - 2) * 0.34;
      const f = part(THREE, head, G(THREE, "box", 0.07, 0.46 - Math.abs(i - 2) * 0.07, 0.2),
        M(THREE, 0xc23c3c, 0.9), 0, 0.66, -0.02 + Math.sin(a) * 0.34);
      f.rotation.x = a * 0.9;
    }
    for (const sx of [-1, 1])                                                                // 肩甲
      part(THREE, body, G(THREE, "sph", 0.21, 14, 10), steel, sx * 0.42 * s.build, 1.54, 0, 1, 0.75, 1);
    part(THREE, body, G(THREE, "sph", 0.34, 16, 12), steel, 0, 1.34, 0.1, s.build * 0.95, 1.05, 0.62); // 胸甲
    cape = part(THREE, body, G(THREE, "box", 0.62, 1.05, 0.05), M(THREE, 0x7a2a3a, 0.95), 0, 1.08, -0.34);
    const sword = new THREE.Group(); sword.position.set(-0.46, 0.95, 0.05); sword.rotation.z = 0.5; body.add(sword);
    part(THREE, sword, G(THREE, "box", 0.07, 0.72, 0.025), steel, 0, -0.42, 0);
    part(THREE, sword, G(THREE, "box", 0.24, 0.05, 0.06), gold, 0, -0.04, 0);
    part(THREE, sword, G(THREE, "cyl", 0.035, 0.035, 0.18, 8), leather, 0, 0.08, 0);
  } else if (id === "ada") {
    part(THREE, head, G(THREE, "sph", 0.315, 18, 12), hairM, 0, 0.24, -0.07, 0.98, 0.88, 1);
    part(THREE, head, G(THREE, "sph", 0.15, 12, 10), hairM, 0, 0.42, -0.24);                 // 髮髻
    for (const sx of [-1, 1])
      part(THREE, head, G(THREE, "sph", 0.11, 10, 8), hairM, sx * 0.26, 0.18, -0.08);
    skirt = part(THREE, body, G(THREE, "cyl", 0.36, 0.58, 0.95, 18), top, 0, 0.52, 0, 1, 1, 0.85);
    const shawl = part(THREE, body, G(THREE, "cyl", 0.26, 0.52, 0.55, 18), M(THREE, 0x8a5a9e, 0.95), 0, 1.38, 0, s.build, 1, 0.82);
    part(THREE, body, G(THREE, "sph", 0.07, 10, 8), gold, 0, 1.42, 0.34);                    // 胸針
    head.rotation.x = 0.1; body.rotation.x = 0.06;                                          // 微駝
    const cane = new THREE.Group(); cane.position.set(0.08, -0.82, 0.05); armR.add(cane);
    part(THREE, cane, G(THREE, "cyl", 0.028, 0.028, 0.95, 8), leather, 0, -0.42, 0);
    part(THREE, cane, G(THREE, "sph", 0.055, 10, 8), gold, 0, 0.08, 0);
  } else if (id === "barto") {
    part(THREE, head, G(THREE, "sph", 0.31, 16, 10), M(THREE, 0x7a5a36, 0.9), 0, 0.36, -0.03, 1, 0.62, 1); // 扁帽
    part(THREE, head, G(THREE, "cyl", 0.2, 0.23, 0.04, 14), M(THREE, 0x6e4f2e, 0.9), 0, 0.34, 0.24, 1, 1, 1.1); // 帽簷
    const mo = part(THREE, head, G(THREE, "tor", 0.075, 0.028, 6, 12, Math.PI), hairM, 0, 0.05, 0.26);
    mo.rotation.z = Math.PI;                                                                 // 鬍子
    part(THREE, body, G(THREE, "sph", 0.4, 16, 12), top, 0, 1.08, 0.12, s.build * 0.92, 0.95, 0.8); // 肚子
    part(THREE, body, G(THREE, "tor", 0.3, 0.11, 10, 20), M(THREE, 0x8a6a4a, 1), 0, 1.58, 0).rotation.x = Math.PI / 2 - 0.2; // 毛領
    part(THREE, body, G(THREE, "box", 0.46, 0.6, 0.05), M(THREE, 0xcbb691, 0.95), 0, 1.02, 0.37); // 圍裙
    const pouch = part(THREE, body, G(THREE, "sph", 0.16, 12, 10), leather, 0.44, 0.86, 0.14, 1, 1.15, 0.9);
    part(THREE, body, G(THREE, "tor", 0.07, 0.025, 6, 12), gold, 0.44, 1.02, 0.14).rotation.x = Math.PI / 2;
  } else if (id === "cole") {
    const hood = part(THREE, head, G(THREE, "cone", 0.42, 0.72, 16), top, 0, 0.34, -0.1);
    hood.rotation.x = -0.22;
    part(THREE, head, G(THREE, "tor", 0.31, 0.07, 8, 20), M(THREE, 0x3a5a48, 0.95), 0, 0.22, 0.02).rotation.x = Math.PI / 2 - 0.35;
    part(THREE, head, G(THREE, "sph", 0.3, 16, 12), hairM, 0, 0.3, 0.02, 0.95, 0.7, 0.95);   // 亂髮瀏海
    gear(THREE, head, -0.3, 0.38, 0.12, 0.09, gold).rotation.y = -0.5;                       // 齒輪飾
    gear(THREE, body, 0.18, 1.34, 0.3, 0.1, gold);
    gear(THREE, body, -0.14, 1.18, 0.32, 0.07, M(THREE, 0x8a6a3a, 0.4, { metalness: 0.7 }));
    cape = part(THREE, body, G(THREE, "box", 0.56, 0.9, 0.05), M(THREE, 0x3a5a48, 0.95), 0, 1.12, -0.32);
    for (const sx of [-0.3, 0.3])
      part(THREE, body, G(THREE, "box", 0.18, 0.2, 0.12), leather, sx, 0.88, 0.26);          // 工具袋
  } else if (id === "mira") {
    part(THREE, head, G(THREE, "sph", 0.315, 18, 12), hairM, 0, 0.26, -0.06, 0.98, 0.9, 1);
    part(THREE, body, G(THREE, "cap", 0.24, 0.62, 6, 12), hairM, 0, 1.28, -0.3, 1.15, 1, 0.55); // 長髮
    for (let i = 0; i < 5; i++) {                                                            // 髮上粉花
      const a = i / 5 * Math.PI * 2;
      part(THREE, head, G(THREE, "sph", 0.05, 8, 6), trim, 0.24 + Math.cos(a) * 0.06, 0.42 + Math.sin(a) * 0.06, 0.14, 1, 1, 0.6);
    }
    part(THREE, head, G(THREE, "sph", 0.04, 8, 6), M(THREE, 0xf6d67c, 0.6), 0.24, 0.42, 0.18);
    skirt = part(THREE, body, G(THREE, "cyl", 0.32, 0.62, 0.9, 18), top, 0, 0.55, 0, 1, 1, 0.85);
    part(THREE, body, G(THREE, "box", 0.38, 0.5, 0.05), M(THREE, 0xf0d8ce, 0.95), 0, 0.9, 0.35); // 圍裙
    part(THREE, body, G(THREE, "tor", 0.17, 0.02, 6, 16), gold, 0, 1.56, 0.1).rotation.x = Math.PI / 2 - 0.5;
    const basket = new THREE.Group(); basket.position.set(-0.1, -0.86, 0.08); armL.add(basket);
    part(THREE, basket, G(THREE, "cyl", 0.24, 0.17, 0.26, 14), M(THREE, 0xa87a4a, 0.95), 0, -0.16, 0);
    part(THREE, basket, G(THREE, "tor", 0.22, 0.03, 6, 16, Math.PI), leather, 0, -0.04, 0);
    for (let i = 0; i < 5; i++)
      part(THREE, basket, G(THREE, "sph", 0.075, 8, 6),
        M(THREE, [0xff9db0, 0xf6d67c, 0xffffff, 0xc49af2, 0xff7a9a][i], 0.7),
        Math.cos(i * 2.4) * 0.13, -0.01, Math.sin(i * 2.4) * 0.13);
  } else if (id === "tom") {
    part(THREE, head, G(THREE, "sph", 0.32, 16, 10), M(THREE, 0x8a6a42, 0.9), 0, 0.37, -0.02, 1, 0.6, 1);
    part(THREE, head, G(THREE, "cyl", 0.19, 0.22, 0.04, 14), M(THREE, 0x7a5c36, 0.9), 0, 0.35, 0.25, 1, 1, 1.15);
    const strap = part(THREE, body, G(THREE, "box", 0.13, 0.95, 0.05), leather, 0.02, 1.22, 0.3);
    strap.rotation.z = 0.65;                                                                 // 斜背帶
    part(THREE, body, G(THREE, "box", 0.34, 0.3, 0.16), M(THREE, 0xa87a4a, 0.95), -0.42, 0.88, 0.05); // 側包
    part(THREE, legs[1], G(THREE, "box", 0.16, 0.16, 0.04), M(THREE, 0xc4a878, 0.95), 0, -0.42, 0.13); // 膝蓋補丁
  } else { /* player */
    part(THREE, head, G(THREE, "sph", 0.315, 18, 12), hairM, 0, 0.27, -0.06, 0.98, 0.88, 1);
    part(THREE, head, G(THREE, "sph", 0.13, 10, 8), hairM, 0.16, 0.44, 0.08, 1.2, 0.7, 1);   // 髮翹
    const scarf = part(THREE, body, G(THREE, "tor", 0.25, 0.085, 10, 20), trim, 0, 1.6, 0);
    scarf.rotation.x = Math.PI / 2 - 0.18;
    cape = part(THREE, body, G(THREE, "box", 0.2, 0.62, 0.05), trim, -0.18, 1.22, -0.3);     // 圍巾尾
    part(THREE, body, G(THREE, "box", 0.36, 0.32, 0.16), leather, 0.44, 0.92, -0.05);         // 腰包
    const strap = part(THREE, body, G(THREE, "box", 0.11, 0.9, 0.045), leather, -0.02, 1.24, 0.29);
    strap.rotation.z = -0.6;
  }

  /* 小零件不投陰影：省 shadow pass 的 draw call，視覺幾乎無差 */
  g.traverse(o => {
    if (!o.isMesh) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const r = o.geometry.boundingSphere.radius *
      Math.max(Math.abs(o.scale.x), Math.abs(o.scale.y), Math.abs(o.scale.z));
    if (r < 0.14) o.castShadow = false;
  });
  g.scale.setScalar(s.h);
  g.userData = { armL, armR, legs, body, head, eyes, brows, blushes, mouth, cape, skirt,
                 blinkSeed: Math.random() * 10, baseBodyX: body.rotation.x,
                 baseHeadX: head.rotation.x,
                 face: null, faceTarget: null };
  return g;
}

/* 設定表情目標（expression.js 的參數組）；animatePerson 每幀平滑追趕。
   第一次設定直接到位，避免開場從中性臉慢慢變臉。 */
export function setExpression(mesh, expr) {
  const u = mesh.userData;
  u.faceTarget = expr;
  if (!u.face) u.face = { ...expr };
}

function applyFace(mesh, dt) {
  const u = mesh.userData;
  if (!u.face) u.face = { ...EXPRESSIONS.neutral };
  if (u.faceTarget && dt > 0) u.face = dampExpression(u.face, u.faceTarget, dt);
  const f = u.face;
  for (const brow of u.brows) {
    const side = brow.userData.side;
    brow.rotation.z = -side * 0.12 + side * f.browAngle * 0.65;
    brow.position.y = 0.3 + f.browHeight * 0.045;
  }
  /* 嘴：弧形 torus 以 scale.y 正負翻轉微笑/下垂，接近 0 時壓平；
     位置隨曲率微調，避免下垂時嘴角穿進下巴。 */
  const curve = f.mouthCurve;
  u.mouth.scale.set(f.mouthWidth, Math.sign(curve || 1) * Math.max(0.18, Math.abs(curve)), 1);
  u.mouth.position.y = -0.005 + curve * 0.018;
  for (const b of u.blushes) {
    const s = 0.25 + f.blush * 0.85;
    b.scale.set(s, 0.65 * s, 0.5);
  }
  return f;
}

export function animatePerson(mesh, moving, t, speed, panic = false, dt = 1 / 60) {
  const u = mesh.userData;
  const face = applyFace(mesh, dt);
  /* 眨眼：每 ~3.4 秒閉眼 0.12 秒；眼開合由表情參數決定（瞪大/眯眼） */
  const blinkPhase = (t + u.blinkSeed) % 3.4;
  const eyeScale = blinkPhase < 0.12 ? 0.12 : 1;
  for (const e of u.eyes) e.scale.y = 1.15 * eyeScale * face.eyeOpen;

  if (panic) {
    u.armL.rotation.x = -2.55 + Math.sin(t * 30) * 0.12;   // 雙手摀耳
    u.armR.rotation.x = -2.55 - Math.sin(t * 30) * 0.12;
    u.armL.rotation.z = 0.5; u.armR.rotation.z = -0.5;
    for (const l of u.legs) l.rotation.x = 0;
    mesh.position.y = Math.abs(Math.sin(t * 17)) * 0.03;
    u.body.rotation.x = u.baseBodyX + 0.18;
    u.head.rotation.x = 0.3;
    return;
  }
  u.armL.rotation.z = -0.1; u.armR.rotation.z = 0.1;
  u.head.rotation.x = u.baseHeadX;
  if (moving) {
    const f = 4 + speed * 1.15, swing = Math.sin(t * f);
    u.armL.rotation.x = swing * 0.62; u.armR.rotation.x = -swing * 0.62;
    u.legs[0].rotation.x = -swing * 0.72; u.legs[1].rotation.x = swing * 0.72;
    mesh.position.y = Math.abs(Math.cos(t * f)) * 0.07;
    u.body.rotation.x = u.baseBodyX + 0.07;
    u.body.rotation.z = Math.sin(t * f) * 0.035;
    u.head.rotation.z = face.headTilt + Math.sin(t * f) * -0.02;
  } else {
    const breathe = Math.sin(t * 1.7);
    u.armL.rotation.x = breathe * 0.07; u.armR.rotation.x = -breathe * 0.07;
    for (const l of u.legs) l.rotation.x *= 0.8;
    mesh.position.y = breathe * 0.02;
    u.body.rotation.x = u.baseBodyX;
    u.body.rotation.z = Math.sin(t * 0.6) * 0.012;
    u.head.rotation.y = Math.sin(t * 0.45) * 0.14;          // 待機張望
    u.head.rotation.z = face.headTilt;
  }
  if (moving) u.head.rotation.y *= 0.8;
  if (u.cape) u.cape.rotation.x = (moving ? 0.32 : 0.06) + Math.sin(t * 2.3) * 0.05;
  if (u.skirt) u.skirt.rotation.z = Math.sin(t * (moving ? 6 : 1.4)) * (moving ? 0.05 : 0.015);
}
