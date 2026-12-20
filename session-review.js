// ── SESSION REVIEW, DESKTOP ──
// After a training round the result screen gets an evaluation of exactly
// this round: how it compares with your average and best, what went well,
// what to work on, and which doubles or numbers were better or worse than
// usual. The round's data is taken from the page's own save call
// (training_results insert), the history from training-page-desktop.js.
(function () {
    'use strict';

    const mq = window.matchMedia('all');   // PC, tablet and phone alike (mobile.css adapts it below 1024px)
    const $ = id => document.getElementById(id);
    const PAGE = (location.pathname.split('/').pop() || '').replace('.html', '');
    const KEY = { 'training-clock': 'clock', 'training-bobs27': 'bobs27', 'training-checkout': 'checkout', 'training-jdc': 'jdc', 'training-aim': 'aim', 'training-calc': 'calc' }[PAGE];
    const RESULT = PAGE === 'training-calc' ? 'calc-result-view' : 'result-view';
    if (!KEY) return;

    let me = null;
    try { me = JSON.parse(sessionStorage.getItem('fc47_user') || localStorage.getItem('fc47_user')); } catch (e) {}

    // ── catch the round as the page saves it ──
    function hookSave() {
        if (typeof supa === 'undefined' || supa.__review) return;
        supa.__review = true;
        const from = supa.from.bind(supa);
        supa.from = function (table) {
            const q = from(table);
            if (table === 'training_results' && q && typeof q.insert === 'function') {
                const insert = q.insert.bind(q);
                q.insert = function (rows, ...rest) {
                    try {
                        const list = Array.isArray(rows) ? rows : [rows];
                        const mine = list.find(r => me && String(r.player_id) === String(me.player_id) && r.game === KEY);
                        if (mine) setTimeout(() => show(Object.assign({ created_at: new Date().toISOString() }, mine)), 0);
                    } catch (e) {}
                    return insert(rows, ...rest);
                };
            }
            return q;
        };
    }

    const K = () => window.FcTraining;
    const li = items => items.length ? `<ul>${items.map(t => `<li>${t}</li>`).join('')}</ul>` : '<p class="sr-none">Diesmal nichts Auffälliges.</p>';
    const dbl = k => k === 'Bull' ? 'Bull' : 'D' + k;

    // Per game: what was strong, what to work on, as short sentences
    function details(row) {
        const { de, pct } = K();
        const m = row.meta || {};
        const good = [], work = [];
        if (KEY === 'clock') {
            const pn = Object.entries(m.perNumber || {}).map(([k, d]) => [/^(bull|25)$/i.test(k) ? 'Bull' : k, d]);
            const first = pn.filter(([, d]) => d === 1).map(([k]) => k);
            const slow = pn.slice().sort((a, b) => b[1] - a[1]).filter(([, d]) => d >= 4).slice(0, 4);
            if (first.length) good.push(`Mit dem ersten Dart getroffen: <strong>${first.slice(0, 8).join(', ')}</strong>${first.length > 8 ? ` und ${first.length - 8} weitere` : ''}`);
            const h = m.hits || 0, mi = m.misses || 0;
            if (h + mi) (h / (h + mi) >= 0.4 ? good : work).push(`Trefferquote ${pct(h / (h + mi) * 100)}, ${de(h)} von ${de(h + mi)} Darts`);
            slow.forEach(([k, d]) => work.push(`<strong>${k}</strong> hat ${d} Darts gebraucht`));
        } else if (KEY === 'bobs27') {
            const pr = Object.entries(m.perRound || {});
            const full = pr.filter(([, h]) => h >= 2).map(([k, h]) => `${dbl(k)} (${h}/3)`);
            const none = pr.filter(([, h]) => h === 0).map(([k]) => dbl(k));
            if (full.length) good.push(`Mehrfach getroffen: <strong>${full.slice(0, 6).join(', ')}</strong>`);
            const hit = pr.filter(([, h]) => h > 0).length;
            if (pr.length) good.push(`${hit} von ${pr.length} Doppeln mindestens einmal getroffen`);
            if (none.length) work.push(`Kein Treffer auf <strong>${none.slice(0, 8).join(', ')}</strong>${none.length > 8 ? ` und ${none.length - 8} weitere` : ''}`);
            if (m.busted) work.push(`Unter null gefallen${m.rounds ? ` in Runde ${m.rounds} (${dbl(String(m.rounds))})` : ''}`);
            else if (pr.length >= 20) good.push('Alle 20 Runden durchgespielt');
        } else if (KEY === 'checkout') {
            const pd = Object.entries(m.perDouble || {}).filter(([, d]) => d && d.attempts);
            const sure = pd.filter(([, d]) => d.hits / d.attempts >= 0.5).sort((a, b) => b[1].hits / b[1].attempts - a[1].hits / a[1].attempts).map(([k, d]) => `${dbl(k)} (${d.hits}/${d.attempts})`);
            const miss = pd.filter(([, d]) => d.hits === 0 && d.attempts >= 2).map(([k, d]) => `${dbl(k)} (0/${d.attempts})`);
            if (sure.length) good.push(`Sicher ausgecheckt über <strong>${sure.slice(0, 5).join(', ')}</strong>`);
            if (m.attempts) (m.hits / m.attempts >= 0.35 ? good : work).push(`${m.hits} von ${m.attempts} Checkouts geschafft`);
            if (miss.length) work.push(`Nicht gefallen: <strong>${miss.slice(0, 5).join(', ')}</strong>`);
        } else if (KEY === 'jdc') {
            const trip = {};
            [m.section1, m.section3].forEach(sec => Object.entries((sec && sec.perNumber) || {}).forEach(([k, e]) => {
                const n = parseInt(k, 10), max = Math.max(9 * n, 6 * n + 100);
                trip[k] = (trip[k] || 0) + ((e && e.score) || 0) / max / 2;
            }));
            const t = Object.entries(trip).sort((a, b) => b[1] - a[1]);
            if (t.length) { good.push(`Stärkste Zahl im Triple-Teil: <strong>${t[0][0]}</strong>`); work.push(`Schwächste Zahl im Triple-Teil: <strong>${t[t.length - 1][0]}</strong>`); }
            const pd = Object.entries((m.section2 && m.section2.perDouble) || {});
            const hit = pd.filter(([, h]) => h).map(([k]) => dbl(k)), miss = pd.filter(([, h]) => !h).map(([k]) => dbl(k));
            if (hit.length) good.push(`Doppel getroffen: <strong>${hit.slice(0, 8).join(', ')}</strong>`);
            if (miss.length) work.push(`Doppel verfehlt: <strong>${miss.slice(0, 8).join(', ')}</strong>`);
            good.push(`Shirt-Stufe <strong>${K().shirt(row.score)}</strong>`);
        } else if (KEY === 'aim') {
            const types = { single: 'Single', double: 'Double', triple: 'Triple', bull: 'Bull' };
            const pt = Object.entries(m.perType || {}).filter(([, d]) => d && d.attempts).map(([k, d]) => [types[k] || k, d.hits / d.attempts, d]);
            pt.sort((a, b) => b[1] - a[1]);
            if (pt.length) good.push(`Beste Wurfart: <strong>${pt[0][0]}</strong> mit ${pct(pt[0][1] * 100)}`);
            if (pt.length > 1) work.push(`Schwächste Wurfart: <strong>${pt[pt.length - 1][0]}</strong> mit ${pct(pt[pt.length - 1][1] * 100)}`);
            const pn = Object.entries(m.perNumber || {}).filter(([, d]) => d && d.attempts >= 2);
            const top = pn.filter(([, d]) => d.hits / d.attempts >= 0.6).map(([k]) => k), low = pn.filter(([, d]) => d.hits === 0).map(([k]) => k);
            if (top.length) good.push(`Sicher auf <strong>${top.slice(0, 6).join(', ')}</strong>`);
            if (low.length) work.push(`Kein Treffer auf <strong>${low.slice(0, 6).join(', ')}</strong>`);
        } else if (KEY === 'calc') {
            if (m.correct) good.push(`${m.correct} Aufnahmen richtig gerechnet${m.bestStreak ? `, ${m.bestStreak} am Stück` : ''}`);
            if (m.wrong) work.push(`${m.wrong} Aufnahmen falsch gerechnet`);
            if (m.avgMs) (m.avgMs <= 5000 ? good : work).push(`Im Schnitt ${de(m.avgMs / 1000, 1)} Sekunden je Aufnahme`);
        }
        return { good, work };
    }

    // Doubles or numbers that were clearly better or worse than your usual
    function versusUsual(row, history) {
        const k = K();
        const form = k.FORMS.find(f => f.key === KEY);
        const now = k.boardData(form, [row]), before = k.boardData(form, history);
        if (!now || !before) return { up: [], down: [] };
        const up = [], down = [];
        Object.entries(now.acc).forEach(([t, c]) => {
            const b = before.acc[t];
            if (!b || b.att < 3 || c.att < (now.rate ? 2 : 1)) return;
            const r1 = c.hits / c.att, r0 = b.hits / b.att;
            const better = now.lowerBetter ? r0 - r1 : r1 - r0;
            const fmt = v => now.rate ? k.pct(v * 100) : `${k.de(v, 1)} Darts`;
            const label = now.label(t);
            const txt = `<strong>${label}</strong> ${fmt(r1)} statt sonst ${fmt(r0)}`;
            const limit = now.rate ? 0.15 : 0.8;
            if (better >= limit) up.push([better, txt]);
            else if (better <= -limit) down.push([-better, txt]);
        });
        return { up: up.sort((a, b) => b[0] - a[0]).slice(0, 4).map(x => x[1]), down: down.sort((a, b) => b[0] - a[0]).slice(0, 4).map(x => x[1]) };
    }

    function verdict(row, history) {
        const k = K();
        const form = k.FORMS.find(f => f.key === KEY);
        const counts = !form.counts || form.counts(row);
        const v = form.value(row);
        const prev = k.of(form, history);
        if (!counts) return { tone: 'info', head: 'Runde gespeichert', text: 'Diese Runde zählt nicht für Bestwert und Schnitt, zum Beispiel weil nur ein Teilbereich gespielt oder abgebrochen wurde.' };
        if (!prev.vals.length) return { tone: 'good', head: 'Deine erste Runde', text: `Das ist dein Startwert: ${form.fmt(v)}. Ab jetzt siehst du hier, wie du dich entwickelst.` };
        const avg = k.avgOf(prev.vals.slice(-10));
        const better = form.higher ? v > avg : v < avg;
        const diff = Math.abs(v - avg);
        const diffTxt = form.fmt === k.pct ? `${k.de(diff, 0)} Prozentpunkte` : KEY === 'clock' ? `${k.de(diff, 0)} Darts` : k.de(diff, form.key === 'bot' ? 1 : 0);
        if (form.higher ? v > prev.best : v < prev.best) return { tone: 'best', head: 'Neuer Bestwert!', text: `${form.fmt(v)}, dein bisheriger Bestwert war ${form.fmt(prev.best)}.` };
        if (better) return { tone: 'good', head: 'Besser als dein Schnitt', text: `${form.fmt(v)}, das sind ${diffTxt} ${form.higher ? 'mehr' : 'weniger'} als dein Schnitt der letzten zehn (${form.fmt(avg)}).` };
        return { tone: 'work', head: 'Unter deinem Schnitt', text: `${form.fmt(v)}, dein Schnitt der letzten zehn liegt bei ${form.fmt(avg)}. Bestwert bleibt ${form.fmt(prev.best)}.` };
    }

    function show(row) {
        if (!mq.matches || !K()) return;
        const result = $(RESULT);
        if (!result) return;
        const history = (window.FcTrainingRows || []).slice();
        const v = verdict(row, history);
        const d = details(row);
        const vs = versusUsual(row, history);
        const form = K().FORMS.find(f => f.key === KEY);
        const bd = K().boardData(form, [row]);
        const sc = bd && K().scale(bd.acc, bd.lowerBetter);
        const board = sc ? K().board(sc.cells, bd.mode, '', '', `Diese Runde: ${bd.note}`, 'sr-board') : '';

        let box = $('sr-review');
        if (!box) {
            box = document.createElement('section');
            box.id = 'sr-review';
            box.className = 'sr';
            box.setAttribute('aria-live', 'polite');
            result.parentNode.insertBefore(box, result.nextSibling);
        }
        box.innerHTML = `
            <div class="sr-head sr-head--${v.tone}"><h3>${v.head}</h3><p>${K().esc(v.text)}</p></div>
            <div class="sr-grid${board ? '' : ' sr-grid--noboard'}">
                ${board ? `<figure class="sr-fig">${board}<figcaption>${bd.mode === 'ring' ? 'Deine Doppel in dieser Runde' : 'Deine Zahlen in dieser Runde'}</figcaption></figure>` : ''}
                <div class="sr-col sr-col--good"><h4>Das lief gut</h4>${li(d.good)}</div>
                <div class="sr-col sr-col--work"><h4>Daran arbeiten</h4>${li(d.work)}</div>
                ${vs.up.length || vs.down.length ? `<div class="sr-col sr-col--vs"><h4>Im Vergleich zu sonst</h4>${li([...vs.up.map(t => `<span class="sr-up">besser</span> ${t}`), ...vs.down.map(t => `<span class="sr-down">schwächer</span> ${t}`)])}</div>` : ''}
            </div>
            <a class="td-more" href="training-stats.html#${KEY}">Alle Statistiken zu ${K().esc(form.name)}</a>`;
        // the next round compares with this one too
        if (window.FcTrainingRows) window.FcTrainingRows.push(row);
    }

    // the review belongs to the result screen only
    function sync() {
        const box = $('sr-review'), result = $(RESULT);
        if (box && result && result.style.display === 'none') box.remove();
    }

    function init() {
        hookSave();
        const result = $(RESULT);
        if (result) new MutationObserver(sync).observe(result, { attributes: true, attributeFilter: ['style'] });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
