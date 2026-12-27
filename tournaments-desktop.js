// ── TOURNAMENTS OVERVIEW, DESKTOP ──
// From 1024px tournaments.html shows the running tournaments as cards
// (players still in, games played and running, top of the table or the
// match on the board), the finished ones as a table with the first three
// and a filter, and on the right the last winner and the most tournament
// wins of the year. Phones and tablets (mobile.css) get the same parts one
// below the other, the finished ones as a list instead of the table, and a
// plus button for a new tournament next to the title.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');   // PC: the table of finished tournaments
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const initials = n => esc(String(n || '?').replace(/^[^A-Za-zÄÖÜäöü0-9]+/, '').slice(0, 2).toUpperCase() || '?');
    const MODE = { swiss: 'Swiss', ko: 'K.O.', bounty: 'Bounty Hunter' };
    const SHOW = 8;

    let built = false;
    let players = new Map();
    let finished = [];
    let parts = [];
    let filter = 'all';
    let showAll = false;
    let me = null;

    function avatar(part, cls) {
        return FcTn.face({ name: part ? part.name : '', playerId: part ? part.player_id : null, cls });
    }
    const dateDe = d => d ? new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
    const specs = t => [
        t.mode === 'swiss' ? (t.pairing === 'instant' ? 'sofortige Paarung' : 'in Runden') : null,
        t.game_type === 'doubles' ? 'Doppel' : null,
        `${t.start_score || 501} ${t.checkout === 'single' ? 'Single Out' : 'Double Out'}`,
        t.legs ? `First to ${t.legs} ${t.legs === 1 ? 'Leg' : 'Legs'}` : null
    ].filter(Boolean).join(', ');
    const modeChip = t => `<span class="tn-chip tn-chip--blue">${esc(MODE[t.mode] || t.mode)}</span>`;
    const kindChip = t => t.is_official === false ? '<span class="tn-chip">Spaß</span>' : '<span class="tn-chip tn-chip--gold">Offiziell</span>';

    // ── BUILD ──
    function build() {
        if (built) return;
        built = true;
        const wrap = document.querySelector('.app-wrapper');
        const tn = document.createElement('div');
        tn.className = 'tn';
        tn.innerHTML = `
            <section aria-labelledby="tn-run-h" style="display:flex;flex-direction:column;gap:12px">
                <h2 id="tn-run-h">Laufen gerade</h2>
                <div class="tn-run" id="tn-run"><p class="tn-empty">Lädt …</p></div>
            </section>
            <div class="tn-grid" id="tn-past-grid">
                <section class="tn-card" aria-labelledby="tn-done-h" style="padding:20px 12px 10px">
                    <div class="tn-card-head" style="padding:0 12px">
                        <h2 id="tn-done-h">Abgeschlossen</h2>
                        <div class="tn-seg" id="tn-filter" role="group" aria-label="Turniere filtern">
                            <button type="button" data-f="all" aria-pressed="true">Alle</button>
                            <button type="button" data-f="swiss" aria-pressed="false">Swiss</button>
                            <button type="button" data-f="ko" aria-pressed="false">K.O.</button>
                            <button type="button" data-f="official" aria-pressed="false">Offiziell</button>
                        </div>
                    </div>
                    <div style="overflow-x:auto" id="tn-done"><p class="tn-empty" style="padding:0 12px">Lädt …</p></div>
                    <div style="padding:4px 12px 10px" id="tn-more"></div>
                </section>
                <aside class="tn-side" id="tn-side"></aside>
            </div>`;
        wrap.appendChild(tn);
        $('tn-filter').addEventListener('click', e => {
            const b = e.target.closest('[data-f]');
            if (!b) return;
            filter = b.dataset.f;
            showAll = false;
            $('tn-filter').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
            renderDone();
        });
        $('tn-more').addEventListener('click', e => {
            if (!e.target.closest('[data-more]')) return;
            showAll = !showAll;
            renderDone();
        });
    }

    // ── RUNNING ──
    const ROUND = (r, max) => { const d = max - r; return d === 0 ? 'Finale' : d === 1 ? 'Halbfinale' : d === 2 ? 'Viertelfinale' : d === 3 ? 'Achtelfinale' : `Runde ${r}`; };

    function runningCard(t, tp, tm, first) {
        const real = tp.filter(p => !p.is_bye);
        const byId = id => tp.find(p => p.id === id);
        const played = tm.filter(m => m.status === 'done' && m.p1_id && m.p2_id);
        const open = tm.filter(m => m.status !== 'done' && m.p1_id && m.p2_id);
        const lost = new Set(played.map(m => m.loser_id || (m.winner_id === m.p1_id ? m.p2_id : m.p1_id)));
        let inCount, playedText = String(played.length), state = 'Läuft', mini = '';

        if (t.mode === 'swiss') {
            inCount = real.filter(p => (p.losses || 0) < 2).length;
            if (t.pairing !== 'instant' && tm.length) state = `Runde ${Math.max(...tm.map(m => m.round || 1))}`;
            const top = real.slice().sort((a, b) => (b.wins || 0) - (a.wins || 0) || (a.losses || 0) - (b.losses || 0)).slice(0, 3);
            mini = top.map((p, i) => `<div><span class="tn-rank">${i + 1}</span>${avatar(p, 'tn-av--sm')}<span class="tn-name">${esc(p.name)}</span><span class="tn-rec">${p.wins || 0} : ${p.losses || 0}</span></div>`).join('');
        } else if (t.mode === 'bounty') {
            inCount = real.filter(p => (p.lives || 0) > 0).length;
            const top = real.slice().sort((a, b) => (b.bounty || 0) - (a.bounty || 0)).slice(0, 3);
            mini = top.map((p, i) => `<div><span class="tn-rank">${i + 1}</span>${avatar(p, 'tn-av--sm')}<span class="tn-name">${esc(p.name)}</span><span class="tn-rec">${String(parseFloat(p.bounty || 0).toFixed(2)).replace('.', ',')} €</span></div>`).join('');
        } else {
            inCount = real.filter(p => !lost.has(p.id)).length;
            const total = Math.max(real.length - 1, played.length + open.length);
            playedText = `${played.length} von ${total}`;
            const maxR = Math.max(1, ...tm.map(m => m.round || 1));
            if (open.length) state = ROUND(Math.min(...open.map(m => m.round)), maxR);
            mini = open.slice(0, 2).map(m => `<div><span class="tn-rank"></span>${avatar(byId(m.p1_id), 'tn-av--sm')}<b>${esc((byId(m.p1_id) || {}).name || '?')}</b><span class="tn-mute">gegen</span>${avatar(byId(m.p2_id), 'tn-av--sm')}<b class="tn-name">${esc((byId(m.p2_id) || {}).name || '?')}</b><span class="tn-state">${m.status === 'active' ? 'läuft' : 'offen'}</span></div>`).join('');
            const waiting = tm.filter(m => m.status !== 'done' && m.p1_id && !m.p2_id);
            mini += waiting.slice(0, 1).map(m => `<div><span class="tn-rank"></span>${avatar(byId(m.p1_id), 'tn-av--sm')}<span class="tn-name tn-mute">${esc((byId(m.p1_id) || {}).name || '?')} wartet ${m.bracket === 'final' ? 'im Finale' : 'auf den Gegner'}</span></div>`).join('');
        }
        const stack = real.slice(0, 8).map(p => avatar(p)).join('') + (real.length > 8 ? `<em>+${real.length - 8}</em>` : '');
        return `<article class="tn-tcard${first ? ' is-first' : ''}">
            <div class="tn-tcard-top">
                <div><h3><a href="tournament-view.html?id=${esc(t.id)}">${esc(t.name)}</a></h3><div class="tn-line">${modeChip(t)}${kindChip(t)}<span style="font-size:13px">${esc(specs(t))}</span></div></div>
                <span class="tn-chip tn-chip--live">${esc(state)}</span>
            </div>
            <div class="tn-kpis">
                <div><small>Noch dabei</small><b>${inCount} von ${real.length}</b></div>
                <div><small>Gespielt</small><b>${esc(playedText)}</b></div>
                <div><small>Laufen gerade</small><b>${open.length}</b></div>
            </div>
            <div class="tn-mini">${mini || '<p class="tn-empty">Noch keine Partie gespielt.</p>'}</div>
            <div class="tn-tcard-foot"><span class="tn-stack">${stack}</span><a class="tn-btn${first ? ' tn-btn--solid' : ''}" href="tournament-view.html?id=${esc(t.id)}">Öffnen</a></div>
        </article>`;
    }

    async function loadRunning() {
        const { data: active } = await supa.from('tournaments').select('*').eq('status', 'active').order('created_at', { ascending: false });
        const list = active || [];
        const el = $('tn-run');
        if (!list.length) { el.innerHTML = '<p class="tn-empty">Gerade läuft kein Turnier.</p>'; return list; }
        const ids = list.map(t => t.id);
        const [{ data: tp }, { data: tm }] = await Promise.all([
            supa.from('tournament_participants').select('id, tournament_id, name, player_id, is_bye, wins, losses, lives, bounty, seed').in('tournament_id', ids),
            supa.from('tournament_matches').select('id, tournament_id, round, match_number, status, p1_id, p2_id, winner_id, loser_id, bracket').in('tournament_id', ids)
        ]);
        el.innerHTML = list.map((t, i) => runningCard(t, (tp || []).filter(p => p.tournament_id === t.id), (tm || []).filter(m => m.tournament_id === t.id), i === 0)).join('');
        return list;
    }

    // ── FINISHED ──
    const partOf = (t, id) => id == null ? null : (parts.find(p => p.tournament_id === t.id && p.id === id) || parts.find(p => p.tournament_id === t.id && String(p.player_id) === String(id)) || null);
    const who = (p, n) => p ? `<span class="tn-who"><span class="tn-medal tn-medal--${n}"></span>${avatar(p, 'tn-av--sm')}<span>${esc(p.name)}</span></span>` : '<span class="tn-mute">–</span>';
    const personKey = p => p.player_id != null ? 'p' + p.player_id : 'n' + p.name.toLowerCase();

    function renderDone() {
        const list = finished.filter(t => filter === 'all' || (filter === 'official' ? t.is_official !== false : t.mode === filter));
        const rows = showAll ? list : list.slice(0, SHOW);
        if (!mq.matches) { $('tn-done').innerHTML = rows.length ? doneList(rows) : (finished.length ? '<p class="tn-empty" style="padding:4px 12px 8px">Keine Turniere für diesen Filter.</p>' : '<div class="fc-empty"><img src="img/empty/tournaments.png" alt="" loading="lazy"><p>Noch keine abgeschlossenen Turniere.</p></div>'); }
        else $('tn-done').innerHTML = rows.length ? `<table class="tn-table">
            <thead><tr><th scope="col" style="width:23%">Turnier</th><th scope="col" style="width:19%">Art</th><th scope="col" style="width:20%">Sieger</th><th scope="col" style="width:20%">Zweiter</th><th scope="col" style="width:18%">Dritter</th></tr></thead>
            <tbody>${rows.map(t => {
                const n = parts.filter(p => p.tournament_id === t.id && !p.is_bye).length;
                const podium = t.closed_by
                    ? `<td colspan="3"><span class="tn-mute">Vorzeitig geschlossen von ${esc(t.closed_by)}</span></td>`
                    : `<td>${who(partOf(t, t.winner_id), 1)}</td><td>${who(partOf(t, t.runner_up_id), 2)}</td><td>${who(partOf(t, t.third_id), 3)}</td>`;
                return `<tr><td><div class="tn-tname"><a href="tournament-summary.html?id=${esc(t.id)}">${esc(t.name)}</a><small>${dateDe(t.finished_at || t.created_at)}${n ? `, ${n} ${t.game_type === 'doubles' ? 'Teams' : 'Spieler'}` : ''}</small></div></td>
                    <td><div class="tn-art">${modeChip(t)}${kindChip(t)}</div></td>${podium}</tr>`;
            }).join('')}</tbody></table>`
            : (finished.length ? '<p class="tn-empty" style="padding:4px 12px 8px">Keine Turniere für diesen Filter.</p>' : '<div class="fc-empty"><img src="img/empty/tournaments.png" alt="" loading="lazy"><p>Noch keine abgeschlossenen Turniere.</p></div>');
        $('tn-more').innerHTML = list.length > SHOW ? `<button type="button" class="tn-link" data-more style="border:0;background:none;padding:0;cursor:pointer">${showAll ? 'Weniger anzeigen' : `Alle ${list.length} Turniere anzeigen`}</button>` : '';
    }

    // phones and tablets: one row per tournament with all three places
    function doneList(rows) {
        const place = (p, n) => p ? `<span class="tn-dl-who"><span class="tn-medal tn-medal--${n}"></span>${avatar(p, 'tn-av--sm')}<span>${esc(p.name)}</span></span>` : '';
        return `<ul class="tn-dl">${rows.map(t => {
            const n = parts.filter(p => p.tournament_id === t.id && !p.is_bye).length;
            const podium = t.closed_by
                ? `<span class="tn-mute">Vorzeitig geschlossen von ${esc(t.closed_by)}</span>`
                : place(partOf(t, t.winner_id), 1) + place(partOf(t, t.runner_up_id), 2) + place(partOf(t, t.third_id), 3);
            return `<li><a href="tournament-summary.html?id=${esc(t.id)}">
                <span class="tn-dl-name"><b>${esc(t.name)}</b><small>${dateDe(t.finished_at || t.created_at)}${n ? `, ${n} ${t.game_type === 'doubles' ? 'Teams' : 'Spieler'}` : ''}</small><span class="tn-art">${modeChip(t)}${kindChip(t)}</span></span>
                <span class="tn-dl-pod">${podium}</span>
                <svg class="tn-dl-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </a></li>`;
        }).join('')}</ul>`;
    }

    function renderSide() {
        const year = new Date().getFullYear();
        const wins = new Map();
        const thisYear = finished.filter(t => new Date(t.finished_at || t.created_at).getFullYear() === year && !t.closed_by);
        thisYear.forEach(t => {
            const w = partOf(t, t.winner_id);
            if (!w) return;
            const k = personKey(w);
            const e = wins.get(k) || { part: w, n: 0 };
            e.n++;
            wins.set(k, e);
        });
        const last = finished.find(t => !t.closed_by && partOf(t, t.winner_id));
        let html = '';
        if (last) {
            const w = partOf(last, last.winner_id);
            const n = new Date(last.finished_at || last.created_at).getFullYear() === year ? (wins.get(personKey(w)) || { n: 1 }).n : 0;
            html += `<section class="tn-hero tn-hero--winner" aria-label="Letzter Turniersieger">
                <span class="tn-kicker"><span>Letzter Turniersieger</span></span>
                <div class="tn-hero-who">${avatar(w, 'tn-av--lg')}<div><b>${esc(w.name)}</b><small>${esc(last.name)}, ${dateDe(last.finished_at || last.created_at).slice(0, 6)}</small></div></div>
                ${n ? `<span class="tn-hero-note">${n}. Turniersieg in diesem Jahr</span>` : ''}
            </section>`;
        }
        const top = [...wins.values()].sort((a, b) => b.n - a.n).slice(0, 5);
        const max = top.length ? top[0].n : 1;
        html += `<section class="tn-card" aria-labelledby="tn-wins-h">
            <div class="tn-card-head"><h2 id="tn-wins-h" style="font-size:17px">Meiste Turniersiege</h2><span>${year}</span></div>
            ${top.length ? top.map((e, i) => `<div class="tn-rank-row${i === 0 ? ' is-top' : ''}"><b>${i + 1}</b>${avatar(e.part, 'tn-av')}<div><p><b>${esc(e.part.name)}</b><span>${e.n} ${e.n === 1 ? 'Sieg' : 'Siege'}</span></p><span class="tn-rank-bar"><i style="width:${Math.round(e.n / max * 100)}%"></i></span></div></div>`).join('')
                : '<p class="tn-empty">In diesem Jahr wurde noch kein Turnier gewonnen.</p>'}
        </section>`;
        $('tn-side').innerHTML = html;
    }

    async function loadFinished() {
        const { data } = await supa.from('tournaments').select('*').eq('status', 'finished').order('finished_at', { ascending: false, nullsFirst: false }).limit(500);
        finished = data || [];
        if (finished.length) {
            const { data: p } = await supa.from('tournament_participants').select('id, tournament_id, name, player_id, is_bye').in('tournament_id', finished.map(t => t.id));
            parts = p || [];
        }
        renderDone();
        renderSide();
        return finished;
    }

    function subtitle(running, done) {
        const head = document.querySelector('.fc-page-head-text');
        if (!head) return;
        let p = head.querySelector('p');
        if (!p) { p = document.createElement('p'); head.appendChild(p); }
        const year = new Date().getFullYear();
        const doneYear = done ? done.filter(t => new Date(t.finished_at || t.created_at).getFullYear() === year).length : null;
        const a = running.length === 0 ? 'Gerade läuft kein Turnier' : running.length === 1 ? '1 Turnier läuft gerade' : `${running.length} laufen gerade`;
        p.textContent = doneYear == null ? a : `${a}, ${doneYear} abgeschlossen in diesem Jahr`;
    }

    // phones and tablets: "Neues Turnier" as a plus next to the title (mobile.css shows it)
    function plusButton() {
        const actions = document.querySelector('.fc-page-head-actions');
        if (!actions || actions.querySelector('.tn-plus')) return;
        const a = document.createElement('a');
        a.className = 'tn-plus';
        a.href = 'tournament-create.html';
        a.setAttribute('aria-label', 'Neues Turnier');
        a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
        actions.appendChild(a);
    }

    // the page itself closes finished tournaments while it loads: start after that
    function whenPageLoaded(cb) {
        const el = $('ongoing-list');
        if (!el || !/Lade/.test(el.textContent)) { cb(); return; }
        const mo = new MutationObserver(() => { if (!/Lade/.test(el.textContent)) { mo.disconnect(); cb(); } });
        mo.observe(el, { childList: true, subtree: true, characterData: true });
        setTimeout(() => { mo.disconnect(); cb(); }, 4000);
    }

    let started = false;
    function start() {
        if (started) return;
        started = true;
        try { me = JSON.parse(sessionStorage.getItem('fc47_user') || localStorage.getItem('fc47_user')); } catch (e) {}
        if (!me || typeof supa === 'undefined') return;
        build();
        const ipad = me.role === 'ipad';
        if (ipad) $('tn-past-grid').style.display = 'none';
        else plusButton();
        // the player list and the finished tournaments don't depend on the page's own
        // loading, so they start at once; the running ones wait for it (it may close some)
        const pl = FcTn.load(supa).then(m => { players = m; });
        const done = ipad ? Promise.resolve(null) : pl.then(loadFinished);
        whenPageLoaded(async () => {
            await pl;
            const running = await loadRunning();
            subtitle(running, await done);
        });
    }

    function init() {
        document.documentElement.classList.add('fc-tl');
        start();
        mq.addEventListener('change', () => { if (built && finished) renderDone(); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
