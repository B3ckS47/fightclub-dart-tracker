// ── SCHIFFE VERSENKEN: SHIPS ──
// Ship types and how a ship is drawn on the radar; shared by the game
// (party-ships.js) and the board display (anzeige.html, party-display.js).
(function () {
    'use strict';
    const KIND = {
        s: { name: 'Schnellboot', hits: 1, len: 0.09, extra: 0 },
        m: { name: 'U-Boot', hits: 2, len: 0.13, extra: 0.012 },
        l: { name: 'Träger', hits: 3, len: 0.17, extra: 0.024 }
    };

    function shipShape(kind, color, opts = {}) {
        const L = KIND[kind].len * 100, W = kind === 'l' ? 5.2 : kind === 'm' ? 3.8 : 3.2;
        const hull = kind === 'm'
            ? `<rect x="${-L / 2}" y="${-W / 2}" width="${L}" height="${W}" rx="${W / 2}"/><rect x="-2" y="${-W / 2 - 2}" width="4" height="3" rx="1"/>`
            : `<path d="M${-L / 2} ${-W / 2} H${L / 2 - W} L${L / 2} 0 L${L / 2 - W} ${W / 2} H${-L / 2} Z"/>`;
        // a sunk ship stays grey, its outline keeps the owner's colour (muted) so you can tell whose it was
        return `<g fill="${opts.sunk ? 'rgba(120,140,160,.45)' : color}" stroke="${opts.sunk ? color : '#E6F6FF'}"${opts.sunk ? ' stroke-opacity=".75"' : ''} stroke-width="${opts.sunk ? 1 : 0.6}">${hull}${kind === 'l' ? `<line x1="${-L / 2 + 3}" y1="0" x2="${L / 2 - 6}" y2="0" stroke="${opts.sunk ? 'rgba(200,220,235,.5)' : '#E6F6FF'}" stroke-width=".5" stroke-dasharray="2 1.5"/>` : ''}</g>`;
    }
    // ── CLIPS: short films for a hit, a sinking and a visit with three misses ──
    // img/party/clips/ships-<kind>-hit|sunk.mp4 and ships-miss.mp4 (1280x720, ~3 s).
    // They are fetched once as blobs, so they start at once and need no range
    // requests (the service worker leaves .mp4 alone). Used by the game and by
    // the board display; a missing clip is simply skipped.
    const CLIP_DIR = 'img/party/clips/';
    const CLIPS = ['ships-s-sunk', 'ships-m-hit', 'ships-m-sunk', 'ships-l-hit', 'ships-l-sunk', 'ships-miss'];
    const blobs = {};
    let loading = null, box = null, endT = null;
    function preloadClips() {
        if (loading || typeof fetch === 'undefined') return loading;
        loading = Promise.all(CLIPS.map(n => fetch(CLIP_DIR + n + '.mp4')
            .then(r => r.ok ? r.blob() : null)
            .then(b => { if (b) blobs[n] = URL.createObjectURL(b); })
            .catch(() => {})));
        return loading;
    }
    function stopClip() {
        clearTimeout(endT);
        if (!box) return;
        const b = box;
        box = null;
        try { b.querySelector('video').pause(); } catch (e) {}
        b.classList.remove('is-on');
        setTimeout(() => b.remove(), 260);
    }
    // host: element the film is laid over; opts: sound, hint, onSkip
    function playClip(host, name, label, opts = {}) {
        stopClip();
        if (!host) return;
        const b = document.createElement('div');
        b.className = 'ps-clip' + (opts.cls ? ' ' + opts.cls : '');
        b.innerHTML = `<figure><video playsinline preload="auto"></video><figcaption><b></b>${opts.hint ? `<small>${opts.hint}</small>` : ''}</figcaption></figure>`;
        b.querySelector('b').textContent = label || '';
        const v = b.querySelector('video');
        v.muted = !opts.sound;
        v.src = blobs[name] || (CLIP_DIR + name + '.mp4');
        host.appendChild(b);
        box = b;
        if (opts.onSkip) b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); opts.onSkip(); });
        const done = () => { if (box === b) stopClip(); };
        v.addEventListener('ended', done);
        v.addEventListener('error', done);
        endT = setTimeout(done, 6000);
        requestAnimationFrame(() => b.classList.add('is-on'));
        const p = v.play();
        // sound not allowed yet (no tap on this page so far): play it silent
        if (p && p.catch) p.catch(() => { v.muted = true; v.play().catch(done); });
    }
    const clipShowing = () => !!box;

    window.FcShips = { KIND, shipShape, preloadClips, playClip, stopClip, clipShowing };
})();
