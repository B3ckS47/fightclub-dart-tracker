// ── HEATMAP OF AUTODARTS THROWS ──
// Draws where the darts landed as a soft heat cloud over a dimmed dartboard.
// The positions come from Autodarts (x right, y up, 1 = outer edge of the
// double ring) and are kept per visit in the game details (game_details,
// sql/spieldetails.sql; written by saveGameDetails() in game-logic.js).
// Used by the result popup of a game (game.html), the game details page
// (game-detail.html) and the statistics (statistik-desktop.js).
//   FcHeat.mount(el, points, { size })  board + heat into el
//   FcHeat.points(data, side, leg)      darts of one side from game details
//   FcHeat.facts(points), FcHeat.legend(n, missing)
//   FcHeat.matchModal(winnerIdx)        heat panel in the result popup
(function () {
    'use strict';

    const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
    // ring radii relative to the outer edge of the double ring (170 mm) × 100
    const R = { dblOut: 100, dblIn: 95.3, trpOut: 62.9, trpIn: 58.2, bullOut: 9.35, bull: 3.74 };
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const pt = (r, deg) => { const a = deg * Math.PI / 180; return [(r * Math.sin(a)).toFixed(2), (-r * Math.cos(a)).toFixed(2)]; };
    function ring(r0, r1, a0, a1) {
        const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
        return `M${x0} ${y0}A${r1} ${r1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 0 0 ${x3} ${y3}Z`;
    }
    let boardCache = null;
    function boardSvg() {
        if (boardCache) return boardCache;
        const C = { dark: '#1F2530', light: '#E8DFCB', red: '#C8323A', green: '#1E8A50' };
        let s = `<circle r="${R.dblOut + 14}" fill="#10151F"></circle><g class="fh-segs" stroke="#8C93A0" stroke-width=".35">`;
        ORDER.forEach((n, i) => {
            const a0 = i * 18 - 9, a1 = i * 18 + 9, dark = i % 2 === 0;
            s += `<path d="${ring(R.trpOut, R.dblIn, a0, a1)}" fill="${dark ? C.dark : C.light}"></path>`;
            s += `<path d="${ring(R.bullOut, R.trpIn, a0, a1)}" fill="${dark ? C.dark : C.light}"></path>`;
            s += `<path d="${ring(R.dblIn, R.dblOut, a0, a1)}" fill="${dark ? C.red : C.green}"></path>`;
            s += `<path d="${ring(R.trpIn, R.trpOut, a0, a1)}" fill="${dark ? C.red : C.green}"></path>`;
        });
        s += `<circle r="${R.bullOut}" fill="${C.green}"></circle><circle r="${R.bull}" fill="${C.red}"></circle></g>`;
        ORDER.forEach((n, i) => { const [tx, ty] = pt(R.dblOut + 7.5, i * 18); s += `<text x="${tx}" y="${ty}">${n}</text>`; });
        boardCache = s;
        return s;
    }

    // field of a dart (x right, y up, board units × 100)
    function seg(x, y) {
        const r = Math.hypot(x, y);
        if (r > R.dblOut) return { name: 'Miss', n: 0, m: 0 };
        if (r <= R.bull) return { name: 'DB', n: 25, m: 2 };
        if (r <= R.bullOut) return { name: 'S25', n: 25, m: 1 };
        let deg = Math.atan2(x, y) * 180 / Math.PI; if (deg < 0) deg += 360;
        const n = ORDER[Math.floor(((deg + 9) % 360) / 18)];
        const m = r >= R.dblIn ? 2 : (r >= R.trpIn && r <= R.trpOut) ? 3 : 1;
        return { name: (m === 3 ? 'T' : m === 2 ? 'D' : 'S') + n, n, m };
    }

    // ── heat: density on a grid with a gaussian kernel, then a colour ramp
    //    whose opacity rises with the density
    const STOPS = [[0, 30, 70, 255, 0], [.12, 40, 95, 255, .42], [.32, 0, 200, 215, .66], [.58, 255, 214, 64, .86], [.82, 255, 92, 40, .93], [1, 255, 246, 232, .98]];
    function ramp(t) {
        for (let i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) {
            const a = STOPS[i - 1], b = STOPS[i], f = (t - a[0]) / (b[0] - a[0]);
            return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f, a[4] + (b[4] - a[4]) * f];
        }
        return STOPS[STOPS.length - 1].slice(1);
    }
    function drawHeat(canvas, pts, kernel) {
        const G = 2, W = 228 * G;                     // grid: 2 cells per board unit, -114…114
        const dens = new Float32Array(W * W);
        const s = (kernel || 4.2) * G, rad = Math.ceil(s * 3);
        const k = [];
        for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) k.push(dx, dy, Math.exp(-(dx * dx + dy * dy) / (2 * s * s)));
        pts.forEach(p => {
            const cx = Math.round((p.x + 114) * G), cy = Math.round((114 - p.y) * G);
            if (cx < -rad || cy < -rad || cx > W + rad || cy > W + rad) return;
            for (let i = 0; i < k.length; i += 3) {
                const x = cx + k[i], y = cy + k[i + 1];
                if (x >= 0 && y >= 0 && x < W && y < W) dens[y * W + x] += k[i + 2];
            }
        });
        let vals = [];
        for (let i = 0; i < dens.length; i++) if (dens[i] > 0) vals.push(dens[i]);
        vals.sort((a, b) => a - b);
        const max = vals.length ? vals[Math.floor(vals.length * .995)] || vals[vals.length - 1] : 1;
        vals = null;
        const off = document.createElement('canvas'); off.width = off.height = W;
        const g = off.getContext('2d'), img = g.createImageData(W, W);
        for (let i = 0; i < dens.length; i++) {
            if (!dens[i]) continue;
            const t = Math.min(1, Math.pow(dens[i] / max, .62));
            if (t < .015) continue;
            const c = ramp(t);
            img.data[i * 4] = c[0]; img.data[i * 4 + 1] = c[1]; img.data[i * 4 + 2] = c[2]; img.data[i * 4 + 3] = c[3] * 255;
        }
        g.putImageData(img, 0, 0);
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(off, 0, 0, canvas.width, canvas.height);
    }

    function mount(el, pts, opts) {
        const o = opts || {};
        el.classList.add('fh-board');
        if (o.size) { el.style.width = o.size + 'px'; el.style.height = o.size + 'px'; }
        el.innerHTML = `<svg viewBox="-114 -114 228 228" aria-hidden="true">${boardSvg()}</svg><canvas aria-hidden="true"></canvas>`;
        el.setAttribute('role', 'img');
        el.setAttribute('aria-label', o.label || `Heatmap aus ${pts.length} Darts`);
        const cv = el.querySelector('canvas');
        const px = Math.round((el.clientWidth || o.size || 400) * Math.min(2, window.devicePixelRatio || 1));
        cv.width = cv.height = Math.max(200, px);
        drawHeat(cv, pts, o.kernel);
    }

    // darts with a position of one side (and one leg) from game details
    function points(data, side, leg) {
        const out = [];
        ((data && data.visits) || []).forEach(v => {
            if (v[1] !== side || (leg && v[0] !== leg) || !Array.isArray(v[4])) return;
            v[4].forEach(d => {
                if (typeof d[0] !== 'number' || typeof d[1] !== 'number') return;
                const x = d[0] * 100, y = d[1] * 100;
                out.push({ x, y, ...seg(x, y) });
            });
        });
        return out;
    }
    // darts the board saw without a position (bounce-outs and the like)
    function missing(data, side, leg) {
        let n = 0;
        ((data && data.visits) || []).forEach(v => {
            if (v[1] !== side || (leg && v[0] !== leg) || !Array.isArray(v[4])) return;
            v[4].forEach(d => { if (typeof d[0] !== 'number' || typeof d[1] !== 'number') n++; });
        });
        return n;
    }

    const pct = (a, b) => b ? Math.round(a * 100 / b) + ' %' : '–';
    function facts(pts) {
        const t20 = pts.filter(d => d.name === 'T20').length, at20 = pts.filter(d => d.n === 20).length;
        const n1 = pts.filter(d => d.n === 1).length, n5 = pts.filter(d => d.n === 5).length;
        return `<div class="fh-facts">
            <div class="fh-fact"><small>Treffer Triple 20</small><b>${t20}</b><span>${pct(t20, pts.length)} aller Darts</span></div>
            <div class="fh-fact"><small>Im Segment der 20</small><b>${pct(at20, pts.length)}</b><span>${at20} von ${pts.length} Darts</span></div>
            <div class="fh-fact"><small>Daneben oben</small><b>${n1} / ${n5}</b><span>in die 1 / in die 5</span></div>
        </div>`;
    }
    function legend(n, miss) {
        return `<div class="fh-legend"><span>wenige</span><i></i><span>viele Treffer</span></div>
            <p class="fh-foot">${n} ${n === 1 ? 'Dart' : 'Darts'} mit Position von Autodarts${miss ? `, ${miss} ohne Position` : ''}</p>`;
    }
    function top(pts, k) {
        const m = {};
        pts.forEach(d => { if (d.n) m[d.name] = (m[d.name] || 0) + 1; });
        return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, k);
    }

    function avatar(name, size) {
        const list = typeof players !== 'undefined' ? players : [];
        const p = list.find(x => x.name === name);
        const s = size || 24;
        const isBot = /^🤖/.test(String(name || ''));
        const inner = isBot && typeof BOT_IMG !== 'undefined' ? `<img src="${BOT_IMG}" alt="">`
            : p && p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">`
            : esc(String(name || '?').replace(/^🤖\s*/, '').slice(0, 2).toUpperCase());
        return `<span class="fh-av" style="width:${s}px;height:${s}px;font-size:${Math.max(9, Math.round(s * .38))}px">${inner}</span>`;
    }

    // ── styles, once ──
    function css() {
        if (document.getElementById('fh-css')) return;
        const st = document.createElement('style');
        st.id = 'fh-css';
        st.textContent = `
.fh-board { position: relative; flex: none; aspect-ratio: 1; max-width: 100%; }
.fh-board > svg, .fh-board > canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.fh-board > canvas { clip-path: circle(50% at 50% 50%); }   /* heat ends at the board's edge, no square cut */
.fh-board .fh-segs { filter: saturate(.55) brightness(.58); }
.fh-board text { font: 700 7.5px var(--font-body, sans-serif); fill: #C9CDD6; text-anchor: middle; dominant-baseline: central; }
.fh-legend { display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--text-secondary); }
.fh-legend i { flex: 1; min-width: 100px; height: 8px; border-radius: 99px; background: linear-gradient(90deg, rgba(40,95,255,.5), #00C8D7, #FFD640, #FF5C28, #FFF6E8); }
.fh-foot { margin: 0; font-size: 12px; color: var(--text-muted, var(--text-secondary)); }
.fh-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.fh-fact { background: var(--bg-element); border: 1px solid var(--border); border-radius: 12px; padding: 9px 11px; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.fh-fact small { font-size: 12px; color: var(--text-secondary); }
.fh-fact b { font: 800 19px var(--font-display, sans-serif); font-variant-numeric: tabular-nums; color: var(--text-primary); }
.fh-fact span { font-size: 11.5px; color: var(--text-muted, var(--text-secondary)); }
.fh-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.fh-chips button { border: 1px solid var(--border); background: var(--bg-element); color: var(--text-secondary); border-radius: 999px; min-height: 32px; padding: 4px 12px; font: 700 13px var(--font-body, sans-serif); cursor: pointer; }
.fh-chips button[aria-pressed="true"] { background: var(--fc-primary-soft, var(--accent-dim)); color: var(--fc-primary-text, var(--accent)); border-color: transparent; }
.fh-seg { display: flex; padding: 4px; gap: 2px; border-radius: 12px; background: var(--bg-card); box-shadow: inset 0 0 0 1px var(--border); }
.fh-seg button { flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 0; background: none; min-height: 38px; padding: 4px 12px; border-radius: 9px; font: 700 14px var(--font-body, sans-serif); color: var(--text-primary); cursor: pointer; }
.fh-seg button[aria-pressed="true"] { background: var(--fc-ink, var(--text-primary)); color: var(--fc-ink-text, var(--bg)); }
.fh-av { flex: none; border-radius: 50%; display: inline-grid; place-items: center; overflow: hidden; background: var(--fc-primary-soft, var(--accent-dim)); color: var(--fc-primary-text, var(--accent)); font-weight: 700; }
.fh-av img { width: 100%; height: 100%; object-fit: cover; }
.fh-chips button:focus-visible, .fh-seg button:focus-visible { outline: 3px solid var(--fc-primary, var(--accent)); outline-offset: 2px; }
/* result popup of a game */
.game-notify-modal.fh-wide { width: min(1240px, 96vw); max-width: none; max-height: 94vh; overflow: auto; display: grid; grid-template-columns: minmax(0, 360px) minmax(0, 1fr); column-gap: 28px; align-items: start; text-align: left; }
.game-notify-modal.fh-wide > :not(.fh-panel) { grid-column: 1; }
.game-notify-modal.fh-wide > .fh-panel { grid-column: 2; grid-row: 1 / span 20; }
.fh-panel { background: var(--bg-element); border: 1px solid var(--border); border-radius: 16px; padding: 18px 20px; display: grid; grid-template-columns: minmax(0, 430px) minmax(0, 1fr); gap: 20px; align-items: start; }
.fh-panel h3 { margin: 0; font: 800 18px var(--font-display, sans-serif); color: var(--text-primary); }
.fh-panel .fh-col { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.fh-panel .fh-facts { grid-template-columns: 1fr; }
.fh-panel .fh-fact { background: var(--bg-card); }
/* statistics: heatmap view (statistik-desktop.js) */
.st-view button { min-width: 96px; }
.st-hfilter { display: flex; flex-wrap: wrap; gap: 16px 24px; align-items: flex-end; padding: 16px 20px; border-radius: 16px; background: var(--bg-card); border: 1px solid var(--border); }
.st-hf { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.st-hf > label, .st-hl { font-size: 12px; font-weight: 700; color: var(--text-secondary); }
.st-hpick { display: inline-flex; align-items: center; gap: 10px; }
.st-hpick select { height: 44px; min-width: 190px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--bg-element); color: var(--text-primary); font: 700 15px var(--font-body, sans-serif); }
.st-hgrid { display: grid; grid-template-columns: minmax(0, 600px) minmax(0, 1fr); gap: 24px; align-items: start; }
.st-hboard { align-items: stretch; }
.st-heat-board { width: 100%; max-width: 552px; align-self: center; }
.st-hsplit { display: grid; grid-template-columns: 1fr 1.3fr 1fr; gap: 6px; text-align: center; }
.st-hsplit div { background: var(--bg-element); border: 1px solid var(--border); border-radius: 10px; padding: 10px 6px; }
.st-hsplit div.is-mid { border-color: color-mix(in srgb, var(--fc-primary, var(--accent)) 50%, var(--border)); }
.st-hsplit b { display: block; font: 800 20px var(--font-display, sans-serif); }
.st-hsplit small { font-size: 12px; color: var(--text-secondary); }
.st-hbars { display: flex; flex-direction: column; gap: 9px; }
.st-hbars > div { display: grid; grid-template-columns: 44px 1fr 48px; align-items: center; gap: 10px; font-size: 14px; }
.st-hbars .st-bar { width: 100%; max-width: none; }
.st-hbars > div > span:last-child { text-align: right; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
@media (max-width: 1199px) { .st-hgrid { grid-template-columns: 1fr; } }
@media (max-width: 1023px) {
  .game-notify-modal.fh-wide { display: flex; flex-direction: column; width: min(560px, 96vw); }
  .fh-panel { grid-template-columns: 1fr; padding: 14px; margin-top: 14px; }
  .fh-panel .fh-facts { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .fh-panel .fh-board { width: 100% !important; height: auto !important; }
}
`;
        document.head.appendChild(st);
    }

    // ── result popup: heat panel next to the stats (game.html) ──
    function matchModal() {
        css();
        const modal = document.querySelector('#match-modal-overlay .game-notify-modal');
        if (!modal || typeof gameState === 'undefined') return;
        const old = modal.querySelector('.fh-panel');
        if (old) old.remove();
        modal.classList.remove('fh-wide');
        if (gameState.gameType !== 'singles') return;
        const data = { visits: (gameState.visitLog || []).map(v => [v.l, v.s, v.p, v.r,
            Array.isArray(v.d) ? v.d.map(d => [typeof d.x === 'number' ? d.x : null, typeof d.y === 'number' ? d.y : null, d.name]) : null]) };
        const sides = [0, 1].filter(i => points(data, i).length > 0);
        if (!sides.length) return;
        const legs = Math.max(0, ...data.visits.map(v => v[0]));
        let side = sides[0], leg = 0;
        const panel = document.createElement('section');
        panel.className = 'fh-panel';
        panel.setAttribute('aria-label', 'Heatmap dieser Partie');
        modal.appendChild(panel);
        modal.classList.add('fh-wide');
        function render() {
            const pts = points(data, side, leg);
            const name = gameState.pNames[side];
            panel.innerHTML = `<div class="fh-board" data-fh></div>
                <div class="fh-col">
                    <h3>Wohin die Darts gingen</h3>
                    ${sides.length > 1 ? `<div class="fh-seg" role="group" aria-label="Spieler">${sides.map(i => `<button type="button" data-side="${i}" aria-pressed="${i === side}">${avatar(gameState.pNames[i], 22)}${esc(gameState.pNames[i])}</button>`).join('')}</div>`
                        : `<p class="fh-foot" style="display:flex;align-items:center;gap:8px;color:var(--text-primary);font-weight:700">${avatar(name, 22)}${esc(name)}</p>`}
                    ${legs > 1 ? `<div class="fh-chips" role="group" aria-label="Legs"><button type="button" data-leg="0" aria-pressed="${leg === 0}">Alle</button>${Array.from({ length: legs }, (_, k) => `<button type="button" data-leg="${k + 1}" aria-pressed="${leg === k + 1}">Leg ${k + 1}</button>`).join('')}</div>` : ''}
                    ${facts(pts)}
                    ${legend(pts.length, missing(data, side, leg))}
                </div>`;
            mount(panel.querySelector('[data-fh]'), pts, { size: window.innerWidth >= 1024 ? 430 : null, label: `Heatmap von ${name}: ${pts.length} Darts` });
        }
        panel.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (!b) return;
            if (b.dataset.side != null) side = +b.dataset.side;
            if (b.dataset.leg != null) leg = +b.dataset.leg;
            render();
        });
        render();
    }

    window.FcHeat = { mount, points, missing, facts, legend, top, seg, avatar, css, matchModal, boardSvg };
})();
