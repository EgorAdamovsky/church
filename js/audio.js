(function () {
  const A = window.ALTAR;
  let ctx = null, master = null, bus = null;
  let started = false, loopTimer = null, beat = 0, windGain = null, loopPaused = false;

  let enabled = localStorage.getItem('altar.muted') !== '1';

  function makeCtx() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = enabled ? 0.5 : 0;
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
    windGain.gain.value = 0.12;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 0.05;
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

  function drum(vol, low) {
    if (!ctx || !enabled) return;
    vol = vol == null ? 0.3 : vol;
    low = low || 1;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(118 * low, t);
    o.frequency.exponentialRampToValueAtTime(41 * low, t + 0.24);
    env(g, vol, 0.006, 0.3, t);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + 0.4);
    noiseBurst(0.055, 900 * low, vol * 0.22);
  }

  function rattle(vol) {
    noiseBurst(0.07, 3400, vol == null ? 0.09 : vol, 'highpass');
  }

  function tick(vol) {
    if (!ctx || !enabled) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(520, t + 0.07);
    env(g, vol == null ? 0.09 : vol, 0.004, 0.09, t);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + 0.12);
  }

  function flute(freq, dur, vol) {
    if (!ctx || !enabled) return;
    dur = dur || 1.1; vol = vol == null ? 0.08 : vol;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.005;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = freq * 1.8; bp.Q.value = 1.4;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 4.8;
    const lg = ctx.createGain(); lg.gain.value = freq * 0.007;
    lfo.connect(lg).connect(o.frequency);
    o.connect(bp); o2.connect(bp); bp.connect(g).connect(bus);
    o.start(t); o2.start(t); lfo.start(t);
    o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
  }

  const PENTA = [174.6, 196, 220, 261.6, 293.7, 329.6, 392, 440];

  function startLoop() {
    if (loopTimer || !ctx) return;
    beat = 0;
    loopTimer = setInterval(() => {
      if (!ctx || !enabled || document.hidden || loopPaused) return;
      if (beat % 4 === 0) drum(0.16, 1);
      if (beat % 8 === 2) drum(0.08, 1.6);
      if (beat % 8 === 6) drum(0.07, 2.3);
      if (beat % 2 === 0 && Math.random() < 0.55) rattle(0.045);
      if (beat % 32 === 13 || beat % 32 === 25) {
        flute(PENTA[(Math.random() * PENTA.length) | 0], 1.5, 0.07);
      }
      beat = (beat + 1) % 64;
    }, 620);
  }

  function start() {
    if (!enabled) return;
    if (!makeCtx()) return;
    startLoop();
    started = true;
  }

  function toggle() {
    enabled = !enabled;
    localStorage.setItem('altar.muted', enabled ? '0' : '1');
    if (enabled) {
      start();
      if (master && ctx) master.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 0.25);
    } else if (master && ctx) {
      master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
    }
    return enabled;
  }

  A.audio = {
    start, toggle,
    get enabled() { return enabled; },
    get ready() { return started; },
    drum, rattle, tick, flute,
    gameMode(on) { loopPaused = !!on; },
    suspend() { if (master && ctx) master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.2); },
    resume() { if (master && ctx && enabled) master.gain.linearRampToValueAtTime(0.5, ctx.currentTime + 0.2); }
  };

  // первый жест — запуск звука (политика браузеров)
  function firstGesture() {
    if (enabled) start();
    window.removeEventListener('pointerdown', firstGesture);
    window.removeEventListener('keydown', firstGesture);
  }
  window.addEventListener('pointerdown', firstGesture, { once: false });
  window.addEventListener('keydown', firstGesture, { once: false });
})();
