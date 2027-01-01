import * as THREE from "three";
import { freshState, migrateState, applyAction, settleLoop, supportsGate, gateReady, KEY_NPCS } from "./memory.js";
import { scheduleAt, LOOP_EVENTS } from "./schedule.js";
import { GameAudio } from "./audio.js";
import { makePerson, animatePerson, setExpression } from "./character.js";
import { expressionForMemory } from "./expression.js";
import { circle as colCircle, box as colBox, moveWithCollision, penetration, PLAYER_RADIUS } from "./collision.js";
import { currentStep, tutorialEvent, skipTutorial, tutorialComplete } from "./tutorial.js";
import { endingFor, epilogueFor, recordEnding, ENDING_IDS } from "./endings.js";
import { THREADS, probe, chooseAttitude, crossOption, mediate, knowsSecret, threadOutcome, storyEventText } from "./story.js";
const audio = new GameAudio();

/* ============ 存檔 ============ */
const SAVE_KEY = "one-minute-kingdom-v1";
let state;
try { state = JSON.parse(localStorage.getItem(SAVE_KEY)) || freshState(); }
catch { state = freshState(); }
state = migrateState(state);
const save = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch {} };

/* ============ NPC 資料 ============ */
const NPC_DEFS = [
  { id:"roland", name:"羅蘭", role:"守衛長", color:0x3f5a8a, hat:"helm", home:[0,-17], wander:2.2,
    helpLabel:"幫他巡邏城門", lieLabel:"謊稱城外有援軍" },
  { id:"ada", name:"艾達", role:"長老", color:0x7a4a6e, hat:"bun", home:[-11,-6], wander:1.6,
    helpLabel:"扶她走一段路", lieLabel:"謊稱你見過她的兒子" },
  { id:"barto", name:"巴托", role:"商人", color:0x9a6a2a, hat:"cap", home:[11,-4], wander:1.8,
    helpLabel:"幫他搬貨箱", lieLabel:"謊稱明天金價會漲" },
  { id:"cole", name:"柯爾", role:"鐘樓匠", color:0x4a6e5a, hat:"hood", home:[-13,6], wander:1.4,
    helpLabel:"幫他檢查鐘繩", lieLabel:"謊稱鐘聲已經停了" },
  { id:"mira", name:"米拉", role:"花店女孩", color:0xc25a7a, hat:"flower", home:[12,7], wander:2.0,
    helpLabel:"幫她澆花", lieLabel:"謊稱有人暗戀她" },
  { id:"tom", name:"湯姆", role:"街頭少年", color:0x5a8a3f, hat:"cap", home:[3,11], wander:4.5,
    helpLabel:"陪他跑一圈廣場", lieLabel:"謊稱噴泉裡有寶藏" },
];
const defOf = id => NPC_DEFS.find(d => d.id === id);

/* ============ 台詞（依記憶分層） ============ */
function greeting(id) {
  const m = state.npcs[id], f = m.flags;
  if (f.caughtLie) return {
    roland:"「站住。你的謊話已經傳到我耳裡了。這個王國雖小，耳朵可不少。」",
    ada:"「孩子……我聽說了。你為什麼要騙我呢？」",
    barto:"「哈！金價？你的信用比金價跌得還快。」",
    cole:"「你說鐘聲停了——可它還在響。你騙我。」",
    mira:"「你騙我……大家都聽說了。我不想跟你說話。」",
    tom:"「嘿嘿，你的謊被拆穿啦，全廣場都知道了！」",
  }[id];
  if (f.brokePromise && m.trust < 2) return {
    roland:"「你答應過的事呢？守衛最恨不守約的人。」",
    ada:"「你上次說好的事，後來就沒有下文了……」",
    barto:"「欠我的承諾還沒還，帳本上記著呢。」",
    cole:"「你說會來的。你沒來。鐘響的時候我一個人。」",
    mira:"「你答應我的事……你忘了，對不對？」",
    tom:"「你放我鴿子！我都跟別人說了喔。」",
  }[id];
  if (supportsGate(state, id) && KEY_NPCS.includes(id)) return {
    roland:"「我相信你。只要其他三人也點頭，我就親手推開這扇門。」",
    ada:"「我願意跟你一起打開那扇門。去說服其他人吧，孩子。」",
    barto:"「成交。我站在你這邊——這可是我這輩子最大的投資。」",
    cole:"「如果是你……好。我願意讓鐘聲停下來。去找其他人。」",
  }[id];
  if (!f.met) return {
    roland:"「陌生人？這個王國很久沒有新面孔了。城門在那邊，但它不會為任何人打開——除非我們四個都同意。」",
    ada:"「哎呀，新面孔……你有沒有覺得，今天好像過了很多次？」",
    barto:"「歡迎歡迎！巴托的攤子什麼都賣——除了出城的路，那個得四個人點頭才行。」",
    cole:"「噓……你聽見了嗎？鐘聲。每分鐘一次，每分鐘一次……」",
    mira:"「你好！要買花嗎？……奇怪，我好像在哪裡見過你。」",
    tom:"「哇，新來的！我叫湯姆，廣場上沒有我不知道的事！」",
  }[id];
  if (m.fear >= 2) return {
    roland:"「……你又來了。別靠近城門。」", ada:"「別、別過來……」",
    barto:"「你、你要什麼？我這裡沒什麼值錢的……」", cole:"「不要嚇我，求你了……」",
    mira:"「嗚……不要過來……」", tom:"「你別過來！我會喊人的！」",
  }[id];
  if (m.heard && m.heard.kind > 0 && m.lastGossipFrom && m.trust >= 1) {
    const src = defOf(m.lastGossipFrom)?.name || "有人";
    return `「${src}跟我說了你的好。這個王國雖小，好話傳得比鐘聲還快。」`;
  }
  if (m.heard && m.heard.cruel > 0 && m.lastGossipFrom) {
    const src = defOf(m.lastGossipFrom)?.name || "有人";
    return `「${src}警告過我，說你這個人可怕。……你到底做了什麼？」`;
  }
  if (m.trust >= 2) return {
    roland:"「是你。說吧，今天這一分鐘你打算做什麼？」",
    ada:"「孩子，你來了。坐一會兒吧，雖然時間不多。」",
    barto:"「老朋友！今天想談什麼生意？」",
    cole:"「是你……你在的時候，鐘聲好像沒那麼可怕。」",
    mira:"「是你！我一直記得你對我好。」",
    tom:"「大哥/大姐！今天有什麼新鮮事？」",
  }[id];
  return {
    roland:"「又是你。……我總覺得我們見過很多次了。」",
    ada:"「你來了。我記得你，雖然說不上為什麼。」",
    barto:"「又是你。帳本上你的名字出現好幾次了。」",
    cole:"「你……你也記得上一分鐘，對不對？」",
    mira:"「啊，是你。我們是不是見過？」",
    tom:"「嘿，又見面了！你每次都從同一個地方出現耶。」",
  }[id];
}
function memoryLine(id) {
  const m = state.npcs[id], bits = [];
  if (m.meetings > 0) bits.push(`見過你 ${m.meetings} 次`);
  if (m.flags.gotGift) bits.push("記得你的禮物");
  if (m.flags.helped) bits.push("欠你人情");
  if (m.flags.keptPromise) bits.push("記得你守約");
  if (m.flags.brokePromise) bits.push("記得你失約");
  if (m.flags.caughtLie) bits.push("知道你說過謊");
  if (m.flags.scared) bits.push("怕你");
  if (m.flags.apologized) bits.push("記得你道過歉");
  if (m.heard?.kind) bits.push(`聽過你的好話×${m.heard.kind}`);
  if (m.heard?.cruel) bits.push(`聽過你的壞話×${m.heard.cruel}`);
  if (knowsSecret(state, id)) bits.push("你知道他的秘密");
  const outcome = threadOutcome(state, id);
  if (outcome) bits.push({ comfort:"記得你安慰過他", provoke:"記得你挑撥過他", threaten:"記得你威脅過他" }[outcome]);
  if (KEY_NPCS.includes(id)) bits.push(supportsGate(state, id) ? "願意開門" : "尚未同意開門");
  return bits.length ? "記憶：" + bits.join(" · ") : "還不認識你";
}

/* ============ Three.js 場景 ============ */
const container = document.getElementById("game");
const renderer = new THREE.WebGLRenderer({ antialias:true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf2b879);
scene.fog = new THREE.Fog(0xf2b879, 42, 95);

const camera = new THREE.PerspectiveCamera(52, innerWidth/innerHeight, 0.1, 220);

const hemi = new THREE.HemisphereLight(0xffe3b3, 0x5a4a6e, 0.85);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd9a0, 2.1);
sun.position.set(-26, 34, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -34; sun.shadow.camera.right = 34;
sun.shadow.camera.top = 34; sun.shadow.camera.bottom = -34;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.025;
scene.add(sun);


/* ============ 天空 / 遠山 / 雲（階段三） ============
   漸層天穹 shader：地平線暖色與霧色銜接、太陽方向輝光；
   做法參考查證的 sky dome 寫法（BackSide 球 + 依視線高度漸層 + fog:false）
   https://www.skillsdirectory.com/skills/nicksonthc-threejs-ghibli-sky-clouds */
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { sunDir: { value: new THREE.Vector3(-26, 34, 14).normalize() } },
  vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec3 vDir; uniform vec3 sunDir;
    void main(){
      float h = clamp(vDir.y, -0.08, 1.0);
      vec3 horizon = vec3(0.98, 0.72, 0.47);
      vec3 mid     = vec3(0.94, 0.66, 0.51);
      vec3 zenith  = vec3(0.40, 0.47, 0.68);
      vec3 col = mix(horizon, mid, smoothstep(0.0, 0.22, h));
      col = mix(col, zenith, smoothstep(0.12, 0.6, h));
      float sunAmt = pow(max(dot(normalize(vDir), sunDir), 0.0), 18.0);
      col += vec3(1.0, 0.72, 0.42) * sunAmt * 0.55;
      float sunCore = pow(max(dot(normalize(vDir), sunDir), 0.0), 350.0);
      col += vec3(1.0, 0.85, 0.6) * sunCore * 0.9;
      gl_FragColor = vec4(col, 1.0);
    }`,
});
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(180, 32, 18), skyMat);
skyDome.renderOrder = -10; scene.add(skyDome);

/* 遠山剪影（霧中層次） */
for (let i = 0; i < 12; i++) {
  const a = i / 12 * Math.PI * 2 + (i % 3) * 0.13;
  const r = 108 + (i % 4) * 10, h = 15 + ((i * 37) % 11);
  const mt = new THREE.Mesh(new THREE.ConeGeometry(24 + (i % 3) * 8, h, 6),
    new THREE.MeshStandardMaterial({ color: i % 2 ? 0x8a7396 : 0x77648c, roughness: 1, flatShading: true, fog: false }));
  mt.position.set(Math.cos(a) * r, h / 2 - 1.5, Math.sin(a) * r);
  mt.rotation.y = i * 1.7; scene.add(mt);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(5.2, h * 0.22, 6),
    new THREE.MeshStandardMaterial({ color: 0xe9d9e2, roughness: 1, flatShading: true, fog: false }));
  cap.position.set(mt.position.x, h * 0.9 - 1.5, mt.position.z); cap.rotation.y = mt.rotation.y;
  scene.add(cap);
}

/* 雲：InstancedMesh 扁球雲團，一個 draw call；緩慢漂移 */
const cloudGroup = new THREE.Group(); scene.add(cloudGroup);
{
  const puff = new THREE.SphereGeometry(1, 12, 9);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xfff1e2, roughness: 1, transparent: true, opacity: 0.72,
    emissive: 0xe8b48e, emissiveIntensity: 0.22, fog: false });
  const COUNT = 110;
  const clouds = new THREE.InstancedMesh(puff, cloudMat, COUNT);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let c = 0; c < 16 && idx < COUNT; c++) {
    const a = c / 16 * Math.PI * 2 + c * 0.37;
    const r = 110 + (c % 5) * 14, cy = 42 + (c % 4) * 8;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, puffs = 5 + (c % 3);
    for (let k = 0; k < puffs && idx < COUNT; k++, idx++) {
      dummy.position.set(cx + (k - puffs / 2) * 4.6 + Math.sin(c * 9 + k) * 1.6,
        cy + Math.sin(k * 2.1 + c) * 1.1, cz + Math.cos(c * 7 + k) * 2.4);
      const sc = 3.4 + ((c * 13 + k * 7) % 5);
      dummy.scale.set(sc * 1.5, sc * 0.52, sc);
      dummy.rotation.y = a;
      dummy.updateMatrix();
      clouds.setMatrixAt(idx, dummy.matrix);
    }
  }
  clouds.count = idx;
  cloudGroup.add(clouds);
}

/* 光暈貼圖（便宜的 bloom 替代：additive sprite，查證見 docs/PROGRESS.md） */
const glowTex = (() => {
  const cv = document.createElement("canvas"); cv.width = cv.height = 128;
  const ctx = cv.getContext("2d");
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,0.9)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
})();
function makeGlow(color, scale, opacity = 0.55) {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false }));
  sp.scale.setScalar(scale);
  return sp;
}

const M = (c, r=0.85) => new THREE.MeshStandardMaterial({ color:c, roughness:r, metalness:0.02 });
/* 生成的 PBR 質感貼圖（assets/tex-*.jpg，邊緣已做無縫混合） */
const texLoader = new THREE.TextureLoader();
function texMat(name, rx=1, ry=1, tint=0xffffff, rough=0.92){
  const tex = texLoader.load(`assets/tex-${name}.jpg`);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return new THREE.MeshStandardMaterial({ map:tex, color:tint, roughness:rough, metalness:0.02 });
}
const MAT = {
  plaza: texMat("cobble", 14, 14, 0xd8c8ae),
  stoneWall: texMat("stone", 4, 2, 0xcbb894),
  stoneTower: texMat("stone", 2, 5, 0xd8c4a0),
  stoneHouse: texMat("stone", 2, 1.4, 0xe8d8b8),
  roof: texMat("rooftile", 3, 2, 0xffffff),
  roofDark: texMat("rooftile", 3, 2, 0x9a7a8a),
  wood: texMat("wood", 1.4, 1.4, 0xb08a68, 0.8),
  woodGate: texMat("wood", 1, 2, 0x8a6a4e, 0.75),
};
function box(w,h,d,c,x=0,y=0,z=0,ry=0){
  const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), typeof c === "object" ? c : M(c));
  m.position.set(x,y,z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true;
  scene.add(m); return m;
}
function cyl(rt,rb,h,c,x=0,y=0,z=0,seg=14){
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg), typeof c === "object" ? c : M(c));
  m.position.set(x,y,z); m.castShadow = true; m.receiveShadow = true;
  scene.add(m); return m;
}

/* ============ 建築細節（階段四）：重複零件收集後 InstancedMesh 一次畫完 ============
   做法參考查證：同幾何+同材質的重複物用 instancing 壓 draw call
   https://www.nassar-apps.com/articles/lod-and-instancing-scaling-3d-scenes
   https://www.mysimulator.uk/content/tutorials/procedural-building-threejs-tutorial.html */
const detailSets = { beam: [], trim: [], shutter: [], pane: [], chimney: [], flower: [],
                     crate: [], barrel: [], hoop: [], sack: [], plank: [], cloth: [], finial: [] };
/* 碰撞體（階段五）：建場景時順手登記，玩家移動時解算（src/collision.js）。
   NPC 由日程驅動、路線已避開道具，不參與碰撞。 */
const colliders = [];
const smokeOrigins = [];
function pushDetail(set, x, y, z, sx, sy, sz, ry = 0, color = null, rx = 0, rz = 0) {
  detailSets[set].push({ x, y, z, sx, sy, sz, ry, color, rx, rz });
}
/* 房屋本地座標 → 世界座標（房屋只有 Y 軸旋轉 + 等比縮放） */
function houseDetail(set, hx, hz, ry, s, lx, ly, lz, sx, sy, sz, color = null, extraRy = 0) {
  const cos = Math.cos(ry), sin = Math.sin(ry);
  pushDetail(set,
    hx + (lx * cos + lz * sin) * s, ly * s, hz + (-lx * sin + lz * cos) * s,
    sx * s, sy * s, sz * s, ry + extraRy, color);
}
function buildDetails() {
  const geos = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(0.5, 10, 8),
    cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14),
    hoop: new THREE.TorusGeometry(0.5, 0.045, 6, 18),
  };
  const defs = {
    beam:    [geos.box, MAT.wood, true],
    trim:    [geos.box, M(0xe6d3ac, 0.9), true],
    shutter: [geos.box, M(0xffffff, 0.85), true],
    pane:    [geos.box, new THREE.MeshStandardMaterial({ color: 0xffca7a, emissive: 0xdd942e, emissiveIntensity: 0.65, roughness: 0.4 }), false],
    chimney: [geos.box, texMat("stone", 1, 1, 0xb8a888), true],
    flower:  [geos.sphere, M(0xffffff, 0.7), false],
    crate:   [geos.box, MAT.wood, true],
    barrel:  [geos.cyl, MAT.wood, true],
    hoop:    [geos.hoop, M(0x3a3f4a, 0.45), false],
    sack:    [geos.sphere, M(0xffffff, 0.95), true],
    plank:   [geos.box, MAT.wood, true],
    cloth:   [geos.box, M(0xffffff, 0.95), false],
    finial:  [geos.sphere, M(0xc49a2e, 0.35), false],
  };
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  for (const [name, items] of Object.entries(detailSets)) {
    if (!items.length) continue;
    const [geo, mat, shadow] = defs[name];
    const inst = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rx, it.ry, it.rz);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      if (it.color !== null) inst.setColorAt(i, col.set(it.color));
    });
    inst.castShadow = shadow; inst.receiveShadow = true;
    scene.add(inst);
  }
}

/* 地面與廣場 */
const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), M(0x7d9a52, 1));
ground.rotation.x = -Math.PI/2; ground.receiveShadow = true; scene.add(ground);
const plaza = new THREE.Mesh(new THREE.CircleGeometry(21, 48), MAT.plaza);
plaza.rotation.x = -Math.PI/2; plaza.position.y = 0.02; plaza.receiveShadow = true; scene.add(plaza);
const ring = new THREE.Mesh(new THREE.RingGeometry(20.4, 21, 48), M(0x9a7a4a, 0.9));
ring.rotation.x = -Math.PI/2; ring.position.y = 0.035; ring.receiveShadow = true; scene.add(ring);
const path = box(5, 0.04, 14, texMat("cobble", 2, 6, 0xe2d2b2), 0, 0.03, -16); path.castShadow = false;

/* 噴泉 */
colliders.push(colCircle(0, 0, 3.4));
cyl(3.1, 3.4, 0.8, texMat("stone", 5, 1, 0xb8aa94), 0, 0.4, 0, 24);
const water = new THREE.Mesh(new THREE.CircleGeometry(2.85, 32),
  new THREE.MeshStandardMaterial({ color:0x3f8ab5, roughness:0.15, metalness:0.1, transparent:true, opacity:0.88 }));
water.rotation.x = -Math.PI/2; water.position.y = 0.83; scene.add(water);
cyl(0.32, 0.5, 1.7, 0x9a9186, 0, 1.2, 0);
cyl(1.05, 0.7, 0.35, 0xa89c8c, 0, 2.1, 0, 20);
const orb = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16),
  new THREE.MeshStandardMaterial({ color:0xf6d67c, emissive:0xcc942e, emissiveIntensity:0.9, roughness:0.3 }));
orb.position.y = 2.62; orb.scale.setScalar(0.72); orb.castShadow = true; scene.add(orb);
const orbGlow = makeGlow(0xffd98a, 2.4, 0.5); orbGlow.position.y = 2.62; scene.add(orbGlow);

/* 噴泉水粒子 */
const DROP_N = 260, dropPos = new Float32Array(DROP_N*3), dropVel = [];
for (let i=0;i<DROP_N;i++){ dropPos.set([0,2.9,0], i*3); dropVel.push(new THREE.Vector3()); }
const dropGeo = new THREE.BufferGeometry();
dropGeo.setAttribute("position", new THREE.BufferAttribute(dropPos, 3));
const drops = new THREE.Points(dropGeo, new THREE.PointsMaterial({
  color:0xbfe6ff, size:0.09, transparent:true, opacity:0.85 }));
scene.add(drops);
function resetDrop(i){
  const a = Math.random()*Math.PI*2, sp = 0.7 + Math.random()*1.1;
  dropPos.set([0, 2.95, 0], i*3);
  dropVel[i].set(Math.cos(a)*sp, 2.4 + Math.random()*1.2, Math.sin(a)*sp);
}
for (let i=0;i<DROP_N;i++){ resetDrop(i); dropPos[i*3+1] = 0.8 + Math.random()*2.2; }

/* 房屋：本體 + 屋頂為獨立 mesh，木樑/窗框/百葉/煙囪等細節走 instancing */
const SHUTTER_COLORS = [0x4a6e5a, 0x7a2a3a, 0x3f5a8a, 0x9a6a2a, 0x6e4a7a];
function house(x, z, ry, wall=0xf0dfc0, roof=0xb5533c, s=1){
  colliders.push(colBox(x, z, 2.5 * s, 2.2 * s, ry));
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(5*s, 3.6*s, 4.4*s),
    wall === 0xf0dfc0 || wall === 0xf2e4c4 ? MAT.stoneHouse : texMat("stone", 2, 1.4, wall));
  body.position.y = 1.8*s; body.castShadow = body.receiveShadow = true; g.add(body);
  const roofM = new THREE.Mesh(new THREE.ConeGeometry(4.1*s, 2.2*s, 4),
    roof === 0x8a5a6e ? MAT.roofDark : texMat("rooftile", 3, 2, roof === 0xb5533c ? 0xffffff : 0xd8b8a8));
  roofM.position.y = 4.7*s; roofM.rotation.y = Math.PI/4; roofM.castShadow = true; g.add(roofM);
  const door = new THREE.Mesh(new THREE.BoxGeometry(0.95*s, 1.9*s, 0.12), MAT.wood);
  door.position.set(0, 0.95*s, 2.26*s); g.add(door);
  const accent = SHUTTER_COLORS[Math.abs(Math.round(x * 3 + z)) % SHUTTER_COLORS.length];
  const D = (set, lx, ly, lz, sx, sy, sz, color = null, extraRy = 0) =>
    houseDetail(set, x, z, ry, s, lx, ly, lz, sx, sy, sz, color, extraRy);
  /* 地基、角柱、橫樑（半木構造感） */
  D("chimney", 0, 0.18, 0, 5.35, 0.36, 4.75);
  for (const cx of [-2.48, 2.48]) for (const cz of [-2.18, 2.18])
    D("beam", cx, 1.8, cz, 0.2, 3.6, 0.2);
  for (const by of [0.55, 3.38]) {
    D("beam", 0, by, 2.22, 5.05, 0.17, 0.1); D("beam", 0, by, -2.22, 5.05, 0.17, 0.1);
    D("beam", 2.52, by, 0, 0.1, 0.17, 4.45); D("beam", -2.52, by, 0, 0.1, 0.17, 4.45);
  }
  /* 屋簷板 */
  D("plank", 0, 3.66, 2.48, 5.8, 0.14, 0.6); D("plank", 0, 3.66, -2.48, 5.8, 0.14, 0.6);
  D("plank", 2.78, 3.66, 0, 0.6, 0.14, 5.1); D("plank", -2.78, 3.66, 0, 0.6, 0.14, 5.1);
  /* 門框、門階、門板線、門把、門邊燈籠 */
  D("trim", -0.58, 1.0, 2.28, 0.17, 2.05, 0.15); D("trim", 0.58, 1.0, 2.28, 0.17, 2.05, 0.15);
  D("trim", 0, 2.1, 2.28, 1.35, 0.19, 0.15);
  D("trim", 0, 0.09, 2.68, 1.55, 0.18, 0.8);
  for (const px of [-0.24, 0.24]) D("beam", px, 0.95, 2.34, 0.05, 1.85, 0.04);
  D("finial", 0.34, 1.0, 2.38, 0.11, 0.11, 0.11);
  D("beam", 0.88, 2.38, 2.42, 0.06, 0.06, 0.5);
  D("pane", 0.88, 2.14, 2.58, 0.24, 0.32, 0.24);
  D("beam", 0.88, 2.34, 2.58, 0.34, 0.07, 0.34);
  const lanternGlow = makeGlow(0xffc478, 1.15, 0.38);
  lanternGlow.position.set(0.88 * s, 2.14 * s, 2.62 * s); g.add(lanternGlow);
  /* 前窗：窗格、窗框、十字欞、百葉、花箱 */
  for (const wx of [-1.5, 1.5]) {
    D("trim", wx, 2.1, 2.23, 1.05, 1.15, 0.09);
    D("pane", wx, 2.1, 2.27, 0.85, 0.95, 0.08);
    D("beam", wx, 2.1, 2.32, 0.06, 0.95, 0.04);
    D("beam", wx, 2.1, 2.32, 0.85, 0.06, 0.04);
    for (const side of [-1, 1]) {
      D("shutter", wx + side * 0.78, 2.1, 2.26, 0.44, 1.05, 0.07, accent);
      D("beam", wx + side * 0.78, 2.42, 2.31, 0.4, 0.06, 0.03);
      D("beam", wx + side * 0.78, 1.78, 2.31, 0.4, 0.06, 0.03);
    }
    D("beam", wx, 1.46, 2.42, 1.05, 0.2, 0.3);
    for (let f = 0; f < 4; f++)
      D("flower", wx - 0.36 + f * 0.24, 1.62, 2.42, 0.17, 0.17, 0.17,
        [0xff9db0, 0xf6d67c, 0xffffff, 0xc49af2][f]);
  }
  /* 側窗 */
  for (const side of [-1, 1]) {
    D("trim", side * 2.52, 2.2, 0, 0.09, 1.1, 1.0);
    D("pane", side * 2.56, 2.2, 0, 0.08, 0.9, 0.8);
    D("beam", side * 2.6, 2.2, 0, 0.04, 0.9, 0.06);
  }
  /* 煙囪 + 屋頂尖飾；煙霧起點記下供粒子系統用 */
  D("chimney", 1.45, 4.95, -0.7, 0.64, 1.8, 0.64);
  D("trim", 1.45, 5.9, -0.7, 0.86, 0.18, 0.86);
  D("finial", 0, 5.95, 0, 0.2, 0.2, 0.2);
  const cos = Math.cos(ry), sin = Math.sin(ry);
  smokeOrigins.push([x + (1.45 * cos - 0.7 * sin) * s, 6.05 * s, z + (-1.45 * sin - 0.7 * cos) * s]);
  g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
  return g;
}
house(-17,-10, 0.5); house(17,-11,-0.5, 0xe8d3ae, 0x9a4a3a); house(-19,3, 1.1, 0xf2e4c4, 0xa85a3a);
house(19,4,-1.1); house(-14,15, 2.6, 0xe4d0a8); house(15,15,-2.6, 0xf0dfc0, 0x8a5a6e);
house(-24,-20, 0.4, 0xe8d3ae, 0xb5533c, 1.25); house(24,-20,-0.4, 0xf2e4c4, 0x9a4a3a, 1.25);

/* 鐘樓 */
(function clockTower(){
  colliders.push(colBox(-16, -19, 2.2, 2.2, 0.35));
  const g = new THREE.Group();
  const tower = new THREE.Mesh(new THREE.BoxGeometry(4.4, 15, 4.4), MAT.stoneTower);
  tower.position.y = 7.5; tower.castShadow = tower.receiveShadow = true; g.add(tower);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.9, 4.2, 4), M(0x4a5a7a));
  roof.position.y = 17.1; roof.rotation.y = Math.PI/4; roof.castShadow = true; g.add(roof);
  const face = new THREE.Mesh(new THREE.CircleGeometry(1.65, 32),
    new THREE.MeshStandardMaterial({ color:0xfff3d0, emissive:0xffe9b0, emissiveIntensity:0.35 }));
  face.position.set(0, 12.6, 2.24); g.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.65, 0.13, 10, 40), M(0xc49a2e, 0.4));
  rim.position.copy(face.position); g.add(rim);
  window.__clockHands = [];
  for (const [len, w] of [[1.15, 0.13], [0.8, 0.17]]) {
    const pivot = new THREE.Group(); pivot.position.set(0, 12.6, 2.3);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.05), M(0x2a2038));
    hand.position.y = len/2 - 0.12; pivot.add(hand); g.add(pivot);
    window.__clockHands.push(pivot);
  }
  /* 階段四細節：角扶壁、逐層小窗、鐘室、陽台（重複零件走 instancing） */
  const TD = (set, lx, ly, lz, sx, sy, sz) => houseDetail(set, -16, -19, 0.35, 1, lx, ly, lz, sx, sy, sz);
  for (const cx of [-2.2, 2.2]) for (const cz of [-2.2, 2.2]) {
    TD("chimney", cx, 3.25, cz, 0.85, 6.5, 0.85);
    TD("trim", cx, 6.65, cz, 1.05, 0.35, 1.05);
  }
  for (const wy of [3.4, 6.8, 9.6]) {
    TD("trim", 0, wy, 2.22, 0.95, 1.5, 0.12);
    TD("pane", 0, wy, 2.27, 0.68, 1.24, 0.1);
    TD("beam", 0, wy, 2.33, 0.68, 0.07, 0.05);
  }
  const bellArch = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.1, 0.14), M(0x2a2038, 1));
  bellArch.position.set(0, 14.35, 2.22); g.add(bellArch);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.62, 0.95, 14),
    M(0xc49a2e, 0.35));
  bell.position.set(0, 14.3, 2.3); g.add(bell);
  TD("trim", 0, 11.05, 0, 5.3, 0.28, 5.3);
  for (let i = 0; i < 9; i++) TD("beam", -2.45 + i * 0.61, 11.55, 2.58, 0.09, 0.75, 0.09);
  TD("beam", 0, 11.94, 2.58, 5.1, 0.09, 0.09);
  TD("finial", 0, 19.45, 0, 0.6, 0.6, 0.6);
  const towerDoor = new THREE.Mesh(new THREE.BoxGeometry(1.25, 2.5, 0.14), MAT.wood);
  towerDoor.position.set(0, 1.25, 2.24); g.add(towerDoor);
  g.position.set(-16, 0, -19); g.rotation.y = 0.35; scene.add(g);
})();

/* 城牆與城門（北） */
colliders.push(colBox(-10.5, -22, 7.5, 1.1), colBox(10.5, -22, 7.5, 1.1),
               colBox(0, -22, 2.95, 0.35), colCircle(-4.1, -22, 1.7), colCircle(4.1, -22, 1.7));
box(15, 7, 2.2, MAT.stoneWall, -10.5, 3.5, -22);
box(15, 7, 2.2, MAT.stoneWall, 10.5, 3.5, -22);
box(6.6, 2.2, 2.2, texMat("stone", 2, 1, 0xcbb894), 0, 5.9, -22);
for (const sx of [-17.5,-13.5,-9.5,-5.5, 5.5, 9.5, 13.5, 17.5])
  box(1.4, 1.3, 2.3, 0x9a8a76, sx, 7.6, -22);
for (const sx of [-4.1, 4.1]) {
  cyl(1.5, 1.7, 8.6, texMat("stone", 3, 4, 0xd0bc98), sx, 4.3, -22, 16);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(2.0, 2.6, 16), M(0x4a5a7a));
  cone.position.set(sx, 9.9, -22); cone.castShadow = true; scene.add(cone);
}
const gateGroup = new THREE.Group(); scene.add(gateGroup);
const gateMat = MAT.woodGate;
gateMat.emissive = new THREE.Color(0xcc942e); gateMat.emissiveIntensity = 0.06;
const gateL = new THREE.Mesh(new THREE.BoxGeometry(2.9, 4.8, 0.35), gateMat);
gateL.position.set(-1.48, 2.4, -22); gateL.castShadow = true;
const gateR = gateL.clone(); gateR.position.x = 1.48;
gateGroup.add(gateL, gateR);
for (const gx of [-1.48, 1.48]) for (const gy of [1.1, 2.4, 3.7]) {
  const band = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.28, 0.42), M(0x3a3f4a, 0.45));
  band.position.set(gx, gy, -22); gateGroup.add(band);
}
const gateGlow = new THREE.PointLight(0xffca7a, 0, 18); gateGlow.position.set(0, 3, -20); scene.add(gateGlow);
const gateGlowSprite = makeGlow(0xffca7a, 7, 0.12); gateGlowSprite.position.set(0, 2.8, -21.4); scene.add(gateGlowSprite);

/* 城門火把（火焰在主迴圈搖曳） */
const torchFlames = [];
for (const sx of [-3.6, 3.6]) {
  pushDetail("beam", sx, 3.6, -20.7, 0.1, 1.1, 0.1, 0, null, 0.5);
  pushDetail("barrel", sx, 4.15, -20.45, 0.44, 0.3, 0.44);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.85, 10),
    new THREE.MeshStandardMaterial({ color: 0xffa03c, emissive: 0xff7a1e, emissiveIntensity: 2.2, transparent: true, opacity: 0.92 }));
  flame.position.set(sx, 4.65, -20.45); scene.add(flame);
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 8),
    new THREE.MeshStandardMaterial({ color: 0xffe9a0, emissive: 0xffd76a, emissiveIntensity: 2.6 }));
  inner.position.set(sx, 4.55, -20.45); scene.add(inner);
  const glow = makeGlow(0xffa03c, 2.6, 0.5); glow.position.set(sx, 4.6, -20.4); scene.add(glow);
  torchFlames.push({ flame, inner, glow, seed: sx });
}

/* 廣場石圈與旗幟 */
for (const [rIn, rOut, c] of [[6.2,6.55,0xa08a68],[11.8,12.15,0xa08a68],[16.8,17.15,0x9a8262]]) {
  const rr = new THREE.Mesh(new THREE.RingGeometry(rIn, rOut, 56), M(c, 0.95));
  rr.rotation.x = -Math.PI/2; rr.position.y = 0.04; rr.receiveShadow = true; scene.add(rr);
}
for (const sx of [-5.6, 5.6]) {
  const banner = box(1.15, 3.4, 0.08, 0x7a2a3a, sx, 4.6, -20.75);
  banner.castShadow = false;
  box(1.15, 0.5, 0.09, 0xf6d67c, sx, 6.05, -20.75).castShadow = false;
}
{ /* 草地花點：InstancedMesh 一個 draw call */
  const flowers = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6),
    new THREE.MeshStandardMaterial({ roughness: 0.7 }), 70);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, r = 21.6 + Math.random() * 5;
    dummy.position.set(Math.cos(a) * r, 0.14, Math.sin(a) * r);
    dummy.updateMatrix();
    flowers.setMatrixAt(i, dummy.matrix);
    flowers.setColorAt(i, col.set([0xff9db0, 0xf6d67c, 0xffffff, 0xc49af2][i % 4]));
  }
  scene.add(flowers);
}
/* 攤位 / 樹 / 燈 */
function stall(x, z, ry, c){
  colliders.push(colBox(x, z, 1.7, 0.8, ry));
  const g = new THREE.Group();
  const counter = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.05, 1.6), MAT.wood);
  counter.position.y = 0.55; counter.castShadow = counter.receiveShadow = true; g.add(counter);
  for (const [px,pz] of [[-1.6,-0.7],[1.6,-0.7],[-1.6,0.7],[1.6,0.7]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.06,2.5), M(0x6e4a2a));
    pole.position.set(px, 1.25, pz); pole.castShadow = true; g.add(pole);
  }
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.12, 2.2), M(c));
  canopy.position.y = 2.55; canopy.rotation.z = 0.06; canopy.castShadow = true; g.add(canopy);
  for (let i = 0; i < 6; i += 2) // 條紋棚：奶油色條紋（instancing）
    houseDetail("cloth", x, z, ry, 1, -1.62 + i * 0.65, 2.63 - i * 0.02, 0, 0.62, 0.05, 2.24, 0xf2e4c4);
  houseDetail("cloth", x, z, ry, 1, 0, 2.32, 1.1, 3.9, 0.34, 0.06, c); // 棚簷垂邊
  for (const lx of [-1.5, 1.5]) { // 吊燈
    const lampBall = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffb84d, emissiveIntensity: 1.5 }));
    lampBall.position.set(lx, 2.12, 0.95); g.add(lampBall);
    const lg = makeGlow(0xffc478, 1.0, 0.42); lg.position.copy(lampBall.position); g.add(lg);
  }
  for (let i=0;i<5;i++){
    const goods = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8),
      M([0xd94a4a,0xf2a03c,0x7ab54a,0xc25a7a,0xf6d67c][i]));
    goods.position.set(-1.3 + i*0.65, 1.28, (i%2? 0.3 : -0.3)); goods.castShadow = true; g.add(goods);
  }
  g.position.set(x,0,z); g.rotation.y = ry; scene.add(g);
}
stall(12.5, -5.5, -0.9, 0xc47a2a);       // 巴托攤位
stall(13.5, 8.5, -2.2, 0xc25a7a);        // 米拉花店

/* 廣場道具（階段四）：木桶/板條箱/麻袋/長椅/晾衣繩/手推車，全部走 instancing，
   位置避開 NPC 日程路線（見 src/schedule.js） */
function barrelAt(x, z, s = 1) {
  colliders.push(colCircle(x, z, 0.39 * s));
  pushDetail("barrel", x, 0.45 * s, z, 0.78 * s, 0.9 * s, 0.78 * s);
  for (const hy of [0.16, 0.74]) pushDetail("hoop", x, hy * s, z, 0.82 * s, 0.82 * s, 0.82 * s, 0, null, Math.PI / 2);
}
function crateAt(x, z, ry, s = 1, y = null) {
  colliders.push(colBox(x, z, 0.42 * s, 0.42 * s, ry));
  pushDetail("crate", x, y ?? 0.42 * s, z, 0.84 * s, 0.84 * s, 0.84 * s, ry);
  pushDetail("beam", x, (y ?? 0.42 * s) + 0.43 * s, z, 0.9 * s, 0.07 * s, 0.9 * s, ry);
}
function sackAt(x, z, color) {
  colliders.push(colCircle(x, z, 0.42));
  pushDetail("sack", x, 0.34, z, 0.85, 0.78, 0.85, 0, color);
  pushDetail("sack", x, 0.72, z, 0.42, 0.34, 0.42, 0, color);
}
barrelAt(15.2, -7.6); barrelAt(16.1, -6.7, 0.88); crateAt(15.6, -8.6, 0.4);   // 巴托攤後
crateAt(15.4, 2.8, 0.25); crateAt(15.35, 2.75, -0.15, 0.8, 1.18); barrelAt(16.4, 3.6, 0.9); // 搬貨區
barrelAt(15.8, 10.8); crateAt(14.9, 11.7, -0.5, 0.9); sackAt(16.6, 9.9, 0xcbb691); // 米拉花店旁
barrelAt(-14.8, -2.6); crateAt(-15.7, -1.6, 0.7, 0.9); sackAt(-14.2, -1.4, 0xb8a888); // 艾達家旁
barrelAt(-15.5, 9.2, 0.92); crateAt(-16.3, 10.1, 0.2);                        // 柯爾家旁
sackAt(8.6, -19.2, 0xcbb691); sackAt(9.5, -18.6, 0xa89c7a); barrelAt(10.4, -19.3, 0.9); // 城門邊
for (const [bx, bz, bry] of [[-12.5, 13.8, 0.7], [13.2, -13.5, -0.8], [-16.5, -13.8, 0.5]]) {
  colliders.push(colBox(bx, bz, 1.15, 0.32, bry));
  pushDetail("plank", bx, 0.52, bz, 2.3, 0.1, 0.55, bry);                    // 長椅面
  pushDetail("plank", bx - Math.sin(bry) * 0.3, 0.95, bz - Math.cos(bry) * 0.3, 2.3, 0.42, 0.08, bry); // 椅背
  for (const off of [-0.95, 0.95])
    pushDetail("beam", bx + Math.cos(bry) * off, 0.26, bz - Math.sin(bry) * off, 0.14, 0.52, 0.5, bry);
}
{ /* 晾衣繩：兩根竿 + 繩 + 衣物 */
  const [ax, az, bx2, bz2] = [-15.5, 16.5, -11.5, 17.8];
  for (const [px, pz] of [[ax, az], [bx2, bz2]]) {
    colliders.push(colCircle(px, pz, 0.12));
    pushDetail("beam", px, 1.5, pz, 0.12, 3.0, 0.12);
  }
  const ry = Math.atan2(bx2 - ax, bz2 - az);
  pushDetail("beam", (ax + bx2) / 2, 2.92, (az + bz2) / 2, 0.035, 0.035,
    Math.hypot(bx2 - ax, bz2 - az), ry);
  const clothColors = [0xf2e4c4, 0xc25a7a, 0x7ab5c9, 0xf6d67c, 0x9ac98a];
  for (let i = 0; i < 5; i++) {
    const t = 0.14 + i * 0.18;
    pushDetail("cloth", ax + (bx2 - ax) * t, 2.35, az + (bz2 - az) * t,
      0.62, 1.05, 0.05, ry + Math.PI / 2, clothColors[i]);
  }
}
{ /* 手推車（城門東側） */
  const cx = 7.2, cz = -19.4, ry = 0.35;
  colliders.push(colBox(cx, cz, 1.2, 0.68, ry));
  pushDetail("plank", cx, 0.78, cz, 2.4, 0.14, 1.35, ry);
  for (const side of [-0.62, 0.62])
    pushDetail("plank", cx + Math.sin(ry) * side, 1.05, cz + Math.cos(ry) * side, 2.4, 0.5, 0.09, ry);
  for (const side of [-0.78, 0.78])
    pushDetail("hoop", cx + Math.sin(ry) * side, 0.55, cz + Math.cos(ry) * side,
      1.1, 1.1, 1.1, ry, null, 0, 0);
  sackAt(cx - 0.4, cz, 0xcbb691); crateAt(cx + 0.55, cz - 0.1, ry + 0.2, 0.75, 1.15);
}
buildDetails();

/* 煙囪炊煙：每戶一縷，緩升 + 風偏，軟圓貼圖 */
const SMOKE_PER = 11, SMOKE_N = smokeOrigins.length * SMOKE_PER;
const smokePos = new Float32Array(SMOKE_N * 3), smokeAge = new Float32Array(SMOKE_N);
for (let i = 0; i < SMOKE_N; i++) smokeAge[i] = Math.random();
const smokeGeo = new THREE.BufferGeometry();
smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
const smoke = new THREE.Points(smokeGeo, new THREE.PointsMaterial({
  map: glowTex, color: 0xe9ded0, size: 1.5, transparent: true, opacity: 0.3,
  depthWrite: false }));
smoke.frustumCulled = false;
scene.add(smoke);
function updateSmoke(dt) {
  for (let i = 0; i < SMOKE_N; i++) {
    smokeAge[i] += dt * 0.14;
    if (smokeAge[i] > 1) smokeAge[i] -= 1;
    const [ox, oy, oz] = smokeOrigins[Math.floor(i / SMOKE_PER)];
    const a = smokeAge[i];
    smokePos[i * 3] = ox + a * 2.6 + Math.sin(a * 9 + i) * 0.22;
    smokePos[i * 3 + 1] = oy + a * 3.4;
    smokePos[i * 3 + 2] = oz + a * 0.9 + Math.cos(a * 7 + i) * 0.18;
  }
  smokeGeo.attributes.position.needsUpdate = true;
}
const fruitSpots = [];
function tree(x, z, s=1){
  colliders.push(colCircle(x, z, 0.36 * s));
  const trunkMat = M(0x6e4a2a, 0.95);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16*s, 0.36*s, 2.2*s, 9), trunkMat);
  trunk.position.set(x, 1.1*s, z); trunk.castShadow = true; scene.add(trunk);
  for (let b = 0; b < 3; b++) {
    const a = b / 3 * Math.PI * 2 + x;
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.05*s, 0.11*s, 1.5*s, 7), trunkMat);
    branch.position.set(x + Math.cos(a)*0.5*s, 2.5*s, z + Math.sin(a)*0.5*s);
    branch.rotation.set(Math.sin(a)*0.7, 0, -Math.cos(a)*0.7);
    branch.castShadow = true; scene.add(branch);
  }
  const greens = [0x5d8a3f, 0x6d9a48, 0x7cab52, 0x649544];
  const blobs = [[0,3.6,0,1.6],[-1.05,2.9,0.35,1.1],[1.05,3.0,-0.35,1.15],
                 [-0.4,4.3,-0.5,1.0],[0.55,4.25,0.45,0.95],[0,2.75,0.85,0.85]];
  blobs.forEach(([ox,oy,oz,r], i) => {
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(r*s, 1),
      new THREE.MeshStandardMaterial({ color: greens[(i + Math.abs(Math.round(x))) % 4],
        roughness: 1, flatShading: true }));
    leaf.position.set(x+ox*s, oy*s, z+oz*s);
    leaf.scale.y = 0.88; leaf.rotation.set(i*1.3, i*2.1, 0);
    leaf.castShadow = true; scene.add(leaf);
  });
  for (let f = 0; f < 7; f++) {
    const a = f * 2.39 + x * 3, rr = (0.9 + (f % 3) * 0.45) * s;
    fruitSpots.push([x + Math.cos(a)*rr, (2.9 + (f % 4) * 0.42)*s, z + Math.sin(a)*rr]);
  }
}
tree(-8,-13); tree(8,-13.5,1.15); tree(-16,10,1.2); tree(17,12); tree(-7,16,0.9); tree(7.5,16.5,1.05);
{ /* 樹上果實/花點：一個 InstancedMesh */
  const fruit = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, 8, 6),
    new THREE.MeshStandardMaterial({ roughness: 0.6 }), fruitSpots.length);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  fruitSpots.forEach(([fx, fy, fz], i) => {
    dummy.position.set(fx, fy, fz); dummy.updateMatrix();
    fruit.setMatrixAt(i, dummy.matrix);
    fruit.setColorAt(i, col.set([0xff9db0, 0xf6d67c, 0xd94a4a][i % 3]));
  });
  scene.add(fruit);
}
const lampLights = [];
function lamp(x, z){
  colliders.push(colCircle(x, z, 0.16));
  cyl(0.07, 0.09, 3.1, 0x333a44, x, 1.55, z);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10),
    new THREE.MeshStandardMaterial({ color:0xffd9a0, emissive:0xffb84d, emissiveIntensity:1.6 }));
  bulb.position.set(x, 3.25, z); scene.add(bulb);
  const lg = makeGlow(0xffc478, 2.6, 0.5); lg.position.set(x, 3.25, z); scene.add(lg);
  const pt = new THREE.PointLight(0xffc478, 5, 11, 1.8); pt.position.set(x, 3.3, z);
  scene.add(pt); lampLights.push(pt);
}
lamp(-6,-8); lamp(6,-8); lamp(-6,8); lamp(6,8);

/* 漂浮塵光 */
const MOTE_N = 180, motePos = new Float32Array(MOTE_N*3);
for (let i=0;i<MOTE_N;i++)
  motePos.set([(Math.random()-0.5)*44, 0.4+Math.random()*5.5, (Math.random()-0.5)*44], i*3);
const moteGeo = new THREE.BufferGeometry();
moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
scene.add(new THREE.Points(moteGeo, new THREE.PointsMaterial({
  color:0xffe9b0, size:0.07, transparent:true, opacity:0.55 })));

/* 玩家 */
const player = makePerson(THREE, "player");
scene.add(player);
const PLAYER_START = new THREE.Vector3(0, 0, 15);
player.position.copy(PLAYER_START);

/* NPC 實體 */
const npcs = NPC_DEFS.map(def => {
  const mesh = makePerson(THREE, def.id);
  mesh.position.set(def.home[0], 0, def.home[1]);
  scene.add(mesh);
  const tag = document.createElement("div");
  tag.className = "nametag"; document.body.appendChild(tag);
  return { def, mesh, tag, target:new THREE.Vector3(def.home[0],0,def.home[1]),
           wait:Math.random()*2, phase:Math.random()*10, moving:false };
});

/* 拾取物：蘋果（噴泉邊）與花（花店前），每輪刷新、只能帶一件 */
function makePickup(kind, x, z){
  const g = new THREE.Group();
  if (kind === "apple") {
    const a = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), M(0xd92e2e, 0.35));
    a.castShadow = true; g.add(a);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.03,0.24), M(0x5a3c20));
    stem.position.y = 0.3; g.add(stem);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), M(0x5d8a3f));
    leaf.position.set(0.14, 0.34, 0); leaf.scale.set(1, 0.35, 0.6); g.add(leaf);
  } else {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.03,0.55), M(0x4a7a3a));
    stem.position.y = -0.1; g.add(stem);
    for (let i=0;i<6;i++){
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), M(0xff9db0, 0.6));
      const a = i/6*Math.PI*2;
      petal.position.set(Math.cos(a)*0.17, 0.22, Math.sin(a)*0.17); petal.scale.y = 0.5; g.add(petal);
    }
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), M(0xf6d67c, 0.6));
    core.position.y = 0.24; g.add(core);
  }
  const glow = new THREE.PointLight(kind==="apple"?0xff8a7a:0xffb0c4, 2.2, 4.5, 1.8);
  g.add(glow);
  g.position.set(x, 0.75, z); scene.add(g);
  return { kind, mesh:g, taken:false, home:new THREE.Vector3(x,0.75,z) };
}
const pickups = [ makePickup("apple", 3.6, 2.2), makePickup("flower", 10.6, 10.4) ];

/* ============ 遊戲狀態 ============ */
const LOOP_SECONDS = 60;
let playing = false, dialogOpen = false, won = false;
let timeLeft = LOOP_SECONDS, carrying = null; // "apple" | "flower"
let warnedThisLoop = false, bellWarned = false;
const firedEvents = new Set();
const doneThisLoop = new Set(); // `${npcId}:${action}` 防一輪內刷
let nearNpc = null, nearGate = false;
let movedDistance = 0; // 新手引導「移動」步用

const $ = id => document.getElementById(id);
const isTouch = matchMedia("(pointer: coarse)").matches;
if (isTouch) document.body.classList.add("touch");

function toast(msg, ms=2600){
  const t = $("toast"); t.textContent = msg; t.style.display = "block";
  clearTimeout(t._h); t._h = setTimeout(() => t.style.display = "none", ms);
}

/* ============ 新手引導（階段五）：一次一個目標 + 場景光標 ============ */
const TUT_DONE_TEXT = {
  move: "很好——王國雖小，每一步他們都看在眼裡",
  talk: "他記住你的臉了。下一分鐘，他還會記得",
  gift: "禮物送出去了。善意會傳出去，謊言也會",
  warn: "柯爾會記得，你在鐘響前提醒過他",
  gate: "四人都同意了——去推開城門吧",
};
function onTutorialEvent(event){
  const doneStep = tutorialEvent(state, event);
  if (!doneStep) return;
  save();
  if (tutorialComplete(state) && !state.tutorial.celebrated) {
    state.tutorial.celebrated = true; save();
    audio.promise();
    toast("引導完成——王國的記憶，現在交給你了", 4200);
  } else if (TUT_DONE_TEXT[doneStep]) {
    toast(TUT_DONE_TEXT[doneStep], 3400);
  }
  refreshHUD();
}
function renderTutorial(){
  const box = $("tutorial");
  const step = playing ? currentStep(state, {
    touch: isTouch, carrying, elapsed: LOOP_SECONDS - timeLeft }) : null;
  if (!step) { box.style.display = "none"; return; }
  box.style.display = "flex";
  box.innerHTML =
    `<img src="assets/icon-${step.icon}.jpg" alt="">` +
    `<div><div class="tutStep">引導 ${step.index} / ${step.total}</div>` +
    `<div class="tutText">${step.text}</div></div>` +
    `<button id="btnSkipTut">跳過</button>`;
  $("btnSkipTut").onclick = () => {
    skipTutorial(state); save(); audio.click();
    toast("引導已跳過。王國的記憶，交給你自己探索", 3200);
    refreshHUD();
  };
}
/* 引導光標：金色光圈 + 浮動光暈，標出目前目標（用環境指路，不用箭頭 UI） */
const tutMarker = new THREE.Group();
const tutRing = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.82, 40),
  new THREE.MeshBasicMaterial({ color: 0xf6d67c, transparent: true, opacity: 0.85,
    side: THREE.DoubleSide, depthWrite: false }));
tutRing.rotation.x = -Math.PI / 2; tutRing.position.y = 0.07;
const tutGlow = makeGlow(0xffd98a, 2.3, 0.65); tutGlow.position.y = 1.7;
tutMarker.add(tutRing, tutGlow); tutMarker.visible = false; scene.add(tutMarker);
function updateTutorialMarker(){
  const step = playing && !dialogOpen ? currentStep(state, {
    touch: isTouch, carrying, elapsed: LOOP_SECONDS - timeLeft }) : null;
  if (!step || !step.target) { tutMarker.visible = false; return; }
  let tx = null, tz = null;
  if (step.target === "nearestNpc") {
    let best = Infinity;
    for (const n of npcs) {
      const d = player.position.distanceTo(n.mesh.position);
      if (d < best) { best = d; tx = n.mesh.position.x; tz = n.mesh.position.z; }
    }
  } else if (step.target === "pickup") {
    const p = pickups.find(p => !p.taken);
    if (p) { tx = p.home.x; tz = p.home.z; }
  } else if (step.target === "cole") {
    const cole = npcs.find(n => n.def.id === "cole");
    tx = cole.mesh.position.x; tz = cole.mesh.position.z;
  } else if (step.target === "gate") { tx = 0; tz = -20.2; }
  if (tx === null) { tutMarker.visible = false; return; }
  tutMarker.visible = true;
  tutMarker.position.set(tx, 0, tz);
  const pulse = 1 + Math.sin(elapsed * 3.2) * 0.13;
  tutRing.scale.setScalar(pulse);
  tutGlow.position.y = 1.7 + Math.sin(elapsed * 2.4) * 0.22;
}
function refreshHUD(){
  $("timer").textContent = Math.ceil(timeLeft);
  $("timer").classList.toggle("danger", timeLeft <= 10 && playing);
  $("loopInfo").innerHTML = `第 <b>${state.loop}</b> 個一分鐘<br>${dialogOpen ? "對話中 · 時間暫停" : "所有人都記得你"}`;
  const rows = KEY_NPCS.map(id => {
    const d = defOf(id), yes = supportsGate(state, id);
    return `<div class="npcRow${yes ? " yes" : ""}"><img src="assets/portrait-${id}.jpg" alt="${d.name}">` +
      `<span class="${yes?"support-yes":"support-no"}">${d.name}（${d.role}）${yes ? " 願意開門" : ""}</span></div>`;
  }).join("");
  $("objective").innerHTML =
    `<div class="objHead"><img src="assets/icon-gate.jpg" alt="城門"><span class="t">打開城門</span></div>${rows}` +
    (gateReady(state) ? `<div style="color:#9fe8a9;margin-top:4px">四人同意了——去城門前！</div>` : "");
  const carry = $("carry");
  if (carrying) {
    carry.style.display = "flex";
    carry.innerHTML = `<img src="assets/icon-${carrying}.jpg" alt="">` +
      (carrying === "apple" ? "攜帶中：一顆蘋果" : "攜帶中：一朵花");
  } else carry.style.display = "none";
  if (gateReady(state)) onTutorialEvent("gateReady");
  renderTutorial();
  for (const n of npcs) {
    const m = state.npcs[n.def.id];
    const hearts = "♥".repeat(Math.max(0, Math.min(3, Math.round(m.trust/2))));
    n.tag.innerHTML = `${n.def.name} <span class="role">${n.def.role}</span>` +
      (hearts ? ` <span class="heart">${hearts}</span>` : "") +
      (KEY_NPCS.includes(n.def.id) && supportsGate(state, n.def.id) ? ` <span style="color:#9fe8a9">✓</span>` : "");
  }
}

/* ============ 輸入 ============ */
const keys = {};
addEventListener("keydown", e => {
  keys[e.key.toLowerCase()] = true;
  if ((e.key === "e" || e.key === "E" || e.key === "Enter") && playing && !dialogOpen) interact();
  if (e.key === "Escape" && dialogOpen) closeDialog();
});
addEventListener("keyup", e => keys[e.key.toLowerCase()] = false);

let camYaw = 0, camPitch = 0.42, camDist = 11.5, dragging = false, lastPX = 0, lastPY = 0;
renderer.domElement.addEventListener("pointerdown", e => { dragging = true; lastPX = e.clientX; lastPY = e.clientY; });
addEventListener("pointerup", () => dragging = false);
addEventListener("pointermove", e => {
  if (!dragging) return;
  camYaw -= (e.clientX - lastPX) * 0.005;
  camPitch = THREE.MathUtils.clamp(camPitch + (e.clientY - lastPY) * 0.004, 0.12, 1.15);
  lastPX = e.clientX; lastPY = e.clientY;
});
addEventListener("wheel", e => {
  camDist = THREE.MathUtils.clamp(camDist + Math.sign(e.deltaY) * 1.2, 6, 18);
}, { passive:true });

/* 虛擬搖桿 */
const joyVec = new THREE.Vector2();
(function joystick(){
  const joy = $("joy"), knob = $("joyKnob"); let active = null;
  const setKnob = (dx, dy) => knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  joy.addEventListener("pointerdown", e => { active = e.pointerId; joy.setPointerCapture(active); move(e); });
  joy.addEventListener("pointermove", e => { if (e.pointerId === active) move(e); });
  const end = e => { if (e.pointerId === active){ active = null; joyVec.set(0,0); setKnob(0,0); } };
  joy.addEventListener("pointerup", end); joy.addEventListener("pointercancel", end);
  function move(e){
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width/2), dy = e.clientY - (r.top + r.height/2);
    const len = Math.hypot(dx, dy), max = 40;
    if (len > max){ dx *= max/len; dy *= max/len; }
    joyVec.set(dx/max, dy/max); setKnob(dx, dy);
  }
  $("btnAct").addEventListener("click", () => { if (playing && !dialogOpen) interact(); });
})();

/* ============ 互動與對話 ============ */
function interact(){
  if (nearGate) {
    if (gateReady(state)) return winGame();
    const missing = KEY_NPCS.filter(id => !supportsGate(state, id)).map(id => defOf(id).name).join("、");
    return toast(`城門紋絲不動。還需要說服：${missing}`, 3400);
  }
  if (nearNpc) openDialog(nearNpc);
}

let dialogNpc = null;
let dialogCamSide = 1; // 對話鏡頭站哪一邊：開對話時依當下鏡頭選定，整段不跨線（180 度規則）
function openDialog(npc){
  dialogNpc = npc; dialogOpen = true;
  const dx = npc.mesh.position.x - player.position.x;
  const dz = npc.mesh.position.z - player.position.z;
  const len = Math.hypot(dx, dz) || 1;
  const px = -dz / len, pz = dx / len; // 兩人連線的垂線
  const camSide = (camera.position.x - player.position.x) * px +
                  (camera.position.z - player.position.z) * pz;
  dialogCamSide = camSide >= 0 ? 1 : -1;
  const id = npc.def.id;
  const firstWords = greeting(id);
  if (!doneThisLoop.has(id + ":meet")) {
    applyAction(state, id, "meet"); doneThisLoop.add(id + ":meet"); save();
  }
  onTutorialEvent("talked");
  $("dialog").style.display = "block";
  $("dlgPortrait").src = `assets/portrait-${id}.jpg`;
  $("dlgPortrait").alt = npc.def.name;
  audio.click();
  renderDialog(firstWords);
  refreshHUD();
}
function closeDialog(){
  dialogOpen = false; dialogNpc = null;
  $("dialog").style.display = "none"; refreshHUD();
}
function renderDialog(text, storyMode = null){
  const npc = dialogNpc, id = npc.def.id, m = state.npcs[id];
  $("dlgName").textContent = `${npc.def.name} · ${npc.def.role}`;
  $("dlgMemory").textContent = memoryLine(id);
  $("dlgText").textContent = text;
  const box = $("dlgChoices"); box.innerHTML = "";
  const add = (label, fn, leave=false, icon=null) => {
    const b = document.createElement("button");
    b.className = "choice" + (leave ? " leave" : "");
    b.innerHTML = (icon ? `<img src="assets/icon-${icon}.jpg" alt="">` : "") + label;
    b.onclick = fn; box.appendChild(b);
  };
  const once = (action, label, reply) => {
    if (doneThisLoop.has(id + ":" + action)) return;
    add(label, () => {
      doneThisLoop.add(id + ":" + action);
      const note = applyAction(state, id, action); save(); refreshHUD();
      ({ help: () => audio.gift(), lie: () => audio.lie(), scare: () => audio.scare(),
         promise: () => audio.promise(), chat: () => audio.click() })[action]?.();
      renderDialog(reply + (note ? `\n（${note}）` : ""));
    });
  };
  if (storyMode === "attitude") {
    for (const att of ["comfort", "provoke", "threaten"]) {
      add(THREADS[id][att].label, () => {
        const res = chooseAttitude(state, id, att); save(); refreshHUD();
        ({ comfort: () => audio.gift(), provoke: () => audio.lie(), threaten: () => audio.scare() })[att]();
        renderDialog(res ? res.text : "他已經記得你上次的態度了。");
      }, false, att === "comfort" ? "heart" : null);
    }
    add("先不說這個", () => renderDialog("你把話吞了回去。他看著你，等你開口。"), true);
    return;
  }
  once("chat", "聊聊", {
    roland:"「城門需要我們四個都點頭。我、艾達、巴托、柯爾。少一個都不行。」",
    ada:"「米拉那孩子常來看我。她說的話，我都聽得進去。」",
    barto:"「湯姆那小子消息最靈通，他說的話我多少會信。」",
    cole:"「鐘響之前如果有人提醒我，我就不會那麼慌了……」",
    mira:"「艾達奶奶最疼我了，我跟她說什麼她都信。」",
    tom:"「我什麼都知道！誰對誰好、誰騙了誰，我全會說出去！」",
  }[id]);
  once("help", npc.def.helpLabel, {
    roland:"「……謝了。很少有人願意陪我走這一趟。」",
    ada:"「好孩子。你的手很穩，心也穩。」",
    barto:"「哈哈，力氣不小！這份人情我記在帳本上了。」",
    cole:"「繩子還好……謝謝你陪我看。我一個人總是怕。」",
    mira:"「謝謝你！花兒們也會記得你的。」",
    tom:"「哈哈哈你跑得真快！下次再一起玩！」",
  }[id]);
  if (id === "cole" && !doneThisLoop.has("cole:warn"))
    add("「鐘快響了，先摀住耳朵」", () => {
      doneThisLoop.add("cole:warn"); warnedThisLoop = true;
      const note = applyAction(state, "cole", "warn"); save();
      onTutorialEvent("warned"); refreshHUD();
      renderDialog("「……謝謝。真的謝謝。每次鐘響我都覺得世界要碎了，但你記得提醒我。」" +
        (note ? `\n（${note}）` : ""));
    });
  if (carrying) {
    const itemName = carrying === "apple" ? "蘋果" : "花";
    add(`送出${itemName}`, () => { audio.gift();
      const wasPromised = m.flags.promised;
      const note = applyAction(state, id, "gift");
      carrying = null;
      let reply = {
        roland:"「給我的？……我收下了。守衛不輕易欠人情，但這份我記著。」",
        ada:"「哎呀，給我的？好孩子，奶奶記在心裡了。」",
        barto:"「哦？免費的？……好，這筆帳我記你好處。」",
        cole:"「給、給我？很少有人送我東西……謝謝。」",
        mira:"「哇！謝謝你！我會跟艾達奶奶說你有多好！」",
        tom:"「給我的？！你最好了！我會到處說你的好話！」",
      }[id];
      if (wasPromised) {
        const n2 = applyAction(state, id, "keepPromise");
        reply += "\n你兌現了承諾。" + (n2 ? `（${n2}）` : "");
      }
      save(); onTutorialEvent("gifted"); refreshHUD();
      renderDialog(reply + (note ? `\n（${note}）` : ""));
    }, false, carrying);
  }
  if (!m.flags.promised)
    once("promise", "承諾這一分鐘內帶禮物來", "「真的嗎？那我等你。……可別讓我白等，我會記得的。」");
  if ((m.flags.caughtLie || m.flags.brokePromise || m.flags.scared) && !doneThisLoop.has(id + ":apologize"))
    add("向他道歉", () => {
      doneThisLoop.add(id + ":apologize");
      const note = applyAction(state, id, "apologize"); save(); refreshHUD(); audio.apologize();
      renderDialog("他沉默了很久。\n「……你居然會道歉。好吧，我記下了。記憶不會消失，但我願意再看你一次。」" +
        (note ? `\n（${note}）` : ""));
    }, false, "heart");
  once("lie", npc.def.lieLabel, "他半信半疑地看著你……但點了點頭。\n（謊言會傳出去。下一分鐘，他可能就知道了。）");
  once("scare", "嚇唬他", "他退後了一步，眼神裡多了恐懼。\n（他會記得。別人也會聽說。）");
  // 階段七劇情互動：追問秘密 → 態度三選一（鎖定）；知識解鎖跨 NPC 調解
  if (!knowsSecret(state, id)) {
    add(THREADS[id].probeLabel, () => {
      const res = probe(state, id); save(); refreshHUD();
      if (res.revealed) { audio.promise(); renderDialog(res.text, "attitude"); }
      else { audio.click(); renderDialog(res.text); }
    }, false, "scroll");
  } else if (!threadOutcome(state, id)) {
    add("提起他告訴你的秘密", () => renderDialog("他看著你。「……你還記得我說的。那你打算怎麼對我？」", "attitude"), false, "scroll");
  }
  const cross = crossOption(state, id);
  if (cross) {
    add(cross.label, () => {
      const res = mediate(state, id); save(); refreshHUD(); audio.gift();
      renderDialog(res ? res.text : "這件事已經說過了。");
    }, false, "heart");
  }
  add("離開", closeDialog, true);
}

/* ============ 循環重置 ============ */
function resetLoop(){
  const events = settleLoop(state); save();
  timeLeft = LOOP_SECONDS; carrying = null; warnedThisLoop = false; bellWarned = false;
  doneThisLoop.clear(); firedEvents.clear();
  player.position.copy(PLAYER_START);
  for (const n of npcs) {
    n.mesh.position.set(n.def.home[0], 0, n.def.home[1]);
    n.target.set(n.def.home[0], 0, n.def.home[1]); n.wait = Math.random()*2;
  }
  for (const p of pickups){ p.taken = false; p.mesh.visible = true; }
  audio.resetBell();
  const fade = $("fade"); fade.style.opacity = "0.95";
  setTimeout(() => fade.style.opacity = "0", 120);
  const notes = events.map(e => {
    const name = defOf(e.npc).name;
    return { brokePromise:`${name}記得你失約了`, caughtLie:`${name}知道你說謊了`,
             heardKind:`${name}聽說了你的好`, heardCruel:`${name}聽說了你的可怕` }[e.kind];
  }).filter(Boolean);
  toast(`鐘聲響起——第 ${state.loop} 個一分鐘開始` + (notes.length ? `。${notes.join("；")}` : ""), 4200);
  refreshHUD();
}

function winGame(){
  won = true; playing = false; state.won = true; audio.gateBell();
  gateGlow.intensity = 60;
  // 階段六：結局由整段行為與每位 NPC 的記憶判定（endings.js），
  // 尾聲卡逐人引用他實際記得的具體事；結局收集跨存檔保留。
  const ending = endingFor(state);
  const isNew = recordEnding(state, ending.id);
  save();
  const names = Object.fromEntries(NPC_DEFS.map(d => [d.id, d.name]));
  const epilogue = epilogueFor(state, names).map(e =>
    `<div class="epiCard"><img src="assets/portrait-${e.id}.jpg" alt="${names[e.id]}">` +
    `<div><b>${names[e.id]}</b><span>${defOf(e.id).role}</span><p>${e.text}</p></div></div>`).join("");
  $("endingTitle").textContent = ending.title;
  $("endingSub").textContent = ending.subtitle;
  $("endingText").innerHTML =
    ending.lines.map(l => `${l}<br>`).join("") +
    `你用了 <b>${state.loop}</b> 個一分鐘。` +
    (isNew ? ` <b style="color:#9fe8a9">新結局收集！</b>` : "") +
    ` 結局收集 ${state.endingsSeen.length} / ${ENDING_IDS.length}<br>` +
    `<span style="font-size:13px;color:#c9b896">送禮 ${state.stats.gifts} · 幫忙 ${state.stats.helps} · 守約 ${state.stats.kept} · 失約 ${state.stats.broken} · 說謊 ${state.stats.lies} · 恐嚇 ${state.stats.scares} · 道歉 ${state.stats.apologies}</span>`;
  $("epilogue").innerHTML = epilogue;
  setTimeout(() => $("ending").style.display = "flex", 1400);
}

/* ============ 主迴圈 ============ */
const clock = new THREE.Clock();
const tmpV = new THREE.Vector3();
let elapsed = 0;

function animate(){
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;

  /* 噴泉與塵光 */
  for (let i=0;i<DROP_N;i++){
    dropVel[i].y -= 6.5*dt;
    dropPos[i*3] += dropVel[i].x*dt; dropPos[i*3+1] += dropVel[i].y*dt; dropPos[i*3+2] += dropVel[i].z*dt;
    if (dropPos[i*3+1] < 0.75) resetDrop(i);
  }
  dropGeo.attributes.position.needsUpdate = true;
  orb.position.y = 2.62 + Math.sin(elapsed*2)*0.06; orbGlow.position.y = orb.position.y;
  water.rotation.z = elapsed*0.05;
  cloudGroup.rotation.y = elapsed * 0.004;
  updateSmoke(dt);
  for (const t of torchFlames) {
    const flicker = 1 + Math.sin(elapsed * 11 + t.seed * 7) * 0.14 + Math.sin(elapsed * 23 + t.seed) * 0.08;
    t.flame.scale.set(1 / flicker, flicker, 1 / flicker);
    t.flame.rotation.z = Math.sin(elapsed * 7 + t.seed) * 0.09;
    t.inner.scale.set(1, flicker, 1);
    t.glow.material.opacity = 0.42 + flicker * 0.1;
  }

  /* 鐘面指針跟著倒數走 */
  const frac = 1 - timeLeft/LOOP_SECONDS;
  if (window.__clockHands){
    window.__clockHands[0].rotation.z = -frac*Math.PI*2;
    window.__clockHands[1].rotation.z = -frac*Math.PI*2/12 - 2.1;
  }

  /* 城門光暈：越多人同意越亮 */
  const supportCount = KEY_NPCS.filter(id => supportsGate(state, id)).length;
  if (!won) gateGlow.intensity = supportCount * 4 + Math.sin(elapsed*2.4)*0.8;
  gateMat.emissiveIntensity = 0.05 + supportCount*0.07;
  gateGlowSprite.material.opacity = 0.1 + supportCount * 0.13;
  gateGlowSprite.scale.setScalar(6.5 + supportCount * 1.1 + Math.sin(elapsed*2.4)*0.3);
  if (won){
    gateL.position.x = Math.max(-4.4, gateL.position.x - dt*1.1);
    gateR.position.x = Math.min(4.4, gateR.position.x + dt*1.1);
  }

  /* 拾取物浮動 */
  for (const p of pickups) if (!p.taken){
    p.mesh.position.y = p.home.y + Math.sin(elapsed*2.6 + p.home.x)*0.12;
    p.mesh.rotation.y = elapsed*1.6;
  }

  if (playing && !dialogOpen){
    /* 計時 */
    timeLeft -= dt;
    const elapsedLoop = LOOP_SECONDS - timeLeft;
    for (const ev of LOOP_EVENTS) {
      if (elapsedLoop >= ev.at && !firedEvents.has(ev.id)) {
        firedEvents.add(ev.id);
        if (ev.id === "bellWarn") {
          bellWarned = true; audio.warnBell();
          toast(warnedThisLoop ? "鐘聲將至——柯爾摀住了耳朵" : storyEventText(state, ev.id, ev.text), 3400);
        } else toast(storyEventText(state, ev.id, ev.text), 3400);
      }
    }
    if (timeLeft <= 0) resetLoop();

    /* 玩家移動（相對鏡頭） */
    const input = new THREE.Vector2(
      (keys["d"]||keys["arrowright"]?1:0) - (keys["a"]||keys["arrowleft"]?1:0) + joyVec.x,
      (keys["s"]||keys["arrowdown"]?1:0) - (keys["w"]||keys["arrowup"]?1:0) + joyVec.y);
    const speed = (keys["shift"] ? 8.2 : 5.2);
    let moving = false;
    if (input.lengthSq() > 0.01){
      input.normalize();
      const sin = Math.sin(camYaw), cos = Math.cos(camYaw);
      const mx = input.x*cos + input.y*sin, mz = -input.x*sin + input.y*cos;
      /* 碰撞解算（階段五）：房屋/攤位/道具/樹木/路燈/城牆都擋得住，沿牆滑動 */
      const fromX = player.position.x, fromZ = player.position.z;
      const out = moveWithCollision(fromX, fromZ, mx*speed*dt, mz*speed*dt,
        PLAYER_RADIUS, colliders, { maxR: 20.2, minZ: -20.4 });
      player.position.x = out.x; player.position.z = out.z;
      movedDistance += Math.hypot(out.x - fromX, out.z - fromZ);
      if (movedDistance > 3) onTutorialEvent("moved");
      const targetYaw = Math.atan2(mx, mz);
      let dy = targetYaw - player.rotation.y;
      while (dy > Math.PI) dy -= Math.PI*2;
      while (dy < -Math.PI) dy += Math.PI*2;
      player.rotation.y += dy * Math.min(1, dt*12);
      moving = true;
    }
    animatePerson(player, moving, elapsed, speed, false, dt);

    /* 拾取 */
    if (!carrying) for (const p of pickups){
      if (!p.taken && player.position.distanceTo(p.mesh.position) < 1.5){
        p.taken = true; p.mesh.visible = false; carrying = p.kind;
        audio.pickup(); toast(p.kind === "apple" ? "撿到一顆蘋果——送給誰好呢？" : "摘下一朵花——送給誰好呢？");
        refreshHUD();
      }
    }
  } else {
    animatePerson(player, false, elapsed, 0, false, dt);
  }

  /* NPC 巡邏（對話中站定面向玩家） */
  for (const n of npcs){
    const m = state.npcs[n.def.id];
    /* 表情隨記憶：柯爾慌張時強制恐懼臉，其餘依記憶分層 */
    setExpression(n.mesh, (n.def.id === "cole" && n.panic)
      ? expressionForMemory({ flags: { met: true }, fear: 5 })
      : expressionForMemory(m, KEY_NPCS.includes(n.def.id) && supportsGate(state, n.def.id)));
    if (dialogOpen && dialogNpc === n){
      faceToward(n.mesh, player.position, dt);
      animatePerson(n.mesh, false, elapsed + n.phase, 0, false, dt);
    } else if (playing){
      // 日程驅動：位置由循環秒數決定（對話暫停時間，日程自然凍結）
      const sched = scheduleAt(n.def.id, LOOP_SECONDS - timeLeft);
      n.activity = sched.activity; n.panic = sched.panic && !warnedThisLoop;
      const prevX = n.mesh.position.x, prevZ = n.mesh.position.z;
      n.mesh.position.x = sched.x; n.mesh.position.z = sched.z;
      n.moving = sched.moving;
      if (sched.moving) {
        tmpV.set(sched.x + (sched.x - prevX), 0, sched.z + (sched.z - prevZ));
        if (Math.hypot(sched.x - prevX, sched.z - prevZ) > 0.0005) faceToward(n.mesh, tmpV, dt);
      } else if (n.def.id === "cole" && sched.panic) {
        faceToward(n.mesh, tmpV.set(-16, 0, -19), dt); // 盯著鐘樓
      }
      animatePerson(n.mesh, n.moving, elapsed + n.phase, Math.max(sched.speed, 1.2), n.panic, dt);
      if (n.panic) n.mesh.position.x += Math.sin(elapsed * 34) * 0.035; // 發抖
    } else {
      animatePerson(n.mesh, false, elapsed + n.phase, 0, false, dt);
    }
    /* 名牌投影 */
    tmpV.copy(n.mesh.position); tmpV.y = 2.35; tmpV.project(camera);
    const visible = tmpV.z < 1 && playing;
    n.tag.style.display = visible ? "block" : "none";
    if (visible){
      n.tag.style.left = (tmpV.x*0.5 + 0.5) * innerWidth + "px";
      n.tag.style.top = (-tmpV.y*0.5 + 0.5) * innerHeight + "px";
    }
  }

  /* 接近偵測與提示 */
  nearNpc = null; nearGate = false;
  if (playing && !dialogOpen){
    let best = 2.7;
    for (const n of npcs){
      const d = player.position.distanceTo(n.mesh.position);
      if (d < best){ best = d; nearNpc = n; }
    }
    if (Math.abs(player.position.x) < 3.4 && player.position.z < -18.6) nearGate = true;
  }
  const hint = $("hint");
  if (nearGate){
    hint.style.display = "block";
    hint.textContent = gateReady(state) ? (isTouch ? "點「互動」推開城門！" : "按 E 推開城門！")
                                       : (isTouch ? "點「互動」查看城門" : "按 E 查看城門");
  } else if (nearNpc){
    hint.style.display = "block";
    hint.textContent = isTouch ? `點「互動」與${nearNpc.def.name}說話` : `按 E 與${nearNpc.def.name}說話`;
  } else hint.style.display = "none";

  /* 鏡頭跟隨；對話時推近到玩家肩後看 NPC（over-the-shoulder），
     側邊在開對話時選定不跨線，構圖把 NPC 放在對話框上方。
     做法參考查證：https://www.shardsofstone.com/blog/cutscene-camera-180-degree-rule */
  if (dialogOpen && dialogNpc) {
    faceToward(player, dialogNpc.mesh.position, dt);
    const shot = dialogShot();
    camera.position.lerp(shot.pos, Math.min(1, dt * 3.2));
    camera.lookAt(shot.look);
  } else {
    const camTarget = tmpV.set(
      player.position.x + Math.sin(camYaw)*Math.cos(camPitch)*camDist,
      player.position.y + Math.sin(camPitch)*camDist + 1.2,
      player.position.z + Math.cos(camYaw)*Math.cos(camPitch)*camDist);
    camera.position.lerp(camTarget, Math.min(1, dt*5));
    camera.lookAt(player.position.x, player.position.y + 1.7, player.position.z);
  }

  updateTutorialMarker();
  if (playing) refreshTimerOnly();
  renderer.render(scene, camera);
}
let lastShownSecond = -1;
function refreshTimerOnly(){
  const s = Math.ceil(timeLeft);
  if (s !== lastShownSecond){ lastShownSecond = s; refreshHUD(); }
}
/* 對話鏡頭構圖：玩家肩後、NPC 在對話框上方（看向腰部高度，臉落在上半） */
const _shotPos = new THREE.Vector3(), _shotLook = new THREE.Vector3();
function dialogShot(){
  const npcPos = dialogNpc.mesh.position;
  let dx = npcPos.x - player.position.x, dz = npcPos.z - player.position.z;
  const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len;
  const px = -dz * dialogCamSide, pz = dx * dialogCamSide;
  const portrait = innerHeight > innerWidth;
  const back = Math.max(portrait ? 6.2 : 5.0, len + (portrait ? 4.2 : 3.2));
  const side = portrait ? 2.6 : 1.9;
  _shotPos.set(player.position.x - dx * back + px * side, 2.45,
               player.position.z - dz * back + pz * side);
  _shotLook.set(npcPos.x - px * 0.3, 0.95, npcPos.z - pz * 0.3);
  return { pos: _shotPos, look: _shotLook };
}
function faceToward(mesh, pos, dt){
  const targetYaw = Math.atan2(pos.x - mesh.position.x, pos.z - mesh.position.z);
  let dy = targetYaw - mesh.rotation.y;
  while (dy > Math.PI) dy -= Math.PI*2;
  while (dy < -Math.PI) dy += Math.PI*2;
  mesh.rotation.y += dy * Math.min(1, dt*8);
}
/* ============ 啟動 ============ */
addEventListener("resize", () => {
  camera.aspect = innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
camera.position.set(0, 8, 27);
refreshHUD();
animate();

$("btnStart").onclick = () => {
  audio.ensure(); audio.startAmbient(); audio.bell(261.63, 0.16, 2.6);
  $("title").style.display = "none";
  playing = true; timeLeft = LOOP_SECONDS;
  toast(`第 ${state.loop} 個一分鐘。所有人都記得你。`, 3600);
  refreshHUD();
};
$("btnAgain").onclick = () => { audio.ensure(); audio.startAmbient();
  $("ending").style.display = "none";
  won = false; playing = true; timeLeft = LOOP_SECONDS;
  gateL.position.x = -1.48; gateR.position.x = 1.48; gateGlow.intensity = 0;
  player.position.copy(PLAYER_START);
  refreshHUD();
};
const forget = () => { audio.ensure(); audio.startAmbient();
  state = freshState(); save();
  carrying = null; doneThisLoop.clear(); timeLeft = LOOP_SECONDS; movedDistance = 0;
  player.position.copy(PLAYER_START);
  for (const p of pickups){ p.taken = false; p.mesh.visible = true; }
  $("ending").style.display = "none"; $("title").style.display = "none";
  won = false; playing = true;
  toast("所有人都忘記了你。第 1 個一分鐘重新開始。", 3600);
  refreshHUD();
};
$("btnForget").onclick = forget;
$("btnForget2").onclick = forget;

/* 編年史與音效開關 */
const CHRONICLE_TEXT = {
  gift: e => `你送了禮物給${defOf(e.npc).name}`,
  help: e => `你幫了${defOf(e.npc).name}`,
  warn: () => `你在鐘響前提醒了柯爾`,
  lie: e => `你對${defOf(e.npc).name}說了謊`,
  promise: e => `你向${defOf(e.npc).name}許下承諾`,
  keepPromise: e => `你兌現了對${defOf(e.npc).name}的承諾`,
  brokePromise: e => `${defOf(e.npc).name}記得你失約了`,
  scare: e => `你嚇唬了${defOf(e.npc).name}`,
  apologize: e => `你向${defOf(e.npc).name}道了歉`,
  heardKind: e => `${defOf(e.npc).name}聽${defOf(e.from)?.name || "人"}說了你的好`,
  heardCruel: e => `${defOf(e.npc).name}聽${defOf(e.from)?.name || "人"}說了你的可怕`,
  caughtLie: e => `${defOf(e.npc).name}知道你說謊了`,
  secret: e => `${defOf(e.npc).name}把秘密告訴了你`,
  comfort: e => `你安慰了${defOf(e.npc).name}`,
  provoke: e => `你挑撥了${defOf(e.npc).name}`,
  threatenSecret: e => `你用秘密威脅了${defOf(e.npc).name}`,
  mediate: e => `你把${defOf(e.from)?.name || "某人"}的事告訴了${defOf(e.npc).name}`,
};
function renderChronicle(){
  const box = $("chronicle");
  const items = [...state.chronicle].reverse().slice(0, 24);
  box.innerHTML = `<div class="t">王國記憶編年史</div>` + (items.length
    ? items.map(e => `<div><span class="loopTag">第${e.loop}分鐘</span>${(CHRONICLE_TEXT[e.kind] || (() => e.kind))(e)}</div>`).join("")
    : `<div style="color:#c9b896">還沒有人記得你做過什麼。去做點什麼吧——好事或壞事，他們都會記得。</div>`);
}
$("btnChronicle").onclick = () => {
  const box = $("chronicle");
  const show = box.style.display !== "block";
  if (show) renderChronicle();
  box.style.display = show ? "block" : "none";
  audio.ensure(); audio.click();
};
const syncSoundBtn = () => $("btnSound").classList.toggle("off", audio.muted);
$("btnSound").onclick = () => { audio.ensure(); audio.setMuted(!audio.muted); syncSoundBtn(); if (!audio.muted) audio.click(); };
syncSoundBtn();

/* 除錯掛鉤（QA 用，不影響遊玩） */
window.__OMK = { get state(){ return state; }, player, npcs, THREE, renderer, scene, camera,
  colliders, moveWithCollision, PLAYER_RADIUS,
  start(){ $("btnStart").click(); },
  teleport(x, z){ player.position.set(x, 0, z); },
  setTime(s){ timeLeft = s; },
  interact, get carrying(){ return carrying; } };

/* QA 參數：?qa=start 直接開始；?qa=dialog:<npcId> 傳送到 NPC 前開對話 */
const qa = new URLSearchParams(location.search).get("qa");
if (qa === "start") { $("btnStart").click(); }
if (qa && qa.startsWith("dialog:")) {
  $("btnStart").click();
  const n = npcs.find(x => x.def.id === qa.slice(7));
  if (n) { player.position.set(n.mesh.position.x, 0, n.mesh.position.z + 2); openDialog(n);
           camera.position.copy(dialogShot().pos); } // QA 直接跳到最終構圖（真實遊玩是平滑推近）
}
if (qa && qa.startsWith("story:")) {
  $ ("btnStart").click();
  const n = npcs.find(x => x.def.id === qa.slice(6));
  if (n) { state.npcs[n.def.id].trust = 2; player.position.set(n.mesh.position.x, 0, n.mesh.position.z + 2);
           openDialog(n); camera.position.copy(dialogShot().pos); }
}
if (qa && qa.startsWith("story2:")) {
  $ ("btnStart").click();
  const n = npcs.find(x => x.def.id === qa.slice(7));
  if (n) { state.npcs[n.def.id].trust = 2; player.position.set(n.mesh.position.x, 0, n.mesh.position.z + 2);
           openDialog(n); const res = probe(state, n.def.id); renderDialog(res.text, "attitude");
           camera.position.copy(dialogShot().pos); }
}
if (qa === "gate") { $("btnStart").click(); player.position.set(0, 0, -18); }
if (qa === "chronicle") { $("btnStart").click(); $("btnChronicle").click(); }
if (qa && qa.startsWith("time:")) { $("btnStart").click(); timeLeft = LOOP_SECONDS - Number(qa.slice(5)); }

if (qa === "cast") {
  $("btnStart").click(); playing = false;
  player.position.set(0, 0, 4); player.rotation.y = 0;
  npcs.forEach((n, i) => {
    const x = [-6.3, -4.2, -2.1, 2.1, 4.2, 6.3][i];
    n.mesh.position.set(x, 0, 4); n.mesh.rotation.y = 0;
  });
  camPitch = 0.14; camDist = 14.5;
}
if (qa === "faces") {
  // 表情定裝照：六人各一種記憶狀態（憤怒/信任/溫暖/恐懼/好奇/受傷）
  $("btnStart").click(); playing = false;
  Object.assign(state.npcs.roland.flags, { met: true, caughtLie: true });
  state.npcs.ada.trust = 4; state.npcs.ada.flags.met = true;
  state.npcs.barto.trust = 2; state.npcs.barto.flags.met = true;
  state.npcs.cole.fear = 3; state.npcs.cole.flags.met = true;
  Object.assign(state.npcs.tom.flags, { met: true, brokePromise: true });
  player.position.set(0, 0, 4); player.rotation.y = 0;
  npcs.forEach((n, i) => {
    const x = [-4.05, -2.7, -1.35, 1.35, 2.7, 4.05][i];
    n.mesh.position.set(x, 0, 4); n.mesh.rotation.y = 0;
  });
  camPitch = 0.06; camDist = 6.2;
}
if (qa === "tutorial") {
  // 引導截圖：強制重置引導進度（不動記憶），停在「說話」步看光標
  state.tutorial = { done: { move: true }, skipped: false, celebrated: false };
  $("btnStart").click();
  player.position.set(0, 0, 9);
  camYaw = 0.4; camPitch = 0.38;
  refreshHUD();
}
if (qa === "collide") {
  // 碰撞驗證：把玩家塞進巴托攤後木桶中心，解算後應被推出桶外；
  // 再朝房屋直衝，確認停在牆面外。結果寫進 title 供無頭檢查。
  $("btnStart").click();
  const out1 = moveWithCollision(15.2, -7.6, 0, 0, PLAYER_RADIUS, colliders, { maxR: 20.2, minZ: -20.4 });
  const barrelDist = Math.hypot(out1.x - 15.2, out1.z + 7.6);
  // 沿巴托攤位（12.5,-5.5, ry=-0.9）的本地 -z 法線正面直衝攤面，
  // 每步檢查是否穿透任何碰撞體；停下時離攤心應為 hd+半徑=1.25。
  const ry = -0.9, nx = -Math.sin(ry), nz = -Math.cos(ry); // 本地 (0,-1) 的世界方向
  let px = 12.5 - nx * 4, pz = -5.5 - nz * 4, penetrated = 0;
  for (let i = 0; i < 60; i++) {
    const o = moveWithCollision(px, pz, nx * 0.14, nz * 0.14, PLAYER_RADIUS, colliders, { maxR: 20.2, minZ: -20.4 });
    px = o.x; pz = o.z;
    if (colliders.some(c => penetration(px, pz, PLAYER_RADIUS, c))) penetrated++;
  }
  const stallDist = Math.hypot(px - 12.5, pz + 5.5);
  player.position.set(px, 0, pz);
  camYaw = 0.5; camPitch = 0.42;
  document.title = `COLLIDE barrelDist=${barrelDist.toFixed(2)} stallDist=${stallDist.toFixed(2)} penetrated=${penetrated} colliders=${colliders.length}`;
}
if (qa && qa.startsWith("ending:")) {
  // 結局截圖：灌入能觸發指定結局的合成記憶，直接開結局畫面（不寫存檔結局收集以外的狀態）
  $("btnStart").click();
  const kind = qa.slice(7);
  const set = (id, trust, flags = {}) => { state.npcs[id].trust = trust; Object.assign(state.npcs[id].flags, { met: true }, flags); };
  if (kind === "beloved") { KEY_NPCS.forEach(id => set(id, 5, { gotGift: true })); set("mira", 3, { gotGift: true }); set("tom", 3, { helped: true }); state.stats.gifts = 5; state.loop = 6; }
  else if (kind === "fear") { KEY_NPCS.forEach(id => { set(id, 3, { scared: true }); state.npcs[id].fear = 3; }); set("mira", 0, {}); state.npcs.mira.fear = 2; set("tom", 1, { scared: true }); state.npcs.tom.fear = 3; state.stats.scares = 4; state.loop = 5; }
  else if (kind === "redemption") { set("roland", 3, { caughtLie: true, apologized: true }); set("ada", 4, { gotGift: true }); set("barto", 3, { brokePromise: true, apologized: true }); set("cole", 4, { warned: true }); set("mira", 2, { gotGift: true }); set("tom", 2, { helped: true }); state.stats.apologies = 2; state.stats.lies = 1; state.stats.broken = 1; state.loop = 7; }
  else { KEY_NPCS.forEach(id => set(id, 3, {})); set("mira", 1, {}); set("tom", 1, {}); state.loop = 5; }
  winGame();
  $("ending").style.display = "flex"; // QA 不等 1.4 秒延遲
  document.title = `ENDING ${kind} -> ${endingFor(state).id}`;
}
if (qa === "perf") {
  $("btnStart").click();
  renderer.render(scene, camera);
  const info = renderer.info.render;
  let meshes = 0; scene.traverse(o => { if (o.isMesh || o.isSprite || o.isPoints) meshes++; });
  document.title = `PERF calls=${info.calls} triangles=${info.triangles} meshes=${meshes} ` +
    `geometries=${renderer.info.memory.geometries} textures=${renderer.info.memory.textures} ` +
    `programs=${renderer.info.programs.length}`;
}
