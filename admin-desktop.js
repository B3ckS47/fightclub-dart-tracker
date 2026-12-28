// ── ADMINISTRATION, DESKTOP ──
// From 1024px admin.html becomes one overview: the number of active and
// passive members, guests and admins, every login in one table (membership
// as a three-way switch, admin as an extra right), guests who have played
// but have no login yet, a card for new logins, what each membership means,
// and the fine reasons. Below 1024px the same page; on phones the logins are a
// list, and changing a login or adding one happens in a sheet from below.
//
// Membership (app_users.membership, see sql/rollen.sql):
//   active  pays the monthly fee, gets the average fine, should answer
//           appointments, counts for match days
//   passive same rights, none of those duties
//   guest   logs in, plays, sees appointments meant for guests, own fines
// Admin is a right on top (app_users.role 'admin'); guests cannot be admins.
// The main admin (app_users.is_owner, sql/hauptadmin.sql) always stays admin:
// the database refuses to take the right away or delete the login.
// Players without a login (guests who played or were brought along) are
// listed with the guests; choosing a membership there prepares their login.
// The club iPad keeps role 'ipad' and no membership.
(function () {
    'use strict';

    const mq = window.matchMedia('(min-width: 1024px)');
    const mqPhone = window.matchMedia('(max-width: 767px)');
    let sheet = null;                // phones: 'new' or the id of the login being changed
    const html = document.documentElement;
    const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const eur = n => Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    const me = (() => { try { return JSON.parse(sessionStorage.getItem('fc47_user') || '{}'); } catch (e) { return {}; } })();
    const M = {
        active:  { label: 'Aktiv',  chip: 'st-chip--win' },
        passive: { label: 'Passiv', chip: 'st-chip--blue' },
        guest:   { label: 'Gast',   chip: 'st-chip--gold' }
    };
    // membership of a login, also before sql/rollen.sql added the column
    const memOf = u => u.role === 'ipad' ? null : u.membership || (u.role === 'guest' ? 'guest' : 'active');

    let data = null, failed = false, root = null, filter = 'all', form = { name: '', pass: '', mem: 'active', admin: false }, hasCol = true;

    async function load() {
        try {
            let uRes = await supa.from('app_users').select('id, username, role, membership, player_id, is_owner').order('username');
            if (uRes.error) uRes = await supa.from('app_users').select('id, username, role, membership, player_id').order('username');
            if (uRes.error) { hasCol = false; uRes = await supa.from('app_users').select('id, username, role, player_id').order('username'); }
            if (uRes.error) throw uRes.error;
            const [pRes, rRes, gRes] = await Promise.all([
                supa.from('players').select('id, name, avatar_url'),
                supa.from('fines_reasons').select('*').order('sort_order').order('created_at'),
                fetchAllRows(() => supa.from('game_history').select('player_id, created_at').order('id'))
            ]);
            data = { users: uRes.data || [], players: pRes.data || [], reasons: rRes.data || [], games: gRes || [] };
            failed = false;
        } catch (e) {
            console.error('Verwaltung (Desktop):', e);
            failed = true;
        }
        draw();
    }

    function avatar(p, name, s) {
        const n = (p && p.name) || name || '?';
        return `<span class="st-av" style="width:${s}px;height:${s}px;font-size:${Math.max(9, Math.round(s * 0.36))}px">${p && p.avatar_url ? `<img src="${esc(p.avatar_url)}" alt="">` : esc(String(n).slice(0, 2).toUpperCase())}</span>`;
    }

    // ── changes ──
    // protected changes run through database functions that check the admin's session key
    function rpcError(error) {
        const m = String((error && error.message) || '');
        showToast(m.includes('Sitzung') ? 'Bitte einmal ab- und wieder anmelden.' : 'Fehler: ' + m, 'error');
    }
    async function update(u, patch) {
        const { error } = await supa.rpc('app_admin_update_user', {
            p_token: fcToken(), p_user_id: String(u.id), p_role: patch.role || null, p_membership: patch.membership || null
        });
        if (error) { rpcError(error); return false; }
        Object.assign(u, patch);
        return true;
    }
    async function setMembership(u, mem) {
        if (memOf(u) === mem) return;
        const patch = { role: mem === 'guest' ? 'guest' : (u.role === 'admin' ? 'admin' : 'member') };
        if (hasCol) patch.membership = mem;
        if ((u.id === me.id || u.is_owner) && u.role === 'admin' && patch.role !== 'admin') { showToast(u.is_owner ? `${u.username} ist Hauptadmin und bleibt immer Admin, also kein Gast.` : 'Deine eigenen Admin-Rechte kannst du nicht entfernen.', 'info'); return; }
        if (await update(u, patch)) { draw(); showToast(`${u.username} ist jetzt ${mem === 'guest' ? 'Gast' : M[mem].label.toLowerCase() + 'es Mitglied'}.`, 'success'); }
    }
    async function setAdmin(u, on) {
        if (u.is_owner && !on) { showToast(`${u.username} ist Hauptadmin und bleibt immer Admin.`, 'info'); draw(); return; }
        if (u.id === me.id && !on) { showToast('Deine eigenen Admin-Rechte kannst du nicht entfernen.', 'info'); draw(); return; }
        if (await update(u, { role: on ? 'admin' : 'member' })) { draw(); showToast(on ? `${u.username} ist jetzt Admin.` : `${u.username} ist kein Admin mehr.`, 'success'); }
    }
    async function remove(u) {
        if (u.is_owner) { showToast(`${u.username} ist Hauptadmin, der Login kann nicht gelöscht werden.`, 'info'); return; }
        const ok = await showConfirm('Login löschen', `Den Login von „${u.username}“ löschen? Spiele, Statistik und Strafen des Spielers bleiben erhalten.`);
        if (!ok) return;
        const { error } = await supa.rpc('app_admin_delete_user', { p_token: fcToken(), p_user_id: String(u.id) });
        if (error) { rpcError(error); return; }
        data.users = data.users.filter(x => x.id !== u.id);
        sheet = null;
        draw(); showToast(`Login von ${u.username} gelöscht.`, 'success');
    }
    async function addUser() {
        const username = form.name.trim(), password = form.pass;
        if (!username || !password) { showToast('Bitte Name und Passwort eingeben.', 'info'); return; }
        // a player with this name (for example a guest) gets the login, else a new player is created
        let player = data.players.find(p => p.name.toLowerCase() === username.toLowerCase());
        if (!player) {
            const { data: np, error } = await fcDb.from('players').insert([{ name: username }]).select('id, name, avatar_url').single();
            if (error) { showToast('Fehler beim Anlegen des Spielers: ' + error.message, 'error'); return; }
            player = np; data.players.push(np);
        }
        const row = { username, role: form.mem === 'guest' ? 'guest' : form.admin ? 'admin' : 'member', player_id: player.id };
        if (hasCol) row.membership = form.mem;
        const { data: nu, error } = await supa.rpc('app_admin_create_user', {
            p_token: fcToken(), p_username: username, p_password: password, p_role: row.role,
            p_membership: hasCol ? form.mem : null, p_player_id: String(player.id)
        });
        if (error) { if (String(error.message).includes('unique')) showToast('Der Name ist schon vergeben.', 'error'); else rpcError(error); return; }
        data.users.push(Object.assign(nu || row, { membership: form.mem }));
        showToast(`Login für ${username} angelegt.`, 'success');
        form = { name: '', pass: '', mem: 'active', admin: false };
        if (sheet === 'new') sheet = null;
        draw();
    }
    async function addReason(name, amount) {
        if (!name || !(amount > 0)) { showToast('Bitte Bezeichnung und Betrag eingeben.', 'info'); return; }
        const { data: r, error } = await fcFines.saveReason(null, name, amount);
        if (error) { showToast('Fehler: ' + error.message, 'error'); return; }
        data.reasons.push(r || { id: Date.now(), name, amount });
        draw(); showToast(`„${name}“ hinzugefügt.`, 'success');
    }
    async function setAmount(r, v) {
        const amount = parseFloat(String(v).replace(',', '.'));
        if (!(amount > 0)) { draw(); return; }
        const { error } = await fcFines.saveReason(r.id, null, amount);
        if (error) { showToast('Fehler: ' + error.message, 'error'); return; }
        r.amount = amount; draw(); showToast(`${r.name}: ${eur(amount)}`, 'success');
    }
    async function delReason(r) {
        const ok = await showConfirm('Grund löschen', `„${r.name}“ wirklich löschen? Bereits gebuchte Strafen bleiben.`);
        if (!ok) return;
        const { error } = await fcFines.deleteReason(r.id);
        if (error) { showToast('Fehler: ' + error.message, 'error'); return; }
        data.reasons = data.reasons.filter(x => x.id !== r.id); draw();
    }

    function ensure() {
        if (root && root.isConnected) return root;
        root = document.createElement('div');
        root.className = 'st ad';
        root.addEventListener('click', e => {
            const el = e.target.closest('[data-act]');
            if (!el) return;
            const a = el.dataset.act;
            const u = el.dataset.id ? data.users.find(x => String(x.id) === el.dataset.id) : null;
            if (a === 'filter') { filter = el.dataset.v; draw(); }
            else if (a === 'mem' && u) setMembership(u, el.dataset.v);
            else if (a === 'del' && u) remove(u);
            else if (a === 'fmem') { form.mem = el.dataset.v; if (form.mem === 'guest') form.admin = false; draw(); }
            else if (a === 'add') addUser();
            else if (a === 'login') {
                form = { name: el.dataset.name, pass: '', mem: el.dataset.v || 'guest', admin: false };
                if (mqPhone.matches) sheet = 'new';
                draw();
                const f = root.querySelector('#ad-pass'); if (f) { f.focus(); f.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
            }
            else if (a === 'radd') addReason(root.querySelector('#ad-rname').value.trim(), parseFloat(root.querySelector('#ad-ramount').value.replace(',', '.')));
            else if (a === 'new') { form = { name: '', pass: '', mem: 'active', admin: false }; sheet = 'new'; draw(); focusSheet(); }
            else if (a === 'edit') { sheet = el.dataset.id; draw(); focusSheet(); }
            else if (a === 'close') { closeSheet(); }
            else if (a === 'rdel') { const r = data.reasons.find(x => String(x.id) === el.dataset.id); if (r) delReason(r); }
        });
        root.addEventListener('change', e => {
            const el = e.target;
            if (el.matches('[data-act="admin"]')) { const u = data.users.find(x => String(x.id) === el.dataset.id); if (u) setAdmin(u, el.checked); }
            else if (el.matches('#ad-admin')) form.admin = el.checked;
            else if (el.matches('[data-act="amount"]')) { const r = data.reasons.find(x => String(x.id) === el.dataset.id); if (r) setAmount(r, el.value); }
        });
        root.addEventListener('input', e => {
            if (e.target.id === 'ad-name') form.name = e.target.value;
            if (e.target.id === 'ad-pass') form.pass = e.target.value;
        });
        root.addEventListener('keydown', e => {
            if (e.key === 'Escape' && sheet) { closeSheet(); return; }
            if (e.key !== 'Enter') return;
            if (e.target.closest('.ad-new')) addUser();
            if (e.target.id === 'ad-rname' || e.target.id === 'ad-ramount') root.querySelector('[data-act="radd"]').click();
        });
        document.querySelector('.app-wrapper').appendChild(root);
        return root;
    }

    function focusSheet() { if (!root) return; const f = root.querySelector('.fn-sheet #ad-name') || root.querySelector('.fn-sheet [data-act="mem"][aria-pressed="true"]') || root.querySelector('.fn-sheet-x'); if (f) f.focus(); }
    function closeSheet() {
        const was = sheet; sheet = null; draw();
        const b = root.querySelector(was === 'new' ? '[data-act="new"]' : `[data-act="edit"][data-id="${CSS.escape(String(was))}"]`); if (b) b.focus();
    }

    function draw() {
        html.classList.add('fc-ad', 'fc-vr');
        if (!mqPhone.matches) sheet = null;
        const el = ensure();
        if (!data) {
            el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Verwaltung</h1><p>${failed ? 'Fehler beim Laden. Bitte Seite neu laden.' : 'Lade Benutzer…'}</p></div></header>
                <div class="st-tiles"><div class="st-tile st-skel" style="height:96px"></div><div class="st-tile st-skel"></div><div class="st-tile st-skel"></div><div class="st-tile st-skel"></div></div>
                <div class="st-grid"><div class="st-main"><section class="st-card st-skel" style="height:520px"></section></div><aside class="st-side"><section class="st-card st-skel" style="height:420px"></section></aside></div>`;
            return;
        }
        const pById = new Map(data.players.map(p => [String(p.id), p]));
        const people = data.users.filter(u => u.role !== 'ipad');
        const devices = data.users.filter(u => u.role === 'ipad');
        const count = m => people.filter(u => memOf(u) === m).length;
        const admins = people.filter(u => u.role === 'admin').length;
        const linked = new Set(data.users.map(u => String(u.player_id)));
        const played = new Map();
        data.games.forEach(g => { const k = String(g.player_id); const c = played.get(k) || { n: 0, last: '' }; c.n++; if (g.created_at > c.last) c.last = g.created_at; played.set(k, c); });
        // every player without a login counts as a guest (as in the rest of the app)
        const guestsNoLogin = data.players.filter(p => !linked.has(String(p.id)))
            .map(p => ({ p, ...(played.get(String(p.id)) || { n: 0, last: '' }) }))
            .sort((a, b) => b.last.localeCompare(a.last) || a.p.name.localeCompare(b.p.name, 'de'));
        const guestsAll = count('guest') + guestsNoLogin.length;

        const tile = (lbl, n, note) => `<div class="st-tile st-tile--kpi"><small>${lbl}</small><b>${n}</b><span>${note}</span></div>`;
        const tiles = `<div class="st-tiles">${tile('Aktive Mitglieder', count('active'), 'zahlen Beitrag')}${tile('Passive Mitglieder', count('passive'), 'ohne Pflichten')}${tile('Gäste', guestsAll, `${count('guest')} mit Login`)}${tile('Admins', admins, 'dürfen verwalten')}</div>`;

        const order = { active: 0, passive: 1, guest: 2 };
        const list = people.filter(u => filter === 'all' || memOf(u) === filter)
            .sort((a, b) => order[memOf(a)] - order[memOf(b)] || (b.role === 'admin') - (a.role === 'admin') || a.username.localeCompare(b.username, 'de'));
        const seg = u => `<span class="st-seg st-seg--sm ad-seg" role="group" aria-label="Mitgliedschaft von ${esc(u.username)}">${['active', 'passive', 'guest'].map(m => `<button type="button" data-act="mem" data-id="${esc(u.id)}" data-v="${m}" aria-pressed="${memOf(u) === m}">${M[m].label}</button>`).join('')}</span>`;
        const rows = list.map(u => {
            const p = pById.get(String(u.player_id));
            const mem = memOf(u);
            const self = u.id === me.id;
            const locked = self || u.is_owner;
            return `<tr class="${mem === 'guest' ? 'is-guest' : ''}"><td><span class="st-who">${avatar(p, u.username, 34)}<span>${esc(p ? p.name : u.username)}${p && p.name !== u.username ? ` <em>Login ${esc(u.username)}</em>` : ''}${u.is_owner ? ' <span class="st-chip st-chip--blue ad-owner">Hauptadmin</span>' : ''}</span></span></td>
                <td>${seg(u)}</td>
                <td><label class="ad-switch${mem === 'guest' ? ' is-off' : ''}" title="${mem === 'guest' ? 'Gäste können keine Admins sein' : u.is_owner ? 'Hauptadmin, bleibt immer Admin' : self ? 'Deine eigenen Admin-Rechte kannst du nicht entfernen' : ''}"><input type="checkbox" data-act="admin" data-id="${esc(u.id)}"${u.role === 'admin' ? ' checked' : ''}${mem === 'guest' || (locked && u.role === 'admin') ? ' disabled' : ''}><i aria-hidden="true"></i><span class="sr-only">Admin</span></label></td>
                <td class="num">${self ? '<span class="st-chip">Du</span>' : u.is_owner ? '<span class="ad-lock" title="Hauptadmin, kann nicht gelöscht werden" aria-label="geschützt"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>' : `<button type="button" class="st-x" data-act="del" data-id="${esc(u.id)}" aria-label="Login von ${esc(u.username)} löschen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`}</td></tr>`;
        }).join('');
        const fmtDate = t => new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });
        // players without a login: choosing a membership prepares the login on the right
        const noLoginRows = (filter === 'all' || filter === 'guest') ? guestsNoLogin.map(g => `<tr class="is-guest is-nologin"><td><span class="st-who">${avatar(g.p, g.p.name, 34)}<span>${esc(g.p.name)} <em>${g.n ? `kein Login, ${g.n} ${g.n === 1 ? 'Spiel' : 'Spiele'}, zuletzt ${fmtDate(g.last)}` : 'kein Login'}</em></span></span></td>
                <td><span class="st-seg st-seg--sm ad-seg" role="group" aria-label="Login für ${esc(g.p.name)} anlegen als">${['active', 'passive', 'guest'].map(m => `<button type="button" data-act="login" data-name="${esc(g.p.name)}" data-v="${m}" aria-pressed="${form.name === g.p.name && form.mem === m}">${M[m].label}</button>`).join('')}</span></td>
                <td><label class="ad-switch is-off"><input type="checkbox" disabled><i aria-hidden="true"></i><span class="sr-only">Admin</span></label></td>
                <td class="num"></td></tr>`).join('') : '';
        const devRows = devices.map(u => `<tr class="is-device"><td><span class="st-who"><span class="st-av ad-dev" style="width:34px;height:34px" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/></svg></span><span>${esc(u.username)} <em>Gerät</em></span></span></td><td><span class="st-chip">Vereins-iPad</span></td><td></td><td class="num"><button type="button" class="st-x" data-act="del" data-id="${esc(u.id)}" aria-label="Login ${esc(u.username)} löschen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></td></tr>`).join('');
        const filt = [['all', `Alle ${people.length + guestsNoLogin.length}`], ['active', `Aktiv ${count('active')}`], ['passive', `Passiv ${count('passive')}`], ['guest', `Gäste ${guestsAll}`]]
            .map(([v, l]) => `<button type="button" data-act="filter" data-v="${v}" aria-pressed="${filter === v}">${l}</button>`).join('');
        const usersCard = `<section class="st-card st-card--table" aria-labelledby="ad-u-h"><div class="st-card-head"><h2 id="ad-u-h">Benutzer</h2><span class="st-seg st-seg--sm">${filt}</span></div>
            <div class="st-scroll"><table class="st-table ad-users"><thead><tr><th scope="col">Spieler</th><th scope="col">Mitgliedschaft</th><th scope="col">Admin</th><th scope="col"><span class="sr-only">Löschen</span></th></tr></thead>
            <tbody>${rows || noLoginRows ? rows + noLoginRows : '<tr><td colspan="4" class="fn-mute">Niemand in dieser Gruppe.</td></tr>'}${filter === 'all' ? devRows : ''}</tbody></table></div>
            <p class="st-note">Änderungen gelten sofort, beim nächsten Login auch in der App des Spielers. Löschen entfernt nur den Login, Spiele und Strafen bleiben. Bei Gästen ohne Login legt ein Klick auf die Mitgliedschaft rechts den Login an, du vergibst nur noch das Passwort.</p></section>`;

        const reasons = data.reasons.map(r => `<tr><td><b>${esc(r.name)}</b></td><td class="num"><span class="ad-eur"><input type="text" inputmode="decimal" class="st-input ad-amount" data-act="amount" data-id="${esc(r.id)}" value="${Number(r.amount).toLocaleString('de-DE', { minimumFractionDigits: 2 })}" aria-label="Betrag für ${esc(r.name)}"> €</span></td>
            <td class="num"><button type="button" class="st-x" data-act="rdel" data-id="${esc(r.id)}" aria-label="${esc(r.name)} löschen"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></td></tr>`).join('');
        const reasonsCard = `<section class="st-card st-card--table" aria-labelledby="ad-r-h"><div class="st-card-head"><h2 id="ad-r-h">Strafengründe</h2><span>${data.reasons.length} Gründe, Betrag direkt änderbar</span></div>
            <div class="st-scroll"><table class="st-table ad-reasons"><thead><tr><th scope="col">Grund</th><th scope="col" class="num">Betrag</th><th scope="col"><span class="sr-only">Löschen</span></th></tr></thead><tbody>${reasons}
            <tr class="ad-radd"><td><input type="text" id="ad-rname" class="st-input" placeholder="Neuer Grund"></td><td class="num"><span class="ad-eur"><input type="text" id="ad-ramount" inputmode="decimal" class="st-input ad-amount" placeholder="0,50"> €</span></td><td class="num"><button type="button" class="st-btn st-btn--ghost tm-nb" data-act="radd">Hinzufügen</button></td></tr></tbody></table></div></section>`;

        const fseg = ['active', 'passive', 'guest'].map(m => `<button type="button" data-act="fmem" data-v="${m}" aria-pressed="${form.mem === m}">${M[m].label}</button>`).join('');
        const exists = form.name.trim() && data.players.find(p => p.name.toLowerCase() === form.name.trim().toLowerCase());
        const newCard = `<section class="st-card ad-new" aria-labelledby="ad-n-h"><h2 id="ad-n-h" class="st-h3">Neuer Login</h2>
            <label class="ad-field"><span>Name</span><input type="text" id="ad-name" class="st-input" value="${esc(form.name)}" autocomplete="off" placeholder="So heißt der Spieler in der App"></label>
            <label class="ad-field"><span>Passwort</span><input type="text" id="ad-pass" class="st-input" value="${esc(form.pass)}" autocomplete="off" placeholder="Startpasswort"></label>
            <div class="ad-field"><span>Mitgliedschaft</span><span class="st-seg ad-fseg">${fseg}</span></div>
            <label class="ad-check${form.mem === 'guest' ? ' is-off' : ''}"><input type="checkbox" id="ad-admin"${form.admin ? ' checked' : ''}${form.mem === 'guest' ? ' disabled' : ''}> Admin-Rechte</label>
            <p class="st-note">${exists ? `„${esc(exists.name)}“ gibt es schon als Spieler. Der Login wird mit ihm verknüpft, Spiele, Statistik und Strafen bleiben.` : 'Gibt es den Spieler schon, zum Beispiel als Gast, wird der Login mit ihm verknüpft.'}</p>
            <button type="button" class="st-btn st-btn--solid" data-act="add">Login anlegen</button></section>`;


        const yes = '<i class="ad-y" aria-label="ja">✓</i>', no = '<i class="ad-n" aria-label="nein">–</i>';
        const legend = [
            ['Monatsbeitrag', yes, no, no],
            ['Durchschnittsstrafe', yes, no, no],
            ['Zu- oder Absage erwartet', yes, 'freiwillig', 'nur Gast-Termine'],
            ['Zählt für Spieltage', yes, no, no],
            ['Strafen beim Training', yes, yes, yes],
            ['Login und eigenes Profil', yes, yes, yes]
        ];
        // way to the announcements (ankuendigungen.html): banner on the start page, optionally as push
        const annCard = `<a class="st-card ad-ann" href="ankuendigungen.html"><span class="ad-ann-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 10v4h3l6 4V6L7 10H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg></span><span class="ad-ann-t"><b>Ankündigungen</b><small>Banner auf der Startseite, wahlweise als Push-Nachricht</small></span><span class="ad-ann-go" aria-hidden="true">›</span></a>`;
        const legendCard = `<section class="st-card st-card--table" aria-labelledby="ad-l-h"><h2 id="ad-l-h" class="st-h3">Was die Mitgliedschaft bedeutet</h2>
            <table class="st-table ad-legend"><thead><tr><th scope="col"><span class="sr-only">Pflicht</span></th><th scope="col">Aktiv</th><th scope="col">Passiv</th><th scope="col">Gast</th></tr></thead>
            <tbody>${legend.map(r => `<tr><th scope="row">${r[0]}</th>${r.slice(1).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>
            <p class="st-note">Admin ist ein Zusatzrecht für aktive oder passive Mitglieder.</p></section>`;

        if (mqPhone.matches) {
            // phones: the logins as a list, changes in a sheet from below
            const tags = u => { const mem = memOf(u); return `<span class="ad-tags"><span class="st-chip ${M[mem].chip}">${M[mem].label}</span>${u.role === 'admin' ? '<span class="st-chip ad-adm">Admin</span>' : ''}</span>`; };
            const items = list.map(u => {
                const p = pById.get(String(u.player_id));
                const note = [u.is_owner ? 'Hauptadmin' : '', u.id === me.id ? '(du)' : ''].filter(Boolean).join(' ');
                return `<li><button type="button" class="ad-mrow" data-act="edit" data-id="${esc(u.id)}" aria-haspopup="dialog">${avatar(p, u.username, 34)}<span class="ad-mname"><b>${esc(p ? p.name : u.username)}${note ? ` <em>${note}</em>` : ''}</b>${tags(u)}</span><span class="ad-chev" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></span></button></li>`;
            }).join('');
            const noLogin = (filter === 'all' || filter === 'guest') ? guestsNoLogin.map(g => `<li><div class="ad-mrow">${avatar(g.p, g.p.name, 34)}<span class="ad-mname"><b>${esc(g.p.name)}</b><small>${g.n ? `kein Login, ${g.n} ${g.n === 1 ? 'Spiel' : 'Spiele'}` : 'kein Login'}</small></span><button type="button" class="st-btn ad-mlogin" data-act="login" data-name="${esc(g.p.name)}" data-v="guest">Login anlegen</button></div></li>`).join('') : '';
            const devs = filter === 'all' ? devices.map(u => `<li><div class="ad-mrow"><span class="st-av ad-dev" style="width:34px;height:34px" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M11 18h2"/></svg></span><span class="ad-mname"><b>${esc(u.username)}</b><small>Gerät, Vereins-iPad</small></span></div></li>`).join('') : '';
            const usersPhone = `<section class="st-card" aria-labelledby="ad-u-h"><div class="st-card-head"><h2 id="ad-u-h">Benutzer</h2><span>${people.length + guestsNoLogin.length}</span></div>
                <div class="ad-chips" role="group" aria-label="Filter">${filt}</div>
                <ul class="ad-mlist">${items + noLogin + devs || '<li class="st-empty">Niemand in dieser Gruppe.</li>'}</ul>
                <p class="st-note">Ein Tipp auf einen Benutzer zeigt Mitgliedschaft, Admin-Recht und Löschen. Änderungen gelten sofort.</p></section>`;
            let sheetHtml = '';
            const su = sheet && sheet !== 'new' ? data.users.find(x => String(x.id) === String(sheet)) : null;
            if (sheet && sheet !== 'new' && !su) sheet = null;
            if (sheet === 'new') {
                sheetHtml = newCard.replace('<h2 id="ad-n-h" class="st-h3">Neuer Login</h2>', '<div class="ad-sh-head"><h2 id="ad-n-h">Neuer Login</h2><small>für einen Spieler oder Gast</small></div>');
            } else if (su) {
                const p = pById.get(String(su.player_id));
                const mem = memOf(su);
                const self = su.id === me.id;
                const locked = self || su.is_owner;
                const what = { active: 'Monatsbeitrag, Durchschnittsstrafe, Zusagen erwartet, zählt für Spieltage.', passive: 'Gleiche Rechte, aber kein Beitrag, keine Durchschnittsstrafe und keine Pflicht zur Zusage.', guest: 'Login, eigenes Profil und Strafen beim Training. Sieht nur Termine für Gäste.' }[mem];
                const memTxt = mem === 'guest' ? 'Gast' : M[mem].label.toLowerCase() + 'es Mitglied';
                sheetHtml = `<section class="st-card ad-edit" aria-labelledby="ad-e-h"><div class="ad-sh-head ad-sh-who">${avatar(p, su.username, 44)}<span><h2 id="ad-e-h">${esc(p ? p.name : su.username)}</h2><small>Login ${esc(su.username)}, ${memTxt}</small></span></div>
                    <div class="ad-field"><span>Mitgliedschaft</span>${seg(su).replace('st-seg st-seg--sm ad-seg', 'st-seg ad-seg ad-fseg')}</div>
                    <div class="ad-box"><div class="ad-box-row"><span><b>Admin-Rechte</b><small>${mem === 'guest' ? 'Gäste können keine Admins sein.' : su.is_owner ? 'Hauptadmin, bleibt immer Admin.' : self ? 'Deine eigenen Admin-Rechte kannst du nicht entfernen.' : 'Darf Termine, Strafen und Logins verwalten.'}</small></span>
                        <label class="ad-switch${mem === 'guest' || locked ? ' is-off' : ''}"><input type="checkbox" data-act="admin" data-id="${esc(su.id)}"${su.role === 'admin' ? ' checked' : ''}${mem === 'guest' || locked ? ' disabled' : ''}><i aria-hidden="true"></i><span class="sr-only">Admin-Rechte</span></label></div>
                        <div class="ad-box-what"><b>Was das bedeutet</b><small>${M[mem].label}: ${what}</small></div></div>
                    ${locked ? `<p class="st-note ad-locked">${su.is_owner ? 'Der Login des Hauptadmins kann nicht gelöscht werden.' : 'Deinen eigenen Login kannst du hier nicht löschen.'}</p>` : `<button type="button" class="st-btn st-btn--danger" data-act="del" data-id="${esc(su.id)}">Login löschen</button><p class="st-note ad-locked">Spiele, Statistik und Strafen bleiben erhalten.</p>`}</section>`;
            }
            const wrapSheet = sheetHtml ? `<div class="fn-sheet-wrap"><div class="fn-scrim" data-act="close"></div><div class="fn-sheet ad-sheet" role="dialog" aria-modal="true" aria-labelledby="${sheet === 'new' ? 'ad-n-h' : 'ad-e-h'}"><span class="fn-grip" aria-hidden="true"></span><button type="button" class="fn-sheet-x" data-act="close" aria-label="Schließen">×</button>${sheetHtml}</div></div>` : '';
            const hadFocus = !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('.fn-sheet'));
            el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Verwaltung</h1><p>Logins, Mitgliedschaften und Strafengründe</p></div><button type="button" class="st-btn st-btn--solid ad-plus" data-act="new" aria-label="Neuer Login" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></header>
                ${tiles}${annCard}${usersPhone}${reasonsCard}${legendCard}${wrapSheet}`;
            html.classList.toggle('fn-sheet-open', !!wrapSheet);
            if (hadFocus && wrapSheet) focusSheet();
            document.title = 'FlightClub · Verwaltung';
            return;
        }
        html.classList.remove('fn-sheet-open');
        el.innerHTML = `<header class="st-head"><div class="st-head-text"><h1>Verwaltung</h1><p>Logins, Mitgliedschaften und Strafengründe</p></div></header>
            ${tiles}
            <div class="st-grid"><div class="st-main">${usersCard}${reasonsCard}</div><aside class="st-side">${annCard}${newCard}${legendCard}</aside></div>`;
        document.title = 'FlightClub · Verwaltung';
    }

    mq.addEventListener('change', draw);
    mqPhone.addEventListener('change', draw);
    draw();
    if (typeof supa !== 'undefined' && typeof fetchAllRows === 'function') load();
})();
