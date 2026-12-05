"""
Локальная музыка для алтаря.

Ничего не скачивается и не берётся из сети: два трека собраны здесь же из
примитивных инструментов — кожаный бубен, трещотки, костяная флейта, ветер,
низкий гул. Пишутся в audio/*.mp3 (моно, 80 kbps), чтобы страница оставалась
лёгкой.

    python tools/make_music.py
"""

import math
import os
import wave

import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'audio')


# ---------------------------------------------------------------- утилиты

def t_axis(seconds):
    return np.arange(int(seconds * SR), dtype=np.float64) / SR


def rng(seed):
    return np.random.default_rng(seed)


def env_exp(n, attack, decay):
    a = max(1, int(attack * SR))
    d = max(1, n - a)
    e = np.concatenate([
        np.linspace(0.0, 1.0, a, endpoint=False) ** 0.6,
        np.exp(-np.linspace(0.0, 5.0, d)) * (1.0 - np.linspace(0.0, 1.0, d) ** 2 * 0.0),
    ])
    if e.size < n:
        e = np.pad(e, (0, n - e.size))
    return e[:n]


def lowpass(x, cutoff):
    """Однополюсный ФНЧ (устойчивая рекурсия)."""
    from scipy.signal import lfilter
    a = math.exp(-2.0 * math.pi * float(cutoff) / SR)
    return lfilter([1.0 - a], [1.0, -a], x)


def lowpass_sweep(x, low, high, cycles=8.0, phase=0.0):
    """Движущийся фильтр: кроссфейд между двумя ФНЧ по медленной синусоиде."""
    n = x.size
    m = 0.5 - 0.5 * np.cos(np.linspace(phase, phase + 2 * math.pi * cycles, n))
    mix = m * (0.55 + 0.45 * m)
    return lowpass(x, low) * (1.0 - mix) + lowpass(x, high) * mix


def highpass(x, cutoff):
    return x - lowpass(x, cutoff)


def norm(x):
    peak = np.max(np.abs(x)) or 1.0
    return x / peak


# ---------------------------------------------------------------- реверб

def impulse(seconds=2.6, seed=7):
    n = int(seconds * SR)
    r = rng(seed)
    ir = r.normal(0.0, 1.0, n) * np.exp(-np.linspace(0, 7.0, n))
    ir = lowpass(ir, 2600)
    ir[: int(0.012 * SR)] *= 0.2
    # редкие ранние отражения — «камень вокруг»
    for delay, gain in ((0.031, .5), (0.057, .36), (0.089, .3), (0.127, .22)):
        i = int(delay * SR)
        if i < n:
            ir[i] += gain
    return ir / np.max(np.abs(ir))


def convolve(x, h):
    n = 1
    while n < x.size + h.size:
        n *= 2
    y = np.fft.irfft(np.fft.rfft(x, n) * np.fft.rfft(h, n), n)
    return y[: x.size]


# ---------------------------------------------------------------- инструменты

def frame_drum(vel=1.0, root=64.0, seed=1):
    """Бубен: низкая мембрана, шлепок кожи и короткий дребезг обода."""
    n = int(0.85 * SR)
    t = np.arange(n) / SR
    r = rng(seed)

    f = root * (1.0 + 1.4 * np.exp(-t * 26))
    phase = 2 * math.pi * np.cumsum(f) / SR
    body = np.sin(phase) * np.exp(-t * 5.2)
    body += 0.32 * np.sin(phase * 2.02) * np.exp(-t * 9.0)
    body += 0.12 * np.sin(phase * 3.11) * np.exp(-t * 14.0)

    skin = r.normal(0, 1, n)
    skin = highpass(skin, 220)
    skin = lowpass(skin, 2600)
    skin *= np.exp(-t * 42) * 0.55

    frame = r.normal(0, 1, n) * np.exp(-t * 60) * 0.16
    return (body + skin + frame) * vel


def rattle(vel=1.0, seed=2, spread=0.09):
    """Трещотка: горсть сухих зёрен, каждое со своим щелчком."""
    n = int(0.42 * SR)
    out = np.zeros(n)
    r = rng(seed)
    for _ in range(11):
        st = int(abs(r.normal(0, spread)) * SR)
        if st >= n - 400:
            continue
        ln = int((0.008 + abs(r.normal(0, 0.006))) * SR)
        ln = min(ln, n - st)
        g = r.normal(0, 1, ln) * np.exp(-np.linspace(0, 5, ln)) * (0.4 + r.random())
        out[st:st + ln] += g
    out = highpass(out, 900)
    out = lowpass(out, 6000)
    return norm(out) * 0.5 * vel


def flute(freq, dur, vel=1.0, seed=3, vibrato=4.8, breath=1.0):
    """Костяная флейта: дыхание, вибрато, мягкая атака и хвост."""
    n = int((dur + 0.35) * SR)
    t = np.arange(n) / SR
    r = rng(seed)

    vib = np.sin(2 * math.pi * vibrato * t) * (freq * 0.0055) * np.clip(t / 0.5, 0, 1)
    glide = np.linspace(1.0, 1.0, n)
    if n > 40:
        glide[:200] = np.linspace(0.975, 1.0, 200)
    f = (freq + vib) * glide
    ph = 2 * math.pi * np.cumsum(f) / SR

    tone = np.sin(ph)
    tone += 0.22 * np.sin(ph * 2.0) * np.exp(-t * 1.4)
    tone += 0.07 * np.sin(ph * 3.01)
    tone += 0.03 * np.sin(ph * 4.02)

    br = r.normal(0, 1, n)
    br = highpass(br, freq * 1.4)
    br = lowpass(br, freq * 4.5)
    br *= 0.16 * breath

    a = int(0.14 * SR)
    rel = int(0.3 * SR)
    e = np.ones(n)
    e[:a] = np.linspace(0, 1, a) ** 1.5
    e[-rel:] *= np.linspace(1, 0, rel) ** 1.6
    e *= np.clip(t / dur * 1.6, 0, 1)
    e *= 1.0 - np.clip((t - dur) / 0.3, 0, 1) * 0.0
    tail = np.exp(-np.clip((t - dur) * 9, 0, 20))
    e *= np.where(t > dur, tail, 1.0)

    return (tone + br) * e * 0.42 * vel


def wind(n, seed=4, base=420.0):
    r = rng(seed)
    noise = r.normal(0, 1, n)
    # коричневый шум: мягче белого на слух
    noise = np.cumsum(noise)
    noise -= np.linspace(noise[0], noise[-1], n)
    noise = norm(noise)
    body = lowpass_sweep(noise, max(90.0, base * 0.35), min(1100.0, base * 1.3), 7.0)
    body = lowpass(body, 1100)
    amp = 0.55 + 0.28 * np.sin(np.linspace(0, 11 * math.pi, n)) \
        + 0.16 * np.sin(np.linspace(0, 29 * math.pi, n) + 1.7)
    return norm(body * np.clip(amp, 0.08, 1.0))


def drone_root(n, freq=55.0, seed=5):
    t = np.arange(n) / SR
    def saw(f, detune=0.0, phase=0.0):
        x = 2 * ((f * (1 + detune) * t + phase) % 1.0) - 1.0
        return x
    layer = saw(freq) * 0.45 + saw(freq * 2, 0.0015) * 0.2 + saw(freq * 3, -0.002) * 0.1
    layer += saw(freq * 1.5, 0.0022, 0.3) * 0.16      # квинта
    layer = lowpass(layer, 320)
    layer = lowpass(layer, 220)
    breathe = 0.6 + 0.4 * np.sin(2 * math.pi * 0.035 * t) + 0.12 * np.sin(2 * math.pi * 0.11 * t + 1)
    return layer * np.clip(breathe, 0.15, 1.0)


# ---------------------------------------------------------------- треки

def place(buf, sample, at):
    i = int(at * SR)
    if i < 0:
        sample = sample[-i:]
        i = 0
    end = min(buf.size, i + sample.size)
    if end > i:
        buf[i:end] += sample[: end - i]


NOTE = {
    'A2': 110.0, 'C3': 130.81, 'D3': 146.83, 'E3': 164.81, 'G3': 196.0,
    'A3': 220.0, 'C4': 261.63, 'D4': 293.66, 'E4': 329.63, 'G4': 392.0,
    'A4': 440.0, 'B4': 493.88, 'D5': 587.33,
}


def render_track(seconds, seed, tempo, drum_map, melody, drum_level=1.0,
                 flute_level=1.0, wind_level=1.0, drone_level=1.0, rattle_level=1.0):
    n = int(seconds * SR)
    r = rng(seed)
    dry = np.zeros(n)
    wet = np.zeros(n)
    beat = 60.0 / tempo

    # подложка: ветер и низкий гул
    drift = wind(n, seed + 1, 380 + 160 * r.random())
    place(dry, drift * 0.34 * wind_level, 0)
    place(wet, drift * 0.2 * wind_level, 0)

    dr = drone_root(n, 55.0, seed + 2)
    fade = np.ones(n)
    edge = int(6 * SR)
    fade[:edge] = np.linspace(0, 1, edge)
    fade[-edge:] = np.linspace(1, 0, edge)
    place(dry, dr * 0.12 * drone_level * fade, 0)

    # бубен и трещотки
    for bar, hits in drum_map.items():
        for pos, vel, kind in hits:
            at = (bar * 4 + pos) * beat
            if at >= seconds:
                continue
            if kind == 'r':
                s = rattle(vel * 0.5 * rattle_level, int(r.integers(0, 1 << 30)))
                place(dry, s * 0.5, at)
                place(wet, s * 0.35, at)
            else:
                low = 58.0 if kind == 'low' else 74.0
                s = frame_drum(vel * drum_level, low, int(r.integers(0, 1 << 30)))
                place(dry, s * 0.52, at)
                place(wet, s * 0.42, at + 0.004)

    # флейта
    for at, name, dur, vel in melody:
        if at >= seconds:
            continue
        s = flute(NOTE[name], dur, vel * flute_level, int(r.integers(0, 1 << 30)))
        place(dry, s * 0.5, at)
        place(wet, s * 0.7, at + 0.012)

    mix = dry + convolve(wet, impulse(2.8, seed + 9)) * 0.34
    peak = float(np.max(np.abs(mix))) or 1.0
    mix = np.tanh(mix / peak * 1.15) / math.tanh(1.15)
    return mix * 0.9


def drum_map_path():
    D = {}
    # сердцебиение с первой минуты
    for bar in range(0, 52):
        if bar < 4:
            continue
        D.setdefault(bar, []).extend([(0, 0.85, 'low'), (2.5, 0.5, 'tap')])
        if bar >= 8:
            D[bar].extend([(1.5, 0.3, 'tap'), (3.5, 0.55, 'low')])
        if 16 <= bar < 40:
            D[bar].extend([(i * 0.5, 0.13, 'r') for i in (2, 3, 5, 7)])
        if 24 <= bar < 36:
            D[bar].extend([(0.75, 0.22, 'tap'), (2.75, 0.26, 'tap'), (3.75, 0.18, 'r')])
        if 40 <= bar < 46:
            D[bar] = [(0, 0.7, 'low'), (2.5, 0.42, 'tap'), (3.0, 0.2, 'r')]
    return D


def melody_path(tempo):
    beat = 60.0 / tempo
    bar = 4 * beat
    phrases = [
        [(0, 'A3', 1.5, .9), (1.6, 'C4', 1.1, .8), (2.8, 'D4', 1.0, .85), (4.0, 'C4', .8, .6),
         (4.9, 'A3', 2.4, .9), (7.6, 'G3', 2.0, .7)],
        [(0, 'E4', 1.4, .9), (1.5, 'D4', .8, .75), (2.4, 'C4', 1.5, .8), (4.1, 'A3', 2.6, .85),
         (7.1, 'C4', 1.6, .6)],
        [(0, 'D4', 1.2, .85), (1.3, 'E4', 1.0, .8), (2.4, 'G4', 1.8, .9), (4.4, 'E4', 1.1, .8),
         (5.6, 'D4', 1.0, .7), (6.7, 'C4', 2.2, .75)],
        [(0, 'A3', 2.2, .8), (2.4, 'C4', 1.2, .7), (3.8, 'D4', 1.4, .8), (5.4, 'A3', 2.6, .7)],
    ]
    out = []
    order = [0, 1, 0, 2, 3, 1, 2, 3, 0]
    for i, idx in enumerate(order):
        start = (6 + i * 5) * bar
        for pos, name, dur, vel in phrases[idx]:
            out.append((start + pos * beat, name, dur * beat * 0.8, vel))
    return out


def drum_map_game(tempo):
    D = {}
    for bar in range(0, 34):
        # простой и читаемый: сильный удар на 1, лёгкий на 2,3,4; рэттл на восьмых
        D.setdefault(bar, []).extend([
            (0, 1.0, 'low'), (1.0, 0.5, 'low'), (2.0, 0.65, 'low'), (3.0, 0.45, 'low'),
        ])
        D[bar].extend([(i * 0.5, 0.15, 'r') for i in range(1, 8)])
    return D


def melody_game(tempo, seconds=81.6):
    """Тема игры: одна фраза на такт, ноты строго по сетке бубна.

    Раньше мелодия начиналась с восьмых и половин долей между ударами и
    наезжала на них — она спорила с ритмом. Теперь каждая нота начинается
    на удар (1 и 3), длительность короче шага, поэтому соседние ноты не
    накладываются, а фраза заканчивается до следующего такта.
    Пентатоника ля-минор: на стыках фраз нет резких интервалов.
    """
    beat = 60.0 / tempo
    bar = 4 * beat
    rows = [
        [(0, 'A3', 1.5, .95), (2, 'C4', 1.0, .85), (3.5, 'D4', .35, .7)],
        [(0, 'E4', 1.5, .95), (2, 'D4', 1.0, .85), (3.5, 'C4', .35, .7)],
        [(0, 'C4', 1.5, .9), (2, 'A3', 1.6, .85)],
        [(0, 'G3', 1.5, .9), (2, 'A3', 1.5, .95)],
        [(0, 'D4', 1.5, .9), (2, 'E4', 1.0, .9), (3.5, 'A3', .35, .75)],
    ]
    out = []
    i = 0
    # первый такт — только бубен, дальше флейта ведёт линию по долям
    while True:
        base = (1 + i) * bar
        if base >= seconds:
            break
        for pos, name, dur, vel in rows[i % len(rows)]:
            at = base + pos * beat
            if at < seconds:
                out.append((at, name, dur * beat * 0.8, vel))
        i += 1
    return out


def write_mp3(path, samples, kbps=80):
    import lameenc
    pcm = np.clip(samples, -1, 1)
    pcm = (pcm * 32767).astype('<i2').tobytes()
    enc = lameenc.Encoder()
    enc.set_bit_rate(kbps)
    enc.set_in_sample_rate(SR)
    enc.set_channels(1)
    enc.set_quality(4)
    data = enc.encode(pcm)
    data += enc.flush()
    with open(path, 'wb') as f:
        f.write(bytes(data))
    return len(data)


def write_wav(path, samples):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(samples, -1, 1) * 32767).astype('<i2').tobytes())


def main():
    os.makedirs(OUT, exist_ok=True)

    path = render_track(
        seconds=168.0, seed=11, tempo=66,
        drum_map=drum_map_path(), melody=melody_path(66),
        drum_level=0.95, flute_level=1.0, wind_level=1.0, drone_level=1.0, rattle_level=0.9
    )
    # плавные края — трек зацикливается без щелчка
    fade = int(4.0 * SR)
    path[:fade] *= np.linspace(0, 1, fade)
    path[-fade:] *= np.linspace(1, 0, fade)
    size = write_mp3(os.path.join(OUT, 'ritual-path.mp3'), path)
    print('ritual-path.mp3  %.1fs  %d KB  rms %.3f' % (path.size / SR, size // 1024,
                                                      float(np.sqrt(np.mean(path ** 2)))))

    # трек игры — целое число тактов (34 × 4 удара по 0.6 с), иначе петля
    # сдвигает сетку на неполный удар и бубен уезжает от рун;
    # фейдов на краях нет: хвост затухания переносится в начало
    beat = 60.0 / 100
    seconds = 34 * 4 * beat
    tail = 2.5
    game = render_track(
        seconds=seconds + tail, seed=29, tempo=100,
        drum_map=drum_map_game(100), melody=melody_game(100, seconds),
        drum_level=1.1, flute_level=1.5, wind_level=0.4, drone_level=0.6, rattle_level=1.1
    )
    n = int(seconds * SR)
    wrap = int(tail * SR)
    over = game[:wrap].copy()
    game = game[:n].copy()
    game[:wrap] += over
    game = np.clip(game, -1.0, 1.0)
    size = write_mp3(os.path.join(OUT, 'ritual-drums.mp3'), game)
    print('ritual-drums.mp3 %.1fs  %d KB  rms %.3f' % (game.size / SR, size // 1024,
                                                       float(np.sqrt(np.mean(game ** 2)))))


if __name__ == '__main__':
    main()
