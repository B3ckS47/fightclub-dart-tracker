// ── TRAINING PLAN ──
// Plan the week with training forms, by hand or with "Clever füllen": the
// coach reads your statistics and puts mostly your weak spots into the plan
// (weakest doubles, slow numbers, forms that dropped off), but always also
// something you are good at, so the week does not only consist of struggling.
// The coach is a set of rules on your own data, it runs in the app.
// Done is detected automatically: a training of that form on that day.
(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const K = window.FcTraining;
    const { FORMS, esc, de, pct, avgOf } = K;
    const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
    const SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
    const KIND = {
        weak:   ['Schwerpunkt', 'An einer Schwäche arbeiten'],
        strong: ['Wohlfühlen', 'Etwas, das du gut kannst'],
        mix:    ['Abwechslung', 'Lange nicht gespielt oder neu'],
        own:    ['Eigene Wahl', 'Von dir eingetragen']
    };

    let me = null, rows = [], monday = startOfWeek(new Date()), plan = null, local = false, saveTimer = null, adding = null;

    function startOfWeek(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const dayDate = i => { const d = new Date(monday); d.setDate(d.getDate() + i); return d; };
    function weekNo(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y) / 864e5 + 1) / 7); }
    const uid = () => Math.random().toString(36).slice(2, 9);
    const formOf = key => FORMS.find(f => f.key === key);

    // ── STORAGE ──
    async function loadPlan() {
        const empty = { items: [], settings: { days: [0, 2, 4], perDay: 2 } };
        if (!local) {
            const { data, error } = await supa.from('training_plans').select('items, settings')
                .eq('player_id', me.player_id).eq('week_start', iso(monday)).maybeSingle();
            if (!error) return data ? { items: data.items || [], settings: Object.assign({}, empty.settings, data.settings || {}) } : await carrySettings(empty);
            local = true;   // table not created yet: keep the plan on this device
        }
        try { const raw = localStorage.getItem(`fc47_plan_${me.player_id}_${iso(monday)}`); if (raw) return JSON.parse(raw); } catch (e) {}
        return empty;
    }
    // a new week starts with the training days of the week before
    async function carrySettings(empty) {
        const prev = new Date(monday); prev.setDate(prev.getDate() - 7);
        const { data } = await supa.from('training_plans').select('settings').eq('player_id', me.player_id).eq('week_start', iso(prev)).maybeSingle();
        if (data && data.settings) empty.settings = Object.assign({}, empty.settings, data.settings);
        return empty;
    }
    function save() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(async () => {
            if (!local) {
                const { error } = await fcDb.from('training_plans').upsert({
                    player_id: me.player_id, week_start: iso(monday), items: plan.items, settings: plan.settings, updated_at: new Date().toISOString()
                }, { onConflict: 'player_id,week_start' });
                if (!error) return;
                local = true;
                renderNotice();
            }
            try { localStorage.setItem(`fc47_plan_${me.player_id}_${iso(monday)}`, JSON.stringify(plan)); } catch (e) {}
        }, 400);
    }

    // ── COACH ──
    // Looks at the last 90 days (all data if that is too little) and returns
    // weak spots and strengths, each with a focus and a reason in plain words
    function analyse() {
        const recent = rows.filter(r => Date.now() - new Date(r.created_at) < 90 * 864e5);
        const base = recent.length >= 8 ? recent : rows;
        const dblAcc = K.doubles(base, ['bobs27', 'checkout', 'jdc']);
        const dbl = K.scale(dblAcc, false);
        const dblAtt = Object.values(dblAcc).reduce((a, c) => a + c.att, 0);
        const weakD = dbl ? dbl.sorted.slice().reverse().filter(k => dbl.n[k] >= 6).slice(0, 3) : [];
        const strongD = dbl ? dbl.sorted.filter(k => dbl.n[k] >= 6).slice(0, 2) : [];
        const dName = k => k === 'Bull' ? 'Bull' : 'D' + k;
        const clockBd = K.boardData(formOf('clock'), base.filter(r => r.game === 'clock'));
        const clock = clockBd && K.scale(clockBd.acc, true);
        const slowN = clock ? clock.sorted.slice(-3).reverse() : [];
        const aimTypes = {};
        base.filter(r => r.game === 'aim').forEach(r => Object.entries((r.meta && r.meta.perType) || {}).forEach(([k, d]) => { if (!d) return; aimTypes[k] = aimTypes[k] || [0, 0]; aimTypes[k][0] += d.hits; aimTypes[k][1] += d.attempts; }));
        const aimSorted = Object.entries(aimTypes).filter(([, v]) => v[1] >= 6).sort((a, b) => a[1][0] / a[1][1] - b[1][0] / b[1][1]);
        const TYPE = { single: 'Single', double: 'Double', triple: 'Triple', bull: 'Bull' };

        const out = [];
        FORMS.forEach(f => {
            const s = K.of(f, base);
            const all = K.of(f, rows);
            const days = all.last ? Math.floor((Date.now() - new Date(all.last)) / 864e5) : null;
            let trend = 0;
            if (s.vals.length >= 6) {
                const last = avgOf(s.vals.slice(-5)), before = avgOf(s.vals.slice(0, -5));
                const spread = Math.max(1e-6, Math.max(...s.vals) - Math.min(...s.vals));
                trend = ((f.higher ? last - before : before - last) / spread);   // > 0 = getting better
            }
            let level = 0;   // where the recent rounds sit between your worst and best
            if (s.vals.length >= 3) {
                const lo = Math.min(...s.vals), hi = Math.max(...s.vals), last = avgOf(s.vals.slice(-5));
                level = hi > lo ? (f.higher ? (last - lo) / (hi - lo) : (hi - last) / (hi - lo)) : 0.5;
            }
            let weakFocus = '', weakWhy = '', strongFocus = '', strongWhy = '';
            if (['bobs27', 'checkout', 'jdc'].includes(f.key) && weakD.length && dblAtt) {
                weakFocus = `Achte auf ${weakD.map(dName).join(', ')}`;
                weakWhy = `Deine schwächsten Doppel: ${weakD.map(k => `${dName(k)} ${pct(dbl.raw[k] * 100)}`).join(', ')}`;
                if (strongD.length) { strongFocus = `Lieblingsdoppel ${strongD.map(dName).join(' und ')}`; strongWhy = `Hier triffst du sicher: ${strongD.map(k => `${dName(k)} ${pct(dbl.raw[k] * 100)}`).join(', ')}`; }
            }
            if (f.key === 'clock' && slowN.length) { weakFocus = `Langsame Zahlen: ${slowN.join(', ')}`; weakWhy = `Dafür brauchst du die meisten Darts (Ø ${slowN.map(k => de(clock.raw[k], 1)).join(', ')})`; }
            if (f.key === 'aim' && aimSorted.length) { const [t, v] = aimSorted[0]; weakFocus = `Schwerpunkt ${TYPE[t] || t}`; weakWhy = `${TYPE[t] || t} ist deine schwächste Wurfart (${pct(v[0] / v[1] * 100)})`; const [t2, v2] = aimSorted[aimSorted.length - 1]; strongWhy = `${TYPE[t2] || t2} sitzt am besten (${pct(v2[0] / v2[1] * 100)})`; }
            if (f.key === 'bot' && s.vals.length) { const a = avgOf(s.vals.slice(-5)); weakFocus = `Bot auf Ø ${Math.round(a + 4)} stellen`; weakWhy = `Etwas über deinem Schnitt von Ø ${de(a, 1)}, damit es fordert`; strongFocus = `Bot auf Ø ${Math.max(20, Math.round(a - 4))} stellen`; strongWhy = `Etwas unter deinem Schnitt: Siege sammeln`; }
            if (f.key === 'calc') { weakFocus = 'Restrechnen im Checkout-Bereich'; }
            if (!weakWhy && trend < -0.05) weakWhy = 'Zuletzt unter deinem früheren Niveau';
            if (!strongWhy && trend > 0.05) strongWhy = 'Hier geht es zuletzt aufwärts';
            if (!strongWhy && level >= 0.6) strongWhy = 'Deine letzten Runden gehören zu deinen besten';

            // the higher, the more this form needs work
            let need = 0.5 - level;                         // far from your best
            need += -trend;                                 // dropping off
            if (['bobs27', 'checkout'].includes(f.key) && weakD.length) need += 0.35;   // doubles win legs
            if (f.key === 'clock' && slowN.length) need += 0.1;
            if (days != null && days > 14) need += Math.min(0.4, days / 70);
            const good = s.vals.length >= 3 ? level + Math.max(0, trend) : -1;
            out.push({ f, s, days, need, good, weakFocus, weakWhy: weakWhy || (days != null && days > 14 ? `Seit ${days} Tagen nicht gespielt` : 'Stärkt die Grundlagen'), strongFocus: strongFocus || 'Locker spielen und genießen', strongWhy: strongWhy || 'Liegt dir', played: all.all.length });
        });
        return { list: out, weakD, strongD, slowN, dbl };
    }

    function fill() {
        const a = analyse();
        // in the running week only today and the days ahead are planned
        const todayIdx = iso(monday) === iso(startOfWeek(new Date())) ? (new Date().getDay() + 6) % 7 : 0;
        const past = iso(monday) < iso(startOfWeek(new Date()));
        if (past) { showToast('Vergangene Wochen füllt der Coach nicht mehr.', 'info'); return; }
        const days = plan.settings.days.filter(d => d >= todayIdx).sort((x, y) => x - y);
        if (!days.length) { showToast('In dieser Woche ist kein Trainingstag mehr übrig. Wähle weitere Tage oder plane die nächste Woche.', 'info'); return; }
        const per = plan.settings.perDay;
        const slots = days.length * per;
        if (!slots) return;
        const played = a.list.filter(x => x.played > 0);
        const weak = played.slice().sort((x, y) => y.need - x.need);
        const strong = played.filter(x => x.good >= 0).sort((x, y) => y.good - x.good);
        const fresh = a.list.filter(x => x.played === 0 || (x.days != null && x.days > 21));
        // roughly a quarter feels good, at least one per week; one surprise from six slots on
        let nStrong = Math.max(1, Math.round(slots * 0.25));
        let nMix = slots >= 6 && fresh.length ? 1 : 0;
        if (!strong.length) nStrong = 0;
        let nWeak = slots - nStrong - nMix;
        if (!weak.length) { nWeak = 0; nMix = slots - nStrong; }

        const picks = [];
        for (let i = 0; i < nWeak; i++) { const x = weak[i % Math.min(3, weak.length)]; picks.push({ kind: 'weak', x }); }
        const strongs = [], mixes = [];
        for (let i = 0; i < nStrong; i++) strongs.push({ kind: 'strong', x: strong[i % Math.min(2, strong.length)] });
        for (let i = 0; i < nMix; i++) mixes.push({ kind: 'mix', x: (fresh.length ? fresh : a.list)[i % (fresh.length || a.list.length)] });

        // spread: strengths on evenly spaced days, the last day always ends on one
        const grid = days.map(() => []);
        strongs.forEach((p, i) => { const d = nStrong === 1 ? days.length - 1 : Math.round(i * (days.length - 1) / (nStrong - 1)); grid[d].push(p); });
        mixes.forEach(p => { const d = Math.floor(days.length / 2); grid[d].unshift(p); });
        let wi = 0;
        grid.forEach(list => { while (list.length < per && wi < picks.length) { const p = picks[wi]; if (list.some(q => q.x.f.key === p.x.f.key) && wi + 1 < picks.length) { [picks[wi], picks[wi + 1]] = [picks[wi + 1], picks[wi]]; } list.unshift(picks[wi]); wi++; } });
        // work first, then the part that feels good
        const order = { mix: 0, weak: 1, strong: 2 };
        const keepOwn = plan.items.filter(it => it.kind === 'own' || it.day < todayIdx);
        plan.items = keepOwn.concat(...grid.map((list, gi) => list.slice(0, per).sort((p, q) => order[p.kind] - order[q.kind]).map(p => ({
            id: uid(), day: days[gi], game: p.x.f.key, kind: p.kind,
            focus: p.kind === 'strong' ? p.x.strongFocus : p.kind === 'mix' ? (p.x.played ? 'Wieder reinkommen' : 'Neu ausprobieren') : (p.x.weakFocus || 'Konzentriert spielen'),
            reason: p.kind === 'strong' ? p.x.strongWhy : p.kind === 'mix' ? (p.x.played ? `Seit ${p.x.days} Tagen nicht gespielt` : 'Noch nie gespielt') : p.x.weakWhy
        }))));
        plan.coach = { at: new Date().toISOString() };
        save();
        render();
    }

    // ── DONE ──
    // On each day, results of a form tick off that form's items in order
    function doneMap() {
        const res = {};
        for (let i = 0; i < 7; i++) {
            const day = iso(dayDate(i));
            const today = rows.filter(r => iso(new Date(r.created_at)) === day);
            const used = {};
            plan.items.filter(it => it.day === i).forEach(it => {
                const list = today.filter(r => r.game === it.game);
                const n = used[it.game] || 0;
                if (list[n]) { res[it.id] = list[n]; used[it.game] = n + 1; }
            });
        }
        return res;
    }

    // ── RENDER ──
    function renderHead() {
        const end = dayDate(6);
        const fmt = d => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
        $('tpl-week').textContent = `KW ${weekNo(monday)}, ${fmt(monday)} bis ${fmt(end)}`;
        $('tpl-this').disabled = iso(monday) === iso(startOfWeek(new Date()));
        $('tpl-days').innerHTML = SHORT.map((s, i) => `<button type="button" data-day="${i}" aria-pressed="${plan.settings.days.includes(i)}" aria-label="${DAYS[i]}">${s}</button>`).join('');
        $('tpl-per').innerHTML = [1, 2, 3].map(n => `<button type="button" data-per="${n}" aria-pressed="${plan.settings.perDay === n}">${n}</button>`).join('');
    }

    function renderNotice() {
        $('tpl-notice').hidden = !local;
    }

    function card(it, done) {
        const f = formOf(it.game);
        if (!f) return '';
        const k = KIND[it.kind] || KIND.own;
        const result = done ? f.row(done).result : '';
        return `
            <article class="tpl-item tpl-item--${it.kind}${done ? ' is-done' : ''}">
                <div class="tpl-item-top"><span class="tpl-tag">${k[0]}</span>
                    <button type="button" class="tpl-x" data-del="${it.id}" aria-label="${esc(f.name)} entfernen">×</button></div>
                <strong>${esc(f.name)}</strong>
                ${it.focus ? `<p class="tpl-focus">${esc(it.focus)}</p>` : ''}
                ${it.reason ? `<p class="tpl-why">${esc(it.reason)}</p>` : ''}
                ${done ? `<div class="tpl-done">Erledigt, ${esc(result)}</div>` : `<a class="tpl-start" href="${f.href}">Starten</a>`}
            </article>`;
    }

    function render() {
        renderHead();
        const done = doneMap();
        const today = iso(new Date());
        const total = plan.items.length, finished = plan.items.filter(it => done[it.id]).length;
        $('tpl-progress').innerHTML = total
            ? `<strong>${finished} von ${total}</strong> erledigt<span class="tpl-bar"><i style="width:${(finished / total * 100).toFixed(0)}%"></i></span>`
            : 'Noch nichts geplant';
        $('tpl-grid').innerHTML = DAYS.map((name, i) => {
            const d = dayDate(i);
            const items = plan.items.filter(it => it.day === i);
            const isToday = iso(d) === today;
            const off = !plan.settings.days.includes(i);
            return `
                <section class="tpl-day${isToday ? ' is-today' : ''}${off && !items.length ? ' is-off' : ''}" aria-label="${name}">
                    <header><span>${name}</span><small>${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' })}${isToday ? ', heute' : ''}</small></header>
                    <div class="tpl-items">${items.map(it => card(it, done[it.id])).join('') || `<p class="tpl-rest">${off ? 'Trainingsfrei' : 'Noch frei'}</p>`}</div>
                    ${adding === i
                        ? `<div class="tpl-add-list" role="group" aria-label="Training hinzufügen">${FORMS.map(f => `<button type="button" data-add="${f.key}">${esc(f.name)}</button>`).join('')}<button type="button" class="tpl-add-cancel" data-addcancel>Abbrechen</button></div>`
                        : `<button type="button" class="tpl-add" data-addday="${i}">+ Training</button>`}
                </section>`;
        }).join('');
        renderCoach();
    }

    function renderCoach() {
        const a = analyse();
        const weak = a.list.filter(x => x.played).sort((x, y) => y.need - x.need).slice(0, 3);
        const strong = a.list.filter(x => x.good >= 0).sort((x, y) => y.good - x.good).slice(0, 2);
        const li = x => `<li><strong>${esc(x.f.name)}</strong> ${esc(x.weakWhy)}</li>`;
        const ls = x => `<li><strong>${esc(x.f.name)}</strong> ${esc(x.strongWhy)}</li>`;
        $('tpl-coach').innerHTML = rows.length < 3
            ? '<p class="tpl-why">Spiel ein paar Trainings, dann kann der Coach deine Schwächen und Stärken erkennen. Bis dahin plant „Clever füllen“ eine bunte Mischung.</p>'
            : `<div><h3>Deine Baustellen</h3><ul>${weak.map(li).join('')}</ul></div>
               <div><h3>Deine Stärken</h3><ul>${strong.map(ls).join('') || '<li>Noch zu wenig Daten</li>'}</ul></div>
               <p class="tpl-why">So füllt der Coach: etwa drei Viertel Schwerpunkte, mindestens ein Training pro Woche, das dir liegt, und der letzte Trainingstag endet immer mit etwas, das du gut kannst.</p>`;
    }

    // ── EVENTS ──
    function bind() {
        $('tpl-prev').addEventListener('click', () => go(-7));
        $('tpl-next').addEventListener('click', () => go(7));
        $('tpl-this').addEventListener('click', () => { monday = startOfWeek(new Date()); reload(); });
        $('tpl-fill').addEventListener('click', async () => {
            if (plan.items.some(it => it.kind !== 'own') && !(await showConfirm('Plan neu füllen?', 'Die Vorschläge des Coaches für diese Woche werden ersetzt. Deine eigenen Einträge bleiben.', '✨'))) return;
            fill();
        });
        $('tpl-clear').addEventListener('click', async () => {
            if (!plan.items.length || !(await showConfirm('Woche leeren?', 'Alle Trainings dieser Woche werden aus dem Plan entfernt.', '🗑️'))) return;
            plan.items = []; save(); render();
        });
        $('tpl-days').addEventListener('click', e => {
            const b = e.target.closest('[data-day]'); if (!b) return;
            const d = Number(b.dataset.day), s = plan.settings.days;
            plan.settings.days = s.includes(d) ? s.filter(x => x !== d) : [...s, d];
            save(); render();
        });
        $('tpl-per').addEventListener('click', e => {
            const b = e.target.closest('[data-per]'); if (!b) return;
            plan.settings.perDay = Number(b.dataset.per); save(); render();
        });
        $('tpl-grid').addEventListener('click', e => {
            const t = e.target;
            const del = t.closest('[data-del]');
            if (del) { plan.items = plan.items.filter(it => it.id !== del.dataset.del); save(); render(); return; }
            const day = t.closest('[data-addday]');
            if (day) { adding = Number(day.dataset.addday); render(); const first = document.querySelector('[data-add]'); if (first) first.focus(); return; }
            if (t.closest('[data-addcancel]')) { adding = null; render(); return; }
            const add = t.closest('[data-add]');
            if (add) {
                plan.items.push({ id: uid(), day: adding, game: add.dataset.add, kind: 'own', focus: '', reason: '' });
                adding = null; save(); render();
            }
        });
    }

    async function go(delta) { monday = new Date(monday); monday.setDate(monday.getDate() + delta); reload(); }
    async function reload() {
        adding = null;
        plan = await loadPlan();
        render();
        renderNotice();
    }

    async function start() {
        try { me = JSON.parse(sessionStorage.getItem('fc47_user') || localStorage.getItem('fc47_user')); } catch (e) {}
        if (!me || !me.player_id) { $('tpl-grid').innerHTML = '<p class="tpl-why">Der Trainingsplan braucht ein Konto mit Spielerprofil.</p>'; return; }
        bind();
        rows = await K.load(supa, me.player_id);
        await reload();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
