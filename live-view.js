// ── LIVE GAMES ──
// "Jetzt live" on the start page (index.html) and the page for one running game
// (spectator.html). Both read live_game, which the board writes after every
// visit (pushLiveState in game-logic.js). Styles: live.css.
const FcLive = (() => {
    // a game without a visit for this long was left open, not live any more
    const STALE_MS = 45 * 60 * 1000;

    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const de = (n, d = 1) => n == null ? '–' : Number(n).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

    // ── one game's state ──
    const isDoubles = s => s.gameType === 'doubles';
    const team      = (s, i) => isDoubles(s) && s.teamPlayers && s.teamPlayers[i] ? s.teamPlayers[i] : [s.pNames[i]];
    const nextOf    = (s, i) => isDoubles(s) ? ((s.teamPlayerIdx || [0, 0])[i] || 0) : 0;
    const thrower   = (s, i) => team(s, i)[nextOf(s, i)] || s.pNames[i];
    const history   = (s, i) => (s.history && s.history[i]) || [];
    const points    = v => v === 'BUST' ? 0 : Number(v);
    const first9    = (s, i) => { const h = history(s, i).slice(0, 3); return h.length ? h.reduce((a, v) => a + points(v), 0) / h.length : null; };
    const lastOnes  = (s, i, n) => history(s, i).slice(-n).map(v => v === 'BUST' ? 'Bust' : v);
    const route     = (s, i) => (s.mode || 'double') === 'double' && typeof checkouts !== 'undefined' && s.scores[i] <= 170 ? checkouts[s.scores[i]] || null : null;
    const avgOf     = (s, i) => s.liveAvgs ? s.liveAvgs[i] : null;
    const setupText = s => `${s.startScore || 501} ${(s.mode || 'double') === 'single' ? 'Single Out' : 'Double Out'} · First to ${s.targetLegs} ${s.targetLegs === 1 ? 'Leg' : 'Legs'}`;

    let photos = new Map();
    async function loadPhotos(db) {
        try {
            const { data } = await db.from('players').select('name, avatar_url');
            photos = new Map((data || []).map(p => [p.name, p.avatar_url]));
        } catch (e) { /* initials instead */ }
    }

    async function loadGames(db) {
        const { data, error } = await db.from('live_game').select('id, role, state, updated_at').not('state', 'is', null);
        if (error) throw error;
        return (data || []).filter(r => r.state && r.state.pNames && Date.now() - Date.parse(r.updated_at) < STALE_MS)
            .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    }

    // one picture, or both of a doubles team with the next thrower in front
    function faces(s, i) {
        const names = team(s, i), front = nextOf(s, i);
        const one = (n, cls) => {
            const url = photos.get(n);
            return `<span class="lv-av ${cls}">${url ? `<img src="${esc(url)}" alt="">` : esc(String(n || '?').slice(0, 2).toUpperCase())}</span>`;
        };
        return `<span class="lv-avs${names.length > 1 ? ' lv-avs--team' : ''}">${one(names[front], 'lv-av--front')}${names.length > 1 ? one(names[1 - front], 'lv-av--back') : ''}</span>`;
    }

    function legBars(s, i) {
        const won = s.legScore[i];
        return `<span class="lv-legs" role="img" aria-label="${won} von ${s.targetLegs} Legs gewonnen">${Array.from({ length: s.targetLegs }, (_, k) => `<i${k < won ? ' class="is-won"' : ''}></i>`).join('')}</span>`;
    }

    // ════════ START PAGE ════════
    function homeCard(row, no, big) {
        const s = row.state;
        const side = i => {
            const up = s.currentIdx === i;
            const who = up && isDoubles(s) ? `${thrower(s, i)} wirft` : 'am Wurf';
            return `<span class="lv-row${up ? ' is-up' : ''}">
                    ${faces(s, i)}
                    <span class="lv-row-main">
                        <span class="lv-name">${esc(s.pNames[i])}</span>
                        <span class="lv-row-sub">${legBars(s, i)}${big && avgOf(s, i) != null ? `<span>Ø ${de(avgOf(s, i))}</span>` : ''}${up ? `<b class="lv-up">${esc(who)}</b>` : ''}</span>
                    </span>
                    <span class="lv-score">${esc(s.scores[i])}</span>
                </span>`;
        };
        const i = s.currentIdx;
        const last = lastOnes(s, i, 3), co = route(s, i);
        const foot = big ? `<span class="lv-foot">
                <span>${last.length ? `Zuletzt <b>${last.map(esc).join(' · ')}</b>` : 'Noch keine Aufnahme'}</span>
                ${co ? `<span class="lv-co">${co.split(' ').map(esc).join(' · ')}</span>` : ''}
            </span>` : '';
        return `<a class="lv-card${big ? ' lv-card--big' : ''}" href="spectator.html?id=${encodeURIComponent(row.id)}">
                <span class="lv-card-head"><span>Board ${no} · ${isDoubles(s) ? 'Doppel, ' : ''}${esc(s.startScore || 501)}</span><b>Zuschauen ›</b></span>
                ${side(0)}${side(1)}${foot}
            </a>`;
    }

    // Fills `box` and keeps it current while the page can be seen
    function home(box, db) {
        let timer = null, photosAt = 0;
        async function tick() {
            clearTimeout(timer);
            let count = 0;
            if (document.visibilityState === 'visible') {
                try {
                    const games = (await loadGames(db)).filter(r => r.role === 'ipad');
                    count = games.length;
                    if (count && Date.now() - photosAt > 10 * 60 * 1000) { await loadPhotos(db); photosAt = Date.now(); }
                    box.hidden = !count;
                    const html = count ? `<h2 class="lv-title"><i aria-hidden="true"></i>Jetzt live<span>${count} ${count === 1 ? 'Board' : 'Boards'}</span></h2>
                        <div class="lv-cards">${games.map((g, k) => homeCard(g, k + 1, k === 0)).join('')}</div>` : '';
                    if (box._html !== html) { box._html = html; box.innerHTML = html; }
                } catch (e) { console.warn('Live-Spiele nicht geladen:', e && e.message ? e.message : e); }
            }
            // look often while something is running, rarely otherwise
            timer = setTimeout(tick, count ? 6000 : 30000);
        }
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
        tick();
    }

    // ════════ ONE GAME (spectator.html) ════════
    // The page is built once and then only updated, so that opening and closing
    // of the tiles stays a movement instead of a jump.
    function watch(root, db, gameId) {
        root.innerHTML = `
            <header class="lv-head">
                <div><h1 data-f="title">Live</h1><p data-f="sub"></p></div>
                <div class="lv-boards" data-f="boards"></div>
            </header>
            <p class="lv-wait" data-f="wait">Spiel wird geladen …</p>
            <div data-f="game" hidden>
                <div class="lv-tiles">${[0, 1].map(i => `
                    <section class="lv-tile" data-tile="${i}">
                        <div class="lv-tile-top">
                            <span data-f="faces"></span>
                            <span class="lv-tile-name">
                                <strong data-f="name"></strong>
                                <span class="lv-tile-sub"><span data-f="legs"></span><b class="lv-up" data-f="up">am Wurf</b></span>
                            </span>
                            <span class="lv-tile-avg">Average<b data-f="avgTop"></b></span>
                        </div>
                        <div class="lv-tile-score" data-f="score"></div>
                        <div class="lv-more"><div class="lv-more-in">
                            <div class="lv-nums"><span>Average <b data-f="avg"></b></span><span>First 9 <b data-f="f9"></b></span><span>Darts <b data-f="darts"></b></span></div>
                            <div class="lv-hint"><span data-f="hintLabel"></span><b data-f="hint"></b></div>
                        </div></div>
                        <div class="lv-bar"><span data-f="barLabel"></span><b data-f="bar"></b></div>
                    </section>`).join('')}
                </div>
                <section class="lv-hist" aria-labelledby="lv-hist-h">
                    <h2 id="lv-hist-h" data-f="histTitle">Verlauf</h2>
                    <div data-f="hist"></div>
                </section>
                <p class="lv-stamp" data-f="stamp"></p>
            </div>`;

        const $ = (name, scope) => (scope || root).querySelector(`[data-f="${name}"]`);
        const set = (el, html) => { if (el && el._html !== html) { el._html = html; el.innerHTML = html; } };
        let timer = null, tournament = { id: null, name: '' }, photosLoaded = false;

        function tile(s, i) {
            const el = root.querySelector(`[data-tile="${i}"]`);
            const up = s.currentIdx === i;
            const co = route(s, i), last = lastOnes(s, i, 3);
            el.classList.toggle('is-up', up);
            el.setAttribute('aria-label', `${s.pNames[i]}, ${s.scores[i]} Rest${up ? ', am Wurf' : ''}`);
            set($('faces', el), faces(s, i));
            set($('name', el), esc(s.pNames[i]));
            set($('legs', el), legBars(s, i));
            set($('up', el), esc(isDoubles(s) ? `${thrower(s, i)} wirft` : 'am Wurf'));
            set($('score', el), esc(s.scores[i]));
            set($('avgTop', el), de(avgOf(s, i)));
            set($('avg', el), de(avgOf(s, i)));
            set($('f9', el), de(first9(s, i)));
            set($('darts', el), String(history(s, i).length * 3));
            set($('hintLabel', el), co ? 'Checkout' : 'Letzte Aufnahmen');
            set($('hint', el), co ? co.split(' ').map(esc).join(' · ') : (last.length ? last.map(esc).join(' · ') : '–'));
            // PC: one line under the score
            const barCo = up && co;
            set($('barLabel', el), barCo ? 'Checkout' : 'Letzte Aufnahme');
            set($('bar', el), barCo ? co.split(' ').map(esc).join(' · ') : (last.length ? esc(last[last.length - 1]) : '–'));
        }

        function historyTables(s) {
            const h = [history(s, 0), history(s, 1)];
            const n = Math.max(h[0].length, h[1].length);
            if (!n) return '<p class="lv-none">Noch keine Aufnahme in diesem Leg.</p>';
            const start = s.startScore || 501;
            const rests = h.map(list => { let r = start; return list.map(v => (r -= points(v))); });
            const val = (i, k) => k < h[i].length ? (h[i][k] === 'BUST' ? '<b class="is-bust">Bust</b>' : `<b class="${h[i][k] === 26 ? 'is-bust' : ''}">${esc(h[i][k])}</b>`) : '';
            const rest = (i, k) => k < h[i].length ? rests[i][k] : '';
            const nrs = Array.from({ length: n }, (_, k) => k);
            // phone: newest on top, both sides mirrored around the visit number
            const phone = `<table class="lv-table lv-table--phone">
                <thead><tr><th scope="col">${esc(s.pNames[0])}</th><th scope="col">Rest</th><th scope="col">Nr.</th><th scope="col">Rest</th><th scope="col">${esc(s.pNames[1])}</th></tr></thead>
                <tbody>${nrs.slice().reverse().map(k => `<tr><td>${val(0, k)}</td><td>${rest(0, k)}</td><td>${k + 1}</td><td>${rest(1, k)}</td><td>${val(1, k)}</td></tr>`).join('')}</tbody></table>`;
            // PC: one line per side, the last nine visits side by side
            const shown = nrs.slice(-9);
            const wide = `<table class="lv-table lv-table--wide">
                <thead><tr><th scope="col">Aufnahme</th>${shown.map(k => `<th scope="col">${k + 1}</th>`).join('')}</tr></thead>
                <tbody>${[0, 1].map(i => `<tr><th scope="row">${esc(s.pNames[i])}</th>${shown.map(k => `<td>${val(i, k)}${k < h[i].length ? ` <span>→ ${rest(i, k)}</span>` : ''}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
            return phone + wide;
        }

        function show(s) {
            $('wait').hidden = !!s;
            $('game').hidden = !s;
            if (!s) {
                set($('wait'), 'Dieses Spiel läuft nicht mehr. <a href="index.html">Zur Startseite</a>');
                set($('title'), 'Live');
                set($('sub'), '');
                return;
            }
            const leg = (s.legScore[0] || 0) + (s.legScore[1] || 0) + 1;
            set($('title'), esc(tournament.id && tournament.id === s.tournId && tournament.name ? tournament.name : 'Live'));
            set($('sub'), esc(`${isDoubles(s) ? 'Doppel · ' : ''}${setupText(s)}`));
            tile(s, 0); tile(s, 1);
            set($('histTitle'), `Verlauf, Leg ${leg}`);
            set($('hist'), historyTables(s));
        }

        async function poll() {
            clearTimeout(timer);
            try {
                const games = await loadGames(db);
                const row = games.find(g => String(g.id) === String(gameId));
                const s = row ? row.state : null;
                if (s && !photosLoaded) { await loadPhotos(db); photosLoaded = true; }
                if (s && s.tournId && tournament.id !== s.tournId) {
                    const { data } = await db.from('tournaments').select('name').eq('id', s.tournId).maybeSingle();
                    tournament = { id: s.tournId, name: data ? data.name : '' };
                }
                show(s);
                // the other running boards
                const boards = games.filter(g => g.role === 'ipad' || String(g.id) === String(gameId));
                set($('boards'), (boards.length > 1 ? boards.map((g, k) => `<a href="spectator.html?id=${encodeURIComponent(g.id)}"${String(g.id) === String(gameId) ? ' aria-current="page"' : ''}>Board ${k + 1}${isDoubles(g.state) ? ' · Doppel' : ''}</a>`).join('') : '')
                    + (s ? '<span class="lv-badge"><i aria-hidden="true"></i>LIVE</span>' : ''));
                if (s) set($('stamp'), `Zuletzt aktualisiert: ${new Date(row.updated_at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`);
            } catch (e) {
                console.warn('Live-Spiel nicht geladen:', e && e.message ? e.message : e);
            }
            timer = setTimeout(poll, document.visibilityState === 'visible' ? 3500 : 20000);
        }
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') poll(); });
        poll();
    }

    return { home, watch };
})();
window.FcLive = FcLive;
