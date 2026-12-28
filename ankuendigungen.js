// ── ANKÜNDIGUNGEN (ankuendigungen.html, admins only) ──
// Admins write the banner that shows on everyone's start page (push-invite.js):
// a title, one short line, an optional button that leads somewhere in the app,
// a picture (preset or own, 4:1) and the days it runs, for all members, only
// active members or members and guests. Optionally it also goes out once as a
// push message (sql/ankuendigungen.sql, needs sql/push.sql).
// Left: the form. Right: a live preview for phone and PC, then every
// announcement with its state and how many saw or closed it.
// Database only through the fc_ann_* functions; nothing is read from the
// tables directly.
(function () {
    'use strict';

    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const root = $('anc-root');
    if (!root || typeof supa === 'undefined' || !currentUser || currentUser.role !== 'admin') return;

    const PRESETS = [['turnier', 'Pokal', 'img/ann/turnier.jpg'], ['training', 'Dartscheibe', 'img/ann/training.jpg'], ['push', 'Handy mit Glocke', 'img/push/banner.jpg']];
    const presetUrl = key => (PRESETS.find(p => p[0] === key) || PRESETS[0])[2];
    const imgUrl = img => !img ? presetUrl('turnier') : img.startsWith('preset:') ? presetUrl(img.slice(7)) : img;

    const KINDS = [
        ['', 'Kein Knopf', ''],
        ['appointment', 'Termin', 'Zum Termin'],
        ['gameday', 'Spieltag', 'Zum Spieltag'],
        ['tournament', 'Turnier', 'Zum Turnier'],
        ['fines', 'Strafenkasse (eigenes Konto)', 'Mein Konto'],
        ['player', 'Spieler-Statistik', 'Ansehen'],
        ['training', 'Training', 'Jetzt trainieren'],
        ['page', 'Seite der App', 'Öffnen']
    ];
    const TRAININGS = [['training-target.html', 'Zielfeld-Training'], ['training-aim.html', 'Aim-Training'], ['training-clock.html', 'Around the Clock'],
        ['training-bobs27.html', "Bob's 27"], ['training-checkout.html', 'Checkout-Training'], ['training-jdc.html', 'JDC Challenge'],
        ['training-calc.html', 'Rechnen'], ['training-plan.html', 'Trainingsplan'], ['training.html', 'Alle Trainings']];
    const PAGES = [['index.html', 'Startseite'], ['schedule.html', 'Termine'], ['tournaments.html', 'Turniere'], ['spieltag.html', 'Spieltage'],
        ['training.html', 'Training'], ['party.html', 'Party-Spiele'], ['dashboard.html', 'Statistik'], ['fines.html', 'Strafenkasse'],
        ['punkte.html', 'Punkteliste'], ['settings.html', 'Einstellungen']];
    const AUD = [['members', 'Alle Mitglieder'], ['active', 'Nur aktive Mitglieder'], ['all', 'Mitglieder und Gäste']];
    const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const plusDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
    const dm = s => { if (!s) return ''; const [y, m, d] = String(s).slice(0, 10).split('-'); return `${d}.${m}.`; };
    const when = t => { const d = new Date(t); return `${WD[d.getDay()]} ${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.` + (d.getHours() || d.getMinutes() ? `, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : ''); };

    const blank = () => ({ id: null, title: '', body: '', button_label: '', target_kind: '', target_ref: '', target_url: '', target_label: '',
        image: 'preset:turnier', starts_on: plusDays(0), ends_on: plusDays(6), audience: 'members', push: false });
    let f = blank();
    let list = null;          // from fc_ann_list
    let refs = {};            // kind -> [[ref, label, url]]
    let view = 'phone';
    let devices = null;       // devices with push on
    let busy = false;
    let labelAuto = true;     // button text still the suggestion for the kind

    // ── choices for the button's target ──
    async function loadRefs(kind) {
        if (refs[kind] || !kind || kind === 'fines') return;
        let out = [];
        if (kind === 'appointment' || kind === 'gameday') {
            let q = supa.from('appointments').select('id, title, type, date, start_time').order('date', { ascending: true }).limit(80);
            q = kind === 'gameday' ? q.eq('type', 'Gameday').gte('date', new Date(Date.now() - 45 * 864e5).toISOString())
                                   : q.gte('date', new Date(Date.now() - 864e5).toISOString());
            const { data } = await q;
            out = (data || []).map(a => [String(a.id), `${when(a.start_time || a.date)} · ${a.title || a.type}`,
                (kind === 'gameday' ? 'spieltag-detail.html?id=' : 'schedule.html?id=') + a.id]);
        } else if (kind === 'tournament') {
            const { data } = await supa.from('tournaments').select('id, name, status, created_at').order('created_at', { ascending: false }).limit(30);
            out = (data || []).filter(t => t.status === 'active' || Date.now() - new Date(t.created_at) < 90 * 864e5)
                .map(t => [String(t.id), `${t.name}${t.status === 'active' ? ' (läuft)' : ''}`, (t.status === 'active' ? 'tournament-view.html?id=' : 'tournament-summary.html?id=') + t.id]);
        } else if (kind === 'player') {
            const { data } = await supa.from('players').select('id, name').order('name', { ascending: true });
            out = (data || []).map(p => [String(p.id), p.name, 'player-profile.html?id=' + p.id]);
        } else if (kind === 'training') {
            out = TRAININGS.map(([u, n]) => [u, n, u]);
        } else if (kind === 'page') {
            out = PAGES.map(([u, n]) => [u, n, u]);
        }
        refs[kind] = out;
    }
    function applyRef() {
        if (f.target_kind === 'fines') { f.target_url = 'fines:me'; f.target_label = 'Eigenes Konto in der Strafenkasse'; f.target_ref = ''; return; }
        if (!f.target_kind) { f.target_url = ''; f.target_label = ''; f.target_ref = ''; return; }
        const r = (refs[f.target_kind] || []).find(x => x[0] === f.target_ref) || null;
        f.target_url = r ? r[2] : '';
        f.target_label = r ? `${KINDS.find(k => k[0] === f.target_kind)[1]}: ${r[1]}` : '';
    }

    // ── the banner (same markup and look as on the start page) ──
    const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    function banner(a) {
        const btn = a.target_url ? `<span class="pi-on">${esc(a.button_label || KINDS.find(k => k[0] === a.target_kind)[2] || 'Ansehen')}</span>` : '';
        return `<section class="pi-card" style="background-image:url('${esc(imgUrl(a.image))}')"><div class="pi-text"><h2>${esc(a.title || 'Titel der Ankündigung')}</h2>${a.body ? `<p>${esc(a.body)}</p>` : ''}</div>${btn}<span class="pi-x" aria-hidden="true">${X}</span></section>`;
    }

    // ── form ──
    function formHtml() {
        const kind = f.target_kind;
        const r = refs[kind] || [];
        const refSel = kind && kind !== 'fines'
            ? `<div class="anc-f"><label for="anc-ref">${esc(KINDS.find(k => k[0] === kind)[1])}</label>
                <select id="anc-ref" data-k="target_ref"><option value="">${r.length || refs[kind] ? 'Bitte wählen' : 'Lade …'}</option>${r.map(x => `<option value="${esc(x[0])}"${x[0] === f.target_ref ? ' selected' : ''}>${esc(x[1])}</option>`).join('')}</select>
                ${refs[kind] && !r.length ? '<small>Hier gibt es gerade nichts zur Auswahl.</small>' : ''}</div>` : '';
        const own = f.image && !f.image.startsWith('preset:');
        return `<section class="anc-card" aria-labelledby="anc-form-h">
            <div class="anc-head"><h2 id="anc-form-h">${f.id ? 'Ankündigung bearbeiten' : 'Neue Ankündigung'}</h2>${f.id ? '<button type="button" class="anc-link" data-act="new">Neue anlegen</button>' : ''}</div>
            <div class="anc-f"><label for="anc-title">Titel <span class="anc-count">${f.title.length}/40</span></label>
                <input id="anc-title" type="text" maxlength="40" data-k="title" value="${esc(f.title)}" placeholder="z. B. Weihnachtsturnier am 30.12." autocomplete="off"></div>
            <div class="anc-f"><label for="anc-body">Kurzer Text <span class="anc-count">${f.body.length}/60</span></label>
                <input id="anc-body" type="text" maxlength="60" data-k="body" value="${esc(f.body)}" placeholder="z. B. Melde dich bis Montag an." autocomplete="off">
                <small>Eine Zeile. Am Handy wird alles über 32 Zeichen abgeschnitten.</small></div>
            <div class="anc-row">
                <div class="anc-f"><label for="anc-kind">Knopf führt zu</label>
                    <select id="anc-kind" data-k="target_kind">${KINDS.map(k => `<option value="${k[0]}"${k[0] === kind ? ' selected' : ''}>${esc(k[1])}</option>`).join('')}</select></div>
                <div class="anc-f"><label for="anc-btn">Text auf dem Knopf</label>
                    <input id="anc-btn" type="text" maxlength="16" data-k="button_label" value="${esc(f.button_label)}"${kind ? '' : ' disabled'} autocomplete="off"></div>
            </div>
            ${refSel}
            <div class="anc-f"><span class="anc-lbl" id="anc-img-l">Bild</span>
                <div class="anc-imgs" role="group" aria-labelledby="anc-img-l">
                    ${PRESETS.map(p => `<button type="button" data-img="preset:${p[0]}" aria-pressed="${f.image === 'preset:' + p[0]}"><img src="${p[2]}" alt="${esc(p[1])}"></button>`).join('')}
                    <label class="anc-up${own ? ' is-on' : ''}">${own ? `<img src="${esc(f.image)}" alt="Eigenes Bild">` : '<span>+ Eigenes Bild</span>'}<input type="file" accept="image/*" id="anc-file"></label>
                </div>
                <small>Eigene Bilder im Format 4:1 (z. B. 1600 × 400), die linken zwei Drittel dunkelblau für den Text. Sie werden auf 1200 × 300 verkleinert.</small></div>
            <div class="anc-row">
                <div class="anc-f"><label for="anc-from">Anzeigen ab</label><input id="anc-from" type="date" data-k="starts_on" value="${esc(f.starts_on)}"></div>
                <div class="anc-f"><label for="anc-until">bis einschließlich</label><input id="anc-until" type="date" data-k="ends_on" value="${esc(f.ends_on)}" min="${esc(f.starts_on)}"></div>
            </div>
            <div class="anc-f"><label for="anc-aud">Für wen</label>
                <select id="anc-aud" data-k="audience">${AUD.map(a => `<option value="${a[0]}"${a[0] === f.audience ? ' selected' : ''}>${a[1]}</option>`).join('')}</select></div>
            <label class="anc-check"><input type="checkbox" data-k="push"${f.push ? ' checked' : ''}${f.id && f.push_sent_at ? ' disabled' : ''}>
                <span><b>Auch als Push-Nachricht senden</b><small>${f.id && f.push_sent_at ? 'Wurde schon verschickt.' : `Einmal am ersten Tag, zwischen 9 und 21 Uhr, an alle in der Zielgruppe mit eingeschaltetem Push${devices != null ? ` (gerade ${devices} ${devices === 1 ? 'Gerät' : 'Geräte'})` : ''}.`}</small></span></label>
            <p class="anc-err" id="anc-err" role="alert"></p>
            <div class="anc-actions">
                <button type="button" class="anc-go" data-act="publish"${busy ? ' disabled' : ''}>${f.id && f.status !== 'draft' ? 'Änderungen speichern' : 'Veröffentlichen'}</button>
                ${!f.id || f.status === 'draft' ? `<button type="button" class="anc-btn" data-act="draft"${busy ? ' disabled' : ''}>Als Entwurf speichern</button>` : ''}
                ${f.id ? '<button type="button" class="anc-btn" data-act="new">Abbrechen</button>' : ''}
            </div>
        </section>`;
    }

    function previewHtml() {
        const shortBody = view === 'phone' && f.body.length > 32 ? f.body.slice(0, 31) + '…' : f.body;
        const a = Object.assign({}, f, { body: shortBody });
        const now = new Date();
        return `<section class="anc-card" aria-labelledby="anc-prev-h">
            <div class="anc-head"><h2 id="anc-prev-h">Vorschau</h2>
                <div class="anc-seg" role="group" aria-label="Gerät"><button type="button" data-v="phone" aria-pressed="${view === 'phone'}">Handy</button><button type="button" data-v="pc" aria-pressed="${view === 'pc'}">PC</button></div></div>
            <div class="anc-frame anc-frame--${view}" id="anc-frame"><div class="anc-scaler" id="anc-scaler">
                <div class="anc-hello"><small>${now.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</small><b>Guten Tag, ${esc((currentUser.username || '').split(' ')[0])}</b></div>
                ${banner(a)}
                <div class="anc-ghost" aria-hidden="true"></div>
            </div></div>
            ${f.push ? `<p class="anc-lbl anc-lbl--c">So kommt die Push-Nachricht an</p>
                <div class="anc-push"><img src="img/push/badge.png" alt="" width="20" height="20"><div><small>FlightClub 47</small><b>${esc(f.title || 'Titel der Ankündigung')}</b><span>${esc(f.body || 'Neu in der FlightClub-App.')}</span></div></div>` : ''}
        </section>`;
    }

    function listHtml() {
        if (!list) return '<section class="anc-card"><h2>Alle Ankündigungen</h2><p class="anc-note">Lade …</p></section>';
        const STATE = { running: ['Läuft', 'on'], planned: ['Geplant', 'plan'], draft: ['Entwurf', 'draft'], ended: ['Beendet', 'off'] };
        const items = list.map(a => {
            const [st, cls] = STATE[a.state] || STATE.ended;
            const span = a.starts_on === a.ends_on ? dm(a.starts_on) : `${dm(a.starts_on)} bis ${dm(a.ends_on)}`;
            const stats = a.state === 'running' || a.state === 'ended' ? ` · ${a.seen} von ${a.audience_n} gesehen${a.dismissed ? `, ${a.dismissed} weggeklickt` : ''}` : '';
            const acts = a.state === 'ended'
                ? `<button type="button" data-act="again" data-id="${a.id}">Wiederholen</button><button type="button" data-act="del" data-id="${a.id}">Löschen</button>`
                : a.state === 'draft'
                    ? `<button type="button" data-act="edit" data-id="${a.id}">Bearbeiten</button><button type="button" data-act="del" data-id="${a.id}">Löschen</button>`
                    : `<button type="button" data-act="edit" data-id="${a.id}">Bearbeiten</button><button type="button" data-act="end" data-id="${a.id}">Beenden</button>`;
            const thumb = a.image === 'own' ? '<span class="anc-thumb anc-thumb--own">Eigenes Bild</span>' : `<span class="anc-thumb" style="background-image:url('${esc(imgUrl(a.image))}')"></span>`;
            return `<li>${thumb}<div><b>${esc(a.title)}</b>
                <div class="anc-meta"><span class="anc-chip anc-chip--${cls}">${st}</span>${a.push ? `<span class="anc-chip anc-chip--push">${a.push_sent_at ? 'Push verschickt' : 'Push'}</span>` : ''}${span}${stats}</div>
                ${a.target_label ? `<div class="anc-meta">${esc(a.target_label)}</div>` : ''}</div>
                <div class="anc-acts">${acts}</div></li>`;
        }).join('');
        return `<section class="anc-card" aria-labelledby="anc-list-h"><h2 id="anc-list-h">Alle Ankündigungen</h2>
            ${items ? `<ul class="anc-list">${items}</ul>` : '<p class="anc-note">Noch keine Ankündigung. Die erste legst du links an.</p>'}
            <p class="anc-note">Auf der Startseite steht immer nur ein Banner: die neueste laufende Ankündigung, sonst die Einladung zu Push-Nachrichten. Wer eine Ankündigung wegklickt, sieht sie nicht wieder. Beendete stehen hier noch vier Monate.</p></section>`;
    }

    function render(keepFocus) {
        const act = keepFocus && document.activeElement && document.activeElement.id;
        const pos = act && document.activeElement.selectionStart;
        root.innerHTML = `<div class="anc-grid"><div class="anc-col">${formHtml()}</div><div class="anc-col">${previewHtml()}${listHtml()}</div></div>`;
        fit();
        if (act && $(act)) { const el = $(act); el.focus(); try { if (pos != null) el.setSelectionRange(pos, pos); } catch (e) { /* not a text field */ } }
    }
    function drawPreview() {
        const col = root.querySelector('.anc-col:last-child');
        if (!col) return render(true);
        const old = col.querySelector('.anc-card');
        const tmp = document.createElement('div'); tmp.innerHTML = previewHtml();
        old.replaceWith(tmp.firstElementChild);
        fit();
        // counters in the form
        root.querySelectorAll('.anc-count').forEach((c, i) => { c.textContent = `${(i ? f.body : f.title).length}/${i ? 60 : 40}`; });
    }
    // the PC preview is the real width (1112px) made smaller
    function fit() {
        const fr = $('anc-frame'), sc = $('anc-scaler');
        if (!fr || !sc) return;
        if (view !== 'pc') { sc.style.transform = ''; fr.style.height = ''; return; }
        const k = fr.clientWidth / 1112;
        sc.style.transform = `scale(${k})`;
        fr.style.height = Math.ceil(sc.offsetHeight * k) + 'px';
    }
    window.addEventListener('resize', fit);

    // ── own picture: cover-crop to 4:1 and shrink to 1200×300 ──
    function readImage(file) {
        return new Promise((res, rej) => {
            const img = new Image();
            img.onload = () => {
                const W = 1200, H = 300, r = Math.max(W / img.width, H / img.height);
                const w = img.width * r, h = img.height * r;
                const c = document.createElement('canvas'); c.width = W; c.height = H;
                const g = c.getContext('2d');
                g.fillStyle = '#0C1B3A'; g.fillRect(0, 0, W, H);
                g.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
                URL.revokeObjectURL(img.src);
                let q = 0.82, out = c.toDataURL('image/jpeg', q);
                while (out.length > 380000 && q > 0.4) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
                res(out);
            };
            img.onerror = () => rej(new Error('Das Bild konnte nicht gelesen werden.'));
            img.src = URL.createObjectURL(file);
        });
    }

    // ── data ──
    async function loadList() {
        const { data, error } = await supa.rpc('fc_ann_list', { p_token: window.fcToken() });
        list = !error && Array.isArray(data) ? data : [];
        if (error && window.showToast) showToast('Ankündigungen konnten nicht geladen werden: ' + error.message, 'error');
        render(true);
    }
    async function loadDevices() {
        const { count } = await supa.from('push_subscriptions').select('id', { count: 'exact', head: true });
        devices = typeof count === 'number' ? count : null;
    }
    function err(msg) { const e = $('anc-err'); if (e) e.textContent = msg || ''; }

    async function save(status) {
        applyRef();
        if (!f.title.trim()) return err('Bitte einen Titel eingeben.');
        if (f.target_kind && !f.target_url) return err('Bitte wählen, wohin der Knopf führt.');
        if (!f.starts_on || !f.ends_on || f.ends_on < f.starts_on) return err('Bitte den Zeitraum prüfen: „bis“ darf nicht vor „ab“ liegen.');
        busy = true; err('');
        const data = {
            id: f.id, title: f.title.trim(), body: f.body.trim(), button_label: f.target_kind ? (f.button_label.trim() || KINDS.find(k => k[0] === f.target_kind)[2]) : '',
            target_kind: f.target_kind, target_ref: f.target_ref, target_url: f.target_url, target_label: f.target_label,
            starts_on: f.starts_on, ends_on: f.ends_on, audience: f.audience, push: !!f.push, status
        };
        if (f.imageChanged || !f.id) data.image = f.image;
        const { error } = await supa.rpc('fc_ann_save', { p_token: window.fcToken(), p_data: data });
        busy = false;
        if (error) { render(true); return err('Speichern ging nicht: ' + error.message); }
        if (window.showToast) showToast(status === 'draft' ? 'Entwurf gespeichert.' : f.id ? 'Änderungen gespeichert.' : 'Ankündigung veröffentlicht.', 'success');
        f = blank(); labelAuto = true;
        await loadList();
    }

    async function edit(id, again) {
        const a = (list || []).find(x => String(x.id) === String(id));
        if (!a) return;
        f = Object.assign(blank(), {
            id: again ? null : a.id, title: a.title || '', body: a.body || '', button_label: a.button_label || '',
            target_kind: a.target_kind || '', target_ref: a.target_ref || '', target_url: a.target_url || '', target_label: a.target_label || '',
            image: a.image, starts_on: again ? plusDays(0) : a.starts_on, ends_on: again ? plusDays(6) : a.ends_on,
            audience: a.audience, push: again ? false : a.push, push_sent_at: again ? null : a.push_sent_at, status: again ? null : a.status
        });
        labelAuto = false;
        if (a.image === 'own') {
            const { data } = await supa.rpc('fc_ann_image', { p_token: window.fcToken(), p_id: a.id });
            f.image = data || 'preset:turnier';
            if (again) f.imageChanged = true;
        }
        await loadRefs(f.target_kind);
        render();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        const t = $('anc-title'); if (t) t.focus({ preventScroll: true });
    }

    const ask = (t, m) => window.showConfirm ? showConfirm(t, m) : Promise.resolve(confirm(m));

    // ── events ──
    root.addEventListener('input', e => {
        const k = e.target.dataset.k;
        if (!k || e.target.type === 'checkbox' || e.target.tagName === 'SELECT') return;
        f[k] = e.target.value;
        if (k === 'button_label') labelAuto = !e.target.value;
        if (k === 'starts_on' && f.ends_on < f.starts_on) { f.ends_on = f.starts_on; render(true); return; }
        drawPreview();
    });
    root.addEventListener('change', async e => {
        const el = e.target, k = el.dataset.k;
        if (el.id === 'anc-file' && el.files && el.files[0]) {
            try { f.image = await readImage(el.files[0]); f.imageChanged = true; render(); }
            catch (x) { err(x.message); }
            return;
        }
        if (!k) return;
        if (el.type === 'checkbox') f[k] = el.checked;
        else f[k] = el.value;
        if (k === 'target_kind') {
            f.target_ref = '';
            const sug = (KINDS.find(x => x[0] === f.target_kind) || [])[2] || '';
            if (labelAuto) f.button_label = sug;
            render(true);
            await loadRefs(f.target_kind);
        }
        if (k === 'target_ref') applyRef();
        render(true);
    });
    root.addEventListener('click', async e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.img) { f.image = b.dataset.img; f.imageChanged = true; render(); return; }
        if (b.dataset.v) { view = b.dataset.v; drawPreview(); root.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === view)); return; }
        const act = b.dataset.act, id = b.dataset.id;
        if (act === 'publish') save('published');
        else if (act === 'draft') save('draft');
        else if (act === 'new') { f = blank(); labelAuto = true; render(); }
        else if (act === 'edit') edit(id, false);
        else if (act === 'again') edit(id, true);
        else if (act === 'end') {
            if (!await ask('Ankündigung beenden', 'Sie verschwindet sofort von der Startseite.')) return;
            await supa.rpc('fc_ann_end', { p_token: window.fcToken(), p_id: Number(id) });
            loadList();
        } else if (act === 'del') {
            if (!await ask('Ankündigung löschen', 'Endgültig löschen? Das lässt sich nicht rückgängig machen.')) return;
            await supa.rpc('fc_ann_delete', { p_token: window.fcToken(), p_id: Number(id) });
            if (String(f.id) === String(id)) f = blank();
            loadList();
        }
    });

    render();
    Promise.all([loadDevices().catch(() => {}), loadList()]).then(() => render(true));
})();
