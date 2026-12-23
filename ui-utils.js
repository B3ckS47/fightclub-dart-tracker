// ── FLIGHTCLUB UI UTILITIES ──
// Global toast + confirm modal used across all pages.

// ── TOAST ──
(function() {
    let _queue   = [];
    let _running = false;

    window.showToast = window.showToast || function(message, type) {
        _queue.push({ message, type: type || 'info' });
        if (!_running) _process();
    };

    function _process() {
        if (_queue.length === 0) { _running = false; return; }
        _running = true;
        const { message, type } = _queue.shift();
        const el = document.createElement('div');
        el.className = 'fc-toast fc-toast--' + type;
        el.textContent = message;
        document.body.appendChild(el);
        requestAnimationFrame(() => el.classList.add('fc-toast--visible'));
        setTimeout(() => {
            el.classList.remove('fc-toast--visible');
            setTimeout(() => { el.remove(); _process(); }, 350);
        }, 3000);
    }
})();

// ── UNDO TOAST ──
// A toast with a clickable "Rückgängig" button — for destructive actions that
// are cheap to reverse right after (the regular toast ignores pointer events).
// onUndo runs at most once; the toast disappears after `ms` either way.
(function() {
    window.showUndoToast = function(message, onUndo, ms) {
        const el = document.createElement('div');
        el.className = 'fc-toast fc-toast--info fc-toast--action';
        const text = document.createElement('span');
        text.textContent = message;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fc-toast-action';
        btn.textContent = 'Rückgängig';
        el.append(text, btn);
        document.body.appendChild(el);
        requestAnimationFrame(() => el.classList.add('fc-toast--visible'));

        let done = false;
        const dismiss = () => {
            el.classList.remove('fc-toast--visible');
            setTimeout(() => el.remove(), 350);
        };
        btn.addEventListener('click', () => {
            if (done) return;
            done = true;
            dismiss();
            onUndo();
        });
        setTimeout(() => { if (!done) { done = true; dismiss(); } }, ms || 7000);
    };
})();

// ── CONFIRM / ALERT MODAL ──
(function() {
    let _resolve = null;

    function _ensureModal() {
        if (document.getElementById('fc-confirm-overlay')) return;
        const overlay = document.createElement('div');
        overlay.id        = 'fc-confirm-overlay';
        overlay.className = 'fc-confirm-overlay';
        overlay.style.display = 'none';
        overlay.innerHTML = `
            <div class="fc-confirm-modal">
                <div class="fc-confirm-icon" id="fc-confirm-icon">⚠️</div>
                <div class="fc-confirm-title" id="fc-confirm-title"></div>
                <p class="fc-confirm-msg" id="fc-confirm-msg"></p>
                <div class="fc-confirm-btns">
                    <button class="btn" id="fc-confirm-cancel">Abbrechen</button>
                    <button class="btn btn-primary" id="fc-confirm-ok">Bestätigen</button>
                </div>
            </div>`;
        document.body.appendChild(overlay);
        document.getElementById('fc-confirm-ok').addEventListener('click', () => _close(true));
        document.getElementById('fc-confirm-cancel').addEventListener('click', () => _close(false));
    }

    function _close(result) {
        document.getElementById('fc-confirm-overlay').style.display = 'none';
        document.getElementById('fc-confirm-cancel').style.display = '';
        document.getElementById('fc-confirm-ok').textContent = 'Bestätigen';
        document.getElementById('fc-confirm-ok').classList.remove('is-danger');
        if (_resolve) { _resolve(result); _resolve = null; }
    }

    // phones and tablets: a delete asks with a red "Löschen" instead of "Bestätigen"
    function _danger(title) {
        const ok = document.getElementById('fc-confirm-ok');
        ok.classList.remove('is-danger');
        if (!window.matchMedia('(max-width: 1023px)').matches) return;
        const m = /(löschen|entfernen)/i.exec(title || '');
        if (m) { ok.classList.add('is-danger'); ok.textContent = m[1].toLowerCase() === 'entfernen' ? 'Entfernen' : 'Löschen'; }
    }

    window.showConfirm = function(title, message, icon) {
        _ensureModal();
        _danger(title);
        document.getElementById('fc-confirm-icon').textContent  = icon || '⚠️';
        document.getElementById('fc-confirm-title').textContent = title;
        document.getElementById('fc-confirm-msg').textContent   = message;
        document.getElementById('fc-confirm-overlay').style.display = 'flex';
        return new Promise(resolve => { _resolve = resolve; });
    };

    window.showAlert = function(title, message, icon) {
        _ensureModal();
        document.getElementById('fc-confirm-icon').textContent  = icon || 'ℹ️';
        document.getElementById('fc-confirm-title').textContent = title;
        document.getElementById('fc-confirm-msg').textContent   = message;
        document.getElementById('fc-confirm-cancel').style.display = 'none';
        document.getElementById('fc-confirm-ok').textContent    = 'OK';
        document.getElementById('fc-confirm-overlay').style.display = 'flex';
        return new Promise(resolve => { _resolve = () => resolve(); });
    };
})();

// ── SHARED HELPERS ──
// Previously copy-pasted per page (fines.html, fines-detail.html, punkte.html,
// schedule.js) and drifting apart — one version here keeps them identical.
(function () {
    window.escHtml = function (str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    };

    // Always absolute value, no sign: callers decide whether to prefix +/–.
    window.formatEur = function (amount) {
        return Math.abs(amount).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
    };

    // Supabase/PostgREST caps a single select() at 1000 rows by default and
    // silently truncates beyond that. Pass a function that returns a FRESH
    // query builder each call (builders are single-use) with its own stable
    // .order() — without one, Postgres doesn't guarantee row order across
    // separate range() calls and pages could skip or repeat rows.
    // Throws on error: for sums/balances a silently partial result is worse
    // than a visible failure.
    window.fetchAllRows = async function (makeQuery) {
        const pageSize = 1000;
        let all = [], from = 0;
        while (true) {
            const { data, error } = await makeQuery().range(from, from + pageSize - 1);
            if (error) throw error;
            all = all.concat(data || []);
            if (!data || data.length < pageSize) break;
            from += pageSize;
        }
        return all;
    };

    // Bottom sheet (.entry-sheet) open/close with the slide-in animation.
    window.openSheet = function (sheetId, overlayId) {
        document.getElementById(overlayId).style.display = 'block';
        const sheet = document.getElementById(sheetId);
        // phones and tablets close the sheet with an × (mobile.css hides it on the PC)
        if (!sheet.querySelector('.es-x')) {
            const x = document.createElement('button');
            x.type = 'button'; x.className = 'es-x'; x.setAttribute('aria-label', 'Schließen'); x.textContent = '×';
            x.addEventListener('click', () => document.getElementById(overlayId).click());
            sheet.insertBefore(x, sheet.firstChild);
        }
        document.documentElement.classList.add('es-open');
        sheet.style.display = 'block';
        requestAnimationFrame(() => sheet.classList.add('entry-sheet--open'));
    };

    window.closeSheet = function (sheetId, overlayId) {
        const sheet = document.getElementById(sheetId);
        sheet.classList.remove('entry-sheet--open');
        if (!document.querySelector('.entry-sheet--open')) document.documentElement.classList.remove('es-open');
        setTimeout(() => {
            sheet.style.display = 'none';
            document.getElementById(overlayId).style.display = 'none';
        }, 300);
    };
})();

// ── THEME MANAGER ──
(function () {
    const THEME_KEY = 'fc47_theme';

    function applyTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme || 'dark');
        // Update meta theme-color for PWA chrome
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.content = theme === 'light' ? '#e4e7ef' : '#0d0d0f';
    }

    // Apply immediately on script load (before paint)
    const saved = localStorage.getItem(THEME_KEY) || 'dark';
    applyTheme(saved);

    window.getTheme    = () => localStorage.getItem(THEME_KEY) || 'dark';
    window.setTheme    = (theme) => {
        localStorage.setItem(THEME_KEY, theme);
        applyTheme(theme);
    };
})();

// ── GAME SOUND EFFECTS (180 / High Finish) — on unless switched off in the settings ──
(function () {
    const KEY = 'fc47_sound_fx';
    window.getSoundFx = () => {
        try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; }
    };
    window.setSoundFx = (on) => {
        try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* storage blocked — keeps default */ }
    };
})();

// ── SESSION STORAGE HELPER ──
// Transparently uses localStorage or sessionStorage based on user preference
(function () {
    const STAY_KEY = 'fc47_stay_logged_in';

    function getStore() {
        return localStorage.getItem(STAY_KEY) === '1' ? localStorage : sessionStorage;
    }

    // Drop-in replacements used everywhere instead of sessionStorage directly
    window.fcGetUser = function () {
        // Check both storages — migration: if only in sessionStorage, keep it there
        return localStorage.getItem('fc47_user') || sessionStorage.getItem('fc47_user');
    };

    // The session store always holds the login, because many pages read it
    // there directly. "Angemeldet bleiben" keeps a second copy in
    // localStorage, so the login survives closing the app.
    window.fcSetUser = function (value) {
        sessionStorage.setItem('fc47_user', value);
        if (localStorage.getItem(STAY_KEY) === '1') localStorage.setItem('fc47_user', value);
        else localStorage.removeItem('fc47_user');
    };

    // App opened again with "Angemeldet bleiben": copy the kept login back
    // into the session store before any page checks it
    try {
        const kept = localStorage.getItem('fc47_user');
        if (kept && !sessionStorage.getItem('fc47_user')) sessionStorage.setItem('fc47_user', kept);
    } catch (e) { /* storage blocked */ }

    window.fcRemoveUser = function () {
        // end the session on the server too (best effort)
        try {
            const t = JSON.parse(window.fcGetUser() || '{}').token;
            const db = (typeof supa !== 'undefined') ? supa : window.supa;
            if (t && db) db.rpc('app_logout', { p_token: t }).then(() => {}, () => {});
        } catch (e) { /* ignore */ }
        localStorage.removeItem('fc47_user');
        sessionStorage.removeItem('fc47_user');
    };

    // Writes to the fines tables go through database functions that check
    // the session key and the role (sql/strafenkasse.sql); reading stays
    // direct. Each returns { data, error } like supabase.
    window.fcFines = {
        // rows: [{ player_id, amount, type, reason, note, created_by }] → data: list of new ids
        insert: rows => supa.rpc('fines_insert', { p_token: window.fcToken(), p_rows: rows }),
        // ids: list of entry ids → data: number deleted
        remove: ids => supa.rpc('fines_delete', { p_token: window.fcToken(), p_ids: ids.map(String) }),
        // id empty: new reason → data: the reason
        saveReason: (id, name, amount) => supa.rpc('fines_reason_save', { p_token: window.fcToken(), p_id: id ? String(id) : null, p_name: name || null, p_amount: amount }),
        deleteReason: id => supa.rpc('fines_reason_delete', { p_token: window.fcToken(), p_id: String(id) })
    };

    // Appointments and votes are written only through database functions
    // that check the session key and the role (sql/termine.sql); reading
    // stays direct. Each returns { data, error } like supabase.
    window.fcAppts = {
        // own answer, 'yes' | 'no' → data: the saved vote
        vote: (apptId, vote) => supa.rpc('appt_vote', { p_token: window.fcToken(), p_appointment_id: String(apptId), p_vote: vote }),
        // players without membership as guests → data: list of new votes
        addGuests: (apptId, playerIds) => supa.rpc('appt_guests_add', { p_token: window.fcToken(), p_appointment_id: String(apptId), p_player_ids: playerIds.map(String) }),
        removeGuest: (apptId, guestId) => supa.rpc('appt_guest_remove', { p_token: window.fcToken(), p_appointment_id: String(apptId), p_guest_id: String(guestId) }),
        // admins: rows [{ title, type, date, start_time, end_time, place, guest_visible }] → data: new appointments
        create: rows => supa.rpc('appt_create', { p_token: window.fcToken(), p_rows: rows }),
        // admins: only the fields that change → data: the appointment
        update: (id, fields) => supa.rpc('appt_update', { p_token: window.fcToken(), p_id: String(id), p_fields: fields }),
        remove: id => supa.rpc('appt_delete', { p_token: window.fcToken(), p_id: String(id) })
    };

    // Writes to shared tables go through one checked database function
    // (fc_write, sql/turniere.sql and sql/sicherheit-rest.sql). fcDb.from(table) is used like
    // supa.from(table) for writing: insert / upsert / update / delete, filtered
    // with eq / neq / lt / lte / gt / gte / in / is, optionally followed by
    // select / single / maybeSingle.
    // Reading stays with supa.from(...).
    window.fcDb = {
        from(table) {
            const q = { op: null, values: null, filters: [], returning: false, one: null };
            const run = async () => {
                const { data, error } = await supa.rpc('fc_write', {
                    p_token: window.fcToken(), p_table: table, p_op: q.op,
                    p_values: q.values, p_filters: q.filters, p_returning: q.returning
                });
                if (error) return { data: null, error };
                if (q.one === 'single') {
                    return data && data.length === 1
                        ? { data: data[0], error: null }
                        : { data: null, error: { message: 'Es wurde nicht genau ein Eintrag geschrieben.', code: 'PGRST116' } };
                }
                if (q.one === 'maybe') return { data: (data && data[0]) || null, error: null };
                return { data: q.returning ? (data || []) : null, error: null };
            };
            const b = {
                insert(rows) { q.op = 'insert'; q.values = Array.isArray(rows) ? rows : [rows]; return b; },
                // opts.onConflict: 'col' or 'col1,col2'; without it the primary key
                upsert(rows, opts) {
                    q.op = 'upsert'; q.values = Array.isArray(rows) ? rows : [rows];
                    String((opts && opts.onConflict) || '').split(',').map(c => c.trim()).filter(Boolean)
                        .forEach(c => q.filters.push({ c, o: 'conflict' }));
                    return b;
                },
                update(fields) { q.op = 'update'; q.values = fields; return b; },
                delete() { q.op = 'delete'; return b; },
                eq(c, v) { q.filters.push({ c, o: 'eq', v }); return b; },
                neq(c, v) { q.filters.push({ c, o: 'neq', v }); return b; },
                lt(c, v) { q.filters.push({ c, o: 'lt', v }); return b; },
                lte(c, v) { q.filters.push({ c, o: 'lte', v }); return b; },
                gt(c, v) { q.filters.push({ c, o: 'gt', v }); return b; },
                gte(c, v) { q.filters.push({ c, o: 'gte', v }); return b; },
                in(c, v) { q.filters.push({ c, o: 'in', v }); return b; },
                is(c, v) { q.filters.push({ c, o: 'is', v }); return b; },
                // the whole rows come back; callers only read the columns they asked for
                select() { q.returning = true; return b; },
                single() { q.returning = true; q.one = 'single'; return b; },
                maybeSingle() { q.returning = true; q.one = 'maybe'; return b; },
                then(ok, fail) { return run().then(ok, fail); }
            };
            return b;
        }
    };

    // session key for protected actions (admin, password)
    window.fcToken = function () {
        try { return JSON.parse(window.fcGetUser() || '{}').token || null; } catch (e) { return null; }
    };

    // logins from before the security update have no session key: log in once more
    try {
        const raw = window.fcGetUser();
        const u = raw ? JSON.parse(raw) : null;
        if (u && !u.token) {
            localStorage.removeItem('fc47_user');
            sessionStorage.removeItem('fc47_user');
            if (!/(^|\/)(index\.html)?$/.test(location.pathname)) location.replace('index.html');
        }
    } catch (e) { /* ignore */ }

    window.getStayLoggedIn  = () => localStorage.getItem(STAY_KEY) === '1';
    window.setStayLoggedIn  = function (val) {
        if (val) {
            localStorage.setItem(STAY_KEY, '1');
            // Migrate session → local if currently logged in
            const u = sessionStorage.getItem('fc47_user');
            if (u) localStorage.setItem('fc47_user', u);
        } else {
            localStorage.removeItem(STAY_KEY);
            // Migrate local → session
            const u = localStorage.getItem('fc47_user');
            if (u) { sessionStorage.setItem('fc47_user', u); localStorage.removeItem('fc47_user'); }
        }
    };
})();
