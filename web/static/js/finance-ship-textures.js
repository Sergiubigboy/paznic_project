/* ══════════════════════════════════════════════════════════════
   CHRONOS OS — Nava: texturi generate procedural
   ──────────────────────────────────────────────────────────────
   Fiecare textură e desenată pe un canvas. Pentru suprafețele cu
   relief, același desen e refăcut cu o paletă de griuri → hartă de
   relief (bumpMap) aliniată perfect cu culoarea. Același seed = același
   desen, deci culoarea și relieful coincid pixel cu pixel.

   După skill-ul threejs-textures: hărțile de culoare primesc
   SRGBColorSpace, cele de relief rămân date (NoColorSpace), toate
   cu RepeatWrapping (UV-urile sunt în unități de lume: 1 unitate = 1 dală).
   Fără imagini descărcate: totul merge și offline.
   ══════════════════════════════════════════════════════════════ */
'use strict';

window.ShipTextures = function (THREE, renderer, opts = {}) {
    const S = opts.size || 512;
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    function rng(seed) {
        return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    }
    function make(w, h, draw, { color = true, repeat = true, seed = 1, mip = true } = {}) {
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d');
        draw(g, w, h, rng(seed));
        const t = new THREE.CanvasTexture(cv);
        if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        if (color) t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = maxAniso;
        if (!mip) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; }
        return t;
    }
    // o pereche culoare + relief, din același desen cu două palete
    function pair(w, h, draw, colorPal, bumpPal, seed) {
        return {
            map: make(w, h, (g, W, H, R) => draw(g, W, H, R, colorPal, false), { seed }),
            bump: make(w, h, (g, W, H, R) => draw(g, W, H, R, bumpPal, true), { seed, color: false })
        };
    }

    /* ───────── utilitare de desen ───────── */
    const rect = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    function grime(g, W, H, R, n, light = 'rgba(255,255,255,', dark = 'rgba(0,0,0,') {
        for (let i = 0; i < n; i++) {
            const x = R() * W, y = R() * H, r = 1 + R() * 3.5;
            g.fillStyle = (R() < .5 ? dark : light) + (0.03 + R() * 0.07) + ')';
            g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        }
    }
    function scratches(g, W, H, R, n, col) {
        g.strokeStyle = col; g.lineWidth = 1;
        for (let i = 0; i < n; i++) {
            const x = R() * W, y = R() * H, a = R() * Math.PI, l = 8 + R() * 40;
            g.globalAlpha = 0.15 + R() * 0.35;
            g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
        }
        g.globalAlpha = 1;
    }
    function rivet(g, x, y, r, P) {
        g.fillStyle = P.rivetDark; g.beginPath(); g.arc(x + 1, y + 1, r, 0, 7); g.fill();
        g.fillStyle = P.rivet; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        g.fillStyle = P.rivetHi; g.beginPath(); g.arc(x - r * 0.35, y - r * 0.35, r * 0.4, 0, 7); g.fill();
    }
    function stripes(g, x, y, w, h, a = '#f2c14e', b = '#1d1b22', step = 14) {
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
        rect(g, b, x, y, w, h); g.fillStyle = a;
        for (let i = -h; i < w + h; i += step * 2) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + step, y + h); g.lineTo(x + i + step + h, y); g.lineTo(x + i + h, y); g.fill(); }
        g.restore();
    }
    const GREY = { base: '#7a7a7a', seam: '#1e1e1e', hi: '#a6a6a6', rivet: '#ffffff', rivetDark: '#404040', rivetHi: '#ffffff', tread: '#b4b4b4', dark: '#3a3a3a' };

    /* ───────── PODELE ───────── */
    // tablă cu nituri (opțional striată în romburi), o dală per textură
    function plateDraw(g, W, H, R, P, bump, tread) {
        rect(g, P.base, 0, 0, W, H);
        if (tread) {
            g.fillStyle = P.tread;
            for (let y = 10; y < H; y += 26) for (let x = (y / 26 % 2) * 13 + 6; x < W; x += 26) {
                g.save(); g.translate(x, y); g.rotate((((x + y) / 13) | 0) % 2 ? 0.78 : -0.78); g.fillRect(-7, -2, 14, 4); g.restore();
            }
        }
        rect(g, P.seam, 0, 0, W, 5); rect(g, P.seam, 0, 0, 5, H);
        rect(g, P.hi, 5, 5, W - 5, 3); rect(g, P.hi, 5, 5, 3, H - 5);
        for (const [x, y] of [[22, 22], [W - 18, 22], [22, H - 18], [W - 18, H - 18], [W / 2, 22], [22, H / 2]]) rivet(g, x, y, 5, P);
        if (!bump) { scratches(g, W, H, R, 26, 'rgba(255,255,255,.5)'); grime(g, W, H, R, 260); }
    }
    // scânduri cu fibră, noduri și îmbinări decalate
    function woodDraw(g, W, H, R, P, bump) {
        const rows = 5, ph = H / rows;
        for (let i = 0; i < rows; i++) {
            const y = i * ph;
            // aranjamentul (nuanța, îmbinarea) vine din R, identic la culoare și relief;
            // fibra și nodurile vin dintr-un generator separat, doar la culoare
            const shade = P.planks[Math.floor(R() * P.planks.length)];
            const j = (i * 0.37 + R() * 0.2) % 1 * W;
            const Rd = rng(9000 + i * 31);
            rect(g, shade, 0, y, W, ph);
            if (!bump) {
                const R = Rd;
                for (let k = 0; k < 9; k++) {
                    g.strokeStyle = `rgba(40,20,8,${0.12 + R() * 0.18})`; g.lineWidth = 1 + R() * 1.5;
                    g.beginPath(); const yy = y + 4 + R() * (ph - 8), amp = 1 + R() * 3, f = 0.01 + R() * 0.03, ph0 = R() * 6;
                    for (let x = 0; x <= W; x += 6) g.lineTo(x, yy + Math.sin(x * f + ph0) * amp);
                    g.stroke();
                }
                if (R() < .6) { const kx = R() * W, ky = y + ph * (0.3 + R() * 0.4); g.fillStyle = 'rgba(50,25,10,.55)'; g.beginPath(); g.ellipse(kx, ky, 6 + R() * 6, 3 + R() * 2, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(50,25,10,.35)'; g.beginPath(); g.ellipse(kx, ky, 12, 6, 0, 0, 7); g.stroke(); }
            }
            rect(g, P.gap, 0, y + ph - 4, W, 4);
            rect(g, P.gap, j, y, 4, ph);
            if (bump) continue;
            rect(g, 'rgba(255,240,220,.08)', 0, y, W, 2);
            for (const x of [j - 10, j + 14]) { g.fillStyle = '#2e1b0e'; g.beginPath(); g.arc(x, y + ph / 2, 2.4, 0, 7); g.fill(); }
        }
    }
    // gresie cu rosturi și luciu
    function tileDraw(g, W, H, R, P, bump) {
        const n = 2, t = W / n;
        rect(g, P.grout, 0, 0, W, H);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            const x = i * t + 4, y = j * t + 4, s = t - 8;
            const c = bump ? P.tile[0] : P.tile[Math.floor(R() * P.tile.length)];
            rect(g, c, x, y, s, s);
            if (bump) { rect(g, '#9a9a9a', x + 4, y + 4, s - 8, s - 8); continue; }
            const gr = g.createLinearGradient(x, y, x + s, y + s);
            gr.addColorStop(0, 'rgba(255,255,255,.18)'); gr.addColorStop(.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.12)');
            g.fillStyle = gr; g.fillRect(x, y, s, s);
            if (R() < .15) { g.strokeStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.moveTo(x + R() * s, y); g.lineTo(x + R() * s, y + s); g.stroke(); }
        }
        if (!bump) grime(g, W, H, R, 120);
    }
    // grătar metalic cu fante
    function grateDraw(g, W, H, R, P, bump) {
        rect(g, P.base, 0, 0, W, H);
        rect(g, P.hi, 0, 0, W, 6); rect(g, P.hi, 0, 0, 6, H);
        for (let y = 20; y < H - 10; y += 22) for (let x = 18; x < W - 30; x += 60) {
            rect(g, P.slot, x, y, 46, 10);
            if (!bump) rect(g, 'rgba(255,255,255,.12)', x, y + 10, 46, 2);
        }
        if (!bump) { grime(g, W, H, R, 200); scratches(g, W, H, R, 14, 'rgba(255,255,255,.4)'); }
    }

    /* ───────── PEREȚI ȘI CORP ───────── */
    function wallDraw(g, W, H, R, P, bump) {
        rect(g, P.base, 0, 0, W, H);
        rect(g, P.trim, 0, 0, W, H * 0.12);
        rect(g, P.seam, 0, H * 0.12, W, 4);
        rect(g, P.seam, W / 2 - 2, H * 0.12, 4, H * 0.76);
        for (const x of [0, W / 2]) {
            rect(g, P.hi, x + 8, H * 0.16, W / 2 - 16, 3);
            for (const y of [H * 0.2, H * 0.78]) rivet(g, x + 16, y, 4, P), rivet(g, x + W / 2 - 16, y, 4, P);
        }
        // grilă de aerisire într-un panou
        rect(g, P.seam, 40, H * 0.36, 90, 62);
        for (let k = 0; k < 6; k++) rect(g, P.hi, 46, H * 0.36 + 6 + k * 9, 78, 4);
        // plăcuță cu etichetă
        rect(g, P.dark, W / 2 + 40, H * 0.4, 100, 28);
        if (!bump) { g.fillStyle = '#c9ccd6'; g.font = '600 15px sans-serif'; g.fillText('SEC-0' + (1 + (R() * 8 | 0)), W / 2 + 52, H * 0.4 + 19); }
        // dungi de avertizare jos
        if (bump) rect(g, P.dark, 0, H * 0.88, W, H * 0.12);
        else stripes(g, 0, H * 0.88, W, H * 0.12);
        if (!bump) { grime(g, W, H, R, 220); scratches(g, W, H, R, 18, 'rgba(255,255,255,.35)'); }
    }
    function hullDraw(g, W, H, R, P, bump) {
        rect(g, P.base, 0, 0, W, H);
        for (const [x, y, w, h] of [[0, 0, W / 2, H / 2], [W / 2, 0, W / 2, H / 2], [0, H / 2, W, H / 2]]) {
            rect(g, P.seam, x, y, w, 4); rect(g, P.seam, x, y, 4, h);
            rect(g, P.hi, x + 4, y + 4, w - 4, 2);
            for (let k = 14; k < w; k += 36) rivet(g, x + k, y + 12, 3, P);
        }
        if (!bump) {
            g.globalAlpha = .22; g.fillStyle = '#dfe2ea'; g.font = '700 64px sans-serif';
            g.fillText(String(10 + (R() * 89 | 0)), W * 0.62, H * 0.38);
            g.globalAlpha = .18; g.beginPath(); g.moveTo(60, H * 0.8); g.lineTo(120, H * 0.7); g.lineTo(180, H * 0.8); g.lineTo(150, H * 0.8); g.lineTo(150, H * 0.92); g.lineTo(90, H * 0.92); g.lineTo(90, H * 0.8); g.fill();
            g.globalAlpha = 1;
            for (let i = 0; i < 6; i++) { const x = R() * W; const gr = g.createLinearGradient(x, 0, x, H); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(.5, 'rgba(0,0,0,.18)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, 0, 6 + R() * 10, H); }
            grime(g, W, H, R, 300);
        }
    }

    /* ───────── OBIECTE (UV pe fața obiectului) ───────── */
    // detaliu gri, nuanțat de culoarea pe vârfuri (console, rack-uri, generatoare)
    function deviceDraw(g, W, H, R, P, bump) {
        rect(g, P.base, 0, 0, W, H);
        rect(g, P.seam, 0, 0, W, 6); rect(g, P.seam, 0, H - 6, W, 6); rect(g, P.seam, 0, 0, 6, H); rect(g, P.seam, W - 6, 0, 6, H);
        rect(g, P.hi, 8, 8, W - 16, 3);
        rect(g, P.dark, 24, H * 0.58, W - 48, H * 0.3);
        for (let k = 0; k < 7; k++) rect(g, P.hi, 30, H * 0.6 + k * (H * 0.035), W - 60, H * 0.015);
        for (const [x, y] of [[16, 16], [W - 16, 16], [16, H - 16], [W - 16, H - 16]]) rivet(g, x, y, 4, P);
        rect(g, P.dark, 24, 24, W * 0.4, H * 0.12);
        if (!bump) grime(g, W, H, R, 140);
    }
    function lockerDraw(g, W, H, R, P, bump) {
        rect(g, P.base, 0, 0, W, H);
        rect(g, P.seam, W / 2 - 2, 0, 4, H);
        for (const x of [0, W / 2]) {
            rect(g, P.seam, x + 4, 4, W / 2 - 8, 4); rect(g, P.seam, x + 4, H - 8, W / 2 - 8, 4);
            for (let k = 0; k < 5; k++) rect(g, P.dark, x + 18, 24 + k * 12, W / 2 - 36, 5);
            rect(g, P.dark, x + 20, H * 0.45, W / 2 - 40, 22);
            rect(g, P.hi, x + (x ? 14 : W / 2 - 22), H * 0.55, 8, 40);
        }
        if (!bump) { grime(g, W, H, R, 120); scratches(g, W, H, R, 10, 'rgba(255,255,255,.4)'); }
    }
    function crateWoodDraw(g, W, H, R, P, bump) {
        woodDraw(g, W, H, R, P, bump);
        rect(g, P.frame, 0, 0, W, 34); rect(g, P.frame, 0, H - 34, W, 34); rect(g, P.frame, 0, 0, 34, H); rect(g, P.frame, W - 34, 0, 34, H);
        g.save(); g.translate(W / 2, H / 2); g.rotate(Math.atan2(H, W)); rect(g, P.frame, -W * 0.7, -14, W * 1.4, 28); g.restore();
        for (const [x, y] of [[17, 17], [W - 17, 17], [17, H - 17], [W - 17, H - 17]]) rivet(g, x, y, 6, P);
        if (!bump) {
            g.globalAlpha = .7; g.fillStyle = '#2b1608'; g.font = '700 44px sans-serif'; g.textAlign = 'center';
            g.fillText('FRAGIL', W / 2, H * 0.3 + 10);
            g.beginPath(); g.moveTo(W / 2, H * 0.62); g.lineTo(W / 2 - 26, H * 0.76); g.lineTo(W / 2 + 26, H * 0.76); g.fill(); rect(g, '#2b1608', W / 2 - 8, H * 0.76, 16, 30);
            g.globalAlpha = 1;
        }
    }
    function crateMetalDraw(g, W, H, R, P, bump) {
        rect(g, P.base, 0, 0, W, H);
        for (let x = 30; x < W; x += 56) { rect(g, P.hi, x, 40, 16, H - 80); rect(g, P.seam, x + 16, 40, 4, H - 80); }
        rect(g, P.seam, 0, 0, W, 40); rect(g, P.seam, 0, H - 40, W, 40);
        if (bump) rect(g, P.dark, 0, H * 0.42, W, 50);
        else {
            stripes(g, 0, H * 0.42, W, 50, '#f2c14e', '#1d1b22', 16);
            g.fillStyle = '#f5f5f6'; g.font = '700 38px sans-serif'; g.textAlign = 'center'; g.fillText('CHR-0' + (1 + (R() * 9 | 0)), W / 2, H * 0.32);
            grime(g, W, H, R, 160); scratches(g, W, H, R, 24, 'rgba(255,255,255,.5)');
        }
    }

    /* ───────── ECRANE: un atlas 4×2 cu interfețe ───────── */
    function screensDraw(g, W, H, R) {
        const cw = W / 4, ch = H / 2;
        const cell = (i, fn) => { const x = (i % 4) * cw, y = Math.floor(i / 4) * ch; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, cw, ch); g.clip(); rect(g, '#06111f', 0, 0, cw, ch); fn(cw, ch); g.restore(); };
        const grid = (w, h, c = 'rgba(72,202,228,.14)') => { g.strokeStyle = c; g.lineWidth = 1; for (let x = 0; x < w; x += 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y < h; y += 24) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } };
        cell(0, (w, h) => { grid(w, h); g.strokeStyle = '#48cae4'; g.lineWidth = 4; g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, h * 0.75 - Math.sin(x * 0.03) * 30 - x * 0.35 + R() * 10); g.stroke(); g.fillStyle = '#ade8f4'; g.font = '700 26px sans-serif'; g.fillText('+12.4%', 16, 36); });
        cell(1, (w, h) => { grid(w, h); for (let i = 0; i < 9; i++) { const bh = 30 + R() * (h - 70); rect(g, i % 3 ? '#52d88a' : '#ffd166', 14 + i * 27, h - 14 - bh, 18, bh); } });
        cell(2, (w, h) => { g.strokeStyle = 'rgba(82,216,138,.5)'; g.lineWidth = 2; for (let r = 30; r < w / 2; r += 30) { g.beginPath(); g.arc(w / 2, h / 2, r, 0, 7); g.stroke(); } g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke(); const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); gr.addColorStop(0, 'rgba(82,216,138,.5)'); gr.addColorStop(1, 'rgba(82,216,138,0)'); g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, h / 2); g.arc(w / 2, h / 2, w / 2, -0.4, 0.5); g.fill(); for (let i = 0; i < 5; i++) { g.fillStyle = '#d8f3dc'; g.beginPath(); g.arc(w * (.2 + R() * .6), h * (.2 + R() * .6), 4, 0, 7); g.fill(); } });
        cell(3, (w, h) => { grid(w, h, 'rgba(255,209,102,.12)'); g.strokeStyle = '#ffd166'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, 20); g.lineTo(w * .78, 70); g.lineTo(w * .82, h - 30); g.lineTo(w * .18, h - 30); g.lineTo(w * .22, 70); g.closePath(); g.stroke(); for (let i = 0; i < 6; i++) g.strokeRect(w * (.28 + (i % 2) * .26), 80 + Math.floor(i / 2) * 44, w * .18, 34); });
        cell(4, (w, h) => { g.fillStyle = '#52d88a'; g.font = '16px monospace'; for (let i = 0; i < 11; i++) { g.globalAlpha = .5 + R() * .5; g.fillText(['> sync ok', '> cont: 4', '> stoc 8u', 'net +2.1%', '> nav 03', '> eta 14h', '> fuel 82%', '> log ok'][i % 8] + ' ' + (R() * 999 | 0), 14, 26 + i * 21); } g.globalAlpha = 1; });
        cell(5, (w, h) => { grid(w, h); g.strokeStyle = '#ef476f'; g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= w; x += 3) g.lineTo(x, h / 2 + Math.sin(x * 0.12) * Math.sin(x * 0.021) * 70); g.stroke(); });
        cell(6, (w, h) => { g.strokeStyle = '#3a3d56'; g.lineWidth = 18; g.beginPath(); g.arc(w / 2, h * .62, w * .32, Math.PI, 0); g.stroke(); g.strokeStyle = '#f77f00'; g.beginPath(); g.arc(w / 2, h * .62, w * .32, Math.PI, Math.PI * 1.72); g.stroke(); g.fillStyle = '#ffffff'; g.font = '700 40px sans-serif'; g.textAlign = 'center'; g.fillText('72%', w / 2, h * .66); });
        cell(7, (w, h) => { grid(w, h); g.fillStyle = 'rgba(72,202,228,.25)'; g.beginPath(); g.ellipse(w * .5, h * .5, w * .38, h * .28, .3, 0, 7); g.fill(); for (let i = 0; i < 14; i++) { g.fillStyle = i % 4 ? '#48cae4' : '#ef476f'; g.beginPath(); g.arc(R() * w, R() * h, 3, 0, 7); g.fill(); } });
    }

    /* ───────── DECALURI ───────── */
    const radial = (inner, outer) => (g, W, H) => { const gr = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2); gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, W, H); };
    function rugDraw(a, b, c) {
        return (g, W, H, R) => {
            rect(g, b, 0, 0, W, H); rect(g, a, 14, 14, W - 28, H - 28); rect(g, b, 26, 26, W - 52, H - 52); rect(g, a, 32, 32, W - 64, H - 64);
            g.fillStyle = c;
            for (let y = 48; y < H - 40; y += 28) for (let x = 48 + ((y / 28) % 2) * 14; x < W - 40; x += 28) { g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 7, y); g.lineTo(x, y + 7); g.lineTo(x - 7, y); g.fill(); }
            grime(g, W, H, R, 160);
        };
    }
    function nebulaDraw(g, W, H, R) {
        rect(g, '#04040a', 0, 0, W, H);
        const blob = (x, y, r, c) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, c); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
        for (let i = 0; i < 40; i++) blob(R() * W, R() * H, 60 + R() * 220, ['rgba(30,90,140,.10)', 'rgba(20,130,120,.08)', 'rgba(170,80,40,.07)', 'rgba(60,60,110,.08)'][i % 4]);
        for (let i = 0; i < 700; i++) { const b = R(); g.fillStyle = b > .97 ? '#ffffff' : b > .7 ? 'rgba(200,215,255,.7)' : 'rgba(150,160,200,.35)'; g.fillRect(R() * W, R() * H, b > .97 ? 2 : 1, b > .97 ? 2 : 1); }
    }
    function planetDraw(g, W, H, R) {
        const tones = ['#5a2430', '#8f3f35', '#c4653e', '#e8945a', '#f6c48b', '#b8573c'];
        for (let y = 0; y < H; y++) {
            const v = y / H, band = Math.sin(v * 38 + Math.sin(v * 9) * 2) * 0.5 + Math.sin(v * 91) * 0.15;
            g.fillStyle = tones[Math.abs(Math.floor((band + 1) * 2.6 + v * 3)) % tones.length];
            g.fillRect(0, y, W, 1);
        }
        for (let i = 0; i < 260; i++) { const x = R() * W, y = R() * H; g.fillStyle = `rgba(255,230,200,${R() * 0.08})`; g.beginPath(); g.ellipse(x, y, 20 + R() * 60, 2 + R() * 4, 0, 0, 7); g.fill(); }
        g.fillStyle = 'rgba(120,40,30,.6)'; g.beginPath(); g.ellipse(W * .62, H * .58, 46, 20, 0, 0, 7); g.fill();
    }

    /* ───────── PALETE ───────── */
    const plateP = { base: '#575c66', seam: '#2b2e35', hi: '#767c88', rivet: '#9aa0ab', rivetDark: '#2b2e35', rivetHi: '#d7dbe2', tread: '#666c77' };
    const dockP = { ...plateP, base: '#62666f', tread: '#747a85' };
    const engineP = { base: '#2f3238', hi: '#4a4e57', slot: '#121317' };
    const grateBump = { base: '#808080', hi: '#bdbdbd', slot: '#000000' };
    const woodP = { planks: ['#7a4e2d', '#86573a', '#704629', '#8c5e3c', '#6e4429'], gap: '#2b170b', rivet: '#9aa0ab', rivetDark: '#222', rivetHi: '#eee' };
    const woodBump = { planks: ['#8a8a8a', '#8f8f8f', '#858585'], gap: '#151515', rivet: '#fff', rivetDark: '#333', rivetHi: '#fff' };
    const tealP = { grout: '#7d8886', tile: ['#2c6a72', '#2f737c', '#28616a', '#337a83'] };
    const greenP = { grout: '#79837a', tile: ['#2f6b4e', '#357556', '#2a6046', '#3a7d5c'] };
    const navyP = { grout: '#1b2440', tile: ['#1f3563', '#233c6e', '#1c305a', '#27427a'] };
    const tileBump = { grout: '#2a2a2a', tile: ['#8a8a8a'] };
    const wallP = { base: '#4c515b', trim: '#5f6571', seam: '#262930', hi: '#6c7380', dark: '#30333b', rivet: '#9aa0ab', rivetDark: '#25272d', rivetHi: '#e0e3e8' };
    const hullP = { base: '#30333a', seam: '#17181c', hi: '#40444d', rivet: '#666b75', rivetDark: '#111', rivetHi: '#a0a5ae' };
    const devP = { base: '#c9ccd3', seam: '#5b5f68', hi: '#e6e8ec', dark: '#8a8e97', rivet: '#f1f2f4', rivetDark: '#6b6f78', rivetHi: '#ffffff' };
    const crateWP = { ...woodP, frame: '#5c3a1f', planks: ['#a0612f', '#ab6b37', '#94582a'] };
    const crateWB = { ...woodBump, frame: '#c0c0c0' };
    const crateMP = { base: '#c4601f', seam: '#7a3a12', hi: '#e07a34', dark: '#333' };
    const crateMB = { base: '#808080', seam: '#303030', hi: '#c0c0c0', dark: '#505050' };

    const half = S >> 1;
    return {
        plate: pair(half, half, (g, W, H, R, P, b) => plateDraw(g, W, H, R, P, b, false), plateP, GREY, 11),
        dock: pair(half, half, (g, W, H, R, P, b) => plateDraw(g, W, H, R, P, b, true), dockP, GREY, 12),
        grate: pair(half, half, grateDraw, engineP, grateBump, 13),
        wood: pair(S, S, woodDraw, woodP, woodBump, 14),
        teal: pair(half, half, tileDraw, tealP, tileBump, 15),
        green: pair(half, half, tileDraw, greenP, tileBump, 16),
        navy: pair(half, half, tileDraw, navyP, tileBump, 17),
        wall: pair(half, half, wallDraw, wallP, { ...GREY, trim: '#909090', dark: '#505050' }, 18),
        hull: pair(S, S, hullDraw, hullP, GREY, 19),
        device: pair(half, half, deviceDraw, devP, { ...GREY, dark: '#505050' }, 20),
        locker: pair(half, half, lockerDraw, devP, { ...GREY, dark: '#404040' }, 21),
        crateWood: pair(half, half, crateWoodDraw, crateWP, crateWB, 22),
        crateMetal: pair(half, half, crateMetalDraw, crateMP, crateMB, 23),
        screens: make(1024, 512, screensDraw, { seed: 24, repeat: false }),
        rugRed: make(half, half, rugDraw('#7d2633', '#d4a24c', 'rgba(212,162,76,.55)'), { seed: 25, repeat: false }),
        rugBlue: make(half, half, rugDraw('#264653', '#e9c46a', 'rgba(233,196,106,.5)'), { seed: 26, repeat: false }),
        rugPlum: make(half, half, rugDraw('#3d2c52', '#ffb703', 'rgba(255,183,3,.45)'), { seed: 27, repeat: false }),
        shadow: make(128, 128, radial('rgba(0,0,0,.55)', 'rgba(0,0,0,0)'), { repeat: false }),
        pool: make(128, 128, radial('rgba(255,255,255,.9)', 'rgba(255,255,255,0)'), { repeat: false }),
        nebula: make(1024, 1024, nebulaDraw, { seed: 28, repeat: false }),
        planet: make(512, 256, planetDraw, { seed: 29 })
    };
};
