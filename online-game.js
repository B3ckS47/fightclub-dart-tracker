// ── ONLINE MODE (two devices, one throw each) ──
// Shared by game.html (sending/playing an invite) and index.html (discovering
// and accepting one). Polling-based, same philosophy as spectator.html/
// live_game — no Realtime/websockets needed for a game this slow-paced.

function _escHtmlOnline(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ── SETUP SCREEN: sending an invite (game.html) ──
let _inviteId        = null;
let _invitePollTimer = null;

async function sendOnlineInvite() {
    const raw = fcGetUser();
    const me  = raw ? JSON.parse(raw) : null;
    if (!me || !me.player_id) { await showAlert('Kein Profil verknüpft', 'Dein Konto ist mit keinem Spieler-Profil verknüpft.'); return; }
    if (!selectedOnlineInviteeName) { await showAlert('Kein Mitglied ausgewählt', 'Bitte ein Mitglied zum Einladen auswählen.'); return; }

    const myPlayer      = players.find(p => p.id === me.player_id);
    const inviteePlayer = players.find(p => p.name === selectedOnlineInviteeName);
    if (!myPlayer || !inviteePlayer) { await showAlert('Fehler', 'Spielerprofil nicht gefunden.'); return; }

    const { data: inviteeUser, error: userErr } = await supa
        .from('app_users')
        .select('id')
        .eq('player_id', inviteePlayer.id)
        .single();
    if (userErr || !inviteeUser) { await showAlert('Fehler', `${selectedOnlineInviteeName} hat kein Benutzerkonto.`); return; }

    const startVal  = parseInt(document.getElementById('start-score-select').value);
    const legTarget = parseInt(document.getElementById('legs-to-win-select').value);
    const mode      = document.getElementById('checkout-mode-select').value;

    const { data: row, error } = await supa.from('online_games').insert([{
        inviter_user_id:   me.id,
        invitee_user_id:   inviteeUser.id,
        inviter_player_id: myPlayer.id,
        invitee_player_id: inviteePlayer.id,
        inviter_name:      myPlayer.name,
        invitee_name:      inviteePlayer.name,
        status:            'pending',
        start_score:       startVal,
        checkout_mode:     mode,
        target_legs:       legTarget
    }]).select('*').single();

    if (error || !row) { await showAlert('Fehler', 'Einladung konnte nicht gesendet werden.'); console.error(error); return; }

    _inviteId = row.id;
    showOnlineWaitingPanel(inviteePlayer.name);
    startInvitePolling(row.id);
}

function showOnlineWaitingPanel(inviteeName) {
    document.getElementById('online-invite-picker').style.display = 'none';
    document.getElementById('online-waiting-panel').style.display = 'block';
    document.getElementById('online-waiting-text').textContent = `Warte auf Antwort von ${inviteeName}…`;
    document.getElementById('start-game-btn').style.display = 'none';
}

function hideOnlineWaitingPanel() {
    const picker = document.getElementById('online-invite-picker');
    const panel  = document.getElementById('online-waiting-panel');
    const btn    = document.getElementById('start-game-btn');
    if (picker) picker.style.display = '';
    if (panel)  panel.style.display  = 'none';
    if (btn)    btn.style.display    = '';
}

function startInvitePolling(id) {
    _inviteId = id;
    stopInvitePolling();
    _invitePollTimer = setInterval(async () => {
        const { data } = await supa.from('online_games').select('*').eq('id', _inviteId).single();
        if (!data) return;

        if (data.status === 'active') {
            stopInvitePolling();
            hideOnlineWaitingPanel();
            const raw = fcGetUser();
            const me  = raw ? JSON.parse(raw) : null;
            await startOnlineGameFromRow(data, me);
        } else if (data.status === 'declined') {
            stopInvitePolling();
            hideOnlineWaitingPanel();
            await showAlert('Einladung abgelehnt', `${data.invitee_name} hat die Einladung abgelehnt.`);
        }
    }, 3000);
}

function stopInvitePolling() {
    if (_invitePollTimer) { clearInterval(_invitePollTimer); _invitePollTimer = null; }
}

async function cancelOnlineInvite() {
    stopInvitePolling();
    if (_inviteId) {
        try { await supa.from('online_games').update({ status: 'cancelled' }).eq('id', _inviteId).eq('status', 'pending'); }
        catch(e) { console.error('Cancel invite error:', e); }
    }
    _inviteId = null;
    hideOnlineWaitingPanel();
}

// ── ENTRY POINT: game.html?online_game_id=<id> ──
// Covers three cases with one code path: the invitee accepting for the first
// time (status 'pending'), the inviter's own tab noticing acceptance (handled
// via startInvitePolling above, not this function), and resuming an
// already-active game after a reload/crash (status 'active').
async function startOnlineGameFromUrl(onlineId) {
    const raw = fcGetUser();
    const me  = raw ? JSON.parse(raw) : null;
    if (!me) { window.location.href = 'index.html'; return; }

    const { data: row, error } = await supa.from('online_games').select('*').eq('id', onlineId).single();
    if (error || !row) {
        await showAlert('Einladung nicht gefunden', 'Diese Online-Einladung existiert nicht mehr.');
        window.location.href = 'index.html';
        return;
    }

    if (row.status === 'declined' || row.status === 'cancelled') {
        await showAlert('Einladung nicht mehr gültig', 'Diese Einladung wurde abgelehnt oder zurückgezogen.');
        window.location.href = 'index.html';
        return;
    }
    if (row.status === 'finished' || row.status === 'abandoned') {
        await showAlert('Spiel beendet', 'Dieses Online-Spiel ist bereits beendet.');
        window.location.href = 'index.html';
        return;
    }
    if (row.status === 'timed_out') {
        await showAlert('Spiel abgelaufen', 'Dieses Online-Spiel wurde wegen Inaktivität automatisch beendet.');
        window.location.href = 'index.html';
        return;
    }

    if (row.status === 'pending') {
        if (row.invitee_user_id !== me.id) { window.location.href = 'index.html'; return; }

        if (players.length === 0) { try { await fetchPlayers(); } catch(e) {} }

        // Bull Out is decided exactly once, right here, by the device that
        // transitions the invite to 'active' — both devices then just play
        // back the same reveal animation toward this predetermined result.
        const legStarter = Math.random() < 0.5 ? 0 : 1;
        const initialState = {
            gameType:      'singles',
            pNames:        [row.inviter_name, row.invitee_name],
            startScore:    row.start_score,
            scores:        [row.start_score, row.start_score],
            history:       [[], []],
            legScore:      [0, 0],
            targetLegs:    row.target_legs,
            legStarter:    legStarter,
            currentIdx:    legStarter,
            mode:          row.checkout_mode,
            teamPlayers:   [[row.inviter_name], [row.invitee_name]],
            teamPlayerIdx: [0, 0],
            stats:         [makePlayerStats(), makePlayerStats()],
            lastMove:      null
        };

        const { data: updated, error: updErr } = await supa.from('online_games')
            .update({ status: 'active', game_state: initialState, version: 1, responded_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq('id', onlineId)
            .eq('status', 'pending') // optimistic lock — guards against a double-accept race
            .select('*')
            .single();

        if (updErr || !updated) {
            // Lost the race — reload the row and fall through to the 'active' handling below
            const { data: fresh } = await supa.from('online_games').select('*').eq('id', onlineId).single();
            if (!fresh) { window.location.href = 'index.html'; return; }
            await startOnlineGameFromRow(fresh, me);
            return;
        }
        await startOnlineGameFromRow(updated, me);
        return;
    }

    // status === 'active'
    await startOnlineGameFromRow(row, me);
}

// ── IN-GAME SYNC (polling) ──
let _onlinePollTimer = null;

function startOnlinePolling() {
    stopOnlinePolling();
    _onlinePollTimer = setInterval(pollOnlineGame, 3000);
}

function stopOnlinePolling() {
    if (_onlinePollTimer) { clearInterval(_onlinePollTimer); _onlinePollTimer = null; }
}

const ONLINE_PRESENCE_TIMEOUT_MS = 12000; // ~4 missed poll ticks before the opponent counts as "offline"

async function pollOnlineGame() {
    if (!gameState.onlineGameId) return;
    const { data } = await supa
        .from('online_games')
        .select('version,status,game_state,last_reaction,inviter_last_seen,invitee_last_seen')
        .eq('id', gameState.onlineGameId)
        .single();
    if (!data) return;

    if (data.status === 'abandoned' || data.status === 'cancelled' || data.status === 'timed_out') {
        stopOnlinePolling();
        gameState.onlineGameId = null; // already gone server-side — doExitGame() must not write to it again
        const msg = data.status === 'timed_out'
            ? 'Das Spiel wurde nach 60 Minuten ohne Eingabe automatisch beendet.'
            : 'Dein Gegner hat das Spiel verlassen.';
        await showAlert('Spiel beendet', msg);
        doExitGame();
        return;
    }

    // Presence dot: bump my own heartbeat (fire-and-forget — a missed one
    // just delays detection by a poll cycle, harmless) and check whether the
    // opponent's last heartbeat is still fresh.
    const myColumn = gameState.onlineMyTeamIdx === 0 ? 'inviter_last_seen' : 'invitee_last_seen';
    supa.from('online_games').update({ [myColumn]: new Date().toISOString() })
        .eq('id', gameState.onlineGameId).then(() => {}).catch(() => {});

    const opponentTs = gameState.onlineMyTeamIdx === 0 ? data.invitee_last_seen : data.inviter_last_seen;
    const opponentOnline = !!opponentTs && (Date.now() - new Date(opponentTs).getTime()) < ONLINE_PRESENCE_TIMEOUT_MS;
    const opponentSlot = gameState.onlineMyTeamIdx === 0 ? 2 : 1;
    const opponentNameEl = document.getElementById(`p${opponentSlot}-name-display`);
    if (opponentNameEl) opponentNameEl.classList.toggle('player-name--online', opponentOnline);

    // Emoji reactions have nothing to do with move sync — checked regardless
    // of whether the move version advanced this tick.
    const reaction = data.last_reaction;
    if (reaction && reaction.ts > gameState.onlineLastReactionTs) {
        gameState.onlineLastReactionTs = reaction.ts;
        if (reaction.teamIdx !== gameState.onlineMyTeamIdx) {
            showOnlineReactionPopup(reaction.emoji, reaction.teamIdx);
        }
    }

    if (data.status === 'finished') { stopOnlinePolling(); return; }
    if (data.version <= gameState.onlineAppliedVersion) return;

    const lastMove = data.game_state && data.game_state.lastMove;
    gameState.onlineAppliedVersion = data.version;
    if (!lastMove || lastMove.teamIdx === gameState.onlineMyTeamIdx) return; // my own move echoed back, or nothing to replay

    _applyingRemoteOnlineMove = true;
    try {
        gameState.currentIdx = lastMove.teamIdx;
        quickScore(lastMove.pts);
    } finally {
        _applyingRemoteOnlineMove = false;
    }
}

// Pushes only the last throw's delta — the receiving device replays it
// through the exact same quickScore()/submitTurn() pipeline, so bust
// detection, leg/match transitions and avatars all "just work" identically
// on both sides without any extra sync logic.
async function pushOnlineState(pts, teamIdx) {
    if (!gameState.onlineGameId) return;
    const snapshot = {
        gameType:      gameState.gameType,
        pNames:        gameState.pNames,
        startScore:    gameState.startScore,
        scores:        gameState.scores,
        history:       gameState.history,
        legScore:      gameState.legScore,
        targetLegs:    gameState.targetLegs,
        legStarter:    gameState.legStarter,
        currentIdx:    gameState.currentIdx,
        mode:          gameState.mode,
        teamPlayers:   gameState.teamPlayers,
        teamPlayerIdx: gameState.teamPlayerIdx,
        stats:         gameState.stats,
        lastMove:      { pts, teamIdx }
    };
    const nextVersion = gameState.onlineAppliedVersion + 1;
    try {
        const { data, error } = await supa.from('online_games')
            .update({ game_state: snapshot, version: nextVersion, updated_at: new Date().toISOString() })
            .eq('id', gameState.onlineGameId)
            .eq('version', gameState.onlineAppliedVersion) // optimistic lock
            .select('version')
            .single();
        if (error || !data) { console.warn('[Online] push conflict — next poll will reconcile'); return; }
        gameState.onlineAppliedVersion = nextVersion;
    } catch(e) { console.error('Online push error:', e); }
}

// ── EMOJI QUICK-REACTIONS ──
// Independent of the move/version sync in pushOnlineState()/pollOnlineGame()
// above — a reaction can happen at any time, not just on your turn, so it
// lives in its own column instead of piggybacking on game_state/version.
const REACTION_COOLDOWN_MS = 5000;
let _lastReactionSentAt = 0;

async function sendOnlineReaction(emoji) {
    if (!gameState.onlineGameId) return;
    const now = Date.now();
    if (now - _lastReactionSentAt < REACTION_COOLDOWN_MS) return; // spam guard

    _lastReactionSentAt = now;
    setReactionBarCooldown(true);
    setTimeout(() => setReactionBarCooldown(false), REACTION_COOLDOWN_MS);

    gameState.onlineLastReactionTs = now; // don't re-show our own reaction when the next poll echoes it back
    showOnlineReactionPopup(emoji, gameState.onlineMyTeamIdx); // instant local feedback, don't wait for the round trip

    try {
        await supa.from('online_games')
            .update({ last_reaction: { emoji, teamIdx: gameState.onlineMyTeamIdx, ts: now } })
            .eq('id', gameState.onlineGameId);
    } catch(e) { console.error('Reaction send error:', e); }
}

function setReactionBarCooldown(active) {
    const bar = document.getElementById('online-reaction-bar');
    if (!bar) return;
    bar.classList.toggle('online-reaction-bar--cooldown', active);
    bar.querySelectorAll('.reaction-btn').forEach(btn => { btn.disabled = active; });
}

// Emoji "rain" — a shower of the sent emoji drifts down across the screen.
// Experiment: pointer-events:none on the container means it never blocks or
// steals focus from the numpad, even while it's raining mid-throw.
function showOnlineReactionPopup(emoji, teamIdx) {
    const container = document.createElement('div');
    container.className = 'online-reaction-rain';
    document.body.appendChild(container);

    const PARTICLE_COUNT = 16;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const span = document.createElement('span');
        span.className = 'online-reaction-rain-particle';
        span.textContent = emoji;

        const duration = 2.6 + Math.random() * 1.6; // s
        const delay    = Math.random() * 0.9;        // s — staggers the spawn instead of one single burst
        const size     = 1.4 + Math.random() * 1.6;  // rem
        const drift    = (Math.random() - 0.5) * 120; // px sideways sway while falling
        const spin     = (Math.random() - 0.5) * 360; // deg tumble

        span.style.left               = (Math.random() * 100) + 'vw';
        span.style.fontSize           = size + 'rem';
        span.style.animationDuration  = duration + 's';
        span.style.animationDelay     = delay + 's';
        span.style.setProperty('--drift', drift + 'px');
        span.style.setProperty('--spin', spin + 'deg');
        container.appendChild(span);
    }

    setTimeout(() => container.remove(), 5200); // covers the longest particle's delay+duration with margin
}

// ── STARTSEITE (index.html): discover invites + resume active games ──
async function loadPendingInvites() {
    const raw = fcGetUser();
    const me  = raw ? JSON.parse(raw) : null;
    if (!me) return;

    document.querySelectorAll('.online-invite-card').forEach(c => c.remove());

    const { data } = await supa.from('online_games')
        .select('id, inviter_name, created_at')
        .eq('invitee_user_id', me.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
    if (!data || data.length === 0) return;

    const wrapper   = document.querySelector('.menu-wrapper');
    const schedCard = document.getElementById('next-appt-card');
    if (!wrapper) return;

    data.forEach(row => {
        const card = document.createElement('div');
        card.className = 'next-appt-card online-invite-card';
        card.innerHTML = `
            <div class="next-appt-row">
                <div class="next-appt-left">
                    <span class="appt-type-badge" style="background:rgba(96,165,250,0.15); color:#60a5fa;">Online</span>
                    <div class="next-appt-title">🎮 ${_escHtmlOnline(row.inviter_name)} lädt dich zu einem Spiel ein</div>
                </div>
                <div class="online-invite-actions">
                    <button type="button" class="btn btn-primary" data-action="accept">Annehmen</button>
                    <button type="button" class="btn" style="background:var(--bg-element); color:var(--red); border:1px solid var(--red);" data-action="decline">Ablehnen</button>
                </div>
            </div>`;
        card.querySelector('[data-action="accept"]').addEventListener('click', () => acceptOnlineInvite(row.id));
        card.querySelector('[data-action="decline"]').addEventListener('click', () => declineOnlineInvite(row.id, card));
        wrapper.insertBefore(card, schedCard);
    });
}

function acceptOnlineInvite(id) {
    window.location.href = `game.html?online_game_id=${encodeURIComponent(id)}`;
}

async function declineOnlineInvite(id, cardEl) {
    try {
        await supa.from('online_games')
            .update({ status: 'declined', responded_at: new Date().toISOString() })
            .eq('id', id).eq('status', 'pending');
    } catch(e) { console.error('Decline invite error:', e); }
    if (cardEl) cardEl.remove();
}

async function loadActiveOnlineGame() {
    const raw = fcGetUser();
    const me  = raw ? JSON.parse(raw) : null;
    if (!me) return;

    document.querySelectorAll('.online-resume-card').forEach(c => c.remove());

    const { data } = await supa.from('online_games')
        .select('id, inviter_user_id, invitee_user_id, inviter_name, invitee_name')
        .eq('status', 'active')
        .or(`inviter_user_id.eq.${me.id},invitee_user_id.eq.${me.id}`)
        .order('updated_at', { ascending: false })
        .limit(1);
    if (!data || data.length === 0) return;

    const row           = data[0];
    const opponentName  = row.inviter_user_id === me.id ? row.invitee_name : row.inviter_name;
    const wrapper        = document.querySelector('.menu-wrapper');
    const schedCard      = document.getElementById('next-appt-card');
    if (!wrapper) return;

    const card = document.createElement('a');
    card.href      = `game.html?online_game_id=${encodeURIComponent(row.id)}`;
    card.className = 'next-appt-card live-game-card online-resume-card';
    card.innerHTML = `
        <div class="next-appt-row">
            <div class="live-teaser-left">
                <span class="live-teaser-badge">Online</span>
                <div class="live-teaser-names">Laufendes Spiel gegen ${_escHtmlOnline(opponentName)}</div>
            </div>
            <div class="next-appt-arrow">»</div>
        </div>`;
    wrapper.insertBefore(card, schedCard);
}

// Best-effort housekeeping — old finished/declined/abandoned/timed-out rows
// have no further use. Runs opportunistically whenever the Startseite loads
// (separate from the pg_cron job that actually closes stale 'active' games —
// see the SQL given to the user for that).
async function cleanupOldOnlineGames() {
    const cutoff = new Date(Date.now() - 48 * 3600 * 1000).toISOString();
    try {
        await supa.from('online_games')
            .delete()
            .in('status', ['declined', 'cancelled', 'finished', 'abandoned', 'timed_out'])
            .lt('updated_at', cutoff);
    } catch(e) { /* best-effort — ignore */ }
}

// ── APP-WIDE PRESENCE HEARTBEAT ──
// Powers the "recently active" dot in the Online-mode invite picker
// (renderOnlineMemberList() in ui-manager-game.js). Writes app_users.last_seen
// every 60s for as long as this page is open — game.html or index.html,
// wherever a logged-in member happens to be browsing.
let _presenceHeartbeatTimer = null;

function startGlobalPresenceHeartbeat() {
    if (_presenceHeartbeatTimer) return; // already running
    if (typeof supa === 'undefined') return; // not defined yet on this page — the caller retries later
    const raw = fcGetUser();
    const me  = raw ? JSON.parse(raw) : null;
    if (!me) return;

    // only while the page can be seen (a background tab or a locked phone is
    // not "online" and would otherwise write to the database every minute);
    // coming back to the page reports at once
    const beat = () => {
        if (document.visibilityState !== 'visible') return;
        supa.from('app_users').update({ last_seen: new Date().toISOString() }).eq('id', me.id)
            .then(() => {}).catch(() => {});
    };
    beat();
    _presenceHeartbeatTimer = setInterval(beat, 60000);
    document.addEventListener('visibilitychange', beat);
}

// Safe to call unconditionally at load time: on game.html, supa (from
// database.js) is already defined by the time this script runs, so it starts
// immediately. On index.html, supa isn't defined until the inline login
// script further down runs showMenu() — that call site invokes this again,
// and the _presenceHeartbeatTimer guard above makes the repeat call a no-op
// everywhere it isn't actually needed.
startGlobalPresenceHeartbeat();
