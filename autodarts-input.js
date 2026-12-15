// ── AUTODARTS AS INPUT ──
// Darts detected by Autodarts arrive in the table autodarts_throws (via the
// userscript autodarts/flightclub-bridge.user.js and the database function
// autodarts_ingest(), see sql/autodarts-integration.sql). The segment is
// computed in the database from the dart's coordinates, so a dart Autodarts
// mislabels as "Miss" still counts correctly here.
//
// Usage on a game page:
//   AutodartsInput.init({
//       supa, playerId,
//       onDart:    dart => { ... },   // {name:'T20', number:20, multiplier:3, points:60, adName:'T20'}
//       onTakeout: () => { ... }      // optional: darts were pulled
//   });
// Does nothing when the player has not linked Autodarts. A small chip at the
// bottom right shows the status; tapping it pauses/resumes the input (e.g.
// when a guest throws on the same board).

(function () {
    'use strict';

    let chipEl      = null;
    let channel     = null;
    let paused      = false;
    let lastText    = '';
    let chipTimer   = null;

    function renderChip(text, state) {
        if (!chipEl) return;
        if (text) lastText = text;
        const colors = {
            live:   'var(--green)',
            paused: 'var(--text-muted)',
            error:  'var(--red)',
            wait:   'var(--text-secondary)'
        };
        chipEl.style.borderColor = colors[state] || colors.wait;
        chipEl.querySelector('.ad-chip-dot').style.background = colors[state] || colors.wait;
        chipEl.querySelector('.ad-chip-text').textContent = paused ? 'Autodarts pausiert' : lastText;
    }

    function mountChip() {
        if (chipEl) return;
        chipEl = document.createElement('button');
        chipEl.type = 'button';
        chipEl.title = 'Autodarts-Eingabe pausieren/fortsetzen';
        chipEl.innerHTML = '<span class="ad-chip-dot"></span><span class="ad-chip-text"></span>';
        Object.assign(chipEl.style, {
            position: 'fixed', right: '12px', bottom: '12px', zIndex: 900,
            display: 'flex', alignItems: 'center', gap: '8px',
            padding: '6px 12px', borderRadius: '999px',
            border: '1px solid var(--border)', background: 'var(--bg-card)',
            color: 'var(--text-primary)', font: '600 0.85rem var(--font-body)',
            boxShadow: 'var(--shadow-card)', cursor: 'pointer'
        });
        Object.assign(chipEl.querySelector('.ad-chip-dot').style, {
            width: '8px', height: '8px', borderRadius: '50%', display: 'inline-block'
        });
        chipEl.addEventListener('click', () => {
            paused = !paused;
            renderChip(null, paused ? 'paused' : 'live');
        });
        document.body.appendChild(chipEl);
    }

    async function init({ supa, playerId, onDart, onTakeout }) {
        if (!supa || !playerId || typeof onDart !== 'function') return null;

        const { data, error } = await supa.rpc('autodarts_link_status', { p_player_id: String(playerId) });
        if (error || !data || data.length === 0) return null; // not linked → manual input only

        mountChip();
        renderChip('Autodarts verbindet…', 'wait');

        channel = supa
            .channel('autodarts-' + playerId)
            .on('postgres_changes', {
                event: 'INSERT', schema: 'public', table: 'autodarts_throws',
                filter: 'player_id=eq.' + playerId
            }, payload => {
                const row = payload.new || {};
                if (paused) return;

                if (row.kind === 'takeout') {
                    if (typeof onTakeout === 'function') onTakeout();
                    return;
                }

                const dart = {
                    name:       row.segment_name || 'Miss',
                    number:     row.number || 0,
                    multiplier: row.multiplier || 0,
                    points:     row.points || 0,
                    adName:     row.ad_name || null,
                    x:          typeof row.x === 'number' ? row.x : null,   // for the live dartboard
                    y:          typeof row.y === 'number' ? row.y : null
                };
                const corrected = dart.adName && dart.adName !== dart.name;
                renderChip(corrected
                    ? `🎯 ${dart.name} (Autodarts: ${dart.adName})`
                    : `🎯 ${dart.name}`, 'live');
                clearTimeout(chipTimer);
                chipTimer = setTimeout(() => renderChip('Autodarts aktiv', 'live'), 4000);
                onDart(dart);
            })
            .subscribe(status => {
                if (status === 'SUBSCRIBED') renderChip('Autodarts aktiv', 'live');
                else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') renderChip('Autodarts getrennt', 'error');
            });

        return {
            stop() {
                if (channel) supa.removeChannel(channel);
                channel = null;
                if (chipEl) chipEl.remove();
                chipEl = null;
            },
            isPaused: () => paused
        };
    }

    // Short label for a dart list, e.g. "T20 · S5 · –"
    function formatDarts(darts, slots = 3) {
        const parts = darts.map(d => d.name === 'Miss' ? '0' : d.name);
        while (parts.length < slots) parts.push('–');
        return parts.join(' · ');
    }

    // Small line under the target ("Autodarts: T20 · S5 · –"), so the player
    // sees which darts of the current visit were already counted.
    function showVisit(anchorId, darts, extra) {
        if (window.BoardCast) BoardCast.setVisit(darts, extra); // also on the board display
        const anchor = document.getElementById(anchorId);
        if (!anchor) return;
        let line = document.getElementById('ad-visit-line');
        if (!line) {
            line = document.createElement('div');
            line.id = 'ad-visit-line';
            line.className = 'training-target-sub';
            line.style.marginTop = '6px';
            anchor.insertAdjacentElement('afterend', line);
        }
        if (!darts || darts.length === 0) { line.style.display = 'none'; line.textContent = ''; return; }
        line.style.display = '';
        line.textContent = '🎯 ' + formatDarts(darts) + (extra ? ' · ' + extra : '');
    }

    window.AutodartsInput = { init, formatDarts, showVisit };
})();
