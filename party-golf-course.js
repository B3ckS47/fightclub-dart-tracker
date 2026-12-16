// ── MINIGOLF: COURSES ──
// The holes of party-golf.html, drawn top-down in a 1000 × 600 field, and the
// drawing code shared by the game and the board display (anzeige.html).
// A hole: outline (the lane, its edges are the rails), blocks (stone walls
// inside the lane), bumpers (round posts that bounce harder), tee and cup.
(function () {
    'use strict';

    const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

    const HOLES = [
        { name: 'Erster Putt', par: 2, tee: [170, 300], cup: [830, 300],
          outline: rect(80, 170, 920, 430), blocks: [], bumpers: [] },
        { name: 'Der Knick', par: 3, tee: [170, 450], cup: [820, 150],
          outline: [[80, 360], [700, 360], [700, 70], [920, 70], [920, 530], [80, 530]], blocks: [], bumpers: [] },
        { name: 'Der Stein', par: 3, tee: [150, 300], cup: [850, 300],
          outline: rect(80, 110, 920, 490), blocks: [rect(440, 190, 560, 410)], bumpers: [] },
        { name: 'Trichter', par: 3, tee: [160, 300], cup: [870, 300],
          outline: [[80, 90], [480, 90], [920, 240], [920, 360], [480, 510], [80, 510]], blocks: [], bumpers: [{ x: 560, y: 300, r: 42 }] },
        { name: 'Flipper', par: 3, tee: [150, 300], cup: [860, 300],
          outline: rect(80, 80, 920, 520), blocks: [], bumpers: [{ x: 380, y: 190, r: 40 }, { x: 380, y: 410, r: 40 }, { x: 580, y: 300, r: 44 }, { x: 740, y: 170, r: 30 }, { x: 740, y: 430, r: 30 }] },
        { name: 'Die Kehre', par: 3, tee: [160, 165], cup: [160, 435],
          outline: rect(80, 70, 920, 530), blocks: [rect(80, 270, 740, 330)], bumpers: [] },
        { name: 'S-Kurve', par: 4, tee: [180, 160], cup: [800, 440],
          outline: rect(80, 70, 920, 530), blocks: [rect(320, 70, 350, 390), rect(640, 210, 670, 530)], bumpers: [] },
        { name: 'Die Burg', par: 4, tee: [150, 140], cup: [500, 300],
          outline: rect(80, 70, 920, 530), blocks: [rect(400, 200, 600, 222), rect(400, 378, 600, 400), rect(400, 200, 422, 400), rect(578, 200, 600, 300)], bumpers: [{ x: 760, y: 440, r: 30 }] },
        { name: 'Zickzack', par: 5, tee: [160, 150], cup: [830, 150],
          outline: rect(80, 70, 920, 530), blocks: [rect(250, 70, 275, 420), rect(480, 180, 505, 530), rect(705, 70, 730, 420)], bumpers: [] }
    ];

    // every edge of the lane and of the blocks is a rail
    function segments(hole) {
        const out = [];
        const add = poly => poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length]; out.push([p[0], p[1], q[0], q[1]]); });
        add(hole.outline);
        hole.blocks.forEach(add);
        return out;
    }

    const pts = poly => poly.map(p => p.join(',')).join(' ');
    const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];

    // decorations on the grass around the lane (img/party/deko-*.png): [file, width / height, weight]
    const DECO = [['bush', 1.08, 3], ['bush-pink', 1.07, 2], ['bush-yellow', 1.06, 2], ['tree', 0.83, 2], ['rock', 1.1, 1]];
    const IMG = 'img/party/';
    // the same hole always gets the same, but irregular, decoration
    function rng(seed) {
        let a = seed >>> 0;
        return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    function pick(r) {
        const total = DECO.reduce((s, d) => s + d[2], 0);
        let x = r() * total;
        for (const d of DECO) { x -= d[2]; if (x < 0) return d; }
        return DECO[0];
    }

    function inside(poly, x, y) {
        let c = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const [xi, yi] = poly[i], [xj, yj] = poly[j];
            if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c;
        }
        return c;
    }
    // spots just outside the rails: every corner and the middle of long sides
    function decoSpots(poly) {
        const n = poly.length, out = [];
        const normal = (a, b) => {
            const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
            let nx = dy / l, ny = -dx / l;
            const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
            if (inside(poly, mx + nx * 3, my + ny * 3)) { nx = -nx; ny = -ny; }
            return [nx, ny];
        };
        for (let i = 0; i < n; i++) {
            const a = poly[(i + n - 1) % n], v = poly[i], b = poly[(i + 1) % n];
            const n1 = normal(a, v), n2 = normal(v, b);
            let bx = n1[0] + n2[0], by = n1[1] + n2[1];
            const l = Math.hypot(bx, by) || 1;
            bx /= l; by /= l;
            if (!inside(poly, v[0] + bx * 3, v[1] + by * 3)) out.push([v[0] + bx * 44, v[1] + by * 44]);
            const len = Math.hypot(b[0] - v[0], b[1] - v[1]);
            if (len > 380) out.push([(v[0] + b[0]) / 2 + n2[0] * 36, (v[1] + b[1]) / 2 + n2[1] * 36]);
        }
        return out;
    }

    // static drawing of a hole; the moving parts go into <g data-layer="…">
    function svg(hole, opts = {}) {
        const id = opts.id || 'g';
        const r = rng(hole.name.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7));
        // only some of the spots, moved a little, in different sizes, now and then two together
        let spots = decoSpots(hole.outline).filter(() => r() < 0.45);
        if (spots.length < 2) spots = decoSpots(hole.outline).slice(0, 2);
        const items = [];
        spots.forEach(p => {
            const x = p[0] + (r() - 0.5) * 40, y = p[1] + (r() - 0.5) * 24;
            const d = pick(r);
            items.push([x, y, d, 0.8 + r() * 0.4]);
            if (r() < 0.35) { const d2 = pick(r); if (d2[0] !== 'tree') items.push([x + (r() < 0.5 ? -1 : 1) * (30 + r() * 12), y + 10 + r() * 8, d2, 0.6 + r() * 0.2]); }
        });
        const deco = items.sort((a, b) => a[1] - b[1]).map(([x, y, d, sc]) => {
            const h = (d[0] === 'tree' ? 76 : 54) * sc, w = h * d[1];
            return `<image href="${IMG}deko-${d[0]}.png" x="${(x - w / 2).toFixed(1)}" y="${(y - h * 0.7).toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}"/>`;
        }).join('');
        // frame each hole tightly, so short lanes are drawn as big as long ones
        const xs = hole.outline.map(p => p[0]), ys = hole.outline.map(p => p[1]);
        const x0 = Math.min(...xs) - 90, y0 = Math.min(...ys) - 110, w = Math.max(...xs) - x0 + 90, hgt = Math.max(...ys) - y0 + 110;
        return `<svg class="pg-svg" viewBox="${x0} ${y0} ${w} ${hgt}" role="img" aria-label="Bahn ${esc(hole.name)}, Par ${hole.par}">
            <defs>
                <pattern id="${id}-grass" width="80" height="80" patternUnits="userSpaceOnUse" patternTransform="rotate(-20)">
                    <rect width="80" height="80" fill="#5FBE45"/><rect width="40" height="80" fill="#55B33D"/>
                </pattern>
                <pattern id="${id}-wall" width="150" height="150" patternUnits="userSpaceOnUse"><image href="${IMG}golf-wall.jpg" width="150" height="150" preserveAspectRatio="none"/></pattern>
                <linearGradient id="${id}-rock" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8B6A4A"/><stop offset="1" stop-color="#5C4330"/></linearGradient>
                <clipPath id="${id}-lane"><polygon points="${pts(hole.outline)}"/></clipPath>
                <radialGradient id="${id}-cup"><stop offset=".6" stop-color="#0E2410"/><stop offset="1" stop-color="#2F5A22"/></radialGradient>
            </defs>
            <polygon points="${pts(hole.outline.map(p => [p[0], p[1] + 46]))}" fill="url(#${id}-rock)" stroke="url(#${id}-rock)" stroke-width="96" stroke-linejoin="round"/>
            <polygon points="${pts(hole.outline)}" fill="#4CA938" stroke="#4CA938" stroke-width="96" stroke-linejoin="round"/>
            <polygon points="${pts(hole.outline)}" fill="none" stroke="#62C24A" stroke-width="80" stroke-linejoin="round" opacity=".55"/>
            ${deco}
            <polygon points="${pts(hole.outline.map(p => [p[0], p[1] + 10]))}" fill="#3F8A2C" stroke="#3F8A2C" stroke-width="22" stroke-linejoin="round"/>
            <polygon points="${pts(hole.outline)}" fill="url(#${id}-grass)" stroke="#F7F3E8" stroke-width="16" stroke-linejoin="round"/>
            <polygon points="${pts(hole.outline)}" fill="none" stroke="#E5483C" stroke-width="16" stroke-linejoin="round" stroke-dasharray="34 34"/>
            ${hole.blocks.map(b => `<polygon points="${pts(b.map(p => [p[0] + 4, p[1] + 10]))}" fill="rgba(30,60,20,.35)" stroke="rgba(30,60,20,.35)" stroke-width="10" stroke-linejoin="round"/><polygon points="${pts(b)}" fill="url(#${id}-wall)" stroke="#F7F3E8" stroke-width="8" stroke-linejoin="round"/>`).join('')}
            ${hole.bumpers.map(b => `<ellipse cx="${b.x + 4}" cy="${b.y + 9}" rx="${b.r}" ry="${b.r * 0.85}" fill="rgba(30,60,20,.35)"/><image href="${IMG}golf-bumper.png" x="${b.x - b.r - 3}" y="${b.y - b.r - 3}" width="${2 * b.r + 6}" height="${2 * b.r + 6}"/>`).join('')}
            <rect x="${hole.tee[0] - 26}" y="${hole.tee[1] - 26}" width="52" height="52" rx="8" fill="#3F9E33" stroke="#2E7A25" stroke-width="3" opacity=".9"/>
            <circle cx="${hole.cup[0]}" cy="${hole.cup[1]}" r="15" fill="url(#${id}-cup)" stroke="#E9F5DF" stroke-width="3"/>
            <g data-layer="aim"></g>
            <g data-layer="trail"></g>
            <g data-layer="balls"></g>
            <g class="pg-flag" transform="translate(${hole.cup[0]} ${hole.cup[1]})"><line x1="0" y1="0" x2="0" y2="-70" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/><path d="M0 -70 L40 -59 L0 -48 Z" fill="#E5483C"/></g>
        </svg>`;
    }

    // the twenty numbers around the ball: which number sends it where
    function aimRose(x, y, opts = {}) {
        const r = opts.r || 92;
        let s = `<circle cx="${x}" cy="${y}" r="${r}" fill="rgba(255,255,255,.16)" stroke="rgba(255,255,255,.75)" stroke-width="2"/>`;
        s += `<circle cx="${x}" cy="${y}" r="${r * 0.28}" fill="rgba(255,255,255,.18)" stroke="rgba(255,255,255,.6)" stroke-width="1.5"/>`;
        ORDER.forEach((n, i) => {
            const a = (i * 18 - 9) * Math.PI / 180;
            s += `<line x1="${(x + r * 0.28 * Math.sin(a)).toFixed(1)}" y1="${(y - r * 0.28 * Math.cos(a)).toFixed(1)}" x2="${(x + r * Math.sin(a)).toFixed(1)}" y2="${(y - r * Math.cos(a)).toFixed(1)}" stroke="rgba(255,255,255,.45)" stroke-width="1.2"/>`;
            const b = i * 18 * Math.PI / 180, tr = r + 18;
            const hint = opts.hint === n;
            s += `<text x="${(x + tr * Math.sin(b)).toFixed(1)}" y="${(y - tr * Math.cos(b)).toFixed(1)}" class="pg-rose-num${hint ? ' is-hint' : ''}">${n}</text>`;
        });
        if (opts.hint != null) {
            const i = ORDER.indexOf(opts.hint);
            const a0 = (i * 18 - 9) * Math.PI / 180, a1 = (i * 18 + 9) * Math.PI / 180;
            s = `<path d="M${x} ${y} L${(x + r * Math.sin(a0)).toFixed(1)} ${(y - r * Math.cos(a0)).toFixed(1)} A${r} ${r} 0 0 1 ${(x + r * Math.sin(a1)).toFixed(1)} ${(y - r * Math.cos(a1)).toFixed(1)} Z" fill="rgba(255,214,90,.45)"/>` + s;
        }
        return s;
    }

    function ball(x, y, color, opts = {}) {
        const r = opts.r || 10;
        return `<g class="pg-ball${opts.dim ? ' is-dim' : ''}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><ellipse cx="2" cy="4" rx="${r}" ry="${r * 0.8}" fill="rgba(0,0,0,.25)"/><circle r="${r}" fill="#FFFFFF" stroke="${color}" stroke-width="${opts.dim ? 3 : 4}"/></g>`;
    }

    // the segment pointing straight at the cup (aim help on "Leicht")
    function segmentTowards(from, to) {
        let deg = Math.atan2(to[0] - from[0], -(to[1] - from[1])) * 180 / Math.PI;
        if (deg < 0) deg += 360;
        return ORDER[Math.round(deg / 18) % 20];
    }

    function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

    const COLORS = ['#2546D9', '#E5483C', '#F29B1D', '#8E44AD', '#16A085', '#D81B60'];

    window.FcGolf = { HOLES, ORDER, COLORS, segments, svg, aimRose, ball, segmentTowards };
})();
