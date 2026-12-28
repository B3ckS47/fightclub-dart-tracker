// ── BANNER ON THE START PAGE: ANNOUNCEMENT, BIRTHDAY OR PUSH INVITATION ──
// One banner at most, right below the greeting. A running announcement
// (ankuendigungen.html, sql/ankuendigungen.sql: fc_ann_current) comes first;
// its × closes it for good (fc_ann_dismiss). Then a birthday of the day
// (birthday-kit.js): the others see the picture and a congratulation, the
// birthday child its own greeting; confetti rains over it on the first visit
// of the day; its × hides it on this device for the day.
// Without either, the push invitation:
// A slim banner right below the greeting asks to switch on push messages, but only
// on a device that can get them and where they are still off (FcPush in
// push-kit.js). On an iPhone in Safari, where push needs the app on the home
// screen, the card explains how to install it instead.
// The picture (img/push/banner.jpg) sits on the right, the text on the left.
// The × ("Später") hides the banner on this device for three weeks; it never shows
// again once push is on here, and never when notifications were blocked.
(function () {
    'use strict';

    const LATER = 'fc47_push_later';
    const WEEKS3 = 21 * 864e5;
    const $ = id => document.getElementById(id);
    const user = (() => { try { return JSON.parse((window.fcGetUser && window.fcGetUser()) || sessionStorage.getItem('fc47_user') || 'null'); } catch (e) { return null; } })();
    // ?pushcard=ok|ios shows the card regardless (to look at it)
    const force = new URLSearchParams(location.search).get('pushcard');

    const BELL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9M10 19a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
    const SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true" class="pi-share"><path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

    // ── announcement ──
    const PRESET = { turnier: 'img/ann/turnier.jpg', training: 'img/ann/training.jpg', push: 'img/push/banner.jpg' };
    const imgUrl = img => !img ? PRESET.turnier : img.startsWith('preset:') ? (PRESET[img.slice(7)] || PRESET.turnier) : img;
    const escH = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    async function announcement() {
        if (typeof supa === 'undefined' || !window.fcToken) return null;
        const { data, error } = await supa.rpc('fc_ann_current', { p_token: window.fcToken() });
        return !error && data && data.id ? data : null;
    }
    function annCard(a) {
        const el = document.createElement('section');
        el.className = 'pi-card pi-card--ann';
        el.style.backgroundImage = `url("${imgUrl(a.image).replace(/"/g, '%22')}")`;
        el.setAttribute('aria-labelledby', 'pi-title');
        el.innerHTML = `<div class="pi-text"><h2 id="pi-title">${escH(a.title)}</h2>${a.body ? `<p>${escH(a.body)}</p>` : ''}</div>
            ${a.url && a.button ? `<a class="pi-on" href="${escH(a.url)}">${escH(a.button)}</a>` : ''}
            <button type="button" class="pi-x" aria-label="Ausblenden">${X}</button>`;
        el.querySelector('.pi-x').addEventListener('click', () => {
            el.remove();
            supa.rpc('fc_ann_dismiss', { p_token: window.fcToken(), p_id: a.id }).then(() => {}, () => {});
        });
        return el;
    }

    // ── birthday ──
    const BD_HIDE = 'fc47_bd_hide';
    const dayKey = () => { const n = new Date(); return `${n.getFullYear()}-${n.getMonth() + 1}-${n.getDate()}`; };
    async function birthdays() {
        if (!window.FcBirthday || !user || user.role === 'ipad') return [];
        try { if (localStorage.getItem(BD_HIDE) === dayKey()) return []; } catch (e) { /* none */ }
        return FcBirthday.today(await FcBirthday.list());
    }
    function bdCard(list) {
        const mine = user.player_id != null && list.some(b => b.pid === String(user.player_id));
        const shown = mine ? list.filter(b => b.pid === String(user.player_id)) : list.slice(0, 3);
        const av = b => `<span class="pi-av">${b.avatar ? `<img src="${escH(b.avatar)}" alt="">` : escH(String(b.name).slice(0, 2).toUpperCase())}</span>`;
        const one = !mine && list.length === 1 ? list[0] : null;
        const href = one ? `player-profile.html?id=${encodeURIComponent(one.pid)}` : '';
        const el = document.createElement('section');
        el.className = 'pi-card pi-card--bd' + (href ? ' is-link' : '');
        el.setAttribute('aria-labelledby', 'pi-title');
        el.innerHTML = `<span class="pi-avs" aria-hidden="true">${shown.map(av).join('')}</span>
            <div class="pi-text">${mine
                ? `<h2 id="pi-title">Alles Gute zum Geburtstag, ${escH(shown[0].name)}!</h2><p>Der FlightClub 47 wünscht dir einen tollen Tag.</p>`
                : `<h2 id="pi-title">${escH(FcBirthday.names(list))} ${list.length === 1 ? 'hat' : 'haben'} heute Geburtstag 🎂</h2><p>Der FlightClub gratuliert!</p>`}</div>
            ${href ? `<a class="pi-on" href="${href}">Zum Profil</a>` : ''}
            <button type="button" class="pi-x" aria-label="Ausblenden">${X}</button>`;
        el.addEventListener('click', e => {
            if (e.target.closest('.pi-x')) {
                try { localStorage.setItem(BD_HIDE, dayKey()); } catch (x) { /* full */ }
                el.remove();
                return;
            }
            // on the phone the button is hidden: the whole banner leads to the profile
            if (href && !e.target.closest('a')) location.href = href;
        });
        return el;
    }

    // confetti raining over the banner, once a day on this device (not with reduced motion)
    const BD_CONF = 'fc47_bd_conf';
    function confetti(card) {
        try {
            if (matchMedia('(prefers-reduced-motion: reduce)').matches || !card.animate) return;
            if (localStorage.getItem(BD_CONF) === dayKey()) return;
            localStorage.setItem(BD_CONF, dayKey());
        } catch (e) { return; }
        const C = ['#FFC531', '#FFC531', '#3E5CF0', '#8FA5FF', '#FFFFFF', '#FF7A84'];
        const R = (a, b) => a + Math.random() * (b - a);
        const box = document.createElement('div');
        box.className = 'bd-conf';
        box.setAttribute('aria-hidden', 'true');
        card.appendChild(box);
        const W = card.clientWidth, H = card.clientHeight;
        const n = Math.round(Math.min(90, Math.max(36, W / 12)));
        for (let k = 0; k < n; k++) {
            const i = document.createElement('i');
            const w = R(5, 9), round = Math.random() < 0.25;
            i.style.cssText = `left:${R(0, W).toFixed(0)}px;width:${w.toFixed(1)}px;height:${(round ? w : w * R(1.3, 1.9)).toFixed(1)}px;background:${C[Math.random() * C.length | 0]};border-radius:${round ? '50%' : '2px'}`;
            box.appendChild(i);
            const dx = R(-40, 40), rot = R(-540, 540);
            i.animate([
                { transform: 'translate(0, 0) rotate(0)', opacity: 1 },
                { transform: `translate(${dx * 0.6}px, ${H * 0.55}px) rotate(${rot * 0.5}deg)`, opacity: 1, offset: 0.55 },
                { transform: `translate(${dx}px, ${H + 24}px) rotate(${rot}deg)`, opacity: 0.3 }
            ], { duration: R(1500, 2600), delay: R(0, 900), easing: 'cubic-bezier(.3, .1, .6, 1)', fill: 'both' });
        }
        setTimeout(() => box.remove(), 3800);
    }

    // ── push invitation ──
    function card(kind) {
        const el = document.createElement('section');
        el.className = 'pi-card';
        el.setAttribute('aria-labelledby', 'pi-title');
        el.innerHTML = kind === 'ios'
            ? `<div class="pi-text"><h2 id="pi-title">FlightClub als App installieren</h2>
                   <p>Für Push: ${SHARE}<b>Teilen</b> und <b>Zum Home-Bildschirm</b></p></div>
               <button type="button" class="pi-x" data-pi="later" aria-label="Später">${X}</button>`
            : `<div class="pi-text"><h2 id="pi-title">Push-Nachrichten<span class="pi-long"> einschalten</span></h2>
                   <p>Keinen Termin verpassen.</p></div>
               <button type="button" class="pi-on" data-pi="on">Einschalten</button>
               <button type="button" class="pi-x" data-pi="later" aria-label="Später">${X}</button>`;
        el.addEventListener('click', async e => {
            const b = e.target.closest('[data-pi]');
            if (!b) return;
            if (b.dataset.pi === 'later') {
                try { localStorage.setItem(LATER, String(Date.now() + WEEKS3)); } catch (x) { /* full */ }
                el.remove();
                return;
            }
            b.disabled = true;
            b.textContent = 'Einen Moment …';
            try {
                await window.FcPush.enable(user.id);
                el.classList.add('pi-card--done');
                el.innerHTML = `<div class="pi-text"><h2 id="pi-title">Push ist eingeschaltet</h2><p>Ausschalten kannst du sie in den Einstellungen.</p></div>
                    <button type="button" class="pi-x" aria-label="Schließen">${X}</button>`;
                el.querySelector('.pi-x').addEventListener('click', () => el.remove());
                setTimeout(() => el.remove(), 6000);
            } catch (x) {
                b.disabled = false;
                b.textContent = 'Einschalten';
                if (window.showToast) showToast(String(x && x.message || x), 'error');
            }
        });
        return el;
    }

    async function run() {
        const head = document.querySelector('.dh-head');
        if (!head || !user || user.role === 'ipad' || !window.FcPush || $('pi-title')) return;
        if (!force) {
            const a = await announcement().catch(() => null);
            if (a) { if (!$('pi-title')) head.after(annCard(a)); return; }
            const bd = await birthdays().catch(() => []);
            if (bd.length) {
                if (!$('pi-title')) { const c = bdCard(bd); head.after(c); requestAnimationFrame(() => confetti(c)); }
                return;
            }
        }
        let kind = force === 'ios' ? 'ios' : force ? 'ok' : null;
        if (!kind) {
            let later = 0;
            try { later = +localStorage.getItem(LATER) || 0; } catch (x) { /* none */ }
            if (later > Date.now()) return;
            const sup = FcPush.support();
            if (sup === 'ios-install') kind = 'ios';
            else if (sup === 'ok') {
                const st = await FcPush.state().catch(() => ({ on: true }));
                if (st.on || st.reason) return;
                kind = 'ok';
            } else return;
        }
        head.after(card(kind));
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();
})();
