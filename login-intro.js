// ── LOGIN FILM (phones and tablets) ──
// A dart flies into the board once, then the crest and the login fields fade in
// and the last picture stays. Only for people who are not signed in; index.html
// calls start() then. Styles: mobile.css (#splash-screen.is-intro).
const FcIntro = (() => {
    const HIT = 2.75;      // seconds into the film: the dart is in the board
    const LATEST = 4200;   // the fields appear by then, whatever the film does
    const PATIENCE = 2500; // a film that has not started by then is skipped
    // under the loading bar: two of these per film, one per half
    const SAYINGS = [
        'Lade Fehlwürfe', 'Wechselt Bierfass', 'Zählt die 26er', 'Füllt die Strafenkasse',
        'Sucht die Doppel 16', 'Poliert die Flights', 'Schleift die Spitzen', 'Sammelt Abpraller ein',
        'Rechnet den Checkout nach', 'Kühlt das Zielwasser', 'Wärmt den Wurfarm auf', 'Klärt, wer schreiben muss',
        'Sucht den dritten Dart', 'Sortiert die Ausreden'
    ];

    function start() {
        const splash = document.getElementById('splash-screen');
        const video = document.getElementById('splash-video');
        if (!splash || !video || !window.matchMedia('(max-width: 1023px)').matches) return;
        splash.classList.add('is-intro');

        let ready = false, playing = false;
        const timers = [];
        // the yellow bar: full when the dart hits (eased, 0 to 1)
        const bar = splash.querySelector('#splash-load i');
        const fill = v => { if (bar) bar.style.transform = `scaleX(${v < .5 ? 2 * v * v : 1 - (2 - 2 * v) ** 2 / 2})`; };
        const label = splash.querySelector('#splash-load small');
        const first = Math.floor(Math.random() * SAYINGS.length);
        const second = (first + 1 + Math.floor(Math.random() * (SAYINGS.length - 1))) % SAYINGS.length;
        const say = i => { if (label && label.dataset.i !== String(i)) { label.dataset.i = i; label.textContent = SAYINGS[i] + ' …'; } };
        say(first);
        const reveal = () => {
            if (ready) return;
            ready = true;
            fill(1);
            splash.classList.add('is-ready');
        };
        // no film: the picture with the dart in the board, fields right away
        const still = () => {
            splash.classList.add('is-still');
            video.pause();
            video.removeAttribute('src');
            video.poster = 'img/login/ende.jpg';
            video.load();
            timers.forEach(clearTimeout);
            reveal();
        };

        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { still(); return; }

        const watch = () => {
            if (ready || splash.classList.contains('is-still')) return;
            fill(Math.min(1, video.currentTime / HIT));
            if (video.currentTime >= HIT / 2) say(second);
            if (video.currentTime >= HIT) reveal();
            else requestAnimationFrame(watch);
        };
        video.addEventListener('playing', () => { playing = true; watch(); }, { once: true });
        video.addEventListener('ended', () => { splash.classList.add('is-ended'); reveal(); });
        video.addEventListener('error', still);

        // a tap skips to the end
        splash.addEventListener('pointerdown', () => {
            if (ready) return;
            if (playing && video.duration) { video.currentTime = video.duration - 0.05; reveal(); }
            else still();
        });

        video.muted = true;
        video.poster = 'img/login/start.jpg';
        video.src = 'img/login/flug.mp4';
        const p = video.play();
        if (p && p.catch) p.catch(still);   // autoplay refused (battery saver)
        timers.push(setTimeout(() => { if (!playing) still(); }, PATIENCE));
        timers.push(setTimeout(reveal, LATEST));
    }

    // after the login: stop the film
    function stop() {
        const video = document.getElementById('splash-video');
        if (video) video.pause();
    }

    return { start, stop };
})();
window.FcIntro = FcIntro;
