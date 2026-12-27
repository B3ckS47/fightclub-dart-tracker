// ── TRAINING KIT ──
// Shared by the desktop training hub (training-desktop.js) and the desktop
// statistics page (stats-desktop.js): the list of training forms, how each
// result reads, the dartboard drawing and the per-double / per-number data
// behind it.
(function () {
    'use strict';

    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const de = (v, d = 0) => Number(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
    const pct = v => `${de(v)} %`;
    const avgOf = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
    const BOARD = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

    // Full 1–Bull runs that were finished: only those are comparable
    const clockFull = r => {
        const m = r.meta || {};
        if (m.finished === false) return false;
        return (m.from === undefined || m.from === 1) && (m.to === undefined || m.to === 'bull');
    };

    function shirt(score) {
        if (score < 150) return 'Weiß';
        if (score < 300) return 'Lila';
        if (score < 450) return 'Gelb';
        if (score < 600) return 'Grün';
        if (score < 700) return 'Blau';
        if (score < 850) return 'Rot';
        return 'Schwarz';
    }

    const MODE = { solo: 'Allein', vs: 'Duell', single: 'Allein' };
    // field of the Zielfeld-Training: 'T20', 'D16', 'S5', 'B' (25 and 50), 'BE' (only the 50)
    const fieldLabel = k => k === 'B' ? 'Bull' : k === 'BE' ? 'Bull 50' : String(k || '?');

    // One entry per training form: how its result reads, which results count
    // for the best value, what "better" means and how a history row reads
    const FORMS = [
        { key: 'bot', name: 'Gegen den Bot', desc: '501 oder 301 gegen die App mit wählbarem Average', href: 'game.html?opponent=bot',
          value: r => (r.meta && r.meta.avg) || r.score / 100, counts: r => ((r.meta && r.meta.avg) || r.score) > 0,
          fmt: v => 'Ø ' + de(v, 1), higher: true, trendLabel: 'Average je Spiel', unit: 'Spiele',
          row: r => { const m = r.meta || {}; return { detail: `${m.legsWon || 0}–${m.legsLost || 0} Legs${m.botTargetAvg ? `, Bot Ø ${m.botTargetAvg}` : ''}`, result: 'Ø ' + de(m.avg || 0, 1), tag: m.win === true ? ['Sieg', 'good'] : m.win === false ? ['Niederlage', 'bad'] : null }; } },
        { key: 'clock', name: 'Around the Clock', desc: 'Alle Zahlen von 1 bis Bull der Reihe nach treffen', href: 'training-clock.html',
          value: r => r.score, counts: clockFull, fmt: v => `${de(v)} Darts`, higher: false, trendLabel: 'Darts bis Bull, nur komplette Runden', unit: 'Runden',
          row: r => { const m = r.meta || {}; const range = `${m.from || 1}–${m.to === undefined || m.to === 'bull' ? 'Bull' : m.to}`; return { detail: `${range}, ${MODE[m.mode] || 'Allein'}${m.finished === false ? ', abgebrochen' : ''}`, result: `${r.score} Darts`, tag: m.mode === 'vs' ? (m.win ? ['Sieg', 'good'] : ['Niederlage', 'bad']) : null }; } },
        { key: 'bobs27', name: "Bob's 27", desc: 'Jede Runde drei Darts auf ein Doppel, Start mit 27 Punkten', href: 'training-bobs27.html',
          value: r => r.score, fmt: v => de(v), higher: true, trendLabel: 'Endstand je Runde', unit: 'Runden',
          row: r => { const m = r.meta || {}; return { detail: m.busted ? (m.rounds ? `Unter null in Runde ${m.rounds}` : 'Unter null gefallen') : 'Durchgespielt', result: de(r.score), tag: m.mode === 'vs' && m.win != null ? (m.win ? ['Sieg', 'good'] : ['Niederlage', 'bad']) : null }; } },
        { key: 'checkout', name: 'Checkout-Training', desc: 'Checkouts von 2 bis 170, zufällig oder aufsteigend', href: 'training-checkout.html',
          value: r => r.score, fmt: pct, higher: true, trendLabel: 'Trefferquote je Einheit', unit: 'Einheiten',
          row: r => { const m = r.meta || {}; return { detail: `${m.hits || 0} von ${m.attempts || 0} Checkouts${m.from ? `, ${m.from}–${m.to}` : ''}`, result: pct(r.score) }; } },
        { key: 'jdc', name: 'JDC Challenge', desc: 'Triples und Doppel im Format der Junior Darts Corporation', href: 'training-jdc.html',
          value: r => r.score, fmt: v => de(v), higher: true, trendLabel: 'Gesamtpunkte je Runde', unit: 'Runden',
          row: r => { const m = r.meta || {}; return { detail: `Shirt ${shirt(r.score)}${m.mode === 'vs' ? ', Duell' : ''}`, result: de(r.score), tag: m.mode === 'vs' && m.win != null ? (m.win ? ['Sieg', 'good'] : ['Niederlage', 'bad']) : null }; } },
        { key: 'aim', name: 'Aim-Training', desc: 'Drei Zufallsziele pro Runde, die Trefferquote zählt', href: 'training-aim.html',
          value: r => r.score, fmt: pct, higher: true, trendLabel: 'Trefferquote je Einheit', unit: 'Einheiten',
          row: r => { const m = r.meta || {}; return { detail: `${m.hits || 0} von ${m.attempts || 0} Würfen${m.clever ? ', Clever' : ''}`, result: pct(r.score), tag: m.mode === 'vs' && m.win != null ? (m.win ? ['Sieg', 'good'] : ['Niederlage', 'bad']) : null }; } },
        { key: 'target', name: 'Zielfeld-Training', desc: 'Ein Feld deiner Wahl, danach Quote und Heatmap', href: 'training-target.html',
          value: r => r.score, fmt: pct, higher: true, trendLabel: 'Trefferquote je Runde, alle Felder', unit: 'Runden',
          row: r => { const m = r.meta || {}; return { detail: `${fieldLabel(m.target)}, ${m.hits || 0} von ${m.darts || 0} Darts`, result: pct(r.score) }; } },
        { key: 'calc', name: 'Rechnen', desc: 'Die App wirft, du rechnest den Rest im Kopf', href: 'training-calc.html',
          value: r => r.score, counts: r => !!(r.meta && r.meta.completed), fmt: pct, higher: true, trendLabel: 'Richtige Antworten je Leg', unit: 'Legs',
          row: r => { const m = r.meta || {}; return { detail: `${m.correct || 0} richtig, ${m.wrong || 0} falsch${m.avgMs ? `, Ø ${de(m.avgMs / 1000, 1)} s` : ''}${m.completed ? '' : ', abgebrochen'}`, result: pct(r.score) }; } }
    ];

    function since(d) {
        const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
        if (days <= 0) return 'heute';
        if (days === 1) return 'gestern';
        if (days < 7) return `vor ${days} Tagen`;
        if (days < 14) return 'vor 1 Woche';
        if (days < 60) return `vor ${Math.floor(days / 7)} Wochen`;
        return `vor ${Math.floor(days / 30)} Monaten`;
    }

    // Results of one form, oldest first, plus the ones that count and the best
    function of(form, rows) {
        const all = rows.filter(r => r.game === form.key).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        const counted = form.counts ? all.filter(form.counts) : all;
        const vals = counted.map(form.value);
        const best = vals.length ? (form.higher ? Math.max(...vals) : Math.min(...vals)) : null;
        return { all, counted, vals, best, last: all.length ? all[all.length - 1].created_at : null };
    }

    async function load(supa, playerId) {
        const all = [];
        for (let from = 0; ; from += 1000) {
            const { data, error } = await supa.from('training_results')
                .select('id, game, score, meta, created_at').eq('player_id', playerId)
                .order('created_at', { ascending: true }).range(from, from + 999);
            if (error) break;
            all.push(...(data || []));
            if (!data || data.length < 1000) break;
        }
        return all;
    }

    // ── PER-TARGET DATA ──
    // acc: { '16': { hits, att } }, rates as hits / att
    const add = (acc, k, hits, att) => { if (!acc[k]) acc[k] = { hits: 0, att: 0 }; acc[k].hits += hits; acc[k].att += att; };
    const bullKey = k => /^(bull|25)$/i.test(String(k)) ? 'Bull' : String(k);

    function doubles(rows, sources) {
        const acc = {};
        rows.forEach(r => {
            const m = r.meta || {};
            if (r.game === 'bobs27' && sources.includes('bobs27')) Object.entries(m.perRound || {}).forEach(([k, hits]) => add(acc, k, hits, 3));
            if (r.game === 'checkout' && sources.includes('checkout')) Object.entries(m.perDouble || {}).forEach(([k, d]) => { if (d && d.attempts) add(acc, bullKey(k), d.hits, d.attempts); });
            if (r.game === 'jdc' && sources.includes('jdc')) {
                const p = m.section2 && m.section2.perDouble;
                Object.entries(p || {}).forEach(([k, hit]) => add(acc, bullKey(k), hit ? 1 : 0, 1));
            }
        });
        return acc;
    }

    // What each form shows on the board: { acc, mode, lowerBetter, title, note, fmt, label }
    function boardData(form, rows) {
        const dbl = k => k === 'Bull' ? 'Bull' : 'D' + k;
        if (['bobs27', 'checkout', 'jdc'].includes(form.key)) {
            const notes = { bobs27: 'Trefferquote je Doppel, aus allen Runden', checkout: 'Trefferquote je Doppel, mit dem du auscheckst', jdc: 'Trefferquote je Doppel aus dem Doppel-Teil' };
            return { acc: doubles(rows, [form.key]), mode: 'ring', title: 'Deine Doppel', note: notes[form.key], label: dbl, rate: true };
        }
        if (form.key === 'aim') {
            const acc = {};
            rows.forEach(r => Object.entries((r.meta && r.meta.perNumber) || {}).forEach(([k, d]) => { if (d && d.attempts) add(acc, bullKey(k), d.hits, d.attempts); }));
            return { acc, mode: 'wedge', title: 'Deine Ziele', note: 'Trefferquote je Zahl', label: k => k, rate: true };
        }
        if (form.key === 'clock') {
            const acc = {};
            rows.forEach(r => Object.entries((r.meta && r.meta.perNumber) || {}).forEach(([k, darts]) => add(acc, bullKey(k), darts, 1)));
            return { acc, mode: 'wedge', title: 'Deine Zahlen', note: 'Ø Darts je Zahl, je kräftiger, desto schneller getroffen', label: k => k, rate: false, lowerBetter: true };
        }
        return null;
    }

    // Values per target, scaled 0..1 (1 = best) for the colours
    function scale(acc, lowerBetter) {
        const raw = {}, n = {};
        Object.entries(acc).forEach(([k, c]) => { if (c.att > 0) { raw[k] = c.hits / c.att; n[k] = c.att; } });
        const keys = Object.keys(raw);
        if (!keys.length) return null;
        const vals = keys.map(k => raw[k]);
        const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
        const cells = {};
        keys.forEach(k => { cells[k] = lowerBetter ? 1 - (raw[k] - min) / span : (raw[k] - min) / span; });
        const sorted = keys.slice().sort((a, b) => lowerBetter ? raw[a] - raw[b] : raw[b] - raw[a]);
        return { raw, n, cells, sorted, best: sorted[0], worst: sorted[sorted.length - 1], overall: avgOf(vals) };
    }

    // Dartboard: 'ring' colours the double ring, 'wedge' the whole number.
    // cells: { '20': 0..1, ..., 'Bull': 0..1 } (1 = best)
    function board(cells, mode, centerValue, centerLabel, aria, cls) {
        const pt = (r, a) => [(r * Math.sin(a)).toFixed(1), (-r * Math.cos(a)).toFixed(1)];
        const rad = d => d * Math.PI / 180;
        const r0 = mode === 'ring' ? 80 : 34, r1 = 100;
        const segs = BOARD.map((n, i) => {
            const a0 = rad(i * 18 - 9), a1 = rad(i * 18 + 9);
            const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
            const [tx, ty] = pt(113, rad(i * 18));
            const v = cells[String(n)];
            const fill = v == null ? 'class="td-seg td-seg--none"' : `class="td-seg" fill-opacity="${(0.12 + v * 0.88).toFixed(2)}"`;
            return `<path d="M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z" ${fill}></path>
                    <text x="${tx}" y="${ty}" class="td-seg-n">${n}</text>`;
        }).join('');
        const bull = cells.Bull;
        const bullEl = bull != null ? `<circle r="${mode === 'ring' ? 12 : 14}" class="td-seg" fill-opacity="${(0.12 + bull * 0.88).toFixed(2)}"></circle>` : '';
        const center = mode === 'ring' && centerValue
            ? `<text y="-4" class="td-board-v">${esc(centerValue)}</text><text y="16" class="td-board-l">${esc(centerLabel)}</text>`
            : bullEl;
        return `<svg class="td-board ${cls || ''}" viewBox="-125 -125 250 250" role="img" aria-label="${esc(aria)}">
                    <circle r="100" class="td-board-edge"></circle>${segs}${center}</svg>`;
    }

    window.FcTraining = { FORMS, of, load, since, board, scale, boardData, doubles, shirt, esc, de, pct, avgOf, clockFull };
})();
