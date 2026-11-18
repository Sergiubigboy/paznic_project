/* ══════════════════════════════════════════════════════════════
   CHRONOS OS — Nucleul (fig. 1 de pe Acasă)
   ──────────────────────────────────────────────────────────────
   Un poliedru care trece din ZGOMOT în CRISTAL pe măsură ce
   task-urile zilei se bifează. În jurul lui, un cadran înclinat cu
   60 de gradații și un ac pe minutul curent. Conturul punctat e
   forma-țintă: unde ajunge nucleul când ziua e închisă.

   BUGET (Raspberry Pi):
     - NU există buclă de randare. Se desenează un cadru doar când
       ceva se schimbă: mouse, o „rafală" de rotație, pasul de minut,
       datele zilei. Cât timp nu se mișcă nimic, GPU-ul și CPU-ul stau.
     - Mișcarea vine în rafale (sprint ~0.7s → pauză), nu continuu.
     - data-fx="lite": fără urmărirea mouse-ului, rafale doar o dată
       pe minut, plafon de ~30 fps în timpul tranzițiilor, DPR 1.
     - Ascuns / în afara ecranului → nu se randează nimic.
     - Fără WebGL sau fără internet (three.js vine de pe CDN) → rămâne
       desenul SVG static din HTML.
   ══════════════════════════════════════════════════════════════ */
import * as THREE from 'three';

const host = document.getElementById('heroCore');
const canvas = document.getElementById('coreCanvas');
if (host && canvas) init();

function init() {
    const html = document.documentElement;
    const isLite = () => html.getAttribute('data-fx') === 'lite';
    const mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const cssVar = (name, fb) => getComputedStyle(html).getPropertyValue(name).trim() || fb;

    let renderer;
    try {
        renderer = new THREE.WebGLRenderer({
            canvas, alpha: true, antialias: !isLite(), powerPreference: 'low-power'
        });
    } catch (e) {
        return;   // fără WebGL: rămâne desenul SVG
    }
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
    camera.position.set(0, 0.45, 9.4);
    camera.lookAt(0, 0, 0);

    let accentHex = cssVar('--primary', '#ff5a1f');
    const accent = new THREE.Color(accentHex);
    const PAPER = new THREE.Color('#f2ecdf');

    /* ─────────── Geometria + cele două forme-țintă ─────────── */
    const R = 1.2;
    const geo = new THREE.IcosahedronGeometry(R, 2);
    const pos = geo.attributes.position;
    const n = pos.count;
    const chaos = new Float32Array(n * 3);
    const order = new Float32Array(n * 3);

    // Cristalul e un cub rotunjit, întors pe colț spre privitor
    const tilt = new THREE.Matrix4()
        .makeRotationX(THREE.MathUtils.degToRad(35.26))
        .multiply(new THREE.Matrix4().makeRotationY(Math.PI / 4));

    const field = (x, y, z) =>
        Math.sin(x * 3.1 + 1.7) * Math.cos(y * 2.7 - 0.6) * 0.5 +
        Math.sin(y * 4.3 + z * 2.1 + 0.3) * 0.3 +
        Math.sin(z * 5.9 - x * 3.3 + 2.2) * 0.2;
    const hash = (x, y, z) => {
        const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
        return h - Math.floor(h);
    };

    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(pos, i).normalize();
        const { x, y, z } = v;

        // Haos: suprafață zgomotoasă + câțiva țepi
        const h = hash(x, y, z);
        const spike = h > 0.8 ? (h - 0.8) * 3.2 : 0;
        const rc = R * (1 + 0.3 * field(x, y, z) + spike);
        chaos[i * 3] = x * rc; chaos[i * 3 + 1] = y * rc; chaos[i * 3 + 2] = z * rc;

        // Ordine: super-elipsoid (cub cu muchii rotunjite), înclinat
        const k = Math.pow(Math.abs(x) ** 6 + Math.abs(y) ** 6 + Math.abs(z) ** 6, 1 / 6);
        const c = new THREE.Vector3(x / k, y / k, z / k).multiplyScalar(R * 0.9).applyMatrix4(tilt);
        order[i * 3] = c.x; order[i * 3 + 1] = c.y; order[i * 3 + 2] = c.z;
    }
    geo.morphAttributes.position = [
        new THREE.Float32BufferAttribute(chaos, 3),
        new THREE.Float32BufferAttribute(order, 3)
    ];

    /* ─────────── Materiale: placă închisă + contur de desen + noduri ─────────── */
    const core = new THREE.Group();
    scene.add(core);

    const solid = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({
        color: 0x1d1a16, emissive: 0x060504, flatShading: true,
        polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
    }));
    const wire = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: PAPER, wireframe: true, transparent: true, opacity: 0.2, depthWrite: false
    }));
    const nodes = new THREE.Points(geo, new THREE.PointsMaterial({
        color: accent, size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0.95, depthWrite: false
    }));
    core.add(solid, wire, nodes);

    // Forma-țintă, punctată (planul, nu realitatea)
    const S0 = R * 0.9 * 2 * 1.04;
    const ghost = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(S0, S0, S0)),
        new THREE.LineDashedMaterial({ color: PAPER, dashSize: 0.07, gapSize: 0.06, transparent: true, opacity: 0.22 })
    );
    ghost.applyMatrix4(tilt);
    ghost.computeLineDistances();
    core.add(ghost);

    /* ─────────── Cadranul înclinat ─────────── */
    const dial = new THREE.Group();
    dial.rotation.x = -1.2;
    dial.rotation.y = 0.12;
    scene.add(dial);

    const RING = 2.05;
    const circlePts = (r, seg) => {
        const p = [];
        for (let i = 0; i <= seg; i++) {
            const a = i / seg * Math.PI * 2;
            p.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
        }
        return p;
    };
    dial.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(circlePts(RING, 180)),
        new THREE.LineBasicMaterial({ color: PAPER, transparent: true, opacity: 0.26 })
    ));
    const outer = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(circlePts(RING + 0.34, 180)),
        new THREE.LineDashedMaterial({ color: PAPER, dashSize: 0.05, gapSize: 0.11, transparent: true, opacity: 0.18 })
    );
    outer.computeLineDistances();
    dial.add(outer);

    const tickPts = [];
    for (let i = 0; i < 60; i++) {
        const a = i / 60 * Math.PI * 2;
        const len = i % 5 === 0 ? 0.2 : 0.08;
        tickPts.push(
            new THREE.Vector3(Math.sin(a) * RING, Math.cos(a) * RING, 0),
            new THREE.Vector3(Math.sin(a) * (RING + len), Math.cos(a) * (RING + len), 0)
        );
    }
    dial.add(new THREE.LineSegments(
        new THREE.BufferGeometry().setFromPoints(tickPts),
        new THREE.LineBasicMaterial({ color: PAPER, transparent: true, opacity: 0.42 })
    ));

    // Acul minutelor: un triunghi mic pe inel
    const hand = new THREE.Group();
    const tri = new THREE.Shape();
    tri.moveTo(0, RING - 0.02); tri.lineTo(-0.09, RING + 0.24); tri.lineTo(0.09, RING + 0.24); tri.closePath();
    const handMat = new THREE.MeshBasicMaterial({ color: accent, side: THREE.DoubleSide });
    hand.add(new THREE.Mesh(new THREE.ShapeGeometry(tri), handMat));
    dial.add(hand);

    /* ─────────── Lumini ─────────── */
    scene.add(new THREE.HemisphereLight(0xfff0dc, 0x0b0a09, 0.9));
    const key = new THREE.DirectionalLight(0xffe6cc, 2.3);
    key.position.set(3, 4, 5);
    const rim = new THREE.DirectionalLight(accent, 2.8);
    rim.position.set(-4, -1.5, -3);
    scene.add(key, rim);

    /* ─────────── Stare ─────────── */
    const TAU = Math.PI * 2;
    const minuteAngle = () => { const d = new Date(); return (d.getMinutes() + d.getSeconds() / 60) / 60 * TAU; };
    const S = {
        p: null,            // progresul zilei 0..1 (null = încă necunoscut)
        chaos: 1, order: 0, // pornește mereu din haos
        rotY: 0.5, rotX: -0.28,
        px: 0, py: 0, cx: 0, cy: 0,
        hand: minuteAngle()
    };

    function apply() {
        core.rotation.y = S.rotY + S.cx * 0.55;
        core.rotation.x = S.rotX + S.cy * 0.35;
        dial.rotation.z = S.cx * 0.08;
        for (const m of [solid, wire, nodes]) {
            m.morphTargetInfluences[0] = S.chaos;
            m.morphTargetInfluences[1] = S.order;
        }
        hand.rotation.z = -S.hand;
    }

    /* ─────────── Randare la cerere ─────────── */
    const anims = new Set();
    let raf = 0, last = 0, visible = true, live = false;

    function invalidate() {
        if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
    }
    function frame(t) {
        raf = 0;
        // Pe Pi: plafon de ~30 fps cât timp rulează o tranziție
        if (isLite() && anims.size && t - last < 31) { raf = requestAnimationFrame(frame); return; }
        last = t;
        for (const a of anims) if (!a(t)) anims.delete(a);
        apply();
        renderer.render(scene, camera);
        if (!live) { live = true; host.classList.add('is-live'); }
        if (anims.size) invalidate();
    }

    const easeOutBack = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2; };
    const easeInOut = k => k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
    const easeOut = k => 1 - (1 - k) ** 3;

    function tween(dur, ease, step, done) {
        let t0 = null;
        const a = t => {
            if (t0 === null) t0 = t;
            const k = Math.min(1, (t - t0) / dur);
            step(ease(k));
            if (k >= 1) { if (done) done(); return false; }
            return true;
        };
        anims.add(a);
        invalidate();
        return a;
    }

    /* ─────────── Forma urmează ziua ─────────── */
    const capVal = document.getElementById('coreVal');
    function caption() {
        const pct = S.p === null ? null : Math.round(S.p * 100);
        if (capVal) capVal.textContent = pct === null ? '—' : pct + '%';
        host.setAttribute('aria-label', pct === null
            ? 'Starea zilei: fără task-uri azi'
            : `Starea zilei: ${pct}% în ordine`);
    }

    let morphAnim = null;
    function morphTo(p, dur) {
        const c0 = S.chaos, o0 = S.order;
        const c1 = 1 - p, o1 = p;
        if (morphAnim) anims.delete(morphAnim);
        if (mqReduce.matches) { S.chaos = c1; S.order = o1; invalidate(); return; }
        morphAnim = tween(dur, easeInOut, k => {
            S.chaos = c0 + (c1 - c0) * k;
            S.order = o0 + (o1 - o0) * k;
        }, () => { morphAnim = null; });
    }

    function fromDetail(d) {
        if (!d || !d.total) return null;
        return Math.max(0, Math.min(1, d.done / d.total));
    }
    function setProgress(d, dur = 1800) {
        S.p = fromDetail(d);
        caption();
        morphTo(S.p === null ? 0.35 : S.p, dur);
    }
    document.addEventListener('chronos:day-progress', e => setProgress(e.detail));

    /* ─────────── Rafale: sprint scurt, apoi stă ─────────── */
    function burst(step = Math.PI / 6) {
        if (mqReduce.matches) return;
        const from = S.rotY, to = from + step;
        tween(isLite() ? 900 : 720, easeOutBack, k => { S.rotY = from + (to - from) * k; });
    }
    setInterval(() => {
        if (!isLite() && visible && !document.hidden) burst();
    }, 7000);

    // Pasul de minut: acul avansează o gradație; pe Pi e și singura rafală
    function minuteTick() {
        const from = S.hand;
        let to = minuteAngle();
        if (to < from - 0.001) to += TAU;
        if (mqReduce.matches) { S.hand = to % TAU; invalidate(); }
        else tween(650, easeOutBack, k => { S.hand = from + (to - from) * k; }, () => { S.hand = to % TAU; });
        if (isLite()) burst();
    }
    setTimeout(() => {
        minuteTick();
        setInterval(() => { if (!document.hidden) minuteTick(); }, 60000);
    }, 60000 - (Date.now() % 60000) + 40);

    /* ─────────── Mouse (doar desktop, doar fx complet) ─────────── */
    let following = false;
    function follow() {
        if (following) return;
        following = true;
        anims.add(() => {
            S.cx += (S.px - S.cx) * 0.12;
            S.cy += (S.py - S.cy) * 0.12;
            const settled = Math.abs(S.px - S.cx) < 0.002 && Math.abs(S.py - S.cy) < 0.002;
            if (settled) { S.cx = S.px; S.cy = S.py; following = false; }
            return !settled;
        });
        invalidate();
    }
    const hero = host.closest('.hero') || host;
    if (finePointer) {
        hero.addEventListener('pointermove', e => {
            if (isLite() || mqReduce.matches) return;
            const r = host.getBoundingClientRect();
            S.px = Math.max(-1.4, Math.min(1.4, ((e.clientX - r.left) / r.width - 0.5) * 2));
            S.py = Math.max(-1.4, Math.min(1.4, ((e.clientY - r.top) / r.height - 0.5) * 2));
            follow();
        });
        hero.addEventListener('pointerleave', () => { S.px = 0; S.py = 0; follow(); });
    }

    // Atingere / click: o zguduitură de haos, apoi se reordonează singur
    host.addEventListener('click', () => {
        if (mqReduce.matches) return;
        const c0 = S.chaos, o0 = S.order;
        if (morphAnim) { anims.delete(morphAnim); morphAnim = null; }
        burst(Math.PI / 3);
        tween(240, easeOut, k => {
            S.chaos = c0 + (1.25 - c0) * k;
            S.order = o0 * (1 - k);
        }, () => morphTo(S.p === null ? 0.35 : S.p, 1500));
    });

    /* ─────────── Culoarea de accent (manual / WLED / starea lui Chronos) ─────────── */
    new MutationObserver(() => {
        const c = cssVar('--primary', '#ff5a1f');
        if (c === accentHex) return;
        accentHex = c;
        accent.set(c);
        nodes.material.color.set(c);
        rim.color.set(c);
        handMat.color.set(c);
        invalidate();
    }).observe(html, { attributes: true, attributeFilter: ['style', 'data-fx'] });

    /* ─────────── Dimensiune, vizibilitate ─────────── */
    function resize() {
        const w = host.clientWidth, h = host.clientHeight;
        if (!w || !h) return;
        const dpr = Math.min(window.devicePixelRatio || 1, isLite() ? 1 : 1.75);
        renderer.setPixelRatio(dpr);
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        nodes.material.size = 2.6 * dpr;
        invalidate();
    }
    new ResizeObserver(resize).observe(host);
    resize();

    new IntersectionObserver(([en]) => {
        visible = en.isIntersecting;
        if (visible) invalidate();
    }).observe(host);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) invalidate(); });

    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); host.classList.remove('is-live'); live = false; });
    canvas.addEventListener('webglcontextrestored', () => invalidate());

    /* ─────────── Pornire: din haos spre starea reală ─────────── */
    caption();
    apply();
    invalidate();
    if (window.__dayProgress) setTimeout(() => setProgress(window.__dayProgress, 2200), 250);

    // Pentru depanare din consolă: ChronosCore.set(3, 7), ChronosCore.frames
    let frames = 0;
    const origRender = renderer.render.bind(renderer);
    renderer.render = (s, c) => { frames++; origRender(s, c); };
    window.ChronosCore = {
        set: (done, total) => setProgress({ done, total }),
        burst: () => burst(),
        get frames() { return frames; }
    };
}
