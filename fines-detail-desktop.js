// ── FINES ACCOUNT, DESKTOP ──
// From 1024px fines-detail.html shows one account as a page: the open amount
// large, the season's fines, contributions and payments, the fines per
// training, and the history as a table by month with the balance after every
// entry (the fines of one evening fold into one row). On the side admins book
// a fine with one click on its reason; below a chart of the balance and the
// most frequent reasons. Loading, saving, the payment dialog, the entry
// details and the exports stay in the page (_entries, loadLedger(), …); this
// file draws after every loadLedger() (event 'fc-ledger'). Below 1024px the
// same page: the history table is laid out as a list by CSS, and admins get a
// fixed bar with "Strafe eintragen" (the booking card as a sheet from below,
// with a count) and "Zahlung erfassen".
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const html = document.documentElement;
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const eur = n => (Math.abs(n) < 0.005 ? 0 : n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    const pid = new URLSearchParams(location.search).get('id');
    const isSpecial = r => /^(Durchschnitt|Bounty)/.test(r || '');
    const GROUP_MIN = 2;

    let ready = false, root = null;
    let picked = null;                 // selected reason in the booking card
    const openMonths = new Set(), openGroups = new Set();
    let monthsInit = false;
    let extra = null;                  // { appts, trainings, attended } loaded once
    let sheet = false;                 // below 1024px: the booking card as a sheet

    function seasonStart() { const n = new Date(); const s = new Date(n.getFullYear(), 8, 1); return n >= s ? s : new Date(n.getFullYear() - 1, 8, 1); }
    const pad = n => String(n).padStart(2, '0');
    const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const monthKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    const dayLabel = d => `${d.toLocaleDateString('de-DE', { weekday: 'short' }).replace(/\.?$/, '.')} ${d.getDate()}.${d.getMonth() + 1}.`;
    const dayMon = d => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
    const clock = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

    function avatar(p, size) {
        const s = size || 68;
        return `<span class="st-av" style="width:${s}px;height:${s}px;font-size:${Math.round(s * 0.36)}px">${p && p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : esc(String((p && p.name) || '?').slice(0, 2).toUpperCase())}</span>`;
    }

    // ── attendance and appointment titles (once) ──
    async function loadExtra() {
        extra = 'loading';
        try {
            const [apptRes, userRes] = await Promise.all([
                supa.from('appointments').select('id, title, type, date, start_time, end_time'),
                supa.from('app_users').select('id, player_id').eq('player_id', pid)
            ]);
            const appts = apptRes.data || [];
            const uid = (userRes.data && userRes.data[0]) ? userRes.data[0].id : pid;   // guests vote with their player id
            const { data: votes } = await supa.from('appointment_votes').select('appointment_id, vote').eq('user_id', uid);
            const yes = new Set((votes || []).filter(v => v.vote === 'yes').map(v => v.appointment_id));
            const from = seasonStart(), now = new Date();
            const trainings = appts.filter(a => a.type === 'Training' && new Date(a.start_time || a.date) >= from && new Date(a.end_time || a.start_time || a.date) < now);
            extra = { appts, trainings: trainings.length, attended: trainings.filter(a => yes.has(a.id)).length };
        } catch (e) {
            console.error('Strafenkonto (Desktop):', e);
            extra = { appts: [], trainings: 0, attended: 0 };
        }
        draw();
    }
    function apptOn(d) {
        if (!extra || extra === 'loading') return null;
        const k = dayKey(d);
        return extra.appts.find(a => dayKey(new Date(a.start_time || a.date)) === k) || null;
    }

    function ensure() {
        if (root && root.isConnected) return root;
        root = document.createElement('div');
        root.className = 'st fn';
        root.addEventListener('click', onClick);
        root.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('tr[data-act]')) { e.preventDefault(); onClick(e); } });
        root.addEventListener('input', e => { if (e.target.id === 'fn-amount' || e.target.id === 'fn-other' || e.target.id === 'fn-count') updateSubmit(); });
        root.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) { closeSheet(); } });
        document.querySelector('.app-wrapper').appendChild(root);
        return root;
    }

    function onClick(e) {
        const act = e.target.closest('[data-act]');
        if (!act) return;
        const a = act.dataset.act;
        if (a === 'month') { const k = act.dataset.key; openMonths.has(k) ? openMonths.delete(k) : openMonths.add(k); draw(); }
        else if (a === 'group') { const k = act.dataset.key; openGroups.has(k) ? openGroups.delete(k) : openGroups.add(k); draw(); }
        else if (a === 'entry') openEntry(act.dataset.id);
        else if (a === 'pay') openPaymentSheet();
        else if (a === 'csv') exportCSV();
        else if (a === 'pdf') exportPDF();
        else if (a === 'reason') pick(Number(act.dataset.i));
        else if (a === 'book') book();
        else if (a === 'sheet') openSheet();
        else if (a === 'sheet-close') closeSheet();
        else if (a === 'count') { const c = document.getElementById('fn-count'); if (c) { c.value = String(Math.max(1, Math.min(20, (parseInt(c.value, 10) || 1) + Number(act.dataset.d)))); updateSubmit(); } }
    }
    function openSheet() {
        sheet = true; draw();
        const first = root.querySelector('.fn-sheet .fn-reason[aria-pressed="true"]') || root.querySelector('.fn-sheet .fn-reason');
        if (first) first.focus();
    }
    function closeSheet() {
        sheet = false; draw();
        const b = root.querySelector('[data-act="sheet"]'); if (b) b.focus();
    }

    function noteText(e) {
        if (e.note && e.note.startsWith('appt:')) { const t = (window.fcApptTitles || {})[e.note.slice(5)]; return t ? t : ''; }
        return e.note || '';
    }
    function openEntry(id) {
        if (!isAdmin) return;
        const e = _entries.find(x => String(x.id) === String(id));
        if (!e) return;
        openEntrySheet(e.id, e.type, e.reason || '', noteText(e), e.amount, e.created_by || '', new Date(e.created_at).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }));
    }

    // ── booking card (admin) ──
    function reasonsList() {
        const list = (window.fcFineReasons || []).map(r => ({ name: r.name, amount: parseFloat(r.amount) || 0 }));
        return [...list, { name: 'Sonstiges', amount: null }];
    }
    function pick(i) {
        const r = reasonsList()[i];
        if (!r) return;
        picked = i;
        root.querySelectorAll('.fn-reason').forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
        const amt = document.getElementById('fn-amount');
        if (amt) amt.value = r.amount ? r.amount.toFixed(2).replace(".", ",") : '';
        const other = document.getElementById('fn-other-wrap');
        if (other) other.hidden = r.amount !== null;
        updateSubmit();
        if (r.amount === null) { const o = document.getElementById('fn-other'); if (o) o.focus(); }
    }
    function current() {
        const r = reasonsList()[picked];
        if (!r) return null;
        const amount = parseFloat(String((document.getElementById('fn-amount') || {}).value || '').replace(',', '.'));
        const name = r.amount === null ? ((document.getElementById('fn-other') || {}).value || '').trim() : r.name;
        const n = mq.matches ? 1 : Math.max(1, Math.min(20, parseInt((document.getElementById('fn-count') || {}).value, 10) || 1));
        return { name, amount, n };
    }
    function updateSubmit() {
        const btn = document.getElementById('fn-book');
        if (!btn) return;
        const c = current();
        const ok = c && c.name && c.amount > 0;
        btn.disabled = !ok;
        btn.textContent = !c ? 'Grund auswählen' : ok ? (c.n > 1 ? `${c.n}× ${c.name} eintragen, ${eur(c.amount * c.n)}` : `${c.name} eintragen, ${eur(c.amount)}`) : 'Grund und Betrag angeben';
    }
    async function book() {
        const c = current();
        if (!c || !c.name || !(c.amount > 0)) return;
        const btn = document.getElementById('fn-book');
        btn.disabled = true;
        const note = ((document.getElementById('fn-note') || {}).value || '').trim();
        const { error } = await fcFines.insert(Array.from({ length: c.n }, () => ({
            player_id: pid, amount: Math.abs(c.amount), type: 'fine', reason: c.name, note: note || null, created_by: currentUser.username
        })));
        if (error) { showToast('Fehler: ' + error.message, 'error'); btn.disabled = false; return; }
        const n = document.getElementById('fn-note'); if (n) n.value = '';
        const cnt = document.getElementById('fn-count'); if (cnt) cnt.value = '1';
        sheet = false;
        await loadLedger();
        showToast(`${c.n > 1 ? c.n + '× ' : ''}${c.name} eingetragen · Neuer Saldo: ${formatSaldoText(_balance)}`, 'success');
    }

    // ── history ──
    function ledgerRows(entries) {
        const out = [];
        const byMonth = new Map();     // newest first (entries are newest first)
        entries.forEach(e => { const k = monthKey(new Date(e.created_at)); if (!byMonth.has(k)) byMonth.set(k, []); byMonth.get(k).push(e); });
        if (!monthsInit) { [...byMonth.keys()].slice(0, 2).forEach(k => openMonths.add(k)); monthsInit = true; }
        const amtCell = a => `<b class="${a < 0 ? 'is-credit' : ''}">${a < 0 ? '−' : '+'}${eur(Math.abs(a))}</b>`;
        const saldoAfter = id => { const s = _saldoById.get(id); return s ? eur(s.after) : ''; };
        const typeChip = t => t === 'payment' ? '<span class="st-chip st-chip--win">Zahlung</span>' : t === 'contribution' ? '<span class="st-chip st-chip--gold">Beitrag</span>' : '<span class="st-chip st-chip--lose">Strafe</span>';
        const tr = (attrs, cells) => `<tr ${attrs}>${cells}</tr>`;
        const entryRow = (e, child) => {
            const d = new Date(e.created_at);
            const note = noteText(e);
            const reason = e.type === 'payment'
                ? `${esc(note || 'Zahlung')}${_saldoById.get(e.id) ? `<small>vorher ${eur(_saldoById.get(e.id).before)} offen</small>` : ''}`
                : `${esc(e.reason || '–')}${note && e.type !== 'payment' ? `<small>${esc(note)}</small>` : ''}`;
            return tr(`class="${child ? 'is-child' : ''}${isAdmin ? ' is-click' : ''}" ${isAdmin ? `data-act="entry" data-id="${esc(e.id)}" tabindex="0"` : ''}`,
                `<td class="fn-mute">${child ? clock(d) : dayLabel(d)}</td><td>${child ? '' : typeChip(e.type)}</td><td class="fn-reason-cell">${reason}</td>
                 <td class="fn-mute">${esc(e.created_by === 'system' ? 'automatisch' : e.created_by || '–')}</td><td class="num">${amtCell(parseFloat(e.amount))}</td><td class="num fn-mute">${child ? '' : saldoAfter(e.id)}</td>`);
        };
        byMonth.forEach((list, mk) => {
            const d0 = new Date(list[0].created_at);
            const fines = list.filter(e => e.type === 'fine');
            const s = t => list.filter(e => e.type === t).reduce((x, e) => x + parseFloat(e.amount), 0);
            const parts = [];
            if (fines.length) parts.push(`${fines.length} ${fines.length === 1 ? 'Strafe' : 'Strafen'} +${eur(s('fine'))}`);
            if (list.some(e => e.type === 'contribution')) parts.push(`Beitrag +${eur(s('contribution'))}`);
            if (list.some(e => e.type === 'payment')) parts.push(`${list.filter(e => e.type === 'payment').length === 1 ? 'Zahlung' : 'Zahlungen'} −${eur(-s('payment'))}`);
            const open = openMonths.has(mk);
            out.push(`<tr class="fn-month"><th colspan="6" scope="rowgroup"><button type="button" data-act="month" data-key="${mk}" aria-expanded="${open}"><span><span class="fn-chev" aria-hidden="true">${open ? '▾' : '▸'}</span>${esc(d0.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }))}</span><span class="fn-month-sum">${esc(parts.join(' · '))}</span><span class="fn-month-net">${(n => (n < -0.005 ? '−' : '+') + eur(Math.abs(n)))(list.reduce((x, e) => x + parseFloat(e.amount), 0))}</span></button></th></tr>`);
            if (!open) return;
            // fines of one day fold into one row; other entries stay single
            const items = [];
            const days = new Map();
            list.forEach(e => {
                if (e.type === 'fine' && !(e.note || '').startsWith('appt:')) { const k = dayKey(new Date(e.created_at)); if (!days.has(k)) days.set(k, []); days.get(k).push(e); }
                else items.push({ t: +new Date(e.created_at), html: entryRow(e) });
            });
            days.forEach((fs, k) => {
                if (fs.length < GROUP_MIN) { fs.forEach(e => items.push({ t: +new Date(e.created_at), html: entryRow(e) })); return; }
                const latest = fs[0];   // newest first
                const total = fs.reduce((x, e) => x + parseFloat(e.amount), 0);
                const counts = {};
                fs.forEach(e => { const r = e.reason || '–'; counts[r] = (counts[r] || 0) + 1; });
                const summary = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([r, n]) => n > 1 ? `${r} ×${n}` : r).join(', ');
                const by = [...new Set(fs.map(e => e.created_by))];
                const d = new Date(latest.created_at);
                const ap = apptOn(d);
                const gk = 'g' + k;
                const gOpen = openGroups.has(gk);
                let html = tr(`class="fn-group" data-act="group" data-key="${gk}" tabindex="0" aria-expanded="${gOpen}"`,
                    `<td class="fn-mute"><span class="fn-chev" aria-hidden="true">${gOpen ? '▾' : '▸'}</span>${dayLabel(d)}</td><td><span class="st-chip st-chip--lose">Strafe</span> <span class="fn-mute fn-n">${fs.length}×</span></td>
                     <td class="fn-reason-cell">${esc(summary)}${ap ? `<small>${esc(ap.title)} ${d.getDate()}.${d.getMonth() + 1}.</small>` : ''}</td><td class="fn-mute">${esc(by.length === 1 ? by[0] : 'mehrere')}</td>
                     <td class="num">${amtCell(total)}</td><td class="num fn-mute">${saldoAfter(latest.id)}</td>`);
                if (gOpen) html += fs.slice().reverse().map(e => entryRow(e, true)).join('');
                items.push({ t: +new Date(latest.created_at), html });
            });
            items.sort((a, b) => b.t - a.t).forEach(i => out.push(i.html));
        });
        return out.join('');
    }

    function balanceChart(entries) {
        const from = seasonStart();
        const asc = entries.slice().reverse();
        let run = 0;
        const pts = [];
        asc.forEach(e => {
            const t = new Date(e.created_at);
            run = Math.round((run + parseFloat(e.amount)) * 100) / 100;
            if (t >= from) pts.push({ t, v: run, pay: e.type === 'payment' });
        });
        const startV = Math.round((asc.filter(e => new Date(e.created_at) < from).reduce((s, e) => s + parseFloat(e.amount), 0)) * 100) / 100;
        if (!pts.length) return '';
        pts.unshift({ t: from, v: startV, pay: false });
        pts.push({ t: new Date(), v: pts[pts.length - 1].v, pay: false });
        const W = 290, H = 120, pl = 8, pr = 8, pt = 10, pb = 10;
        const t0 = +from, t1 = Date.now();
        const vMax = Math.max(1, ...pts.map(p => p.v)), vMin = Math.min(0, ...pts.map(p => p.v));
        const X = t => pl + (t - t0) / Math.max(1, t1 - t0) * (W - pl - pr);
        const Y = v => pt + (vMax - v) / (vMax - vMin) * (H - pt - pb);
        // a step line: the balance holds until the next entry
        let d = `M${X(+pts[0].t).toFixed(1)},${Y(pts[0].v).toFixed(1)}`;
        for (let i = 1; i < pts.length; i++) d += ` H${X(+pts[i].t).toFixed(1)} V${Y(pts[i].v).toFixed(1)}`;
        const area = `${d} V${Y(Math.max(vMin, 0)).toFixed(1)} H${X(+pts[0].t).toFixed(1)} Z`;
        const peak = pts.reduce((a, b) => b.v > a.v ? b : a);
        const months = [];
        for (let m = new Date(from); m <= new Date(); m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) months.push(m);
        const step = Math.ceil(months.length / 6);
        return `<section class="st-card" aria-labelledby="fn-c-h"><div class="st-card-head"><h2 id="fn-c-h" class="st-h3">Saldo-Verlauf</h2><span>seit ${from.toLocaleDateString('de-DE', { month: 'long' })}</span></div>
            <svg class="fn-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Saldo in dieser Saison, höchster Stand ${eur(peak.v)}">
                ${vMin < 0 ? `<line x1="${pl}" x2="${W - pr}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" class="fn-zero"/>` : ''}
                <path d="${area}" class="fn-area"/><path d="${d}" class="fn-line"/>
                ${pts.filter(p => p.pay).map(p => `<circle cx="${X(+p.t).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="4.5" class="fn-pay"/>`).join('')}
            </svg>
            <div class="fn-axis">${months.filter((m, i) => i % step === 0).map(m => `<span>${m.toLocaleDateString('de-DE', { month: 'short' })}</span>`).join('')}</div>
            <div class="fn-key"><span><i class="fn-dot"></i>Zahlung</span><span>höchster Stand ${eur(peak.v)} am ${dayMon(peak.t)}</span></div></section>`;
    }

    function draw() {
        html.classList.add('fc-fd', 'fc-vr');
        if (mq.matches) sheet = false;
        const el = ensure();
        const player = window.fcFinesPlayer;
        if (!ready || !player) {
            el.innerHTML = `<div class="st-card st-skel" style="height:240px"></div><div class="st-grid"><section class="st-card st-skel" style="height:640px"></section><aside class="st-side"><section class="st-card st-skel" style="height:320px"></section></aside></div>`;
            return;
        }
        if (!extra) loadExtra();
        const entries = _entries;
        const from = seasonStart();
        const season = entries.filter(e => new Date(e.created_at) >= from);
        const sum = t => season.filter(e => e.type === t).reduce((s, e) => s + parseFloat(e.amount), 0);
        const fines = season.filter(e => e.type === 'fine');
        const pays = entries.filter(e => e.type === 'payment');
        const lastPay = pays.length ? new Date(pays[0].created_at) : null;
        const contribMonths = new Set(season.filter(e => e.type === 'contribution').map(e => e.created_at.slice(0, 7))).size;
        const bal = _balance;

        // previous / next in the order of the overview
        let nav = '';
        try {
            const order = JSON.parse(sessionStorage.getItem('fc47_fines_order') || '[]');
            const i = order.findIndex(o => String(o.id) === String(pid));
            if (i >= 0) {
                const p = order[i - 1], n = order[i + 1];
                nav = `${p ? `<a class="st-btn st-btn--ghost fn-nb" href="fines-detail.html?id=${esc(p.id)}">‹ ${esc(p.name)}</a>` : ''}${n ? `<a class="st-btn st-btn--ghost fn-nb" href="fines-detail.html?id=${esc(n.id)}">${esc(n.name)} ›</a>` : ''}`;
            }
        } catch (e) { /* no order stored */ }

        const perTraining = extra && extra !== 'loading'
            ? (extra.attended ? [eur(fines.filter(e => !isSpecial(e.reason)).reduce((s, e) => s + parseFloat(e.amount), 0) / extra.attended), `bei ${extra.attended} ${extra.attended === 1 ? 'Training' : 'Trainings'}`] : ['–', 'noch kein Training dabei'])
            : ['…', 'wird berechnet'];
        const kpi = (l, v, s) => `<div class="fn-kpi fn-kpi--in"><small>${l}</small><b>${v}</b><span>${s}</span></div>`;
        const head = `<section class="st-card fn-head">
            <div class="fn-head-top">${avatar(player, 68)}
                <div class="fn-head-name"><span class="fn-chips">${lastPay ? `<span class="st-chip">letzte Zahlung ${dayMon(lastPay)}</span>` : '<span class="st-chip">noch keine Zahlung</span>'}</span><h1>${esc(player.name)}</h1></div>
                <div class="fn-head-bal"><small>${bal > 0.005 ? 'Offen' : bal < -0.005 ? 'Guthaben' : 'Ausgeglichen'}</small><b class="${bal > 0.005 ? 'is-debt' : bal < -0.005 ? 'is-credit' : ''}">${eur(Math.abs(bal))}</b></div></div>
            <div class="fn-kpis fn-kpis--in">${kpi('Strafen Saison', eur(sum('fine')), `${fines.length} ${fines.length === 1 ? 'Strafe' : 'Strafen'}`)}${kpi('Beiträge Saison', eur(sum('contribution')), contribMonths ? `${contribMonths} ${contribMonths === 1 ? 'Monat' : 'Monate'}` : 'keine')}${kpi('Gezahlt Saison', eur(-sum('payment')), (n => `${n} ${n === 1 ? 'Zahlung' : 'Zahlungen'}`)(season.filter(e => e.type === 'payment').length))}${kpi('Ø pro Training', perTraining[0], perTraining[1])}</div>
            ${isAdmin ? '<div class="fn-head-btns"><button type="button" class="st-btn st-btn--solid" data-act="pay">Zahlung erfassen</button></div>' : ''}</section>`;

        const ledger = `<section class="st-card st-card--table" aria-labelledby="fn-l-h"><div class="st-card-head"><h2 id="fn-l-h">Verlauf</h2><span class="fn-exp"><button type="button" class="st-btn st-btn--ghost fn-nb" data-act="csv">Als CSV</button><button type="button" class="st-btn st-btn--ghost fn-nb" data-act="pdf">Als PDF</button></span></div>
            ${entries.length ? `<div class="st-scroll"><table class="st-table fn-ledger"><thead><tr><th scope="col">Datum</th><th scope="col">Art</th><th scope="col">Grund</th><th scope="col">Von</th><th scope="col" class="num">Betrag</th><th scope="col" class="num">Saldo danach</th></tr></thead><tbody>${ledgerRows(entries)}</tbody></table></div>
            <p class="st-note">Strafen eines Tages sind zusammengefasst, ein Klick klappt sie auf.${isAdmin ? ' Ein Klick auf einen einzelnen Eintrag öffnet die Details, dort lässt er sich löschen.' : ''}</p>` : '<p class="st-note">Noch keine Einträge.</p>'}</section>`;

        let bookCard = '';
        if (isAdmin) {
            const rs = reasonsList();
            bookCard = `<section class="st-card" aria-labelledby="fn-b-h"><div class="st-card-head"><h2 id="fn-b-h" class="st-h3">Strafe eintragen</h2><span>für ${esc(player.name)}</span></div>
                ${window.fcFineReasons ? `<div class="fn-reasons-grid">${rs.map((r, i) => `<button type="button" class="fn-reason" data-act="reason" data-i="${i}" aria-pressed="${picked === i}">${esc(r.name)}<small>${r.amount === null ? 'Betrag frei' : eur(r.amount)}</small></button>`).join('')}</div>` : '<div class="st-skel fn-reasons-skel"></div>'}
                <label class="fn-field" id="fn-other-wrap" ${picked !== null && rs[picked] && rs[picked].amount === null ? '' : 'hidden'}>Grund<input type="text" id="fn-other" class="fn-input" autocomplete="off"></label>
                <div class="fn-field-row"><div class="fn-field fn-count-wrap"><label for="fn-count">Anzahl</label><span class="fn-count"><button type="button" data-act="count" data-d="-1" aria-label="Eine weniger">−</button><input type="text" inputmode="numeric" id="fn-count" class="fn-input" value="1"><button type="button" data-act="count" data-d="1" aria-label="Eine mehr">+</button></span></div><label class="fn-field">Betrag (€)<input type="text" inputmode="decimal" id="fn-amount" class="fn-input" value="${picked !== null && rs[picked] && rs[picked].amount ? rs[picked].amount.toFixed(2).replace(".", ",") : ''}"></label>
                <label class="fn-field fn-field--grow">Notiz (optional)<input type="text" id="fn-note" class="fn-input" autocomplete="off"></label></div>
                <button type="button" class="st-btn st-btn--solid" id="fn-book" data-act="book" disabled>Grund auswählen</button></section>`;
        }

        const byReason = new Map();
        fines.filter(e => !isSpecial(e.reason)).forEach(e => { const k = e.reason || 'Ohne Grund'; const x = byReason.get(k) || { n: 0, s: 0 }; x.n++; x.s += parseFloat(e.amount); byReason.set(k, x); });
        const top = [...byReason.entries()].sort((a, b) => b[1].s - a[1].s || b[1].n - a[1].n).slice(0, 6);
        const reasons = top.length ? `<section class="st-card" aria-labelledby="fn-t-h"><div class="st-card-head"><h2 id="fn-t-h" class="st-h3">Häufigste Gründe</h2><span>Saison</span></div>
            <div class="st-rows fn-kv">${top.map(([r, x]) => `<div><span>${esc(r)} <em>×${x.n}</em></span><b>${eur(x.s)}</b></div>`).join('')}</div></section>` : '';

        // below 1024px the booking card opens as a sheet, the two actions stay at the bottom
        const narrow = !mq.matches;
        const actBar = isAdmin && narrow ? `<div class="fn-actbar"><button type="button" class="st-btn st-btn--start" data-act="sheet" aria-haspopup="dialog">Strafe eintragen</button><button type="button" class="st-btn st-btn--solid" data-act="pay">Zahlung erfassen</button></div>` : '';
        const sheetHtml = isAdmin && narrow && sheet ? `<div class="fn-sheet-wrap"><div class="fn-scrim" data-act="sheet-close"></div><div class="fn-sheet" role="dialog" aria-modal="true" aria-labelledby="fn-b-h"><span class="fn-grip" aria-hidden="true"></span><button type="button" class="fn-sheet-x" data-act="sheet-close" aria-label="Schließen">×</button>${bookCard}</div></div>` : '';
        if (narrow) bookCard = '';
        // keep what was typed in the booking card across a redraw
        const kept = ['fn-count', 'fn-note', 'fn-other', 'fn-amount'].map(id => { const x = document.getElementById(id); return x ? [id, x.value] : null; }).filter(Boolean);
        el.innerHTML = `<nav class="tm-crumbs" aria-label="Navigation"><span><a href="fines.html" class="st-link">Strafenkasse</a><span aria-hidden="true">›</span><span>${esc(player.name)}</span></span><span class="tm-crumb-nb">${nav}</span></nav>
            ${head}<div class="st-grid"><div class="st-main">${ledger}</div><aside class="st-side">${bookCard}${balanceChart(entries)}${reasons}</aside></div>${actBar}${sheetHtml}`;
        html.classList.toggle('fn-sheet-open', !!sheetHtml);
        kept.forEach(([id, v]) => { const x = document.getElementById(id); if (x && !(id === 'fn-amount' && x.value)) x.value = v; });
        updateSubmit();
        document.title = `FlightClub · Strafen ${player.name}`;
    }

    // ── below 1024px: the page's payment and entry sheets in the new look ──
    function wrapSheets() {
        const narrow = () => !mq.matches;
        if (typeof window.openPaymentSheet === 'function' && !window.openPaymentSheet._fc) {
            const orig = window.openPaymentSheet;
            const btn = () => document.querySelector('#payment-sheet button[onclick="submitPayment()"]');
            const label = () => {
                const b = btn(); if (!b) return;
                if (!b.dataset.plain) b.dataset.plain = b.textContent;
                const a = parseFloat(String((document.getElementById('payment-amount') || {}).value || '').replace(',', '.'));
                b.textContent = narrow() && a > 0 ? `${eur(a)} als gezahlt eintragen` : b.dataset.plain;
            };
            window.openPaymentSheet = function () {
                const r = orig.apply(this, arguments);
                const t = document.getElementById('payment-sheet-title'), o = document.getElementById('payment-sheet-open');
                if (narrow()) {
                    const name = (window.fcFinesPlayer && window.fcFinesPlayer.name) || '';
                    if (t) t.innerHTML = `Zahlung erfassen${name ? `<small>für ${esc(name)}</small>` : ''}`;
                    if (o) { const off = _balance > 0.005; o.className = 'muted-text es-box'; o.innerHTML = `<span>Aktuell</span><b class="${off ? 'is-debt' : 'is-credit'}">${eur(Math.abs(_balance))} ${off ? 'offen' : _balance < -0.005 ? 'Guthaben' : ''}</b>`; }
                } else if (o) o.className = 'muted-text';
                label();
                return r;
            };
            window.openPaymentSheet._fc = true;
            document.addEventListener('input', e => { if (e.target.id === 'payment-amount') label(); });
        }
        if (typeof window.openEntrySheet === 'function' && !window.openEntrySheet._fc) {
            const orig = window.openEntrySheet;
            window.openEntrySheet = function () {
                const r = orig.apply(this, arguments);
                const t = document.getElementById('entry-sheet-type');
                if (t && narrow()) t.textContent = t.textContent.replace(/^[^\p{L}]+/u, '');
                return r;
            };
            window.openEntrySheet._fc = true;
        }
    }
    wrapSheets();
    document.addEventListener('DOMContentLoaded', wrapSheets);

    window.addEventListener('fc-ledger', () => { ready = true; draw(); });
    window.addEventListener('fc-reasons', () => { if (ready) draw(); });
    mq.addEventListener('change', draw);
    window.matchMedia('(max-width: 767px)').addEventListener('change', draw);
    // the ledger may already be loaded when this script runs
    if (window.fcApptTitles) ready = true;
    draw();
})();
