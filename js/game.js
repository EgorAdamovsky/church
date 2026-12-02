(function () {
    const A = window.ALTAR;
    const overlay = document.getElementById('game');
    const canvas = document.getElementById('shaman');
    const g = canvas.getContext('2d');
    const scoreEl = document.getElementById('gScore');
    const scoreNum = scoreEl.querySelector('b');
    const hintEl = document.getElementById('gHint');
    const startBtn = document.getElementById('gStart');
    const closeBtn = document.getElementById('gClose');

    const W = canvas.width, H = canvas.height;
    const CX = W / 2, CY = 300;
    const ROUND = 30000;
    const DRUM_X = CX - 128, DRUM_Y = CY + 92;
    const DRUM_R = 54;
    const CORE = 96;

    let raf = 0, running = false, awarded = true;
    let roundStart = 0, endT = 0, nextSpawn = 0, lastFrame = 0;
    let score = 0, caught = 0, escaped = 0;
    let spirits = [], sparks = [], floats = [], rings = [];
    let hitT = -9999, missT = -9999;

    function reset() {
        score = 0;
        caught = 0;
        escaped = 0;
        spirits = [];
        sparks = [];
        floats = [];
        rings = [];
        hitT = -9999;
        missT = -9999;
        scoreNum.textContent = '0';
    }

    function open() {
        overlay.hidden = false;
        running = false;
        awarded = true;
        reset();
        hintEl.textContent = 'накликай духов за 30 секунд';
        startBtn.textContent = 'начать';
        if (A.audio) A.audio.start();
        if (A.audio) A.audio.gameMode(true);
        startBtn.focus({preventScroll: true});
        if (!raf) raf = requestAnimationFrame(loop);
    }

    function close() {
        overlay.hidden = true;
        running = false;
        if (raf) {
            cancelAnimationFrame(raf);
            raf = 0;
        }
        if (A.audio) {
            A.audio.gameMode(false);
            A.audio.tick(0.05);
        }
    }

    function addFloat(text, x, y, color) {
        floats.push({text, x, y, color: color || '#ffd9a0', born: performance.now()});
    }

    function burst(x, y, n, tint) {
        const now = performance.now();
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2;
            const sp = 0.9 + Math.random() * 3.6;
            sparks.push({
                x, y,
                vx: Math.cos(a) * sp,
                vy: Math.sin(a) * sp - 0.8,
                born: now,
                life: 320 + Math.random() * 340,
                tint: tint || '#ffcf8a'
            });
        }
    }

    function startGame() {
        const now = performance.now();
        reset();
        roundStart = now;
        endT = now + ROUND;
        nextSpawn = now + 260;
        lastFrame = 0;
        running = true;
        awarded = false;
        hintEl.textContent = 'кликай по духам';
        startBtn.textContent = '…';
        if (A.audio) {
            A.audio.start();
            A.audio.drum(0.3, 1);
        }
        if (!raf) raf = requestAnimationFrame(loop);
    }

    function finish() {
        running = false;
        spirits = [];
        hintEl.textContent = 'поймано ' + caught + ' · ушло ' + escaped
            + ' · +' + score + ' очков';
        startBtn.textContent = 'ещё раз';
        if (!awarded) {
            awarded = true;
            if (A.addSpirits) A.addSpirits(score);
            if (A.audio) A.audio.flute(392, 1.2, 0.09);
        }
    }

    function spawn(now) {
        const t = Math.min(1, (now - roundStart) / ROUND);
        const big = Math.random() < 0.10 + t * 0.08;
        const ang = Math.random() * Math.PI * 2;
        const rad = 250 + Math.random() * 120;
        const x = CX + Math.cos(ang) * rad;
        const y = CY + Math.sin(ang) * rad * 0.72;
        const speed = (big ? 34 : 46 + Math.random() * 26) * (1 + t * 0.35);
        spirits.push({
            x, y,
            r: big ? 29 : 16 + Math.random() * 5,
            big,
            vx: (CX - x) / rad * speed,
            vy: (CY - y) / (rad * 0.72) * speed * 0.72,
            ph: Math.random() * 6.28,
            wob: 0.5 + Math.random() * 0.9,
            born: now
        });
        nextSpawn = now + Math.max(340, 720 - t * 340);
    }

    function drumBeat(power) {
        if (A.audio) A.audio.drum(0.16 + power * 0.12, 1 + power * 0.4);
    }

    function catchAt(px, py) {
        let best = -1, bestD = 1e9;
        for (let i = 0; i < spirits.length; i++) {
            const s = spirits[i];
            const d = Math.hypot(s.x - px, s.y - py);
            if (d < s.r + 20 && d < bestD && d < s.r * 2) {
                best = i;
                bestD = d;
            }
        }
        if (best < 0) {
            missT = performance.now();
            drumBeat(0);
            return;
        }
        const s = spirits.splice(best, 1)[0];
        caught++;
        score += s.big ? 3 : 1;
        scoreNum.textContent = String(score);
        addFloat('+' + (s.big ? 3 : 1), s.x, s.y - 12, s.big ? '#ffe9b0' : '#ffd9a0');
        burst(s.x, s.y, s.big ? 20 : 11);
        rings.push({x: s.x, y: s.y, born: performance.now(), big: s.big});
        hitT = performance.now();
        if (A.audio) {
            A.audio.drum(s.big ? 0.32 : 0.24, s.big ? 1.55 : 1.25);
            if (s.big) A.audio.rattle(0.07);
        }
        if (caught % 5 === 0) hintEl.textContent = 'поймано ' + caught;
    }

    function loop(now) {
        raf = requestAnimationFrame(loop);
        const dt = lastFrame ? Math.min(48, now - lastFrame) : 16;
        lastFrame = now;
        const step = dt / 1000;

        if (running) {
            if (now >= endT) {
                finish();
            } else {
                if (now >= nextSpawn) spawn(now);
                for (let i = spirits.length - 1; i >= 0; i--) {
                    const s = spirits[i];
                    const ang = Math.atan2(s.y - CY, s.x - CX);
                    s.x += (s.vx + Math.cos(ang + 1.57) * s.wob * 16) * step;
                    s.y += (s.vy + Math.sin(ang + 1.57) * s.wob * 16) * step;
                    if (Math.hypot(s.x - CX, s.y - CY) < CORE) {
                        spirits.splice(i, 1);
                        escaped++;
                        missT = now;
                        addFloat('ушёл', s.x, s.y - 10, '#8fb8c4');
                        if (A.audio) A.audio.drum(0.16, 0.7);
                    }
                }
            }
        }

        draw(now);
    }

    function draw(now) {
        g.clearRect(0, 0, W, H);

        const glow = g.createRadialGradient(CX, CY + 50, 40, CX, CY + 50, 470);
        glow.addColorStop(0, 'rgba(255,148,62,.17)');
        glow.addColorStop(0.55, 'rgba(198,104,44,.06)');
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = glow;
        g.fillRect(0, 0, W, H);

        g.save();
        g.translate(CX, 474);
        g.scale(1, 0.22);
        const gr = g.createRadialGradient(0, 0, 10, 0, 0, 300);
        gr.addColorStop(0, 'rgba(88,58,32,.6)');
        gr.addColorStop(1, 'rgba(24,16,10,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(0, 0, 300, 0, 7);
        g.fill();
        g.restore();

        drawSpirits(now);

        const pulse = Math.max(0, 1 - (now - hitT) / 260);
        const miss = Math.max(0, 1 - (now - missT) / 420);
        g.save();
        g.translate(Math.sin(now / 24) * miss * 5, Math.cos(now / 21) * miss * 5);
        const bob = running ? Math.sin(now / 240) * 3 + pulse * 2 : Math.sin(now / 700) * 2.4;
        drawShaman(now, bob, pulse);
        drawDrum(now, pulse);
        g.restore();

        drawRings(now);

        for (let i = sparks.length - 1; i >= 0; i--) {
            const s = sparks[i];
            const age = (now - s.born) / s.life;
            if (age >= 1) {
                sparks.splice(i, 1);
                continue;
            }
            s.x += s.vx * 0.9;
            s.y += s.vy * 0.9;
            s.vy += 0.07;
            g.globalAlpha = 1 - age;
            g.fillStyle = s.tint;
            g.beginPath();
            g.arc(s.x, s.y, 2.3 * (1 - age) + 0.6, 0, 7);
            g.fill();
        }
        g.globalAlpha = 1;

        for (let i = floats.length - 1; i >= 0; i--) {
            const f = floats[i];
            const age = (now - f.born) / 1000;
            if (age >= 1) {
                floats.splice(i, 1);
                continue;
            }
            g.globalAlpha = 1 - age * age;
            g.fillStyle = f.color;
            g.font = '600 20px Consolas, monospace';
            g.textAlign = 'center';
            g.fillText(f.text, f.x, f.y - age * 40);
        }
        g.globalAlpha = 1;

        if (running) drawHud(now);
    }

    function drawSpirits(now) {
        for (const s of spirits) {
            const y = s.y + Math.sin(now / 420 + s.ph) * 4;
            const R = s.r;

            const grd = g.createRadialGradient(s.x, y, R * 0.2, s.x, y, R * 2.6);
            grd.addColorStop(0, 'rgba(255,236,190,.55)');
            grd.addColorStop(0.42, 'rgba(255,170,80,.22)');
            grd.addColorStop(1, 'rgba(255,140,60,0)');
            g.fillStyle = grd;
            g.beginPath();
            g.arc(s.x, y, R * 2.6, 0, 7);
            g.fill();

            g.fillStyle = s.big ? '#ffe6ad' : '#f7c887';
            g.beginPath();
            g.arc(s.x, y, R * 0.48, 0, 7);
            g.fill();

            // маленькое пламя сверху — дух, а не шарик с хвостом
            const flame = R * (0.5 + 0.08 * Math.sin(now / 130 + s.ph));
            g.strokeStyle = s.big ? 'rgba(255,226,160,.9)' : 'rgba(255,210,150,.7)';
            g.lineWidth = s.big ? 5 : 3.6;
            g.lineCap = 'round';
            g.beginPath();
            g.moveTo(s.x, y - R * 0.3);
            g.quadraticCurveTo(s.x + Math.sin(now / 180 + s.ph) * R * 0.24, y - R * 0.9,
                s.x + Math.sin(now / 160 + s.ph) * R * 0.12, y - R * 0.3 - flame);
            g.stroke();

            g.strokeStyle = s.big ? 'rgba(255,206,140,.75)' : 'rgba(255,200,130,.5)';
            g.lineWidth = s.big ? 2.4 : 1.8;
            g.beginPath();
            g.arc(s.x, y, R, 0, 7);
            g.stroke();

            if (s.big) {
                g.strokeStyle = 'rgba(255,220,150,.3)';
                g.lineWidth = 1.3;
                g.beginPath();
                g.arc(s.x, y, R * 1.4, 0, 7);
                g.stroke();
            }

            g.fillStyle = 'rgba(64,30,10,.7)';
            g.beginPath();
            g.arc(s.x - R * 0.18, y - R * 0.05, R * 0.08, 0, 7);
            g.fill();
            g.beginPath();
            g.arc(s.x + R * 0.18, y - R * 0.05, R * 0.08, 0, 7);
            g.fill();
        }
    }

    function drawRings(now) {
        for (let i = rings.length - 1; i >= 0; i--) {
            const r = rings[i];
            const age = (now - r.born) / 520;
            if (age >= 1) {
                rings.splice(i, 1);
                continue;
            }
            g.strokeStyle = 'rgba(255,206,140,' + (0.55 * (1 - age)) + ')';
            g.lineWidth = 2.4 * (1 - age) + 0.4;
            g.beginPath();
            g.arc(r.x, r.y, (r.big ? 96 : 70) * (0.45 + age * 0.9), 0, 7);
            g.stroke();
        }
    }

    function drawHud(now) {
        const left = Math.max(0, endT - now);
        const frac = Math.max(0, Math.min(1, left / ROUND));
        g.save();
        g.fillStyle = 'rgba(255,214,160,.12)';
        g.fillRect(40, 26, W - 80, 4);
        const bar = g.createLinearGradient(40, 0, W - 40, 0);
        bar.addColorStop(0, '#ffb464');
        bar.addColorStop(1, '#ffe0a8');
        g.fillStyle = bar;
        g.fillRect(40, 26, (W - 80) * frac, 4);

        g.fillStyle = 'rgba(220,196,160,.7)';
        g.font = '600 12px Consolas, monospace';
        g.textAlign = 'left';
        g.fillText('очки: ' + score, 40, 54);
        g.textAlign = 'center';
        g.fillText('ушло: ' + escaped, W / 2, 54);
        g.textAlign = 'right';
        g.fillText((left / 1000).toFixed(1) + ' с', W - 40, 54);
        g.restore();
    }

    function drawShaman(now, bob, pulse) {
        g.save();
        g.translate(CX, CY + bob);

        // ноги
        g.strokeStyle = '#1d130c';
        g.lineWidth = 17;
        g.lineCap = 'round';
        const step = running ? Math.sin(now / 230) * 8 : 0;
        g.beginPath();
        g.moveTo(-22, 94);
        g.lineTo(-34 + step, 156);
        g.stroke();
        g.beginPath();
        g.moveTo(22, 94);
        g.lineTo(34 - step, 156);
        g.stroke();

        // плащ
        const cloak = g.createLinearGradient(0, -56, 0, 140);
        cloak.addColorStop(0, '#54351f');
        cloak.addColorStop(0.5, '#34210f');
        cloak.addColorStop(1, '#23160d');
        g.fillStyle = cloak;
        g.beginPath();
        g.moveTo(-58, -34);
        g.quadraticCurveTo(-86, 34, -70, 112);
        g.quadraticCurveTo(-40, 150, 0, 148);
        g.quadraticCurveTo(40, 150, 70, 112);
        g.quadraticCurveTo(86, 34, 58, -34);
        g.closePath();
        g.fill();
        g.strokeStyle = 'rgba(168,118,66,.75)';
        g.lineWidth = 5;
        g.stroke();

        // знак утерянной техники на груди
        g.strokeStyle = 'rgba(92,196,190,' + (0.16 + pulse * 0.2) + ')';
        g.lineWidth = 1.5;
        [-18, 18].forEach((x, i) => {
            g.beginPath();
            g.moveTo(x, 44);
            g.lineTo(x + (i ? 7 : -7), 62);
            g.lineTo(x, 80);
            g.stroke();
        });
        g.fillStyle = '#171a18';
        g.beginPath();
        g.arc(0, 58, 11, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(180,214,200,.32)';
        g.stroke();
        g.fillStyle = 'rgba(255,164,70,' + (0.4 + pulse * 0.4) + ')';
        g.beginPath();
        g.arc(0, 58, 4, 0, 7);
        g.fill();

        // меховая отделка
        g.strokeStyle = 'rgba(158,116,70,.55)';
        g.lineWidth = 3;
        for (let i = -3; i <= 3; i++) {
            g.beginPath();
            g.moveTo(i * 16, 126 + Math.abs(i) * 4);
            g.lineTo(i * 14, 144 + Math.abs(i) * 3);
            g.stroke();
        }

        // левая рука держит бубен
        const dx = DRUM_X - CX, dy = DRUM_Y - CY;
        g.strokeStyle = '#2b1a10';
        g.lineWidth = 20;
        g.beginPath();
        g.moveTo(-46, -44);
        g.quadraticCurveTo(dx * 0.45 - 10, dy * 0.4, dx * 0.82, dy * 0.76);
        g.stroke();
        g.strokeStyle = 'rgba(150,102,58,.7)';
        g.lineWidth = 14;
        g.beginPath();
        g.moveTo(-46, -44);
        g.quadraticCurveTo(dx * 0.45 - 10, dy * 0.4, dx * 0.82, dy * 0.76);
        g.stroke();

        // правая рука бьёт колотушкой
        const beat = running ? Math.abs(Math.sin(now / 260)) : 0.35 + Math.sin(now / 800) * 0.25;
        const malletA = -0.55;
        const hx = Math.cos(malletA) * 112, hy = Math.sin(malletA) * 112;
        g.strokeStyle = '#2b1a10';
        g.lineWidth = 20;
        g.beginPath();
        g.moveTo(46, -44);
        g.quadraticCurveTo(62, 30, hx, 40 + hy - beat * 26);
        g.stroke();
        g.strokeStyle = 'rgba(150,102,58,.7)';
        g.lineWidth = 14;
        g.beginPath();
        g.moveTo(46, -44);
        g.quadraticCurveTo(62, 30, hx, 40 + hy - beat * 26);
        g.stroke();
        g.strokeStyle = '#8a5c32';
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(hx - 8, 34 + hy - beat * 26);
        g.lineTo(dx + 16, dy - 22 - beat * 30);
        g.stroke();
        g.fillStyle = '#e8d3aa';
        g.beginPath();
        g.arc(dx + 18, dy - 28 - beat * 32, 10, 0, 7);
        g.fill();

        // голова
        g.save();
        g.translate(0, -76);

        const featherCols = ['#8a3f2a', '#b07a3a', '#5d6a4a'];
        for (let i = 0; i < 3; i++) {
            g.save();
            g.translate(-10 + i * 10, -44);
            g.rotate(-0.5 + i * 0.5 + Math.sin(now / 620 + i) * 0.04);
            g.strokeStyle = 'rgba(160,120,80,.65)';
            g.lineWidth = 3;
            g.beginPath();
            g.moveTo(0, 0);
            g.quadraticCurveTo(-10, -30, -4, -60);
            g.stroke();
            g.fillStyle = featherCols[i];
            g.beginPath();
            g.ellipse(-5, -56, 6, 17, -0.25, 0, 7);
            g.fill();
            g.restore();
        }

        // рога
        g.strokeStyle = '#d6c39a';
        g.lineWidth = 13;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(-28, -22);
        g.quadraticCurveTo(-62, -50, -52, -84);
        g.stroke();
        g.beginPath();
        g.moveTo(28, -22);
        g.quadraticCurveTo(62, -50, 52, -84);
        g.stroke();
        g.lineWidth = 8;
        g.beginPath();
        g.moveTo(-52, -82);
        g.quadraticCurveTo(-40, -96, -28, -94);
        g.stroke();
        g.beginPath();
        g.moveTo(52, -82);
        g.quadraticCurveTo(40, -96, 28, -94);
        g.stroke();

        // маска
        const mask = g.createRadialGradient(-12, -16, 6, 0, 0, 52);
        mask.addColorStop(0, '#f0e0bb');
        mask.addColorStop(0.75, '#d3bd93');
        mask.addColorStop(1, '#a98f68');
        g.fillStyle = mask;
        g.beginPath();
        g.ellipse(0, 0, 41, 46, 0, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(86,60,34,.55)';
        g.lineWidth = 3;
        g.stroke();

        g.fillStyle = '#241509';
        g.beginPath();
        g.ellipse(-15, -6, 8.5, 6.5, -0.1, 0, 7);
        g.fill();
        g.beginPath();
        g.ellipse(15, -6, 8.5, 6.5, 0.1, 0, 7);
        g.fill();
        g.fillStyle = 'rgba(255,164,70,' + (0.6 + pulse * 0.35) + ')';
        g.beginPath();
        g.arc(-14, -6, 3, 0, 7);
        g.fill();
        g.beginPath();
        g.arc(16, -6, 3, 0, 7);
        g.fill();

        g.strokeStyle = 'rgba(96,66,38,.7)';
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(0, -2);
        g.lineTo(-3, 14);
        g.lineTo(4, 15);
        g.stroke();
        g.beginPath();
        g.moveTo(-10, 27);
        g.quadraticCurveTo(0, 33, 10, 27);
        g.stroke();

        g.strokeStyle = 'rgba(122,60,36,.5)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(-32, -20);
        g.lineTo(-25, -33);
        g.stroke();
        g.beginPath();
        g.moveTo(32, -20);
        g.lineTo(25, -33);
        g.stroke();
        g.restore();

        g.restore();
    }

    function drawDrum(now, pulse) {
        const beat = running ? Math.abs(Math.sin(now / 260)) : 0.2;
        const s = 1 + pulse * 0.06 + beat * 0.02;
        g.save();
        g.translate(DRUM_X, DRUM_Y);
        g.rotate(-0.22);
        g.scale(s, s);

        const halo = g.createRadialGradient(0, 0, DRUM_R * 0.5, 0, 0, DRUM_R * 1.8);
        halo.addColorStop(0, 'rgba(255,190,110,.18)');
        halo.addColorStop(1, 'rgba(255,140,60,0)');
        g.fillStyle = halo;
        g.beginPath();
        g.arc(0, 0, DRUM_R * 1.8, 0, 7);
        g.fill();

        g.fillStyle = '#5a3a1f';
        g.beginPath();
        g.arc(0, 0, DRUM_R, 0, 7);
        g.fill();

        const skin = g.createRadialGradient(-14, -18, 8, 0, 0, DRUM_R);
        skin.addColorStop(0, '#efdab2');
        skin.addColorStop(0.68, '#c8a877');
        skin.addColorStop(1, '#9d7c50');
        g.fillStyle = skin;
        g.beginPath();
        g.arc(0, 0, DRUM_R - 9, 0, 7);
        g.fill();

        g.strokeStyle = 'rgba(90,52,24,.5)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, DRUM_R - 20, 0, 7);
        g.stroke();

        for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            g.fillStyle = 'rgba(84,48,22,.45)';
            g.beginPath();
            g.arc(Math.cos(a) * (DRUM_R - 24), Math.sin(a) * (DRUM_R - 24), 3.4, 0, 7);
            g.fill();
            g.strokeStyle = 'rgba(40,24,12,.4)';
            g.lineWidth = 1.4;
            g.beginPath();
            g.moveTo(Math.cos(a) * (DRUM_R - 6), Math.sin(a) * (DRUM_R - 6));
            g.lineTo(Math.cos(a + 0.35) * (DRUM_R - 24), Math.sin(a + 0.35) * (DRUM_R - 24));
            g.stroke();
        }

        g.strokeStyle = 'rgba(90,52,24,.35)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(-16, -10);
        g.lineTo(2, 0);
        g.lineTo(-6, 18);
        g.stroke();

        if (pulse > 0.02) {
            g.strokeStyle = 'rgba(255,214,150,' + (pulse * 0.65) + ')';
            g.lineWidth = 3;
            g.beginPath();
            g.arc(0, 0, DRUM_R + (1 - pulse) * 26, 0, 7);
            g.stroke();
        }
        g.restore();
        void now;
    }

    function canvasPoint(e) {
        const r = canvas.getBoundingClientRect();
        return {
            x: (e.clientX - r.left) * (W / r.width),
            y: (e.clientY - r.top) * (H / r.height)
        };
    }

    startBtn.addEventListener('click', () => {
        if (A.audio) A.audio.tick(0.06);
        if (!running) startGame();
    });
    closeBtn.addEventListener('click', close);

    canvas.addEventListener('pointerdown', e => {
        e.preventDefault();
        if (!running) {
            startGame();
            return;
        }
        const p = canvasPoint(e);
        catchAt(p.x, p.y);
    });

    overlay.addEventListener('pointerdown', e => {
        if (e.target === overlay) close();
    });

    addEventListener('keydown', e => {
        if (overlay.hidden) return;
        if (e.code === 'Space' || e.code === 'Enter') {
            e.preventDefault();
            if (!running) startGame();
        }
        if (e.code === 'Escape') close();
    });

    A.game = {open, close};
})();
