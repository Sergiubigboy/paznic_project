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

const PJ_COLORS = ['#ff5a1f', '#ffb22e', '#93e07a', '#6fb6ff', '#ff7aa8', '#c9a7ff', '#5fd4c4', '#f2ecdf'];
const PJ_STATUS = { activ: ['Activ', 'ok'], pauza: ['Pe pauză', 'warn'], inchis: ['Închis', ''] };
const PJ_KIND_LABEL = {
    cheltuiala: 'Cheltuială', sponsorizare: 'Sponsorizare', incasare: 'Încasare',
    task: 'Task', termen: 'Termen', plata: 'Plată'
};
const PJ_KIND_HINT = {
    cheltuiala: 'Bani ieșiți pe proiect. Alege dacă au fost din buzunarul tău sau din banii de sponsorizare.',
    sponsorizare: 'Bani primiți ca să-i bagi în proiect (sponsori, granturi). Nu e profit — e buget de cheltuit.',
    incasare: 'Bani primiți înapoi din proiect: vânzări, clienți, contracte. Asta e cifra de afaceri.'
};
const PJ_DEFAULT_CATS = ['servere', 'software', 'hardware', 'marketing', 'design', 'transport', 'taxe', 'echipă', 'altele'];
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
    $('pjOwnSub').textContent = `${pjHours(t.hours || 0)} lucrate în total`;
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
    $('pjdKpis').innerHTML = [
        kpi('Ore', pjHours(st.hours), p.time.length ? `${p.time.length} sesiuni` : 'nimic logat'),
        kpi('Băgat de tine', money(st.spent_own), st.spent_sponsor ? `+ ${money(st.spent_sponsor)} din sponsorizări` : ''),
        kpi('Sponsorizări', money(st.sponsor), st.sponsor ? `${money(st.sponsor_left)} rămași` : '', st.sponsor_left < 0 ? 'neg' : ''),
        kpi('Încasat', money(st.income), ''),
        kpi('Net', pjSigned(st.net), st.per_hour != null ? `${money(st.per_hour)} / oră` : '', st.net > 0 ? 'pos' : st.net < 0 ? 'neg' : ''),
        kpi('Planificat', `<span class="neg">−${moneyShort(st.planned_out)}</span> <span class="pos">+${moneyShort(st.planned_in)}</span>`,
            `${st.open_events} în calendar`)
    ].join('');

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
                <span class="pj-log-note">${esc(e.note || 'lucru')}</span>
                <span class="pj-log-amt mono">${pjHours(e.hours)}</span>
                <button class="pj-x" aria-label="Șterge" onclick="deleteTime('${e.id}')">×</button></div>`;
        }
        const sign = e.kind === 'cheltuiala' ? -1 : 1;
        const meta = [
            e.kind === 'cheltuiala' && e.category ? esc(e.category) : '',
            e.kind === 'cheltuiala' && e.source === 'sponsor' ? 'din sponsorizare' : '',
            e.account_id ? `cont: ${esc(acc(e.account_id)?.name || '?')}` : ''
        ].filter(Boolean).join(' · ');
        return `<div class="pj-log-row">
            <span class="pj-log-date mono">${fmtDate(e.date)}</span>
            <span class="pj-log-kind t-${e.kind}">${PJ_KIND_LABEL[e.kind]}</span>
            <span class="pj-log-note">${esc(e.note || PJ_KIND_LABEL[e.kind])}${meta ? `<small>${meta}</small>` : ''}</span>
            <span class="pj-log-amt mono ${sign < 0 ? 'neg' : 'pos'}">${sign < 0 ? '−' : '+'}${money(e.amount)}</span>
            <button class="pj-x" aria-label="Șterge" onclick="deleteEntry('${e.id}')">×</button></div>`;
    }).join('') : `<div class="pj-empty">Nimic încă. Loghează ore și bani pe măsură ce se întâmplă — tabelul de sus se face singur.</div>`;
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
    pjColor = p ? (p.color || PJ_COLORS[0]) : PJ_COLORS[pjProjects.length % PJ_COLORS.length];
    renderColorPicker();
    $('pjDeleteBtn').style.display = p ? '' : 'none';
    openModal('projectModal');
    setTimeout(() => $('pjNameInput').focus(), 80);
}
function editCurrentProject() { if (pjCurrentId) openProjectModal(pjCurrentId); }

async function saveProject() {
    const name = $('pjNameInput').value.trim();
    if (!name) { flash('Dă-i un nume proiectului', 'error'); return; }
    const d = await post('/api/finance/project/save', {
        id: $('pjEditId').value || undefined, name,
        description: $('pjDescInput').value, status: $('pjStatusInput').value,
        started: $('pjStartedInput').value, color: pjColor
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
function pjCategories() {
    const set = new Set(PJ_DEFAULT_CATS);
    pjProjects.forEach(p => {
        (p.budgets || []).forEach(b => set.add(b.category));
        (p.entries || []).forEach(e => e.category && set.add(e.category));
    });
    return [...set];
}

function setEntryKind(kind) {
    pjEntryKind = kind;
    document.querySelectorAll('#entryModal .pj-kind .seg-tab')
        .forEach(b => b.classList.toggle('active', b.dataset.kind === kind));
    $('peSpendRow').style.display = kind === 'cheltuiala' ? '' : 'none';
    $('peKindHint').textContent = PJ_KIND_HINT[kind];
    const p = pjCurrent();
    $('entryModalTitle').textContent = `${PJ_KIND_LABEL[kind]}${p ? ' · ' + p.name : ''}`;
}

function openEntryModal(kind, prefill = {}) {
    if (!pjCurrent()) { flash('Alege sau creează întâi un proiect', 'error'); return; }
    $('peEventId').value = prefill.eventId || '';
    $('peAmount').value = prefill.amount || '';
    $('peDate').value = prefill.date || pjToday();
    $('peNote').value = prefill.note || '';
    $('peCategory').value = '';
    $('peSource').value = 'eu';
    $('pjCategoryList').innerHTML = pjCategories().map(c => `<option value="${esc(c)}">`).join('');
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
    flash(`${PJ_KIND_LABEL[pjEntryKind]} · ${money(amount)}`, 'success');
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
function openTimeModal() {
    if (!pjCurrent()) { flash('Alege sau creează întâi un proiect', 'error'); return; }
    $('ptHours').value = '';
    $('ptDate').value = pjToday();
    $('ptNote').value = '';
    openModal('timeModal');
    setTimeout(() => $('ptHours').focus(), 80);
}

async function saveTime() {
    const hours = parseFloat($('ptHours').value);
    if (!(hours > 0)) { flash('Câte ore?', 'error'); return; }
    const d = await post('/api/finance/project/time/add', {
        project_id: pjCurrentId, hours, date: $('ptDate').value, note: $('ptNote').value
    });
    if (d.status !== 'success') { flash(d.message || 'Eroare', 'error'); return; }
    closeModal('timeModal');
    flash(`${pjHours(hours)} pe ${pjCurrent()?.name || 'proiect'}`, 'success');
    await loadProjects();
}

async function deleteTime(id) {
    if (!confirm('Ștergi sesiunea de lucru?')) return;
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
        { icon: '⏱', label: `Ore pe ${p.name}`, sub: 'proiecte', run: () => { switchTab('proiecte'); selectProject(p.id); openTimeModal(); } },
        { icon: '−', label: `Cheltuială ${p.name}`, sub: 'proiecte', run: () => { switchTab('proiecte'); selectProject(p.id); openEntryModal('cheltuiala'); } },
        { icon: '+', label: `Încasare ${p.name}`, sub: 'proiecte', run: () => { switchTab('proiecte'); selectProject(p.id); openEntryModal('incasare'); } }
    ])
];

document.addEventListener('DOMContentLoaded', loadProjects);
