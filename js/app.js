(function () {
  const A = window.ALTAR;
  const DB = 'https://church-7e680-default-rtdb.europe-west1.firebasedatabase.app';
  const DAY = 86400000;
  const BASE_DAYS = 7;
  const MAX_LIGHT = 8;

  const MIN_DAYS = 3;
  const FREE_DAYS = 7;
  const MAX_DAYS = 30;
  const DAY_COST = 3;
  const ZONES = [
    { name: 'сердце', cost: 90 },
    { name: 'огонь', cost: 35 },
    { name: 'камень', cost: 0 }
  ];

  const $ = id => document.getElementById(id);
  const mount = $('scene');
  const tip = $('tip');
  const tipWho = $('who');
  const tipWhat = $('what');
  const nameInput = $('name');
  const noteInput = $('note');
  const form = $('panel');
  const formModal = $('formModal');
  const daysInput = $('days');
  const daysLabel = $('daysLabel');
  const costLabel = $('costLabel');
  const placeName = $('placeName');
  const spiritCount = $('spiritCount');
  const flashEl = $('flash');
  const soundBtn = $('sound');

  // ---------- духи ----------
  function getSpirits() {
    const v = parseInt(localStorage.getItem('altar.spirits') || '0', 10);
    return isFinite(v) ? Math.max(0, v) : 0;
  }
  function setSpirits(v) {
    const n = Math.max(0, Math.round(v));
    localStorage.setItem('altar.spirits', String(n));
    spiritCount.textContent = String(n);
    if (A.audio) A.audio.tick(0.05);
    return n;
  }
  A.getSpirits = getSpirits;
  A.addSpirits = function (v) { return setSpirits(getSpirits() + v); };
  spiritCount.textContent = String(getSpirits());

  let flashTimer = 0;
  function flash(text) {
    flashEl.textContent = text;
    flashEl.classList.add('show');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => flashEl.classList.remove('show'), 2600);
  }

  // ---------- сцена ----------
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x070810, 0.019);

  const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 420);
  let theta = 0.78, phi = 1.0, radius = innerWidth < 760 ? 21 : 17;

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  mount.appendChild(renderer.domElement);

  // ---------- небо ----------
  (function sky() {
    const geo = new THREE.SphereGeometry(190, 32, 24);
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    const top = new THREE.Color(0x04060c);
    const mid = new THREE.Color(0x0a1020);
    const low = new THREE.Color(0x1d1a1c);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 190;
      const c = y > 0.25 ? top.clone().lerp(mid, 1 - Math.min(1, (y - 0.25) / 0.6))
        : mid.clone().lerp(low, Math.min(1, Math.max(0, (0.25 - y) * 2.4)));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false
    }));
    m.renderOrder = -10;
    scene.add(m);
  })();

  // звёзды
  (function stars() {
    const N = 900;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2;
      const y = 0.08 + Math.random() * 0.9;
      const r = Math.sqrt(1 - y * y);
      const d = 150 + Math.random() * 20;
      pos[i * 3] = Math.cos(a) * r * d;
      pos[i * 3 + 1] = y * d;
      pos[i * 3 + 2] = Math.sin(a) * r * d;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xa9b8d4, size: 0.85, transparent: true, opacity: 0.75,
      sizeAttenuation: true, fog: false, depthWrite: false
    });
    scene.add(new THREE.Points(geo, mat));
  })();

  // выдуманные созвездия утерянной цивилизации
  const constellations = [];
  (function constellationSky() {
    const d = 148;
    const shapes = [
      { az: -0.5, el: 0.75, p: [[-0.11,-0.03],[-0.04,0.04],[0.03,0.01],[0.10,0.06],[0.05,-0.06]] },
      { az: 1.9, el: 0.92, p: [[-0.09,0.02],[-0.01,0.06],[0.08,0.01],[0.02,-0.05],[-0.06,-0.03]] },
      { az: 3.3, el: 0.63, p: [[-0.10,0.04],[-0.02,-0.01],[0.06,0.03],[0.11,-0.04]] },
      { az: 4.8, el: 1.02, p: [[-0.07,-0.03],[0,0.05],[0.08,-0.02],[0.01,-0.07]] },
      { az: 0.7, el: 0.42, p: [[-0.12,0],[-0.04,0.05],[0.04,0.02],[0.12,-0.04]] }
    ];
    const point = (az, el) => {
      const r = Math.cos(el) * d;
      return new THREE.Vector3(Math.cos(az) * r, Math.sin(el) * d, Math.sin(az) * r);
    };
    shapes.forEach((sh, k) => {
      const pts = sh.p.map(q => point(sh.az + q[0], sh.el + q[1]));
      const arr = [];
      for (let i = 0; i < pts.length - 1; i++) {
        arr.push(pts[i].x, pts[i].y, pts[i].z, pts[i+1].x, pts[i+1].y, pts[i+1].z);
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      const line = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({
        color: 0x8cabcd, transparent: true, opacity: 0.1,
        depthWrite: false, fog: false
      }));
      const pg = new THREE.BufferGeometry().setFromPoints(pts);
      const dots = new THREE.Points(pg, new THREE.PointsMaterial({
        color: 0xc3d6ef, size: 1.7, transparent: true, opacity: 0.26,
        depthWrite: false, fog: false
      }));
      scene.add(line, dots);
      constellations.push({ line, dots, phase: k * 1.7 });
    });
  })();

  // луна
  const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: A.radialTexture([
      [0, 'rgba(255,255,255,.95)'],
      [0.12, 'rgba(230,238,255,.9)'],
      [0.2, 'rgba(200,216,255,.35)'],
      [1, 'rgba(140,165,220,0)']
    ]),
    transparent: true, depthWrite: false, fog: false
  }));
  moonSprite.position.set(-58, 62, -120);
  moonSprite.scale.set(34, 34, 1);
  scene.add(moonSprite);

  scene.add(new THREE.AmbientLight(0x2c3444, 0.55));
  scene.add(new THREE.HemisphereLight(0x33445f, 0x1b130d, 0.38));
  const moonLight = new THREE.DirectionalLight(0x9db2d6, 0.6);
  moonLight.position.set(-30, 44, -62);
  scene.add(moonLight);

  const fireLight = new THREE.PointLight(0xff8a3c, 0.32, 24);
  fireLight.position.set(0, 2.2, 0);
  scene.add(fireLight);

  // ---------- земля ----------
  const groundGeo = new THREE.PlaneGeometry(260, 260, 76, 76);
  groundGeo.rotateX(-Math.PI / 2);
  (function roughGround() {
    const p = groundGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const d = Math.hypot(x, z);
      const n = A.noise3(x * 0.08, 1.7, z * 0.08) * 0.95
              + A.noise3(x * 0.31, 4.2, z * 0.31) * 0.22;
      p.setY(i, -1.92 + n * Math.min(1, d / 20));
    }
    groundGeo.computeVertexNormals();
  })();
  const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({
    color: 0x10140f, roughness: 1, metalness: 0, flatShading: true
  }));
  scene.add(ground);

  // ---------- камень-алтарь ----------
  function topY(x, z) {
    const r = Math.hypot(x, z);
    return A.noise3(x * 0.62, 3.1, z * 0.62) * 0.05
         + A.noise3(x * 1.7, 7.7, z * 1.7) * 0.018
         - r * r * 0.0022;
  }

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x2b2723, roughness: 0.98, metalness: 0.02, flatShading: true
  });
  const capMat = new THREE.MeshStandardMaterial({
    color: 0x3a332c, roughness: 0.96, metalness: 0.02, flatShading: true,
    vertexColors: true
  });

  // ---------- выемки ----------
  const DIP = 0.095;
  const DIP_R = 0.6;

  const SPOTS = [];
  (function spots() {
    const rr = A.mulberry32(777);
    const rings = [
      { r: 1.04, n: 3, a0: 0.85, zone: 0, s: 1.02 },
      { r: 2.4, n: 4, a0: 0.15, zone: 1, s: 1.12 },
      { r: 3.85, n: 5, a0: 0.6, zone: 2, s: 1.2 }
    ];
    rings.forEach(ring => {
      for (let i = 0; i < ring.n; i++) {
        const a = ring.a0 + (i / ring.n) * Math.PI * 2 + (rr() - 0.5) * 0.42;
        const r = ring.r + (rr() - 0.5) * 0.36;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        SPOTS.push({
          x, z, y: topY(x, z) - DIP + 0.019, zone: ring.zone,
          s: ring.s * (0.9 + rr() * 0.26),
          rot: rr() * Math.PI * 2
        });
      }
    });
  })();

  function socketDip(x, z) {
    let y = 0;
    for (let i = 0; i < SPOTS.length; i++) {
      const s = SPOTS[i];
      const dx = x - s.x, dz = z - s.z;
      const rr = DIP_R * s.s;
      const d2 = (dx * dx + dz * dz) / (rr * rr);
      if (d2 < 1) y -= DIP * Math.pow(1 - d2, 1.55);
    }
    return y;
  }

  const altar = new THREE.Group();
  scene.add(altar);

  function rimShift(x, y, z) {
    const ang = Math.atan2(z, x);
    return Math.sin(ang * 2.7 + 1.2) * 0.055
         + Math.sin(ang * 5.3 + 0.4) * 0.03
         + A.noise3(x * 0.5, y, z * 0.5) * 0.045;
  }
  function edgeXZ(ang) {
    const x = Math.cos(ang) * 5.5, z = Math.sin(ang) * 5.5;
    const k = 1 + rimShift(x, 1.39, z);
    return { x: x * k, z: z * k };
  }

  (function body() {
    const geo = new THREE.CylinderGeometry(5.5, 6.25, 2.78, 96, 9, true);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + rimShift(x, y, z);
      const nx = x * k, nz = z * k;
      p.setX(i, nx);
      p.setZ(i, nz);
      if (y > 1.3) p.setY(i, 1.60 + topY(nx, nz));
      else if (y < 1.2) p.setY(i, y + A.noise3(x * 0.7, y * 0.9, z * 0.7) * 0.16);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, rockMat);
    m.position.y = -1.60;
    altar.add(m);
  })();

  (function cap() {
    const geo = new THREE.RingGeometry(0.001, 1, 96, 32);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const t = Math.hypot(p.getX(i), p.getZ(i));
      const ang = Math.atan2(p.getZ(i), p.getX(i));
      const e = edgeXZ(ang);
      const x = e.x * t, z = e.z * t;
      p.setX(i, x);
      p.setZ(i, z);
      const dip = -socketDip(x, z);
      p.setY(i, topY(x, z) - dip);
      const n = A.noise3(x * 0.9, 2.2, z * 0.9) * 0.5 + A.noise3(x * 3.1, 5.5, z * 3.1) * 0.3;
      const shade = Math.max(0.14, 1 - (dip / DIP) * 1.2);
      const v = Math.max(0.55, Math.min(1.18, 0.88 + n * 0.28)) * shade;
      col[i * 3] = v * 1.02;
      col[i * 3 + 1] = v;
      col[i * 3 + 2] = v * 0.95;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, capMat);
    altar.add(m);
  })();

  // глыбы у основания
  (function skirt() {
    const rr = A.mulberry32(4242);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + rr() * 0.3;
      const r = 5.6 + rr() * 1.2;
      const g = new THREE.IcosahedronGeometry(1, 0);
      const p = g.attributes.position;
      for (let j = 0; j < p.count; j++) {
        p.setXYZ(j,
          p.getX(j) * (0.8 + rr() * 0.5),
          p.getY(j) * (0.8 + rr() * 0.5),
          p.getZ(j) * (0.8 + rr() * 0.5));
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, rockMat);
      const s = 0.7 + rr() * 0.9;
      m.scale.set(s, s * 0.55, s);
      m.position.set(Math.cos(a) * r, -2.25 + rr() * 0.3, Math.sin(a) * r);
      m.rotation.set(rr() * 3, rr() * 3, rr() * 3);
      altar.add(m);
    }
  })();

  // ---------- выемки ----------
  const socketMeshes = [];
  const pickGeo = new THREE.CircleGeometry(0.55, 18);
  pickGeo.rotateX(-Math.PI / 2);
  const pickMat = new THREE.MeshBasicMaterial();
  SPOTS.forEach((s, i) => {
    const picker = new THREE.Mesh(pickGeo, pickMat);
    picker.position.set(s.x, s.y + 0.06, s.z);
    picker.rotation.y = s.rot;
    picker.scale.set(s.s, 1, s.s * 1.1);
    picker.visible = false;
    picker.userData.spot = i;
    altar.add(picker);
    socketMeshes.push(picker);
  });

  const marker = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.4, 28),
    new THREE.MeshBasicMaterial({
      color: 0xffa757, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false
    })
  );
  marker.rotation.x = -Math.PI / 2;
  altar.add(marker);

  const markerGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: A.tex.glow, color: 0xffa757, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  markerGlow.scale.set(1.4, 1.4, 1);
  altar.add(markerGlow);

  // ---------- окружение ----------
  (function menhirs() {
    const rr = A.mulberry32(913);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rr() * 0.45;
      const r = 13 + rr() * 5;
      const h = 3.6 + rr() * 3.4;
      const geo = new THREE.CylinderGeometry(0.55 + rr() * 0.3, 1.0 + rr() * 0.5, h, 7, 3);
      const p = geo.attributes.position;
      for (let j = 0; j < p.count; j++) {
        p.setX(j, p.getX(j) + A.noise3(p.getY(j) * 0.7, i, 1.2) * 0.18);
        p.setZ(j, p.getZ(j) + A.noise3(2.1, p.getY(j) * 0.6, i) * 0.18);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: 0x1c1a16, roughness: 1, metalness: 0, flatShading: true
      }));
      m.position.set(Math.cos(a) * r, -1.9 + h / 2, Math.sin(a) * r);
      m.rotation.set((rr() - 0.5) * 0.16, rr() * 6.28, (rr() - 0.5) * 0.16);
      scene.add(m);
    }
  })();

  (function trees() {
    const rr = A.mulberry32(5150);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x14100b, roughness: 1, flatShading: true });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x0b1410, roughness: 1, flatShading: true });
    for (let i = 0; i < 38; i++) {
      const a = rr() * Math.PI * 2;
      const r = 24 + rr() * 58;
      const h = 7 + rr() * 11;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const baseY = -1.9 + A.noise3(x * 0.08, 1.7, z * 0.08) * 0.95;
      const tree = new THREE.Group();
      tree.position.set(x, baseY, z);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.32, h * 0.45, 5), trunkMat);
      trunk.position.y = h * 0.22;
      tree.add(trunk);
      const layers = 2 + ((rr() * 2) | 0);
      for (let l = 0; l < layers; l++) {
        const t = l / layers;
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(h * 0.26 * (1 - t * 0.42), h * 0.46, 6),
          leafMat
        );
        cone.position.y = h * (0.3 + t * 0.28);
        tree.add(cone);
      }
      tree.rotation.y = rr() * 6.28;
      scene.add(tree);
    }
  })();

  (function hills() {
    const rr = A.mulberry32(3311);
    const mat = new THREE.MeshStandardMaterial({ color: 0x0b0f0e, roughness: 1, flatShading: true });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rr() * 0.4;
      const r = 82 + rr() * 34;
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
      m.position.set(Math.cos(a) * r, -3, Math.sin(a) * r);
      m.scale.set(24 + rr() * 22, 8 + rr() * 9, 24 + rr() * 22);
      m.rotation.y = rr() * 6.28;
      scene.add(m);
    }
  })();

  // останки технической цивилизации: плиты с мерцающими дорожками
  (function ruins() {
    const rr = A.mulberry32(6271);
    const stone = new THREE.MeshStandardMaterial({
      color: 0x191814, roughness: 1, metalness: 0.04, flatShading: true
    });
    const trace = new THREE.MeshBasicMaterial({
      color: 0x5aa6a2, transparent: true, opacity: 0.24, depthWrite: false
    });
    const warm = new THREE.MeshBasicMaterial({
      color: 0xb0743c, transparent: true, opacity: 0.2, depthWrite: false
    });
    const box = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + (rr() - 0.5) * 0.22;
      const rad = 9 + rr() * 9;
      const h = 1.6 + rr() * 3.2;
      const w = 0.8 + rr() * 1.3;
      const group = new THREE.Group();
      group.position.set(Math.cos(a) * rad, -1.9 + h * 0.42, Math.sin(a) * rad);
      group.rotation.set((rr() - 0.5) * 0.3, Math.PI / 2 - a, (rr() - 0.5) * 0.35);
      const slab = new THREE.Mesh(box, stone);
      slab.scale.set(w, h, 0.24 + rr() * 0.3);
      group.add(slab);
      for (let j = 0; j < 2; j++) {
        const line = new THREE.Mesh(box, j ? warm : trace);
        line.scale.set(0.025, h * (0.22 + rr() * 0.34), 0.015);
        line.position.set((j ? 0.22 : -0.2) * w, (rr() - 0.5) * h * 0.3, slab.scale.z / 2 + 0.012);
        group.add(line);
      }
      scene.add(group);
    }
    const rubble = new THREE.MeshStandardMaterial({
      color: 0x141310, roughness: 1, flatShading: true
    });
    for (let i = 0; i < 46; i++) {
      const a = rr() * Math.PI * 2, rad = 6.5 + rr() * 17;
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 0), rubble);
      const s = 0.15 + rr() * 0.55;
      m.scale.set(s, s * (0.35 + rr() * 0.4), s);
      m.position.set(Math.cos(a) * rad, -1.85 + s * 0.2, Math.sin(a) * rad);
      m.rotation.set(rr() * 3, rr() * 3, rr() * 3);
      scene.add(m);
    }
  })();

  const mists = [];
  (function mist() {
    const rr = A.mulberry32(8080);
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: A.tex.mist, color: 0x8fa4c2, transparent: true,
        opacity: 0.1, depthWrite: false, fog: false
      }));
      const a = rr() * Math.PI * 2;
      const r = 12 + rr() * 34;
      s.position.set(Math.cos(a) * r, -0.6 + rr() * 1.4, Math.sin(a) * r);
      s.scale.set(28 + rr() * 30, 10 + rr() * 10, 1);
      s.userData = { a, r, sp: 0.002 + rr() * 0.004 };
      scene.add(s);
      mists.push(s);
    }
  })();

  // светляки
  const flyCount = 90;
  const flyPos = new Float32Array(flyCount * 3);
  const flySeed = [];
  for (let i = 0; i < flyCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2.4 + Math.random() * 9;
    flyPos[i * 3] = Math.cos(a) * r;
    flyPos[i * 3 + 1] = 0.2 + Math.random() * 3.4;
    flyPos[i * 3 + 2] = Math.sin(a) * r;
    flySeed.push({ a, r, h: flyPos[i * 3 + 1], sp: 0.15 + Math.random() * 0.4, ph: Math.random() * 6.28 });
  }
  const flyGeo = new THREE.BufferGeometry();
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
  scene.add(new THREE.Points(flyGeo, new THREE.PointsMaterial({
    map: A.tex.ember, size: 0.16, color: 0xffc470, transparent: true, opacity: 0.65,
    blending: THREE.AdditiveBlending, depthWrite: false
  })));

  // искры от свечей
  const sparkCount = 120;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkSpeed = new Float32Array(sparkCount);
  for (let i = 0; i < sparkCount; i++) {
    sparkPos[i * 3] = A.rand(-5, 5);
    sparkPos[i * 3 + 1] = A.rand(0, 10);
    sparkPos[i * 3 + 2] = A.rand(-5, 5);
    sparkSpeed[i] = A.rand(0.006, 0.02);
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  scene.add(new THREE.Points(sparkGeo, new THREE.PointsMaterial({
    map: A.tex.ember, size: 0.08, color: 0xffb266, transparent: true, opacity: 0.4,
    blending: THREE.AdditiveBlending, depthWrite: false
  })));

  const shadowBlob = new THREE.Sprite(new THREE.SpriteMaterial({
    map: A.radialTexture([[0, 'rgba(0,0,0,.55)'], [0.6, 'rgba(0,0,0,.25)'], [1, 'rgba(0,0,0,0)']]),
    transparent: true, depthWrite: false, fog: false
  }));
  shadowBlob.scale.set(16, 16, 1);
  shadowBlob.position.y = -1.75;
  scene.add(shadowBlob);

  // ---------- предпросмотр ----------
  const burnInput = $('burn');
  let previewRender = null;

  function initPreview() {
    const canvas = $('preview');
    const pr = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    pr.setPixelRatio(Math.min(devicePixelRatio, 2));
    pr.setSize(200, 200, false);
    pr.outputEncoding = THREE.sRGBEncoding;
    pr.toneMapping = THREE.ACESFilmicToneMapping;
    pr.toneMappingExposure = 1.15;

    const ps = new THREE.Scene();
    const pc = new THREE.PerspectiveCamera(32, 1, 0.05, 20);
    ps.add(new THREE.AmbientLight(0x5a4d3c, 0.9));
    const key = new THREE.PointLight(0xffab60, 2.4, 8);
    key.position.set(1.3, 2.3, 1.9);
    ps.add(key);
    const rim = new THREE.DirectionalLight(0x9fb2d6, 0.7);
    rim.position.set(-2, 1.6, -1.6);
    ps.add(rim);

    const base = new THREE.Mesh(
      new THREE.CircleGeometry(1.05, 28),
      new THREE.MeshStandardMaterial({ color: 0x1a120c, roughness: 1 })
    );
    base.rotation.x = -Math.PI / 2;
    base.position.y = -0.005;
    ps.add(base);

    const c = A.buildCandle({ id: 'preview-candle' });
    ps.add(c.group);

    let burn = Number(burnInput.value) / 100;
    let last = 0;
    const burnLabel = $('previewLabel');
    function syncLabel() {
      burnLabel.textContent = 'прогорела на ' + burnInput.value + '%';
    }
    syncLabel();

    function frame(t) {
      requestAnimationFrame(frame);
      if (document.hidden) return;
      if (t - last < 32) return;
      last = t;
      const p = Math.max(0.09, 1 - burn);
      A.candleUpdate(c, p, t / 1000);
      const d = 2.9 - 0.95 * p;
      pc.position.set(0.9, 0.6 + 1.25 * p, d);
      pc.lookAt(0, 0.12 + 0.72 * p, 0);
      pr.render(ps, pc);
    }
    requestAnimationFrame(frame);
    previewRender = () => {};

    burnInput.addEventListener('input', () => {
      burn = Number(burnInput.value) / 100;
      syncLabel();
      if (A.audio) A.audio.tick(0.03);
    });
  }
  initPreview();

  // ---------- свечки ----------
  const candles = new Map();

  function progress(note) {
    const total = (note.days || BASE_DAYS) * DAY;
    return Math.max(0, Math.min(1, 1 - (Date.now() - Number(note.createdAt)) / total));
  }

  function usedSpots() {
    const s = new Set();
    candles.forEach(c => { if (c.spot >= 0) s.add(c.spot); });
    return s;
  }

  function autoSpot(used) {
    used = used || usedSpots();
    for (let i = SPOTS.length - 1; i >= 0; i--) {
      if (SPOTS[i].zone === 2 && !used.has(i)) return i;
    }
    return -1;
  }

  function makeCandle(note, spot) {
    const c = A.buildCandle(note);
    let x, z, y, rot;
    if (spot >= 0 && SPOTS[spot]) {
      const s = SPOTS[spot];
      x = s.x; z = s.z; y = s.y; rot = s.rot;
    } else {
      const a = (A.hash(String(note.id)) / 4294967296) * Math.PI * 2;
      const r = 4.75;
      x = Math.cos(a) * r; z = Math.sin(a) * r;
      y = topY(x, z) + 0.008; rot = a;
    }
    c.group.position.set(x, y, z);
    c.group.rotation.y = rot;
    c.note = note;
    c.spot = spot >= 0 ? spot : -1;
    c.fade = 1;
    c.light = null;
    c.body.userData.id = note.id;
    scene.add(c.group);
    return c;
  }

  function removeCandle(id) {
    const c = candles.get(id);
    if (!c) return;
    scene.remove(c.group);
    candles.delete(id);
    if (activeId === id) hideTip();
    try {
      c.geo.dispose(); c.mat.dispose();
      c.puddle.geometry.dispose(); c.puddle.material.dispose();
      c.drips.forEach(d => d.material.dispose());
    } catch (_) {}
  }

  function assignLights() {
    let n = 0;
    candles.forEach(c => { if (c.light) n++; });
    candles.forEach(c => {
      if (!c.light && n < MAX_LIGHT) {
        const l = new THREE.PointLight(0xffa04a, 0.4, 3.7);
        l.position.y = 1;
        c.group.add(l);
        c.light = l;
        n++;
      }
    });
  }

  function updateCandles(t, dt) {
    const dead = [];
    candles.forEach((c, id) => {
      const p = progress(c.note);
      if (p <= 0) {
        c.fade -= dt * 0.75;
        c.group.scale.setScalar(Math.max(0, c.fade));
        if (c.fade <= 0) dead.push(id);
        return;
      }
      A.candleUpdate(c, p, t);
      const fl = 0.9 + Math.sin(t * 8.6 + c.phase) * 0.07 + Math.sin(t * 15.3 + c.phase * 1.7) * 0.04;
      if (c.light) {
        const top = c.H * p * (1 - 0.17 * (1 - p));
        c.light.position.y = top + 0.18;
        c.light.intensity = (0.16 + 0.36 * p) * fl;
      }
    });
    dead.forEach(removeCandle);
  }

  // ---------- данные ----------
  async function load() {
    try {
      const r = await fetch(DB + '/notes.json', { cache: 'no-store' });
      if (!r.ok) return;
      const data = (await r.json()) || {};
      const now = Date.now();
      const notes = Object.keys(data).map(id => {
        const n = data[id] || {};
        const raw = Number(n.days);
        const days = isFinite(raw) && raw >= MIN_DAYS && raw <= MAX_DAYS ? Math.round(raw) : BASE_DAYS;
        return {
          id,
          name: (typeof n.name === 'string' && n.name.trim()) ? n.name.trim().slice(0, 20) : 'аноним',
          text: typeof n.text === 'string' ? n.text : '',
          createdAt: Number(n.createdAt),
          spot: Number.isInteger(n.spot) ? n.spot : -1,
          days
        };
      }).filter(n => n.text && isFinite(n.createdAt) && now - n.createdAt < n.days * DAY)
        .sort((a, b) => a.createdAt - b.createdAt);

      const alive = new Set(notes.map(n => n.id));
      Array.from(candles.keys()).forEach(id => { if (!alive.has(id)) removeCandle(id); });

      const used = usedSpots();
      notes.forEach(n => {
        const c = candles.get(n.id);
        if (c) { c.note = n; return; }
        let spot = (n.spot >= 0 && n.spot < SPOTS.length && !used.has(n.spot)) ? n.spot : -1;
        if (spot >= 0) used.add(spot);
        // чужие/старые записки, поставленные в занятую выемку, уходят на свободный край
        if (spot < 0) spot = autoSpot(used);
        if (spot >= 0) used.add(spot);
        candles.set(n.id, makeCandle(n, spot));
      });
      assignLights();
      updatePlace();
    } catch (_) {}
  }

  // ---------- подсказка ----------
  let activeId = null, pinUntil = 0;
  function hideTip() { tip.classList.remove('show'); activeId = null; }
  function showTip(id) {
    const c = candles.get(id);
    if (!c) return;
    activeId = id;
    tipWho.textContent = c.note.name;
    tipWhat.textContent = c.note.text;
    tip.classList.add('show');
  }
  function placeTip() {
    if (!activeId) return;
    const c = candles.get(activeId);
    if (!c) return hideTip();
    const v = new THREE.Vector3();
    c.group.getWorldPosition(v);
    v.y += c.H * Math.max(0.08, progress(c.note)) + 0.42;
    v.project(camera);
    tip.style.left = ((v.x * 0.5 + 0.5) * innerWidth) + 'px';
    tip.style.top = ((-v.y * 0.5 + 0.5) * innerHeight) + 'px';
  }

  // ---------- выбор места и срока ----------
  let selectedSpot = null, hoverSpot = null, selectedDays = FREE_DAYS;
  const zoneBtns = [...document.querySelectorAll('#zones button')];

  function dayWord(n) {
    const m = n % 100, k = n % 10;
    if (m >= 11 && m <= 14) return 'дней';
    return k === 1 ? 'день' : (k >= 2 && k <= 4 ? 'дня' : 'дней');
  }
  function spotCost(i) {
    const idx = i === undefined ? selectedSpot : i;
    return idx == null ? 0 : ZONES[SPOTS[idx].zone].cost;
  }
  function dayCost(d) { return Math.max(0, d - FREE_DAYS) * DAY_COST; }
  function totalCost() { return spotCost() + dayCost(selectedDays); }

  function maxDays() {
    const left = getSpirits() - spotCost();
    return Math.min(MAX_DAYS, Math.max(FREE_DAYS, FREE_DAYS + Math.floor(Math.max(0, left) / DAY_COST)));
  }

  function updateDays() {
    const mx = maxDays();
    daysInput.max = String(mx);
    selectedDays = Math.min(mx, Math.max(MIN_DAYS, selectedDays));
    daysInput.value = String(selectedDays);
    daysLabel.textContent = selectedDays + ' ' + dayWord(selectedDays);
    costLabel.textContent = totalCost() + ' духов';
  }

  function updatePlace() {
    placeName.textContent = selectedSpot == null
      ? 'любое'
      : ZONES[SPOTS[selectedSpot].zone].name + ' · ' + ZONES[SPOTS[selectedSpot].zone].cost;
    const zone = selectedSpot == null ? -1 : SPOTS[selectedSpot].zone;
    zoneBtns.forEach(b => b.classList.toggle('on', Number(b.dataset.zone) === zone));
    if (selectedSpot != null) {
      const s = SPOTS[selectedSpot];
      marker.position.set(s.x, s.y + 0.095, s.z);
      markerGlow.position.set(s.x, s.y + 0.30, s.z);
    }
    updateDays();
  }

  daysInput.addEventListener('input', () => {
    selectedDays = Number(daysInput.value);
    updateDays();
    if (A.audio) A.audio.tick(0.03);
  });

  zoneBtns.forEach(b => b.addEventListener('click', () => {
    const zone = Number(b.dataset.zone), used = usedSpots();
    const i = SPOTS.findIndex((s, k) => s.zone === zone && !used.has(k));
    if (i < 0) { flash('зона занята'); return; }
    selectSpot(i);
  }));

  function selectSpot(i) {
    if (i == null) {
      selectedSpot = null;
      updatePlace();
      return;
    }
    if (usedSpots().has(i)) return;
    selectedSpot = i;
    updatePlace();
    const need = totalCost() - getSpirits();
    if (need > 0) flash('нужно ещё ' + need + ' духов — станцуй с бубном');
    if (A.audio) A.audio.tick(0.05);
  }
  updatePlace();

  // ---------- отправка ----------
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const text = noteInput.value.trim();
    if (!text) {
      noteInput.focus();
      return;
    }
    const name = nameInput.value.trim().slice(0, 20) || 'аноним';
    const used = usedSpots();

    let spot = selectedSpot;
    if (spot != null && used.has(spot)) spot = null;
    if (spot == null) spot = autoSpot(used);

    const zoneCost = spot == null ? 0 : ZONES[SPOTS[spot].zone].cost;
    const cost = dayCost(selectedDays) + zoneCost;
    const left = getSpirits() - cost;
    if (left < 0) {
      flash('не хватает ' + (-left) + ' духов — станцуй с бубном');
      if (A.audio) A.audio.rattle(0.08);
      return;
    }

    const id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2))
      .replace(/-/g, '').slice(0, 12);

    try {
      const r = await fetch(DB + '/notes/' + id + '.json', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name, text, days: selectedDays,
          spot: spot == null ? -1 : spot,
          createdAt: { '.sv': 'timestamp' }
        })
      });
      if (!r.ok) { flash('камень не принял записку'); return; }

      setSpirits(left);
      noteInput.value = '';
      noteInput.blur();
      selectedSpot = null;
      updatePlace();
      closeForm();
      if (A.audio) A.audio.drum(0.34, 0.9);
      await load();
      showTip(id);
      pinUntil = Date.now() + 6000;
      flash('свечка занялась');
    } catch (_) {
      flash('нет связи с камнем');
    }
  });

  // ---------- управление ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const bodies = [];
    candles.forEach(c => bodies.push(c.body));
    if (bodies.length) {
      const hit = ray.intersectObjects(bodies, false);
      if (hit.length) return { kind: 'candle', id: hit[0].object.userData.id };
    }
    const sh = ray.intersectObjects(socketMeshes, false);
    if (sh.length) return { kind: 'spot', spot: sh[0].object.userData.spot };
    return null;
  }

  function candleAtSpot(i) {
    let found = null;
    candles.forEach(c => { if (c.spot === i) found = c; });
    return found;
  }

  let dragging = false, moved = false, lastX = 0, lastY = 0;

  renderer.domElement.addEventListener('pointerdown', e => {
    dragging = true; moved = false; lastX = e.clientX; lastY = e.clientY;
  });

  addEventListener('pointermove', e => {
    if (dragging) {
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      theta -= dx * 0.0052;
      phi = Math.max(0.26, Math.min(1.36, phi - dy * 0.0042));
      lastX = e.clientX; lastY = e.clientY;
      return;
    }

    const p = pick(e);
    hoverSpot = null;
    if (p && p.kind === 'candle') {
      renderer.domElement.style.cursor = 'pointer';
      showTip(p.id);
    } else {
      if (p && p.kind === 'spot' && !usedSpots().has(p.spot)) {
        hoverSpot = p.spot;
        renderer.domElement.style.cursor = 'pointer';
      } else {
        renderer.domElement.style.cursor = 'grab';
      }
      if (Date.now() > pinUntil) hideTip();
    }
  });

  addEventListener('pointerup', e => {
    if (dragging && !moved) {
      const p = pick(e);
      if (p && p.kind === 'candle') {
        showTip(p.id);
        pinUntil = Date.now() + 6000;
      } else if (p && p.kind === 'spot') {
        if (!usedSpots().has(p.spot)) selectSpot(p.spot); else {
          const c = candleAtSpot(p.spot);
          if (c) { showTip(c.note.id); pinUntil = Date.now() + 6000; }
        }
      } else {
        selectSpot(null);
        pinUntil = 0;
        hideTip();
      }
    }
    dragging = false;
  });

  addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!formModal.hidden) { closeForm(); return; }
    selectSpot(null);
    pinUntil = 0;
    hideTip();
    noteInput.blur();
    nameInput.blur();
  });

  renderer.domElement.addEventListener('wheel', e => {
    radius = Math.max(9, Math.min(36, radius + e.deltaY * 0.012));
  }, { passive: true });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });

  // ---------- форма / звук / игра ----------
  function openForm() {
    formModal.hidden = false;
    updateDays();
    if (A.audio) A.audio.start();
  }
  function closeForm() {
    formModal.hidden = true;
    noteInput.blur();
  }
  $('startForm').addEventListener('click', openForm);
  $('closeForm').addEventListener('click', closeForm);
  formModal.addEventListener('pointerdown', e => { if (e.target === formModal) closeForm(); });

  function paintSound() {
    const on = A.audio && A.audio.enabled;
    soundBtn.classList.toggle('off', !on);
    soundBtn.title = on ? 'звук включён' : 'звук выключен';
  }
  paintSound();
  soundBtn.addEventListener('click', () => {
    if (A.audio) A.audio.toggle();
    paintSound();
  });

  $('dance').addEventListener('click', () => {
    if (A.audio) A.audio.start();
    if (A.game) A.game.open();
  });

  // ---------- кадр ----------
  const clock = new THREE.Clock();
  let tGlobal = 0;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    tGlobal += dt;
    const t = tGlobal;

    const gameOpen = !$('game').hidden;
    if (!dragging && !gameOpen) theta += dt * 0.03;

    camera.position.set(
      radius * Math.sin(phi) * Math.sin(theta),
      radius * Math.cos(phi) + 0.7,
      radius * Math.sin(phi) * Math.cos(theta)
    );
    camera.lookAt(0, 1.0, 0);

    updateCandles(t, dt);

    const sp = sparkGeo.attributes.position.array;
    for (let i = 0; i < sparkCount; i++) {
      sp[i * 3 + 1] += sparkSpeed[i] * dt * 60;
      sp[i * 3] += Math.sin(t * 0.8 + i) * dt * 0.03;
      if (sp[i * 3 + 1] > 10) {
        sp[i * 3 + 1] = 0;
        sp[i * 3] = A.rand(-5.2, 5.2);
        sp[i * 3 + 2] = A.rand(-5.2, 5.2);
      }
    }
    sparkGeo.attributes.position.needsUpdate = true;

    const fp = flyGeo.attributes.position.array;
    for (let i = 0; i < flyCount; i++) {
      const s = flySeed[i];
      s.a += s.sp * dt * 0.25;
      fp[i * 3] = Math.cos(s.a) * s.r + Math.sin(t * 0.9 + s.ph) * 0.5;
      fp[i * 3 + 1] = s.h + Math.sin(t * 0.7 + s.ph * 2) * 0.35;
      fp[i * 3 + 2] = Math.sin(s.a) * s.r + Math.cos(t * 0.8 + s.ph) * 0.5;
    }
    flyGeo.attributes.position.needsUpdate = true;

    mists.forEach(s => {
      s.userData.a += s.userData.sp * dt;
      s.position.x = Math.cos(s.userData.a) * s.userData.r;
      s.position.z = Math.sin(s.userData.a) * s.userData.r;
    });

    fireLight.intensity = 0.28 + Math.sin(t * 6.2) * 0.04 + Math.sin(t * 11.7) * 0.025;
    moonSprite.material.rotation = Math.sin(t * 0.05) * 0.02;
    constellations.forEach(c => {
      const k = 0.72 + 0.28 * Math.sin(t * 0.32 + c.phase);
      c.line.material.opacity = 0.07 + 0.04 * k;
      c.dots.material.opacity = 0.19 + 0.1 * k;
    });

    const sIdx = selectedSpot != null ? selectedSpot : hoverSpot;
    if (sIdx != null && SPOTS[sIdx] && !usedSpots().has(sIdx)) {
      const s = SPOTS[sIdx];
      marker.position.set(s.x, s.y + 0.095, s.z);
      markerGlow.position.set(s.x, s.y + 0.31, s.z);
      const pulse = 0.5 + 0.5 * Math.sin(t * 3.4);
      marker.material.opacity = selectedSpot != null ? 0.5 : 0.16 + pulse * 0.16;
      markerGlow.material.opacity = selectedSpot != null ? 0.5 : 0.18 + pulse * 0.16;
    } else {
      marker.material.opacity = 0;
      markerGlow.material.opacity = 0;
    }

    placeTip();
    renderer.render(scene, camera);
  }

  load();
  setInterval(() => { if (!document.hidden) load(); }, 45000);
  addEventListener('focus', load);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  animate();
})();

