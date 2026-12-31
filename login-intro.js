// ── LOGIN FILM (phones and tablets) ──
// A dart flies into the board once, then the crest and the login fields fade in
// and the last picture stays. Only for people who are not signed in; index.html
// calls start() then. Styles: mobile.css (#splash-screen.is-intro).
const FcIntro = (() => {
    const HIT = 2.75;      // seconds into the film: the dart is in the board
    const LATEST = 4200;   // the fields appear by then, whatever the film does
    const PATIENCE = 2500; // a film that has not started by then is skipped

    function start() {
        const splash = document.getElementById('splash-screen');
        const video = document.getElementById('splash-video');
        if (!splash || !video || !window.matchMedia('(max-width: 1023px)').matches) return;
        splash.classList.add('is-intro');

        let ready = false, playing = false;
        const timers = [];
        const reveal = () => {
            if (ready) return;
            ready = true;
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
