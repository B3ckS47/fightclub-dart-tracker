// ── STRAFENGRÜNDE (strafengruende.html, admins only) ──
// The reasons the fines register offers, with their amount, as a page of its
// own under Verwaltung (before: a card on admin.html). Amounts change on the
// spot; new reasons are added on the right. Each reason shows how often it was
// booked this season (fines_ledger, from 1 September).
// The three reasons the game books by itself ('26', 'Schnapszahl stellen',
// 'Sieger ausbullen', game-logic.js) cannot be deleted, and their amount is
// set in the app, so it is shown but not editable here.
// Writes through fcFines (ui-utils.js, sql/strafenkasse.sql).
(function () {
    'use strict';

    const root = document.getElementById('sg-root');
    if (!root || typeof supa === 'undefined' || !currentUser || currentUser.role !== 'admin') return;
    document.documentElement.classList.add('fc-ad', 'fc-vr');

    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const eur = n => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    const AUTO = ['26', 'Schnapszahl stellen', 'Sieger ausbullen'];
    const isAuto = r => AUTO.includes(String(r.name).trim());
    const seasonStart = () => { const n = new Date(); const s = new Date(n.getFullYear(), 8, 1); return n >= s ? s : new Date(n.getFullYear() - 1, 8, 1); };
    const season = seasonStart();
    const seasonName = `${season.getFullYear()}/${String(season.getFullYear() + 1).slice(2)}`;

    const mq = window.matchMedia('(min-width: 1024px)');
    mq.addEventListener('change', () => draw());
    let reasons = null, counts = null, failed = false;
    let form = { name: '', amount: '' };

    async function load() {
        try {
            const { data, error } = await supa.from('fines_reasons').select('*').order('sort_order').order('created_at');
            if (error) throw error;
            reasons = data || [];
        } catch (e) { console.error('Strafengründe:', e); failed = true; }
        draw();
        try {
            const rows = typeof fetchAllRows === 'function'
                ? await fetchAllRows(() => supa.from('fines_ledger').select('reason, type, created_at').eq('type', 'fine').gte('created_at', season.toISOString()).order('id'))
                : [];
            counts = new Map();
            (rows || []).forEach(r => { const k = String(r.reason || '').trim(); counts.set(k, (counts.get(k) || 0) + 1); });
        } catch (e) { counts = new Map(); }
        draw();
    }

    function toastErr(error) { showToast('Fehler: ' + String((error && error.message) || error), 'error'); }
    async function setAmount(r, v) {
        const amount = parseFloat(String(v).replace(',', '.'));
        if (!(amount > 0)) { draw(); return; }
        if (amount === Number(r.amount)) return;
        const { error } = await fcFines.saveReason(r.id, null, amount);
        if (error) { toastErr(error); draw(); return; }
        r.amount = amount; draw(); showToast(`${r.name}: ${eur(amount)}`, 'success');
    }
    async function add() {
        const name = form.name.trim(), amount = parseFloat(String(form.amount).replace(',', '.'));
        if (!name || !(amount > 0)) { showToast('Bitte Bezeichnung und Betrag eingeben.', 'info'); return; }
        if (reasons.some(r => String(r.name).trim().toLowerCase() === name.toLowerCase())) { showToast(`„${name}“ gibt es schon.`, 'info'); return; }
        const { data, error } = await fcFines.saveReason(null, name, amount);
        if (error) { toastErr(error); return; }
        reasons.push(data || { id: Date.now(), name, amount });
        form = { name: '', amount: '' };
        draw(); showToast(`„${name}“ hinzugefügt.`, 'success');
        const f = root.querySelector('#sg-name'); if (f) f.focus();
    }
    async function del(r) {
        const ok = await showConfirm('Grund löschen', `„${r.name}“ wirklich löschen? Bereits gebuchte Strafen bleiben.`);
        if (!ok) return;
        const { error } = await fcFines.deleteReason(r.id);
        if (error) { toastErr(error); return; }
        reasons = reasons.filter(x => x.id !== r.id); draw();
        showToast(`„${r.name}“ gelöscht.`, 'success');
    }

    root.addEventListener('click', e => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        if (b.dataset.act === 'add') add();
        else if (b.dataset.act === 'del') { const r = reasons.find(x => String(x.id) === b.dataset.id); if (r) del(r); }
    });
    root.addEventListener('change', e => {
        const el = e.target;
        if (el.matches('[data-act="amount"]')) { const r = reasons.find(x => String(x.id) === el.dataset.id); if (r) setAmount(r, el.value); }
    });
    root.addEventListener('input', e => {
        if (e.target.id === 'sg-name') form.name = e.target.value;
        if (e.target.id === 'sg-amount') form.amount = e.target.value;
    });
    root.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        if (e.target.id === 'sg-name' || e.target.id === 'sg-amount') { e.preventDefault(); add(); }
        else if (e.target.matches('[data-act="amount"]')) e.target.blur();
    });

    function draw() {
        if (!reasons) {
            root.innerHTML = `<div class="st-grid"><div class="st-main"><section class="st-card ${failed ? '' : 'st-skel'}" style="min-height:420px">${failed ? '<p class="st-note">Fehler beim Laden. Bitte Seite neu laden.</p>' : ''}</section></div><aside class="st-side"><section class="st-card st-skel" style="height:300px"></section></aside></div>`;
            return;
        }
        const used = r => counts ? (counts.get(String(r.name).trim()) || 0) : null;
        const rows = reasons.map(r => {
            const n = used(r), auto = isAuto(r);
            const sub = [auto ? 'bucht das Spiel selbst' : '', n === null ? '' : n ? `${n}× in dieser Saison` : 'in dieser Saison noch nie'].filter(Boolean).join(', ');
            return `<tr><td><span class="sg-name"><b>${esc(r.name)}</b>${auto ? '<span class="st-chip st-chip--gold">Automatisch</span>' : ''}</span>${sub ? `<small class="sg-sub">${sub}</small>` : ''}</td>
                <td class="num">${auto
                    ? `<span class="ad-eur sg-fixed" title="Der Betrag ist in der App festgelegt">${eur(r.amount)}</span>`
                    : `<span class="ad-eur"><input type="text" inputmode="decimal" class="st-input ad-amount" data-act="amount" data-id="${esc(r.id)}" value="${Number(r.amount).toLocaleString('de-DE', { minimumFractionDigits: 2 })}" aria-label="Betrag für ${esc(r.name)}"> €</span>`}</td>
                <td class="num">${auto ? '' : `<button type="button" class="st-x" data-act="del" data-id="${esc(r.id)}" aria-label="${esc(r.name)} löschen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}</td></tr>`;
        }).join('');
        const total = counts ? [...counts.values()].reduce((a, b) => a + b, 0) : null;
        const list = `<section class="st-card st-card--table" aria-labelledby="sg-h"><div class="st-card-head"><h2 id="sg-h">Strafengründe</h2><span>${reasons.length} Gründe${total !== null ? `, ${total} Buchungen in der Saison ${seasonName}` : ''}</span></div>
            <div class="st-scroll"><table class="st-table ad-reasons sg-table"><thead><tr><th scope="col">Grund</th><th scope="col" class="num">Betrag</th><th scope="col"><span class="sr-only">Löschen</span></th></tr></thead>
            <tbody>${rows || '<tr><td colspan="3" class="fn-mute">Noch keine Gründe.</td></tr>'}</tbody></table></div>
            <p class="st-note">Beträge änderst du direkt in der Liste, sie gelten für neue Buchungen. Bereits gebuchte Strafen bleiben, wie sie sind, auch wenn du einen Grund löschst.</p></section>`;
        const newCard = `<section class="st-card ad-new" aria-labelledby="sg-n-h"><h2 id="sg-n-h" class="st-h3">Neuer Grund</h2>
            <label class="ad-field"><span>Bezeichnung</span><input type="text" id="sg-name" class="st-input" value="${esc(form.name)}" autocomplete="off" placeholder="z. B. Handy am Board"></label>
            <label class="ad-field"><span>Betrag in Euro</span><input type="text" id="sg-amount" class="st-input" inputmode="decimal" value="${esc(form.amount)}" autocomplete="off" placeholder="0,50"></label>
            <button type="button" class="st-btn st-btn--solid" data-act="add">Hinzufügen</button></section>`;
        const info = `<section class="st-card" aria-labelledby="sg-i-h"><h2 id="sg-i-h" class="st-h3">Gut zu wissen</h2>
            <ul class="sg-info">
                <li><b>Automatisch</b> bucht das Spiel selbst: 26, Schnapszahl stellen und Sieger ausbullen. Diese Gründe lassen sich nicht löschen, ihr Betrag steht in der App.</li>
                <li><b>Durchschnittsstrafe und Monatsbeitrag</b> sind keine Gründe. Sie laufen jeden Monat von allein.</li>
                <li>Gebucht wird in der <a href="fines.html">Strafenkasse</a>.</li>
            </ul></section>`;
        const hadFocus = document.activeElement && root.contains(document.activeElement) ? document.activeElement.id : null;
        root.innerHTML = mq.matches
            ? `<div class="st-grid"><div class="st-main">${list}</div><aside class="st-side">${newCard}${info}</aside></div>`
            : `<div class="sg-stack">${newCard}${list}${info}</div>`;
        if (hadFocus) { const f = document.getElementById(hadFocus); if (f) f.focus(); }
    }

    draw();
    load();
})();
