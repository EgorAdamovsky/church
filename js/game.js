(function () {
    const A = window.ALTAR;
    const S = window.ALTAR_STRINGS;
    const G = S.game;
    const overlay = document.getElementById('game');
    const canvas = document.getElementById('shaman');
    const g = canvas.getContext('2d');
    const scoreEl = document.getElementById('gScore');
    const comboEl = document.getElementById('gCombo');
    const bestEl = document.getElementById('gBest');
    const bankedEl = document.getElementById('gBanked');
    const result = document.getElementById('gOverlay');
    const startBtn = document.getElementById('gStart');
    const leaveBtn = document.getElementById('gLeave');
    const bankBtn = document.getElementById('gBank');
    const titleEl = document.getElementById('gTitle');
    const hintEl = document.getElementById('gHint');

    const W = canvas.width, H = canvas.height, CX = W / 2;
    const GROUND = 468;            // линия камня, на которой стоят ноги
    const BEAT = 60000 / 84;       // тот же шаг, что у барабанного трека (84 удара)
    const MAX_RUNES = 7;
    const HIT_R = 64;
    const DRUM_X = 632, DRUM_Y = GROUND - 62, DRUM_R = 44;

    // семь мест вокруг шамана: ни одно кольцо не заходит ни на фигуру,
    // ни на бубен, ни на соседнюю руну
    const SLOTS = [
        {x: 120, y: 190}, {x: 120, y: 350},
        {x: 262, y: 74}, {x: 440, y: 52}, {x: 618, y: 74},
        {x: 760, y: 190}, {x: 760, y: 350}
    ];

    // знаки рун: только ломаные линии
    const GLYPHS = [
        [[0, -0.52], [0.26, -0.26], [-0.26, 0], [0.26, 0.26], [0, 0.52]],
        [[0, -0.52], [0, 0.52], [-0.34, -0.12], [0, 0.06], [0.34, -0.12]],
        [[0, -0.5], [-0.36, 0.44], [0.36, 0.44], [0, -0.5]],
        [[-0.32, -0.44], [0.32, 0.44], [-0.32, 0.44], [0.32, -0.44]],
        [[-0.34, 0.3], [0, -0.46], [0.34, 0.3], [-0.34, 0.3]],
        [[0, -0.52], [0, 0.1], [-0.32, -0.16], [0, 0.1], [0.32, -0.16], [0, 0.52]],
        [[-0.3, -0.34], [0.3, -0.34], [0, 0.44], [-0.3, -0.34]],
        [[-0.26, -0.44], [-0.26, 0.44], [0.28, -0.44], [0.28, 0.44]]
    ];

    const rr = A.mulberry32 ? A.mulberry32(4211) : Math.random;

    let mode = 'idle';
    let score = 0, combo = 0, banked = 0, best = 0;
    try {
        best = parseInt(localStorage.getItem('altar.bestCombo') || '0', 10) || 0;
    } catch (_) {
        best = 0;
    }

    let runes = [], shards = [], shocks = [], bursts = [], pops = [];
    let startedAt = 0, hitAt = -9999, missAt = -9999, bankAt = -9999, lastBank = 0;
    let shake = 0, comboAt = -9999, hintUntil = 0, lastHitSlot = -1;
    let raf = 0, lastFrame = 0, lastBeat = -1;

    // ---------- постоянная сцена ----------
    const STARS = [];
    const DUST = [];
    const RIDGE = [];
    (function buildScene() {
        for (let i = 0; i < 74; i++) {
            STARS.push({
                x: rr() * W,
                y: 14 + rr() * 232,
                r: 0.7 + rr() * 1.5,
                a: 0.18 + rr() * 0.5,
                ph: rr() * 6.28
            });
        }
        for (let i = 0; i < 54; i++) {
            DUST.push({
                x: rr() * W,
                y: 60 + rr() * (H - 120),
                r: 0.6 + rr() * 1.8,
                ph: rr() * 6.28,
                sp: 0.1 + rr() * 0.28
            });
        }
        // стена леса за ареной: сплошной рваный край, без просветов
        let y = 286;
        for (let x = -20; x <= W + 20; x += 26) {
            y = Math.max(238, Math.min(332, y + (rr() - 0.5) * 56));
            RIDGE.push({x, y});
        }
    })();

    function paintStats() {
        scoreEl.textContent = String(score);
        comboEl.textContent = String(combo);
        bestEl.textContent = S.format(G.best, {n: best});
        bankedEl.textContent = S.format(G.banked, {n: banked});
        bankBtn.disabled = mode !== 'play' || score <= 0;
    }

    function showResult(kind, gained) {
        result.hidden = false;
        if (kind === 'banked') {
            titleEl.textContent = G.bankedTitle;
            hintEl.textContent = S.format(G.bankedHint, {n: gained, best: best});
        } else {
            titleEl.textContent = G.emptyTitle;
            hintEl.textContent = G.emptyHint;
        }
        startBtn.textContent = G.again;
        leaveBtn.textContent = G.leave;
        startBtn.focus({preventScroll: true});
    }

    function banked_(n) {
        if (n <= 0) return 0;
        banked += n;
        lastBank = n;
        if (A.addSpirits) A.addSpirits(n);
        if (A.syncBalance) A.syncBalance();
        if (A.audio) {
            A.audio.drum(0.34, 1.05);
            A.audio.rattle(0.06);
        }
        return n;
    }

    function wipe() {
        runes = [];
        shards = [];
        shocks = [];
        bursts = [];
        pops = [];
        shake = 0;
        hitAt = missAt = -9999;
        lastHitSlot = -1;
    }

    function open() {
        overlay.hidden = false;
        mode = 'play';
        score = 0;
        combo = 0;
        banked = 0;
        lastBank = 0;
        startedAt = performance.now();
        hintUntil = startedAt + 4600;
        lastBeat = -1;
        wipe();
        result.hidden = true;
        if (A.audio) {
            A.audio.start();
            A.audio.gameMode(true);
        }
        paintStats();
        canvas.focus({preventScroll: true});
        if (!raf) raf = requestAnimationFrame(loop);
    }

    function startRun() {
        mode = 'play';
        score = 0;
        combo = 0;
        lastBank = 0;
        startedAt = performance.now();
        lastBeat = -1;
        wipe();
        result.hidden = true;
        paintStats();
        if (A.audio) {
            A.audio.start();
            A.audio.drum(0.26, 1);
        }
        if (!raf) raf = requestAnimationFrame(loop);
    }

    function bank() {
        if (mode !== 'play') return;
        const gained = score;
        mode = 'idle';
        score = 0;
        combo = 0;
        wipe();
        bankAt = performance.now();
        banked_(gained);
        showResult(gained > 0 ? 'banked' : 'empty', gained);
        paintStats();
    }

    function close() {
        if (mode === 'play' && score > 0) banked_(score);
        score = 0;
        combo = 0;
        overlay.hidden = true;
        result.hidden = true;
        mode = 'idle';
        wipe();
        if (raf) {
            cancelAnimationFrame(raf);
            raf = 0;
        }
        if (A.audio) {
            A.audio.gameMode(false);
            A.audio.tick(0.05);
        }
        paintStats();
    }

    function difficulty(now) {
        const el = Math.max(0, (now - startedAt) / 1000);
        return Math.max(1500, 2950 - el * 16);
    }

    function ignite(now) {
        if (runes.length >= MAX_RUNES) return;
        const used = {};
        runes.forEach(function (r) {
            used[r.slot] = true;
        });
        const free = [];
        for (let i = 0; i < SLOTS.length; i++) {
            if (!used[i]) free.push(i);
        }
        if (!free.length) return;
        const slot = free[(Math.random() * free.length) | 0];
        const big = Math.random() < 0.14;
        runes.push({
            slot: slot,
            born: now,
            life: difficulty(now) * (big ? 0.9 : 1),
            glyph: (Math.random() * GLYPHS.length) | 0,
            rot: (Math.random() - 0.5) * 0.3,
            big: big,
            seed: Math.random()
        });
    }

    function tapAt(px, py) {
        if (mode !== 'play') return;
        let idx = -1, bestD = 1e9;
        for (let i = 0; i < runes.length; i++) {
            const p = SLOTS[runes[i].slot];
            const rad = HIT_R * (runes[i].big ? 1.08 : 1);
            const d = Math.hypot(p.x - px, p.y - py);
            if (d < rad && d < bestD) {
                idx = i;
                bestD = d;
            }
        }
        const now = performance.now();
        if (idx < 0) {
            shake = Math.min(shake, 2);
            if (A.audio) A.audio.drum(0.08, 0.52);
            return;
        }
        hitRune(idx, now);
    }

    function hitRune(idx, now) {
        const r = runes.splice(idx, 1)[0];
        const p = SLOTS[r.slot];
        combo++;
        if (combo > best) {
            best = combo;
            try {
                localStorage.setItem('altar.bestCombo', String(best));
            } catch (_) {
            }
        }
        const gain = r.big ? 3 : 1 + Math.min(2, Math.floor(combo / 8));
        score += gain;
        hitAt = now;
        comboAt = now;
        lastHitSlot = r.slot;
        shake = Math.max(shake, r.big ? 16 : 10);

        shocks.push({x: p.x, y: p.y, born: now, big: r.big});
        bursts.push({x: p.x, y: p.y, born: now, big: r.big});
        pops.push({x: p.x, y: p.y, born: now, gain: gain});
        const sparks = r.big ? 34 : 22;
        for (let i = 0; i < sparks; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 1.2 + Math.random() * (r.big ? 7.5 : 5.5);
            shards.push({
                x: p.x, y: p.y,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp - 0.9,
                rot: Math.random() * 6.28,
                spin: (Math.random() - 0.5) * 0.5,
                born: now,
                life: 420 + Math.random() * 420,
                color: i % 5 === 0 ? '#fff6dd' : (i % 2 ? '#ffcf8a' : '#8ff6ff'),
                big: r.big
            });
        }
        if (A.audio) {
            A.audio.drum((r.big ? 0.36 : 0.28) + Math.min(0.1, combo * 0.004), 1.1 + Math.random() * 0.1);
            if (r.big || combo % 6 === 0) A.audio.rattle(0.075);
            if (r.big) A.audio.flute(293.7, 0.7, 0.045);
        }
        paintStats();
        hintUntil = 0;
    }

    function strikeSoonest() {
        if (mode !== 'play' || !runes.length) return;
        let idx = 0, left = 1e9;
        for (let i = 0; i < runes.length; i++) {
            const t = runes[i].born + runes[i].life;
            if (t < left) {
                left = t;
                idx = i;
            }
        }
        hitRune(idx, performance.now());
    }

    function loop(now) {
        raf = requestAnimationFrame(loop);
        const dt = lastFrame ? Math.min(48, now - lastFrame) : 16;
        lastFrame = now;

        const bi = Math.floor(now / BEAT);
        if (bi !== lastBeat) {
            lastBeat = bi;
            if (mode === 'play') {
                if (A.audio && A.audio.pulse) A.audio.pulse(bi, combo);
                const el = (now - startedAt) / 1000;
                // руны рождаются ровно на удар бубна; к середине забега — чаще
                const every = el < 20 ? 2 : 1;
                if (bi % every === 0) {
                    ignite(now);
                    if (el > 40 && Math.random() < 0.35) ignite(now);
                }
            }
        }

        if (mode === 'play') {
            for (let i = runes.length - 1; i >= 0; i--) {
                const r = runes[i];
                if (now - r.born > r.life) {
                    runes.splice(i, 1);
                    combo = 0;
                    missAt = now;
                    if (A.audio) {
                        A.audio.drum(0.1, 0.5);
                        A.audio.rattle(0.03);
                    }
                    paintStats();
                }
            }
        }

        shake = Math.max(0, shake - dt * 0.055);
        draw(now, dt);
    }

    // ---------- сцена ----------
    function draw(now, dt) {
        g.clearRect(0, 0, W, H);
        const bp = (now % BEAT) / BEAT;
        drawSky(now);
        drawRidge();
        drawTotem(72, 0.86, now);
        drawTotem(806, 0.78, now);
        drawFloor(now, bp);
        g.save();
        if (shake > 0.2) {
            g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        }
        drawRunes(now, bp);
        drawShaman(now, bp);
        drawEffects(now);
        drawDust(now);
        g.restore();
        drawMiss(now);
        drawBankFlash(now);
        drawHint(now);
    }

    function drawSky(now) {
        const sky = g.createLinearGradient(0, 0, 0, GROUND);
        sky.addColorStop(0, '#05060b');
        sky.addColorStop(0.5, '#0b0910');
        sky.addColorStop(0.82, '#12100f');
        sky.addColorStop(1, '#1c1209');
        g.fillStyle = sky;
        g.fillRect(0, 0, W, GROUND);

        for (let i = 0; i < STARS.length; i++) {
            const s = STARS[i];
            const tw = 0.6 + 0.4 * Math.sin(now / 900 + s.ph);
            g.fillStyle = 'rgba(226,238,255,' + (s.a * tw).toFixed(3) + ')';
            g.beginPath();
            g.arc(s.x, s.y, s.r, 0, 7);
            g.fill();
        }

        const halo = g.createRadialGradient(CX, 300, 40, CX, 330, 460);
        halo.addColorStop(0, 'rgba(255,146,64,.12)');
        halo.addColorStop(0.5, 'rgba(120,180,190,.04)');
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = halo;
        g.fillRect(0, 0, W, GROUND);
    }

    function drawRidge() {
        g.beginPath();
        g.moveTo(-20, GROUND - 40);
        for (let i = 0; i < RIDGE.length; i++) {
            g.lineTo(RIDGE[i].x, RIDGE[i].y);
        }
        g.lineTo(W + 20, GROUND - 40);
        g.closePath();
        g.fillStyle = '#080b0c';
        g.fill();
        // чуть более светлая полоса тумана у самой кромки леса
        const fog = g.createLinearGradient(0, 244, 0, 370);
        fog.addColorStop(0, 'rgba(120,140,160,.10)');
        fog.addColorStop(1, 'rgba(120,140,160,0)');
        g.fillStyle = fog;
        g.fillRect(0, 244, W, 126);
    }

    function drawTotem(x, scale, now) {
        const h = 250 * scale;
        g.save();
        g.translate(x, GROUND - 6);
        g.scale(scale, scale);
        g.fillStyle = '#150f0a';
        g.strokeStyle = 'rgba(255,180,110,.10)';
        g.lineWidth = 2;
        const stones = [
            [0, -30, 44, 32],
            [2, -96, 38, 40],
            [-2, -166, 32, 38],
            [1, -224, 24, 30]
        ];
        stones.forEach(function (s, i) {
            g.beginPath();
            g.moveTo(-s[2], s[1] + s[3] * 0.4);
            g.lineTo(-s[2] * 0.7, s[1] - s[3] * 0.6);
            g.lineTo(s[2] * 0.2, s[1] - s[3] * 0.8);
            g.lineTo(s[2], s[1] - s[3] * 0.2);
            g.lineTo(s[2] * 0.8, s[1] + s[3] * 0.7);
            g.lineTo(-s[2] * 0.3, s[1] + s[3] * 0.8);
            g.closePath();
            g.fillStyle = i % 2 ? '#171009' : '#1c140c';
            g.fill();
            g.stroke();
        });
        // холодная прожилка техники в верхнем камне
        const gl = 0.4 + 0.3 * Math.sin(now / 700 + x);
        g.strokeStyle = 'rgba(140,246,255,' + gl.toFixed(3) + ')';
        g.lineWidth = 2.4;
        g.shadowColor = 'rgba(90,240,255,.8)';
        g.shadowBlur = 10;
        g.beginPath();
        g.moveTo(-12, -238);
        g.lineTo(0, -224);
        g.lineTo(-10, -210);
        g.lineTo(8, -196);
        g.stroke();
        g.shadowBlur = 0;
        g.restore();
    }

    function drawFloor(now, bp) {
        const cy = GROUND + 46;
        g.save();
        g.beginPath();
        g.ellipse(CX, cy, 560, 168, 0, 0, 7);
        g.fillStyle = '#1a130d';
        g.fill();
        g.clip();

        const slab = g.createRadialGradient(CX, cy - 30, 60, CX, cy, 470);
        slab.addColorStop(0, '#3a2a1c');
        slab.addColorStop(0.4, '#271c13');
        slab.addColorStop(1, '#100c08');
        g.fillStyle = slab;
        g.fillRect(0, 0, W, H);

        // вырезанные кольца и радиальные швы камня
        for (let i = 1; i <= 5; i++) {
            g.strokeStyle = 'rgba(255,178,96,' + (0.13 - i * 0.017).toFixed(3) + ')';
            g.lineWidth = 3 - i * 0.3;
            g.beginPath();
            g.ellipse(CX, cy, i * 96, i * 27, 0, 0, 7);
            g.stroke();
        }
        for (let i = 0; i < 24; i++) {
            const a = (i / 24) * Math.PI * 2 + 0.12;
            const r0 = 150, r1 = 520;
            g.strokeStyle = i % 3 === 0 ? 'rgba(110,240,255,.10)' : 'rgba(255,170,90,.05)';
            g.lineWidth = i % 3 === 0 ? 2.2 : 1.4;
            g.beginPath();
            g.moveTo(CX + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.28);
            g.lineTo(CX + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.28);
            g.stroke();
        }

        // знаки по кольцу — как на настоящем каменном круге
        for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2 - 0.2;
            const x = CX + Math.cos(a) * 300;
            const y = cy + Math.sin(a) * 300 * 0.28;
            g.save();
            g.translate(x, y);
            g.rotate(a);
            g.strokeStyle = 'rgba(255,196,128,.22)';
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(-8, -7);
            g.lineTo(8, 0);
            g.lineTo(-8, 7);
            g.stroke();
            g.restore();
        }

        // удар бубна уходит кругами по камню
        g.strokeStyle = 'rgba(255,178,96,' + (0.3 * (1 - bp)).toFixed(3) + ')';
        g.lineWidth = 6;
        g.beginPath();
        g.ellipse(CX, cy, 120 + bp * 420, (120 + bp * 420) * 0.28, 0, 0, 7);
        g.stroke();
        g.strokeStyle = 'rgba(120,246,255,' + (0.16 * (1 - bp)).toFixed(3) + ')';
        g.lineWidth = 2.4;
        g.beginPath();
        g.ellipse(CX, cy, 90 + bp * 300, (90 + bp * 300) * 0.28, 0, 0, 7);
        g.stroke();

        // свет от бубна ложится на пол
        const warm = g.createRadialGradient(DRUM_X, DRUM_Y + 40, 20, DRUM_X, DRUM_Y + 40, 240);
        warm.addColorStop(0, 'rgba(255,150,70,.16)');
        warm.addColorStop(1, 'rgba(255,120,40,0)');
        g.fillStyle = warm;
        g.fillRect(0, 0, W, H);
        g.restore();

        // край плиты
        g.strokeStyle = 'rgba(255,180,110,.10)';
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(CX, cy, 560, 168, 0, Math.PI * 1.02, Math.PI * 1.98);
        g.stroke();
    }

    function drawDust(now) {
        for (let i = 0; i < DUST.length; i++) {
            const d = DUST[i];
            const x = d.x + Math.sin(now / 1900 + d.ph) * 14;
            const y = d.y + Math.cos(now / 2300 + d.ph) * 12;
            g.fillStyle = 'rgba(255,214,160,' + (0.05 + 0.06 * Math.sin(now / 640 + d.ph)).toFixed(3) + ')';
            g.beginPath();
            g.arc(x, y, d.r, 0, 7);
            g.fill();
        }
    }

    // ---------- руны ----------
    function drawRunes(now, bp) {
        for (let i = 0; i < runes.length; i++) {
            const r = runes[i];
            const p = SLOTS[r.slot];
            const age = (now - r.born) / r.life;
            const left = Math.max(0, 1 - age);
            const appear = Math.min(1, (now - r.born) / 120);
            const size = (r.big ? 1.12 : 1) * (0.62 + 0.38 * appear);
            const beatPulse = 0.84 + 0.16 * Math.cos(bp * Math.PI * 2 - r.seed * 6.28);
            const danger = left < 0.28;

            g.save();
            g.translate(p.x, p.y);

            // ореол
            const halo = g.createRadialGradient(0, 0, 6, 0, 0, 62 * size);
            halo.addColorStop(0, 'rgba(255,196,120,' + (0.26 * left * appear * beatPulse).toFixed(3) + ')');
            halo.addColorStop(0.42, 'rgba(120,240,255,' + (0.10 * left * appear).toFixed(3) + ')');
            halo.addColorStop(1, 'rgba(255,140,60,0)');
            g.fillStyle = halo;
            g.beginPath();
            g.arc(0, 0, 62 * size, 0, 7);
            g.fill();

            // рождение ровно в удар бубна
            const born = Math.max(0, 1 - (now - r.born) / 240);
            if (born > 0) {
                g.strokeStyle = 'rgba(190,255,255,' + (0.7 * born).toFixed(3) + ')';
                g.lineWidth = 4;
                g.beginPath();
                g.arc(0, 0, (18 + (1 - born) * 58) * size, 0, 7);
                g.stroke();
            }

            // каменное гнездо руны
            g.fillStyle = 'rgba(8,7,6,.5)';
            g.beginPath();
            g.arc(0, 0, 45 * size, 0, 7);
            g.fill();
            g.strokeStyle = 'rgba(112,90,62,' + (0.75 * appear).toFixed(3) + ')';
            g.lineWidth = 3;
            g.beginPath();
            g.arc(0, 0, 45 * size, 0, 7);
            g.stroke();

            // тающее кольцо
            g.strokeStyle = danger
                ? 'rgba(255,120,80,' + (0.95 * left).toFixed(3) + ')'
                : 'rgba(255,198,122,' + (0.9 * left).toFixed(3) + ')';
            g.lineWidth = r.big ? 6 : 5;
            g.beginPath();
            g.arc(0, 0, 45 * size, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
            g.stroke();

            if (r.big) {
                g.strokeStyle = 'rgba(255,226,160,' + (0.5 * appear).toFixed(3) + ')';
                g.lineWidth = 2;
                g.setLineDash([5, 7]);
                g.beginPath();
                g.arc(0, 0, 56 * size, 0, 7);
                g.stroke();
                g.setLineDash([]);
            }

            // знак
            g.save();
            g.rotate(r.rot);
            g.strokeStyle = r.big
                ? 'rgba(255,246,212,' + appear.toFixed(3) + ')'
                : 'rgba(196,255,252,' + (0.96 * appear).toFixed(3) + ')';
            g.lineWidth = r.big ? 8 : 6.5;
            g.lineCap = 'round';
            g.lineJoin = 'round';
            g.shadowColor = r.big ? 'rgba(255,220,140,1)' : 'rgba(90,240,255,.95)';
            g.shadowBlur = (r.big ? 28 : 20) * beatPulse;
            g.beginPath();
            GLYPHS[r.glyph].forEach(function (pt, k) {
                const x = pt[0] * 42 * size, y = pt[1] * 42 * size;
                if (k) g.lineTo(x, y);
                else g.moveTo(x, y);
            });
            g.stroke();
            g.shadowBlur = 0;
            g.restore();
            g.restore();
        }
    }

    // ---------- шаман ----------
    function drawShaman(now, bp) {
        const bob = Math.sin(bp * Math.PI) * 4;
        const sway = Math.sin(now / 1150) * 0.03;
        const step = Math.sin(now / (BEAT / 2));
        const strike = Math.max(0, 1 - (now - hitAt) / 180);
        const auto = bp < 0.18 ? 1 - bp / 0.18 : 0;
        const hit = Math.max(strike, auto * 0.55);
        const hipY = GROUND - 120 - bob * 0.35;

        // каменный круг, на котором он стоит, и тень от него
        g.save();
        g.beginPath();
        g.ellipse(CX, GROUND + 10, 168, 40, 0, 0, 7);
        const dais = g.createRadialGradient(CX, GROUND + 4, 20, CX, GROUND + 10, 168);
        dais.addColorStop(0, 'rgba(122,88,52,.5)');
        dais.addColorStop(0.7, 'rgba(48,34,20,.55)');
        dais.addColorStop(1, 'rgba(20,14,9,0)');
        g.fillStyle = dais;
        g.fill();
        g.strokeStyle = 'rgba(255,196,128,.16)';
        g.lineWidth = 2;
        g.stroke();
        g.restore();

        g.save();
        g.translate(CX, GROUND + 6);
        g.scale(1, 0.26);
        const sh = g.createRadialGradient(0, 0, 16, 0, 0, 120);
        sh.addColorStop(0, 'rgba(0,0,0,.86)');
        sh.addColorStop(0.5, 'rgba(0,0,0,.42)');
        sh.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = sh;
        g.beginPath();
        g.arc(0, 0, 120, 0, 7);
        g.fill();
        g.restore();

        drawLeg(-1, step, hipY);
        drawLeg(1, -step, hipY);

        g.save();
        g.translate(CX, hipY);
        g.rotate(sway);
        drawCloak(now, bp);
        drawArms(hit, hipY);
        drawHead(now, bp, hit);
        g.restore();

        drawDrum(now, hit);
    }

    function drawLeg(side, phase, hipY) {
        const lift = Math.max(0, phase) * 15;
        const footX = CX + side * 40;
        const footY = GROUND - 12 - lift;
        const kneeX = CX + side * 36;
        const kneeY = (hipY + footY) * 0.5 - lift * 0.35;

        g.lineCap = 'round';
        g.strokeStyle = '#1d1208';
        g.lineWidth = 27;
        g.beginPath();
        g.moveTo(CX + side * 20, hipY + 10);
        g.quadraticCurveTo(kneeX, kneeY, footX, footY - 6);
        g.stroke();
        g.strokeStyle = 'rgba(122,80,44,.5)';
        g.lineWidth = 17;
        g.beginPath();
        g.moveTo(CX + side * 20, hipY + 14);
        g.quadraticCurveTo(kneeX, kneeY + 2, footX, footY - 8);
        g.stroke();

        // обмотка у щиколотки
        g.strokeStyle = '#3b2513';
        g.lineWidth = 4;
        for (let i = 0; i < 3; i++) {
            g.beginPath();
            g.moveTo(footX - 14, footY - 24 + i * 7);
            g.lineTo(footX + 14, footY - 28 + i * 7);
            g.stroke();
        }

        // ступня, которая стоит на камне
        g.fillStyle = '#241708';
        g.beginPath();
        g.ellipse(footX + side * 4, footY, 25, 12, side * 0.12, 0, 7);
        g.fill();
        g.fillStyle = '#38240f';
        g.beginPath();
        g.ellipse(footX + side * 10, footY - 1, 8, 5, side * 0.2, 0, 7);
        g.fill();
    }

    function drawCloak(now, bp) {
        // плащ-колокол: плечи уже, подол шире
        const cloak = g.createLinearGradient(0, -128, 0, 52);
        cloak.addColorStop(0, '#4f331b');
        cloak.addColorStop(0.5, '#301f11');
        cloak.addColorStop(1, '#1a1008');
        g.fillStyle = cloak;
        g.beginPath();
        g.moveTo(-56, -118);
        g.quadraticCurveTo(-92, -34, -86, 44);
        g.lineTo(-70, 52);
        g.lineTo(-52, 42);
        g.lineTo(-30, 54);
        g.lineTo(-8, 42);
        g.lineTo(14, 54);
        g.lineTo(36, 42);
        g.lineTo(58, 52);
        g.lineTo(70, 42);
        g.lineTo(86, 44);
        g.quadraticCurveTo(92, -34, 56, -118);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(186,132,74,.5)';
        g.lineWidth = 4;
        g.stroke();

        // мех на плечах
        g.fillStyle = '#241708';
        g.beginPath();
        g.moveTo(-62, -112);
        g.quadraticCurveTo(-30, -138, 0, -132);
        g.quadraticCurveTo(30, -138, 62, -112);
        g.quadraticCurveTo(30, -104, 0, -106);
        g.quadraticCurveTo(-30, -104, -62, -112);
        g.fill();
        for (let i = -4; i <= 4; i++) {
            g.strokeStyle = 'rgba(150,110,66,.55)';
            g.lineWidth = 3;
            g.beginPath();
            g.moveTo(i * 13, -118 - Math.abs(i) * 2);
            g.lineTo(i * 12, -104);
            g.stroke();
        }

        // костяные шипы на плечах
        g.strokeStyle = '#cdb894';
        g.lineCap = 'round';
        [-1, 1].forEach(function (s) {
            for (let i = 0; i < 2; i++) {
                g.lineWidth = 6 - i * 1.5;
                g.beginPath();
                g.moveTo(s * (50 + i * 8), -112);
                g.lineTo(s * (64 + i * 9), -140 - i * 9);
                g.stroke();
            }
        });

        // пояс с костяными бусинами
        g.strokeStyle = 'rgba(60,38,18,.9)';
        g.lineWidth = 9;
        g.beginPath();
        g.moveTo(-72, -6);
        g.quadraticCurveTo(0, 12, 72, -6);
        g.stroke();
        g.fillStyle = '#d8c09a';
        for (let i = -3; i <= 3; i++) {
            g.beginPath();
            g.arc(i * 19, 2 + Math.abs(i) * -1.2, 4.4, 0, 7);
            g.fill();
        }

        // вшитые в шкуру холодные жилы старой сети
        g.strokeStyle = 'rgba(120,240,255,.22)';
        g.lineWidth = 1.6;
        [-1, 1].forEach(function (s) {
            g.beginPath();
            g.moveTo(s * 34, -96);
            g.quadraticCurveTo(s * 52, -46, s * 44, 8);
            g.lineTo(s * 30, 38);
            g.stroke();
        });

        // техно-амулет на груди: холодный огонь в костяной оправе
        const pulse = 0.72 + 0.28 * Math.sin(now / 260);
        g.save();
        g.translate(0, -62);
        const am = g.createRadialGradient(0, 0, 2, 0, 0, 30);
        am.addColorStop(0, 'rgba(220,255,255,' + (0.9 * pulse).toFixed(3) + ')');
        am.addColorStop(0.35, 'rgba(90,240,255,.5)');
        am.addColorStop(1, 'rgba(90,240,255,0)');
        g.fillStyle = am;
        g.beginPath();
        g.arc(0, 0, 30, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(188,255,255,.9)';
        g.lineWidth = 2.6;
        g.beginPath();
        g.moveTo(0, -11);
        g.lineTo(8, 0);
        g.lineTo(0, 11);
        g.lineTo(-8, 0);
        g.closePath();
        g.stroke();
        g.strokeStyle = 'rgba(255,214,160,.35)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, 18, 0, 7);
        g.stroke();
        g.restore();
    }

    function drawArms(hit, hipY) {
        const dy = (DRUM_Y - hipY);
        const reach = 158 + hit * 22;
        const handY = dy - 18 - hit * 6;

        // правая рука бьёт в бубен
        g.lineCap = 'round';
        g.strokeStyle = '#2b1a0c';
        g.lineWidth = 26;
        g.beginPath();
        g.moveTo(46, -110);
        g.quadraticCurveTo(110, -74, reach, handY);
        g.stroke();
        g.strokeStyle = 'rgba(150,104,62,.6)';
        g.lineWidth = 16;
        g.beginPath();
        g.moveTo(46, -106);
        g.quadraticCurveTo(108, -70, reach, handY);
        g.stroke();
        g.fillStyle = '#c9a173';
        g.beginPath();
        g.ellipse(reach + 4, handY + 2, 13, 9, 0.5, 0, 7);
        g.fill();

        // левая рука опущена и придерживает полу
        g.strokeStyle = '#2b1a0c';
        g.lineWidth = 24;
        g.beginPath();
        g.moveTo(-46, -110);
        g.quadraticCurveTo(-84, -56, -78, 4);
        g.stroke();
        g.strokeStyle = 'rgba(150,104,62,.6)';
        g.lineWidth = 15;
        g.beginPath();
        g.moveTo(-46, -106);
        g.quadraticCurveTo(-80, -54, -76, 2);
        g.stroke();
        g.fillStyle = '#c9a173';
        g.beginPath();
        g.ellipse(-76, 12, 12, 15, 0.1, 0, 7);
        g.fill();
    }

    function drawHead(now, bp, hit) {
        const hy = -178 + Math.sin(bp * Math.PI) * 2;
        g.save();
        g.translate(0, hy);

        // капюшон из шкуры вокруг маски
        g.fillStyle = '#1d1409';
        g.beginPath();
        g.moveTo(-54, 28);
        g.quadraticCurveTo(-66, -30, -36, -60);
        g.quadraticCurveTo(0, -82, 36, -60);
        g.quadraticCurveTo(66, -30, 54, 28);
        g.quadraticCurveTo(28, 44, 0, 44);
        g.quadraticCurveTo(-28, 44, -54, 28);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(150,110,66,.45)';
        g.lineWidth = 3;
        for (let i = -5; i <= 5; i++) {
            g.beginPath();
            g.moveTo(i * 9, -46 - Math.abs(i) * 3);
            g.lineTo(i * 10, -64 - Math.abs(i) * 2);
            g.stroke();
        }

        // рога
        g.strokeStyle = '#cdb894';
        g.lineCap = 'round';
        [-1, 1].forEach(function (s) {
            g.lineWidth = 8;
            g.beginPath();
            g.moveTo(s * 24, -32);
            g.quadraticCurveTo(s * 48, -62, s * 40, -94);
            g.stroke();
            g.lineWidth = 5;
            g.beginPath();
            g.moveTo(s * 40, -70);
            g.lineTo(s * 57, -82);
            g.stroke();
        });

        // маска: узкая, костяная, без улыбки
        const mask = g.createRadialGradient(-10, -14, 6, 0, 0, 48);
        mask.addColorStop(0, '#ece0c4');
        mask.addColorStop(0.62, '#bfa77d');
        mask.addColorStop(1, '#836944');
        g.fillStyle = mask;
        g.beginPath();
        g.moveTo(0, -46);
        g.quadraticCurveTo(30, -46, 33, -6);
        g.quadraticCurveTo(33, 30, 0, 45);
        g.quadraticCurveTo(-33, 30, -33, -6);
        g.quadraticCurveTo(-30, -46, 0, -46);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(72,48,24,.55)';
        g.lineWidth = 2.4;
        g.stroke();

        // глаза — холодные узкие щели
        g.fillStyle = 'rgba(24,15,7,.92)';
        g.beginPath();
        g.moveTo(-27, -12);
        g.lineTo(-7, -5);
        g.lineTo(-7, 6);
        g.lineTo(-27, 2);
        g.closePath();
        g.fill();
        g.beginPath();
        g.moveTo(27, -12);
        g.lineTo(7, -5);
        g.lineTo(7, 6);
        g.lineTo(27, 2);
        g.closePath();
        g.fill();
        g.fillStyle = 'rgba(150,250,255,' + (0.68 + hit * 0.32).toFixed(3) + ')';
        g.shadowColor = 'rgba(90,240,255,.95)';
        g.shadowBlur = 12;
        g.fillRect(-23, -5, 12, 3.4);
        g.fillRect(11, -5, 12, 3.4);
        g.shadowBlur = 0;

        // вдавленный рот и костяная вставка
        g.fillStyle = 'rgba(30,19,9,.8)';
        g.fillRect(-9, 24, 18, 5);
        g.strokeStyle = 'rgba(205,184,148,.5)';
        g.lineWidth = 1.8;
        g.beginPath();
        g.moveTo(-7, 31);
        g.lineTo(7, 31);
        g.stroke();

        // нос
        g.strokeStyle = 'rgba(92,62,34,.7)';
        g.lineWidth = 2.2;
        g.beginPath();
        g.moveTo(0, -2);
        g.lineTo(-2, 14);
        g.lineTo(4, 16);
        g.stroke();

        // знак на лбу
        g.strokeStyle = 'rgba(120,240,255,.65)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(-8, -30);
        g.lineTo(0, -23);
        g.lineTo(8, -30);
        g.stroke();

        g.restore();
    }

    function drawDrum(now, hit) {
        // подставка из трёх камней: бубен стоит, а не висит
        g.fillStyle = '#191109';
        [-32, 0, 32].forEach(function (dx, i) {
            g.beginPath();
            g.moveTo(DRUM_X + dx - 13, GROUND + 2);
            g.lineTo(DRUM_X + dx + 13, GROUND + 2);
            g.lineTo(DRUM_X + dx * 0.55 + 4, DRUM_Y + DRUM_R - 4);
            g.lineTo(DRUM_X + dx * 0.55 - 4, DRUM_Y + DRUM_R - 4);
            g.closePath();
            g.fill();
        });

        g.save();
        g.translate(DRUM_X, DRUM_Y);
        const s = 1 + hit * 0.05;
        g.scale(s, s);

        const halo = g.createRadialGradient(0, 0, 16, 0, 0, DRUM_R * 2.1);
        halo.addColorStop(0, 'rgba(255,180,100,' + (0.16 + hit * 0.34).toFixed(3) + ')');
        halo.addColorStop(0.42, 'rgba(90,240,255,' + (0.04 + hit * 0.1).toFixed(3) + ')');
        halo.addColorStop(1, 'rgba(255,140,60,0)');
        g.fillStyle = halo;
        g.beginPath();
        g.arc(0, 0, DRUM_R * 2.1, 0, 7);
        g.fill();

        g.fillStyle = '#42280f';
        g.beginPath();
        g.arc(0, 0, DRUM_R, 0, 7);
        g.fill();

        const skin = g.createRadialGradient(-12, -14, 8, 0, 0, DRUM_R);
        skin.addColorStop(0, hit > 0.05 ? '#fff1d2' : '#f0dcb6');
        skin.addColorStop(0.68, '#c8a877');
        skin.addColorStop(1, '#93724a');
        g.fillStyle = skin;
        g.beginPath();
        g.arc(0, 0, DRUM_R - 9, 0, 7);
        g.fill();

        // вмятина от руки
        if (hit > 0.04) {
            const dent = g.createRadialGradient(14, 10, 2, 14, 10, 26 + hit * 10);
            dent.addColorStop(0, 'rgba(120,80,40,' + (0.5 * hit).toFixed(3) + ')');
            dent.addColorStop(1, 'rgba(120,80,40,0)');
            g.fillStyle = dent;
            g.beginPath();
            g.arc(14, 10, 26 + hit * 10, 0, 7);
            g.fill();
        }

        // обод: тёплая кожа на холодном металле
        g.strokeStyle = 'rgba(100,245,255,.5)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, DRUM_R - 4, 0, 7);
        g.stroke();
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            g.strokeStyle = 'rgba(255,190,110,.4)';
            g.lineWidth = 1.6;
            g.beginPath();
            g.moveTo(Math.cos(a) * (DRUM_R - 5), Math.sin(a) * (DRUM_R - 5));
            g.lineTo(Math.cos(a + 0.28) * (DRUM_R - 24), Math.sin(a + 0.28) * (DRUM_R - 24));
            g.stroke();
            g.fillStyle = i % 3 === 0 ? 'rgba(130,245,255,.85)' : 'rgba(56,32,12,.7)';
            g.beginPath();
            g.arc(Math.cos(a) * (DRUM_R - 24), Math.sin(a) * (DRUM_R - 24), 2.8, 0, 7);
            g.fill();
        }

        if (hit > 0.03) {
            g.strokeStyle = 'rgba(255,214,150,' + (hit * 0.6).toFixed(3) + ')';
            g.lineWidth = 5;
            g.beginPath();
            g.arc(0, 0, DRUM_R - 20 + (1 - hit) * 12, 0, 7);
            g.stroke();
            g.strokeStyle = 'rgba(150,250,255,' + (hit * 0.4).toFixed(3) + ')';
            g.lineWidth = 2;
            g.beginPath();
            g.arc(0, 0, DRUM_R - 10 + (1 - hit) * 16, 0, 7);
            g.stroke();
        }
        g.restore();
    }

    // ---------- след удара ----------
    function drawEffects(now) {
        for (let i = bursts.length - 1; i >= 0; i--) {
            const b = bursts[i];
            const age = (now - b.born) / 200;
            if (age >= 1) {
                bursts.splice(i, 1);
                continue;
            }
            const rad = (b.big ? 130 : 96) * (0.25 + age * 0.75);
            const gr = g.createRadialGradient(b.x, b.y, 0, b.x, b.y, rad);
            gr.addColorStop(0, 'rgba(255,255,246,' + (0.92 * (1 - age)).toFixed(3) + ')');
            gr.addColorStop(0.4, 'rgba(160,250,255,' + (0.45 * (1 - age)).toFixed(3) + ')');
            gr.addColorStop(1, 'rgba(255,180,90,0)');
            g.fillStyle = gr;
            g.beginPath();
            g.arc(b.x, b.y, rad, 0, 7);
            g.fill();

            // короткие лучи
            g.strokeStyle = 'rgba(255,246,214,' + (0.7 * (1 - age)).toFixed(3) + ')';
            g.lineWidth = 3;
            for (let k = 0; k < 6; k++) {
                const a = (k / 6) * Math.PI * 2 + b.born * 0.01;
                const r0 = 26 + age * 30, r1 = 46 + age * (b.big ? 78 : 56);
                g.beginPath();
                g.moveTo(b.x + Math.cos(a) * r0, b.y + Math.sin(a) * r0);
                g.lineTo(b.x + Math.cos(a) * r1, b.y + Math.sin(a) * r1);
                g.stroke();
            }
        }

        for (let i = shocks.length - 1; i >= 0; i--) {
            const s = shocks[i];
            const age = (now - s.born) / 480;
            if (age >= 1) {
                shocks.splice(i, 1);
                continue;
            }
            g.strokeStyle = 'rgba(255,212,146,' + (0.8 * (1 - age)).toFixed(3) + ')';
            g.lineWidth = (s.big ? 7 : 5) * (1 - age) + 0.6;
            g.beginPath();
            g.arc(s.x, s.y, 20 + age * (s.big ? 120 : 92), 0, 7);
            g.stroke();
            g.strokeStyle = 'rgba(140,250,255,' + (0.5 * (1 - age)).toFixed(3) + ')';
            g.lineWidth = 2.4;
            g.beginPath();
            g.arc(s.x, s.y, 14 + age * (s.big ? 88 : 64), 0, 7);
            g.stroke();
        }

        for (let i = shards.length - 1; i >= 0; i--) {
            const b = shards[i];
            const age = (now - b.born) / b.life;
            if (age >= 1) {
                shards.splice(i, 1);
                continue;
            }
            b.x += b.vx * 0.9;
            b.y += b.vy * 0.9;
            b.vy += 0.11;
            b.rot += b.spin;
            g.save();
            g.globalAlpha = 1 - age;
            g.translate(b.x, b.y);
            g.rotate(b.rot);
            g.fillStyle = b.color;
            const sc = (b.big ? 4.6 : 3.4) * (1 - age) + 0.8;
            g.beginPath();
            g.moveTo(-sc, -sc * 0.7);
            g.lineTo(sc, 0);
            g.lineTo(-sc * 0.6, sc * 0.8);
            g.closePath();
            g.fill();
            g.restore();
        }
        g.globalAlpha = 1;

        for (let i = pops.length - 1; i >= 0; i--) {
            const p = pops[i];
            const age = (now - p.born) / 760;
            if (age >= 1) {
                pops.splice(i, 1);
                continue;
            }
            g.globalAlpha = 1 - age;
            g.fillStyle = '#ffe8c4';
            g.font = '700 26px "PT Serif", Georgia, serif';
            g.textAlign = 'center';
            g.fillText('+' + p.gain, p.x, p.y - 20 - age * 42);
            g.globalAlpha = 1;
        }

        const ca = (now - comboAt) / 700;
        if (combo >= 2 && ca >= 0 && ca < 1) {
            g.globalAlpha = 1 - ca;
            g.fillStyle = 'rgba(160,250,255,.92)';
            g.font = '700 22px "PT Serif", Georgia, serif';
            g.textAlign = 'center';
            g.fillText('×' + combo, CX, 96 - ca * 18);
            g.globalAlpha = 1;
        }
    }

    function drawMiss(now) {
        const age = (now - missAt) / 460;
        if (age < 0 || age >= 1) return;
        const grad = g.createRadialGradient(CX, H / 2, H * 0.2, CX, H / 2, H * 0.82);
        grad.addColorStop(0, 'rgba(120,20,10,0)');
        grad.addColorStop(1, 'rgba(170,36,18,' + (0.22 * (1 - age)).toFixed(3) + ')');
        g.fillStyle = grad;
        g.fillRect(0, 0, W, H);
    }

    function drawBankFlash(now) {
        const age = (now - bankAt) / 700;
        if (age < 0 || age >= 1) return;
        g.globalAlpha = (1 - age) * 0.5;
        g.strokeStyle = '#ffcf94';
        g.lineWidth = 3;
        g.strokeRect(8, 8, W - 16, H - 16);
        g.globalAlpha = 1;
    }

    function drawHint(now) {
        if (!hintUntil || now > hintUntil) return;
        const a = Math.min(1, (hintUntil - now) / 700);
        g.globalAlpha = a * 0.85;
        g.fillStyle = '#e8cfa9';
        g.font = '400 18px "PT Serif", Georgia, serif';
        g.textAlign = 'center';
        g.fillText(G.hintShort, CX, 508);
        g.globalAlpha = 1;
    }

    function canvasPoint(e) {
        const r = canvas.getBoundingClientRect();
        return {
            x: (e.clientX - r.left) * (W / r.width),
            y: (e.clientY - r.top) * (H / r.height)
        };
    }

    startBtn.addEventListener('click', function () {
        if (A.audio) A.audio.tick(0.05);
        startRun();
    });
    leaveBtn.addEventListener('click', function () {
        if (A.audio) A.audio.tick(0.05);
        close();
    });
    bankBtn.addEventListener('click', function () {
        if (A.audio) A.audio.tick(0.05);
        bank();
    });

    canvas.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        const p = canvasPoint(e);
        tapAt(p.x, p.y);
    });

    addEventListener('keydown', function (e) {
        if (overlay.hidden) return;
        if (e.code === 'Space') {
            e.preventDefault();
            if (mode === 'play') strikeSoonest();
            else startRun();
        }
        if (e.code === 'Escape') close();
    });

    canvas.setAttribute('tabindex', '0');
    paintStats();
    A.game = {open: open, close: close};
})();
