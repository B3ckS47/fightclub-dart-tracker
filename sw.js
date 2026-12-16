const CACHE_NAME = 'flightclub-v70';
const BASE = '/fightclub-dart-tracker';
const ASSETS = [
    BASE + '/index.html',
    BASE + '/game.html',
    BASE + '/dashboard.html',
    BASE + '/admin.html',
    BASE + '/style.css',
    BASE + '/ui-utils.js',
    BASE + '/game-logic.js',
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
    BASE + '/shell.js',
    BASE + '/home-desktop.js',
    BASE + '/game-desktop.js',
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
    BASE + '/tournaments-desktop.js',
    BASE + '/tournament-view-desktop.js',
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
    BASE + '/img/party/vault.jpg',
    BASE + '/img/party/golf.jpg',
    BASE + '/img/party/ships.jpg',
    BASE + '/img/party/meteor.jpg',
    BASE + '/img/party/meteor-rock.png',
    BASE + '/img/party/meteor-ufo.png',
    BASE + '/img/party/meteor-mothership.png',
    BASE + '/img/party/meteor-earth.png',
    BASE + '/img/party/meteor-boom.webp',
    BASE + '/img/party/meteor-boom.jpg',
    BASE + '/img/party/vault-open.jpg',
    BASE + '/img/party/vault-busted.jpg',
    BASE + '/img/party/golf-sky.jpg',
    BASE + '/img/party/golf-wall.jpg',
    BASE + '/img/party/golf-bumper.png',
    BASE + '/img/party/deko-bush.png',
    BASE + '/img/party/deko-bush-pink.png',
    BASE + '/img/party/deko-bush-yellow.png',
    BASE + '/img/party/deko-tree.png',
    BASE + '/img/party/deko-rock.png',
    BASE + '/training-plan.html',
    BASE + '/training-plan.js',
    BASE + '/training-plan.css',
    BASE + '/stats-desktop.js',
    BASE + '/training-stats.html',
    BASE + '/training.html',
    BASE + '/img/crest.png',
    BASE + '/img/start.jpg',
    BASE + '/img/login.jpg',
    BASE + '/img/board-idle.jpg',
    BASE + '/anzeige.html',
    BASE + '/Logo.png',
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
    BASE + '/spieltag-detail.html',
    BASE + '/icon-192.png',
    BASE + '/icon-512.png',
    BASE + '/apple-touch-icon.png'
];

// Install — cache all static assets
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
    );
    self.skipWaiting();
});

// Activate — clean up old caches
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(keys =>
            Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
        )
    );
    self.clients.claim();
});

// Fetch — network first, fall back to cache
self.addEventListener('fetch', event => {
    // Skip non-GET and Supabase API requests (always need live data)
    if (event.request.method !== 'GET') return;
    if (event.request.url.includes('supabase.co')) return;

    event.respondWith(
        fetch(event.request)
            .then(response => {
                // Update cache with fresh response
                const clone = response.clone();
                caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
                return response;
            })
            .catch(() => caches.match(event.request, { ignoreSearch: true }))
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
            badge:            '/fightclub-dart-tracker/icon-192.png',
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