// ── SETTINGS, DESKTOP ──
// From 1024px settings.html becomes a settings page like on a computer: a
// section list on the left, and on the right one section after the other,
// each as rows of "what it is" (with a short explanation) and the control
// next to it. The page's own inputs and buttons (picture upload, push
// reminder, Autodarts link, password form) are moved into the rows, so every
// handler of settings.html keeps working; the two switches call the page's
// toggle functions. Below 1024px the same page without the section list; on
// phones without Autodarts, and the password form opens as a sheet.
(function () {
    'use strict';


    const $ = id => document.getElementById(id);
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const user = (() => { try { return JSON.parse((window.fcGetUser ? fcGetUser() : sessionStorage.getItem('fc47_user')) || '{}'); } catch (e) { return {}; } })();
    const wrap = $('settings-wrapper');
    if (!wrap || !user.username) return;
    document.documentElement.classList.add('fc-sx');

    const mem = user.role === 'ipad' ? null : user.membership || (user.role === 'guest' ? 'guest' : 'active');
    const roleText = [user.role === 'admin' ? 'Admin' : '', user.role === 'ipad' ? 'Vereins-iPad' : '',
        mem === 'active' ? 'aktives Mitglied' : mem === 'passive' ? 'passives Mitglied' : mem === 'guest' ? 'Gast' : ''].filter(Boolean).join(', ');
    const hasPlayer = !!user.player_id;
    // birthday (birthday-kit.js, sql/geburtstage.sql): own day and month; the push goes to members only
    const hasBd = hasPlayer && mem !== null && !!window.FcBirthday;
    const bdPush = (mem === 'active' || mem === 'passive') && !!window.FcBirthday;

    const SECTIONS = [
        ['profil', 'Profil'], ['darstellung', 'Darstellung'], ['spielen', 'Spielen'],
        ['app', 'App'], ['autodarts', 'Autodarts'], ['passwort', 'Passwort']
    ];
    const row = (title, help, control, id) => `<div class="sx-row"${id ? ` id="${id}"` : ''}><div class="sx-row-text"><b>${title}</b>${help ? `<small>${help}</small>` : ''}</div><div class="sx-row-ctl">${control}</div></div>`;
    const sw = (id, label) => `<label class="ad-switch sx-switch"><input type="checkbox" id="${id}"><i aria-hidden="true"></i><span class="sr-only">${label}</span></label>`;
    const mini = t => `<span class="sx-mini sx-mini--${t}" aria-hidden="true"><i class="sx-mini-side"></i><span class="sx-mini-main"><i class="sx-mini-h"></i><span class="sx-mini-row"><i class="sx-mini-card"><b></b></i><i class="sx-mini-card"><b></b></i></span><i class="sx-mini-card"><b></b></i></span></span>`;

    const root = document.createElement('div');
    root.className = 'st sx';
    root.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Einstellungen</h1><p>Angemeldet als ${esc(user.username)}${roleText ? `, ${esc(roleText)}` : ''}</p></div></header>
        <div class="sx-layout">
            <nav class="sx-nav" aria-label="Bereiche der Einstellungen">${SECTIONS.map(([id, t], i) => `<a href="#sx-${id}" data-sx="${id}"${i === 0 ? ' aria-current="true"' : ''}>${t}</a>`).join('')}</nav>
            <div class="sx-content">
                <section class="st-card sx-sec" id="sx-profil" aria-labelledby="sx-profil-h"><h2 id="sx-profil-h">Profil</h2>
                    ${row('Profilbild', hasPlayer ? 'Erscheint in Ranglisten, Spielen, Terminen und auf der Punkteanzeige. Wird quadratisch zugeschnitten.' : 'Dieses Konto hat kein Spielerprofil und damit kein Bild.', `<span class="sx-pic"><span id="sx-av"></span><span class="sx-pic-btns" id="sx-pic-btns">${hasPlayer ? '<button type="button" class="st-btn st-btn--ghost" id="sx-pic">Bild hochladen</button>' : ''}</span></span>`, 'sx-pic-row')}
                    ${row('Name', 'Mit diesem Namen meldest du dich an. Ändern kann ihn ein Admin in der Verwaltung.', `<span class="sx-value">${esc(user.username)}</span>`)}
                    ${hasBd ? row('Geburtstag', 'Ohne Jahr. Steht im Kalender, und an dem Tag gratuliert der Verein per Push. Leer lassen geht auch.', '<span class="sx-stack" id="sx-bd"></span>') : ''}
                    ${row('Rolle', '', `<span class="sx-value">${esc(roleText || '–')}</span>`)}
                </section>
                <section class="st-card sx-sec" id="sx-darstellung" aria-labelledby="sx-darstellung-h"><h2 id="sx-darstellung-h">Darstellung</h2>
                    ${row('Farbschema', 'Gilt nur auf diesem Gerät.', `<span class="sx-themes" role="radiogroup" aria-label="Farbschema"><button type="button" class="sx-theme" data-theme-pick="light" role="radio">${mini('light')}<span>Hell</span></button><button type="button" class="sx-theme" data-theme-pick="dark" role="radio">${mini('dark')}<span>Dunkel</span></button></span>`)}
                </section>
                <section class="st-card sx-sec" id="sx-spielen" aria-labelledby="sx-spielen-h"><h2 id="sx-spielen-h">Spielen</h2>
                    ${row('Ton bei 180 und High Finish', 'Ab 100 Punkten Finish. Die Animation läuft immer, nur der Ton lässt sich ausschalten.', `<span class="sx-inline">${sw('sx-fx', 'Ton bei 180 und High Finish')}<span class="sx-sep"></span><button type="button" class="st-link sx-link" data-fx="180">180 ansehen</button><button type="button" class="st-link sx-link" data-fx="hf">High Finish ansehen</button></span>`)}
                </section>
                <section class="st-card sx-sec" id="sx-app" aria-labelledby="sx-app-h"><h2 id="sx-app-h">App</h2>
                    ${row('Angemeldet bleiben', 'Du bleibst auch nach dem Schließen des Browsers oder der App angemeldet. Auf fremden Geräten besser aus.', sw('sx-stay', 'Angemeldet bleiben'))}
                    ${row('Push-Nachrichten', 'Erinnerung 24 Stunden vor einem Termin, wenn du noch nicht abgestimmt hast, neue Termine, Einladungen zu Online-Spielen, deine Spieltag-Aufstellung, dein nächstes Turnierspiel und neue Strafen. Gilt für dieses Gerät; auf dem iPhone nur, wenn FlightClub auf dem Home-Bildschirm installiert ist.', '<span class="sx-inline" id="sx-push"></span>')}
                    ${bdPush ? row('Geburtstage im Verein', 'Push-Nachricht morgens um 9 Uhr, wenn ein Mitglied Geburtstag hat. Gilt für alle deine Geräte.', sw('sx-bd-push', 'Geburtstage im Verein')) : ''}
                </section>
                <section class="st-card sx-sec" id="sx-autodarts" aria-labelledby="sx-autodarts-h"><h2 id="sx-autodarts-h">Autodarts</h2>
                    <p class="st-note sx-intro">Mit Autodarts werden deine Darts automatisch erkannt und in FlightClub eingetragen, in allen Trainings, gegen den Bot und im Einzel gegen andere Spieler.</p>
                    ${row('Verknüpfung', 'Ein persönlicher Code verbindet dein Autodarts mit deinem Konto.', '<span class="sx-stack" id="sx-ad-link"></span>')}
                    ${row('Autodarts-Rechner', 'IP-Adresse des Rechners mit Autodarts, auf diesem Rechner selbst <b>localhost</b>. Wird an deinem Konto gespeichert, <b>localhost</b> nur auf diesem Gerät.', '<span class="sx-stack" id="sx-ad-host"></span>')}
                    ${row('Punkteanzeige am Board', 'Großer Punktestand für einen Bildschirm am Board. Dort anmelden und die Anzeige öffnen, sie folgt deinem Spiel automatisch.', '<span class="sx-inline" id="sx-ad-board"></span>')}
                    ${row('Einrichtung', 'Einmalig am Rechner mit Autodarts.', '<span class="sx-stack" id="sx-ad-steps"></span>')}
                </section>
                <section class="st-card sx-sec sx-pw-card"><h2>Passwort</h2>
                    <button type="button" class="sx-row sx-pw-open" aria-haspopup="dialog" aria-controls="sx-passwort"><span class="sx-row-text"><b>Passwort ändern</b><small>Mit deinem aktuellen und einem neuen Passwort.</small></span><span class="sx-chev" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></span></button>
                </section>
                <div class="sx-scrim" data-pw-close hidden></div>
                <section class="st-card sx-sec" id="sx-passwort" aria-labelledby="sx-passwort-h"><h2 id="sx-passwort-h">Passwort<span class="sx-pw-title"> ändern</span></h2><button type="button" class="sx-pw-x" data-pw-close aria-label="Schließen">×</button>
                    ${row('Aktuelles Passwort', '', '<span id="sx-pw-cur"></span>')}
                    ${row('Neues Passwort', '', '<span id="sx-pw-new"></span>')}
                    ${row('Neues Passwort bestätigen', '', '<span id="sx-pw-rep"></span>')}
                    <div class="sx-row sx-row--end"><div></div><div class="sx-row-ctl sx-inline" id="sx-pw-btn"></div></div>
                </section>
            </div>
        </div>`;
    wrap.appendChild(root);

    const move = (el, to) => { if (el && to) to.appendChild(el); return el; };

    // profile picture
    move(document.querySelector('#settings-wrapper .settings-avatar-wrap'), $('sx-av'));
    const rm = move($('avatar-remove-btn'), $('sx-pic-btns'));
    if (rm) rm.classList.add('st-btn', 'st-btn--ghost', 'sx-danger');
    move($('avatar-msg'), $('sx-pic-btns'));
    if ($('sx-pic')) $('sx-pic').addEventListener('click', () => $('avatar-file-input').click());

    // birthday: saved as soon as day and month are chosen (or both cleared)
    if (hasBd) {
        const box = $('sx-bd');
        const paint = b => { box.innerHTML = FcBirthday.pickerHtml('me', b && b.m, b && b.d); };
        paint(null);
        box.querySelectorAll('select').forEach(x => { x.disabled = true; });
        FcBirthday.list(true).then(l => paint(l.find(b => b.pid === String(user.player_id))), () => paint(null));
        box.addEventListener('change', async () => {
            const r = FcBirthday.readPicker(box);
            if (!r.ok) { if (r.msg) showToast(r.msg, 'info'); return; }
            try {
                await FcBirthday.set(user.player_id, r.m, r.d);
                showToast(r.m ? `Gespeichert: ${FcBirthday.label(r.m, r.d)}` : 'Geburtstag entfernt.', 'success');
            } catch (e) {
                showToast(/function|schema cache/i.test(String(e && e.message)) ? 'Geburtstage sind noch nicht eingerichtet.' : 'Fehler: ' + String((e && e.message) || e), 'error');
            }
        });
    }
    const bdSw = $('sx-bd-push');
    if (bdSw) {
        bdSw.checked = true; bdSw.disabled = true;
        FcBirthday.pref().then(on => { bdSw.checked = on; bdSw.disabled = false; }, () => { bdSw.disabled = false; });
        bdSw.addEventListener('change', async () => {
            try { await FcBirthday.setPref(bdSw.checked); showToast(bdSw.checked ? 'Geburtstags-Push ist an.' : 'Geburtstags-Push ist aus.', 'success'); }
            catch (e) { bdSw.checked = !bdSw.checked; showToast('Fehler: ' + String((e && e.message) || e), 'error'); }
        });
    }

    // switches: the page's functions keep the stored value and the phone view in step
    const fx = $('sx-fx'), stay = $('sx-stay');
    const sync = () => {
        if (fx && window.getSoundFx) fx.checked = getSoundFx();
        if (stay && window.getStayLoggedIn) stay.checked = getStayLoggedIn();
    };
    sync();
    if (fx) fx.addEventListener('change', () => { if (typeof toggleSoundFx === 'function') toggleSoundFx(); sync(); });
    if (stay) stay.addEventListener('change', () => { if (typeof toggleStayLoggedIn === 'function') toggleStayLoggedIn(); sync(); });
    root.querySelectorAll('[data-fx]').forEach(b => b.addEventListener('click', () => {
        if (!window.gameFx) return;
        if (b.dataset.fx === '180') gameFx.celebrate180('Vorschau'); else gameFx.celebrateHighFinish('Vorschau', 134);
    }));

    // push reminder: status text and the page's button
    move($('push-status-text'), $('sx-push'));
    move($('push-test-btn'), $('sx-push'));
    const pb = move($('push-toggle-btn'), $('sx-push'));
    if (pb) { pb.className = 'st-btn st-btn--ghost'; pb.style.minWidth = ''; }
    move($('push-msg'), $('sx-push'));

    // Autodarts (its script shows the card only for players)
    const ad = $('autodarts-card');
    const adSec = $('sx-autodarts');
    if (ad) {
        move($('autodarts-status-text'), $('sx-ad-link'));
        const lb = $('autodarts-link-btn'), ub = $('autodarts-unlink-btn');
        const btns = document.createElement('span'); btns.className = 'sx-inline';
        move(lb, btns); move(ub, btns);
        if (lb) { lb.className = 'st-btn st-btn--solid'; lb.style.minWidth = ''; }
        if (ub) { ub.className = 'st-btn st-btn--ghost sx-danger'; ub.style.marginTop = ''; }
        $('sx-ad-link').appendChild(btns);
        move($('autodarts-token-wrap'), $('sx-ad-link'));
        move($('autodarts-msg'), $('sx-ad-link'));
        const host = $('autodarts-host');
        if (host) {
            const line = document.createElement('span'); line.className = 'sx-inline';
            const open = host.parentElement.querySelector('button');
            move(host, line); move(open, line);
            if (open) open.className = 'st-btn st-btn--ghost';
            $('sx-ad-host').appendChild(line);
            move($('autodarts-host-msg'), $('sx-ad-host'));
        }
        const board = ad.querySelector('a[href="anzeige.html"]');
        if (board) { board.className = 'st-btn st-btn--ghost'; move(board, $('sx-ad-board')); }
        const steps = ad.querySelector('ol');
        if (steps) {
            const d = document.createElement('details');
            d.className = 'sx-steps';
            d.innerHTML = '<summary>Anleitung anzeigen</summary>';
            d.appendChild(steps);
            $('sx-ad-steps').appendChild(d);
        }
        const show = () => {
            const off = ad.style.display === 'none';
            adSec.hidden = off;
            const link = root.querySelector('[data-sx="autodarts"]'); if (link) link.hidden = off;
        };
        show(); new MutationObserver(show).observe(ad, { attributes: true, attributeFilter: ['style'] });
    } else adSec.hidden = true;

    // password
    move($('current-password'), $('sx-pw-cur'));
    move($('new-password'), $('sx-pw-new'));
    move($('confirm-password'), $('sx-pw-rep'));
    const pwb = document.querySelector('#settings-wrapper .settings-form > button');
    if (pwb) { pwb.className = 'st-btn st-btn--solid'; move(pwb, $('sx-pw-btn')); }
    move($('settings-msg'), $('sx-pw-btn'));
    root.querySelectorAll('.sx-content .input-field').forEach(i => i.classList.add('st-input', 'sx-input'));

    // below 1024px the password form opens as a sheet
    const pwSec = $('sx-passwort'), scrim = root.querySelector('.sx-scrim'), opener = root.querySelector('.sx-pw-open');
    const narrow = window.matchMedia('(max-width: 1023px)');
    const pwSheet = open => {
        document.documentElement.classList.toggle('sx-pw-sheet', open);
        scrim.hidden = !open;
        if (open) { pwSec.setAttribute('role', 'dialog'); pwSec.setAttribute('aria-modal', 'true'); const f = $('current-password'); if (f) f.focus(); }
        else { pwSec.removeAttribute('role'); pwSec.removeAttribute('aria-modal'); }
    };
    opener.addEventListener('click', () => pwSheet(true));
    root.querySelectorAll('[data-pw-close]').forEach(b => b.addEventListener('click', () => { pwSheet(false); opener.focus(); }));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.documentElement.classList.contains('sx-pw-sheet')) { pwSheet(false); opener.focus(); } });
    narrow.addEventListener('change', e => { if (!e.matches) pwSheet(false); });

    // colour scheme through the page's selectTheme()
    const mark = () => {
        const t = (window.getTheme && getTheme()) || 'dark';
        root.querySelectorAll('[data-theme-pick]').forEach(b => { const on = b.dataset.themePick === t; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', on); });
    };
    root.addEventListener('click', e => {
        const b = e.target.closest('[data-theme-pick]');
        if (!b) return;
        if (typeof selectTheme === 'function') selectTheme(b.dataset.themePick); else if (window.setTheme) setTheme(b.dataset.themePick);
        mark();
    });
    mark();

    // section list: smooth jump and the current section marked while scrolling
    const links = [...root.querySelectorAll('.sx-nav a')];
    root.querySelector('.sx-nav').addEventListener('click', e => {
        const a = e.target.closest('a[data-sx]');
        if (!a) return;
        e.preventDefault();
        $('sx-' + a.dataset.sx).scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    const io = new IntersectionObserver(entries => {
        entries.forEach(en => {
            if (!en.isIntersecting) return;
            const id = en.target.id.replace('sx-', '');
            links.forEach(a => { if (a.dataset.sx === id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
        });
    }, { rootMargin: '-20% 0px -70% 0px' });
    root.querySelectorAll('.sx-sec').forEach(s => io.observe(s));
})();
