// ── PUSH ON THIS DEVICE ──
// Shared by the settings (settings.html) and the invitation card on the start
// page (push-invite.js). The key comes from the database (sql/push.sql; the
// Edge Function fc-push creates it). "On" always means THIS device: its
// browser subscription exists, uses the current key and is stored in
// push_subscriptions.
//   FcPush.support()  'ok' | 'ios-install' | 'unsupported' | 'denied'
//   FcPush.state()    { on, reason }   reason: 'setup' | 'no-sw' | null
//   FcPush.enable()   asks for permission and subscribes (throws on failure)
//   FcPush.disable()  unsubscribes this device
//   FcPush.test()     test message to all own devices, returns their number
(function () {
    'use strict';

    const client = () => (typeof supa !== 'undefined' ? supa : null);
    const ua = navigator.userAgent || '';
    const isIos = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const installed = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

    function bytes(b64) {
        const pad = '='.repeat((4 - b64.length % 4) % 4);
        const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
        return new Uint8Array([...raw].map(c => c.charCodeAt(0)));
    }
    function sameKey(buf, b64) {
        if (!buf || !b64) return false;
        const a = new Uint8Array(buf), b = bytes(b64);
        return a.length === b.length && a.every((v, i) => v === b[i]);
    }

    function support() {
        if (isIos && !installed()) return 'ios-install';          // Safari: push only for the app on the home screen
        if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
        if (Notification.permission === 'denied') return 'denied';
        return 'ok';
    }

    let keyCache = null;
    async function key() {
        if (keyCache) return keyCache;
        const { data } = await client().rpc('fc_push_public_key');
        keyCache = typeof data === 'string' && data ? data : null;
        return keyCache;
    }

    async function registration() {
        const reg = await navigator.serviceWorker.getRegistration('/fightclub-dart-tracker/');
        return reg || Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 4000))]);
    }

    async function state() {
        const k = await key();
        if (!k) return { on: false, reason: 'setup' };
        const reg = await registration();
        if (!reg) return { on: false, reason: 'no-sw' };
        const sub = await reg.pushManager.getSubscription();
        if (!sub || !sameKey(sub.options && sub.options.applicationServerKey, k)) return { on: false, reason: null };
        const { data } = await client().from('push_subscriptions').select('id').eq('endpoint', sub.endpoint).maybeSingle();
        return { on: !!data, reason: null };
    }

    async function enable(userId) {
        const k = await key();
        if (!k) throw new Error('Push wird gerade eingerichtet. Bitte in einer Minute noch einmal.');
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') throw new Error('Ohne Erlaubnis für Benachrichtigungen geht es nicht.');
        const reg = await registration();
        if (!reg) throw new Error('Die App ist noch nicht fertig geladen. Bitte die Seite neu laden.');
        let sub = await reg.pushManager.getSubscription();
        // a subscription with an older key has to go first
        if (sub && !sameKey(sub.options && sub.options.applicationServerKey, k)) { await sub.unsubscribe(); sub = null; }
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(k) });
        const json = sub.toJSON();
        const { error } = await fcDb.from('push_subscriptions').upsert([{
            user_id: userId, endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth
        }], { onConflict: 'endpoint' });
        if (error) throw new Error(error.message);
    }

    async function disable() {
        const reg = await registration();
        const sub = reg && await reg.pushManager.getSubscription();
        if (!sub) return;
        await fcDb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        await sub.unsubscribe();
    }

    async function test() {
        const { data, error } = await client().rpc('fc_push_test', { p_token: window.fcToken() });
        if (error) throw new Error(error.message);
        return data || 0;
    }

    window.FcPush = { support, state, enable, disable, test, isIos };
})();
