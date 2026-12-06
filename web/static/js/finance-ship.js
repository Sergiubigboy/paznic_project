/* ══════════════════════════════════════════════════════════════
   CHRONOS OS — Bani / Nava (3D detaliat, animație de fundal)
   ──────────────────────────────────────────────────────────────
   O navă compactă care zboară prin spațiu, văzută de sus, fără
   acoperiș, ca o machetă. Texturi generate în cod
   (finance-ship-textures.js), modele din multe piese rotunjite,
   echipaj de figurine care își vede singur de treabă, camera face
   singură turul camerelor. Nu se controlează nimic.

     Puntea          → avere totală (ecranul mare)
     Seiful          → conturi (dulăpioare în culoarea contului)
     Cala de marfă   → stoc (o ladă pe bucată)
     Docul           → bani pe drum (navete andocate afară)
     Radioul         → datorii (două indicatoare)
     Sala motoarelor → proiecte (un reactor aprins pe proiect)

   După skill-urile threejs-* (performance, textures, postprocessing):
     - piesele statice sunt unite pe material (≈ 25 de mesh-uri)
     - lumină: mediu RoomEnvironment (PMREM) + o lumină direcțională,
       fără umbre în timp real (umbrele sunt decaluri), strălucirile
       sunt materiale neiluminate; bloom doar pe desktop (setEffects)
     - stelele se mișcă în shader; nicio alocare în buclă
     - bucla se OPREȘTE când nava nu se vede; pe Pi (data-fx="lite"):
       12 fps, DPR 1, texturi mai mici, fără bloom
   ══════════════════════════════════════════════════════════════ */
'use strict';

(function () {
    /* ═══════════════ HARTA COMPACTĂ (22 × 27 dale) ═══════════════ */
    const MW = 22, MH = 27, CX = 11, CZ = 13;
    const SPACE = 0, HULL = 1, FLOOR = 3;
    const ROOMS = {
        puntea:  { c0: 7,  r0: 2,  c1: 14, r1: 5,  name: 'Puntea',          tab: 'conturi',    crewAt: [11, 4], floor: 'navy' },
        seif:    { c0: 3,  r0: 7,  c1: 8,  r1: 11, name: 'Seiful',          tab: 'conturi',    crewAt: [5, 10], floor: 'teal' },
        cala:    { c0: 13, r0: 7,  c1: 18, r1: 11, name: 'Cala de marfă',   tab: 'investitii', crewAt: [13, 10], floor: 'wood' },
        doc:     { c0: 3,  r0: 13, c1: 8,  r1: 17, name: 'Docul',           tab: 'pedrum',     crewAt: [4, 15], floor: 'dock' },
        radio:   { c0: 13, r0: 13, c1: 18, r1: 17, name: 'Radioul',         tab: 'datorii',    crewAt: [17, 16], floor: 'green' },
        motoare: { c0: 4,  r0: 19, c1: 17, r1: 23, name: 'Sala motoarelor', tab: 'proiecte',   crewAt: [11, 22], floor: 'grate' }
    };
    const ROOM_ORDER = ['puntea', 'seif', 'cala', 'doc', 'radio', 'motoare'];
    const EXTRA = [
        { c0: 10, r0: 6,  c1: 11, r1: 18, floor: 'plate' },   // coridorul
        { c0: 9,  r0: 9,  c1: 9,  r1: 9,  floor: 'plate' }, { c0: 12, r0: 9,  c1: 12, r1: 9,  floor: 'plate' },
        { c0: 9,  r0: 15, c1: 9,  r1: 15, floor: 'plate' }, { c0: 12, r0: 15, c1: 12, r1: 15, floor: 'plate' }
    ];
    const CREW = {
        puntea:  { who: 'Căpitanul',        hair: '#e4e4ec', skin: '#f1c27d', suit: '#1d3557', dark: '#13233d', accent: '#ffd166', boots: '#14141c', style: 'cap' },
        seif:    { who: 'Casierul',         hair: '#9aa3b5', skin: '#48cae4', suit: '#6c757d', dark: '#495057', accent: '#ffd166', boots: '#30343a', robot: true },
        cala:    { who: 'Șefa de cală',     hair: '#e63946', skin: '#ffd7b5', suit: '#f77f00', dark: '#bf5f00', accent: '#ffd166', boots: '#3d2b1f', style: 'bun' },
        doc:     { who: 'Pilotul',          hair: '#3a2618', skin: '#c68642', suit: '#457b9d', dark: '#2c5878', accent: '#ade8f4', boots: '#1b1b1b', style: 'headset' },
        radio:   { who: 'Operatorul radio', hair: '#ff7eb6', skin: '#f1c27d', suit: '#2a9d8f', dark: '#1f776c', accent: '#e9c46a', boots: '#222226', style: 'pigtails' },
        motoare: { who: 'Mecanicul',        hair: '#1b1b1b', skin: '#8d5524', suit: '#ffb703', dark: '#d18a00', accent: '#6c757d', boots: '#3a3a3a', style: 'beanie' }
    };

    const grid = new Uint8Array(MW * MH), kind = new Array(MW * MH).fill(''), solid = new Uint8Array(MW * MH);
    const idx = (c, r) => r * MW + c;
    const at = (c, r) => (c < 0 || r < 0 || c >= MW || r >= MH) ? SPACE : grid[idx(c, r)];
    const hullHalf = r => [0, 3.2, 5.2, 6.6, 8, 9.2][r] ?? (r <= 23 ? 9.2 : r === 24 ? 8.5 : r === 25 ? 7.2 : 0);
    const roomOf = (c, r) => ROOM_ORDER.find(k => { const o = ROOMS[k]; return c >= o.c0 && c <= o.c1 && r >= o.r0 && r <= o.r1; }) || null;
    function buildGrid() {
        grid.fill(SPACE); solid.fill(0); kind.fill('');
        for (let r = 0; r < MH; r++) for (let c = 0; c < MW; c++) if (Math.abs(c + 0.5 - CX) <= hullHalf(r)) grid[idx(c, r)] = HULL;
        const carve = f => { for (let r = f.r0; r <= f.r1; r++) for (let c = f.c0; c <= f.c1; c++) { grid[idx(c, r)] = FLOOR; kind[idx(c, r)] = f.floor; } };
        Object.values(ROOMS).forEach(carve); EXTRA.forEach(carve);
    }
    const walkTile = (c, r) => at(c, r) === FLOOR && !solid[idx(c, r)];
    const block = (c, r, w = 1, h = 1) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (at(c + i, r + j) === FLOOR) solid[idx(c + i, r + j)] = 1; };
    const X = c => c - CX + 0.5, Z = r => r - CZ + 0.5;

    function findPath(fc, fr, tc, tr) {
        if (!walkTile(tc, tr) || !walkTile(fc, fr)) return [];
        const prev = new Int32Array(MW * MH).fill(-1), s = idx(fc, fr), g = idx(tc, tr), q = [s];
        prev[s] = s;
        for (let qi = 0; qi < q.length; qi++) {
            const cur = q[qi]; if (cur === g) break;
            const c = cur % MW, r = (cur / MW) | 0;
            for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nc = c + dc, nr = r + dr;
                if (nc < 0 || nc >= MW || nr < 0 || nr >= MH) continue;
                const n = idx(nc, nr);
                if (prev[n] !== -1 || !walkTile(nc, nr)) continue;
                prev[n] = cur; q.push(n);
            }
        }
        if (prev[g] === -1) return [];
        const out = [];
        for (let n = g; n !== s; n = prev[n]) out.push([X(n % MW), Z((n / MW) | 0)]);
        return out.reverse();
    }

    /* ═══════════════ STARE ═══════════════ */
    let THREE, BGU, RoundedBox;
    let host, panel, hud, tag;
    let renderer, scene, camera, timer, ship, staticGroup, M, T;
    let starMat, planetBody = null, flames = [], cores = [], spinners = [], walkers = [], labels = [], holo = null;
    let running = false, onScreen = true, ready = false, lastFrame = 0;
    let dataNow = null, moodNow = '#ff6a3d';
    let focus = null, tourIndex = -1, tourAt = 0, manualUntil = 0;
    const camPos = { x: 0, y: 30, z: 26 }, camLook = { x: 0, y: 0, z: 0 };
    const lite = () => document.documentElement.getAttribute('data-fx') === 'lite';
    const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const moodColor = () => {
        const h = document.documentElement;
        const v = (h.style.getPropertyValue('--mood') || getComputedStyle(h).getPropertyValue('--mood')).trim();
        return /^#[0-9a-f]{6}$/i.test(v) ? v : '#ff6a3d';
    };
    const hex = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v : null;

    function data() {
        const S = (typeof _summary !== 'undefined' && _summary) || {};
        const I = (typeof _inv !== 'undefined' && _inv) || {};
        const accounts = (typeof _accounts !== 'undefined' && _accounts) || [];
        const debts = ((typeof _debts !== 'undefined' && _debts) || []).filter(d => !d.settled);
        const sales = ((typeof _sales !== 'undefined' && _sales) || []).filter(s => s.status === 'pending');
        const tx = (typeof _transactions !== 'undefined' && _transactions) || [];
        const projects = (typeof pjProjects !== 'undefined' && pjProjects) || [];
        const pt = (typeof pjTotals !== 'undefined' && pjTotals) || {};
        return { S, I, accounts, debts, sales, tx, projects, pt };
    }

    /* ═══════════════ GEOMETRIE: piese → găleți pe material → un mesh pe material ═══════════════ */
    let buckets = {};
    let _m, _q, _e, _p, _s, _c;

    // UV-uri în unități de lume pe un box: 1 unitate = o repetare a texturii
    function worldBoxUV(g, w, h, d) {
        const uv = g.attributes.uv, dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
        for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0], uv.getY(k) * dims[f][1]); }
        return g;
    }
    function put(name, geo, color, x, y, z, rx = 0, ry = 0, rz = 0) {
        let g = geo.index ? geo.toNonIndexed() : geo;
        if (g !== geo) geo.dispose();
        _e.set(rx, ry, rz); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(1, 1, 1);
        _m.compose(_p, _q, _s); g.applyMatrix4(_m);
        _c.set(color);
        const n = g.attributes.position.count, arr = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
        (buckets[name] || (buckets[name] = [])).push(g);
    }
    // ajutoare: y = baza obiectului (nu centrul)
    const box = (m, col, x, y, z, w, h, d, ry = 0, world = true, rx = 0) => {
        const g = new THREE.BoxGeometry(w, h, d); if (world) worldBoxUV(g, w, h, d);
        put(m, g, col, x, y + h / 2, z, rx, ry);
    };
    // pe Pi (lite) aceleași obiecte, cu mai puține segmente pe curbe
    const Q = () => lite() ? { rb: 1, sw: 9, sh: 7, cs: 10, ts: 16, tr: 6, cap: 2 } : { rb: 2, sw: 16, sh: 12, cs: 18, ts: 32, tr: 10, cap: 4 };
    const rbox = (m, col, x, y, z, w, h, d, r = 0.04, ry = 0, rx = 0) => put(m, new RoundedBox(w, h, d, Q().rb, Math.min(r, w / 2, h / 2, d / 2)), col, x, y + h / 2, z, rx, ry);
    const cyl = (m, col, x, y, z, r, h, rx = 0, rz = 0, seg = 18, rTop = null) => put(m, new THREE.CylinderGeometry(rTop ?? r, r, h, lite() ? Math.min(seg, Q().cs) : seg), col, x, y + (rx || rz ? 0 : h / 2), z, rx, 0, rz);
    const sph = (m, col, x, y, z, r, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => { const g = new THREE.SphereGeometry(r, Q().sw, Q().sh); g.scale(sx, sy, sz); put(m, g, col, x, y, z, rx, ry, rz); };
    const capsule = (m, col, x, y, z, r, len, rx = 0, ry = 0, rz = 0) => put(m, new THREE.CapsuleGeometry(r, len, Q().cap, Q().cs - 6), col, x, y, z, rx, ry, rz);
    const torus = (m, col, x, y, z, R, r, rx = Math.PI / 2) => put(m, new THREE.TorusGeometry(R, r, Q().tr, Q().ts), col, x, y, z, rx);
    const decal = (m, x, z, w, d, y = 0.065, col = '#ffffff', ry = 0) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); put(m, g, col, x, y, z, 0, ry); };
    // un ecran din atlas (4 × 2 celule); plane-ul privește spre +Z (spre cameră)
    const screen = (x, y, z, w, h, cell, rx = -0.25, ry = 0) => {
        const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, cu = cell % 4, cv = Math.floor(cell / 4);
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (cu + uv.getX(i)) / 4, 1 - (cv + 1 - uv.getY(i)) / 2);
        put('screens', g, '#ffffff', x, y, z, rx, ry);
    };
    const tube = (m, col, pts, r = 0.03) => put(m, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2]))), 40, r, 6), col, 0, 0, 0);

    function bake() {
        const out = new THREE.Group();
        for (const [name, list] of Object.entries(buckets)) {
            if (!list.length || !M[name]) continue;
            const mesh = new THREE.Mesh(BGU.mergeGeometries(list), M[name]);
            list.forEach(g => g.dispose());
            mesh.matrixAutoUpdate = false; mesh.updateMatrix();
            if (name === 'pool' || name === 'shadow') mesh.renderOrder = 2;
            out.add(mesh);
        }
        buckets = {};
        return out;
    }

    /* ═══════════════ CORPUL, PODELELE, PEREȚII ═══════════════ */
    function hullMesh() {
        const sh = new THREE.Shape();
        const pts = [];
        for (let r = 1; r <= 25; r++) pts.push([hullHalf(r), r - CZ + 0.5]);
        sh.moveTo(0, -(1 - CZ - 0.4));
        pts.forEach(([x, z]) => sh.lineTo(x, -z));
        sh.lineTo(hullHalf(25) - 1.2, -(26.2 - CZ));
        sh.lineTo(-(hullHalf(25) - 1.2), -(26.2 - CZ));
        for (let i = pts.length - 1; i >= 0; i--) sh.lineTo(-pts[i][0], -pts[i][1]);
        const geo = new THREE.ExtrudeGeometry(sh, { depth: 1.0, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.35, bevelSegments: 3, curveSegments: 6 });
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, -1.3, 0);   // cu tot cu teșitură, puntea iese la y = 0
        const m = new THREE.Mesh(geo, M.hull);
        m.matrixAutoUpdate = false; m.updateMatrix();
        return m;
    }

    function floorsAndWalls(mood) {
        // podeaua fiecărei camere: o placă, textura se repetă pe dale (UV de lume)
        for (const o of [...Object.values(ROOMS), ...EXTRA]) {
            const w = o.c1 - o.c0 + 1, d = o.r1 - o.r0 + 1;
            box(o.floor, '#ffffff', (X(o.c0) + X(o.c1)) / 2, 0, (Z(o.r0) + Z(o.r1)) / 2, w, 0.06, d);
        }
        // covor roșu pe coridor + luminițe de pistă pe margini
        box('rugRun', '#ffffff', 0, 0.06, Z(12), 0.9, 0.012, 13);
        for (let r = 6; r <= 18; r++) { box('mood', '#fff', -0.62, 0.062, Z(r), 0.05, 0.012, 0.16); box('mood', '#fff', 0.62, 0.062, Z(r), 0.05, 0.012, 0.16); }

        // pereți subțiri pe marginile podelei: înalți la nord/est/vest, joși la sud (ca să se vadă înăuntru)
        const posts = new Set();
        const H = 0.95, LOW = 0.32, TH = 0.18;
        for (let r = 0; r < MH; r++) for (let c = 0; c < MW; c++) {
            if (at(c, r) !== FLOOR) continue;
            const x = X(c), z = Z(r);
            const edges = [[0, -1, 'n'], [0, 1, 's'], [1, 0, 'e'], [-1, 0, 'w']];
            for (const [dc, dr, side] of edges) {
                if (at(c + dc, r + dr) === FLOOR) continue;
                const h = side === 's' ? LOW : H;
                if (side === 'n' || side === 's') {
                    const zz = z + dr * (0.5 + TH / 2);
                    box('wall', '#ffffff', x, 0, zz, 1, h, TH);
                    box('metal', '#8d939e', x, h, zz, 1.0, 0.035, TH + 0.04);
                    if (side === 'n' && (c % 2 === 0)) box('mood', '#fff', x, 0.62, zz + TH / 2 + 0.005, 0.55, 0.035, 0.01);
                    posts.add(`${(x - 0.5).toFixed(2)},${zz.toFixed(2)},${h}`); posts.add(`${(x + 0.5).toFixed(2)},${zz.toFixed(2)},${h}`);
                } else {
                    const xx = x + dc * (0.5 + TH / 2);
                    box('wall', '#ffffff', xx, 0, z, TH, H, 1);
                    box('metal', '#8d939e', xx, H, z, TH + 0.04, 0.035, 1.0);
                    posts.add(`${xx.toFixed(2)},${(z - 0.5).toFixed(2)},${H}`); posts.add(`${xx.toFixed(2)},${(z + 0.5).toFixed(2)},${H}`);
                }
            }
        }
        // stâlpi la îmbinări: dau ritm pereților
        for (const k of posts) {
            const [x, z, h] = k.split(',').map(Number);
            rbox('device', '#3f444e', x, 0, z, 0.26, h + 0.06, 0.26, 0.05);
        }
        // detalii pe puntea exterioară (dalele de corp dintre pereți)
        for (let r = 0; r < MH; r++) for (let c = 0; c < MW; c++) {
            if (at(c, r) !== HULL) continue;
            const hsh = ((c * 928371) ^ (r * 12377)) >>> 0, x = X(c), z = Z(r);
            const nearFloor = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => at(c + a, r + b) === FLOOR);
            if (nearFloor) continue;
            if (hsh % 5 === 0) { rbox('device', '#4a4f59', x, 0, z, 0.55, 0.22, 0.45, 0.05); box('glow', hsh % 2 ? '#52d88a' : '#ffd166', x + 0.15, 0.22, z + 0.1, 0.07, 0.015, 0.07); }
            else if (hsh % 7 === 0) { cyl('metal', '#6b7280', x, 0.12, z, 0.1, 1, 0, Math.PI / 2); cyl('metal', '#9aa0ab', x, 0.12, z, 0.13, 0.08, 0, Math.PI / 2); }
            else if (hsh % 11 === 0) { box('device', '#30343c', x, 0, z, 0.6, 0.05, 0.6); for (let k = 0; k < 4; k++) box('paint', '#15171b', x, 0.05, z - 0.21 + k * 0.14, 0.5, 0.01, 0.05); }
        }
    }

    /* ═══════════════ OBIECTE DETALIATE ═══════════════ */
    function shadowUnder(x, z, w, d) { decal('shadow', x, z, w * 1.5, d * 1.5, 0.063); }
    function pool(x, z, r, col) { decal('pool', x, z, r * 2, r * 2, 0.064, col); }

    function consoleAt(c, r, cell, scr = '#48cae4') {
        block(c, r);
        const x = X(c), z = Z(r) - 0.08;
        shadowUnder(x, z, 0.9, 0.6);
        rbox('device', '#5a616f', x, 0.06, z - 0.05, 0.86, 0.6, 0.52, 0.06);
        rbox('device', '#454b57', x, 0.66, z + 0.02, 0.9, 0.06, 0.44, 0.03);
        rbox('paint', '#22252c', x, 0.72, z + 0.08, 0.58, 0.025, 0.2, 0.01);                 // tastatura
        for (let i = 0; i < 6; i++) box('paint', '#3a3f4a', x - 0.23 + i * 0.09, 0.745, z + 0.08, 0.06, 0.01, 0.14);
        rbox('paint', '#1b1d22', x, 0.72, z - 0.15, 0.68, 0.42, 0.05, 0.02, 0, -0.22);        // rama monitorului
        screen(x, 0.93, z - 0.115, 0.6, 0.34, cell, -0.22);
        [['#ef476f', -0.3], ['#ffd166', -0.22], ['#52d88a', -0.14]].forEach(([col, dx]) => box('glow', col, x + dx, 0.4, z + 0.215, 0.05, 0.05, 0.01));
        pool(x, z + 0.55, 0.65, scr);
    }
    function plantAt(c, r, big = false) {
        block(c, r);
        const x = X(c), z = Z(r), s = big ? 1.3 : 1;
        shadowUnder(x, z, 0.5, 0.5);
        cyl('paint', '#b5653a', x, 0.06, z, 0.2 * s, 0.32 * s, 0, 0, 16, 0.24 * s);
        cyl('paint', '#3a2414', x, 0.06 + 0.31 * s, z, 0.22 * s, 0.02);
        for (let i = 0; i < 9; i++) {
            const a = i / 9 * Math.PI * 2, tilt = 0.5 + (i % 3) * 0.25;
            sph('paint', ['#2d6a4f', '#40916c', '#52b788'][i % 3], x + Math.cos(a) * 0.12 * s, 0.55 * s + (i % 3) * 0.08, z + Math.sin(a) * 0.12 * s, 0.17 * s, 0.35, 1, 0.12, 0, -a, tilt);
        }
    }
    function lockerAt(c, r, col) {
        block(c, r);
        const x = X(c), z = Z(r) - 0.22;
        shadowUnder(x, z, 0.85, 0.5);
        rbox('locker', col, x, 0.06, z, 0.84, 1.42, 0.46, 0.04);
        rbox('metal', '#c9ccd3', x - 0.08, 0.7, z + 0.24, 0.03, 0.18, 0.03, 0.01); rbox('metal', '#c9ccd3', x + 0.08, 0.7, z + 0.24, 0.03, 0.18, 0.03, 0.01);
        box('glow', '#9aa3b5', x, 1.34, z + 0.235, 0.3, 0.06, 0.005);
    }
    function shelfAt(c, r, R) {
        block(c, r);
        const x = X(c), z = Z(r) - 0.22;
        shadowUnder(x, z, 0.9, 0.45);
        for (const dx of [-0.42, 0.42]) box('metal', '#5b606b', x + dx, 0.06, z, 0.04, 1.4, 0.42);
        for (let j = 0; j < 4; j++) {
            box('woodf', '#ffffff', x, 0.12 + j * 0.42, z, 0.86, 0.04, 0.42);
            if (j === 3) continue;
            let px = x - 0.36;
            while (px < x + 0.34) {
                const w = 0.04 + R() * 0.07, h = 0.2 + R() * 0.16;
                if (R() < .18) { rbox('crateMetal', '#ffffff', px + 0.09, 0.16 + j * 0.42, z, 0.18, 0.18, 0.3, 0.02); px += 0.22; continue; }
                box('paint', ['#457b9d', '#e76f51', '#e9c46a', '#2a9d8f', '#f1faee', '#6d597a', '#bc4749'][(R() * 7) | 0], px + w / 2, 0.16 + j * 0.42, z, w, h, 0.28, (R() - .5) * 0.15);
                px += w + 0.01;
            }
        }
    }
    function crateAt(x, y, z, s, R, ry) {
        const metal = R() < .4;
        box(metal ? 'crateMetal' : 'crateWood', '#ffffff', x, y, z, s, s, s, ry, false);
    }
    function barrelAt(x, z, col, label = false) {
        shadowUnder(x, z, 0.6, 0.6);
        cyl('paint', col, x, 0.06, z, 0.27, 0.78);
        for (const y of [0.2, 0.6]) cyl('metal', '#3a3f4a', x, 0.06 + y, z, 0.285, 0.04);
        cyl('metal', '#9aa0ab', x, 0.84, z, 0.24, 0.02);
        cyl('metal', '#5b606b', x + 0.1, 0.86, z, 0.04, 0.03);
        if (label) box('glow', '#f2c14e', x, 0.42, z + 0.275, 0.22, 0.12, 0.005);
    }

    function props(d, mood) {
        const R = (() => { let s = 7; return () => (s = (s * 9301 + 49297) % 233280) / 233280; })();

        /* ── PUNTEA ── */
        consoleAt(8, 2, 0); consoleAt(10, 2, 3); consoleAt(11, 2, 7); consoleAt(13, 2, 2);
        consoleAt(14, 3, 1);
        decal('rugRed', X(10.5), Z(4), 4, 3, 0.066);
        block(10, 4);   // scaunul căpitanului
        shadowUnder(X(10), Z(4), 0.6, 0.6);
        cyl('metal', '#9aa0ab', X(10), 0.07, Z(4), 0.22, 0.04); cyl('metal', '#5b606b', X(10), 0.07, Z(4), 0.05, 0.32);
        rbox('paint', '#a4161a', X(10), 0.38, Z(4), 0.56, 0.12, 0.52, 0.05);
        rbox('paint', '#c1121f', X(10), 0.48, Z(4) - 0.24, 0.56, 0.62, 0.1, 0.05);
        rbox('paint', '#2b2e35', X(10) - 0.3, 0.48, Z(4), 0.07, 0.07, 0.42, 0.03); rbox('paint', '#2b2e35', X(10) + 0.3, 0.48, Z(4), 0.07, 0.07, 0.42, 0.03);
        block(8, 4);    // masa holografică
        shadowUnder(X(8), Z(4), 1, 1);
        cyl('device', '#3a3f4a', X(8), 0.06, Z(4), 0.42, 0.5, 0, 0, 24, 0.36);
        torus('metal', '#9aa0ab', X(8), 0.56, Z(4), 0.42, 0.03);
        cyl('glow', '#48cae4', X(8), 0.56, Z(4), 0.36, 0.02, 0, 0, 24);
        pool(X(8), Z(4), 1.1, '#48cae4');
        plantAt(7, 5); plantAt(14, 5);
        // ecranul mare e dinamic (bigScreen)

        /* ── SEIFUL: dulăpioare = conturi ── */
        const accs = d.accounts.slice(0, 6);
        for (let c = 3; c <= 8; c++) {
            const a = accs[c - 3];
            if (a) lockerAt(c, 7, hex(a.color) || '#ffd166'); else shelfAt(c, 7, R);
        }
        block(7, 11, 2, 1);   // seiful mare
        shadowUnder(X(7.5), Z(11), 1.8, 1);
        rbox('device', '#56606e', X(7.5), 0.06, Z(11) - 0.05, 1.7, 1.15, 0.9, 0.08);
        rbox('metal', '#aeb4bf', X(7.5), 0.25, Z(11) + 0.4, 1.3, 0.8, 0.05, 0.03);
        cyl('metal', '#e0e3e8', X(7.5) - 0.15, 0.65, Z(11) + 0.46, 0.18, 0.06, Math.PI / 2);
        for (let k = 0; k < 4; k++) cyl('metal', '#5b606b', X(7.5) - 0.15 + Math.cos(k * Math.PI / 2) * 0.13, 0.65 + Math.sin(k * Math.PI / 2) * 0.13, Z(11) + 0.5, 0.025, 0.06, Math.PI / 2);
        box('glow', '#52d88a', X(7.5) + 0.45, 0.75, Z(11) + 0.46, 0.18, 0.12, 0.005);
        const gold = Math.max(1, Math.min(12, Math.ceil((d.S.total || 0) / 400)));
        block(6, 11);
        shadowUnder(X(6), Z(11), 0.8, 0.6);
        for (let i = 0; i < gold; i++) {
            const lvl = i < 6 ? 0 : i < 10 ? 1 : 2, k = i - [0, 6, 10][lvl];
            rbox('gold', '#e9b949', X(6) - 0.26 + (k % 3) * 0.26 + lvl * 0.06, 0.06 + lvl * 0.1, Z(11) - 0.1 + Math.floor(k / 3) * 0.2, 0.22, 0.1, 0.18, 0.02);
        }
        block(3, 11, 2, 1);   // biroul casierului
        shadowUnder(X(3.5), Z(11), 1.8, 0.8);
        rbox('woodf', '#ffffff', X(3.5), 0.55, Z(11), 1.7, 0.06, 0.7, 0.02);
        for (const dx of [-0.78, 0.78]) for (const dz of [-0.28, 0.28]) box('metal', '#3a3f4a', X(3.5) + dx, 0.06, Z(11) + dz, 0.05, 0.5, 0.05);
        box('paint', '#cfd3c8', X(3.5) + 0.1, 0.61, Z(11), 0.42, 0.01, 0.3, 0.15);
        cyl('metal', '#2b2e35', X(3) - 0.35, 0.61, Z(11) - 0.18, 0.08, 0.02); cyl('metal', '#2b2e35', X(3) - 0.35, 0.61, Z(11) - 0.18, 0.015, 0.4);
        cyl('paint', '#264653', X(3) - 0.35, 0.95, Z(11) - 0.18, 0.13, 0.12, 0, 0, 16, 0.06); sph('glow', '#ffe3a3', X(3) - 0.35, 0.94, Z(11) - 0.18, 0.05);
        pool(X(3) - 0.3, Z(11), 0.8, '#ffd166');
        cyl('paint', '#ffffff', X(4) + 0.3, 0.61, Z(11) - 0.1, 0.05, 0.09);
        decal('rugBlue', X(5), Z(8.8), 2.6, 1.8, 0.066);
        plantAt(8, 10);

        /* ── CALA: o ladă pe bucată de stoc ── */
        const units = Math.min(12, d.I.units_in_stock || 0);
        const spots = []; for (let r = 8; r <= 9; r++) for (let c = 15; c <= 18; c++) spots.push([c, r]);
        for (let i = 0; i < units; i++) {
            const [c, r] = spots[i % 8], lvl = i < 8 ? 0 : 1;
            block(c, r);
            if (!lvl) shadowUnder(X(c), Z(r), 0.8, 0.8);
            const s = lvl ? 0.55 : 0.74;
            crateAt(X(c) + (R() - .5) * 0.06, 0.06 + lvl * 0.74, Z(r) + (R() - .5) * 0.06, s, R, (R() - .5) * 0.35);
        }
        for (let c = 15; c <= 18; c++) shelfAt(c, 7, R);
        block(13, 7); barrelAt(X(13), Z(7) - 0.05, '#2a6f97');
        block(14, 7); barrelAt(X(14), Z(7) - 0.05, '#9c6644', true);
        block(16, 11, 2, 1);   // stivuitorul
        const fx = X(16.5), fz = Z(11);
        shadowUnder(fx, fz, 1.5, 0.9);
        rbox('paint', '#ffb703', fx - 0.15, 0.2, fz, 1.1, 0.42, 0.72, 0.08);
        rbox('paint', '#22252c', fx - 0.35, 0.62, fz, 0.42, 0.14, 0.5, 0.04);
        for (const dz of [-0.28, 0.28]) box('metal', '#5b606b', fx + 0.36, 0.1, fz + dz, 0.06, 1.25, 0.06);
        box('metal', '#5b606b', fx + 0.36, 1.3, fz, 0.06, 0.06, 0.62);
        for (const dz of [-0.2, 0.2]) box('metal', '#9aa0ab', fx + 0.62, 0.1, fz + dz, 0.5, 0.04, 0.08);
        for (const dx of [-0.5, 0.2]) for (const dz of [-0.36, 0.36]) cyl('paint', '#1b1d22', fx + dx, 0.2, fz + dz, 0.15, 0.1, Math.PI / 2);
        block(14, 11);   // pisica navei, adormită
        shadowUnder(X(14), Z(11), 0.5, 0.4);
        sph('paint', '#f4a261', X(14), 0.17, Z(11), 0.2, 1.15, 0.6, 0.8);
        sph('paint', '#f4a261', X(14) - 0.2, 0.2, Z(11) + 0.04, 0.11);
        for (const dz of [-0.06, 0.06]) put('paint', new THREE.ConeGeometry(0.035, 0.08, 8), '#e07a34', X(14) - 0.24, 0.32, Z(11) + 0.04 + dz, 0, 0, 0);
        capsule('paint', '#e07a34', X(14) + 0.12, 0.1, Z(11) + 0.15, 0.035, 0.22, Math.PI / 2, 0.6);
        for (let k = 0; k < 3; k++) box('paint', '#d97b2b', X(14) - 0.06 + k * 0.09, 0.27, Z(11), 0.02, 0.01, 0.25);

        /* ── DOCUL: navete andocate afară ── */
        d.sales.slice(0, 4).forEach((s, i) => {
            const x = X(0.2), z = Z(13 + i * 1.3), yb = -0.35;
            capsule('paint', '#e9ecef', x, yb, z, 0.2, 0.7, 0, 0, Math.PI / 2);
            sph('glass', '#9fd8ff', x + 0.32, yb + 0.06, z, 0.14, 1.2, 0.8, 1);
            box('paint', '#8d99ae', x - 0.1, yb - 0.05, z, 0.4, 0.04, 0.9);
            cyl('metal', '#5b606b', x - 0.5, yb, z, 0.12, 0.14, 0, Math.PI / 2);
            box('mood', '#fff', x - 0.58, yb, z, 0.03, 0.12, 0.12);
            box('metal', '#6b7280', x + 0.65, yb + 0.1, z, 0.6, 0.06, 0.08);
        });
        rbox('metal', '#aeb4bf', X(2) + 0.35, 0.06, Z(15), 0.15, 0.9, 1.1, 0.04);
        box('mood', '#fff', X(2) + 0.43, 0.6, Z(15), 0.01, 0.08, 0.7);
        torus('paint', '#c9a227', X(5.5), 0.075, Z(15), 1.25, 0.04, Math.PI / 2);
        torus('paint', '#c9a227', X(5.5), 0.075, Z(15), 1.05, 0.02, Math.PI / 2);
        box('paint', '#c9a227', X(5.5) - 0.32, 0.066, Z(15), 0.12, 0.012, 0.9); box('paint', '#c9a227', X(5.5) + 0.32, 0.066, Z(15), 0.12, 0.012, 0.9); box('paint', '#c9a227', X(5.5), 0.066, Z(15), 0.6, 0.012, 0.12);
        for (const c of [3, 4]) {   // costume pe cuier
            block(c, 13);
            const x = X(c), z = Z(13) - 0.25;
            box('metal', '#5b606b', x, 0.06, z, 0.04, 1.3, 0.04); box('metal', '#5b606b', x, 1.32, z, 0.6, 0.03, 0.04);
            capsule('paint', '#e9ecef', x, 0.75, z + 0.05, 0.16, 0.35);
            sph('paint', '#eceef4', x, 1.17, z + 0.05, 0.17); sph('glow', '#48cae4', x, 1.17, z + 0.15, 0.1, 1.3, 0.8, 0.5);
        }
        block(8, 13);
        for (const [dx, col, h] of [[-0.14, '#d62828', 0.55], [0.16, '#f77f00', 0.45]]) { cyl('paint', col, X(8) + dx, 0.06, Z(13) - 0.1, 0.14, h); cyl('metal', '#3a3f4a', X(8) + dx, 0.06 + h, Z(13) - 0.1, 0.05, 0.06); }
        for (const c0 of [3, 6]) {   // bănci
            block(c0, 17, 2, 1);
            const x = X(c0 + 0.5), z = Z(17) + 0.1;
            shadowUnder(x, z, 1.7, 0.5);
            rbox('paint', '#457b9d', x, 0.32, z, 1.7, 0.1, 0.45, 0.04);
            rbox('paint', '#3a6a8a', x, 0.42, z + 0.2, 1.7, 0.4, 0.08, 0.03);
            for (const dx of [-0.7, 0.7]) box('metal', '#3a3f4a', x + dx, 0.06, z, 0.06, 0.26, 0.4);
        }
        consoleAt(8, 17, 4, '#ade8f4');

        /* ── RADIOUL ── */
        for (const c of [14, 15, 16]) {
            block(c, 13);
            const x = X(c), z = Z(13) - 0.15;
            shadowUnder(x, z, 0.9, 0.7);
            rbox('device', '#3a3f4a', x, 0.06, z, 0.86, 1.55, 0.6, 0.04);
            for (let j = 0; j < 7; j++) {
                rbox('paint', '#1b1d22', x, 0.2 + j * 0.19, z + 0.3, 0.72, 0.14, 0.02, 0.01);
                for (let i = 0; i < 4; i++) box('glow', ['#52d88a', '#48cae4', '#52d88a', '#ffd166', '#ef476f'][(i + j + c) % 5], x - 0.28 + i * 0.07, 0.25 + j * 0.19, z + 0.315, 0.035, 0.035, 0.005);
            }
        }
        block(18, 14);
        shadowUnder(X(18), Z(14), 0.6, 0.6);
        cyl('metal', '#5b606b', X(18), 0.06, Z(14), 0.2, 0.12); cyl('metal', '#9aa0ab', X(18), 0.18, Z(14), 0.05, 1.2);
        consoleAt(13, 17, 5, '#ef476f');
        block(15, 16, 2, 1);   // biroul cu microfon
        const dx = X(15.5), dz = Z(16);
        shadowUnder(dx, dz, 1.8, 0.8);
        rbox('woodf', '#ffffff', dx, 0.55, dz, 1.7, 0.06, 0.7, 0.02);
        for (const a of [-0.78, 0.78]) for (const b of [-0.28, 0.28]) box('metal', '#3a3f4a', dx + a, 0.06, dz + b, 0.05, 0.5, 0.05);
        cyl('metal', '#2b2e35', dx + 0.4, 0.61, dz, 0.07, 0.02); cyl('metal', '#2b2e35', dx + 0.4, 0.61, dz, 0.015, 0.28); sph('paint', '#5a6070', dx + 0.4, 0.92, dz, 0.05, 1, 1.4, 1);
        put('paint', new THREE.TorusGeometry(0.12, 0.02, 8, 20, Math.PI), '#2a9d8f', dx - 0.3, 0.64, dz + 0.05, -Math.PI / 2, 0, 0);
        rbox('paint', '#1b1d22', dx - 0.2, 0.61, dz - 0.22, 0.6, 0.36, 0.04, 0.02);
        screen(dx - 0.2, 0.8, dz - 0.195, 0.54, 0.3, 4, 0);
        const owed = d.debts.filter(x => x.direction === 'owed_to_me').reduce((a, x) => a + (+x.amount || 0), 0);
        const owe = d.debts.filter(x => x.direction === 'i_owe').reduce((a, x) => a + (+x.amount || 0), 0);
        const mx = Math.max(1, owed, owe);
        for (const [c, v, col] of [[17, owed, '#52d88a'], [18, owe, '#ef476f']]) {
            block(c, 13);
            const x = X(c) + (c === 17 ? 0.18 : -0.18), z = Z(13) - 0.3;
            rbox('device', '#2b2e35', x, 0.06, z, 0.3, 1.2, 0.2, 0.04);
            box('paint', '#06111f', x, 0.16, z + 0.105, 0.2, 1.0, 0.01);
            box('glow', col, x, 0.17, z + 0.11, 0.16, Math.max(0.04, 0.96 * v / mx), 0.005);
        }
        decal('rugPlum', X(15.5), Z(16.4), 3, 1.8, 0.066);
        plantAt(18, 17);
        tube('paint', '#e63946', [[X(14), 0.07, Z(13) + 0.2], [X(14.3), 0.07, Z(14.5)], [X(15), 0.07, Z(15.6)], [X(15.3), 0.07, Z(16)]]);
        tube('paint', '#457b9d', [[X(15), 0.07, Z(13) + 0.2], [X(15.6), 0.07, Z(14.2)], [X(16.2), 0.07, Z(15.3)], [X(16), 0.07, Z(16)]]);

        /* ── SALA MOTOARELOR: 4 locuri de reactor ── */
        const ps = d.projects.filter(p => (p.status || 'activ') !== 'inchis').slice(0, 4);
        [5, 8, 13, 16].forEach((c, i) => {
            const x = X(c + 0.5), z = Z(20.5), p = ps[i];
            block(c, 20, 2, 2);
            shadowUnder(x, z, 1.9, 1.9);
            cyl('device', '#3a3f4a', x, 0.06, z, 0.95, 0.22, 0, 0, 32);
            torus('metal', '#9aa0ab', x, 0.3, z, 0.82, 0.05);
            cyl('device', '#2b2e35', x, 0.28, z, 0.62, 0.18, 0, 0, 32);
            for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; rbox('metal', '#6b7280', x + Math.cos(a) * 0.7, 0.3, z + Math.sin(a) * 0.7, 0.14, 1.0, 0.14, 0.03, -a); }
            torus('metal', '#9aa0ab', x, 1.3, z, 0.72, 0.05);
            cyl('glass', p ? (hex(p.color) || mood) : '#5b606b', x, 0.46, z, 0.42, 0.84, 0, 0, 24);
            if (!p) sph('paint', '#3a3f4a', x, 0.88, z, 0.25);
            else pool(x, z, 1.6, hex(p.color) || mood);
        });
        for (const c of [4, 17]) {   // generatoare
            block(c, 19);
            const x = X(c), z = Z(19) - 0.1;
            shadowUnder(x, z, 0.9, 0.7);
            rbox('device', '#6c757d', x, 0.06, z, 0.86, 1.25, 0.62, 0.05);
            box('paint', '#f2c14e', x, 0.62, z + 0.315, 0.86, 0.1, 0.005);
            cyl('glow', '#52d88a', x - 0.2, 0.95, z + 0.31, 0.08, 0.01, Math.PI / 2);
            cyl('metal', '#9aa0ab', x + 0.2, 0.95, z + 0.31, 0.09, 0.02, Math.PI / 2);
            cyl('metal', '#5b606b', x, 1.31, z, 0.08, 0.5);
        }
        consoleAt(7, 19, 6, '#f77f00'); consoleAt(14, 19, 1, '#f77f00');
        cyl('device', '#4a505b', 0, 0.22, Z(22.3), 0.1, 13.6, 0, Math.PI / 2);   // țeavă mată (metalul lucios făcea o linie albă)
        for (let k = -6; k <= 6; k += 2) cyl('device', '#6b7280', k, 0.22, Z(22.3), 0.14, 0.08, 0, Math.PI / 2);
        for (const [c, l] of [[4, true], [17, true], [16, false]]) { block(c, 23); barrelAt(X(c), Z(23), '#3a5a40', l); }
        block(6, 23, 2, 1);   // banc de lucru
        const wx = X(6.5), wz = Z(23);
        shadowUnder(wx, wz, 1.8, 0.8);
        rbox('woodf', '#ffffff', wx, 0.58, wz, 1.7, 0.07, 0.7, 0.02);
        for (const a of [-0.78, 0.78]) for (const b of [-0.28, 0.28]) box('metal', '#3a3f4a', wx + a, 0.06, wz + b, 0.06, 0.52, 0.06);
        rbox('paint', '#c1121f', wx - 0.4, 0.65, wz, 0.5, 0.22, 0.28, 0.03); box('metal', '#9aa0ab', wx - 0.4, 0.87, wz, 0.3, 0.03, 0.04);
        box('metal', '#ced4da', wx + 0.3, 0.66, wz, 0.42, 0.02, 0.06, 0.4); cyl('metal', '#ced4da', wx + 0.52, 0.665, wz - 0.08, 0.05, 0.02);
        plantAt(15, 23, true);
        for (let i = 0; i < 28; i++) box('paint', i % 2 ? '#f2c14e' : '#1d1b22', X(4) - 0.45 + i * 0.5, 0.062, Z(23) + 0.42, 0.5, 0.006, 0.12);

        /* ── CORIDORUL ── */
        for (const [r, side] of [[8, -1], [12, 1], [17, -1]]) pool(side * 0.3, Z(r), 0.7, '#ffe3a3');

        /* ── MOTOARELE de sub navă ── */
        for (const x of [-4.5, 0, 4.5]) {
            cyl('device', '#3a3f4a', x, -0.6, Z(25.4), 0.62, 1.1, Math.PI / 2);
            torus('metal', '#9aa0ab', x, -0.6, Z(25.95), 0.62, 0.06, 0);
            torus('metal', '#6b7280', x, -0.6, Z(25.4), 0.65, 0.05, 0);
        }
        // antene și panouri solare pe umerii navei
        for (const s of [-1, 1]) {
            box('metal', '#5b606b', s * 5.6, 0, Z(3), 0.05, 1.3, 0.05); sph('glow', '#ef476f', s * 5.6, 1.33, Z(3), 0.05);
            for (let k = 0; k < 3; k++) { box('paint', '#1d3557', s * (3.9 + k * 0.62), 0.02, Z(4.5), 0.56, 0.02, 0.9); for (let j = 0; j < 3; j++) box('glow', '#2a4a7a', s * (3.9 + k * 0.62), 0.04, Z(4.5) - 0.3 + j * 0.3, 0.5, 0.005, 0.02); }
        }
    }

    /* ═══════════════ PIESE ANIMATE ═══════════════ */
    function buildDynamic(d, mood) {
        const g = new THREE.Group();
        flames = []; cores = []; spinners = [];
        const ps = d.projects.filter(p => (p.status || 'activ') !== 'inchis').slice(0, 4);
        const maxH = Math.max(1, ...ps.map(p => p.stats?.hours || 0));
        const cone = new THREE.ConeGeometry(0.5, 1, 20, 1, true);
        [-4.5, 0, 4.5].forEach((x, i) => {
            const p = ps[i];
            const len = 1.4 + (p ? 2.6 * (p.stats?.hours || 0) / maxH : 0.3);
            for (const [scale, col, op] of [[1, hex(p?.color) || mood, 0.7], [0.5, '#ffffff', 0.55]]) {
                const f = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
                f.rotation.x = -Math.PI / 2;
                f.userData = { len: len * (scale === 1 ? 1 : 0.5), w: 1.1 * scale, seed: i * 1.7 + scale };
                f.scale.set(f.userData.w, f.userData.len, f.userData.w);
                f.position.set(x, -0.6, Z(25.95) + f.userData.len / 2);
                g.add(f); flames.push(f);
            }
        });
        ps.forEach((p, i) => {
            const c = [5, 8, 13, 16][i];
            const col = hex(p.color) || mood;
            const core = new THREE.Mesh(new THREE.SphereGeometry(0.26, 24, 16), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
            core.position.set(X(c + 0.5), 0.88, Z(20.5)); core.userData = { seed: i, base: 1 };
            g.add(core); cores.push(core);
            const halo = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
            halo.position.copy(core.position); halo.userData = { seed: i, base: 1 };
            g.add(halo); cores.push(halo);
        });
        // hologramă: o planetă cu inel, din linii
        holo = new THREE.Group();
        holo.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 2), new THREE.MeshBasicMaterial({ color: '#7fe3ff', wireframe: true, transparent: true, opacity: 0.75, toneMapped: false })));
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.008, 6, 48), new THREE.MeshBasicMaterial({ color: '#ade8f4', transparent: true, opacity: 0.8, toneMapped: false }));
        ring.rotation.x = 1.2; holo.add(ring);
        holo.position.set(X(8), 1.05, Z(4)); holo.userData.spin = 0.6;
        g.add(holo); spinners.push(holo);
        // antena parabolică a radioului se rotește încet
        const dishPivot = new THREE.Group();
        const dish = new THREE.Mesh(new THREE.SphereGeometry(0.45, 20, 8, 0, Math.PI * 2, 0, Math.PI / 3.2), M.dish);
        dish.rotation.x = Math.PI * 0.72;
        dishPivot.add(dish);
        const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 6), M.dish); feed.position.set(0, -0.12, 0.2); feed.rotation.x = 0.9; dishPivot.add(feed);
        dishPivot.position.set(X(18), 1.42, Z(14)); dishPivot.userData.spin = 0.3;
        g.add(dishPivot); spinners.push(dishPivot);
        g.add(bigScreen(d, mood));
        return g;
    }

    function bigScreen(d, mood) {
        const cv = document.createElement('canvas'); cv.width = 768; cv.height = 192;
        const x = cv.getContext('2d');
        const gr = x.createLinearGradient(0, 0, 0, 192); gr.addColorStop(0, '#0b1a33'); gr.addColorStop(1, '#050b18'); x.fillStyle = gr; x.fillRect(0, 0, 768, 192);
        x.strokeStyle = 'rgba(72,202,228,.12)'; for (let i = 0; i < 768; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 192); x.stroke(); }
        x.strokeStyle = mood; x.lineWidth = 6; x.strokeRect(8, 8, 752, 176);
        x.fillStyle = '#9aa3b5'; x.font = '600 28px "Instrument Sans", system-ui, sans-serif'; x.fillText('AVERE TOTALĂ', 36, 58);
        x.fillStyle = '#ffffff'; x.font = '600 82px "Instrument Sans", system-ui, sans-serif'; x.fillText(money(d.S.net_worth || 0), 32, 150);
        x.strokeStyle = '#52d88a'; x.lineWidth = 4; x.beginPath(); for (let i = 0; i <= 10; i++) x.lineTo(540 + i * 20, 130 - Math.sin(i * 0.7) * 14 - i * 5); x.stroke();
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
        const grp = new THREE.Group();
        const frame = new THREE.Mesh(new RoundedBox(4.5, 1.25, 0.12, 2, 0.05), M.paintSolid);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 1.08), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
        scr.position.z = 0.065;
        grp.add(frame, scr);
        grp.position.set(X(10.5), 1.45, Z(1) + 0.75); grp.rotation.x = -0.5;
        return grp;
    }

    /* ═══════════════ ECHIPAJUL: figurine rotunjite ═══════════════ */
    function makePerson(p, astro) {
        const grp = new THREE.Group();
        const merge = name => { const list = buckets[name] || []; buckets[name] = []; if (!list.length) return null; const geo = BGU.mergeGeometries(list); list.forEach(x => x.dispose()); return geo; };
        if (p.robot) {
            cyl('pp', p.suit, 0, 0.1, 0, 0.2, 0.4, 0, 0, 18, 0.17);
            torus('pp', p.dark, 0, 0.1, 0, 0.2, 0.04);
            rbox('pp', p.hair, 0, 0.55, 0, 0.42, 0.32, 0.34, 0.08);
            box('pp', '#0b132b', 0, 0.6, 0.171, 0.3, 0.17, 0.005);
            cyl('pp', p.dark, 0, 0.87, 0, 0.012, 0.16); sph('pg', '#ef476f', 0, 1.05, 0, 0.035);
            box('pg', p.skin, -0.07, 0.68, 0.175, 0.06, 0.04, 0.003); box('pg', p.skin, 0.07, 0.68, 0.175, 0.06, 0.04, 0.003); box('pg', p.skin, 0, 0.63, 0.175, 0.1, 0.015, 0.003);
            for (const s of [-1, 1]) capsule('pp', p.suit, s * 0.25, 0.35, 0, 0.04, 0.16, 0, 0, s * 0.3);
        } else {
            capsule('pp', p.suit, 0, 0.52, 0, 0.16, 0.2);                                   // trunchi
            cyl('pp', p.dark, 0, 0.36, 0, 0.165, 0.05);                                      // curea
            sph('pp', p.accent, 0.08, 0.6, 0.15, 0.025);                                     // insignă
            for (const s of [-1, 1]) { capsule('pp', p.suit, s * 0.2, 0.5, 0, 0.048, 0.2, 0, 0, s * 0.18); sph('pp', p.skin, s * 0.23, 0.35, 0.01, 0.05); }
            if (astro) {
                sph('pp', p.hair, 0, 0.9, 0, 0.23);
                rbox('pp', '#b9bdcc', 0, 0.38, -0.17, 0.26, 0.32, 0.12, 0.04);
                cyl('pp', '#9aa0ab', 0.12, 1.08, -0.05, 0.008, 0.14);
            } else {
                sph('pp', p.skin, 0, 0.9, 0, 0.18);
                sph('pp', p.hair, 0, 0.96, -0.025, 0.19, 1, 0.78, 1.02);
                for (const s of [-1, 1]) { sph('pp', '#16141f', s * 0.062, 0.91, 0.162, 0.024); sph('pp', '#ffffff', s * 0.062 + 0.008, 0.92, 0.18, 0.007); }
                sph('pp', '#d4846a', 0, 0.85, 0.172, 0.018, 1.6, 0.6, 0.5);
                if (p.style === 'cap') { cyl('pp', '#13233d', 0, 1.05, 0, 0.17, 0.08); box('pp', '#13233d', 0, 1.05, 0.14, 0.24, 0.02, 0.14); sph('pp', '#ffd166', 0, 1.11, 0.15, 0.025); }
                if (p.style === 'bun') sph('pp', p.hair, 0, 1.02, -0.17, 0.08);
                if (p.style === 'pigtails') for (const s of [-1, 1]) sph('pp', p.hair, s * 0.19, 0.9, -0.05, 0.07, 0.8, 1.3, 0.8);
                if (p.style === 'headset') { torus('pp', '#2b2e35', 0, 0.95, 0, 0.19, 0.015, 0); for (const s of [-1, 1]) sph('pp', '#2b2e35', s * 0.19, 0.9, 0, 0.045); }
                if (p.style === 'beanie') { sph('pp', '#c1121f', 0, 1.0, -0.01, 0.19, 1, 0.7, 1); sph('pp', '#c1121f', 0, 1.15, -0.02, 0.04); }
            }
        }
        const body = new THREE.Mesh(merge('pp'), M.paint);
        grp.add(body);
        const glowGeo = merge('pg');
        if (glowGeo) grp.add(new THREE.Mesh(glowGeo, M.glow));
        if (astro) {
            const visor = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 12, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.3, Math.PI * 0.32), M.mood);
            visor.position.set(0, 0.9, 0.035);
            grp.add(visor);
        }
        const legs = [];
        if (!p.robot) for (const s of [-1, 1]) {
            capsule('pl', p.dark, 0, -0.1, 0, 0.06, 0.12);
            rbox('pl', p.boots, 0, -0.27, 0.03, 0.12, 0.08, 0.18, 0.035);
            const pivot = new THREE.Group(); pivot.position.set(s * 0.085, 0.32, 0);
            pivot.add(new THREE.Mesh(merge('pl'), M.paint));
            grp.add(pivot); legs.push(pivot);
        }
        // umbră de contact sub figurină
        const sh = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), M.shadowSolo);
        sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; sh.renderOrder = 2;
        grp.add(sh);
        grp.scale.setScalar(1.05);
        return { grp, legs };
    }

    function spawnCrew(g) {
        walkers.forEach(w => w.grp.removeFromParent());
        walkers = [];
        for (const k of ROOM_ORDER) {
            const { grp, legs } = makePerson(CREW[k]);
            const [c, r] = ROOMS[k].crewAt;
            grp.position.set(X(c), 0.06, Z(r));
            g.add(grp);
            walkers.push({ grp, legs, home: k, path: [], wait: 1 + Math.random() * 3, phase: Math.random() * 6, speed: 0.9, kind: 'crew' });
        }
        const a = makePerson({ hair: '#d4d7df', skin: '#ffffff', suit: '#c3c7d0', dark: '#8f94a3', accent: '#ef476f', boots: '#5b6072' }, true);
        a.grp.position.set(X(10), 0.06, Z(7)); g.add(a.grp);
        walkers.push({ grp: a.grp, legs: a.legs, home: null, path: [], wait: 0.5, phase: 0, speed: 1.3, kind: 'astro' });
        const b = makePerson({ hair: '#ced4da', skin: '#48cae4', suit: '#adb5bd', dark: '#495057', accent: '#ffd166', boots: '#343a40', robot: true });
        b.grp.scale.setScalar(0.62); b.grp.position.set(X(11), 0.06, Z(8)); g.add(b.grp);
        walkers.push({ grp: b.grp, legs: [], home: null, path: [], wait: 0, phase: 0, speed: 0.7, kind: 'bot', dir: 1 });
    }

    function freeTileIn(room) {
        const o = ROOMS[room];
        for (let t = 0; t < 40; t++) {
            const c = o.c0 + Math.floor(Math.random() * (o.c1 - o.c0 + 1)), r = o.r0 + Math.floor(Math.random() * (o.r1 - o.r0 + 1));
            if (walkTile(c, r)) return [c, r];
        }
        return null;
    }
    const tileOf = v => [Math.round(v.x + CX - 0.5), Math.round(v.z + CZ - 0.5)];

    function updateWalkers(dt) {
        for (const w of walkers) {
            const p = w.grp.position;
            if (!w.path.length) {
                w.wait -= dt;
                if (w.wait <= 0) {
                    const [fc, fr] = tileOf(p);
                    let target = null;
                    if (w.kind === 'crew') target = freeTileIn(w.home);
                    else if (w.kind === 'astro') target = freeTileIn(ROOM_ORDER[Math.floor(Math.random() * ROOM_ORDER.length)]);
                    else { w.dir = -w.dir; target = [w.dir > 0 ? 11 : 10, w.dir > 0 ? 18 : 6]; }
                    if (target) w.path = findPath(fc, fr, target[0], target[1]);
                    w.wait = w.kind === 'bot' ? 1.5 : w.kind === 'astro' ? 3 + Math.random() * 4 : 2 + Math.random() * 5;
                }
            }
            let moving = false;
            if (w.path.length) {
                const [tx, tz] = w.path[0];
                const dx = tx - p.x, dz = tz - p.z, dist = Math.hypot(dx, dz), s = w.speed * dt;
                if (dist <= s) { p.x = tx; p.z = tz; w.path.shift(); }
                else { p.x += dx / dist * s; p.z += dz / dist * s; }
                let diff = Math.atan2(dx, dz) - w.grp.rotation.y;
                diff = Math.atan2(Math.sin(diff), Math.cos(diff));
                w.grp.rotation.y += diff * Math.min(1, dt * 10);
                moving = dist > 0.001;
            }
            w.phase += dt * (moving ? 9 : 2);
            const swing = moving ? Math.sin(w.phase) * 0.55 : 0;
            if (w.legs[0]) w.legs[0].rotation.x = swing;
            if (w.legs[1]) w.legs[1].rotation.x = -swing;
            p.y = 0.06 + (moving ? Math.abs(Math.sin(w.phase)) * 0.04 : Math.sin(w.phase) * 0.01);
        }
    }

    /* ═══════════════ SPAȚIUL: stele în shader, planetă texturată ═══════════════ */
    function stars() {
        const n = lite() ? 600 : 1600;
        const pos = new Float32Array(n * 3), size = new Float32Array(n);
        for (let i = 0; i < n; i++) {
            pos[i * 3] = (Math.random() - 0.5) * 120; pos[i * 3 + 1] = -5 - Math.random() * 35; pos[i * 3 + 2] = (Math.random() - 0.5) * 140;
            size[i] = Math.random() < 0.06 ? 2.4 : 0.6 + Math.random() * 1.1;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
        starMat = new THREE.ShaderMaterial({
            uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
            vertexShader: `uniform float uTime; uniform float uScale; attribute float aSize; varying float vA;
                void main() { vec3 p = position; p.z = mod(p.z + uTime * 4.5 + 70.0, 140.0) - 70.0;
                vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = aSize * uScale * (55.0 / -mv.z);
                gl_Position = projectionMatrix * mv; vA = smoothstep(70.0, 50.0, abs(p.z)) * clamp(aSize, 0.35, 1.0); }`,
            fragmentShader: `varying float vA; void main() { float d = length(gl_PointCoord - 0.5);
                gl_FragColor = vec4(0.82, 0.88, 1.0, smoothstep(0.5, 0.0, d) * vA); }`,
            transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
        });
        const pts = new THREE.Points(geo, starMat);
        pts.frustumCulled = false;
        return pts;
    }
    function planet() {
        const g = new THREE.Group();
        planetBody = new THREE.Mesh(new THREE.SphereGeometry(12, 48, 32), new THREE.MeshStandardMaterial({ map: T.planet, roughness: 1, metalness: 0 }));
        g.add(planetBody);
        const ring = new THREE.Mesh(new THREE.RingGeometry(15, 21, 96), new THREE.MeshBasicMaterial({ color: '#e8d3b0', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2 + 0.35; ring.rotation.y = 0.2;
        g.add(ring);
        g.position.set(-26, -24, -10);
        return g;
    }

    /* ═══════════════ ETICHETE ═══════════════ */
    function roomLabels(g) {
        labels.forEach(l => { l.material.map.dispose(); l.material.dispose(); l.removeFromParent(); });
        labels = [];
        for (const k of ROOM_ORDER) {
            const o = ROOMS[k];
            const cv = document.createElement('canvas'); cv.width = 512; cv.height = 112;
            const x = cv.getContext('2d');
            x.font = '600 52px "Instrument Sans", system-ui, sans-serif';
            const w = Math.min(500, x.measureText(o.name).width + 56);
            x.fillStyle = 'rgba(9,9,11,.74)'; x.beginPath(); x.roundRect((512 - w) / 2, 14, w, 84, 42); x.fill();
            x.fillStyle = '#f5f5f6'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(o.name, 256, 58);
            const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
            const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, toneMapped: false, sizeAttenuation: false }));
            s.scale.set(0.15, 0.033, 1);
            s.position.set((X(o.c0) + X(o.c1)) / 2, 1.8, Z(o.r0) - 0.3);
            s.renderOrder = 10; s.userData.room = k;
            g.add(s); labels.push(s);
        }
    }

    /* ═══════════════ CAMERA ═══════════════ */
    const roomCenter = k => { const o = ROOMS[k]; return { x: (X(o.c0) + X(o.c1)) / 2, z: (Z(o.r0) + Z(o.r1)) / 2 }; };
    function camGoal(t) {
        const narrow = host.clientWidth < host.clientHeight;
        const sway = Math.sin(t * 0.05) * 0.3;
        if (!focus) {
            const dist = narrow ? 34 : 25, h = narrow ? 42 : 30;
            return { look: { x: 0, y: 0, z: 1 }, pos: { x: Math.sin(sway) * dist * 0.4, y: h, z: 1 + Math.cos(sway) * dist * 0.75 } };
        }
        const o = ROOMS[focus], size = Math.max(o.c1 - o.c0 + 1, (o.r1 - o.r0 + 1) * 1.3);
        const c = roomCenter(focus), base = Math.min(14, Math.max(6.5, size * 1.0)), dist = narrow ? base * 1.45 : base;
        return { look: { x: c.x, y: 0, z: c.z }, pos: { x: c.x + Math.sin(sway) * dist * 0.55, y: dist * 1.05, z: c.z + Math.cos(sway) * dist } };
    }
    function setFocus(k, manual) {
        focus = k;
        if (manual) manualUntil = performance.now() + 45000;
        tag.textContent = k ? ROOMS[k].name : '';
        tag.classList.remove('show'); void tag.offsetWidth; if (k) tag.classList.add('show');
        labels.forEach(l => { l.visible = !k; });
        renderPanel(k);
    }

    /* ═══════════════ BUCLA ═══════════════ */
    function frame(time) {
        const fps = lite() ? 12 : 60;
        if (time - lastFrame < 1000 / fps - 2) return;
        lastFrame = time;
        timer.update(time);
        const dt = Math.min(0.1, timer.getDelta()), t = timer.getElapsed(), calm = reduce();
        if (!calm && performance.now() > manualUntil && t - tourAt > 9) {
            tourAt = t; tourIndex = (tourIndex + 1) % (ROOM_ORDER.length + 1);
            setFocus(tourIndex === ROOM_ORDER.length ? null : ROOM_ORDER[tourIndex]);
        }
        const goal = camGoal(t), k = 1 - Math.exp(-dt * 1.4);
        camPos.x += (goal.pos.x - camPos.x) * k; camPos.y += (goal.pos.y - camPos.y) * k; camPos.z += (goal.pos.z - camPos.z) * k;
        camLook.x += (goal.look.x - camLook.x) * k; camLook.z += (goal.look.z - camLook.z) * k;
        camera.position.set(camPos.x, camPos.y, camPos.z);
        camera.lookAt(camLook.x, 0, camLook.z);
        if (!calm) {
            ship.position.y = Math.sin(t * 0.6) * 0.14;
            ship.rotation.z = Math.sin(t * 0.37) * 0.015;
            ship.rotation.x = Math.sin(t * 0.29) * 0.01;
            starMat.uniforms.uTime.value = t;
            for (const f of flames) { const s = f.userData.len * (1 + Math.sin(t * 28 + f.userData.seed) * 0.07 + Math.sin(t * 61 + f.userData.seed) * 0.04); f.scale.y = s; f.position.z = Z(25.95) + s / 2; }
            for (const c of cores) c.scale.setScalar(1 + Math.sin(t * 2.6 + c.userData.seed) * 0.08);
            for (const s of spinners) s.rotation.y += dt * s.userData.spin;
            if (planetBody) planetBody.rotation.y += dt * 0.02;
            updateWalkers(dt);
        }
        renderer.render(scene, camera);
    }

    function updateLoop() {
        if (!ready) return;
        const should = onScreen && !document.hidden && host.offsetParent !== null && host.clientWidth > 0;
        if (should === running) return;
        running = should;
        renderer.setAnimationLoop(should ? frame : null);
    }

    function resize() {
        if (!renderer) return;
        const w = host.clientWidth, h = host.clientHeight;
        if (!w || !h) { updateLoop(); return; }
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lite() ? 1 : 1.75));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        // centrul imaginii mutat în stânga panoului, ca nava să nu stea sub card
        const pw = panel && getComputedStyle(panel).position === 'absolute' ? panel.offsetWidth + 18 : 0;
        if (pw) { const d = pw / 2; camera.aspect = (w + 2 * d) / h; camera.setViewOffset(w + 2 * d, h, 2 * d, 0, w, h); }
        else camera.clearViewOffset();
        camera.updateProjectionMatrix();
        starMat.uniforms.uScale.value = renderer.getPixelRatio();
        updateLoop();
        if (!running) renderer.render(scene, camera);
    }

    /* ═══════════════ CONSTRUIRE ═══════════════ */
    function rebuild() {
        if (!ready) return;
        moodNow = moodColor();
        M.mood.color.set(moodNow);
        if (staticGroup) {
            staticGroup.traverse(o => { if (o.isMesh || o.isSprite) { o.geometry?.dispose(); if (o.material?.map && (o.isSprite || o.material.map.image?.width === 768)) { o.material.map.dispose(); o.material.dispose(); } } });
            staticGroup.removeFromParent();
        }
        staticGroup = new THREE.Group();
        buildGrid();
        buckets = {};
        floorsAndWalls(moodNow);
        props(dataNow, moodNow);
        staticGroup.add(bake());
        staticGroup.add(hullMesh());
        staticGroup.add(buildDynamic(dataNow, moodNow));
        spawnCrew(staticGroup);
        roomLabels(staticGroup);
        ship.add(staticGroup);
        setFocus(focus);
        renderHud(dataNow);
        if (!running) renderer.render(scene, camera);
    }

    function materials() {
        const std = o => new THREE.MeshStandardMaterial(o);
        const tex = (k, extra) => ({ map: T[k].map, bumpMap: T[k].bump, bumpScale: 1.4, ...extra });
        T.hull.map.repeat.set(0.4, 0.4); T.hull.bump.repeat.set(0.4, 0.4);
        return {
            plate: std(tex('plate', { roughness: 0.55, metalness: 0.55 })),
            dock: std(tex('dock', { roughness: 0.5, metalness: 0.6 })),
            grate: std(tex('grate', { roughness: 0.6, metalness: 0.6 })),
            wood: std(tex('wood', { roughness: 0.7, metalness: 0 })),
            teal: std(tex('teal', { roughness: 0.22, metalness: 0 })),
            green: std(tex('green', { roughness: 0.22, metalness: 0 })),
            navy: std(tex('navy', { roughness: 0.25, metalness: 0.1 })),
            wall: std(tex('wall', { roughness: 0.5, metalness: 0.55 })),
            hull: std(tex('hull', { roughness: 0.6, metalness: 0.45 })),
            device: std({ ...tex('device'), vertexColors: true, roughness: 0.45, metalness: 0.35 }),
            locker: std({ ...tex('locker'), vertexColors: true, roughness: 0.4, metalness: 0.35 }),
            crateWood: std(tex('crateWood', { roughness: 0.75 })),
            crateMetal: std(tex('crateMetal', { roughness: 0.45, metalness: 0.5 })),
            woodf: std(tex('wood', { roughness: 0.55 })),
            paint: std({ vertexColors: true, roughness: 0.55, metalness: 0.05 }),
            paintSolid: std({ color: '#1b1d22', roughness: 0.5, metalness: 0.3 }),
            metal: std({ vertexColors: true, roughness: 0.28, metalness: 0.85 }),
            gold: std({ vertexColors: true, roughness: 0.22, metalness: 1 }),
            glass: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.05, metalness: 0, transmission: 0, transparent: true, opacity: 0.45, emissive: '#ffffff', emissiveIntensity: 0.15 }),
            glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
            mood: new THREE.MeshBasicMaterial({ color: moodColor(), toneMapped: false }),
            screens: new THREE.MeshBasicMaterial({ map: T.screens, toneMapped: false }),
            rugRed: std({ map: T.rugRed, roughness: 0.95, transparent: false }),
            rugBlue: std({ map: T.rugBlue, roughness: 0.95 }),
            rugPlum: std({ map: T.rugPlum, roughness: 0.95 }),
            rugRun: std({ color: '#7d2633', roughness: 0.95 }),
            shadow: new THREE.MeshBasicMaterial({ map: T.shadow, transparent: true, depthWrite: false, opacity: 0.9 }),
            shadowSolo: new THREE.MeshBasicMaterial({ map: T.shadow, transparent: true, depthWrite: false }),
            pool: new THREE.MeshBasicMaterial({ map: T.pool, vertexColors: true, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
            dish: std({ color: '#ced4da', side: THREE.DoubleSide, roughness: 0.35, metalness: 0.7 })
        };
    }

    async function boot() {
        host = document.getElementById('shipHost');
        if (!host) return;
        panel = document.getElementById('shipPanel');
        hud = host.querySelector('.ship-hud');
        tag = host.querySelector('.ship-room-tag');
        renderPanel(null);
        let RE, Bloom;
        try {
            THREE = await import('three');
            BGU = await import('three/addons/utils/BufferGeometryUtils.js');
            ({ RoundedBoxGeometry: RoundedBox } = await import('three/addons/geometries/RoundedBoxGeometry.js'));
            ({ RoomEnvironment: RE } = await import('three/addons/environments/RoomEnvironment.js'));
            if (!lite()) ({ UnrealBloomPass: Bloom } = await import('three/addons/postprocessing/UnrealBloomPass.js'));
        } catch (e) { host.classList.add('no-3d'); return; }
        try {
            renderer = new THREE.WebGLRenderer({ antialias: !lite(), powerPreference: 'low-power', ...(Bloom ? { outputBufferType: THREE.HalfFloatType } : {}) });
        } catch (e) { host.classList.add('no-3d'); return; }
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 0.92;
        host.prepend(renderer.domElement);

        _m = new THREE.Matrix4(); _q = new THREE.Quaternion(); _e = new THREE.Euler(); _p = new THREE.Vector3(); _s = new THREE.Vector3(); _c = new THREE.Color();
        T = window.ShipTextures(THREE, renderer, { size: lite() ? 256 : 512 });
        M = materials();

        scene = new THREE.Scene();
        scene.background = T.nebula;                      // fundal plat (fără mapping): imaginea nebuloasei
        const pmrem = new THREE.PMREMGenerator(renderer);
        const room = new RE();
        scene.environment = pmrem.fromScene(room, 0.04).texture;
        scene.environmentIntensity = 0.55;
        room.dispose(); pmrem.dispose();
        camera = new THREE.PerspectiveCamera(34, 1, 0.3, 220);
        const key = new THREE.DirectionalLight('#fff4e6', 1.9); key.position.set(-8, 18, 10); scene.add(key);
        const rim = new THREE.DirectionalLight(moodColor(), 0.9); rim.position.set(10, 5, -14); scene.add(rim);
        scene.add(new THREE.HemisphereLight('#dfe6f2', '#120f0c', 0.35));

        ship = new THREE.Group(); scene.add(ship);
        scene.add(stars());
        scene.add(planet());
        if (Bloom && typeof renderer.setEffects === 'function') {
            const bloom = new Bloom(new THREE.Vector2(host.clientWidth || 800, host.clientHeight || 600), 0.42, 0.4, 0.96);   // prag înalt: strălucesc doar luminile, nu suprafețele deschise
            renderer.setEffects([bloom]);
        }

        timer = new THREE.Timer();
        dataNow = data();
        ready = true;
        rebuild();
        await renderer.compileAsync(scene, camera).catch(() => {});

        new ResizeObserver(resize).observe(host);
        new IntersectionObserver(([en]) => { onScreen = en.isIntersecting; updateLoop(); }).observe(host);
        document.addEventListener('visibilitychange', updateLoop);
        const navPanel = document.getElementById('panelNava');
        if (navPanel) new MutationObserver(resize).observe(navPanel, { attributes: true, attributeFilter: ['class'] });
        new MutationObserver(() => {
            const m = moodColor();
            if (m === moodNow) return;
            moodNow = m; M.mood.color.set(m); rim.color.set(m);
            if (!running) renderer.render(scene, camera);
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
        resize();
    }

    /* ═══════════════ PANOUL ═══════════════ */
    function facts(d) {
        const real = d.tx.filter(t => t.tag !== 'transfer');
        const big = real.reduce((m, t) => (+t.amount > +(m?.amount || 0) ? t : m), null);
        const lastIn = real.filter(t => t.type === 'in').map(t => t.date).sort().pop();
        const list = [];
        if (big) list.push(`cea mai mare mișcare de bani a fost de ${money(+big.amount)}${big.note ? ` (${esc(big.note)})` : ''}`);
        if (lastIn) list.push(`ultima intrare de bani a fost acum ${daysSince(lastIn)} zile`);
        if (d.I.stock_cost) list.push(`stocul are un randament estimat de ${d.I.stock_roi_pct > 0 ? '+' : ''}${d.I.stock_roi_pct}%`);
        if (d.pt.hours) list.push(`ai pus ≈ ${Math.round(d.pt.hours)} de ore în proiecte`);
        return list;
    }
    const tabLabel = t => ({ conturi: 'conturile', investitii: 'stocul', pedrum: 'banii pe drum', datorii: 'datoriile', proiecte: 'proiectele' }[t] || t);
    const roomBtns = except => ROOM_ORDER.filter(k => k !== except).map(k =>
        `<button class="sp-room" onclick="shipGo('${k}')"><i style="background:${CREW[k].suit}"></i>${ROOMS[k].name}</button>`).join('');

    function renderPanel(room) {
        if (!panel) return;
        const d = dataNow || data();
        if (!room) {
            const f = facts(d);
            panel.innerHTML = `<div class="sp-room-view enter">
                <div class="sp-title">Nava ta</div>
                <p class="sp-line">Echipajul își vede de treabă. Camera trece singură prin fiecare încăpere; poți alege și tu una.</p>
                ${f.length ? `<p class="sp-fact">Știai că ${f[Math.floor(Date.now() / 9000) % f.length]}?</p>` : ''}
                <div class="sp-rooms">${roomBtns(null)}</div>
            </div>`;
            return;
        }
        const r = ROOMS[room], { line, stats } = roomContent(room, d);
        panel.innerHTML = `<div class="sp-room-view enter">
            <div class="sp-head"><i style="background:${CREW[room].suit}"></i><span>${CREW[room].who}</span><span class="sp-where">· ${r.name}</span></div>
            <p class="sp-say">${line}</p>
            <div class="sp-stats">${stats.map(s => `<div class="sp-stat"><span class="sp-k">${s[0]}</span><span class="sp-v ship-big ${s[2] || ''}">${s[1]}</span></div>`).join('')}</div>
            <div class="sp-actions">
              <button class="btn btn-primary btn-sm" onclick="switchTab('${r.tab}')">Deschide ${tabLabel(r.tab)}</button>
              <button class="btn btn-ghost btn-sm" onclick="shipGo(null)">Vezi toată nava</button>
            </div>
            <div class="sp-rooms sp-rooms-sm">${roomBtns(room)}</div>
        </div>`;
    }

    function roomContent(room, d) {
        const S = d.S, I = d.I;
        switch (room) {
            case 'puntea': return {
                line: `Nava valorează <b>${money(S.net_worth || 0)}</b>. Lichid, marfă la cost, bani pe drum și datoriile puse la socoteală.`,
                stats: [['Lichid', money(S.total || 0)], ['Stoc la cost', money(I.stock_cost || 0)], ['Pe drum', money(I.pending_total || 0)]]
            };
            case 'seif': {
                const top = [...d.accounts].sort((a, b) => b.balance - a.balance)[0];
                return {
                    line: d.accounts.length ? `${d.accounts.length} ${d.accounts.length === 1 ? 'dulăpior' : 'dulăpioare'}, câte unul pe cont. Cel mai plin e <b>${esc(top.name)}</b>, cu ${money(top.balance)}.` : 'Seiful e gol — n-ai niciun cont încă.',
                    stats: d.accounts.slice(0, 4).map(a => [esc(a.name), money(a.balance), a.balance < 0 ? 'neg' : ''])
                };
            }
            case 'cala': return {
                line: I.units_in_stock ? `Am <b>${I.units_in_stock} ${I.units_in_stock === 1 ? 'ladă' : 'lăzi'}</b> în cală. Dacă le vinzi la cât le-ai estimat, iese ${money(I.stock_potential || 0)} în plus.` : 'Cala e goală. Nicio marfă de vândut acum.',
                stats: [['Cost', money(I.stock_cost || 0)], ['Valoare estimată', money(I.stock_value || 0)], ['Randament', `${(I.stock_roi_pct || 0) > 0 ? '+' : ''}${I.stock_roi_pct || 0}%`, (I.stock_roi_pct || 0) >= 0 ? 'pos' : 'neg']]
            };
            case 'doc': {
                const n = d.sales.length, oldest = d.sales.map(s => daysSince(s.date_sold)).sort((a, b) => b - a)[0];
                return {
                    line: n ? `<b>${n} ${n === 1 ? 'navetă andocată' : 'navete andocate'}</b> cu bani spre tine. Cea mai veche așteaptă de ${oldest} zile.` : 'Docul e liber. Toate vânzările sunt încasate.',
                    stats: [['Total în drum', money(I.pending_total || 0)], ['Din care profit', money(I.pending_profit || 0), 'pos']]
                };
            }
            case 'radio': {
                const owed = S.debt_owed || 0, owe = S.debt_owing || 0;
                return {
                    line: owed || owe ? `Ți se datorează <b>${money(owed)}</b>, tu datorezi <b>${money(owe)}</b>.` : 'Nicio transmisiune. Nu datorezi nimic și nimeni nu-ți datorează.',
                    stats: [['Ți se datorează', money(owed), 'pos'], ['Datorezi', money(owe), owe ? 'neg' : ''], ['Net', money(owed - owe), owed - owe >= 0 ? 'pos' : 'neg']]
                };
            }
            case 'motoare': {
                const ps = d.projects.filter(p => (p.status || 'activ') !== 'inchis');
                const best = [...ps].sort((a, b) => (b.stats?.hours || 0) - (a.stats?.hours || 0))[0];
                return {
                    line: best ? `${ps.length} ${ps.length === 1 ? 'reactor aprins' : 'reactoare aprinse'}. <b>${esc(best.name)}</b> trage cel mai tare: ≈ ${Math.round(best.stats.hours)} h la bord, net ${money(best.stats.net)}.` : 'Reactoarele sunt reci — niciun proiect activ.',
                    stats: [['Cifră de afaceri', money(d.pt.income || 0)], ['Net proiecte', money(d.pt.net || 0), (d.pt.net || 0) >= 0 ? 'pos' : 'neg'], ['RON / oră', d.pt.per_hour != null ? money(d.pt.per_hour) : '—']]
                };
            }
        }
        return { line: '', stats: [] };
    }
    function renderHud(d) {
        if (hud) hud.innerHTML = `<span class="sh-hud-v">${esc(money(d.S.net_worth || 0))}</span><span class="sh-hud-s">avere totală</span>`;
    }

    /* ═══════════════ API ═══════════════ */
    window.shipRefresh = function () {
        dataNow = data();
        if (!ready) { if (panel) renderPanel(focus); return; }
        rebuild();
    };
    window.shipGo = room => setFocus(room || null, true);
    window.ChronosShip = {
        snap() { const g = camGoal(timer.getElapsed()); Object.assign(camPos, g.pos); camLook.x = g.look.x; camLook.z = g.look.z; camera.position.set(camPos.x, camPos.y, camPos.z); camera.lookAt(camLook.x, 0, camLook.z); camera.updateMatrixWorld(); renderer.render(scene, camera); return true; },
        where(k) { const c = roomCenter(k), v = new THREE.Vector3(c.x, 0, c.z); ship.localToWorld(v); v.project(camera); return { x: +(v.x * 0.5 + 0.5).toFixed(3), y: +(-v.y * 0.5 + 0.5).toFixed(3) }; },
        check() { const out = {}; for (const k of ROOM_ORDER) { const [c, r] = ROOMS[k].crewAt; out[k] = walkTile(c, r) && findPath(10, 7, c, r).length > 0; } return out; },
        info() { return renderer ? { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, running, fps: lite() ? 12 : 60 } : { ready }; }
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
})();
