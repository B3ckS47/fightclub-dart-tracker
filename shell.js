// ── DESKTOP SHELL ──
// Builds the fixed sidebar of the desktop design (desktop.css, from 1024px).
// Loaded in the <head> of every page right after ui-utils.js. On phones and
// tablets the sidebar is hidden by CSS and the old top bars stay as they are.
//  - Menu entries depend on the role, like the tiles on the start page
//  - While a game or training is running the sidebar shrinks to icons
(function () {
    'use strict';

    const html = document.documentElement;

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
        'training-calc': 'training', 'training-stats': 'training', 'training-plan': 'training',
        tournaments: 'turniere', 'tournament-create': 'turniere', 'tournament-view': 'turniere', 'tournament-summary': 'turniere',
        party: 'party', 'party-vault': 'party', 'party-golf': 'party', 'party-ships': 'party', 'party-meteor': 'party',
        dashboard: 'statistik', 'player-profile': 'statistik',
        punkte: 'punkte', schedule: 'termine',
        fines: 'strafen', 'fines-detail': 'strafen',
        spieltag: 'spieltage', 'spieltag-detail': 'spieltage',
        admin: 'admin', settings: 'einstellungen'
    };
    const active = SECTION[page] || '';
    html.classList.add('fc-p-' + page);

    // Page title of the desktop layout (the first card's own heading is
    // hidden there when it says the same). null: the page has its own header.
    const TITLES = {
        game: ['Neues Spiel', 'Gegner, Modus und Länge wählen'],
        training: ['Training', 'Wähle eine Trainingsform'],
        'training-clock': ['Around the Clock'], 'training-bobs27': ["Bob's 27"], 'training-checkout': ['Checkout-Training'],
        'training-jdc': ['JDC Challenge'], 'training-aim': ['Aim-Training'], 'training-calc': ['Rechnen'],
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
        logout:    'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10'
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
            : `<a href="${e[2]}" aria-label="${e[1]}"${e[0] === active ? ' aria-current="page"' : ''}>${icon(I[e[0]])}<span>${e[1]}</span></a>`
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
                    <div class="fc-user-avatar" id="fc-user-avatar">${esc(initials)}</div>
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
        loadAvatar();
    }

    // Profile picture in the menu: shown at once from the last visit, then
    // refreshed from the database (players.avatar_url of the logged-in player)
    const AVATAR_KEY = 'fc47_avatar';
    function setAvatar(url) {
        const el = document.getElementById('fc-user-avatar');
        if (!el) return;
        if (url) {
            let img = el.querySelector('img');
            if (!img) { img = document.createElement('img'); img.alt = ''; img.onerror = () => setAvatar(null); }
            if (img.getAttribute('src') !== url) img.src = url;
            el.textContent = '';
            el.appendChild(img);
        } else if (user) {
            el.textContent = (user.username || '?').slice(0, 2).toUpperCase();
        }
    }
    function loadAvatar() {
        if (!user || !user.player_id) return;
        try {
            const c = JSON.parse(localStorage.getItem(AVATAR_KEY) || 'null');
            if (c && String(c.pid) === String(user.player_id)) setAvatar(c.url);
        } catch (e) { /* no cache */ }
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
