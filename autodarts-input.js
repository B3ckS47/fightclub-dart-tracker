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
// The bridge also reports when Autodarts stops the detection after a while
// without darts (rows with kind 'status', see sql/autodarts-status.sql): then
// a warning stands at the top until the board runs again.

(function () {
    'use strict';

    let chipEl      = null;
    let channel     = null;
    let paused      = false;
    let lastText    = '';
    let chipTimer   = null;
    let boardState  = 'running';   // 'running' | 'stopped' | 'offline', from the bridge
    let warnEl      = null;
    let warnClosed  = false;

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

    // ── BOARD STOPPED: warning at the top ──
    function renderWarn() {
        const show = boardState !== 'running' && !warnClosed;
        if (!show) { if (warnEl) warnEl.remove(); warnEl = null; return; }
        if (!warnEl) {
            warnEl = document.createElement('div');
            warnEl.className = 'ad-warn';
            warnEl.setAttribute('role', 'alert');
            Object.assign(warnEl.style, {
                position: 'fixed', top: '14px', left: '50%', transform: 'translateX(-50%)', zIndex: 2000,
                display: 'flex', alignItems: 'center', gap: '14px', maxWidth: 'min(680px, calc(100vw - 24px))',
                padding: '12px 14px 12px 18px', borderRadius: '14px',
                background: '#3A0E10', border: '2px solid #FF5A5F', color: '#FFE3E3',
                font: '500 0.95rem/1.35 var(--font-body, system-ui)', boxShadow: '0 12px 40px rgba(0,0,0,.45)'
            });
            document.body.appendChild(warnEl);
        }
        const offline = boardState === 'offline';
        warnEl.innerHTML = `<span style="font-size:1.6rem;line-height:1" aria-hidden="true">⚠️</span>
            <span style="flex:1"><strong style="display:block;font-size:1.05rem;color:#FF8A8D">${offline ? 'Autodarts ist nicht verbunden' : 'Autodarts ist gestoppt'}</strong>
            ${offline ? 'Das Board hat keine Verbindung. Prüfe den Autodarts-Rechner, bevor du wirfst.' : 'Die Erkennung wurde nach längerer Pause angehalten. Starte sie in Autodarts mit „Start“, bevor der erste Dart fliegt.'}</span>
            <button type="button" style="flex:none;padding:8px 14px;border-radius:10px;border:1px solid #FF5A5F;background:transparent;color:#FFE3E3;font:600 0.9rem var(--font-body, system-ui);cursor:pointer">Verstanden</button>`;
        warnEl.querySelector('button').addEventListener('click', () => { warnClosed = true; renderWarn(); });
    }
    function setBoardState(state) {
        if (!state || state === boardState) return;
        boardState = state;
        warnClosed = false;
        if (state === 'running') renderChip('Autodarts aktiv', 'live');
        else renderChip(state === 'offline' ? 'Autodarts nicht verbunden' : 'Autodarts gestoppt', 'error');
        renderWarn();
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
                if (row.kind === 'status') { setBoardState(row.ad_name); return; }
                if (paused) return;

                if (row.kind === 'takeout') {
                    if (typeof onTakeout === 'function') onTakeout();
                    return;
                }
                if (row.kind && row.kind !== 'dart') return;
                setBoardState('running'); // a dart arrived, so the board is running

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
                if (status === 'SUBSCRIBED') renderChip(boardState === 'running' ? 'Autodarts aktiv' : 'Autodarts gestoppt', boardState === 'running' ? 'live' : 'error');
                else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') renderChip('Autodarts getrennt', 'error');
            });

        // the last known board state (the bridge only reports changes)
        supa.from('autodarts_throws').select('ad_name')
            .eq('player_id', playerId).eq('kind', 'status')
            .order('id', { ascending: false }).limit(1)
            .then(({ data: last }) => { if (last && last[0] && boardState === 'running') setBoardState(last[0].ad_name); }, () => {});

        return {
            stop() {
                if (channel) supa.removeChannel(channel);
                channel = null;
                if (chipEl) chipEl.remove();
                chipEl = null;
                if (warnEl) warnEl.remove();
                warnEl = null;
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
