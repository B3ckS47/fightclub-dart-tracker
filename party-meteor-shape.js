// ── EARTH INVADER: SPRITES AND BOARD GEOMETRY ──
// Shared by the game (party-meteor.js) and the board display
// (anzeige.html, party-display.js). Board units: 1 = outer edge of the doubles,
// drawn with 100 SVG units. Sprites are drawn around 0/0 with radius 1 and
// scaled by the caller; meteors get their tail pointing away from the Earth.
(function () {
    'use strict';
    // distance of the four approach steps: doubles, outer single, triples, inner single
    const STEP_R = [0.95, 0.78, 0.605, 0.34];
    const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
    const TYPES = {
        meteor: { name: 'Meteor', hp: 1, points: 1, size: 1 },
        ufo:    { name: 'Ufo', hp: 1, points: 2, size: 1 },
        boss:   { name: 'Mutterschiff', hp: 3, points: 5, size: 1 }
    };
    // pictures from Gemini, once they exist (game and display check this list)
    const IMG = { meteor: 'img/party/meteor-rock.png', ufo: 'img/party/meteor-ufo.png', boss: 'img/party/meteor-mothership.png', earth: 'img/party/meteor-earth.png' };
    // the picture is drawn this much larger than the sprite radius (rock, disc or globe fills 1)
    const FIT = { meteor: 3.0, ufo: 1.06, boss: 1.11, earth: 1.004 };
    const have = {};
    let waiting = Object.keys(IMG).length;
    Object.entries(IMG).forEach(([k, src]) => {
        if (typeof Image === 'undefined') return;
        const i = new Image();
        const done = ok => { if (ok) have[k] = true; if (--waiting === 0) window.dispatchEvent(new Event('fc-meteor-art')); };
        i.onload = () => done(true);
        i.onerror = () => done(false);
        i.src = src;
    });

    function pos(seg, step) {
        const r = STEP_R[Math.min(step, 3)];
        const a = seg * 18 * Math.PI / 180;
        return { x: r * Math.sin(a), y: r * Math.cos(a) };
    }

    function img(kind, s) {
        return `<image href="${IMG[kind]}" x="${-s}" y="${-s}" width="${2 * s}" height="${2 * s}"/>`;
    }

    // one enemy, s = drawn radius in SVG units, deg = position on the board
    function sprite(type, s, deg, hp) {
        if (type === 'meteor') {
            if (have.meteor) return `<g transform="rotate(${deg})">${img('meteor', s * FIT.meteor)}</g>`;
            const k = s;
            return `<g transform="rotate(${deg})">
                <path d="M${-0.55 * k} ${-0.2 * k} L0 ${-2.1 * k} L${0.55 * k} ${-0.2 * k} Z" fill="#FF7A2F" opacity=".55"/>
                <path d="M${-0.32 * k} ${-0.3 * k} L0 ${-1.5 * k} L${0.32 * k} ${-0.3 * k} Z" fill="#FFD36B" opacity=".8"/>
                <path d="M${-0.9 * k} ${0.1 * k} L${-0.55 * k} ${-0.72 * k} L${0.25 * k} ${-0.88 * k} L${0.88 * k} ${-0.3 * k} L${0.8 * k} ${0.5 * k} L${0.2 * k} ${0.92 * k} L${-0.6 * k} ${0.7 * k} Z" fill="#8A7466" stroke="#3B2E27" stroke-width="${0.12 * k}" stroke-linejoin="round"/>
                <circle cx="${-0.25 * k}" cy="${0.1 * k}" r="${0.22 * k}" fill="#6B574B"/>
                <circle cx="${0.35 * k}" cy="${0.35 * k}" r="${0.14 * k}" fill="#6B574B"/>
                <circle cx="${0.25 * k}" cy="${-0.4 * k}" r="${0.1 * k}" fill="#6B574B"/>
            </g>`;
        }
        if (type === 'ufo') {
            if (have.ufo) return img('ufo', s * FIT.ufo);
            const k = s;
            return `<g>
                <ellipse cx="0" cy="${-0.18 * k}" rx="${0.45 * k}" ry="${0.42 * k}" fill="#7DF9E4" stroke="#1E6B6A" stroke-width="${0.08 * k}"/>
                <ellipse cx="0" cy="${0.12 * k}" rx="${1.05 * k}" ry="${0.36 * k}" fill="#B6BFD1" stroke="#3E4660" stroke-width="${0.1 * k}"/>
                <ellipse cx="0" cy="${0.02 * k}" rx="${1.05 * k}" ry="${0.1 * k}" fill="#DDE3EE"/>
                ${[-0.65, -0.22, 0.22, 0.65].map((x, i) => `<circle cx="${x * k}" cy="${0.2 * k}" r="${0.09 * k}" fill="${i % 2 ? '#FFD36B' : '#FF5A8A'}"/>`).join('')}
            </g>`;
        }
        if (type === 'boss') {
            const pips = hp == null ? '' : `<g>${[0, 1, 2].map(i => `<circle cx="${(i - 1) * 0.42 * s}" cy="${1.05 * s}" r="${0.14 * s}" fill="${i < hp ? '#FF5A8A' : 'rgba(255,255,255,.25)'}" stroke="#1A0B2E" stroke-width="${0.05 * s}"/>`).join('')}</g>`;
            if (have.boss) return img('boss', s * FIT.boss) + pips;
            const k = s;
            return `<g>
                <ellipse cx="0" cy="${0.12 * k}" rx="${1.1 * k}" ry="${0.5 * k}" fill="#4B2A7A" stroke="#1A0B2E" stroke-width="${0.08 * k}"/>
                <ellipse cx="0" cy="${-0.02 * k}" rx="${1.1 * k}" ry="${0.16 * k}" fill="#7A4CC2"/>
                <ellipse cx="0" cy="${-0.25 * k}" rx="${0.6 * k}" ry="${0.45 * k}" fill="#C79BFF" stroke="#1A0B2E" stroke-width="${0.06 * k}"/>
                <ellipse cx="${-0.18 * k}" cy="${-0.38 * k}" rx="${0.16 * k}" ry="${0.1 * k}" fill="#F1E3FF" opacity=".8"/>
                ${[-0.85, -0.5, -0.17, 0.17, 0.5, 0.85].map((x, i) => `<circle cx="${x * k}" cy="${(0.3 - Math.abs(x) * 0.12) * k}" r="${0.08 * k}" fill="${i % 2 ? '#7DF9E4' : '#FF5A8A'}"/>`).join('')}
            </g>${pips}`;
        }
        return '';
    }

    // the Earth in the bull, r = drawn radius in SVG units
    function earth(r, shields) {
        const ring = shields == null ? '' : `<circle r="${r + 2.2}" fill="none" stroke="${shields >= 3 ? '#7DF9E4' : shields === 2 ? '#FFD36B' : '#FF5A6A'}" stroke-width="1.1" stroke-dasharray="${shields >= 3 ? 'none' : shields === 2 ? '4 2' : '1.5 2.5'}" opacity="${shields ? 0.9 : 0}"/>`;
        if (have.earth) return `${img('earth', r * FIT.earth)}${ring}`;
        return `<g><circle r="${r}" fill="#2F7DE1"/>
            <path d="M${-0.7 * r} ${-0.35 * r} Q${-0.3 * r} ${-0.8 * r} ${0.05 * r} ${-0.45 * r} Q${-0.1 * r} ${-0.1 * r} ${-0.45 * r} ${0.05 * r} Q${-0.75 * r} ${0} ${-0.7 * r} ${-0.35 * r} Z" fill="#4CC26A"/>
            <path d="M${0.2 * r} ${0.05 * r} Q${0.75 * r} ${-0.1 * r} ${0.7 * r} ${0.35 * r} Q${0.5 * r} ${0.75 * r} ${0.15 * r} ${0.6 * r} Q${0.05 * r} ${0.3 * r} ${0.2 * r} ${0.05 * r} Z" fill="#4CC26A"/>
            <circle r="${r}" fill="none" stroke="#9FD8FF" stroke-width="${0.12 * r}" opacity=".7"/></g>${ring}`;
    }

    // a hit: a small burst of rays
    function boom(s) {
        return `<g>${Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return `<line x1="${(0.35 * s * Math.cos(a)).toFixed(2)}" y1="${(0.35 * s * Math.sin(a)).toFixed(2)}" x2="${(s * Math.cos(a)).toFixed(2)}" y2="${(s * Math.sin(a)).toFixed(2)}" stroke="${i % 2 ? '#FFD36B' : '#FF7A2F'}" stroke-width="${(0.14 * s).toFixed(2)}" stroke-linecap="round"/>`; }).join('')}<circle r="${(0.3 * s).toFixed(2)}" fill="#FFF3C4"/></g>`;
    }

    // the board as space: dark disc, faint field lines, numbers outside
    function board(id) {
        let grid = '';
        ORDER.forEach((n, i) => {
            const a = (i * 18 - 9) * Math.PI / 180;
            grid += `<line x1="${(9.35 * Math.sin(a)).toFixed(2)}" y1="${(-9.35 * Math.cos(a)).toFixed(2)}" x2="${(100 * Math.sin(a)).toFixed(2)}" y2="${(-100 * Math.cos(a)).toFixed(2)}"/>`;
            const b = i * 18 * Math.PI / 180;
            grid += `<text x="${(110 * Math.sin(b)).toFixed(1)}" y="${(-110 * Math.cos(b)).toFixed(1)}" class="pm-num">${n}</text>`;
        });
        let stars = '';
        let seed = 47;
        const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
        for (let i = 0; i < 70; i++) {
            const r = 12 + rnd() * 90, a = rnd() * Math.PI * 2;
            stars += `<circle cx="${(r * Math.sin(a)).toFixed(1)}" cy="${(r * Math.cos(a)).toFixed(1)}" r="${(0.25 + rnd() * 0.6).toFixed(2)}" fill="#fff" opacity="${(0.3 + rnd() * 0.6).toFixed(2)}"/>`;
        }
        return `<defs><radialGradient id="${id}-space" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#1B1446"/><stop offset=".7" stop-color="#0D0A26"/><stop offset="1" stop-color="#070518"/></radialGradient></defs>
            <circle r="104" fill="url(#${id}-space)" stroke="#8C7BFF" stroke-width="1.2"/>
            ${stars}
            <g class="pm-grid"><circle r="100"/><circle r="95.3"/><circle r="62.9"/><circle r="58.2"/><circle r="9.35"/>${grid}</g>`;
    }

    // shield visit: the target around the Earth. Leicht: the whole bull (25 and
    // bullseye) as a ring around the globe, Mittel: just the bullseye on top
    function chargeRing(wholeBull) {
        return wholeBull
            ? `<circle class="pm-charge" r="12.2" style="fill:none" stroke-width="2.4"/>`
            : `<circle class="pm-charge" r="3.74" style="fill:rgba(8,6,28,.6)" stroke-width="1.6"/><circle class="pm-charge" r="1.3" style="stroke:none"/><circle class="pm-charge" r="12.2" style="fill:none" stroke-width="1.2" stroke-dasharray="2 1.8"/>`;
    }

    window.FcMeteor = { STEP_R, ORDER, TYPES, IMG, pos, sprite, earth, boom, board, chargeRing };
})();
