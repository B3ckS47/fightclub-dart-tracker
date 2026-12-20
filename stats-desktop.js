// ── TRAINING STATISTICS, DESKTOP ──
// From 1024px training-stats.html becomes one view per training form:
// a list of forms on the left, on the right key figures, a trend chart,
// the dartboard with strongest and weakest targets and the history.
// A period switch (30 days, 90 days, 12 months, everything) applies to all
// of it. The chart puts sessions side by side at equal distance, so two
// sessions on one evening and a gap of two months no longer distort it.
// "Doppel" combines the doubles of Bob's 27, Checkout-Training and JDC.
// Phones and tablets keep the existing page.
(function () {
    'use strict';

    const mq = window.matchMedia('all');   // PC, tablet and phone alike (mobile.css adapts it below 1024px)
    const $ = id => document.getElementById(id);
    const K = window.FcTraining;
    const { FORMS, esc, de, pct, avgOf } = K;

    const PERIODS = [['30', '30 Tage'], ['90', '90 Tage'], ['365', '12 Monate'], ['all', 'Gesamt']];
    const DBL_SOURCES = [['bobs27', "Bob's 27"], ['checkout', 'Checkout'], ['jdc', 'JDC']];

    let rows = [];
    let period = '90';
    let selected = 'doubles';
    let sources = ['bobs27', 'checkout', 'jdc'];
    let showAllHist = false;
    let built = false;
    let me = null;
    const TRASH = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';

    try { period = localStorage.getItem('fc47_stats_period') || '90'; } catch (e) {}
    if (!PERIODS.some(p => p[0] === period)) period = '90';

    const inPeriod = r => period === 'all' || (Date.now() - new Date(r.created_at)) <= Number(period) * 864e5;
    const periodRows = () => rows.filter(inPeriod);
    const periodName = () => ({ '30': 'in den letzten 30 Tagen', '90': 'in den letzten 90 Tagen', '365': 'in den letzten 12 Monaten', all: 'insgesamt' })[period];
    const fmtDate = d => new Date(d).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', year: '2-digit' });

    // ── BUILD ──
    function build() {
        if (built) return;
        built = true;
        const wrap = document.querySelector('.app-wrapper');
        const sd = document.createElement('div');
        sd.className = 'sd';
        sd.innerHTML = `
            <nav class="sd-nav" id="sd-nav" aria-label="Trainingsformen"></nav>
            <div class="sd-main" id="sd-main" aria-live="polite"></div>`;
        wrap.appendChild(sd);

        const actions = document.querySelector('.fc-page-head-actions');
        const seg = document.createElement('div');
        seg.className = 'gd-seg sd-period';
        seg.setAttribute('role', 'group');
        seg.setAttribute('aria-label', 'Zeitraum');
        seg.id = 'sd-period';
        (actions || wrap).appendChild(seg);

        seg.addEventListener('click', e => {
            const b = e.target.closest('[data-period]');
            if (!b) return;
            setPeriod(b.dataset.period);
        });
        $('sd-nav').addEventListener('click', e => {
            const b = e.target.closest('[data-form]');
            if (!b) return;
            selected = b.dataset.form;
            showAllHist = false;
            try { history.replaceState(null, '', '#' + selected); } catch (err) {}
            render();
            window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        $('sd-main').addEventListener('click', e => {
            const b = e.target.closest('[data-act]');
            if (!b) return;
            if (b.dataset.act === 'all-period') setPeriod('all');
            if (b.dataset.act === 'more') { showAllHist = !showAllHist; render(); }
            if (b.dataset.act === 'del') remove(b.dataset.id);
            if (b.dataset.act === 'src') {
                const k = b.dataset.src;
                sources = sources.includes(k) ? sources.filter(x => x !== k) : [...sources, k];
                if (!sources.length) sources = [k];
                render();
            }
        });
    }

    // Deletes one of your own results after a confirmation; best values,
    // averages and boards are worked out again from what is left
    async function remove(id) {
        const r = rows.find(x => String(x.id) === String(id));
        if (!r || !me) return;
        const form = FORMS.find(f => f.key === r.game);
        const x = form ? form.row(r) : { result: '' };
        const ok = await showConfirm('Einheit löschen?',
            `${form ? form.name : 'Training'} vom ${fmtDate(r.created_at)} (${x.result}) wird endgültig gelöscht. Bestwerte und Statistiken rechnen sich danach ohne diese Einheit.`, '🗑️');
        if (!ok) return;
        const { error } = await fcDb.from('training_results').delete().eq('id', r.id).eq('player_id', me.player_id);
        if (error) { showToast('Löschen hat nicht geklappt. Bitte später noch einmal versuchen.', 'error'); return; }
        rows = rows.filter(y => y !== r);
        render();
        showToast('Einheit gelöscht', 'success');
    }

    function setPeriod(p) {
        period = p;
        try { localStorage.setItem('fc47_stats_period', p); } catch (e) {}
        render();
    }

    // ── NAV ──
    function renderNav() {
        $('sd-period').innerHTML = PERIODS.map(([k, l]) => `<button type="button" data-period="${k}" aria-pressed="${k === period}">${l}</button>`).join('');
        const pr = periodRows();
        const dblN = pr.filter(r => sources.includes(r.game)).length;
        const item = (key, name, sub) => `
            <button type="button" class="sd-nav-item" data-form="${key}" aria-current="${key === selected ? 'true' : 'false'}">
                <strong>${esc(name)}</strong><small>${sub}</small>
            </button>`;
        $('sd-nav').innerHTML =
            item('doubles', 'Doppel', `aus ${dblN} ${dblN === 1 ? 'Einheit' : 'Einheiten'}`) +
            '<div class="sd-nav-sep" role="presentation"></div>' +
            FORMS.map(f => {
                const s = K.of(f, pr);
                return item(f.key, f.name, s.all.length ? `${s.all.length} ${f.unit}, zuletzt ${K.since(s.last)}` : 'keine im Zeitraum');
            }).join('');
    }

    // ── PIECES ──
    const kpi = (label, value, sub) => `<div class="sd-kpi"><span>${label}</span><strong>${value}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;

    function chart(form, pts) {
        if (pts.length < 2) return `<p class="td-empty sd-chart-empty">Für einen Verlauf braucht es mindestens zwei Einheiten ${periodName()}.</p>`;
        const W = 760, H = 240, L = 52, R = 16, T = 18, B = 34;
        const vals = pts.map(p => p.v);
        let lo = Math.min(...vals), hi = Math.max(...vals);
        const pad = (hi - lo) * 0.12 || Math.max(1, Math.abs(hi) * 0.1);
        lo -= pad; hi += pad;
        if (form.fmt === pct) { lo = Math.max(0, lo); hi = Math.min(100, hi); }
        const x = i => L + (pts.length === 1 ? 0.5 : i / (pts.length - 1)) * (W - L - R);
        // better is always up: for "lower is better" the axis is flipped
        const y = v => { let t = (v - lo) / (hi - lo || 1); if (!form.higher) t = 1 - t; return T + (1 - t) * (H - T - B); };
        const grid = [0, 0.5, 1].map(t => {
            const v = form.higher ? lo + t * (hi - lo) : hi - t * (hi - lo);
            const yy = T + (1 - t) * (H - T - B);
            return `<line x1="${L}" x2="${W - R}" y1="${yy.toFixed(1)}" y2="${yy.toFixed(1)}" class="sd-grid"></line>
                    <text x="${L - 10}" y="${yy.toFixed(1)}" class="sd-ylab">${esc(de(v, Math.abs(hi - lo) < 10 ? 1 : 0))}</text>`;
        }).join('');
        // x labels: first, last and each new month, without crowding
        const labels = [];
        let lastX = -999;
        pts.forEach((p, i) => {
            const d = new Date(p.date);
            const prev = i > 0 ? new Date(pts[i - 1].date) : null;
            const isEdge = i === 0 || i === pts.length - 1;
            const newMonth = prev && (d.getMonth() !== prev.getMonth() || d.getFullYear() !== prev.getFullYear());
            if (!isEdge && !newMonth) return;
            const xx = x(i);
            if (xx - lastX < 70 && i !== pts.length - 1) return;
            if (i === pts.length - 1 && xx - lastX < 70) labels.pop();
            const txt = isEdge ? fmtDate(p.date) : d.toLocaleDateString('de-DE', { month: 'short', year: '2-digit' });
            labels.push(`<text x="${xx.toFixed(1)}" y="${H - 10}" class="sd-xlab" text-anchor="${i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle'}">${esc(txt)}</text>`);
            lastX = xx;
        });
        const line = pts.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
        // rolling mean of five sessions: the actual trend
        const roll = pts.map((p, i) => { const w = vals.slice(Math.max(0, i - 4), i + 1); return `${x(i).toFixed(1)},${y(avgOf(w)).toFixed(1)}`; }).join(' ');
        const bestV = form.higher ? Math.max(...vals) : Math.min(...vals);
        const bi = vals.lastIndexOf(bestV);
        const dots = pts.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${pts.length > 60 ? 2.5 : 3.5}" class="sd-dot"><title>${esc(fmtDate(p.date))}: ${esc(form.fmt(p.v))}</title></circle>`).join('');
        const bx = x(bi), by = y(bestV);
        const bestLab = `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="6" class="sd-best"></circle>
            <text x="${Math.min(Math.max(bx, L + 40), W - R - 40).toFixed(1)}" y="${(by - 12).toFixed(1)}" class="sd-best-l" text-anchor="middle">Bestwert ${esc(form.fmt(bestV))}</text>`;
        return `
            <svg class="sd-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(form.trendLabel)}: ${pts.length} Einheiten ${periodName()}, Bestwert ${esc(form.fmt(bestV))}, zuletzt ${esc(form.fmt(vals[vals.length - 1]))}">
                ${grid}
                <polyline points="${line}" class="sd-line"></polyline>
                <polyline points="${roll}" class="sd-roll"></polyline>
                ${dots}${bestLab}${labels.join('')}
            </svg>
            <div class="sd-legend"><span class="sd-leg-dot"></span>einzelne Einheit<span class="sd-leg-roll"></span>Schnitt der letzten fünf<span class="sd-leg-best"></span>Bestwert im Zeitraum</div>`;
    }

    // Board plus strongest and weakest targets as bars
    function boardBlock(bd, r, opts = {}) {
        const fmt = v => bd.rate ? pct(v * 100) : `${de(v, 1)} Darts`;
        const maxRaw = Math.max(...Object.values(r.raw));
        const bar = k => {
            const w = bd.rate ? r.raw[k] * 100 : (r.raw[k] / maxRaw) * 100;
            return `<li><span class="sd-bl">${esc(bd.label(k))}</span><span class="sd-bar"><i style="width:${Math.max(3, w).toFixed(1)}%"></i></span><span class="sd-bv">${esc(fmt(r.raw[k]))}</span><span class="sd-bn">${bd.rate ? `${r.n[k]} ${opts.unit || 'Würfe'}` : ''}</span></li>`;
        };
        const top = r.sorted.slice(0, 5), low = r.sorted.slice(-5).reverse();
        const aria = `${bd.note}. Am besten ${bd.label(r.best)} mit ${fmt(r.raw[r.best])}, am schwächsten ${bd.label(r.worst)} mit ${fmt(r.raw[r.worst])}`;
        return `
            <section class="sd-card sd-boardcard">
                <div class="sd-card-h"><h3>${esc(opts.title || bd.title)}</h3><p>${esc(opts.note || bd.note)}</p></div>
                ${opts.extra || ''}
                <div class="sd-boardgrid">
                    ${K.board(r.cells, bd.mode, bd.mode === 'ring' ? pct(r.overall * 100) : '', 'Schnitt', aria, 'sd-board')}
                    <div class="sd-ranks">
                        <h4>Am stärksten</h4><ul class="sd-bars">${top.map(bar).join('')}</ul>
                        <h4>Ausbaufähig</h4><ul class="sd-bars sd-bars--low">${low.map(bar).join('')}</ul>
                    </div>
                </div>
                ${opts.all ? `<details class="sd-all"><summary>Alle ${r.sorted.length} Doppel der Reihe nach</summary><ul class="sd-bars sd-bars--all">${r.sorted.map(bar).join('')}</ul></details>` : ''}
            </section>`;
    }

    function histTable(form, s) {
        const list = s.all.slice().reverse();
        if (!list.length) return '';
        const shown = showAllHist ? list : list.slice(0, 10);
        return `
            <section class="sd-card">
                <div class="sd-card-h"><h3>Verlauf</h3><p>${list.length} ${form.unit} ${periodName()}, neueste oben</p></div>
                <div class="sd-hist" role="table" aria-label="Verlauf ${esc(form.name)}">
                    <div class="sd-hr sd-hh" role="row"><span role="columnheader">Datum</span><span role="columnheader">Details</span><span role="columnheader">Ergebnis</span><span role="columnheader"></span><span role="columnheader"><span class="sr-only">Löschen</span></span></div>
                    ${shown.map(r => {
                        const x = form.row(r);
                        const best = s.best != null && form.value(r) === s.best && (!form.counts || form.counts(r));
                        return `<div class="sd-hr" role="row"><span role="cell">${esc(fmtDate(r.created_at))}</span><span role="cell">${esc(x.detail)}</span><span role="cell" class="sd-res">${esc(x.result)}${best ? '<em class="sd-pb">Bestwert</em>' : ''}</span><span role="cell">${x.tag ? `<b class="sd-tag sd-tag--${x.tag[1]}">${x.tag[0]}</b>` : ''}</span><span role="cell">${r.id != null ? `<button type="button" class="sd-del" data-act="del" data-id="${esc(r.id)}" aria-label="Einheit vom ${esc(fmtDate(r.created_at))} löschen" title="Löschen">${TRASH}</button>` : ''}</span></div>`;
                    }).join('')}
                </div>
                ${list.length > 10 ? `<button type="button" class="sd-more" data-act="more">${showAllHist ? 'Weniger anzeigen' : `Alle ${list.length} anzeigen`}</button>` : ''}
            </section>`;
    }

    function extraBars(title, note, items) {
        return `<section class="sd-card"><div class="sd-card-h"><h3>${title}</h3><p>${note}</p></div>
            <ul class="sd-bars sd-bars--wide">${items.map(([l, v, n]) => `<li><span class="sd-bl">${esc(l)}</span><span class="sd-bar"><i style="width:${Math.max(2, v).toFixed(1)}%"></i></span><span class="sd-bv">${pct(v)}</span><span class="sd-bn">${n}</span></li>`).join('')}</ul></section>`;
    }

    function formExtras(form, s) {
        const m = s.all.map(r => r.meta || {});
        if (form.key === 'aim') {
            const acc = { single: [0, 0], double: [0, 0], triple: [0, 0], bull: [0, 0] };
            m.forEach(x => Object.entries(x.perType || {}).forEach(([k, d]) => { if (acc[k] && d) { acc[k][0] += d.hits; acc[k][1] += d.attempts; } }));
            const items = [['Single', 'single'], ['Double', 'double'], ['Triple', 'triple'], ['Bull', 'bull']].filter(([, k]) => acc[k][1] > 0)
                .map(([l, k]) => [l, acc[k][0] / acc[k][1] * 100, `${acc[k][1]} Würfe`]);
            return items.length ? extraBars('Je Wurfart', 'Trefferquote auf Single, Double, Triple und Bull', items) : '';
        }
        if (form.key === 'jdc') {
            const acc = {};
            m.forEach(x => [x.section1, x.section3].forEach(sec => Object.entries((sec && sec.perNumber) || {}).forEach(([k, e]) => {
                const n = parseInt(k, 10), max = Math.max(9 * n, 6 * n + 100);
                if (!acc[k]) acc[k] = [0, 0];
                acc[k][0] += (e && e.score || 0) / max; acc[k][1]++;
            })));
            const items = Object.keys(acc).sort((a, b) => a - b).map(k => [`${k}`, acc[k][0] / acc[k][1] * 100, `${acc[k][1]}×`]);
            return items.length ? extraBars('Triple-Teil je Zahl', 'Anteil der möglichen Punkte auf 10 bis 20', items) : '';
        }
        return '';
    }

    function kpis(form, s, sAll) {
        const last5 = s.vals.slice(-5), prev5 = s.vals.slice(-10, -5);
        let change = '–', changeSub = '';
        if (last5.length && prev5.length) {
            const d = avgOf(last5) - avgOf(prev5);
            const good = form.higher ? d > 0 : d < 0;
            const shown = form.fmt === pct ? `${de(Math.abs(d), 1)} Pkt.` : form.key === 'bot' ? de(Math.abs(d), 1) : de(Math.abs(d), Math.abs(d) < 10 ? 1 : 0);
            change = `<span class="${Math.abs(d) < 1e-9 ? '' : good ? 'is-good' : 'is-bad'}">${d > 0 ? '+' : d < 0 ? '−' : '±'}${shown}</span>`;
            changeSub = 'letzte 5 zu den 5 davor';
        }
        const m = s.all.map(r => r.meta || {});
        const list = [
            kpi(form.unit, de(s.all.length), periodName()),
            kpi('Bestwert', s.best == null ? '–' : esc(form.fmt(s.best)), sAll.best != null ? `persönlich ${esc(form.fmt(sAll.best))}` : ''),
            kpi('Schnitt', s.vals.length ? esc(form.fmt(avgOf(s.vals))) : '–', 'im Zeitraum'),
            kpi('Tendenz', change, changeSub)
        ];
        if (form.key === 'bot') {
            const w = m.filter(x => x.win === true).length, l = m.filter(x => x.win === false).length;
            list.push(kpi('Bilanz', `${w} – ${l}`, 'Siege – Niederlagen'), kpi('180er', de(m.reduce((a, x) => a + (x.oneEighties || 0), 0))), kpi('Höchstes Finish', de(Math.max(0, ...m.map(x => x.highFinish || 0))) || '–'));
        } else if (form.key === 'clock') {
            const h = m.reduce((a, x) => a + (x.hits || 0), 0), mi = m.reduce((a, x) => a + (x.misses || 0), 0);
            list.push(kpi('Trefferquote', h + mi ? pct(h / (h + mi) * 100) : '–', 'aller Darts'));
        } else if (form.key === 'bobs27') {
            list.push(kpi('Durchgespielt', s.all.length ? pct(m.filter(x => !x.busted).length / s.all.length * 100) : '–', 'ohne unter null'));
        } else if (form.key === 'checkout' || form.key === 'aim') {
            const at = m.reduce((a, x) => a + (x.attempts || 0), 0), hi = m.reduce((a, x) => a + (x.hits || 0), 0);
            list.push(kpi('Treffer gesamt', at ? pct(hi / at * 100) : '–', `${de(hi)} von ${de(at)}`));
        } else if (form.key === 'jdc') {
            list.push(kpi('Bestes Shirt', s.best == null ? '–' : K.shirt(s.best)));
        } else if (form.key === 'calc') {
            const ms = m.map(x => x.avgMs).filter(Boolean);
            list.push(kpi('Ø Antwortzeit', ms.length ? `${de(avgOf(ms) / 1000, 1)} s` : '–'), kpi('Beste Serie', de(Math.max(0, ...m.map(x => x.bestStreak || 0))), 'richtig am Stück'));
        }
        return `<div class="sd-kpis">${list.join('')}</div>`;
    }

    // ── VIEWS ──
    function emptyPeriod(what) {
        const any = what();
        return `<section class="sd-card sd-emptycard"><p>${any ? `Keine Einheit ${periodName()}.` : 'Noch keine Einheit gespielt.'}</p>
            ${any && period !== 'all' ? '<button type="button" class="sd-more" data-act="all-period">Gesamten Zeitraum zeigen</button>' : ''}</section>`;
    }

    function viewForm(form) {
        const s = K.of(form, periodRows());
        const sAll = K.of(form, rows);
        let html = `
            <header class="sd-head">
                <div><h2>${esc(form.name)}</h2><p>${esc(form.desc)}</p></div>
                <a class="td-start td-start--solid" href="${form.href}">Starten</a>
            </header>`;
        if (!s.all.length) return html + emptyPeriod(() => sAll.all.length);
        html += kpis(form, s, sAll);
        const pts = s.counted.map(r => ({ v: form.value(r), date: r.created_at }));
        html += `<section class="sd-card"><div class="sd-card-h"><h3>${esc(form.trendLabel)}</h3><p>Jeder Punkt ist eine Einheit, nebeneinander in der Reihenfolge, in der du gespielt hast${form.higher ? '' : '. Oben ist besser'}</p></div>${chart(form, pts)}</section>`;
        const bd = K.boardData(form, s.all);
        if (bd) {
            const r = K.scale(bd.acc, bd.lowerBetter);
            if (r) html += boardBlock(bd, r, { unit: form.key === 'checkout' ? 'Versuche' : form.key === 'clock' ? '' : 'Darts' });
        }
        html += formExtras(form, s);
        html += histTable(form, s);
        return html;
    }

    function viewDoubles() {
        const pr = periodRows().filter(r => sources.includes(r.game));
        const chips = DBL_SOURCES.map(([k, l]) => {
            const n = periodRows().filter(r => r.game === k).length;
            return `<button type="button" class="sd-chip" data-act="src" data-src="${k}" aria-pressed="${sources.includes(k)}">${l}<span>${n}</span></button>`;
        }).join('');
        let html = `
            <header class="sd-head">
                <div><h2>Doppel</h2><p>Alle Doppel-Würfe aus deinen Trainings zusammen: Wo sitzt du sicher, wo lohnt sich Training?</p></div>
            </header>`;
        const acc = K.doubles(pr, sources);
        const r = K.scale(acc, false);
        if (!r) return html + `<div class="sd-chips" role="group" aria-label="Quellen">${chips}</div>` + emptyPeriod(() => rows.some(x => sources.includes(x.game)));
        const att = Object.values(acc).reduce((a, c) => a + c.att, 0), hits = Object.values(acc).reduce((a, c) => a + c.hits, 0);
        // classic finishing doubles compared with the rest
        const fav = ['20', '16', '8', '10', '18'].filter(k => r.raw[k] != null);
        html += `<div class="sd-kpis">
            ${kpi('Trefferquote', pct(hits / att * 100), `${de(hits)} von ${de(att)} Würfen`)}
            ${kpi('Stärkstes Doppel', r.best === 'Bull' ? 'Bull' : 'D' + r.best, pct(r.raw[r.best] * 100))}
            ${kpi('Schwächstes Doppel', r.worst === 'Bull' ? 'Bull' : 'D' + r.worst, pct(r.raw[r.worst] * 100))}
            ${kpi('D20, D16, D8, D10, D18', fav.length ? pct(avgOf(fav.map(k => r.raw[k])) * 100) : '–', 'die gängigen Checkout-Doppel')}
        </div>`;
        const bd = { mode: 'ring', label: k => k === 'Bull' ? 'Bull' : 'D' + k, rate: true, title: 'Trefferquote je Doppel', note: 'Je kräftiger, desto sicherer' };
        html += boardBlock(bd, r, { unit: 'Würfe', all: true, extra: `<div class="sd-chips" role="group" aria-label="Quellen">${chips}</div>` });
        return html;
    }

    function render() {
        if (!built) return;
        renderNav();
        const form = FORMS.find(f => f.key === selected);
        $('sd-main').innerHTML = form ? viewForm(form) : viewDoubles();
    }

    async function start() {
        let user = null;
        try { user = JSON.parse(sessionStorage.getItem('fc47_user') || localStorage.getItem('fc47_user')); } catch (e) {}
        if (!user || !user.player_id || typeof supa === 'undefined') return;
        me = user;
        build();
        $('sd-main').innerHTML = '<p class="td-empty">Lädt …</p>';
        // #clock or the old #clock-section anchors pick the form
        const hash = location.hash.replace('#', '').replace('-section', '').replace(/^bobs$/, 'bobs27');
        if (FORMS.some(f => f.key === hash) || hash === 'doubles') selected = hash;
        rows = await K.load(supa, user.player_id);
        render();
    }

    function apply() {
        document.documentElement.classList.toggle('fc-sd', mq.matches);
        if (mq.matches && !built) start();
    }
    function init() {
        mq.addEventListener('change', apply);
        apply();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
