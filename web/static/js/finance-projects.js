/* ══════════════════════════════════════════════════════════════
   CHRONOS OS — Bani / Proiecte
   ──────────────────────────────────────────────────────────────
   Proiectele care (vor) aduce bani: ore, bani băgați din buzunar,
   sponsorizări, încasări, bugete pe categorii și un calendar comun.

   Se bazează pe utilitarele din finance.js ($, money, esc, post,
   openModal, fmtDate, flash, _accounts, loadAll) — se încarcă după el.
   ══════════════════════════════════════════════════════════════ */
'use strict';

let pjProjects = [], pjTotals = {};
let pjCurrentId = null;
let pjCalMonth = (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })();
let pjSelectedDay = null;
let pjEntryKind = 'cheltuiala';
let pjColor = '#ff5a1f';
let pjTimeSign = 1;
let pjTemplate = 'vanzari';

const PJ_COLORS = ['#ff5a1f', '#ffb22e', '#93e07a', '#6fb6ff', '#ff7aa8', '#c9a7ff', '#5fd4c4', '#f2ecdf'];
const PJ_STATUS = { activ: ['Activ', 'ok'], pauza: ['Pe pauză', 'warn'], inchis: ['Închis', ''] };
const PJ_KIND_LABEL = {
    cheltuiala: 'Cheltuială', sponsorizare: 'Sponsorizare', incasare: 'Încasare',
    task: 'Task', termen: 'Termen', plata: 'Plată'
};
const PJ_KIND_HINT = {
    cheltuiala: 'Bani ieșiți pe proiect: unelte, materiale, ambalaje, servicii.',
    sponsorizare: 'Bani primiți ca să-i bagi în proiect (sponsori, granturi). Nu e profit — e buget de cheltuit.',
    incasare: 'Bani primiți din proiect: vânzări, clienți, contracte. Asta e cifra de afaceri.'
};
// Aceleași ca PROJECT_TEMPLATES din web_dashboard.py
const PJ_TEMPLATES = {
    ore: {
        out: ['servere', 'software', 'hardware', 'marketing', 'design', 'transport', 'taxe', 'echipă', 'altele'],
        in: ['clienți', 'contracte', 'abonamente', 'altele']
    },
    vanzari: {
        out: ['echipament', 'filament', 'ambalaje', 'utilitare', 'piese', 'livrare', 'marketing', 'diverse'],
        in: ['produse', 'comenzi custom', 'cadouri foto', 'diverse']
    }
};
const PJ_ENTRY_TITLE = { cheltuiala: 'Am cumpărat', incasare: 'Am vândut', sponsorizare: 'Sponsorizare' };
const PJ_MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie',
    'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];

// Data locală (nu UTC — după miezul nopții toISOString ar da ziua de ieri)
const pjDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pjToday = () => pjDate(new Date());
const pjHours = h => h == null ? '—' : (Math.round(h * 10) / 10).toLocaleString('ro-RO') + ' h';
const pjSigned = n => (n > 0 ? '+' : '') + money(n);
const pjProject = id => pjProjects.find(p => p.id === id);
const pjCurrent = () => pjProject(pjCurrentId);

/* ═══════════════ ÎNCĂRCARE ═══════════════ */
async function loadProjects() {
    try {
        const d = await fetch('/api/finance/projects').then(r => r.json());
        pjProjects = d.projects || [];
        pjTotals = d.totals || {};
        if (!pjProject(pjCurrentId)) {
            const first = pjProjects.find(p => (p.status || 'activ') === 'activ') || pjProjects[0];
            pjCurrentId = first ? first.id : null;
        }
        renderProjects();
        if (typeof registerPaletteActions === 'function') registerPaletteActions();
        if (window.shipRefresh) window.shipRefresh();   // motoarele navei = proiectele
    } catch (e) {
        console.error('projects load', e);
        flash('Nu pot încărca proiectele', 'error');
    }
}

function renderProjects() {
    renderPjStats();
    renderPjTable();
    renderPjDetail();
    renderPjCalendar();
    renderPjUpcoming();
    const cnt = $('cntProjects');
    if (cnt) {
        const n = pjTotals.overdue || 0;
        cnt.textContent = n || pjTotals.active || 0;
        cnt.style.display = (n || pjTotals.active) ? '' : 'none';
        cnt.classList.toggle('pj-cnt-alert', n > 0);
        cnt.title = n ? `${n} restanțe în calendar` : 'proiecte active';
    }
}

/* ═══════════════ SUS: CIFRELE MARI ═══════════════ */
function renderPjStats() {
    const t = pjTotals;
    $('pjIncome').textContent = money(t.income || 0);
    $('pjOwn').textContent = money(t.spent_own || 0);
    $('pjOwnSub').textContent = `≈ ${pjHours(t.hours || 0)} lucrate în total`;
    $('pjSponsor').textContent = money(t.sponsor || 0);
    const left = (t.sponsor || 0) - (t.spent_sponsor || 0);
    $('pjSponsorSub').textContent = left > 0 ? `${money(left)} încă de cheltuit` : 'cheltuite integral';
    $('pjNet').textContent = pjSigned(t.net || 0);
    $('pjNetCard').classList.toggle('s-green', (t.net || 0) > 0);
    $('pjNetCard').classList.toggle('s-red', (t.net || 0) < 0);
    $('pjNetSub').textContent = t.per_hour != null
        ? `încasat − băgat de tine · ${money(t.per_hour)}/oră`
        : 'încasat − băgat de tine';
}

/* ═══════════════ TABELUL ═══════════════ */
function pjBudgetCell(st) {
    if (!st.budget_total) return '<span class="faint">—</span>';
    const used = st.budgets.reduce((a, b) => a + b.spent, 0);
    const pct = Math.round(used / st.budget_total * 100);
    const over = pct > 100;
    return `<div class="pj-mini-bar${over ? ' over' : ''}" title="${money(used)} din ${money(st.budget_total)}">
        <i style="width:${Math.min(100, pct)}%"></i></div><span class="pj-mini-pct${over ? ' neg' : ''}">${pct}%</span>`;
}

function renderPjTable() {
    const body = $('pjTableBody'), foot = $('pjTableFoot');
    if (!pjProjects.length) {
        body.innerHTML = `<tr><td colspan="8">
            <div class="empty-state">
              <div class="empty-state-title">Niciun proiect încă</div>
              Adaugă primul proiect care îți aduce (sau o să-ți aducă) bani.
              <div style="margin-top:14px"><button class="btn btn-primary btn-sm" onclick="openProjectModal()">+ Proiect nou</button></div>
            </div></td></tr>`;
        foot.innerHTML = '';
        return;
    }
    body.innerHTML = pjProjects.map(p => {
        const st = p.stats, [sl, sc] = PJ_STATUS[p.status || 'activ'] || PJ_STATUS.activ;
        return `<tr class="pj-row${p.id === pjCurrentId ? ' sel' : ''}" onclick="selectProject('${p.id}')" tabindex="0"
                    onkeydown="if(event.key==='Enter')selectProject('${p.id}')" style="--pc:${esc(p.color || '#ff5a1f')}">
            <td><div class="pj-cell-name"><span class="pj-dot"></span><span>${esc(p.name)}</span>
                <span class="chip ${sc}">${sl}</span>${st.overdue ? `<span class="chip danger">${st.overdue} restante</span>` : ''}</div></td>
            <td class="r mono">${pjHours(st.hours)}</td>
            <td class="r mono">${money(st.spent_own)}</td>
            <td class="r mono">${money(st.sponsor)}</td>
            <td class="r mono">${money(st.income)}</td>
            <td class="r mono ${st.net > 0 ? 'pos' : st.net < 0 ? 'neg' : ''}">${pjSigned(st.net)}</td>
            <td class="r mono">${st.per_hour == null ? '—' : money(st.per_hour)}</td>
            <td class="pj-budget-cell">${pjBudgetCell(st)}</td>
        </tr>`;
    }).join('');
    const t = pjTotals;
    foot.innerHTML = `<tr>
        <td>Total · ${t.count} ${t.count === 1 ? 'proiect' : 'proiecte'}</td>
        <td class="r mono">${pjHours(t.hours)}</td>
        <td class="r mono">${money(t.spent_own)}</td>
        <td class="r mono">${money(t.sponsor)}</td>
        <td class="r mono">${money(t.income)}</td>
        <td class="r mono ${t.net > 0 ? 'pos' : t.net < 0 ? 'neg' : ''}">${pjSigned(t.net)}</td>
        <td class="r mono">${t.per_hour == null ? '—' : money(t.per_hour)}</td>
        <td class="mono faint">${t.budget_total ? money(t.budget_total) : ''}</td>
    </tr>`;
}

function selectProject(id) {
    pjCurrentId = id;
    renderPjTable();
    renderPjDetail();
    const el = $('pjDetail');
    if (el && window.innerWidth < 900) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ═══════════════ FIȘA PROIECTULUI ═══════════════ */
function renderPjDetail() {
    const p = pjCurrent(), wrap = $('pjDetail');
    if (!p) { wrap.hidden = true; return; }
    wrap.hidden = false;
    const st = p.stats, [sl, sc] = PJ_STATUS[p.status || 'activ'] || PJ_STATUS.activ;
    wrap.style.setProperty('--pc', p.color || '#ff5a1f');
    $('pjdName').textContent = p.name;
    $('pjdDesc').textContent = p.description || (p.started ? `pornit pe ${fmtDate(p.started)}` : '');
    const chip = $('pjdStatus');
    chip.className = 'chip ' + sc;
    chip.textContent = sl;

    const kpi = (lbl, val, sub, cls = '') =>
        `<div class="pj-kpi ${cls}"><span class="pj-kpi-lbl">${lbl}</span><span class="pj-kpi-val">${val}</span>${sub ? `<span class="pj-kpi-sub">${sub}</span>` : ''}</div>`;
    const sales = p.template === 'vanzari';
    $('pjdTimeBtn').style.display = sales && !p.avg_hours && !st.hours_manual ? 'none' : '';
    $('pjdKpis').innerHTML = sales ? [
        kpi('Băgat', money(st.spent_own), st.spent_sponsor ? `+ ${money(st.spent_sponsor)} din sponsorizări` : `${p.entries.filter(e => e.kind === 'cheltuiala').length} cumpărături`),
        kpi('Vândut', money(st.income), st.sales_count ? `${st.sales_count} ${st.sales_count === 1 ? 'vânzare' : 'vânzări'}` : 'nimic încă'),
        kpi('Bilanț', pjSigned(st.net), st.net < 0 ? 'pe minus' : st.net > 0 ? 'pe plus' : 'pe zero', st.net > 0 ? 'pos' : st.net < 0 ? 'neg' : ''),
        kpi('Vânzare medie', st.avg_sale == null ? '—' : money(st.avg_sale), ''),
        kpi('Ore', p.avg_hours || st.hours_manual ? pjHours(st.hours) : '—', p.avg_hours ? pjHoursSub(p) : ''),
        kpi('Planificat', `<span class="neg">−${moneyShort(st.planned_out)}</span> <span class="pos">+${moneyShort(st.planned_in)}</span>`,
            `${st.open_events} în calendar`)
    ].join('') : [
        kpi('Ore', (p.avg_hours ? '≈ ' : '') + pjHours(st.hours), pjHoursSub(p)),
        kpi('Băgat de tine', money(st.spent_own), st.spent_sponsor ? `+ ${money(st.spent_sponsor)} din sponsorizări` : ''),
        kpi('Sponsorizări', money(st.sponsor), st.sponsor ? `${money(st.sponsor_left)} rămași` : '', st.sponsor_left < 0 ? 'neg' : ''),
        kpi('Încasat', money(st.income), ''),
        kpi('Net', pjSigned(st.net), st.per_hour != null ? `${money(st.per_hour)} / oră` : '', st.net > 0 ? 'pos' : st.net < 0 ? 'neg' : ''),
        kpi('Planificat', `<span class="neg">−${moneyShort(st.planned_out)}</span> <span class="pos">+${moneyShort(st.planned_in)}</span>`,
            `${st.open_events} în calendar`)
    ].join('');

    renderPjBilant(p);

    // Bugete
    const bud = $('pjdBudgets');
    const unbudgeted = Object.entries(st.spent_by_cat || {})
        .filter(([c]) => !st.budgets.some(b => b.category === c));
    if (!st.budgets.length && !unbudgeted.length) {
        bud.innerHTML = `<div class="pj-empty">Niciun buget. Pune plafoane pe categorii (servere, marketing…) și cheltuielile se scad singure.</div>`;
    } else {
        bud.innerHTML = st.budgets.map(b => {
            const pct = b.pct == null ? 0 : b.pct, over = pct > 100;
            return `<div class="pj-budget${over ? ' over' : ''}">
                <div class="pj-budget-top"><span class="pj-budget-cat">${esc(b.category)}</span>
                  <span class="mono">${money(b.spent)} <span class="faint">/ ${money(b.amount)}</span></span></div>
                <div class="bar"><i style="width:${Math.min(100, pct)}%"></i></div>
                <div class="pj-budget-foot mono ${over ? 'neg' : 'faint'}">${over ? `depășit cu ${money(-b.left)}` : `${money(b.left)} rămași · ${Math.round(pct)}%`}</div>
            </div>`;
        }).join('') + unbudgeted.map(([c, v]) => `<div class="pj-budget loose">
                <div class="pj-budget-top"><span class="pj-budget-cat">${esc(c)}</span><span class="mono">${money(v)}</span></div>
                <div class="pj-budget-foot faint mono">fără buget</div></div>`).join('');
    }

    // Jurnal: bani + ore, în ordinea datei
    const log = [
        ...p.entries.map(e => ({ ...e, _t: 'entry' })),
        ...p.time.map(t => ({ ...t, _t: 'time' }))
    ].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.created_at || '').localeCompare(a.created_at || ''));
    $('pjdLogCount').textContent = log.length ? `· ${log.length}` : '';
    const acc = id => (_accounts || []).find(a => a.id === id);
    $('pjdLog').innerHTML = log.length ? log.slice(0, 60).map(e => {
        if (e._t === 'time') {
            return `<div class="pj-log-row">
                <span class="pj-log-date mono">${fmtDate(e.date)}</span>
                <span class="pj-log-kind t-time">Ore</span>
                <span class="pj-log-note">${esc(e.note || (e.hours > 0 ? 'mai mult decât media' : 'mai puțin decât media'))}</span>
                <span class="pj-log-amt mono ${e.hours < 0 ? 'neg' : ''}">${e.hours > 0 ? '+' : '−'}${pjHours(Math.abs(e.hours))}</span>
                <button class="pj-x" aria-label="Șterge" onclick="deleteTime('${e.id}')">×</button></div>`;
        }
        const sign = e.kind === 'cheltuiala' ? -1 : 1;
        const meta = [
            e.category ? esc(e.category) : '',
            e.kind === 'cheltuiala' && e.source === 'sponsor' ? 'din sponsorizare' : '',
            e.account_id ? `cont: ${esc(acc(e.account_id)?.name || '?')}` : ''
        ].filter(Boolean).join(' · ');
        return `<div class="pj-log-row">
            <span class="pj-log-date mono">${fmtDate(e.date)}</span>
            <span class="pj-log-kind t-${e.kind}">${p.template === 'vanzari' && e.kind !== 'sponsorizare' ? (e.kind === 'cheltuiala' ? 'Cumpărat' : 'Vândut') : PJ_KIND_LABEL[e.kind]}</span>
            <span class="pj-log-note">${esc(e.note || PJ_KIND_LABEL[e.kind])}${meta ? `<small>${meta}</small>` : ''}</span>
            <span class="pj-log-amt mono ${sign < 0 ? 'neg' : 'pos'}">${sign < 0 ? '−' : '+'}${money(e.amount)}</span>
            <button class="pj-x" aria-label="Șterge" onclick="deleteEntry('${e.id}')">×</button></div>`;
    }).join('') : `<div class="pj-empty">Nimic încă. Loghează ore și bani pe măsură ce se întâmplă — tabelul de sus se face singur.</div>`;
}

/* ═══════════════ BILANȚ: CÂT EȘTI PE PLUS / MINUS ═══════════════
   Cifra mare + o propoziție, curba bilanțului în timp și harta banilor:
   la stânga unde s-au dus (pe categorii), la dreapta de unde au venit. */
function renderPjBilant(p) {
    const st = p.stats, wrap = $('pjdBilant');
    const spent = st.spent_own, inc = st.income, net = st.net;
    if (!spent && !inc) {
        wrap.innerHTML = `<div class="pj-empty">Nimic încă. Apasă <b>Am cumpărat</b> sau <b>Am vândut</b> — de aici încolo bilanțul se face singur.</div>`;
        return;
    }
    let line;
    if (net < 0) {
        const n = st.avg_sale ? Math.ceil(-net / st.avg_sale) : 0;
        line = `Ești pe minus cu <b>${money(-net)}</b>.` + (n
            ? ` Încă ${n === 1 ? 'o vânzare' : `~${n} vânzări`} ca media ta (${money(st.avg_sale)}) și ieși pe zero.`
            : ' Prima vânzare începe să-i acopere.');
    } else if (net > 0) {
        line = spent ? `Ți-ai scos înapoi tot ce ai băgat și încă <b>${money(net)}</b>.` : `Ai încasat <b>${money(net)}</b> fără să bagi nimic.`;
    } else {
        line = 'Exact pe zero: ai scos înapoi tot ce ai băgat.';
    }
    const pct = spent ? Math.round(inc / spent * 100) : 100;
    wrap.innerHTML = `
      <div class="pj-bil-head">
        <div class="pj-bil-num ${net > 0 ? 'pos' : net < 0 ? 'neg' : ''}"><span class="pj-bil-val">${pjSigned(net)}</span></div>
        <div class="pj-bil-line">${line}
          ${spent ? `<div class="pj-bil-rec" title="${money(inc)} din ${money(spent)}">
             <div class="bar"><i style="width:${Math.min(100, pct)}%"></i></div>
             <span class="mono">${pct}% recuperat</span></div>` : ''}
        </div>
      </div>
      <div class="pj-bil-chart" id="pjBilChart" aria-label="Bilanțul în timp"></div>
      <div class="pj-map">
        <div class="pj-map-col out"><div class="pj-sub">Unde s-au dus <span class="faint mono">−${money(spent)}</span></div>${pjMapRows(st.spent_by_cat, '−')}</div>
        <div class="pj-map-col in"><div class="pj-sub">De unde au venit <span class="faint mono">+${money(inc)}</span></div>${pjMapRows(st.income_by_cat, '+')}</div>
      </div>`;
    pjDrawBilChart(p);
}

// Rânduri de bare pe aceeași scară pentru ambele părți, ca să compari direct
function pjMapRows(byCat, sign) {
    const st = pjCurrent().stats;
    const max = Math.max(1, ...Object.values(st.spent_by_cat || {}), ...Object.values(st.income_by_cat || {}));
    const rows = Object.entries(byCat || {}).sort((a, b) => b[1] - a[1]);
    if (!rows.length) return `<div class="pj-map-none faint">${sign === '−' ? 'nimic cumpărat încă' : 'nicio vânzare încă'}</div>`;
    return rows.map(([c, v]) => `<div class="pj-map-row" title="${esc(c)}: ${sign}${money(v)}">
        <span class="pj-map-cat">${esc(c)}</span>
        <span class="pj-map-bar"><i style="width:${Math.max(2, v / max * 100)}%"></i></span>
        <span class="pj-map-val mono">${sign}${moneyShort(v)}</span></div>`).join('');
}

// Curba în trepte: pornește de la 0, coboară la fiecare cumpărătură, urcă la
// fiecare vânzare. Verde peste zero, roșu sub. Hover = ziua și cât erai.
function pjDrawBilChart(p) {
    const host = $('pjBilChart');
    if (!host) return;
    const W = Math.max(240, host.clientWidth || 600), H = 132, PAD = 10;
    const series = p.stats.series || [];
    const pts = [{ date: p.started && p.started < (series[0] || {}).date ? p.started : null, net: 0, delta: 0, origin: true },
        ...series];
    const today = pjToday();
    if (series.length && series[series.length - 1].date < today) pts.push({ ...series[series.length - 1], date: today, delta: 0, tail: true });
    const t = d => d ? new Date(d + 'T12:00').getTime() : null;
    const t0 = t(pts[0].date) ?? t(series[0].date) - 86400000;
    pts[0].date = pts[0].date || pjDate(new Date(t0));
    const t1 = t(pts[pts.length - 1].date);
    const span = t1 - t0;
    const x = (pt, i) => span >= 2 * 86400000
        ? PAD + (t(pt.date) - t0) / span * (W - 2 * PAD)
        : PAD + i / Math.max(1, pts.length - 1) * (W - 2 * PAD);
    const vals = pts.map(q => q.net);
    const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const rng = (hi - lo) || 1;
    const y = v => PAD + (hi - v) / rng * (H - 2 * PAD);
    const y0 = y(0);
    const xs = pts.map(x);
    let d = `M${xs[0]},${y(pts[0].net)}`;
    for (let i = 1; i < pts.length; i++) d += ` H${xs[i]} V${y(pts[i].net)}`;
    const area = `${d} V${y0} H${xs[0]} Z`;
    host.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">
        <defs>
          <clipPath id="pjClipUp"><rect x="0" y="0" width="${W}" height="${y0}"/></clipPath>
          <clipPath id="pjClipDn"><rect x="0" y="${y0}" width="${W}" height="${H - y0}"/></clipPath>
        </defs>
        <line class="pj-bil-zero" x1="0" x2="${W}" y1="${y0}" y2="${y0}"/>
        <path class="pj-bil-area up" d="${area}" clip-path="url(#pjClipUp)"/>
        <path class="pj-bil-area dn" d="${area}" clip-path="url(#pjClipDn)"/>
        <path class="pj-bil-line up" d="${d}" clip-path="url(#pjClipUp)"/>
        <path class="pj-bil-line dn" d="${d}" clip-path="url(#pjClipDn)"/>
        <circle class="pj-bil-dot" r="4.5" cx="${xs[xs.length - 1]}" cy="${y(pts[pts.length - 1].net)}"/>
      </svg>
      <span class="pj-bil-zero-lbl mono" style="top:${y0}px">0</span>
      <div class="pj-bil-tip" hidden></div>`;
    const svg = host.querySelector('svg'), tip = host.querySelector('.pj-bil-tip'), dot = host.querySelector('.pj-bil-dot');
    const real = pts.map((q, i) => ({ q, i })).filter(o => !o.q.tail);
    const show = ev => {
        const r = svg.getBoundingClientRect(), mx = ev.clientX - r.left;
        let best = real[0];
        for (const o of real) if (Math.abs(xs[o.i] - mx) < Math.abs(xs[best.i] - mx)) best = o;
        const { q, i } = best;
        dot.setAttribute('cx', xs[i]);
        dot.setAttribute('cy', y(q.net));
        tip.hidden = false;
        tip.innerHTML = q.origin
            ? `<b>${fmtDate(q.date)}</b><span>început · 0</span>`
            : `<b>${fmtDate(q.date)}</b><span class="mono">${q.delta >= 0 ? '+' : '−'}${money(Math.abs(q.delta))}${q.note ? ' · ' + esc(q.note) : ''}</span><span class="mono">bilanț ${pjSigned(q.net)}</span>`;
        const left = Math.min(Math.max(xs[i], 70), W - 70);
        tip.style.left = left + 'px';
        tip.style.top = Math.max(0, y(q.net) - 8) + 'px';
    };
    const hide = () => {
        tip.hidden = true;
        dot.setAttribute('cx', xs[xs.length - 1]);
        dot.setAttribute('cy', y(pts[pts.length - 1].net));
    };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointerleave', hide);
}
let pjBilResize = 0;
window.addEventListener('resize', () => {
    clearTimeout(pjBilResize);
    pjBilResize = setTimeout(() => { const p = pjCurrent(); if (p && $('pjBilChart')) pjDrawBilChart(p); }, 150);
});

// „2 h/zi din 15.07 · −10 h corecții” — de unde vine cifra de ore
function pjHoursSub(p) {
    const st = p.stats, bits = [];
    if (p.avg_hours) {
        const dpw = p.days_per_week && p.days_per_week < 7 ? ` · ${p.days_per_week} zile/săpt.` : '';
        bits.push(`${(+p.avg_hours).toLocaleString('ro-RO')} h/zi din ${fmtDate(p.started).slice(0, 5)}${dpw}`);
    }
    if (st.hours_manual) bits.push(`${st.hours_manual > 0 ? '+' : '−'}${pjHours(Math.abs(st.hours_manual))} corecții`);
    if (p.status === 'pauza') bits.push('pe pauză');
    return bits.join(' · ') || 'pune o medie zilnică';
}

/* ═══════════════ PROIECT: CREARE / EDITARE ═══════════════ */
function renderColorPicker() {
    $('pjColorPicker').innerHTML = PJ_COLORS.map(c =>
        `<button type="button" class="pj-color${c === pjColor ? ' active' : ''}" style="--c:${c}"
                 aria-label="Culoare ${c}" onclick="pjColor='${c}';renderColorPicker()"></button>`).join('');
}

function openProjectModal(id) {
    const p = id ? pjProject(id) : null;
    $('projectModalTitle').textContent = p ? 'Editează proiectul' : 'Proiect nou';
    $('pjEditId').value = p ? p.id : '';
    $('pjNameInput').value = p ? p.name : '';
    $('pjDescInput').value = p ? (p.description || '') : '';
    $('pjStatusInput').value = p ? (p.status || 'activ') : 'activ';
    $('pjStartedInput').value = p ? (p.started || pjToday()) : pjToday();
    $('pjAvgInput').value = p ? (p.avg_hours || '') : 2;
    $('pjDpwInput').value = String(p ? (p.days_per_week || 7) : 7);
    $('pjEndedInput').value = p ? (p.ended || '') : '';
    $('pjCatsOut').value = p ? (p.cats_out || []).join(', ') : '';
    $('pjCatsIn').value = p ? (p.cats_in || []).join(', ') : '';
    setProjectTemplate(p ? (p.template || 'ore') : 'vanzari');
    if (!p) $('pjAvgInput').value = '';
    syncProjectStatus();
    pjColor = p ? (p.color || PJ_COLORS[0]) : PJ_COLORS[pjProjects.length % PJ_COLORS.length];
    renderColorPicker();
    $('pjDeleteBtn').style.display = p ? '' : 'none';
    openModal('projectModal');
    setTimeout(() => $('pjNameInput').focus(), 80);
}
// La un proiect nou, categoriile se schimbă odată cu felul lui (cât timp n-ai scris tu altele)
function setProjectTemplate(t) {
    const prev = PJ_TEMPLATES[pjTemplate], next = PJ_TEMPLATES[t];
    document.querySelectorAll('#projectModal .pj-tpl .seg-tab')
        .forEach(b => b.classList.toggle('active', b.dataset.tpl === t));
    const swap = (id, a, b) => {
        const v = $(id).value.trim();
        if (!v || v === a.join(', ')) $(id).value = b.join(', ');
    };
    swap('pjCatsOut', prev.out, next.out);
    swap('pjCatsIn', prev.in, next.in);
    pjTemplate = t;
    const sales = t === 'vanzari';
    $('pjAvgHint').textContent = sales
        ? 'Opțional: dacă vrei să vezi și cât câștigi pe oră, pune o medie zilnică.'
        : 'Orele se calculează singure din data pornirii. Cât e „Pe pauză”, nu se numără.';
}
const pjSplitCats = v => [...new Set(v.split(',').map(x => x.trim().toLowerCase()).filter(Boolean))];

function syncProjectStatus() {
    $('pjEndedGroup').style.display = $('pjStatusInput').value === 'inchis' ? '' : 'none';
}

function editCurrentProject() { if (pjCurrentId) openProjectModal(pjCurrentId); }

async function saveProject() {
    const name = $('pjNameInput').value.trim();
    if (!name) { flash('Dă-i un nume proiectului', 'error'); return; }
    const d = await post('/api/finance/project/save', {
        id: $('pjEditId').value || undefined, name,
        description: $('pjDescInput').value, status: $('pjStatusInput').value,
        started: $('pjStartedInput').value, color: pjColor,
        avg_hours: parseFloat($('pjAvgInput').value) || 0,
        template: pjTemplate,
        cats_out: pjSplitCats($('pjCatsOut').value),
        cats_in: pjSplitCats($('pjCatsIn').value),
        days_per_week: parseInt($('pjDpwInput').value, 10) || 7,
        ...($('pjStatusInput').value === 'inchis' ? { ended: $('pjEndedInput').value } : {})
    });
    if (d.status !== 'success') { flash(d.message || 'Eroare', 'error'); return; }
    closeModal('projectModal');
    pjCurrentId = d.project.id;
    flash('Proiect salvat', 'success');
    await loadProjects();
}

async function deleteProject() {
    const p = pjProject($('pjEditId').value);
    if (!p) return;
    if (!confirm(`Ștergi proiectul „${p.name}” cu tot jurnalul lui?\nTranzacțiile făcute deja în conturi rămân.`)) return;
    const d = await post('/api/finance/project/delete', { id: p.id });
    if (d.status !== 'success') { flash(d.message || 'Eroare', 'error'); return; }
    closeModal('projectModal');
    pjCurrentId = null;
    flash('Proiect șters', 'success');
    await loadProjects();
}

/* ═══════════════ MIȘCĂRI DE BANI ═══════════════ */
// Categoriile proiectului curent (vin gata din server, cu tot ce ai folosit deja)
function pjCategories(kind = 'cheltuiala') {
    const p = pjCurrent();
    const base = p ? (kind === 'incasare' ? p.cats_in : p.cats_out) : PJ_TEMPLATES.ore.out;
    const set = new Set(base || []);
    if (p && kind === 'cheltuiala') (p.budgets || []).forEach(b => set.add(b.category));
    return [...set];
}

function renderCatChips() {
    const cur = $('peCategory').value.trim().toLowerCase();
    const cats = pjCategories(pjEntryKind);
    $('peCatChips').innerHTML = cats.map(c =>
        `<button type="button" class="pj-chip${c === cur ? ' on' : ''}" role="radio" aria-checked="${c === cur}"
                 onclick="pickCat(this.dataset.c)" data-c="${esc(c)}">${esc(c)}</button>`).join('');
    $('pjCategoryList').innerHTML = cats.map(c => `<option value="${esc(c)}">`).join('');
}
function pickCat(c) {
    $('peCategory').value = $('peCategory').value.trim().toLowerCase() === c ? '' : c;
    syncCatChips();
}
function syncCatChips() {
    const cur = $('peCategory').value.trim().toLowerCase();
    document.querySelectorAll('#peCatChips .pj-chip').forEach(b => {
        const on = b.dataset.c === cur;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', on);
    });
}

// Ce ai mai scris: „cutii · 45 lei” o dată, apoi un singur tap
function renderRecent() {
    const p = pjCurrent(), seen = new Set(), out = [];
    if (pjEntryKind !== 'sponsorizare' && p) {
        for (const e of p.entries) {           // deja sortate, cele mai noi întâi
            if (e.kind !== pjEntryKind || !e.note) continue;
            const k = e.note.trim().toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            out.push(e);
            if (out.length >= 6) break;
        }
    }
    $('peRecent').innerHTML = out.length ? `<span class="pj-recent-lbl">Din nou</span>` + out.map(e =>
        `<button type="button" class="pj-recent-btn" onclick="useRecent('${e.id}')">
            <span>${esc(e.note)}</span><b class="mono">${moneyShort(e.amount)}</b></button>`).join('') : '';
}
function useRecent(id) {
    const e = pjCurrent().entries.find(x => x.id === id);
    if (!e) return;
    $('peAmount').value = e.amount;
    $('peNote').value = e.note;
    $('peCategory').value = e.category || '';
    syncCatChips();
    $('peAmount').focus();
    $('peAmount').select();
}

function setEntryKind(kind) {
    pjEntryKind = kind;
    document.querySelectorAll('#entryModal .pj-kind .seg-tab')
        .forEach(b => b.classList.toggle('active', b.dataset.kind === kind));
    $('peSpendRow').style.display = kind === 'cheltuiala' ? '' : 'none';
    $('peCatRow').style.display = kind === 'sponsorizare' ? 'none' : '';
    $('peKindHint').textContent = PJ_KIND_HINT[kind];
    const p = pjCurrent();
    $('entryModalTitle').textContent = `${PJ_ENTRY_TITLE[kind]}${p ? ' · ' + p.name : ''}`;
    if (!pjCategories(kind).includes($('peCategory').value.trim().toLowerCase())) $('peCategory').value = '';
    renderCatChips();
    renderRecent();
}

function openEntryModal(kind, prefill = {}) {
    if (!pjCurrent()) { flash('Alege sau creează întâi un proiect', 'error'); return; }
    $('peEventId').value = prefill.eventId || '';
    $('peAmount').value = prefill.amount || '';
    $('peDate').value = prefill.date || pjToday();
    $('peNote').value = prefill.note || '';
    $('peCategory').value = '';
    $('peSource').value = 'eu';
    $('peMore').open = false;
    $('peAccount').innerHTML = '<option value="">— doar evidență, nu mișca bani —</option>' +
        (_accounts || []).map(a => `<option value="${a.id}">${esc(a.icon || '')} ${esc(a.name)} · ${money(a.balance)}</option>`).join('');
    $('peJustTick').style.display = prefill.eventId ? '' : 'none';
    setEntryKind(kind);
    openModal('entryModal');
    setTimeout(() => $('peAmount').focus(), 80);
}

async function saveEntry() {
    const p = pjCurrent();
    const amount = parseFloat($('peAmount').value);
    if (!(amount > 0)) { flash('Pune o sumă', 'error'); return; }
    const fields = {
        project_id: p.id, kind: pjEntryKind, amount,
        date: $('peDate').value, note: $('peNote').value,
        category: $('peCategory').value, source: $('peSource').value,
        account_id: $('peAccount').value
    };
    const eventId = $('peEventId').value;
    const d = eventId
        ? await post('/api/finance/project/event/toggle', { ...fields, id: eventId, log: true })
        : await post('/api/finance/project/entry/add', fields);
    if (d.status !== 'success') { flash(d.message || 'Eroare', 'error'); return; }
    closeModal('entryModal');
    flash(`${PJ_ENTRY_TITLE[pjEntryKind]} · ${money(amount)}`, 'success');
    await loadProjects();
    if (fields.account_id && typeof loadAll === 'function') loadAll();   // soldurile conturilor s-au schimbat
}

async function deleteEntry(id) {
    const p = pjCurrent(), e = p && p.entries.find(x => x.id === id);
    if (!e) return;
    const extra = e.tx_id ? '\nSe șterge și tranzacția din cont.' : '';
    if (!confirm(`Ștergi ${PJ_KIND_LABEL[e.kind].toLowerCase()}a de ${money(e.amount)}?${extra}`)) return;
    const d = await post('/api/finance/project/entry/delete', { project_id: p.id, id });
    if (d.status !== 'success') { flash(d.message || 'Eroare', 'error'); return; }
    await loadProjects();
    if (e.tx_id && typeof loadAll === 'function') loadAll();
}

/* ═══════════════ ORE ═══════════════ */
function setTimeSign(sign) {
    pjTimeSign = sign;
    document.querySelectorAll('#timeModal .pj-sign .seg-tab')
        .forEach(b => b.classList.toggle('active', +b.dataset.sign === sign));
}

function openTimeModal() {
    if (!pjCurrent()) { flash('Alege sau creează întâi un proiect', 'error'); return; }
    setTimeSign(1);
    $('ptHours').value = '';
    $('ptDate').value = pjToday();
    $('ptNote').value = '';
    openModal('timeModal');
    setTimeout(() => $('ptHours').focus(), 80);
}

async function saveTime() {
    const abs = parseFloat($('ptHours').value);
    if (!(abs > 0)) { flash('Câte ore?', 'error'); return; }
    const hours = abs * pjTimeSign;
    const d = await post('/api/finance/project/time/add', {
        project_id: pjCurrentId, hours, date: $('ptDate').value, note: $('ptNote').value
    });
    if (d.status !== 'success') { flash(d.message || 'Eroare', 'error'); return; }
    closeModal('timeModal');
    flash(`${hours > 0 ? '+' : '−'}${pjHours(abs)} pe ${pjCurrent()?.name || 'proiect'}`, 'success');
    await loadProjects();
}

async function deleteTime(id) {
    if (!confirm('Ștergi corecția de ore?')) return;
    await post('/api/finance/project/time/delete', { project_id: pjCurrentId, id });
    await loadProjects();
}

/* ═══════════════ BUGETE ═══════════════ */
function budgetRowHtml(cat = '', amount = '') {
    return `<div class="pj-budget-row">
        <input type="text" class="form-input pb-cat" list="pjCategoryList" maxlength="40" placeholder="categorie" value="${esc(cat)}">
        <input type="number" class="form-input pb-amt" min="0" step="1" inputmode="decimal" placeholder="RON" value="${amount}">
        <button type="button" class="pj-x" aria-label="Scoate" onclick="this.parentElement.remove()">×</button>
    </div>`;
}
function addBudgetRow() {
    $('pbRows').insertAdjacentHTML('beforeend', budgetRowHtml());
    $('pbRows').lastElementChild.querySelector('.pb-cat').focus();
}
function openBudgetModal() {
    const p = pjCurrent();
    if (!p) return;
    $('pjCategoryList').innerHTML = pjCategories().map(c => `<option value="${esc(c)}">`).join('');
    const rows = (p.budgets || []).map(b => budgetRowHtml(b.category, b.amount));
    // categoriile în care ai cheltuit deja, dar fără plafon, apar goale
    Object.keys(p.stats.spent_by_cat || {}).forEach(c => {
        if (!(p.budgets || []).some(b => b.category === c)) rows.push(budgetRowHtml(c, ''));
    });
    $('pbRows').innerHTML = rows.join('') || budgetRowHtml();
    openModal('budgetModal');
}
async function saveBudgets() {
    const budgets = [...document.querySelectorAll('#pbRows .pj-budget-row')].map(r => ({
        category: r.querySelector('.pb-cat').value, amount: parseFloat(r.querySelector('.pb-amt').value)
    })).filter(b => b.category.trim() && b.amount >= 0);
    const d = await post('/api/finance/project/budgets', { project_id: pjCurrentId, budgets });
    if (d.status !== 'success') { flash(d.message || 'Eroare', 'error'); return; }
    closeModal('budgetModal');
    flash('Bugete salvate', 'success');
    await loadProjects();
}

/* ═══════════════ CALENDAR ═══════════════ */
function pjAllEvents() {
    const out = [];
    pjProjects.forEach(p => (p.events || []).forEach(e => out.push({ ...e, project: p })));
    return out.sort((a, b) => a.date.localeCompare(b.date));
}

function pjCalMove(delta) {
    if (delta === 0) {
        const d = new Date();
        pjCalMonth = new Date(d.getFullYear(), d.getMonth(), 1);
        pjSelectedDay = null;
    } else {
        pjCalMonth = new Date(pjCalMonth.getFullYear(), pjCalMonth.getMonth() + delta, 1);
    }
    renderPjCalendar();
    renderPjUpcoming();
}

function pjEventAmount(e) {
    if (!e.amount) return '';
    const sign = e.kind === 'plata' ? '−' : '+';
    return `<span class="pj-ev-amt ${e.kind === 'plata' ? 'neg' : 'pos'}">${sign}${moneyShort(e.amount)}</span>`;
}

function renderPjCalendar() {
    const y = pjCalMonth.getFullYear(), m = pjCalMonth.getMonth();
    $('pjCalTitle').textContent = `${PJ_MONTHS[m]} ${y}`;
    const first = new Date(y, m, 1);
    const offset = (first.getDay() + 6) % 7;          // luni = 0
    const start = new Date(y, m, 1 - offset);
    const today = pjToday();
    const byDay = {};
    pjAllEvents().forEach(e => (byDay[e.date] = byDay[e.date] || []).push(e));

    let monthIn = 0, monthOut = 0;
    let cells = '';
    for (let i = 0; i < 42; i++) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        const ds = pjDate(d);
        const inMonth = d.getMonth() === m;
        const evs = byDay[ds] || [];
        if (inMonth) evs.forEach(e => {
            if (e.kind === 'plata') monthOut += e.amount || 0;
            else if (e.kind === 'incasare' || e.kind === 'sponsorizare') monthIn += e.amount || 0;
        });
        const cls = ['pj-day', inMonth ? '' : 'out', ds === today ? 'today' : '',
            ds === pjSelectedDay ? 'sel' : '', evs.some(e => !e.done && ds < today) ? 'late' : ''].join(' ');
        const pills = evs.slice(0, 3).map(e =>
            `<button type="button" class="pj-ev k-${e.kind}${e.done ? ' done' : ''}" style="--pc:${esc(e.project.color || '#ff5a1f')}"
                     onclick="event.stopPropagation();openEventModal('${e.id}','${e.project.id}')" title="${esc(e.project.name)}: ${esc(e.title)}">
                <span class="pj-ev-t">${esc(e.title)}</span>${pjEventAmount(e)}</button>`).join('');
        const dots = evs.slice(0, 4).map(e => `<i style="--pc:${esc(e.project.color || '#ff5a1f')}" class="${e.done ? 'done' : ''}"></i>`).join('');
        cells += `<div class="${cls}" onclick="pjPickDay('${ds}')" role="button" tabindex="${inMonth ? 0 : -1}"
                       onkeydown="if(event.key==='Enter')pjPickDay('${ds}')" aria-label="${d.getDate()} ${PJ_MONTHS[d.getMonth()]}, ${evs.length} evenimente">
            <span class="pj-day-n">${d.getDate()}</span>
            <div class="pj-day-evs">${pills}${evs.length > 3 ? `<span class="pj-more">+${evs.length - 3}</span>` : ''}</div>
            <div class="pj-day-dots">${dots}</div>
        </div>`;
    }
    $('pjCalGrid').innerHTML = cells;
    $('pjCalSum').innerHTML = (monthIn || monthOut)
        ? `<span class="neg">−${money(monthOut)}</span><span class="pos">+${money(monthIn)}</span>`
        : '<span class="faint">nicio sumă planificată luna asta</span>';
}

// Click pe o zi: pe telefon arată ziua în lista de jos; a doua oară (sau pe desktop) adaugă eveniment
function pjPickDay(ds) {
    const narrow = window.matchMedia('(max-width: 720px)').matches;
    if (narrow && pjSelectedDay !== ds) {
        pjSelectedDay = ds;
        renderPjCalendar();
        renderPjUpcoming();
        $('pjUpTitle').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        return;
    }
    openEventModal(null, ds);
}

function renderPjUpcoming() {
    const today = pjToday();
    const all = pjAllEvents();
    let list, title;
    if (pjSelectedDay) {
        list = all.filter(e => e.date === pjSelectedDay);
        const [y, m, d] = pjSelectedDay.split('-');
        title = `${+d} ${PJ_MONTHS[+m - 1]} <button class="sec-action" onclick="pjSelectedDay=null;renderPjCalendar();renderPjUpcoming()">toate</button>
                 <button class="sec-action" onclick="openEventModal(null,'${pjSelectedDay}')">+ în ziua asta</button>`;
    } else {
        const horizon = pjDate(new Date(Date.now() + 30 * 86400000));
        list = all.filter(e => !e.done && e.date <= horizon);
        title = 'Urmează · restanțe și următoarele 30 de zile';
    }
    $('pjUpTitle').innerHTML = title;
    const box = $('pjUpcoming');
    if (!list.length) {
        box.innerHTML = `<div class="pj-empty">${pjProjects.length
            ? 'Nimic programat. Pune termenele, plățile și încasările așteptate — le vezi aici și în calendar.'
            : 'Creează un proiect, apoi pune-i termenele în calendar.'}</div>`;
        return;
    }
    box.innerHTML = list.map(e => {
        const late = !e.done && e.date < today;
        const money_ = e.amount ? pjEventAmount(e) : '';
        return `<div class="pj-up${e.done ? ' done' : ''}${late ? ' late' : ''}" style="--pc:${esc(e.project.color || '#ff5a1f')}">
            <button class="pj-tick" aria-label="${e.done ? 'Debifează' : 'Bifează'}" onclick="toggleEvent('${e.id}','${e.project.id}')">${e.done ? '✓' : ''}</button>
            <span class="pj-up-date mono">${fmtDate(e.date).slice(0, 5)}${late ? '<small>restant</small>' : ''}</span>
            <span class="pj-up-body" onclick="openEventModal('${e.id}','${e.project.id}')">
                <span class="pj-up-title">${esc(e.title)}</span>
                <span class="pj-up-meta"><span class="pj-dot"></span>${esc(e.project.name)} · ${PJ_KIND_LABEL[e.kind]}${e.note ? ' · ' + esc(e.note) : ''}</span>
            </span>
            ${money_}
        </div>`;
    }).join('');
}

function syncEventKind() {
    const money_ = ['plata', 'incasare', 'sponsorizare'].includes($('pvKind').value);
    $('pvAmountGroup').style.visibility = money_ ? 'visible' : 'hidden';
}

// openEventModal(eventId?, dateOrProjectId?, projectId?) — ultimele două sunt flexibile:
// (id, projectId) pentru editare, (null, '2026-12-01') pentru o zi, (null, null, projectId) din fișă
function openEventModal(eventId, a, b) {
    if (!pjProjects.length) { flash('Creează întâi un proiect', 'error'); openProjectModal(); return; }
    let ev = null, projectId = b || pjCurrentId, date = pjToday();
    if (eventId) {
        const p = pjProject(a);
        ev = p && p.events.find(e => e.id === eventId);
        projectId = a;
    } else if (a && /^\d{4}-\d{2}-\d{2}$/.test(a)) {
        date = a;
    }
    $('pvProject').innerHTML = pjProjects.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
    $('pvProject').value = projectId || pjProjects[0].id;
    $('pvProject').disabled = !!ev;
    $('eventModalTitle').textContent = ev ? 'Editează evenimentul' : 'Eveniment nou';
    $('pvEditId').value = ev ? ev.id : '';
    $('pvTitle').value = ev ? ev.title : '';
    $('pvDate').value = ev ? ev.date : date;
    $('pvKind').value = ev ? ev.kind : 'task';
    $('pvAmount').value = ev && ev.amount ? ev.amount : '';
    $('pvNote').value = ev ? (ev.note || '') : '';
    $('pvDeleteBtn').style.display = ev ? '' : 'none';
    syncEventKind();
    openModal('eventModal');
    setTimeout(() => $('pvTitle').focus(), 80);
}

async function saveEvent() {
    const title = $('pvTitle').value.trim();
    if (!title) { flash('Ce trebuie făcut?', 'error'); return; }
    const d = await post('/api/finance/project/event/save', {
        project_id: $('pvProject').value, id: $('pvEditId').value || undefined,
        title, date: $('pvDate').value, kind: $('pvKind').value,
        amount: parseFloat($('pvAmount').value) || 0, note: $('pvNote').value
    });
    if (d.status !== 'success') { flash(d.message || 'Eroare', 'error'); return; }
    closeModal('eventModal');
    // calendarul sare la luna evenimentului
    const [y, m] = $('pvDate').value.split('-').map(Number);
    pjCalMonth = new Date(y, m - 1, 1);
    flash('Pus în calendar', 'success');
    await loadProjects();
}

async function deleteEvent() {
    if (!confirm('Ștergi evenimentul din calendar?')) return;
    await post('/api/finance/project/event/delete', { project_id: $('pvProject').value, id: $('pvEditId').value });
    closeModal('eventModal');
    await loadProjects();
}

// Bifarea unei plăți / încasări cu sumă deschide formularul de bani precompletat
async function toggleEvent(id, projectId) {
    const p = pjProject(projectId), e = p && p.events.find(x => x.id === id);
    if (!e) return;
    if (!e.done && e.amount > 0 && ['plata', 'incasare', 'sponsorizare'].includes(e.kind)) {
        pjCurrentId = projectId;
        renderPjTable(); renderPjDetail();
        openEntryModal(e.kind === 'plata' ? 'cheltuiala' : e.kind,
            { eventId: e.id, amount: e.amount, note: e.title, date: pjToday() });
        return;
    }
    const d = await post('/api/finance/project/event/toggle', { project_id: projectId, id });
    if (d.status !== 'success') { flash(d.message || 'Eroare', 'error'); return; }
    await loadProjects();
}

async function tickEventOnly() {
    const id = $('peEventId').value;
    if (!id) return;
    const d = await post('/api/finance/project/event/toggle', { project_id: pjCurrentId, id });
    if (d.status !== 'success') { flash(d.message || 'Eroare', 'error'); return; }
    closeModal('entryModal');
    await loadProjects();
}

/* ═══════════════ PALETA DE COMENZI (Ctrl K) ═══════════════ */
window.pjPaletteActions = () => [
    { icon: '＋', label: 'Proiect nou', sub: 'bani · proiecte', run: () => { switchTab('proiecte'); openProjectModal(); } },
    ...pjProjects.filter(p => (p.status || 'activ') === 'activ').slice(0, 6).flatMap(p => [
        { icon: '⏱', label: `Corecție ore ${p.name}`, sub: 'proiecte', run: () => { switchTab('proiecte'); selectProject(p.id); openTimeModal(); } },
        { icon: '−', label: `Am cumpărat · ${p.name}`, sub: 'proiecte', run: () => { switchTab('proiecte'); selectProject(p.id); openEntryModal('cheltuiala'); } },
        { icon: '+', label: `Am vândut · ${p.name}`, sub: 'proiecte', run: () => { switchTab('proiecte'); selectProject(p.id); openEntryModal('incasare'); } }
    ])
];

document.addEventListener('DOMContentLoaded', loadProjects);
