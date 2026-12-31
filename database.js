// Connect to the Database via Supabase
const SUPABASE_URL = 'https://daejfzypbnwtucwftkzn.supabase.co';
const SUPABASE_KEY = 'sb_publishable_xajv6XFl28cNrdMSohDhjg_aDyMT3Bl';
const supa = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let players    = [];
let rawHistory = [];   // full unfiltered history — used by time filter

// ── COMPUTE STATS FOR A PLAYER GIVEN A HISTORY SUBSET ──
function computeStats(history) {
    const totalGames = history.length;
    const gamesWon   = history.filter(h => h.is_win).length;
    const total180s  = history.reduce((sum, h) => sum + (h.one_eighties || 0), 0);
    const total26s   = history.reduce((sum, h) => sum + (h.twenty_sixes  || 0), 0);
    const avgGame    = totalGames > 0
        ? (history.reduce((sum, h) => sum + h.avg_game,    0) / totalGames).toFixed(2)
        : '0.00';
    const avgPre170  = totalGames > 0
        ? (history.reduce((sum, h) => sum + h.avg_pre_170, 0) / totalGames).toFixed(2)
        : '0.00';
    return {
        totalGames,
        gamesWon,
        gamesLost: totalGames - gamesWon,
        winRatio:  totalGames > 0 ? ((gamesWon / totalGames) * 100).toFixed(0) : 0,
        total180s,
        total26s,
        avgGame,
        avgPre170
    };
}

// ── APPLY A TIME FILTER AND RE-RENDER LEADERBOARD ──
function applyFilter(fromDate) {
    const filtered = fromDate
        ? rawHistory.filter(h => new Date(h.created_at) >= fromDate)
        : rawHistory;

    players = players.map(player => ({
        ...player,
        stats: computeStats(filtered.filter(h => h.player_id === player.id))
    }));

    players.sort((a, b) => {
        if (b.stats.winRatio !== a.stats.winRatio) return b.stats.winRatio - a.stats.winRatio;
        return b.stats.avgGame - a.stats.avgGame;
    });

    if (typeof updateStatsUI === 'function') updateStatsUI();
}

// --- DB ACTIONS ---
// Columns of game_history the pages need: the standings only use these few
// (about a third of the data of select('*')); pages that show more set
// window.FC_HISTORY_COLUMNS before DOMContentLoaded (statistik-desktop.js).
const HISTORY_COLUMNS_DEFAULT = 'id,created_at,player_id,is_win,avg_game,avg_pre_170,one_eighties,twenty_sixes';

// The last loaded players and games are kept in localStorage: a page draws them
// at once and then again with the fresh data from the database.
function historyCacheKey() { return 'fc47_cache_players:' + (window.FC_HISTORY_COLUMNS || HISTORY_COLUMNS_DEFAULT); }

function applyPlayers(rawPlayers, history, linkedList) {
    rawHistory        = history;
    const linkedIds   = new Set(linkedList);

    // Attach stats and member/guest flag to each player
    players = rawPlayers.map(player => ({
        ...player,
        isMember: linkedIds.has(player.id),
        stats: computeStats(rawHistory.filter(h => h.player_id === player.id))
    }));

    players.sort((a, b) => {
        // 1. Primary Sort: Win Rate (Highest first)
        if (b.stats.winRatio !== a.stats.winRatio) {
            return b.stats.winRatio - a.stats.winRatio;
        }
        // 2. Secondary Sort (Tie-breaker): Lifetime Average
        return b.stats.avgGame - a.stats.avgGame;
    });

    // Update the UI — functions may not exist on every page
    if (typeof updateDropdowns === 'function') updateDropdowns();
    if (typeof updateStatsUI === 'function') updateStatsUI();
    window.dispatchEvent(new Event('fc-players'));
}

let _playersFromCache = false;
async function fetchPlayers() {
    const cols = window.FC_HISTORY_COLUMNS || HISTORY_COLUMNS_DEFAULT;

    // 0. First call on this page: draw the cached copy right away
    if (!_playersFromCache && players.length === 0) {
        _playersFromCache = true;
        try {
            const c = JSON.parse(localStorage.getItem(historyCacheKey()) || 'null');
            if (c && Array.isArray(c.players) && Array.isArray(c.history)) applyPlayers(c.players, c.history, c.linked || []);
        } catch (e) { /* no or broken cache: just wait for the database */ }
    }

    // 1. Fetch Players, History and app_users simultaneously
    // game_history gets two rows per match and passed ~1000 rows quickly — a
    // plain select() would silently cut the newest games off every statistic.
    const [pRes, history, uRes] = await Promise.all([
        supa.from('players').select('*').order('name'),
        fetchAllRows(() => supa.from('game_history').select(cols).order('created_at').order('id'))
            .catch(e => { console.error('Fetch Error (game_history):', e); return null; }),
        supa.from('app_users').select('player_id').not('player_id', 'is', null)
    ]);

    if (pRes.error || history === null) {
        if (pRes.error) console.error("Fetch Error:", pRes.error);
        return;
    }

    const rawPlayers = pRes.data || [];
    const linked     = (uRes.data || []).map(u => u.player_id);
    applyPlayers(rawPlayers, history, linked);
    try { localStorage.setItem(historyCacheKey(), JSON.stringify({ players: rawPlayers, history, linked })); }
    catch (e) { try { localStorage.removeItem(historyCacheKey()); } catch (x) {} }
}

// Add new Members to the Club
async function registerPlayer() {
    const name = document.getElementById('reg-name').value.trim();
    if (!name) return;
    const { error } = await fcDb.from('players').insert([{ name }]);
    if (error) {
        showToast(error.message, 'error');
    } else {
        document.getElementById('reg-name').value = "";
        await fetchPlayers();
    }
}

// Delete Members from the Club
async function deletePlayer(playerId, playerName) {
    const ok1 = await showConfirm('Spieler löschen', `„${playerName}" wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.`, '⚠️');
    if (!ok1) return;

    const ok2 = await showConfirm('Letzte Warnung', `Hiermit wird AUCH die gesamte Spielhistorie von ${playerName} gelöscht!`, '🚨');
    if (!ok2) return;

    // 1. Delete Match History first
    const { error: matchError } = await fcDb
        .from('game_history')
        .delete()
        .eq('player_id', playerId);

    if (matchError) {
        console.error("Error clearing match history:", matchError);
    }

    // 2. Delete Player from 'players' table
    const { error: playerError } = await fcDb
        .from('players')
        .delete()
        .eq('id', playerId);

    if (playerError) {
        showToast('Fehler: ' + playerError.message, 'error');
        return;
    }

    // 3. Refresh
    await fetchPlayers();
    showPage('stats-page');
    showToast(`${playerName} wurde entfernt.`, 'success');
}

// Sends the Statistics of both Players to Supabase.
// Returns the ids of the inserted rows so the caller can remove them again
// if the final throw is undone from the result popup.
async function saveMatchToSupabase() {
    const insertedIds = [];
    // Check if players array actually has data
    if (!players || players.length === 0) {
        console.error("No players loaded. Refreshing...");
        await fetchPlayers();
    }
    console.log("Saving match statistics...");

    for (let i = 0; i < 2; i++) {
        console.log("Saving match statistics...");
        const pName = gameState.pNames[i];
        // The opponent is the "other" index (if i is 0, opponent is 1; if i is 1, opponent is 0)
        const opponentIdx = i === 0 ? 1 : 0;
        const pStats = gameState.stats[i];
        const legsWon = Number(gameState.legScore[i]);
        const legsLost = Number(gameState.legScore[opponentIdx]);

        // Find the player's UUID from our local 'players' list
        const playerObj = players.find(p => p.name === pName);
        if (!playerObj) continue;

        // Calculate Averages
        const gameAvg = pStats.dartsThrown > 0
            ? (pStats.totalPoints / (pStats.dartsThrown / 3)).toFixed(2)
            : 0;

        const pre170Avg = pStats.dartsPre170 > 0
            ? (pStats.pointsPre170 / (pStats.dartsPre170 / 3)).toFixed(2)
            : 0;

        // Tournament match this game belongs to (tournament-logic.js) — only set for tournament
        // games, so everything else is saved exactly as before
        const tournamentMatchId = (typeof _tournMatchId !== 'undefined' && _tournMatchId) ? _tournMatchId : null;

        const matchData = {
            ...(tournamentMatchId ? { tournament_match_id: tournamentMatchId } : {}),
            player_id: playerObj.id,
            player_name: pName,
            opponent_name: gameState.pNames[opponentIdx],
            // Explicitly force a Boolean result
            is_win: legsWon > legsLost,
            legs_won: legsWon,
            legs_lost: legsLost,
            leg_count: legsWon + legsLost,
            avg_game: parseFloat(gameAvg),
            avg_pre_170: parseFloat(pre170Avg),
            one_eighties: pStats.oneEighties,
            twenty_sixes: pStats.twentySixes,
            high_finishes: pStats.highFinishes || 0,   // finishes >= HIGH_FINISH_MIN (game-logic.js)
            highest_finish: pStats.highFinish || 0,
            closing_darts: pStats.dartsToClose
        };
        // counted from the visit totals since December 2026 (sql/statistik-werte.sql)
        const extra = {
            scores_60:        pStats.scores60 || 0,
            scores_100:       pStats.scores100 || 0,
            scores_140:       pStats.scores140 || 0,
            first9_avg:       pStats.first9Darts > 0 ? parseFloat((pStats.first9Points / (pStats.first9Darts / 3)).toFixed(2)) : null,
            best_leg_visits:  pStats.bestLegVisits || null,
            checkout_chances: pStats.checkoutChances || 0
        };

        let { data, error } = await fcDb.from('game_history').insert([{ ...matchData, ...extra }]).select('id');
        // Without the new columns in the database the game is still saved, just without them
        if (error && /scores_|first9|best_leg|checkout_chances|column/i.test(error.message || '')) {
            console.warn('Neue Statistikwerte nicht gespeichert (SQL fehlt?):', error.message);
            ({ data, error } = await fcDb.from('game_history').insert([matchData]).select('id'));
        }
        if (error) {
            console.error(`Supabase Error for ${pName}:`, error.message);
        } else {
            console.log(`Stats saved for ${pName}`);
            (data || []).forEach(r => insertedIds.push(r.id));
        }
    }
    return insertedIds;
}

// Doppel: eine Zeile je Spieler, gespeichert über eine eigene, geprüfte
// Datenbankfunktion (sql/doppel-statistik.sql). Fehlt sie noch, läuft das Spiel
// normal weiter, nur ohne Doppel-Statistik.
async function saveDoublesMatchToSupabase() {
    if (!players || players.length === 0) await fetchPlayers();
    const matchId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID()
        : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
    const tm = (typeof _tournMatchId !== 'undefined' && _tournMatchId) ? String(_tournMatchId) : null;
    const rows = [];
    [0, 1].forEach(t => [0, 1].forEach(i => {
        const idx  = t * 2 + i;
        const s    = gameState.stats[idx];
        const name = gameState.teamPlayers[t][i];
        const p    = players.find(x => x.name === name);
        const legsWon = Number(gameState.legScore[t]), legsLost = Number(gameState.legScore[1 - t]);
        rows.push({
            match_id: matchId,
            player_id: p ? String(p.id) : null,
            player_name: name,
            partner_name: gameState.teamPlayers[t][1 - i],
            opponent_names: gameState.pNames[1 - t],
            is_win: legsWon > legsLost,
            legs_won: legsWon,
            legs_lost: legsLost,
            darts: s.dartsThrown,
            points: s.totalPoints,
            avg_game: s.dartsThrown > 0 ? parseFloat((s.totalPoints / (s.dartsThrown / 3)).toFixed(2)) : 0,
            first9_avg: s.first9Darts > 0 ? parseFloat((s.first9Points / (s.first9Darts / 3)).toFixed(2)) : null,
            one_eighties: s.oneEighties,
            twenty_sixes: s.twentySixes,
            scores_60: s.scores60 || 0,
            scores_100: s.scores100 || 0,
            scores_140: s.scores140 || 0,
            high_finishes: s.highFinishes || 0,
            highest_finish: s.highFinish || 0,
            checkout_chances: s.checkoutChances || 0,
            checkouts: (gameState.visitLog || []).filter(v => v.p !== 'B' && v.r === 0 && v.t === idx).length,
            tournament_match_id: tm
        });
    }));
    const { data, error } = await supa.rpc('doubles_history_save', { p_token: window.fcToken(), p_rows: rows });
    if (error) {
        console.warn('Doppel-Statistik nicht gespeichert (sql/doppel-statistik.sql ausgeführt?):', error.message);
        return [];
    }
    return data || [];
}

// Function to delete single Games
async function deleteMatch(matchId, playerId) {
    const ok = await showConfirm('Spiel löschen', 'Diesen Spieleintrag wirklich löschen? Die Statistiken werden dauerhaft geändert.');
    if (!ok) return;

    const { error } = await fcDb
        .from('game_history')
        .delete()
        .eq('id', matchId);

    if (error) {
        showToast('Fehler: ' + error.message, 'error');
        return;
    }

    await fetchPlayers();
    openPlayerProfile(playerId);
}

window.saveMatchToSupabase = saveMatchToSupabase;