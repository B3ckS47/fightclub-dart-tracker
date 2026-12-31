// ── DESKTOP SHELL ──
// Builds the fixed sidebar of the desktop design (desktop.css, from 1024px).
// Loaded in the <head> of every page right after ui-utils.js.
//  - Menu entries depend on the role, like the tiles on the start page
//  - While a game or training is running the sidebar shrinks to icons
// Below 1024px (mobile.css) the sidebar is hidden and a smaller menu takes
// over: a bar at the bottom on phones, a narrow bar on the left on tablets,
// both with Start, Termine, Spielen, Liga and "Mehr" for everything else.
(function () {
    'use strict';

    const html = document.documentElement;
    const VERSION = '106';

    // open the connection to the database right away, while the page is still
    // loading, so the first query does not wait for it
    if (window.SUPABASE_URL && !document.querySelector('link[rel="preconnect"][href="' + window.SUPABASE_URL + '"]')) {
        const pc = document.createElement('link');
        pc.rel = 'preconnect';
        pc.href = window.SUPABASE_URL;
        pc.crossOrigin = 'anonymous';
        document.head.appendChild(pc);
    }

    // mobile.css carries the phone and tablet menu; pages that do not link it
    // themselves get it here (still in the <head>, so it is there before the body)
    if (!document.querySelector('link[href^="mobile.css"]')) {
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = 'mobile.css?v=' + VERSION;
        document.head.appendChild(l);
    }

    // The new views are built by scripts at the end of the body. Until they have
    // run, the plain markup of the page would show for a moment in the old look:
    // keep it invisible (mobile.css, fc-boot). The timer makes sure that a page
    // never stays empty, whatever happens.
    html.classList.add('fc-boot');
    const bootDone = () => html.classList.remove('fc-boot');
    document.addEventListener('DOMContentLoaded', bootDone);
    setTimeout(bootDone, 4000);

    function currentUser() {
        try {
            const raw = window.fcGetUser ? window.fcGetUser() : sessionStorage.getItem('fc47_user');
            return raw ? JSON.parse(raw) : null;
        } catch (e) { return null; }
    }

    let user = currentUser();
    if (!user) html.classList.add('fc-nouser');

    const page = (location.pathname.split('/').pop() || 'index.html').replace('.html', '') || 'index';
    const SECTION = {
        index: 'start', game: 'spielen', spectator: 'spielen',
        training: 'training', 'training-clock': 'training', 'training-bobs27': 'training',
        'training-checkout': 'training', 'training-jdc': 'training', 'training-aim': 'training',
        'training-calc': 'training', 'training-target': 'training', 'training-stats': 'training', 'training-plan': 'training',
        tournaments: 'turniere', 'tournament-create': 'turniere', 'tournament-view': 'turniere', 'tournament-summary': 'turniere',
        party: 'party', 'party-vault': 'party', 'party-golf': 'party', 'party-ships': 'party', 'party-meteor': 'party',
        dashboard: 'statistik', 'player-profile': 'statistik', 'game-detail': 'statistik',
        punkte: 'punkte', schedule: 'termine',
        fines: 'strafen', 'fines-detail': 'strafen',
        spieltag: 'spieltage', 'spieltag-detail': 'spieltage',
        admin: 'admin', ankuendigungen: 'admin', strafengruende: 'admin', settings: 'einstellungen'
    };
    // game details opened from a tournament page (?t=) belong to the tournaments
    const active = page === 'game-detail' && new URLSearchParams(location.search).has('t') ? 'turniere' : SECTION[page] || '';
    html.classList.add('fc-p-' + page);

    // Page title of the desktop layout (the first card's own heading is
    // hidden there when it says the same). null: the page has its own header.
    const TITLES = {
        game: ['Neues Spiel', 'Gegner, Modus und Länge wählen'],
        training: ['Training', 'Wähle eine Trainingsform'],
        'training-clock': ['Around the Clock'], 'training-bobs27': ["Bob's 27"], 'training-checkout': ['Checkout-Training'],
        'training-jdc': ['JDC Challenge'], 'training-aim': ['Aim-Training'], 'training-calc': ['Rechnen'], 'training-target': ['Zielfeld-Training'], ankuendigungen: ['Ankündigungen'], strafengruende: ['Strafengründe', 'Gründe und Beträge für die Strafenkasse'],
        'training-stats': ['Meine Statistiken', 'Verlauf, Heatmaps und Bilanzen deiner Trainings'],
        'training-plan': ['Trainingsplan', 'Deine Woche, mit Schwerpunkten aus deiner Statistik'],
        party: ['Party', 'Spiele für die ganze Runde am Board'],
        dashboard: ['Statistik', 'Rangliste aller Spieler, ein Klick öffnet das Profil'],
        punkte: ['Vereinspunkte', 'Grundlage für die Spieltagsplanung'],
        schedule: ['Termine', 'Training, Spieltage, Turniere und Events'],
        fines: ['Strafenkasse', 'Offene Beträge aller Mitglieder'],
        tournaments: ['Turniere'], 'tournament-create': ['Neues Turnier'],
        spieltag: ['Liga', 'Tabelle, Ergebnisse und Spieltage'],
        admin: ['Verwaltung', 'Benutzer und Strafengründe'],
        settings: ['Einstellungen'], spectator: ['Live']
    };
    // Buttons that move from the page into the title bar (they keep their
    // handlers and role checks, only their place changes)
    const HEAD_ACTIONS = {
        tournaments: '#create-btn-wrap',
        schedule: '#admin-create-section',
        fines: '#admin-bulk-section'
    };

    function pageHead() {
        const t = TITLES[page];
        const wrap = document.querySelector('.app-wrapper');
        if (!t || !wrap || document.querySelector('.fc-page-head')) return;
        const head = document.createElement('header');
        head.className = 'fc-page-head';
        head.innerHTML = `<div class="fc-page-head-text"><h1>${esc(t[0])}</h1>${t[1] ? `<p>${esc(t[1])}</p>` : ''}</div><div class="fc-page-head-actions"></div>`;
        wrap.parentNode.insertBefore(head, wrap);
        // the back link of the old top bar ("« Training") becomes a small link
        // above the title, so link, title and page content share one left edge
        const links = document.querySelector('nav[id^="nav-"] .nav-inner--default .nav-links');
        const back = links ? Array.from(links.querySelectorAll('.nav-btn')).filter(a => a.getAttribute('href') !== 'index.html') : [];
        if (back.length === 1 && back[0].tagName === 'A' && back[0].getAttribute('href')) {
            const a = document.createElement('a');
            a.className = 'fc-crumb';
            a.href = back[0].getAttribute('href');
            a.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${esc(back[0].textContent.replace(/[«‹<]/g, '').trim())}</span>`;
            head.querySelector('.fc-page-head-text').prepend(a);
            html.classList.add('fc-has-crumb');
        }
        const move = HEAD_ACTIONS[page] && document.querySelector(HEAD_ACTIONS[page]);
        if (move && window.matchMedia('(min-width: 1024px)').matches) head.querySelector('.fc-page-head-actions').appendChild(move);
        // same heading in the first card: hide it (and its divider) on desktop
        const firstTitle = wrap.querySelector('.card .card-title');
        if (firstTitle && firstTitle.textContent.trim().toLowerCase() === t[0].toLowerCase()) {
            firstTitle.classList.add('fc-dup');
            const next = firstTitle.nextElementSibling;
            if (next && next.classList.contains('divider')) next.classList.add('fc-dup');
        }
    }

    const I = {
        start:     'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
        spielen:   'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 12h.01',
        training:  'M4 19V9M10 19V5M16 19v-7M22 19H2',
        party:     'M4 20l4.5-12 7.5 7.5zM8.5 8l7.5 7.5M14 3v2M19 5l-1.5 1.5M21 10h-2M17 2l.5 1.5M22 7l-1.5.5',
        turniere:  'M8 4h8v5a4 4 0 0 1-8 0zM8 6H4a3 3 0 0 0 4 4M16 6h4a3 3 0 0 1-4 4M12 13v4M8 21h8',
        statistik: 'M3 3v18h18M7 15l4-5 3 3 5-6',
        punkte:    'M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8L3.5 9.2l5.9-.9z',
        termine:   'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4',
        strafen:   'M3 7h18v12H3zM16 13h2M3 10h18',
        spieltage: 'M9 4h6v3H9zM6 6h3M15 6h3M6 6v14h12V6M9 12h6M9 16h4',
        admin:     'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z',
        einstellungen: 'M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4',
        board:     'M3 5h18v12H3zM8 21h8M12 17v4',
        logout:    'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
        mehr:      'M3.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M17.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0',
        chev:      'M9 6l6 6-6 6'
    };
    const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

    function entries() {
        if (!user) return [];
        if (user.role === 'ipad') {
            return [['start', 'Start', 'index.html'], ['spielen', 'Spielen', 'game.html'], ['party', 'Party', 'party.html'], ['turniere', 'Turniere', 'tournaments.html']];
        }
        const list = [
            ['start', 'Start', 'index.html'],
            ['spielen', 'Spielen', 'game.html'],
            ['training', 'Training', 'training.html'],
            ['party', 'Party', 'party.html'],
            ['turniere', 'Turniere', 'tournaments.html'],
            ['statistik', 'Statistik', 'dashboard.html'],
            ['punkte', 'Vereinspunkte', 'punkte.html'],
            ['termine', 'Termine', 'schedule.html'],
            ['spieltage', 'Liga', 'spieltag.html'],
            ['strafen', 'Strafenkasse', 'fines.html']
        ];
        // guests with a login (sql/rollen.sql): no club points, only their own fines account
        if (user.role === 'guest' || user.membership === 'guest') {
            return list.filter(e => e[0] !== 'punkte').map(e => e[0] === 'strafen' && user.player_id ? ['strafen', 'Strafenkasse', 'fines-detail.html?id=' + encodeURIComponent(user.player_id)] : e);
        }
        if (user.role === 'admin') {
            list.push(null, ['admin', 'Verwaltung', 'admin.html']);
        }
        return list;
    }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function build() {
        if (!user || document.querySelector('.fc-sidebar')) return;
        const name = user.username || 'Profil';
        const initials = name.slice(0, 2).toUpperCase();
        const guest = user.role === 'guest' || user.membership === 'guest';
        const role = user.role === 'admin' ? 'Admin' : user.role === 'ipad' ? 'Vereins-iPad' : guest ? 'Gast' : user.membership === 'passive' ? 'Passives Mitglied' : 'Mitglied';
        const nav = entries().map(e => e === null
            ? '<div class="fc-nav-sep" role="separator"></div>'
            : `<a href="${e[2]}" aria-label="${e[1]}"${e[0] === active ? ' aria-current="page"' : ''}>${icon(I[e[0]])}<span>${e[1]}</span>${e[0] === 'termine' ? '<b class="fc-mbadge fc-mbadge--side" hidden></b>' : ''}</a>`
        ).join('');

        const aside = document.createElement('aside');
        aside.className = 'fc-sidebar';
        aside.setAttribute('aria-label', 'Hauptmenü');
        aside.innerHTML = `
            <a class="fc-brand" href="index.html" aria-label="Flight Club 47, Start">
                <img src="img/crest.png" alt=""><span>Flight Club<br><b>47</b></span>
            </a>
            <nav class="fc-nav">${nav}</nav>
            <div class="fc-sidebar-foot">
                ${user.role === 'ipad' ? '' : `<a class="fc-board" href="anzeige.html" aria-label="Punkteanzeige am Board">${icon(I.board)}<span>Punkteanzeige</span></a>`}
                <a href="settings.html" aria-label="Einstellungen"${active === 'einstellungen' ? ' aria-current="page"' : ''}>${icon(I.einstellungen)}<span>Einstellungen</span></a>
                <div class="fc-user">
                    <div class="fc-user-avatar" id="fc-user-avatar" data-fc-avatar>${esc(initials)}</div>
                    <div class="fc-user-text"><strong>${esc(name)}</strong><span>${role}</span></div>
                    <button type="button" class="fc-logout" aria-label="Abmelden" title="Abmelden">${icon(I.logout)}</button>
                </div>
            </div>`;
        aside.querySelector('.fc-logout').addEventListener('click', () => {
            if (typeof window.fcRemoveUser === 'function') window.fcRemoveUser();
            else { localStorage.removeItem('fc47_user'); sessionStorage.removeItem('fc47_user'); }
            location.href = 'index.html';
        });
        document.body.insertBefore(aside, document.body.firstChild);
        buildMobile(role);
        loadAvatar();
    }

    // ── PHONE AND TABLET MENU (mobile.css, below 1024px) ──
    // Phone: a bar at the bottom with the four places used most, the rest
    // sits in "Mehr". Tablet upright: a narrow bar on the left with every
    // entry in groups; on a screen too low for that it falls back to the
    // four places and "Mehr". Tablets held sideways (1024px and up) keep the
    // sidebar of the PC. The same markup serves all of it
    // on tablets. Party games run full screen and show no menu.
    const NO_MOBILE_MENU = ['party-golf', 'party-ships', 'party-meteor', 'party-vault'];
    // on phones the games only show their rules and best list, so the menu stays
    if (NO_MOBILE_MENU.includes(page) && !window.matchMedia('(max-width: 767px)').matches) html.classList.add('fc-nomnav');

    function mobileTabs() {
        if (user.role === 'ipad') return [['start', 'Start', 'index.html'], ['spielen', 'Spielen', 'game.html'], ['party', 'Party', 'party.html'], ['turniere', 'Turniere', 'tournaments.html']];
        return [['start', 'Start', 'index.html'], ['termine', 'Termine', 'schedule.html'], ['spielen', 'Spielen', 'game.html'], ['turniere', 'Turniere', 'tournaments.html']];
    }
    // groups in "Mehr": the sidebar entries that are not in the bar
    function moreGroups() {
        const all = {};
        entries().filter(Boolean).forEach(e => { all[e[0]] = e; });
        const pick = keys => keys.filter(k => all[k]).map(k => all[k]);
        if (user.role === 'ipad') return [['Konto', [['einstellungen', 'Einstellungen', 'settings.html']]]];
        const groups = [
            ['Training', pick(['training', 'party'])],
            ['Verein', pick(['statistik', 'strafen', 'punkte', 'spieltage'])],
            ['Konto', [['board', 'Punkteanzeige', 'anzeige.html'], ['einstellungen', 'Einstellungen', 'settings.html']].concat(pick(['admin']))]
        ];
        return groups.filter(g => g[1].length);
    }
    // every entry for the upright tablet, in groups; soft hyphens let the
    // long words break inside the narrow bar
    function railGroups() {
        const all = {};
        entries().filter(Boolean).forEach(e => { all[e[0]] = e; });
        all.board = ['board', 'Punkteanzeige', 'anzeige.html'];
        all.einstellungen = ['einstellungen', 'Einstellungen', 'settings.html'];
        const pick = keys => keys.filter(k => all[k]).map(k => all[k]);
        const groups = user.role === 'ipad'
            ? [pick(['start', 'spielen', 'party', 'turniere']), pick(['einstellungen'])]
            : [pick(['start', 'termine', 'spielen', 'turniere']), pick(['training', 'party']), pick(['statistik', 'strafen', 'punkte', 'spieltage']), pick(['board', 'einstellungen', 'admin'])];
        return groups.filter(g => g.length);
    }
    const SOFT = { Vereinspunkte: 'Vereins\u00adpunkte', Strafenkasse: 'Strafen\u00adkasse', Punkteanzeige: 'Punkte\u00adanzeige', Einstellungen: 'Einstel\u00adlungen' };

    function buildMobile(role) {
        if (document.querySelector('.fc-mnav')) return;
        const tabs = mobileTabs();
        const groups = moreGroups();
        const inMore = !tabs.some(t => t[0] === active) && !!active && active !== 'start';
        const tab = (t, cls) => `<a href="${t[2]}" class="${cls}"${t[0] === active ? ' aria-current="page"' : ''}><span class="fc-mtab-ic">${icon(I[t[0]])}${t[0] === 'termine' ? '<b class="fc-mbadge" hidden></b>' : ''}</span><span>${SOFT[t[1]] || t[1]}</span></a>`;
        const tabHtml = tabs.map(t => tab(t, 'fc-mtab')).join('');
        const railHtml = railGroups().map(g => g.map(t => tab(t, 'fc-mtab fc-mtab--rail')).join('')).join('<span class="fc-mnav-sep" aria-hidden="true"></span>');
        const name = user.username || 'Profil';

        const nav = document.createElement('nav');
        nav.className = 'fc-mnav';
        nav.setAttribute('aria-label', 'Hauptmenü');
        nav.innerHTML = `
            <a class="fc-mnav-brand" href="index.html" aria-label="Flight Club 47, Start"><img src="img/crest.png" alt=""></a>
            <div class="fc-mnav-short">
                ${tabHtml}
                <button type="button" class="fc-mtab fc-mtab--more" aria-haspopup="dialog" aria-expanded="false" aria-controls="fc-more"${inMore ? ' data-current="true"' : ''}><span class="fc-mtab-ic">${icon(I.mehr)}</span><span>Mehr</span></button>
            </div>
            <div class="fc-mnav-full">${railHtml}</div>
            <a class="fc-mnav-me" href="settings.html" aria-label="Profil und Einstellungen von ${esc(name)}"><span class="fc-me-av" data-fc-avatar>${esc(name.slice(0, 2).toUpperCase())}</span></a>
            <button type="button" class="fc-mnav-out" aria-label="Abmelden" title="Abmelden">${icon(I.logout)}</button>`;

        const sheet = document.createElement('div');
        sheet.className = 'fc-more';
        sheet.id = 'fc-more';
        sheet.hidden = true;
        sheet.innerHTML = `
            <div class="fc-more-scrim" data-close></div>
            <section class="fc-more-panel" role="dialog" aria-modal="true" aria-labelledby="fc-more-h" tabindex="-1">
                <span class="fc-more-grip" aria-hidden="true"></span>
                <div class="fc-more-head">
                    <h2 id="fc-more-h">Mehr</h2>
                    <button type="button" class="fc-more-logout">${icon(I.logout)}<span>Abmelden</span></button>
                </div>
                <div class="fc-more-user"><span class="fc-me-av" data-fc-avatar>${esc(name.slice(0, 2).toUpperCase())}</span><span><strong>${esc(name)}</strong><small>${esc(role)}</small></span></div>
                ${groups.map(g => `
                <div class="fc-more-group">
                    <h3>${g[0]}</h3>
                    <div class="fc-more-list">${g[1].map(e => `<a href="${e[2]}"${e[0] === active ? ' aria-current="page"' : ''}><span class="fc-more-ic">${icon(I[e[0]])}</span><span class="fc-more-label">${e[1]}</span>${e[0] === 'admin' ? '<span class="fc-more-chip">Admin</span>' : ''}<span class="fc-more-chev">${icon(I.chev)}</span></a>`).join('')}</div>
                </div>`).join('')}
            </section>`;

        document.body.appendChild(nav);
        document.body.appendChild(sheet);
        html.classList.add('fc-mnav-on');

        const moreBtn = nav.querySelector('.fc-mtab--more');
        let lastFocus = null;
        const open = () => {
            lastFocus = document.activeElement;
            sheet.hidden = false;
            moreBtn.setAttribute('aria-expanded', 'true');
            html.classList.add('fc-more-open');
            requestAnimationFrame(() => {
                sheet.classList.add('is-open');
                sheet.querySelector('.fc-more-panel').focus({ preventScroll: true });
            });
        };
        const close = () => {
            if (sheet.hidden) return;
            sheet.classList.remove('is-open');
            moreBtn.setAttribute('aria-expanded', 'false');
            html.classList.remove('fc-more-open');
            sheet.hidden = true;
            if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
        };
        moreBtn.addEventListener('click', () => (sheet.hidden ? open() : close()));
        sheet.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
        document.addEventListener('keydown', e => {
            if (sheet.hidden) return;
            if (e.key === 'Escape') { e.preventDefault(); close(); return; }
            if (e.key === 'Tab') {
                // keep the focus inside the open sheet
                const f = Array.from(sheet.querySelectorAll('a, button'));
                const i = f.indexOf(document.activeElement);
                if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
                else if (!e.shiftKey && i === -1) { e.preventDefault(); f[0].focus(); }
                else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
            }
        });
        // the page came back from the browser cache: show it with the sheet closed
        window.addEventListener('pageshow', e => { if (e.persisted) close(); });
        // from 1024px the sidebar takes over
        window.matchMedia('(min-width: 1024px)').addEventListener('change', close);
        [sheet.querySelector('.fc-more-logout'), nav.querySelector('.fc-mnav-out')].forEach(b => b.addEventListener('click', () => {
            if (typeof window.fcRemoveUser === 'function') window.fcRemoveUser();
            else { localStorage.removeItem('fc47_user'); sessionStorage.removeItem('fc47_user'); }
            location.href = 'index.html';
        }));
        termineBadge();
    }

    // Number on "Termine": the next three appointments that an active
    // member has not answered yet (the same three as on the start page)
    const BADGE_KEY = 'fc47_termine_badge';
    function showBadge(n) {
        const label = n > 0 ? `Termine, ${n} ${n === 1 ? 'Termin' : 'Termine'} ohne deine Antwort` : 'Termine';
        document.querySelectorAll('.fc-mbadge').forEach(b => {
            b.hidden = !(n > 0);
            b.textContent = n > 9 ? '9+' : String(n || '');
            const link = b.closest('a');
            if (link) link.setAttribute('aria-label', label);
        });
    }
    function termineBadge() {
        const mem = user.membership || (user.role === 'guest' ? 'guest' : 'active');
        if (user.role === 'ipad' || mem !== 'active' || !user.id) return;
        try {
            const c = JSON.parse(sessionStorage.getItem(BADGE_KEY) || 'null');
            if (c && c.uid === user.id) showBadge(c.n);
        } catch (e) { /* no cache */ }
        if (!window.SUPABASE_URL || !window.SUPABASE_KEY || !window.fetch) return;
        const headers = { apikey: window.SUPABASE_KEY, Authorization: 'Bearer ' + window.SUPABASE_KEY };
        const now = new Date();
        const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toISOString();
        const base = window.SUPABASE_URL + '/rest/v1/';
        fetch(`${base}appointments?select=id,date,start_time,end_time&date=gte.${encodeURIComponent(from)}&order=date.asc&limit=20`, { headers })
            .then(r => r.ok ? r.json() : null)
            .then(rows => {
                if (!rows) return null;
                const start = a => new Date(a.start_time || a.date);
                const end = a => { if (a.end_time) return new Date(a.end_time); const d = start(a); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); };
                const next = rows.filter(a => end(a) > now).sort((a, b) => start(a) - start(b)).slice(0, 3).filter(a => start(a) > now);
                if (!next.length) return [[], []];
                return fetch(`${base}appointment_votes?select=appointment_id&user_id=eq.${encodeURIComponent(user.id)}&appointment_id=in.(${next.map(a => encodeURIComponent(a.id)).join(',')})`, { headers })
                    .then(r => r.ok ? r.json() : null).then(v => v ? [next, v] : null);
            })
            .then(res => {
                if (!res) return;
                const answered = new Set(res[1].map(v => String(v.appointment_id)));
                const n = res[0].filter(a => !answered.has(String(a.id))).length;
                try { sessionStorage.setItem(BADGE_KEY, JSON.stringify({ uid: user.id, n })); } catch (e) { /* full */ }
                showBadge(n);
            })
            .catch(() => {});
    }
    // the start page calls this after a vote
    window.fcRefreshTermineBadge = function () { if (user) termineBadge(); };

    // Profile picture in the menu: shown at once from the last visit, then
    // refreshed from the database (players.avatar_url of the logged-in player)
    const AVATAR_KEY = 'fc47_avatar';
    // every place that shows the own picture carries data-fc-avatar: the
    // sidebar, the phone and tablet menu and the header of the start page
    function setAvatar(url) {
        document.querySelectorAll('[data-fc-avatar]').forEach(el => {
            if (url) {
                let img = el.querySelector('img');
                if (!img) { img = document.createElement('img'); img.alt = ''; img.onerror = () => setAvatar(null); }
                if (img.getAttribute('src') !== url) img.src = url;
                el.textContent = '';
                el.appendChild(img);
            } else if (user) {
                el.textContent = (user.username || '?').slice(0, 2).toUpperCase();
            }
        });
    }
    window.fcPaintAvatars = function () {
        try {
            const c = JSON.parse(localStorage.getItem(AVATAR_KEY) || 'null');
            setAvatar(c && user && String(c.pid) === String(user.player_id) ? c.url : null);
        } catch (e) { setAvatar(null); }
    };
    function loadAvatar() {
        if (!user || !user.player_id) return;
        window.fcPaintAvatars();
        if (!window.SUPABASE_URL || !window.SUPABASE_KEY || !window.fetch) return;
        fetch(`${window.SUPABASE_URL}/rest/v1/players?select=avatar_url&id=eq.${encodeURIComponent(user.player_id)}`, {
            headers: { apikey: window.SUPABASE_KEY, Authorization: 'Bearer ' + window.SUPABASE_KEY }
        }).then(r => r.ok ? r.json() : null).then(rows => {
            if (!rows) return;
            window.fcSetShellAvatar((rows[0] && rows[0].avatar_url) || null);
        }).catch(() => {});
    }
    // also called by settings.html after a new picture was uploaded or removed
    window.fcSetShellAvatar = function (url) {
        try { localStorage.setItem(AVATAR_KEY, JSON.stringify({ pid: user && user.player_id, url: url || null })); } catch (e) { /* full */ }
        setAvatar(url);
    };

    // Slim sidebar while a game (game.html) or a training (#play-view) runs
    function watchSlim() {
        const view = document.getElementById('active-game-view') || document.getElementById('play-view') || document.getElementById('calc-play-view');
        if (!view) return;
        // both start hidden with an inline display:none; the game view is
        // shown by clearing it, #play-view by setting display:block
        const update = () => html.classList.toggle('fc-slim', view.style.display !== 'none');
        update();
        new MutationObserver(update).observe(view, { attributes: true, attributeFilter: ['style', 'class'] });
    }

    // index.html logs in without a reload: it calls this afterwards
    window.fcShellRefresh = function () {
        user = currentUser();
        html.classList.toggle('fc-nouser', !user);
        build();
    };

    function boot() { build(); pageHead(); watchSlim(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();

// ── MOTION (v99) ──
// Numbers count up when they come into view, the picture in the head of a
// league match moves a little slower than the page. The rest of the motion
// is CSS (mobile.css, "Motion"). With "reduce motion" nothing of this runs.
(function () {
    'use strict';
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');

    // "47,36", "131,66 €", "🎯 50,17", "41 %": counts the first number up, keeps the rest
    function parse(t) {
        const m = /(\d{1,3}(?:\.\d{3})+|\d+)(,\d+)?/.exec(t);
        if (!m) return null;
        const dec = m[2] ? m[2].length - 1 : 0;
        const val = parseFloat(m[1].replace(/\./g, '') + (m[2] ? '.' + m[2].slice(1) : ''));
        return { pre: t.slice(0, m.index), post: t.slice(m.index + m[0].length), val, dec };
    }
    window.fcCountUp = function (el, ms) {
        if (!el || still.matches) return;
        const p = parse(el.textContent);
        if (!p || !isFinite(p.val) || p.val === 0) return;
        const fmt = v => p.pre + v.toLocaleString('de-DE', { minimumFractionDigits: p.dec, maximumFractionDigits: p.dec }) + p.post;
        const t0 = performance.now(), dur = ms || 900;
        let last = fmt(0);
        el.textContent = last;
        const step = t => {
            if (el.textContent !== last) return;        // the page changed the value meanwhile: leave it
            const k = Math.min(1, (t - t0) / dur);
            last = fmt(k < 1 ? p.val * (1 - (1 - k) ** 3) : p.val);
            el.textContent = last;
            if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    };

    // measured key figures count up once when they come into view (not again when a page
    // redraws them); fixed numbers such as the 501 on the start page stay as they are
    const KPI = '.dh-kpis strong, .dh-avg strong, .tn-tile b, .st-hero-grid b, .td-kpi strong';
    const seen = new Set();
    const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
        if (!e.isIntersecting) return;
        io.unobserve(e.target);
        const key = location.pathname + '|' + (e.target.parentElement ? e.target.parentElement.textContent.trim() : '');
        if (seen.has(key)) return;
        seen.add(key);
        window.fcCountUp(e.target, 1000);
    }), { threshold: .5 }) : null;
    function scan(root) {
        if (!io || still.matches || !root.querySelectorAll) return;
        if (root.matches && root.matches(KPI)) io.observe(root);
        root.querySelectorAll(KPI).forEach(el => io.observe(el));
    }

    // the picture in the head of a league match: slower than the page
    let ticking = false;
    function parallax() {
        ticking = false;
        const vh = window.innerHeight;
        document.querySelectorAll('.tm-dhead--home, .tm-dhead--away').forEach(el => {
            const r = el.getBoundingClientRect();
            if (r.bottom < 0 || r.top > vh) return;
            // never move further than the picture reaches over the card (1200 × 480 pictures, cover;
            // phones show it at 125 % height, mobile.css)
            const ih = window.innerWidth < 768 ? r.height * 1.25 : Math.max(r.height, r.width * 0.4);
            const room = (ih - r.height) / 2;
            const off = Math.max(-room, Math.min(room, (r.top + r.height / 2 - vh / 2) * -0.18)).toFixed(1);
            el.style.backgroundPosition = `0 0, right calc(50% + ${off}px)`;
        });
    }

    function start() {
        if (still.matches) return;
        scan(document.body);
        new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) scan(n); })))
            .observe(document.body, { childList: true, subtree: true });
        window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(parallax); } }, { passive: true });
        parallax();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
