// ── TOURNAMENT PAGES, DESKTOP: shared bits ──
// Used by tournaments-desktop.js, tournament-view-desktop.js and
// tournament-summary-desktop.js: the player list with avatars and the face of a
// participant. A doubles team ("Anna & Max", joker teams "Anna & 🎲") gets both
// faces, the second one offset below and to the right of the first.
window.FcTn = (function () {
    'use strict';

    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const initials = n => esc(String(n || '?').replace(/^[^A-Za-zÄÖÜäöü0-9]+/, '').slice(0, 2).toUpperCase() || '?');
    const SIZE = { '': 28, 'tn-av--sm': 24, 'tn-av--md': 40, 'tn-av--lg': 60 };

    let byId = new Map(), byName = new Map(), loading = null;

    // all players once per page (id, name, avatar)
    function load(supa) {
        if (!loading) loading = Promise.resolve(supa.from('players').select('id, name, avatar_url')).then(({ data }) => {
            (data || []).forEach(p => { byId.set(String(p.id), p); byName.set(String(p.name).trim().toLowerCase(), p); });
            return byId;
        }).catch(() => byId);
        return loading;
    }
    const player = id => id == null ? null : byId.get(String(id)) || null;
    const clean = n => String(n || '').replace(/\s*🎲\s*$/u, '').trim();
    const isTeam = n => typeof n === 'string' && n.includes(' & ');

    function one(name, pl, cls, style) {
        const url = pl && pl.avatar_url;
        const dice = clean(name) === '';
        return `<span class="tn-av ${cls || ''}${dice ? ' tn-av--open' : ''}"${style ? ` style="${style}"` : ''}>${url ? `<img src="${esc(url)}" alt="" loading="lazy">` : dice ? '' : initials(name)}</span>`;
    }

    // face({ name, playerId | player, cls }) — one avatar, or two for a team
    function face(o) {
        const cls = o.cls || '';
        const name = o.name || '';
        if (!isTeam(name)) {
            const pl = o.player || player(o.playerId) || byName.get(clean(name).toLowerCase()) || null;
            return one(name, pl, cls);
        }
        const [a, b] = name.split(' & ');
        const pa = byName.get(clean(a).toLowerCase()), pb = byName.get(clean(b).toLowerCase());
        return `<span class="tn-pair" style="--s:${SIZE[cls] || 28}px" title="${esc(clean(name))}">${one(a, pa, cls)}${one(b, pb, cls)}</span>`;
    }

    return { esc, initials, load, player, face, isTeam };
})();
