// ── GAME SETUP (PC, TABLET AND PHONE) ──
// From 1024px the setup screen of game.html becomes two columns: "Spielmodus"
// and "Gegner" on the left, a summary with the start button on the right.
// Below 1024px (mobile.css) the same controls stack in one column, "Gegner"
// first, with a switch between members and guests and a bar with the start
// button above the menu.
// The original controls (selects, opponent buttons, start button) stay in the
// page and keep doing the work; this file only draws the new controls and
// passes every click on to them.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmtAvg = v => (v && Number(v) > 0) ? Number(v).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : '–';
    const initials = name => esc(String(name || '?').replace(/^[^A-Za-zÄÖÜäöü0-9]+/, '').slice(0, 2).toUpperCase() || '?');

    const SINGLES = ['p1-select', 'p2-select'];
    const DOUBLES = ['t1p1-select', 't1p2-select', 't2p1-select', 't2p2-select'];
    const SLOT_LABEL = {
        'p1-select': 'Spieler 1', 'p2-select': 'Spieler 2',
        't1p1-select': 'Team 1', 't1p2-select': 'Team 1',
        't2p1-select': 'Team 2', 't2p2-select': 'Team 2'
    };

    let built = false;
    let activeSlot = 'p2-select';
    let search = '';
    let ptab = 'members';       // phone and tablet: members or guests in the list
    let meDefaulted = false;

    function me() {
        try { const raw = fcGetUser(); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
    }
    function allPlayers() { return (typeof players !== 'undefined' && Array.isArray(players)) ? players : []; }
    function byName(name) { return allPlayers().find(p => p.name === name); }

    function oppType() {
        if ($('opp-bot').classList.contains('game-type-btn--active')) return 'bot';
        if ($('opp-online').classList.contains('game-type-btn--active')) return 'online';
        return 'member';
    }
    function isDoubles() { return typeof gameState !== 'undefined' && gameState.gameType === 'doubles'; }
    function tab() { const o = oppType(); return o === 'member' && isDoubles() ? 'doubles' : o; }
    function slots() { return isDoubles() ? DOUBLES : SINGLES; }
    function isOfficial() { return $('game-official-btn').classList.contains('game-type-btn--active'); }

    function avatar(p, name, cls) {
        const url = p && p.avatar_url;
        return `<span class="gd-av ${cls || ''}">${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : initials(name)}</span>`;
    }

    // Writes player names into the hidden selects. The page's own
    // refreshGameDropdowns() hides names taken by another select, so every
    // select gets the full list first, then the values, then the refresh.
    function setSlots(values) {
        const sorted = [...allPlayers()].sort((a, b) => a.name.localeCompare(b.name, 'de'));
        const opts = sorted.map(p => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join('');
        Object.keys(values).forEach(id => { $(id).innerHTML = opts; });
        Object.keys(values).forEach(id => { $(id).value = values[id]; });
        if (typeof refreshGameDropdowns === 'function') refreshGameDropdowns();
    }

    function pick(name) {
        const ids = slots();
        const current = {};
        ids.forEach(id => { current[id] = $(id).value; });
        const holder = ids.find(id => current[id] === name);
        if (holder === activeSlot) return;
        const values = Object.assign({}, current);
        if (holder) values[holder] = current[activeSlot];  // swap places
        values[activeSlot] = name;
        setSlots(values);
        // move on to the next slot so picking a whole game is a few clicks
        const i = ids.indexOf(activeSlot);
        activeSlot = ids[(i + 1) % ids.length];
        render();
    }

    // ── BUILD ──
    function build() {
        if (built) return;
        built = true;
        const view = $('setup-view');
        const left = view.querySelector('.setup-col-left');

        const mode = document.createElement('section');
        mode.className = 'gd gd-card gd-mode';
        mode.setAttribute('aria-labelledby', 'gd-mode-h');
        mode.innerHTML = `
            <h2 id="gd-mode-h">Spielmodus</h2>
            <div class="gd-groups">
                <div class="gd-group"><span id="gd-l-start">Startpunkte</span><div class="gd-seg" role="group" aria-labelledby="gd-l-start" data-select="start-score-select"></div></div>
                <div class="gd-group"><span id="gd-l-co">Check-out</span><div class="gd-seg" role="group" aria-labelledby="gd-l-co" data-select="checkout-mode-select"></div></div>
                <div class="gd-group"><span id="gd-l-legs">Legs zum Sieg</span><div class="gd-seg" role="group" aria-labelledby="gd-l-legs" data-select="legs-to-win-select"></div></div>
            </div>
            <label class="gd-official" id="gd-official">
                <input type="checkbox" id="gd-official-box">
                <span><strong>Offizielles Spiel</strong> zählt für Rangliste und Statistik. Ohne Haken ist es ein Spaßspiel.</span>
            </label>`;
        view.insertBefore(mode, left);

        const head = document.createElement('div');
        head.className = 'gd gd-opp-head';
        head.innerHTML = `
            <h2 id="gd-opp-h">Gegner</h2>
            <div class="gd-seg" role="group" aria-labelledby="gd-opp-h" id="gd-tabs">
                <button type="button" data-tab="member">Mitglied</button>
                <button type="button" data-tab="bot">Training</button>
                <button type="button" data-tab="online">Online</button>
                <button type="button" data-tab="doubles">Doppel</button>
            </div>`;
        left.insertBefore(head, left.firstChild);

        const picker = document.createElement('div');
        picker.className = 'gd gd-picker';
        picker.id = 'gd-picker';
        picker.innerHTML = `
            <div class="gd-slots" id="gd-slots"></div>
            <label class="gd-search-label" for="gd-search">Spieler suchen</label>
            <div class="gd-find">
                <div class="gd-ptab" role="group" aria-label="Spieler" id="gd-ptab">
                    <button type="button" data-ptab="members" aria-pressed="true">Mitglieder <span id="gd-n-members"></span></button>
                    <button type="button" data-ptab="guests" aria-pressed="false">Gäste <span id="gd-n-guests"></span></button>
                </div>
                <input id="gd-search" class="gd-search" type="search" placeholder="Name eingeben" autocomplete="off">
            </div>
            <div class="gd-players" id="gd-players"></div>`;
        left.insertBefore(picker, $('training-config'));

        const sum = document.createElement('aside');
        sum.className = 'gd gd-summary-wrap';
        sum.setAttribute('aria-label', 'Zusammenfassung');
        sum.innerHTML = `
            <section class="gd-summary">
                <div class="gd-sum-banner" id="gd-sum-banner" aria-hidden="true"></div>
                <div class="gd-sum-kicker">Dein Spiel</div>
                <div class="gd-sum-vs" id="gd-sum-vs"></div>
                <dl class="gd-sum-rows" id="gd-sum-rows"></dl>
                <div class="gd-bar"><strong id="gd-bar-vs"></strong><small id="gd-bar-sub"></small></div>
                <button type="button" class="gd-start" id="gd-start">Spiel starten</button>
            </section>
            <p class="gd-hint">Im Spiel kannst du Punkte auch tippen: Zahl eingeben und mit Enter bestätigen.</p>`;
        view.appendChild(sum);

        // ── EVENTS ──
        mode.addEventListener('click', e => {
            const b = e.target.closest('.gd-seg button');
            if (!b) return;
            const sel = $(b.parentElement.dataset.select);
            sel.value = b.dataset.value;
            sel.dispatchEvent(new Event('change', { bubbles: true }));
            render();
        });
        $('gd-official-box').addEventListener('change', e => { setGameMode(e.target.checked); render(); });

        $('gd-tabs').addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            const t = b.dataset.tab;
            if (t === 'doubles') { setOpponentType('member'); setGameType('doubles'); activeSlot = 't1p1-select'; }
            else {
                setOpponentType(t);
                if (t === 'member') { setGameType('singles'); activeSlot = 'p2-select'; }
            }
            render();
        });

        $('gd-slots').addEventListener('click', e => {
            const b = e.target.closest('[data-slot]');
            if (!b) return;
            activeSlot = b.dataset.slot;
            render();
            $('gd-search').focus();
        });
        $('gd-players').addEventListener('click', e => {
            const b = e.target.closest('[data-name]');
            if (b) pick(b.dataset.name);
        });
        $('gd-search').addEventListener('input', e => { search = e.target.value.trim().toLowerCase(); renderPlayers(); });
        $('gd-ptab').addEventListener('click', e => {
            const b = e.target.closest('[data-ptab]');
            if (!b || b.dataset.ptab === ptab) return;
            ptab = b.dataset.ptab;
            renderPlayers();
        });
        $('gd-search').addEventListener('keydown', e => {
            if (e.key !== 'Enter') return;
            const first = $('gd-players').querySelector('[data-name]');
            if (first) { pick(first.dataset.name); e.target.select(); }
        });

        $('gd-start').addEventListener('click', () => onStartButtonClick());

        // The page's own code switches tabs (deep links), fills the selects
        // once players are loaded and updates the bot and online pickers:
        // redraw whenever any of that happens.
        const mo = new MutationObserver(() => schedule());
        ['opp-member', 'opp-bot', 'opp-online', 'type-singles', 'type-doubles', 'game-official-btn', 'bot-mode-custom', 'bot-mode-member', 'start-game-btn']
            .forEach(id => mo.observe($(id), { attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true }));
        mo.observe($('p1-select'), { childList: true });
        mo.observe($('online-waiting-panel'), { attributes: true, attributeFilter: ['style'] });
        view.addEventListener('change', schedule);
        view.addEventListener('input', schedule);
        view.addEventListener('click', schedule);
    }

    let pending = false;
    function schedule() {
        if (pending) return;
        pending = true;
        requestAnimationFrame(() => { pending = false; render(); });
    }

    // ── RENDER ──
    function renderMode() {
        document.querySelectorAll('.gd-mode .gd-seg').forEach(seg => {
            const sel = $(seg.dataset.select);
            const label = o => {
                if (sel.id === 'checkout-mode-select') return o.value === 'double' ? 'Double' : o.value === 'single' ? 'Single' : o.text;
                if (sel.id === 'legs-to-win-select') return o.value;
                return o.text;
            };
            const html = [...sel.options].map(o =>
                `<button type="button" data-value="${esc(o.value)}" aria-pressed="${o.value === sel.value}">${esc(label(o))}</button>`).join('');
            if (seg.innerHTML !== html) seg.innerHTML = html;
        });
        $('gd-official-box').checked = isOfficial();
        $('gd-official').hidden = oppType() !== 'member';
    }

    function renderTabs() {
        const t = tab();
        $('gd-tabs').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === t)));
        $('gd-picker').hidden = oppType() !== 'member';
    }

    function renderSlots() {
        const ids = slots();
        if (!ids.includes(activeSlot)) activeSlot = ids[ids.length - 1];
        const slot = id => {
            const name = $(id).value;
            const p = byName(name);
            return `<button type="button" class="gd-slot" data-slot="${id}" aria-pressed="${id === activeSlot}">
                ${avatar(p, name)}
                <span><small>${SLOT_LABEL[id]}</small><strong>${esc(name || 'Auswählen')}</strong></span>
            </button>`;
        };
        $('gd-slots').className = 'gd-slots' + (isDoubles() ? ' gd-slots--doubles' : '');
        $('gd-slots').innerHTML = isDoubles()
            ? `<div class="gd-team">${slot('t1p1-select')}${slot('t1p2-select')}</div><span class="gd-vs">vs</span><div class="gd-team">${slot('t2p1-select')}${slot('t2p2-select')}</div>`
            : `${slot('p1-select')}<span class="gd-vs">vs</span>${slot('p2-select')}`;
    }

    function renderPlayers() {
        const ids = slots();
        const taken = {};
        ids.forEach((id, i) => { const v = $(id).value; if (v) taken[v] = id; });
        // phone and tablet: members or guests, as the switch says
        const split = !mq.matches;
        const all = allPlayers();
        $('gd-n-members').textContent = all.filter(p => p.isMember).length;
        $('gd-n-guests').textContent = all.filter(p => !p.isMember).length;
        $('gd-ptab').querySelectorAll('[data-ptab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ptab === ptab)));
        $('gd-search').placeholder = split ? (ptab === 'guests' ? 'Gast suchen' : 'Mitglied suchen') : 'Name eingeben';
        const list = [...all]
            .filter(p => !split || (ptab === 'guests' ? !p.isMember : p.isMember))
            .filter(p => !search || p.name.toLowerCase().includes(search))
            .sort((a, b) => (b.isMember - a.isMember) || a.name.localeCompare(b.name, 'de'));
        if (list.length === 0) {
            const other = split && search ? all.filter(p => (ptab === 'guests' ? p.isMember : !p.isMember) && p.name.toLowerCase().includes(search)).length : 0;
            $('gd-players').innerHTML = `<p class="gd-empty">${!all.length ? 'Spieler werden geladen …'
                : other ? `Kein Treffer hier, ${other} bei den ${ptab === 'guests' ? 'Mitgliedern' : 'Gästen'}.`
                : split && !search ? (ptab === 'guests' ? 'Keine Gäste angelegt.' : 'Keine Mitglieder.') : 'Kein Spieler mit diesem Namen.'}</p>`;
            return;
        }
        $('gd-players').innerHTML = list.map(p => {
            const slot = taken[p.name];
            const isActive = slot === activeSlot;
            return `<button type="button" class="gd-player${slot ? ' is-taken' : ''}${isActive ? ' is-active' : ''}" data-name="${esc(p.name)}">
                ${avatar(p, p.name)}
                <span><strong>${esc(p.name)}</strong><small>${p.isMember ? 'Ø ' + fmtAvg(p.stats && p.stats.avgGame) : 'Gast'}</small></span>
                ${slot ? `<em>${SLOT_LABEL[slot].replace('Spieler ', 'S')}</em>` : ''}
            </button>`;
        }).join('');
    }

    function side(p, name, sub) {
        return `<div class="gd-sum-side">${avatar(p, name, 'gd-av--lg')}<strong>${esc(name || '–')}</strong><small>${esc(sub || '')}</small></div>`;
    }
    function teamSide(a, b) {
        return `<div class="gd-sum-side"><span class="gd-pair">${avatar(byName(a), a, 'gd-av--md')}${avatar(byName(b), b, 'gd-av--md')}</span><strong>${esc(a)}</strong><strong>${esc(b)}</strong></div>`;
    }

    // picture of the kind of game on top of the summary (img/play, img/training)
    const OPP_IMG = { member: 'img/play/member.jpg', doubles: 'img/play/member.jpg', bot: 'img/training/bot.jpg', online: 'img/play/online.jpg' };
    function renderSummary() {
        const o = oppType();
        const bn = $('gd-sum-banner');
        if (bn) { const src = OPP_IMG[tab()] || OPP_IMG.member; if (bn.dataset.src !== src) { bn.dataset.src = src; bn.style.backgroundImage = `url('${src}')`; } }
        const user = me();
        const mine = user && allPlayers().find(p => p.id === user.player_id);
        let vs = '';
        if (o === 'member' && isDoubles()) {
            vs = teamSide($('t1p1-select').value, $('t1p2-select').value) + '<span class="gd-sum-x">vs</span>' + teamSide($('t2p1-select').value, $('t2p2-select').value);
        } else if (o === 'member') {
            const a = $('p1-select').value, b = $('p2-select').value, pa = byName(a), pb = byName(b);
            vs = side(pa, a, pa && pa.isMember ? 'Ø ' + fmtAvg(pa.stats.avgGame) : '') + '<span class="gd-sum-x">vs</span>' + side(pb, b, pb && pb.isMember ? 'Ø ' + fmtAvg(pb.stats.avgGame) : '');
        } else if (o === 'bot') {
            const likeMember = $('bot-mode-member').classList.contains('game-type-btn--active');
            const memberName = typeof selectedBotMemberName !== 'undefined' ? selectedBotMemberName : null;
            const sub = likeMember ? (memberName ? 'spielt wie ' + memberName : 'Mitglied wählen') : 'Ø ' + ($('bot-target-avg-input').value || '–');
            vs = side(mine, mine ? mine.name : (user ? user.username : ''), mine ? 'Ø ' + fmtAvg(mine.stats.avgGame) : '') + '<span class="gd-sum-x">vs</span>' +
                 `<div class="gd-sum-side"><span class="gd-av gd-av--lg gd-av--bot">${typeof botImgHtml === 'function' ? botImgHtml('App') : 'App'}</span><strong>Training</strong><small>${esc(sub)}</small></div>`;
        } else {
            const inv = typeof selectedOnlineInviteeName !== 'undefined' ? selectedOnlineInviteeName : null;
            const pi = inv ? byName(inv) : null;
            vs = side(mine, mine ? mine.name : (user ? user.username : ''), mine ? 'Ø ' + fmtAvg(mine.stats.avgGame) : '') + '<span class="gd-sum-x">vs</span>' +
                 (inv ? side(pi, inv, 'online') : `<div class="gd-sum-side"><span class="gd-av gd-av--lg gd-av--open">?</span><strong>Noch offen</strong><small>Mitglied links wählen</small></div>`);
        }
        $('gd-sum-vs').innerHTML = vs;

        const startTxt = $('start-score-select').value;
        const co = $('checkout-mode-select').value === 'double' ? 'Double Out' : 'Single Out';
        const legs = parseInt($('legs-to-win-select').value, 10);
        const rows = [
            ['Modus', `${startTxt}, ${co}`],
            ['Länge', `First to ${legs} ${legs === 1 ? 'Leg' : 'Legs'}`],
            ['Spielart', o === 'member' ? (isDoubles() ? 'Doppel' : 'Einzel') : o === 'bot' ? 'Training gegen die App' : 'Online-Fernduell']
        ];
        if (o === 'member') rows.push(['Wertung', isOfficial() ? 'Offiziell' : 'Spaßspiel']);
        $('gd-sum-rows').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');

        // phone and tablet: one line with who plays, one with how
        const meName = mine ? mine.name : (user ? user.username : '');
        let who;
        if (o === 'member' && isDoubles()) who = `${$('t1p1-select').value} & ${$('t1p2-select').value} vs ${$('t2p1-select').value} & ${$('t2p2-select').value}`;
        else if (o === 'member') who = `${$('p1-select').value || '–'} vs ${$('p2-select').value || '–'}`;
        else if (o === 'bot') who = `${meName} vs Training`;
        else who = `${meName} vs ${(typeof selectedOnlineInviteeName !== 'undefined' && selectedOnlineInviteeName) || 'Gegner wählen'}`;
        $('gd-bar-vs').textContent = who;
        $('gd-bar-sub').textContent = `${startTxt}, ${co}, First to ${legs} ${legs === 1 ? 'Leg' : 'Legs'}${o === 'member' ? (isOfficial() ? ', offiziell' : ', Spaßspiel') : o === 'bot' ? ', Training' : ', online'}`;

        const btn = $('gd-start');
        btn.textContent = $('start-game-btn').textContent.trim() || 'Spiel starten';
        btn.hidden = $('online-waiting-panel').style.display !== 'none' && o === 'online';
    }

    function render() {
        if (!built) return;
        // Default: you are player 1, once the player list is there
        if (!meDefaulted && allPlayers().length) {
            meDefaulted = true;
            const user = me();
            const mine = user && allPlayers().find(p => p.id === user.player_id);
            if (mine && $('p1-select').value !== mine.name) {
                const p2 = $('p2-select').value === mine.name ? $('p1-select').value : $('p2-select').value;
                setSlots({ 'p1-select': mine.name, 'p2-select': p2 });
            }
        }
        // Doubles start with the same name in every slot: fill four different
        // players (you first, then your singles opponent, then A to Z)
        if (isDoubles() && allPlayers().length >= 4) {
            const vals = DOUBLES.map(id => $(id).value);
            if (new Set(vals).size < 4) {
                const user = me();
                const mine = user && allPlayers().find(p => p.id === user.player_id);
                const order = [mine && mine.name, $('p2-select').value, $('p1-select').value,
                    ...[...allPlayers()].sort((a, b) => (b.isMember - a.isMember) || a.name.localeCompare(b.name, 'de')).map(p => p.name)];
                const picked = [...new Set(order.filter(Boolean))].slice(0, 4);
                const values = {};
                DOUBLES.forEach((id, i) => { values[id] = picked[i]; });
                setSlots(values);
                activeSlot = 't1p2-select';
            }
        }
        renderMode();
        renderTabs();
        if (oppType() === 'member') { renderSlots(); renderPlayers(); }
        renderSummary();
    }

    function apply() {
        document.documentElement.classList.add('fc-gd');
        build();
        render();
    }

    function init() {
        if (!$('setup-view') || new URLSearchParams(location.search).get('tournament_match_id')) return;
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();

// ── RUNNING GAME (PC, TABLET AND PHONE) ──
// Phones and tablets (mobile.css) show the same parts without the current
// visit and the live board: typed in with the keypad, the visit is entered
// as a whole. The phone shows the checkout as a strip above the keypad.
// The running X01 game in the layout of the design: both players as large
// cards (the player who is up in the dark hero colour), the current visit
// from Autodarts, the history of the leg as a table and a keypad on the
// right. Everything is drawn from gameState after the page's own
// refreshDisplay() and updateInputPreview(); every button calls the page's
// own functions (pressKey, quickScore, submitTurn, undoMove, ...).
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const de = (v, d) => Number(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
    const QUICK = [26, 41, 45, 60, 81, 85, 100, 140];

    // Profile picture next to the name: initials when there is none, both
    // players of a team in doubles, the bot's own picture for the training bot
    function face(nm) {
        const list = (typeof players !== 'undefined' && Array.isArray(players)) ? players : [];
        const p = list.find(x => x.name === nm);
        if (!p && gameState.opponentType === 'bot' && nm !== gameState.pNames[0]) return `<span class="gd-face gd-face--bot">${typeof botImgHtml === 'function' ? botImgHtml('App') : 'App'}</span>`;
        const ini = esc(String(nm || '?').replace(/^[^A-Za-zÄÖÜäöü0-9]+/, '').slice(0, 2).toUpperCase() || '?');
        return `<span class="gd-face">${p && p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="" loading="lazy">` : ini}</span>`;
    }
    function faces(i) {
        const team = gameState.gameType === 'doubles' ? (gameState.teamPlayers[i] || []) : [gameState.pNames[i]];
        return `<span class="gd-faces">${team.map(face).join('')}</span>`;
    }

    // Doppel: whoever throws next for the team stands in front (with the yellow
    // ring while the team is up); after the visit the two change places
    const front = [null, null], swappedAt = [0, 0];
    function stage(i) {
        const team = gameState.teamPlayers[i] || [];
        const f = gameState.teamPlayerIdx[i] || 0;
        const now = Date.now();
        if (front[i] !== null && front[i] !== team[f]) swappedAt[i] = now;
        front[i] = team[f];
        const age = now - swappedAt[i];
        // the cards are drawn again on every change: the movement carries on where it was
        const moving = age < 450 ? ` is-swapped" style="animation-delay:-${age}ms` : '';
        return `<div class="gd-stage">${team.map((nm, k) => face(nm).replace('class="gd-face"',
            `class="gd-face gd-face--${k === f ? 'front' : 'back'}${moving}"`)).join('')}</div>`;
    }
    // average of one player of a doubles team (gameState.stats: 0, 1 = team 1; 2, 3 = team 2)
    function playerAvg(i, k) {
        const st = gameState.stats[i * 2 + k];
        return st && st.dartsThrown ? de(st.totalPoints / (st.dartsThrown / 3), 1) : '–';
    }
    const thrower = i => gameState.gameType === 'doubles'
        ? (gameState.teamPlayers[i] || [])[gameState.teamPlayerIdx[i]] || name(i) : name(i);

    // Doppel: the order of this leg, the player at the oche marked
    function renderOrder() {
        const el = $('gd-order');
        if (!el) return;
        const order = gameState.legOrder;
        el.hidden = gameState.gameType !== 'doubles' || !order || order.length !== 4;
        el.innerHTML = el.hidden ? '' : order.map(([t, k]) => {
            const on = t === gameState.currentIdx && k === gameState.teamPlayerIdx[t];
            return `<li${on ? ' class="is-up" aria-current="step"' : ''}>${esc(gameState.teamPlayers[t][k])}</li>`;
        }).join('');
    }

    let built = false;
    let visit = { darts: [], sum: 0, bust: false };

    function build() {
        if (built) return;
        built = true;

        // header: title, details, undo and exit
        const inner = document.querySelector('#nav-game-active .nav-inner--game');
        const head = document.createElement('div');
        head.className = 'gd gd-ghead';
        head.innerHTML = `<h1 id="gd-gtitle"></h1><span id="gd-gsub"></span>`;
        inner.insertBefore(head, inner.firstChild);
        const undo = document.createElement('button');
        undo.type = 'button';
        undo.className = 'gd gd-hbtn';
        undo.id = 'gd-undo';
        undo.setAttribute('aria-label', 'Rückgängig');
        undo.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg><span>Rückgängig</span>';
        undo.addEventListener('click', () => undoMove());
        const exit = inner.querySelector('.btn-exit');
        exit.setAttribute('aria-label', 'Spiel beenden');
        exit.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg><span>Spiel beenden</span>';
        inner.insertBefore(undo, exit);

        // left: cards, current visit, history
        const left = document.querySelector('#active-game-view .game-left');
        const play = document.createElement('div');
        play.className = 'gd gd-play';
        play.innerHTML = `
            <div class="gd-cards" id="gd-cards"></div>
            <ol class="gd-order" id="gd-order" aria-label="Wurffolge" hidden></ol>
            <div class="gd-costrip" id="gd-costrip" aria-live="polite"></div>
            <div class="gd-row2">
                <section class="gd-lb" data-liveboard aria-label="Live-Dartscheibe"></section>
                <div class="gd-col">
                    <section class="gd-visit" id="gd-visit" aria-label="Diese Aufnahme"></section>
                    <section class="gd-hist" aria-labelledby="gd-hist-h">
                        <h2 id="gd-hist-h">Verlauf</h2>
                        <div class="gd-hist-table" id="gd-hist"></div>
                    </section>
                </div>
            </div>`;
        left.insertBefore(play, left.firstChild);
        if (window.FcLiveBoard) FcLiveBoard.refresh();

        // right: keypad
        const pad = document.querySelector('#active-game-view .input-pad');
        const gpad = document.createElement('div');
        gpad.className = 'gd gd-pad';
        gpad.innerHTML = `
            <label class="gd-pad-label" id="gd-pad-label">Punkte</label>
            <div class="gd-pad-input" id="gd-pad-input" aria-live="polite"><span id="gd-pad-equiv"></span><strong id="gd-pad-value">0</strong></div>
            <div class="gd-pad-hint">Tippen und <kbd>Enter</kbd>, löschen mit <kbd>⌫</kbd></div>
            <div class="gd-quick" id="gd-quick">${QUICK.map(q => `<button type="button" data-quick="${q}">${q}</button>`).join('')}</div>
            <div class="gd-keys">
                ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-key="${n}">${n}</button>`).join('')}
                <button type="button" data-act="mode" id="gd-mode" class="gd-key-soft">Rest</button>
                <button type="button" data-key="0">0</button>
                <button type="button" data-act="clear" class="gd-key-soft" aria-label="Eingabe löschen">⌫</button>
            </div>
            <button type="button" class="gd-submit" data-act="submit">Eintragen</button>`;
        pad.appendChild(gpad);
        gpad.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b || b.disabled) return;
            if (b.dataset.key) pressKey(b.dataset.key);
            else if (b.dataset.quick) quickScore(parseInt(b.dataset.quick, 10));
            else if (b.dataset.act === 'clear') clearInput();
            else if (b.dataset.act === 'mode') toggleInputMode();
            else if (b.dataset.act === 'submit') submitTurn();
            b.blur(); // keep Enter on the keyboard for submitting
        });

        // Ctrl+Z undoes the last visit while a game is running
        document.addEventListener('keydown', e => {
            if (!mq.matches || $('active-game-view').style.display === 'none') return;
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undoMove(); }
        });

        // darts of the current visit, sent by the Autodarts block in game.html
        window.addEventListener('fc-visit', e => {
            visit = e.detail;
            renderVisit();
        });
    }

    function name(i) { return gameState.pNames[i] || ''; }

    function card(i) {
        const up = gameState.currentIdx === i;
        const score = gameState.scores[i];
        const hist = gameState.history[i] || [];
        const turns = hist.filter(v => v !== 'BUST').length;
        const avg = turns ? (gameState.startScore - score) / turns : 0;
        const last = hist.length ? hist[hist.length - 1] : '–';
        const legs = Array.from({ length: gameState.targetLegs }, (_, k) => `<span class="${k < gameState.legScore[i] ? 'is-won' : ''}"></span>`).join('');
        const doubles = gameState.gameType === 'doubles';
        let co = `<span class="gd-pc-none">${score > 170 ? 'Noch kein Checkout möglich' : 'Kein Checkout mit drei Darts'}</span>`;
        if (gameState.mode !== 'double') co = '<span class="gd-pc-none">Single Out</span>';
        else if (score <= 170 && typeof checkouts !== 'undefined' && checkouts[score]) {
            const parts = checkouts[score].split(' ');
            co = `<span class="gd-pc-co-l">Checkout</span>` + parts.map((d, k) => `<span class="gd-chip${k === parts.length - 1 ? ' is-finish' : ''}">${esc(d)}</span>`).join('');
        }
        return `
            <section class="gd-pc${up ? ' is-up' : ''}${doubles ? ' gd-pc--team' : ''}" aria-label="${esc(name(i))}${up ? ', am Wurf: ' + esc(thrower(i)) : ''}">
                ${doubles ? stage(i) : ''}
                <div class="gd-pc-top">
                    <div class="gd-pc-name">${doubles ? '' : faces(i)}<strong>${esc(name(i))}</strong>${up ? '<span class="gd-pc-up">Am Wurf</span>' : ''}${gameState.legStarter === i ? '<span class="gd-pc-starter" title="Hat dieses Leg angeworfen">Anwurf</span>' : ''}</div>
                    <div class="gd-legs" aria-label="${gameState.legScore[i]} ${gameState.legScore[i] === 1 ? 'Leg' : 'Legs'} gewonnen">${legs}</div>
                </div>
                <div class="gd-pc-score">${score}</div>
                <div class="gd-pc-co">${co}</div>
                ${doubles ? `<div class="gd-pc-players">${(gameState.teamPlayers[i] || []).map((nm, k) => `<span>${esc(nm)} Ø ${playerAvg(i, k)}</span>`).join('')}</div>` : ''}
                <div class="gd-pc-stats">
                    <span>Ø <strong>${de(avg, 1)}</strong></span>
                    <span>Darts <strong>${hist.length * 3}</strong></span>
                    <span>Letzte <strong class="${last === 'BUST' ? 'is-bust' : ''}">${last === 'BUST' ? 'Bust' : esc(last)}</strong></span>
                </div>
            </section>`;
    }

    // phone: the checkout of the player who is up, always in the same place
    function renderStrip() {
        const score = gameState.scores[gameState.currentIdx];
        let html = '';
        if (gameState.mode !== 'double') html = '<span class="gd-cs-none">Single Out</span>';
        else if (score <= 170 && typeof checkouts !== 'undefined' && checkouts[score]) {
            const parts = checkouts[score].split(' ');
            html = '<span class="gd-cs-l">Checkout</span>' + parts.map((d, k) => `<span class="gd-cs-chip${k === parts.length - 1 ? ' is-finish' : ''}">${esc(d)}</span>`).join('');
        } else html = `<span class="gd-cs-none">${score > 170 ? 'Noch kein Checkout möglich' : 'Kein Checkout mit drei Darts'}</span>`;
        $('gd-costrip').innerHTML = html;
        $('gd-costrip').classList.toggle('is-on', html.includes('gd-cs-chip'));
    }

    function renderHist() {
        const h0 = gameState.history[0] || [], h1 = gameState.history[1] || [];
        const n = Math.max(h0.length, h1.length);
        const leg = (gameState.legScore[0] || 0) + (gameState.legScore[1] || 0) + 1;
        $('gd-hist-h').textContent = `Verlauf Leg ${leg}`;
        if (n === 0) { $('gd-hist').innerHTML = '<p class="gd-hist-empty">Noch keine Aufnahme in diesem Leg.</p>'; return; }
        const rest = h => { let r = gameState.startScore; return h.map(v => { if (v !== 'BUST') r -= Number(v); return r; }); };
        const r0 = rest(h0), r1 = rest(h1);
        const cell = (h, r, k) => k < h.length
            ? `<span class="${h[k] === 'BUST' ? 'is-bust' : 'is-pts'}">${h[k] === 'BUST' ? 'Bust' : esc(h[k])}</span><span>${r[k]}</span>`
            : '<span></span><span></span>';
        let rows = '';
        for (let k = n - 1; k >= 0; k--) rows += `<div class="gd-hrow"><span class="gd-hn">${k + 1}</span>${cell(h0, r0, k)}${cell(h1, r1, k)}</div>`;
        $('gd-hist').innerHTML = `<div class="gd-hrow gd-hhead"><span>Nr.</span><span>${esc(name(0))}</span><span>Rest</span><span>${esc(name(1))}</span><span>Rest</span></div>${rows}`;
    }

    // Always visible with three slots, so the layout never jumps: empty
    // slots until Autodarts reports darts, the sum and the rest on the right.
    function renderVisit() {
        const box = $('gd-visit');
        box.hidden = false;
        const darts = visit.darts || [];
        const slots = [0, 1, 2].map(k => darts[k]
            ? `<span class="gd-dart">${esc(darts[k].name)}</span>`
            : '<span class="gd-dart is-empty">–</span>').join('');
        const sum = darts.reduce((s, d) => s + d.points, 0);
        const remaining = gameState.scores[gameState.currentIdx];
        let sumTxt = darts.length ? String(sum) : '–';
        let restTxt = darts.length ? (visit.done ? 'eingetragen' : 'Rest ' + (remaining - sum)) : 'Rest ' + remaining;
        if (darts.length && visit.bust) { sumTxt = 'Bust'; restTxt = 'überworfen'; }
        box.innerHTML = `<span class="gd-visit-l">Diese Aufnahme</span>${slots}<strong class="gd-visit-sum${visit.bust && darts.length ? ' is-bust' : ''}">${sumTxt}</strong><span class="gd-visit-rest">${restTxt}</span>`;
    }

    function renderInput() {
        if (!built) return;
        const i = gameState.currentIdx;
        const remainingMode = typeof scoreInputMode !== 'undefined' && scoreInputMode === 'remaining';
        $('gd-pad-label').textContent = gameState.ausbullenActive ? 'Erst ausbullen' : (remainingMode ? `Rest für ${thrower(i)}` : `Punkte für ${thrower(i)}`);
        $('gd-pad-value').textContent = gameState.input || '0';
        $('gd-pad-equiv').textContent = ($('input-preview-equiv') || {}).textContent || '';
        const toggle = $('input-mode-toggle-tablet');
        const showToggle = toggle && toggle.style.display !== 'none';
        const modeBtn = $('gd-mode');
        modeBtn.disabled = !showToggle;
        modeBtn.textContent = remainingMode ? 'Wurf' : 'Rest';
        modeBtn.setAttribute('aria-pressed', String(remainingMode));
        modeBtn.title = showToggle ? (remainingMode ? 'Zurück zur Eingabe der geworfenen Punkte' : 'Stattdessen den Rest eingeben') : 'Ab 170 Rest verfügbar';
        $('gd-quick').querySelectorAll('button').forEach(b => { b.disabled = showToggle && remainingMode; });
        const waiting = !!document.querySelector('.controls--tablet.controls--waiting');
        document.querySelector('.gd-pad').classList.toggle('is-waiting', waiting);
        const undoKey = document.querySelector('.controls--tablet .key-undo');
        $('gd-undo').hidden = !!undoKey && undoKey.style.display === 'none';
    }

    function render() {
        if (!built || typeof gameState === 'undefined' || !gameState.pNames) return;
        const co = gameState.mode === 'double' ? 'Double Out' : 'Single Out';
        $('gd-gtitle').textContent = `${gameState.startScore} ${co}`;
        const legs = gameState.targetLegs;
        const leg = (gameState.legScore[0] || 0) + (gameState.legScore[1] || 0) + 1;
        const kind = gameState.opponentType === 'bot' ? 'Training' : gameState.opponentType === 'online' ? 'Online-Spiel'
            : (gameState.isOfficial === false ? 'Spaßspiel' : 'offizielles Spiel');
        $('gd-gsub').textContent = `First to ${legs} ${legs === 1 ? 'Leg' : 'Legs'}, Leg ${leg}, ${kind}`;
        $('gd-cards').innerHTML = card(0) + card(1);
        renderOrder();
        document.documentElement.classList.toggle('fc-doubles', gameState.gameType === 'doubles');
        renderStrip();
        renderVisit();
        renderHist();
        renderInput();
    }

    function wrap(fnName, after) {
        const orig = window[fnName];
        if (typeof orig !== 'function' || orig.__gd) return;
        const w = function () { const r = orig.apply(this, arguments); try { after(); } catch (e) { console.error(e); } return r; };
        w.__gd = true;
        window[fnName] = w;
    }

    function apply() {
        document.documentElement.classList.add('fc-gp');
        build();
        render();
    }

    function init() {
        if (!$('active-game-view')) return;
        wrap('refreshDisplay', render);
        wrap('updateInputPreview', renderInput);
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
