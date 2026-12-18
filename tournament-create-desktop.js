// ── NEW TOURNAMENT, DESKTOP ──
// From 1024px "Neues Turnier" gets the layout of "Neues Spiel": cards for the
// tournament, the rules, the participants (as tiles) and the doubles teams on
// the left, a summary with the start button on the right.
// The page's own controls and functions keep doing the work (setMode,
// setPairing, setType, participants, teams, createTournament …); this file
// only draws the desktop controls and passes every click on to them.
// Phones and tablets are not touched.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const initials = name => esc(String(name || '?').replace(/^[^A-Za-zÄÖÜäöü0-9]+/, '').slice(0, 2).toUpperCase() || '?');
    const de1 = v => Number(v).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const SVG = d => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    const ICON = {
        swiss:  'M4 6h6v4H4zM4 14h6v4H4zM14 10h6v4h-6zM10 8h2v8h-2M12 12h2',
        ko:     'M4 5h5v4H4zM4 15h5v4H4zM9 7h3v10H9M12 12h4M16 9h4v6h-4z',
        bounty: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 1v5M12 18v5M1 12h5M18 12h5',
        check:  'M5 12l5 5L20 7',
        cal:    'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4',
        search: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M21 21l-5-5',
        user:   'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6',
        users:  'M9 4a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7M2 20c1-3.5 3.6-5.5 7-5.5s6 2 7 5.5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.8c2 .7 3.4 2.5 4 5.2',
        hand:   'M8 13V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-12 0v-2a1.5 1.5 0 0 1 3 0',
        shuffle:'M3 7h4l10 10h4M17 4l3 3-3 3M3 17h4l3-3M14 10l3-3h4M17 14l3 3-3 3',
        brain:  'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1',
        x:      'M6 6l12 12M18 6L6 18'
    };
    const MODES = [
        { id: 'swiss',  name: 'Swiss',         text: 'Wer zweimal verliert, ist raus. Spieler mit gleicher Bilanz treffen aufeinander.' },
        { id: 'ko',     name: 'K.O.',          text: 'Klassischer Turnierbaum. Wer verliert, scheidet aus.' },
        { id: 'bounty', name: 'Bounty Hunter', text: 'Jeder hat Leben und ein Kopfgeld. Siege kassieren das Kopfgeld des Gegners.' }
    ];
    const MODE_LINE = { swiss: 'Swiss', ko: 'K.O.', bounty: 'Bounty Hunter' };

    let built = false, root = null, search = '', ptab = 'members';
    const info = {};          // player_id → { avatar, avg, member }
    let trainings = [];       // the next five trainings
    const home = {};          // where the moved page elements came from

    // ── page state (the page's own top-level variables) ──
    const st = () => ({
        mode: typeof mode !== 'undefined' ? mode : 'swiss',
        pairing: typeof pairing !== 'undefined' ? pairing : 'instant',
        type: typeof gameType !== 'undefined' ? gameType : 'singles',
        official: typeof isOfficial !== 'undefined' ? isOfficial : true,
        parts: typeof participants !== 'undefined' ? participants : [],
        teams: typeof teams !== 'undefined' ? teams : [],
        teamMode: typeof teamMode !== 'undefined' ? teamMode : 'manual',
        players: typeof allPlayers !== 'undefined' ? allPlayers : []
    });

    function avatar(pid, name, cls) {
        const p = info[pid];
        return `<span class="gd-av ${cls || ''}">${p && p.avatar ? `<img src="${esc(p.avatar)}" alt="" loading="lazy">` : initials(name)}</span>`;
    }
    const seg = (key, items, cur) => `<div class="gd-seg" role="group">${items.map(([v, label, icon]) =>
        `<button type="button" data-${key}="${esc(v)}" aria-pressed="${String(v) === String(cur)}">${icon ? SVG(ICON[icon]) : ''}${label}</button>`).join('')}</div>`;
    const group = (label, inner) => `<div class="gd-group"><span>${label}</span>${inner}</div>`;

    // ── extra data for the tiles: pictures, averages, who is a member ──
    async function loadInfo() {
        try {
            const [pl, us, gh, ap] = await Promise.all([
                supa.from('players').select('id, avatar_url'),
                supa.from('app_users').select('player_id, role, membership'),
                (typeof fetchAllRows === 'function'
                    ? fetchAllRows(() => supa.from('game_history').select('player_id, avg_game').order('created_at').order('id'))
                    : supa.from('game_history').select('player_id, avg_game').then(r => r.data)),
                supa.from('appointments').select('id, title, date').eq('type', 'Training')
                    .gte('date', new Date().toISOString()).order('date', { ascending: true }).limit(5)
            ]);
            (pl.data || []).forEach(p => { info[p.id] = { avatar: p.avatar_url, avg: null, member: false }; });
            (us.data || []).forEach(u => {
                if (!u.player_id || !info[u.player_id]) return;
                const m = u.role === 'ipad' ? null : (u.membership || (u.role === 'guest' ? 'guest' : 'active'));
                if (m === 'active' || m === 'passive') info[u.player_id].member = true;
            });
            const sum = {};
            (gh || []).forEach(h => {
                if (!h.player_id || !h.avg_game) return;
                (sum[h.player_id] = sum[h.player_id] || { s: 0, n: 0 });
                sum[h.player_id].s += Number(h.avg_game); sum[h.player_id].n += 1;
            });
            Object.keys(sum).forEach(id => { if (info[id]) info[id].avg = sum[id].s / sum[id].n; });
            trainings = ap.data || [];
        } catch (e) { console.warn('[Turnier erstellen] Zusatzdaten fehlen:', e); }
        render();
    }

    // ── the cards ──
    function cardTournament(s) {
        const name = $('tourn-name').value;
        const tiles = MODES.map(m => `
            <button type="button" class="tc-mode" data-mode="${m.id}" aria-pressed="${s.mode === m.id}">
                <span class="tc-mode-top"><span class="tc-mode-ic">${SVG(ICON[m.id])}</span>${s.mode === m.id ? `<span class="tc-tick">${SVG(ICON.check)}</span>` : ''}</span>
                <strong>${m.name}</strong><small>${m.text}</small>
            </button>`).join('');
        let box;
        if (s.mode === 'swiss') {
            box = `<div class="tc-modebox-row">${group('Paarung', seg('pairing', [['instant', 'Sofort'], ['rounds', 'Runden']], s.pairing))}
                <p class="gd-hint">${s.pairing === 'instant'
                    ? 'Eine neue Partie entsteht, sobald zwei Spieler mit gleichem Stand frei sind. Niemand wartet auf die letzte Partie einer Runde.'
                    : 'Erst wenn alle Partien einer Runde fertig sind, wird neu gepaart.'}</p></div>`;
        } else if (s.mode === 'bounty') {
            const lives = $('bounty-lives').value;
            const amount = Math.max(1, parseInt($('bounty-amount').value, 10) || 10);
            const n = s.parts.length;
            box = `<div class="tc-modebox-row">${group('Leben pro Spieler', seg('lives', [1, 2, 3, 4, 5].map(v => [v, v]), lives))}
                ${group('Kopfgeld pro Spieler', `<div class="tc-stepper"><button type="button" data-amount="-1" aria-label="Weniger">−</button><output>${amount} €</output><button type="button" data-amount="1" aria-label="Mehr">+</button></div>`)}</div>
                <p class="gd-hint">Einsatz pro Spieler ${amount} €${n ? `, zusammen ${amount * n} €` : ''}. Wer zuletzt übrig ist, gewinnt alle offenen Kopfgelder.</p>`;
        } else {
            box = '<p class="gd-hint">K.O. braucht keine weiteren Einstellungen. Freilose verteilt die App automatisch.</p>';
        }
        return `<section class="gd-card">
            <h2>Turnier</h2>
            <label class="gd-group"><span>Name</span><input id="tc-name" class="gd-search tc-name" type="text" maxlength="60" placeholder="z. B. FC47 Herbstturnier" value="${esc(name)}"></label>
            <div class="gd-group"><span>Turniermodus</span><div class="tc-modes">${tiles}</div></div>
            <div class="tc-modebox">${box}</div>
        </section>`;
    }

    function cardRules(s) {
        return `<section class="gd-card">
            <h2>Spielregeln</h2>
            <div class="gd-groups">
                ${group('Startpunkte', seg('score', [['501', '501'], ['301', '301']], $('tourn-score').value))}
                ${group('Check-out', seg('checkout', [['double', 'Double'], ['single', 'Single']], $('tourn-checkout').value))}
                ${group('Legs zum Sieg', seg('legs', [['1', '1'], ['2', '2'], ['3', '3'], ['5', '5']], $('tourn-legs').value))}
            </div>
            <div class="tc-rules-row">
                ${group('Spielart', seg('type', [['singles', 'Einzel', 'user'], ['doubles', 'Doppel', 'users']], s.type))}
                <label class="gd-official"><input type="checkbox" id="tc-official"${s.official ? ' checked' : ''}><span><strong>Offizielles Turnier</strong>zählt für Rangliste, Statistik und Vereinspunkte.</span></label>
            </div>
        </section>`;
    }

    function cardPlayers(s) {
        const chosen = new Set(s.parts.map(p => p.player_id).filter(Boolean));
        const q = search.trim().toLowerCase();
        const tile = p => {
            const i = info[p.id] || {};
            const on = chosen.has(p.id);
            const sub = i.avg ? 'Ø ' + de1(i.avg) : (i.member ? 'Mitglied' : 'Gast');
            return `<button type="button" class="gd-player tc-player${on ? ' is-active' : ''}" data-player="${esc(p.id)}" aria-pressed="${on}">
                ${avatar(p.id, p.name)}<span><strong>${esc(p.name)}</strong><small>${sub}</small></span>
                <span class="tc-pick" aria-hidden="true">${on ? SVG(ICON.check) : ''}</span></button>`;
        };
        // members / guests switch, like on the statistics page
        const sorted = [...s.players].sort((a, b) => a.name.localeCompare(b.name, 'de'));
        const isMember = p => !!(info[p.id] || {}).member;
        const members = sorted.filter(isMember), guests = sorted.filter(p => !isMember(p));
        const picked = arr => arr.filter(p => chosen.has(p.id)).length;
        const segBtn = (k, label, arr) => {
            const n = picked(arr);
            return `<button type="button" data-ptab="${k}" aria-pressed="${ptab === k}">${label} ${arr.length}${n ? `<span class="tc-seg-n">${n} gewählt</span>` : ''}</button>`;
        };
        const sw = `<span class="st-seg" role="group" aria-label="Spieler">${segBtn('members', 'Mitglieder', members)}${segBtn('guests', 'Gäste', guests)}</span>`;
        const pool = ptab === 'guests' ? guests : members;
        const shown = pool.filter(p => !q || p.name.toLowerCase().includes(q));
        const tiles = `<div class="tc-players">${shown.length ? shown.map(tile).join('')
            : `<p class="gd-empty">${q ? notFound() : ptab === 'guests' ? 'Keine Gäste angelegt.' : 'Keine Mitglieder.'}</p>`}</div>`;
        function notFound() {
            const other = (ptab === 'guests' ? members : guests).filter(p => p.name.toLowerCase().includes(q)).length;
            if (!other) return 'Niemand gefunden.';
            return `Niemand gefunden. ${other} Treffer bei den ${ptab === 'guests' ? 'Mitgliedern' : 'Gästen'}.`;
        }
        const opts = trainings.map(a => {
            const d = new Date(a.date);
            const day = d.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '');
            return `<option value="${esc(a.id)}">${esc(a.title)}, ${day} ${d.getDate()}.${d.getMonth() + 1}.</option>`;
        }).join('');
        return `<section class="gd-card">
            <div class="tc-head"><h2>Teilnehmer</h2><span class="tc-count">${s.parts.length} ausgewählt</span></div>
            <div class="tc-appt">
                <span class="tc-appt-ic">${SVG(ICON.cal)}</span>
                <span class="tc-appt-text"><strong>Zusagen aus Termin übernehmen</strong><small>Alle, die zugesagt haben, kommen dazu. Weitere wählst du unten.</small></span>
                <label><span class="dh-sr">Termin</span><select id="tc-appt" class="gd-search"><option value="">${trainings.length ? 'Termin wählen' : 'Kein Training geplant'}</option>${opts}</select></label>
            </div>
            <div class="tc-filter">${sw}<label class="tc-searchbox">${SVG(ICON.search)}<input id="tc-search" type="text" placeholder="${ptab === 'guests' ? 'Gast suchen' : 'Mitglied suchen'}" aria-label="Spieler suchen" value="${esc(search)}"></label></div>
            ${tiles}
            ${s.parts.length ? '<button type="button" class="tc-link" data-act="none">Alle abwählen</button>' : ''}
        </section>`;
    }

    function cardTeams(s) {
        if (s.type !== 'doubles') return '';
        const free = typeof unassignedPlayers === 'function' ? unassignedPlayers() : [];
        const modeText = {
            manual: 'Wähle je zwei Spieler und bilde daraus ein Team.',
            random: 'Die Teams werden ausgelost. Neu mischen geht jederzeit.',
            clever: 'Clever mischt starke und schwächere Spieler, damit die Teams ähnlich stark sind. Neu mischen geht jederzeit.'
        }[s.teamMode];
        const teamAvg = t => {
            const a = [t.p1, t.p2].filter(Boolean).map(p => (info[p.player_id] || {}).avg).filter(Boolean);
            return a.length ? 'Ø ' + de1(a.reduce((x, y) => x + y, 0) / a.length) : '';
        };
        const rows = s.teams.map((t, i) => `<li>
            <b>Team ${i + 1}</b>
            <span class="tc-team-name">${esc(t.p1.name)} <em>&amp;</em> ${t.joker ? '<span class="tc-joker">Joker</span>' : esc(t.p2.name)}</span>
            <small>${teamAvg(t)}</small>
            <button type="button" data-team-remove="${i}" aria-label="Team ${i + 1} auflösen">${SVG(ICON.x)}</button></li>`).join('');
        const freeSorted = free.slice().sort((a, b) => a.name.localeCompare(b.name, 'de'));
        const optGroup = (label, rows) => rows.length ? `<optgroup label="${label}">${rows.map(p => `<option value="${esc(p.player_id)}">${esc(p.name)}</option>`).join('')}</optgroup>` : '';
        const freeOpts = '<option value="">wählen</option>'
            + optGroup('Mitglieder', freeSorted.filter(p => (info[p.player_id] || {}).member))
            + optGroup('Gäste', freeSorted.filter(p => !(info[p.player_id] || {}).member));
        const manual = s.teamMode === 'manual' ? `<div class="tc-manual">
                <label class="gd-group"><span>Spieler 1</span><select id="tc-tp1" class="gd-search">${freeOpts}</select></label>
                <label class="gd-group"><span>Spieler 2</span><select id="tc-tp2" class="gd-search">${freeOpts}</select></label>
                <button type="button" class="tc-btn" data-act="addteam">Team bilden</button>
            </div>
            ${free.length === 1 ? `<p class="gd-hint">${esc(free[0].name)} hat keinen Partner übrig. <button type="button" class="tc-link" data-act="joker">Mit Joker spielen</button></p>` : ''}` : '';
        const n = s.teams.length;
        return `<section class="gd-card">
            <div class="tc-head"><h2>Doppelteams</h2><span class="gd-hint">${n} Team${n === 1 ? '' : 's'} aus ${s.parts.length} Spielern</span></div>
            ${seg('teammode', [['manual', 'Manuell', 'hand'], ['random', 'Zufällig', 'shuffle'], ['clever', 'Clever', 'brain']], s.teamMode)}
            <p class="gd-hint">${modeText}</p>
            ${manual}
            ${n ? `<ul class="tc-teams">${rows}</ul>` : '<p class="gd-empty">Noch keine Teams.</p>'}
            ${s.teamMode !== 'manual' ? `<button type="button" class="tc-btn tc-btn--quiet" data-act="reshuffle">${SVG(ICON.shuffle)}Neu mischen</button>` : ''}
        </section>`;
    }

    function summary(s) {
        const name = $('tourn-name').value.trim();
        const sc = $('tourn-score').value, co = $('tourn-checkout').value === 'single' ? 'Single Out' : 'Double Out';
        const legs = $('tourn-legs').value;
        let modeLine = MODE_LINE[s.mode];
        if (s.mode === 'swiss') modeLine += s.pairing === 'instant' ? ', sofort gepaart' : ', in Runden';
        if (s.mode === 'bounty') modeLine += `, ${$('bounty-lives').value} Leben`;
        const people = s.type === 'doubles'
            ? `${s.teams.length} Teams, ${s.parts.length} Spieler`
            : `${s.parts.length} Teilnehmer`;
        const stack = s.parts.slice(0, 5).map(p => avatar(p.player_id, p.name, 'tc-stack-av')).join('');
        let hint;
        if (s.type === 'doubles') hint = 'Doppel braucht eine gerade Spielerzahl. Bleibt einer übrig, spielt er mit Joker.';
        else if (s.mode === 'swiss') hint = 'Mindestens 2 Spieler. Bei ungerader Zahl bekommt ein Spieler ein Freilos, immer der mit den wenigsten bisher.';
        else if (s.mode === 'ko') {
            const n = s.parts.length, byes = n > 1 ? Math.pow(2, Math.ceil(Math.log2(n))) - n : 0;
            hint = byes ? `${byes} Freilos${byes > 1 ? 'e' : ''} in der ersten Runde.` : 'Mindestens 2 Spieler.';
        } else hint = 'Mindestens 2 Spieler. Das Kopfgeld wird beim Start als Strafe gebucht und am Ende ausgezahlt.';
        return `<div class="gd-summary">
                <span class="gd-sum-kicker">Dein Turnier</span>
                <strong class="tc-sum-name">${name ? esc(name) : 'Noch ohne Namen'}</strong>
                <div class="tc-sum-people"><span class="tc-stack">${stack}</span><span>${people}</span></div>
                <dl class="gd-sum-rows">
                    <div><dt>Modus</dt><dd>${modeLine}</dd></div>
                    <div><dt>Spielregeln</dt><dd>${sc}, ${co}</dd></div>
                    <div><dt>Länge</dt><dd>First to ${legs} Leg${legs === '1' ? '' : 's'}</dd></div>
                    <div><dt>Spielart</dt><dd>${s.type === 'doubles' ? 'Doppel' : 'Einzel'}</dd></div>
                    <div><dt>Wertung</dt><dd>${s.official ? 'Offiziell' : 'Spaßturnier'}</dd></div>
                </dl>
                <div class="tc-start-slot"></div>
            </div>
            <p class="gd-hint">${hint}</p>
            <div class="tc-error-slot"></div>`;
    }

    // ── drawing ──
    function render() {
        if (!built || !mq.matches) return;
        const s = st();
        const act = document.activeElement;
        const focus = act && act.id;
        const caret = focus && act.selectionStart;
        // a focused button is found again by its data attributes after the redraw
        const keyOf = el => el && el.tagName === 'BUTTON' && root.contains(el)
            ? Object.keys(el.dataset).map(k => `[data-${k.replace(/[A-Z]/g, m => '-' + m.toLowerCase())}="${CSS.escape(el.dataset[k])}"]`).join('') : '';
        const btnKey = keyOf(act);
        root.querySelector('.tc-main').innerHTML = cardTournament(s) + cardRules(s) + cardPlayers(s) + cardTeams(s);
        renderSummaryOnly();
        if (btnKey) { const el = root.querySelector('button' + btnKey); if (el) el.focus(); }
        if (focus === 'tc-name' || focus === 'tc-search') {
            const el = $(focus);
            el.focus();
            try { el.setSelectionRange(caret, caret); } catch (e) {}
        }
    }

    // small redraws while typing keep the focus where it is
    function renderSummaryOnly() {
        if (!built) return;
        const btn = $('create-tourn-btn'), err = $('create-error');
        const aside = root.querySelector('.tc-aside');
        aside.innerHTML = summary(st());
        aside.querySelector('.tc-start-slot').appendChild(btn);
        aside.querySelector('.tc-error-slot').appendChild(err);
    }

    // ── what the clicks do: always through the page's own functions ──
    function togglePlayer(pid) {
        const idx = participants.findIndex(p => p.player_id === pid);
        if (idx >= 0) { removeParticipant(idx); return; }
        const player = allPlayers.find(p => p.id === pid);
        if (!player) return;
        participants.push({ name: player.name, player_id: player.id, is_guest: !(info[pid] || {}).member });
        renderParticipants();
        refreshPlayerSearch();
        if (gameType === 'doubles') refreshTeamSelects();
    }

    async function onClick(e) {
        const b = e.target.closest('button');
        if (!b || !root.contains(b)) return;
        const d = b.dataset;
        if (d.ptab)        { ptab = d.ptab; }
        else if (d.mode)   { $('mode-select').value = d.mode; setMode(d.mode); }
        else if (d.pairing){ setPairing(d.pairing); }
        else if (d.lives)  { $('bounty-lives').value = d.lives; }
        else if (d.amount) { const el = $('bounty-amount'); el.value = Math.max(1, (parseInt(el.value, 10) || 10) + Number(d.amount)); }
        else if (d.score)  { $('tourn-score').value = d.score; }
        else if (d.checkout){ $('tourn-checkout').value = d.checkout; }
        else if (d.legs)   { $('tourn-legs').value = d.legs; }
        else if (d.type)   { if (d.type !== gameType) setType(d.type); }
        else if (d.player) { togglePlayer(d.player); }
        else if (d.teammode) {
            setTeamMode(d.teammode);
            if (d.teammode === 'random') randomizeTeams();
            if (d.teammode === 'clever') await cleverizeTeams();
        }
        else if (d.teamRemove !== undefined) { removeTeam(Number(d.teamRemove)); }
        else if (d.act === 'reshuffle') { if (teamMode === 'random') randomizeTeams(); else await cleverizeTeams(); }
        else if (d.act === 'addteam') {
            $('team-p1').value = $('tc-tp1').value;
            $('team-p2').value = $('tc-tp2').value;
            addTeam();
        }
        else if (d.act === 'joker') { addJokerTeam(); }
        else if (d.act === 'none') {
            participants.length = 0; teams.length = 0;
            renderParticipants(); renderTeams(); refreshPlayerSearch();
            if (gameType === 'doubles') refreshTeamSelects();
        }
        else return;
        render();
    }

    async function onChange(e) {
        const t = e.target;
        if (t.id === 'tc-official') { setOfficial(t.checked); render(); }
        else if (t.id === 'tc-appt' && t.value) {
            $('appt-select').value = t.value;
            await loadFromAppt();
            render();
        }
    }

    function onInput(e) {
        const t = e.target;
        if (t.id === 'tc-name') { $('tourn-name').value = t.value; renderSummaryOnly(); }
        else if (t.id === 'tc-search') { search = t.value; render(); }
    }

    function build() {
        root = document.createElement('div');
        root.className = 'tc';
        root.innerHTML = '<div class="tc-main"></div><aside class="tc-aside" aria-label="Zusammenfassung"></aside>';
        const wrap = $('tourn-create-wrapper');
        wrap.appendChild(root);
        root.addEventListener('click', onClick);
        root.addEventListener('change', onChange);
        root.addEventListener('input', onInput);
        built = true;
        // the page loads its players and trainings by itself: draw again once they are there
        let queued = false;
        new MutationObserver(() => {
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => { queued = false; render(); });
        }).observe($('player-search'), { childList: true });
        loadInfo();
    }

    function apply() {
        const btn = $('create-tourn-btn'), err = $('create-error');
        if (mq.matches) {
            if (!built) {
                home.btn = { parent: btn.parentNode, next: btn.nextSibling };
                home.err = { parent: err.parentNode, next: err.nextSibling };
                build();
            }
            document.documentElement.classList.add('fc-tc');
            btn.textContent = 'Turnier starten';
            btn.className = 'gd-start';
            render();
        } else if (built) {
            document.documentElement.classList.remove('fc-tc');
            home.err.parent.insertBefore(err, home.err.next);
            home.btn.parent.insertBefore(btn, home.btn.next);
            btn.textContent = 'Turnier erstellen';
            btn.className = 'btn btn-primary btn-full btn-lg';
        }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
    else apply();
    mq.addEventListener('change', apply);
})();
