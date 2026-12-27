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

    // ── saved game details (game-detail.html) of tournament matches ──
    // game_details.data.tm is the tournament match (game-logic.js, since v96).
    // Resolves to a Map: match id -> { id, darts }; empty when nothing is saved.
    async function details(supa, matchIds) {
        const out = new Map();
        const ids = (matchIds || []).map(String);
        if (!ids.length) return out;
        try {
            const { data, error } = await supa.from('game_details').select('id, has_darts, data->>tm').in('data->>tm', ids);
            if (error) throw error;
            (data || []).forEach(r => { if (r.tm && !out.has(r.tm)) out.set(r.tm, { id: r.id, darts: !!r.has_darts }); });
        } catch (e) { /* no game details (yet) */ }
        return out;
    }
    // link to the game details, the winner on the left, back to the tournament page
    const detailHref = (d, winnerPlayerId, tournId, fromView) => `game-detail.html?id=${encodeURIComponent(d.id)}`
        + (winnerPlayerId != null ? `&p=${encodeURIComponent(winnerPlayerId)}` : '')
        + `&t=${encodeURIComponent(tournId)}${fromView ? '&tv=1' : ''}`;
    const AD_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>';

    return { esc, initials, load, player, face, isTeam, details, detailHref, AD_ICON };
})();
