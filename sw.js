const CACHE_NAME = 'flightclub-v108';
const BASE = '/fightclub-dart-tracker';
const ASSETS = [
    BASE + '/index.html',
    BASE + '/game.html',
    BASE + '/dashboard.html',
    BASE + '/admin.html',
    BASE + '/style.css',
    BASE + '/ui-utils.js',
    BASE + '/game-logic.js',
    BASE + '/doubles.js',
    BASE + '/live-view.js',
    BASE + '/live.css',
    BASE + '/login-intro.js',
    BASE + '/game-effects.js',
    BASE + '/tournament-logic.js',
    BASE + '/ui-manager-game.js',
    BASE + '/ui-manager-dashboard.js',
    BASE + '/database.js',
    BASE + '/checkout.js',
    BASE + '/dartbot.js',
    BASE + '/autodarts-input.js',
    BASE + '/board-cast.js',
    BASE + '/desktop.css',
    BASE + '/mobile.css',
    BASE + '/shell.js',
    BASE + '/home-desktop.js',
    BASE + '/game-desktop.js',
    BASE + '/tournament-create-desktop.js',
    BASE + '/training-desktop.js',
    BASE + '/training-kit.js',
    BASE + '/live-board.js',
    BASE + '/training-page-desktop.js',
    BASE + '/session-review.js',
    BASE + '/clock-desktop.js',
    BASE + '/bobs-desktop.js',
    BASE + '/checkout-desktop.js',
    BASE + '/jdc-desktop.js',
    BASE + '/aim-desktop.js',
    BASE + '/training-target.html',
    BASE + '/training-target.js',
    BASE + '/training-target.css',
    BASE + '/push-kit.js',
    BASE + '/push-invite.js',
    BASE + '/img/push/badge.png',
    BASE + '/ankuendigungen.html',
    BASE + '/ankuendigungen.js',
    BASE + '/ankuendigungen.css',
    BASE + '/birthday-kit.js',
    BASE + '/strafengruende.html',
    BASE + '/strafengruende.js',
    BASE + '/strafengruende.css',
    BASE + '/tournaments-desktop.js',
    BASE + '/tournament-view-desktop.js',
    BASE + '/tournament-summary-desktop.js',
    BASE + '/tn-kit.js',
    BASE + '/statistik-desktop.js',
    BASE + '/heatmap.js',
    BASE + '/game-detail.html',
    BASE + '/game-detail.js',
    BASE + '/punkte-desktop.js',
    BASE + '/league-kit.js',
    BASE + '/admin-desktop.js',
    BASE + '/settings-desktop.js',
    BASE + '/schedule-desktop.js',
    BASE + '/fines-desktop.js',
    BASE + '/fines-detail-desktop.js',
    BASE + '/spieltag-desktop.js',
    BASE + '/spieltag-detail-desktop.js',
    BASE + '/calc-desktop.js',
    BASE + '/party.html',
    BASE + '/party-vault.html',
    BASE + '/party.css',
    BASE + '/party-kit.js',
    BASE + '/party-vault.js',
    BASE + '/party-golf.html',
    BASE + '/party-golf.js',
    BASE + '/party-golf-course.js',
    BASE + '/party-ships.html',
    BASE + '/party-ships.js',
    BASE + '/party-ships-shape.js',
    BASE + '/party-meteor.html',
    BASE + '/party-meteor.js',
    BASE + '/party-meteor-shape.js',
    BASE + '/party-display.js',
    BASE + '/party-display.css',
    BASE + '/training-plan.html',
    BASE + '/training-plan.js',
    BASE + '/training-plan.css',
    BASE + '/stats-desktop.js',
    BASE + '/training-stats.html',
    BASE + '/training.html',
    BASE + '/anzeige.html',
    BASE + '/manifest.json',
    BASE + '/config.js',
    BASE + '/fines.html',
    BASE + '/settings.html',
    BASE + '/schedule.html',
    BASE + '/schedule.js',
    BASE + '/spectator.html',
    BASE + '/tournaments.html',
    BASE + '/tournament-create.html',
    BASE + '/tournament-view.html',
    BASE + '/tournament-summary.html',
    BASE + '/training-calc.html',
    BASE + '/spieltag.html',
    BASE + '/spieltag-detail.html'
];

// Pictures live in their own cache that survives releases, so a new version
// does not download them again. Bump IMG_CACHE when a picture is replaced
// under the same file name. Only the pictures every page needs are fetched at
// install; the rest (party art, profile pictures) is cached on first use.
const IMG_CACHE = 'flightclub-img-1';
const IMAGES = [
    BASE + '/img/crest.png',
    BASE + '/img/bot.jpg',
    BASE + '/img/start.jpg',
    BASE + '/img/login.jpg',
    BASE + '/img/login/start.jpg',
    BASE + '/img/login/ende.jpg',
    BASE + '/img/home-hero.jpg',
    BASE + '/img/board-idle.jpg',
    BASE + '/Logo.png',
    BASE + '/icon-192.png',
    BASE + '/icon-512.png',
    BASE + '/apple-touch-icon.png'
];

// Install — cache all pages, scripts and styles of this version; the core
// pictures only when they are not in the picture cache yet
self.addEventListener('install', event => {
    event.waitUntil(Promise.all([
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))),
        caches.open(IMG_CACHE).then(cache => Promise.all(IMAGES.map(u =>
            cache.match(u).then(hit => hit || cache.add(u).catch(() => {})))))
    ]));
    self.skipWaiting();
});

// Activate — clean up old caches
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(keys.filter(k => k !== CACHE_NAME && k !== IMG_CACHE).map(k => caches.delete(k)))
        )
    );
    self.clients.claim();
});

// Fetch — everything from the cache first, so switching pages needs no
// network at all (only the Supabase data does). Every release changes
// CACHE_NAME: the new worker loads all pages, scripts and styles at install
// and drops the old cache, so the new version shows up from the next page on.
//  - pages (HTML): cache first (query ignored), network when missing/offline
//  - pictures: cache first in IMG_CACHE, kept across releases
//  - scripts, styles, fonts, supabase-js: cache first, network when missing
self.addEventListener('fetch', event => {
    // Skip non-GET and Supabase API requests (always need live data)
    if (event.request.method !== 'GET') return;
    const url = event.request.url;
    if (url.includes('supabase.co')) return;
    if (!url.startsWith('http')) return;
    // films (party clips) stream straight from the network: range requests
    // and the cache don't mix
    if (/\.mp4(\?|$)/.test(url)) return;

    const isPage = event.request.mode === 'navigate' || (event.request.headers.get('accept') || '').includes('text/html');
    const isImage = event.request.destination === 'image' || /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(url);
    const store = isImage ? IMG_CACHE : CACHE_NAME;

    event.respondWith(
        caches.open(store).then(cache =>
            cache.match(event.request, { ignoreSearch: isPage }).then(cached => {
                if (cached) return cached;
                return fetch(event.request).then(response => {
                    if (response.ok || response.type === 'opaque') cache.put(event.request, response.clone()).catch(() => {});
                    return response;
                }).catch(() => caches.match(event.request, { ignoreSearch: true }));
            })
        )
    );
});
// ── PUSH NOTIFICATION HANDLER ──
self.addEventListener('push', event => {
    let data = {
        title: 'FlightClub 47',
        body:  'Erinnerung an einen bevorstehenden Termin.',
        url:   '/fightclub-dart-tracker/schedule.html'
    };
    if (event.data) {
        try { data = { ...data, ...event.data.json() }; } catch(e) {}
    }
    event.waitUntil(
        self.registration.showNotification(data.title, {
            body:             data.body,
            icon:             '/fightclub-dart-tracker/icon-192.png',
            // Android shows the badge in the status bar: white on transparent only
            badge:            '/fightclub-dart-tracker/img/push/badge.png',
            data:             { url: data.url },
            vibrate:          [200, 100, 200],
            requireInteraction: false
        })
    );
});

// ── NOTIFICATION CLICK → open schedule ──
self.addEventListener('notificationclick', event => {
    event.notification.close();
    const target = event.notification.data?.url || '/fightclub-dart-tracker/schedule.html';
    event.waitUntil(
        clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
            for (const client of list) {
                if (client.url.includes('fightclub-dart-tracker') && 'focus' in client) {
                    client.navigate(target);
                    return client.focus();
                }
            }
            return clients.openWindow(target);
        })
    );
});