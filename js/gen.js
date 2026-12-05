(function () {
  const A = window.ALTAR = window.ALTAR || {};

  A.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  A.rand = (a, b) => a + Math.random() * (b - a);

  A.hash = function (s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  A.mulberry32 = function (a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  A.noise3 = function (x, y, z) {
    return Math.sin(x * 1.7 + y * 2.3) * Math.cos(z * 1.9 + x * 0.7) * 0.5
         + Math.sin(y * 3.1 + z * 2.7) * 0.3
         + Math.cos(x * 4.3 - z * 3.1) * 0.2;
  };

  A.radialTexture = function (stops, size) {
    size = size || 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(s => g.addColorStop(s[0], s[1]));
    x.fillStyle = g;
    x.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  };

  // мягкий силуэт пламени без жёстких граней
  A.flameTexture = function () {
    const w = 128, h = 192;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const x = c.getContext('2d');
    function body(inset, grad) {
      x.beginPath();
      x.moveTo(64, 12 + inset);
      x.bezierCurveTo(80, 58, 112 - inset, 96, 106 - inset, 138);
      x.bezierCurveTo(102, 172, 82, 186 - inset, 64, 186 - inset);
      x.bezierCurveTo(46, 186 - inset, 26, 172, 22 + inset, 138);
      x.bezierCurveTo(16 + inset, 96, 48, 58, 64, 12 + inset);
      x.closePath();
      x.fillStyle = grad;
      x.fill();
    }
    const warm = x.createLinearGradient(0, 186, 0, 12);
    warm.addColorStop(0, 'rgba(255,96,12,0)');
    warm.addColorStop(0.10, 'rgba(255,108,18,.55)');
    warm.addColorStop(0.36, 'rgba(255,150,38,.88)');
    warm.addColorStop(0.68, 'rgba(255,208,104,.82)');
    warm.addColorStop(1, 'rgba(255,246,200,0)');
    x.save();
    x.filter = 'blur(7px)';
    body(0, warm);
    x.restore();
    const core = x.createLinearGradient(0, 176, 0, 84);
    core.addColorStop(0, 'rgba(255,232,160,0)');
    core.addColorStop(0.30, 'rgba(255,248,214,.92)');
    core.addColorStop(0.75, 'rgba(255,255,245,.88)');
    core.addColorStop(1, 'rgba(255,255,255,0)');
    x.save();
    x.filter = 'blur(4px)';
    body(38, core);
    x.restore();
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  };

  // хвоя: множество мелких иголок — тёмные штрихи на светлом фоне
  A.needleTexture = function () {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    // светлый фон — основа листвы
    ctx.fillStyle = '#b8c4a0';
    ctx.fillRect(0, 0, size, size);
    // мелкие тёмные иголки
    const rr = A.mulberry32(777);
    ctx.strokeStyle = 'rgba(20, 40, 24, 0.85)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 1400; i++) {
      const x = rr() * size, y = rr() * size;
      const a = rr() * Math.PI;
      const len = 4 + rr() * 6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };

  // шероховатая кора/листва: нейтральный шум, чтобы узор лёг поверх цветов вершин
  A.barkTexture = function () {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const grain = A.noise3(x * 0.35, y * 0.04, 2.1) * 0.5 + 0.5;
        const blotch = A.noise3(x * 0.06, y * 0.06, 5.3) * 0.5 + 0.5;
        const v = Math.round((0.42 + grain * 0.38 + blotch * 0.20) * 255);
        const i = (y * size + x) * 4;
        img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };

  A.tex = {
    glow: A.radialTexture([[0, 'rgba(255,236,190,1)'], [0.2, 'rgba(255,166,80,.72)'], [1, 'rgba(255,110,30,0)']]),
    ember: A.radialTexture([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,190,120,.55)'], [1, 'rgba(255,140,60,0)']]),
    mist: A.radialTexture([[0, 'rgba(150,168,190,.5)'], [0.5, 'rgba(110,128,150,.18)'], [1, 'rgba(80,95,115,0)']]),
    bark: A.barkTexture(),
    needle: A.needleTexture()
  };
  A.tex.flame = A.flameTexture();

  // воск: костяной, медовый, сальный, охра, зелёный, сизый
  A.WAX = [
    0xf3e7c9, 0xe9d6a6, 0xddc088, 0xcda86c, 0xc29354, 0xb87a4e,
    0xa75f43, 0x9a5f5f, 0x8d6d7a, 0x9a9364, 0x7f8a68, 0x8c99a2,
    0xd9c9ab, 0xe6cfa0, 0xbfa072
  ];

  // Собирает свечку: своя высота, толщина, кривизна, цвет.
  A.buildCandle = function (note) {
    const seed = A.hash(String(note && note.id != null ? note.id : 'preview'));
    const rr = A.mulberry32(seed);

    const H = 1.2;
    const R = 0.145 + rr() * 0.075;

    const baseCol = new THREE.Color(A.WAX[(seed >>> 7) % A.WAX.length]);
    baseCol.offsetHSL((rr() - 0.5) * 0.035, (rr() - 0.5) * 0.09, (rr() - 0.5) * 0.05);

    const wob1 = rr() * 6.28, wob2 = rr() * 6.28;
    const wob = 0.018 + rr() * 0.05;
    const taper = 0.8 + rr() * 0.2;
    const lean = (rr() - 0.5) * 0.5;
    const leanA = rr() * 6.28;

    const pts = [];
    const N = 18;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      let rad = R * (1 + 0.05 * Math.sin(t * Math.PI));
      rad *= 1 + wob * Math.sin(t * 6.1 + wob1) + wob * 0.5 * Math.sin(t * 11.3 + wob2);
      rad *= 1 - (1 - taper) * t;
      pts.push(new THREE.Vector2(Math.max(0.05, rad), t * H));
    }
    const rTop = Math.max(0.05, pts[pts.length - 1].x);

    // закрытая, чуть вдавленная вершина — свечка не полая
    pts.push(new THREE.Vector2(rTop * 0.78, H - 0.018));
    pts.push(new THREE.Vector2(rTop * 0.42, H - 0.04));
    pts.push(new THREE.Vector2(rTop * 0.13, H - 0.052));
    pts.push(new THREE.Vector2(0.006, H - 0.055));

    const geo = new THREE.LatheGeometry(pts, 26);

    // лёгкая эллиптичность и кособокость
    const sx = 0.9 + rr() * 0.2;
    const sz = 0.9 + rr() * 0.2;
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setX(i, pos.getX(i) * sx);
      pos.setZ(i, pos.getZ(i) * sz);
    }

    const base = Float32Array.from(pos.array);
    const count = pos.count;
    const ang = new Float32Array(count);
    const hh = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      ang[i] = Math.atan2(base[i * 3 + 2], base[i * 3]);
      hh[i] = base[i * 3 + 1] / H;
    }

    const mat = new THREE.MeshStandardMaterial({
      color: baseCol, roughness: 0.7, metalness: 0.02,
      emissive: baseCol, emissiveIntensity: 0.035
    });

    const group = new THREE.Group();
    const body = new THREE.Mesh(geo, mat);
    body.frustumCulled = false;
    group.add(body);

    const puddleMat = new THREE.MeshStandardMaterial({
      color: baseCol.clone().multiplyScalar(0.82),
      roughness: 0.85, metalness: 0.02
    });
    // лужица — низкий купол, а не плоский блин с жёсткой кромкой
    const puddle = new THREE.Mesh(new THREE.SphereGeometry(1, 26, 10), puddleMat);
    puddle.position.y = 0.004;
    group.add(puddle);

    const dripMat = new THREE.MeshStandardMaterial({
      color: baseCol.clone().multiplyScalar(0.94),
      roughness: 0.72, metalness: 0.02
    });
    const dripGeo = new THREE.SphereGeometry(1, 8, 6);
    const drips = [];
    for (let k = 0; k < 3; k++) {
      const d = new THREE.Mesh(dripGeo, dripMat);
      d.userData.a = rr() * 6.28;
      d.userData.k = k;
      d.userData.r = 0.86 + rr() * 0.24;
      group.add(d);
      drips.push(d);
    }

    const wick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.011, 0.011, 0.095, 6),
      new THREE.MeshBasicMaterial({ color: 0x140f0a })
    );
    group.add(wick);

    const flame = new THREE.Group();
    const outer = new THREE.Sprite(new THREE.SpriteMaterial({
      map: A.tex.flame, color: 0xff8a2a, transparent: true, opacity: 0.88,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    outer.scale.set(0.23, 0.35, 1);
    outer.position.y = 0.175;
    outer.renderOrder = 3;
    flame.add(outer);
    const inner = new THREE.Sprite(new THREE.SpriteMaterial({
      map: A.tex.flame, color: 0xfff2c8, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    inner.scale.set(0.115, 0.21, 1);
    inner.position.y = 0.105;
    inner.renderOrder = 4;
    flame.add(inner);
    group.add(flame);

    return {
      group, body, geo, base, ang, hh, H, R, mat, color: baseCol,
      puddle, drips, wick, flame, outer, inner,
      seed, lean, leanA, phase: rr() * 12, melt: -1
    };
  };

  // Деформация воска по мере горения
  function deform(c, melt, p) {
    p = (p == null) ? (1 - melt) : p;
    const arr = c.geo.attributes.position.array;
    const leanX = Math.cos(c.leanA) * c.lean;
    const leanZ = Math.sin(c.leanA) * c.lean;
    const seedShift = c.seed % 9;
    // раздутие верха живёт, только пока ствол выше своей ширины: у последнего
    // огрызка заваливаться уже нечему, иначе воск превращается в блин с воронкой
    const stem = A.clamp((p * c.H / c.R - 0.7) / 0.75, 0, 1);
    const flare = melt * stem;
    for (let i = 0; i < c.hh.length; i++) {
      const t = c.hh[i];
      let k = (t - 0.34) / 0.66;
      k = k < 0 ? 0 : k > 1 ? 1 : k;
      const soft = k * k;
      const a = c.ang[i];
      const bulge = 1 + flare * soft * (0.38 + 0.26 * Math.sin(a * 3 + seedShift));
      arr[i * 3] = c.base[i * 3] * bulge + flare * soft * 0.42 * leanX;
      arr[i * 3 + 1] = c.base[i * 3 + 1] * p;
      arr[i * 3 + 2] = c.base[i * 3 + 2] * bulge + flare * soft * 0.42 * leanZ;
    }
    c.geo.attributes.position.needsUpdate = true;
    c.geo.computeVertexNormals();
    c.melt = melt;
  }

  // p — остаток жизни 0..1, t — время для мерцания
  A.candleUpdate = function (c, p, t) {
    p = A.clamp(p, 0.05, 1);
    const melt = 1 - p;

    // Масштабируем высоту через геометрию, а не через scale (scale не отображается)
    const arr = c.geo.attributes.position.array;
    for (let i = 0; i < c.hh.length; i++) {
      arr[i * 3 + 1] = c.base[i * 3 + 1] * p;
    }
    c.geo.attributes.position.needsUpdate = true;
    if (c.melt < 0 || Math.abs(melt - c.melt) > 0.006) deform(c, melt, p);

    const top = c.H * p;
    const flick = 0.92
      + Math.sin(t * 9 + c.phase) * 0.055
      + Math.sin(t * 17 + c.phase * 2.1) * 0.03;

    c.wick.position.y = top - 0.006;
    c.flame.position.y = top + 0.024;
    c.flame.scale.set(
      flick * (0.94 + 0.06 * Math.sin(t * 5.1 + c.phase)),
      flick * (1.02 + 0.1 * melt),
      flick * (0.94 + 0.06 * Math.cos(t * 4.7 + c.phase))
    );
    c.flame.rotation.z = Math.sin(t * 7.3 + c.phase) * 0.045
      + Math.sin(t * 13.1 + c.phase * 1.7) * 0.015;
    c.flame.rotation.x = Math.cos(t * 5.9 + c.phase * 1.3) * 0.035;

    // на огрызке капать уже не с чего: иначе потёки торчат из воска шипами
    const stem = Math.max(0, Math.min(1, (p * c.H / c.R - 0.7) / 0.75));
    c.drips.forEach(d => {
      const len = Math.min(0.11, 0.03 + 0.075 * melt) * (0.7 + 0.3 * p) * stem;
      d.visible = melt > 0.12 && len > 0.009;
      if (!d.visible) return;
      const a = d.userData.a;
      const rad = c.R * d.userData.r * (1 + melt * 0.18);
      // капля висит на боку ствола и никогда не вылезает выше его вершины
      const y = Math.max(len * 0.8, Math.min(top * 0.72, top - len * 0.9));
      d.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
      d.scale.set(0.028, len, 0.028);
    });

    const pr = Math.min(0.34, c.R * (1.4 + 2.6 * melt));
    c.puddle.scale.set(pr, 0.034, pr * 0.86);

    c.outer.material.opacity = (0.78 + 0.16 * p) * flick;
    c.inner.material.opacity = (0.86 + 0.12 * p) * flick;
    c.mat.emissiveIntensity = 0.03 + 0.03 * p;
  };
})();
