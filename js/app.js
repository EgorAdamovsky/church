(function () {
    const A = window.ALTAR;
    const S = window.ALTAR_STRINGS;
    const DB = 'https://church-7e680-default-rtdb.europe-west1.firebasedatabase.app';
    const DAY = 86400000;
    const BASE_DAYS = 7;
    const MAX_LIGHT = 8;
    const ALTAR_LIFT = 0.85;
    const HILL_Y = -2.25;

    // админка: в коде только соль и хеш пароля
    const ADMIN_SALT = 'qaMyp297RO/yd3OH5ub4Uw==';
    const ADMIN_HASH = 'TdTEWTZ9rDdBr/m0J/QdV93v6oGJA4SBhI9ddb9j1Hs=';
    const ADMIN_KEY = 'altar.admin';
    const ADMIN_ITER = 210000;

    const MIN_DAYS = 3;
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

    const $ = id => document.getElementById(id);
    const mount = $('scene');
    const tip = $('tip');
    const tipWho = $('who');
    const tipWhat = $('what');
    const tipBurn = $('tipBurn');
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
    scene.fog = new THREE.FogExp2(0x080a12, 0.0056);

    const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 900);
    const startRadius = () => (Math.min(innerWidth, innerHeight) < 760 ? 44 : 30);
    let theta = 0.78, phi = 1.34, radius = startRadius();

    const renderer = new THREE.WebGLRenderer({antialias: true});
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.98;
    mount.appendChild(renderer.domElement);

    // ---------- небо ----------
    (function sky() {
        const geo = new THREE.SphereGeometry(320, 40, 28);
        const p = geo.attributes.position;
        const col = new Float32Array(p.count * 3);
        const top = new THREE.Color(0x04060c);
        const mid = new THREE.Color(0x0a1020);
        const low = new THREE.Color(0x1d1a1c);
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
    scene.add(new THREE.Points(starGeo, starMat));

    // луна
    const moonSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: A.radialTexture([
            [0, 'rgba(255,255,255,.95)'],
            [0.12, 'rgba(230,238,255,.9)'],
            [0.2, 'rgba(200,216,255,.35)'],
            [1, 'rgba(140,165,220,0)']
        ]),
        transparent: true, depthWrite: false, fog: false
    }));
    moonSprite.position.set(-58, 62, -120);
    moonSprite.scale.set(34, 34, 1);
    scene.add(moonSprite);

    scene.add(new THREE.AmbientLight(0x2c3444, 0.42));
    scene.add(new THREE.HemisphereLight(0x3a4c6a, 0x1f1710, 0.34));
    const moonLight = new THREE.DirectionalLight(0x9db2d6, 0.52);
    moonLight.position.set(-30, 44, -62);
    scene.add(moonLight);

    // холодный заполняющий свет лепит грани камня, а не только верх
    const fillLight = new THREE.DirectionalLight(0x6f86a8, 0.26);
    fillLight.position.set(34, 18, 46);
    scene.add(fillLight);

    const fireLight = new THREE.PointLight(0xff8a3c, 0.62, 28);
    fireLight.position.set(0, 2.2 + ALTAR_LIFT, 0);
    scene.add(fireLight);

    // ---------- земля ----------
    function smoothstep(a, b, x) {
        const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
        return t * t * (3 - 2 * t);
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
        const moss = new THREE.Color(0x131c11);
        const earth = new THREE.Color(0x100d09);
        const stone = new THREE.Color(0x161310);
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), z = p.getZ(i);
            const y = groundHeight(x, z);
            p.setY(i, y);
            const d = Math.hypot(x, z);
            const n = A.noise3(x * 0.12, 5.1, z * 0.12) * 0.5 + 0.5;
            const c = moss.clone().lerp(earth, Math.min(1, d / 62));
            if (n > 0.68) c.lerp(stone, (n - 0.68) * 1.8);
            const shade = 0.72 + 0.36 * (A.noise3(x * 0.7, 2.2, z * 0.7) * 0.5 + 0.5);
            col[i * 3] = c.r * shade;
            col[i * 3 + 1] = c.g * shade;
            col[i * 3 + 2] = c.b * shade;
        }
        groundGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        groundGeo.computeVertexNormals();
    })();
    const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({
        color: 0xffffff, vertexColors: true, roughness: 1, metalness: 0, flatShading: true
    }));
    scene.add(ground);

    // ---------- камень-алтарь ----------
    function topY(x, z) {
        const r = Math.hypot(x, z);
        return A.noise3(x * 0.62, 3.1, z * 0.62) * 0.05
            + A.noise3(x * 1.7, 7.7, z * 1.7) * 0.018
            - r * r * 0.0022;
    }

    const rockMat = new THREE.MeshStandardMaterial({
        color: 0x2b251e, roughness: 0.98, metalness: 0.02, flatShading: true
    });
    const capMat = new THREE.MeshStandardMaterial({
        color: 0x312b24, roughness: 0.96, metalness: 0.02,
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
            color: 0x2a251e, roughness: 1, metalness: 0.02, flatShading: true
        }));
        m.position.y = -2.22;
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
        altar.add(new THREE.Mesh(geo, rockMat));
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
        altar.add(new THREE.Mesh(geo, capMat));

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
        const plateMat = new THREE.MeshStandardMaterial({
            color: 0x3c4345, roughness: 0.44, metalness: 0.62
        });

        // ярус высоко над землёй — в локальных координатах алтаря, кабели живут в мировых
        const topOf = k => TIERS[k].y + ALTAR_LIFT;

        function socket(angle, warm) {
            const y = -0.62;
            const rBody = bodyRadius(y);
            const rim = 1 + rimShift(Math.cos(angle) * rBody, y, Math.sin(angle) * rBody);
            const r = rBody * rim;
            const dir = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));

            // стенка камня наклонена: нормаль смотрит наружу и чуть вверх.
            // по ней же считаем направление вниз по стене — сальник идёт ровно по камню
            const eps = 0.05;
            const slope = (bodyRadius(y + eps) - bodyRadius(y - eps)) / (2 * eps);
            const normal = new THREE.Vector3(dir.x, -slope, dir.z).normalize();
            const down = new THREE.Vector3(dir.x * -slope, -1, dir.z * -slope).normalize();

            const g = new THREE.Group();
            // розетка утоплена в камень: наружу смотрит только кромка
            g.position.set(dir.x * r, y, dir.z * r).addScaledVector(normal, -0.075);
            g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);

            // розетка — металлическая шайба, врезанная в камень
            const plate = new THREE.Mesh(
                new THREE.CylinderGeometry(0.5, 0.54, 0.1, 24), plateMat);
            plate.position.y = 0.07;
            g.add(plate);

            const lip = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.042, 8, 28), plateMat);
            lip.rotation.x = Math.PI / 2;
            lip.position.y = 0.115;
            g.add(lip);

            // тёмное лицо лежит ниже кромки — не торчит из камня
            const face = new THREE.Mesh(
                new THREE.CircleGeometry(0.29, 24),
                new THREE.MeshBasicMaterial({color: 0x030605})
            );
            face.rotation.x = -Math.PI / 2;
            face.position.y = 0.098;
            g.add(face);

            const glowCol = warm ? 0xff8c3c : 0x5ff2de;
            const ringMat = new THREE.MeshBasicMaterial({
                color: glowCol, transparent: true, opacity: 0.92, depthWrite: false,
                blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide
            });
            const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 28), ringMat);
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.102;
            g.add(ring);

            const core = new THREE.Mesh(new THREE.CircleGeometry(0.08, 16), ringMat.clone());
            core.rotation.x = -Math.PI / 2;
            core.position.y = 0.102;
            g.add(core);

            // четыре болта по краю — розетка выглядит врезанной в камень
            for (let i = 0; i < 4; i++) {
                const a = Math.PI / 4 + i * Math.PI / 2;
                const bolt = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.032, 0.038, 0.04, 6), plateMat);
                bolt.position.set(Math.cos(a) * 0.455, 0.118, Math.sin(a) * 0.455);
                g.add(bolt);
            }

            // кабель выходит из нижнего сальника и идёт вниз по камню
            const downLocal = down.clone().applyQuaternion(g.quaternion.clone().invert()).normalize();
            const gland = new THREE.Mesh(
                new THREE.CylinderGeometry(0.105, 0.14, 0.26, 12), plateMat);
            gland.position.copy(downLocal).multiplyScalar(0.34);
            gland.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), downLocal);
            g.add(gland);

            const ferrule = new THREE.Mesh(
                new THREE.CylinderGeometry(0.082, 0.10, 0.09, 10), plateMat);
            ferrule.position.copy(downLocal).multiplyScalar(0.47);
            ferrule.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), downLocal);
            g.add(ferrule);

            const haloMat = new THREE.SpriteMaterial({
                map: A.tex.glow, color: glowCol, transparent: true, opacity: 0.42,
                depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false
            });
            const halo = new THREE.Sprite(haloMat);
            halo.position.y = 0.2;
            halo.scale.set(1.4, 1.4, 1);
            g.add(halo);

            wirePulse.push({mat: ringMat, base: 0.92, ph: rr() * 6.28, sp: 1.2});
            wirePulse.push({mat: haloMat, base: 0.42, ph: rr() * 6.28, sp: 0.7});
            altar.add(g);
            g.updateWorldMatrix(true, false);

            return {
                start: g.localToWorld(downLocal.clone().multiplyScalar(0.4)),
                normal: normal.clone(),
                down: down.clone()
            };
        }

        function cablePath(start, normal, a0, wallDown, reach) {
            const outward = new THREE.Vector3(Math.cos(a0), 0, Math.sin(a0));
            const pts = [start.clone().addScaledVector(normal, 0.07)];
            const at = (r, y) => new THREE.Vector3(outward.x * r, y, outward.z * r);
            const push = p => {
                if (pts[pts.length - 1].distanceToSquared(p) > 1e-6) pts.push(p);
            };

            // ровный выход из сальника вниз по стене, без излома
            push(start.clone().addScaledVector(wallDown, 0.16)
                .addScaledVector(outward, 0.07).addScaledVector(normal, 0.07));

            const startR = Math.hypot(start.x, start.z);
            const landR = TIERS[TIERS.length - 1].rOut + 0.55;
            const CLEAR = 0.11;

            // узлы: кабель лежит на каждом ярусе и мягко сползает на следующий
            const knots = [[startR, start.y]];
            TIERS.forEach((tier, k) => {
                const top = topOf(k) + CLEAR;
                knots.push([tier.rIn + 0.30, top + 0.05]);
                knots.push([tier.rOut - 0.10, top]);
                if (k + 1 < TIERS.length) {
                    knots.push([tier.rOut + 0.9, topOf(k + 1) + CLEAR]);
                }
            });
            const landY = groundHeight(outward.x * landR, outward.z * landR) + 0.1;
            knots.push([landR - 0.9, Math.max(landY + 0.16, topOf(TIERS.length - 1) + CLEAR - 0.22)]);
            knots.push([landR, landY]);

            // между узлами — косинус: широкие плавные дуги вместо ступенек и зигзагов
            for (let k = 0; k + 1 < knots.length; k++) {
                const r0 = knots[k][0], y0 = knots[k][1];
                const r1 = knots[k + 1][0], y1 = knots[k + 1][1];
                const steps = Math.max(3, Math.round((r1 - r0) / 0.06));
                for (let i = 0; i < steps; i++) {
                    const t = i / steps;
                    const e = 0.5 - 0.5 * Math.cos(Math.PI * t);
                    push(at(r0 + (r1 - r0) * t, y0 + (y1 - y0) * e));
                }
            }
            push(at(knots[knots.length - 1][0], knots[knots.length - 1][1]));

            const perpX = -outward.z, perpZ = outward.x;
            const phase = rr() * 6.28;
            const steps = Math.max(70, Math.round((reach - landR) / 0.8));
            for (let i = 1; i <= steps; i++) {
                const t = i / steps;
                const rad = landR + Math.pow(t, 0.92) * (reach - landR);
                // широкая дуга в сторону: кабель вьётся, а не идёт по линейке
                const bend = Math.sin(t * 2.7 + phase) * 2.6 * Math.sin(t * Math.PI)
                    + Math.sin(t * 7.1 + phase * 0.7) * 0.5 * t;
                const x = outward.x * rad + perpX * bend;
                const z = outward.z * rad + perpZ * bend;
                const y = groundHeight(x, z) + 0.1
                    + Math.sin(t * 5.4 + phase) * 0.025 * t;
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

        // седла на ярусах: кабель лежит на металле, а не висит в воздухе
        function saddles(a0) {
            TIERS.forEach(tier => {
                const r = tier.rOut - 0.2;
                const saddle = new THREE.Mesh(
                    new THREE.BoxGeometry(0.26, 0.09, 0.18), plateMat);
                saddle.position.set(Math.cos(a0) * r,
                    tier.y + ALTAR_LIFT + 0.045, Math.sin(a0) * r);
                saddle.rotation.y = -a0;
                scene.add(saddle);
            });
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
            saddles(a0);
            const reach = 46 + rr() * 40;
            const curve = vein(
                cablePath(sock.start, sock.normal, a0, sock.down, reach),
                0.06 + rr() * 0.016, warm, 1);
            flow(curve, warm);
            flow(curve, warm);
            if (i % 2 === 0) flow(curve, warm);
        });
    })();

    // ---------- возвышенность: каменные ярусы вокруг алтаря ----------
    (function terraces() {
        const rr = A.mulberry32(7788);
        const tones = [0x1c1915, 0x1a1714, 0x181512, 0x161310];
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

        // редкие крупные валуны, разнесённые с кабельными трассами
        const stoneMat = new THREE.MeshStandardMaterial({
            color: 0x26211b, roughness: 1, metalness: 0.02, flatShading: true
        });
        const geo = new THREE.DodecahedronGeometry(1, 0);
        let placed = 0, tries = 0;
        while (placed < 7 && tries++ < 120) {
            const a = rr() * Math.PI * 2;
            const rad = 15 + rr() * 9.5;
            const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
            const s = 0.7 + rr() * 1.1;
            if (nearCable(x, z, 1.6 + s * 1.2)) continue;
            if (!rockFree(x, z, s * 1.3)) continue;
            ROCK_SITES.push({x, z, r: s * 1.3});
            const m = new THREE.Mesh(geo, stoneMat);
            m.scale.set(s * 1.25, s * 0.72, s);
            m.position.set(x, groundHeight(x, z) + s * 0.22, z);
            m.rotation.set((rr() - 0.5) * 0.4, rr() * 6.28, (rr() - 0.5) * 0.4);
            scene.add(m);
            placed++;
        }

        // мелкие обломки у подножия ярусов прячут шов земли и камня
        for (let i = 0; i < 18; i++) {
            const a = rr() * Math.PI * 2;
            const rad = 12.1 + rr() * 2.2;
            const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
            if (nearCable(x, z, 1.0)) continue;
            const s = 0.16 + rr() * 0.42;
            if (!rockFree(x, z, s * 1.1)) continue;
            ROCK_SITES.push({x, z, r: s * 1.1});
            const m = new THREE.Mesh(geo, stoneMat);
            m.scale.set(s, s * (0.35 + rr() * 0.3), s * (0.7 + rr() * 0.5));
            m.position.set(x, groundHeight(x, z) + s * 0.16, z);
            m.rotation.set(rr() * 3, rr() * 6.28, rr() * 3);
            scene.add(m);
        }
    })();

    // ---------- трава ----------
    // низкие пучки из нескольких изогнутых стеблей, поле засевается по площади
    const grassWind = {value: 0};

    function tuftGeometry() {
        const blades = 6, segs = 2;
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
        const mat = new THREE.MeshStandardMaterial({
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

    const grassGeo = tuftGeometry();
    const grassMat = grassMaterial();

    const GRASS_TONES = [0x101a0c, 0x141f0e, 0x182411, 0x1c2813, 0x202a12, 0x232c17, 0x2a2b16];
    const grassDense = Math.min(innerWidth, innerHeight) < 760 ? 0.45 : 1;

    function sowGrass(count, rMin, rMax, seed, sMin, sMax) {
        const n = Math.round(count * grassDense);
        const rr = A.mulberry32(seed);
        const mesh = new THREE.InstancedMesh(grassGeo, grassMat, n);
        mesh.frustumCulled = false;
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
            scl.set(s * (0.85 + rr() * 0.3), s * (0.9 + rr() * 0.25), s * (0.85 + rr() * 0.3));
            m.compose(pos, q, scl);
            mesh.setMatrixAt(i, m);
            col.setHex(GRASS_TONES[(rr() * GRASS_TONES.length) | 0]);
            col.multiplyScalar(0.76 + rr() * 0.36);
            mesh.setColorAt(i, col);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        scene.add(mesh);
    }

    // три перекрывающихся полосы: густая короткая у камня, выше и шире к туману
    sowGrass(46000, 11.15, 26, 3210, 0.66, 1.02);
    sowGrass(30000, 23, 64, 4211, 1.0, 1.95);
    sowGrass(14000, 58, 178, 5212, 1.85, 3.2);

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
    // лес собран инстансами: стволы, иглы и кроны — по одному вызову на всю чащу
    (function forest() {
        const rr = A.mulberry32(5150);
        const trunkGeo = new THREE.CylinderGeometry(0.62, 1, 1, 6, 1);
        trunkGeo.translate(0, 0.5, 0);
        const spikeGeo = new THREE.ConeGeometry(1, 1, 5, 1, true);
        spikeGeo.translate(0, 0.5, 0);
        const blobGeo = new THREE.IcosahedronGeometry(1, 0);

        const trunkMat = new THREE.MeshStandardMaterial({color: 0x17110b, roughness: 1, flatShading: true});
        const needleMat = new THREE.MeshStandardMaterial({color: 0x14261a, roughness: 1, flatShading: true});
        const leafMat = new THREE.MeshStandardMaterial({color: 0xffffff, roughness: 1, flatShading: true});
        const twigMat = new THREE.MeshStandardMaterial({color: 0x1a130c, roughness: 1, flatShading: true});

        const trunks = [], needles = [], blobs = [], twigs = [];
        const up = new THREE.Vector3(0, 1, 0);
        const LEAF_TONES = [0x16281a, 0x1a2d1c, 0x132418, 0x203020, 0x1d2a16, 0x19291f];

        function addTrunk(x, y, z, w, h, tilt) {
            const q = new THREE.Quaternion();
            if (tilt) q.setFromAxisAngle(new THREE.Vector3(0.4, 0, 1).normalize(), tilt);
            trunks.push({p: new THREE.Vector3(x, y, z), q: q, s: new THREE.Vector3(w, h, w)});
        }

        function addNeedle(x, y, z, dir, len, thin) {
            needles.push({
                p: new THREE.Vector3(x, y, z),
                q: new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize()),
                s: new THREE.Vector3(len * thin, len, len * thin)
            });
        }

        function addTwig(x, y, z, dir, len, thin) {
            twigs.push({
                p: new THREE.Vector3(x, y, z),
                q: new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize()),
                s: new THREE.Vector3(thin, len, thin)
            });
        }

        function addBlob(x, y, z, sx, sy, sz, tone) {
            blobs.push({
                p: new THREE.Vector3(x, y, z),
                q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rr() * 3, rr() * 6.28, rr() * 3)),
                s: new THREE.Vector3(sx, sy, sz),
                c: new THREE.Color(tone).multiplyScalar(0.84 + rr() * 0.32)
            });
        }

        // ель: ствол и ярусы жёстких веток-игл, а не стопка конусов
        function conifer(x, z, scale) {
            const base = groundHeight(x, z);
            const h = (7.5 + rr() * 7) * scale;
            addTrunk(x, base - 0.25, z, 0.23 * scale, h * 0.96, (rr() - 0.5) * 0.07);
            const whorls = 10 + ((rr() * 4) | 0);
            for (let l = 0; l < whorls; l++) {
                const t = l / (whorls - 1);
                const y = base + h * (0.13 + t * 0.79);
                const rad = h * 0.34 * Math.pow(1 - t, 0.85) + 0.18;
                const n = 5 + ((rr() * 2) | 0);
                for (let b = 0; b < n; b++) {
                    const a = (b / n) * Math.PI * 2 + l * 1.9 + rr() * 0.34;
                    const len = rad * (0.7 + rr() * 0.55);
                    const droop = -0.55 - t * 0.4 + (rr() - 0.5) * 0.22;
                    addNeedle(
                        x + Math.cos(a) * 0.12, y + (rr() - 0.5) * 0.34, z + Math.sin(a) * 0.12,
                        new THREE.Vector3(Math.cos(a), droop, Math.sin(a)),
                        len, 0.38 + rr() * 0.14
                    );
                }
            }
            addNeedle(x, base + h * 0.94, z, up, h * 0.26, 0.34);
            addNeedle(x, base + h * 0.86, z, new THREE.Vector3(0.16, 0.98, -0.1), h * 0.2, 0.3);
        }

        // лиственное: настоящие ветки и плотная рваная крона
        function broadleaf(x, z, scale) {
            const base = groundHeight(x, z);
            const h = (6 + rr() * 6) * scale;
            addTrunk(x, base - 0.25, z, 0.31 * scale, h * 0.64, (rr() - 0.5) * 0.1);
            const branches = 4 + ((rr() * 2) | 0);
            for (let b = 0; b < branches; b++) {
                const a = (b / branches) * 6.28 + rr() * 0.7;
                addTwig(
                    x, base + h * (0.34 + rr() * 0.22), z,
                    new THREE.Vector3(Math.cos(a) * 0.8, 1, Math.sin(a) * 0.8),
                    h * (0.26 + rr() * 0.22), 0.1 * scale
                );
            }
            const tone = LEAF_TONES[(rr() * LEAF_TONES.length) | 0];
            const n = 14 + ((rr() * 8) | 0);
            for (let b = 0; b < n; b++) {
                const a = rr() * 6.28;
                const rad = h * (0.05 + Math.pow(rr(), 0.7) * 0.31);
                const y = base + h * (0.47 + Math.pow(rr(), 0.85) * 0.46);
                const sx = h * (0.09 + rr() * 0.1);
                addBlob(
                    x + Math.cos(a) * rad, y, z + Math.sin(a) * rad,
                    sx, h * (0.06 + rr() * 0.09), sx * (0.78 + rr() * 0.44), tone
                );
            }
        }

        // сухостой: голый ствол с обломанными сучьями
        function snag(x, z, scale) {
            const base = groundHeight(x, z);
            const h = (5.5 + rr() * 4.5) * scale;
            addTrunk(x, base - 0.25, z, 0.2 * scale, h, (rr() - 0.5) * 0.22);
            const n = 5 + ((rr() * 3) | 0);
            for (let b = 0; b < n; b++) {
                const a = rr() * 6.28;
                const y = base + h * (0.3 + rr() * 0.52);
                const len = h * (0.16 + rr() * 0.24);
                addTwig(x, y, z,
                    new THREE.Vector3(Math.cos(a) * 0.9, 0.5 + rr() * 0.7, Math.sin(a) * 0.9),
                    len, 0.05 * scale);
                if (rr() < 0.55) {
                    addTwig(x + Math.cos(a) * len * 0.45, y + len * 0.36, z + Math.sin(a) * len * 0.45,
                        new THREE.Vector3(Math.cos(a + 1.3), 0.7, Math.sin(a + 1.3)),
                        len * 0.5, 0.034 * scale);
                }
            }
        }

        // лес начинается за орбитой камеры, чтобы ствол не вставал перед алтарём
        const treeStart = startRadius() + 5;
        const span = 122 - treeStart;
        for (let i = 0; i < 74; i++) {
            const a = rr() * Math.PI * 2;
            const r = treeStart + Math.pow(rr(), 0.7) * span;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 1.9)) continue;
            conifer(x, z, 0.8 + rr() * 0.78);
        }
        for (let i = 0; i < 46; i++) {
            const a = rr() * Math.PI * 2;
            const r = treeStart + 3 + Math.pow(rr(), 0.76) * (span - 3);
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 1.9)) continue;
            broadleaf(x, z, 0.72 + rr() * 0.7);
        }
        for (let i = 0; i < 12; i++) {
            const a = rr() * Math.PI * 2;
            const r = treeStart + 6 + rr() * (span - 6);
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 1.9)) continue;
            snag(x, z, 0.7 + rr() * 0.55);
        }

        function build(geo, mat, list, colored) {
            if (!list.length) return;
            const mesh = new THREE.InstancedMesh(geo, mat, list.length);
            const m = new THREE.Matrix4();
            list.forEach((it, i) => {
                m.compose(it.p, it.q, it.s);
                mesh.setMatrixAt(i, m);
                if (colored && it.c) mesh.setColorAt(i, it.c);
            });
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            mesh.frustumCulled = false;
            scene.add(mesh);
        }

        build(trunkGeo, trunkMat, trunks);
        build(spikeGeo, needleMat, needles);
        build(blobGeo, leafMat, blobs, true);
        build(trunkGeo, twigMat, twigs);

        // стена дальнего леса: сплошная рваная кромка вместо ряда одинаковых конусов
        function treeline(radius, hBase, hVar, color, seed) {
            const rnd = A.mulberry32(seed);
            const seg = 420;
            const pos = [], idx = [], col = [];
            const c = new THREE.Color(color);
            for (let i = 0; i <= seg; i++) {
                const a = (i / seg) * Math.PI * 2;
                const k = 0.93 + rnd() * 0.14;
                const x = Math.cos(a) * radius * k;
                const z = Math.sin(a) * radius * k;
                pos.push(x, -5, z);
                pos.push(x, groundHeight(x, z) + hBase + rnd() * hVar, z);
                const shade = 0.8 + rnd() * 0.34;
                col.push(c.r * 0.62, c.g * 0.62, c.b * 0.62, c.r * shade, c.g * shade, c.b * shade);
            }
            for (let i = 0; i < seg; i++) {
                const a = i * 2, b = a + 2, cc = a + 1, d = a + 3;
                idx.push(a, b, cc, cc, b, d);
            }
            const geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
            geo.setIndex(idx);
            geo.computeVertexNormals();
            scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
                color: 0xffffff, vertexColors: true, roughness: 1, flatShading: true,
                side: THREE.DoubleSide
            })));
        }
        treeline(129, 9, 18, 0x0a1410, 771);
        treeline(178, 15, 23, 0x0b1316, 913);
        treeline(242, 22, 26, 0x0b1216, 155);
    })();

    // ---------- подлесок: кусты, папоротники, поваленные стволы ----------
    (function undergrowth() {
        const rr = A.mulberry32(9091);
        const ico = new THREE.IcosahedronGeometry(1, 0);
        const bushMat = new THREE.MeshStandardMaterial({
            color: 0x101d13, roughness: 1, flatShading: true
        });

        for (let i = 0; i < 34; i++) {
            const a = rr() * Math.PI * 2;
            const r = 12.8 + Math.pow(rr(), 0.8) * 36;
            const x = Math.cos(a) * r, z = Math.sin(a) * r;
            if (nearCable(x, z, 1.5)) continue;
            const g = new THREE.Group();
            g.position.set(x, groundHeight(x, z), z);
            const n = 3 + ((rr() * 3) | 0);
            for (let b = 0; b < n; b++) {
                const m = new THREE.Mesh(ico, bushMat);
                const s = 0.3 + rr() * 0.65;
                m.position.set((rr() - 0.5) * 1.3, s * 0.45 + rr() * 0.15, (rr() - 0.5) * 1.3);
                m.scale.set(s * 1.3, s * 0.8, s * 1.1);
                m.rotation.set(rr() * 3, rr() * 6.28, rr() * 3);
                g.add(m);
            }
            scene.add(g);
        }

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
            new THREE.MeshStandardMaterial({
                color: 0x1a2a18, roughness: 1, side: THREE.DoubleSide, flatShading: true
            }),
            Math.round(2200 * grassDense)
        );
        fern.frustumCulled = false;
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

        const logMat = new THREE.MeshStandardMaterial({
            color: 0x20160f, roughness: 1, flatShading: true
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

    (function hills() {
        const rr = A.mulberry32(3311);
        // три гряды в дымке: ближняя темнее, дальняя сливается с небом
        const tones = [0x0a0f0d, 0x0a0e11, 0x0b1014];
        for (let band = 0; band < 3; band++) {
            const mat = new THREE.MeshStandardMaterial({color: tones[band], roughness: 1, flatShading: true});
            const n = 16 - band * 2;
            const r0 = 92 + band * 30;
            for (let i = 0; i < n; i++) {
                const a = (i / n) * Math.PI * 2 + rr() * 0.36 + band * 0.2;
                const r = r0 + rr() * 24;
                const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), mat);
                m.position.set(Math.cos(a) * r, -8.5 - band * 2.5, Math.sin(a) * r);
                m.scale.set(26 + rr() * 26, 7 + rr() * 5 - band, 24 + rr() * 22);
                m.rotation.y = rr() * 6.28;
                scene.add(m);
            }
        }
    })();

    // останки древних построек: битый камень, а не стойки серверов
    (function ruins() {
        const rr = A.mulberry32(6271);
        const stone = new THREE.MeshStandardMaterial({
            color: 0x2a2620, roughness: 1, metalness: 0, flatShading: true
        });
        const darkStone = new THREE.MeshStandardMaterial({
            color: 0x201d18, roughness: 1, flatShading: true
        });
        const geo = new THREE.DodecahedronGeometry(1, 0);
        for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2 + (rr() - 0.5) * 0.3;
            const rad = 14.2 + rr() * 12;
            const h = 0.45 + rr() * 1.15;
            const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
            if (nearCable(x, z, 1.3 + h * 0.4)) continue;
            if (!rockFree(x, z, 0.9 + h * 0.5)) continue;
            ROCK_SITES.push({x, z, r: 0.9 + h * 0.5});
            const m = new THREE.Mesh(geo, i % 3 ? stone : darkStone);
            m.scale.set(0.45 + rr() * 0.8, h, 0.42 + rr() * 0.7);
            m.position.set(x, groundHeight(x, z) + h * 0.42, z);
            m.rotation.set((rr() - 0.5) * 0.5, rr() * 6.28, (rr() - 0.5) * 0.5);
            scene.add(m);
        }
        for (let i = 0; i < 28; i++) {
            const a = rr() * Math.PI * 2, rad = 13.0 + rr() * 20;
            const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
            if (nearCable(x, z, 0.8)) continue;
            const s = 0.12 + rr() * 0.42;
            if (!rockFree(x, z, s * 1.2)) continue;
            ROCK_SITES.push({x, z, r: s * 1.2});
            const m = new THREE.Mesh(geo, stone);
            m.scale.set(s, s * (0.28 + rr() * 0.35), s * (0.7 + rr() * 0.6));
            m.position.set(x, groundHeight(x, z) + s * 0.15, z);
            m.rotation.set(rr() * 3, rr() * 6.28, rr() * 3);
            scene.add(m);
        }
    })();


    const mists = [];
    (function mist() {
        const rr = A.mulberry32(8080);
        for (let i = 0; i < 7; i++) {
            const s = new THREE.Sprite(new THREE.SpriteMaterial({
                map: A.tex.mist, color: 0x8fa4c2, transparent: true,
                opacity: 0.1, depthWrite: false, fog: false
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
    const flyCount = 90;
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
    const sparkCount = 120;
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
    scene.add(new THREE.Points(sparkGeo, new THREE.PointsMaterial({
        map: A.tex.ember, size: 0.08, color: 0xffb266, transparent: true, opacity: 0.4,
        blending: THREE.AdditiveBlending, depthWrite: false
    })));

    // ---------- свечки ----------
    const candles = new Map();

    function progress(note) {
        const total = (note.days || BASE_DAYS) * DAY;
        return Math.max(0, Math.min(1, 1 - (Date.now() - Number(note.createdAt)) / total));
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

        scene.add(c.group);
        return c;
    }

    function removeCandle(id) {
        const c = candles.get(id);
        if (!c) return;
        scene.remove(c.group);
        candles.delete(id);
        if (activeId === id) hideTip();
        try {
            c.geo.dispose();
            c.mat.dispose();
            c.puddle.geometry.dispose();
            c.puddle.material.dispose();
            c.outer.material.dispose();
            c.inner.material.dispose();
            c.drips.forEach(d => d.material.dispose());
        } catch (_) {
        }
    }

    function assignLights() {
        let n = 0;
        candles.forEach(c => {
            if (c.light) n++;
        });
        candles.forEach(c => {
            if (!c.light && n < MAX_LIGHT) {
                const l = new THREE.PointLight(0xffb060, 0.55, 3.2);
                l.position.y = 1;
                c.group.add(l);
                c.light = l;
                n++;
            }
        });
    }

    function updateCandles(t, dt) {
        const dead = [];
        candles.forEach((c, id) => {
            const p = progress(c.note);
            if (p <= 0) {
                c.fade -= dt * 0.75;
                c.group.scale.setScalar(Math.max(0, c.fade));
                if (c.fade <= 0) dead.push(id);
                return;
            }
            A.candleUpdate(c, p, t);
            const fl = 0.9 + Math.sin(t * 8.6 + c.phase) * 0.07 + Math.sin(t * 15.3 + c.phase * 1.7) * 0.04;
            if (c.light) {
                const top = c.H * p * (1 - 0.17 * (1 - p));
                c.light.position.y = top + 0.15;
                c.light.intensity = (0.20 + 0.42 * p) * fl;
            }
        });
        dead.forEach(removeCandle);
    }

    // ---------- данные ----------
    async function load() {
        try {
            const r = await fetch(DB + '/notes.json', {cache: 'no-store'});
            if (!r.ok) return;
            const data = (await r.json()) || {};
            const now = Date.now();
            // просроченные записи не трогаем: они остаются в Firebase как архив
            const notes = Object.keys(data).map(id => {
                const n = data[id] || {};
                const raw = Number(n.days);
                const days = isFinite(raw) && raw >= MIN_DAYS && raw <= MAX_DAYS ? Math.round(raw) : BASE_DAYS;
                return {
                    id,
                    name: (typeof n.name === 'string' && n.name.trim()) ? n.name.trim().slice(0, 20) : S.form.anonymous,
                    text: typeof n.text === 'string' ? n.text : '',
                    createdAt: Number(n.createdAt),
                    spot: Number.isInteger(n.spot) ? n.spot : -1,
                    days
                };
            }).filter(n => n.text && isFinite(n.createdAt) && now - n.createdAt < n.days * DAY)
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
            updatePlace();
        } catch (_) {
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
            armed.btn.textContent = S.admin.delete;
            armed.btn.disabled = false;
        }
        armed = null;
    }

    function armDelete(id, btn) {
        if (armed && armed.id === id) {
            resetArmed();
            deleteAdminNote(id, btn);
            return;
        }
        resetArmed();
        armed = {id, btn};
        btn.classList.add('arm');
        btn.textContent = S.admin.confirm;
        armedTimer = setTimeout(resetArmed, 3000);
    }

    async function deleteAdminNote(id, btn) {
        btn.disabled = true;
        btn.textContent = S.admin.deleting;
        try {
            const r = await fetch(DB + '/notes/' + encodeURIComponent(id) + '.json', {method: 'DELETE'});
            if (!r.ok) throw new Error('http');
            removeCandle(id);
            flash(S.admin.flash.deleted);
            renderAdmin();
        } catch (_) {
            btn.disabled = false;
            btn.textContent = S.admin.delete;
            flash(S.admin.flash.deleteFail);
        }
    }

    async function renderAdmin() {
        if (adminBusy) return;
        adminBusy = true;
        resetArmed();
        admList.innerHTML = '<div id="admEmpty">' + S.admin.loading + '</div>';
        try {
            const r = await fetch(DB + '/notes.json', {cache: 'no-store'});
            if (!r.ok) throw new Error('http');
            const data = (await r.json()) || {};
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
                    spot: Number.isInteger(n.spot) ? n.spot : -1,
                    active: valid && now - createdAt < days * DAY,
                    remain: valid ? createdAt + days * DAY - now : 0,
                    hidden: unclean(name, text)
                };
            }).sort((a, b) => (Number(b.active) - Number(a.active)) || (b.createdAt - a.createdAt));

            const activeCount = rows.filter(x => x.active).length;
            const hiddenCount = rows.filter(x => x.hidden).length;
            admStats.textContent = S.format(S.admin.stats, {
                total: rows.length,
                active: activeCount,
                archive: rows.length - activeCount
            }) + (hiddenCount ? S.format(S.admin.statsHidden, {hidden: hiddenCount}) : '');

            admList.innerHTML = '';
            if (!rows.length) {
                admList.innerHTML = '<div id="admEmpty">' + S.admin.empty + '</div>';
                return;
            }

            rows.forEach(row => {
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
                const place = row.active
                    ? (row.spot >= 0 && SPOTS[row.spot]
                        ? S.format(S.admin.spot, {zone: ZONES[SPOTS[row.spot].zone].name, n: row.spot + 1})
                        : S.admin.freeSpot)
                    : S.admin.freedSpot;
                mt.textContent = S.format(S.admin.meta, {
                    place: place, date: admDate(row.createdAt), days: row.days
                });

                body.append(head, tx, mt);

                const del = document.createElement('button');
                del.type = 'button';
                del.className = 'admDel';
                del.textContent = S.admin.delete;
                del.addEventListener('click', () => armDelete(row.id, del));

                wrap.append(body, del);
                admList.append(wrap);
            });
        } catch (_) {
            admList.innerHTML = '<div id="admEmpty">' + S.admin.loadFail + '</div>';
        } finally {
            adminBusy = false;
        }
    }

    function openAdminPanel() {
        adminLock.hidden = true;
        adminPanel.hidden = false;
        renderAdmin();
    }

    // ---------- подсказка ----------
    let activeId = null, pinUntil = 0;

    function hideTip() {
        tip.classList.remove('show');
        activeId = null;
    }

    function burnLeft(note) {
        const total = (note.days || BASE_DAYS) * DAY;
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

    function showTip(id) {
        const c = candles.get(id);
        if (!c) return;
        activeId = id;
        tipWho.textContent = c.note.name;
        tipWhat.textContent = c.note.text;
        tipBurn.textContent = burnLeft(c.note);
        tip.classList.add('show');
    }

    function placeTip() {
        if (!activeId) return;
        const c = candles.get(activeId);
        if (!c) return hideTip();
        tipBurn.textContent = burnLeft(c.note);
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

        const id = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2))
            .replace(/-/g, '').slice(0, 12);

        try {
            const r = await fetch(DB + '/notes/' + id + '.json', {
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                    name, text, days: selectedDays,
                    spot: spot == null ? -1 : spot,
                    createdAt: {'.sv': 'timestamp'}
                })
            });
            if (!r.ok) {
                flash(S.form.flash.rejected);
                return;
            }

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
            if (Date.now() > pinUntil) hideTip();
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
        if (!formModal.hidden || !adminPanel.hidden || !adminLock.hidden || !$('game').hidden) return;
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
    }

    paintSound();
    soundBtn.addEventListener('click', () => {
        if (A.audio) A.audio.toggle();
        paintSound();
    });

    $('dance').addEventListener('click', () => {
        if (A.audio) A.audio.start();
        if (A.game) A.game.open();
    });

    // ---------- кадр ----------
    const clock = new THREE.Clock();
    let tGlobal = 0;

    function animate() {
        requestAnimationFrame(animate);
        const dt = Math.min(clock.getDelta(), 0.05);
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

        fireLight.intensity = 0.28 + Math.sin(t * 6.2) * 0.04 + Math.sin(t * 11.7) * 0.025;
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
        renderer.render(scene, camera);
    }

    load();
    setInterval(() => {
        if (!document.hidden) load();
    }, 45000);
    addEventListener('focus', load);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) load();
    });
    animate();
})();