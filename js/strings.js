// все фразы сайта. правится только этот файл
(function () {
    const S = {
        pageTitle: 'Алтарь',
        common: {close: 'ЗАКРЫТЬ'},
        sound: {
            label: 'ЗВУК',
            titleOn: 'ЗВУК ВКЛ',
            titleOff: 'ЗВУК ВЫКЛ'
        },
        admin: {
            label: 'ТАЙНИК',
            lockTitle: 'тайник',
            password: 'пароль',
            passwordHint: 'только для вождя',
            open: 'открыть',
            panelTitle: 'хранилище записей',
            logout: 'закрыть доступ',
            loading: 'загрузка…',
            empty: 'записей нет',
            loadFail: 'не удалось загрузить записи',
            hiddenName: 'скрыто фильтром',
            hiddenText: 'запись не показывается',
            active: 'горит · {left}',
            archived: 'архив',
            delete: 'удалить',
            confirm: 'точно?',
            deleting: 'удаляю…',
            freeSpot: 'свободное место',
            freedSpot: 'освобождено',
            spot: '{zone} · место #{n}',
            meta: '{place} · {date} · {days} дн.',
            filters: {all: 'все', active: 'горят', archive: 'архив'},
            altarDelete: 'удалить алтарь',
            altarDeleted: 'алтарь удалён',
            altarDeleteFail: 'не удалось удалить алтарь',
            feedbackTitle: 'отзывы',
            feedbackEmpty: 'отзывов нет',
            feedbackDeleted: 'отзыв удалён',
            search: 'имя или текст',
            group: 'горят {active} · всего {total} · занято {taken}/{spots}',
            noMatch: 'ничего не найдено',
            refresh: 'обновить',
            refreshing: 'обновляю…',
            unknownDate: 'дата неизвестна',
            lessMinute: 'меньше минуты',
            stats: 'всего {total} · горят {active} · архив {archive}',
            statsHidden: ' · скрыто {hidden}',
            errors: {
                needPass: 'введи пароль',
                noCrypto: 'браузер не умеет проверять пароль',
                checking: 'проверяю…',
                wrong: 'неверный пароль',
                fail: 'не удалось проверить пароль'
            },
            flash: {
                closed: 'доступ закрыт',
                deleted: 'запись удалена',
                deleteFail: 'не удалось удалить'
            }
        },
        welcome: {
            title: 'как это работает',
            one: 'камень один, а мест на нём двадцать: три зоны — охотников, жрецов и вождей',
            two: 'записка горит от одного дня до тридцати и всё это время видна всем',
            three: 'свечка стоит очков духов. очки даёт игра — «ударить в бубен» в форме записки',
            four: 'свой алтарь можно создать и отправить ссылкой: у каждого алтаря свои двадцать мест',
            five: 'в игре руны вспыхивают на удар бубна — бей, когда искра проходит золотую метку',
            six: 'что не так или чего не хватает — кнопка «отзыв» рядом с алтарём',
            ok: 'понятно'
        },
        feedback: {
            btn: 'отзыв',
            title: 'отзыв',
            placeholder: 'что не так или чего не хватает',
            send: 'отправить',
            sending: 'отправляю…',
            sent: 'спасибо, прочитаю',
            empty: 'напиши пару слов',
            banned: 'такой текст не подойдёт',
            fail: 'не удалось отправить'
        },
        start: {
            main: 'ПОСЛАНИЕ',
            spirits: 'очки духов:'
        },
        altars: {
            label: 'АЛТАРИ',
            title: 'алтари',
            share: 'поделиться',
            copied: 'ссылка на алтарь скопирована',
            copyFail: 'скопируй ссылку вручную',
            copyTitle: 'ссылка на алтарь',
            open: 'открыть',
            current: 'сейчас',
            burning: 'горят: {n}',
            empty: 'пока пусто',
            placeholder: 'имя алтаря',
            create: 'создать',
            creating: 'создаю…',
            defaultName: 'первый алтарь',
            notFound: 'алтарь не найден',
            created: 'алтарь создан',
            nameShort: 'имя слишком короткое',
            nameBad: 'такое имя не подойдёт',
            createFail: 'не удалось создать алтарь'
        },
        form: {
            title: 'записка',
            balance: 'очков духов',
            name: 'имя',
            note: 'текст записки',
            zones: {
                hunters: {name: 'алтарь охотников', price: '30 очков духов'},
                priests: {name: 'алтарь жрецов', price: '120 очков духов'},
                chiefs: {name: 'алтарь вождей', price: '300 очков духов'}
            },
            days: '{n} {word}',
            cost: '{n} очков духов',
            dance: 'ударить в бубен',
            send: 'поставить свечу',
            anonymous: 'аноним',
            flash: {
                needName: 'напиши имя',
                needText: 'напиши записку',
                banned: 'боги осуждают тебя за это',
                insufficient: 'недостаточно очков духов',
                zoneBusy: 'зона занята',
                rejected: 'камень не принял записку',
                lit: 'свечка занялась',
                offline: 'нет связи с камнем'
            }
        },
        tip: {
            burn: 'сгорит через {value}',
            zero: 'сгорит через 0 сек'
        },
        words: {
            days: ['день', 'дня', 'дней'],
            hours: ['час', 'часа', 'часов'],
            minutes: ['минуту', 'минуты', 'минут'],
            seconds: ['секунду', 'секунды', 'секунд'],
            shortDays: 'дн.',
            shortHours: 'ч.',
            shortMinutes: 'мин.'
        },
        game: {
            title: 'зов духов',
            hintShort: 'руны вспыхивают на удар — бей, когда искра проходит метку на бубне',
            score: 'очки духов',
            combo: 'серия',
            bank: 'забрать',
            bankedTitle: 'забрано',
            bankedHint: 'с бубном ушло {n} очков духов. лучшая серия · {best}.',
            emptyTitle: 'пока пусто',
            emptyHint: 'ни одна руна не поймана. ударь ещё раз.',
            again: 'ещё забег',
            leave: 'к алтарю',
            best: 'лучшая серия · {n}',
            banked: 'принесено очков духов · {n}',
            judgeIn: 'в такт',
            judgeNear: 'почти',
            judgeOff: 'не в такт',
            judgeMiss: 'промах',
            judgeWhiff: 'мимо',
            mutedWarn: 'звук выключен — такт не слышно',
            mutedOn: 'включить'
        }
    };

    S.format = function (tpl, vars) {
        return String(tpl).replace(/\{(\w+)\}/g, function (m, k) {
            return vars && vars[k] != null ? vars[k] : m;
        });
    };

    S.plural = function (n, forms) {
        const m = Math.abs(n) % 100, k = Math.abs(n) % 10;
        if (m >= 11 && m <= 14) return forms[2];
        if (k === 1) return forms[0];
        if (k >= 2 && k <= 4) return forms[1];
        return forms[2];
    };

    function pick(obj, path) {
        return path.split('.').reduce(function (o, k) {
            return o == null ? o : o[k];
        }, obj);
    }

    function hydrate() {
        document.querySelectorAll('[data-str]').forEach(function (el) {
            const v = pick(S, el.getAttribute('data-str'));
            if (typeof v === 'string') el.textContent = v;
        });
        document.querySelectorAll('[data-str-placeholder]').forEach(function (el) {
            const v = pick(S, el.getAttribute('data-str-placeholder'));
            if (typeof v === 'string') el.placeholder = v;
        });
        document.querySelectorAll('[data-str-aria]').forEach(function (el) {
            const v = pick(S, el.getAttribute('data-str-aria'));
            if (typeof v === 'string') el.setAttribute('aria-label', v);
        });
        document.querySelectorAll('[data-str-title]').forEach(function (el) {
            const v = pick(S, el.getAttribute('data-str-title'));
            if (typeof v === 'string') el.title = v;
        });
        document.title = S.pageTitle;
    }

    window.ALTAR_STRINGS = S;
    hydrate();
})();
