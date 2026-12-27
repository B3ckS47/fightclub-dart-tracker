// ── TRAINING HUB, DESKTOP ──
// From 1024px training.html shows all training forms as a list (best value,
// last session, start button) and, on the right, a first look at the
// statistics of the selected form: key figures, the trend of the last
// sessions and, where the data allows it, a dartboard with the hit rate per
// double or per number. Phones and tablets (mobile.css) get on top what the
// training plan holds for today and the way to the plan and the statistics;
// phones list the forms as rows that open them, tablets keep the list with
// the statistics of the selected form below it.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const mqPhone = window.matchMedia('(max-width: 767px)');
    const SVG = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    const ICON = {
        bot: 'M5 8h14v11H5zM12 4v4M9 13h.01M15 13h.01M9 16h6',
        clock: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2',
        bobs27: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 3a9 9 0 0 1 9 9M12 6.5a5.5 5.5 0 1 0 0 11',
        checkout: 'M5 12.5l4.5 4.5L19 7M3 4h18v16H3z',
        jdc: 'M8 4h8v5a4 4 0 0 1-8 0zM12 13v4M8 21h8',
        aim: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 11.5v1',
        target: 'M12 2v5M12 17v5M2 12h5M17 12h5M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 11.5v1',
        calc: 'M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01',
        plan: 'M4 5h16v15H4zM4 10h16M9 3v4M15 3v4M8 14h3M8 17h6',
        stats: 'M3 3v18h18M7 15l4-5 3 3 5-6',
        chev: 'M9 6l6 6-6 6',
        check: 'M5 12.5l4.5 4.5L19 7'
    };
    const ic = k => `<span class="td-ic">${SVG(ICON[k] || ICON.stats)}</span>`;
    // own pictures of the training forms (img/training/<key>.jpg 800×500 and <key>-sq.jpg 192×192);
    // a form without one keeps the same place with its icon on a dark tile, so nothing moves
    // value = which part of the picture the wide banner shows (background-position)
    const IMG = new Map([['bot', '50% 45%'], ['clock', '50% 72%'], ['bobs27', '50% 32%'], ['checkout', '50% 30%'], ['jdc', '50% 42%'], ['aim', '50% 58%'], ['calc', '50% 50%'], ['target', '50% 50%'], ['plan', '50% 60%'], ['stats', '50% 45%']]);
    const thumb = k => IMG.has(k)
        ? `<span class="td-thumb" style="background-image:url('img/training/${k}-sq.jpg')" aria-hidden="true"></span>`
        : `<span class="td-thumb td-thumb--ph" aria-hidden="true">${SVG(ICON[k] || ICON.stats)}</span>`;
    // when the picture changes, the new one fades in over the old one (fx in mobile.css)
    let lastBanner = null;
    const banner = k => {
        const prev = lastBanner; lastBanner = k;
        if (!IMG.has(k)) return `<div class="td-banner td-banner--ph" aria-hidden="true">${SVG(ICON[k] || ICON.stats)}</div>`;
        const img = key => `background-image:url('img/training/${key}.jpg');background-position:${IMG.get(key)}`;
        return prev && prev !== k && IMG.has(prev)
            ? `<div class="td-banner" style="${img(prev)}" aria-hidden="true"><span class="td-banner-in" style="${img(k)}"></span></div>`
            : `<div class="td-banner" style="${img(k)}" aria-hidden="true"></div>`;
    };
    let user = null, todayItems = [], weekCount = 0;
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
            <div class="td-mtop" id="td-mtop"></div>
            <h2 class="td-mh">Trainingsformen</h2>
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
        if (mqPhone.matches) {
            // phone: a row opens the form, best value and last time below the text
            $('td-rows').innerHTML = FORMS.map(f => {
                const s = of(f);
                return `<a class="td-mrow" href="${f.href}">${thumb(f.key)}
                    <span class="td-mrow-text"><strong>${esc(f.name)}</strong><small>${esc(f.desc)}</small>
                        <span class="td-mrow-meta"><span>Bestwert <b>${s.best == null ? '–' : esc(f.fmt(s.best))}</b></span><span>${s.last ? `zuletzt <b>${since(s.last)}</b>` : 'noch nie'}</span></span></span>
                    <span class="td-chev">${SVG(ICON.chev)}</span></a>`;
            }).join('');
            return;
        }
        $('td-rows').innerHTML = FORMS.map(f => {
            const s = of(f);
            return `
                <div class="td-row${f.key === selected ? ' is-selected' : ''}">
                    <button type="button" class="td-pick" data-pick="${f.key}" aria-pressed="${f.key === selected}">
                        <span class="td-name td-name--t">${thumb(f.key)}<span class="td-nt"><strong>${esc(f.name)}</strong><small>${esc(f.desc)}</small></span></span>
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
        } else if (form.key === 'target') {
            const at = m.reduce((a, x) => a + (x.darts || 0), 0), cnt = {};
            m.forEach(x => { if (x.target) cnt[x.target] = (cnt[x.target] || 0) + 1; });
            const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
            extra = kpi('Darts', de(at)) + kpi('Meistgeübt', top ? esc(top[0] === 'B' ? 'Bull' : top[0] === 'BE' ? 'Bull 50' : top[0]) : '–');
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
                ${banner(form.key)}
                <div class="td-ph"><h2>${esc(form.name)}</h2><a class="td-start td-start--solid" href="${form.href}">Starten</a></div>
                ${s.all.length ? kpis(form, s) + trend(form, s) : `<p class="td-empty">Du hast ${esc(form.name)} noch nicht gespielt. Starte eine Runde, danach siehst du hier deine Werte.</p>`}
            </section>
            ${s.all.length ? boardSection(form, s) : ''}
            ${link}`;
    }

    // ── PHONES AND TABLETS: today in the plan, plan and statistics ──
    const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    async function loadToday() {
        const now = new Date();
        const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
        const day = (now.getDay() + 6) % 7;
        let plan = null;
        try {
            const { data, error } = await supa.from('training_plans').select('items').eq('player_id', user.player_id).eq('week_start', isoDay(monday)).maybeSingle();
            if (!error && data) plan = data;
        } catch (e) { /* no plan table yet */ }
        if (!plan) { try { plan = JSON.parse(localStorage.getItem(`fc47_plan_${user.player_id}_${isoDay(monday)}`) || 'null'); } catch (e) {} }
        const items = (plan && plan.items) || [];
        weekCount = items.length;
        // results of today tick off the items of that form in order, like on the plan page
        const today = rows.filter(r => isoDay(new Date(r.created_at)) === isoDay(now));
        const used = {};
        todayItems = items.filter(it => it.day === day).map(it => {
            const list = today.filter(r => r.game === it.game);
            const n = used[it.game] || 0;
            const done = !!list[n];
            if (done) used[it.game] = n + 1;
            return { it, f: FORMS.find(f => f.key === it.game), done };
        }).filter(x => x.f);
        renderTop();
    }

    function renderTop() {
        const el = $('td-mtop');
        if (!el) return;
        const open = todayItems.filter(x => !x.done);
        const rowsHtml = todayItems.map(x => `<div class="td-today-row${x.done ? ' is-done' : ''}">${thumb(x.f.key)}
            <span><strong>${esc(x.f.name)}</strong><small>${esc(x.it.focus || x.it.reason || x.f.desc)}</small></span>
            ${x.done ? `<span class="td-today-done">${SVG(ICON.check)}Erledigt</span>` : `<a class="td-today-go${x === open[0] ? ' is-first' : ''}" href="${x.f.href}">Starten</a>`}</div>`).join('');
        const today = todayItems.length ? `<section class="td-today" aria-label="Heute laut Trainingsplan">
                <div class="td-today-head"><span>Heute laut Trainingsplan</span><a href="training-plan.html">Plan öffnen</a></div>${rowsHtml}</section>` : '';
        const tile = (k, href, t, sub) => `<a class="td-tile" href="${href}">${thumb(k)}<span><strong>${t}</strong><small>${sub}</small></span></a>`;
        el.innerHTML = today + `<div class="td-tiles">${tile('plan', 'training-plan.html', 'Trainingsplan', weekCount ? `${weekCount} diese Woche geplant` : 'Woche planen')}${tile('stats', 'training-stats.html', 'Statistiken', 'Verlauf und Heatmaps')}</div>`;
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
        renderTop();
        loadToday();
    }

    function init() {
        document.documentElement.classList.add('fc-td');
        start();
        mqPhone.addEventListener('change', () => { if (built && rows) renderList(); });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
