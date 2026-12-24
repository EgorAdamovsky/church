(function () {
    const A = window.ALTAR;
    const S = window.ALTAR_STRINGS;
    const DB = 'https://church-7e680-default-rtdb.europe-west1.firebasedatabase.app';

    const DAY = 86400000;
    const BASE_DAYS = 7;
    // цветы-лайки: каждый цветок растягивает срок горения на десятую часть,
    // больше десяти цветов срок не удлиняют
    const LIKE_STEP = 0.1;
    const LIKE_CAP = 10;
    const LIKE_UID_KEY = 'altar.uid';
    const LIKE_KEY = 'altar.likes';
    let MAX_LIGHT = 8;
    const ALTAR_LIFT = 0.85;
    const HILL_Y = -2.25;

    // админка: в коде только соль и хеш пароля
    const ADMIN_SALT = 'qaMyp297RO/yd3OH5ub4Uw==';
    const ADMIN_HASH = 'TdTEWTZ9rDdBr/m0J/QdV93v6oGJA4SBhI9ddb9j1Hs=';
    const ADMIN_KEY = 'altar.admin';
    const ADMIN_ITER = 210000;

    const MIN_DAYS = 1;
    const FREE_DAYS = 7;
    const MAX_DAYS = 30;
    const DAY_COST = 3;
    const ZONES = [
        {name: S.form.zones.chiefs.name, cost: 300},
        {name: S.form.zones.priests.name, cost: 120},
        {name: S.form.zones.hunters.name, cost: 30}
    ];

    // никакой религиозности: ни в именах, ни в текстах, даже из старых записей
    const BANNED_ANY = [
        'исус', 'христ', 'грех', 'молитв', 'церков', 'аллах', 'мухаммед',
        'пророк', 'свят', 'аминь', 'библия', 'коран', 'священник', 'мечет',
        'синагог', 'религи', 'евхарист', 'причаст', 'богослуж', 'иконостас'
    ];
    const BANNED_WORD = ['бог', 'храм', 'икона'];

    function unclean(...parts) {
        const v = parts.join(' ').toLowerCase().replace(/ё/g, 'е');
        if (BANNED_ANY.some(w => v.includes(w))) return true;
        return BANNED_WORD.some(w => {
            let i = v.indexOf(w);
            while (i >= 0) {
                const before = i ? v[i - 1] : ' ';
                const after = i + w.length < v.length ? v[i + w.length] : ' ';
                if (!/[a-zа-я0-9]/i.test(before) && !/[a-zа-я0-9]/i.test(after)) return true;
                i = v.indexOf(w, i + 1);
            }
            return false;
        });
    }

    // ---------- защита от спама (без капчи) ----------
    // клиентские барьеры: отсекают простых ботов и хулиганов с сайта,
    // но не заменяют серверные ограничения (см. README)
    const SPAM_KEY = 'altar.guard';
    const MIN_SUBMIT_MS = 1500;
    const NOTE_COOLDOWN = 20000;
    const NOTE_HOURLY = 10;
    const FEEDBACK_COOLDOWN = 30000;
    const FEEDBACK_HOURLY = 5;
    const ALTAR_COOLDOWN = 120000;
    const ALTAR_HOURLY = 3;
    let formOpenedAt = Date.now(), feedbackOpenedAt = Date.now(), altarOpenedAt = Date.now();

    function guardStore() {
        try {
            const v = JSON.parse(localStorage.getItem(SPAM_KEY) || '{}');
            return v && typeof v === 'object' ? v : {};
        } catch (_) {
            return {};
        }
    }

    function guardSave(g) {
        try {
            localStorage.setItem(SPAM_KEY, JSON.stringify(g));
        } catch (_) {
        }
    }

    // журнал срабатываний на этом устройстве: пригодится, если разбирать жалобы
    function guardLog(kind) {
        const g = guardStore();
        const log = Array.isArray(g.log) ? g.log : [];
        log.push({t: Date.now(), kind});
        g.log = log.slice(-50);
        guardSave(g);
    }

    function guardWait(kind, cooldown) {
        const last = Number(guardStore()[kind] || 0);
        const left = last ? cooldown - (Date.now() - last) : 0;
        return left > 0 ? Math.ceil(left / 1000) : 0;
    }

    function guardHourly(kind) {
        const g = guardStore();
        const now = Date.now();
        const list = Array.isArray(g[kind + 'Hour']) ? g[kind + 'Hour'] : [];
        return list.filter(t => now - t < 3600000).length;
    }

    function guardMark(kind) {
        const g = guardStore();
        const now = Date.now();
        g[kind] = now;
        const key = kind + 'Hour';
        const list = Array.isArray(g[key]) ? g[key].filter(t => now - t < 3600000) : [];
        list.push(now);
        g[key] = list;
        guardSave(g);
    }

    // скрытое поле заполняют только боты; человек не может отправить форму
    // быстрее, чем за полторы секунды после открытия
    function botTrap(formEl, openedAt) {
        const hp = formEl.querySelector('input.hp');
        if (hp && hp.value.trim()) return true;
        return Date.now() - openedAt < MIN_SUBMIT_MS;
    }

    function looksLikeSpam(text) {
        const links = (text.match(/https?:\/\/|www\.|t\.me\/|telegram\.me\/|\.(?:ru|com|net|org|io|xyz|top|shop|club)\b/gi) || []).length;
        if (links >= 3) return true;
        return /(.)\1{14,}/u.test(text);
    }

    // одинаковый текст с одного устройства чаще раза в 10 минут — спам
    function duplicateNote(text) {
        const g = guardStore(), last = g.lastNote;
        if (!last || typeof last.text !== 'string') return false;
        if (Date.now() - Number(last.t || 0) > 600000) return false;
        const norm = s => String(s).toLowerCase().replace(/\s+/g, ' ').trim();
        return norm(last.text) === norm(text);
    }

    function rememberNote(text) {
        const g = guardStore();
        g.lastNote = {text: String(text), t: Date.now()};
        guardSave(g);
    }

    // общая проверка перед отправкой: бот, частый гость или спам
    // возвращает текст плашки или '' если всё можно
    function guardCheck(kind, formEl, openedAt) {
        if (botTrap(formEl, openedAt)) {
            guardLog('bot');
            return S.spam.wait;
        }
        const cooldowns = {note: NOTE_COOLDOWN, feedback: FEEDBACK_COOLDOWN, altar: ALTAR_COOLDOWN};
        const limits = {note: NOTE_HOURLY, feedback: FEEDBACK_HOURLY, altar: ALTAR_HOURLY};
        const wait = guardWait(kind, cooldowns[kind]);
        if (wait > 0) {
            guardLog('rate');
            return S.format(S.spam.waitSec, {n: wait});
        }
        if (guardHourly(kind) >= limits[kind]) {
            guardLog('rate');
            return S.spam.waitHour;
        }
        return '';
    }

    const $ = id => document.getElementById(id);
    const mount = $('scene');
    const tip = $('tip');
    const tipWho = $('who');
    const tipWhat = $('what');
    const tipBurn = $('tipBurn');
    const tipBlessed = $('tipBlessed');
    const likeCount = $('likeCount');
    const likeBtn = $('likeBtn');
    const nameInput = $('name');
    const noteInput = $('note');
    const form = $('panel');
    const formModal = $('formModal');
    const daysInput = $('days');
    const daysLabel = $('daysLabel');
    const costLabel = $('costLabel');
    const spiritCount = $('spiritCount');
    const balanceNum = $('balanceNum');
    const flashEl = $('flash');
    const soundBtn = $('sound');
    const adminEntry = $('adminEntry');
    const adminLock = $('adminLock');
    const adminLockCard = $('adminLockCard');
    const adminPass = $('adminPass');
    const adminErr = $('adminErr');
    const adminOpen = $('adminOpen');
    const adminPanel = $('adminPanel');
    const admList = $('admList');
    const admStats = $('admStats');
    const altarNameLabel = $('altarName');
    const altarListBtn = $('altarListBtn');
    const altarShareBtn = $('altarShare');
    const altarsModal = $('altarsModal');
    const altarsList = $('altarsList');
    const altarCreate = $('altarCreate');
    const altarNewName = $('altarNewName');
    const altarNewBtn = $('altarNewBtn');
    const feedbackBtn = $('feedbackBtn');
    const feedbackModal = $('feedbackModal');
    const feedbackCard = $('feedbackCard');
    const feedbackText = $('feedbackText');
    const feedbackSend = $('feedbackSend');
    const welcomeModal = $('welcome');

    // ---------- вход через Google (Firebase Auth) ----------
    // писать в базу можно только с токеном входа: к адресу добавляется ?auth=<idToken>
    // SDK лежит рядом с сайтом (vendor/), чтобы не зависеть от gstatic
    const AUTH_SDK = 'vendor/';
    const AUTH_VER = '?v=10.14.1';
    let fbAuth = null;
    let authLoad = null;
    let authUser = null;

    function authConfigured() {
        const c = window.ALTAR_FIREBASE;
        return !!(c && c.apiKey && c.appId);
    }

    function loadScriptOnce(src) {
        return new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = src;
            s.async = true;
            s.onload = () => resolve();
            s.onerror = () => reject(new Error('script'));
            document.head.appendChild(s);
        });
    }

    function initAuth() {
        if (authLoad) return authLoad;
        if (!authConfigured()) {
            authLoad = Promise.resolve(null);
            return authLoad;
        }
        authLoad = (async () => {
            try {
                await loadScriptOnce(AUTH_SDK + 'firebase-app-compat.js' + AUTH_VER);
                await loadScriptOnce(AUTH_SDK + 'firebase-auth-compat.js' + AUTH_VER);
                if (!window.firebase.apps.length) window.firebase.initializeApp(window.ALTAR_FIREBASE);
                fbAuth = window.firebase.auth();
                authUser = fbAuth.currentUser || null;
                fbAuth.onAuthStateChanged(u => {
                    const prev = authUser ? authUser.uid : '';
                    authUser = u || null;
                    const next = authUser ? authUser.uid : '';
                    if (authUser) saveProfile(authUser);
                    paintAuthUi();
                    if (prev !== next) load();
                    if (!adminPanel.hidden && admCache) renderAdmin();
                });
                paintAuthUi();
                if (authUser) load();
                return fbAuth;
            } catch (err) {
                console.warn('вход через Google недоступен:', err);
                fbAuth = null;
                return null;
            }
        })();
        return authLoad;
    }

    function paintAuthUi() {
        const box = $('admAuth');
        if (!box) return;
        box.innerHTML = '';
        if (!authConfigured()) return;
        if (authUser) {
            const uid = document.createElement('span');
            uid.id = 'admUid';
            uid.textContent = S.format(S.auth.adminUid, {uid: authUser.uid});
            uid.title = S.auth.uidHint;
            const out = document.createElement('button');
            out.type = 'button';
            out.id = 'admSignOut';
            out.textContent = S.auth.signOut;
            out.addEventListener('click', () => {
                if (fbAuth) fbAuth.signOut();
            });
            box.append(uid, out);
        } else {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'admSignIn';
            btn.textContent = S.auth.signIn;
            btn.addEventListener('click', () => { ensureAuth(); });
            box.append(btn);
        }
    }

    // вход по требованию: вызывается из обработчиков клика, пока браузер считает это действием пользователя
    async function ensureAuth() {
        if (!authConfigured()) {
            flash(S.auth.unavailable);
            return null;
        }
        if (!fbAuth) await initAuth();
        if (!fbAuth) {
            flash(S.auth.unavailable);
            return null;
        }
        if (fbAuth.currentUser) {
            authUser = fbAuth.currentUser;
            saveProfile(authUser);
            return fbAuth.currentUser;
        }
        try {
            const provider = new window.firebase.auth.GoogleAuthProvider();
            provider.setCustomParameters({prompt: 'select_account'});
            const res = await fbAuth.signInWithPopup(provider);
            authUser = res.user;
            saveProfile(authUser);
            paintAuthUi();
            return res.user;
        } catch (err) {
            const code = err && err.code ? err.code : '';
            if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null;
            if (code === 'auth/popup-blocked') {
                flash(S.auth.popupBlocked);
                return null;
            }
            console.warn('вход не удался:', err);
            flash(S.auth.fail);
            return null;
        }
    }

    async function withAuth(url) {
        const u = fbAuth && fbAuth.currentUser;
        if (!u) return url;
        try {
            const token = await u.getIdToken();
            if (!token) return url;
            return url + (url.indexOf('?') >= 0 ? '&' : '?') + 'auth=' + encodeURIComponent(token);
        } catch (_) {
            return url;
        }
    }

    // имя и почта из Google-аккаунта: лежат в profiles/<uid>,
    // читать их может только админ, записывает только сам владелец
    let profileSavedKey = '';
    async function saveProfile(user) {
        if (!user || !user.uid) return;
        const name = typeof user.displayName === 'string' ? user.displayName.trim().slice(0, 80) : '';
        const email = typeof user.email === 'string' ? user.email.trim().slice(0, 120) : '';
        if (!name && !email) return;
        const key = user.uid + '|' + name + '|' + email;
        if (profileSavedKey === key) return;
        try {
            const r = await fetch(await withAuth(DB + '/profiles/' + encodeURIComponent(user.uid) + '.json'), {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({name, email, updatedAt: Date.now()})
            });
            if (r.ok) profileSavedKey = key;
        } catch (_) {
        }
    }

    // алтари: общий камень один, но у каждого своё имя и свои 20 мест
    const DEFAULT_ALTAR = 'main';
    const ALTAR_RE = /^[a-z0-9]{6,20}$/;
    const urlAltar = new URLSearchParams(location.search).get('altar');
    let currentAltar = urlAltar && ALTAR_RE.test(urlAltar) ? urlAltar : DEFAULT_ALTAR;
    let currentAltarName = S.altars.defaultName;

    function altarOf(n) {
        return n && typeof n.altar === 'string' && n.altar ? n.altar : DEFAULT_ALTAR;
    }

    function altarLink(id) {
        const u = new URL(location.href);
        u.search = '?altar=' + encodeURIComponent(id);
        u.hash = '';
        return u.toString();
    }

    function paintAltarName() {
        altarNameLabel.textContent = currentAltarName;
        altarNameLabel.title = currentAltarName;
    }

    // ---------- духи ----------
    function getSpirits() {
        const v = parseInt(localStorage.getItem('altar.spirits') || '0', 10);
        return isFinite(v) ? Math.max(0, v) : 0;
    }

    function setSpirits(v) {
        const n = Math.max(0, Math.round(v));
        localStorage.setItem('altar.spirits', String(n));
        spiritCount.textContent = String(n);
        if (balanceNum) balanceNum.textContent = String(n);
        if (A.audio) A.audio.tick(0.05);
        return n;
    }

    A.getSpirits = getSpirits;
    A.addSpirits = function (v) {
        return setSpirits(getSpirits() + v);
    };
    spiritCount.textContent = String(getSpirits());
    if (balanceNum) balanceNum.textContent = String(getSpirits());

    let flashTimer = 0;

    function flash(text) {
        flashEl.textContent = text;
        flashEl.classList.add('show');
        clearTimeout(flashTimer);
        flashTimer = setTimeout(() => flashEl.classList.remove('show'), 2600);
    }

    // ---------- сцена ----------
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x040810, 0.0072);
    const heavyMeshes = []; // для динамического снижения детализации

    const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 900);
    const startRadius = () => (Math.min(innerWidth, innerHeight) < 760 ? 44 : 30);
    let theta = 0.78, phi = 1.34, radius = startRadius();

    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) || Math.min(innerWidth, innerHeight) < 768;
    // слабые ПК: если памяти мало, ядер мало или экран огромный — включаем
    // лёгкий режим (как на телефоне). Можно включить вручную: localStorage 'altar.perf' = '1'
    const perfPref = localStorage.getItem('altar.perf') === '1';
    const lowSpec = !isMobile && (
        (navigator.deviceMemory && navigator.deviceMemory <= 4) ||
        (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
        (innerWidth * innerHeight > 2500000)
    );
    const LITE = isMobile || perfPref || lowSpec;
    // на телефоне и слабых ПК каждый источник света и каждая карта теней — это
    // отдельный проход по пикселям травы. держим ровно столько, чтобы свет читался
    MAX_LIGHT = LITE ? 3 : 6;
    const renderer = new THREE.WebGLRenderer({antialias: !LITE, powerPreference: 'high-performance'});
    const baseDpr = Math.min(devicePixelRatio, LITE ? 1 : 2);
    renderer.setPixelRatio(baseDpr);
    renderer.setSize(innerWidth, innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = LITE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    // сцена статичная: тень от луны считается один раз, а не каждый кадр
    renderer.shadowMap.autoUpdate = false;
    mount.appendChild(renderer.domElement);

    // ---------- небо ----------
    (function sky() {
        const geo = new THREE.SphereGeometry(320, 40, 28);
        const p = geo.attributes.position;
        const col = new Float32Array(p.count * 3);
        const top = new THREE.Color(0x010207);
        const mid = new THREE.Color(0x040913);
        const low = new THREE.Color(0x070d14);
        for (let i = 0; i < p.count; i++) {
            const y = p.getY(i) / 320;
            const c = y > 0.25 ? top.clone().lerp(mid, 1 - Math.min(1, (y - 0.25) / 0.6))
                : mid.clone().lerp(low, Math.min(1, Math.max(0, (0.25 - y) * 2.4)));
            col[i * 3] = c.r;
            col[i * 3 + 1] = c.g;
            col[i * 3 + 2] = c.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false
        }));
        m.renderOrder = -10;
        scene.add(m);
    })();

    // ---------- небо ----------
    // одна туча звёзд: круглые, разной яркости и кегля, мерцают, у горизонта тускнеют
    const STAR_TINT = [0xeaf1ff, 0xcfdcf2, 0x9fb0cc].map(h => new THREE.Color(h));
    const skyStars = {pos: [], col: [], size: [], alpha: [], phase: []};

    function addSkyStar(p, el, opt) {
        // ниже кромки леса звёзды не показываются: небо не просвечивает сквозь деревья
        const up = Math.min(1, Math.max(0, (el - 0.055) / 0.085));
        const dim = 0.3 + 0.7 * up;
        const c = STAR_TINT[opt.tint || 0];
        skyStars.pos.push(p.x, p.y, p.z);
        skyStars.col.push(c.r, c.g, c.b);
        skyStars.size.push(opt.size);
        skyStars.alpha.push(opt.alpha * dim);
        skyStars.phase.push(Math.random());
    }

    (function stars() {
        const N = 4200;
        for (let i = 0; i < N; i++) {
            const a = Math.random() * Math.PI * 2;
            // только над лесом: низ неба закрыт кромкой деревьев
            const el = 0.066 + Math.random() * (Math.PI / 2 - 0.066);
            const y = Math.sin(el);
            const r = Math.cos(el);
            const d = 252 + Math.random() * 26;
            const v = Math.random();
            addSkyStar(
                new THREE.Vector3(Math.cos(a) * r * d, y * d, Math.sin(a) * r * d),
                el,
                v < 0.06
                    ? {size: 1.25 + Math.random() * 0.7, alpha: 0.95, tint: 0}
                    : v < 0.34
                        ? {size: 0.95 + Math.random() * 0.35, alpha: 0.8, tint: 1}
                        : {size: 0.55 + Math.random() * 0.3, alpha: 0.6, tint: 2}
            );
        }
    })();

    // ---------- созвездия утерянной техники ----------
    // образы не из синтаксиса, а вещи утерянной цивилизации: монитор, дискета, диск, флешка,
    // мышь, телефон, фотоаппарат, курсор, наушники, окно программы, кассета, лампа, будильник,
    // колонка, спутник, калькулятор, батарейка, джойстик, штекер, микрофон, вышка.
    // как настоящие: редкие звёзды в узлах фигуры, без линий и подписей;
    // размеры от карликовых до огромных, по небу разложены неровно
    (function constellationSky() {
        const d = 258;
        const at = (az, el) => {
            const r = Math.cos(el) * d;
            return new THREE.Vector3(Math.cos(az) * r, Math.sin(el) * d, Math.sin(az) * r);
        };

        const figures = [
            { // монитор — огромный: экран, шея, подставка
                name: 'монитор',
                az: 0.10, el: 0.148, w: 0.185, h: 0.094, rot: 0.06, c: 2,
                n: [[-.85, .58], [.85, .58], [.85, -.02], [-.85, -.02],
                    [-.14, -.02], [.14, -.02], [-.3, -.62], [.3, -.62], [-.55, -.86], [.55, -.86]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 6], [5, 7], [6, 8], [7, 9], [8, 9]]
            },
            { // дискета — карлик: корпус, шторка, наклейка
                name: 'дискета',
                az: 0.40, el: 0.198, w: 0.055, h: 0.050, rot: -0.14, c: 0,
                n: [[-.8, .8], [.8, .8], [.8, -.8], [-.8, -.8],
                    [-.42, .8], [-.42, .28], [.2, .28], [.2, .8],
                    [-.62, -.62], [.62, -.62], [.62, -.2], [-.62, -.2]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7],
                    [8, 9], [9, 10], [10, 11], [11, 8]]
            },
            { // диск — крупный: обод и отверстие
                name: 'диск',
                az: 0.69, el: 0.126, w: 0.125, h: 0.100, rot: 0.20, c: 1,
                n: [[1, 0], [.809, .588], [.309, .951], [-.309, .951], [-.809, .588], [-1, 0],
                    [-.809, -.588], [-.309, -.951], [.309, -.951], [.809, -.588],
                    [.28, 0], [0, .28], [-.28, 0], [0, -.28]],
                e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 0],
                    [10, 11], [11, 12], [12, 13], [13, 10]]
            },
            { // флешка — карлик, повёрнута: корпус и разъём
                name: 'флешка',
                az: 1.01, el: 0.208, w: 0.042, h: 0.052, rot: 0.45, c: 0,
                n: [[-.36, .95], [.36, .95], [.36, -.55], [-.36, -.55], [-.36, .1], [.36, .1],
                    [-.18, -.55], [-.18, -.95], [.18, -.95], [.18, -.55]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [6, 7], [7, 8], [8, 9]]
            },
            { // мышь — средняя: плоское дно, купол, шов кнопки и колесо
                name: 'мышь',
                az: 1.30, el: 0.134, w: 0.082, h: 0.080, rot: -0.30, c: 1,
                n: [[0, .82], [.34, .70], [.56, .38], [.68, -.04], [.60, -.40], [.40, -.58],
                    [-.40, -.58], [-.60, -.40], [-.68, -.04], [-.56, .38], [-.34, .70],
                    [0, .26], [-.09, .52], [-.09, .38], [.09, .38], [.09, .52]],
                e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 0],
                    [0, 11], [12, 13], [13, 14], [14, 15]]
            },

            { // телефон — средний, выше: корпус, экран, кнопка
                name: 'телефон',
                az: 1.61, el: 0.180, w: 0.062, h: 0.078, rot: 0.12, c: 1,
                n: [[-.5, .95], [.5, .95], [.5, -.95], [-.5, -.95], [-.35, .72], [.35, .72], [.35, -.55], [-.35, -.55], [0, -.78]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4]]
            },
            { // фотоаппарат — огромный: корпус, объектив, вспышка
                name: 'фотоаппарат',
                az: 1.90, el: 0.126, w: 0.140, h: 0.100, rot: 0.10, j: 0.04, c: 2,
                n: [[-1, .35], [1, .35], [1, -.45], [-1, -.45],
                    [-.25, .35], [-.25, .72], [.25, .72], [.25, .35],
                    [.33, -.03], [.23, .24], [0, .35], [-.23, .24],
                    [-.33, -.03], [-.23, -.3], [0, -.41], [.23, -.3],
                    [.55, .22], [.85, .22]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7],
                    [8, 9], [9, 10], [10, 11], [11, 12], [12, 13], [13, 14], [14, 15], [15, 8],
                    [16, 17]]
            },
            { // курсор — карлик, выше всех
                name: 'курсор',
                az: 2.22, el: 0.208, w: 0.045, h: 0.052, rot: 0.35, c: 0,
                n: [[-.55, .95], [-.55, -.72], [-.2, -.3], [.05, -.9], [.3, -.8], [.05, -.2], [.6, -.22]],
                e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0]]
            },
            { // наушники — огромные: дуга и две чашки
                name: 'наушники',
                az: 2.51, el: 0.130, w: 0.155, h: 0.092, rot: -0.20, c: 1,
                n: [[-.7, -.25], [-.6, .35], [-.25, .68], [.25, .68], [.6, .35], [.7, -.25],
                    [-.85, -.25], [-.55, -.25], [-.55, -.8], [-.85, -.8],
                    [.85, -.25], [.55, -.25], [.55, -.8], [.85, -.8]],
                e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5],
                    [6, 7], [7, 8], [8, 9], [9, 6], [10, 11], [11, 12], [12, 13], [13, 10]]
            },
            { // окно программы — карлик: рамка, полоса и три точки
                name: 'окно программы',
                az: 2.80, el: 0.196, w: 0.068, h: 0.052, rot: 0.15, c: 0,
                n: [[-.9, .7], [.9, .7], [.9, -.7], [-.9, -.7], [-.9, .42], [.9, .42],
                    [-.72, .56], [-.55, .56], [-.38, .56]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [6, 7], [7, 8]]
            },
            { // кассета — крупная: корпус, две катушки, лента
                name: 'кассета',
                az: 3.12, el: 0.122, w: 0.125, h: 0.080, rot: 0.10, c: 1,
                n: [[-1, .58], [1, .58], [1, -.58], [-1, -.58],
                    [-.10, .03], [-.23, .255], [-.49, .255], [-.62, .03], [-.49, -.195], [-.23, -.195], [-.36, .03],
                    [.10, .03], [.23, .255], [.49, .255], [.62, .03], [.49, -.195], [.23, -.195], [.36, .03]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0],
                    [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 4], [10, 5], [10, 8],
                    [11, 12], [12, 13], [13, 14], [14, 15], [15, 16], [16, 11], [17, 12], [17, 15],
                    [10, 17]]
            },
            { // настольная лампа — мелкая: основание, стойка, абажур
                name: 'лампа',
                az: 3.41, el: 0.188, w: 0.062, h: 0.076, rot: -0.10, c: 0,
                n: [[-.55, -.88], [.55, -.88], [.36, -.70], [-.36, -.70],
                    [0, -.70], [0, .34],
                    [-.36, .34], [.36, .34], [.16, .82], [-.16, .82]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5],
                    [6, 7], [7, 8], [8, 9], [9, 6], [5, 6], [5, 7]]
            },
            { // будильник — крупный: циферблат, стрелки, два звонка, ножки
                name: 'будильник',
                az: 3.70, el: 0.138, w: 0.095, h: 0.098, rot: 0.25, c: 1,
                n: [[0, .92], [.54, .74], [.87, .26], [.87, -.26], [.54, -.74],
                    [0, -.92], [-.54, -.74], [-.87, -.26], [-.87, .26], [-.54, .74],
                    [-.52, .98], [-.26, 1.04], [-.34, 1.22],
                    [.52, .98], [.26, 1.04], [.34, 1.22],
                    [0, 0], [0, .56], [.44, -.10], [-.30, -.98], [.30, -.98]],
                e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 0],
                    [10, 11], [11, 12], [12, 10], [13, 14], [14, 15], [15, 13],
                    [16, 17], [16, 18], [6, 19], [4, 20]]
            },
            { // колонка — карлик: корпус и два динамика
                name: 'колонка',
                az: 4.02, el: 0.196, w: 0.048, h: 0.066, rot: 0.05, c: 0,
                n: [[-.7, .95], [.7, .95], [.7, -.95], [-.7, -.95],
                    [0, .77], [.23, .68], [.32, .45], [.23, .22], [0, .13], [-.23, .22], [-.32, .45], [-.23, .68],
                    [0, -.08], [.23, -.17], [.32, -.4], [.23, -.63], [0, -.72], [-.23, -.63], [-.32, -.4], [-.23, -.17]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0],
                    [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10], [10, 11], [11, 4],
                    [12, 13], [13, 14], [14, 15], [15, 16], [16, 17], [17, 18], [18, 19], [19, 12]]
            },
            { // спутник — крупный: корпус, две панели, антенна
                name: 'спутник',
                az: 4.31, el: 0.124, w: 0.140, h: 0.080, rot: -0.15, c: 1,
                n: [[-.30, .40], [.30, .40], [.30, -.40], [-.30, -.40],
                    [-.95, .60], [-.95, .10], [-.44, .10], [-.44, .60], [-.70, .60], [-.70, .10],
                    [.95, .60], [.95, .10], [.44, .10], [.44, .60], [.70, .60], [.70, .10],
                    [-.30, .25], [-.44, .25], [.30, .25], [.44, .25],
                    [0, .40], [-.12, .72], [.12, .72]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0],
                    [4, 5], [5, 6], [6, 7], [7, 4], [8, 9],
                    [10, 11], [11, 12], [12, 13], [13, 10], [14, 15],
                    [16, 17], [18, 19],
                    [20, 21], [20, 22], [21, 22]]
            },

            { // калькулятор — мелкий: корпус, экран, клавиши
                name: 'калькулятор',
                az: 4.60, el: 0.172, w: 0.062, h: 0.072, rot: 0.20, c: 0,
                n: [[-.62, .95], [.62, .95], [.62, -.95], [-.62, -.95],
                    [-.45, .75], [.45, .75], [.45, .35], [-.45, .35],
                    [-.3, 0], [0, 0], [.3, 0], [-.3, -.45], [0, -.45], [.3, -.45], [-.3, -.8], [0, -.8], [.3, -.8]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4],
                    [8, 9], [9, 10], [11, 12], [12, 13], [14, 15], [15, 16],
                    [8, 11], [11, 14], [9, 12], [12, 15], [10, 13], [13, 16]]
            },
            { // батарейка — средняя: корпус, клемма, заряд
                name: 'батарейка',
                az: 4.92, el: 0.128, w: 0.080, h: 0.086, rot: -0.22, c: 1,
                n: [[-.6, .7], [.6, .7], [.6, -.7], [-.6, -.7],
                    [-.25, .7], [-.25, .92], [.25, .92], [.25, .7],
                    [-.6, .4], [.6, .4],
                    [-.3, -.34], [-.3, -.6], [.1, -.34], [.1, -.6], [.3, -.47], [.5, -.47]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [8, 9],
                    [10, 11], [12, 13], [14, 15]]
            },
            { // джойстик — мелкий: база, ручка, две кнопки
                name: 'джойстик',
                az: 5.21, el: 0.194, w: 0.058, h: 0.064, rot: 0.12, c: 0,
                n: [[-.9, -.7], [.9, -.7], [.9, -.25], [-.9, -.25],
                    [-.22, -.25], [-.22, .25], [-.5, .5], [0, .82], [.5, .5], [.22, .25], [.22, -.25],
                    [-.58, -.48], [-.4, -.48], [.4, -.48], [.58, -.48]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0],
                    [4, 5], [5, 6], [6, 7], [7, 8], [8, 9], [9, 10],
                    [11, 12], [13, 14]]
            },
            { // штекер — большой: корпус, два штыря, кабель
                name: 'штекер',
                az: 5.50, el: 0.134, w: 0.105, h: 0.090, rot: 0.18, c: 1,
                n: [[-.7, .4], [.7, .4], [.7, -.5], [-.7, -.5],
                    [-.42, .4], [-.42, .92], [-.14, .4], [-.14, .92],
                    [0, -.5], [0, -.72], [-.3, -.95], [.3, -.95]],
                e: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [6, 7], [8, 9], [9, 10], [9, 11]]
            },
            { // микрофон — карлик: головка, решётка, ручка, подставка
                name: 'микрофон',
                az: 5.79, el: 0.192, w: 0.060, h: 0.058, rot: 0.10, c: 0,
                n: [[-.32, .40], [-.18, .72], [0, .82], [.18, .72], [.32, .40], [.32, .10], [-.32, .10],
                    [-.22, .02], [.22, .02], [-.30, -.62], [.30, -.62],
                    [-.46, -.72], [.46, -.72],
                    [-.18, .30], [.18, .30], [-.18, .52], [.18, .52]],
                e: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 0],
                    [6, 7], [5, 8], [7, 8], [7, 9], [8, 10], [9, 10],
                    [9, 11], [10, 12], [11, 12],
                    [13, 14], [15, 16]]
            },

            { // вышка — узкая и высокая: опоры, раскосы, мачта
                name: 'вышка',
                az: 6.08, el: 0.120, w: 0.056, h: 0.106, rot: 0.04, c: 0,
                n: [[-.62, -.95], [.62, -.95], [0, .55], [-.42, -.45], [.42, -.45],
                    [-.24, -.05], [.24, -.05], [0, 1.0], [-.18, .82], [.18, .82], [0, .82]],
                e: [[0, 2], [1, 2], [3, 4], [5, 6], [0, 4], [1, 3], [3, 6], [4, 5],
                    [2, 7], [8, 10], [10, 9]]
            }
        ];

        figures.forEach((g, k) => {
            // фигуры провёрнуты под разными углами, узлы чуть сдвинуты — никакой линейки
            const cs = Math.cos(g.rot || 0), sn = Math.sin(g.rot || 0);
            const j = g.j || 0.06;
            const nodes = g.n.map(q => {
                const nx = q[0] * cs - q[1] * sn;
                const ny = q[0] * sn + q[1] * cs;
                return at(
                    g.az + (nx + A.rand(-j, j)) * g.w,
                    g.el + (ny + A.rand(-j, j)) * g.h
                );
            });
            // одиночные звёзды рядом с фигурой — как у настоящих созвездий
            const pts = nodes.slice();
            for (let i = 0; i < (g.c || 0); i++) {
                pts.push(at(g.az + A.rand(-1.2, 1.2) * g.w, g.el + A.rand(-1.15, 1.15) * g.h));
            }
            // у крупных созвездий звёзды в узлах ярче, у карликов — скромнее
            const bs = 0.72 + Math.min(1.9, g.w) * 3.4;
            const rnd = A.mulberry32(900 + k * 37);
            pts.forEach((p, i) => {
                const bright = rnd();
                if (i >= nodes.length) {
                    addSkyStar(p, g.el, {size: 0.85 + rnd() * 0.35, alpha: 0.7, tint: 1});
                } else {
                    addSkyStar(p, g.el, bright < 0.55
                        ? {size: (1.9 + bright * 1.1) * bs, alpha: 1, tint: 0}
                        : bright < 0.88
                            ? {size: 1.45 * bs, alpha: 0.95, tint: 0}
                            : {size: 0.95, alpha: 0.75, tint: 1});
                }
            });
        });
    })();

    // сборка тучи: круглая точка, мерцание и затухание у горизонта — в шейдере
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(skyStars.pos, 3));
    starGeo.setAttribute('aColor', new THREE.Float32BufferAttribute(skyStars.col, 3));
    starGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(skyStars.size, 1));
    starGeo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(skyStars.alpha, 1));
    starGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(skyStars.phase, 1));
    const starUniforms = {uTime: {value: 0}, uScale: {value: 470}};
    const starMat = new THREE.ShaderMaterial({
        uniforms: starUniforms,
        vertexShader: [
            'attribute vec3 aColor;',
            'attribute float aSize;',
            'attribute float aAlpha;',
            'attribute float aPhase;',
            'uniform float uTime;',
            'uniform float uScale;',
            'varying vec3 vColor;',
            'varying float vAlpha;',
            'void main() {',
            '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
            '  float tw = 0.78 + 0.22 * sin(uTime * 1.6 + aPhase * 6.2831);',
            '  vColor = aColor;',
            '  vAlpha = aAlpha * tw;',
            '  gl_PointSize = aSize * uScale / max(1.0, -mv.z);',
            '  gl_Position = projectionMatrix * mv;',
            '}'
        ].join('\n'),
        fragmentShader: [
            'varying vec3 vColor;',
            'varying float vAlpha;',
            'void main() {',
            '  vec2 d = gl_PointCoord - vec2(0.5);',
            '  float r = length(d) * 2.0;',
            '  float a = 1.0 - smoothstep(0.18, 1.0, r);',
            '  if (a <= 0.002) discard;',
            '  gl_FragColor = vec4(vColor, a * vAlpha);',
            '}'
        ].join('\n'),
        transparent: true, depthWrite: false, fog: false
    });
    const starPoints = new THREE.Points(starGeo, starMat);
    scene.add(starPoints);
    heavyMeshes.push(starPoints);

    // луна
    const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: A.radialTexture([
            [0, 'rgba(255,255,255,.95)'],
            [0.12, 'rgba(230,238,255,.9)'],
            [0.2, 'rgba(200,216,255,.35)'],
            [1, 'rgba(140,165,220,0)']
        ]),
        transparent: true, depthWrite: false, opacity: 0.8, fog: false
    }));
    moonSprite.position.set(-58, 62, -120);
    moonSprite.scale.set(30, 30, 1);
    scene.add(moonSprite);

    scene.add(new THREE.AmbientLight(0x1b2330, 0.22));
    scene.add(new THREE.HemisphereLight(0x20303f, 0x090b0e, 0.18));
    // направление совпадает с диском луны на небе, поэтому тени падают именно от неё
    const moonLight = new THREE.DirectionalLight(0x9fb4cc, 0.42);
    moonLight.position.set(-58, 62, -120);
    moonLight.castShadow = true;
    moonLight.shadow.mapSize.set(LITE ? 1024 : 2048, LITE ? 1024 : 2048);
    moonLight.shadow.camera.left = -78;
    moonLight.shadow.camera.right = 78;
    moonLight.shadow.camera.top = 78;
    moonLight.shadow.camera.bottom = -78;
    moonLight.shadow.camera.near = 40;
    moonLight.shadow.camera.far = 280;
    moonLight.shadow.bias = -0.001;
    moonLight.shadow.normalBias = 0.8;
    moonLight.shadow.camera.updateProjectionMatrix();
    scene.add(moonLight);

    // холодный луч сверху выделяет алтарь на фоне тёмной поляны:
    // свет падает пятном на камень и ближнюю землю, дальше растворяется в тумане
    const altarKey = new THREE.SpotLight(0x9fb8dc, 0.85, 62, 0.5, 0.78, 1.1);
    altarKey.position.set(-9, 28, 17);
    altarKey.target.position.set(0, ALTAR_LIFT + 0.3, 0);
    altarKey.castShadow = false;
    scene.add(altarKey);
    scene.add(altarKey.target);

    // огонь свечей — единственный тёплый источник в холодном мире.
    // пока свечей нет, всё это выключено: пустой алтарь только холодный камень
    const fireLight = new THREE.PointLight(0xff8a3c, 0, 19, 1.5);
    fireLight.position.set(0, 2.35 + ALTAR_LIFT, 0);
    scene.add(fireLight);

    // никаких светящихся спрайтов и нарисованных пятен: только настоящий
    // свет точечных источников и луны

    // ---------- земля ----------
    function smoothstep(a, b, x) {
        const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
    }

    // на телефоне PBR-шейдер по каждому пикселю травы и земли слишком дорог.
    // Lambert даёт тот же матовый диффуз, но считает свет на вершинах
    function surfaceMat(params) {
        if (!LITE) return new THREE.MeshStandardMaterial(params);
        const p = Object.assign({}, params);
        delete p.roughness;
        delete p.metalness;
        delete p.flatShading;
        return new THREE.MeshLambertMaterial(p);
    }

    // холм: каменная возвышенность с ярусами, пологие склоны и волнистая равнина
    function groundHeight(x, z) {
        const d = Math.hypot(x, z);
        const knoll = 1 - smoothstep(7.6, 23, d);
        const n = A.noise3(x * 0.08, 1.7, z * 0.08) * 0.58
            + A.noise3(x * 0.31, 4.2, z * 0.31) * 0.16;
        // дальше от камня земля уходит пологими грядами — равнина не выглядит столом
        const roll = A.noise3(x * 0.021, 9.4, z * 0.021) * 1.55
            + A.noise3(x * 0.055, 2.8, z * 0.055) * 0.55;
        const base = HILL_Y + knoll * 0.55 + n * (0.32 + 0.68 * smoothstep(8, 26, d))
            + roll * smoothstep(19, 52, d);
        // вокруг ярусов земля мягко проседает: камень стоит на склоне, а не тонет в нём
        return base - 0.34 * (1 - smoothstep(11.2, 18, d));
    }

    const groundGeo = new THREE.PlaneGeometry(420, 420, 240, 240);
    groundGeo.rotateX(-Math.PI / 2);
    (function roughGround() {
        const p = groundGeo.attributes.position;
        const col = new Float32Array(p.count * 3);
        const moss = new THREE.Color(0x14181a);
        const earth = new THREE.Color(0x111211);
        const stone = new THREE.Color(0x1a1d1e);
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), z = p.getZ(i);
            const y = groundHeight(x, z);
            p.setY(i, y);
            const d = Math.hypot(x, z);
            const n = A.noise3(x * 0.12, 5.1, z * 0.12) * 0.5 + 0.5;
            const c = moss.clone().lerp(earth, Math.min(1, d / 62));
            if (n > 0.68) c.lerp(stone, (n - 0.68) * 1.8);
            const shade = (0.72 + 0.36 * (A.noise3(x * 0.7, 2.2, z * 0.7) * 0.5 + 0.5))
                * (1 - 0.5 * smoothstep(8, 40, d));
            col[i * 3] = c.r * shade;
            col[i * 3 + 1] = c.g * shade;
            col[i * 3 + 2] = c.b * shade;
        }
        groundGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        groundGeo.computeVertexNormals();
    })();
    const ground = new THREE.Mesh(groundGeo, surfaceMat({
        color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0, flatShading: true
    }));
    ground.receiveShadow = true;
    scene.add(ground);

    // ---------- камень-алтарь ----------
    function topY(x, z) {
        const r = Math.hypot(x, z);
        return A.noise3(x * 0.62, 3.1, z * 0.62) * 0.05
            + A.noise3(x * 1.7, 7.7, z * 1.7) * 0.018
            - r * r * 0.0022;
    }

    const rockMat = new THREE.MeshStandardMaterial({
        color: 0x222426, roughness: 0.98, metalness: 0.02, flatShading: false
    });
    const capMat = new THREE.MeshStandardMaterial({
        color: 0x2f3134, roughness: 0.96, metalness: 0.02,
        vertexColors: true
    });

    // ---------- выемки ----------
    const DIP = 0.034;
    const DIP_R = 0.56;

    const SPOTS = [];
    (function spots() {
        const rr = A.mulberry32(777);
        const rings = [
            {r: 0.95, n: 4, a0: 0.4, zone: 0, s: 1.0},
            {r: 2.25, n: 6, a0: 0.2, zone: 1, s: 1.08},
            {r: 3.85, n: 10, a0: 0.5, zone: 2, s: 1.15}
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

    function surfaceY(x, z) {
        return topY(x, z) + socketDip(x, z);
    }

    const altar = new THREE.Group();
    altar.position.y = ALTAR_LIFT;
    scene.add(altar);

    // частоты только целые — шов на ang=0/2π совпадает, прямой линии на камне нет
    function rimShift(x, y, z) {
        const ang = Math.atan2(z, x);
        return Math.sin(ang * 3 + 1.2) * 0.02
            + Math.sin(ang * 7 + 0.4) * 0.01
            + A.noise3(x * 0.35, y, z * 0.35) * 0.012;
    }

    function edgeXZ(ang) {
        const x = Math.cos(ang) * 5.5, z = Math.sin(ang) * 5.5;
        const k = 1 + rimShift(x, 0, z);
        return {x: x * k, z: z * k};
    }

    // ---------- основание: камень стоит на грубом постаменте, а не утопает в плите ----------
    (function plinth() {
        const geo = new THREE.CylinderGeometry(6.45, 6.82, 0.58, 96, 3);
        const pp = geo.attributes.position;
        for (let i = 0; i < pp.count; i++) {
            const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i);
            const a = Math.atan2(z, x);
            const n = A.noise3(Math.cos(a) * 2.4, y * 3.1 + 4.2, Math.sin(a) * 2.4);
            const k = 1 + n * 0.06;
            pp.setX(i, x * k);
            pp.setZ(i, z * k);
            if (y > 0.05) pp.setY(i, y + A.noise3(x * 0.7, 2.4, z * 0.7) * 0.05);
        }
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
            color: 0x202224, roughness: 1, metalness: 0.02, flatShading: false
        }));
        m.position.y = -2.22;
        m.castShadow = true;
        m.receiveShadow = true;
        altar.add(m);
    })();

    const FILLET = 0.26;
    const BODY_BOTTOM = -1.95;
    const BODY_TOP = 0;
    const WALL_TOP = BODY_TOP - FILLET;

    function bodyRadius(y) {
        if (y >= WALL_TOP) {
            const d = Math.max(0, Math.min(FILLET, y - WALL_TOP));
            const q = FILLET - d;
            return 5.5 - FILLET + Math.sqrt(Math.max(0, FILLET * FILLET - q * q));
        }
        const t = (y - BODY_BOTTOM) / (WALL_TOP - BODY_BOTTOM);
        return 6.26 + (5.5 - FILLET - 6.26) * t;
    }

    (function body() {
        const SEG = 128;
        const heights = [];
        for (let i = 0; i < 9; i++) heights.push(BODY_BOTTOM + (WALL_TOP - BODY_BOTTOM) * (i / 8));
        for (let i = 1; i <= 7; i++) heights.push(WALL_TOP + Math.sin((i / 7) * Math.PI / 2) * FILLET);

        const pos = [], idx = [];
        heights.forEach((h, j) => {
            const r = bodyRadius(h);
            for (let i = 0; i <= SEG; i++) {
                const ang = (i / SEG) * Math.PI * 2;
                const x0 = Math.cos(ang) * r, z0 = Math.sin(ang) * r;
                const k = 1 + rimShift(x0, h, z0);
                const x = x0 * k, z = z0 * k;
                const dish = topY(x, z) * Math.min(1, Math.max(0, (h - (WALL_TOP - 0.45)) / 0.45));
                pos.push(x, h + dish, z);
            }
        });
        for (let j = 0; j < heights.length - 1; j++) {
            for (let i = 0; i < SEG; i++) {
                const a = j * (SEG + 1) + i;
                const b = a + 1;
                const c = a + SEG + 1;
                const d = c + 1;
                idx.push(a, c, b, b, c, d);
            }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        const body = new THREE.Mesh(geo, rockMat);
        body.castShadow = true;
        body.receiveShadow = true;
        altar.add(body);
    })();


    (function cap() {
        const geo = new THREE.RingGeometry(0.001, 1, 128, 32);
        geo.rotateX(-Math.PI / 2);
        const p = geo.attributes.position;
        const col = new Float32Array(p.count * 3);
        const nor = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
            const t = Math.hypot(p.getX(i), p.getZ(i));
            const ang = Math.atan2(p.getZ(i), p.getX(i));
            const edge = edgeXZ(ang);
            const x = edge.x * t, z = edge.z * t;
            p.setX(i, x);
            p.setZ(i, z);
            const dip = -socketDip(x, z);
            p.setY(i, surfaceY(x, z));
            const n = A.noise3(x * 0.9, 2.2, z * 0.9) * 0.5 + A.noise3(x * 3.1, 5.5, z * 3.1) * 0.3;
            const shade = Math.max(0.8, 1 - (dip / DIP) * 0.24);
            const zone = Math.hypot(x, z) < 1.45 ? 1.07 : (Math.hypot(x, z) < 3.05 ? 0.99 : 0.91);
            const v = Math.max(0.55, Math.min(1.18, 0.88 + n * 0.28)) * shade * zone;
            col[i * 3] = v * 1.02;
            col[i * 3 + 1] = v;
            col[i * 3 + 2] = v * 0.95;
            const h = 0.07;
            const nx = -(surfaceY(x + h, z) - surfaceY(x - h, z)) / (2 * h);
            const nz = -(surfaceY(x, z + h) - surfaceY(x, z - h)) / (2 * h);
            const ln = Math.hypot(nx, 1, nz);
            nor[i * 3] = nx / ln;
            nor[i * 3 + 1] = 1 / ln;
            nor[i * 3 + 2] = nz / ln;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        const cap = new THREE.Mesh(geo, capMat);
        cap.castShadow = true;
        cap.receiveShadow = true;
        altar.add(cap);

    })();

    // ---------- ярусы и кабели ----------
    // каждый ярус — кольцо вокруг алтаря, а не сплошной блин: камни не входят друг в друга
    const TIERS = [
        {rIn: 6.30, rOut: 8.10, y: -1.10},
        {rIn: 8.04, rOut: 8.95, y: -1.32},
        {rIn: 8.89, rOut: 9.90, y: -1.54},
        {rIn: 9.84, rOut: 10.95, y: -1.76}
    ];
    const TIER_BOTTOM = -2.85;
    const CABLE_ANGLES = Array.from({length: 7}, (_, i) => 0.18 + i * Math.PI * 2 / 7);
    const cableSamples = [];

    function nearCable(x, z, margin) {
        const rad = Math.hypot(x, z);
        if (rad > 11.5) {
            // кабели уходят от камня почти радиально: если по углу далеко, точек не проверяем
            const ang = Math.atan2(z, x);
            let near = Math.PI;
            for (let i = 0; i < CABLE_ANGLES.length; i++) {
                let d = Math.abs(ang - CABLE_ANGLES[i]);
                if (d > Math.PI) d = Math.PI * 2 - d;
                if (d < near) near = d;
            }
            if (near * rad > margin + 0.8) return false;
        }
        const m2 = margin * margin;
        for (let i = 0; i < cableSamples.length; i++) {
            const p = cableSamples[i];
            const dx = x - p.x, dz = z - p.z;
            if (dx * dx + dz * dz < m2) return true;
        }
        return false;
    }

    const wirePulse = [];
    const wireFlows = [];

    // камни ставятся на расстоянии друг от друга, а не входят один в другой
    const ROCK_SITES = [];

    function rockFree(x, z, r) {
        for (let i = 0; i < ROCK_SITES.length; i++) {
            const s = ROCK_SITES[i];
            const dx = x - s.x, dz = z - s.z;
            const min = (r + s.r) * 0.92;
            if (dx * dx + dz * dz < min * min) return false;
        }
        return true;
    }

    (function cables() {
        const rr = A.mulberry32(1945);
        // сталь светлее камня, иначе розетка пропадает в тёмном граните
        const plateMat = new THREE.MeshStandardMaterial({
            color: 0x59625f, roughness: 0.5, metalness: 0.55
        });

        // ярусы добавлены в сцену в мировых координатах, а altar поднят на ALTAR_LIFT:
        // высота верхней грани яруса — это ровно TIERS[k].y, без подъёма
        const topOf = k => TIERS[k].y;

        // розетка: стальная плита, прикрученная к камню, корпус с байонетом
        // и сальник, из которого кабель уходит по плите к кромке
        function socket(angle, warm) {
            const y = TIERS[0].y + 0.002;
            const rTop = 7.0 + Math.abs(Math.sin(angle * 3.7)) * 0.34;
            const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));

            const g = new THREE.Group();
            g.position.set(dir.x * rTop, y, dir.z * rTop);
            g.rotation.y = Math.atan2(dir.x, dir.z);   // локальная +Z смотрит наружу

            // плита: чуть выступает над камнем, с фаской
            // плита вытянута по радиусу: видно, куда смотрит розетка
            const plate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 1.15), plateMat);
            plate.position.y = 0.012;
            g.add(plate);
            const pad = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.07, 1.0), plateMat);
            pad.position.y = 0.088;
            g.add(pad);

            // четыре болта по углам — видно, что плита прикручена
            [[-0.34, -0.47], [0.34, -0.47], [-0.34, 0.47], [0.34, 0.47]].forEach(function (p) {
                const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.06, 6), plateMat);
                bolt.position.set(p[0], 0.135, p[1]);
                g.add(bolt);
            });

            // корпус разъёма и накатка
            const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.26, 18), plateMat);
            body.position.set(0, 0.2, -0.02);
            g.add(body);
            const knurl = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.025, 6, 22), plateMat);
            knurl.rotation.x = Math.PI / 2;
            knurl.position.set(0, 0.305, -0.02);
            g.add(knurl);

            // тёмное гнездо байонета
            const mouth = new THREE.Mesh(
                new THREE.CylinderGeometry(0.2, 0.2, 0.05, 18),
                new THREE.MeshBasicMaterial({color: 0x080b09}));
            mouth.position.set(0, 0.325, -0.02);
            g.add(mouth);

            // три штыря в гнезде: это розетка, а не светящаяся точка
            const pinMat = new THREE.MeshStandardMaterial({
                color: warm ? 0xc09055 : 0x93a8a4, roughness: 0.38, metalness: 0.8
            });
            for (let i = 0; i < 3; i++) {
                const a = (i / 3) * 6.2832 + 0.5;
                const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.055, 5), pinMat);
                pin.position.set(Math.cos(a) * 0.1, 0.338, -0.02 + Math.sin(a) * 0.1);
                g.add(pin);
            }

            // узкий ободок свечения по кромке гнезда, без заливки
            const glowCol = warm ? 0xff8c3c : 0x5ff2de;
            const ringMat = new THREE.MeshBasicMaterial({
                color: glowCol, transparent: true, opacity: 0.5, depthWrite: false,
                blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide
            });
            const glowRing = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.228, 26), ringMat);
            glowRing.rotation.x = -Math.PI / 2;
            glowRing.position.set(0, 0.352, -0.02);
            g.add(glowRing);

            // сальник: кабель входит в корпус снаружи и ложится на плиту
            const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.09, 6), plateMat);
            nut.position.set(0, 0.17, 0.21);
            nut.rotation.x = Math.PI / 2;
            g.add(nut);
            const gland = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.26, 10), plateMat);
            gland.position.set(0, 0.17, 0.35);
            gland.rotation.x = Math.PI / 2;
            g.add(gland);

            const haloMat = new THREE.SpriteMaterial({
                map: A.tex.glow, color: glowCol, transparent: true, opacity: 0.24,
                depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
            });
            const halo = new THREE.Sprite(haloMat);
            halo.position.set(0, 0.36, -0.02);
            halo.scale.set(0.85, 0.85, 1);
            g.add(halo);

            wirePulse.push({mat: ringMat, base: 0.5, ph: rr() * 6.28, sp: 1.1});
            wirePulse.push({mat: haloMat, base: 0.14, ph: rr() * 6.28, sp: 0.6});
            // именно в сцену: в altar всё уехало бы на ALTAR_LIFT вверх
            scene.add(g);
            g.updateWorldMatrix(true, false);

            // кабель начинается внутри сальника и сразу ложится на камень
            return {start: g.localToWorld(new THREE.Vector3(0, 0.17, 0.47))};
        }

        function cablePath(start, a0, reach) {
            const outward = new THREE.Vector3(Math.cos(a0), 0, Math.sin(a0));
            const perp = new THREE.Vector3(-outward.z, 0, outward.x);
            const phase = rr() * 6.28;
            const pts = [start.clone()];
            const push = p => {
                if (pts[pts.length - 1].distanceToSquared(p) > 1e-6) pts.push(p);
            };
            // на плите кабель лежит, чуть виляя: он брошен, а не натянут по линейке
            const at = (r, y, amp) => new THREE.Vector3(
                outward.x * r + perp.x * Math.sin(r * 1.15 + phase) * amp,
                y,
                outward.z * r + perp.z * Math.sin(r * 1.15 + phase) * amp);

            const startR = Math.hypot(start.x, start.z);
            const top = k => topOf(k) + 0.06;

            // узлы: кабель идёт по плите каждого яруса и переваливает через кромку.
            // Ни одного узла в воздухе — он нигде не торчит из камня
            const knots = [
                [startR, start.y, 0.02],
                // сразу за сальником кабель падает на плиту, а не висит на высоте гнезда
                [startR + 0.16, top(0) + 0.08, 0.02],
                [TIERS[0].rOut - 0.05, top(0), 0.05]
            ];
            for (let k = 1; k < TIERS.length; k++) {
                knots.push([TIERS[k].rIn + 0.04, top(k), 0.05]);
                knots.push([TIERS[k].rOut - 0.05, top(k), 0.05]);
            }
            const landR = TIERS[TIERS.length - 1].rOut + 0.12;
            const landY = groundHeight(outward.x * landR, outward.z * landR) + 0.08;
            knots.push([landR, landY, 0.06]);

            // между узлами — косинус: плавные дуги по камню вместо ступенек
            for (let k = 0; k + 1 < knots.length; k++) {
                const r0 = knots[k][0], y0 = knots[k][1], w0 = knots[k][2];
                const r1 = knots[k + 1][0], y1 = knots[k + 1][1], w1 = knots[k + 1][2];
                const steps = Math.max(5, Math.round(Math.abs(r1 - r0) / 0.05));
                for (let i = 0; i <= steps; i++) {
                    const t = i / steps;
                    const e = 0.5 - 0.5 * Math.cos(Math.PI * t);
                    push(at(r0 + (r1 - r0) * t, y0 + (y1 - y0) * e, w0 + (w1 - w0) * t));
                }
            }

            // по земле кабель вьётся: две волны разной длины дают живую змейку
            const steps = Math.max(60, Math.round((reach - landR) / 0.55));
            for (let i = 1; i <= steps; i++) {
                const t = i / steps;
                const rad = landR + Math.pow(t, 0.95) * (reach - landR);
                const fade = Math.min(1, t * 4.5);
                // несколько волн разной длины: кабель петляет по траве, а не летит по линейке
                const bend = (Math.sin(t * 34 + phase) * 1.05
                    + Math.sin(t * 83 + phase * 1.7) * 0.38
                    + Math.sin(t * 19 + phase * 0.6) * 0.7) * fade;
                const x = outward.x * rad + perp.x * bend;
                const z = outward.z * rad + perp.z * bend;
                const y = groundHeight(x, z) + 0.075
                    + Math.sin(t * 9.1 + phase) * 0.012;
                pts.push(new THREE.Vector3(x, y, z));
            }
            return pts;
        }

        // свет плавно гаснет вдоль кабеля: вдали он уходит в туман,
        // а не превращается в луч, торчащий из камня в небо
        function fadeTube(geo, from, to) {
            const p = geo.attributes.position;
            const col = new Float32Array(p.count * 3);
            for (let i = 0; i < p.count; i++) {
                const d = Math.hypot(p.getX(i), p.getZ(i));
                const k = 1 - smoothstep(from, to, d);
                col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = k;
            }
            geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        }

        function vein(points, radius, warm, strength) {
            const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
            const seg = Math.max(80, points.length * 7);

            scene.add(new THREE.Mesh(
                new THREE.TubeGeometry(curve, seg, radius * 0.8, 6, false),
                new THREE.MeshStandardMaterial({
                    color: 0x080c0b, roughness: 0.82, metalness: 0.3,
                    emissive: warm ? 0x2a1206 : 0x06201d, emissiveIntensity: 0.8
                })
            ));

            // светящаяся жила снаружи тёмной оплётки — иначе её не видно
            const coreMat = new THREE.MeshBasicMaterial({
                color: warm ? 0xffd9a4 : 0xc8fff8, transparent: true, opacity: 0.92 * strength,
                depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
                vertexColors: true
            });
            const coreGeo = new THREE.TubeGeometry(curve, seg, radius * 1.06, 7, false);
            fadeTube(coreGeo, 15, 78);
            scene.add(new THREE.Mesh(coreGeo, coreMat));

            const glowMat = new THREE.MeshBasicMaterial({
                color: warm ? 0xff7c2e : 0x46ead4, transparent: true, opacity: 0.5 * strength,
                depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
                vertexColors: true
            });
            const glowGeo = new THREE.TubeGeometry(curve, seg, radius * 1.9, 6, false);
            fadeTube(glowGeo, 15, 70);
            scene.add(new THREE.Mesh(glowGeo, glowMat));

            const haloMat = new THREE.MeshBasicMaterial({
                color: warm ? 0xff9c4c : 0x88f8ea, transparent: true, opacity: 0.2 * strength,
                depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
                vertexColors: true
            });
            const haloGeo = new THREE.TubeGeometry(curve, Math.max(48, seg >> 1), radius * 3.4, 4, false);
            fadeTube(haloGeo, 14, 62);
            scene.add(new THREE.Mesh(haloGeo, haloMat));

            wirePulse.push({mat: coreMat, base: 0.78 * strength, ph: rr() * 6.28, sp: 1.4 + rr() * 0.6});
            wirePulse.push({mat: glowMat, base: 0.44 * strength, ph: rr() * 6.28, sp: 0.7 + rr() * 0.5});
            wirePulse.push({mat: haloMat, base: 0.17 * strength, ph: rr() * 6.28, sp: 0.5 + rr() * 0.4});

            curve.getPoints(150).forEach(p => cableSamples.push({x: p.x, z: p.z}));
            return curve;
        }

        function flow(curve, warm) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({
                map: A.tex.glow, color: warm ? 0xffe2b8 : 0xd8fffa,
                transparent: true, opacity: 0.85, depthWrite: false,
                blending: THREE.AdditiveBlending, toneMapped: false
            }));
            s.scale.set(0.36, 0.36, 1);
            scene.add(s);
            wireFlows.push({s, curve, t: rr(), speed: 0.035 + rr() * 0.07});
        }

        CABLE_ANGLES.forEach((a0, i) => {
            const warm = i === 2 || i === 5;
            const sock = socket(a0, warm);
            const reach = 46 + rr() * 40;
            const curve = vein(
                cablePath(sock.start, a0, reach),
                0.06 + rr() * 0.016, warm, 1);
            flow(curve, warm);
            flow(curve, warm);
            if (i % 2 === 0) flow(curve, warm);
        });
    })();

    // ---------- возвышенность: каменные ярусы вокруг алтаря ----------
    (function terraces() {
        const rr = A.mulberry32(7788);
        const tones = [0x1b1d1e, 0x191b1c, 0x171919, 0x151717];
        TIERS.forEach((t, k) => {
            // кольцевой профиль: верх, внешняя стена, низ, внутренняя стена
            const profile = [
                new THREE.Vector2(t.rIn, t.y),
                new THREE.Vector2(t.rOut, t.y),
                new THREE.Vector2(t.rOut, TIER_BOTTOM),
                new THREE.Vector2(t.rIn, TIER_BOTTOM),
                new THREE.Vector2(t.rIn, t.y)
            ];
            const geo = new THREE.LatheGeometry(profile, 112);
            const p = geo.attributes.position;
            const col = new Float32Array(p.count * 3);
            const base = new THREE.Color(tones[k]);
            for (let i = 0; i < p.count; i++) {
                const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
                const r = Math.hypot(x, z);
                if (r < 0.001) continue;
                const a = Math.atan2(z, x);
                const top = Math.abs(y - t.y) < 0.002;
                const n = A.noise3(Math.cos(a) * 2.1, k * 3.7, Math.sin(a) * 2.1);
                const s = 1 + n * (top ? 0.012 : 0.04);
                p.setX(i, x * s);
                p.setZ(i, z * s);
                if (top) p.setY(i, y + A.noise3(x * 0.5, k * 2.2, z * 0.5) * 0.018);
                const inner = r < t.rIn + 0.06;
                const shade = (inner ? 0.58 : 0.84)
                    + (A.noise3(x * 0.6, y * 2.4 + k, z * 0.6) * 0.5 + 0.5) * 0.26;
                const cap = top ? 1.10 : 1;
                col[i * 3] = base.r * shade * cap;
                col[i * 3 + 1] = base.g * shade * cap;
                col[i * 3 + 2] = base.b * shade * cap;
            }
            geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
            geo.computeVertexNormals();
            const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
                color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0.02,
                flatShading: true, side: THREE.DoubleSide
            }));
            scene.add(m);
        });

        // никаких отдельных камней и обломков вокруг алтаря: только камень, трава и лес
    })();

    // ---------- трава ----------
    // низкие пучки из нескольких изогнутых стеблей, поле засевается по площади
    const grassWind = {value: 0};

    function tuftGeometry() {
        const blades = LITE ? 4 : 6, segs = 2;
        const pos = [], nor = [], col = [], idx = [];
        let v = 0;
        for (let b = 0; b < blades; b++) {
            const ang = b * 2.399 + 0.35;
            const h = 0.46 + ((b * 37) % 11) / 11 * 0.34;
            const lean = 0.26 + ((b * 53) % 9) / 9 * 0.3;
            const w = 0.07 * (0.8 + ((b * 29) % 7) / 7 * 0.4);
            const sx = Math.sin(ang), cz = Math.cos(ang);
            const px = Math.cos(ang), pz = -Math.sin(ang);
            for (let i = 0; i <= segs; i++) {
                const t = i / segs;
                const cx = sx * lean * t * t * h;
                const czz = cz * lean * t * t * h;
                const cy = t * h;
                const half = w * (1 - t * 0.92) * 0.5;
                pos.push(cx - px * half, cy, czz - pz * half);
                pos.push(cx + px * half, cy, czz + pz * half);
                nor.push(0, 1, 0, 0, 1, 0);
                // корень темнее верхушки: поле не светится одним куском
                const shade = 0.42 + t * 0.58;
                col.push(shade, shade, shade, shade, shade, shade);
                if (i < segs) {
                    const a = v + i * 2;
                    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
                }
            }
            v += (segs + 1) * 2;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(idx);
        return geo;
    }

    function grassMaterial() {
        const mat = surfaceMat({
            color: 0xffffff, vertexColors: true, side: THREE.DoubleSide,
            roughness: 1, metalness: 0
        });
        mat.onBeforeCompile = shader => {
            shader.uniforms.uTime = grassWind;
            shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
                '#include <begin_vertex>',
                [
                    'vec3 transformed = vec3(position);',
                    '#ifdef USE_INSTANCING',
                    '  vec3 ip = instanceMatrix[3].xyz;',
                    '  float wave = sin(uTime * 0.72 - ip.x * 0.085 - ip.z * 0.062);',
                    '  float wave2 = sin(uTime * 1.55 - ip.x * 0.14 + ip.z * 0.11);',
                    '  float bend = clamp(transformed.y, 0.0, 1.0);',
                    '  bend *= bend;',
                    '  float gust = 0.55 + 0.45 * wave;',
                    '  float sway = wave * 0.72 + wave2 * 0.26;',
                    '  transformed.x += sway * bend * 0.36 * gust;',
                    '  transformed.z += (wave * 0.48 + sin(uTime * 1.2 - ip.z * 0.1) * 0.32) * bend * 0.19 * gust;',
                    '#endif'
                ].join('\n')
            );
        };
        mat.customProgramCacheKey = () => 'grass-tuft-wind';
        return mat;
    }

    // дальний пучок: четыре узких пера, сужающихся к острию. Широких
    // скрещённых плоскостей нет — вдали это трава, а не прямоугольники
    function farTuftGeometry() {
        const pos = [], nor = [], col = [], idx = [];
        let v = 0;
        const blades = 4;
        for (let i = 0; i < blades; i++) {
            const a = i * 1.5708 + 0.3;
            const dx = Math.cos(a), dz = Math.sin(a);
            const px = -dz, pz = dx;
            const h = 0.5 + (i % 2) * 0.18;
            const lean = 0.08 + (i % 3) * 0.05;
            const w0 = 0.075, w1 = 0.012;
            // низ широкий, верх — остриё: сужение и убивает «прямоугольник»
            pos.push(
                -dx * w0, 0, -dz * w0,
                dx * w0, 0, dz * w0,
                dx * lean + px * w1, h, dz * lean + pz * w1,
                dx * lean - px * w1, h, dz * lean - pz * w1);
            for (let k = 0; k < 4; k++) nor.push(0, 1, 0);
            col.push(0.48, 0.48, 0.48, 0.48, 0.48, 0.48, 1, 1, 1, 1, 1, 1);
            idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
            v += 4;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(idx);
        return geo;
    }

    const grassGeo = tuftGeometry();
    const farGrassGeo = farTuftGeometry();
    const grassMat = grassMaterial();
    // слои травы: при жёсткой нехватке мощности режем не всё поле,
    // а только число рисуемых пучков (mesh.count), форма и вид остаются
    const grassLayers = [];

    const GRASS_TONES = [0x0f1d15, 0x122318, 0x16291c, 0x1a2e20, 0x1e3323, 0x223826, 0x263d2a];
    // густая трава — главный пожиратель пикселей на телефоне: режем число
    // пучков, плотность у подножия при этом остаётся читаемой
    const grassDense = LITE ? 0.28 : 1;

    function sowGrass(count, rMin, rMax, seed, sMin, sMax, geo, mobileFactor) {
        const dense = LITE ? (mobileFactor == null ? 0.28 : mobileFactor) : 1;
        const n = Math.round(count * dense);
        const rr = A.mulberry32(seed);
        const mesh = new THREE.InstancedMesh(geo || grassGeo, grassMat, n);
        mesh.frustumCulled = true;
        // трава не принимает тень: на телефоне это лишний сэмпл на каждый пиксель
        mesh.receiveShadow = !LITE;
        const m = new THREE.Matrix4(), q = new THREE.Quaternion();
        const pos = new THREE.Vector3(), scl = new THREE.Vector3();
        const euler = new THREE.Euler(), col = new THREE.Color();
        const zero = new THREE.Vector3(0, 0, 0);
        for (let i = 0; i < n; i++) {
            const a = rr() * Math.PI * 2;
            // ровное поле по площади: плотность задаёт шум, а не степень радиуса,
            // поэтому нет ни колец, ни светлых полос
            const r = Math.sqrt(rMin * rMin + rr() * (rMax * rMax - rMin * rMin));
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            const patch = A.noise3(x * 0.045, 3.3, z * 0.045)
                + A.noise3(x * 0.14, 8.1, z * 0.14) * 0.4;
            if (patch < -0.3 || nearCable(x, z, 0.6)) {
                m.compose(pos.set(0, -60, 0), q.identity(), zero);
                mesh.setMatrixAt(i, m);
                continue;
            }
            pos.set(x, groundHeight(x, z) - 0.05, z);
            euler.set((rr() - 0.5) * 0.1, rr() * 6.283, (rr() - 0.5) * 0.1);
            q.setFromEuler(euler);
            const s = (sMin + rr() * (sMax - sMin)) * (0.82 + rr() * 0.36);
            if (geo === farGrassGeo) {
                // дальний пучок — узкие перья: ни широких, ни плоских плит
                scl.set(s * (0.85 + rr() * 0.25), s * (0.9 + rr() * 0.3), s * (0.85 + rr() * 0.25));
            } else {
                scl.set(s * (0.85 + rr() * 0.3), s * (0.9 + rr() * 0.25), s * (0.85 + rr() * 0.3));
            }
            m.compose(pos, q, scl);
            mesh.setMatrixAt(i, m);
            col.setHex(GRASS_TONES[(rr() * GRASS_TONES.length) | 0]);
            col.multiplyScalar(0.76 + rr() * 0.36);
            mesh.setColorAt(i, col);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        scene.add(mesh);
        heavyMeshes.push(mesh);
        grassLayers.push({mesh, base: n});
    }

    // три перекрывающихся полосы: густая короткая у камня, выше и шире к туману
    // четыре перекрывающиеся полосы: густая у камня, всё выше и шире к туману.
    // дальняя — дешёвыми скрещёнными пучками, чтобы поле доходило до самого леса
    // у подножия трава должна оставаться густой даже на телефоне,
    // поэтому ближний слой режем слабее, а дальние — сильнее
    sowGrass(36000, 11.15, 26, 3210, 0.66, 1.02, null, 0.62);
    sowGrass(30000, 23, 56, 4211, 1.0, 1.7, null, 0.34);
    sowGrass(22000, 50, 82, 5212, 1.6, 2.4, null, 0.26);
    sowGrass(26000, 74, 134, 6313, 1.5, 2.6, farGrassGeo, 0.2);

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
    // лес — настоящие деревья, а не куча шаров: ствол, сучья и рваные ярусы лап.
    // Всё сливается в один буфер вершин, поэтому сотни деревьев — один вызов отрисовки
    (function forest() {
        const rr = A.mulberry32(5150);
        const posB = [], colB = [], posF = [], colF = [], uvsF = [];
        let layer = 'bark';

        function tri(ax, ay, az, bx, by, bz, cx, cy, cz, c, s) {
            const r = c.r * s, g = c.g * s, b = c.b * s;
            if (layer === 'bark') {
                posB.push(ax, ay, az, bx, by, bz, cx, cy, cz);
                colB.push(r, g, b, r, g, b, r, g, b);
            } else {
                posF.push(ax, ay, az, bx, by, bz, cx, cy, cz);
                colF.push(r, g, b, r, g, b, r, g, b);
                uvsF.push(ax * 0.22 + az * 0.08, ay * 0.32,
                          bx * 0.22 + bz * 0.08, by * 0.32,
                          cx * 0.22 + cz * 0.08, cy * 0.32);
            }
        }

        // базис, перпендикулярный оси: чтобы сук торчал куда надо
        function basis(ax, ay, az) {
            const l = Math.hypot(ax, ay, az) || 1;
            const nx = ax / l, ny = ay / l, nz = az / l;
            let hx = 0, hy = 0, hz = 1;
            if (Math.abs(nz) > 0.9) { hx = 1; hz = 0; }
            let px = hy * nz - hz * ny, py = hz * nx - hx * nz, pz = hx * ny - hy * nx;
            const pl = Math.hypot(px, py, pz) || 1;
            px /= pl; py /= pl; pz /= pl;
            return [px, py, pz, ny * pz - nz * py, nz * px - nx * pz, nx * py - ny * px];
        }

        // усечённый конус между двумя точками: ствол, сук
        function taper(x0, y0, z0, x1, y1, z1, r0, r1, c, s, sides) {
            sides = sides || 6;
            const B = basis(x1 - x0, y1 - y0, z1 - z0);
            for (let i = 0; i < sides; i++) {
                const a0 = (i / sides) * 6.2832, a1 = ((i + 1) / sides) * 6.2832;
                const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
                const ax = B[0] * c0 + B[3] * s0, ay = B[1] * c0 + B[4] * s0, az = B[2] * c0 + B[5] * s0;
                const bx = B[0] * c1 + B[3] * s1, by = B[1] * c1 + B[4] * s1, bz = B[2] * c1 + B[5] * s1;
                tri(x0 + ax * r0, y0 + ay * r0, z0 + az * r0,
                    x1 + ax * r1, y1 + ay * r1, z1 + az * r1,
                    x1 + bx * r1, y1 + by * r1, z1 + bz * r1, c, s);
                tri(x0 + ax * r0, y0 + ay * r0, z0 + az * r0,
                    x1 + bx * r1, y1 + by * r1, z1 + bz * r1,
                    x0 + bx * r0, y0 + by * r0, z0 + bz * r0, c, s);
            }
        }

        // ярус ели: рваный край со свисающими концами, а не гладкий конус
        function skirt(cx, cy, cz, rad, drop, c, s, segs) {
            segs = segs || 10;
            const apex = cy + drop * 0.2;
            const under = cy - drop * 0.55;
            const ring = [];
            for (let i = 0; i < segs; i++) {
                const a = (i / segs) * 6.2832 + rr() * 0.22;
                const k = 0.7 + rr() * 0.55;
                ring.push([Math.cos(a) * rad * k, cy - drop * (0.3 + rr()), Math.sin(a) * rad * k]);
            }
            for (let i = 0; i < segs; i++) {
                const a = ring[i], b = ring[(i + 1) % segs];
                tri(cx, apex, cz, cx + b[0], b[1], cz + b[2], cx + a[0], a[1], cz + a[2], c, s);
                tri(cx, under, cz, cx + a[0], a[1], cz + a[2], cx + b[0], b[1], cz + b[2], c, s * 0.7);
            }
        }

        // ком листвы: бугристая сфера, а не гранёный валун
        function lump(cx, cy, cz, rx, ry, rz, c, s, seed, U, V) {
            U = U || 7; V = V || 5;
            const pts = [];
            for (let v = 0; v <= V; v++) {
                const th = (v / V) * Math.PI;
                for (let u = 0; u < U; u++) {
                    const ph = (u / U) * 6.2832;
                    const nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
                    const k = 1 + A.noise3(nx * 1.8 + seed, ny * 1.8 + seed * 0.7, nz * 1.8 - seed) * 0.36;
                    pts.push([cx + nx * rx * k, cy + ny * ry * k, cz + nz * rz * k]);
                }
            }
            for (let v = 0; v < V; v++) {
                for (let u = 0; u < U; u++) {
                    const i0 = v * U + u, i1 = v * U + (u + 1) % U;
                    const i2 = (v + 1) * U + u, i3 = (v + 1) * U + (u + 1) % U;
                    const p0 = pts[i0], p1 = pts[i1], p2 = pts[i2], p3 = pts[i3];
                    tri(p0[0], p0[1], p0[2], p2[0], p2[1], p2[2], p1[0], p1[1], p1[2], c, s);
                    tri(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], c, s);
                }
            }
        }

        const NEEDLE = [0x163029, 0x1a3830, 0x122821, 0x1f4034, 0x17332b];
        const LEAF = [0x1a3024, 0x20382a, 0x142a1f, 0x24402e, 0x1c3528];
        const BARK = [0x241e1a, 0x1e1815, 0x2a231c];
        const pick = (list, r) => new THREE.Color(list[(r() * list.length) | 0]);

        // ель: ствол, ярусы лап с рваным краем, макушка
        function conifer(x, z, scale, lite) {
            const base = groundHeight(x, z);
            const r0 = A.mulberry32((((x * 7919) | 0) ^ ((z * 104729) | 0) ^ 0x9e37) >>> 0);
            const h = (7.5 + r0() * 6.5) * scale;
            const tone = pick(NEEDLE, r0);
            const bark = pick(BARK, r0);
            const tipX = x + (r0() - 0.5) * h * 0.08, tipZ = z + (r0() - 0.5) * h * 0.08;
            layer = 'bark';
            taper(x, base - 0.3, z, tipX, base + h * 0.86, tipZ,
                0.16 * scale, 0.04 * scale, bark, 0.9, 6);
            layer = 'foliage';
            const tiers = lite ? 7 : 10 + ((r0() * 3) | 0);
            for (let l = 0; l < tiers; l++) {
                const t = l / (tiers - 1);
                const y = base + h * (0.12 + t * 0.8);
                const rad = h * 0.33 * Math.pow(1 - t * 0.9, 0.85) + 0.3;
                skirt(x + (r0() - 0.5) * 0.12, y, z + (r0() - 0.5) * 0.12, rad,
                    h * (0.085 - t * 0.018) + 0.3, tone, 0.66 + t * 0.62, lite ? 7 : 10);
            }
            skirt(x, base + h * 0.9, z, h * 0.085, h * 0.11, tone, 1.25, lite ? 5 : 8);
        }

        // лиственное: ствол, сучья и крона из комьев
        // лиственное: ствол, сучья и сгустки листвы на концах сучьев.
        // Одна общая крона из крупных комьев у близких деревьев слипалась
        // в гранёный валун, поэтому листва набирается по сукам
        function broadleaf(x, z, scale, lite) {
            const base = groundHeight(x, z);
            const r0 = A.mulberry32((((x * 6151) | 0) ^ ((z * 7691) | 0) ^ 0x51ed) >>> 0);
            const h = (6 + r0() * 5) * scale;
            const tone = pick(LEAF, r0);
            const bark = pick(BARK, r0);
            const trunkH = h * (0.32 + r0() * 0.1);
            const tw = 0.21 * scale;
            const lean = (r0() - 0.5) * 0.5;
            const cr = h * 0.36;
            const top = base + trunkH;

            layer = 'bark';
            taper(x, base - 0.3, z, x + lean, top, z + lean * 0.6,
                tw, tw * 0.5, bark, 0.95, 6);

            const limbs = lite ? 3 : 5 + ((r0() * 2) | 0);
            for (let b = 0; b < limbs; b++) {
                const a = (b / limbs) * 6.2832 + r0() * 0.7;
                const len = cr * (0.5 + r0() * 0.3);
                const ex = x + lean + Math.cos(a) * len * 0.78;
                const ey = top + len * (0.55 + r0() * 0.35);
                const ez = z + lean * 0.6 + Math.sin(a) * len * 0.78;
                layer = 'bark';
                taper(x + lean * 0.8, top - h * 0.04, z + lean * 0.5, ex, ey, ez,
                    tw * 0.62, tw * 0.2, bark, 0.95, 5);
                // сгусток листвы на конце сука
                layer = 'foliage';
                const cn = lite ? 4 : 6 + ((r0() * 3) | 0);
                const csz = cr * (0.24 + r0() * 0.09);
                for (let u = 0; u < cn; u++) {
                    const ua = r0() * 6.2832, ud = csz * (0.3 + r0() * 0.7);
                    const sz = csz * (0.48 + r0() * 0.34);
                    lump(ex + Math.cos(ua) * ud, ey + (r0() - 0.4) * csz * 0.9, ez + Math.sin(ua) * ud,
                        sz, sz * 0.85, sz, tone, 0.72 + r0() * 0.45, (b * 7 + u) * 1.7,
                        lite ? 4 : 5, lite ? 4 : 4);
                }
            }
            // сгусток на макушке: без него посередине кроны сквозит
            layer = 'foliage';
            const cn0 = lite ? 4 : 7;
            for (let u = 0; u < cn0; u++) {
                const ua = r0() * 6.2832, ud = cr * (0.1 + r0() * 0.25);
                const sz = cr * (0.26 + r0() * 0.12);
                lump(x + lean + Math.cos(ua) * ud, top + cr * 0.5 + (r0() - 0.4) * cr * 0.3,
                    z + lean * 0.6 + Math.sin(ua) * ud,
                    sz, sz * 0.85, sz, tone, 0.78 + r0() * 0.4, (99 + u) * 1.7,
                    lite ? 4 : 5, lite ? 4 : 4);
            }
        }

        // сухостой: голый ствол с обломанными сучьями
        function snag(x, z, scale) {
            layer = 'bark';
            const base = groundHeight(x, z);
            const r0 = A.mulberry32((((x * 3571) | 0) ^ ((z * 2371) | 0) ^ 0x2b1f) >>> 0);
            const h = (5 + r0() * 4) * scale;
            const bark = pick(BARK, r0);
            taper(x, base - 0.3, z, x + (r0() - 0.5) * 0.4, base + h, z + (r0() - 0.5) * 0.4,
                0.19 * scale, 0.1 * scale, bark, 0.8, 6);
            const n = 4 + ((r0() * 3) | 0);
            for (let b = 0; b < n; b++) {
                const a = r0() * 6.2832;
                const y = base + h * (0.32 + r0() * 0.5);
                const len = h * (0.16 + r0() * 0.2);
                taper(x, y, z,
                    x + Math.cos(a) * len, y + len * (0.3 + r0() * 0.6), z + Math.sin(a) * len,
                    0.06 * scale, 0.02 * scale, bark, 0.8, 4);
            }
        }

        // ближний лес: плотная стена за поляной, чтобы поляна не смотрела в пустоту
        for (let i = 0; i < 380; i++) {
            const a = rr() * 6.2832;
            const r = 62 + Math.pow(rr(), 0.72) * 60;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 1.9)) continue;
            if (A.noise3(x * 0.05, 4.4, z * 0.05) < -0.12) continue;   // поляны и прогалы
            conifer(x, z, 0.8 + rr() * 0.9, false);
        }
        for (let i = 0; i < 130; i++) {
            const a = rr() * 6.2832;
            const r = 64 + Math.pow(rr(), 0.75) * 58;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 1.9)) continue;
            if (A.noise3(x * 0.05, 7.1, z * 0.05) < -0.2) continue;
            broadleaf(x, z, 0.78 + rr() * 0.7, false);
        }
        for (let i = 0; i < 12; i++) {
            const a = rr() * 6.2832;
            const r = 66 + rr() * 52;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 1.9)) continue;
            snag(x, z, 0.75 + rr() * 0.5);
        }
        // редкие деревья на самой поляне: пустое кольцо вокруг алтаря выглядело мёртвым
        for (let i = 0; i < 16; i++) {
            const a = rr() * 6.2832;
            const r = 38 + rr() * 22;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 2.2)) continue;
            if (i % 3 === 0) broadleaf(x, z, 0.7 + rr() * 0.5, false);
            else conifer(x, z, 0.75 + rr() * 0.6, false);
        }

        // дальний лес: три гряды тех же деревьев, только проще по геометрии —
        // на горизонте силуэты стволов, а не пирамидки
        // дальняя гряда одна, но полноценными деревьями: упрощённые кольца
        // на горизонте схлопывались в плоские шайбы на палках
        for (let i = 0; i < 280; i++) {
            const a = rr() * 6.2832;
            const rad = 132 * (0.92 + rr() * 0.16);
            const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
            const scale = (11 + rr() * 9) / 10;
            if (rr() < 0.62) conifer(x, z, scale, false);
            else broadleaf(x, z, scale * 1.05, false);
        }

        // стволы и сучья — без текстуры
        if (posB.length) {
            const geoB = new THREE.BufferGeometry();
            geoB.setAttribute('position', new THREE.Float32BufferAttribute(posB, 3));
            geoB.setAttribute('color', new THREE.Float32BufferAttribute(colB, 3));
            geoB.computeVertexNormals();
            const meshB = new THREE.Mesh(geoB, surfaceMat({
                vertexColors: true, roughness: 1, metalness: 0,
                side: THREE.DoubleSide
            }));
            meshB.frustumCulled = true;
            meshB.castShadow = true;
            meshB.receiveShadow = true;
            scene.add(meshB);
        }
        // листва — с текстурой хвои
        if (posF.length) {
            const geoF = new THREE.BufferGeometry();
            geoF.setAttribute('position', new THREE.Float32BufferAttribute(posF, 3));
            geoF.setAttribute('color', new THREE.Float32BufferAttribute(colF, 3));
            geoF.setAttribute('uv', new THREE.Float32BufferAttribute(uvsF, 2));
            geoF.computeVertexNormals();
            const meshF = new THREE.Mesh(geoF, surfaceMat({
                vertexColors: true, roughness: 1, metalness: 0,
                side: THREE.DoubleSide, map: A.tex.needle
            }));
            meshF.frustumCulled = true;
            meshF.castShadow = true;
            meshF.receiveShadow = true;
            scene.add(meshF);
        }
    })();

    // ---------- подлесок: кусты, папоротники, поваленные стволы ----------
    (function undergrowth() {
        const rr = A.mulberry32(9091);
        // никаких зелёных глыб вместо кустов — только папоротник и старые стволы

        function fernGeo() {
            const pos = [], idx = [];
            let v = 0;
            const fronds = 7, segs = 4;
            for (let f = 0; f < fronds; f++) {
                const a = f * 2.399;
                const dx = Math.cos(a), dz = Math.sin(a);
                const px = -Math.sin(a), pz = Math.cos(a);
                for (let i = 0; i <= segs; i++) {
                    const t = i / segs;
                    const rad = 0.9 * t;
                    const w = 0.09 * (1 - t * 0.85) * (0.7 + 0.3 * Math.sin(t * Math.PI));
                    const y = 0.04 + Math.sin(t * Math.PI) * 0.32;
                    pos.push(dx * rad - px * w, y, dz * rad - pz * w);
                    pos.push(dx * rad + px * w, y, dz * rad + pz * w);
                    if (i < segs) {
                        const a0 = v + i * 2;
                        idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
                    }
                }
                v += (segs + 1) * 2;
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setIndex(idx);
            geo.computeVertexNormals();
            return geo;
        }

        const fern = new THREE.InstancedMesh(
            fernGeo(),
            surfaceMat({
                color: 0x152b1e, roughness: 1, side: THREE.DoubleSide, flatShading: true
            }),
            Math.round(2200 * grassDense)
        );
        fern.frustumCulled = true;
        const m = new THREE.Matrix4(), q = new THREE.Quaternion();
        const p = new THREE.Vector3(), s = new THREE.Vector3(), e = new THREE.Euler();
        for (let i = 0; i < fern.count; i++) {
            const a = rr() * Math.PI * 2;
            const r = 12.2 + Math.pow(rr(), 1.2) * 30;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            const sc = nearCable(x, z, 1.0) ? 0 : 0.55 + rr() * 0.7;
            p.set(x, groundHeight(x, z) - 0.02, z);
            e.set(0, rr() * 6.28, 0);
            q.setFromEuler(e);
            s.set(sc, sc * (0.8 + rr() * 0.5), sc);
            m.compose(p, q, s);
            fern.setMatrixAt(i, m);
        }
        fern.instanceMatrix.needsUpdate = true;
        scene.add(fern);
        heavyMeshes.push(fern);
        grassLayers.push({mesh: fern, base: fern.count});

        const logMat = new THREE.MeshStandardMaterial({
            color: 0x1f1c1a, roughness: 1, flatShading: true
        });
        for (let i = 0; i < 7; i++) {
            const a = rr() * Math.PI * 2;
            const r = 15 + rr() * 26;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 1.6)) continue;
            const len = 2.5 + rr() * 4;
            const log = new THREE.Mesh(
                new THREE.CylinderGeometry(0.16, 0.24, len, 7), logMat);
            log.position.set(x, groundHeight(x, z) + 0.2, z);
            log.rotation.z = Math.PI / 2;
            log.rotation.y = rr() * 6.28;
            scene.add(log);
        }
    })();

    // ---------- камни ----------
    // валуны, группы камней и пни: поляна без них выглядела выстриженной
    (function rocks() {
        const rr = A.mulberry32(4477);
        const pos = [], col = [];

        const ROCK = [0x1a1d20, 0x16191c, 0x1e2226, 0x1c1f22, 0x14171a];
        const BARK = [0x241e1a, 0x1e1815, 0x2a231c];

        function tri(ax, ay, az, bx, by, bz, cx, cy, cz, c) {
            pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
            col.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b);
        }

        // валун: мятая сфера, вросшая в землю, сверху мох
        function boulder(cx, cz, rad, squash, mossy, U, V) {
            U = U || 13;
            V = V || 9;
            const base = groundHeight(cx, cz);
            const seed = rr() * 40;
            const ca = Math.cos(seed), sa = Math.sin(seed);
            const tone = new THREE.Color(ROCK[(rr() * ROCK.length) | 0]);
            const ry = rad * squash;
            const cy = base + ry * 0.58;
            const pts = [];
            for (let v = 0; v <= V; v++) {
                const th = (v / V) * Math.PI;
                for (let u = 0; u < U; u++) {
                    const ph = (u / U) * 6.2832;
                    const nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
                    const k = 1
                        + A.noise3(nx * 1.7 + seed, ny * 1.7 - seed * 0.6, nz * 1.7 + seed * 0.3) * 0.3
                        + A.noise3(nx * 4.3 - seed * 0.7, ny * 4.3, nz * 4.3 + seed) * 0.08;
                    const px = nx * ca - nz * sa, pz = nx * sa + nz * ca;
                    const c = tone.clone().multiplyScalar(0.78 + (k - 1) * 0.55 + rr() * 0.12);
                    // мох убран: зелёные мшистые валуны запрещены (требование 13)
                    const up = Math.max(0, Math.min(1, (ny - 0.1) / 0.65));
                    pts.push([
                        cx + px * rad * k, cy + ny * ry * k, cz + pz * rad * k, c
                    ]);
                }
            }
            for (let v = 0; v < V; v++) {
                for (let u = 0; u < U; u++) {
                    const i0 = v * U + u, i1 = v * U + (u + 1) % U;
                    const i2 = (v + 1) * U + u, i3 = (v + 1) * U + (u + 1) % U;
                    const p0 = pts[i0], p1 = pts[i1], p2 = pts[i2], p3 = pts[i3];
                    tri(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p0[3]);
                    tri(p1[0], p1[1], p1[2], p3[0], p3[1], p3[2], p2[0], p2[1], p2[2], p1[3]);
                }
            }
        }

        // пень: короткий ствол со сколотым верхом и светлым срезом
        function stump(cx, cz, h, rad) {
            const base = groundHeight(cx, cz);
            const bark = new THREE.Color(BARK[(rr() * BARK.length) | 0]);
            const cut = new THREE.Color(0x6b5a3e).multiplyScalar(0.55 + rr() * 0.2);
            const sides = 7;
            const rim = [];
            for (let i = 0; i < sides; i++) {
                const a = (i / sides) * 6.2832 + rr() * 0.2;
                const k = 0.82 + rr() * 0.3;
                rim.push([Math.cos(a) * rad * k, base + h * (0.78 + rr() * 0.22), Math.sin(a) * rad * k]);
            }
            for (let i = 0; i < sides; i++) {
                const a = rim[i], b = rim[(i + 1) % sides];
                tri(cx + a[0] * 0.9, base - 0.15, cz + a[2] * 0.9,
                    cx + b[0] * 0.75, base + h * 0.55, cz + b[2] * 0.75,
                    cx + b[0], b[1], cz + b[2], bark);
                tri(cx + a[0] * 0.9, base - 0.15, cz + a[2] * 0.9,
                    cx + a[0], a[1], cz + a[2],
                    cx + b[0] * 0.75, base + h * 0.55, cz + b[2] * 0.75, bark);
                tri(cx, a[1] - h * 0.06, cz, cx + b[0], b[1], cz + b[2], cx + a[0], a[1], cz + a[2], cut);
            }
        }

        function place(cx, cz, rad, squash, mossy) {
            if (nearCable(cx, cz, rad * 1.2 + 0.5)) return;
            boulder(cx, cz, rad, squash, mossy);
        }

        // группы валунов на поляне
        for (let g = 0; g < 14; g++) {
            const ga = rr() * 6.2832;
            const gr = 13 + Math.pow(rr(), 0.8) * 34;
            const gx = Math.cos(ga) * gr, gz = Math.sin(ga) * gr;
            const n = 2 + ((rr() * 3) | 0);
            const size = 1.2 + rr() * 1.6;
            for (let i = 0; i < n; i++) {
                // камни в группе стоят врозь, а не сплавлены в один: иначе
                // тёмные щели между ними читаются как дыры в валуне
                const a = (i / n) * 6.2832 + rr() * 0.6;
                const d = size * (2.0 + rr() * 1.1);
                place(gx + Math.cos(a) * d, gz + Math.sin(a) * d,
                    size * (0.42 + rr() * 0.28), 0.45 + rr() * 0.45, rr() < 0.75);
            }
        }
        // одиночные валуны по поляне
        for (let i = 0; i < 16; i++) {
            const a = rr() * 6.2832;
            const r = 13 + Math.pow(rr(), 0.9) * 44;
            place(Math.cos(a) * r, Math.sin(a) * r, 0.8 + rr() * 1.4, 0.45 + rr() * 0.5, rr() < 0.7);
        }
        // камни в лесу
        for (let i = 0; i < 46; i++) {
            const a = rr() * 6.2832;
            const r = 62 + rr() * 56;
            place(Math.cos(a) * r, Math.sin(a) * r, 0.6 + rr() * 1.3, 0.45 + rr() * 0.5, rr() < 0.8);
        }
        // мелочь под ногами
        for (let i = 0; i < 110; i++) {
            const a = rr() * 6.2832;
            const r = 12.6 + Math.pow(rr(), 0.7) * 40;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 0.9)) continue;
            boulder(x, z, 0.12 + rr() * 0.22, 0.5 + rr() * 0.35, rr() < 0.5, 8, 6);
        }
        // пни
        for (let i = 0; i < 6; i++) {
            const a = rr() * 6.2832;
            const r = 19 + rr() * 34;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 1.4)) continue;
            stump(x, z, 0.5 + rr() * 0.5, 0.24 + rr() * 0.14);
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        // сглаженные нормали: у валунов общие вершины, поэтому усредняем
        // нормали граней по совпадающим точкам — никаких чёрных сколов
        const nrm = new Float32Array(pos.length);
        const acc = new Map();
        const vkey = (x, y, z) => x.toFixed(4) + ',' + y.toFixed(4) + ',' + z.toFixed(4);
        for (let i = 0; i < pos.length; i += 9) {
            const ax = pos[i], ay = pos[i + 1], az = pos[i + 2];
            const bx = pos[i + 3], by = pos[i + 4], bz = pos[i + 5];
            const cx = pos[i + 6], cy = pos[i + 7], cz = pos[i + 8];
            const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
            const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
            const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
            for (let k = 0; k < 3; k++) {
                const px = pos[i + k * 3], py = pos[i + k * 3 + 1], pz = pos[i + k * 3 + 2];
                const key = vkey(px, py, pz);
                let e = acc.get(key);
                if (!e) {
                    e = [0, 0, 0];
                    acc.set(key, e);
                }
                e[0] += nx; e[1] += ny; e[2] += nz;
            }
        }
        for (let i = 0; i < pos.length; i += 3) {
            const e = acc.get(vkey(pos[i], pos[i + 1], pos[i + 2]));
            const len = Math.hypot(e[0], e[1], e[2]) || 1;
            nrm[i] = e[0] / len;
            nrm[i + 1] = e[1] / len;
            nrm[i + 2] = e[2] / len;
        }
        geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
        const mesh = new THREE.Mesh(geo, surfaceMat({
            vertexColors: true, roughness: 1, metalness: 0
        }));
        mesh.frustumCulled = true;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
    })();

    // ---------- дальний лес ----------
    // за последней грядой читался край карты: голая плоскость до горизонта.
    // Три полосы силуэтов уходят в дымку и закрывают горизонт
    (function farForest() {
        const rr = A.mulberry32(6621);
        const pos = [], col = [];
        const ground = -6.5;

        function tri(ax, ay, az, bx, by, bz, cx, cy, cz, c) {
            pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
            col.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b);
        }

        // силуэт ели: три яруса конусов без дна, по несколько треугольников на ярус
        function sil(cx, cz, h, rad, c) {
            const tiers = 4, sides = 5;
            for (let i = 0; i < tiers; i++) {
                const t = i / tiers;
                const y0 = ground + h * (0.12 + t * 0.7);
                const r = rad * (1 - t * 0.62);
                const apex = y0 + h * (0.28 - t * 0.06);
                const rot = rr() * 6.2832;
                for (let k = 0; k < sides; k++) {
                    const a0 = rot + (k / sides) * 6.2832;
                    const a1 = rot + ((k + 1) / sides) * 6.2832;
                    const j0 = r * (0.85 + rr() * 0.3), j1 = r * (0.85 + rr() * 0.3);
                    tri(cx + Math.cos(a0) * j0, y0, cz + Math.sin(a0) * j0,
                        cx + Math.cos(a1) * j1, y0, cz + Math.sin(a1) * j1,
                        cx, apex, cz, c);
                }
            }
        }

        const bands = [
            {r: 168, n: 210, h0: 15, h1: 23, c: 0x0d1318},
            {r: 214, n: 190, h0: 17, h1: 27, c: 0x0b1015},
            {r: 268, n: 160, h0: 19, h1: 31, c: 0x0a0f14}
        ];
        bands.forEach(band => {
            for (let i = 0; i < band.n; i++) {
                const a = (i / band.n) * 6.2832 + rr() * 0.03;
                const rad = band.r * (0.94 + rr() * 0.12);
                const h = band.h0 + rr() * (band.h1 - band.h0);
                sil(Math.cos(a) * rad, Math.sin(a) * rad, h, h * 0.33,
                    new THREE.Color(band.c).multiplyScalar(0.85 + rr() * 0.3));
            }
        });

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
            vertexColors: true, side: THREE.DoubleSide, fog: true
        }));
        mesh.frustumCulled = true;
        scene.add(mesh);
    })();

    (function hills() {
        const rr = A.mulberry32(3311);
        // три гряды в дымке: ближняя темнее, дальняя сливается с небом
        const tones = [0x0a0f0d, 0x0a0e11, 0x0b1014];
        for (let band = 0; band < 3; band++) {
            const mat = surfaceMat({color: tones[band], roughness: 1, flatShading: true});
            const n = 16 - band * 2;
            // гряды уходят за лес: ближние хребты не вылезают сквозь стволы пилами
            const r0 = 186 + band * 46;
            for (let i = 0; i < n; i++) {
                const a = (i / n) * Math.PI * 2 + rr() * 0.36 + band * 0.2;
                const r = r0 + rr() * 26;
                const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
                m.position.set(Math.cos(a) * r, -17 - band * 3, Math.sin(a) * r);
                m.scale.set(44 + rr() * 40, 8 + rr() * 6, 40 + rr() * 34);
                m.rotation.y = rr() * 6.28;
                scene.add(m);
            }
        }
    })();

    // дальний пол за лесом: заметно ниже земли, иначе накрывает собою поле
    (function farGround() {
        const disc = new THREE.Mesh(
            new THREE.CircleGeometry(700, 48),
            surfaceMat({color: 0x0b110d, roughness: 1, metalness: 0})
        );
        disc.rotation.x = -Math.PI / 2;
        disc.position.y = -7;
        scene.add(disc);
    })();


    const mists = [];
    (function mist() {
        const rr = A.mulberry32(8080);
        for (let i = 0; i < 7; i++) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({
                map: A.tex.mist, color: 0x7288a8, transparent: true,
                opacity: 0.07, depthWrite: false, fog: false
            }));
            const a = rr() * Math.PI * 2;
            const r = 12 + rr() * 34;
            s.position.set(Math.cos(a) * r, -0.6 + rr() * 1.4, Math.sin(a) * r);
            s.scale.set(28 + rr() * 30, 10 + rr() * 10, 1);
            s.userData = {a, r, sp: 0.002 + rr() * 0.004};
            scene.add(s);
            mists.push(s);
        }
    })();

    // светляки
    let flyCount = LITE ? 45 : 90;
    const flyPos = new Float32Array(flyCount * 3);
    const flySeed = [];
    for (let i = 0; i < flyCount; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 2.4 + Math.random() * 9;
        flyPos[i * 3] = Math.cos(a) * r;
        flyPos[i * 3 + 1] = 0.2 + Math.random() * 3.4;
        flyPos[i * 3 + 2] = Math.sin(a) * r;
        flySeed.push({a, r, h: flyPos[i * 3 + 1], sp: 0.15 + Math.random() * 0.4, ph: Math.random() * 6.28});
    }
    const flyGeo = new THREE.BufferGeometry();
    flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
    scene.add(new THREE.Points(flyGeo, new THREE.PointsMaterial({
        map: A.tex.ember, size: 0.16, color: 0xffc470, transparent: true, opacity: 0.65,
        blending: THREE.AdditiveBlending, depthWrite: false
    })));

    // искры от свечей
    let sparkCount = LITE ? 60 : 120;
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
    const sparkMat = new THREE.PointsMaterial({
        map: A.tex.ember, size: 0.08, color: 0xffb266, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false
    });
    scene.add(new THREE.Points(sparkGeo, sparkMat));

    // ---------- свечки ----------
    const candles = new Map();
    let litCandles = 0;   // сколько свечей реально горит
    let warmLevel = 0;    // плавно гаснущий тёплый свет алтаря

    // лайк хранится ключом устройства: повторный лайк с него же себя перезапишет
    function likeTotal(raw) {
        if (typeof raw === 'number') return isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
        return raw && typeof raw === 'object' ? Object.keys(raw).length : 0;
    }

    function likeBoost(likes) {
        return 1 + Math.min(LIKE_CAP, Math.max(0, likes || 0)) * LIKE_STEP;
    }

    // срок с цветами: чем больше лайков, тем дольше горит свечка
    function lifeOf(days, likes) {
        return (days || BASE_DAYS) * DAY * likeBoost(likes);
    }

    function progress(note) {
        // высота отражает оставшееся время: у свечки с цветами горение дольше
        const life = lifeOf(note.days, note.likes);
        const remaining = life - (Date.now() - Number(note.createdAt));
        return Math.max(0.05, Math.min(1, remaining / Math.max(30 * DAY, life)));
    }

    function usedSpots() {
        const s = new Set();
        candles.forEach(c => {
            if (c.spot >= 0) s.add(c.spot);
        });
        return s;
    }

    function autoSpot(used) {
        used = used || usedSpots();
        // сначала дешёвое место, потом жрецы и вожди: записка не должна пропасть
        for (let zone = 2; zone >= 0; zone--) {
            for (let i = 0; i < SPOTS.length; i++) {
                if (SPOTS[i].zone === zone && !used.has(i)) return i;
            }
        }
        return -1;
    }

    function makeCandle(note, spot) {
        const c = A.buildCandle(note);
        let x, z, y, rot;
        if (spot >= 0 && SPOTS[spot]) {
            const s = SPOTS[spot];
            x = s.x;
            z = s.z;
            y = s.y + ALTAR_LIFT;
            rot = s.rot;
        } else {
            const a = (A.hash(String(note.id)) / 4294967296) * Math.PI * 2;
            const r = 4.75;
            x = Math.cos(a) * r;
            z = Math.sin(a) * r;
            y = topY(x, z) + 0.008 + ALTAR_LIFT;
            rot = a;
        }
        c.group.position.set(x, y, z);
        c.group.rotation.y = rot;
        c.note = note;
        c.spot = spot >= 0 ? spot : -1;
        c.fade = 1;
        c.light = null;
        c.body.userData.id = note.id;

        // невидимый цилиндр для пальца: по самому воску попасть слишком трудно
        const proxy = new THREE.Mesh(
            new THREE.CylinderGeometry(0.3, 0.32, 2.1, 8),
            new THREE.MeshBasicMaterial({visible: false})
        );
        proxy.position.y = 0.95;
        proxy.userData.id = note.id;
        c.group.add(proxy);
        c.pickBody = proxy;

        c.blessed = note.blessed === true;
        A.setFlowers(c, note.likes || 0);
        scene.add(c.group);
        return c;
    }

    function removeCandle(id) {
        const c = candles.get(id);
        if (!c) return;
        scene.remove(c.group);
        candles.delete(id);
        if (activeId === id) hideTip();
        renderer.shadowMap.needsUpdate = true;
        try {
            c.geo.dispose();
            c.mat.dispose();
            c.puddle.geometry.dispose();
            c.puddle.material.dispose();
            c.outer.material.dispose();
            c.inner.material.dispose();
            c.drips.forEach(d => d.material.dispose());
            c.mark.geometry.dispose();
            c.mark.material.dispose();
            if (c.flowers) c.flowers.geometry.dispose();
        } catch (_) {
        }
    }

    function assignLights() {
        let n = 0;
        const free = [];
        candles.forEach(c => {
            if (c.light) n++;
            else free.push(c);
        });
        if (!free.length || n >= MAX_LIGHT) return;

        // свет ставим не первым попавшимся свечам, а по кругу алтаря:
        // иначе три источника сбиваются в один угол
        const litSpots = [];
        candles.forEach(c => {
            if (c.light && c.note.spot != null) litSpots.push(c.note.spot);
        });
        while (n < MAX_LIGHT && free.length) {
            let best = 0, bestD = -1;
            for (let i = 0; i < free.length; i++) {
                const s = free[i].note.spot;
                let d = 20;
                if (s != null) {
                    for (let k = 0; k < litSpots.length; k++) {
                        let dd = Math.abs(s - litSpots[k]);
                        dd = Math.min(dd, 20 - dd);
                        if (dd < d) d = dd;
                    }
                }
                if (d > bestD) { bestD = d; best = i; }
            }
            const c = free.splice(best, 1)[0];
            const l = new THREE.PointLight(c.blessed ? 0xb4d0ff : 0xffb060, 0.8, c.blessed ? 6.2 : 6);
            c.lightBlue = c.blessed === true;
            l.position.y = 1;
            // тени от свечей не стоят своей цены: убираем лишние сэмплы
            // карт теней из шейдера, луна тени отбрасывает и так
            l.castShadow = false;
            c.group.add(l);
            c.light = l;
            if (c.note.spot != null) litSpots.push(c.note.spot);
            n++;
        }
    }

    function updateCandles(t, dt) {
        const dead = [];
        let lit = 0;
        candles.forEach((c, id) => {
            const p = progress(c.note);
            if (p <= 0) {
                c.fade -= dt * 0.75;
                c.group.scale.setScalar(Math.max(0, c.fade));
                if (c.fade <= 0) dead.push(id);
                return;
            }
            lit++;
            A.candleUpdate(c, p, t);
            const fl = 0.9 + Math.sin(t * 8.6 + c.phase) * 0.07 + Math.sin(t * 15.3 + c.phase * 1.7) * 0.04;
            if (c.light) {
                const top = c.H * p;
                c.light.position.y = top + 0.15;
                if (c.lightBlue !== c.blessed) {
                    c.lightBlue = c.blessed === true;
                    c.light.color.setHex(c.blessed ? 0xb4d0ff : 0xffb060);
                    c.light.distance = c.blessed ? 6.2 : 6;
                }
                // благословённая свечка светит чуть сильнее и синевато,
                // но не заливает соседние
                c.light.intensity = (0.42 + 0.74 * p) * fl * (c.blessed ? 1.5 : 1);
            }
        });
        litCandles = lit;
        dead.forEach(removeCandle);
    }

    // ---------- данные ----------
    let loadFailShown = false;
    async function fetchNotes() {
        // берём только те записи, что ещё могут гореть (свечка живёт не дольше
        // MAX_DAYS с учётом растяжки лайками), чтобы старый архив не тянуть
        // и не упереться в лимит размера ответа Firebase (413)
        const cutoff = Date.now() - MAX_DAYS * DAY * (1 + LIKE_CAP * LIKE_STEP);
        let r = await fetch(DB + '/notes.json?orderBy=%22createdAt%22&startAt=' + cutoff, {cache: 'no-store'});
        // пока в правилах Firebase нет .indexOn для createdAt, запрос по дате
        // отвечает 400 — тогда грузим ветку целиком, как раньше
        if (r.status === 400) r = await fetch(DB + '/notes.json', {cache: 'no-store'});
        if (r.ok) return (await r.json()) || {};
        // ветка целиком не читается (например, после чистки база отвечает 400
        // на общий запрос) — берём только список ключей и тянем записки по одной
        const s = await fetch(DB + '/notes.json?shallow=true', {cache: 'no-store'});
        if (!s.ok) throw new Error('http ' + r.status);
        const keys = Object.keys((await s.json()) || {});
        if (keys.length > 300) throw new Error('too many notes: ' + keys.length);
        const out = {};
        for (let i = 0; i < keys.length; i += 8) {
            const part = await Promise.all(keys.slice(i, i + 8).map(async k => {
                const nr = await fetch(DB + '/notes/' + encodeURIComponent(k) + '.json', {cache: 'no-store'});
                return nr.ok ? [k, await nr.json()] : null;
            }));
            part.forEach(x => { if (x && x[1]) out[x[0]] = x[1]; });
        }
        return out;
    }

    async function load() {
        try {
            const data = await fetchNotes();
            loadFailShown = false;
            const now = Date.now();
            // просроченные записи не трогаем: они остаются в Firebase как архив
            const notes = Object.keys(data).map(id => {
                const n = data[id] || {};
                const raw = Number(n.days);
                const days = isFinite(raw) && raw >= MIN_DAYS && raw <= MAX_DAYS ? Math.round(raw) : BASE_DAYS;
                return {
                    id,
                    altar: altarOf(n),
                    name: (typeof n.name === 'string' && n.name.trim()) ? n.name.trim().slice(0, 20) : S.form.anonymous,
                    text: typeof n.text === 'string' ? n.text : '',
                    createdAt: Number(n.createdAt),
                    likes: likeTotal(n.likes),
                    liked: !!(authUser && n.likes && typeof n.likes === 'object' && n.likes[authUser.uid]),
                    blessed: n.blessed === true,
                    spot: Number.isInteger(n.spot) ? n.spot : -1,
                    days
                };
            }).filter(n => n.altar === currentAltar && n.text && isFinite(n.createdAt) && now - n.createdAt < lifeOf(n.days, n.likes))
                .filter(n => !unclean(n.name, n.text))
                .sort((a, b) => a.createdAt - b.createdAt);

            const alive = new Set(notes.map(n => n.id));
            Array.from(candles.keys()).forEach(id => {
                if (!alive.has(id)) removeCandle(id);
            });

            const used = usedSpots();
            notes.forEach(n => {
                const c = candles.get(n.id);
                if (c) {
                    c.note = n;
                    c.blessed = n.blessed === true;
                    if (c.likes !== n.likes) A.setFlowers(c, n.likes);
                    return;
                }
                let spot = (n.spot >= 0 && n.spot < SPOTS.length && !used.has(n.spot)) ? n.spot : -1;
                if (spot >= 0) used.add(spot);
                // чужие/старые записки, поставленные в занятую выемку, уходят на свободный край
                if (spot < 0) spot = autoSpot(used);
                if (spot >= 0) used.add(spot);
                candles.set(n.id, makeCandle(n, spot));
            });
            assignLights();
            renderer.shadowMap.needsUpdate = true;
            updatePlace();
        } catch (err) {
            console.warn('не удалось загрузить свечки:', err);
            if (!loadFailShown) {
                loadFailShown = true;
                flash(S.form.flash.loadFail);
            }
        }
    }

    // ---------- хранилище ----------
    function adminUnlocked() {
        try {
            return localStorage.getItem(ADMIN_KEY) === ADMIN_HASH;
        } catch (_) {
            return false;
        }
    }

    function b64ToBytes(b64) {
        const bin = atob(b64);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    function bytesToB64(buf) {
        const a = new Uint8Array(buf);
        let s = '';
        for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
        return btoa(s);
    }

    function openAdminLock() {
        adminPanel.hidden = true;
        adminLock.hidden = false;
        adminErr.textContent = '';
        adminPass.value = '';
        setTimeout(() => adminPass.focus(), 30);
    }

    function closeAdminLock() {
        adminLock.hidden = true;
        adminPass.value = '';
        adminErr.textContent = '';
    }

    function closeAdminPanel() {
        adminPanel.hidden = true;
        resetArmed();
    }

    function requestAdmin() {
        if (adminUnlocked()) openAdminPanel(); else openAdminLock();
    }

    async function adminTryUnlock(e) {
        e.preventDefault();
        const pass = adminPass.value.trim();
        if (!pass) {
            adminErr.textContent = S.admin.errors.needPass;
            return;
        }
        if (!(window.crypto && crypto.subtle)) {
            adminErr.textContent = S.admin.errors.noCrypto;
            return;
        }
        adminOpen.disabled = true;
        adminErr.textContent = S.admin.errors.checking;
        try {
            const key = await crypto.subtle.importKey(
                'raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']
            );
            const bits = await crypto.subtle.deriveBits({
                name: 'PBKDF2', salt: b64ToBytes(ADMIN_SALT),
                iterations: ADMIN_ITER, hash: 'SHA-256'
            }, key, 256);
            if (bytesToB64(bits) === ADMIN_HASH) {
                try {
                    localStorage.setItem(ADMIN_KEY, ADMIN_HASH);
                } catch (_) {
                }
                adminPass.value = '';
                openAdminPanel();
            } else {
                adminErr.textContent = S.admin.errors.wrong;
                adminPass.select();
            }
        } catch (_) {
            adminErr.textContent = S.admin.errors.fail;
        } finally {
            adminOpen.disabled = false;
        }
    }

    function adminLogout() {
        try {
            localStorage.removeItem(ADMIN_KEY);
        } catch (_) {
        }
        closeAdminPanel();
        flash(S.admin.flash.closed);
    }

    function admDate(ms) {
        if (!isFinite(ms)) return S.admin.unknownDate;
        return new Date(ms).toLocaleString('ru-RU', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    }

    function admLeft(ms) {
        if (ms >= DAY) return Math.floor(ms / DAY) + ' ' + S.words.shortDays;
        if (ms >= 3600000) return Math.floor(ms / 3600000) + ' ' + S.words.shortHours;
        if (ms >= 60000) return Math.floor(ms / 60000) + ' ' + S.words.shortMinutes;
        return S.admin.lessMinute;
    }

    let adminBusy = false;
    let armed = null;
    let armedTimer = 0;

    function resetArmed() {
        clearTimeout(armedTimer);
        if (armed && armed.btn) {
            armed.btn.classList.remove('arm');
            armed.btn.textContent = armed.label || S.admin.delete;
            armed.btn.disabled = false;
        }
        armed = null;
    }

    // одно подтверждение на всё хранилище: записки, отзывы, алтари
    function armDelete(id, btn, run, label) {
        if (armed && armed.id === id && armed.run === run) {
            const fire = run;
            resetArmed();
            fire(id, btn);
            return;
        }
        resetArmed();
        armed = {id, btn, run, label: label || S.admin.delete};
        btn.classList.add('arm');
        btn.textContent = S.admin.confirm;
        armedTimer = setTimeout(resetArmed, 3000);
    }

    async function deleteAdminNote(id, btn) {
        btn.disabled = true;
        btn.textContent = S.admin.deleting;
        try {
            const user = await ensureAuth();
            if (!user) {
                btn.disabled = false;
                btn.textContent = S.admin.delete;
                return;
            }
            const r = await fetch(await withAuth(DB + '/notes/' + encodeURIComponent(id) + '.json'), {method: 'DELETE'});
            if (r.status === 401 || r.status === 403) {
                btn.disabled = false;
                btn.textContent = S.admin.delete;
                flash(S.auth.notAdmin);
                return;
            }
            if (!r.ok) throw new Error('http');
            removeCandle(id);
            // убираем строку из уже загруженного списка: без перезапроса и без прыжка наверх
            if (admCache) {
                admCache.rows = admCache.rows.filter(n => n.id !== id);
                paintStats();
                paintAdmin();
            }
            flash(S.admin.flash.deleted);
        } catch (_) {
            btn.disabled = false;
            btn.textContent = S.admin.delete;
            flash(S.admin.flash.deleteFail);
        }
    }

    // ---------- хранилище: менеджер по алтарям ----------

    const admFilters = $('admFilters');
    const admSearch = $('admSearch');
    const admRefresh = $('admRefresh');

    let admFilter = 'all';
    let admQuery = '';
    let admCache = null;

    function admAltarLabel(id, names) {
        const meta = names && names[id];
        const name = meta && typeof meta.name === 'string' ? meta.name.trim().slice(0, 24) : '';
        if (name) return name;
        return id === DEFAULT_ALTAR ? S.altars.defaultName : id;
    }

    function admPlace(row) {
        if (!row.active) return S.admin.freedSpot;
        if (row.spot >= 0 && SPOTS[row.spot]) {
            return S.format(S.admin.spot, {zone: ZONES[SPOTS[row.spot].zone].name, n: row.spot + 1});
        }
        return S.admin.freeSpot;
    }

    function admProfile(uid) {
        const p = admCache && admCache.profiles && admCache.profiles[uid];
        return p && (p.name || p.email) ? p : null;
    }

    // подпись аккаунта: имя из Google, если оно уже сохранено, иначе uid
    function admAccountLabel(uid) {
        const p = admProfile(uid);
        const shown = p ? (p.name || p.email) : '';
        return shown
            ? S.format(S.admin.accountNamed, {name: shown, id: uid})
            : S.format(S.admin.account, {id: uid});
    }

    function admRowEl(row) {
        const wrap = document.createElement('div');
        wrap.className = 'admRow' + (row.active ? '' : ' arch');

        const body = document.createElement('div');
        body.className = 'admBody';

        const head = document.createElement('div');
        head.className = 'admHead';
        const nm = document.createElement('b');
        nm.className = 'admName';
        nm.textContent = row.hidden ? S.admin.hiddenName : row.name;
        const st = document.createElement('span');
        st.className = 'admState';
        st.textContent = row.active
            ? S.format(S.admin.active, {left: admLeft(row.remain)})
            : S.admin.archived;
        head.append(nm, st);

        const tx = document.createElement('div');
        tx.className = 'admText';
        tx.textContent = row.hidden ? S.admin.hiddenText : (row.text || '—');

        const mt = document.createElement('div');
        mt.className = 'admMeta';
        mt.textContent = S.format(S.admin.meta, {
            place: admPlace(row), date: admDate(row.createdAt), days: row.days
        }) + (row.device ? ' · ' + S.format(S.admin.device, {id: row.device.slice(0, 8)}) : '')
          + (row.uid ? ' · ' + admAccountLabel(row.uid) : '');

        body.append(head, tx, mt);

        const bless = document.createElement('button');
        bless.type = 'button';
        bless.className = 'admBless' + (row.blessed ? ' on' : '');
        bless.textContent = row.blessed ? S.admin.unbless : S.admin.bless;
        bless.addEventListener('click', () => toggleBless(row, bless));

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'admDel';
        del.textContent = S.admin.delete;
        del.addEventListener('click', () => armDelete(row.id, del, deleteAdminNote));

        wrap.append(body, bless, del);
        return wrap;
    }

    async function toggleBless(row, btn) {
        btn.disabled = true;
        try {
            const user = await ensureAuth();
            if (!user) {
                btn.disabled = false;
                return;
            }
            const r = await fetch(await withAuth(DB + '/notes/' + encodeURIComponent(row.id) + '/blessed.json'), {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(row.blessed ? null : true)
            });
            if (r.status === 401 || r.status === 403) {
                btn.disabled = false;
                flash(S.auth.notAdmin);
                return;
            }
            if (!r.ok) throw new Error('http');
            row.blessed = !row.blessed;
            if (admCache) {
                const inCache = admCache.rows.find(x => x.id === row.id);
                if (inCache) inCache.blessed = row.blessed;
            }
            flash(row.blessed ? S.admin.blessedOn : S.admin.blessedOff);
            paintAdmin();
            load();
        } catch (_) {
            btn.disabled = false;
            flash(S.admin.blessFail);
        }
    }

    function admFeedbackRow(f) {
        const wrap = document.createElement('div');
        wrap.className = 'admRow';

        const body = document.createElement('div');
        body.className = 'admBody';

        const tx = document.createElement('div');
        tx.className = 'admText';
        tx.textContent = f.text;

        const mt = document.createElement('div');
        mt.className = 'admMeta';
        mt.textContent = admDate(f.createdAt)
            + (f.altar ? ' · ' + admAltarLabel(f.altar, admCache.altarNames) : '')
            + (f.device ? ' · ' + S.format(S.admin.device, {id: f.device.slice(0, 8)}) : '')
            + (f.uid ? ' · ' + admAccountLabel(f.uid) : '');

        body.append(tx, mt);

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'admDel';
        del.textContent = S.admin.delete;
        del.addEventListener('click', () => armDelete(f.id, del, deleteAdminFeedback));

        wrap.append(body, del);
        return wrap;
    }

    async function deleteAdminFeedback(id, btn) {
        btn.disabled = true;
        btn.textContent = S.admin.deleting;
        try {
            const user = await ensureAuth();
            if (!user) {
                btn.disabled = false;
                btn.textContent = S.admin.delete;
                return;
            }
            const r = await fetch(await withAuth(DB + '/feedback/' + encodeURIComponent(id) + '.json'), {method: 'DELETE'});
            if (r.status === 401 || r.status === 403) {
                btn.disabled = false;
                btn.textContent = S.admin.delete;
                flash(S.auth.notAdmin);
                return;
            }
            if (!r.ok) throw new Error('http');
            if (admCache) {
                admCache.feedback = admCache.feedback.filter(f => f.id !== id);
                paintAdmin();
            }
            flash(S.admin.feedbackDeleted);
        } catch (_) {
            btn.disabled = false;
            btn.textContent = S.admin.delete;
            flash(S.admin.flash.deleteFail);
        }
    }

    async function deleteAltar(id, btn) {
        if (!admCache || !admCache.altarNames[id] || id === DEFAULT_ALTAR) return;
        btn.disabled = true;
        btn.textContent = S.admin.deleting;
        try {
            const user = await ensureAuth();
            if (!user) {
                btn.disabled = false;
                btn.textContent = S.admin.altarDelete;
                return;
            }
            const r = await fetch(await withAuth(DB + '/altars/' + encodeURIComponent(id) + '.json'), {method: 'DELETE'});
            if (r.status === 401 || r.status === 403) {
                btn.disabled = false;
                btn.textContent = S.admin.altarDelete;
                flash(S.auth.notAdmin);
                return;
            }
            if (!r.ok) throw new Error('http');
            delete admCache.altarNames[id];
            paintAdmin();
            flash(S.admin.altarDeleted);
            if (!altarsModal.hidden) renderAltars();
            // стоим на удалённом алтаре — уводим на первый, он есть всегда
            if (id === currentAltar) {
                setTimeout(() => {
                    location.href = altarLink(DEFAULT_ALTAR);
                }, 700);
            }
        } catch (_) {
            btn.disabled = false;
            btn.textContent = S.admin.altarDelete;
            flash(S.admin.altarDeleteFail);
        }
    }

    function paintStats() {
        if (!admCache) return;
        const rows = admCache.rows;
        const active = rows.filter(r => r.active).length;
        const hidden = rows.filter(r => r.hidden).length;
        admStats.textContent = S.format(S.admin.stats, {
            total: rows.length, active: active, archive: rows.length - active
        }) + (hidden ? S.format(S.admin.statsHidden, {hidden: hidden}) : '');
    }

    // рисует уже загруженные записи: фильтр и поиск не дёргают базу,
    // а удаление не сбрасывает прокрутку наверх
    function paintAdmin() {
        if (!admCache) return;
        const rows = admCache.rows, altarNames = admCache.altarNames;
        const top = admList.scrollTop;
        const q = admQuery.trim().toLowerCase().replace(/ё/g, 'е');
        const shown = rows.filter(row => {
            if (admFilter === 'active' && !row.active) return false;
            if (admFilter === 'archive' && row.active) return false;
            if (!q) return true;
            return (row.name + ' ' + row.text + ' ' + (row.uid ? admAccountLabel(row.uid) : '')).toLowerCase().replace(/ё/g, 'е').indexOf(q) >= 0;
        });

        admList.innerHTML = '';
        if (!shown.length) {
            const d = document.createElement('div');
            d.id = 'admEmpty';
            d.textContent = rows.length ? S.admin.noMatch : S.admin.empty;
            admList.append(d);
        }

        const groups = new Map();
        shown.forEach(row => {
            if (!groups.has(row.altar)) groups.set(row.altar, []);
            groups.get(row.altar).push(row);
        });
        // пустой алтарь записок не имеет, но должен быть в списке:
        // иначе его не видно и не удалить
        if (admFilter === 'all' && !q) {
            Object.keys(altarNames).forEach(id => {
                if (!groups.has(id)) groups.set(id, []);
            });
        }

        // сверху алтари с горящими свечками, потом по количеству записей
        const order = Array.from(groups.keys()).sort((x, y) => {
            const gx = groups.get(x), gy = groups.get(y);
            const ax = gx.filter(r => r.active).length;
            const ay = gy.filter(r => r.active).length;
            if (ax !== ay) return ay - ax;
            if (gx.length !== gy.length) return gy.length - gx.length;
            return admAltarLabel(x, altarNames).localeCompare(admAltarLabel(y, altarNames), 'ru');
        });

        order.forEach(id => {
            const items = groups.get(id).slice().sort((a, b) =>
                (Number(b.active) - Number(a.active))
                || (a.active ? a.spot - b.spot : 0)
                || ((b.createdAt || 0) - (a.createdAt || 0))
            );
            const active = items.filter(r => r.active).length;
            const taken = items.filter(r => r.active && r.spot >= 0).length;

            const group = document.createElement('section');
            group.className = 'admGroup';

            const head = document.createElement('header');
            head.className = 'admGroupHead';
            const gname = document.createElement('b');
            gname.className = 'admGroupName';
            gname.textContent = admAltarLabel(id, altarNames);
            const gmeta = document.createElement('span');
            gmeta.className = 'admGroupMeta';
            gmeta.textContent = S.format(S.admin.group, {
                active: active, total: items.length, taken: taken, spots: SPOTS.length
            });
            const ameta = altarNames[id];
            if (id !== DEFAULT_ALTAR && ameta && typeof ameta === 'object' && typeof ameta.uid === 'string' && ameta.uid) {
                gmeta.textContent += ' · ' + admAccountLabel(ameta.uid);
            }

            const right = document.createElement('span');
            right.className = 'admGroupRight';
            right.append(gmeta);
            // удалить можно только настоящий алтарь из списка (не первый и не осиротевшие записки)
            if (altarNames[id] && id !== DEFAULT_ALTAR) {
                const adel = document.createElement('button');
                adel.type = 'button';
                adel.className = 'admAltarDel';
                adel.textContent = S.admin.altarDelete;
                adel.addEventListener('click', () => armDelete(id, adel, deleteAltar, S.admin.altarDelete));
                right.append(adel);
            }
            head.append(gname, right);

            const body = document.createElement('div');
            body.className = 'admGroupBody';
            items.forEach(row => body.append(admRowEl(row)));

            group.append(head, body);
            admList.append(group);
        });

        // отзывы идут отдельной лентой внизу: фильтр и поиск относятся к запискам
        if (admFilter === 'all' && !q) {
            const sec = document.createElement('section');
            sec.className = 'admGroup';
            const fh = document.createElement('header');
            fh.className = 'admGroupHead';
            const fn = document.createElement('b');
            fn.className = 'admGroupName';
            fn.textContent = S.admin.feedbackTitle;
            const fm = document.createElement('span');
            fm.className = 'admGroupMeta';
            fm.textContent = admCache.feedback.length
                ? String(admCache.feedback.length)
                : S.admin.feedbackEmpty;
            fh.append(fn, fm);
            const fb = document.createElement('div');
            fb.className = 'admGroupBody';
            admCache.feedback.forEach(f => fb.append(admFeedbackRow(f)));
            sec.append(fh, fb);
            admList.append(sec);

            const accounts = buildViolators('uid');
            if (accounts) admList.append(accounts);
            const violators = buildViolators('device');
            if (violators) admList.append(violators);
        }

        admList.scrollTop = Math.min(top, admList.scrollHeight);
    }

    // сводка по отправителям: аккаунтам (uid) или устройствам —
    // кто сколько записок, отзывов и алтарей оставил
    function buildViolators(kind) {
        if (!admCache) return null;
        const isUid = kind === 'uid';
        const map = new Map();
        const clean = v => {
            if (typeof v !== 'string') return '';
            const t = v.trim();
            if (!t || t.length > 128) return '';
            return isUid ? t : (/^[a-z0-9]{16}$/.test(t) ? t : '');
        };
        const add = (who, itemKind, t) => {
            const key = clean(who);
            if (!key) return;
            let v = map.get(key);
            if (!v) {
                v = {who: key, notes: 0, feedback: 0, altars: 0, last: 0};
                map.set(key, v);
            }
            v[itemKind]++;
            const ts = Number(t);
            if (isFinite(ts) && ts > v.last) v.last = ts;
        };
        const pick = o => isUid ? o.uid : o.device;
        admCache.rows.forEach(r => add(pick(r), 'notes', r.createdAt));
        admCache.feedback.forEach(f => add(pick(f), 'feedback', f.createdAt));
        Object.keys(admCache.altarNames).forEach(id => {
            const a = admCache.altarNames[id];
            if (a && typeof a === 'object') add(pick(a), 'altars', a.createdAt);
        });
        if (!map.size) return null;

        const list = Array.from(map.values()).sort((a, b) =>
            (b.notes + b.feedback + b.altars) - (a.notes + a.feedback + a.altars) || b.last - a.last);
        const delLabel = isUid ? S.admin.accountDelete : S.admin.deviceDelete;

        const sec = document.createElement('section');
        sec.className = 'admGroup';
        const hd = document.createElement('header');
        hd.className = 'admGroupHead';
        const hn = document.createElement('b');
        hn.className = 'admGroupName';
        hn.textContent = isUid ? S.admin.accountsTitle : S.admin.violatorsTitle;
        const hm = document.createElement('span');
        hm.className = 'admGroupMeta';
        hm.textContent = S.format(isUid ? S.admin.accountsMeta : S.admin.violatorsMeta, {n: list.length});
        if (isUid && !admCache.profilesAuthed) hm.textContent += ' · ' + S.admin.accountsAuthHint;
        hd.append(hn, hm);
        const body = document.createElement('div');
        body.className = 'admGroupBody';

        list.forEach(v => {
            const row = document.createElement('div');
            row.className = 'admRow' + (v.notes + v.feedback + v.altars >= 5 ? ' alert' : '');
            const info = document.createElement('div');
            info.className = 'admBody';
            const nm = document.createElement('b');
            nm.className = 'admName';
            const prof = isUid ? admProfile(v.who) : null;
            nm.textContent = prof ? (prof.name || prof.email) : v.who;
            const mt = document.createElement('div');
            mt.className = 'admMeta';
            const whoMeta = isUid
                ? (prof ? ((prof.name && prof.email ? prof.email + ' · ' : '') + S.format(S.admin.account, {id: v.who}) + ' · ') : '')
                : '';
            mt.textContent = whoMeta + S.format(S.admin.violatorsRow, {
                notes: v.notes, feedback: v.feedback, altars: v.altars,
                date: v.last ? admDate(v.last) : S.admin.unknownDate
            });
            info.append(nm, mt);
            const del = document.createElement('button');
            del.type = 'button';
            del.className = 'admDel';
            del.textContent = delLabel;
            del.addEventListener('click', () => armDelete((isUid ? 'uid:' : 'dev:') + v.who, del, deleteSubjectRecords, delLabel));
            row.append(info, del);
            body.append(row);
        });
        sec.append(hd, body);
        return sec;
    }

    // одним нажатием снести всё, что написал выбранный аккаунт или device (записки, отзывы, алтари)
    async function deleteSubjectRecords(key, btn) {
        if (!admCache) return;
        const isUid = String(key).startsWith('uid:');
        const who = String(key).replace(/^uid:/, '').replace(/^dev:/, '');
        const delLabel = isUid ? S.admin.accountDelete : S.admin.deviceDelete;
        const same = (obj, id) => isUid ? (obj.uid === who || id === who) : obj.device === who;
        btn.disabled = true;
        btn.textContent = S.admin.deleting;
        const jobs = [];
        admCache.rows.forEach(r => { if (same(r, r.id)) jobs.push({kind: 'note', id: r.id}); });
        admCache.feedback.forEach(f => { if (same(f, f.id)) jobs.push({kind: 'fb', id: f.id}); });
        Object.keys(admCache.altarNames).forEach(id => {
            const a = admCache.altarNames[id];
            if (id !== DEFAULT_ALTAR && a && typeof a === 'object' && same(a, id)) {
                jobs.push({kind: 'altar', id});
            }
        });
        const base = {note: '/notes/', fb: '/feedback/', altar: '/altars/'};
        try {
            const user = await ensureAuth();
            if (!user) {
                btn.disabled = false;
                btn.textContent = delLabel;
                return;
            }
            const token = await user.getIdToken();
            const authQuery = token ? '?auth=' + encodeURIComponent(token) : '';
            for (let i = 0; i < jobs.length; i += 6) {
                const part = await Promise.all(jobs.slice(i, i + 6).map(async j => {
                    try {
                        const r = await fetch(DB + base[j.kind] + encodeURIComponent(j.id) + '.json' + authQuery, {method: 'DELETE'});
                        return r.ok ? j : null;
                    } catch (_) {
                        return null;
                    }
                }));
                part.forEach(j => {
                    if (!j) return;
                    if (j.kind === 'note') {
                        removeCandle(j.id);
                        admCache.rows = admCache.rows.filter(n => n.id !== j.id);
                    } else if (j.kind === 'fb') {
                        admCache.feedback = admCache.feedback.filter(f => f.id !== j.id);
                    } else {
                        delete admCache.altarNames[j.id];
                        if (j.id === currentAltar) {
                            setTimeout(() => {
                                location.href = altarLink(DEFAULT_ALTAR);
                            }, 700);
                        }
                    }
                });
            }
            paintStats();
            paintAdmin();
            if (!altarsModal.hidden) renderAltars();
            flash(isUid ? S.admin.accountDeleted : S.admin.deviceDeleted);
        } catch (_) {
            flash(S.admin.flash.deleteFail);
        } finally {
            btn.disabled = false;
            btn.textContent = delLabel;
        }
    }

    async function renderAdmin() {
        if (adminBusy) return;
        adminBusy = true;
        resetArmed();
        const first = !admCache;
        admRefresh.disabled = true;
        admRefresh.textContent = S.admin.refreshing;
        if (first) admList.innerHTML = '<div id="admEmpty">' + S.admin.loading + '</div>';
        try {
            const r = await fetch(DB + '/notes.json', {cache: 'no-store'});
            if (!r.ok) throw new Error('http');
            const data = (await r.json()) || {};
            let altarNames = {};
            try {
                const ar = await fetch(DB + '/altars.json', {cache: 'no-store'});
                if (ar.ok) altarNames = (await ar.json()) || {};
            } catch (_) {
                altarNames = {};
            }
            let profiles = {};
            let profilesAuthed = false;
            try {
                if (authUser) {
                    const pr = await fetch(await withAuth(DB + '/profiles.json'), {cache: 'no-store'});
                    if (pr.ok) {
                        const pdata = (await pr.json()) || {};
                        Object.keys(pdata).forEach(uid => {
                            const p = pdata[uid] || {};
                            profiles[uid] = {
                                name: typeof p.name === 'string' ? p.name.slice(0, 80) : '',
                                email: typeof p.email === 'string' ? p.email.slice(0, 120) : ''
                            };
                        });
                        profilesAuthed = true;
                    }
                }
            } catch (_) {
                profiles = {};
            }
            let feedback = [];
            try {
                const fr = await fetch(DB + '/feedback.json', {cache: 'no-store'});
                const data2 = fr.ok ? ((await fr.json()) || {}) : {};
                feedback = Object.keys(data2).map(id => {
                    const f = data2[id] || {};
                    return {
                        id,
                        text: typeof f.text === 'string' ? f.text : '',
                        createdAt: Number(f.createdAt),
                        altar: typeof f.altar === 'string' ? f.altar : '',
                        device: typeof f.device === 'string' ? f.device : '',
                        uid: typeof f.uid === 'string' ? f.uid : ''
                    };
                }).filter(f => f.text)
                    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
            } catch (_) {
                feedback = [];
            }
            const now = Date.now();
            const rows = Object.keys(data).map(id => {
                const n = data[id] || {};
                const raw = Number(n.days);
                const days = isFinite(raw) && raw >= MIN_DAYS && raw <= MAX_DAYS ? Math.round(raw) : BASE_DAYS;
                const createdAt = Number(n.createdAt);
                const valid = isFinite(createdAt);
                const name = (typeof n.name === 'string' && n.name.trim()) ? n.name.trim().slice(0, 20) : S.form.anonymous;
                const text = typeof n.text === 'string' ? n.text : '';
                return {
                    id, name, text, days, createdAt,
                    device: typeof n.device === 'string' ? n.device : '',
                    uid: typeof n.uid === 'string' ? n.uid : '',
                    blessed: n.blessed === true,
                    altar: altarOf(n),
                    spot: Number.isInteger(n.spot) ? n.spot : -1,
                    active: valid && now - createdAt < lifeOf(days, likeTotal(n.likes)),
                    remain: valid ? createdAt + lifeOf(days, likeTotal(n.likes)) - now : 0,
                    hidden: unclean(name, text)
                };
            }).sort((a, b) => (Number(b.active) - Number(a.active)) || (b.createdAt - a.createdAt));

            admCache = {rows, altarNames, feedback, profiles, profilesAuthed};
            paintStats();
            paintAdmin();
        } catch (_) {
            if (first) {
                admCache = null;
                admList.innerHTML = '<div id="admEmpty">' + S.admin.loadFail + '</div>';
            } else {
                flash(S.admin.loadFail);
            }
        } finally {
            adminBusy = false;
            admRefresh.disabled = false;
            admRefresh.textContent = S.admin.refresh;
        }
    }

    admFilters.addEventListener('click', e => {
        const btn = e.target.closest('button[data-filter]');
        if (!btn) return;
        admFilter = btn.getAttribute('data-filter');
        admFilters.querySelectorAll('button').forEach(b => {
            const on = b === btn;
            b.classList.toggle('on', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        admList.scrollTop = 0;
        paintAdmin();
    });

    admSearch.addEventListener('input', () => {
        admQuery = admSearch.value;
        admList.scrollTop = 0;
        paintAdmin();
    });

    admRefresh.addEventListener('click', () => renderAdmin());

    // клик по затемнению закрывает панель, как в остальных модалках
    adminPanel.addEventListener('pointerdown', e => {
        if (e.target === adminPanel) closeAdminPanel();
    });

    function openAdminPanel() {
        adminLock.hidden = true;
        adminPanel.hidden = false;
        renderAdmin();
    }

    // ---------- алтари ----------
    async function resolveAltar() {
        if (currentAltar === DEFAULT_ALTAR) {
            try {
                const r = await fetch(DB + '/altars/' + DEFAULT_ALTAR + '.json', {cache: 'no-store'});
                if (r.ok) {
                    const meta = await r.json();
                    if (meta && typeof meta.name === 'string' && meta.name.trim()) {
                        currentAltarName = meta.name.trim().slice(0, 24);
                    }
                }
            } catch (_) {
            }
            return;
        }
        try {
            const r = await fetch(DB + '/altars/' + encodeURIComponent(currentAltar) + '.json', {cache: 'no-store'});
            const meta = r.ok ? await r.json() : null;
            if (!meta || typeof meta.name !== 'string' || !meta.name.trim()) {
                const u = new URL(location.href);
                u.search = '';
                history.replaceState(null, '', u.pathname + u.hash);
                currentAltar = DEFAULT_ALTAR;
                currentAltarName = S.altars.defaultName;
                flash(S.altars.notFound);
                return;
            }
            currentAltarName = meta.name.trim().slice(0, 24);
        } catch (_) {
            // без сети не выкидываем из выбранного алтаря
            currentAltarName = S.altars.defaultName;
        }
    }

    function altarNameOf(id, altars) {
        if (id === DEFAULT_ALTAR) {
            const m = altars && altars[DEFAULT_ALTAR];
            return (m && typeof m.name === 'string' && m.name.trim())
                ? m.name.trim().slice(0, 24)
                : S.altars.defaultName;
        }
        const m = altars && altars[id];
        return (m && typeof m.name === 'string' && m.name.trim()) ? m.name.trim().slice(0, 24) : id;
    }

    let altarsBusy = false;

    async function renderAltars() {
        if (altarsBusy) return;
        altarsBusy = true;
        altarsList.innerHTML = '<div id="admEmpty">' + S.admin.loading + '</div>';
        try {
            const [ar, nr] = await Promise.all([
                fetch(DB + '/altars.json', {cache: 'no-store'}),
                fetch(DB + '/notes.json', {cache: 'no-store'})
            ]);
            const altars = ar.ok ? ((await ar.json()) || {}) : {};
            const notes = nr.ok ? ((await nr.json()) || {}) : {};
            const counts = {};
            const now = Date.now();
            Object.keys(notes).forEach(id => {
                const n = notes[id];
                if (!n) return;
                const created = Number(n.createdAt);
                const raw = Number(n.days);
                const days = isFinite(raw) && raw >= MIN_DAYS && raw <= MAX_DAYS ? Math.round(raw) : BASE_DAYS;
                const text = typeof n.text === 'string' ? n.text : '';
                const nm = typeof n.name === 'string' ? n.name : '';
                if (!text || !isFinite(created) || now - created >= days * DAY || unclean(nm, text)) return;
                const a = altarOf(n);
                counts[a] = (counts[a] || 0) + 1;
            });

            const list = [{id: DEFAULT_ALTAR, createdAt: 0}];
            Object.keys(altars).forEach(id => {
                if (id === DEFAULT_ALTAR) return;
                if (!ALTAR_RE.test(id)) return;
                const m = altars[id];
                if (!m || typeof m.name !== 'string' || !m.name.trim()) return;
                list.push({id, createdAt: Number(m.createdAt) || 0});
            });
            list.sort((a, b) => {
                if (a.id === DEFAULT_ALTAR) return -1;
                if (b.id === DEFAULT_ALTAR) return 1;
                return b.createdAt - a.createdAt;
            });

            altarsList.innerHTML = '';
            list.forEach(item => {
                const row = document.createElement('div');
                row.className = 'altarRow' + (item.id === currentAltar ? ' current' : '');
                row.tabIndex = 0;
                row.setAttribute('role', 'button');
                row.addEventListener('click', () => gotoAltar(item.id));
                row.addEventListener('keydown', e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        gotoAltar(item.id);
                    }
                });

                const nm = document.createElement('div');
                nm.className = 'aName';
                nm.textContent = altarNameOf(item.id, altars);

                const mt = document.createElement('span');
                mt.className = 'aMeta';
                const count = counts[item.id] || 0;
                mt.textContent = count ? S.format(S.altars.burning, {n: count}) : S.altars.empty;
                if (item.id === currentAltar) {
                    const now = document.createElement('span');
                    now.className = 'aNow';
                    now.textContent = ' · ' + S.altars.current;
                    mt.append(now);
                }

                const share = document.createElement('button');
                share.type = 'button';
                share.className = 'altarShareRow';
                share.textContent = '↗';
                share.title = S.altars.share;
                share.setAttribute('aria-label', S.altars.share);
                share.addEventListener('click', e => {
                    e.stopPropagation();
                    copyAltarLink(item.id);
                });

                row.append(nm, mt, share);
                altarsList.append(row);
            });
        } catch (_) {
            altarsList.innerHTML = '<div id="admEmpty">' + S.admin.loadFail + '</div>';
        } finally {
            altarsBusy = false;
        }
    }

    async function copyAltarLink(id) {
        const url = altarLink(id);
        let copied = false;
        try {
            await navigator.clipboard.writeText(url);
            copied = true;
        } catch (_) {
            copied = false;
        }
        if (!copied) {
            // запасной путь для браузеров без clipboard api
            try {
                const ta = document.createElement('textarea');
                ta.value = url;
                ta.setAttribute('readonly', '');
                ta.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0';
                document.body.appendChild(ta);
                ta.select();
                copied = document.execCommand('copy');
                ta.remove();
            } catch (_) {
                copied = false;
            }
        }
        flash(copied ? S.altars.copied : S.altars.copyFail);
        if (!copied) {
            try {
                window.prompt(S.altars.copyTitle, url);
            } catch (_) {
            }
        }
        if (A.audio) A.audio.tick(0.04);
    }

    function gotoAltar(id) {
        if (id === currentAltar) {
            closeAltars();
            return;
        }
        if (A.audio) A.audio.tick(0.05);
        location.href = altarLink(id);
    }

    function openAltars() {
        altarsModal.hidden = false;
        altarOpenedAt = Date.now();
        altarNewName.value = '';
        const hp = $('hpAltar');
        if (hp) hp.value = '';
        renderAltars();
        if (A.audio) A.audio.tick(0.04);
    }

    function closeAltars() {
        altarsModal.hidden = true;
    }

    function randomAltarId() {
        const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
        const buf = new Uint32Array(10);
        crypto.getRandomValues(buf);
        let id = '';
        for (let i = 0; i < buf.length; i++) id += abc[buf[i] % abc.length];
        return id;
    }

    altarCreate.addEventListener('submit', async e => {
        e.preventDefault();
        if (altarNewBtn.disabled) return;
        const guardErr = guardCheck('altar', altarCreate, altarOpenedAt);
        if (guardErr) {
            flash(guardErr);
            return;
        }
        const name = altarNewName.value.trim().replace(/\s+/g, ' ').slice(0, 24);
        if (name.length < 2) {
            flash(S.altars.nameShort);
            altarNewName.focus();
            return;
        }
        if (unclean(name)) {
            flash(S.altars.nameBad);
            return;
        }
        const user = await ensureAuth();
        if (!user) return;
        try {
            const ex = await fetch(DB + '/altars/' + encodeURIComponent(user.uid) + '.json', {cache: 'no-store'});
            if (ex.ok && (await ex.json())) {
                flash(S.altars.already);
                return;
            }
        } catch (_) {
        }
        altarNewBtn.disabled = true;
        altarNewBtn.textContent = S.altars.creating;
        try {
            const id = user.uid;
            const r = await fetch(await withAuth(DB + '/altars/' + encodeURIComponent(id) + '.json'), {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({name, device: clientId(), uid: user.uid, createdAt: {'.sv': 'timestamp'}})
            });
            if (!r.ok) throw new Error('http');
            guardMark('altar');
            flash(S.altars.created);
            gotoAltar(id);
        } catch (_) {
            altarNewBtn.disabled = false;
            altarNewBtn.textContent = S.altars.create;
            flash(S.altars.createFail);
        }
    });

    // ---------- первый заход и отзывы ----------
    const WELCOME_KEY = 'altar.welcome';

    function openWelcome() {
        welcomeModal.hidden = false;
    }

    function closeWelcome() {
        welcomeModal.hidden = true;
        try {
            localStorage.setItem(WELCOME_KEY, '1');
        } catch (_) {
        }
    }

    // один раз на устройство: что здесь вообще можно делать
    function maybeWelcome() {
        let seen = false;
        try {
            seen = !!localStorage.getItem(WELCOME_KEY);
        } catch (_) {
            seen = false;
        }
        if (seen) return;
        if (!adminLock.hidden || !adminPanel.hidden || !altarsModal.hidden || !formModal.hidden) return;
        openWelcome();
    }

    function openFeedback() {
        feedbackModal.hidden = false;
        feedbackOpenedAt = Date.now();
        const hp = $('hpFeedback');
        if (hp) hp.value = '';
        if (A.audio) A.audio.tick(0.04);
    }

    function closeFeedback() {
        feedbackModal.hidden = true;
    }

    feedbackBtn.addEventListener('click', openFeedback);
    $('feedbackClose').addEventListener('click', closeFeedback);
    $('welcomeClose').addEventListener('click', closeWelcome);
    $('welcomeOk').addEventListener('click', closeWelcome);
    const helpBtn = $('helpBtn');
    if (helpBtn) helpBtn.addEventListener('click', openWelcome);
    welcomeModal.addEventListener('pointerdown', e => {
        if (e.target === welcomeModal) closeWelcome();
    });
    feedbackModal.addEventListener('pointerdown', e => {
        if (e.target === feedbackModal) closeFeedback();
    });

    feedbackCard.addEventListener('submit', async e => {
        e.preventDefault();
        if (feedbackSend.disabled) return;
        const guardErr = guardCheck('feedback', feedbackCard, feedbackOpenedAt);
        if (guardErr) {
            flash(guardErr);
            return;
        }
        const text = feedbackText.value.trim().replace(/\s+/g, ' ');
        if (text.length < 3) {
            flash(S.feedback.empty);
            feedbackText.focus();
            return;
        }
        if (unclean(text)) {
            flash(S.feedback.banned);
            return;
        }
        if (looksLikeSpam(text)) {
            guardLog('spam');
            flash(S.feedback.banned);
            return;
        }
        const user = await ensureAuth();
        if (!user) return;
        try {
            const ex = await fetch(DB + '/feedback/' + encodeURIComponent(user.uid) + '.json', {cache: 'no-store'});
            if (ex.ok && (await ex.json())) {
                flash(S.feedback.already);
                return;
            }
        } catch (_) {
        }
        feedbackSend.disabled = true;
        feedbackSend.textContent = S.feedback.sending;
        try {
            const r = await fetch(await withAuth(DB + '/feedback/' + encodeURIComponent(user.uid) + '.json'), {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    text: text.slice(0, 600),
                    altar: currentAltar,
                    device: clientId(),
                    uid: user.uid,
                    createdAt: {'.sv': 'timestamp'}
                })
            });
            if (!r.ok) throw new Error('http');
            guardMark('feedback');
            feedbackText.value = '';
            closeFeedback();
            flash(S.feedback.sent);
        } catch (_) {
            flash(S.feedback.fail);
        } finally {
            feedbackSend.disabled = false;
            feedbackSend.textContent = S.feedback.send;
        }
    });

    // ---------- подсказка ----------
    let activeId = null, pinUntil = 0, hideTimer = 0;

    // курсору нужно доехать от свечки до окошка: прячем не сразу
    function tipGrace() {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => {
            if (Date.now() > pinUntil) hideTip();
        }, 380);
    }

    function hideTip() {
        clearTimeout(hideTimer);
        tip.classList.remove('show');
        activeId = null;
    }

    function burnLeft(note) {
        const total = lifeOf(note.days, note.likes);
        const remain = total - (Date.now() - Number(note.createdAt));
        if (remain <= 0) return S.tip.zero;
        if (remain >= DAY) {
            const d = Math.floor(remain / DAY) || 1;
            return S.format(S.tip.burn, {value: d + ' ' + S.plural(d, S.words.days)});
        }
        if (remain >= 3600000) {
            const h = Math.floor(remain / 3600000) || 1;
            return S.format(S.tip.burn, {value: h + ' ' + S.plural(h, S.words.hours)});
        }
        if (remain >= 60000) {
            const m = Math.floor(remain / 60000) || 1;
            return S.format(S.tip.burn, {value: m + ' ' + S.plural(m, S.words.minutes)});
        }
        const s = Math.max(1, Math.floor(remain / 1000));
        return S.format(S.tip.burn, {value: s + ' ' + S.plural(s, S.words.seconds)});
    }

    // ---------- цветы: один лайк с одного устройства ----------
    function clientId() {
        let v = '';
        try {
            v = localStorage.getItem(LIKE_UID_KEY) || '';
        } catch (_) {
        }
        if (!v) {
            v = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2))
                .replace(/[^a-z0-9]/gi, '').slice(0, 16);
            try {
                localStorage.setItem(LIKE_UID_KEY, v);
            } catch (_) {
            }
        }
        return v;
    }

    function myLikes() {
        try {
            const v = JSON.parse(localStorage.getItem(LIKE_KEY) || '{}');
            return v && typeof v === 'object' ? v : {};
        } catch (_) {
            return {};
        }
    }

    function iLiked(id) {
        const c = candles.get(id);
        if (c && c.note && c.note.liked) return true;
        return !!myLikes()[id];
    }

    let likeBusy = false, tipPaintKey = '';

    function paintTipLikes(note) {
        const total = likeTotal(note.likes);
        const mine = iLiked(note.id);
        const key = note.id + ':' + total + ':' + (mine ? 1 : 0);
        if (key === tipPaintKey) return;
        tipPaintKey = key;
        // пока своего одобрения нет — только кнопка, без числа лайков
        likeBtn.hidden = mine;
        likeCount.hidden = !mine;
        likeBtn.textContent = S.likes.add;
        likeBtn.title = S.likes.title;
        likeBtn.setAttribute('aria-label', S.likes.title);
        likeBtn.disabled = mine || likeBusy;
        likeCount.textContent = S.format(S.likes.count, {n: total});
    }

    async function likeCandle(id) {
        if (!id || likeBusy || iLiked(id)) return;
        if (!candles.has(id)) return;
        likeBusy = true;
        likeBtn.disabled = true;
        try {
            // один аккаунт — один голос: ключ лайка совпадает с uid вошедшего
            const user = await ensureAuth();
            if (!user) return;
            const r = await fetch(await withAuth(DB + '/notes/' + encodeURIComponent(id) + '/likes/' + encodeURIComponent(user.uid) + '.json'), {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: '1'
            });
            if (!r.ok) throw new Error('http');
            const mine = myLikes();
            mine[id] = 1;
            try {
                localStorage.setItem(LIKE_KEY, JSON.stringify(mine));
            } catch (_) {
            }
            if (A.audio) A.audio.tick(0.06);
            flash(S.likes.flash.added);
            await load();
            showTip(id);
            pinUntil = Date.now() + 6000;
        } catch (_) {
            flash(S.likes.flash.fail);
        } finally {
            likeBusy = false;
            const c = candles.get(id);
            if (c) paintTipLikes(c.note);
            likeBtn.disabled = iLiked(id);
        }
    }

    likeBtn.addEventListener('click', e => {
        e.stopPropagation();
        if (activeId) likeCandle(activeId);
    });

    // пока курсор на окошке, оно не прячется: иначе до кнопки не добраться
    tip.addEventListener('pointerenter', () => {
        clearTimeout(hideTimer);
        pinUntil = Math.max(pinUntil, Date.now() + 1500);
    });
    tip.addEventListener('pointerleave', () => {
        if (Date.now() > pinUntil) tipGrace();
    });

    function showTip(id) {
        const c = candles.get(id);
        if (!c) return;
        clearTimeout(hideTimer);
        activeId = id;
        tipWho.textContent = c.note.name;
        tipBlessed.hidden = !c.note.blessed;
        tipWhat.textContent = c.note.text;
        tipBurn.textContent = burnLeft(c.note);
        paintTipLikes(c.note);
        tip.classList.add('show');
    }

    function placeTip() {
        if (!activeId) return;
        const c = candles.get(activeId);
        if (!c) return hideTip();
        tipBurn.textContent = burnLeft(c.note);
        tipBlessed.hidden = !c.note.blessed;
        paintTipLikes(c.note);
        const v = new THREE.Vector3();
        c.group.getWorldPosition(v);
        v.y += c.H * Math.max(0.08, progress(c.note)) + 0.42;
        v.project(camera);
        const px = (v.x * 0.5 + 0.5) * innerWidth;
        const py = (-v.y * 0.5 + 0.5) * innerHeight;
        const half = Math.min(170, innerWidth * 0.42);
        tip.style.left = Math.max(half + 8, Math.min(innerWidth - half - 8, px)) + 'px';
        tip.style.top = Math.max(96, py) + 'px';
    }

    // ---------- выбор места и срока ----------
    let selectedSpot = null, hoverSpot = null, selectedDays = FREE_DAYS;
    const zoneBtns = [...document.querySelectorAll('#zones button')];

    function dayWord(n) {
        return S.plural(n, S.words.days);
    }

    function spotCost(i) {
        const idx = i === undefined ? selectedSpot : i;
        return idx == null ? 0 : ZONES[SPOTS[idx].zone].cost;
    }

    function dayCost(d) {
        return Math.max(0, d - FREE_DAYS) * DAY_COST;
    }

    function totalCost() {
        return spotCost() + dayCost(selectedDays);
    }

    function updateDays() {
        daysInput.max = String(MAX_DAYS);
        selectedDays = Math.min(MAX_DAYS, Math.max(MIN_DAYS, selectedDays));
        daysInput.value = String(selectedDays);
        daysInput.style.setProperty('--fill',
            (((selectedDays - MIN_DAYS) / (MAX_DAYS - MIN_DAYS)) * 100).toFixed(1) + '%');
        daysLabel.textContent = S.format(S.form.days, {n: selectedDays, word: dayWord(selectedDays)});
        costLabel.textContent = S.format(S.form.cost, {n: totalCost()});
    }

    function updatePlace() {
        const zone = selectedSpot == null ? -1 : SPOTS[selectedSpot].zone;
        zoneBtns.forEach(b => b.classList.toggle('on', Number(b.dataset.zone) === zone));
        if (selectedSpot != null) {
            const s = SPOTS[selectedSpot];
            marker.position.set(s.x, s.y + 0.034, s.z);
            markerGlow.position.set(s.x, s.y + 0.24, s.z);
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
        if (i < 0) {
            flash(S.form.flash.zoneBusy);
            return;
        }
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
        if (A.audio) A.audio.tick(0.05);
    }

    updatePlace();

    A.syncBalance = function () {
        const n = getSpirits();
        spiritCount.textContent = String(n);
        if (balanceNum) balanceNum.textContent = String(n);
        updateDays();
    };

    // ---------- отправка ----------
    form.addEventListener('submit', async e => {
        e.preventDefault();
        const guardErr = guardCheck('note', form, formOpenedAt);
        if (guardErr) {
            flash(guardErr);
            return;
        }
        const text = noteInput.value.trim();
        if (!text) {
            flash(S.form.flash.needText);
            noteInput.focus();
            return;
        }
        const name = nameInput.value.trim().slice(0, 20);
        if (!name) {
            flash(S.form.flash.needName);
            nameInput.focus();
            return;
        }
        if (unclean(name, text)) {
            flash(S.form.flash.banned);
            if (A.audio) A.audio.rattle(0.08);
            return;
        }
        if (looksLikeSpam(text) || duplicateNote(text)) {
            guardLog('spam');
            flash(S.form.flash.banned);
            if (A.audio) A.audio.rattle(0.08);
            return;
        }
        const used = usedSpots();

        let spot = selectedSpot;
        if (spot != null && used.has(spot)) spot = null;
        if (spot == null) spot = autoSpot(used);

        const zoneCost = spot == null ? 0 : ZONES[SPOTS[spot].zone].cost;
        const cost = dayCost(selectedDays) + zoneCost;
        const left = getSpirits() - cost;
        if (left < 0) {
            flash(S.form.flash.insufficient);
            if (A.audio) A.audio.rattle(0.08);
            return;
        }

        const user = await ensureAuth();
        if (!user) return;
        // одна свечка на аккаунт: ключ записки — uid вошедшего
        const id = user.uid;

        try {
            const prev = await fetch(DB + '/notes/' + encodeURIComponent(id) + '.json', {cache: 'no-store'});
            if (prev.ok && (await prev.json())) {
                flash(S.form.flash.already);
                return;
            }
        } catch (_) {
        }

        try {
            const r = await fetch(await withAuth(DB + '/notes/' + encodeURIComponent(id) + '.json'), {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    altar: currentAltar,
                    name, text, days: selectedDays,
                    spot: spot == null ? -1 : spot,
                    device: clientId(),
                    uid: id,
                    createdAt: {'.sv': 'timestamp'}
                })
            });
            if (!r.ok) {
                if (r.status === 401 || r.status === 403) {
                    flash(S.form.flash.already);
                    return;
                }
                flash(S.form.flash.rejected);
                return;
            }
            guardMark('note');
            rememberNote(text);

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
            flash(S.form.flash.lit);
        } catch (_) {
            flash(S.form.flash.offline);
        }
    });

    // ---------- управление ----------
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();

    function pick(e) {
        ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const bodies = [];
        candles.forEach(c => bodies.push(c.pickBody || c.body));
        if (bodies.length) {
            const hit = ray.intersectObjects(bodies, false);
            if (hit.length) return {kind: 'candle', id: hit[0].object.userData.id};
        }
        const sh = ray.intersectObjects(socketMeshes, false);
        if (sh.length) return {kind: 'spot', spot: sh[0].object.userData.spot};
        return null;
    }

    function candleAtSpot(i) {
        let found = null;
        candles.forEach(c => {
            if (c.spot === i) found = c;
        });
        return found;
    }

    let dragging = false, lastX = 0, lastY = 0;
    let tapX = 0, tapY = 0, tapTime = 0, tapOk = false;
    let spin = 0, tiltV = 0;
    const pointers = new Map();
    let pinchDist = 0;
    const viewEl = renderer.domElement;
    viewEl.style.touchAction = 'none';

    function pointerPair() {
        const it = pointers.values();
        return [it.next().value, it.next().value];
    }

    function clampRadius(v) {
        return Math.max(12, Math.min(62, v));
    }

    function rotateBy(dx, dy) {
        theta -= dx * 0.0055;
        phi = Math.max(0.26, Math.min(1.5, phi - dy * 0.0045));
    }

    function tapAt(clientX, clientY) {
        const p = pick({clientX, clientY});
        if (p && p.kind === 'candle') {
            showTip(p.id);
            pinUntil = Date.now() + 6000;
            if (A.audio) A.audio.tick(0.04);
        } else if (p && p.kind === 'spot') {
            if (!usedSpots().has(p.spot)) {
                selectSpot(p.spot);
            } else {
                const c = candleAtSpot(p.spot);
                if (c) {
                    showTip(c.note.id);
                    pinUntil = Date.now() + 6000;
                }
            }
        } else {
            selectSpot(null);
            pinUntil = 0;
            hideTip();
        }
    }

    viewEl.addEventListener('pointerdown', e => {
        pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
        try {
            viewEl.setPointerCapture(e.pointerId);
        } catch (_) {
        }
        if (pointers.size === 1) {
            dragging = true;
            tapOk = true;
            tapX = e.clientX;
            tapY = e.clientY;
            tapTime = performance.now();
            lastX = e.clientX;
            lastY = e.clientY;
            spin = 0;
            tiltV = 0;
        } else {
            dragging = false;
            tapOk = false;
            spin = 0;
            tiltV = 0;
            const [a, b] = pointerPair();
            pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        }
    });

    addEventListener('pointermove', e => {
        if (pointers.has(e.pointerId)) {
            pointers.set(e.pointerId, {x: e.clientX, y: e.clientY});
        }

        // два пальца — только масштаб, поворот не дёргается
        if (pointers.size >= 2) {
            const [a, b] = pointerPair();
            const d = Math.hypot(a.x - b.x, a.y - b.y);
            if (pinchDist > 0 && d > 0) {
                radius = clampRadius(radius * Math.pow(pinchDist / d, 0.9));
            }
            pinchDist = d;
            tapOk = false;
            return;
        }

        if (pointers.size === 1 && dragging) {
            const dx = e.clientX - lastX, dy = e.clientY - lastY;
            if (Math.hypot(e.clientX - tapX, e.clientY - tapY) > 12) tapOk = false;
            if (dx || dy) {
                rotateBy(dx, dy);
                spin = -dx * 0.0018;
                tiltV = -dy * 0.0015;
                lastX = e.clientX;
                lastY = e.clientY;
            }
            return;
        }

        if (pointers.size) return;
        if (e.pointerType !== 'mouse') return;
        // курсор уже на самом окошке: свечку под ним не пересчитываем
        const over = e.target;
        if (over && over.nodeType === 1 && tip.contains(over)) return;

        const p = pick(e);
        hoverSpot = null;
        if (p && p.kind === 'candle') {
            viewEl.style.cursor = 'pointer';
            showTip(p.id);
        } else {
            if (p && p.kind === 'spot' && !usedSpots().has(p.spot)) {
                hoverSpot = p.spot;
                viewEl.style.cursor = 'pointer';
            } else {
                viewEl.style.cursor = 'grab';
            }
            if (Date.now() > pinUntil) tipGrace();
        }
    });

    function endPointer(e) {
        const had = pointers.has(e.pointerId);
        pointers.delete(e.pointerId);

        if (pointers.size === 1) {
            const a = pointerPair()[0];
            lastX = a.x;
            lastY = a.y;
            dragging = true;
            tapOk = false;
            pinchDist = 0;
            return;
        }
        if (pointers.size >= 2) {
            pinchDist = 0;
            return;
        }

        pinchDist = 0;
        dragging = false;

        const quick = performance.now() - tapTime < 450;
        const still = Math.hypot(e.clientX - tapX, e.clientY - tapY) < 12;
        if (had && tapOk && quick && still) {
            spin = 0;
            tiltV = 0;
            tapAt(e.clientX, e.clientY);
        }
    }

    addEventListener('pointerup', endPointer);

    addEventListener('pointercancel', e => {
        pointers.delete(e.pointerId);
        if (!pointers.size) {
            dragging = false;
            pinchDist = 0;
        }
    });

    addEventListener('keydown', e => {
        if (e.key !== 'Escape') return;
        if (!adminPanel.hidden) {
            closeAdminPanel();
            return;
        }
        if (!adminLock.hidden) {
            closeAdminLock();
            return;
        }
        if (!altarsModal.hidden) {
            closeAltars();
            return;
        }
        if (!welcomeModal.hidden) {
            closeWelcome();
            return;
        }
        if (!feedbackModal.hidden) {
            closeFeedback();
            return;
        }
        if (!formModal.hidden) {
            closeForm();
            return;
        }
        selectSpot(null);
        pinUntil = 0;
        hideTip();
        noteInput.blur();
        nameInput.blur();
    });

    addEventListener('keydown', e => {
        if (e.ctrlKey && e.altKey && e.code === 'KeyA') {
            e.preventDefault();
            requestAdmin();
        }
    });

    viewEl.addEventListener('wheel', e => {
        e.preventDefault();
        radius = clampRadius(radius + e.deltaY * 0.022);
    }, {passive: false});

    addEventListener('keydown', e => {
        if (!formModal.hidden || !adminPanel.hidden || !adminLock.hidden || !altarsModal.hidden || !$('game').hidden) return;
        if (e.code === 'ArrowLeft') theta += 0.08;
        else if (e.code === 'ArrowRight') theta -= 0.08;
        else if (e.code === 'ArrowUp') phi = Math.max(0.26, phi - 0.06);
        else if (e.code === 'ArrowDown') phi = Math.min(1.5, phi + 0.06);
        else if (e.key === '+' || e.key === '=') radius = clampRadius(radius - 2);
        else if (e.key === '-') radius = clampRadius(radius + 2);
        else return;
        e.preventDefault();
    });

    addEventListener('resize', () => {
        camera.aspect = innerWidth / innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(innerWidth, innerHeight);
    });

    // ---------- форма / звук / игра ----------
    function openForm() {
        formModal.hidden = false;
        formOpenedAt = Date.now();
        const hp = $('hpNote');
        if (hp) hp.value = '';
        if (selectedSpot == null || usedSpots().has(selectedSpot)) {
            const i = autoSpot();
            if (i >= 0) selectedSpot = i;
        }
        updatePlace();
        if (A.audio) A.audio.start();
    }

    function closeForm() {
        formModal.hidden = true;
        noteInput.blur();
    }

    $('startForm').addEventListener('click', openForm);
    $('closeForm').addEventListener('click', closeForm);
    formModal.addEventListener('pointerdown', e => {
        if (e.target === formModal) closeForm();
    });

    altarListBtn.addEventListener('click', openAltars);
    $('altarsClose').addEventListener('click', closeAltars);
    altarShareBtn.addEventListener('click', () => copyAltarLink(currentAltar));
    altarsModal.addEventListener('pointerdown', e => {
        if (e.target === altarsModal) closeAltars();
    });

    adminEntry.addEventListener('click', requestAdmin);
    adminLockCard.addEventListener('submit', adminTryUnlock);
    $('adminLockClose').addEventListener('click', closeAdminLock);
    $('adminClose').addEventListener('click', closeAdminPanel);
    $('adminLogout').addEventListener('click', adminLogout);
    adminLock.addEventListener('pointerdown', e => {
        if (e.target === adminLock) closeAdminLock();
    });

    if (location.hash === '#admin') {
        try {
            history.replaceState(null, '', location.pathname + location.search);
        } catch (_) {
        }
        requestAdmin();
    }

    function paintSound() {
        const on = A.audio && A.audio.enabled;
        soundBtn.classList.toggle('off', !on);
        soundBtn.title = on ? S.sound.titleOn : S.sound.titleOff;
        if (A.game && A.game.syncSound) A.game.syncSound();
    }

    paintSound();
    soundBtn.addEventListener('click', () => {
        if (A.audio) A.audio.toggle();
        paintSound();
    });
    window.addEventListener('altar-sound', paintSound);

    $('dance').addEventListener('click', () => {
        if (A.audio) A.audio.start();
        if (A.game) A.game.open();
    });

    // ---------- кадр ----------
    const clock = new THREE.Clock();
    let tGlobal = 0;

    let fpsAccum = 0, fpsFrames = 0;
    let perfWarmup = 2.5;        // даём сцене прогреться и скомпилировать шейдеры
    let perfLow = 0, perfHigh = 0;
    let shadowsOff = false, lightsTrimmed = false, grassCut = 0;
    const MIN_DPR = 0.6;         // ниже уже мыло, а не экономия

    function trimGrass(frac) {
        grassLayers.forEach(l => {
            l.mesh.count = Math.max(1, Math.floor(l.base * frac));
        });
    }

    function dropExtraLights(limit) {
        let n = 0;
        candles.forEach(c => { if (c.light) n++; });
        if (n <= limit) return;
        candles.forEach(c => {
            if (n > limit && c.light) {
                c.group.remove(c.light);
                if (c.light.dispose) c.light.dispose();
                c.light = null;
                n--;
            }
        });
    }

    // одна ступень деградации. Порядок: разрешение → тени → плотность травы →
    // лишние источники света и искры. Трава не исчезает целиком никогда.
    function degradeQuality() {
        const dpr = renderer.getPixelRatio();
        if (dpr > MIN_DPR + 0.001) {
            renderer.setPixelRatio(Math.max(MIN_DPR, dpr * 0.8));
            renderer.setSize(innerWidth, innerHeight);
            return true;
        }
        if (!shadowsOff) {
            shadowsOff = true;
            renderer.shadowMap.enabled = false;
            moonLight.castShadow = false;
            if (ground) ground.receiveShadow = false;
            return true;
        }
        if (grassCut === 0) {
            grassCut = 1;
            trimGrass(0.65);
            return true;
        }
        if (!lightsTrimmed) {
            lightsTrimmed = true;
            MAX_LIGHT = Math.min(MAX_LIGHT, 2);
            dropExtraLights(MAX_LIGHT);
            sparkCount = 0;
            flyCount = 0;
            sparkGeo.setDrawRange(0, 0);
            flyGeo.setDrawRange(0, 0);
            return true;
        }
        if (grassCut === 1) {
            grassCut = 2;
            trimGrass(0.42);
            return true;
        }
        return false;
    }

    function animate() {
        requestAnimationFrame(animate);
        const rawDt = clock.getDelta();
        const dt = Math.min(rawDt, 0.05);
        // пока открыта мини-игра, сцена за ней не перерисовывается:
        // на телефоне это экономит почти весь бюджет кадра
        if (!$('game').hidden) return;
        tGlobal += dt;
        const t = tGlobal;

        const gameOpen = !$('game').hidden;
        if (!dragging && pointers.size === 0) {
            theta += spin;
            phi = Math.max(0.26, Math.min(1.5, phi + tiltV));
            spin *= 0.94;
            tiltV *= 0.94;
            if (Math.abs(spin) < 0.00004) spin = 0;
            if (Math.abs(tiltV) < 0.00004) tiltV = 0;
            if (!spin && !tiltV && !gameOpen) theta += dt * 0.03;
        }

        camera.position.set(
            radius * Math.sin(phi) * Math.sin(theta),
            radius * Math.cos(phi) + 0.7,
            radius * Math.sin(phi) * Math.cos(theta)
        );
        camera.lookAt(0, 0.6, 0);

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

        wirePulse.forEach(w => {
            w.mat.opacity = w.base * (0.62 + 0.38 * Math.sin(t * w.sp + w.ph));
        });

        wireFlows.forEach(f => {
            f.t += dt * f.speed;
            if (f.t > 1) f.t -= 1;
            f.s.position.copy(f.curve.getPoint(f.t));
            f.s.material.opacity = 0.18 + 0.34 * (0.5 + 0.5 * Math.sin(t * 2.2 + f.t * 9));
        });

        const glowFlick = Math.sin(t * 6.2) * 0.09 + Math.sin(t * 11.7) * 0.05 + Math.sin(t * 19.3) * 0.03;

        // тёплый свет живёт только пока горят свечи: пустой алтарь не светится
        const warmTarget = litCandles > 0 ? 1 : 0;
        warmLevel += (warmTarget - warmLevel) * Math.min(1, dt * 2.6);
        if (warmLevel < 0.002) warmLevel = 0;
        const warmPower = Math.min(1, litCandles / 5);

        fireLight.intensity = warmLevel * warmPower * (2.3 + glowFlick * 1.1);
        sparkMat.opacity = warmLevel * (0.18 + 0.26 * warmPower);
        moonSprite.material.rotation = Math.sin(t * 0.05) * 0.02;
        grassWind.value = t;
        starUniforms.uTime.value = t;
        starUniforms.uScale.value = renderer.domElement.height * 0.82;

        const sIdx = selectedSpot != null ? selectedSpot : hoverSpot;
        if (sIdx != null && SPOTS[sIdx] && !usedSpots().has(sIdx)) {
            const s = SPOTS[sIdx];
            marker.position.set(s.x, s.y + 0.034, s.z);
            markerGlow.position.set(s.x, s.y + 0.24, s.z);
            const pulse = 0.5 + 0.5 * Math.sin(t * 3.4);
            marker.material.opacity = selectedSpot != null ? 0.5 : 0.16 + pulse * 0.16;
            markerGlow.material.opacity = selectedSpot != null ? 0.5 : 0.18 + pulse * 0.16;
        } else {
            marker.material.opacity = 0;
            markerGlow.material.opacity = 0;
        }

        placeTip();

        // адаптивное качество: при просадке FPS сначала снижаем разрешение
        // рендера, траву оставляем на месте; поднимаем обратно, если полегчало
        if (!document.hidden && rawDt > 0 && rawDt < 0.25) {
            if (perfWarmup > 0) {
                perfWarmup -= rawDt;
            } else {
                fpsAccum += rawDt;
                fpsFrames++;
                if (fpsAccum >= 1.2) {
                    const fps = fpsFrames / fpsAccum;
                    fpsAccum = 0;
                    fpsFrames = 0;
                    if (fps < 46) {
                        perfHigh = 0;
                        perfLow++;
                        if (perfLow >= 2 && degradeQuality()) {
                            perfLow = 0;
                            perfWarmup = 0.4; // перекомпиляция после смены теней/света
                        }
                    } else if (fps > 57 && renderer.getPixelRatio() < baseDpr - 0.001) {
                        perfLow = 0;
                        perfHigh++;
                        if (perfHigh >= 3) {
                            perfHigh = 0;
                            renderer.setPixelRatio(Math.min(baseDpr, renderer.getPixelRatio() / 0.8));
                            renderer.setSize(innerWidth, innerHeight);
                            perfWarmup = 0.4;
                        }
                    } else {
                        perfLow = 0;
                        perfHigh = 0;
                    }
                }
            }
        } else if (rawDt >= 0.25) {
            fpsAccum = 0;
            fpsFrames = 0;
        }

        renderer.render(scene, camera);
    }

    (async function boot() {
        initAuth();
        await resolveAltar();
        paintAltarName();
        await load();
        maybeWelcome();
    })();
    setInterval(() => {
        if (!document.hidden) load();
    }, 45000);
    addEventListener('focus', load);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) load();
    });
    // один проход теней по статичной сцене
    renderer.shadowMap.needsUpdate = true;
    animate();
})();