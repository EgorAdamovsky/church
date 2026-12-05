(function () {
  const A = window.ALTAR;
  let ctx = null, master = null, bus = null;
  let started = false, loopTimer = null, beat = 0, windGain = null, loopPaused = false;

  let enabled = localStorage.getItem('altar.muted') !== '1';

  // два готовых трека, собранных tools/make_music.py из бубна, флейты, трещоток и ветра
  const MUSIC = {
    path: {url: 'audio/ritual-path.mp3', gain: 0.5, loading: false, failed: false},
    drums: {url: 'audio/ritual-drums.mp3?v=13', gain: 0.65, loading: false, failed: false}
  };
  const nodes = {};
  let musicTarget = 'path';
  let gameAt = 0, gameLoop = 0;

  function makeCtx() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? 0.8 : 0;
    master.connect(ctx.destination);
    bus = ctx.createGain();
    bus.gain.value = 0.9;
    bus.connect(master);
    startWind();
    return ctx;
  }

  function startWind() {
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * 3);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
      d[i] = last * 2.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0.03;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 0.035;
    lfo.connect(lg).connect(windGain.gain);
    src.connect(f).connect(windGain).connect(bus);
    src.start();
    lfo.start();
  }

  function env(node, peak, attack, decay, when) {
    const t = when != null ? when : ctx.currentTime;
    node.gain.setValueAtTime(0.0001, t);
    node.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    node.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return t;
  }

  function noiseBurst(dur, freq, vol, type) {
    if (!ctx || !enabled) return;
    const n = Math.max(2, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type || 'lowpass'; f.frequency.value = freq; f.Q.value = 0.8;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(f).connect(g).connect(bus);
    src.start();
  }

  // кожаный бубен: низкий корпус + шлепок по коже, без электронного писка
  function drum(vol, low) {
    if (!ctx || !enabled) return;
    vol = vol == null ? 0.3 : vol;
    low = low || 1;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(92 * low, t);
    o.frequency.exponentialRampToValueAtTime(38 * low, t + 0.5);
    env(g, vol, 0.01, 0.58, t);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + 0.72);

    const slap = ctx.createOscillator(), sg = ctx.createGain();
    slap.type = 'sine';
    slap.frequency.setValueAtTime(210 * low, t);
    slap.frequency.exponentialRampToValueAtTime(90 * low, t + 0.08);
    env(sg, vol * 0.35, 0.004, 0.1, t);
    slap.connect(sg).connect(bus);
    slap.start(t); slap.stop(t + 0.16);
    noiseBurst(0.12, 420 * low, vol * 0.26);
  }

  // удар по руне: щелчок, шлепок по коже и низкий гул — он слышен поверх трека
  function strike(level, big) {
    if (!ctx || !enabled) return;
    level = level == null ? 1 : level;
    const t = ctx.currentTime;
    const low = (big ? 0.84 : 1) * (1 + Math.random() * 0.04);
    noiseBurst(0.03, 2600, 0.18 * level, 'highpass');

    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(245 * low, t);
    o.frequency.exponentialRampToValueAtTime(84 * low, t + 0.09);
    env(g, 0.4 * level, 0.003, 0.16, t);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + 0.24);

    const o2 = ctx.createOscillator(), g2 = ctx.createGain();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(118 * low, t);
    o2.frequency.exponentialRampToValueAtTime(46 * low, t + 0.4);
    env(g2, 0.46 * level, 0.006, 0.5, t);
    o2.connect(g2).connect(bus);
    o2.start(t); o2.stop(t + 0.6);

    if (big) rattle(0.09);
  }

  // промах и погасшая руна: глухой тычок без щелчка
  function missHit() {
    if (!ctx || !enabled) return;
    const t = ctx.currentTime;
    noiseBurst(0.07, 240, 0.1, 'lowpass');
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(88, t);
    o.frequency.exponentialRampToValueAtTime(50, t + 0.14);
    env(g, 0.16, 0.004, 0.16, t);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + 0.22);
  }

  // трещотка из нескольких сухих семян, а не белый шум одним куском
  function rattle(vol) {
    if (!ctx || !enabled) return;
    vol = vol == null ? 0.08 : vol;
    const n = 3 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + i * (0.012 + Math.random() * 0.018);
      const len = 0.012 + Math.random() * 0.016;
      const buf = ctx.createBuffer(1, Math.max(2, Math.floor(ctx.sampleRate * len)), ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let j = 0; j < d.length; j++) d[j] = (Math.random() * 2 - 1) * (1 - j / d.length);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 1300 + Math.random() * 1600; f.Q.value = 1.2;
      const g = ctx.createGain(); g.gain.value = vol / n * 1.8;
      src.connect(f).connect(g).connect(bus);
      src.start(t);
    }
  }

  // оценка ритма: в такт звенит костью, мимо такта — глухо, как промах по коже
  function rhythm(bonus) {
    if (!ctx || !enabled) return;
    const t = ctx.currentTime;
    if (bonus >= 2) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1760, t);
      o.frequency.exponentialRampToValueAtTime(2640, t + 0.05);
      env(g, 0.11, 0.002, 0.16, t);
      o.connect(g).connect(bus);
      o.start(t); o.stop(t + 0.2);
      rattle(0.032);
    } else if (bonus >= 1) {
      tick(0.05);
    } else {
      noiseBurst(0.05, 280, 0.07, 'lowpass');
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(118, t);
      o.frequency.exponentialRampToValueAtTime(62, t + 0.12);
      env(g, 0.11, 0.004, 0.14, t);
      o.connect(g).connect(bus);
      o.start(t); o.stop(t + 0.18);
    }
  }

  // короткий сухой щелчок по дереву вместо интерфейсного «бипа»
  function tick(vol) {
    if (!ctx || !enabled) return;
    vol = vol == null ? 0.05 : vol;
    const t = ctx.currentTime;
    noiseBurst(0.022, 900, vol * 0.7, 'bandpass');
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(210, t);
    o.frequency.exponentialRampToValueAtTime(110, t + 0.045);
    env(g, vol * 0.4, 0.002, 0.055, t);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + 0.08);
  }

  // костяная флейта: синус + дыхание, медленная атака и живое вибрато
  function flute(freq, dur, vol) {
    if (!ctx || !enabled) return;
    dur = dur || 1.4; vol = vol == null ? 0.06 : vol;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.002;
    const o2g = ctx.createGain(); o2g.gain.value = 0.16;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1900; lp.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.22);
    g.gain.setValueAtTime(vol, t + Math.max(0.24, dur - 0.35));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 4.6;
    const lg = ctx.createGain(); lg.gain.value = freq * 0.006;
    lfo.connect(lg).connect(o.frequency);
    o.connect(lp); o2.connect(o2g).connect(lp); lp.connect(g).connect(bus);
    const n = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const nd = buf.getChannelData(0);
    for (let i = 0; i < n; i++) nd[i] = (Math.random() * 2 - 1) * 0.5;
    const breath = ctx.createBufferSource(); breath.buffer = buf;
    const bf = ctx.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = freq * 2.2; bf.Q.value = 0.8;
    const bg = ctx.createGain(); bg.gain.value = vol * 0.12;
    breath.connect(bf).connect(bg).connect(bus);
    o.start(t); o2.start(t); lfo.start(t); breath.start(t);
    o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05); breath.stop(t + dur + 0.05);
  }

  // ---------- готовые треки ----------

  function ensureTrack(key) {
    const track = MUSIC[key];
    if (!ctx || nodes[key] || track.loading || track.failed) return;
    track.loading = true;
    fetch(track.url)
      .then(r => {
        if (!r.ok) throw new Error('http');
        return r.arrayBuffer();
      })
      .then(ab => new Promise((res, rej) => ctx.decodeAudioData(ab, res, rej)))
      .then(buf => {
        const gain = ctx.createGain();
        gain.gain.value = 0;
        gain.connect(bus);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.connect(gain);
        src.start();
                 nodes[key] = {gain, src, buffer: buf};
         // трек загрузился успешно — синтетический запасной цикл больше не нужен
         if (loopTimer) { clearInterval(loopTimer); loopTimer = null; }
         // сразу ставим громкость без долгого фейда
         gain.gain.cancelScheduledValues(ctx.currentTime);
         gain.gain.setValueAtTime(key === musicTarget && enabled ? MUSIC[key].gain : 0.0001, ctx.currentTime);
         applyMix(true);
      })
      .catch(() => {
        track.failed = true;
        startLoop();
      })
      .finally(() => {
        track.loading = false;
      });
  }

     function applyMix(immediate, fast) {
    if (!ctx) return;
    Object.keys(MUSIC).forEach(key => {
      const n = nodes[key];
      if (!n) return;
      const want = key === musicTarget && enabled;
      const target = want ? MUSIC[key].gain : 0.0001;
      const now = ctx.currentTime;
      n.gain.gain.cancelScheduledValues(now);
      const tau = fast ? 0.12 : (immediate ? 1.6 : (want ? 1.1 : 0.6));
      n.gain.gain.setTargetAtTime(target, now, tau);
    });
  }

  function setTrack(name) {
    musicTarget = name;
    if (!ctx || !enabled) return;
    ensureTrack(name);
    if (name === 'drums') ensureTrack('path');
    applyMix(false);
  }

  const PENTA = [174.6, 196, 220, 261.6, 293.7];

  // живой ритм игры: тот же бубен, что звучит в треке, но удар точно
  // совпадает с рождением руны, а с серией добавляются слои
  function pulse(step, level) {
    if (!ctx || !enabled) return;
    const b = ((step % 4) + 4) % 4;
    const heat = Math.min(3, Math.floor((level || 0) / 7));
    drum(b === 0 ? 0.30 : 0.17, b === 0 ? 0.94 : 1.28);
    if (b === 2) drum(0.09, 1.62);
    rattle(0.018 + heat * 0.007);
    if (b % 2 === 1) tick(0.014 + heat * 0.004);
    if (heat > 1 && b === 3) rattle(0.03);
  }

  function startLoop() {
    if (loopTimer || !ctx) return;
    beat = 0;
    loopTimer = setInterval(() => {
      if (!ctx || !enabled || document.hidden || loopPaused) return;
      const b = beat % 16;
      if (b === 0 || b === 8) drum(0.13, 1);
      else if (b === 4 || b === 12) drum(0.06, 1.5);
      if (b % 2 === 1) rattle(0.016);
      if (b === 0 && Math.random() < 0.6) {
        flute(PENTA[(Math.random() * PENTA.length) | 0], 1.7, 0.03);
      }
      beat++;
    }, 700);
  }

  // трек игры стартует с первого удара заново: часы игры привязываются к нему,
  // поэтому руны рождаются точно в бубен, а не «где-то рядом»
  function startGameTrack() {
    if (!ctx || !enabled) return;
    const n = nodes.drums;
    if (!n) {
      ensureTrack('drums');
      const check = setInterval(() => {
        if (nodes.drums) {
          clearInterval(check);
          startGameTrack();
        }
      }, 100);
      setTimeout(() => clearInterval(check), 5000);
      return;
    }
    try { n.src.stop(); } catch (e) {}
    const src = ctx.createBufferSource();
    src.buffer = n.buffer;
    src.loop = true;
    src.connect(n.gain);
    // старт с запасом: позиция источника известна точно, а не «примерно сейчас»
    const at = ctx.currentTime + 0.03;
    src.start(at);
    gameAt = at;
    gameLoop = n.buffer.duration || 0;
    n.src = src;
    // сразу ставим громкость, без долгого фейда
    n.gain.gain.cancelScheduledValues(ctx.currentTime);
    n.gain.gain.setValueAtTime(MUSIC.drums.gain, ctx.currentTime);
  }

  // где сейчас игровой трек внутри своей петли, с поправкой на задержку вывода:
  // руны и оценка такта должны совпадать с тем ударом, который слышно
  function gamePhase() {
    if (!ctx || !enabled || !gameLoop || !gameAt) return null;
    const lat = ctx.outputLatency || ctx.baseLatency || 0;
    let pos = ctx.currentTime - lat - gameAt;
    if (pos < 0) pos = 0;            // трек ещё не зазвучал — стоим на первом ударе
    return (pos % gameLoop) * 1000;
  }

  function clock() {
    return ctx ? ctx.currentTime : null;
  }

  function start() {
    if (!enabled) return;
    if (!makeCtx()) return;
    started = true;
    ensureTrack('path');
    ensureTrack('drums');
    setTrack(musicTarget);
  }

  function toggle() {
    enabled = !enabled;
    localStorage.setItem('altar.muted', enabled ? '0' : '1');
          if (enabled) {
      start();
      if (master && ctx) master.gain.linearRampToValueAtTime(0.8, ctx.currentTime + 0.3);
      applyMix(false);
    } else if (master && ctx) {
      master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    }
    return enabled;
  }

     A.audio = {
     start, toggle,
     get enabled() { return enabled; },
     get ready() { return started; },
    drum, rattle, tick, flute, pulse, strike, missHit, rhythm, gamePhase,
    startGameTrack, clock,
    gameMode(on) {
      loopPaused = !!on;
      musicTarget = on ? 'drums' : 'path';
      if (!ctx || !enabled) return;
      ensureTrack(on ? 'drums' : 'path');
      if (on) ensureTrack('path');
      // в игре фон глохнет почти сразу: иначе мелодия тонет в старой музыке
      applyMix(false, !!on);
      if (on) {
        startGameTrack();
        // если трек уже загружен — сразу ставим громкость
        const n = nodes.drums;
        if (n) {
          n.gain.gain.cancelScheduledValues(ctx.currentTime);
          n.gain.gain.setValueAtTime(MUSIC.drums.gain, ctx.currentTime);
        }
      } else {
        // игра закрыта: полностью глушим и останавливаем барабанный трек,
        // чтобы он не продолжал звучать на алтаре
        const n = nodes.drums;
        if (n) {
          try { if (n.src) n.src.stop(); } catch (e) {}
          n.src = null;
          n.gain.gain.cancelScheduledValues(ctx.currentTime);
          n.gain.gain.setValueAtTime(0.0001, ctx.currentTime);
        }
      }
    },
    suspend() { if (master && ctx) master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.2); },
    resume() { if (master && ctx && enabled) master.gain.linearRampToValueAtTime(0.8, ctx.currentTime + 0.2); }
  };

  // первый жест — запуск звука (политика браузеров)
  function firstGesture() {
    if (enabled) start();
    window.removeEventListener('pointerdown', firstGesture);
    window.removeEventListener('keydown', firstGesture);
  }
  window.addEventListener('pointerdown', firstGesture);
  window.addEventListener('keydown', firstGesture);
})();
