// ── FINES OVERVIEW, DESKTOP ──
// From 1024px fines.html shows the club's account as a table: every member
// with the open amount, the fines this season, the last payment and a status
// (settled, credit, or open for 8 weeks and more). Above it the season's
// totals, on the side your own account, the most frequent fines and the fines
// per month. The page loads the data and hands it over (window.fcFines, event
// 'fc-fines'); the bulk dialogs stay the page's own. Below 1024px the same page;
// on phones the members are a list (open amount right, status as a label).
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const mqPhone = window.matchMedia('(max-width: 767px)');
    const html = document.documentElement;
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const eur = n => (Math.abs(n) < 0.005 ? 0 : n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    const me = (() => { try { return JSON.parse(sessionStorage.getItem('fc47_user')) || {}; } catch (e) { return {}; } })();
    const admin = me.role === 'admin';
    const OPEN_WEEKS = 8;

    let data = null, failed = false, root = null;

    function seasonStart() { const n = new Date(); const s = new Date(n.getFullYear(), 8, 1); return n >= s ? s : new Date(n.getFullYear() - 1, 8, 1); }
    // reasons that are bookings rather than fines someone "earned" at the board
    const isSpecial = r => /^(Durchschnitt|Bounty)/.test(r || '');
    const dayMon = d => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });

    function avatar(p, size) {
        const s = size || 34;
        return `<span class="st-av" style="width:${s}px;height:${s}px;font-size:${Math.max(9, Math.round(s * 0.36))}px">${p && p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : esc(String((p && p.name) || '?').slice(0, 2).toUpperCase())}</span>`;
    }

    function ensure() {
        if (root && root.isConnected) return root;
        root = document.createElement('div');
        root.className = 'st fn';
        root.addEventListener('click', e => {
            const act = e.target.closest('[data-act]');
            if (act) { if (act.dataset.act === 'bulk-fine') openBulkFineModal(); else if (act.dataset.act === 'bulk-contrib') openBulkContribModal(); return; }
            const tr = e.target.closest('tr[data-href]');
            if (tr && !e.target.closest('a')) location.href = tr.dataset.href;
        });
        document.querySelector('.app-wrapper').appendChild(root);
        return root;
    }

    // per player: balance, season fines, payments, the start of the open stretch
    function accounts() {
        const from = seasonStart();
        const acc = new Map();
        const get = pid => { const k = String(pid); if (!acc.has(k)) acc.set(k, { balance: 0, fines: 0, fineN: 0, contrib: 0, paid: 0, payN: 0, lastPay: null, lastPayAmt: 0, rows: [] }); return acc.get(k); };
        data.ledger.forEach(r => {
            const a = get(r.player_id);
            const amt = parseFloat(r.amount) || 0;
            const t = r.created_at ? new Date(r.created_at) : null;
            a.balance += amt;
            a.rows.push({ amt, t });
            if (r.type === 'payment') {
                if (!a.lastPay || (t && t > a.lastPay)) { a.lastPay = t; a.lastPayAmt = -amt; }
                if (t && t >= from) { a.paid += -amt; a.payN++; }
            } else if (t && t >= from) {
                if (r.type === 'contribution') a.contrib += amt;
                else { a.fines += amt; a.fineN++; }
            }
        });
        acc.forEach(a => {
            // first entry after the balance was last ≤ 0 = open since
            a.rows.sort((x, y) => (x.t || 0) - (y.t || 0));
            let run = 0, since = null;
            a.rows.forEach(r => { const was = run; run += r.amt; if (was <= 0.005 && run > 0.005) since = r.t; if (run <= 0.005) since = null; });
            a.openSince = since;
        });
        return acc;
    }

    function status(a) {
        if (Math.abs(a.balance) < 0.005) return '<span class="st-chip st-chip--win">Ausgeglichen</span>';
        if (a.balance < 0) return '<span class="st-chip st-chip--blue">Guthaben</span>';
        // something open and no payment for OPEN_WEEKS (counted from the
        // first open entry when there was never a payment)
        const since = a.lastPay || a.openSince;
        if (!since) return '';
        const weeks = Math.floor((Date.now() - since) / (7 * 86400000));
        if (weeks < OPEN_WEEKS) return '';
        return `<span class="st-chip st-chip--lose">${a.lastPay ? `${weeks} Wochen ohne Zahlung` : 'noch nie gezahlt'}</span>`;
    }
    const balCell = (b, max) => `<span class="fn-bal"><b class="${b > 0.005 ? 'is-debt' : b < -0.005 ? 'is-credit' : ''}">${b < -0.005 ? '+' + eur(-b) : eur(b)}</b>${max ? `<span class="fn-bar"><i style="width:${(Math.max(b, 0) / max * 100).toFixed(1)}%"></i></span>` : ''}</span>`;

    function draw() {
        html.classList.add('fc-fn', 'fc-vr');
        const el = ensure();
        const actions = admin ? `<div class="st-head-actions"><button type="button" class="st-btn st-btn--ghost" data-act="bulk-fine">Strafe für alle</button><button type="button" class="st-btn st-btn--ghost" data-act="bulk-contrib">Beitrag für alle</button></div>` : '';
        const from = seasonStart();
        const sy = from.getFullYear();
        const season = `Saison ${sy}/${String(sy + 1).slice(2)}`;
        if (!data) {
            el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Strafenkasse</h1><p>${failed ? 'Fehler beim Laden. Bitte Seite neu laden.' : 'Lade Strafenkasse…'}</p></div>${actions}</header>
                <div class="fn-kpis">${'<div class="st-card st-skel" style="height:104px"></div>'.repeat(4)}</div>
                <div class="st-grid"><section class="st-card st-skel" style="height:620px"></section><aside class="st-side"><section class="st-card st-skel" style="height:240px"></section><section class="st-card st-skel" style="height:280px"></section></aside></div>`;
            return;
        }
        const acc = accounts();
        const blank = { balance: 0, fines: 0, fineN: 0, contrib: 0, paid: 0, payN: 0, lastPay: null, openSince: null };
        const memberIds = new Set(data.users.map(u => String(u.player_id)).filter(x => x && x !== 'null'));
        const members = data.players.filter(p => memberIds.has(String(p.id))).map(p => ({ p, a: acc.get(String(p.id)) || blank }))
            .sort((x, y) => y.a.balance - x.a.balance || x.p.name.localeCompare(y.p.name, 'de'));
        const guests = data.players.filter(p => !memberIds.has(String(p.id))).map(p => ({ p, a: acc.get(String(p.id)) || blank }))
            .filter(x => Math.abs(x.a.balance) >= 0.005).sort((x, y) => y.a.balance - x.a.balance);
        // the account page offers previous/next in this order
        try { sessionStorage.setItem('fc47_fines_order', JSON.stringify(members.map(m => ({ id: m.p.id, name: m.p.name })))); } catch (e) { /* private mode */ }

        const max = Math.max(0.01, ...members.map(m => m.a.balance));
        const total = members.reduce((s, m) => s + m.a.balance, 0);
        const owing = members.filter(m => m.a.balance > 0.005).length;
        const sum = k => members.reduce((s, m) => s + m.a[k], 0) + guests.reduce((s, g) => s + g.a[k], 0);
        const seasonRows = data.ledger.filter(r => r.created_at && new Date(r.created_at) >= from);
        const contribMonths = new Set(seasonRows.filter(r => r.type === 'contribution').map(r => r.created_at.slice(0, 7))).size;
        const kpi = (l, v, s) => `<div class="st-card fn-kpi"><small>${l}</small><b>${v}</b><span>${s}</span></div>`;
        const kpis = kpi('Offen gesamt', eur(total), `bei ${owing} von ${members.length} Mitgliedern`)
            + kpi('Eingezahlt', eur(sum('paid')), `${sum('payN')} ${sum('payN') === 1 ? 'Zahlung' : 'Zahlungen'} diese Saison`)
            + kpi('Strafen', eur(sum('fines')), `${sum('fineN')} Strafen diese Saison`)
            + kpi('Beiträge', eur(sum('contrib')), contribMonths ? `aus ${contribMonths} ${contribMonths === 1 ? 'Monat' : 'Monaten'}` : 'diese Saison');

        const rows = members.map(({ p, a }) => `<tr data-href="fines-detail.html?id=${esc(p.id)}" class="${String(p.id) === String(me.player_id) ? 'is-me' : ''}">
            <td><a class="st-who" href="fines-detail.html?id=${esc(p.id)}">${avatar(p, 34)}<span>${esc(p.name)}</span></a></td>
            <td>${balCell(a.balance, max)}</td><td class="num">${eur(a.fines)}</td>
            <td class="fn-mute">${a.lastPay ? dayMon(a.lastPay) : '–'}</td><td>${status(a)}</td></tr>`).join('');
        const table = `<section class="st-card st-card--table" aria-labelledby="fn-mem-h"><div class="st-card-head"><h2 id="fn-mem-h">Mitglieder</h2><span>sortiert nach offenem Betrag</span></div>
            <div class="st-scroll"><table class="st-table st-table--rank fn-table"><thead><tr><th scope="col">Spieler</th><th scope="col">Offen</th><th scope="col" class="num">Strafen Saison</th><th scope="col">Zuletzt gezahlt</th><th scope="col">Status</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="5">Keine Mitglieder gefunden.</td></tr>'}</tbody>
            <tfoot><tr><th scope="row">Gesamt</th><td>${balCell(total)}</td><td class="num"><b>${eur(members.reduce((s, m) => s + m.a.fines, 0))}</b></td><td colspan="2"></td></tr></tfoot></table></div>
            <p class="st-note">Ein Klick auf eine Zeile öffnet das Konto. Markiert ist, wer etwas offen hat und seit ${OPEN_WEEKS} Wochen oder länger nichts gezahlt hat.</p></section>`;
        // phones: a list instead of the table
        const fmtBal = b => b < -0.005 ? '+' + eur(-b) : b > 0.005 ? '−' + eur(b) : eur(0);
        const mrow = ({ p, a }) => {
            const st = status(a) || (a.lastPay ? `<small>zuletzt ${dayMon(a.lastPay)}</small>` : '');
            return `<li class="${String(p.id) === String(me.player_id) ? 'is-me' : ''}"><a href="fines-detail.html?id=${esc(p.id)}">${avatar(p, 32)}
                <span class="fn-mname"><b>${esc(p.name)}</b>${st}</span>
                <span class="fn-mval"><b class="${a.balance > 0.005 ? 'is-debt' : a.balance < -0.005 ? 'is-credit' : ''}">${fmtBal(a.balance)}</b><small>Strafen ${eur(a.fines)}</small></span></a></li>`;
        };
        const phoneTable = `<section class="st-card st-card--table" aria-labelledby="fn-mem-h"><div class="st-card-head"><h2 id="fn-mem-h">Mitglieder</h2><span>nach offenem Betrag</span></div>
            <ul class="fn-mlist">${members.map(mrow).join('') || '<li class="st-empty">Keine Mitglieder gefunden.</li>'}</ul>
            <div class="fn-mtotal"><b>Gesamt offen</b><b class="${total > 0.005 ? 'is-debt' : ''}">${fmtBal(total)}</b></div>
            <p class="st-note">Rot markiert: etwas offen und noch nie oder seit ${OPEN_WEEKS} Wochen nichts gezahlt. Ein Tipp öffnet das Konto.</p></section>`;
        const guestCard = mqPhone.matches && guests.length ? `<section class="st-card st-card--table" aria-labelledby="fn-g-h"><div class="st-card-head"><h2 id="fn-g-h">Gäste mit offenem Betrag</h2><span>${guests.length} ${guests.length === 1 ? 'Gast' : 'Gäste'}</span></div>
            <ul class="fn-mlist">${guests.map(g => mrow(g).replace(/<small>Strafen [^<]*<\/small>/, g.a.openSince ? `<small>seit ${dayMon(g.a.openSince)}</small>` : '')).join('')}</ul></section>` : guests.length ? `<section class="st-card st-card--table" aria-labelledby="fn-g-h"><div class="st-card-head"><h2 id="fn-g-h">Gäste mit offenem Betrag</h2><span>${guests.length} ${guests.length === 1 ? 'Gast' : 'Gäste'}</span></div>
            <div class="st-scroll"><table class="st-table st-table--rank fn-table"><tbody>${guests.map(({ p, a }) => `<tr data-href="fines-detail.html?id=${esc(p.id)}"><td><a class="st-who" href="fines-detail.html?id=${esc(p.id)}">${avatar(p, 34)}<span>${esc(p.name)}</span></a></td>
                <td>${balCell(a.balance)}</td><td class="fn-mute">${a.openSince ? 'seit ' + dayMon(a.openSince) : ''}</td></tr>`).join('')}</tbody></table></div></section>` : '';

        // your account
        let mine = '';
        const myP = data.players.find(p => String(p.id) === String(me.player_id));
        if (myP) {
            const a = acc.get(String(myP.id)) || blank;
            const head = a.balance > 0.005 ? `${eur(a.balance)} offen` : a.balance < -0.005 ? `${eur(-a.balance)} Guthaben` : 'Ausgeglichen';
            mine = `<section class="st-hero fn-hero--img" aria-label="Dein Konto"><span class="st-kicker">Dein Konto</span>
                <div class="st-hero-who">${avatar(myP, 52)}<div><b>${head}</b><span>${a.lastPay ? `zuletzt ${eur(a.lastPayAmt)} gezahlt am ${dayMon(a.lastPay)}` : 'noch keine Zahlung erfasst'}</span></div></div>
                <div class="st-hero-grid fn-hero-grid"><div><small>Strafen Saison</small><b>${eur(a.fines)}</b></div><div><small>Beiträge</small><b>${eur(a.contrib)}</b></div><div><small>Gezahlt</small><b>${eur(a.paid)}</b></div></div>
                <a class="st-btn fn-hero-btn" href="fines-detail.html?id=${esc(myP.id)}">Mein Konto öffnen</a></section>`;
        }

        // most frequent fines this season
        const byReason = new Map();
        seasonRows.filter(r => r.type === 'fine' && !isSpecial(r.reason)).forEach(r => {
            const k = r.reason || 'Ohne Grund';
            const x = byReason.get(k) || { n: 0, s: 0 };
            x.n++; x.s += parseFloat(r.amount) || 0; byReason.set(k, x);
        });
        const top = [...byReason.entries()].sort((x, y) => y[1].s - x[1].s || y[1].n - x[1].n).slice(0, 6);
        const topMax = Math.max(0.01, ...top.map(t => t[1].s));
        const reasons = `<section class="st-card" aria-labelledby="fn-r-h"><div class="st-card-head"><h2 id="fn-r-h" class="st-h3">Häufigste Strafen</h2><span>${season}</span></div>
            ${top.length ? `<div class="st-rows fn-reasons">${top.map(([r, x]) => `<div><span class="fn-r-line"><span>${esc(r)} <em>×${x.n}</em></span><b>${eur(x.s)}</b></span><span class="fn-bar fn-bar--full"><i style="width:${(x.s / topMax * 100).toFixed(1)}%"></i></span></div>`).join('')}</div>`
                : '<div class="fc-empty"><img src="img/empty/fines.png" alt="" loading="lazy"><p>In dieser Saison gibt es noch keine Strafen.</p></div>'}</section>`;

        // fines per month of the season
        const months = [];
        for (let d = new Date(from); d <= new Date(); d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(d);
        const shown = months.slice(-8);
        const perMonth = shown.map(d => seasonRows.filter(r => r.type === 'fine' && r.created_at.slice(0, 7) === `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`).reduce((s, r) => s + (parseFloat(r.amount) || 0), 0));
        const mMax = Math.max(0.01, ...perMonth);
        const fmtShort = n => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const monthCard = `<section class="st-card" aria-labelledby="fn-m-h"><div class="st-card-head"><h2 id="fn-m-h" class="st-h3">Strafen pro Monat</h2><span>ganzer Verein</span></div>
            <div class="fn-months" role="img" aria-label="${shown.map((d, i) => `${d.toLocaleDateString('de-DE', { month: 'long' })} ${eur(perMonth[i])}`).join(', ')}">${shown.map((d, i) => `<span class="${i === shown.length - 1 ? 'is-cur' : ''}"><b>${fmtShort(perMonth[i])}</b><i style="height:${Math.max(3, perMonth[i] / mMax * 96)}px"></i><small>${d.toLocaleDateString('de-DE', { month: 'short' })}</small></span>`).join('')}</div>
            <p class="st-note">Der laufende Monat ist hervorgehoben. Der Monatsbeitrag von 10 € wird am 1. automatisch eingetragen.</p></section>`;

        el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Strafenkasse</h1><p>${season}, Stand heute</p></div>${actions}</header>
            <div class="fn-kpis">${kpis}</div>
            <div class="st-grid"><div class="st-main">${mqPhone.matches ? phoneTable : table}${guestCard}</div><aside class="st-side">${mine}${reasons}${monthCard}</aside></div>`;
    }

    // ── below 1024px: the two "für alle" sheets in the new look ──
    // reasons as tiles (the page's select stays the source), the button says
    // for how many members and what it adds up to
    const narrow = () => !mq.matches;
    const memberCount = () => {
        const d = window.fcFines;
        return d && d.users ? d.users.filter(u => u.player_id && (u.role === 'member' || u.role === 'admin' || !u.role)).length : 0;
    };
    const num = v => { const n = parseFloat(String(v || '').replace(',', '.')); return n > 0 ? n : 0; };
    function bulkLabel(btn, amountEl, plain) {
        if (!btn) return;
        if (!btn.dataset.plain) btn.dataset.plain = btn.textContent;
        if (!narrow()) { btn.textContent = btn.dataset.plain; return; }
        const n = memberCount(), a = num(amountEl && amountEl.value);
        btn.textContent = n ? `Für ${n} Mitglieder eintragen${a ? ', ' + eur(a * n) : ''}` : plain;
    }
    function fineLabel() { bulkLabel(document.querySelector('#bulk-fine-modal button[onclick="submitBulkFine()"]'), document.getElementById('bulk-amount'), 'Strafe eintragen'); }
    function contribLabel() { bulkLabel(document.querySelector('#bulk-contrib-modal button[onclick="submitBulkContrib()"]'), document.getElementById('bulk-contrib-amount'), 'Beitrag eintragen'); }
    function reasonTiles() {
        const sel = document.getElementById('bulk-reason');
        if (!sel) return;
        let grid = document.getElementById('bf-grid');
        if (!grid) {
            grid = document.createElement('div'); grid.id = 'bf-grid'; grid.className = 'es-reasons'; grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', 'Grund');
            sel.parentNode.insertBefore(grid, sel);
            grid.addEventListener('click', e => {
                const b = e.target.closest('button[data-v]');
                if (!b) return;
                sel.value = b.dataset.v;
                if (typeof prefillBulkAmount === 'function') prefillBulkAmount();
                if (b.dataset.v === 'Sonstiges') document.getElementById('bulk-amount').value = '';
                grid.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
                fineLabel();
                if (b.dataset.v === 'Sonstiges') document.getElementById('bulk-amount').focus();
            });
        }
        grid.innerHTML = [...sel.options].filter(o => o.value).map(o => {
            const amt = o.dataset.amount ? eur(parseFloat(o.dataset.amount)) : 'Betrag frei';
            return `<button type="button" data-v="${esc(o.value)}" aria-pressed="${sel.value === o.value}">${esc(o.value)}<small>${amt}</small></button>`;
        }).join('');
    }
    function wrapBulk() {
        if (typeof window.openBulkFineModal === 'function' && !window.openBulkFineModal._fc) {
            const orig = window.openBulkFineModal;
            window.openBulkFineModal = async function () { await orig.apply(this, arguments); reasonTiles(); fineLabel(); };
            window.openBulkFineModal._fc = true;
        }
        if (typeof window.openBulkContribModal === 'function' && !window.openBulkContribModal._fc) {
            const orig = window.openBulkContribModal;
            window.openBulkContribModal = function () {
                const r = orig.apply(this, arguments);
                const p = document.querySelector('#bulk-contrib-modal .muted-text');
                if (p) {
                    if (!p.dataset.plain) p.dataset.plain = p.textContent;
                    p.classList.toggle('es-note', narrow());
                    p.textContent = narrow() ? p.dataset.plain.replace(/^\s*⚠️\s*/, '').replace(/\s+/g, ' ').replace(' – sonst', ', sonst').trim() : p.dataset.plain;
                }
                contribLabel();
                return r;
            };
            window.openBulkContribModal._fc = true;
        }
    }
    document.addEventListener('input', e => { if (e.target.id === 'bulk-amount') fineLabel(); if (e.target.id === 'bulk-contrib-amount') contribLabel(); });
    wrapBulk();
    document.addEventListener('DOMContentLoaded', wrapBulk);

    function take() { data = window.fcFines; try { draw(); } catch (e) { console.error('Strafenkasse (Desktop):', e); } }
    window.addEventListener('fc-fines', take);
    window.addEventListener('fc-fines-error', () => { failed = true; draw(); });
    mq.addEventListener('change', draw);
    mqPhone.addEventListener('change', draw);
    if (window.fcFines) take(); else draw();
})();
