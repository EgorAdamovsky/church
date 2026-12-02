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
    const ROUND = 30000;

    let raf = 0, running = false, awarded = true;
    let roundStart = 0, endT = 0, nextSpawn = 0, lastFrame = 0;
    let score = 0, caught = 0;
    let lastHitT = -9999;
    let spirits = [], sparks = [], floats = [];

    function open() {
        overlay.hidden = false;
        running = false;
        awarded = true;
        score = 0;
        caught = 0;
        spirits = [];
        sparks = [];
        floats = [];
        scoreNum.textContent = '0';
        hintEl.textContent = 'бей по духам, пока они не растворились';
        startBtn.textContent = 'начать';
        if (A.audio) A.audio.start();
        if (A.audio) A.audio.gameMode(true);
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

    function burst(x, y, n) {
        const now = performance.now();
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2;
            sparks.push({
                x, y,
                vx: Math.cos(a) * (1 + Math.random() * 3.4),
                vy: Math.sin(a) * (1 + Math.random() * 3) - 1,
                born: now,
                life: 360 + Math.random() * 320
            });
        }
    }

    function startGame() {
        const now = performance.now();
        score = 0;
        caught = 0;
        spirits = [];
        sparks = [];
        floats = [];
        roundStart = now;
        endT = now + ROUND;
        nextSpawn = now + 260;
        lastFrame = 0;
        lastHitT = -9999;
        running = true;
        awarded = false;
        hintEl.textContent = 'они приходят на стук бубна';
        startBtn.textContent = '…';
        scoreNum.textContent = '0';
        if (A.audio) {
            A.audio.start();
            A.audio.drum(0.28, 1);
        }
        if (!raf) raf = requestAnimationFrame(loop);
    }

    function finish() {
        running = false;
        hintEl.textContent = 'поймано ' + caught + ' · +' + score + ' духов';
        startBtn.textContent = 'ещё раз';
        if (!awarded) {
            awarded = true;
            if (A.addSpirits) A.addSpirits(score);
            if (A.audio) A.audio.flute(392, 1.2, 0.09);
        }
    }

    function spawn(now) {
        const big = Math.random() < 0.12;
        const r = big ? 34 : 20 + Math.random() * 10;
        let x = 0, y = 0;
        for (let tries = 0; tries < 14; tries++) {
            x = 70 + Math.random() * (W - 140);
            y = 62 + Math.random() * 296;
            if (Math.hypot(x - 440, y - 250) > 112) break;
        }
        spirits.push({
            x, y, r, big,
            born: now,
            life: big ? 2800 : 1900 + Math.random() * 1100,
            ph: Math.random() * 6.28,
            vx: (Math.random() - 0.5) * 0.035,
            vy: (Math.random() - 0.5) * 0.018
        });
        const t = now - roundStart;
        nextSpawn = now + Math.max(250, 720 - t * 0.015);
    }

    function tapAt(px, py) {
        if (!running) {
            startGame();
            return;
        }
        const now = performance.now();
        lastHitT = now;
        let hit = null;
        if (px == null) {
            let best = Infinity;
            spirits.forEach(s => {
                const left = s.life - (now - s.born);
                if (left < best) {
                    best = left;
                    hit = s;
                }
            });
            if (hit) spirits.splice(spirits.indexOf(hit), 1);
        } else {
            for (let i = spirits.length - 1; i >= 0; i--) {
                const s = spirits[i];
                if (Math.hypot(px - s.x, py - (s.y + Math.sin(now / 420 + s.ph) * 6)) <= s.r + 18) {
                    hit = s;
                    spirits.splice(i, 1);
                    break;
                }
            }
        }

        if (hit) {
            const gain = hit.big ? 3 : 1;
            score += gain;
            caught++;
            scoreNum.textContent = String(score);
            addFloat('+' + gain, hit.x, hit.y - 8, hit.big ? '#ffe9b0' : '#ffd9a0');
            burst(hit.x, hit.y, hit.big ? 18 : 9);
            if (A.audio) {
                A.audio.drum(hit.big ? 0.34 : 0.24, hit.big ? 1.5 : 1.2);
                if (hit.big) A.audio.rattle(0.07);
            }
            if (caught % 5 === 0) hintEl.textContent = 'духи идут · ' + caught;
        } else if (A.audio) {
            A.audio.drum(0.12, 0.8);
        }
    }

    function loop(now) {
        raf = requestAnimationFrame(loop);
        const dt = lastFrame ? Math.min(48, now - lastFrame) : 16;
        lastFrame = now;

        if (running) {
            if (now >= endT) {
                finish();
            } else {
                if (now >= nextSpawn) spawn(now);
                for (let i = spirits.length - 1; i >= 0; i--) {
                    const s = spirits[i];
                    if (now - s.born >= s.life) {
                        spirits.splice(i, 1);
                        continue;
                    }
                    s.x += s.vx * dt;
                    s.y += s.vy * dt;
                    if (s.x < s.r + 26 || s.x > W - s.r - 26) s.vx *= -1;
                    if (s.y < s.r + 40 || s.y > 392 - s.r) s.vy *= -1;
                }
            }
        }

        draw(now);
    }

    function draw(now) {
        g.clearRect(0, 0, W, H);

        const glow = g.createRadialGradient(440, 330, 30, 440, 330, 430);
        glow.addColorStop(0, 'rgba(255,148,62,.17)');
        glow.addColorStop(0.5, 'rgba(210,110,48,.06)');
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = glow;
        g.fillRect(0, 0, W, H);

        g.save();
        g.translate(440, 486);
        g.scale(1, 0.24);
        const gr = g.createRadialGradient(0, 0, 10, 0, 0, 330);
        gr.addColorStop(0, 'rgba(96,64,34,.55)');
        gr.addColorStop(1, 'rgba(30,20,12,0)');
        g.fillStyle = gr;
        g.beginPath();
        g.arc(0, 0, 330, 0, 7);
        g.fill();
        g.restore();

        const dt = 1 / 60;
        for (let i = sparks.length - 1; i >= 0; i--) {
            const s = sparks[i];
            const age = (now - s.born) / s.life;
            if (age >= 1) {
                sparks.splice(i, 1);
                continue;
            }
            s.x += s.vx * dt * 4;
            s.y += s.vy * dt * 4;
            s.vy += 0.06;
            g.globalAlpha = 1 - age;
            g.fillStyle = '#ffcf8a';
            g.beginPath();
            g.arc(s.x, s.y, 2.4 * (1 - age) + 0.7, 0, 7);
            g.fill();
        }
        g.globalAlpha = 1;

        const pulse = Math.max(0, 1 - (now - lastHitT) / 300);
        const bob = running
            ? Math.sin(now / 210) * 3 + pulse * 5
            : Math.sin(now / 640) * 2.2;
        const sway = running
            ? Math.sin(now / 430) * 0.035 + Math.sin(now / 170) * 0.012
            : Math.sin(now / 900) * 0.015;

        drawShaman(now, bob - pulse * 9, sway, pulse, pulse);
        drawSpirits(now);
        if (running) drawHud(now);

        for (let i = floats.length - 1; i >= 0; i--) {
            const f = floats[i];
            const age = (now - f.born) / 1100;
            if (age >= 1) {
                floats.splice(i, 1);
                continue;
            }
            g.globalAlpha = 1 - age * age;
            g.fillStyle = f.color;
            g.font = '600 26px Consolas, monospace';
            g.textAlign = 'center';
            g.fillText(f.text, f.x, f.y - age * 46);
        }
        g.globalAlpha = 1;
    }

    function drawSpirits(now) {
        for (const s of spirits) {
            const age = (now - s.born) / s.life;
            if (age >= 1) continue;
            const fade = Math.min(1, age * 6) * Math.min(1, (1 - age) * 4);
            const y = s.y + Math.sin(now / 420 + s.ph) * 6;
            const R = s.r;

            const grd = g.createRadialGradient(s.x, y, R * 0.2, s.x, y, R * 2.4);
            grd.addColorStop(0, 'rgba(255,236,190,' + (0.55 * fade) + ')');
            grd.addColorStop(0.4, 'rgba(255,170,80,' + (0.22 * fade) + ')');
            grd.addColorStop(1, 'rgba(255,140,60,0)');
            g.fillStyle = grd;
            g.beginPath();
            g.arc(s.x, y, R * 2.4, 0, 7);
            g.fill();

            g.globalAlpha = fade;
            g.fillStyle = s.big ? '#ffe6ad' : '#f7c887';
            g.beginPath();
            g.arc(s.x, y, R * 0.42, 0, 7);
            g.fill();

            g.strokeStyle = 'rgba(255,200,130,.55)';
            g.lineWidth = 2;
            g.beginPath();
            g.arc(s.x, y, R, 0, 7);
            g.stroke();

            g.fillStyle = 'rgba(70,32,10,.7)';
            g.beginPath();
            g.arc(s.x - R * 0.2, y - R * 0.08, R * 0.09, 0, 7);
            g.fill();
            g.beginPath();
            g.arc(s.x + R * 0.2, y - R * 0.08, R * 0.09, 0, 7);
            g.fill();

            if (s.big) {
                g.strokeStyle = 'rgba(255,220,150,.5)';
                g.lineWidth = 1.5;
                g.beginPath();
                g.arc(s.x, y, R * 1.35, 0, 7);
                g.stroke();
            }
            g.globalAlpha = 1;
        }
    }

    function drawHud(now) {
        const left = Math.max(0, endT - now);
        const frac = Math.max(0, Math.min(1, left / ROUND));
        g.save();
        g.fillStyle = 'rgba(255,214,160,.14)';
        g.fillRect(40, 26, W - 80, 5);
        const bar = g.createLinearGradient(40, 0, W - 40, 0);
        bar.addColorStop(0, '#ffb464');
        bar.addColorStop(1, '#ffe0a8');
        g.fillStyle = bar;
        g.fillRect(40, 26, (W - 80) * frac, 5);

        g.fillStyle = 'rgba(220,196,160,.72)';
        g.font = '600 13px Consolas, monospace';
        g.textAlign = 'left';
        g.fillText('зов духов', 40, 54);
        g.textAlign = 'right';
        g.fillText((left / 1000).toFixed(1) + ' с', W - 40, 54);
        g.restore();
    }

    function drawShaman(now, bob, sway, pulse, recentHit) {
        g.save();
        g.translate(440, 480 + bob);
        g.rotate(sway);

        // тень
        g.save();
        g.translate(0, 2);
        g.scale(1, 0.22);
        const sh = g.createRadialGradient(0, 0, 4, 0, 0, 130);
        sh.addColorStop(0, 'rgba(0,0,0,.55)');
        sh.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = sh;
        g.beginPath();
        g.arc(0, 0, 130, 0, 7);
        g.fill();
        g.restore();

        // ноги
        g.strokeStyle = '#1d130c';
        g.lineWidth = 17;
        g.lineCap = 'round';
        const step = running ? Math.sin(now / 210) * 10 : 0;
        g.beginPath();
        g.moveTo(-26, -46);
        g.lineTo(-38 + step, 0);
        g.stroke();
        g.beginPath();
        g.moveTo(26, -46);
        g.lineTo(38 - step, 0);
        g.stroke();

        // плащ
        const cloak = g.createLinearGradient(0, -220, 0, -10);
        cloak.addColorStop(0, '#3a2516');
        cloak.addColorStop(0.55, '#2a1a10');
        cloak.addColorStop(1, '#1c120b');
        g.fillStyle = cloak;
        g.beginPath();
        g.moveTo(-60, -202);
        g.quadraticCurveTo(-88, -122, -72, -34);
        g.quadraticCurveTo(-42, 6, 0, 3);
        g.quadraticCurveTo(42, 6, 72, -34);
        g.quadraticCurveTo(88, -122, 60, -202);
        g.closePath();
        g.fill();

        g.strokeStyle = 'rgba(118,78,42,.6)';
        g.lineWidth = 5;
        g.stroke();

        // один знак утерянной техники на груди — без мусора вокруг
        g.strokeStyle = 'rgba(92,196,190,' + (0.14 + pulse * 0.18) + ')';
        g.lineWidth = 1.5;
        [-20, 20].forEach((x, i) => {
            g.beginPath();
            g.moveTo(x, -120);
            g.lineTo(x + (i ? 7 : -7), -98);
            g.lineTo(x, -76);
            g.stroke();
        });
        g.fillStyle = '#171a18';
        g.beginPath();
        g.arc(0, -104, 11, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(180,214,200,.3)';
        g.stroke();
        g.fillStyle = 'rgba(255,164,70,' + (0.35 + pulse * 0.45) + ')';
        g.beginPath();
        g.arc(0, -104, 4, 0, 7);
        g.fill();

        // меховая отделка
        g.strokeStyle = 'rgba(158,116,70,.55)';
        g.lineWidth = 3;
        for (let i = -3; i <= 3; i++) {
            g.beginPath();
            g.moveTo(i * 17, -30 + Math.abs(i) * 5);
            g.lineTo(i * 15, -8 + Math.abs(i) * 4);
            g.stroke();
        }

        // левая рука с бубном
        const armA = running ? Math.sin(now / 260) * 0.14 - 0.32 : -0.24;
        g.save();
        g.translate(-52, -186);
        g.rotate(armA - recentHit * 0.5);
        g.strokeStyle = '#2b1a10';
        g.lineWidth = 20;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(-52, 66);
        g.stroke();
        g.fillStyle = '#d9c39b';
        g.beginPath();
        g.arc(-52, 74, 10, 0, 7);
        g.fill();
        g.restore();

        // правая рука с колотушкой
        const armB = running ? Math.sin(now / 260 + 1.4) * 0.16 + 0.3 : 0.22;
        g.save();
        g.translate(52, -186);
        g.rotate(armB + recentHit * 0.75);
        g.strokeStyle = '#2b1a10';
        g.lineWidth = 20;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(50, 44);
        g.stroke();
        g.strokeStyle = '#8a5c32';
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(48, 40);
        g.lineTo(96, 76);
        g.stroke();
        g.fillStyle = '#e8d3aa';
        g.beginPath();
        g.arc(100, 79, 11, 0, 7);
        g.fill();
        g.restore();

        // бубен
        g.save();
        g.translate(-118, -102);
        const ds = 1 + pulse * 0.05;
        g.scale(ds, ds);
        g.fillStyle = '#5a3a1f';
        g.beginPath();
        g.arc(0, 0, 62, 0, 7);
        g.fill();
        const skin = g.createRadialGradient(-14, -16, 8, 0, 0, 60);
        skin.addColorStop(0, '#e2cba0');
        skin.addColorStop(0.7, '#c2a271');
        skin.addColorStop(1, '#9d7c50');
        g.fillStyle = skin;
        g.beginPath();
        g.arc(0, 0, 51, 0, 7);
        g.fill();

        g.strokeStyle = 'rgba(90,52,24,.55)';
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(0, 0, 31, 0, 7);
        g.stroke();
        for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2;
            g.beginPath();
            g.arc(Math.cos(a) * 40, Math.sin(a) * 40, 4, 0, 7);
            g.fillStyle = 'rgba(84,48,22,.5)';
            g.fill();
        }
        g.strokeStyle = 'rgba(84,48,22,.35)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(-18, -12);
        g.lineTo(4, 0);
        g.lineTo(-8, 20);
        g.stroke();

        if (pulse > 0.02) {
            g.strokeStyle = 'rgba(255,196,110,' + (pulse * 0.5) + ')';
            g.lineWidth = 3;
            g.beginPath();
            g.arc(0, 0, 62 + (1 - pulse) * 46, 0, 7);
            g.stroke();
        }
        g.restore();

        // голова / маска
        g.save();
        g.translate(0, -252);
        g.rotate(-sway * 0.6);

        // перья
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
        g.moveTo(-30, -22);
        g.quadraticCurveTo(-64, -52, -54, -86);
        g.stroke();
        g.beginPath();
        g.moveTo(30, -22);
        g.quadraticCurveTo(64, -52, 54, -86);
        g.stroke();
        g.lineWidth = 8;
        g.beginPath();
        g.moveTo(-54, -84);
        g.quadraticCurveTo(-42, -98, -30, -96);
        g.stroke();
        g.beginPath();
        g.moveTo(54, -84);
        g.quadraticCurveTo(42, -98, 30, -96);
        g.stroke();

        // маска
        const mask = g.createRadialGradient(-12, -16, 6, 0, 0, 52);
        mask.addColorStop(0, '#f0e0bb');
        mask.addColorStop(0.75, '#d3bd93');
        mask.addColorStop(1, '#a98f68');
        g.fillStyle = mask;
        g.beginPath();
        g.ellipse(0, 0, 43, 48, 0, 0, 7);
        g.fill();
        g.strokeStyle = 'rgba(86,60,34,.55)';
        g.lineWidth = 3;
        g.stroke();

        // глаза
        g.fillStyle = '#241509';
        g.beginPath();
        g.ellipse(-16, -6, 9, 7, -0.1, 0, 7);
        g.fill();
        g.beginPath();
        g.ellipse(16, -6, 9, 7, 0.1, 0, 7);
        g.fill();
        g.fillStyle = 'rgba(255,164,70,' + (0.55 + pulse * 0.4) + ')';
        g.beginPath();
        g.arc(-15, -6, 3.2, 0, 7);
        g.fill();
        g.beginPath();
        g.arc(17, -6, 3.2, 0, 7);
        g.fill();

        // нос и рот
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

        // полосы
        g.strokeStyle = 'rgba(122,60,36,.5)';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(-34, -20);
        g.lineTo(-26, -34);
        g.stroke();
        g.beginPath();
        g.moveTo(34, -20);
        g.lineTo(26, -34);
        g.stroke();

        g.restore();

        // флейта у пояса
        g.save();
        g.strokeStyle = '#8a6338';
        g.lineWidth = 6;
        g.beginPath();
        g.moveTo(-46, -92);
        g.lineTo(28, -64);
        g.stroke();
        g.restore();

        g.restore();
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
            tapAt(null, null);
        }
        if (e.code === 'Escape') close();
    });

    A.game = {open, close};
})();
