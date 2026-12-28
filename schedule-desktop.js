// ── APPOINTMENTS (PC, TABLET AND PHONE) ──
// From 1024px schedule.html gets its own layout: the next appointment large
// with your answer and who is still open, the further ones as rows with quick
// answers, the archive as a table with the fines, a month calendar and your
// attendance this season. A click on an appointment opens its own detail view
// (schedule.html?id=…): upcoming ones with every answer, past ones with who was
// there, the games of that evening and the fines.
// The data, voting, guests and the new/edit form stay in schedule.js; this file
// reads its state after every renderAll() (event 'fc-schedule') and calls its
// functions. Below 1024px the same data gets the phone and tablet layout
// (further below, styles in mobile.css).
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const html = document.documentElement;
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const TYPES = {
        Training:   { label: 'Training', cls: 'tm-t1' },
        Gameday:    { label: 'Spieltag', cls: 'tm-t2' },
        Tournament: { label: 'Turnier',  cls: 'tm-t3' },
        Event:      { label: 'Event',    cls: 'tm-t4' }
    };
    const typeOf = a => TYPES[a.type] || TYPES.Event;
    const chip = a => `<span class="tm-chip ${typeOf(a).cls}">${typeOf(a).label}</span>`;

    const ICON_CLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
    const ICON_CAKE = '<svg class="tm-cake" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21h16v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2zM4 16c2 1.5 4 1.5 6 0s4-1.5 6 0 3 1 4 0M12 11V7M12 4.5c.8-.8 1-1.5 0-2.5-1 1-.8 1.7 0 2.5"/></svg>';
    const ICON_PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/></svg>';

    let ready = false;          // schedule.js has delivered its data once
    let root = null;
    let view = idFromUrl();     // null = overview, otherwise an appointment id
    let calMonth = null;        // first day of the month shown in the calendar
    let upShown = 8, pastShown = 10;
    const stats = new Map();    // appointment id -> { games, fines } | 'loading' | 'error'
    let bdList = [];            // birthdays (birthday-kit.js): a row of their own, no appointment

    function idFromUrl() { return new URLSearchParams(location.search).get('id'); }

    // ── state of schedule.js ──
    const me = (typeof currentUser !== 'undefined' && currentUser) || null;
    const isAdmin = !!(me && me.role === 'admin');
    // memberships (sql/rollen.sql): active members are expected to answer,
    // passive members may, guests answer as guests
    const myMem = typeof membershipOf === 'function' ? membershipOf(me) : 'active';
    const isGuest = myMem === 'guest';
    const isDuty = myMem === 'active';
    const isVoter = !!(me && me.role !== 'ipad');
    const allAppts = () => [..._upcomingRaw, ..._pastRaw];
    const byId = id => allAppts().find(a => String(a.id) === String(id));
    const startOf = a => new Date(a.start_time || a.date);
    const endOf = a => {
        if (a.end_time) return new Date(a.end_time);
        const s = startOf(a);
        return new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1);
    };
    const votesOf = a => _allVotesRaw.filter(v => v.appointment_id === a.id);
    const playerById = pid => allPlayers.find(p => String(p.id) === String(pid));
    const pidOfVote = v => v.is_guest ? v.user_id : userToPlayerId[v.user_id];
    const nameOfVote = v => { const p = playerById(pidOfVote(v)); return p ? p.name : (v.username || '?'); };

    // members: every player linked to an app user (as in schedule.js)
    function members() {
        const userOf = {};
        Object.entries(userToPlayerId).forEach(([uid, pid]) => { if (pid) userOf[pid] = uid; });
        return [...(typeof dutyPlayerIds !== 'undefined' ? dutyPlayerIds : memberPlayerIds)].map(pid => {
            const p = playerById(pid);
            return { pid, uid: userOf[pid], name: p ? p.name : '?' };
        }).sort((x, y) => x.name.localeCompare(y.name, 'de'));
    }
    function answers(a) {
        const votes = votesOf(a);
        const yes = votes.filter(v => v.vote === 'yes');
        const no = votes.filter(v => v.vote === 'no');
        const voted = new Set(votes.map(v => String(v.user_id)));
        const open = members().filter(m => !voted.has(String(m.uid)));
        const mine = !me ? null : isGuest
            ? votes.find(v => v.is_guest && String(v.user_id) === String(me.player_id))
            : votes.find(v => v.user_id === me.id);
        return { yes, no, open, mine };
    }

    function avatar(pid, name, size) {
        const s = size || 28;
        const url = pid != null ? avatarByPlayerId[pid] : null;
        return `<span class="st-av" style="width:${s}px;height:${s}px;font-size:${Math.max(9, Math.round(s * 0.36))}px">${url ? `<img src="${esc(url)}" alt="">` : esc(String(name || '?').slice(0, 2).toUpperCase())}</span>`;
    }

    // ── dates ──
    const pad = n => String(n).padStart(2, '0');
    const clock = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const sameDay = (x, y) => x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
    const wdShort = d => d.toLocaleDateString('de-DE', { weekday: 'short' }).replace(/\.?$/, '.');
    const monShort = d => d.toLocaleDateString('de-DE', { month: 'short' });
    const dayMonth = d => `${d.getDate()}.${d.getMonth() + 1}.`;
    const longDate = d => d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    function timeText(a) {
        if (!a.start_time) return 'ganztägig';
        const s = new Date(a.start_time);
        if (!a.end_time) return `${clock(s)} Uhr`;
        const e = new Date(a.end_time);
        return sameDay(s, e) ? `${clock(s)} bis ${clock(e)} Uhr` : `${clock(s)} Uhr bis ${dayMonth(e)} ${clock(e)} Uhr`;
    }
    function relText(a) {
        const status = getApptStatus(a);
        if (status === 'active') return 'läuft gerade';
        const t = new Date(); t.setHours(0, 0, 0, 0);
        const s = startOf(a); s.setHours(0, 0, 0, 0);
        const days = Math.round((s - t) / 86400000);
        if (status === 'past') return days === -1 ? 'gestern' : `vor ${-days} Tagen`;
        return days === 0 ? 'heute' : days === 1 ? 'morgen' : `in ${days} Tagen`;
    }
    const tile = (a, big) => { const d = startOf(a); return `<span class="tm-tile ${typeOf(a).cls}${big ? ' tm-tile--lg' : ''}" aria-hidden="true"><small>${wdShort(d)}</small><b>${d.getDate()}</b><small>${monShort(d)}</small></span>`; };
    const euro = n => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    const dec1 = n => n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const label = a => `${typeOf(a).label === a.title ? a.title : typeOf(a).label} ${dayMonth(startOf(a))}`;

    // fines of a past training (same rule as the archive card in schedule.js)
    function finesOf(a, votes) {
        if (a.type !== 'Training' || !a.end_time || !_allFinesRaw) return null;
        const win = fineWindow(a);
        const total = _allFinesRaw.filter(f => {
            if ((f.note || '').startsWith('appt:')) return false;
            const t = new Date(f.created_at).getTime();
            return t >= win.start && t <= win.end;
        }).reduce((s, f) => s + parseFloat(f.amount), 0);
        const present = votes.filter(v => v.vote === 'yes' && !v.is_guest).length;
        return { total, perHead: present ? total / present : 0 };
    }

    // ── shell ──
    function ensure() {
        if (root && root.isConnected) return root;
        root = document.createElement('div');
        root.addEventListener('click', onClick);
        document.querySelector('.app-wrapper').appendChild(root);
        return root;
    }

    function go(id) {
        const sheet = !mq.matches && !mqTab.matches;   // phone: the appointment opens over the list
        if (id != null && view == null) pushed = true;
        if (id == null) pushed = false;
        view = id == null ? null : String(id);
        history.pushState(null, '', view ? `?id=${encodeURIComponent(view)}` : location.pathname);
        if (view && sheet) sheetTab = 'yes';
        draw();
        if (!sheet || !view) window.scrollTo(0, 0);
    }
    window.addEventListener('popstate', () => { view = idFromUrl(); if (!view) pushed = false; draw(); });

    function onClick(e) {
        const act = e.target.closest('[data-act]');
        if (act) {
            const id = act.dataset.id;
            switch (act.dataset.act) {
                case 'yes': case 'no': {
                    const a = byId(id);
                    if (act.getAttribute('aria-pressed') === 'true' || !a) break;   // already your answer
                    castVote(a.id, act.dataset.act);
                    break;
                }
                case 'tab': sheetTab = act.dataset.tab; draw(); { const t = root.querySelector(`[data-tab="${sheetTab}"]`); if (t) t.focus({ preventScroll: true }); } break;
                case 'close': closeDetail(); break;
                case 'more-past-m': if (mqTab.matches) pastShown += 15; else mPastShown += 10; draw(); break;
                case 'guest': openGuestSheet(byId(id).id); break;
                case 'rm-guest': removeGuestVote(byId(id).id, act.dataset.guest); break;
                case 'edit': openApptSheet(byId(id).id); break;
                case 'new': openApptSheet(); break;
                case 'ics': addToCalendar(byId(id)); break;
                case 'filter': setScheduleFilter(act.dataset.type); break;
                case 'more-up': upShown += 8; draw(); break;
                case 'more-past': pastShown += 15; draw(); break;
                case 'cal': calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + Number(act.dataset.step), 1); draw(); break;
                case 'back': e.preventDefault(); go(null); break;
            }
            return;
        }
        const open = e.target.closest('[data-open]');
        if (open && !e.target.closest('a')) go(open.dataset.open);
        const bh = e.target.closest('[data-href]');
        if (bh && !e.target.closest('a')) location.href = bh.dataset.href;
    }

    // ── calendar file (.ics) ──
    function downloadIcs(a) {
        if (!a) return;
        const icsEsc = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
        const utc = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
        const ymd = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
        let when;
        if (a.start_time) {
            const s = new Date(a.start_time);
            const e = a.end_time ? new Date(a.end_time) : new Date(s.getTime() + 3 * 3600000);
            when = [`DTSTART:${utc(s)}`, `DTEND:${utc(e)}`];
        } else {
            const s = startOf(a);
            when = [`DTSTART;VALUE=DATE:${ymd(s)}`, `DTEND;VALUE=DATE:${ymd(new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1))}`];
        }
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FlightClub 47//Termine//DE', 'BEGIN:VEVENT',
            `UID:${a.id}@flightclub47`, `DTSTAMP:${utc(new Date())}`, ...when,
            `SUMMARY:${icsEsc(a.title)}`, ...(placeFor(a) ? [`LOCATION:${icsEsc(placeFor(a))}`] : []),
            `DESCRIPTION:${icsEsc(typeOf(a).label + ' im FlightClub 47')}`, 'END:VEVENT', 'END:VCALENDAR'];
        const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `${(a.title || 'Termin').replace(/[^\wäöüÄÖÜß -]/g, '').trim() || 'Termin'} ${ymd(startOf(a))}.ics`;
        document.body.appendChild(link);
        link.click();
        setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
    }
    // Trainings without a full address (only "GSG-Treff") get the address of
    // the club's home (TRAINING_PLACE in schedule.js), so the route finds it
    function placeFor(a) {
        const home = typeof TRAINING_PLACE !== 'undefined' ? TRAINING_PLACE : '';
        if (a.type === 'Training' && home && !/\d/.test(a.place || '')) return home;
        return a.place || '';
    }
    // Google Maps opens straight with the route from where you are
    const routeUrl = a => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(placeFor(a))}`;
    // Android: Google Calendar opens the filled-in event (it cannot take a
    // calendar file there); everywhere else the .ics file
    const isAndroid = /Android/i.test(navigator.userAgent || '');
    function googleCalUrl(a) {
        const utc = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
        const ymd = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
        let dates;
        if (a.start_time) {
            const st = new Date(a.start_time);
            const en = a.end_time ? new Date(a.end_time) : new Date(st.getTime() + 3 * 3600000);
            dates = `${utc(st)}/${utc(en)}`;
        } else {
            const st = startOf(a);
            dates = `${ymd(st)}/${ymd(new Date(st.getFullYear(), st.getMonth(), st.getDate() + 1))}`;
        }
        const q = new URLSearchParams({ action: 'TEMPLATE', text: a.title || 'Termin', dates, details: typeOf(a).label + ' im FlightClub 47' });
        if (placeFor(a)) q.set('location', placeFor(a));
        return 'https://calendar.google.com/calendar/render?' + q.toString();
    }
    function addToCalendar(a) {
        if (!a) return;
        if (isAndroid) { window.open(googleCalUrl(a), '_blank', 'noopener'); return; }
        downloadIcs(a);
    }

    // ── your answer ──
    function answerBox(a, ans) {
        const status = getApptStatus(a);
        if (status === 'past' || !isVoter) return '';
        if (status === 'active') return `<div class="tm-answer"><span class="st-note">Die Abstimmung ist geschlossen, der Termin läuft.</span></div>`;
        const id = esc(a.id);
        if (!ans.mine) return `<div class="tm-answer"><span class="tm-ask${isDuty ? '' : ' tm-ask--soft'}">${isGuest ? 'Kommst du als Gast?' : isDuty ? 'Du hast noch nicht geantwortet' : 'Kommst du? Die Antwort ist freiwillig.'}</span>
            <div class="tm-answer-btns"><button type="button" class="st-btn tm-yes" data-act="yes" data-id="${id}">Ich bin dabei</button><button type="button" class="st-btn st-btn--danger" data-act="no" data-id="${id}">Absagen</button></div></div>`;
        const yes = ans.mine.vote === 'yes';
        return `<div class="tm-answer">${yes ? '<span class="st-chip st-chip--win tm-mine">Du bist dabei</span>' : '<span class="st-chip st-chip--lose tm-mine">Du hast abgesagt</span>'}
            <div class="tm-answer-btns">${yes
                ? `<button type="button" class="st-btn st-btn--danger" data-act="no" data-id="${id}">Doch absagen</button>`
                : `<button type="button" class="st-btn st-btn--ghost" data-act="yes" data-id="${id}">Doch dabei</button>`}</div></div>`;
    }

    function nameList(list, a, removable) {
        if (!list.length) return '<span class="st-note">Niemand</span>';
        return `<ul class="tm-names">${list.map(v => `<li>${avatar(pidOfVote(v), nameOfVote(v), 30)}<span>${esc(nameOfVote(v))}</span>${v.is_guest ? '<span class="st-chip">Gast</span>' : (typeof userMembership !== 'undefined' && userMembership[v.user_id] === 'passive') ? '<span class="st-chip">Passiv</span>' : ''}${removable && v.is_guest
            ? `<button type="button" class="st-x" data-act="rm-guest" data-id="${esc(a.id)}" data-guest="${esc(v.user_id)}" aria-label="${esc(nameOfVote(v))} entfernen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}</li>`).join('')}</ul>`;
    }
    const openNames = open => open.length <= 3 ? open.map(m => m.name).join(', ') : `${open.slice(0, 3).map(m => m.name).join(', ')} und ${open.length - 3} weitere`;

    // ── overview ──
    function hero(a) {
        const ans = answers(a);
        const status = getApptStatus(a);
        const canVote = isVoter && status === 'upcoming';
        return `<section class="st-card tm-hero" aria-labelledby="tm-next-h">
            <div class="tm-hero-top">
                ${tile(a, true)}
                <div class="tm-hero-text">
                    <span class="tm-kicker">${status === 'active' ? 'Läuft gerade' : `Als Nächstes, ${relText(a)}`}</span>
                    <h2 id="tm-next-h"><button type="button" class="tm-link" data-open="${esc(a.id)}">${esc(a.title)}</button></h2>
                    <div class="tm-meta">${chip(a)}<span>${esc(timeText(a))}</span>${a.place ? `<span>${esc(a.place)}</span>` : ''}</div>
                </div>
                ${answerBox(a, ans)}
            </div>
            <div class="tm-cols">
                <div><b class="tm-h-yes">Zugesagt, ${ans.yes.length}</b>${nameList(ans.yes, a, canVote && !isGuest)}</div>
                <div><b class="tm-h-no">Abgesagt, ${ans.no.length}</b>${nameList(ans.no, a)}</div>
                <div><b class="tm-h-open">Noch offen, ${ans.open.length}</b>${ans.open.length
                    ? `<div class="tm-faces">${ans.open.map(m => avatar(m.pid, m.name, 30)).join('')}</div><span class="st-note">${esc(openNames(ans.open))}</span>`
                    : '<span class="st-note">Alle haben geantwortet</span>'}</div>
            </div>
            <div class="tm-btns"><button type="button" class="st-btn st-btn--ghost" data-open="${esc(a.id)}">Details</button>${canVote && !isGuest
                ? `<button type="button" class="st-btn st-btn--ghost" data-act="guest" data-id="${esc(a.id)}">Gast hinzufügen</button>` : ''}${isAdmin
                ? `<button type="button" class="st-btn st-btn--ghost" data-act="edit" data-id="${esc(a.id)}">Bearbeiten</button>` : ''}</div>
        </section>`;
    }

    // ── birthdays: a row of their own between the appointments and a dot in the
    // calendar, only under "Alle"; a tap opens the profile ──
    const bdHref = b => `player-profile.html?id=${encodeURIComponent(b.pid)}`;
    const bdTile = (d, big) => `<span class="tm-tile tm-t5${big ? ' tm-tile--lg' : ''}" aria-hidden="true"><small>${wdShort(d)}</small><b>${d.getDate()}</b><small>${monShort(d)}</small></span>`;
    const bdAv = (b, s) => `<span class="st-av" style="width:${s}px;height:${s}px;font-size:${Math.max(9, Math.round(s * 0.36))}px">${b.avatar ? `<img src="${esc(b.avatar)}" alt="">` : esc(String(b.name).slice(0, 2).toUpperCase())}</span>`;
    const bdSub = d => sameDay(d, new Date()) ? 'Heute' : 'Ganzer Tag';
    const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    // birthdays from today up to the last appointment shown (or eight weeks ahead)
    function bdShown(rest) {
        if (_scheduleFilter || !bdList.length || !window.FcBirthday) return [];
        let to;
        if (rest.length > upShown) to = dayStart(startOf(rest[upShown - 1]));
        else { to = dayStart(new Date()); to.setDate(to.getDate() + 56); }
        return FcBirthday.between(bdList, new Date(), to);
    }
    // appointments and birthdays in date order (birthdays first on the same day)
    function mergeRows(appts, bds) {
        const items = appts.map(a => ({ t: startOf(a).getTime(), d: startOf(a), a }))
            .concat(bds.map(x => ({ t: x.date.getTime() - 1, d: x.date, bd: x })));
        return items.sort((p, q) => p.t - q.t);
    }
    function bdRow(x) {
        const b = x.b;
        return `<a class="tm-row tm-bd" href="${bdHref(b)}">${bdTile(x.date)}
            <div class="tm-row-main"><span class="tm-row-title"><span class="tm-link">${esc(b.name)} hat Geburtstag</span><span class="tm-chip tm-t5">Geburtstag</span></span>
                <span class="tm-row-sub">${bdSub(x.date)}</span></div>
            <span class="tm-counts"></span>
            <span class="tm-row-mine">${bdAv(b, 34)}</span></a>`;
    }

    function upRow(a) {
        const ans = answers(a);
        const status = getApptStatus(a);
        let mine = '';
        if (isVoter && status === 'upcoming') {
            mine = !ans.mine
                ? `<span class="tm-quick"><button type="button" class="st-btn tm-yes" data-act="yes" data-id="${esc(a.id)}">Dabei</button><button type="button" class="st-btn st-btn--danger" data-act="no" data-id="${esc(a.id)}">Absagen</button></span>`
                : ans.mine.vote === 'yes' ? '<span class="st-chip st-chip--win">Du bist dabei</span>' : '<span class="st-chip st-chip--lose">Du hast abgesagt</span>';
        } else if (status === 'active') mine = '<span class="st-chip st-chip--win">Läuft</span>';
        return `<div class="tm-row" data-open="${esc(a.id)}">${tile(a)}
            <div class="tm-row-main"><span class="tm-row-title"><button type="button" class="tm-link" data-open="${esc(a.id)}">${esc(a.title)}</button>${chip(a)}</span>
                <span class="tm-row-sub">${esc(timeText(a))}${a.place ? `, ${esc(a.place)}` : ''}</span></div>
            <span class="tm-counts"><span><b class="tm-c-yes">${ans.yes.length}</b> zu</span><span><b class="tm-c-no">${ans.no.length}</b> ab</span><span><b>${ans.open.length}</b> offen</span></span>
            <span class="tm-row-mine">${mine}</span></div>`;
    }

    function calendar() {
        if (!calMonth) { const n = new Date(); calMonth = new Date(n.getFullYear(), n.getMonth(), 1); }
        const y = calMonth.getFullYear(), m = calMonth.getMonth();
        const today = new Date();
        const byDay = {};
        allAppts().forEach(a => {
            const d = startOf(a);
            if (d.getFullYear() === y && d.getMonth() === m) (byDay[d.getDate()] = byDay[d.getDate()] || []).push(a);
        });
        Object.values(byDay).forEach(l => l.sort((p, q) => startOf(p) - startOf(q)));
        const bdDay = {};
        if (!_scheduleFilter && window.FcBirthday) FcBirthday.between(bdList, new Date(y, m, 1), new Date(y, m + 1, 0))
            .forEach(x => (bdDay[x.date.getDate()] = bdDay[x.date.getDate()] || []).push(x.b));
        const lead = (new Date(y, m, 1).getDay() + 6) % 7;
        const days = new Date(y, m + 1, 0).getDate();
        let cells = '<span></span>'.repeat(lead);
        for (let d = 1; d <= days; d++) {
            const list = byDay[d];
            const bds = bdDay[d] || [];
            const isToday = sameDay(new Date(y, m, d), today);
            if (!list && !bds.length) { cells += `<span class="tm-day${isToday ? ' is-today' : ''}">${d}</span>`; continue; }
            const name = `${new Date(y, m, d).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' })}: ${[...(list || []).map(a => a.title), ...bds.map(b => `${b.name} hat Geburtstag`)].join(', ')}`;
            const dots = [...(list || []).map(a => typeOf(a).cls), ...(bds.length ? ['tm-t5'] : [])].slice(0, 3).map(c => `<i class="${c}"></i>`).join('');
            cells += list
                ? `<button type="button" class="tm-day has ${typeOf(list[0]).cls}${isToday ? ' is-today' : ''}" data-open="${esc(list[0].id)}" title="${esc(name)}" aria-label="${esc(name)}">${d}<span class="tm-dots">${dots}</span></button>`
                : `<a class="tm-day has tm-t5${isToday ? ' is-today' : ''}" href="${bdHref(bds[0])}" title="${esc(name)}" aria-label="${esc(name)}">${d}<span class="tm-dots">${dots}</span></a>`;
        }
        const title = calMonth.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
        return `<section class="st-card" aria-label="Kalender">
            <div class="st-card-head"><h2 class="st-h3">${esc(title)}</h2><span class="tm-cal-nav"><button type="button" class="st-x" data-act="cal" data-step="-1" aria-label="Vorheriger Monat"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button><button type="button" class="st-x" data-act="cal" data-step="1" aria-label="Nächster Monat"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button></span></div>
            <div class="tm-cal">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(w => `<span class="tm-wd">${w}</span>`).join('')}${cells}</div>
            <div class="tm-legend">${Object.values(TYPES).map(t => `<span><i class="${t.cls}"></i>${t.label}</span>`).join('')}${bdList.length ? '<span><i class="tm-t5"></i>Geburtstag</span>' : ''}</div>
        </section>`;
    }

    function seasonStart() { const n = new Date(); const s = new Date(n.getFullYear(), 8, 1); return n >= s ? s : new Date(n.getFullYear() - 1, 8, 1); }
    function attendance() {
        if (!isVoter) return '';
        const from = seasonStart();
        const past = _pastRaw.filter(a => startOf(a) >= from);
        const rows = ['Training', 'Gameday', 'Tournament', 'Event'].map(type => {
            const list = past.filter(a => a.type === type);
            if (!list.length) return '';
            const mine = list.filter(a => _allVotesRaw.some(v => v.appointment_id === a.id && v.user_id === me.id && v.vote === 'yes')).length;
            const t = TYPES[type];
            const lbl = { Training: 'Trainings', Gameday: 'Spieltage', Tournament: 'Turniere', Event: 'Events' }[type];
            return `<div class="tm-att"><span><span>${lbl}</span><b>${mine} von ${list.length}</b></span><span class="tm-att-bar"><i class="${t.cls}" style="width:${(mine / list.length * 100).toFixed(1)}%"></i></span></div>`;
        }).join('');
        const sy = from.getFullYear();
        return `<section class="st-card" aria-labelledby="tm-att-h"><div class="st-card-head"><h2 id="tm-att-h" class="st-h3">Deine Teilnahme</h2><span>Saison ${sy}/${String(sy + 1).slice(2)}</span></div>
            ${rows || '<div class="fc-empty"><img src="img/empty/schedule.png" alt="" loading="lazy"><p>In dieser Saison gab es noch keine Termine.</p></div>'}
            <p class="st-note">Jede Trainingsteilnahme gibt 5 Vereinspunkte.</p></section>`;
    }

    function overview() {
        const matches = a => !_scheduleFilter || a.type === _scheduleFilter;
        const up = _upcomingRaw.filter(matches);
        const past = _pastRaw.filter(matches);
        const openCount = isDuty ? _upcomingRaw.filter(a => getApptStatus(a) === 'upcoming' && !answers(a).mine).length : 0;
        const sub = `${_upcomingRaw.length} ${_upcomingRaw.length === 1 ? 'Termin steht' : 'Termine stehen'} an${openCount ? `, bei ${openCount} fehlt noch deine Antwort` : ''}`;
        const seg = `<span class="st-seg" role="group" aria-label="Art filtern"><button type="button" data-act="filter" data-type="" aria-pressed="${!_scheduleFilter}">Alle</button>${Object.entries(TYPES).map(([k, t]) => `<button type="button" data-act="filter" data-type="${k}" aria-pressed="${_scheduleFilter === k}">${t.label}</button>`).join('')}</span>`;

        const rest = up.slice(1);
        const bds = bdShown(rest);
        const upcoming = rest.length || bds.length ? `<section class="st-card" aria-labelledby="tm-up-h"><div class="st-card-head"><h2 id="tm-up-h">Demnächst</h2><span>${rest.length ? `${rest.length} weitere ${rest.length === 1 ? 'Termin' : 'Termine'}` : ''}</span></div>
            <div class="tm-rows">${mergeRows(rest.slice(0, upShown), bds).map(x => x.a ? upRow(x.a) : bdRow(x.bd)).join('')}</div>
            ${rest.length > upShown ? `<button type="button" class="tm-more" data-act="more-up">Weitere Termine anzeigen (${rest.length - upShown})</button>` : ''}</section>` : '';

        const archRows = past.slice(0, pastShown).map(a => {
            const votes = votesOf(a);
            const yes = votes.filter(v => v.vote === 'yes');
            const guests = yes.filter(v => v.is_guest).length;
            const f = finesOf(a, votes);
            const fin = a.type !== 'Training' || !a.end_time ? ['–', '–'] : !_allFinesRaw ? ['…', '…'] : f.total > 0 ? [euro(f.total), euro(f.perHead)] : ['–', '–'];
            const d = startOf(a);
            return `<tr data-open="${esc(a.id)}"><td class="tm-mute">${wdShort(d)}, ${dayMonth(d)}${d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() : ''}</td>
                <td><button type="button" class="tm-link" data-open="${esc(a.id)}">${esc(a.title)}</button></td><td>${chip(a)}</td>
                <td class="num">${yes.length - guests}${guests ? ` <span class="tm-mute">+ ${guests}</span>` : ''}</td><td class="num">${fin[0]}</td><td class="num">${fin[1]}</td></tr>`;
        }).join('');
        const archive = `<section class="st-card st-card--table" aria-labelledby="tm-arch-h"><div class="st-card-head"><h2 id="tm-arch-h">Archiv</h2><span>${past.length} vergangene ${past.length === 1 ? 'Termin' : 'Termine'}</span></div>
            ${past.length ? `<div class="st-scroll"><table class="st-table st-table--rank tm-arch"><thead><tr><th scope="col">Datum</th><th scope="col">Termin</th><th scope="col">Art</th><th scope="col" class="num">Dabei</th><th scope="col" class="num">Strafen gesamt</th><th scope="col" class="num">Ø pro Kopf</th></tr></thead><tbody>${archRows}</tbody></table></div>
            ${past.length > pastShown ? `<button type="button" class="tm-more" data-act="more-past">Weitere Termine anzeigen (${past.length - pastShown})</button>` : ''}
            <p class="st-note">Dabei zählt Mitglieder, Gäste stehen mit „+“ daneben. Ø pro Kopf ist die Durchschnittsstrafe, die Abwesende zahlen.</p>` : '<p class="st-note">Keine vergangenen Termine.</p>'}</section>`;

        const first = up[0];
        const empty = `<section class="st-card"><h2>Keine anstehenden Termine</h2><div class="fc-empty"><img src="img/empty/schedule.png" alt="" loading="lazy"><p>${_scheduleFilter ? 'Für diese Art ist gerade nichts geplant.' : 'Sobald ein Termin angelegt ist, steht er hier.'}</p></div></section>`;
        return `<header class="st-head"><div class="st-head-text"><h1>Termine</h1><p>${esc(sub)}</p></div>
                <div class="st-head-actions">${seg}${isAdmin ? '<button type="button" class="st-btn st-btn--solid" data-act="new">Neuer Termin</button>' : ''}</div></header>
            <div class="st-grid"><div class="st-main">${first ? hero(first) : empty}${upcoming}${archive}</div>
            <aside class="st-side">${calendar()}${attendance()}</aside></div>`;
    }

    // ── detail ──
    function neighbours(a) {
        const list = allAppts().slice().sort((p, q) => startOf(p) - startOf(q));
        const i = list.findIndex(x => x.id === a.id);
        return [list[i - 1] || null, list[i + 1] || null];
    }

    // league match of a match day (3K Darts via sql/3k-liga.sql), loaded once per appointment
    const leagues = new Map();
    function leagueOf(a) {
        if (a.type !== 'Gameday' || !window.FcLeague) return null;
        if (!leagues.has(a.id)) {
            leagues.set(a.id, 'loading');
            window.FcLeague.loadForAppointment(supa, a.id).then(r => { leagues.set(a.id, r); if (view === String(a.id)) draw(); });
        }
        const r = leagues.get(a.id);
        return r && r !== 'loading' ? r : null;
    }
    function leagueChips(a) {
        const lg = leagueOf(a);
        if (!lg) return '';
        const m = lg.match;
        return `<span class="st-chip ${m.is_home ? 'st-chip--blue' : ''}">${esc(m.round_name)}, ${m.is_home ? 'Heimspiel' : 'auswärts'}</span>${getApptStatus(a) === 'past' ? window.FcLeague.resultChip(m) : ''}`;
    }

    function detailHead(a, extra) {
        const status = getApptStatus(a);
        const ans = answers(a);
        const canVote = isVoter && status === 'upcoming';
        const d = startOf(a);
        const stateChip = status === 'active' ? '<span class="st-chip st-chip--win">Läuft gerade</span>'
            : status === 'past' ? `<span class="st-chip">${a.type === 'Training' && a.fines_processed_at ? 'Abgeschlossen und abgerechnet' : 'Abgeschlossen'}</span>`
            : `<span class="tm-rel">${relText(a)}</span>`;
        const btns = [
            status !== 'past' ? `<button type="button" class="st-btn st-btn--ghost" data-act="ics" data-id="${esc(a.id)}">In meinen Kalender</button>` : '',
            canVote && !isGuest ? `<button type="button" class="st-btn st-btn--ghost" data-act="guest" data-id="${esc(a.id)}">Gast hinzufügen</button>` : '',
            isAdmin ? `<button type="button" class="st-btn st-btn--ghost" data-act="edit" data-id="${esc(a.id)}">Bearbeiten</button>` : ''
        ].join('');
        return `<section class="st-card tm-dhead">
            <div class="tm-hero-top">
                ${tile(a, true)}
                <div class="tm-hero-text">
                    <span class="tm-meta">${chip(a)}${leagueChips(a)}${stateChip}</span>
                    <h1>${esc(a.title)}</h1>
                    <div class="tm-info"><span>${ICON_CLOCK}${esc(longDate(d))}, ${esc(timeText(a))}</span>${placeFor(a)
                        ? `<span>${ICON_PIN}${esc(a.place || placeFor(a))}</span><a class="st-link" href="${esc(routeUrl(a))}" target="_blank" rel="noopener">Route öffnen</a>` : ''}</div>
                </div>
                ${answerBox(a, ans)}
            </div>
            ${extra || ''}
            ${btns ? `<div class="tm-btns tm-btns--line">${btns}</div>` : ''}
        </section>`;
    }

    function crumbs(a) {
        const [prev, next] = neighbours(a);
        const nb = (x, dir) => x ? `<button type="button" class="st-btn st-btn--ghost tm-nb" data-open="${esc(x.id)}">${dir < 0 ? '‹ ' : ''}${esc(label(x))}${dir > 0 ? ' ›' : ''}</button>` : '';
        return `<nav class="tm-crumbs" aria-label="Navigation"><span><a href="schedule.html" data-act="back" class="st-link">Termine</a><span aria-hidden="true">›</span><span>${esc(label(a))}</span></span>
            <span class="tm-crumb-nb">${nb(prev, -1)}${nb(next, 1)}</span></nav>`;
    }

    function upcomingDetail(a) {
        const ans = answers(a);
        const canVote = isVoter && getApptStatus(a) === 'upcoming';
        const n = members().length;
        const answered = n - ans.open.length;
        const yesM = ans.yes.filter(v => !v.is_guest).length;
        const noM = ans.no.filter(v => !v.is_guest).length;
        const resp = `<section class="st-card" aria-labelledby="tm-resp-h"><div class="st-card-head"><h2 id="tm-resp-h">Rückmeldungen</h2><span>${answered} von ${n} ${n === 1 ? 'Mitglied hat' : 'Mitgliedern haben'} geantwortet</span></div>
            <span class="tm-resp-bar" role="img" aria-label="${yesM} Zusagen, ${noM} Absagen, ${ans.open.length} offen"><i class="tm-b-yes" style="width:${n ? yesM / n * 100 : 0}%"></i><i class="tm-b-no" style="width:${n ? noM / n * 100 : 0}%"></i></span>
            <div class="tm-cols tm-cols--plain">
                <div><b class="tm-h-yes">Zugesagt, ${ans.yes.length}</b>${nameList(ans.yes, a, canVote && !isGuest)}</div>
                <div><b class="tm-h-no">Abgesagt, ${ans.no.length}</b>${nameList(ans.no, a)}</div>
                <div><b class="tm-h-open">Noch offen, ${ans.open.length}</b>${ans.open.length
                    ? `<ul class="tm-names">${ans.open.map(m => `<li>${avatar(m.pid, m.name, 30)}<span>${esc(m.name)}</span></li>`).join('')}</ul>` : '<span class="st-note">Alle haben geantwortet</span>'}</div>
            </div></section>`;
        const lineup = a.type === 'Gameday' && isAdmin ? `<section class="st-card" aria-labelledby="tm-lu-h"><div class="st-card-head"><h2 id="tm-lu-h">Aufstellung</h2></div>
            <p class="st-note">Die Aufstellung für diesen Spieltag planst du in der Liga.</p>
            <a class="st-btn st-btn--solid tm-self" href="spieltag-detail.html?id=${encodeURIComponent(a.id)}">Zur Aufstellung</a></section>` : '';
        const [prev, next] = neighbours(a);
        const nbRow = (lbl, x) => x ? `<div><span>${lbl}</span><button type="button" class="tm-link" data-open="${esc(x.id)}">${esc(wdShort(startOf(x)) + ', ' + dayMonth(startOf(x)) + ' ' + x.title)}</button></div>` : '';
        const created = a.created_by ? `<div><span>Angelegt von</span><b>${esc(a.created_by)}</b></div>` : '';
        const side = `${placeFor(a) ? `<section class="st-card" aria-labelledby="tm-place-h"><h2 id="tm-place-h" class="st-h3">Ort</h2><b class="tm-place">${esc(a.place || placeFor(a))}</b>${placeFor(a) !== (a.place || '') ? `<span class="st-note">${esc(placeFor(a))}</span>` : ''}<a class="st-btn st-btn--ghost" href="${esc(routeUrl(a))}" target="_blank" rel="noopener">Route in Google Maps</a></section>` : ''}
            <section class="st-card" aria-labelledby="tm-around-h"><h2 id="tm-around-h" class="st-h3">Rund um den Termin</h2><div class="st-rows tm-kv">${nbRow('Vorher', prev)}${nbRow('Danach', next)}${created}</div></section>`;
        return `${crumbs(a)}${detailHead(a)}<div class="st-grid"><div class="st-main">${resp}${lineup}</div><aside class="st-side">${side}</aside></div>`;
    }

    // games and fines of a past appointment, loaded once per appointment
    async function loadStats(a) {
        stats.set(a.id, 'loading');
        try {
            const end = a.end_time ? fineWindow(a).end : endOf(a).getTime();
            const from = startOf(a).toISOString(), to = new Date(end).toISOString();
            const jobs = [fetchAllRows(() => supa.from('game_history').select('id, player_id, is_win, avg_game, one_eighties, high_finishes, created_at')
                .gte('created_at', from).lte('created_at', to).order('created_at').order('id'))];
            if (a.type === 'Training') {
                jobs.push(fetchAllRows(() => supa.from('fines_ledger').select('id, player_id, amount, note, reason, created_at')
                    .eq('type', 'fine').gte('created_at', from).lte('created_at', to).order('id')));
                jobs.push(fetchAllRows(() => supa.from('fines_ledger').select('id, player_id, amount, note, reason, created_at')
                    .eq('type', 'fine').eq('note', 'appt:' + a.id).order('id')));
            }
            const [games, fines, avgFines] = await Promise.all(jobs);
            stats.set(a.id, {
                games: games || [],
                fines: (fines || []).filter(f => !(f.note || '').startsWith('appt:') && !(f.reason || '').startsWith('Bountyeinsatz')),
                avgFines: avgFines || []
            });
        } catch (e) {
            console.error('Termin-Details laden fehlgeschlagen:', e);
            stats.set(a.id, 'error');
        }
        if (view === String(a.id)) draw();
    }

    // everything the past views show (PC table and phone/tablet list)
    function pastModel(a) {
        const st = stats.get(a.id);
        if (!st) loadStats(a);
        const loaded = st && typeof st === 'object';
        const isTraining = a.type === 'Training';
        const votes = votesOf(a);
        const mem = members();
        const memSet = new Set(mem.map(m => String(m.pid)));
        const voteOf = pid => votes.find(v => String(pidOfVote(v)) === String(pid));
        const yesMembers = votes.filter(v => v.vote === 'yes' && !v.is_guest).length;
        const guests = votes.filter(v => v.vote === 'yes' && v.is_guest);

        // per player: games, wins, average of the evening, 180s, fines
        const per = new Map();
        const get = pid => { const k = String(pid); if (!per.has(k)) per.set(k, { pid: k, games: 0, wins: 0, avgSum: 0, avgN: 0, best: 0, t80: 0, hf: 0, fines: 0, avgFine: 0 }); return per.get(k); };
        if (loaded) {
            st.games.forEach(g => {
                const p = get(g.player_id); p.games++; if (g.is_win) p.wins++;
                const av = parseFloat(g.avg_game); if (av > 0) { p.avgSum += av; p.avgN++; p.best = Math.max(p.best, av); }
                p.t80 += g.one_eighties || 0; p.hf += g.high_finishes || 0;
            });
            st.fines.forEach(f => { get(f.player_id).fines += parseFloat(f.amount); });
            st.avgFines.forEach(f => { get(f.player_id).avgFine += parseFloat(f.amount); });
        }
        const ids = new Set([...mem.map(m => String(m.pid)), ...guests.map(v => String(pidOfVote(v))), ...per.keys()]);
        const rows = [...ids].map(pid => {
            const p = per.get(pid) || { games: 0, wins: 0, avgSum: 0, avgN: 0, t80: 0, fines: 0, avgFine: 0 };
            const v = voteOf(pid);
            const pl = playerById(pid);
            const isMember = memSet.has(pid);
            const status = v && v.vote === 'yes' ? (isMember ? 'yes' : 'guest') : v && v.vote === 'no' ? 'no' : isMember ? 'none' : 'unlisted';
            return { pid, name: pl ? pl.name : (v ? v.username : '?'), status, here: status === 'yes' || status === 'guest' || p.games > 0, ...p, avg: p.avgN ? p.avgSum / p.avgN : 0 };
        }).sort((x, y) => (y.here - x.here) || (y.avg - x.avg) || x.name.localeCompare(y.name, 'de'));

        // key figures
        const gameCount = loaded ? Math.round(st.games.length / 2) : null;
        const kpi = (lbl, val, sub) => `<div class="tm-kpi"><small>${lbl}</small><b>${val}</b><span>${sub}</span></div>`;
        const dabei = kpi('Dabei', `${yesMembers}${guests.length ? ` + ${guests.length}` : ''}`, guests.length ? `Mitglieder plus ${guests.length === 1 ? '1 Gast' : guests.length + ' Gäste'}` : `von ${mem.length} Mitgliedern`);
        const spiele = kpi('Spiele', loaded ? gameCount : '…', 'an diesem Termin gespeichert');
        let kpis;
        if (isTraining) {
            const total = loaded ? st.fines.reduce((s, f) => s + parseFloat(f.amount), 0) : 0;
            const absent = mem.length - yesMembers;
            const perHead = yesMembers ? total / yesMembers : 0;
            const booked = a.fines_processed_at ? `für ${absent} ${absent === 1 ? 'Abwesenden' : 'Abwesende'}`
                : a.end_time ? `wird ab ${clock(new Date(new Date(a.end_time).getTime() + FINE_GRACE_MIN * 60000))} Uhr verbucht` : 'für Abwesende';
            kpis = dabei + spiele + kpi('Strafen gesamt', loaded ? euro(total) : '…', 'ohne Durchschnittsstrafen') + kpi('Ø pro Kopf', loaded ? euro(perHead) : '…', booked);
        } else {
            const t80 = [...per.values()].reduce((s, p) => s + p.t80, 0);
            const hf = [...per.values()].reduce((s, p) => s + p.hf, 0);
            kpis = dabei + spiele + kpi('180er', loaded ? t80 : '…', 'an diesem Termin') + kpi('High Finishes', loaded ? hf : '…', 'ab 100 Punkten');
        }
        return { st, loaded, isTraining, rows, kpis };
    }

    function pastDetail(a) {
        const { st, loaded, isTraining, rows, kpis } = pastModel(a);
        const statusChip = { yes: '<span class="st-chip st-chip--win">Dabei</span>', guest: '<span class="st-chip st-chip--win">Dabei, Gast</span>', no: '<span class="st-chip st-chip--lose">Abgesagt</span>', none: '<span class="st-chip">Keine Antwort</span>', unlisted: '<span class="st-chip">Nicht eingetragen</span>' };
        const cell = (v, f) => loaded ? (v ? f(v) : '–') : '<span class="tm-dots-load">…</span>';
        const trs = rows.map(r => `<tr class="${r.here ? '' : 'is-none'}"><td><a class="st-who" href="player-profile.html?id=${esc(r.pid)}">${avatar(r.pid, r.name, 30)}<span>${esc(r.name)}</span></a></td><td>${statusChip[r.status]}</td>
            <td class="num">${cell(r.games, String)}</td><td class="num">${cell(r.wins, String)}</td><td class="num">${cell(r.avg, dec1)}</td><td class="num">${cell(r.t80, String)}</td>
            ${isTraining ? `<td class="num">${loaded ? (r.fines ? `<b>${euro(r.fines)}</b>` : r.avgFine ? `<b>${euro(r.avgFine)}</b><small class="tm-sub">Durchschnitt</small>` : '–') : '<span class="tm-dots-load">…</span>'}</td>` : ''}</tr>`).join('');

        const table = `<section class="st-card st-card--table" aria-labelledby="tm-who-h"><div class="st-card-head"><h2 id="tm-who-h">Wer war da</h2><span>sortiert nach Ø des Termins</span></div>
            ${st === 'error' ? '<p class="st-note">Die Spiele und Strafen konnten nicht geladen werden.</p>' : ''}
            <div class="st-scroll"><table class="st-table tm-who"><thead><tr><th scope="col">Spieler</th><th scope="col">Antwort</th><th scope="col" class="num">Spiele</th><th scope="col" class="num">Siege</th><th scope="col" class="num">Ø</th><th scope="col" class="num">180er</th>${isTraining ? '<th scope="col" class="num">Strafen</th>' : ''}</tr></thead><tbody>${trs}</tbody></table></div>
            <p class="st-note">Gezählt werden die Spiele, die während des Termins gespeichert wurden.${isTraining ? ' Wer gefehlt hat, zahlt die Durchschnittsstrafe.' : ''}</p></section>`;

        // highlights
        let hl;
        if (!loaded) hl = `<section class="st-card st-skel" style="height:240px"></section>`;
        else {
            const played = rows.filter(r => r.games > 0);
            if (!played.length) hl = `<section class="st-card"><h2 class="st-h3">Highlights</h2><p class="st-note">Für diesen Termin sind keine Spiele gespeichert.</p></section>`;
            else {
                const top = (key) => played.slice().sort((x, y) => y[key] - x[key])[0];
                const bestAvg = top('avg'), bestGame = top('best'), mostWins = top('wins');
                const t80s = played.filter(r => r.t80 > 0);
                const item = (lbl, r, val, who) => `<div>${avatar(r.pid, r.name, 30)}<span><small>${lbl}</small><b>${esc(who || r.name)}</b></span><b class="tm-hl-val">${val}</b></div>`;
                hl = `<section class="st-card" aria-labelledby="tm-hl-h"><h2 id="tm-hl-h" class="st-h3">Highlights</h2><div class="st-rows tm-hl">
                    ${bestAvg.avg ? item('Bester Ø des Termins', bestAvg, dec1(bestAvg.avg)) : ''}
                    ${bestGame.best ? item('Bestes Einzelspiel', bestGame, dec1(bestGame.best)) : ''}
                    ${mostWins.wins ? item('Meiste Siege', mostWins, `${mostWins.wins} von ${mostWins.games}`) : ''}
                    ${t80s.length ? item('180er', t80s.sort((x, y) => y.t80 - x.t80)[0], t80s.reduce((s, r) => s + r.t80, 0), t80s.map(r => r.name).join(', ')) : ''}
                </div></section>`;
            }
        }

        // turnout of the last appointments of this type
        const same = _pastRaw.filter(x => x.type === a.type && startOf(x) <= startOf(a)).slice(0, 8).reverse();
        const counts = same.map(x => votesOf(x).filter(v => v.vote === 'yes').length);
        const max = Math.max(1, ...counts);
        const avgTurn = counts.length ? counts.reduce((s, c) => s + c, 0) / counts.length : 0;
        const plural = { Training: 'Trainings', Gameday: 'Spieltage', Tournament: 'Turniere', Event: 'Events' }[a.type] || 'Termine';
        const turnout = same.length > 1 ? `<section class="st-card" aria-labelledby="tm-turn-h"><div class="st-card-head"><h2 id="tm-turn-h" class="st-h3">Beteiligung</h2><span>letzte ${same.length} ${plural}</span></div>
            <div class="tm-turn" role="img" aria-label="${same.map((x, i) => `${dayMonth(startOf(x))}: ${counts[i]}`).join(', ')}">${same.map((x, i) => `<span class="${x.id === a.id ? 'is-cur' : ''}"><b>${counts[i]}</b><i style="height:${Math.max(4, counts[i] / max * 100)}px"></i><small>${dayMonth(startOf(x))}</small></span>`).join('')}</div>
            <p class="st-note">Im Schnitt ${dec1(avgTurn)} pro Termin, Gäste mitgezählt</p></section>` : '';

        const lg = leagueOf(a);
        const result = lg ? window.FcLeague.resultCard(lg.match, lg.games) : '';
        return `${crumbs(a)}${detailHead(a, `<div class="tm-kpis">${kpis}</div>`)}
            <div class="st-grid"><div class="st-main">${result}${table}</div><aside class="st-side">${hl}${turnout}</aside></div>`;
    }

    // ═══ PHONE AND TABLET (below 1024px, mobile.css) ═══
    // Phone: one column; an appointment opens as a sheet from the bottom.
    // Tablet upright (768px and up): the next appointment with all three
    // lists, calendar and attendance side by side; an appointment opens as
    // its own page like on the PC. Tablets held sideways get the PC layout.
    const mqTab = window.matchMedia('(min-width: 768px)');
    const ICON_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>';
    const ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    const ICON_PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    const ICON_CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
    const ICON_BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
    const ICON_CAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v15H4zM4 10h16M9 3v4M15 3v4"/></svg>';
    const ICON_GUEST = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M3 20c0-3.3 3.1-6 7-6s7 2.7 7 6M19 8v6M16 11h6"/></svg>';
    const ICON_EDIT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/></svg>';
    const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
    let sheetTab = 'yes';       // list shown in the phone sheet
    let mPastShown = 3;         // archive rows on the phone
    let pushed = false;         // the open appointment was opened from the list (history entry)
    let sheetWasOpen = false;

    // your answer: always the same two buttons, the filled one is yours
    function mVote(a, ans, big) {
        if (!isVoter || getApptStatus(a) !== 'upcoming') return '';
        const m = ans.mine ? ans.mine.vote : null;
        const id = esc(a.id);
        const when = `${wdShort(startOf(a))} ${dayMonth(startOf(a))}`;
        return `<div class="tmm-vote${big ? ' tmm-vote--big' : ''}" role="group" aria-label="Deine Antwort, ${esc(a.title)} am ${esc(when)}">
            <button type="button" class="tmm-v tmm-v--yes" data-act="yes" data-id="${id}" aria-pressed="${m === 'yes'}"${big ? '' : ' aria-label="Ich bin dabei"'}>${ICON_CHECK}<span>Ich bin dabei</span></button>
            <button type="button" class="tmm-v tmm-v--no" data-act="no" data-id="${id}" aria-pressed="${m === 'no'}"${big ? '' : ' aria-label="Absagen"'}>${ICON_X}<span>Absagen</span></button></div>`;
    }
    // the line above the big buttons
    function mAsk(a, ans) {
        const status = getApptStatus(a);
        if (status === 'active') return '<div class="tmm-ask"><span>Läuft gerade, die Abstimmung ist geschlossen.</span></div>';
        if (status !== 'upcoming' || !isVoter) return '';
        let text, cls;
        if (ans.mine && ans.mine.vote === 'yes') { text = 'Du bist dabei'; cls = 'is-yes'; }
        else if (ans.mine) { text = 'Du hast abgesagt'; cls = 'is-no'; }
        else { text = isGuest ? 'Kommst du als Gast?' : isDuty ? 'Du hast noch nicht geantwortet' : 'Kommst du? Die Antwort ist freiwillig.'; cls = isDuty ? 'is-open' : ''; }
        return `<div class="tmm-ask ${cls}"><span>${text}</span>${mVote(a, ans, true)}</div>`;
    }
    function mStack(list, max) {
        return `<span class="tmm-stack">${list.slice(0, max || 4).map(x => avatar(x.pid != null ? x.pid : pidOfVote(x), x.name || nameOfVote(x), 30)).join('')}</span>`;
    }
    const counts = ans => `<span class="tmm-counts"><span><b class="tm-c-yes">${ans.yes.length}</b> zu</span><span><b class="tm-c-no">${ans.no.length}</b> ab</span><span><b>${ans.open.length}</b> offen</span></span>`;

    function mHead(sub) {
        return `<header class="tmm-head"><div class="tmm-head-text"><h1>Termine</h1><p>${esc(sub)}</p></div>${isAdmin
            ? `<button type="button" class="tmm-new" data-act="new" aria-label="Neuer Termin">${ICON_PLUS}<span>Neuer Termin</span></button>` : ''}</header>`;
    }
    function mFilters() {
        const b = (k, l, cls) => `<button type="button" data-act="filter" data-type="${k}" aria-pressed="${_scheduleFilter === k}">${cls ? `<i class="${cls}"></i>` : ''}${l}</button>`;
        return `<div class="tmm-filters" role="group" aria-label="Art filtern">${b('', 'Alle')}${Object.entries(TYPES).map(([k, t]) => b(k, t.label, t.cls)).join('')}</div>`;
    }

    function mHero(a) {
        const ans = answers(a);
        const status = getApptStatus(a);
        const canVote = isVoter && status === 'upcoming';
        const yesNames = ans.yes.map(nameOfVote), noNames = ans.no.map(nameOfVote);
        const col = (cls, title, stack, names, empty) => `<div><b class="${cls}">${title}</b>${names.length
            ? `<span class="tmm-col-line">${stack}<span>${esc(names.length <= 2 ? names.join(', ') : `${names.slice(0, 2).join(', ')} und ${names.length - 2} weitere`)}</span></span>` : `<span class="tmm-note">${empty}</span>`}</div>`;
        const btns = [
            canVote && !isGuest ? `<button type="button" class="tmm-btn" data-act="guest" data-id="${esc(a.id)}">${ICON_GUEST}Gast hinzufügen</button>` : '',
            isAdmin ? `<button type="button" class="tmm-btn" data-act="edit" data-id="${esc(a.id)}">${ICON_EDIT}Bearbeiten</button>` : ''
        ].join('');
        return `<section class="tmm-card tmm-hero" aria-labelledby="tmm-next-h">
            <div class="tmm-hero-top">${tile(a, true)}
                <div class="tmm-hero-text"><span class="tmm-kicker">${status === 'active' ? 'Läuft gerade' : `Als Nächstes, ${relText(a)}`}</span>
                    <h2 id="tmm-next-h"><button type="button" class="tm-link" data-open="${esc(a.id)}">${esc(a.title)}</button></h2>
                    <span class="tmm-info"><span>${ICON_CLOCK}${esc(timeText(a))}</span>${a.place ? `<span>${ICON_PIN}${esc(a.place)}</span>` : ''}</span></div></div>
            ${mAsk(a, ans)}
            <button type="button" class="tmm-sum" data-open="${esc(a.id)}">${mStack([...ans.yes, ...ans.no, ...ans.open])}<span class="tmm-sum-text"><span><b class="tm-c-yes">${ans.yes.length}</b> zugesagt, <b class="tm-c-no">${ans.no.length}</b> abgesagt</span><small>${ans.open.length ? `${ans.open.length} ${ans.open.length === 1 ? 'hat' : 'haben'} noch nicht geantwortet` : 'Alle haben geantwortet'}</small></span><span class="tmm-chev">${ICON_CHEV}</span></button>
            <div class="tmm-cols">
                ${col('tm-h-yes', `Zugesagt, ${ans.yes.length}`, mStack(ans.yes, 3), yesNames, 'Noch niemand')}
                ${col('tm-h-no', `Abgesagt, ${ans.no.length}`, mStack(ans.no, 3), noNames, 'Niemand')}
                ${col('tm-h-open', `Noch offen, ${ans.open.length}`, mStack(ans.open, 4), ans.open.map(m => m.name), 'Alle haben geantwortet')}
            </div>
            ${btns ? `<div class="tmm-btns">${btns}</div>` : ''}
        </section>`;
    }

    function mRow(a) {
        const ans = answers(a);
        const status = getApptStatus(a);
        const right = status === 'active' ? '<span class="st-chip st-chip--win tmm-live">Läuft</span>' : mVote(a, ans, false);
        return `<li class="tmm-row" data-open="${esc(a.id)}">${tile(a)}
            <span class="tmm-row-main"><span class="tmm-row-title"><button type="button" class="tm-link" data-open="${esc(a.id)}">${esc(a.title)}</button>${chip(a)}</span>
                <span class="tmm-row-sub">${esc(timeText(a))}${a.place ? `, ${esc(a.place)}` : ''}</span></span>
            ${counts(ans)}<span class="tmm-row-right">${right}</span></li>`;
    }
    function mBdRow(x) {
        const b = x.b;
        return `<li class="tmm-row tm-bd" data-href="${bdHref(b)}">${bdTile(x.date)}
            <span class="tmm-row-main"><span class="tmm-row-title"><a class="tm-link" href="${bdHref(b)}">${esc(b.name)} hat Geburtstag</a></span>
                <span class="tmm-row-sub">${ICON_CAKE}${bdSub(x.date)}</span></span>
            <span class="tmm-row-right">${bdAv(b, 36)}</span></li>`;
    }
    function mUpcoming(rest) {
        const bds = bdShown(rest);
        if (!rest.length && !bds.length) return '';
        let html_ = '', month = null;
        mergeRows(rest.slice(0, upShown), bds).forEach(x => {
            const d = x.d;
            const key = d.getFullYear() * 12 + d.getMonth();
            if (key !== month) {
                if (month !== null) html_ += '</ul>';
                month = key;
                html_ += `<h3 class="tmm-month">${MONTHS[d.getMonth()]} ${d.getFullYear()}</h3><ul class="tmm-rows">`;
            }
            html_ += x.a ? mRow(x.a) : mBdRow(x.bd);
        });
        html_ += '</ul>';
        return `<section class="tmm-card" aria-labelledby="tmm-up-h"><div class="tmm-card-head"><h2 id="tmm-up-h">Demnächst</h2></div>${html_}
            ${rest.length > upShown ? `<button type="button" class="tmm-more" data-act="more-up">Weitere Termine anzeigen (${rest.length - upShown})</button>` : ''}</section>`;
    }

    function mArchive(past) {
        const head = `<div class="tmm-card-head"><h2 id="tmm-arch-h">Archiv</h2><span>${past.length} vergangene</span></div>`;
        if (!past.length) return `<section class="tmm-card" aria-labelledby="tmm-arch-h">${head}<p class="tmm-note">Keine vergangenen Termine.</p></section>`;
        const fin = a => {
            const f = finesOf(a, votesOf(a));
            return a.type !== 'Training' || !a.end_time ? '' : !_allFinesRaw ? '…' : f.total > 0 ? euro(f.perHead) : '';
        };
        const dabei = a => { const yes = votesOf(a).filter(v => v.vote === 'yes'); const g = yes.filter(v => v.is_guest).length; return `${yes.length - g}${g ? ` + ${g}` : ''}`; };
        const tab = mqTab.matches;
        const n = tab ? pastShown : mPastShown;
        const list = past.slice(0, n);
        const body = tab
            ? `<div class="tmm-scroll"><table class="tmm-table"><thead><tr><th scope="col">Datum</th><th scope="col">Termin</th><th scope="col">Art</th><th scope="col" class="num">Dabei</th><th scope="col" class="num">Ø pro Kopf</th></tr></thead><tbody>${list.map(a => {
                const d = startOf(a);
                return `<tr data-open="${esc(a.id)}"><td class="tm-mute">${wdShort(d)} ${dayMonth(d)}</td><td><button type="button" class="tm-link" data-open="${esc(a.id)}">${esc(a.title)}</button></td><td>${chip(a)}</td><td class="num">${dabei(a)}</td><td class="num">${fin(a) || '–'}</td></tr>`;
            }).join('')}</tbody></table></div>`
            : `<ul class="tmm-arch">${list.map(a => {
                const d = startOf(a);
                return `<li data-open="${esc(a.id)}"><i class="${typeOf(a).cls}" aria-hidden="true"></i><span><button type="button" class="tm-link" data-open="${esc(a.id)}">${esc(a.title)}</button><small>${wdShort(d)} ${dayMonth(d)}, ${dabei(a)} dabei</small></span><span class="tmm-arch-fine">${fin(a)}</span></li>`;
            }).join('')}</ul>`;
        return `<section class="tmm-card" aria-labelledby="tmm-arch-h">${head}${body}
            ${past.length > n ? `<button type="button" class="tmm-more" data-act="more-past-m">Weitere anzeigen (${past.length - n})</button>` : ''}
            <p class="tmm-note">${tab ? 'Dabei zählt Mitglieder, Gäste stehen mit „+“ daneben. ' : ''}${past.some(a => a.type === 'Training') ? 'Rechts steht bei Trainings die Durchschnittsstrafe, die Abwesende zahlen.' : ''}</p></section>`;
    }

    function mOverview() {
        const matches = a => !_scheduleFilter || a.type === _scheduleFilter;
        const up = _upcomingRaw.filter(matches);
        const past = _pastRaw.filter(matches);
        const openCount = isDuty ? _upcomingRaw.filter(a => getApptStatus(a) === 'upcoming' && !answers(a).mine).length : 0;
        const sub = `${_upcomingRaw.length} ${_upcomingRaw.length === 1 ? 'steht' : 'stehen'} an${openCount ? `, bei ${openCount} fehlt deine Antwort` : ''}`;
        const first = up[0];
        const empty = `<section class="tmm-card"><h2>Keine anstehenden Termine</h2><p class="tmm-note">${_scheduleFilter ? 'Für diese Art ist gerade nichts geplant.' : 'Sobald ein Termin angelegt ist, steht er hier.'}</p></section>`;
        const side = mqTab.matches ? `<div class="tmm-pair">${calendar()}${attendance()}</div>` : attendance();
        return `${mHead(sub)}${mFilters()}${first ? mHero(first) : empty}${mUpcoming(up.slice(1))}${side}${mArchive(past)}`;
    }

    // ── one appointment: sheet on the phone, page on the tablet ──
    function mDetailHead(a, asPage) {
        const status = getApptStatus(a);
        const d = startOf(a);
        const stateChip = status === 'active' ? '<span class="st-chip st-chip--win">Läuft gerade</span>'
            : status === 'past' ? `<span class="st-chip">${a.type === 'Training' && a.fines_processed_at ? 'Abgeschlossen und abgerechnet' : 'Abgeschlossen'}</span>`
            : `<span class="tmm-rel">${relText(a)}</span>`;
        const Tag = asPage ? 'h1' : 'h2';
        return `<div class="tmm-dhead">${tile(a, true)}<div class="tmm-dhead-text"><span class="tmm-chips">${chip(a)}${leagueChips(a)}${stateChip}</span>
            <${Tag} id="tmm-d-h">${esc(a.title)}</${Tag}>
            <span class="tmm-info"><span>${ICON_CLOCK}${esc(asPage ? longDate(d) : `${wdShort(d)} ${dayMonth(d)}`)}, ${esc(timeText(a))}</span>${a.place ? `<span>${ICON_PIN}${esc(a.place)}</span>` : ''}</span></div></div>`;
    }
    function mDetailActions(a) {
        const status = getApptStatus(a);
        const route = placeFor(a) ? `<a class="tmm-btn" href="${esc(routeUrl(a))}" target="_blank" rel="noopener">${ICON_PIN}Route öffnen</a>` : '';
        const cal = status !== 'past' ? `<button type="button" class="tmm-btn" data-act="ics" data-id="${esc(a.id)}">${ICON_CAL}In den Kalender</button>` : '';
        return route || cal ? `<div class="tmm-btns tmm-btns--two">${route}${cal}</div>` : '';
    }
    function mNameList(list, a, removable) {
        if (!list.length) return '<p class="tmm-note">Niemand</p>';
        return `<ul class="tmm-names">${list.map(v => `<li>${avatar(pidOfVote(v), nameOfVote(v), 36)}<span class="tmm-name">${esc(nameOfVote(v))}</span>${v.is_guest ? '<span class="st-chip">Gast</span>' : (typeof userMembership !== 'undefined' && userMembership[v.user_id] === 'passive') ? '<span class="st-chip">Passiv</span>' : ''}${removable && v.is_guest
            ? `<button type="button" class="tmm-x" data-act="rm-guest" data-id="${esc(a.id)}" data-guest="${esc(v.user_id)}" aria-label="${esc(nameOfVote(v))} entfernen">${ICON_X}</button>` : ''}</li>`).join('')}</ul>`;
    }
    const openList = open => open.length ? `<ul class="tmm-names">${open.map(m => `<li>${avatar(m.pid, m.name, 36)}<span class="tmm-name">${esc(m.name)}</span></li>`).join('')}</ul>` : '<p class="tmm-note">Alle haben geantwortet</p>';

    // upcoming: who comes (phone: three tabs, tablet: three columns)
    function mResponses(a, tabs) {
        const ans = answers(a);
        const canVote = isVoter && getApptStatus(a) === 'upcoming';
        const n = members().length;
        const yesM = ans.yes.filter(v => !v.is_guest).length, noM = ans.no.filter(v => !v.is_guest).length;
        const bar = `<span class="tm-resp-bar" role="img" aria-label="${yesM} Zusagen, ${noM} Absagen, ${ans.open.length} offen"><i class="tm-b-yes" style="width:${n ? yesM / n * 100 : 0}%"></i><i class="tm-b-no" style="width:${n ? noM / n * 100 : 0}%"></i></span>`;
        const guestBtn = canVote && !isGuest ? `<button type="button" class="tmm-btn tmm-btn--dashed" data-act="guest" data-id="${esc(a.id)}">${ICON_GUEST}Gast hinzufügen</button>` : '';
        if (!tabs) {
            return `<section class="tmm-card" aria-labelledby="tmm-resp-h"><div class="tmm-card-head"><h2 id="tmm-resp-h">Rückmeldungen</h2><span>${n - ans.open.length} von ${n} haben geantwortet</span></div>${bar}
                <div class="tmm-dcols"><div><b class="tm-h-yes">Zugesagt, ${ans.yes.length}</b>${mNameList(ans.yes, a, canVote && !isGuest)}</div><div><b class="tm-h-no">Abgesagt, ${ans.no.length}</b>${mNameList(ans.no, a)}</div><div><b class="tm-h-open">Noch offen, ${ans.open.length}</b>${openList(ans.open)}</div></div></section>`;
        }
        const t = (k, l) => `<button type="button" role="tab" id="tmm-tab-${k}" aria-controls="tmm-tabpanel" aria-selected="${sheetTab === k}" data-act="tab" data-tab="${k}">${l}</button>`;
        let panel;
        if (sheetTab === 'open') panel = openList(ans.open);
        else {
            const list = sheetTab === 'no' ? ans.no : ans.yes;
            const mem = list.filter(v => !v.is_guest), gst = list.filter(v => v.is_guest);
            panel = `<h3 class="tmm-sub">Mitglieder</h3>${mNameList(mem, a)}${sheetTab === 'yes' ? `<h3 class="tmm-sub">Gäste</h3>${gst.length ? mNameList(gst, a, canVote && !isGuest) : '<p class="tmm-note">Noch kein Gast</p>'}${guestBtn}` : gst.length ? `<h3 class="tmm-sub">Gäste</h3>${mNameList(gst, a)}` : ''}`;
        }
        return `${bar}<div class="tmm-tabs" role="tablist" aria-label="Rückmeldungen">${t('yes', `Zugesagt ${ans.yes.length}`)}${t('no', `Abgesagt ${ans.no.length}`)}${t('open', `Offen ${ans.open.length}`)}</div>
            <div id="tmm-tabpanel" role="tabpanel" aria-labelledby="tmm-tab-${sheetTab}" class="tmm-tabpanel">${panel}</div>`;
    }
    // past: key figures and who was there
    function mPast(a) {
        const { st, loaded, isTraining, rows, kpis } = pastModel(a);
        const statusText = { yes: 'Dabei', guest: 'Dabei, Gast', no: 'Abgesagt', none: 'Keine Antwort', unlisted: 'Nicht eingetragen' };
        const list = rows.map(r => {
            const info = !loaded ? '…' : r.games ? `${r.games} ${r.games === 1 ? 'Spiel' : 'Spiele'}${r.avg ? `, Ø ${dec1(r.avg)}` : ''}` : '';
            const fine = isTraining && loaded ? (r.fines ? euro(r.fines) : r.avgFine ? euro(r.avgFine) : '') : '';
            return `<li class="${r.here ? '' : 'is-none'}">${avatar(r.pid, r.name, 36)}<span class="tmm-who"><a href="player-profile.html?id=${esc(r.pid)}">${esc(r.name)}</a><small>${statusText[r.status]}${info ? `, ${info}` : ''}</small></span>${fine ? `<b class="tmm-fine">${fine}</b>` : ''}</li>`;
        }).join('');
        return `<div class="tm-kpis tmm-kpis">${kpis}</div>
            <section class="tmm-card" aria-labelledby="tmm-who-h"><div class="tmm-card-head"><h2 id="tmm-who-h">Wer war da</h2><span>nach Ø des Termins</span></div>
            ${st === 'error' ? '<p class="tmm-note">Die Spiele und Strafen konnten nicht geladen werden.</p>' : ''}
            <ul class="tmm-names tmm-names--who">${list}</ul>
            <p class="tmm-note">Gezählt werden die Spiele, die während des Termins gespeichert wurden.${isTraining ? ' Wer gefehlt hat, zahlt die Durchschnittsstrafe.' : ''}</p></section>`;
    }
    function mLineup(a) {
        return a.type === 'Gameday' && isAdmin && getApptStatus(a) !== 'past'
            ? `<a class="tmm-btn tmm-btn--solid" href="spieltag-detail.html?id=${encodeURIComponent(a.id)}">Zur Aufstellung</a>` : '';
    }

    function mSheet(a) {
        const past = getApptStatus(a) === 'past';
        const edit = isAdmin ? `<button type="button" class="tmm-btn" data-act="edit" data-id="${esc(a.id)}">${ICON_EDIT}Bearbeiten</button>` : '';
        return `<div class="tmm-sheet${sheetWasOpen ? '' : ' is-enter'}">
            <div class="tmm-scrim" data-act="close"></div>
            <section class="tmm-panel" role="dialog" aria-modal="true" aria-labelledby="tmm-d-h" tabindex="-1">
                <div class="tmm-panel-bar"><span class="tmm-grip" aria-hidden="true"></span><button type="button" class="tmm-close" data-act="close" aria-label="Schließen">${ICON_X}</button></div>
                ${mDetailHead(a, false)}
                ${past ? '' : mAsk(a, answers(a))}
                ${mDetailActions(a)}
                ${past ? mPast(a) : mResponses(a, true)}
                ${mLineup(a)}${edit}
            </section></div>`;
    }

    function mPage(a) {
        const past = getApptStatus(a) === 'past';
        const [prev, next] = neighbours(a);
        const nb = (x, dir) => x ? `<button type="button" class="tmm-btn tmm-nb" data-open="${esc(x.id)}">${dir < 0 ? ICON_BACK : ''}${esc(label(x))}${dir > 0 ? ICON_CHEV : ''}</button>` : '';
        const canVote = isVoter && !past && getApptStatus(a) === 'upcoming';
        const more = [
            canVote && !isGuest ? `<button type="button" class="tmm-btn" data-act="guest" data-id="${esc(a.id)}">${ICON_GUEST}Gast hinzufügen</button>` : '',
            isAdmin ? `<button type="button" class="tmm-btn" data-act="edit" data-id="${esc(a.id)}">${ICON_EDIT}Bearbeiten</button>` : '',
            mLineup(a)
        ].join('');
        const nbRow = (lbl, x) => x ? `<div><dt>${lbl}</dt><dd><button type="button" class="tm-link" data-open="${esc(x.id)}">${esc(wdShort(startOf(x)) + ' ' + dayMonth(startOf(x)) + ', ' + x.title)}</button></dd></div>` : '';
        const place = placeFor(a) ? `<section class="tmm-card" aria-labelledby="tmm-place-h"><h2 id="tmm-place-h">Ort</h2><span class="tmm-place"><b>${esc(a.place || placeFor(a))}</b>${placeFor(a) !== (a.place || '') ? `<span>${esc(placeFor(a))}</span>` : ''}</span><a class="tmm-btn" href="${esc(routeUrl(a))}" target="_blank" rel="noopener">${ICON_PIN}Route öffnen</a></section>` : '';
        const around = `<section class="tmm-card" aria-labelledby="tmm-around-h"><h2 id="tmm-around-h">Rund um den Termin</h2><dl class="tmm-kv">${nbRow('Vorher', prev)}${nbRow('Danach', next)}${a.created_by ? `<div><dt>Angelegt von</dt><dd><b>${esc(a.created_by)}</b></dd></div>` : ''}</dl></section>`;
        return `<nav class="tmm-topbar" aria-label="Navigation"><a href="schedule.html" class="tmm-back" data-act="back">${ICON_BACK}Termine</a><span class="tmm-nbs">${nb(prev, -1)}${nb(next, 1)}</span></nav>
            <section class="tmm-card tmm-dcard">${mDetailHead(a, true)}${past ? '' : mAsk(a, answers(a))}
                <div class="tmm-btns">${!past ? `<button type="button" class="tmm-btn" data-act="ics" data-id="${esc(a.id)}">${ICON_CAL}In meinen Kalender</button>` : ''}${more}</div></section>
            ${past ? mPast(a) : mResponses(a, false)}
            <div class="tmm-pair">${place}${around}</div>`;
    }

    // keeps the focus and the sheet's scroll position over a redraw
    function focusKey() {
        const f = document.activeElement;
        if (!f || !root || !root.contains(f)) return null;
        const at = ['data-act', 'data-id', 'data-open', 'data-tab', 'data-type'].map(k => f.getAttribute(k) != null ? `[${k}="${CSS.escape(f.getAttribute(k))}"]` : '').join('');
        return at ? f.tagName.toLowerCase() + at : null;
    }
    function drawMobile(el) {
        const a = view ? byId(view) : null;
        const page = a && mqTab.matches;
        const key = focusKey();
        const panel = el.querySelector('.tmm-panel');
        const panelTop = panel ? panel.scrollTop : 0;
        el.innerHTML = page ? mPage(a) : mOverview() + (a ? mSheet(a) : '');
        html.classList.toggle('fc-tmm-sheet', !!a && !page);
        const np = el.querySelector('.tmm-panel');
        if (np) {
            np.scrollTop = panelTop;
            if (!sheetWasOpen) np.focus({ preventScroll: true });
        }
        sheetWasOpen = !!np;
        if (key) { const t = el.querySelector(key); if (t) t.focus({ preventScroll: true }); }
    }
    function closeDetail() {
        if (pushed) { pushed = false; history.back(); }
        else { view = null; history.replaceState(null, '', location.pathname); draw(); }
    }
    document.addEventListener('keydown', e => {
        if (!html.classList.contains('fc-tmm-sheet')) return;
        if (document.querySelector('.entry-sheet--open')) return;
        if (e.key === 'Escape') { e.preventDefault(); closeDetail(); return; }
        if (e.key === 'Tab') {
            const f = Array.from(root.querySelectorAll('.tmm-panel a[href], .tmm-panel button'));
            if (!f.length) return;
            const i = f.indexOf(document.activeElement);
            if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
            else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
        }
    });

    // ── draw ──
    function skeleton() {
        return `<header class="st-head"><div class="st-head-text"><h1>Termine</h1><p>Lade Termine…</p></div></header>
            <div class="st-grid"><div class="st-main"><section class="st-card st-skel" style="height:300px"></section><section class="st-card st-skel" style="height:360px"></section></div>
            <aside class="st-side"><section class="st-card st-skel" style="height:330px"></section><section class="st-card st-skel" style="height:200px"></section></aside></div>`;
    }

    function draw() {
        const pc = mq.matches;
        html.classList.toggle('fc-tm', pc);
        html.classList.toggle('fc-tmm', !pc);
        if (pc) html.classList.remove('fc-tmm-sheet');
        const el = ensure();
        el.className = pc ? 'st tm' : 'tmm tm';
        if (!ready) { el.innerHTML = pc ? skeleton() : `<header class="tmm-head"><div class="tmm-head-text"><h1>Termine</h1><p>Lade Termine…</p></div></header><section class="tmm-card st-skel" style="height:320px"></section>`; return; }
        let a = view ? byId(view) : null;
        if (view && !a) { view = null; history.replaceState(null, '', location.pathname); }
        if (!pc) {
            try {
                drawMobile(el);
                document.title = a ? `FlightClub · ${a.title}` : 'FlightClub · Termine';
                if (a && getApptStatus(a) === 'past' && !stats.get(a.id)) { /* pastModel starts the load */ }
            } catch (e) { console.error('Termine (Handy/Tablet):', e); }
            return;
        }
        try {
            el.innerHTML = !a ? overview() : getApptStatus(a) === 'past' ? pastDetail(a) : upcomingDetail(a);
            document.title = a ? `FlightClub · ${a.title}` : 'FlightClub · Termine';
        } catch (e) {
            console.error('Termine (Desktop):', e);
        }
    }

    if (window.FcBirthday) FcBirthday.list().then(l => { bdList = l || []; if (ready) draw(); }, () => {});
    window.addEventListener('fc-schedule', () => {
        ready = true;
        draw();
        // the archive table shows the fines of each training (reset on every reload)
        if (_allFinesRaw === null) ensureFinesLoaded();
    });
    mq.addEventListener('change', () => { sheetWasOpen = false; draw(); if (ready) ensureFinesLoaded(); });
    mqTab.addEventListener('change', () => { sheetWasOpen = false; draw(); });
    draw();
})();
