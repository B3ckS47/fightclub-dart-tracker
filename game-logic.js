// ── TOURNAMENT INTEGRATION ──
// Tournament parameters, result saving and bracket advancing live in tournament-logic.js
// (loaded before this file).

// Called directly when coming from a tournament (skip_setup=1)
async function startGameFromTournament() {
    const p1        = _urlParams.get('p1');
    const p2        = _urlParams.get('p2');
    const startVal  = parseInt(_urlParams.get('start_score')) || 501;
    const legTarget = parseInt(_urlParams.get('legs'))        || 2;
    const mode      = _urlParams.get('checkout')             || 'double';
    const gameType  = _urlParams.get('game_type')            || 'singles';

    if (!p1 || !p2) return;

    gameState.gameType    = gameType;
    if (gameType === 'singles') {
        gameState.pNames      = [p1, p2];
        gameState.teamPlayers = [[p1], [p2]];
        gameState.stats       = [makePlayerStats(), makePlayerStats()];
    } else {
        const t1 = p1.split(' & ');
        const t2 = p2.split(' & ');
        gameState.pNames      = [p1, p2];
        gameState.teamPlayers = [t1, t2];
        gameState.stats       = [makePlayerStats(), makePlayerStats(), makePlayerStats(), makePlayerStats()];
    }

    gameState.startScore    = startVal;
    gameState.scores        = [startVal, startVal];
    gameState.history       = [[], []];
    gameState.legScore      = [0, 0];
    gameState.visitLog      = [];   // every visit of the match, for the game details (saveGameDetails)
    gameState.legWinners    = [];
    gameState.targetLegs    = legTarget;
    gameState.legStarter    = 0;
    gameState.currentIdx    = 0;
    gameState.teamPlayerIdx = [0, 0];
    gameState.mode          = mode;
    gameState.isOfficial    = _isOfficial;

    // Keep the (hidden) setup dropdown in sync so any DOM reads stay consistent
    const startSelect = document.getElementById('start-score-select');
    if (startSelect) startSelect.value = String(startVal);
    gameState.logs          = [];
    gameState.bull          = null;   // Doppel: wer am Bull war (doubles.js)
    gameState.legOrder      = [];
    gameState.ausbullenActive = true;

    document.getElementById('nav-setup').style.display       = 'none';
    document.getElementById('nav-game-active').style.display = 'block';
    document.getElementById('setup-view').style.display      = 'none';
    document.getElementById('active-game-view').style.display = '';
    document.getElementById('active-game-view').classList.add('game-active');
    refreshDisplay();

    // VS intro doubles as starter selection — tap a picture to begin
    await showVsIntro();
}
// ── AUTO-FINE CONSTANTS (IDs from fines_reasons table) ──
const FINE_REASONS = {
    twentySix:    { id: '5183d5de-bad5-4f7c-8703-b0bc89ae6818', name: '26',                 amount: 0.30 },
    ausbullen:    { id: '28d2102b-e892-4366-8580-f752e81c8507', name: 'Sieger ausbullen',   amount: 1.00 },
    schnapszahl:  { id: '30edf2dd-5feb-4f8b-a2dc-566a496484ae', name: 'Schnapszahl stellen',amount: 0.20 }
};

const SCHNAPSZAHLEN = new Set([11,22,33,44,55,66,77,88,99,111,222,333,444,555]);

// Insert a fine row silently — looks up player UUID by name, returns inserted ID
async function insertFine(playerName, reason) {
    const player = players.find(p => p.name === playerName);
    if (!player) return null;
    try {
        const { data } = await fcFines.insert([{
            player_id:  player.id,
            amount:     reason.amount,
            type:       'fine',
            reason:     reason.name,
            note:       null,
            created_by: 'system'
        }]);
        return data && data.length ? data[0] : null;
    } catch(e) { console.error('Fine insert error:', e); return null; }
}

// ── LIVE GAME STATE ──
const _liveUser = JSON.parse(sessionStorage.getItem('fc47_user') || '{}');
const _liveId   = _liveUser.id   || 'current';
const _liveRole = _liveUser.role || '';

async function pushLiveState() {
    if (!gameState.isOfficial) return;
    try {
        await fcDb.from('live_game').upsert({
            id:         _liveId,
            role:       _liveRole,
            state:      {
                pNames:        gameState.pNames,
                scores:        gameState.scores,
                legScore:      gameState.legScore,
                targetLegs:    gameState.targetLegs,
                currentIdx:    gameState.currentIdx,
                startScore:    gameState.startScore,
                mode:          gameState.mode,
                tournId:       typeof _tournId !== 'undefined' && _tournId ? _tournId : null,
                gameType:      gameState.gameType,
                teamPlayers:   gameState.teamPlayers,
                teamPlayerIdx: gameState.teamPlayerIdx,
                history:       gameState.history,
                liveAvgs:      [0, 1].map(i => {
                    let pts = 0, darts = 0;
                    if (gameState.gameType === 'singles') {
                        pts = gameState.stats[i].totalPoints;
                        darts = gameState.stats[i].dartsThrown;
                    } else {
                        const b = i === 0 ? 0 : 2;
                        pts = gameState.stats[b].totalPoints + gameState.stats[b+1].totalPoints;
                        darts = gameState.stats[b].dartsThrown + gameState.stats[b+1].dartsThrown;
                    }
                    return darts > 0 ? parseFloat((pts / (darts / 3)).toFixed(2)) : null;
                })
            },
            updated_at: new Date().toISOString()
        });
    } catch(e) { console.error('Live state push error:', e); }
}

async function clearLiveState() {
    try {
        await fcDb.from('live_game').upsert({ id: _liveId, role: _liveRole, state: null, updated_at: new Date().toISOString() });
    } catch(e) { console.error('Live state clear error:', e); }
}

// ── TOAST ──
let toastQueue = [];
let toastRunning = false;

function showToast(message) {
    toastQueue.push(message);
    if (!toastRunning) processToastQueue();
}

function processToastQueue() {
    if (toastQueue.length === 0) { toastRunning = false; return; }
    toastRunning = true;
    const msg = toastQueue.shift();

    const el = document.createElement('div');
    el.className   = 'fine-toast';
    el.textContent = msg;
    document.body.appendChild(el);

    // Trigger animation
    requestAnimationFrame(() => el.classList.add('fine-toast--visible'));

    setTimeout(() => {
        el.classList.remove('fine-toast--visible');
        setTimeout(() => { el.remove(); processToastQueue(); }, 350);
    }, 2800);
}

// ── HELPERS ──
function makePlayerStats() {
    return {
        oneEighties:   0,
        twentySixes:   0,
        totalPoints:   0,
        dartsThrown:   0,
        pointsPre170:  0,
        dartsPre170:   0,
        dartsToClose:  0,
        isBelow170:    false,
        highScore:     0,        // highest single visit
        highFinish:    0,        // highest finishing visit
        highFinishes:  0,        // number of finishes >= HIGH_FINISH_MIN (saved as game_history.high_finishes)
        dartsPerLeg:   [],       // darts thrown per leg won (cumulative, for undo)
        avgPerLeg:     [],       // avg per individual leg won [{ avg, darts }]
        legPoints:     0,        // points scored in current leg
        legDarts:      0,        // darts thrown in current leg
        // counted from the visit totals (game_history: scores_60 … checkout_chances)
        scores60:      0,        // visits of 60–99
        scores100:     0,        // visits of 100–139
        scores140:     0,        // visits of 140–179 (180 is oneEighties)
        first9Points:  0,        // points of the first three visits of every leg
        first9Darts:   0,
        bestLegVisits: 0,        // fewest visits in a leg won (0 = no leg won yet)
        checkoutChances: 0       // visits started on a score that can be finished with three darts
    };
}

// Can this rest be finished in one visit? Double out: 2–170 without the bogey
// numbers, single out: 1–180 without the scores three darts cannot reach.
const NO_FINISH_DOUBLE = new Set([169, 168, 166, 165, 163, 162, 159]);
const NO_FINISH_SINGLE = new Set([179, 178, 176, 175, 173, 172, 169, 166, 163]);
function isFinishable(rest, mode) {
    if (mode === 'double') return rest >= 2 && rest <= 170 && !NO_FINISH_DOUBLE.has(rest);
    return rest >= 1 && rest <= 180 && !NO_FINISH_SINGLE.has(rest);
}

// A finish of at least this many points counts as a "High Finish" (club points + profile)
const HIGH_FINISH_MIN = 100;

// 180 / High Finish celebration (game-effects.js). Never allowed to disturb scoring.
function celebrate(kind, name, points) {
    try {
        if (window.gameFx) window.gameFx[kind](name, points);
        showToast(kind === 'celebrate180' ? `🎯 ${name}: 180!` : `🏆 ${name}: High Finish ${points}!`);
    } catch (e) { console.error('Effect error:', e); }
}

// Index into gameState.stats of the player of `teamIdx` who is currently throwing
function statsIdxOf(teamIdx) {
    return gameState.gameType === 'singles'
        ? teamIdx
        : teamIdx === 0 ? gameState.teamPlayerIdx[0] : 2 + gameState.teamPlayerIdx[1];
}

// Closes the running leg's bookkeeping for both sides: records each side's average
// for the leg, then resets the per-leg counters and the "below 170" marker so the
// next leg starts clean (otherwise Ø bis 170 / Closing Darts drift from leg 2 on).
// winnerStatsIdx is passed in because in doubles the rotation has not happened yet.
function closeLegStats(winnerTeamIdx, winnerStatsIdx) {
    if (gameState.gameType === 'doubles') {
        // both partners get the team's leg average, so the lists stay aligned by leg
        [0, 1].forEach(team => {
            const pair  = [gameState.stats[team * 2], gameState.stats[team * 2 + 1]];
            const pts   = pair[0].legPoints + pair[1].legPoints;
            const darts = pair[0].legDarts + pair[1].legDarts;
            const avg   = darts > 0 ? parseFloat((pts / (darts / 3)).toFixed(2)) : 0;
            pair.forEach(s => s.avgPerLeg.push({ avg, darts: s.legDarts, won: team === winnerTeamIdx }));
        });
    } else {
        const loserStatsIdx = statsIdxOf(winnerTeamIdx === 0 ? 1 : 0);
        [[winnerStatsIdx, true], [loserStatsIdx, false]].forEach(([idx, won]) => {
            const s = gameState.stats[idx];
            const avg = s.legDarts > 0 ? parseFloat((s.legPoints / (s.legDarts / 3)).toFixed(2)) : 0;
            s.avgPerLeg.push({ avg, darts: s.legDarts, won });
        });
    }
    gameState.stats.forEach(s => { s.legPoints = 0; s.legDarts = 0; s.isBelow170 = false; });
}

// Rows written when a match ends (game_history / training_results). If the final throw
// is undone from the result popup they are deleted again — otherwise finishing the
// match a second time would save it twice and double-count every stat.
let _savedMatchRows = [];  // [{ table, ids, done }]

async function saveOfficialMatch() {
    try {
        const ids = await saveMatchToSupabase();
        _savedMatchRows.push({ table: 'game_history', ids: ids || [], done: Promise.resolve() });
    } catch (e) { console.error(e); }
}

// Doppel: eine Zeile je Spieler in doubles_history (sql/doppel-statistik.sql),
// getrennt von der Einzelstatistik
async function saveDoublesMatch() {
    try {
        const ids = await saveDoublesMatchToSupabase();
        if (ids.length) _savedMatchRows.push({ table: 'doubles_history', ids, done: Promise.resolve() });
    } catch (e) { console.error(e); }
}

async function deleteSavedMatchRows() {
    const rows = _savedMatchRows;
    _savedMatchRows = [];
    for (const r of rows) {
        await r.done;
        if (r.table === 'game_details') {
            for (const id of r.ids) {
                const { error } = await supa.rpc('game_details_delete', { p_token: window.fcToken(), p_id: id });
                if (error) console.error('Undo: could not remove the game details:', error.message);
            }
            continue;
        }
        if (r.table === 'doubles_history') {
            const { error } = await supa.rpc('doubles_history_delete', { p_token: window.fcToken(), p_ids: r.ids });
            if (error) console.error('Undo: could not remove the doubles rows:', error.message);
            continue;
        }
        if (r.ids.length > 0) {
            const { error } = await fcDb.from(r.table).delete().in('id', r.ids);
            if (error) console.error('Undo: could not remove saved match rows:', error.message);
        }
    }
}

// ── TRAINING MODE (vs. bot) ──
const BOT_ICON = '🤖'; // every bot display name starts with this — used to detect the bot side in vsAvatarHtml()
// the bot's own profile picture; without the file the icon stands in
const BOT_IMG = 'img/bot.jpg';
const botImgHtml = fallback => `<img src="${BOT_IMG}" alt="" onerror="this.replaceWith(document.createTextNode('${fallback}'))">`;
let pendingBotTurnTimer = null; // setTimeout handle — kept OUTSIDE gameState (not JSON-serializable, not part of undo)

// Separate, isolated save path into training_results (game:'bot') — completely
// independent from saveMatchToSupabase()/game_history. Fire-and-forget so a
// Supabase hiccup here can never delay or break the real match-end flow.
// Reads gameState synchronously before the first await inside the async IIFE,
// so a rematch (startGame() resetting gameState.stats) can't race the snapshot.
function saveBotTrainingResult(winnerTeamIdx) {
    if (gameState.opponentType !== 'bot' || !gameState.botPlayerId) return;
    const s   = gameState.stats[0]; // bot training is always singles, player is always index 0
    const avg = s.dartsThrown > 0 ? (s.totalPoints / (s.dartsThrown / 3)) : 0;
    const row = {
        player_id: gameState.botPlayerId,
        game:      'bot',
        score:     Math.round(avg * 100), // Ø×100 as an integer; meta.avg holds the real value
        meta: {
            avg:             parseFloat(avg.toFixed(2)),
            win:             winnerTeamIdx === 0,
            legsWon:         gameState.legScore[0],
            legsLost:        gameState.legScore[1],
            oneEighties:     s.oneEighties,
            highFinish:      s.highFinish,
            dartsThrown:     s.dartsThrown,
            botTargetAvg:    gameState.botTargetAvg,
            botStrengthMode: gameState.botStrengthMode
        }
    };
    const saved = { table: 'training_results', ids: [], done: null };
    saved.done = (async () => {
        try {
            const { data, error } = await fcDb.from('training_results').insert([row]).select('id');
            if (error) throw error;
            saved.ids = (data || []).map(r => r.id);
        } catch (e) { console.error('Bot training save error:', e); }
    })();
    _savedMatchRows.push(saved);
}

// Every visit of a finished match with the darts' positions from Autodarts,
// one row in game_details (sql/spieldetails.sql): the heatmaps and the game
// details page read it. Singles only, not online (each device only knows its
// own darts). Waits for the game_history / training_results rows so the
// details can point at them. Without the table nothing happens.
function gameDetailsData(winnerTeamIdx) {
    const r1 = n => Math.round(n * 1000) / 1000;
    const st = i => {
        const s = gameState.stats[i] || {};
        return {
            avg:   s.dartsThrown > 0 ? +(s.totalPoints / (s.dartsThrown / 3)).toFixed(2) : 0,
            f9:    s.first9Darts > 0 ? +(s.first9Points / (s.first9Darts / 3)).toFixed(2) : null,
            coTry: s.checkoutChances || 0,
            coHit: (gameState.visitLog || []).filter(v => v.s === i && v.r === 0).length,
            hf:    s.highFinish || 0,
            t100:  (s.scores100 || 0) + (s.scores140 || 0) + (s.oneEighties || 0),
            t180:  s.oneEighties || 0,
            darts: s.dartsThrown || 0
        };
    };
    const pid = n => { const p = (typeof players !== 'undefined' ? players : []).find(x => x.name === n); return p ? String(p.id) : null; };
    const pids = [0, 1].map(i => gameState.opponentType === 'bot' && i === 1 ? null
        : gameState.opponentType === 'bot' && i === 0 && gameState.botPlayerId ? String(gameState.botPlayerId)
        : pid(gameState.pNames[i]));
    const visits = (gameState.visitLog || []).map(v => [v.l, v.s, v.p, v.r,
        Array.isArray(v.d) ? v.d.map(d => [typeof d.x === 'number' ? r1(d.x) : null, typeof d.y === 'number' ? r1(d.y) : null, d.name || '']) : null]);
    const hasDarts = visits.some(v => v[4] && v[4].some(d => d[0] !== null && d[1] !== null));
    return {
        pids, hasDarts,
        data: {
            v: 1, start: gameState.startScore, mode: gameState.mode, legsTarget: gameState.targetLegs,
            names: gameState.pNames.slice(), pids, winner: winnerTeamIdx,
            legs: gameState.legScore.slice(), legWinners: (gameState.legWinners || []).slice(),
            stats: [st(0), st(1)],
            // the tournament match this game was (tournament-logic.js), for the links from the tournament pages
            ...(typeof _tournMatchId !== 'undefined' && _tournMatchId ? { tm: String(_tournMatchId) } : {}),
            // [leg, side, points or 'B', rest after, darts [x, y, field] (x right, y up, 1 = outer edge of the double ring) or null]
            visits
        }
    };
}

function saveGameDetails(winnerTeamIdx) {
    if (gameState.gameType !== 'singles' || gameState.opponentType === 'online') return;
    if (!(gameState.visitLog || []).length || !window.fcToken) return;
    const kind = gameState.opponentType === 'bot' ? 'bot' : gameState.isOfficial ? 'official' : 'fun';
    const { pids, hasDarts, data } = gameDetailsData(winnerTeamIdx);
    window.fcLastGameDetails = null; // the details of this match, once saved (button in the result popup)
    _detailsFailed = false;
    const before = _savedMatchRows.slice(); // the rows of this match saved just now
    const saved = { table: 'game_details', ids: [], done: null };
    saved.done = (async () => {
        try {
            await Promise.all(before.map(r => r.done));
            const row = {
                kind, has_darts: hasDarts, data,
                player_ids: pids.filter(Boolean),
                history_ids: [].concat(...before.filter(r => r.table === 'game_history').map(r => r.ids.map(String))),
                training_id: (before.find(r => r.table === 'training_results' && r.ids.length) || { ids: [null] }).ids[0]
            };
            const { data: id, error } = await supa.rpc('game_details_save', { p_token: window.fcToken(), p_row: row });
            if (error) throw error;
            if (id != null) saved.ids = [id];
            window.fcLastGameDetails = { id, row };
            window.dispatchEvent(new CustomEvent('fc-game-details', { detail: { id } }));
        } catch (e) {
            console.warn('Spieldetails nicht gespeichert (sql/spieldetails.sql ausgeführt?):', e && e.message ? e.message : e);
            window.dispatchEvent(new CustomEvent('fc-game-details', { detail: { id: null, failed: true } }));
        }
    })();
    _savedMatchRows.push(saved);
}

// ── ONLINE MODE (two devices, one throw each) ──
let _applyingRemoteOnlineMove = false; // re-entrancy guard while replaying the opponent's move locally
let vsIntroTapDisabled = false;        // blocks pickStarter() during the automatic Bull-Out reveal

let gameState = {
    gameType: 'singles',
    isOfficial: true,
    opponentType: 'member',    // 'member' | 'bot' | 'online'
    botTargetAvg: null,        // bot's target 3-dart average, when opponentType === 'bot'
    botStrengthMode: null,     // 'custom' | 'member' — informational only
    botSourceMemberName: null, // mirrored member's name, when botStrengthMode === 'member'
    pNames: ["P1", "P2"],
    startScore: 501,
    scores: [501, 501],
    history: [[], []],
    legScore: [0, 0],
    targetLegs: 1,
    legStarter: 0,
    currentIdx: 0,
    mode: 'double',
    input: "",
    logs: [],
    teamPlayers: [["A","B"], ["X","Y"]],
    teamPlayerIdx: [0, 0],
    stats: [makePlayerStats(), makePlayerStats()],
    ausbullenActive: false,   // blocks input while modal is open
    onlineGameId: null,          // online_games.id, when opponentType === 'online'
    onlineMyTeamIdx: null,       // which team index (0/1) is "me" on this device
    onlineAppliedVersion: 0,     // highest online_games.version already applied locally
    onlineLastReactionTs: 0      // timestamp of the last emoji reaction already shown/sent
};

window.addEventListener('DOMContentLoaded', () => {
    // fetchPlayers is called by ui-manager-game.js
    recoverPendingTournamentResult().catch(e => console.error('[Tournament] Recovery error:', e));
});

// ── VS INTRO ANIMATION ──
function vsAvatarHtml(name) {
    if (name.startsWith(BOT_ICON)) {
        // Mirroring a member's strength: show THEIR photo/initials instead
        // of the generic bot icon — the "🤖 " name label already makes it
        // clear this is the bot.
        const memberObj = gameState.botSourceMemberName
            ? players.find(pl => pl.name === gameState.botSourceMemberName)
            : null;
        if (!memberObj) {
            return `<div class="vs-intro-avatar vs-intro-avatar--bot">${botImgHtml(BOT_ICON)}</div>`;
        }
        const inner = memberObj.avatar_url
            ? `<img src="${escHtml(memberObj.avatar_url)}" alt="">`
            : `<span>${escHtml(memberObj.name.slice(0, 2).toUpperCase())}</span>`;
        // No badge overlay — the "🤖 " name label already makes it clear this is the bot
        return `<div class="vs-intro-avatar vs-intro-avatar--bot">${inner}</div>`;
    }
    const p        = players.find(pl => pl.name === name);
    const initials = escHtml((name || '?').slice(0, 2).toUpperCase());
    return p && p.avatar_url
        ? `<div class="vs-intro-avatar"><img src="${escHtml(p.avatar_url)}" alt=""></div>`
        : `<div class="vs-intro-avatar"><span>${initials}</span></div>`;
}

function renderVsSide(avatarsElId, nameElId, names, teamLabel) {
    const avatarsEl = document.getElementById(avatarsElId);
    avatarsEl.className = names.length > 1 ? 'vs-intro-avatars vs-intro-avatars--pair' : 'vs-intro-avatars';
    avatarsEl.innerHTML  = names.map(vsAvatarHtml).join('');
    document.getElementById(nameElId).textContent = teamLabel;
}

// Winner avatar for the leg-won / match-over popups — reuses the same
// avatar circles as the Bull-Out screen (single photo, or an overlapping
// pair for a doubles team).
function notifyAvatarHtml(teamIdx) {
    const names = gameState.teamPlayers[teamIdx];
    const cls   = names.length > 1 ? 'vs-intro-avatars vs-intro-avatars--pair' : 'vs-intro-avatars';
    return `<div class="${cls}">${names.map(vsAvatarHtml).join('')}</div>`;
}

// Small match-info chips shown under the VS screen — fills the otherwise
// empty space and doubles as a last glance at the settings before throwing.
function vsMatchTagsHtml() {
    const typeLabel     = gameState.gameType === 'doubles' ? '👥 Doppel' : '👤 Einzel';
    const checkoutLabel = gameState.mode === 'single' ? 'Single Out' : 'Double Out';
    const legsLabel     = `First to ${gameState.targetLegs} ${gameState.targetLegs === 1 ? 'Leg' : 'Legs'}`;
    const officialLabel = gameState.isOfficial ? '🏆 Offiziell' : '🎉 Spaßspiel';
    const tags = [typeLabel, gameState.startScore, checkoutLabel, legsLabel, officialLabel];
    if (gameState.opponentType === 'bot') tags.push(`🤖 Training Ø${gameState.botTargetAvg}`);
    return tags.map(t => `<span class="vs-intro-tag">${t}</span>`).join('');
}

// Shows both players'/teams' pictures with a short entrance animation.
// Doubles as the starter-selection screen — tapping a side picks who
// begins the first leg (see pickStarter below).
async function showVsIntro() {
    if (players.length === 0) { try { await fetchPlayers(); } catch(e) {} }

    // Doppel: auslosen, wer aus jedem Team ans Bull geht; die Partner beginnen (doubles.js)
    if (gameState.gameType === 'doubles' && window.FcDoubles) {
        const legs = gameState.targetLegs;
        gameState.bull = await FcDoubles.draw({
            teams: gameState.teamPlayers,
            photo: n => (players.find(p => p.name === n) || {}).avatar_url,
            subtitle: `Doppel · ${gameState.startScore} ${gameState.mode === 'single' ? 'Single Out' : 'Double Out'} · First to ${legs} ${legs === 1 ? 'Leg' : 'Legs'}`
        });
        FcDoubles.applyOrder(gameState, 0);
        selectStarter(gameState.legStarter);
        return;
    }

    renderVsSide('vs-intro-avatars-p1', 'vs-intro-name-p1', gameState.teamPlayers[0], gameState.pNames[0]);
    renderVsSide('vs-intro-avatars-p2', 'vs-intro-name-p2', gameState.teamPlayers[1], gameState.pNames[1]);
    document.getElementById('vs-intro-tags').innerHTML = vsMatchTagsHtml();

    const overlay = document.getElementById('vs-intro-overlay');
    overlay.classList.remove('vs-intro-overlay--out');
    overlay.style.display = 'flex';
}

// Tapping a player's/team's picture in the VS screen picks the starter
function pickStarter(teamIdx) {
    if (vsIntroTapDisabled) return; // Online mode: Bull Out is decided by the automatic reveal, not a tap
    const overlay = document.getElementById('vs-intro-overlay');
    overlay.classList.add('vs-intro-overlay--out');
    setTimeout(() => {
        overlay.style.display = 'none';
        overlay.classList.remove('vs-intro-overlay--out');
    }, 300);
    selectStarter(teamIdx);
}

// Online mode: Bull Out result is decided once (by whichever device transitions
// the invite to 'active') and both devices just play back the same reveal
// animation toward that predetermined winner — nobody actually "chooses" here.
async function showVsIntroOnlineReveal(winnerIdx) {
    if (players.length === 0) { try { await fetchPlayers(); } catch(e) {} }
    renderVsSide('vs-intro-avatars-p1', 'vs-intro-name-p1', gameState.teamPlayers[0], gameState.pNames[0]);
    renderVsSide('vs-intro-avatars-p2', 'vs-intro-name-p2', gameState.teamPlayers[1], gameState.pNames[1]);
    document.getElementById('vs-intro-tags').innerHTML = vsMatchTagsHtml();
    document.getElementById('vs-intro-subtitle').textContent = 'Bull Out läuft…';
    vsIntroTapDisabled = true;

    const overlay = document.getElementById('vs-intro-overlay');
    overlay.classList.remove('vs-intro-overlay--out');
    overlay.style.display = 'flex';

    const sides = [document.querySelector('.vs-intro-side--left'), document.querySelector('.vs-intro-side--right')];
    await new Promise(resolve => {
        const totalSteps = 10 + winnerIdx;
        let step = 0;
        (function tick() {
            sides.forEach(s => s.classList.remove('vs-intro-side--highlight'));
            sides[step % 2].classList.add('vs-intro-side--highlight');
            if (step >= totalSteps) { resolve(); return; }
            step++;
            setTimeout(tick, 60 + Math.pow(step / totalSteps, 3) * 260);
        })();
    });
    setTimeout(() => { vsIntroTapDisabled = false; pickStarter(winnerIdx); }, 400);
}

function setGameType(type) {
    gameState.gameType = type;
    document.getElementById('type-singles').classList.toggle('game-type-btn--active', type === 'singles');
    document.getElementById('type-doubles').classList.toggle('game-type-btn--active', type === 'doubles');
    document.getElementById('singles-select').style.display = type === 'singles' ? 'flex' : 'none';
    document.getElementById('doubles-select').style.display = type === 'doubles' ? 'flex' : 'none';
    if (typeof refreshGameDropdowns === 'function') refreshGameDropdowns();
}

async function startGame() {
    clearPendingBotTurn(); // discard any leftover timer from a previous game
    const opponentType = document.getElementById('opp-bot').classList.contains('game-type-btn--active') ? 'bot' : 'member';

    const startVal  = parseInt(document.getElementById('start-score-select').value);
    const legTarget = parseInt(document.getElementById('legs-to-win-select').value);
    const mode      = document.getElementById('checkout-mode-select').value;

    if (gameState.gameType === 'singles') {
        if (opponentType === 'bot') {
            // Training is always "the logged-in member vs. the app" — no opponent picker needed
            const raw         = fcGetUser();
            const currentUser = raw ? JSON.parse(raw) : null;
            const myPlayer    = currentUser && currentUser.player_id ? players.find(p => p.id === currentUser.player_id) : null;
            if (!myPlayer) { await showAlert('Kein Profil verknüpft', 'Dein Konto ist mit keinem Spieler-Profil verknüpft.'); return; }
            gameState.botPlayerId = myPlayer.id;
            const p1 = myPlayer.name;
            gameState.pNames      = [p1, `${BOT_ICON} Training`]; // bot label is finalized below once strength mode is known
            gameState.teamPlayers = [[p1], [`${BOT_ICON} Training`]];
            gameState.stats       = [makePlayerStats(), makePlayerStats()];
        } else {
            const p1 = document.getElementById('p1-select').value;
            const p2 = document.getElementById('p2-select').value;
            if (!p1 || !p2)  { await showAlert('Spieler fehlt', 'Bitte zwei Spieler auswählen!'); return; }
            if (p1 === p2)   { await showAlert('Gleicher Spieler', 'Bitte zwei verschiedene Spieler auswählen!'); return; }
            gameState.pNames      = [p1, p2];
            gameState.teamPlayers = [[p1], [p2]];
            gameState.stats       = [makePlayerStats(), makePlayerStats()];
        }
    } else {
        const t1p1 = document.getElementById('t1p1-select').value;
        const t1p2 = document.getElementById('t1p2-select').value;
        const t2p1 = document.getElementById('t2p1-select').value;
        const t2p2 = document.getElementById('t2p2-select').value;
        if (new Set([t1p1,t1p2,t2p1,t2p2]).size < 4) { await showAlert('Gleiche Spieler', 'Bitte vier verschiedene Spieler auswählen!'); return; }
        gameState.pNames      = [t1p1 + " & " + t1p2, t2p1 + " & " + t2p2];
        gameState.teamPlayers = [[t1p1, t1p2], [t2p1, t2p2]];
        gameState.stats       = [makePlayerStats(), makePlayerStats(), makePlayerStats(), makePlayerStats()];
    }

    gameState.startScore    = startVal;
    gameState.scores        = [startVal, startVal];
    gameState.history       = [[], []];
    gameState.legScore      = [0, 0];
    gameState.visitLog      = [];   // every visit of the match, for the game details (saveGameDetails)
    gameState.legWinners    = [];
    gameState.targetLegs    = legTarget;
    gameState.legStarter    = 0;
    gameState.currentIdx    = 0;
    gameState.teamPlayerIdx = [0, 0];
    gameState.mode          = mode;
    gameState.opponentType  = opponentType;
    gameState.isOfficial    = opponentType === 'bot'
        ? false   // training games are never official — regardless of any stale toggle state
        : document.getElementById('game-official-btn').classList.contains('game-type-btn--active');

    if (opponentType === 'bot') {
        const strengthMode = document.getElementById('bot-mode-member').classList.contains('game-type-btn--active') ? 'member' : 'custom';
        gameState.botStrengthMode = strengthMode;
        if (strengthMode === 'member') {
            const memberName = typeof selectedBotMemberName !== 'undefined' ? selectedBotMemberName : null;
            const memberObj  = players.find(p => p.name === memberName);
            gameState.botSourceMemberName = memberName || null;
            gameState.botTargetAvg = memberObj ? parseFloat(memberObj.stats.avgGame) : 45; // avgGame is a string (toFixed) — parseFloat needed
            if (!gameState.botTargetAvg || isNaN(gameState.botTargetAvg) || gameState.botTargetAvg <= 0) gameState.botTargetAvg = 45;
            const botLabel = memberName ? `${BOT_ICON} ${memberName}` : `${BOT_ICON} Training`;
            gameState.pNames[1]      = botLabel;
            gameState.teamPlayers[1] = [botLabel];
        } else {
            gameState.botSourceMemberName = null;
            gameState.botTargetAvg = parseInt(document.getElementById('bot-target-avg-input').value) || 45;
            gameState.pNames[1]      = `${BOT_ICON} Training`;
            gameState.teamPlayers[1] = [`${BOT_ICON} Training`];
        }
    } else {
        gameState.botTargetAvg = null;
        gameState.botStrengthMode = null;
        gameState.botSourceMemberName = null;
    }

    gameState.logs          = [];
    gameState.bull          = null;   // Doppel: wer am Bull war (doubles.js)
    gameState.legOrder      = [];
    _savedMatchRows         = [];
    gameState.ausbullenActive = true; // block input until starter is chosen

    document.getElementById('nav-setup').style.display        = 'none';
    document.getElementById('nav-game-active').style.display  = 'block';
    document.getElementById('setup-view').style.display        = 'none';
    document.getElementById('active-game-view').style.display  = '';
    document.getElementById('active-game-view').classList.add('game-active');
    refreshDisplay();

    // VS intro doubles as starter selection — tap a picture to begin
    await showVsIntro();
}

// 'thrown' (default) = numpad digits are the points scored this visit.
// 'remaining' = digits are what's LEFT after the visit instead — lets a
// player who already counted down in their head (common once ≤170) type
// that number directly instead of re-deriving the thrown score.
let scoreInputMode = 'thrown';

function pressKey(num) {
    if (gameState.ausbullenActive) return;
    if (gameState.opponentType === 'online' && !_applyingRemoteOnlineMove
        && gameState.currentIdx !== gameState.onlineMyTeamIdx) return;
    if (gameState.input.length < 3) {
        gameState.input += num;
        updateInputPreview();
    }
}

function toggleInputMode() {
    scoreInputMode = scoreInputMode === 'remaining' ? 'thrown' : 'remaining';
    updateInputPreview();
}

// Keeps the "Eingabe:" preview, the tablet-keypad mode toggle (replaces the
// "60" quick-score key once in range), the disabled state of the other
// quick-score keys, and the small live-computed equivalent value all in
// sync — called after every digit press/clear and whenever the active
// player/score changes. Tablet/desktop only (≥768px, same breakpoint the
// checkout-helper box already uses) — on mobile there isn't room for this
// without crowding out the mobile checkout-route box, so the feature simply
// doesn't exist there.
function updateInputPreview() {
    const previewEl = document.getElementById('input-preview');
    if (!previewEl) return;
    previewEl.innerText = gameState.input || '0';

    const equivEl      = document.getElementById('input-preview-equiv');
    const tabletToggle = document.getElementById('input-mode-toggle-tablet');
    const key60        = document.getElementById('key-quick-60');
    const isTablet      = window.innerWidth >= 768;
    const curScore      = gameState.ausbullenActive ? Infinity : gameState.scores[gameState.currentIdx];
    const showToggle    = isTablet && curScore <= 170;

    if (!showToggle) scoreInputMode = 'thrown'; // out of range (new leg) or mobile — don't stay stuck in remaining-mode

    if (tabletToggle) {
        tabletToggle.style.display = showToggle ? '' : 'none';
        tabletToggle.textContent   = scoreInputMode === 'remaining' ? '→ Wurf' : '→ Rest';
        tabletToggle.classList.toggle('key-mode-toggle--active', scoreInputMode === 'remaining');
    }
    if (key60) key60.style.display = showToggle ? 'none' : '';

    // While actively entering a "Rest" value, the other quick-score keys
    // (always "thrown" shortcuts) would be misleading to tap mid-entry.
    document.querySelectorAll('.controls--tablet .key-quick').forEach(btn => {
        btn.disabled = showToggle && scoreInputMode === 'remaining';
    });

    if (!equivEl) return;
    const typed = parseInt(gameState.input) || 0;
    if (!gameState.input || !showToggle) { equivEl.textContent = ''; return; }
    if (scoreInputMode === 'remaining') {
        const thrown = curScore - typed;
        equivEl.textContent = thrown >= 0 ? `(Wurf: ${thrown})` : '';
    } else {
        const rest = curScore - typed;
        equivEl.textContent = rest >= 0 ? `(Rest: ${rest})` : '';
    }
}

// Directly set score and submit — used by tablet quick-score buttons.
// Always means "thrown points", regardless of the remaining-mode toggle.
function quickScore(val) {
    if (gameState.ausbullenActive) return;
    gameState.input = String(val);
    updateInputPreview();
    submitTurn(val);
}

// ── TRAINING MODE: BOT THROW GENERATION ──
// Produces a plausible 3-dart visit score (0–180). No checkout-route logic —
// the number goes straight through quickScore() into the existing
// submitTurn() pipeline, so bust/finish/stats "just work" unchanged.
function generateBotThrow(targetAvg, remainingScore) {
    const avg = Math.max(15, Math.min(140, targetAvg || 45));

    function randNormal(mean, sd) {
        let u = 0, v = 0;
        while (u === 0) u = Math.random();
        while (v === 0) v = Math.random();
        return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    }

    // Checkout attempt: only relevant when actually in finishing range (≤170).
    // Conversion chance scales with skill and drops the further out the
    // remaining score is — realistically often takes several visits,
    // especially for weaker players, rather than finishing on the first go.
    if (remainingScore > 1 && remainingScore <= 170) {
        let checkoutChance = Math.max(0.12, Math.min(0.55, (avg - 10) / 100));
        if (remainingScore > 100)      checkoutChance *= 0.3;
        else if (remainingScore > 60)  checkoutChance *= 0.55;
        else if (remainingScore > 40)  checkoutChance *= 0.8;
        if (Math.random() < Math.max(0.06, Math.min(0.65, checkoutChance))) {
            return remainingScore;
        }
    }

    // Normal visit — a small mixture so most throws cluster tightly around
    // the player's real average (previously the spread was nearly as wide
    // as the average itself, which made both 0s and huge outliers far too
    // common). Occasionally a genuinely great or poor visit still happens.
    const coreSd = Math.max(8, Math.min(16, avg * 0.28));
    const roll = Math.random();
    let score;
    if (roll < 0.05) {
        // Rare great visit (big treble run, maybe even a ton+)
        score = randNormal(Math.min(160, avg + 70), 20);
    } else if (roll < 0.09) {
        // Rare poor visit (off night, bad miss) — the only realistic path to a very low score
        score = randNormal(Math.max(8, avg * 0.35), 10);
    } else {
        score = randNormal(avg, coreSd);
    }

    return Math.max(0, Math.min(180, Math.round(score)));
}

function clearPendingBotTurn() {
    if (pendingBotTurnTimer) {
        clearTimeout(pendingBotTurnTimer);
        pendingBotTurnTimer = null;
    }
}

// Call after any state change that might hand the turn to the bot. Fully
// guarded / safe to call unconditionally from every hook point.
function maybeTriggerBotTurn() {
    clearPendingBotTurn(); // never allow two scheduled bot turns to stack

    if (gameState.opponentType !== 'bot') return;
    if (gameState.currentIdx !== 1) return;               // bot is always teamIdx 1
    if (gameState.ausbullenActive) return;                  // starter picker open
    if (gameState.scores[0] === 0 || gameState.scores[1] === 0) return; // a leg just ended, a modal is (about to be) shown
    if (document.getElementById('leg-modal-overlay').style.display === 'flex') return;
    if (document.getElementById('match-modal-overlay').style.display === 'flex') return;
    if (document.getElementById('exit-modal-overlay').style.display === 'flex') return;

    pendingBotTurnTimer = setTimeout(() => {
        pendingBotTurnTimer = null;
        // Re-validate right before throwing — cheap extra safety on top of
        // clearPendingBotTurn(), in case state changed during the delay.
        if (gameState.opponentType !== 'bot' || gameState.currentIdx !== 1 || gameState.ausbullenActive) return;
        if (document.getElementById('leg-modal-overlay').style.display === 'flex') return;
        if (document.getElementById('match-modal-overlay').style.display === 'flex') return;
        if (document.getElementById('exit-modal-overlay').style.display === 'flex') return;

        quickScore(generateBotThrow(gameState.botTargetAvg, gameState.scores[1]));
    }, 1000 + Math.random() * 800); // ~1000–1800ms "thinking" delay
}

async function submitTurn(rawPts) {
    if (gameState.ausbullenActive) return;
    // A leg/match is already decided and its popup is (about to be) shown — a second
    // Enter during the save would otherwise score the leg again or turn into a bust.
    if (gameState.scores[0] === 0 || gameState.scores[1] === 0) return;
    if (gameState.opponentType === 'online' && !_applyingRemoteOnlineMove
        && gameState.currentIdx !== gameState.onlineMyTeamIdx) return;

    const teamIdxForInput = gameState.currentIdx;
    let pts;
    if (typeof rawPts === 'number') {
        pts = rawPts; // quickScore() — already a thrown-points value
    } else {
        const typed = parseInt(gameState.input) || 0;
        if (scoreInputMode === 'remaining' && window.innerWidth >= 768 && gameState.scores[teamIdxForInput] <= 170) {
            if (typed > gameState.scores[teamIdxForInput]) {
                showToast('⚠️ Rest kann nicht höher als die aktuelle Punktzahl sein!');
                clearInput();
                return;
            }
            pts = gameState.scores[teamIdxForInput] - typed;
        } else {
            pts = typed;
        }
    }
    if (pts > 180) { showToast('⚠️ Maximum ist 180!'); clearInput(); return; }

    // Snapshot for undo — explicitly exclude logs to prevent exponential growth
    const { logs: _ignored, ...snapshot } = gameState;
    snapshot.fineIdsThisTurn = []; // will be filled after fines insert
    gameState.logs.push(JSON.parse(JSON.stringify(snapshot)));
    if (gameState.logs.length > 10) gameState.logs.shift();

    const teamIdx          = gameState.currentIdx;
    const playerWithinTeam = gameState.teamPlayerIdx[teamIdx];
    const newScore         = gameState.scores[teamIdx] - pts;

    const statsIdx = gameState.gameType === 'singles'
        ? teamIdx
        : teamIdx === 0 ? playerWithinTeam : 2 + playerWithinTeam;
    const pStats = gameState.stats[statsIdx];

    // A bust costs the three darts but scores nothing — it must not raise the
    // average, the high score or the 180/26 counters.
    const isBust = newScore < 0 || (newScore === 1 && gameState.mode === 'double');
    const scored = isBust ? 0 : pts;
    const throwerName = gameState.gameType === 'singles'
        ? gameState.pNames[teamIdx]
        : gameState.teamPlayers[teamIdx][playerWithinTeam];

    if (pStats.legDarts < 9) { pStats.first9Points = (pStats.first9Points || 0) + scored; pStats.first9Darts = (pStats.first9Darts || 0) + 3; }
    if (isFinishable(gameState.scores[teamIdx], gameState.mode)) pStats.checkoutChances = (pStats.checkoutChances || 0) + 1;
    if (scored >= 140 && scored < 180) pStats.scores140 = (pStats.scores140 || 0) + 1;
    else if (scored >= 100 && scored < 140) pStats.scores100 = (pStats.scores100 || 0) + 1;
    else if (scored >= 60 && scored < 100) pStats.scores60 = (pStats.scores60 || 0) + 1;
    pStats.dartsThrown += 3;
    pStats.totalPoints += scored;
    pStats.legDarts    += 3;
    pStats.legPoints   += scored;
    if (scored > pStats.highScore) pStats.highScore = scored;
    if (scored === 180) pStats.oneEighties++;
    if (scored === 26)  pStats.twentySixes++;
    if (!pStats.isBelow170) {
        pStats.pointsPre170 += scored;
        pStats.dartsPre170  += 3;
        if (gameState.scores[teamIdx] - scored <= 170) pStats.isBelow170 = true;
    } else {
        pStats.dartsToClose += 3;
    }

    // Every visit for the game details: leg, side, points (B = bust), rest after
    // it and, from Autodarts, the darts with their position on the board.
    // Part of gameState, so undo takes it back with everything else.
    const visitDarts = window._fcVisitDarts || null;
    window._fcVisitDarts = null;
    (gameState.visitLog = gameState.visitLog || []).push({
        l: gameState.legScore[0] + gameState.legScore[1] + 1,
        s: teamIdx,
        t: statsIdx,            // who threw (index into stats; in doubles the player)
        p: isBust ? 'B' : pts,
        r: isBust ? gameState.scores[teamIdx] : newScore,
        d: visitDarts
    });

    if (newScore === 0) {
        // Track finish score for the WINNER
        if (pts > pStats.highFinish) pStats.highFinish = pts;
        if (pts >= HIGH_FINISH_MIN) {
            pStats.highFinishes = (pStats.highFinishes || 0) + 1;
            celebrate('celebrateHighFinish', throwerName, pts);
        }
        pStats.dartsPerLeg.push(pStats.dartsThrown);
        const legVisits = pStats.legDarts / 3;
        if (!pStats.bestLegVisits || legVisits < pStats.bestLegVisits) pStats.bestLegVisits = legVisits;

        // Per-leg averages for both sides, then reset the per-leg counters
        closeLegStats(teamIdx, statsIdx);

        (gameState.legWinners = gameState.legWinners || []).push(teamIdx);
        gameState.legScore[teamIdx]++;
        gameState.scores[teamIdx] = 0;
        if (typeof refreshDisplay === "function") refreshDisplay();

        if (gameState.legScore[teamIdx] >= gameState.targetLegs) {
            if (gameState.gameType === 'singles' && gameState.isOfficial) {
                await saveOfficialMatch();
            } else if (gameState.gameType === 'doubles' && gameState.isOfficial) {
                await saveDoublesMatch();
            }
            if (gameState.opponentType === 'bot') saveBotTrainingResult(teamIdx);
            saveGameDetails(teamIdx);
            showMatchModal(gameState.pNames[teamIdx]);
        } else {
            showLegModal(gameState.pNames[teamIdx]);
        }
        if (gameState.opponentType === 'online' && !_applyingRemoteOnlineMove) pushOnlineState(pts, teamIdx);
        return;
    }

    if (isBust) {
        showToast('💥 BUST!');
        gameState.history[teamIdx].push("BUST");
    } else {
        gameState.scores[teamIdx] = newScore;
        gameState.history[teamIdx].push(pts);
        if (pts === 180) celebrate('celebrate180', throwerName);

        // ── AUTO FINES (official games only) ──
        if (gameState.isOfficial) {
            // Auch im Doppel zahlt nur, wer geworfen hat
            const insertedIds = [];

            // 26 fine
            if (pts === 26) {
                const id = await insertFine(throwerName, FINE_REASONS.twentySix);
                if (id) insertedIds.push(id);
                showToast(`💸 ${throwerName}: 26 — ${FINE_REASONS.twentySix.amount.toFixed(2).replace('.',',')} €`);
            }

            // Schnapszahl fine
            if (SCHNAPSZAHLEN.has(newScore)) {
                const id = await insertFine(throwerName, FINE_REASONS.schnapszahl);
                if (id) insertedIds.push(id);
                showToast(`💸 ${throwerName}: Schnapszahl (${newScore}) — ${FINE_REASONS.schnapszahl.amount.toFixed(2).replace('.',',')} €`);
            }

            // Store inserted IDs in the most recent log snapshot for undo
            if (insertedIds.length > 0 && gameState.logs.length > 0) {
                gameState.logs[gameState.logs.length - 1].fineIdsThisTurn = insertedIds;
            }
        }
    }

    // The whole leg stays in the history: the desktop table works out each
    // rest from it and the averages count its visits, so nothing is dropped.

    if (gameState.gameType === 'doubles') {
        gameState.teamPlayerIdx[teamIdx] = (playerWithinTeam + 1) % 2;
    }
    gameState.currentIdx = teamIdx === 0 ? 1 : 0;
    clearInput();
    refreshDisplay();

    // ── AUSBULLEN CHECK ──
    const turns0 = gameState.history[0].length;
    const turns1 = gameState.history[1].length;
    if (gameState.isOfficial && turns0 >= 20 && turns1 >= 20 && gameState.scores[0] > 0 && gameState.scores[1] > 0) {
        showAusbullen();
    }

    // Push live state after every official turn
    if (gameState.isOfficial) pushLiveState();
    if (gameState.opponentType === 'online' && !_applyingRemoteOnlineMove) pushOnlineState(pts, teamIdx);

    maybeTriggerBotTurn();
}

function undoMove() {
    if (gameState.opponentType === 'online') return; // no undo online — the opponent may have already replayed this throw
    clearPendingBotTurn(); // cancel any scheduled bot throw before rewinding state
    if (gameState.logs.length === 0) return;
    const lastSnapshot = gameState.logs.pop();
    const currentLogs  = gameState.logs;

    // Delete any fines that were inserted during the undone turn
    const fineIds = lastSnapshot.fineIdsThisTurn || [];
    if (fineIds.length > 0) {
        fcFines.remove(fineIds)
            .then(() => {})
            .catch(e => console.error('Fine undo error:', e));
    }

    Object.assign(gameState, lastSnapshot);
    gameState.logs = currentLogs;
    refreshDisplay();
    clearInput();
}

// ── LEG MODAL ──
function showLegModal(winnerName) {
    const teamIdx = gameState.pNames[0] === winnerName ? 0 : 1;
    document.getElementById('leg-modal-avatar').innerHTML = notifyAvatarHtml(teamIdx);
    document.getElementById('leg-modal-subtitle').textContent = winnerName;
    document.getElementById('leg-modal-overlay').style.display = 'flex';
}

function dismissLegModal() {
    document.getElementById('leg-modal-overlay').style.display = 'none';
    resetForNextLeg();
    if (gameState.isOfficial) pushLiveState();
}

// ── MATCH MODAL ──
let matchWinnerName = '';
let matchLoserName  = '';
function showMatchModal(winnerName) {
    matchWinnerName = winnerName;
    rememberPendingTournamentResult(winnerName);
    const winnerTeamIdx = gameState.pNames[0] === winnerName ? 0 : 1;
    matchLoserName  = winnerTeamIdx === 0 ? gameState.pNames[1] : gameState.pNames[0];
    document.getElementById('match-modal-avatar').innerHTML = notifyAvatarHtml(winnerTeamIdx);
    // banner: the defeat picture when the logged-in player lost, otherwise the victory picture
    let lost = false;
    try {
        const me = JSON.parse(fcGetUser() || 'null');
        const myName = me && me.player_id != null && typeof players !== 'undefined' ? ((players.find(p => String(p.id) === String(me.player_id)) || {}).name || '') : '';
        const mySide = myName ? gameState.pNames.findIndex(n => n === myName || String(n).split(' & ').includes(myName)) : -1;
        lost = mySide !== -1 && mySide !== winnerTeamIdx;
        const bn = document.getElementById('match-modal-banner');
        if (bn) { bn.style.backgroundImage = `url('img/game/${lost ? 'lose' : 'win'}.jpg')`; bn.classList.toggle('is-lose', lost); }
    } catch (e) {}
    document.getElementById('match-modal-subtitle').textContent = winnerName + ' gewinnt das Match!';

    // ── Build stats table ──
    const isDoubles = gameState.gameType === 'doubles';

    // Aggregate stats per team (doubles: merge both players)
    function teamStats(teamIdx) {
        if (!isDoubles) return gameState.stats[teamIdx];
        const base = teamIdx === 0 ? 0 : 2;
        const s0 = gameState.stats[base];
        const s1 = gameState.stats[base + 1];
        // Interleave avgPerLeg by leg number (alternating players per leg in doubles)
        const maxLegs = Math.max(s0.avgPerLeg.length, s1.avgPerLeg.length);
        const merged = [];
        for (let i = 0; i < maxLegs; i++) {
            const a = s0.avgPerLeg[i], b = s1.avgPerLeg[i];
            if (a && b) merged.push({ avg: parseFloat(((a.avg + b.avg) / 2).toFixed(2)), darts: a.darts + b.darts, won: a.won });
            else if (a) merged.push(a);
            else if (b) merged.push(b);
        }
        return {
            totalPoints: s0.totalPoints  + s1.totalPoints,
            dartsThrown: s0.dartsThrown  + s1.dartsThrown,
            highScore:   Math.max(s0.highScore,  s1.highScore),
            highFinish:  Math.max(s0.highFinish, s1.highFinish),
            avgPerLeg:   merged
        };
    }

    const s0 = teamStats(0);
    const s1 = teamStats(1);

    function totalAvg(s) {
        return s.dartsThrown > 0 ? (s.totalPoints / (s.dartsThrown / 3)) : 0;
    }

    // Fixed rows
    const fixedRows = [
        {
            label: 'Avg gesamt',
            v0: totalAvg(s0).toFixed(2),
            v1: totalAvg(s1).toFixed(2),
            higher: true
        },
        {
            label: 'Höchster Wurf',
            v0: s0.highScore || '–',
            v1: s1.highScore || '–',
            higher: true
        },
        {
            label: 'Höchstes Finish',
            v0: s0.highFinish || '–',
            v1: s1.highFinish || '–',
            higher: true
        }
    ];

    // Per-leg avg rows — both teams now have entries for every leg
    const maxLegs = Math.max(s0.avgPerLeg.length, s1.avgPerLeg.length);
    const legRows = [];
    for (let i = 0; i < maxLegs; i++) {
        const l0 = s0.avgPerLeg[i];
        const l1 = s1.avgPerLeg[i];
        const v0 = l0 ? l0.avg.toFixed(2) : '–';
        const v1 = l1 ? l1.avg.toFixed(2) : '–';
        const n0 = parseFloat(v0), n1 = parseFloat(v1);
        const valid  = !isNaN(n0) && !isNaN(n1);
        // Green = higher avg (regardless of who won the leg)
        const p0best = valid && n0 > n1;
        const p1best = valid && n1 > n0;
        // 🎯 icon marks who won the leg
        const v0str = (l0?.won ? '🎯 ' : '') + v0.replace('.', ',');
        const v1str = (l1?.won ? '🎯 ' : '') + v1.replace('.', ',');
        legRows.push(`<tr>
            <td class="mstat-val ${p0best ? 'mstat-val--best' : ''}">${v0str}</td>
            <td class="mstat-label mstat-label--leg">Leg ${i + 1}</td>
            <td class="mstat-val ${p1best ? 'mstat-val--best' : ''}">${v1str}</td>
        </tr>`);
    }

    function renderRow(row) {
        const n0 = parseFloat(row.v0);
        const n1 = parseFloat(row.v1);
        const valid  = !isNaN(n0) && !isNaN(n1) && row.v0 !== '–' && row.v1 !== '–';
        const p0wins = valid && (row.higher ? n0 > n1 : n0 < n1);
        const p1wins = valid && (row.higher ? n1 > n0 : n1 < n0);
        const labelClass = row.isLeg ? 'mstat-label mstat-label--leg' : 'mstat-label';
        return `<tr>
            <td class="mstat-val ${p0wins ? 'mstat-val--best' : ''}">${String(row.v0).replace('.', ',')}</td>
            <td class="${labelClass}">${row.label}</td>
            <td class="mstat-val ${p1wins ? 'mstat-val--best' : ''}">${String(row.v1).replace('.', ',')}</td>
        </tr>`;
    }

    const dividerRow = maxLegs > 0 ? `<tr class="mstat-divider-row"><td colspan="3"><span>Ø pro Leg</span></td></tr>` : '';

    const tableRows = fixedRows.map(renderRow).join('') + dividerRow + legRows.join('');

    const p0short = gameState.pNames[0].length > 12 ? gameState.pNames[0].slice(0,11)+'…' : gameState.pNames[0];
    const p1short = gameState.pNames[1].length > 12 ? gameState.pNames[1].slice(0,11)+'…' : gameState.pNames[1];

    document.getElementById('match-modal-stats').innerHTML = `
        <table class="mstat-table">
            <thead>
                <tr>
                    <th class="mstat-name ${gameState.pNames[0] === winnerName ? 'mstat-name--winner' : ''}">${escHtml(p0short)} ${gameState.pNames[0] === winnerName ? '🏆' : ''}</th>
                    <th></th>
                    <th class="mstat-name ${gameState.pNames[1] === winnerName ? 'mstat-name--winner' : ''}">${escHtml(p1short)} ${gameState.pNames[1] === winnerName ? '🏆' : ''}</th>
                </tr>
            </thead>
            <tbody>${tableRows}</tbody>
        </table>`;

    document.getElementById('match-modal-overlay').style.display = 'flex';
    matchDetailsButton();
    // with Autodarts: the heatmap of this match next to the stats (heatmap.js)
    if (window.FcHeat) { try { FcHeat.matchModal(); } catch (e) { console.error('Heatmap:', e); } }
    matchModalEntrance(!lost);
}

// entrance of the result popup: banner slides in, picture pops, values count up,
// confetti on a win (styles in mobile.css; nothing moves with reduced motion)
function matchModalEntrance(win) {
    const modal = document.querySelector('#match-modal-overlay .game-notify-modal');
    if (!modal || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    modal.classList.remove('mm-go'); void modal.offsetWidth; modal.classList.add('mm-go');
    if (window.fcCountUp) setTimeout(() => modal.querySelectorAll('.mstat-val').forEach(td => window.fcCountUp(td, 900)), 450);
    let conf = modal.querySelector('.mm-conf');
    if (!conf) { conf = document.createElement('div'); conf.className = 'mm-conf'; conf.setAttribute('aria-hidden', 'true'); modal.appendChild(conf); }
    conf.innerHTML = '';
    if (!win) return;
    const C = ['#FFC531', '#3E5CF0', '#FFFFFF', '#B9C7FF'];
    conf.innerHTML = Array.from({ length: 70 }, () => `<i style="left:${(Math.random() * 100).toFixed(1)}%;background:${C[Math.random() * 4 | 0]};--dx:${(Math.random() * 120 - 60).toFixed(0)}px;--r:${(Math.random() * 720 - 360).toFixed(0)}deg;animation-duration:${(1.6 + Math.random() * 1.8).toFixed(2)}s;animation-delay:${(.4 + Math.random() * .9).toFixed(2)}s"></i>`).join('');
    setTimeout(() => { conf.innerHTML = ''; }, 4500);
}

async function dismissMatchModal() {
    document.getElementById('match-modal-overlay').style.display = 'none';
    _savedMatchRows = []; // the match stands — no more undo of what was saved
    const startVal = gameState.startScore;
    gameState.scores   = [startVal, startVal];
    gameState.legScore = [0, 0];
    await clearLiveState();
    // Save tournament result if this was a tournament match
    if (_tournMatchId) {
        if (await saveTournamentResult(matchWinnerName)) forgetPendingTournamentResult();
    }
    if (gameState.opponentType === 'online' && gameState.onlineGameId) {
        try {
            await fcDb.from('online_games')
                .update({ status: 'finished', finished_at: new Date().toISOString() })
                .eq('id', gameState.onlineGameId);
        } catch(e) { console.error('Online finish write error:', e); }
        if (typeof stopOnlinePolling === 'function') stopOnlinePolling();
        // Clear BEFORE exitGame()->doExitGame() runs, so its abandon-write
        // (guarded on onlineGameId) doesn't immediately overwrite this
        // clean 'finished' status back to 'abandoned'.
        gameState.onlineGameId = null;
    }
    exitGame(true);
}

// ── "Spieldetails ansehen" in the result popup ──
// Singles that are not online save their details (saveGameDetails); the button
// waits for that row and then leads there. Leaving goes the normal way of
// "Abschluss" first (tournament result, live state), see doExitGame().
let _detailsFailed = false;
function matchDetailsButton(failed) {
    const b = document.getElementById('match-modal-details-btn');
    if (!b) return;
    if (failed !== undefined) _detailsFailed = failed;
    const can = gameState.gameType === 'singles' && gameState.opponentType !== 'online' && (gameState.visitLog || []).length > 0;
    b.style.display = can ? '' : 'none';
    const ready = !!(window.fcLastGameDetails && window.fcLastGameDetails.id != null);
    b.disabled = !ready;
    b.textContent = ready ? 'Spieldetails ansehen' : _detailsFailed ? 'Spieldetails nicht gespeichert' : 'Spieldetails werden gespeichert …';
}
window.addEventListener('fc-game-details', e => matchDetailsButton(!!(e.detail && e.detail.failed)));

function openMatchDetails() {
    const d = window.fcLastGameDetails;
    if (!d || d.id == null) return;
    // the logged-in player on the left, otherwise the winner
    let me = null;
    try { me = JSON.parse(fcGetUser() || 'null'); } catch (e) {}
    const pids = (d.row && d.row.data && d.row.data.pids) || [];
    const pid = me && me.player_id != null && pids.includes(String(me.player_id)) ? String(me.player_id)
        : pids[d.row && d.row.data ? d.row.data.winner : 0] || null;
    const tourn = new URLSearchParams(location.search).get('tournament_id');
    window._fcAfterMatchHref = `game-detail.html?id=${encodeURIComponent(d.id)}${pid ? `&p=${encodeURIComponent(pid)}` : ''}${tourn ? `&t=${encodeURIComponent(tourn)}&tv=1` : ''}`;
    dismissMatchModal();
}

async function undoFromMatchModal() {
    if (gameState.opponentType === 'online') return; // no undo online
    if (gameState.logs.length === 0) return;
    document.getElementById('match-modal-overlay').style.display = 'none';
    // The match was already saved when the final throw went in — take those rows
    // out again, the match gets saved anew when it is finished the second time.
    await deleteSavedMatchRows();
    window.fcLastGameDetails = null;  // those details are deleted with the rows
    forgetPendingTournamentResult(); // the match is not finished any more
    undoMove();
}

function clearInput() {
    gameState.input = "";
    updateInputPreview();
}

// ── PHYSICAL KEYBOARD SCORING (numpad digits + Enter/Backspace) ──
// Mirrors the on-screen numpad: digit keys feed pressKey(), Enter submits,
// Backspace/Delete clears the current input (same as the "C" button).
// Only active while a game is actually in progress, and never hijacks a
// real form field (e.g. the training-setup inputs) that happens to have focus.
document.addEventListener('keydown', (e) => {
    if (document.getElementById('active-game-view').style.display === 'none') return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        pressKey(e.key);
    } else if (e.key === 'Enter') {
        e.preventDefault();
        submitTurn();
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        clearInput();
    }
});

function resetForNextLeg() {
    const startVal = gameState.startScore;
    gameState.scores  = [startVal, startVal];
    gameState.history = [[], []];
    gameState.legStarter = gameState.legStarter === 0 ? 1 : 0;
    gameState.currentIdx = gameState.legStarter;
    if (gameState.gameType === 'doubles') {
        if (gameState.bull && window.FcDoubles) {
            FcDoubles.applyOrder(gameState, gameState.legScore[0] + gameState.legScore[1]);
        } else {
            gameState.teamPlayerIdx[gameState.legStarter] =
                (gameState.teamPlayerIdx[gameState.legStarter] + 1) % 2;
        }
    }
    gameState.input = "";
    refreshDisplay();
    maybeTriggerBotTurn();
}

// ── STARTER SELECTION ──
function selectStarter(teamIdx) {
    gameState.ausbullenActive = false;
    gameState.legStarter  = teamIdx;
    gameState.currentIdx  = teamIdx;
    refreshDisplay();
    if (gameState.isOfficial) pushLiveState();   // "Jetzt live" shows the board right away
    maybeTriggerBotTurn();
}

// ── AUSBULLEN ──
function showAusbullen() {
    gameState.ausbullenActive = true;
    clearInput();

    document.getElementById('ausbullen-p1').textContent = gameState.pNames[0];
    document.getElementById('ausbullen-p2').textContent = gameState.pNames[1];
    document.getElementById('ausbullen-overlay').style.display = 'flex';
}

async function selectAusbullenWinner(teamIdx) {
    document.getElementById('ausbullen-overlay').style.display = 'none';
    // ausbullenActive stays true (input blocked) until the fines are written below

    // Fine both players for ausbullen (official games only — ausbullen only fires in official anyway)
    const loserIdx = teamIdx === 0 ? 1 : 0;
    const fineIds  = [];
    for (const idx of [teamIdx, loserIdx]) {
        const names = gameState.gameType === 'singles'
            ? [gameState.pNames[idx]]
            : gameState.teamPlayers[idx]; // doubles: each individual player in the team
        for (const name of names) {
            const id = await insertFine(name, FINE_REASONS.ausbullen);
            if (id) fineIds.push(id);
            showToast(`💸 ${name}: Sieger ausbullen — ${FINE_REASONS.ausbullen.amount.toFixed(2).replace('.',',')} €`);
        }
    }
    // Hang the fines on the last undo snapshot so "Rückgängig" removes them again
    if (fineIds.length > 0 && gameState.logs.length > 0) {
        const last = gameState.logs[gameState.logs.length - 1];
        last.fineIdsThisTurn = (last.fineIdsThisTurn || []).concat(fineIds);
    }

    gameState.ausbullenActive = false;

    // Award the leg to the chosen team
    const ausbullenStatsIdx = statsIdxOf(teamIdx);
    gameState.stats[ausbullenStatsIdx].dartsPerLeg.push(gameState.stats[ausbullenStatsIdx].dartsThrown);
    closeLegStats(teamIdx, ausbullenStatsIdx); // per-leg averages + fresh per-leg counters for the next leg
    (gameState.legWinners = gameState.legWinners || []).push(teamIdx);
    gameState.legScore[teamIdx]++;

    if (gameState.legScore[teamIdx] >= gameState.targetLegs) {
        if (gameState.gameType === 'singles' && gameState.isOfficial) {
            await saveOfficialMatch();
        } else if (gameState.gameType === 'doubles' && gameState.isOfficial) {
            await saveDoublesMatch();
        }
        // Currently unreachable for bot opponents — Ausbullen only triggers
        // when gameState.isOfficial is true, and bot games never are. Kept
        // here defensively in case that gating ever changes; don't "fix" by
        // removing it if it looks dead.
        if (gameState.opponentType === 'bot') saveBotTrainingResult(teamIdx);
        saveGameDetails(teamIdx);
        showMatchModal(gameState.pNames[teamIdx]);
    } else {
        showLegModal(gameState.pNames[teamIdx] + ' (Ausbullen)');
    }
}

// ── ONLINE MODE: enter the active game view from an online_games row ──
// Called both when the invitee first accepts (row was just written to
// 'active') and when either device resumes an already-running game
// (reload, crash recovery, or the inviter's own waiting-panel poll
// noticing the invitee accepted). `me` is the parsed fc47_user object.
async function startOnlineGameFromRow(row, me) {
    clearPendingBotTurn();
    const s = row.game_state;

    gameState.gameType             = s.gameType;
    gameState.isOfficial           = false; // online games never count toward stats/fines
    gameState.opponentType         = 'online';
    gameState.botTargetAvg         = null;
    gameState.botStrengthMode      = null;
    gameState.botSourceMemberName  = null;
    gameState.pNames               = s.pNames;
    gameState.startScore           = s.startScore;
    gameState.scores               = s.scores;
    gameState.history              = s.history;
    gameState.legScore             = s.legScore;
    gameState.targetLegs           = s.targetLegs;
    gameState.legStarter           = s.legStarter;
    gameState.currentIdx           = s.currentIdx;
    gameState.mode                 = s.mode;
    gameState.teamPlayers          = s.teamPlayers;
    gameState.teamPlayerIdx        = s.teamPlayerIdx;
    gameState.stats                = s.stats;
    gameState.logs                 = [];
    gameState.bull                 = null;
    gameState.legOrder             = [];
    gameState.input                = "";
    gameState.ausbullenActive      = row.version <= 1; // blocks input until the Bull-Out reveal picks a starter

    gameState.onlineGameId         = row.id;
    gameState.onlineMyTeamIdx      = row.inviter_user_id === me.id ? 0 : 1;
    gameState.onlineAppliedVersion = row.version;
    gameState.onlineLastReactionTs = (row.last_reaction && row.last_reaction.ts) || 0;

    const startSelect = document.getElementById('start-score-select');
    if (startSelect) startSelect.value = String(gameState.startScore);

    document.getElementById('nav-setup').style.display        = 'none';
    document.getElementById('nav-game-active').style.display  = 'block';
    document.getElementById('setup-view').style.display        = 'none';
    document.getElementById('active-game-view').style.display  = '';
    document.getElementById('active-game-view').classList.add('game-active');
    if (typeof toggleOnlineUndoButtons === 'function') toggleOnlineUndoButtons(false);
    refreshDisplay();

    // I know I'm here right now — show my own presence dot immediately
    // instead of waiting for the first heartbeat round trip. The opponent's
    // dot is toggled by pollOnlineGame() once their heartbeats start arriving.
    const myNameEl = document.getElementById(`p${gameState.onlineMyTeamIdx + 1}-name-display`);
    if (myNameEl) myNameEl.classList.add('player-name--online');

    if (typeof startOnlinePolling === 'function') startOnlinePolling();

    if (row.version <= 1) {
        // Fresh game — nobody has thrown yet, run the Bull-Out reveal
        await showVsIntroOnlineReveal(gameState.legStarter);
    }
}
