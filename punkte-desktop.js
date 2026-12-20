// ── CLUB POINTS, DESKTOP ──
// From 1024px punkte.html shows the ranking as a table: every player with a bar
// of what their points are made of (training, wins, loser-pool wins, 180s, high
// finishes, all on one scale), the counts and the total. Equal totals share a
// place. On the side: your own standing with the gap to the next place, and how
// points are earned. The page computes the points as before (same rules as
// spieltag-detail.html); this file draws the list it passes to render().
// Below 1024px the same page: on phones the ranking is a list (bar and the
// counts in words, the first ten and a button for the rest), on upright tablets
// the table keeps Trainings, Siege, 180er and the total.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const mqPhone = window.matchMedia('(max-width: 767px)');
    let rankAll = false;
    const html = document.documentElement;
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const SEG = [
        { key: 'trainPts', count: 'trainings', label: 'Training', short: 'Trainings', per: 5, note: 'pro Teilnahme', cls: 'pk-c1' },
        { key: 'winPts', count: 'wins', label: 'Siege', short: 'Siege', per: 2, note: 'pro Sieg, auch im Turnier', cls: 'pk-c2' },
        { key: 'lbWins', count: 'lbWins', label: 'Loser-Pool-Siege', short: 'LP-Siege', per: 1, note: 'pro Sieg im Loser-Pool', cls: 'pk-c3' },
        { key: 'oneEighty', count: 'oneEighty', label: '180er', short: '180er', per: 1, note: 'pro geworfener 180', cls: 'pk-c4' },
        { key: 'highFin', count: 'highFin', label: 'High Finishes', short: 'HF', per: 1, note: 'pro Finish ab 100', cls: 'pk-c5' }
    ];
    const pts = n => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`;

    let list = null;
    let avatars = new Map();

    function avatar(pid, name, size, ring) {
        const s = size || 28;
        const pl = avatars.get(String(pid));
        const style = `width:${s}px;height:${s}px;font-size:${Math.max(9, Math.round(s * 0.36))}px${ring ? `;box-shadow:0 0 0 2px var(--bg-card),0 0 0 4px ${ring}` : ''}`;
        return `<span class="st-av" style="${style}">${pl && pl.avatar_url ? `<img src="${esc(pl.avatar_url)}" alt="">` : esc(String(name || '?').slice(0, 2).toUpperCase())}</span>`;
    }
    const bar = (p, max, cls) => `<span class="pk-bar ${cls || ''}" role="img" aria-label="${SEG.map(s => `${s.label} ${p[s.key]}`).join(', ')}">${SEG.filter(s => p[s.key] > 0).map(s => `<i class="${s.cls}" style="width:${(p[s.key] / max * 100).toFixed(2)}%"></i>`).join('')}</span>`;

    let root = null;
    function ensure() {
        if (root && root.isConnected) return root;
        root = document.createElement('div');
        root.className = 'st pk';
        root.addEventListener('click', e => {
            if (e.target.closest('[data-act="rank-all"]')) { rankAll = !rankAll; draw(); return; }
            const tr = e.target.closest('tr[data-href]');
            if (tr && !e.target.closest('a')) location.href = tr.dataset.href;
        });
        document.querySelector('.app-wrapper').appendChild(root);
        return root;
    }

    const legend = `<section class="st-card" aria-labelledby="pk-rules-h"><h2 id="pk-rules-h" class="st-h3">So gibt es Punkte</h2>
        <div class="st-rows pk-rules">${SEG.map(s => `<div><i class="pk-sw ${s.cls}"></i><span><b>${s.label}</b><small>${s.note}</small></span><b>${pts(s.per)}</b></div>`).join('')}</div>
        <p class="st-note">Es zählen nur Mitglieder und offizielle Einzelspiele. Doppel gehen nicht ein, weil sie keinem Spieler allein zuzuordnen sind.</p></section>`;

    function draw() {
        html.classList.add('fc-pk', 'fc-vr');
        const el = ensure();
        if (!list) {
            el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Vereinspunkte</h1><p>Lade Punkte…</p></div></header>
                <div class="st-grid"><section class="st-card st-skel" style="height:560px"></section><aside class="st-side"><section class="st-card st-skel" style="height:260px"></section>${legend}</aside></div>`;
            return;
        }
        const max = Math.max(1, ...list.map(p => p.total));
        // equal totals share a place
        const ranks = [];
        list.forEach((p, i) => ranks.push(i > 0 && p.total === list[i - 1].total ? ranks[i - 1] : i + 1));
        const me = (() => { try { return JSON.parse(sessionStorage.getItem('fc47_user')) || {}; } catch (e) { return {}; } })();
        const med = { 1: '#E3B23C', 2: '#A7B1C2', 3: '#C27A47' };

        const rows = list.map((p, i) => `<tr data-href="player-profile.html?id=${esc(p.pid)}" class="${p.pid === me.player_id ? 'is-me' : ''}">
            <td class="st-rank">${ranks[i]}</td>
            <td><a class="st-who" href="player-profile.html?id=${esc(p.pid)}">${avatar(p.pid, p.name, 34, med[ranks[i]])}<span>${esc(p.name)}</span></a></td>
            <td>${bar(p, max)}</td>
            ${SEG.map(s => `<td class="num pk-col-${s.count}">${p[s.count]}</td>`).join('')}
            <td class="num pk-total">${p.total}</td>
        </tr>`).join('');

        // phones: the ranking as a list, the counts in words
        const words = p => [`${p.trainings} ${p.trainings === 1 ? 'Training' : 'Trainings'}`, `${p.wins} ${p.wins === 1 ? 'Sieg' : 'Siege'}`]
            .concat(p.lbWins ? [`${p.lbWins} LP-${p.lbWins === 1 ? 'Sieg' : 'Siege'}`] : [], p.oneEighty ? [`${p.oneEighty}× 180`] : [], p.highFin ? [`${p.highFin} High ${p.highFin === 1 ? 'Finish' : 'Finishes'}`] : []).join(', ');
        const LIMIT = 10;
        const shownP = rankAll ? list : list.slice(0, LIMIT);
        const phoneList = `<ul class="pk-rlist">${shownP.map((p, i) => `<li class="${p.pid === me.player_id ? 'is-me' : ''}"><a href="player-profile.html?id=${esc(p.pid)}">
                <span class="pk-rank">${ranks[i]}</span>${avatar(p.pid, p.name, 32, med[ranks[i]])}
                <span class="pk-rname"><b>${esc(p.name)}</b>${bar(p, max)}<small>${words(p)}</small></span>
                <b class="pk-rtot" aria-label="${pts(p.total)}">${p.total}</b></a></li>`).join('')}</ul>
            ${list.length > LIMIT ? `<button type="button" class="st-link pk-more" data-act="rank-all">${rankAll ? 'Weniger anzeigen' : `Alle ${list.length} Mitglieder`}</button>` : ''}`;

        let mine = '';
        const i = list.findIndex(p => p.pid === me.player_id);
        if (i >= 0) {
            const p = list[i];
            const ahead = ranks[i] > 1 ? list.slice(0, i).reverse().find(q => q.total > p.total) : null;
            const aheadRank = ahead ? ranks[list.indexOf(ahead)] : null;
            mine = `<section class="st-hero" aria-label="Dein Stand">
                <span class="st-kicker">Dein Stand</span>
                <div class="st-hero-who">${avatar(p.pid, p.name, 56)}<div><b>Platz ${ranks[i]}, ${pts(p.total)}</b><span>${ahead ? `noch ${pts(ahead.total - p.total + 1)} bis Platz ${aheadRank} (${esc(ahead.name)})` : list.filter(q => q.total === p.total).length > 1 ? 'gemeinsam an der Spitze' : 'an der Spitze'}</span></div></div>
                ${p.total ? bar(p, p.total, 'pk-bar--hero') : ''}
                <div class="pk-mine">${SEG.map(s => `<div><span><i class="pk-sw ${s.cls}"></i>${s.label}<em>${p[s.count]} × ${s.per}</em></span><b>${p[s.key]}</b></div>`).join('')}</div>
            </section>`;
        }

        el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Vereinspunkte</h1><p>Grundlage für die Spieltagsplanung, ${list.length} Mitglieder, über alle bisherigen Spiele und Trainings</p></div></header>
            <div class="st-grid">
                <section class="st-card st-card--table" aria-labelledby="pk-rank-h">
                    <div class="st-card-head"><h2 id="pk-rank-h">Rangliste</h2><span class="pk-key">${SEG.map(s => `<span><i class="pk-sw ${s.cls}"></i>${s.label}</span>`).join('')}</span></div>
                    ${mqPhone.matches ? phoneList : `<div class="st-scroll"><table class="st-table st-table--rank pk-table">
                        <thead><tr><th scope="col">Platz</th><th scope="col">Spieler</th><th scope="col">Zusammensetzung</th>${SEG.map(s => `<th scope="col" class="num pk-col-${s.count}">${s.short}</th>`).join('')}<th scope="col" class="num">Punkte</th></tr></thead>
                        <tbody>${rows}</tbody>
                    </table></div>`}
                    <p class="st-note">${mqPhone.matches ? 'Gleiche Punktzahl heißt gleicher Platz. Ein Tipp auf eine Zeile öffnet das Spielerprofil.' : `Die Zahlen sind Anzahlen (LP = Loser-Pool, HF = High Finishes), die Punkte stehen rechts. Gleiche Punktzahl heißt gleicher Platz. Ein Klick auf eine Zeile öffnet das Spielerprofil.`}</p>
                </section>
                <aside class="st-side">${mine}${legend}</aside>
            </div>`;
    }

    // the page computes the points and hands them over in render()
    function take() {
        list = (window.fcPoints || []).slice();
        try { draw(); } catch (e) { console.error('Vereinspunkte (Desktop):', e); }
    }
    window.addEventListener('fc-points', take);
    if (window.FcTn && typeof supa !== 'undefined') FcTn.load(supa).then(m => { avatars = m; if (list) draw(); });
    mq.addEventListener('change', draw);
    mqPhone.addEventListener('change', draw);
    if (window.fcPoints) take(); else draw();
    // loading failed: show the page's own message instead of the placeholders
    setTimeout(() => {
        if (list) return;
        const msg = (document.getElementById('points-list') || {}).textContent || '';
        if (/Fehler|Keine/.test(msg)) { const p = ensure().querySelector('.st-head p'); if (p) p.textContent = msg.trim(); }
    }, 8000);
})();
