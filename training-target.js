// ── ZIELFELD-TRAINING (training-target.html) ──
// You pick one field (T20, D16, Bull, ...) and how many darts (30, 60, 99 or
// open), then throw at it. Every dart is a hit (exactly the field), close
// (same number in another ring, or the 25 around the 50) or a miss.
// Input: tap the board where the dart landed, or Autodarts sends each dart
// with its position. Afterwards: hit rate, the split, best streak, the rate
// per 10 darts and a heatmap of where the darts went (heatmap.js), plus how
// far off the middle of the field they land on average.
// Saved in training_results as game 'target': score = hit rate in %, meta
// holds the field, the darts and their positions (board units, see below).
//
// Two boards are used: the input board has wider rings so a tap hits the
// intended field (same idea as party-kit.js); positions are stored on the
// real board (x right, y up, 100 = outer edge of the double ring, like
// Autodarts × 100) and mapped between the two.
(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const pc = (a, b) => b ? Math.round(a * 100 / b) + ' %' : '–';
    const f2 = v => v.toFixed(2);
    const me = typeof currentUser !== 'undefined' ? currentUser : null;
    if (!me || !$('zt-setup-view')) return;

    // ── BOARD GEOMETRY ──
    const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
    const IN = { bull: 5, outerBull: 12, trpIn: 46, trpOut: 62, dblIn: 82, dblOut: 100, rim: 116 };
    const REAL = { bull: 3.74, outerBull: 9.35, trpIn: 58.2, trpOut: 62.9, dblIn: 95.3, dblOut: 100 };
    const STOPS = ['bull', 'outerBull', 'trpIn', 'trpOut', 'dblIn', 'dblOut'];
    const pt = (r, deg) => { const a = deg * Math.PI / 180; return [r * Math.sin(a), -r * Math.cos(a)]; };
    function ring(r0, r1, a0, a1) {
        const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
        return `M${f2(x0)} ${f2(y0)}A${r1} ${r1} 0 0 1 ${f2(x1)} ${f2(y1)}L${f2(x2)} ${f2(y2)}A${r0} ${r0} 0 0 0 ${f2(x3)} ${f2(y3)}Z`;
    }
    function toIn(r) { let p = 0, pi = 0; for (const k of STOPS) { if (r <= REAL[k]) return pi + (r - p) / (REAL[k] - p) * (IN[k] - pi); p = REAL[k]; pi = IN[k]; } return Math.min(IN.rim - 4, 100 + (r - 100) * .6); }
    function toReal(r) { let p = 0, pr = 0; for (const k of STOPS) { if (r <= IN[k]) return pr + (r - p) / (IN[k] - p) * (REAL[k] - pr); p = IN[k]; pr = REAL[k]; } return 100 + (r - 100) / .6; }
    // real (y up) -> input board (svg, y down) and back
    const realToSvg = (x, y) => { const r = Math.hypot(x, y), a = Math.atan2(x, y), rr = toIn(r); return [rr * Math.sin(a), -rr * Math.cos(a)]; };
    const svgToReal = (x, y) => { const r = Math.hypot(x, y), a = Math.atan2(x, -y), rr = toReal(r); return [rr * Math.sin(a), rr * Math.cos(a)]; };
    // middle of a field on the real board (used for a dart without a position)
    function middle(n, m) {
        if (!n) return null;
        if (n === 25) return m === 2 ? [0, 0] : [0, (REAL.bull + REAL.outerBull) / 2];
        const r = m === 3 ? (REAL.trpIn + REAL.trpOut) / 2 : m === 2 ? (REAL.dblIn + REAL.dblOut) / 2 : (REAL.trpOut + REAL.dblIn) / 2;
        const a = ORDER.indexOf(n) * 18 * Math.PI / 180;
        return [r * Math.sin(a), r * Math.cos(a)];
    }

    // ── FIELDS ──
    // key: 'T20', 'D16', 'S20', 'B' (25 and 50) or 'BE' (only the 50)
    const WORD = { T: 'Triple', D: 'Double', S: 'Single' };
    const parse = k => k === 'B' || k === 'BE' ? { k, n: 25 } : { k: k[0], n: +k.slice(1) };
    const keyOf = t => t.k === 'B' || t.k === 'BE' ? t.k : t.k + t.n;
    const big = t => t.k === 'B' ? 'Bull' : t.k === 'BE' ? 'Bull 50' : keyOf(t);
    const long = t => t.k === 'B' ? 'Bull, 25 und 50' : t.k === 'BE' ? 'Bullseye, nur die 50' : WORD[t.k] + ' ' + t.n;
    const validKey = k => /^(B|BE|[TDS](20|1[0-9]|[1-9]))$/.test(String(k || ''));
    function rules(t) {
        if (t.k === 'B') return { hit: '25 oder 50', near: 'gibt es hier nicht', miss: 'alles außerhalb vom Bull' };
        if (t.k === 'BE') return { hit: 'nur die 50', near: 'die 25 drum herum', miss: 'alles andere' };
        const other = ['S', 'D', 'T'].filter(k => k !== t.k).map(k => k + t.n);
        return { hit: keyOf(t), near: `${other.join(' oder ')}, gleiche Zahl im anderen Ring`, miss: 'alle anderen Felder' };
    }
    // d: { n: number (0 = miss, 25 = bull), m: multiplier }
    function judge(t, d) {
        if (t.k === 'B') return d.n === 25 ? 'hit' : 'miss';
        if (t.k === 'BE') return d.n === 25 ? (d.m === 2 ? 'hit' : 'near') : 'miss';
        const m = { S: 1, D: 2, T: 3 }[t.k];
        if (d.n === t.n) return d.m === m ? 'hit' : 'near';
        return 'miss';
    }
    const fieldName = d => !d.n ? 'Draußen' : d.n === 25 ? (d.m === 2 ? '50' : '25') : (d.m === 3 ? 'T' : d.m === 2 ? 'D' : 'S') + d.n;
    function pathIn(t, only) {
        if (t.k === 'B') return `<circle r="${IN.outerBull}" class="zt-tgt"></circle>`;
        if (t.k === 'BE') return `${only ? '' : `<circle r="${IN.outerBull}" class="zt-near"></circle>`}<circle r="${IN.bull}" class="zt-tgt"></circle>`;
        const i = ORDER.indexOf(t.n), a0 = i * 18 - 9, a1 = i * 18 + 9;
        const P = { T: [[IN.trpIn, IN.trpOut]], D: [[IN.dblIn, IN.dblOut]], S: [[IN.outerBull, IN.trpIn], [IN.trpOut, IN.dblIn]] };
        const all = [[IN.outerBull, IN.trpIn], [IN.trpIn, IN.trpOut], [IN.trpOut, IN.dblIn], [IN.dblIn, IN.dblOut]];
        const mine = P[t.k].map(String);
        return (only ? [] : all.filter(r => !mine.includes(String(r)))).map(r => `<path d="${ring(r[0], r[1], a0, a1)}" class="zt-near"></path>`).join('')
            + P[t.k].map(r => `<path d="${ring(r[0], r[1], a0, a1)}" class="zt-tgt"></path>`).join('');
    }
    // outline of the field on the heatmap (real board, its viewBox -114…114)
    function pathReal(t) {
        if (t.k === 'B') return `<circle r="${REAL.outerBull}" class="zt-ol"></circle>`;
        if (t.k === 'BE') return `<circle r="${REAL.bull}" class="zt-ol"></circle>`;
        const i = ORDER.indexOf(t.n), a0 = i * 18 - 9, a1 = i * 18 + 9, R = REAL;
        const P = { T: [[R.trpIn, R.trpOut]], D: [[R.dblIn, R.dblOut]], S: [[R.outerBull, R.trpIn], [R.trpOut, R.dblIn]] };
        return P[t.k].map(r => `<path d="${ring(r[0], r[1], a0, a1)}" class="zt-ol"></path>`).join('');
    }
    const centerOf = t => t.k === 'B' || t.k === 'BE' ? [0, 0] : middle(t.n, { S: 1, D: 2, T: 3 }[t.k]);

    function boardSvg(t, only, label) {
        let s = `<circle r="${IN.rim}" class="zt-rim"></circle><g class="zt-segs">`;
        ORDER.forEach((n, i) => {
            const a0 = i * 18 - 9, a1 = i * 18 + 9, dk = i % 2 === 0, c = dk ? 'zt-d' : 'zt-l', r = dk ? 'zt-r' : 'zt-g';
            s += `<path d="${ring(IN.outerBull, IN.trpIn, a0, a1)}" class="${c}" data-f="S${n}"></path>`;
            s += `<path d="${ring(IN.trpIn, IN.trpOut, a0, a1)}" class="${r}" data-f="T${n}"></path>`;
            s += `<path d="${ring(IN.trpOut, IN.dblIn, a0, a1)}" class="${c}" data-f="S${n}"></path>`;
            s += `<path d="${ring(IN.dblIn, IN.dblOut, a0, a1)}" class="${r}" data-f="D${n}"></path>`;
        });
        s += `<circle r="${IN.outerBull}" class="zt-g" data-f="B"></circle><circle r="${IN.bull}" class="zt-r" data-f="BE"></circle></g>`;
        ORDER.forEach((n, i) => { const [x, y] = pt(IN.dblOut + 8, i * 18); s += `<text x="${f2(x)}" y="${f2(y)}" class="zt-num">${n}</text>`; });
        s += `<g class="zt-hl">${pathIn(t, only)}</g><g class="zt-dots"></g><g class="zt-mks"></g><g class="zt-fx"></g>`;
        const v = IN.rim + 2;
        return `<svg viewBox="${-v} ${-v} ${2 * v} ${2 * v}" role="img" aria-label="${esc(label)}">${s}</svg>`;
    }

    // ── STATE ──
    const LS = 'fc47_target_last';
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { saved = {}; }
    let target = parse(validKey(saved.t) ? saved.t : 'T20');
    let len = [30, 60, 99, 0].includes(saved.len) ? saved.len : 60;
    let darts = [];          // { x, y, pos (false = no position), n, m, res, src }
    let view = 'setup';
    let hist = [];           // own results of this training, oldest first
    let heatMode = 'heat';
    let savedRow = null;     // the result row of the round just finished
    let finishTimer = null;
    let adLinked = false;    // Autodarts is linked for this player
    const COL = { hit: '#3DD68C', near: '#FFC531', miss: '#FF7A84' };
    const RES = { hit: 'Treffer', near: 'Knapp', miss: 'Daneben' };

    const histOf = k => hist.filter(r => r.meta && r.meta.target === k);
    const dateDe = d => new Date(d).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });

    async function loadHistory() {
        if (!me.player_id) return;
        const { data } = await supa.from('training_results')
            .select('id, score, meta, created_at').eq('player_id', String(me.player_id)).eq('game', 'target')
            .order('created_at', { ascending: true }).limit(1000);
        hist = (data || []).filter(r => r.meta && validKey(r.meta.target));
    }

    // ── SETUP ──
    function setupView() {
        const r = rules(target), h = histOf(keyOf(target)).map(x => x.score);
        const avg = h.length ? Math.round(h.reduce((a, b) => a + b, 0) / h.length) : null, best = h.length ? Math.max(...h) : null;
        const six = h.slice(-6);
        const bars = Array.from({ length: 6 }, (_, i) => {
            const v = six[i - (6 - six.length)];
            return v == null ? `<div><i class="zt-ph" style="height:30%"></i><span>–</span></div>`
                : `<div><i style="height:${Math.max(6, v / Math.max(50, ...six) * 90)}%"></i><span>${v} %</span></div>`;
        }).join('');
        const recent = hist.slice(-4).reverse();
        const lens = [[30, '30', '10 Aufnahmen'], [60, '60', '20 Aufnahmen'], [99, '99', '33 Aufnahmen'], [0, 'Offen', 'du beendest']];
        const quick = ['T20', 'T19', 'T18', 'D20', 'D16', 'D8', 'B', 'BE'];
        return `<div class="zt-grid"><div class="zt-stack">
            <section class="zt-card" aria-labelledby="zt-pick-h"><h2 id="zt-pick-h">Worauf übst du?</h2>
                <div class="zt-pickrow">
                    <div class="zt-board zt-board--pick" id="zt-pickboard">${boardSvg(target, false, 'Dartscheibe: Zielfeld antippen')}</div>
                    <div class="zt-sel">
                        <p class="zt-lbl">Dein Zielfeld</p>
                        <div class="zt-sel-big" aria-live="polite">${esc(big(target))}</div>
                        <p class="zt-sel-sub">${esc(long(target))}</p>
                        <ul class="zt-rules">
                            <li><span class="zt-tag zt-tag--hit">Treffer</span><span>${esc(r.hit)}</span></li>
                            <li><span class="zt-tag zt-tag--near">Knapp</span><span>${esc(r.near)}</span></li>
                            <li><span class="zt-tag zt-tag--miss">Daneben</span><span>${esc(r.miss)}</span></li>
                        </ul>
                        <p class="zt-lbl">Oder schnell wählen</p>
                        <div class="zt-chips" role="group" aria-label="Schnellwahl">${quick.map(k => `<button type="button" data-t="${k}" aria-pressed="${k === keyOf(target)}">${esc(big(parse(k)))}</button>`).join('')}</div>
                    </div>
                </div>
            </section>
            <section class="zt-card" aria-labelledby="zt-len-h"><div class="zt-rowhead zt-rowhead--wrap"><h2 id="zt-len-h">Wie lange?</h2><p class="zt-note">${len ? `${len} Darts, danach kommt die Auswertung` : 'So lange du willst, du beendest selbst'}</p></div>
                <div class="zt-seg" role="group" aria-labelledby="zt-len-h">${lens.map(([v, t, s]) => `<button type="button" data-len="${v}" aria-pressed="${v === len}">${t}<small>${s}</small></button>`).join('')}</div>
            </section>
            <div><button type="button" class="zt-start" data-act="start">Start</button></div>
        </div>
        <aside class="zt-stack">
            <section class="zt-card zt-card--side"><h2>Deine Werte auf ${esc(big(target))}</h2>
                <div class="zt-kpis"><div><small>Schnitt</small><b>${avg == null ? '–' : avg + ' %'}</b></div><div><small>Bestwert</small><b>${best == null ? '–' : best + ' %'}</b></div><div><small>Runden</small><b>${h.length}</b></div></div>
                <div class="zt-bars" aria-label="Trefferquote der letzten Runden">${bars}</div>
                <p class="zt-note">${h.length ? 'Trefferquote deiner letzten Runden auf diesem Feld' : `Noch nicht auf ${esc(big(target))} geübt. Nach der ersten Runde stehen hier deine Werte.`}</p>
            </section>
            <section class="zt-card zt-card--side"><h2>Zuletzt geübt</h2>
                ${recent.length ? `<ul class="zt-recent">${recent.map(x => { const m = x.meta; return `<li><button type="button" data-t="${esc(m.target)}"><b>${esc(big(parse(m.target)))}</b><span>${m.darts || 0} Darts, ${dateDe(x.created_at)}</span><em>${x.score} %</em></button></li>`; }).join('')}</ul>`
                    : '<p class="zt-note">Noch keine Runde gespielt. Deine letzten Felder stehen dann hier und lassen sich mit einem Tipp wieder wählen.</p>'}
            </section>
        </aside></div>`;
    }

    // ── PLAY ──
    // the visit shown: the darts of the current one, or the last full one until the next dart
    const visitStart = () => { const n = darts.length; return n ? n - 1 - ((n - 1) % 3) : 0; };
    function counts() { const c = { hit: 0, near: 0, miss: 0 }; darts.forEach(d => c[d.res]++); return c; }
    const full = () => len > 0 && darts.length >= len;

    function playView() {
        const c = counts(), n = darts.length, cur = darts.slice(visitStart());
        const slots = [0, 1, 2].map(i => { const d = cur[i]; return d ? `<div class="zt-slot zt-slot--${d.res}"><small>${esc(fieldName(d))}</small><b>${RES[d.res]}</b></div>` : '<div class="zt-slot" aria-hidden="true"></div>'; }).join('');
        const total = len || Math.max(30, Math.ceil((n + 1) / 30) * 30);
        const dots = Array.from({ length: total }, (_, i) => { const d = darts[i]; return `<i class="${d ? 'zt-' + d.res : i === n ? 'zt-next' : ''}"></i>`; }).join('');
        const label = big(target);
        return `<section class="zt-card zt-playcard">
            <div class="zt-board zt-board--play" id="zt-playboard">${boardSvg(target, true, 'Dartscheibe: dahin tippen, wo der Dart steckt')}</div>
            <div class="zt-mid">
                <div class="zt-dartno">${len ? `Dart ${Math.min(n + 1, len)} von ${len}` : `Dart ${n + 1}, offen`}</div>
                <div class="zt-tbig${label.length > 4 ? ' zt-tbig--long' : ''}">${esc(label)}</div>
                <div class="zt-tsub">${esc(long(target))}</div>
                <div class="zt-slots" aria-label="Aktuelle Aufnahme" aria-live="polite">${slots}</div>
            </div>
            <div class="zt-right">
                <div class="zt-counts">
                    <div class="zt-cnt zt-cnt--hit"><span>Treffer</span><b>${c.hit}</b></div>
                    <div class="zt-cnt zt-cnt--near"><span>Knapp</span><b>${c.near}</b></div>
                    <div class="zt-cnt zt-cnt--miss"><span>Daneben</span><b>${c.miss}</b></div>
                    <div class="zt-cnt zt-cnt--rate"><span>Quote</span><b>${pc(c.hit, n)}</b></div>
                </div>
                <button type="button" class="zt-btn zt-btn--full" data-act="finish">${len ? (n ? 'Vorzeitig beenden' : 'Abbrechen') : (n ? 'Beenden und auswerten' : 'Abbrechen')}</button>
                <p class="zt-hint">${adLinked ? 'Autodarts erfasst jeden Wurf. Antippen geht trotzdem, etwa für einen Dart, den die Kamera nicht gesehen hat.' : 'Tippe auf der Scheibe dahin, wo der Dart steckt.'}<span class="zt-kb"> Tastatur: Strg + Z nimmt den letzten Dart zurück.</span></p>
            </div>
        </section>
        <section class="zt-card zt-trail">
            <div class="zt-rowhead"><h2>Verlauf</h2><div class="zt-legend"><span><i class="zt-hit"></i>Treffer</span><span><i class="zt-near"></i>Knapp</span><span><i class="zt-miss"></i>Daneben</span></div></div>
            <div class="zt-dots" aria-label="${n} von ${total} Darts geworfen">${dots}</div>
        </section>`;
    }
    function drawMarks() {
        const svg = document.querySelector('#zt-playboard svg');
        if (!svg) return;
        const start = visitStart();
        const at = d => realToSvg(d.x, d.y);
        svg.querySelector('.zt-dots').innerHTML = darts.slice(0, start).map(d => { const [x, y] = at(d); return `<circle cx="${f2(x)}" cy="${f2(y)}" r="2.3" class="zt-dot" fill="${COL[d.res]}"></circle>`; }).join('');
        svg.querySelector('.zt-mks').innerHTML = darts.slice(start).map((d, i) => { const [x, y] = at(d); return `<g class="zt-mk" transform="translate(${f2(x)} ${f2(y)})"><circle r="6.5"></circle><text>${i + 1}</text></g>`; }).join('');
    }

    // a dart: real position (x, y; null when unknown) plus the field it counts as
    function addDart(x, y, n, m, src) {
        if (view !== 'play' || full()) return;
        let pos = true;
        if (typeof x !== 'number' || typeof y !== 'number') {
            const c = middle(n, m);
            pos = false;
            x = c ? c[0] : 0; y = c ? c[1] : -120;   // a miss without a position: below the board
        }
        darts.push({ x, y, pos, n, m, res: judge(target, { n, m }), src });
        render();
        if (full()) { clearTimeout(finishTimer); finishTimer = setTimeout(finish, 700); }
    }
    function undo() {
        if (view !== 'play' || !darts.length) return;
        clearTimeout(finishTimer);
        darts.pop();
        render();
    }

    // ── RESULT ──
    function stats() {
        const c = counts(), n = darts.length;
        let st = 0, streak = 0;
        darts.forEach(d => { st = d.res === 'hit' ? st + 1 : 0; streak = Math.max(streak, st); });
        const tens = [];
        for (let i = 0; i < n; i += 10) { const s = darts.slice(i, i + 10); tens.push([i + 1, i + s.length, Math.round(s.filter(d => d.res === 'hit').length * 100 / s.length)]); }
        let vh = 0, vk = 0;
        for (let i = 0; i < n; i += 3) { vk++; if (darts.slice(i, i + 3).some(d => d.res === 'hit')) vh++; }
        return { c, n, rate: n ? Math.round(c.hit * 100 / n) : 0, streak, tens, vh, vk };
    }

    function resultView() {
        const s = stats(), { c, n } = s;
        const k = keyOf(target);
        const before = histOf(k).filter(r => !savedRow || r.id !== savedRow.id);
        const last = before.length ? before[before.length - 1].score : null;
        const diff = last == null ? null : s.rate - last;
        // where the darts land compared with the middle of the field (positions only, outliers left out)
        const [cx, cy] = centerOf(target);
        const ins = darts.filter(d => d.pos && Math.hypot(d.x - cx, d.y - cy) < 40);
        const mx = ins.length ? ins.reduce((a, d) => a + d.x - cx, 0) / ins.length : 0;
        const my = ins.length ? ins.reduce((a, d) => a + d.y - cy, 0) / ins.length : 0;
        const mm = v => Math.round(Math.abs(v) * 1.7);   // one board unit = 1.7 mm (170 mm to the outer double)
        const parts = [];
        if (mm(mx) >= 2) parts.push(`${mm(mx)} mm ${mx < 0 ? 'links' : 'rechts'}`);
        if (mm(my) >= 2) parts.push(`${mm(my)} mm ${my < 0 ? 'unterhalb' : 'oberhalb'}`);
        const offTxt = ins.length < 5 ? 'Für eine Aussage zur Abweichung braucht es mindestens fünf Darts nahe am Ziel.'
            : parts.length ? `Im Schnitt landen deine Darts <strong>${parts.join(' und ')} vom Ziel</strong>.`
            : 'Im Schnitt liegst du <strong>genau auf dem Ziel</strong>, nur die Streuung entscheidet.';
        const ang = Math.atan2(mx, my), al = ins.length < 5 ? 0 : Math.min(14, Math.hypot(mx, my) * 1.4);
        const arrow = `<svg width="44" height="44" viewBox="-22 -22 44 44" aria-hidden="true"><circle r="19" fill="none" stroke="currentColor" stroke-opacity=".35" stroke-width="1.5"/><circle r="3" fill="currentColor"/>${al > 1 ? `<line x1="0" y1="0" x2="${f2(al * Math.sin(ang))}" y2="${f2(-al * Math.cos(ang))}" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="${f2(al * Math.sin(ang))}" cy="${f2(-al * Math.cos(ang))}" r="3.6" fill="currentColor"/>` : ''}</svg>`;
        const others = {};
        darts.filter(d => d.res !== 'hit').forEach(d => { const nm = fieldName(d); others[nm] = (others[nm] || 0) + 1; });
        const tops = Object.entries(others).sort((a, b) => b[1] - a[1]).slice(0, 5);
        const withPos = darts.filter(d => d.pos).length;
        const row = (cls, v) => `<div class="zt-split-row zt-split-row--${cls}"><span>${RES[cls]}</span><div class="zt-track"><i style="width:${n ? v * 100 / n : 0}%"></i></div><b>${v}</b><em>${pc(v, n)}</em></div>`;
        const maxT = Math.max(50, ...s.tens.map(t => t[2]));
        return `<div class="zt-rhead"><h2>Auswertung</h2><span>${esc(big(target))}, ${n} ${n === 1 ? 'Dart' : 'Darts'}, heute</span></div>
        <div class="zt-rgrid"><div class="zt-lcol zt-stack">
            <section class="zt-card"><h2>Trefferquote auf ${esc(big(target))}</h2>
                <div class="zt-rate"><b>${s.rate} %</b><span>${c.hit} von ${n} Darts</span></div>
                ${diff == null ? '<span class="zt-delta zt-delta--first">Erste Runde auf diesem Feld</span>'
                    : `<span class="zt-delta${diff < 0 ? ' zt-delta--down' : ''}">${diff >= 0 ? '+' : '−'}${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'Punkt' : 'Punkte'} gegenüber dem letzten Mal (${last} %)</span>`}
                <div class="zt-split">${row('hit', c.hit)}${row('near', c.near)}${row('miss', c.miss)}</div>
                <div class="zt-facts">
                    <div><small>Beste Serie</small><b>${s.streak}</b><span>Treffer in Folge</span></div>
                    <div><small>${target.k === 'B' ? 'Im Bull' : 'Treffer oder knapp'}</small><b>${pc(c.hit + c.near, n)}</b><span>${target.k === 'B' ? '25 oder 50' : target.k === 'BE' ? 'im Bull gelandet' : 'richtige Zahl getroffen'}</span></div>
                    <div><small>Aufnahmen mit Treffer</small><b>${pc(s.vh, s.vk)}</b><span>mindestens einer von drei</span></div>
                </div>
                <h2 class="zt-h2gap">Quote je 10 Darts</h2>
                <div class="zt-tens">${s.tens.map(([a, b, q]) => `<div><b>${q} %</b><i style="height:${Math.max(3, q / maxT * 82)}%"></i><span>${a === b ? a : a + '–' + b}</span></div>`).join('')}</div>
            </section>
            <div class="zt-rbtns"><button type="button" class="zt-start" data-act="again">${esc(big(target))} nochmal</button><button type="button" class="zt-btn" data-act="other">Anderes Feld</button></div>
        </div>
        <section class="zt-card">
            <div class="zt-rowhead zt-rowhead--wrap"><h2>Wohin die Darts gingen</h2>
                <div class="zt-viewseg" role="group" aria-label="Darstellung"><button type="button" data-hm="heat" aria-pressed="${heatMode === 'heat'}">Wärmewolke</button><button type="button" data-hm="dots" aria-pressed="${heatMode === 'dots'}">Einzelne Darts</button></div></div>
            <div class="zt-heat"><div id="zt-heat"></div><svg class="zt-ovl" viewBox="-114 -114 228 228" aria-hidden="true">${pathReal(target)}${heatMode === 'dots' ? darts.filter(d => d.pos).map(d => `<circle cx="${f2(d.x)}" cy="${f2(-d.y)}" r="2.1" class="zt-dt" fill="${COL[d.res]}"></circle>`).join('') : ''}</svg></div>
            ${heatMode === 'heat' ? `<div class="fh-legend"><span>wenige</span><i></i><span>viele Darts</span></div>`
                : `<div class="zt-legend zt-legend--c"><span><i class="zt-hit"></i>Treffer</span><span><i class="zt-near"></i>Knapp</span><span><i class="zt-miss"></i>Daneben</span></div>`}
            <p class="fh-foot">${withPos} ${withPos === 1 ? 'Dart' : 'Darts'} mit Position${n - withPos ? `, ${n - withPos} ohne (nur das Feld bekannt)` : ''}</p>
            <div class="zt-offset">${arrow}<p>${offTxt}</p></div>
            ${tops.length ? `<p class="zt-lbl zt-lbl--gap">Wenn nicht ${esc(big(target))}, dann meistens</p><div class="zt-tops">${tops.map(([nm, v]) => `<span><b>${esc(nm)}</b> ${v}×</span>`).join('')}</div>` : ''}
        </section></div>`;
    }

    async function save() {
        const s = stats();
        if (!s.n || !me.player_id) return;
        const r1 = v => Math.round(v * 10) / 10;
        const row = {
            player_id: me.player_id,
            game: 'target',
            score: s.rate,
            meta: {
                target: keyOf(target), len, darts: s.n, hits: s.c.hit, near: s.c.near, miss: s.c.miss, streak: s.streak,
                seq: darts.map(d => d.res[0]).join(''),                    // h / n / m per dart
                fields: darts.map(fieldName),
                pts: darts.map(d => d.pos ? [r1(d.x), r1(d.y)] : null),   // board units × 100, y up
                autodarts: darts.some(d => d.src === 'ad')
            }
        };
        const local = { id: 'local-' + Date.now(), score: row.score, meta: row.meta, created_at: new Date().toISOString() };
        savedRow = local;
        hist.push(local);
        try {
            const db = window.fcDb || supa;
            const { error } = await db.from('training_results').insert([row]);
            if (error) throw error;
        } catch (e) {
            if (typeof window.showToast === 'function') window.showToast('Die Runde konnte nicht gespeichert werden.', 'error');
        }
    }

    // ── VIEWS ──
    function show(v) {
        view = v;
        $('zt-setup-view').style.display = v === 'setup' ? 'block' : 'none';
        $('play-view').style.display = v === 'play' ? 'block' : 'none';
        $('result-view').style.display = v === 'result' ? 'block' : 'none';
        render();
        window.scrollTo({ top: 0 });
    }
    function render() {
        if (view === 'setup') $('zt-setup-view').innerHTML = setupView();
        if (view === 'play') { $('play-view').innerHTML = playView(); drawMarks(); }
        if (view === 'result') {
            $('result-view').innerHTML = resultView();
            const el = $('zt-heat');
            const pts = darts.filter(d => d.pos).map(d => ({ x: d.x, y: d.y }));
            if (heatMode === 'heat') FcHeat.mount(el, pts, { label: `Heatmap aus ${pts.length} Darts` });
            else { el.classList.add('fh-board'); el.innerHTML = `<svg viewBox="-114 -114 228 228" aria-hidden="true">${FcHeat.boardSvg()}</svg>`; }
        }
        undoBtn();
        if (window.BoardCast) BoardCast.poke();
    }
    function start() {
        try { localStorage.setItem(LS, JSON.stringify({ t: keyOf(target), len })); } catch (e) { /* full */ }
        darts = []; savedRow = null; heatMode = 'heat';
        show('play');
    }
    function finish() {
        clearTimeout(finishTimer);
        if (view !== 'play') return;
        if (!darts.length) { show('setup'); return; }
        show('result');
        save();
    }

    // undo in the title bar while throwing
    let undoEl = null;
    function undoBtn() {
        const box = document.querySelector('.fc-page-head-actions');
        if (!undoEl && box) {
            undoEl = document.createElement('button');
            undoEl.type = 'button';
            undoEl.className = 'btn zt-undo';
            undoEl.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg><span>Rückgängig</span>';
            undoEl.addEventListener('click', undo);
            box.appendChild(undoEl);
        }
        if (!undoEl) return;
        undoEl.hidden = view !== 'play';
        undoEl.disabled = !darts.length;
    }

    // ── INPUT ──
    document.addEventListener('click', e => {
        const b = e.target.closest('.zt button');
        if (!b) return;
        if (b.dataset.t && validKey(b.dataset.t)) { target = parse(b.dataset.t); render(); return; }
        if (b.dataset.len != null) { len = +b.dataset.len; render(); return; }
        if (b.dataset.hm) { heatMode = b.dataset.hm; render(); return; }
        const act = b.dataset.act;
        if (act === 'start' || act === 'again') start();
        else if (act === 'finish') finish();
        else if (act === 'other') show('setup');
    });
    document.addEventListener('pointerdown', e => {
        if (e.button > 0) return;
        const pick = e.target.closest('#zt-pickboard [data-f]');
        if (pick) { target = parse(pick.dataset.f); render(); return; }
        const svg = e.target.closest('#zt-playboard svg');
        if (!svg || view !== 'play' || full()) return;
        const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
        const q = p.matrixTransform(svg.getScreenCTM().inverse());
        const [x, y] = svgToReal(q.x, q.y);
        if (Math.hypot(x, y) > 150) return;
        const d = FcHeat.seg(x, y);
        addDart(x, y, d.n, d.m, 'tap');
        const s2 = document.querySelector('#zt-playboard svg');
        if (s2) s2.querySelector('.zt-fx').innerHTML = `<circle cx="${f2(q.x)}" cy="${f2(q.y)}" r="4" class="zt-flash"></circle>`;
    });
    document.addEventListener('keydown', e => {
        if (view === 'play' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    });

    // Autodarts: position x/y with 1 = outer double, y up; the field from the database
    if (me.player_id && window.AutodartsInput) {
        AutodartsInput.init({
            supa,
            playerId: me.player_id,
            onDart(dart) {
                if (view !== 'play') return;
                const x = typeof dart.x === 'number' ? dart.x * 100 : null, y = typeof dart.y === 'number' ? dart.y * 100 : null;
                addDart(x, y, dart.number || 0, dart.multiplier || 0, 'ad');
            }
        }).then(link => { if (link) { adLinked = true; if (view === 'play') render(); } }, () => {});
    }

    // board display (anzeige.html)
    if (window.BoardCast) {
        BoardCast.source(() => {
            if (view !== 'play') return null;
            const c = counts(), n = darts.length;
            return {
                title: 'ZIELFELD-TRAINING',
                target: { label: len ? `DART ${Math.min(n + 1, len)} / ${len}` : `DART ${n + 1}`, value: big(target).toUpperCase(), sub: long(target) },
                stats: [{ label: 'TREFFER', value: c.hit }, { label: 'KNAPP', value: c.near }, { label: 'QUOTE', value: pc(c.hit, n) }]
            };
        });
    }

    FcHeat.css();
    show('setup');
    loadHistory().then(() => { if (view === 'setup') render(); }, () => {});
})();
