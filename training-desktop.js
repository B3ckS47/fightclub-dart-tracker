// ── TRAINING HUB, DESKTOP ──
// From 1024px training.html shows all training forms as a list (best value,
// last session, start button) and, on the right, a first look at the
// statistics of the selected form: key figures, the trend of the last
// sessions and, where the data allows it, a dartboard with the hit rate per
// double or per number. Phones and tablets keep the tile menu.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const $ = id => document.getElementById(id);
    const K = window.FcTraining;
    const { FORMS, since, esc, de, pct, avgOf } = K;
    const of = form => K.of(form, rows);

    let rows = [];
    let selected = null;
    let built = false;

    // ── BUILD ──
    function build() {
        if (built) return;
        built = true;
        const wrap = document.querySelector('.app-wrapper');
        const td = document.createElement('div');
        td.className = 'td';
        td.innerHTML = `
            <section class="td-list" aria-label="Trainingsformen">
                <div class="td-row td-head"><span>Training</span><span>Bestwert</span><span>Zuletzt</span><span></span></div>
                <div id="td-rows"></div>
            </section>
            <aside class="td-panel" id="td-panel" aria-live="polite"></aside>`;
        wrap.appendChild(td);

        // "Alle Statistiken" next to the page title
        const actions = document.querySelector('.fc-page-head-actions');
        if (actions && !$('td-all')) {
            const a = document.createElement('a');
            a.id = 'td-all';
            a.className = 'td-btn';
            a.href = 'training-stats.html';
            a.textContent = 'Alle Statistiken';
            actions.appendChild(a);
            const p = document.createElement('a');
            p.className = 'td-btn td-btn--plan';
            p.href = 'training-plan.html';
            p.textContent = 'Trainingsplan';
            actions.insertBefore(p, a);
        }

        $('td-rows').addEventListener('click', e => {
            const b = e.target.closest('[data-pick]');
            if (b) { selected = b.dataset.pick; renderList(); renderPanel(); }
        });
    }

    function renderList() {
        $('td-rows').innerHTML = FORMS.map(f => {
            const s = of(f);
            return `
                <div class="td-row${f.key === selected ? ' is-selected' : ''}">
                    <button type="button" class="td-pick" data-pick="${f.key}" aria-pressed="${f.key === selected}">
                        <span class="td-name"><strong>${esc(f.name)}</strong><small>${esc(f.desc)}</small></span>
                        <span class="td-best">${s.best == null ? '–' : esc(f.fmt(s.best))}</span>
                        <span class="td-last">${s.last ? since(s.last) : 'noch nie'}</span>
                    </button>
                    <a class="td-start" href="${f.href}">Starten</a>
                </div>`;
        }).join('');
    }

    // ── PANEL ──
    function kpi(label, value) { return `<div class="td-kpi"><strong>${value}</strong><span>${label}</span></div>`; }

    function trend(form, s) {
        const pts = s.counted.slice(-20).map(form.value);
        if (pts.length < 2) return `<p class="td-empty">Nach zwei Einheiten siehst du hier deinen Verlauf.</p>`;
        const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
        const W = 320, H = 96, P = 6;
        const xy = pts.map((v, i) => {
            let t = (v - min) / span;
            if (!form.higher) t = 1 - t;               // up is always better
            return [P + i / (pts.length - 1) * (W - 2 * P), H - P - t * (H - 2 * P)];
        });
        const line = xy.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ');
        const area = `${P},${H - P} ${line} ${(W - P).toFixed(1)},${H - P}`;
        const end = xy[xy.length - 1];
        const avg10 = avgOf(pts.slice(-10));
        return `
            <figure class="td-trend">
                <figcaption><span>${esc(form.trendLabel)}</span><span>letzte ${pts.length}</span></figcaption>
                <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Verlauf der letzten ${pts.length} Einheiten, Schnitt der letzten zehn ${esc(form.fmt(avg10))}">
                    <polygon points="${area}" class="td-trend-area"></polygon>
                    <polyline points="${line}" class="td-trend-line"></polyline>
                    <circle cx="${end[0].toFixed(1)}" cy="${end[1].toFixed(1)}" r="4" class="td-trend-dot"></circle>
                </svg>
            </figure>`;
    }

    function boardSection(form, s) {
        const bd = K.boardData(form, s.all);
        if (!bd) return '';
        const r = K.scale(bd.acc, bd.lowerBetter);
        if (!r) return `<section class="td-card"><h3>${bd.title}</h3><p class="td-empty">Sobald du ${esc(form.name)} spielst, erscheint hier dein Board.</p></section>`;
        const fmt = v => bd.rate ? pct(v * 100) : `${de(v, 1)} Darts`;
        const aria = `${bd.note}. Am besten ${bd.label(r.best)} mit ${fmt(r.raw[r.best])}, am schwächsten ${bd.label(r.worst)} mit ${fmt(r.raw[r.worst])}`;
        return `
            <section class="td-card">
                <h3>${bd.title}</h3>
                <p class="td-note">${bd.note}</p>
                ${K.board(r.cells, bd.mode, bd.mode === 'ring' ? pct(r.overall * 100) : '', 'Schnitt', aria)}
                <div class="td-bw">
                    <span>Stärkstes <strong>${esc(bd.label(r.best))}</strong> ${esc(fmt(r.raw[r.best]))}</span>
                    <span>Schwächstes <strong>${esc(bd.label(r.worst))}</strong> ${esc(fmt(r.raw[r.worst]))}</span>
                </div>
            </section>`;
    }

    function kpis(form, s) {
        const last10 = s.vals.slice(-10);
        const base = [
            kpi('Einheiten', de(s.all.length)),
            kpi('Bestwert', s.best == null ? '–' : esc(form.fmt(s.best))),
            kpi('Schnitt letzte 10', last10.length ? esc(form.fmt(avgOf(last10))) : '–')
        ];
        const m = s.all.map(r => r.meta || {});
        let extra = '';
        if (form.key === 'bot') {
            const w = m.filter(x => x.win === true).length, l = m.filter(x => x.win === false).length;
            extra = kpi('Siege – Niederl.', `${w} – ${l}`) + kpi('180er', de(m.reduce((a, x) => a + (x.oneEighties || 0), 0))) + kpi('Höchstes Finish', de(Math.max(0, ...m.map(x => x.highFinish || 0))) || '–');
        } else if (form.key === 'clock') {
            const h = m.reduce((a, x) => a + (x.hits || 0), 0), mi = m.reduce((a, x) => a + (x.misses || 0), 0);
            extra = kpi('Trefferquote', h + mi ? pct(h / (h + mi) * 100) : '–');
        } else if (form.key === 'bobs27') {
            extra = kpi('Durchgespielt', s.all.length ? pct(m.filter(x => !x.busted).length / s.all.length * 100) : '–');
        } else if (form.key === 'checkout' || form.key === 'aim') {
            const at = m.reduce((a, x) => a + (x.attempts || 0), 0), hi = m.reduce((a, x) => a + (x.hits || 0), 0);
            extra = kpi(form.key === 'aim' ? 'Würfe' : 'Versuche', de(at)) + kpi('Treffer gesamt', at ? pct(hi / at * 100) : '–');
        } else if (form.key === 'jdc') {
            const vs = m.filter(x => x.win !== undefined && x.win !== null);
            extra = kpi('Duelle gewonnen', vs.length ? `${vs.filter(x => x.win).length} von ${vs.length}` : '–');
        } else if (form.key === 'calc') {
            const ms = m.map(x => x.avgMs).filter(Boolean);
            extra = kpi('Ø Antwortzeit', ms.length ? `${de(avgOf(ms) / 1000, 1)} s` : '–') + kpi('Beste Serie', de(Math.max(0, ...m.map(x => x.bestStreak || 0))));
        }
        return `<div class="td-kpis">${base.join('')}${extra}</div>`;
    }

    function renderPanel() {
        const form = FORMS.find(f => f.key === selected);
        const s = of(form);
        const link = `<a class="td-more" href="training-stats.html#${form.key}">Alle Statistiken zu ${esc(form.name)}</a>`;
        $('td-panel').innerHTML = `
            <section class="td-card td-card--head">
                <div class="td-ph"><h2>${esc(form.name)}</h2><a class="td-start td-start--solid" href="${form.href}">Starten</a></div>
                ${s.all.length ? kpis(form, s) + trend(form, s) : `<p class="td-empty">Du hast ${esc(form.name)} noch nicht gespielt. Starte eine Runde, danach siehst du hier deine Werte.</p>`}
            </section>
            ${s.all.length ? boardSection(form, s) : ''}
            ${link}`;
    }

    function subtitle() {
        const p = document.querySelector('.fc-page-head-text p');
        if (!p) return;
        const now = new Date();
        const month = r => { const d = new Date(r.created_at); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); };
        const sessions = rows.filter(month).length;
        let records = 0;
        FORMS.forEach(f => {
            let best = null;
            of(f).counted.forEach(r => {
                const v = f.value(r);
                const better = best != null && (f.higher ? v > best : v < best);
                if (better && month(r)) records++;
                if (best == null || better) best = v;
            });
        });
        p.textContent = sessions
            ? `Diesen Monat ${sessions} ${sessions === 1 ? 'Einheit' : 'Einheiten'}${records ? `, ${records} ${records === 1 ? 'neuer Bestwert' : 'neue Bestwerte'}` : ''}`
            : 'Wähle eine Trainingsform. Rechts siehst du deine Werte dazu.';
    }

    async function start() {
        let user = null;
        try { user = JSON.parse(sessionStorage.getItem('fc47_user') || localStorage.getItem('fc47_user')); } catch (e) {}
        if (!user || !user.player_id || typeof supa === 'undefined') return;
        build();
        $('td-rows').innerHTML = '<p class="td-empty td-pad">Lädt …</p>';
        rows = await K.load(supa, user.player_id);
        // start with the form you trained last
        const latest = rows.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0];
        selected = latest && FORMS.some(f => f.key === latest.game) ? latest.game : FORMS[0].key;
        renderList();
        renderPanel();
        subtitle();
    }

    function apply() {
        document.documentElement.classList.toggle('fc-td', mq.matches);
        if (mq.matches && !built) start();
    }
    function init() {
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
