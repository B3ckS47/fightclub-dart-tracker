// ── LINEUP, DESKTOP ──
// From 1024px spieltag-detail.html becomes a lineup board: on the left the
// members who said yes (by club points, with the average of the last 30 days
// and in which blocks they already stand), on the right the three blocks side
// by side (6 singles, 3 doubles, 6 singles). A player is placed by clicking
// him and then a place, by clicking a place and then him, or by dragging him
// onto the place. "Nach Punkten füllen" fills the free places, "Als Text
// kopieren" puts the lineup on the clipboard for the group chat. The page
// computes the players (attendees) and loads the saved lineup (existing);
// saving writes gameday_lineups like the page does and redraws the page's own
// selects too. Below 1024px the same page; on phones one block at a time
// (a switch), a tap on a place opens the players who said yes as a sheet, and
// "Nach Punkten füllen" and "Speichern" stay at the bottom.
// A match day that is over shows, for everyone, how it was played: the result
// from 3K Darts and the 15 games in their blocks with our players (linked by
// their NWDV number). Planning upcoming match days stays with the admins;
// members who open one land on the appointment instead.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const mqPhone = window.matchMedia('(max-width: 767px)');
    let blockTab = 1;                // phones: the block shown
    const html = document.documentElement;
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const pad = n => String(n).padStart(2, '0');
    const BLOCKS = [
        { num: 1, slots: 6, doubles: false, title: 'Block 1: Einzel', short: 'E1' },
        { num: 2, slots: 3, doubles: true, title: 'Block 2: Doppel', short: 'D' },
        { num: 3, slots: 6, doubles: false, title: 'Block 3: Einzel', short: 'E3' }
    ];
    const SLOTS = BLOCKS.reduce((s, b) => s + b.slots, 0);

    let ready = false, root = null, dirty = false;
    let lineup = new Map();          // "b-s" -> [p1, p2]
    let selPlayer = null;            // player id
    let selSlot = null;              // { b, s, i }
    let extra = null;                // { players, members, votes, season, league }
    const me = (() => { try { return JSON.parse(sessionStorage.getItem('fc47_user') || '{}'); } catch (e) { return {}; } })();
    const isAdmin = me.role === 'admin';
    const isGuestMe = me.role === 'guest' || me.membership === 'guest';
    const isOver = a => (a.end_time ? new Date(a.end_time) : new Date(startOf(a).getTime() + 6 * 3600000)) < new Date();

    const key = (b, s) => `${b}-${s}`;
    const get = (b, s) => lineup.get(key(b, s)) || [null, null];
    const inBlock = (b, pid) => { for (let s = 1; s <= BLOCKS.find(x => x.num === b).slots; s++) { const v = get(b, s); if (String(v[0]) === String(pid) || String(v[1]) === String(pid)) return { s, i: String(v[0]) === String(pid) ? 0 : 1 }; } return null; };
    const startOf = a => new Date(a.start_time || a.date);

    function fromExisting() {
        lineup = new Map();
        Object.entries(existing || {}).forEach(([k, v]) => lineup.set(k, [v.player1_id ? String(v.player1_id) : null, v.player2_id ? String(v.player2_id) : null]));
    }

    function player(pid) {
        const a = (attendees || []).find(p => String(p.player_id) === String(pid));
        const p = extra && extra.players ? extra.players.get(String(pid)) : null;
        return { id: String(pid), name: a ? a.name : p ? p.name : '?', avatar: p ? p.avatar_url : null, avg: a ? a.avg30 : '–', points: a ? a.points : null, yes: !!a };
    }
    function avatar(pid, size) {
        const p = player(pid);
        const s = size || 30;
        return `<span class="st-av" style="width:${s}px;height:${s}px;font-size:${Math.max(9, Math.round(s * 0.36))}px">${p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : esc(p.name.slice(0, 2).toUpperCase())}</span>`;
    }
    const fmtAvg = a => a === '–' || a == null ? '–' : Number(a).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

    // ── data the page does not load: everyone's answers, avatars, season appearances ──
    async function loadExtra() {
        extra = 'loading';
        try {
            let pRes = await supa.from('players').select('id, name, avatar_url, nwdv_pass_nr');
            if (pRes.error) pRes = await supa.from('players').select('id, name, avatar_url');
            const [uRes, vRes, gRes] = await Promise.all([
                (async () => {
                    const r = await supa.from('app_users').select('id, player_id, role, membership').in('role', ['member', 'admin']);
                    return r.error ? await supa.from('app_users').select('id, player_id, role').in('role', ['member', 'admin']) : r;
                })(),
                supa.from('appointment_votes').select('user_id, vote, is_guest').eq('appointment_id', apptId),
                supa.from('appointments').select('id, date, start_time').eq('type', 'Gameday')
            ]);
            // the league match of this match day (3K Darts), if sql/3k-liga.sql is set up
            const league = window.FcLeague ? await window.FcLeague.loadForAppointment(supa, apptId) : null;
            const now = new Date(), s0 = new Date(now.getFullYear(), 7, 1), from = now >= s0 ? s0 : new Date(now.getFullYear() - 1, 7, 1);
            const seasonIds = (gRes.data || []).filter(a => String(a.id) !== String(apptId) && startOf(a) >= from && startOf(a) < now).map(a => a.id);
            const lineups = seasonIds.length ? await fetchAllRows(() => supa.from('gameday_lineups').select('appointment_id, player1_id, player2_id').in('appointment_id', seasonIds).order('appointment_id').order('bracket').order('slot')) : [];
            const season = new Map();
            lineups.forEach(l => [l.player1_id, l.player2_id].filter(Boolean).forEach(pid => season.set(String(pid), (season.get(String(pid)) || 0) + 1)));
            extra = {
                players: new Map((pRes.data || []).map(p => [String(p.id), p])),
                members: (uRes.data || []).filter(u => u.player_id && u.membership !== 'passive'),
                votes: vRes.data || [],
                season,
                league
            };
        } catch (e) {
            console.error('Aufstellung (Desktop):', e);
            extra = { players: new Map(), members: [], votes: [], season: new Map(), league: null };
        }
        draw();
    }

    // ── placing ──
    function place(b, s, i, pid) {
        const blk = BLOCKS.find(x => x.num === b);
        const was = inBlock(b, pid);
        if (was && !(was.s === s && was.i === i)) {
            // moving inside a block: free the old place
            const v = get(b, was.s).slice(); v[was.i] = null; lineup.set(key(b, was.s), v);
        }
        const v = get(b, s).slice();
        v[i] = String(pid);
        if (!blk.doubles) v[1] = null;
        lineup.set(key(b, s), v);
        dirty = true; selPlayer = null; selSlot = null;
        draw();
    }
    function clear(b, s, i) {
        const v = get(b, s).slice(); v[i] = null; lineup.set(key(b, s), v);
        dirty = true; draw();
    }

    function autoFill() {
        const ranked = (attendees || []).map(a => String(a.player_id));      // already sorted by points
        if (!ranked.length) { showToast('Keine Zusagen zum Aufstellen.', 'info'); return; }
        const season = extra && extra.season ? extra.season : new Map();
        const top = ranked.slice(0, 6);
        const extras = ranked.slice(6).sort((x, y) => (season.get(x) || 0) - (season.get(y) || 0));
        const byPoints = list => list.slice().sort((x, y) => ranked.indexOf(x) - ranked.indexOf(y));
        // block 3: the extra players first, filled up with the best; doubles: remaining extras, then the best
        const b3 = byPoints([...extras.slice(0, 6), ...top].slice(0, 6));
        const b2 = [...extras.slice(6), ...top].slice(0, 6);
        const plan = { 1: top, 2: b2, 3: b3 };
        let n = 0;
        BLOCKS.forEach(blk => {
            const queue = plan[blk.num].filter(pid => !inBlock(blk.num, pid));
            for (let s = 1; s <= blk.slots; s++) {
                const v = get(blk.num, s).slice();
                for (let i = 0; i < (blk.doubles ? 2 : 1); i++) {
                    if (v[i] || !queue.length) continue;
                    v[i] = queue.shift(); n++;
                }
                lineup.set(key(blk.num, s), v);
            }
        });
        if (n) { dirty = true; draw(); showToast(`${n} ${n === 1 ? 'Platz' : 'Plätze'} nach Punkten gefüllt.`, 'success'); }
        else showToast('Keine freien Plätze, die sich füllen lassen.', 'info');
    }

    async function save() {
        const rows = [];
        BLOCKS.forEach(blk => { for (let s = 1; s <= blk.slots; s++) { const v = get(blk.num, s); rows.push({ appointment_id: apptId, bracket: blk.num, slot: s, player1_id: v[0] || null, player2_id: blk.doubles ? (v[1] || null) : null }); } });
        const btn = root.querySelector('[data-act="save"]');
        if (btn) btn.disabled = true;
        const { error } = await fcDb.from('gameday_lineups').upsert(rows, { onConflict: 'appointment_id,bracket,slot' });
        if (btn) btn.disabled = false;
        if (error) { showToast('Fehler beim Speichern: ' + error.message, 'error'); return; }
        existing = {};
        rows.forEach(r => { existing[key(r.bracket, r.slot)] = { player1_id: r.player1_id, player2_id: r.player2_id }; });
        BLOCKS.forEach(b => renderBracket({ num: b.num, slots: b.slots, type: b.doubles ? 'doubles' : 'singles' }));   // the page's own selects
        dirty = false;
        draw();
        showToast('Aufstellung gespeichert!', 'success');
    }

    function lineupText() {
        const a = window.fcAppt || {};
        const d = a.date ? startOf(a) : null;
        const head = `Spieltag ${d ? `${d.toLocaleDateString('de-DE', { weekday: 'short' })} ${d.getDate()}.${d.getMonth() + 1}.${a.start_time ? `, ${pad(d.getHours())}:${pad(d.getMinutes())} Uhr` : ''}` : ''}: ${a.title || ''}${a.place ? ` (${a.place})` : ''}`;
        const name = pid => pid ? player(pid).name : 'offen';
        const lines = BLOCKS.map(blk => {
            const parts = [];
            for (let s = 1; s <= blk.slots; s++) { const v = get(blk.num, s); parts.push(`${s} ${blk.doubles ? `${name(v[0])}/${name(v[1])}` : name(v[0])}`); }
            return `${blk.title.replace(':', '')}: ${parts.join(', ')}`;
        });
        return [head, '', ...lines].join('\n');
    }
    async function copyText() {
        const t = lineupText();
        try { await navigator.clipboard.writeText(t); }
        catch (e) { const ta = Object.assign(document.createElement('textarea'), { value: t }); document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
        showToast('Aufstellung als Text kopiert.', 'success');
    }

    // ── events ──
    function ensure() {
        if (root && root.isConnected) return root;
        root = document.createElement('div');
        root.className = 'st tm sp';
        root.addEventListener('click', e => {
            const el = e.target.closest('[data-act]');
            if (!el) return;
            const a = el.dataset.act;
            const b = Number(el.dataset.b), s = Number(el.dataset.s), i = Number(el.dataset.i);
            if (a === 'pick') {
                const pid = el.dataset.pid;
                if (selSlot) { place(selSlot.b, selSlot.s, selSlot.i, pid); return; }
                selPlayer = selPlayer === pid ? null : pid; draw();
            } else if (a === 'slot') {
                if (selPlayer) { place(b, s, i, selPlayer); return; }
                selSlot = selSlot && selSlot.b === b && selSlot.s === s && selSlot.i === i ? null : { b, s, i }; draw();
            } else if (a === 'clear') { e.stopPropagation(); clear(b, s, i); }
            else if (a === 'fill') autoFill();
            else if (a === 'copy') copyText();
            else if (a === 'reset') { BLOCKS.forEach(blk => { for (let x = 1; x <= blk.slots; x++) lineup.set(key(blk.num, x), [null, null]); }); dirty = true; selPlayer = selSlot = null; draw(); }
            else if (a === 'save') save();
            else if (a === 'cancel') { const was = selSlot; selPlayer = selSlot = null; draw(); if (was) focusSlot(was); }
            else if (a === 'block') { blockTab = Number(el.dataset.blk); selSlot = null; draw(); }
        });
        root.addEventListener('dragstart', e => { const el = e.target.closest('[data-act="pick"]'); if (el) { e.dataTransfer.setData('text/plain', el.dataset.pid); e.dataTransfer.effectAllowed = 'move'; } });
        root.addEventListener('dragover', e => { const el = e.target.closest('[data-act="slot"]'); if (el) { e.preventDefault(); el.classList.add('is-over'); } });
        root.addEventListener('dragleave', e => { const el = e.target.closest('[data-act="slot"]'); if (el) el.classList.remove('is-over'); });
        root.addEventListener('drop', e => {
            const el = e.target.closest('[data-act="slot"]');
            if (!el) return;
            e.preventDefault();
            const pid = e.dataTransfer.getData('text/plain');
            if (pid) place(Number(el.dataset.b), Number(el.dataset.s), Number(el.dataset.i), pid);
        });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && (selPlayer || selSlot)) { const was = selSlot; selPlayer = selSlot = null; draw(); if (was) focusSlot(was); } });
        window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });
        document.querySelector('.app-wrapper').appendChild(root);
        return root;
    }


    // ── a match day that is over: how it was played ──
    function drawPast(el, a) {
        const d = startOf(a);
        const L = window.FcLeague;
        const loaded = extra && extra !== 'loading';
        const lg = loaded ? extra.league : null;
        const m = lg ? lg.match : null;
        const games = lg ? lg.games : [];
        const byPass = new Map();
        if (loaded) extra.players.forEach(p => { if (p.nwdv_pass_nr != null) byPass.set(Number(p.nwdv_pass_nr), p); });
        const av = (p, name, s) => `<span class="st-av" style="width:${s}px;height:${s}px;font-size:${Math.max(9, Math.round(s * 0.36))}px">${p && p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : esc(String((p && p.name) || name || '?').slice(0, 2).toUpperCase())}</span>`;
        // our side of a game: FlightClub profiles where linked, else the 3K names
        const ours = g => {
            const names = String(g.our_names || '').split(' & ');
            const nrs = g.our_pass_nrs || [];
            return names.map((n, i) => { const p = byPass.get(Number(nrs[i])); return { p, name: p ? p.name : n, full: n }; }).filter(x => x.full);
        };
        const who = list => list.length ? list.map(x => `<span class="lg-p">${av(x.p, x.name, 26)}<span title="${esc(x.full)}">${esc(x.name)}</span></span>`).join('') : '<span class="lg-p lg-free">frei</span>';

        let blocks = '', note = '', side = '';
        if (games.length) {
            blocks = BLOCKS.map(blk => {
                const list = games.filter(g => g.block === blk.num);
                const won = list.filter(g => g.legs_for > g.legs_against).length;
                const rows = list.map((g, i) => {
                    const w = g.legs_for > g.legs_against;
                    const avg = g.kind === 'DP' ? null : L.avg(g.score_for, g.darts_for);
                    return `<div class="lg-row ${w ? 'is-won' : 'is-lost'}"><b class="sp-num">${i + 1}</b><div class="lg-who">${who(ours(g))}<small>gegen ${esc(g.opp_names || 'frei')}</small></div>
                        <div class="lg-res"><span class="lg-pill ${w ? 'is-won' : 'is-lost'}">${g.legs_for ?? '–'}:${g.legs_against ?? '–'}</span>${avg != null ? `<small>Ø ${L.fmt1(avg)}</small>` : ''}</div></div>`;
                }).join('');
                return `<section class="st-card sp-block lg-blk" aria-labelledby="lg-b${blk.num}"><div class="st-card-head"><h2 id="lg-b${blk.num}" class="st-h3">${blk.title}</h2><span class="st-chip ${won * 2 > list.length ? 'st-chip--win' : won * 2 < list.length ? 'st-chip--lose' : ''}">${won}:${list.length - won}</span></div>${rows}</section>`;
            }).join('');
            // our players of the evening
            const per = new Map();
            games.forEach(g => ours(g).forEach(x => {
                const k = x.p ? 'p' + x.p.id : 'n' + x.full;
                const r = per.get(k) || { x, sP: 0, sW: 0, dP: 0, dW: 0, darts: 0, score: 0 };
                const w = g.legs_for > g.legs_against;
                if (g.kind === 'DP') { r.dP++; if (w) r.dW++; }
                else { r.sP++; if (w) r.sW++; if (g.darts_for) { r.darts += g.darts_for; r.score += g.score_for || 0; } }
                per.set(k, r);
            }));
            const rows = [...per.values()].map(r => ({ ...r, avg: L.avg(r.score, r.darts) })).sort((p, q) => (q.avg || 0) - (p.avg || 0) || q.sW - p.sW);
            side = `<section class="st-card st-card--table" aria-labelledby="lg-pl-h"><div class="st-card-head"><h2 id="lg-pl-h" class="st-h3">Unsere Spieler</h2><span>${rows.length} eingesetzt</span></div>
                <div class="st-scroll"><table class="st-table lg-pl"><thead><tr><th scope="col">Spieler</th><th scope="col" class="num">Einzel</th><th scope="col" class="num">Doppel</th><th scope="col" class="num">Ø</th></tr></thead><tbody>
                ${rows.map(r => `<tr><td><span class="st-who">${av(r.x.p, r.x.name, 28)}<span>${esc(r.x.name)}</span></span></td><td class="num">${r.sP ? `${r.sW}–${r.sP - r.sW}` : '–'}</td><td class="num">${r.dP ? `${r.dW}–${r.dP - r.dW}` : '–'}</td><td class="num"><b>${L.fmt1(r.avg)}</b></td></tr>`).join('')}</tbody></table></div>
                <p class="st-note">Siege–Niederlagen. Der Ø zählt die Einzel des Abends.</p></section>`;
        } else {
            // no report yet: the saved lineup, read only
            const any = [...lineup.values()].some(v => v[0] || v[1]);
            blocks = BLOCKS.map(blk => {
                let rows = '';
                for (let x = 1; x <= blk.slots; x++) {
                    const v = get(blk.num, x).filter(Boolean).map(pid => { const p = player(pid); return { p: { name: p.name, avatar_url: p.avatar }, name: p.name, full: p.name }; });
                    rows += `<div class="lg-row"><b class="sp-num">${x}</b><div class="lg-who">${who(v)}</div></div>`;
                }
                return `<section class="st-card sp-block lg-blk"><div class="st-card-head"><h2 class="st-h3">${blk.title}</h2></div>${rows}</section>`;
            }).join('');
            note = `<p class="st-note lg-wait">${!loaded ? 'Lade den Spielbericht…' : m ? 'Der Spielbericht ist noch nicht geladen. Er kommt mit dem nächsten Abruf aus 3K Darts.' : 'Für diesen Spieltag gibt es keinen Spielbericht aus 3K Darts.'}${any ? ' Bis dahin steht hier die gespeicherte Aufstellung.' : ''}</p>`;
        }

        el.innerHTML = `<nav class="tm-crumbs" aria-label="Navigation"><span><a href="spieltag.html" class="st-link">Liga</a><span aria-hidden="true">›</span><span>${esc(a.title)}</span></span></nav>
            <section class="st-card tm-dhead${m ? (m.is_home ? ' tm-dhead--home' : ' tm-dhead--away') : ''}">
                <div class="tm-hero-top"><span class="tm-tile tm-tile--lg" aria-hidden="true"><small>${d.toLocaleDateString('de-DE', { weekday: 'short' }).replace(/\.?$/, '.')}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString('de-DE', { month: 'short' })}</small></span>
                    <div class="tm-hero-text"><span class="tm-meta"><span class="tm-chip tm-t2">Spieltag</span>${m ? `<span class="st-chip ${m.is_home ? 'st-chip--blue' : ''}">${esc(m.round_name)}, ${m.is_home ? 'Heimspiel' : 'auswärts'}</span>` : ''}<span class="st-chip">Gespielt</span></span>
                        <h1>${esc(a.title)}</h1>
                        <div class="tm-info"><span>${d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${a.start_time ? `, ${pad(d.getHours())}:${pad(d.getMinutes())} Uhr` : ''}</span>${a.place ? `<span>${esc(a.place)}</span>` : ''}${isGuestMe ? '' : `<a class="st-link" href="schedule.html?id=${encodeURIComponent(a.id)}">Zum Termin</a>`}</div></div></div>
            </section>
            ${m ? L.resultCard(m, games, { noGames: true }) : ''}${note}
            <div class="lg-blocks">${blocks}</div>${side}`;
        document.title = `FlightClub · ${a.title}`;
    }

    function focusSlot(x) { const b = root && root.querySelector(`[data-act="slot"][data-b="${x.b}"][data-s="${x.s}"][data-i="${x.i}"]`); if (b) b.focus(); }

    // ── draw ──
    function slotHtml(blk, s, i) {
        const pid = get(blk.num, s)[i];
        const sel = selSlot && selSlot.b === blk.num && selSlot.s === s && selSlot.i === i;
        const label = `${blk.title}, ${blk.doubles ? `Doppel ${s}, ${i ? 'Partner' : 'Spieler'}` : `Spiel ${s}`}`;
        if (pid) {
            const p = player(pid);
            return `<span class="sp-seat"><button type="button" class="sp-slot is-filled${sel ? ' is-sel' : ''}${p.yes ? '' : ' is-warn'}" data-act="slot" data-b="${blk.num}" data-s="${s}" data-i="${i}" aria-label="${esc(label)}: ${esc(p.name)}">${avatar(pid, 26)}<span>${esc(p.name)}</span></button><button type="button" class="st-x sp-x" data-act="clear" data-b="${blk.num}" data-s="${s}" data-i="${i}" aria-label="${esc(p.name)} entfernen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></span>`;
        }
        const can = selPlayer && !inBlock(blk.num, selPlayer);
        const txt = sel ? 'Spieler links wählen' : can ? `${esc(player(selPlayer).name)} hier einsetzen` : blk.doubles && i ? 'Partner frei' : 'frei';
        return `<button type="button" class="sp-slot${sel ? ' is-sel' : ''}${can ? ' is-target' : ''}" data-act="slot" data-b="${blk.num}" data-s="${s}" data-i="${i}" aria-label="${esc(label)}: frei">${txt}</button>`;
    }

    function draw() {
        html.classList.add('fc-sp-d', 'fc-vr');
        const el = ensure();
        const a = window.fcAppt;
        const phone = mqPhone.matches;
        if (!ready || !a) {
            el.innerHTML = `<div class="st-card st-skel" style="height:200px"></div><div class="sp-grid"><section class="st-card st-skel" style="height:560px"></section><section class="st-card st-skel" style="height:560px"></section></div>`;
            return;
        }
        if (!extra) loadExtra();
        if (isOver(a)) { drawPast(el, a); return; }
        if (!isAdmin) { location.replace(isGuestMe ? 'spieltag.html' : 'schedule.html?id=' + encodeURIComponent(a.id)); return; }
        const d = startOf(a);
        const placed = BLOCKS.reduce((n, blk) => { for (let s = 1; s <= blk.slots; s++) { const v = get(blk.num, s); if (v[0] && (!blk.doubles || v[1])) n++; } return n; }, 0);
        const att = attendees || [];
        const lm = extra && extra !== 'loading' && extra.league ? extra.league.match : null;
        const resultCard = lm ? window.FcLeague.resultCard(lm, extra.league.games) : '';

        // pool
        const pool = att.map(p => {
            const pid = String(p.player_id);
            const badges = BLOCKS.map(blk => `<i class="${inBlock(blk.num, pid) ? 'is-on' : ''}" title="${blk.title}${inBlock(blk.num, pid) ? '' : ' (noch nicht)'}">${blk.short}</i>`).join('');
            return `<button type="button" class="sp-player" data-act="pick" data-pid="${esc(pid)}" draggable="true" aria-pressed="${selPlayer === pid}">${avatar(pid, 34)}<span class="sp-player-text"><b>${esc(p.name)}</b><small>Ø ${fmtAvg(p.avg30)} · ${p.points} Punkte</small></span><span class="sp-badges" aria-hidden="true">${badges}</span></button>`;
        }).join('');
        let others = '';
        if (extra && extra !== 'loading') {
            const yesIds = new Set(att.map(p => String(p.player_id)));
            const voteOf = uid => extra.votes.find(v => String(v.user_id) === String(uid));
            const rest = extra.members.filter(u => !yesIds.has(String(u.player_id))).map(u => {
                const v = voteOf(u.id);
                const p = extra.players.get(String(u.player_id));
                return { name: p ? p.name : '?', no: v && v.vote === 'no' };
            }).sort((x, y) => (y.no - x.no) || x.name.localeCompare(y.name, 'de'));
            if (rest.length) others = `<div class="sp-others"><b>Abgesagt oder keine Antwort</b><span>${rest.map(r => esc(r.name) + (r.no ? ' (abgesagt)' : '')).join(', ')}</span></div>`;
        }
        const poolCard = `<section class="st-card sp-pool" aria-labelledby="sp-pool-h"><div class="st-card-head"><h2 id="sp-pool-h" class="st-h3">Zugesagt, ${att.length}</h2><span>nach Punkten</span></div>
            <p class="st-note">${phone ? 'Tippe auf einen Platz und wähle den Spieler, oder tippe erst den Spieler und dann den Platz.' : 'Spieler anklicken und dann einen freien Platz, oder auf den Platz ziehen.'} ${phone ? '' : 'E1, D und E3 zeigen, in welchem Block jemand schon steht. Ø sind die letzten 30 Tage.'}</p>
            ${att.length ? `<div class="sp-players">${pool}</div>` : '<p class="st-note">Noch keine Zusagen von Mitgliedern.</p>'}${others}</section>`;

        // hints
        const hints = [];
        if (att.length < 5) hints.push(`Nur ${att.length} ${att.length === 1 ? 'Zusage' : 'Zusagen'}. Zum Antreten braucht ihr mindestens 5 Spieler.`);
        else if (att.length < 6) hints.push(`Nur ${att.length} Zusagen. Pro Einzel-Block braucht ihr 6 Spieler, ein freier Platz wird 3:0 für den Gegner gewertet.`);
        const gone = new Set();
        lineup.forEach(v => v.forEach(pid => { if (pid && !player(pid).yes) gone.add(player(pid).name); }));
        if (gone.size) hints.push(`${[...gone].join(', ')} ${gone.size === 1 ? 'steht' : 'stehen'} in der Aufstellung, ${gone.size === 1 ? 'hat' : 'haben'} aber nicht zugesagt.`);
        if (selPlayer) hints.push(`${esc(player(selPlayer).name)} ist ausgewählt: ${phone ? 'Tippe' : 'Klicke'} einen freien Platz. <button type="button" class="sp-link-btn" data-act="cancel">Abbrechen</button>`);
        else if (selSlot && !phone) hints.push(`Platz ausgewählt: Klicke links einen Spieler. <button type="button" class="sp-link-btn" data-act="cancel">Abbrechen</button>`);

        const blocks = BLOCKS.filter(blk => !phone || blk.num === blockTab).map(blk => {
            let n = 0, slots = '';
            for (let s = 1; s <= blk.slots; s++) {
                const v = get(blk.num, s);
                if (v[0] && (!blk.doubles || v[1])) n++;
                slots += `<div class="sp-row"><b class="sp-num">${s}</b><span class="sp-seats">${slotHtml(blk, s, 0)}${blk.doubles ? slotHtml(blk, s, 1) : ''}</span></div>`;
            }
            return `<section class="st-card sp-block" aria-labelledby="sp-b${blk.num}"><div class="st-card-head"><h2 id="sp-b${blk.num}" class="st-h3">${blk.title}</h2><span class="st-chip ${n === blk.slots ? 'st-chip--win' : n ? 'st-chip--gold' : ''}">${n} von ${blk.slots}</span></div>${slots}</section>`;
        }).join('');

        // phones: the block switch, the sheet with the players, the fixed bar
        const blockSeg = phone ? `<div class="st-seg sp-btabs" role="group" aria-label="Block">${BLOCKS.map(blk => { let n = 0; for (let x = 1; x <= blk.slots; x++) { const v = get(blk.num, x); if (v[0] && (!blk.doubles || v[1])) n++; } return `<button type="button" data-act="block" data-blk="${blk.num}" aria-pressed="${blockTab === blk.num}">${blk.doubles ? 'Doppel' : `Einzel ${blk.num === 1 ? 1 : 2}`}<small>${n}/${blk.slots}</small></button>`; }).join('')}</div>` : '';
        let sheetHtml = '';
        if (phone && selSlot) {
            const blk = BLOCKS.find(x => x.num === selSlot.b);
            const cur = get(selSlot.b, selSlot.s)[selSlot.i];
            const list = att.map(p => {
                const pid = String(p.player_id);
                const here = inBlock(blk.num, pid);
                const n = BLOCKS.filter(x => inBlock(x.num, pid)).length;
                return `<button type="button" class="sp-pick" data-act="pick" data-pid="${esc(pid)}" aria-pressed="${String(cur) === pid}">${avatar(pid, 36)}<span class="sp-player-text"><b>${esc(p.name)}</b><small>${p.points} Punkte${here ? `, steht hier auf Platz ${here.s}` : n ? `, schon ${n}× eingeplant` : ''}</small></span></button>`;
            }).join('');
            sheetHtml = `<div class="fn-sheet-wrap"><div class="fn-scrim" data-act="cancel"></div><div class="fn-sheet sp-sheet" role="dialog" aria-modal="true" aria-labelledby="sp-sheet-h"><span class="fn-grip" aria-hidden="true"></span>
                <button type="button" class="fn-sheet-x" data-act="cancel" aria-label="Schließen">×</button>
                <h2 id="sp-sheet-h">${esc(blk.title)}, ${blk.doubles ? `Doppel ${selSlot.s}${selSlot.i ? ', Partner' : ''}` : `Platz ${selSlot.s}`}</h2>
                ${att.length ? `<div class="sp-picks">${list}</div>` : '<p class="st-note">Noch keine Zusagen von Mitgliedern.</p>'}</div></div>`;
        }
        const actBar = phone ? `<div class="fn-actbar sp-actbar"><button type="button" class="st-btn st-btn--ghost" data-act="fill">Nach Punkten füllen</button><button type="button" class="st-btn st-btn--solid" data-act="save">${dirty ? 'Speichern' : 'Gespeichert'}</button></div>` : '';
        const txtBtns = phone ? `<div class="sp-txt-btns"><button type="button" class="st-btn st-btn--ghost" data-act="copy">Als Text kopieren</button><button type="button" class="st-btn st-btn--danger" data-act="reset">Leeren</button></div>` : '';
        el.innerHTML = `<nav class="tm-crumbs" aria-label="Navigation"><span><a href="spieltag.html" class="st-link">Liga</a><span aria-hidden="true">›</span><span>${esc(a.title)}</span></span></nav>
            <section class="st-card tm-dhead${lm ? (lm.is_home ? ' tm-dhead--home' : ' tm-dhead--away') : ''}">
                <div class="tm-hero-top">${`<span class="tm-tile tm-tile--lg" aria-hidden="true"><small>${d.toLocaleDateString('de-DE', { weekday: 'short' }).replace(/\.?$/, '.')}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString('de-DE', { month: 'short' })}</small></span>`}
                    <div class="tm-hero-text"><span class="tm-meta"><span class="tm-chip tm-t2">Spieltag</span>${lm ? `<span class="st-chip ${lm.is_home ? 'st-chip--blue' : ''}">${esc(lm.round_name)}, ${lm.is_home ? 'Heimspiel' : 'auswärts'}</span>${window.FcLeague.resultChip(lm)}` : ''}<span class="st-chip ${placed === SLOTS ? 'st-chip--win' : placed ? 'st-chip--gold' : ''}">Aufstellung ${placed} von ${SLOTS}</span></span>
                        <h1>${esc(a.title)}</h1>
                        <div class="tm-info"><span>${d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${a.start_time ? `, ${pad(d.getHours())}:${pad(d.getMinutes())} Uhr` : ''}</span>${a.place ? `<span>${esc(a.place)}</span>` : ''}</div></div></div>
                <div class="tm-btns tm-btns--line"><button type="button" class="st-btn st-btn--solid" data-act="save">Speichern</button><button type="button" class="st-btn st-btn--ghost" data-act="fill">Nach Punkten füllen</button><button type="button" class="st-btn st-btn--ghost" data-act="copy">Als Text kopieren</button><button type="button" class="st-btn st-btn--ghost" data-act="reset">Leeren</button>
                    <span class="sp-state${dirty ? ' is-dirty' : ''}">${dirty ? 'Ungespeicherte Änderungen' : 'Alles gespeichert'}</span></div>
            </section>
            ${resultCard}
            <div class="sp-grid"><aside class="st-side sp-side">${poolCard}</aside>
                <div class="st-main">${hints.length ? `<div class="sp-hints">${hints.map(h => `<p>${h}</p>`).join('')}</div>` : ''}${blockSeg}<div class="sp-blocks">${blocks}</div>
                <section class="st-card" aria-labelledby="sp-txt-h"><div class="st-card-head"><h2 id="sp-txt-h" class="st-h3">Als Text für die Gruppe</h2><span>„Als Text kopieren“ legt das in die Zwischenablage</span></div><pre class="sp-text">${esc(lineupText())}</pre>${txtBtns}</section></div></div>${actBar}${sheetHtml}`;
        html.classList.toggle('fn-sheet-open', !!sheetHtml);
        if (sheetHtml) { const f = el.querySelector('.sp-pick[aria-pressed="true"]') || el.querySelector('.sp-pick') || el.querySelector('.fn-sheet-x'); if (f) f.focus(); }
        document.title = `FlightClub · Aufstellung ${a.title}`;
    }

    window.addEventListener('fc-lineup', () => { ready = true; if (!dirty) fromExisting(); draw(); });
    mq.addEventListener('change', draw);
    mqPhone.addEventListener('change', draw);
    // the lineup may already be loaded when this script runs
    if (window.fcLineupLoaded) { ready = true; fromExisting(); }
    draw();
})();
