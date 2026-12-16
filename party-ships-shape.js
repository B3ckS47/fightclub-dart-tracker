// ── SCHIFFE VERSENKEN: SHIPS ──
// Ship types and how a ship is drawn on the radar; shared by the game
// (party-ships.js) and the board display (anzeige.html, party-display.js).
(function () {
    'use strict';
    const KIND = {
        s: { name: 'Schnellboot', hits: 1, len: 0.09, extra: 0 },
        m: { name: 'U-Boot', hits: 2, len: 0.13, extra: 0.012 },
        l: { name: 'Träger', hits: 3, len: 0.17, extra: 0.024 }
    };

    function shipShape(kind, color, opts = {}) {
        const L = KIND[kind].len * 100, W = kind === 'l' ? 5.2 : kind === 'm' ? 3.8 : 3.2;
        const hull = kind === 'm'
            ? `<rect x="${-L / 2}" y="${-W / 2}" width="${L}" height="${W}" rx="${W / 2}"/><rect x="-2" y="${-W / 2 - 2}" width="4" height="3" rx="1"/>`
            : `<path d="M${-L / 2} ${-W / 2} H${L / 2 - W} L${L / 2} 0 L${L / 2 - W} ${W / 2} H${-L / 2} Z"/>`;
        // a sunk ship stays grey, its outline keeps the owner's colour (muted) so you can tell whose it was
        return `<g fill="${opts.sunk ? 'rgba(120,140,160,.45)' : color}" stroke="${opts.sunk ? color : '#E6F6FF'}"${opts.sunk ? ' stroke-opacity=".75"' : ''} stroke-width="${opts.sunk ? 1 : 0.6}">${hull}${kind === 'l' ? `<line x1="${-L / 2 + 3}" y1="0" x2="${L / 2 - 6}" y2="0" stroke="${opts.sunk ? 'rgba(200,220,235,.5)' : '#E6F6FF'}" stroke-width=".5" stroke-dasharray="2 1.5"/>` : ''}</g>`;
    }
    window.FcShips = { KIND, shipShape };
})();
