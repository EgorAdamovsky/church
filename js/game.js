(function () {
    const A = window.ALTAR;
    const overlay = document.getElementById('game');
    const canvas = document.getElementById('shaman');
    const g = canvas.getContext('2d');
    const scoreEl = document.getElementById('gScore');
    const comboEl = document.getElementById('gCombo');
    const bestEl = document.getElementById('gBest');
    const bankedEl = document.getElementById('gBanked');
    const startOverlay = document.getElementById('gOverlay');
    const startBtn = document.getElementById('gStart');
    const bankBtn = document.getElementById('gBank');
    const closeBtn = document.getElementById('gClose');
    const titleEl = document.getElementById('gTitle');
    const hintEl = document.getElementById('gHint');

    const W = canvas.width, H = canvas.height;
    const CX = W / 2;
    const HIPS = 306;
    const GROUND = 470;
    const BEAT = 540;
    const DRUM_X = CX - 118, DRUM_Y = HIPS - 132, DRUM_R = 56;
    const RING_X = CX, RING_Y = HIPS - 92;
    const HIT_R = 76;
    const MAX_RUNES = 7;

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

    let mode = 'idle';
    let score = 0, combo = 0, banked = 0;
    let best = 0;
    try {
        best = parseInt(localStorage.getItem('altar.bestCombo') || '0', 10) || 0;
    } catch (_) {
        best = 0;
    }
    let runes = [], bits = [], rings = [];
    let startedAt = 0, spawnAt = 0, lastTap = -9999;
    let hitAt = -9999, missAt = -9999, bankAt = -9999, lastBank = 0;
    let raf = 0, lastFrame = 0, lastBeat = -1;

    function paintStats() {
        scoreEl.textContent = String(score);
        comboEl.textContent = String(combo);
        bestEl.textContent = 'лучшая серия · ' + best;
        bankedEl.textContent = 'принесено очков духов · ' + banked;
        bankBtn.disabled = score <= 0;
    }

    function showOverlay(kind, gained) {
        startOverlay.hidden = false;
        if (kind === 'banked') {
            titleEl.textContent = 'забрано';
            hintEl.textContent = '+' + gained + ' очков духов. лучшая серия · ' + best + '.';
            startBtn.textContent = 'ещё';
        } else if (kind === 'empty') {
            titleEl.textContent = 'пока пусто';
            hintEl.textContent = 'ни одна руна не поймана. попробуй ещё раз.';
            startBtn.textContent = 'ещё';
        } else {
            titleEl.textContent = 'зов духов';
            hintEl.textContent = 'руны вспыхивают вокруг шамана — успей ударить в бубен. забег бесконечный, очки забираются один раз.';
            startBtn.textContent = 'начать';
        }
    }

    function award(n) {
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

    function open() {
        overlay.hidden = false;
        mode = 'idle';
        score = 0;
        combo = 0;
        banked = 0;
        lastBank = 0;
        runes = [];
        bits = [];
        rings = [];
        hitAt = missAt = lastTap = -9999;
        showOverlay('start');
        if (A.audio) {
            A.audio.start();
            A.audio.gameMode(true);
        }
        paintStats();
        startBtn.focus({preventScroll: true});
        if (!raf) raf = requestAnimationFrame(loop);
    }

    function startRun() {
        score = 0;
        combo = 0;
        lastBank = 0;
        runes = [];
        bits = [];
        rings = [];
        startedAt = performance.now();
        spawnAt = startedAt + 420;
        hitAt = missAt = -9999;
        mode = 'play';
        startOverlay.hidden = true;
        paintStats();
        if (A.audio) {
            A.audio.start();
            A.audio.drum(0.26, 1);
        }
        if (!raf) raf = requestAnimationFrame(loop);
    }

    function bank() {
        const gained = score;
        score = 0;
        combo = 0;
        mode = 'idle';
        runes = [];
        bits = [];
        rings = [];
        bankAt = performance.now();
        award(gained);
        showOverlay(gained > 0 ? 'banked' : 'empty', gained);
        paintStats();
    }

    function close() {
        const gained = score;
        score = 0;
        combo = 0;
        award(gained);
        overlay.hidden = true;
        mode = 'idle';
        runes = [];
        bits = [];
        rings = [];
        if (raf) {
            cancelAnimationFrame(raf);
            raf = 0;
        }
        if (A.audio) {
            A.audio.gameMode(false);
            A.audio.tick(0.05);
        }
    }

    function difficulty(now) {
        const el = Math.max(0, (now - startedAt) / 1000);
        return {
            gap: Math.max(430, 980 - el * 10),
            life: Math.max(1380, 2500 - el * 14)
        };
    }

    function spotClear(x, y) {
        if (y > 150 && Math.abs(x - CX) < 150) return false;
        for (let i = 0; i < runes.length; i++) {
            const p = runePos(runes[i]);
            if (Math.hypot(p.x - x, p.y - y) < 96) return false;
        }
        return true;
    }

    function pickRuneSpot() {
        for (let i = 0; i < 30; i++) {
            const ang = Math.random() * Math.PI * 2;
            const rad = 160 + Math.random() * 78;
            const x = RING_X + Math.cos(ang) * rad;
            const y = RING_Y + Math.sin(ang) * rad * 0.62;
            if (spotClear(x, y)) return {ang, rad};
        }
        return {
            ang: -Math.PI / 2 + (Math.random() - 0.5) * 1.6,
            rad: 170 + Math.random() * 60
        };
    }

    function spawn(now) {
        if (runes.length >= MAX_RUNES) return;
        const d = difficulty(now);
        const first = pickRuneSpot();
        const big = Math.random() < 0.16;
        runes.push({
            ang: first.ang, rad: first.rad,
            born: now,
            life: d.life,
            glyph: (Math.random() * GLYPHS.length) | 0,
            rot: (Math.random() - 0.5) * 0.4,
            big,
            size: big ? 1.35 : 1
        });
        if (runes.length < MAX_RUNES && Math.random() < 0.16 + Math.min(0.22, (now - startedAt) / 70000)) {
            const second = pickRuneSpot();
            runes.push({
                ang: second.ang,
                rad: second.rad,
                born: now + 130,
                life: d.life,
                glyph: (Math.random() * GLYPHS.length) | 0,
                rot: (Math.random() - 0.5) * 0.4,
                big: false,
                size: 1
            });
        }
    }

    function runePos(r) {
        return {
            x: RING_X + Math.cos(r.ang) * r.rad,
            y: RING_Y + Math.sin(r.ang) * r.rad * 0.62
        };
    }

    function tapAt(px, py) {
        if (mode !== 'play') return;
        let bestIdx = -1, bestD = 1e9;
        for (let i = 0; i < runes.length; i++) {
            const p = runePos(runes[i]);
            const d = Math.hypot(p.x - px, p.y - py);
            if (d < HIT_R * runes[i].size && d < bestD) {
                bestIdx = i;
                bestD = d;
            }
        }
        const now = performance.now();
        if (bestIdx < 0) {
            lastTap = now;
            if (A.audio) A.audio.drum(0.09, 0.6);
            return;
        }
        const r = runes.splice(bestIdx, 1)[0];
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
        const p = runePos(r);
        const sparks = r.big ? 26 : 16;
        for (let i = 0; i < sparks; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 1 + Math.random() * (r.big ? 6 : 4);
            bits.push({
                x: p.x, y: p.y,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp - 0.7,
                born: now,
                life: 380 + Math.random() * 320,
                color: i % 3 ? '#ffcf8a' : '#fff2d6'
            });
        }
        rings.push({x: p.x, y: p.y, born: now, gain, big: r.big});
        if (A.audio) {
            A.audio.drum((r.big ? 0.3 : 0.24) + Math.min(0.1, combo * 0.005), 1.12 + Math.random() * 0.08);
            if (r.big || combo % 6 === 0) A.audio.rattle(0.06);
        }
        paintStats();
    }

    function loop(now) {
        raf = requestAnimationFrame(loop);
        const dt = lastFrame ? Math.min(48, now - lastFrame) : 16;
        lastFrame = now;

        const bi = Math.floor(now / BEAT);
        if (bi !== lastBeat && mode === 'play') {
            lastBeat = bi;
            if (A.audio) {
                A.audio.drum(0.06, 1.35);
                if (bi % 4 === 0) A.audio.drum(0.13, 1);
                if (bi % 2 === 1) A.audio.rattle(0.03);
            }
        }

        if (mode === 'play') {
            const d = difficulty(now);
            if (now >= spawnAt) {
                spawn(now);
                spawnAt = now + d.gap * (0.85 + Math.random() * 0.3);
            }
            for (let i = runes.length - 1; i >= 0; i--) {
                const r = runes[i];
                if (now - r.born > r.life) {
                    runes.splice(i, 1);
                    combo = 0;
                    lastTap = now;
                    missAt = now;
                    if (A.audio) {
                        A.audio.drum(0.1, 0.55);
                        A.audio.rattle(0.03);
                    }
                    paintStats();
                }
            }
        }

        draw(now, dt);
    }

    function draw(now) {
        g.clearRect(0, 0, W, H);
        drawArena(now);
        drawRunes(now);
        drawShaman(now);
        drawHits(now);
        drawBits(now);
        drawMiss(now);
        drawBankFlash(now);
    }

    function drawArena(now) {
        const bg = g.createRadialGradient(CX, HIPS - 40, 70, CX, HIPS, 560);
        bg.addColorStop(0, '#241b13');
        bg.addColorStop(0.5, '#130f0b');
        bg.addColorStop(1, '#080605');
        g.fillStyle = bg;
        g.fillRect(0, 0, W, H);

        g.save();
        g.translate(CX, GROUND);
        g.scale(1, 0.28);
        const gr = g.createRadialGradient(0, 0, 40, 0, 0, 320);
        gr.addColorStop(0, 'rgba(74,52,30,.6)');
        gr.addColorStop(1, 'rgba(18,13,9,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(0, 0, 320, 0, 7);
        g.fill();
        g.restore();

        // такт уходит кругами по земле
        const bp = (now % BEAT) / BEAT;
        g.save();
        g.translate(CX, GROUND - 2);
        g.scale(1, 0.28);
        g.strokeStyle = 'rgba(255,178,96,' + (0.15 * (1 - bp)).toFixed(3) + ')';
        g.lineWidth = 4;
        g.beginPath();
        g.arc(0, 0, 92 + bp * 210, 0, 7);
        g.stroke();
        g.restore();
    }

    function drawRunes(now) {
        for (const r of runes) {
            const age = (now - r.born) / r.life;
            if (age < -0.25) continue;
            const left = Math.max(0, 1 - age);
            const appear = Math.min(1, Math.max(0, (now - r.born) / 150));
            const p = runePos(r);
            const pulse = 0.85 + 0.15 * Math.sin(now / 130);
            const size = r.size || 1;

            g.save();
            g.translate(p.x, p.y);
            g.rotate(r.rot);
            g.scale((0.55 + appear * 0.45) * size, (0.55 + appear * 0.45) * size);

            const halo = g.createRadialGradient(0, 0, 6, 0, 0, 70);
            halo.addColorStop(0, 'rgba(255,190,110,' + (0.32 * left * appear).toFixed(3) + ')');
            halo.addColorStop(0.55, 'rgba(255,150,70,' + (0.12 * left * appear).toFixed(3) + ')');
            halo.addColorStop(1, 'rgba(255,140,60,0)');
            g.fillStyle = halo;
            g.beginPath();
            g.arc(0, 0, 70, 0, 7);
            g.fill();

            g.strokeStyle = 'rgba(112,88,60,' + (0.7 * appear).toFixed(3) + ')';
            g.lineWidth = 3;
            g.beginPath();
            g.arc(0, 0, 41, 0, 7);
            g.stroke();

            if (r.big) {
                g.strokeStyle = 'rgba(255,222,150,' + (0.45 * appear).toFixed(3) + ')';
                g.lineWidth = 2;
                g.setLineDash([5, 7]);
                g.beginPath();
                g.arc(0, 0, 53, 0, 7);
                g.stroke();
                g.setLineDash([]);
            }

            g.strokeStyle = 'rgba(255,198,122,' + (0.9 * left).toFixed(3) + ')';
            g.lineWidth = r.big ? 6 : 5;
            g.beginPath();
            g.arc(0, 0, 41, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
            g.stroke();

            g.strokeStyle = r.big ? 'rgba(255,244,206,' + (1 * appear).toFixed(3) + ')' : 'rgba(255,228,182,' + (0.96 * appear).toFixed(3) + ')';
            g.lineWidth = r.big ? 8 : 6.5;
            g.lineCap = 'round';
            g.lineJoin = 'round';
            g.shadowColor = r.big ? 'rgba(255,220,140,1)' : 'rgba(255,170,80,.9)';
            g.shadowBlur = (r.big ? 24 : 16) * pulse;
            g.beginPath();
            GLYPHS[r.glyph].forEach((pt, i) => {
                const x = pt[0] * 44, y = pt[1] * 44;
                if (i) g.lineTo(x, y);
                else g.moveTo(x, y);
            });
            g.stroke();
            g.shadowBlur = 0;
            g.restore();
        }
    }

    function drawShaman(now) {
        const beatPhase = (now % BEAT) / BEAT;
        const bob = Math.abs(Math.sin(beatPhase * Math.PI)) * 8;
        const stepPh = now / (BEAT / 2);
        const liftL = Math.max(0, Math.sin(stepPh)) * 24;
        const liftR = Math.max(0, -Math.sin(stepPh)) * 24;
        const sway = Math.sin(stepPh) * 0.055;
        const kick = Math.max(0, 1 - (now - hitAt) / 190);
        const auto = beatPhase < 0.22 ? 1 - beatPhase / 0.22 : 0;
        const hit = Math.max(kick, auto * 0.72);

        g.save();
        g.translate(CX, HIPS - bob);

        // тень
        g.save();
        g.translate(0, GROUND - HIPS + bob);
        g.scale(1, 0.22);
        g.fillStyle = 'rgba(0,0,0,.55)';
        g.beginPath();
        g.arc(0, 0, 96, 0, 7);
        g.fill();
        g.restore();

        g.rotate(sway);

        // ноги
        g.lineCap = 'round';
        g.strokeStyle = '#1b120b';
        g.lineWidth = 22;
        g.beginPath();
        g.moveTo(-24, 44);
        g.quadraticCurveTo(-40, 92 - liftL * 0.4, -44, 130 - liftL);
        g.stroke();
        g.beginPath();
        g.moveTo(24, 44);
        g.quadraticCurveTo(40, 92 - liftR * 0.4, 44, 130 - liftR);
        g.stroke();

        g.fillStyle = '#241a12';
        g.beginPath();
        g.ellipse(-46, 134 - liftL, 20, 9, -0.2, 0, 7);
        g.fill();
        g.beginPath();
        g.ellipse(46, 134 - liftR, 20, 9, 0.2, 0, 7);
        g.fill();

        // плащ
        const cloak = g.createLinearGradient(0, -100, 0, 78);
        cloak.addColorStop(0, '#4b311c');
        cloak.addColorStop(0.55, '#2d1d10');
        cloak.addColorStop(1, '#1a1008');
        g.fillStyle = cloak;
        g.beginPath();
        g.moveTo(-54, -96);
        g.quadraticCurveTo(-92, -6, -78, 50);
        g.quadraticCurveTo(-40, 72, 0, 72);
        g.quadraticCurveTo(40, 72, 78, 50);
        g.quadraticCurveTo(92, -6, 54, -96);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(176,124,70,.55)';
        g.lineWidth = 4;
        g.stroke();

        // мех по низу
        g.strokeStyle = 'rgba(140,100,60,.5)';
        g.lineWidth = 3;
        for (let i = -4; i <= 4; i++) {
            g.beginPath();
            g.moveTo(i * 15, 50 + Math.abs(i) * 3);
            g.lineTo(i * 13, 68 + Math.abs(i) * 3);
            g.stroke();
        }

        // левая рука держит бубен
        const dx = DRUM_X - CX, dy = DRUM_Y - (HIPS - bob);
        g.strokeStyle = '#2a1a0f';
        g.lineWidth = 19;
        g.beginPath();
        g.moveTo(-48, -78);
        g.quadraticCurveTo(dx * 0.5 - 4, dy * 0.42, dx * 0.86, dy * 0.7);
        g.stroke();
        g.strokeStyle = 'rgba(150,104,62,.65)';
        g.lineWidth = 13;
        g.beginPath();
        g.moveTo(-48, -78);
        g.quadraticCurveTo(dx * 0.5 - 4, dy * 0.42, dx * 0.86, dy * 0.7);
        g.stroke();

        // правая рука бьёт по бубну
        const restX = 66, restY = -32;
        const strikeX = DRUM_X - CX + 46, strikeY = dy - 12;
        const hx = restX + (strikeX - restX) * hit;
        const hy = restY + (strikeY - restY) * hit;
        g.strokeStyle = '#2a1a0f';
        g.lineWidth = 19;
        g.beginPath();
        g.moveTo(48, -78);
        g.quadraticCurveTo(86, -56, hx, hy);
        g.stroke();
        g.strokeStyle = 'rgba(150,104,62,.65)';
        g.lineWidth = 13;
        g.beginPath();
        g.moveTo(48, -78);
        g.quadraticCurveTo(86, -56, hx, hy);
        g.stroke();
        g.fillStyle = '#c9a173';
        g.beginPath();
        g.ellipse(hx, hy, 13, 9, 0.4, 0, 7);
        g.fill();

        // голова
        g.save();
        g.translate(0, -150 + Math.sin(beatPhase * Math.PI) * 3);

        const cols = ['#7d3a26', '#a9762f', '#55624a'];
        for (let i = 0; i < 3; i++) {
            g.save();
            g.translate(-12 + i * 12, -30);
            g.rotate(-0.45 + i * 0.45 + Math.sin(now / 700 + i) * 0.05);
            g.fillStyle = cols[i];
            g.beginPath();
            g.ellipse(0, -32, 7, 21, 0, 0, 7);
            g.fill();
            g.restore();
        }

        g.strokeStyle = '#cdb894';
        g.lineCap = 'round';
        g.lineWidth = 13;
        g.beginPath();
        g.moveTo(-30, -12);
        g.quadraticCurveTo(-62, -38, -50, -72);
        g.stroke();
        g.beginPath();
        g.moveTo(30, -12);
        g.quadraticCurveTo(62, -38, 50, -72);
        g.stroke();

        const mask = g.createRadialGradient(-10, -12, 6, 0, 0, 48);
        mask.addColorStop(0, '#f1e2bd');
        mask.addColorStop(0.72, '#cdb48a');
        mask.addColorStop(1, '#9c8259');
        g.fillStyle = mask;
        g.beginPath();
        g.ellipse(0, 0, 38, 44, 0, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(78,54,30,.55)';
        g.lineWidth = 2.5;
        g.stroke();

        g.fillStyle = '#1d1109';
        g.beginPath();
        g.ellipse(-14, -6, 8, 6, 0, 0, 7);
        g.fill();
        g.beginPath();
        g.ellipse(14, -6, 8, 6, 0, 0, 7);
        g.fill();
        g.fillStyle = 'rgba(255,164,70,' + (0.55 + hit * 0.45).toFixed(3) + ')';
        g.beginPath();
        g.arc(-13, -6, 2.8, 0, 7);
        g.fill();
        g.beginPath();
        g.arc(15, -6, 2.8, 0, 7);
        g.fill();

        g.strokeStyle = 'rgba(92,62,34,.7)';
        g.lineWidth = 2.4;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(-2, 14);
        g.lineTo(4, 15);
        g.stroke();
        g.beginPath();
        g.moveTo(-9, 26);
        g.quadraticCurveTo(0, 32, 9, 26);
        g.stroke();
        g.restore();

        g.restore();

        drawDrum(now, hit, bob);
    }

    function drawDrum(now, hit, bob) {
        g.save();
        g.translate(DRUM_X, DRUM_Y - bob * 0.5);
        g.rotate(-0.18 + Math.sin(now / (BEAT / 2)) * 0.05);
        const s = 1 + hit * 0.05;
        g.scale(s, s);

        const halo = g.createRadialGradient(0, 0, 20, 0, 0, DRUM_R * 2);
        halo.addColorStop(0, 'rgba(255,180,100,' + (0.14 + hit * 0.26).toFixed(3) + ')');
        halo.addColorStop(1, 'rgba(255,140,60,0)');
        g.fillStyle = halo;
        g.beginPath();
        g.arc(0, 0, DRUM_R * 2, 0, 7);
        g.fill();

        g.fillStyle = '#4a2f18';
        g.beginPath();
        g.arc(0, 0, DRUM_R, 0, 7);
        g.fill();

        const skin = g.createRadialGradient(-14, -16, 8, 0, 0, DRUM_R);
        skin.addColorStop(0, '#f0dcb6');
        skin.addColorStop(0.7, '#c8a877');
        skin.addColorStop(1, '#9b7a4f');
        g.fillStyle = skin;
        g.beginPath();
        g.arc(0, 0, DRUM_R - 10, 0, 7);
        g.fill();

        g.strokeStyle = 'rgba(70,40,18,.45)';
        g.lineWidth = 1.6;
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            g.beginPath();
            g.moveTo(Math.cos(a) * (DRUM_R - 6), Math.sin(a) * (DRUM_R - 6));
            g.lineTo(Math.cos(a + 0.3) * (DRUM_R - 26), Math.sin(a + 0.3) * (DRUM_R - 26));
            g.stroke();
            g.fillStyle = 'rgba(60,34,14,.5)';
            g.beginPath();
            g.arc(Math.cos(a) * (DRUM_R - 26), Math.sin(a) * (DRUM_R - 26), 2.6, 0, 7);
            g.fill();
        }

        if (hit > 0.03) {
            g.strokeStyle = 'rgba(255,214,150,' + (hit * 0.45).toFixed(3) + ')';
            g.lineWidth = 5;
            g.beginPath();
            g.arc(0, 0, DRUM_R - 24 + (1 - hit) * 14, 0, 7);
            g.stroke();
        }
        g.restore();
    }

    function drawHits(now) {
        for (let i = rings.length - 1; i >= 0; i--) {
            const r = rings[i];
            const age = (now - r.born) / 460;
            if (age >= 1) {
                rings.splice(i, 1);
                continue;
            }
            g.strokeStyle = 'rgba(255,206,140,' + (0.6 * (1 - age)).toFixed(3) + ')';
            g.lineWidth = (r.big ? 6 : 4) * (1 - age) + 0.5;
            g.beginPath();
            g.arc(r.x, r.y, 24 + age * (r.big ? 96 : 76), 0, 7);
            g.stroke();
            if (r.big) {
                g.strokeStyle = 'rgba(255,238,190,' + (0.35 * (1 - age)).toFixed(3) + ')';
                g.lineWidth = 2;
                g.beginPath();
                g.arc(r.x, r.y, 38 + age * 62, 0, 7);
                g.stroke();
            }

            g.globalAlpha = 1 - age;
            g.fillStyle = '#ffe6bc';
            g.font = (r.big ? '700 26px ' : '600 21px ') + '"PT Serif", Georgia, serif';
            g.textAlign = 'center';
            g.fillText('+' + r.gain, r.x, r.y - 22 - age * 34);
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

    function drawBits(now) {
        for (let i = bits.length - 1; i >= 0; i--) {
            const b = bits[i];
            const age = (now - b.born) / b.life;
            if (age >= 1) {
                bits.splice(i, 1);
                continue;
            }
            b.x += b.vx * 0.85;
            b.y += b.vy * 0.85;
            b.vy += 0.09;
            g.globalAlpha = 1 - age;
            g.fillStyle = b.color;
            g.beginPath();
            g.arc(b.x, b.y, 2.6 * (1 - age) + 0.7, 0, 7);
            g.fill();
        }
        g.globalAlpha = 1;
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

    function canvasPoint(e) {
        const r = canvas.getBoundingClientRect();
        return {
            x: (e.clientX - r.left) * (W / r.width),
            y: (e.clientY - r.top) * (H / r.height)
        };
    }

    startBtn.addEventListener('click', () => {
        if (A.audio) A.audio.tick(0.05);
        startRun();
    });
    bankBtn.addEventListener('click', () => {
        if (A.audio) A.audio.tick(0.05);
        bank();
    });
    closeBtn.addEventListener('click', () => {
        if (A.audio) A.audio.tick(0.05);
        close();
    });

    canvas.addEventListener('pointerdown', e => {
        e.preventDefault();
        const p = canvasPoint(e);
        tapAt(p.x, p.y);
    });

    overlay.addEventListener('pointerdown', e => {
        if (e.target === overlay) close();
    });

    addEventListener('keydown', e => {
        if (overlay.hidden) return;
        if (e.code === 'Space' || e.code === 'Enter') {
            e.preventDefault();
            if (mode !== 'play') startRun();
        }
        if (e.code === 'Escape') close();
    });

    paintStats();
    A.game = {open, close};
})();