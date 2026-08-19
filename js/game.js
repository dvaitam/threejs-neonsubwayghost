import * as THREE from 'three';

/* ============================================================
   Neon Subway Ghost — 3D arena combat
   Conductor Orion + cooperative AI pet Spark
   Visuals match the design mockup: neon subway terminal,
   stacked-hat conductor, angular void wraith, cyan HUD.
   ============================================================ */

const TAU = Math.PI * 2;
const ARENA = 28;
const MAX_INTEGRITY = 2000;
const MAX_MANA = 800;
const MAX_SPIRIT = 680;
const WAVE_MAX = 10;

const COL = {
  cyan: 0x00e8f4,
  cyanHot: 0x5cf6ff,
  magenta: 0xff2ec8,
  magentaDeep: 0xcc05be,
  pink: 0xff3d9b,
  gold: 0xf5d020,
  goldHot: 0xffe14a,
  black: 0x0a0814,
  coat: 0x07061a,
  purple: 0x4e1874,
  purpleWall: 0x791967,
  navy: 0x0a081c,
  yellowPlane: 0xe8d030,
  magentaWall: 0xcd05bf,
  pillar: 0xd8d4f0,
};

const keys = Object.create(null);
const mouse = { x: 0, y: 0, lmb: false, rmb: false, nx: 0, ny: 0 };

let renderer, scene, camera, clock;
let player, pet, staffPivot, lanternMesh, playerLight, petLight;
let floorTex, glowCyan, glowMag, glowGold, glowWhite, discTex, ringTex;
let spritePlayer, spritePet, spriteWraith, spriteSpecter;
let audioCtx = null;
let radarCtx;
let fpsAvg = 60;

const projectiles = [];
const enemies = [];
const fx = [];
const floaters = [];
const particles = [];
const groundMarks = [];

const aim = new THREE.Vector3();
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const state = {
  mode: 'menu', // menu | play | results
  t: 0,
  wave: 1,
  score: 0,
  combo: 0,
  comboT: 0,
  bestCombo: 0,
  integrity: MAX_INTEGRITY,
  mana: MAX_MANA,
  spirit: MAX_SPIRIT,
  lv: 24,
  stance: 'assist', // assist | aggressive | defend
  petOrder: null, // strike | vortex | shield | recall
  petOrderT: 0,
  petTarget: null,
  invuln: 0,
  phasing: 0,
  dashT: 0,
  dashCd: 0,
  lanternCd: 0,
  burstCd: 0,
  trainCharge: 0,
  trainCd: 0,
  shieldT: 0,
  synergyT: 0,
  beamPct: 0,
  objDone: 0,
  objNeed: 5,
  spectersKilled: 0,
  wraithsKilled: 0,
  toastT: 0,
  waveBannerT: 0,
  spawning: false,
  waveDelay: 0,
  over: false,
  victory: false,
};

const cd = {
  strike: 0, vortex: 0, shield: 0, recall: 0,
};

const ARENA_NAMES = [
  'TERMINAL ABYSS', 'RIFT PLATFORM', 'VOID CONCOURSE',
  'GHOST SWITCH', 'NEON CATACOMB', 'SIGNAL GRAVE',
  'AETHER DOCK', 'GLITCH YARD', 'LAST STOP', 'END OF LINE',
];

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function rand(a, b) { return a + Math.random() * (b - a); }
function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
function $(id) { return document.getElementById(id); }
function fmt(n) { return Math.floor(n).toLocaleString('en-US'); }
function pad2(n) { return String(n).padStart(2, '0'); }

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.42,
    metalness: opts.metalness ?? 0.18,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.ei ?? 0,
    transparent: opts.opacity != null && opts.opacity < 1,
    opacity: opts.opacity ?? 1,
    flatShading: opts.flat !== false,
    side: opts.side ?? THREE.FrontSide,
  });
}
function matEm(color, ei = 0.85) {
  return new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: ei,
    roughness: 0.32, metalness: 0.22, flatShading: true,
  });
}

function sfx(freq, dur, type = 'square', vol = 0.05, slide = 0) {
  if (!audioCtx) return;
  const o = audioCtx.createOscillator();
  const g = audioCtx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.value = vol;
  o.connect(g); g.connect(audioCtx.destination);
  o.start();
  if (slide) o.frequency.linearRampToValueAtTime(freq + slide, audioCtx.currentTime + dur);
  g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
  o.stop(audioCtx.currentTime + dur + 0.03);
}
function ensureAudio() {
  if (audioCtx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) audioCtx = new AC();
}

function loadTex(url) {
  return new Promise((resolve) => {
    const l = new THREE.TextureLoader();
    l.load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      resolve(t);
    }, undefined, () => resolve(null));
  });
}

function spriteMat(tex, opts = {}) {
  if (!tex) return null;
  const m = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    blending: opts.add ? THREE.AdditiveBlending : THREE.NormalBlending,
    color: opts.color ?? 0xffffff,
    opacity: opts.opacity ?? 1,
  });
  return m;
}

function makeGlowSprite(tex, scale, add = true) {
  if (!tex) return null;
  const s = new THREE.Sprite(spriteMat(tex, { add }));
  s.scale.set(scale, scale, 1);
  return s;
}

function attachCharSprite(group, tex, height, y) {
  if (!tex) return null;
  const sp = new THREE.Sprite(spriteMat(tex));
  const img = tex.image;
  const aspect = img && img.height && img.width ? img.width / img.height : 1;
  sp.scale.set(height * aspect, height, 1);
  sp.position.y = y;
  sp.center.set(0.5, 0.0);
  group.add(sp);
  return sp;
}

/* ---------------- arena ---------------- */
function buildArena() {
  const root = new THREE.Group();
  root.name = 'arena';

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x14102a,
    roughness: 0.72,
    metalness: 0.08,
    map: floorTex || null,
  });
  if (floorTex) {
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(18, 18);
  }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA * 2.4, ARENA * 2.4), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // cyan/magenta neon grid lines
  const grid = new THREE.GridHelper(ARENA * 2.2, 22, 0x1a4a66, 0x12203a);
  grid.position.y = 0.02;
  grid.material.transparent = true;
  grid.material.opacity = 0.45;
  root.add(grid);

  // yellow thru-rail stripe
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.06, ARENA * 2.1),
    matEm(0xc8b028, 0.55),
  );
  rail.position.set(4.5, 0.04, 0);
  root.add(rail);
  const rail2 = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.08, ARENA * 2.1),
    matEm(0xffe14a, 0.9),
  );
  rail2.position.set(3.1, 0.06, 0);
  root.add(rail2);

  // magenta subway wall (right)
  const magWall = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 10, 22),
    mat(0xcd05bf, { emissive: 0x7a0470, ei: 0.55, roughness: 0.35 }),
  );
  magWall.position.set(18.5, 5, -2);
  root.add(magWall);

  const pinkSlab = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 7, 14),
    mat(0xff4ad0, { emissive: 0xff2ec8, ei: 0.4 }),
  );
  pinkSlab.position.set(17.6, 4.2, 4);
  pinkSlab.rotation.y = 0.12;
  root.add(pinkSlab);

  // yellow advertising plane
  const yel = new THREE.Mesh(
    new THREE.BoxGeometry(0.35, 5.5, 9),
    matEm(0xe8d030, 0.45),
  );
  yel.position.set(16.4, 3.4, -1);
  yel.rotation.y = -0.18;
  root.add(yel);

  // left purple walls
  const pur = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 12, 18),
    mat(0x6a1460, { emissive: 0x3a0a40, ei: 0.3 }),
  );
  pur.position.set(-18.2, 6, -4);
  root.add(pur);

  const pur2 = new THREE.Mesh(
    new THREE.BoxGeometry(8, 14, 1.2),
    mat(0x4a1878, { emissive: 0x2a0a50, ei: 0.25 }),
  );
  pur2.position.set(-12, 7, -18);
  root.add(pur2);

  // tall white/lavender pillars
  for (const p of [[-9.5, -6], [-11, 8], [10, -14], [-6, 14]]) {
    const pillar = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 16, 1.5),
      mat(0xc8c4e8, { emissive: 0x8878c0, ei: 0.18, roughness: 0.28 }),
    );
    pillar.position.set(p[0], 8, p[1]);
    root.add(pillar);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.3, 1.8), matEm(0x7ef0ff, 0.4));
    cap.position.set(p[0], 16.2, p[1]);
    root.add(cap);
  }

  // scattered white floor tiles
  for (let i = 0; i < 18; i++) {
    const t = new THREE.Mesh(
      new THREE.BoxGeometry(rand(0.8, 1.6), 0.05, rand(0.4, 1.1)),
      mat(0xd8e8f0, { emissive: 0x88a0b8, ei: 0.15, roughness: 0.5 }),
    );
    t.position.set(rand(-16, 16), 0.04, rand(-16, 16));
    t.rotation.y = rand(0, TAU);
    root.add(t);
  }

  // magenta / cyan platform blocks
  const blockA = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 3.2), matEm(0xff2ec8, 0.35));
  blockA.position.set(8, 0.2, -10);
  root.add(blockA);
  const blockB = new THREE.Mesh(new THREE.BoxGeometry(4, 0.35, 4), matEm(0x00d0e0, 0.3));
  blockB.position.set(-8, 0.18, -8);
  root.add(blockB);

  // pink telegraph rings like the mockup floor decals
  for (const [x, z, s] of [[5.5, 1.2, 1.4], [7.2, -0.4, 1.1], [4.0, -2.2, 0.9], [9.0, 3.0, 1.6]]) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(s * 0.72, s, 40),
      new THREE.MeshBasicMaterial({
        color: 0xff3db8, transparent: true, opacity: 0.55,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.05, z);
    root.add(ring);
  }

  // low boundary walls (playable fence)
  const wallM = mat(0x1a1038, { emissive: 0x3a1460, ei: 0.2, roughness: 0.5 });
  const hw = ARENA + 1.2;
  for (const [x, z, w, d] of [
    [0, -hw, ARENA * 2.2, 0.6],
    [0, hw, ARENA * 2.2, 0.6],
    [-hw, 0, 0.6, ARENA * 2.2],
    [hw, 0, 0.6, ARENA * 2.2],
  ]) {
    const wmesh = new THREE.Mesh(new THREE.BoxGeometry(w, 1.4, d), wallM);
    wmesh.position.set(x, 0.7, z);
    root.add(wmesh);
    const neon = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(w, 0.12), 0.08, Math.max(d, 0.12)),
      matEm(iNeon(x), 0.8),
    );
    neon.position.set(x, 1.42, z);
    root.add(neon);
  }

  function iNeon(x) { return x < 0 ? 0xff2ec8 : 0x00e8f4; }

  // floating star motes
  const starGeo = new THREE.BufferGeometry();
  const N = 280;
  const pos = new Float32Array(N * 3);
  const cols = new Float32Array(N * 3);
  const pal = [
    [0.0, 0.92, 0.98],
    [1.0, 0.18, 0.78],
    [0.96, 0.82, 0.12],
    [1.0, 0.45, 0.85],
  ];
  for (let i = 0; i < N; i++) {
    pos[i * 3] = rand(-22, 22);
    pos[i * 3 + 1] = rand(0.4, 14);
    pos[i * 3 + 2] = rand(-22, 22);
    const c = pal[i % pal.length];
    cols[i * 3] = c[0]; cols[i * 3 + 1] = c[1]; cols[i * 3 + 2] = c[2];
  }
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const starMat = new THREE.PointsMaterial({
    size: 0.12, vertexColors: true, transparent: true, opacity: 0.9,
    depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.name = 'stars';
  root.add(stars);

  scene.add(root);
  return root;
}

/* ---------------- characters ---------------- */
function makeConductor() {
  const g = new THREE.Group();
  g.name = 'orion';

  const black = mat(COL.coat, { roughness: 0.32, metalness: 0.45, emissive: 0x050510, ei: 0.15 });
  const gold = matEm(COL.gold, 0.75);
  const glass = new THREE.MeshStandardMaterial({
    color: 0xa8fff8,
    emissive: 0x3ad4e8,
    emissiveIntensity: 0.85,
    roughness: 0.12,
    metalness: 0.15,
    transparent: true,
    opacity: 0.82,
    flatShading: false,
  });

  // coat
  const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.48, 1.08, 8), black);
  coat.position.y = 0.56;
  g.add(coat);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.50, 0.50, 0.09, 8), gold);
  stripe.position.y = 0.78;
  g.add(stripe);

  // horizontal collar / arm cylinder
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.82, 8), black);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(-0.05, 1.18, 0.02);
  g.add(arm);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.11, 8), gold);
  cap.rotation.z = Math.PI / 2;
  cap.position.set(0.40, 1.18, 0.02);
  g.add(cap);

  // ghost core
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), glass);
  head.position.y = 1.58;
  g.add(head);
  const inner = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), matEm(0x7ef8ff, 1.4));
  inner.position.y = 1.58;
  g.add(inner);

  // top hat
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.07, 20), black);
  brim.position.y = 1.94;
  g.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.32, 0.40, 16), black);
  crown.position.y = 2.16;
  g.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.07, 16), gold);
  band.position.y = 1.99;
  g.add(band);

  // yellow accent cubes
  for (const [x, y, z, s] of [[0.55, 1.72, 0.15, 0.14], [-0.42, 1.35, 0.22, 0.11]]) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), gold);
    c.position.set(x, y, z);
    g.add(c);
  }

  // staff pivot
  staffPivot = new THREE.Group();
  staffPivot.position.set(0.12, 1.15, 0.15);
  g.add(staffPivot);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.55, 6), black);
  pole.position.z = 1.15;
  pole.rotation.x = Math.PI / 2;
  staffPivot.add(pole);
  lanternMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.20, 0.16), gold);
  lanternMesh.position.z = 2.35;
  staffPivot.add(lanternMesh);
  const lg = makeGlowSprite(glowGold, 0.7);
  if (lg) { lg.position.z = 2.35; staffPivot.add(lg); }

  // ground disc
  if (discTex) {
    const disc = new THREE.Sprite(spriteMat(discTex, { add: true, opacity: 0.85 }));
    disc.scale.set(3.4, 3.4, 1);
    disc.rotation.x = -Math.PI / 2;
    // sprites don't rotate that way well — use a plane
  }
  const discGeo = new THREE.CircleGeometry(1.7, 32);
  const discMat = new THREE.MeshBasicMaterial({
    map: discTex || null,
    color: discTex ? 0xffffff : 0x7ef0ff,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.03;
  g.add(disc);

  if (spritePlayer) {
    // Generated conductor sprite is the in-world character art.
    g.children.forEach((ch) => {
      if (ch !== staffPivot && ch !== disc && ch.isMesh) ch.visible = false;
    });
    const sp = attachCharSprite(g, spritePlayer, 2.35, 0.02);
    g.userData.sprite = sp;
    staffPivot.visible = false;
  }

  const hg = makeGlowSprite(glowCyan, 2.2);
  if (hg) { hg.position.y = 1.55; g.add(hg); }

  g.userData.head = head;
  return g;
}

function makeSpark() {
  const g = new THREE.Group();
  g.name = 'spark';
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 16, 12),
    new THREE.MeshStandardMaterial({
      color: 0xb8ffff, emissive: 0x3ae8f0, emissiveIntensity: 1.1,
      roughness: 0.18, metalness: 0.1, transparent: true, opacity: 0.9,
    }),
  );
  g.add(core);
  // cat ears
  const earM = matEm(0x5cf6ff, 1.0);
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.18, 4), earM);
  earL.position.set(-0.10, 0.26, 0); earL.rotation.z = 0.25; g.add(earL);
  const earR = earL.clone(); earR.position.x = 0.10; earR.rotation.z = -0.25; g.add(earR);

  const cage = new THREE.LineSegments(
    new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(0.38, 0)),
    new THREE.LineBasicMaterial({ color: 0x7ef8ff, transparent: true, opacity: 0.7 }),
  );
  g.add(cage);
  g.userData.cage = cage;

  const orbs = [];
  const oc = [0xff2ec8, 0x00e8f4, 0xf5d020];
  for (let i = 0; i < 3; i++) {
    const o = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), matEm(oc[i], 1.2));
    g.add(o);
    orbs.push(o);
  }
  g.userData.orbs = orbs;
  const gl = makeGlowSprite(glowCyan, 1.3);
  if (gl) g.add(gl);
  if (spritePet) {
    g.children.forEach((ch) => { if (ch.isMesh || ch.isLineSegments) ch.visible = false; });
    attachCharSprite(g, spritePet, 0.95, -0.28);
  }
  return g;
}

function makeWraith() {
  const g = new THREE.Group();
  g.name = 'wraith';
  const geo = new THREE.IcosahedronGeometry(1.15, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    tmp.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    tmp.multiplyScalar(rand(0.72, 1.28));
    pos.setXYZ(i, tmp.x, tmp.y, tmp.z);
  }
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, mat(0x05040c, { roughness: 0.28, metalness: 0.55, emissive: 0x1a0518, ei: 0.35 }));
  g.add(body);
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geo),
    new THREE.LineBasicMaterial({ color: 0xff2ec8, transparent: true, opacity: 0.85 }),
  );
  g.add(edges);
  const cage = new THREE.LineSegments(
    new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(1.35, 0)),
    new THREE.LineBasicMaterial({ color: 0x7ef8ff, transparent: true, opacity: 0.35 }),
  );
  g.add(cage);

  // magenta shards
  for (let i = 0; i < 5; i++) {
    const sh = new THREE.Mesh(
      new THREE.ConeGeometry(0.22, 0.85, 3),
      mat(0xff2ec8, { emissive: 0xff2ec8, ei: 0.7, side: THREE.DoubleSide }),
    );
    sh.position.set(rand(-0.9, 0.9), rand(-0.3, 0.7), rand(-0.9, 0.9));
    sh.lookAt(0, 0, 0);
    g.add(sh);
  }
  const horn = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.4, 6), mat(0x0a0814, { metalness: 0.5 }));
  horn.rotation.x = Math.PI / 2;
  horn.position.set(0.4, 0.1, 1.1);
  g.add(horn);

  const dots = [0x5cf6ff, 0x4080ff, 0xffaa40];
  for (let i = 0; i < 3; i++) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), matEm(dots[i], 1.5));
    d.position.set(rand(-0.5, 0.5), rand(-0.2, 0.5), 0.7);
    g.add(d);
  }
  const gl = makeGlowSprite(glowMag, 3.2);
  if (gl) g.add(gl);
  g.userData.body = body;
  g.userData.cage = cage;
  if (spriteWraith) {
    g.children.forEach((ch) => {
      if (ch.isMesh || ch.isLineSegments) ch.visible = false;
    });
    attachCharSprite(g, spriteWraith, 2.6, -1.15);
  }
  return g;
}

function makeSpecter() {
  const g = new THREE.Group();
  g.name = 'specter';
  const geo = new THREE.TetrahedronGeometry(0.48, 0);
  const body = new THREE.Mesh(geo, mat(0x0a0818, { metalness: 0.4, emissive: 0x220830, ei: 0.4 }));
  g.add(body);
  const shard = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.7, 0.55),
    mat(0x00e8f4, { emissive: 0x00e8f4, ei: 0.55, opacity: 0.55, side: THREE.DoubleSide }),
  );
  shard.rotation.z = 0.4;
  g.add(shard);
  const shard2 = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.08, 0.7),
    mat(0xff2ec8, { emissive: 0xff2ec8, ei: 0.55, opacity: 0.5, side: THREE.DoubleSide }),
  );
  g.add(shard2);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), matEm(0x7ef8ff, 1.6));
  eye.position.set(0.12, 0.08, 0.28);
  g.add(eye);
  const gl = makeGlowSprite(glowMag, 1.2);
  if (gl) g.add(gl);
  g.userData.body = body;
  if (spriteSpecter) {
    g.children.forEach((ch) => { if (ch.isMesh) ch.visible = false; });
    attachCharSprite(g, spriteSpecter, 1.35, -0.45);
  }
  return g;
}

/* ---------------- FX helpers ---------------- */
function spawnFloater(world, text, cls, life = 0.9) {
  const el = document.createElement('div');
  el.className = 'floater ' + cls;
  el.textContent = text;
  if (cls.includes('pet-tag')) {
    el.innerHTML = text;
  }
  $('float-layer').appendChild(el);
  floaters.push({ el, world: world.clone(), t: 0, life, vy: cls.includes('dmg') ? 1.1 : 0, cls });
}

function spawnRing(pos, color = 0xff2ec8, scale = 1.6) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(scale * 0.72, scale, 32),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.85, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.copy(pos);
  mesh.position.y = 0.06;
  scene.add(mesh);
  groundMarks.push({ mesh, t: 0, life: 0.7, grow: 1.8 });
}

function spawnBurst(pos, color, n = 10, speed = 4) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), matEm(color, 1.2));
    m.position.copy(pos);
    scene.add(m);
    fx.push({
      mesh: m, t: 0, life: rand(0.25, 0.55),
      v: new THREE.Vector3(rand(-1, 1), rand(0.4, 1.6), rand(-1, 1)).normalize().multiplyScalar(speed),
    });
  }
}

function addProjectile(opts) {
  const mesh = opts.mesh;
  scene.add(mesh);
  projectiles.push({
    mesh,
    v: opts.v,
    life: opts.life ?? 1.4,
    t: 0,
    dmg: opts.dmg,
    from: opts.from, // 'player' | 'pet' | 'enemy'
    radius: opts.radius ?? 0.25,
    crit: !!opts.crit,
    kind: opts.kind || 'bolt',
    pierce: opts.pierce || 0,
  });
}

function fireLantern() {
  if (state.lanternCd > 0 || state.mana < 4) return;
  state.lanternCd = 0.09;
  state.mana -= 4;
  const origin = lanternMesh && staffPivot.visible
    ? lanternMesh.getWorldPosition(tmp).clone()
    : player.position.clone().setY(1.55);
  const dir = aim.clone().sub(player.position); dir.y = 0;
  if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
  dir.normalize();
  const col = state.synergyT > 0 ? 0xffe14a : 0x7ef8ff;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), matEm(col, 1.4));
  ball.position.copy(origin);
  const gl = makeGlowSprite(glowCyan, 0.7);
  if (gl) ball.add(gl);
  const crit = Math.random() < (0.18 + (state.synergyT > 0 ? 0.45 : 0) + state.combo * 0.004);
  addProjectile({
    mesh: ball,
    v: dir.multiplyScalar(28),
    dmg: (crit ? 3.2 : 1) * (42 + state.beamPct * 0.4 + state.combo * 0.6),
    from: 'player',
    crit,
    kind: 'lantern',
    life: 1.1,
  });
  sfx(crit ? 880 : 620, 0.06, 'square', 0.04, 200);
}

function fireBurst() {
  if (state.burstCd > 0 || state.mana < 48) return;
  state.burstCd = 1.15;
  state.mana -= 48;
  const origin = player.position.clone(); origin.y = 1.2;
  const base = aim.clone().sub(player.position); base.y = 0; base.normalize();
  for (let i = -3; i <= 3; i++) {
    const dir = base.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.18);
    const ticket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.32), matEm(0x00e8f4, 1.0));
    ticket.position.copy(origin);
    ticket.lookAt(origin.clone().add(dir));
    addProjectile({
      mesh: ticket, v: dir.multiplyScalar(18), dmg: 55 + state.combo,
      from: 'player', kind: 'ticket', life: 0.7, radius: 0.35,
    });
  }
  spawnRing(player.position, 0x00e8f4, 1.4);
  sfx(420, 0.12, 'sawtooth', 0.05, 180);
}

function doDash() {
  if (state.dashCd > 0) return;
  state.dashCd = 0.85;
  state.dashT = 0.18;
  state.invuln = Math.max(state.invuln, 0.18);
  const dir = moveDir();
  player.userData.dashV = dir.clone().multiplyScalar(28);
  spawnBurst(player.position.clone().setY(1), 0x7ef8ff, 8, 6);
  sfx(240, 0.1, 'triangle', 0.05, 400);
}

function doPhase() {
  if (state.mana < 8) return;
  state.mana -= 22 * Math.min(clock.getDelta ? 0.016 : 0.016, 0.05) * 60 * 0.016;
  state.phasing = 0.12;
  state.invuln = Math.max(state.invuln, 0.12);
}

function fireTrain() {
  if (state.trainCd > 0) return;
  const charge = clamp(state.trainCharge, 0.35, 1);
  state.trainCd = 8;
  state.trainCharge = 0;
  state.mana = Math.max(0, state.mana - 120);
  const dir = aim.clone().sub(player.position); dir.y = 0; dir.normalize();
  const train = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 3.4), matEm(0xffe14a, 0.7));
  train.add(body);
  const glow = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.2, 3.6), matEm(0x00e8f4, 1.1));
  glow.position.y = -0.4;
  train.add(glow);
  train.position.copy(player.position); train.position.y = 1.1;
  train.lookAt(train.position.clone().add(dir));
  addProjectile({
    mesh: train, v: dir.multiplyScalar(22),
    dmg: 220 * charge, from: 'player', kind: 'train', life: 1.6,
    radius: 1.3, pierce: 99, crit: true,
  });
  spawnRing(player.position, 0xffe14a, 2.4);
  sfx(90, 0.4, 'sawtooth', 0.08, 220);
  toast('GHOST TRAIN');
}

function petStrike(target) {
  if (!target || cd.strike > 0) return;
  cd.strike = 4.5;
  state.petOrder = 'strike';
  state.petOrderT = 1.1;
  state.petTarget = target;
  sfx(980, 0.1, 'square', 0.05, -200);
}

function petVortex() {
  if (cd.vortex > 0) return;
  cd.vortex = 7;
  state.petOrder = 'vortex';
  state.petOrderT = 1.6;
  spawnRing(pet.position, 0x00e8f4, 2.2);
  sfx(300, 0.2, 'sine', 0.05, -80);
}

function petShield() {
  if (cd.shield > 0) return;
  cd.shield = 8;
  state.petOrder = 'shield';
  state.petOrderT = 0.6;
  state.shieldT = 3.2;
  sfx(520, 0.15, 'triangle', 0.05, 200);
}

function petRecall() {
  if (cd.recall > 0) return;
  cd.recall = 5;
  state.petOrder = 'recall';
  state.petOrderT = 0.4;
  pet.position.copy(player.position);
  pet.position.y = 1.4;
  pet.position.x += 0.9;
  spawnBurst(pet.position, 0x7ef8ff, 12, 5);
  sfx(700, 0.1, 'sine', 0.05, 300);
}

function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  state.toastT = 1.4;
}

function waveBanner(msg) {
  const el = $('wave-banner');
  el.textContent = msg;
  el.classList.remove('hidden');
  state.waveBannerT = 2.2;
}

function moveDir() {
  let x = 0, z = 0;
  if (keys.KeyW || keys.ArrowUp) z -= 1;
  if (keys.KeyS || keys.ArrowDown) z += 1;
  if (keys.KeyA || keys.ArrowLeft) x -= 1;
  if (keys.KeyD || keys.ArrowRight) x += 1;
  // camera-relative: camera looks from +z-ish behind
  const camFwd = new THREE.Vector3();
  camera.getWorldDirection(camFwd); camFwd.y = 0; camFwd.normalize();
  const camRight = new THREE.Vector3().crossVectors(camFwd, new THREE.Vector3(0, 1, 0)).normalize();
  // WASD in world with camera yaw
  const v = new THREE.Vector3();
  v.addScaledVector(camRight, x);
  v.addScaledVector(camFwd, -z); // W is up on screen = forward into scene
  // remap: W should move toward aim-ish / into the screen
  // Our camera is behind player looking at them from +offset.
  // Standard: W = camera forward.
  v.set(0, 0, 0);
  v.addScaledVector(camFwd, (keys.KeyW || keys.ArrowUp ? 1 : 0) + (keys.KeyS || keys.ArrowDown ? -1 : 0));
  v.addScaledVector(camRight, (keys.KeyD || keys.ArrowRight ? 1 : 0) + (keys.KeyA || keys.ArrowLeft ? -1 : 0));
  if (v.lengthSq() < 0.001) {
    // default dash toward aim
    const a = aim.clone().sub(player.position); a.y = 0;
    if (a.lengthSq() > 0.01) return a.normalize();
    return new THREE.Vector3(0, 0, -1);
  }
  return v.normalize();
}

/* ---------------- enemies ---------------- */
function spawnEnemy(kind, pos) {
  const mesh = kind === 'wraith' ? makeWraith() : makeSpecter();
  mesh.position.copy(pos);
  mesh.position.y = kind === 'wraith' ? 1.6 : 1.05;
  scene.add(mesh);
  const e = {
    mesh,
    kind,
    hp: kind === 'wraith' ? 2400 + state.wave * 180 : 140 + state.wave * 22,
    maxHp: 0,
    speed: kind === 'wraith' ? 2.1 : 3.6,
    radius: kind === 'wraith' ? 1.25 : 0.55,
    atkT: rand(0.6, 1.6),
    hitT: 0,
    alive: true,
    elite: kind === 'wraith',
  };
  e.maxHp = e.hp;
  enemies.push(e);
  return e;
}

function nearestEnemy(from, maxD = 40) {
  let best = null, bd = maxD * maxD;
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = from.distanceToSquared(e.mesh.position);
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

function hurtEnemy(e, dmg, from, crit) {
  if (!e.alive) return;
  e.hp -= dmg;
  e.hitT = 0.12;
  const p = e.mesh.position.clone(); p.y += e.kind === 'wraith' ? 2.1 : 1.2;
  if (from === 'pet') {
    spawnFloater(p, `PET:STRIKE -${fmt(dmg)}`, 'dmg pet', 0.85);
  } else if (crit) {
    spawnFloater(p, `CRIT! ${fmt(dmg)}`, 'dmg crit', 1.0);
  } else {
    spawnFloater(p, `-${fmt(dmg)}`, 'dmg', 0.7);
  }
  spawnBurst(e.mesh.position.clone().setY(p.y - 0.4), from === 'pet' ? 0xf5d020 : 0x7ef8ff, 6, 5);
  bumpCombo();
  if (from === 'pet' || from === 'player') {
    if (state.petTarget === e) state.synergyT = 1.6;
  }
  if (e.hp <= 0) killEnemy(e);
}

function killEnemy(e) {
  e.alive = false;
  spawnBurst(e.mesh.position.clone().setY(1.2), 0xff2ec8, 16, 7);
  spawnRing(e.mesh.position, 0xff2ec8, 1.8);
  scene.remove(e.mesh);
  const pts = e.kind === 'wraith' ? 12500 : 1650;
  const gain = Math.floor(pts * (1 + state.combo * 0.04));
  state.score += gain;
  if (e.kind === 'wraith') state.wraithsKilled++;
  else state.spectersKilled++;
  state.objDone = Math.min(state.objNeed, state.objDone + 1);
  sfx(e.kind === 'wraith' ? 80 : 180, 0.25, 'sawtooth', 0.07, 120);
}

function bumpCombo() {
  state.combo++;
  state.comboT = 3.2;
  if (state.combo > state.bestCombo) state.bestCombo = state.combo;
  state.beamPct = Math.min(39, state.combo);
}

function hurtPlayer(dmg) {
  if (state.invuln > 0 || state.mode !== 'play') return;
  if (state.shieldT > 0) dmg *= 0.35;
  state.integrity = Math.max(0, state.integrity - dmg);
  state.invuln = 0.45;
  spawnBurst(player.position.clone().setY(1.2), 0xff2ec8, 8, 5);
  sfx(140, 0.12, 'square', 0.06, -80);
  if (state.integrity <= 0) gameOver(false);
}

/* ---------------- waves ---------------- */
function startWave(n) {
  state.wave = n;
  state.spawning = true;
  state.objDone = 0;
  const spec = Math.min(3 + n, 10);
  const wraiths = n >= 5 ? (n >= 10 ? 2 : 1) : (n === 8 || n === 9 ? 1 : 0);
  state.objNeed = spec + wraiths;
  waveBanner(`WAVE ${pad2(n)}`);
  sfx(200, 0.3, 'triangle', 0.06, 400);
  // spawn around the rim
  let spawned = 0;
  const spawnOne = (kind) => {
    const ang = rand(0, TAU);
    const r = rand(10, 16);
    const p = new THREE.Vector3(Math.cos(ang) * r, 0, Math.sin(ang) * r);
    spawnEnemy(kind, p);
    spawned++;
  };
  for (let i = 0; i < spec; i++) spawnOne('specter');
  for (let i = 0; i < wraiths; i++) spawnOne('wraith');
  state.spawning = false;
}

function checkWaveClear() {
  if (state.mode !== 'play' || state.over) return;
  if (enemies.some((e) => e.alive)) return;
  if (state.wave >= WAVE_MAX) {
    gameOver(true);
    return;
  }
  startWave(state.wave + 1);
}

function gameOver(win) {
  state.over = true;
  state.victory = win;
  state.mode = 'results';
  $('hud').classList.add('hidden');
  $('results').classList.remove('hidden');
  $('res-head').textContent = win ? 'TERMINAL CLEARED' : 'CONDUCTOR DOWN';
  $('res-sub').textContent = win ? 'WAVE 10 COMPLETE' : `FELL ON WAVE ${pad2(state.wave)}`;
  $('res-score').textContent = fmt(state.score);
  $('res-combo').textContent = state.bestCombo + 'x';
  $('res-wraiths').textContent = state.wraithsKilled;
  $('res-specters').textContent = state.spectersKilled;
}

function resetRun() {
  for (const e of enemies) scene.remove(e.mesh);
  enemies.length = 0;
  for (const p of projectiles) scene.remove(p.mesh);
  projectiles.length = 0;
  for (const f of fx) scene.remove(f.mesh);
  fx.length = 0;
  for (const g of groundMarks) scene.remove(g.mesh);
  groundMarks.length = 0;
  $('float-layer').innerHTML = '';
  floaters.length = 0;
  Object.assign(state, {
    mode: 'play', t: 0, wave: 1, score: 0, combo: 0, comboT: 0, bestCombo: 0,
    integrity: MAX_INTEGRITY, mana: MAX_MANA, spirit: MAX_SPIRIT, lv: 24,
    stance: 'assist', petOrder: null, petOrderT: 0, petTarget: null,
    invuln: 0, phasing: 0, dashT: 0, dashCd: 0, lanternCd: 0, burstCd: 0,
    trainCharge: 0, trainCd: 0, shieldT: 0, synergyT: 0, beamPct: 0,
    objDone: 0, objNeed: 5, spectersKilled: 0, wraithsKilled: 0,
    toastT: 0, waveBannerT: 0, spawning: false, waveDelay: 0, over: false, victory: false,
  });
  cd.strike = cd.vortex = cd.shield = cd.recall = 0;
  player.position.set(1.2, 0, 5.5);
  pet.position.set(2.4, 1.35, 6.2);
  setStance('assist');
  $('results').classList.add('hidden');
  $('menu').classList.add('hidden');
  $('hud').classList.remove('hidden');
  startWave(1);
}

/* ---------------- HUD ---------------- */
function setStance(s) {
  state.stance = s;
  for (const id of ['st-assist', 'st-agg', 'st-def']) $(id).classList.remove('on');
  if (s === 'assist') $('st-assist').classList.add('on');
  if (s === 'aggressive') $('st-agg').classList.add('on');
  if (s === 'defend') $('st-def').classList.add('on');
  $('hud-link').textContent = s === 'assist' ? 'HARMONY' : s === 'aggressive' ? 'HUNT' : 'WARD';
}

function updateHUD(dt) {
  $('hud-integrity').textContent = `${fmt(state.integrity)} / ${fmt(MAX_INTEGRITY)}`;
  $('hud-mana').textContent = `${fmt(state.mana)} / ${fmt(MAX_MANA)}`;
  $('bar-integrity').style.width = (100 * state.integrity / MAX_INTEGRITY) + '%';
  $('bar-mana').style.width = (100 * state.mana / MAX_MANA) + '%';
  $('hud-spirit').textContent = `${fmt(state.spirit)} / ${fmt(MAX_SPIRIT)}`;
  $('bar-spirit').style.width = (100 * state.spirit / MAX_SPIRIT) + '%';
  $('hud-combo-n').textContent = state.combo;
  $('hud-synergy').classList.toggle('on', state.synergyT > 0);
  $('hud-score').textContent = fmt(state.score);
  $('hud-wave').textContent = pad2(state.wave);
  $('hud-arena').textContent = ARENA_NAMES[state.wave - 1] || 'TERMINAL ABYSS';
  $('hud-obj').textContent = `${state.objDone}/${state.objNeed}`;
  $('hud-beam-pct').textContent = `+${Math.floor(state.beamPct)}%`;
  $('hud-fps').textContent = fpsAvg.toFixed(1);
  $('hud-depth').textContent = String(Math.floor(-48 + player.position.z * 0.4));
  $('hud-sync').textContent = state.phasing > 0 ? 'PHASING' : 'SYNCHRONIZED';
  $('pill-aura').classList.toggle('dim', state.shieldT <= 0);

  const boss = enemies.find((e) => e.alive && e.kind === 'wraith');
  if (boss) {
    $('hud-bc').classList.remove('hidden');
    const pct = clamp(boss.hp / boss.maxHp, 0, 1);
    $('hud-boss-pct').textContent = `${Math.round(pct * 100)}% INTEGRITY`;
    $('bar-boss').style.width = (pct * 100) + '%';
    $('bar-boss').style.background =
      `linear-gradient(90deg, #ff2a4a, #ff8a20 45%, #ffe14a ${pct * 100}%, #1a2030 ${pct * 100}%)`;
  } else {
    $('hud-bc').classList.add('hidden');
  }

  const setAb = (id, stId, c, executing) => {
    const el = $(id);
    const st = $(stId);
    el.classList.toggle('exec', !!executing);
    el.classList.toggle('cd', c > 0 && !executing);
    if (executing) st.textContent = 'EXECUTING';
    else if (c > 0) st.textContent = `CD: ${c.toFixed(1)}s`;
    else st.textContent = 'READY';
  };
  setAb('ab-q', 'st-q', cd.strike, state.petOrder === 'strike');
  setAb('ab-e', 'st-e', cd.vortex, state.petOrder === 'vortex');
  setAb('ab-r', 'st-r', cd.shield, state.petOrder === 'shield');
  setAb('ab-f', 'st-f', cd.recall, state.petOrder === 'recall');
  $('slot-ult').classList.toggle('charging', state.trainCharge > 0.05);

  if (state.toastT > 0) {
    state.toastT -= dt;
    if (state.toastT <= 0) $('toast').classList.add('hidden');
  }
  if (state.waveBannerT > 0) {
    state.waveBannerT -= dt;
    if (state.waveBannerT <= 0) $('wave-banner').classList.add('hidden');
  }

  drawRadar();
  updateFloaters();
}

function updateFloaters() {
  const w = renderer.domElement.clientWidth;
  const h = renderer.domElement.clientHeight;
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.t += 0.016;
    if (f.vy) f.world.y += f.vy * 0.016;
    tmp.copy(f.world).project(camera);
    const x = (tmp.x * 0.5 + 0.5) * w;
    const y = (-tmp.y * 0.5 + 0.5) * h;
    f.el.style.left = x + 'px';
    f.el.style.top = y + 'px';
    const a = clamp(1 - f.t / f.life, 0, 1);
    f.el.style.opacity = String(a);
    if (f.t >= f.life) {
      f.el.remove();
      floaters.splice(i, 1);
    }
  }
}

function worldLabel(id, world, html, cls) {
  let el = document.getElementById(id);
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.className = 'floater ' + cls;
    $('float-layer').appendChild(el);
  }
  el.innerHTML = html;
  const w = renderer.domElement.clientWidth;
  const h = renderer.domElement.clientHeight;
  tmp.copy(world).project(camera);
  el.style.left = ((tmp.x * 0.5 + 0.5) * w) + 'px';
  el.style.top = ((-tmp.y * 0.5 + 0.5) * h) + 'px';
  el.style.opacity = tmp.z > 1 ? '0' : '1';
}

function drawRadar() {
  if (!radarCtx) return;
  const c = radarCtx;
  const W = c.canvas.width, H = c.canvas.height;
  c.clearRect(0, 0, W, H);
  c.save();
  c.translate(W / 2, H / 2);
  c.strokeStyle = 'rgba(0, 220, 230, 0.45)';
  c.lineWidth = 1.4;
  for (const r of [22, 42, 62]) {
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
  }
  c.beginPath(); c.moveTo(-70, 0); c.lineTo(70, 0); c.moveTo(0, -70); c.lineTo(0, 70); c.stroke();
  const scale = 62 / ARENA;
  const px = player.position.x * scale;
  const pz = player.position.z * scale;
  const draw = (x, z, col, r) => {
    c.fillStyle = col;
    c.beginPath();
    c.arc((x - player.position.x) * scale, (z - player.position.z) * scale, r, 0, TAU);
    c.fill();
  };
  draw(player.position.x, player.position.z, '#00e8f4', 4);
  draw(pet.position.x, pet.position.z, '#7ef8ff', 3);
  for (const e of enemies) {
    if (!e.alive) continue;
    draw(e.mesh.position.x, e.mesh.position.z, e.kind === 'wraith' ? '#ff2ec8' : '#ffe14a', e.kind === 'wraith' ? 4 : 2.5);
  }
  c.restore();
}

/* ---------------- simulation ---------------- */
function updatePlayer(dt) {
  const spd = (state.dashT > 0 ? 0 : 9.5) * (state.phasing > 0 ? 1.35 : 1);
  if (state.dashT > 0) {
    player.position.addScaledVector(player.userData.dashV, dt);
  } else {
    const d = new THREE.Vector3();
    const camFwd = new THREE.Vector3();
    camera.getWorldDirection(camFwd); camFwd.y = 0; camFwd.normalize();
    const camRight = new THREE.Vector3().crossVectors(camFwd, new THREE.Vector3(0, 1, 0)).normalize();
    if (keys.KeyW || keys.ArrowUp) d.add(camFwd);
    if (keys.KeyS || keys.ArrowDown) d.sub(camFwd);
    if (keys.KeyD || keys.ArrowRight) d.add(camRight);
    if (keys.KeyA || keys.ArrowLeft) d.sub(camRight);
    if (d.lengthSq() > 0) {
      d.normalize();
      player.position.addScaledVector(d, spd * dt);
    }
  }
  player.position.x = clamp(player.position.x, -ARENA + 1.2, ARENA - 1.2);
  player.position.z = clamp(player.position.z, -ARENA + 1.2, ARENA - 1.2);
  player.position.y = 0;

  // face aim
  tmp.copy(aim); tmp.y = player.position.y;
  tmp.sub(player.position);
  if (tmp.lengthSq() > 0.05) {
    const yaw = Math.atan2(tmp.x, tmp.z);
    player.rotation.y = lerpAngle(player.rotation.y, yaw, 1 - Math.pow(0.001, dt));
  }
  // staff aim
  staffPivot.lookAt(aim.x, 1.4, aim.z);

  player.traverse((o) => {
    if (o.material && o.material.opacity !== undefined && o.name !== '') {/* keep */}
  });
  const op = state.phasing > 0 ? 0.35 : 1;
  player.children.forEach((ch) => {
    if (ch.material && ch.material.transparent !== undefined) {
      // skip
    }
  });

  if (mouse.lmb) fireLantern();
  if (mouse.rmb) fireBurst();
  if (keys.ShiftLeft || keys.ShiftRight) {
    if (state.mana > 6) {
      state.mana -= 28 * dt;
      state.phasing = 0.1;
      state.invuln = Math.max(state.invuln, 0.1);
    }
  }
  if (keys.KeyX) {
    if (state.trainCd <= 0 && state.mana > 20) {
      state.trainCharge = clamp(state.trainCharge + dt * 0.55, 0, 1);
      if (state.trainCharge >= 1) fireTrain();
    }
  } else if (state.trainCharge > 0.35) {
    fireTrain();
  } else {
    state.trainCharge = Math.max(0, state.trainCharge - dt);
  }

  // regen
  state.mana = clamp(state.mana + 28 * dt, 0, MAX_MANA);
  if (state.integrity < MAX_INTEGRITY) state.integrity = clamp(state.integrity + 6 * dt, 0, MAX_INTEGRITY);
}

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return a + d * t;
}

function updatePet(dt) {
  const hover = 1.35 + Math.sin(state.t * 3.2) * 0.12;
  pet.userData.cage.rotation.y += dt * 1.4;
  pet.userData.orbs.forEach((o, i) => {
    const a = state.t * 2.2 + i * TAU / 3;
    o.position.set(Math.cos(a) * 0.48, Math.sin(a * 1.7) * 0.18, Math.sin(a) * 0.48);
  });

  let targetPos = player.position.clone();
  if (state.stance === 'defend') {
    targetPos.add(new THREE.Vector3(-1.1, 0, 0.6));
  } else if (state.stance === 'aggressive') {
    const n = nearestEnemy(pet.position, 22);
    if (n) targetPos.copy(n.mesh.position);
    else targetPos.add(new THREE.Vector3(1.2, 0, -0.4));
  } else {
    // assist: hover near player, toward player aim
    const dir = aim.clone().sub(player.position); dir.y = 0;
    if (dir.lengthSq() > 0.1) dir.normalize().multiplyScalar(1.6);
    targetPos.add(dir);
  }

  if (state.petOrder === 'strike' && state.petTarget && state.petTarget.alive) {
    targetPos.copy(state.petTarget.mesh.position);
  }
  if (state.petOrder === 'vortex') {
    // stay and pull
    const n = nearestEnemy(pet.position, 10) || state.petTarget;
    if (n && n.alive) {
      const pull = pet.position.clone().sub(n.mesh.position);
      const dist = pull.length();
      if (dist > 0.4 && dist < 8) n.mesh.position.addScaledVector(pull.normalize(), 6 * dt);
    }
  }

  tmp.copy(targetPos);
  tmp.y = hover;
  pet.position.lerp(tmp, 1 - Math.pow(0.012, dt));

  if (state.petOrder === 'strike' && state.petTarget && state.petTarget.alive) {
    if (pet.position.distanceTo(state.petTarget.mesh.position) < 1.4) {
      const crit = Math.random() < 0.35 + (state.synergyT > 0 ? 0.4 : 0);
      const dmg = (crit ? 2.6 : 1) * (160 + state.wave * 12);
      hurtEnemy(state.petTarget, dmg, 'pet', crit);
      spawnBurst(state.petTarget.mesh.position.clone().setY(1.4), 0xf5d020, 14, 8);
      state.petOrder = null;
    }
  }

  // auto assist attacks
  if (!state.petOrder && state.stance !== 'defend') {
    const n = state.stance === 'aggressive'
      ? nearestEnemy(pet.position, 16)
      : (nearestEnemy(aim, 10) || nearestEnemy(player.position, 12));
    if (n && cd.strike <= 0.01 && pet.position.distanceTo(n.mesh.position) < 7) {
      // light auto peck
      if (Math.random() < dt * 0.7) {
        const dmg = 28 + state.wave * 2;
        hurtEnemy(n, dmg, 'pet', false);
      }
    }
  }

  // world labels
  const tagPos = pet.position.clone(); tagPos.y += 0.7;
  const exec = state.petOrder ? `▶ EXECUTING: ${state.petOrder.toUpperCase()}` : '▶ STANDBY';
  worldLabel('tag-spark', tagPos,
    `◆ SPARK (PET) ${Math.round(100 * state.spirit / MAX_SPIRIT)}%<span class="exec">${exec}</span>`,
    'pet-tag');

  const lock = state.petTarget && state.petTarget.alive ? state.petTarget : nearestEnemy(pet.position, 14);
  let lockEl = document.getElementById('tag-lock');
  let retEl = document.getElementById('tag-ret');
  if (lock) {
    const lp = lock.mesh.position.clone(); lp.y += lock.radius + 0.8;
    worldLabel('tag-lock', lp, '[AI PET TARGET: LOCKED]', 'lock');
    const rp = lock.mesh.position.clone(); rp.y += lock.radius + 1.5;
    if (!retEl) {
      retEl = document.createElement('div');
      retEl.id = 'tag-ret';
      retEl.className = 'floater reticle';
      $('float-layer').appendChild(retEl);
    }
    tmp.copy(rp).project(camera);
    const w = renderer.domElement.clientWidth, h = renderer.domElement.clientHeight;
    retEl.style.left = ((tmp.x * 0.5 + 0.5) * w) + 'px';
    retEl.style.top = ((-tmp.y * 0.5 + 0.5) * h) + 'px';
    retEl.style.display = 'block';
  } else {
    if (lockEl) lockEl.style.opacity = '0';
    if (retEl) retEl.style.display = 'none';
  }
}

function updateEnemies(dt) {
  for (const e of enemies) {
    if (!e.alive) continue;
    e.atkT -= dt;
    e.hitT = Math.max(0, e.hitT - dt);
    e.mesh.rotation.y += dt * (e.kind === 'wraith' ? 0.35 : 1.2);
    if (e.userData && e.mesh.userData.cage) e.mesh.userData.cage.rotation.x += dt * 0.6;
    const scaleHit = e.hitT > 0 ? 1.08 : 1;
    e.mesh.scale.setScalar(scaleHit);

    const toP = player.position.clone().sub(e.mesh.position); toP.y = 0;
    const dist = toP.length();
    const stop = e.radius + 1.1;
    if (dist > stop) {
      toP.normalize();
      e.mesh.position.addScaledVector(toP, e.speed * dt);
    } else if (e.atkT <= 0) {
      hurtPlayer(e.kind === 'wraith' ? 85 : 38);
      e.atkT = e.kind === 'wraith' ? 1.6 : 0.9;
      spawnRing(player.position, 0xff2ec8, 1.1);
    }

    // ranged
    if (e.kind === 'wraith' && e.atkT < 0.01 && dist > 4) {
      e.atkT = 2.1;
      spawnRing(player.position, 0xff4ad0, 1.5);
      const origin = e.mesh.position.clone(); origin.y = 1.5;
      const dir = player.position.clone().sub(origin); dir.y = 0; dir.normalize();
      const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), matEm(0xff2ec8, 1.3));
      bolt.position.copy(origin);
      addProjectile({
        mesh: bolt, v: dir.multiplyScalar(11), dmg: 70, from: 'enemy',
        kind: 'wraith-bolt', life: 2.2, radius: 0.4,
      });
    }
    if (e.kind === 'specter' && dist < 9 && e.atkT < 0.2 && Math.random() < dt * 0.4) {
      const origin = e.mesh.position.clone(); origin.y = 1.0;
      const dir = player.position.clone().sub(origin); dir.y = 0; dir.normalize();
      const bolt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), matEm(0xff4ad0, 1.1));
      bolt.position.copy(origin);
      addProjectile({
        mesh: bolt, v: dir.multiplyScalar(9), dmg: 22, from: 'enemy',
        kind: 'spec-bolt', life: 1.6, radius: 0.22,
      });
    }

    e.mesh.position.x = clamp(e.mesh.position.x, -ARENA + 0.8, ARENA - 0.8);
    e.mesh.position.z = clamp(e.mesh.position.z, -ARENA + 0.8, ARENA - 0.8);
  }
}

function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.t += dt;
    p.mesh.position.addScaledVector(p.v, dt);
    if (p.kind === 'ticket' || p.kind === 'train') p.mesh.rotation.y += dt * 8;

    let dead = p.t >= p.life;
    if (p.from === 'player' || p.from === 'pet') {
      for (const e of enemies) {
        if (!e.alive) continue;
        if (p.mesh.position.distanceTo(e.mesh.position) < p.radius + e.radius) {
          hurtEnemy(e, p.dmg, p.from, p.crit);
          if (p.pierce > 0) { p.pierce--; }
          else { dead = true; break; }
        }
      }
    } else {
      const pr = player.position.clone(); pr.y = 1.1;
      if (state.invuln <= 0 && p.mesh.position.distanceTo(pr) < p.radius + 0.55) {
        hurtPlayer(p.dmg);
        dead = true;
      }
      // pet intercept in defend
      if (state.stance === 'defend' && p.mesh.position.distanceTo(pet.position) < 0.7) {
        dead = true;
        spawnBurst(pet.position, 0x7ef8ff, 6, 4);
      }
    }
    if (Math.abs(p.mesh.position.x) > ARENA + 2 || Math.abs(p.mesh.position.z) > ARENA + 2) dead = true;
    if (dead) {
      scene.remove(p.mesh);
      projectiles.splice(i, 1);
    }
  }
}

function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.t += dt;
    f.mesh.position.addScaledVector(f.v, dt);
    f.v.y -= 6 * dt;
    const s = clamp(1 - f.t / f.life, 0, 1);
    f.mesh.scale.setScalar(s);
    if (f.t >= f.life) { scene.remove(f.mesh); fx.splice(i, 1); }
  }
  for (let i = groundMarks.length - 1; i >= 0; i--) {
    const g = groundMarks[i];
    g.t += dt;
    const k = g.t / g.life;
    g.mesh.scale.setScalar(1 + k * (g.grow - 1));
    g.mesh.material.opacity = 0.85 * (1 - k);
    if (g.t >= g.life) { scene.remove(g.mesh); groundMarks.splice(i, 1); }
  }
}

function updateAim() {
  ndc.set(mouse.nx, mouse.ny);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.ray.intersectPlane(floorPlane, tmp3);
  if (hit) aim.copy(tmp3);
  else aim.set(player.position.x, 0, player.position.z - 8);
}

function updateCamera(dt) {
  // high third-person matching the mockup: behind/above, looking into the arena
  const height = 8.8;
  const yaw = player.rotation.y;
  // Mockup framing: high 3/4, player lower-center, magenta wall to the right
  const desired = new THREE.Vector3(
    player.position.x - Math.sin(yaw) * 2.2 - 3.4,
    height,
    player.position.z + Math.cos(yaw) * 1.4 + 8.4,
  );
  camera.position.lerp(desired, 1 - Math.pow(0.02, dt));
  const look = new THREE.Vector3(
    player.position.x + 2.4,
    1.35,
    player.position.z - 3.6,
  );
  // mix with aim so combat framing stays lively
  look.x = lerp(look.x, aim.x, 0.18);
  look.z = lerp(look.z, aim.z, 0.12);
  camera.lookAt(look);
}

/* ---------------- boot ---------------- */
function bindInput() {
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    ensureAudio();
    if (state.mode === 'menu' && e.code === 'Enter') startPlay();
    if (state.mode === 'results' && e.code === 'Enter') startPlay();
    if (state.mode !== 'play') return;
    if (e.code === 'Digit1') setStance('assist');
    if (e.code === 'Digit2') setStance('aggressive');
    if (e.code === 'Digit3') setStance('defend');
    if (e.code === 'KeyQ') petStrike(nearestEnemy(aim, 18) || nearestEnemy(player.position, 18));
    if (e.code === 'KeyE') petVortex();
    if (e.code === 'KeyR') petShield();
    if (e.code === 'KeyF') petRecall();
    if (e.code === 'Space' && state.mode === 'play') doDash();
  });
  window.addEventListener('keyup', (e) => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k of Object.keys(keys)) keys[k] = false; mouse.lmb = mouse.rmb = false; });

  const canvas = $('c');
  const onPtr = (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.x = e.clientX; mouse.y = e.clientY;
    mouse.nx = ((e.clientX - r.left) / r.width) * 2 - 1;
    mouse.ny = -((e.clientY - r.top) / r.height) * 2 + 1;
  };
  window.addEventListener('pointermove', onPtr);
  canvas.addEventListener('pointerdown', (e) => {
    ensureAudio();
    onPtr(e);
    if (e.button === 0) mouse.lmb = true;
    if (e.button === 2) mouse.rmb = true;
    canvas.setPointerCapture(e.pointerId);
  });
  window.addEventListener('pointerup', (e) => {
    if (e.button === 0) mouse.lmb = false;
    if (e.button === 2) mouse.rmb = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  $('btn-play').addEventListener('click', () => { ensureAudio(); startPlay(); });
  $('btn-again').addEventListener('click', () => { ensureAudio(); startPlay(); });
  $('st-assist').addEventListener('click', () => setStance('assist'));
  $('st-agg').addEventListener('click', () => setStance('aggressive'));
  $('st-def').addEventListener('click', () => setStance('defend'));
  $('ab-q').addEventListener('click', () => petStrike(nearestEnemy(aim, 18) || nearestEnemy(player.position, 18)));
  $('ab-e').addEventListener('click', () => petVortex());
  $('ab-r').addEventListener('click', () => petShield());
  $('ab-f').addEventListener('click', () => petRecall());
}

function startPlay() {
  $('menu').classList.add('hidden');
  resetRun();
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const fps = 1 / Math.max(dt, 0.0001);
  fpsAvg = lerp(fpsAvg, fps, 0.08);
  state.t += dt;

  // cds
  for (const k of Object.keys(cd)) cd[k] = Math.max(0, cd[k] - dt);
  state.dashCd = Math.max(0, state.dashCd - dt);
  state.dashT = Math.max(0, state.dashT - dt);
  state.lanternCd = Math.max(0, state.lanternCd - dt);
  state.burstCd = Math.max(0, state.burstCd - dt);
  state.trainCd = Math.max(0, state.trainCd - dt);
  state.invuln = Math.max(0, state.invuln - dt);
  state.phasing = Math.max(0, state.phasing - dt);
  state.shieldT = Math.max(0, state.shieldT - dt);
  state.synergyT = Math.max(0, state.synergyT - dt);
  state.petOrderT = Math.max(0, state.petOrderT - dt);
  if (state.petOrderT <= 0 && state.petOrder && state.petOrder !== 'strike') state.petOrder = null;
  if (state.comboT > 0) {
    state.comboT -= dt;
    if (state.comboT <= 0) { state.combo = 0; state.beamPct = 0; }
  }

  updateAim();
  if (state.mode === 'play') {
    updatePlayer(dt);
    updatePet(dt);
    updateEnemies(dt);
    updateProjectiles(dt);
    updateFx(dt);
    updateCamera(dt);
    updateHUD(dt);
    if (!enemies.some((e) => e.alive) && !state.spawning && !state.over) {
      state.spawning = true;
      state.waveDelay = 0.9;
    }
    if (state.waveDelay > 0) {
      state.waveDelay -= dt;
      if (state.waveDelay <= 0) {
        state.spawning = false;
        if (!state.over) checkWaveClear();
      }
    }
  } else {
    updateFx(dt);
    // idle camera drift
    camera.position.set(8, 9, 16);
    camera.lookAt(0, 1.4, 0);
    if (player) player.rotation.y += dt * 0.25;
    if (pet) {
      pet.position.set(1.4, 1.5 + Math.sin(state.t * 2) * 0.15, 0.6);
      if (pet.userData.cage) pet.userData.cage.rotation.y += dt;
    }
  }

  // shield bubble
  if (player && player.userData.shieldMesh) {
    player.userData.shieldMesh.visible = state.shieldT > 0;
    player.userData.shieldMesh.rotation.y += dt * 1.5;
  }

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

async function boot() {
  const canvas = $('c');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x140828);
  scene.fog = new THREE.FogExp2(0x160830, 0.018);

  camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(6, 9, 16);

  clock = new THREE.Clock();

  scene.add(new THREE.AmbientLight(0x3a2060, 0.55));
  const hemi = new THREE.HemisphereLight(0x8860c8, 0x0a0618, 0.7);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffd0f0, 0.55);
  dir.position.set(-8, 16, 10);
  dir.castShadow = true;
  scene.add(dir);
  const mag = new THREE.PointLight(0xff2ec8, 1.4, 28);
  mag.position.set(14, 6, -2);
  scene.add(mag);
  const cya = new THREE.PointLight(0x00e8f4, 1.1, 22);
  cya.position.set(-6, 5, 8);
  scene.add(cya);

  // load assets
  const [ft, gc, gm, gg, gw, dt, rt, sp, sk, sw, ss] = await Promise.all([
    loadTex('assets/textures/floor_tile.png'),
    loadTex('assets/fx/glow_cyan.png'),
    loadTex('assets/fx/glow_magenta.png'),
    loadTex('assets/fx/glow_yellow.png'),
    loadTex('assets/fx/glow_white.png'),
    loadTex('assets/fx/disc_cyan.png'),
    loadTex('assets/fx/ring_pink.png'),
    loadTex('assets/sprites/player_conductor.png'),
    loadTex('assets/sprites/spark_pet.png'),
    loadTex('assets/sprites/wraith.png'),
    loadTex('assets/sprites/specter.png'),
  ]);
  floorTex = ft; glowCyan = gc; glowMag = gm; glowGold = gg; glowWhite = gw;
  discTex = dt; ringTex = rt;
  spritePlayer = sp; spritePet = sk; spriteWraith = sw; spriteSpecter = ss;

  buildArena();
  player = makeConductor();
  player.position.set(1.2, 0, 5.5);
  scene.add(player);
  const shieldMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0x7ef8ff, transparent: true, opacity: 0.22,
      blending: THREE.AdditiveBlending, depthWrite: false, wireframe: true,
    }),
  );
  shieldMesh.position.y = 1.2;
  shieldMesh.visible = false;
  player.add(shieldMesh);
  player.userData.shieldMesh = shieldMesh;

  playerLight = new THREE.PointLight(0x7ef8ff, 1.3, 10);
  playerLight.position.set(0, 1.6, 0);
  player.add(playerLight);

  pet = makeSpark();
  pet.position.set(2.4, 1.4, 6.2);
  scene.add(pet);
  petLight = new THREE.PointLight(0x5cf6ff, 0.8, 6);
  pet.add(petLight);

  radarCtx = $('radar').getContext('2d');
  bindInput();
  window.addEventListener('resize', onResize);
  onResize();
  tick();
}

boot().catch((err) => {
  console.error(err);
  const el = document.createElement('pre');
  el.style.cssText = 'position:fixed;left:12px;bottom:12px;color:#ff8;z-index:99;background:#000a;padding:8px';
  el.textContent = String(err && err.stack || err);
  document.body.appendChild(el);
});
