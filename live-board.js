// ── LIVE DARTBOARD ──
// Shows where the darts of the current visit landed, from the coordinates
// Autodarts sends with every dart (x right, y up, 1.0 = outer edge of the
// double ring, see sql/autodarts-integration.sql). Load it right after
// autodarts-input.js: it hooks into AutodartsInput.init(), so every page
// that already uses Autodarts gets the board without further changes.
// The board appears in every element with [data-liveboard] once Autodarts
// is linked (html.fc-ad-linked) and stays in place, empty, between visits.
(function () {
    'use strict';

    const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
    // ring radii relative to the outer edge of the double ring (170 mm)
    const R = { dblOut: 100, dblIn: 95.3, trpOut: 62.9, trpIn: 58.2, bullOut: 9.35, bull: 3.74 };
    let current = [];     // darts of the visit being thrown
    let previous = [];    // last visit after the darts were pulled, faded until the next dart
    let svgBase = null;

    const pt = (r, deg) => { const a = deg * Math.PI / 180; return [(r * Math.sin(a)).toFixed(2), (-r * Math.cos(a)).toFixed(2)]; };
    function ring(r0, r1, a0, a1) {
        const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
        return `M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`;
    }

    function base() {
        if (svgBase) return svgBase;
        let s = `<circle r="${R.dblOut + 14}" class="lb-surround"></circle>`;
        ORDER.forEach((n, i) => {
            const a0 = i * 18 - 9, a1 = i * 18 + 9, dark = i % 2 === 0;
            s += `<path d="${ring(R.trpOut, R.dblIn, a0, a1)}" class="${dark ? 'lb-dark' : 'lb-light'}" data-seg="S${n}"></path>`;
            s += `<path d="${ring(R.bullOut, R.trpIn, a0, a1)}" class="${dark ? 'lb-dark' : 'lb-light'}" data-seg="S${n}"></path>`;
            s += `<path d="${ring(R.dblIn, R.dblOut, a0, a1)}" class="${dark ? 'lb-red' : 'lb-green'}" data-seg="D${n}"></path>`;
            s += `<path d="${ring(R.trpIn, R.trpOut, a0, a1)}" class="${dark ? 'lb-red' : 'lb-green'}" data-seg="T${n}"></path>`;
            const [tx, ty] = pt(R.dblOut + 7.5, i * 18);
            s += `<text x="${tx}" y="${ty}" class="lb-num">${n}</text>`;
        });
        s += `<circle r="${R.bullOut}" class="lb-green" data-seg="S25"></circle><circle r="${R.bull}" class="lb-red" data-seg="D25"></circle>`;
        svgBase = s;
        return s;
    }

    function segKey(d) {
        if (!d || !d.number) return null;
        const n = d.number === 25 || d.number === 50 ? 25 : d.number;
        return (d.multiplier === 3 ? 'T' : d.multiplier === 2 ? 'D' : 'S') + n;
    }

    function marks(list, faded) {
        return list.map((d, i) => {
            if (typeof d.x !== 'number' || typeof d.y !== 'number') return '';
            // misses can land outside the board: keep them visible at the rim
            let x = d.x * R.dblOut, y = -d.y * R.dblOut;
            const len = Math.hypot(x, y), max = R.dblOut + 12;
            if (len > max) { x = x / len * max; y = y / len * max; }
            return `<g class="lb-dart${faded ? ' is-old' : ''}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)})">
                        <circle r="5.2"></circle><text>${i + 1}</text></g>`;
        }).join('');
    }

    function draw() {
        const hit = new Set(current.map(segKey).filter(Boolean));
        const last = current[current.length - 1];
        const label = current.length
            ? current.map(d => d.name === 'Miss' ? 'daneben' : d.name).join(', ')
            : 'Noch kein Dart in dieser Aufnahme';
        document.querySelectorAll('[data-liveboard]').forEach(el => {
            el.innerHTML = `
                <svg class="lb-svg" viewBox="-118 -118 236 236" role="img" aria-label="Live-Dartscheibe: ${label}">
                    ${base().replace(/data-seg="([A-Z]\d+)"/g, (m, k) => hit.has(k) ? `${m} data-hit=""` : m)}
                    ${marks(previous, true)}${marks(current, false)}
                </svg>
                <div class="lb-cap">${last ? `<strong>${last.name === 'Miss' ? 'Daneben' : last.name}</strong> Dart ${current.length} von 3` : '<span>Autodarts wartet auf den ersten Dart</span>'}</div>`;
        });
    }

    function dart(d) {
        if (current.length >= 3) current = [];
        if (current.length === 0) previous = [];
        current.push(d);
        draw();
    }
    function takeout() {
        if (current.length) previous = current;
        current = [];
        draw();
    }

    function hook() {
        const AI = window.AutodartsInput;
        if (!AI || AI.__lb) return;
        AI.__lb = true;
        const orig = AI.init;
        AI.init = async function (opts) {
            const wrapped = Object.assign({}, opts, {
                onDart: d => { try { dart(d); } catch (e) {} return opts.onDart(d); },
                onTakeout: () => { try { takeout(); } catch (e) {} if (typeof opts.onTakeout === 'function') return opts.onTakeout(); }
            });
            const res = await orig.call(this, wrapped);
            if (res) { document.documentElement.classList.add('fc-ad-linked'); draw(); }
            return res;
        };
    }
    hook();

    // pages call this after adding a [data-liveboard] element
    window.FcLiveBoard = { refresh: draw, dart, takeout, clear() { current = []; previous = []; draw(); } };
})();
