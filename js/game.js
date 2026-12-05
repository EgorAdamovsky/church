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
    const soundWarn = document.getElementById('gSoundWarn');
    const soundOn = document.getElementById('gSoundOn');

    // холст подстраивается под экран: на вертикальном телефоне — высокий,
    // чтобы шаман и руны были крупными, а не полоской в 240 px
    let W = 0, H = 0, CX = 0;
    let GROUND = 468;              // линия камня, на которой стоят ноги
    let portrait = false;
    let HIT_R = 64;
    let DRUM_X = 0, DRUM_Y = 0;
    const DRUM_R = 52;
    let JUDGE_Y = 102;
    let SLOTS = [];
    let shamanScale = 1;

    const BEAT = 60000 / 100;      // тот же шаг, что у барабанного трека (100 удара)
    // окна попадания в такт: искра на кольце бубна должна быть у метки
    // человек бьёт чуть после того удара, который слышит: окно оценки сдвинуто
    // на JUDGE_LAG и шире, иначе попадание «на слух» читается как мимо
    const JUDGE_LAG = 30;
    const RHYTHM_PERFECT = 90;
    const RHYTHM_GOOD = 175;
    const MAX_RUNES = 5;

    // семь мест вокруг шамана: ни одно кольцо не заходит ни на фигуру,
    // ни на бубен, ни на соседнюю руну
    const SLOTS_WIDE = [
        {x: 120, y: 190}, {x: 120, y: 350},
        {x: 262, y: 72}, {x: 440, y: 44}, {x: 618, y: 72},
        {x: 760, y: 190}, {x: 760, y: 350}
    ];
    // на вертикальном холсте руны стоят ярусами над и по бокам шамана
    let SLOTS_TALL = [];
    const TOTEM_L = 0.082, TOTEM_R = 0.918;
    const stage = document.getElementById('gStage');
    let totemS1 = 0.86, totemS2 = 0.78;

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
    let raf = 0, lastFrame = 0, lastBeat = -1, beatBase = 0;
    let judgeAt = -9999, judgeKind = 'whiff';
    let soundWasOn = !!(A.audio && A.audio.enabled);

    // часы игры привязываются к старту барабанного трека: руна рождается
    // ровно в удар, а не «примерно в такт»
    function syncBeat() {
        if (A.audio && A.audio.startGameTrack) A.audio.startGameTrack();
        beatBase = performance.now();
        // если трек уже звучит — сразу ставим фазу по нему, а не ждём подтяжки
        if (A.audio && A.audio.gamePhase) {
            const ph = A.audio.gamePhase();
            if (ph != null) beatBase -= ph % BEAT;
        }
        lastBeat = -1;
    }

    // ---------- постоянная сцена ----------
    const STARS = [];
    const DUST = [];
    const RIDGE = [];
    function buildScene() {
        STARS.length = 0;
        DUST.length = 0;
        RIDGE.length = 0;
        for (let i = 0; i < (portrait ? 92 : 74); i++) {
            STARS.push({
                x: rr() * W,
                y: 14 + rr() * (GROUND - 236),
                r: 0.7 + rr() * 1.5,
                a: 0.18 + rr() * 0.5,
                ph: rr() * 6.28
            });
        }
        for (let i = 0; i < 54; i++) {
            DUST.push({
                x: rr() * W,
                y: 60 + rr() * (GROUND - 108),
                r: 0.6 + rr() * 1.8,
                ph: rr() * 6.28,
                sp: 0.1 + rr() * 0.28
            });
        }
        // стена леса за ареной: сплошной рваный край, без просветов
        let y = GROUND - 182;
        for (let x = -20; x <= W + 20; x += 26) {
            y = Math.max(GROUND - 230, Math.min(GROUND - 136, y + (rr() - 0.5) * 56));
            RIDGE.push({x, y});
        }
    }

    // телефон в вертикали получает собственный холст: 600 px по ширине и высота
    // ровно по пропорциям сцены, поэтому рисунок нигде не растягивается.
    // широкий экран остаётся прежним 880x540
    const TALL_MAX = 560;

    function stageBox() {
        const r = stage.getBoundingClientRect();
        if (r.width > 40 && r.height > 40) return {w: r.width, h: r.height};
        // игра закрыта — прикидываем по окну, при открытии пересчитаем точно
        return {w: window.innerWidth, h: Math.max(240, window.innerHeight - 96)};
    }

    // руны на высоком холсте: три колонки над шаманом и две по бокам.
    // центральная колонка стоит только выше головы, чтобы не лечь на фигуру и бубен
    function buildTallSlots() {
        SLOTS_TALL = [];
        const cols = [W * 0.19, W * 0.5, W * 0.81];
        const top = H * 0.09;
        const bottom = GROUND - H * 0.075;
        let rows = 5;
        let step = (bottom - top) / (rows - 1);
        while (rows > 3 && step < 158) {
            rows--;
            step = (bottom - top) / (rows - 1);
        }
        const figureTop = GROUND - 430 * shamanScale;
        for (let r = 0; r < rows; r++) {
            const y = top + step * r;
            for (let c = 0; c < cols.length; c++) {
                if (c === 1 && y > figureTop - 34) continue;
                SLOTS_TALL.push({x: cols[c], y: y});
            }
        }
    }

    function layout() {
        const box = stageBox();
        const tall = box.w <= TALL_MAX && box.h > box.w * 0.9;
        const nw = tall ? 600 : 880;
        const nh = tall
            ? Math.max(760, Math.min(1400, Math.round(nw * box.h / box.w)))
            : 540;
        const resized = nw !== W || nh !== H;
        portrait = tall;
        if (resized) {
            W = canvas.width = nw;
            H = canvas.height = nh;
        }
        CX = W / 2;
        GROUND = portrait ? Math.round(H * 0.81) : 468;
        shamanScale = portrait ? Math.max(0.86, Math.min(1.16, H / 1000)) : 1;
        HIT_R = portrait ? Math.round(W * 0.12) : 64;
        DRUM_X = CX + (portrait ? 3 : 8);
        DRUM_Y = GROUND - 118;
        JUDGE_Y = portrait ? GROUND + 92 : 102;
        if (portrait) buildTallSlots();
        SLOTS = portrait ? SLOTS_TALL : SLOTS_WIDE;
        if (resized) buildScene();
    }

    function paintStats() {
        scoreEl.textContent = String(score);
        comboEl.textContent = String(combo);
        bestEl.textContent = S.format(G.best, {n: best});
        bankedEl.textContent = S.format(G.banked, {n: banked});
        bankBtn.disabled = mode !== 'play' || score <= 0;
    }

    // предупреждение в игре: без звука не слышно такт.
    // включили звук посреди забега — подтягиваем трек к текущему такту
    function syncSound() {
        const on = !!(A.audio && A.audio.enabled);
        if (soundWarn) soundWarn.hidden = on;
        const card = document.getElementById('gameCard');
        if (card) card.classList.toggle('has-warn', !on);
        if (on && !soundWasOn && mode === 'play') syncBeat();
        soundWasOn = on;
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
        judgeAt = -9999;
        lastHitSlot = -1;
    }

    function open() {
        // сначала показываем сцену: размер холста считается по её реальной рамке
        overlay.hidden = false;
        layout();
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
        syncBeat();
        syncSound();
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
            A.audio.gameMode(true);
            A.audio.strike(0.7);
        }
        syncBeat();
        syncSound();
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

    function showJudge(kind, now) {
        judgeKind = kind;
        judgeAt = now;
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
            showJudge('whiff', now);
            if (A.audio) A.audio.missHit();
            combo = 0;
            paintStats();
            return;
        }
        hitRune(idx, now);
    }

    function hitRune(idx, now) {
        const r = runes.splice(idx, 1)[0];
        const p = SLOTS[r.slot];
        // ритм: попадание в такт видно и слышно, а не только в скрытом бонусе
        const beatPhase = (((now - beatBase) % BEAT) + BEAT) % BEAT;
        const off = beatPhase > BEAT / 2 ? beatPhase - BEAT : beatPhase;
        const beatDist = Math.abs(off - JUDGE_LAG);
        const rhythmBonus = beatDist <= RHYTHM_PERFECT ? 2 : (beatDist <= RHYTHM_GOOD ? 1 : 0);
        // удар не в такт сбрасывает серию: цепочка прерывается, очко за руну даётся
        if (rhythmBonus === 0) {
            combo = 0;
        } else {
            combo++;
            if (combo > best) {
                best = combo;
                try {
                    localStorage.setItem('altar.bestCombo', String(best));
                } catch (_) {
                }
            }
        }
        // награда скупая: очко за руну, два за крупную, по одному сверху
        // за попадание в такт и за серию от шестнадцати без промаха —
        // алтарь вождей должен оставаться элитным
        const gain = (r.big ? 2 : 1)
            + Math.min(1, Math.floor(combo / 16))
            + (rhythmBonus === 2 ? 1 : 0);
        score += gain;
        hitAt = now;
        comboAt = now;
        lastHitSlot = r.slot;
        shake = Math.max(shake, r.big ? 16 : 10);
        showJudge(rhythmBonus === 2 ? 'in' : (rhythmBonus === 1 ? 'near' : 'off'), now);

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
            A.audio.strike((r.big ? 1.25 : 1) + Math.min(0.35, combo * 0.02), r.big);
            if (A.audio.rhythm) A.audio.rhythm(rhythmBonus);
            if (combo > 0 && combo % 6 === 0) A.audio.rattle(0.08);
            // живая флейта поверх трека спорила с его мелодией — её ведёт сам трек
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

        // часы держатся за сам трек, но подтягиваются понемногу: сдвиг начала
        // отсчёта на всю ошибку сразу перебрасывал счёт такта через границу
        // туда-сюда, и шаман молотил в бубен каждую кадру
        if (A.audio && A.audio.gamePhase) {
            const ph = A.audio.gamePhase();
            if (ph != null) {
                const want = ph % BEAT;
                const cur = (((now - beatBase) % BEAT) + BEAT) % BEAT;
                let d = want - cur;
                if (d > BEAT / 2) d -= BEAT;
                else if (d < -BEAT / 2) d += BEAT;
                // до первого удара забега можно прыгнуть сразу, потом — понемногу
                // сдвиг начала отсчёта назад двигает фазу вперёд: знак минус,
                // иначе ошибка удваивалась каждый кадр и уезжала от трека
                if (Math.abs(d) > 2) beatBase -= lastBeat < 0 ? d : Math.max(-25, Math.min(25, d));
            }
        }

        // такт только идёт вперёд: повторный удар на том же такте — уже баг
        const bi = Math.floor((now - beatBase) / BEAT);
        if (bi > lastBeat) {
            lastBeat = bi;
            if (mode === 'play') {
                if (A.audio && A.audio.pulse) A.audio.pulse(bi, combo);
                const el = (now - startedAt) / 1000;
                // руны рождаются ровно на удар бубна: сначала через удар,
                // потом на каждый удар — рун на экране заметно больше
                const every = el < 20 ? 2 : 1;
                if (bi % every === 0) ignite(now);
            }
        }

        if (mode === 'play') {
            for (let i = runes.length - 1; i >= 0; i--) {
                const r = runes[i];
                if (now - r.born > r.life) {
                    runes.splice(i, 1);
                    combo = 0;
                    missAt = now;
                    shake = Math.max(shake, 7);
                    showJudge('miss', now);
                    if (A.audio) A.audio.missHit();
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
        const bp = (((now - beatBase) % BEAT) + BEAT) % BEAT / BEAT;
        drawSky(now);
        drawTotem(W * (portrait ? 0.048 : TOTEM_L), portrait ? 0.68 : 0.86, now);
        drawTotem(W * (portrait ? 0.952 : TOTEM_R), portrait ? 0.62 : 0.78, now);
        drawFloor(now, bp);
        g.save();
        if (shake > 0.2) {
            g.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
        }
        drawRunes(now, bp);
        scaled(function () { drawShaman(now, bp); });
        drawEffects(now);
        drawDust(now);
        g.restore();
        scaled(function () { drawBeatRing(now); });
        drawMiss(now);
        drawJudgment(now);
        drawBankFlash(now);
        drawHint(now);
    }

    // сцена вокруг ног шамана масштабируется целиком, чтобы на узком экране
    // фигура и бубен были крупными; руны остаются в своих точках
    function scaled(fn) {
        if (shamanScale === 1) {
            fn();
            return;
        }
        g.save();
        g.translate(CX, GROUND);
        g.scale(shamanScale, shamanScale);
        g.translate(-CX, -GROUND);
        fn();
        g.restore();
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

        const halo = g.createRadialGradient(CX, GROUND - 168, 40, CX, GROUND - 138, GROUND * 0.98);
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
        const fog = g.createLinearGradient(0, GROUND - 224, 0, GROUND - 98);
        fog.addColorStop(0, 'rgba(120,140,160,.10)');
        fog.addColorStop(1, 'rgba(120,140,160,0)');
        g.fillStyle = fog;
        g.fillRect(0, GROUND - 224, W, 126);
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
        g.fillStyle = '#100b08';
        g.fillRect(0, GROUND - 4, W, H - GROUND + 4);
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
        const step = Math.sin(now / (BEAT / 2));
        const lift = liftAt(now);
        // на замахе он откидывается, на ударе подаётся вперёд к бубну
        const sway = Math.sin(now / 1150) * 0.028 + (1 - lift) * 0.042;
        const hit = Math.max(Math.max(0, 1 - (now - hitAt) / 300), beatHit(now) * 0.9);
        const hipY = GROUND - 120 - bob * 0.35 + (1 - lift) * 2;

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
        drawHead(now, bp, hit);
        g.restore();

        // бубен перед телом, руки поверх бубна: предплечья не прячутся за кожей
        drawDrum(now, hit);
        g.save();
        g.translate(CX, hipY);
        g.rotate(sway);
        drawArms(now, hipY, lift);
        g.restore();
        drawPalms(now, hipY, lift, hit);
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

    // ---------- руки ----------
    // замах идёт на подъёме такта, удар — ровно в удар барабанного трека
    function liftAt(now) {
        const ph = (((now - beatBase) % BEAT) + BEAT) % BEAT / BEAT;
        let lift;
        if (ph < 0.9) {
            const t = Math.max(0, Math.min(1, (ph - 0.4) / 0.5));
            lift = t * t * (3 - 2 * t);
        } else {
            const t = Math.min(1, (ph - 0.9) / 0.1);
            lift = 1 - t * t;         // падение за 71 мс: рука бьёт, а не опускается
        }
        const since = now - hitAt;
        if (since >= 0 && since < 240) lift *= 1 - Math.pow(1 - since / 240, 1.5);
        return Math.max(0, Math.min(1, lift));
    }

    // короткий удар по коже от самого шамана, в такт
    function beatHit(now) {
        const ph = (((now - beatBase) % BEAT) + BEAT) % BEAT / BEAT;
        return ph < 0.2 ? 1 - ph / 0.2 : 0;
    }

    // две кости и локоть: рука гнётся, а не тянется прямой палкой через весь кадр
    function armIK(sx, sy, tx, ty, L1, L2, side) {
        let dx = tx - sx, dy = ty - sy;
        let d = Math.hypot(dx, dy) || 0.001;
        const maxD = (L1 + L2) * 0.995;
        if (d > maxD) {
            dx *= maxD / d;
            dy *= maxD / d;
            d = maxD;
        }
        const base = Math.atan2(dy, dx);
        const cosA = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d);
        const ang = Math.acos(Math.max(-1, Math.min(1, cosA)));
        return {
            ex: sx + Math.cos(base + side * ang) * L1,
            ey: sy + Math.sin(base + side * ang) * L1,
            tx: sx + dx,
            ty: sy + dy
        };
    }

    function limb(sx, sy, ex, ey, tx, ty, w) {
        g.lineCap = 'round';
        g.lineJoin = 'round';
        // тёмный контур, потом загорелая кожа: рука видна и на плаще, и на бубне
        g.strokeStyle = '#241509';
        g.lineWidth = w;
        g.beginPath();
        g.moveTo(sx, sy);
        g.lineTo(ex, ey);
        g.lineTo(tx, ty);
        g.stroke();
        g.strokeStyle = '#8a6541';
        g.lineWidth = w * 0.68;
        g.beginPath();
        g.moveTo(sx + 1, sy + 6);
        g.lineTo(ex, ey);
        g.lineTo(tx, ty);
        g.stroke();
        g.strokeStyle = 'rgba(198,152,106,.5)';
        g.lineWidth = w * 0.2;
        g.beginPath();
        g.moveTo(sx + 3, sy + 8);
        g.lineTo(ex + 1, ey + 2);
        g.stroke();
        g.fillStyle = '#8a6541';
        g.beginPath();
        g.arc(ex, ey, w * 0.34, 0, 7);
        g.fill();
    }

    // правая ладонь над кожей, левая держит бубен за дальний край
    function armTargets(hipY, lift) {
        const skx = DRUM_X - CX, sky = DRUM_Y - hipY;
        return {
            rx: skx + 22 + lift * 16,
            ry: sky - 10 - lift * 44,
            lx: skx - 44,
            ly: sky - 4
        };
    }

    function drawArms(now, hipY, lift) {
        const t = armTargets(hipY, lift);
        const R = armIK(52, -104, t.rx, t.ry, 60, 54, -1);
        limb(52, -104, R.ex, R.ey, R.tx, R.ty, 26);
        const L = armIK(-52, -104, t.lx, t.ly, 62, 52, 1);
        limb(-52, -104, L.ex, L.ey, L.tx, L.ty, 24);
    }

    // ладони рисуются поверх бубна: удар виден на коже, а не за ней
    function drawPalms(now, hipY, lift, hit) {
        const t = armTargets(hipY, lift);

        // тень ладони на коже растёт с замахом: видно, что рука поднята над бубном
        if (lift > 0.05) {
            g.fillStyle = 'rgba(38,22,9,' + (0.3 * lift).toFixed(3) + ')';
            g.beginPath();
            g.ellipse(CX + t.rx + 7, hipY + t.ry + lift * 44 + 8,
                11 + lift * 9, 7 + lift * 6, 0, 0, 7);
            g.fill();
        }

        g.save();
        g.translate(CX + t.rx, hipY + t.ry);
        g.rotate(0.5 - lift * 0.55);
        g.fillStyle = '#a87a4e';
        g.strokeStyle = 'rgba(44,25,10,.9)';
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(0, 0, 14 - hit * 2, 9 + hit * 2, 0, 0, 7);
        g.fill();
        g.stroke();
        g.strokeStyle = 'rgba(44,25,10,.45)';
        g.lineWidth = 1.6;
        for (let i = -1; i <= 1; i++) {
            g.beginPath();
            g.moveTo(i * 5, -6);
            g.lineTo(i * 6, 5);
            g.stroke();
        }
        if (hit > 0.2) {
            g.fillStyle = 'rgba(255,240,210,' + (0.5 * hit).toFixed(3) + ')';
            g.beginPath();
            g.ellipse(0, 0, 16, 11, 0, 0, 7);
            g.fill();
        }
        g.restore();

        g.save();
        g.translate(CX + t.lx, hipY + t.ly);
        g.rotate(-0.2);
        g.fillStyle = '#a87a4e';
        g.strokeStyle = 'rgba(44,25,10,.9)';
        g.lineWidth = 2;
        g.beginPath();
        g.ellipse(0, 0, 12, 9, 0, 0, 7);
        g.fill();
        g.stroke();
        g.strokeStyle = '#a87a4e';
        g.lineWidth = 5;
        g.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
            g.beginPath();
            g.moveTo(-3 + i * 4, -5);
            g.lineTo(1 + i * 4, 8);
            g.stroke();
        }
        g.restore();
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
        // подставки нет: крупный бубен он держит сам, левой рукой за обод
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
            const dent = g.createRadialGradient(22, -10, 2, 22, -10, 26 + hit * 10);
            dent.addColorStop(0, 'rgba(120,80,40,' + (0.5 * hit).toFixed(3) + ')');
            dent.addColorStop(1, 'rgba(120,80,40,0)');
            g.fillStyle = dent;
            g.beginPath();
            g.arc(22, -10, 26 + hit * 10, 0, 7);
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

    // кольцо такта рисуется поверх рук: метка на бубне не должна прятаться
    // за ладонями в самый момент удара
    function drawBeatRing(now) {
        const bp = (((now - beatBase) % BEAT) + BEAT) % BEAT / BEAT;
        // бубен рисуется крупнее вокруг фигуры, кольцо такта повторяет его размер
        const RING = DRUM_R * shamanScale + 22;
        const goodHalf = RHYTHM_GOOD / BEAT;
        const perfHalf = RHYTHM_PERFECT / BEAT;
        // золотые окна и подсветка искры тоже смещены на JUDGE_LAG:
        // подсказка на кольце должна совпадать с тем, что засчитывается
        const lag = JUDGE_LAG / BEAT;
        const top = -Math.PI / 2;
        let rel = bp - lag;
        rel = rel - Math.floor(rel);
        const dist = Math.min(rel, 1 - rel);
        const inGood = dist <= goodHalf;
        const inPerfect = dist <= perfHalf;
        const win = top + lag * Math.PI * 2;
        g.save();
        g.translate(DRUM_X, GROUND + (DRUM_Y - GROUND) * shamanScale);

        g.strokeStyle = 'rgba(130,240,255,.22)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(0, 0, RING, 0, 7);
        g.stroke();

        g.strokeStyle = inGood ? 'rgba(255,208,130,.95)' : 'rgba(255,208,130,.55)';
        g.lineWidth = 7;
        g.beginPath();
        g.arc(0, 0, RING, win - goodHalf * Math.PI * 2, win + goodHalf * Math.PI * 2);
        g.stroke();

        g.strokeStyle = 'rgba(255,225,155,' + (inPerfect ? 1 : 0.72) + ')';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(0, 0, RING + 8, win - perfHalf * Math.PI * 2, win + perfHalf * Math.PI * 2);
        g.stroke();

        const ang = top + bp * Math.PI * 2;
        const dotR = 8 + (inPerfect ? 3 : 0);
        g.fillStyle = inPerfect ? '#fff3cc' : (inGood ? '#ffd48a' : 'rgba(160,246,255,.95)');
        g.shadowColor = inGood ? 'rgba(255,170,70,1)' : 'rgba(90,230,255,.9)';
        g.shadowBlur = inGood ? 20 : 10;
        g.beginPath();
        g.arc(Math.cos(ang) * RING, Math.sin(ang) * RING, dotR, 0, 7);
        g.fill();
        g.shadowBlur = 0;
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
            const label = p.isRhythm ? p.gain : ('+' + p.gain);
            g.fillText(label, p.x, p.y - 20 - age * 42);
            g.globalAlpha = 1;
        }

        const ca = (now - comboAt) / 700;
        if (combo >= 2 && ca >= 0 && ca < 1) {
            g.globalAlpha = 1 - ca;
            g.fillStyle = 'rgba(160,250,255,.92)';
            g.font = '700 22px "PT Serif", Georgia, serif';
            g.textAlign = 'center';
            g.fillText('×' + combo, CX, (portrait ? GROUND + 42 : 96) - ca * 18);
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

    // крупная оценка ритма: игрок сразу видит, попал он в такт или нет
    const JUDGE_STYLE = {
        in:    {text: 'judgeIn',    color: '#ffe3a1', glow: 'rgba(255,150,50,.95)', size: 46},
        near:  {text: 'judgeNear',  color: '#ffeccb', glow: 'rgba(255,180,90,.7)',  size: 38},
        off:   {text: 'judgeOff',   color: '#b9cddc', glow: 'rgba(120,180,210,.55)', size: 34},
        miss:  {text: 'judgeMiss',  color: '#ff8a64', glow: 'rgba(220,60,30,.8)',   size: 44},
        whiff: {text: 'judgeWhiff', color: '#a8907f', glow: 'rgba(140,80,50,.45)', size: 28}
    };

    function drawJudgment(now) {
        const age = (now - judgeAt) / 680;
        if (age < 0 || age >= 1) return;
        const st = JUDGE_STYLE[judgeKind] || JUDGE_STYLE.off;
        const pop = age < 0.16 ? 1.3 - (age / 0.16) * 0.3 : 1;
        const alpha = age < 0.62 ? 1 : 1 - (age - 0.62) / 0.38;
        g.save();
        g.globalAlpha = Math.max(0, alpha);
        g.translate(CX, JUDGE_Y - age * 14);
        g.scale(pop, pop);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '700 ' + st.size + 'px "PT Serif", Georgia, serif';
        // тёмная обводка: слово читается и на лице шамана, и на небе
        g.lineWidth = 5;
        g.lineJoin = 'round';
        g.strokeStyle = 'rgba(5,5,9,.72)';
        g.strokeText(G[st.text], 0, 0);
        g.shadowColor = st.glow;
        g.shadowBlur = 24;
        g.fillStyle = st.color;
        g.fillText(G[st.text], 0, 0);
        g.shadowBlur = 0;
        if (judgeKind === 'in') {
            g.strokeStyle = 'rgba(255,214,150,.75)';
            g.lineWidth = 2;
            g.beginPath();
            g.moveTo(-54, st.size * 0.72);
            g.lineTo(54, st.size * 0.72);
            g.stroke();
        }
        g.restore();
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
        g.font = '400 ' + (portrait ? 21 : 18) + 'px "PT Serif", Georgia, serif';
        g.textAlign = 'center';
        g.fillText(G.hintShort, CX, portrait ? H - 24 : H - 32);
        g.globalAlpha = 1;
    }

    function canvasPoint(e) {
        const r = canvas.getBoundingClientRect();
        return {
            x: (e.clientX - r.left) * (W / r.width),
            y: (e.clientY - r.top) * (H / r.height)
        };
    }

    soundOn.addEventListener('click', function () {
        if (A.audio) A.audio.toggle();
        syncSound();
        window.dispatchEvent(new Event('altar-sound'));
    });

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
    layout();
    let resizeTimer = 0;

    // поворот телефона, спрятанная адресная строка и первая отрисовка сцены
    // меняют рамку холста — пересчитываем её по факту, а не по окну
    function scheduleLayout() {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            layout();
            paintStats();
        }, 140);
    }

    window.addEventListener('resize', scheduleLayout);
    window.addEventListener('orientationchange', scheduleLayout);
    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(scheduleLayout).observe(stage);
    }
    paintStats();
    A.game = {open: open, close: close, syncSound: syncSound};
})();
