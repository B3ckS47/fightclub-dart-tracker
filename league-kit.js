// ── LEAGUE (3K DARTS) HELPERS ──
// Shared by the match day planning and the appointment pages on desktop:
// loading the league match of an appointment (filled by sql/3k-liga.sql) and
// drawing its result with every single game. If the league tables do not
// exist yet, every loader answers null and the pages simply show nothing.
window.FcLeague = (function () {
    'use strict';

    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const avg = (score, darts) => darts ? score / darts * 3 : null;
    const fmt1 = n => n == null ? '–' : n.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const BLOCK = { 1: 'Block 1: Einzel', 2: 'Block 2: Doppel', 3: 'Block 3: Einzel' };

    // league match + games of one appointment, or null
    async function loadForAppointment(supa, apptId) {
        try {
            const { data: m, error } = await supa.from('league_matches').select('*').eq('appointment_id', apptId).maybeSingle();
            if (error || !m) return null;
            const { data: games } = await supa.from('league_games').select('*').eq('match_id', m.id).order('game_nr');
            return { match: m, games: games || [] };
        } catch (e) { return null; }
    }

    function outcome(m) {
        if (m.sets_for == null || m.sets_against == null) return null;
        return m.sets_for > m.sets_against ? 'win' : m.sets_for < m.sets_against ? 'loss' : 'draw';
    }
    const outcomeLabel = { win: 'Sieg', loss: 'Niederlage', draw: 'Unentschieden' };
    function resultChip(m) {
        const o = outcome(m);
        if (!o) return '';
        return `<span class="st-chip ${o === 'win' ? 'st-chip--win' : o === 'loss' ? 'st-chip--lose' : ''}">${m.sets_for}:${m.sets_against} ${outcomeLabel[o]}</span>`;
    }
    const where = m => m.is_home ? 'Heimspiel' : 'auswärts';

    // the result with every game, grouped by block
    function resultCard(m, games, opts) {
        const o = outcome(m);
        const team = (opts && opts.team) || 'DC Flight Club 47';
        if (!o) return '';
        const head = `<div class="lg-score"><span class="lg-team">${esc(team)}</span><b class="lg-sets is-${o}">${m.sets_for}<i>:</i>${m.sets_against}</b><span class="lg-team lg-team--opp">${esc(m.opponent)}</span></div>
            <p class="st-note lg-sub">${outcomeLabel[o]}, ${m.legs_for}:${m.legs_against} Legs, ${where(m)}</p>`;
        let body;
        if (opts && opts.noGames) body = '';
        else if (!games.length) {
            body = '<p class="st-note">Die einzelnen Spiele werden beim nächsten Abruf aus 3K geladen.</p>';
        } else {
            const rows = [];
            [1, 2, 3].forEach(b => {
                const list = games.filter(g => g.block === b);
                if (!list.length) return;
                rows.push(`<tr class="lg-block"><th colspan="6" scope="rowgroup">${BLOCK[b]}</th></tr>`);
                list.forEach(g => {
                    const won = g.legs_for > g.legs_against;
                    rows.push(`<tr class="${won ? 'is-won' : 'is-lost'}"><td class="lg-nr">${g.game_nr}</td>
                        <td class="lg-us">${esc(g.our_names || 'frei')}</td>
                        <td class="lg-legs"><span class="lg-pill ${won ? 'is-won' : 'is-lost'}">${g.legs_for ?? '–'}:${g.legs_against ?? '–'}</span></td>
                        <td class="lg-them">${esc(g.opp_names || 'frei')}</td>
                        <td class="num">${fmt1(avg(g.score_for, g.darts_for))}</td><td class="num lg-mute">${fmt1(avg(g.score_against, g.darts_against))}</td></tr>`);
                });
            });
            body = `<div class="st-scroll"><table class="st-table lg-games"><thead><tr><th scope="col">#</th><th scope="col">Wir</th><th scope="col">Legs</th><th scope="col">Gegner</th><th scope="col" class="num">Ø wir</th><th scope="col" class="num">Ø Gegner</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
        }
        return `<section class="st-card lg-result${opts && opts.noGames ? ' lg-result--compact' : ''}" aria-labelledby="lg-res-h"><div class="st-card-head"><h2 id="lg-res-h">Ergebnis</h2><span>${esc(m.round_name || '')}, laut 3K Darts</span></div>${head}${body}</section>`;
    }

    // per player of the squad: singles, doubles, average, best performances
    function playerStats(games, performances) {
        const st = new Map();
        const get = p => { if (!st.has(p)) st.set(p, { pass: p, sP: 0, sW: 0, lF: 0, lA: 0, darts: 0, score: 0, dP: 0, dW: 0, t80: 0, hf: 0 }); return st.get(p); };
        games.forEach(g => {
            (g.our_pass_nrs || []).forEach(p => {
                const s = get(p);
                const won = g.legs_for > g.legs_against;
                if (g.kind === 'DP') { s.dP++; if (won) s.dW++; return; }
                s.sP++; if (won) s.sW++;
                s.lF += g.legs_for || 0; s.lA += g.legs_against || 0;
                if (g.darts_for) { s.darts += g.darts_for; s.score += g.score_for || 0; }
            });
        });
        (performances || []).forEach(pf => {
            const s = get(pf.pass_nr);
            if (pf.type === 'HS') s.t80 += pf.count || 0;
            if (pf.type === 'HF') s.hf = Math.max(s.hf, pf.value || 0);
        });
        st.forEach(s => { s.avg = avg(s.score, s.darts); });
        return st;
    }

    return { loadForAppointment, resultCard, resultChip, outcome, where, playerStats, avg, fmt1, esc };
})();
