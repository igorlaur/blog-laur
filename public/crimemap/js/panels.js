/* SP Mapa do Crime — painéis de análise (resumo, evolução, rankings, comparativos, Butantã, assistente, metodologia, exportação) */
const P = { series: [], chart: null, evoMode: 'mensal', radius: 500, addrs: [], tab: 'res', table: null, rankSel: 'dist_top', rankCat: 'todos', cmpScope: 'rua', sort: 'cresc' };
window.P = P;
const NF = CM.fmt, MONTHS = CM.monthLabel;
const dnames = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const lastM = () => CM.lastMonth();
const REF = () => CM.S.butanta.refs;

window.initPanels = function () {
  P.series = [{ name: 'BNH', ll: REF().bnh.ll, color: '#8b5cf6' }, { name: 'Vila Indiana', ll: REF().vila_indiana.ll, color: '#22c55e' }];
  renderMethodology(); renderRankShell(); renderCmpShell(); renderButShell(); renderIA(); renderEvoShell();
  CM.loadHeat().then(() => CM.buildIndexDist());
  $$('[data-ex]').forEach(b => b.onclick = () => exportAs(b.dataset.ex));
  openTab('res');
};
window.onTab = (t) => { P.tab = t; if (t === 'res') renderSummary(); if (t === 'evo') renderEvo(); if (t === 'rank') renderRank(); if (t === 'cmpT') renderCmp(); if (t === 'but') renderBut(); };
window.onViewChanged = (my) => { if (P.tab === 'res') renderSummary(); if (P.tab === 'rank') renderRank(); if (P.tab === 'cmpT') renderCmp(); if (P.tab === 'evo') renderEvo(); if (P.tab === 'but') renderBut(); };
window.goButanta = () => { ST.map.flyTo({ center: [-46.7285, -23.5755], zoom: 13.4, pitch: 0 }); openTab('but'); };
window.onAddressPicked = (x) => { if (P.tab === 'cmpT') addAddress(x); };

/* ================= RESUMO ================= */
let sumSeq = 0;
async function renderSummary() {
  const el = $('#tab-res'), my = ++sumSeq, R = ST.R, S = CM.S; if (!R) return;
  el.innerHTML = '<p class="muted">Calculando…</p>';
  const z = ST.map.getZoom();
  if (z < 11.5) { // município via agregados distritais
    if (!S.aggDist) S.aggDist = await (await fetch(S.base + 'agg_dist.json')).json();
    const A = S.aggDist, m0 = CM.monthOfDay(R.c0), m1 = CM.monthOfDay(R.c1), pm0 = CM.monthOfDay(R.p0), pm1 = CM.monthOfDay(R.p1); let cur = 0, prv = 0; const bc = new Map(), bp = new Map();
    A.rows.forEach(([d, c, m, n]) => { if (!F.cats.has(c)) return; if (m >= m0 && m <= m1) { cur += n; bc.set(c, (bc.get(c) || 0) + n); } if (m >= pm0 && m <= pm1) { prv += n; bp.set(c, (bp.get(c) || 0) + n); } });
    if (my !== sumSeq) return;
    el.innerHTML = `<h3>Município de São Paulo</h3>${kpiHtml(cur, prv)}<p class="note">Resolução mensal (meses que tocam o período). Considera só boletins com coordenada (${(S.meta.n_geo / S.meta.n_records * 100).toFixed(0)}% do total). Aproxime o mapa (zoom 11,5+) para ver a análise da área visível, com horários e dias da semana.</p>${catTable(bc, bp)}${sensNote()}`; P.table = { title: 'Resumo município', header: ['Categoria', 'Anterior', 'Atual'], rows: [...bc.entries()].map(([c, n]) => [S.cats[c].label, bp.get(c) || 0, n]) }; return;
  }
  const bb = viewBBox(), keys = CM.chunkKeysFor(...bb), o = { cur: 0, prv: 0, bc: new Map(), bp: new Map(), h: new Array(24).fill(0), d: new Array(7).fill(0) };
  await CM.scanChunks(keys, ST.pass, R, (lon, lat, cat, day, hour, isCur) => { if (lon < bb[0] || lon > bb[2] || lat < bb[1] || lat > bb[3]) return; if (isCur) { o.cur++; o.bc.set(cat, (o.bc.get(cat) || 0) + 1); if (hour < 24) o.h[hour]++; o.d[CM.dowOf(day)]++; } else { o.prv++; o.bp.set(cat, (o.bp.get(cat) || 0) + 1); } });
  if (my !== sumSeq) return;
  const mxH = Math.max(1, ...o.h), per = [['Madrugada 00–05h', 0, 5], ['Manhã 06–11h', 6, 11], ['Tarde 12–17h', 12, 17], ['Noite 18–23h', 18, 23]].map(([l, a, b]) => ({ label: l, v: o.h.slice(a, b + 1).reduce((x, y) => x + y, 0) }));
  el.innerHTML = `<h3>Área visível no mapa</h3>${kpiHtml(o.cur, o.prv)}<p class="note">${periodTxt(R)}</p>
    <div class="card"><h4>Horário</h4><div style="display:flex;align-items:flex-end;gap:2px;height:70px">${o.h.map((v, h) => `<div title="${h}h: ${v}" style="flex:1;background:var(--pu);opacity:.85;height:${v / mxH * 100}%;min-height:1px;border-radius:2px 2px 0 0"></div>`).join('')}</div><div class="muted" style="display:flex;justify-content:space-between;font-size:10px"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>23h</span></div>${bars(per, 'var(--pu2)')}</div>
    <div class="card"><h4>Dia da semana</h4>${bars(o.d.map((v, i) => ({ label: dnames[i], v })), '#14b8a6')}</div>${catTable(o.bc, o.bp)}${sensNote()}`;
  P.table = { title: 'Resumo área visível', header: ['Categoria', 'Anterior', 'Atual'], rows: [...o.bc.keys()].map(c => [CM.S.cats[c].label, o.bp.get(c) || 0, o.bc.get(c)]) };
}
function kpiHtml(cur, prv) { return `<div class="kpis"><div class="kpi"><b>${NF(cur)}</b><span>boletins no período atual</span></div><div class="kpi"><b>${NF(prv)}</b><span>período anterior</span></div><div class="kpi"><b>${NF(cur - prv)}</b><span>variação absoluta</span></div><div class="kpi"><b>${pctHtml(cur, prv)}</b><span>variação percentual</span></div></div>`; }
function catTable(bc, bp) {
  const ids = new Set([...bc.keys(), ...bp.keys()]); const rows = [...ids].map(c => [c, bp.get(c) || 0, bc.get(c) || 0]).sort((a, b) => b[2] - a[2]);
  return `<div class="card"><h4>Por tipo de crime</h4><table><tr><th>Tipo</th><th>Anterior</th><th>Atual</th><th>Var.</th></tr>${rows.map(([c, p, n]) => `<tr><td><span style="color:${CM.S.cats[c].color}">●</span> ${esc(CM.S.cats[c].label)}</td><td>${NF(p)}</td><td>${NF(n)}</td><td>${pctHtml(n, p)}</td></tr>`).join('')}</table></div>`;
}
const sensNote = () => `<p class="note">🔒 Crimes sexuais não aparecem no mapa: a SSP veda a divulgação do endereço. Veja-os agregados por distrito/delegacia na aba Rankings.</p>`;

/* ================= EVOLUÇÃO (gráfico de linhas) ================= */
function renderEvoShell() {
  $('#tab-evo').innerHTML = `<h3>Evolução histórica</h3>
   <div class="row" style="margin-top:0"><select id="evoMode"><option value="mensal">Evolução mensal</option><option value="anual">Evolução anual (último ano parcial)</option><option value="12m">Últimos 12 meses de cada ano</option><option value="mesmo">Mesmo intervalo de meses de cada ano</option><option value="mm">Média móvel (3 meses)</option><option value="pct">Comparação percentual (mesmo intervalo)</option></select>
   <select id="evoR" style="width:110px"><option>100</option><option selected>500</option><option>250</option><option>1000</option><option>2000</option><option>5000</option></select></div>
   <div class="btns" id="evoSeries"></div><div class="btns"><button class="btn p" id="evoAddCenter">+ Centro do mapa</button><select id="evoAddPlace" style="width:auto"><option value="">+ Local do Butantã…</option>${CM.S.butanta.places.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('')}</select></div>
   <div class="card"><canvas id="evoChart" height="230"></canvas></div><p class="note" id="evoNote"></p><div id="evoTbl"></div>`;
  $('#evoMode').onchange = (e) => { P.evoMode = e.target.value; renderEvo(); }; $('#evoR').onchange = (e) => { P.radius = +e.target.value; renderEvo(); };
  $('#evoAddCenter').onclick = () => { const c = ST.map.getCenter(); P.series.push({ name: 'Centro ' + c.lat.toFixed(4) + ', ' + c.lng.toFixed(4), ll: [c.lng, c.lat], color: nextColor() }); renderEvo(); };
  $('#evoAddPlace').onchange = (e) => { if (e.target.value === '') return; const p = CM.S.butanta.places[+e.target.value]; P.series.push({ name: p.name, ll: p.ll, color: nextColor() }); e.target.value = ''; renderEvo(); };
}
const PAL = ['#8b5cf6', '#22c55e', '#f97316', '#38bdf8', '#ec4899', '#eab308'];
const nextColor = () => PAL[P.series.length % PAL.length];
const serCache = new Map();
async function seriesFor(s) {
  const k = [s.ll.join(','), P.radius, [...F.cats].sort().join('.'), F.dow.join(''), F.hours.join('.')].join('|');
  if (!serCache.has(k)) serCache.set(k, await CM.monthlySeries(s.ll, P.radius, CM.makeFilter(RAW_FILTER())));
  return serCache.get(k);
}
let evoSeq = 0;
async function renderEvo() {
  if (!$('#evoChart')) return; const my = ++evoSeq;
  $('#evoSeries').innerHTML = P.series.map((s, i) => `<button class="btn" style="border-color:${s.color}" data-rm="${i}">● ${esc(s.name)} ✕</button>`).join(''); $$('#evoSeries [data-rm]').forEach(b => b.onclick = () => { P.series.splice(+b.dataset.rm, 1); renderEvo(); });
  const all = await Promise.all(P.series.map(seriesFor)); if (my !== evoSeq) return;
  const m0 = CM.seriesStartMonth([...F.cats]), mL = lastM(), mode = P.evoMode;
  let labels = [], datasets = [], extra = {};
  const tot = (ser, a, b) => { let t = 0; for (let m = a; m <= b; m++) t += ser[m] || 0; return t; };
  const lastYearIdx = Math.floor(mL / 12), endM = mL % 12; // meses completos do último ano: jan..endM
  if (mode === 'mensal' || mode === 'mm') {
    for (let m = m0; m <= mL; m++) labels.push(MONTHS(m));
    datasets = all.map((ser, i) => { let d = []; for (let m = m0; m <= mL; m++) d.push(mode === 'mm' ? (m - 2 >= m0 ? (ser[m] + ser[m - 1] + ser[m - 2]) / 3 : null) : ser[m]); return { label: P.series[i].name, data: d, borderColor: P.series[i].color, backgroundColor: P.series[i].color + '33', tension: .25, pointRadius: 2, spanGaps: false }; });
    extra = { period: (i) => labels[i], prev: (s, i) => (m0 + i - 12 >= m0 ? s.data[i - 12] : null), note: 'A SSP registra com atraso: o último mês pode estar incompleto.' };
  } else {
    const y0 = Math.ceil(m0 / 12), ys = []; for (let y = y0; y <= lastYearIdx; y++) ys.push(y);
    const val = (ser, y) => mode === 'anual' ? tot(ser, y * 12, y === lastYearIdx ? mL : y * 12 + 11) : mode === '12m' ? tot(ser, mL - 11 - 12 * (lastYearIdx - y), mL - 12 * (lastYearIdx - y)) : tot(ser, y * 12, y * 12 + endM);
    const lbl = (y) => mode === '12m' ? `${MONTHS(mL - 11 - 12 * (lastYearIdx - y))} – ${MONTHS(mL - 12 * (lastYearIdx - y))}` : mode === 'anual' ? (y === lastYearIdx ? `${2019 + y}*` : `${2019 + y}`) : `jan–${MONTHS(y * 12 + endM).slice(0, 3)}/${2019 + y}`;
    if (mode === '12m') { ys.length = 0; for (let k = 0; mL - 11 - 12 * k >= m0; k++) ys.unshift(lastYearIdx - k); }
    labels = ys.map(lbl);
    datasets = all.map((ser, i) => { const raw = ys.map(y => val(ser, y)); let d = raw; if (mode === 'pct') d = raw.map((v, k) => k ? (raw[k - 1] ? (v - raw[k - 1]) / raw[k - 1] * 100 : null) : null); return { label: P.series[i].name, data: d, raw, borderColor: P.series[i].color, backgroundColor: P.series[i].color + '33', tension: .2, pointRadius: 4, spanGaps: false, segment: mode === 'anual' ? { borderDash: c => c.p1DataIndex === ys.length - 1 ? [6, 4] : undefined } : undefined }; });
    extra = { period: (i) => labels[i], prev: (s, i) => (i ? (s.raw ? s.raw[i - 1] : null) : null), note: mode === 'anual' ? '* ano em andamento (jan–' + MONTHS(mL).slice(0, 3) + '): não comparável com anos completos — use “Mesmo intervalo de meses”.' : mode === 'pct' ? 'Variação % de cada ano sobre o anterior, sempre no mesmo intervalo de meses.' : '' };
  }
  const ctx = $('#evoChart'); const col = getComputedStyle(document.body).getPropertyValue('--mut').trim();
  const cfg = { type: 'line', data: { labels, datasets }, options: { responsive: true, interaction: { mode: 'index', intersect: false }, plugins: { legend: { labels: { color: col, boxWidth: 10 } }, tooltip: { callbacks: {
    title: (it) => { const i = it[0].dataIndex; return mode === 'mensal' || mode === 'mm' ? `Mês: ${labels[i]} (${CM.br(CM.monthStart(m0 + i))} a ${CM.br(Math.min(CM.monthStart(m0 + i + 1) - 1, CM.S.last))})` : `Período: ${labels[i]}`; },
    label: (c) => { const s = c.dataset, i = c.dataIndex, v = c.parsed.y; const pv = mode === 'mensal' || mode === 'mm' ? (i >= 12 ? s.data[i - 12] : null) : (mode === 'pct' ? null : (i ? s.raw?.[i - 1] : null)); if (mode === 'pct') return `${s.label}: ${v == null ? 'n/d' : v.toFixed(1).replace('.', ',') + '%'} (sobre ${labels[i - 1] || '—'}: ${NF(s.raw[i])} vs ${NF(s.raw[i - 1] || 0)})`; if (v == null) return s.label + ': n/d'; const d = pv == null ? '' : ` | anterior: ${NF(pv)} | var.: ${NF(v - pv)} (${pv ? ((v - pv) / pv * 100).toFixed(1).replace('.', ',') + '%' : 'Novo'})`; return `${s.label}: ${NF(v)}${d}`; } } } }, scales: { x: { ticks: { color: col, maxTicksLimit: 12 }, grid: { color: 'rgba(127,127,160,.12)' } }, y: { ticks: { color: col }, grid: { color: 'rgba(127,127,160,.12)' }, beginAtZero: true } } } };
  if (P.chart) { P.chart.data = cfg.data; P.chart.options = cfg.options; P.chart.update(); } else P.chart = new Chart(ctx, cfg);
  const warnStart = m0 > 0 ? `Série iniciada em ${MONTHS(m0)}: algumas categorias selecionadas só têm dados desde 2022 (SPDados). Desde 2019 existem: celular, veículo, homicídio doloso e latrocínio.` : '';
  $('#evoNote').innerHTML = [extra.note, warnStart, 'Ruptura de série: a SSP trocou o sistema de registro (R.D.O. → S.P.J.) entre 2022 e 2023; quedas bruscas nesse período podem refletir o sistema, não a criminalidade.'].filter(Boolean).join('<br>');
  P.table = { title: 'Evolução', header: ['Período', ...P.series.map(s => s.name)], rows: labels.map((l, i) => [l, ...datasets.map(d => d.data[i] == null ? '' : Math.round(d.data[i] * 10) / 10)]) };
  $('#evoTbl').innerHTML = `<div class="card"><table><tr><th>Período</th>${P.series.map(s => `<th>${esc(s.name)}</th>`).join('')}</tr>${labels.slice(-14).map((l, k, a) => { const i = labels.length - a.length + k; return `<tr><td>${l}</td>${datasets.map(d => `<td>${d.data[i] == null ? '—' : NF(d.data[i])}</td>`).join('')}</tr>`; }).join('')}</table></div>`;
}

/* ================= RANKINGS ================= */
const RANKS = [['dist_top', 'Distritos com mais ocorrências (escolha o tipo)'], ['dist_low', 'Distritos com menos ocorrências (mín. 50 boletins)'], ['dist_up', 'Distritos que mais pioraram'], ['dist_down', 'Distritos que mais melhoraram'],
  ['rua_roubo', 'Ruas com mais roubos (Butantã e arredores)'], ['rua_furto', 'Ruas com mais furtos (Butantã e arredores)'], ['seg', 'Segmentos de 50 m (Butantã e arredores)'], ['quadra', 'Quadras entre cruzamentos (Butantã e arredores)'], ['dp', 'Delegacias (circunscrição) — inclui sem coordenada'], ['bairro', 'Bairros (declarado no BO), por ano'], ['sens', '🔒 Crimes sexuais por distrito policial (agregado)']];
/* A SSP não publica a delegacia de circunscrição nos arquivos de 2023–2025 (meses 48–83 desde jan/2019). */
const dpGap = (a, b, c, d) => { const hit = (x, y) => x <= 83 && y >= 48; return hit(a, b) || hit(c, d) ? '<br><b>⚠ Atenção:</b> a SSP deixou a circunscrição em branco nos arquivos de 2023 a 2025; períodos que tocam esses anos aparecem subestimados e as variações não são confiáveis. Use um período dentro de 2026 (ou 2022) para comparar delegacias.' : ''; };
function renderRankShell() { $('#tab-rank').innerHTML = `<h3>Rankings interativos</h3><select id="rankSel">${RANKS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><div id="rkDistOpts"><label class="lbl">Tipo de crime</label><select id="rkCat"></select><label class="lbl">Medida (ranking e cor do mapa)</label><select id="rkColor"><option value="pop">Por 100 mil habitantes (IBGE, Censo 2022)</option><option value="total">Total de boletins</option><option value="km2">Por km²</option></select><label class="chk"><input type="checkbox" id="rkPaint" checked> Colorir os distritos no mapa por este ranking</label><div id="rkLeg" class="rdleg"></div></div><div class="row"><label class="chk" style="margin:0"><input type="checkbox" id="rankVis"> Só área visível no mapa</label></div><div id="rankOut"></div>`; $('#rankSel').onchange = (e) => { P.rankSel = e.target.value; renderRank(); }; $('#rankVis').onchange = renderRank; ['rkCat', 'rkColor', 'rkPaint'].forEach(id => $('#' + id).onchange = renderRank); }
function fillRkCat() { const el = $('#rkCat'); if (!el || el.options.length) return; const S = CM.S; el.innerHTML = `<option value="f">Tipos marcados nos filtros</option><option value="g:roubo">Todos os roubos</option><option value="g:furto">Todos os furtos</option>` + S.cats.filter(c => !c.sensitive).map(c => `<option value="${c.idx}">${esc(c.label)}</option>`).join(''); }
function tbl(header, rows, onclickKey) { return `<table><tr>${header.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map((r, i) => `<tr class="click" data-i="${i}"><td>${r.slice(0, 1)}</td>${r.slice(1).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`; }
async function renderRank() {
  const out = $('#rankOut'); if (!out) return; const tk = P.rkTok = (P.rkTok || 0) + 1; out.innerHTML = '<p class="muted">Calculando…</p>'; const S = CM.S, R = ST.R, k = P.rankSel; const vis = $('#rankVis')?.checked; let rows = [], header = [], note = '', go = null;
  const m0 = CM.monthOfDay(R.c0), m1 = CM.monthOfDay(R.c1), pm0 = CM.monthOfDay(R.p0), pm1 = CM.monthOfDay(R.p1);
  const catsFor = (pref) => new Set([...F.cats].filter(i => !pref || S.cats[i].id.startsWith(pref)));
  const dOpts = $('#rkDistOpts'); if (dOpts) dOpts.hidden = !k.startsWith('dist'); if (!k.startsWith('dist')) window.rankMap?.(null);
  if (k.startsWith('dist')) {
    if (!S.aggDist) S.aggDist = await (await fetch(S.base + 'agg_dist.json')).json(); const A = S.aggDist;
    if (!S.popDist) S.popDist = (await (await fetch(S.base + 'pop_dist.json')).json()).pop;
    fillRkCat(); const ck = $('#rkCat')?.value || 'f', cm = $('#rkColor')?.value || 'pop';
    const only = ck === 'f' ? F.cats : ck.startsWith('g:') ? new Set(S.cats.filter(c => !c.sensitive && c.id.startsWith(ck.slice(2))).map(c => c.idx)) : new Set([+ck]);
    const tipo = ck === 'f' ? 'tipos marcados nos filtros' : ck === 'g:roubo' ? 'todos os roubos' : ck === 'g:furto' ? 'todos os furtos' : S.cats[+ck].label;
    const cur = new Array(A.names.length).fill(0), prv = cur.slice(); A.rows.forEach(([d, c, m, n]) => { if (!only.has(c)) return; if (m >= m0 && m <= m1) cur[d] += n; if (m >= pm0 && m <= pm1) prv[d] += n; });
    let idx = A.names.map((_, i) => i); const feats = S.dist.features; if (vis) { const b = ST.map.getBounds(); idx = idx.filter(i => { const bb = feats[i].geometry; const c = bboxOf(bb); return !(c[2] < b.getWest() || c[0] > b.getEast() || c[3] < b.getSouth() || c[1] > b.getNorth()); }); }
    const pop = (i) => S.popDist[feats[i].properties.name] || 0, dens = (i) => cur[i] / feats[i].properties.area_km2, p100 = (i) => pop(i) ? cur[i] / pop(i) * 1e5 : NaN;
    const met = cm === 'pop' ? p100 : cm === 'km2' ? dens : (i) => cur[i], chg = (i) => prv[i] >= 50 ? (cur[i] - prv[i]) / prv[i] * 100 : NaN;
    if (k === 'dist_top') idx.sort((a, b) => (met(b) || 0) - (met(a) || 0)); else if (k === 'dist_low') idx = idx.filter(i => cur[i] >= 50).sort((a, b) => met(a) - met(b)); else if (k === 'dist_up') idx = idx.filter(i => prv[i] >= 50).sort((a, b) => chg(b) - chg(a)); else idx = idx.filter(i => prv[i] >= 50).sort((a, b) => chg(a) - chg(b));
    idx = idx.slice(0, 20); header = ['Distrito', 'Anterior', 'Atual', 'Var.', 'por 100 mil hab.', 'por km²']; rows = idx.map(i => [esc(A.names[i]), NF(prv[i]), NF(cur[i]), pctHtml(cur[i], prv[i]), NF(Math.round(p100(i))), NF(dens(i))]);
    go = (r) => { const c = bboxOf(feats[idx[r]].geometry); ST.map.fitBounds([[c[0], c[1]], [c[2], c[3]]], { padding: 60 }); };
    note = `Tipo: <b>${esc(tipo)}</b>. Boletins georreferenciados por distrito (OSM), resolução mensal; população do IBGE (Censo 2022). “Menos” exige ≥ 50 boletins e não indica segurança: pode refletir subnotificação. Por morador, o centro e polos comerciais ficam altos por causa da população flutuante.`;
    P.table = { title: RANKS.find(r => r[0] === k)[1] + ' — ' + tipo, header: ['Distrito', 'Anterior', 'Atual', 'por 100 mil hab.', 'por km²'], rows: idx.map(i => [A.names[i], prv[i], cur[i], Math.round(p100(i)), +dens(i).toFixed(1)]) };
    if ($('#rkPaint')?.checked !== false && window.rankMap) {
      const all = A.names.map((_, i) => i), extra = (i) => `Boletins: <b>${NF(cur[i])}</b> · anterior: ${NF(prv[i])} ${pctHtml(cur[i], prv[i])}<br>População: ${NF(pop(i))} · <b>${NF(Math.round(p100(i)))}</b> por 100 mil hab. · ${NF(dens(i))} por km²<br>`;
      if (tk !== P.rkTok) return;
      window.rankMap(k === 'dist_up' || k === 'dist_down'
        ? { title: 'Variação — ' + tipo, unit: '% do período atual sobre o anterior (verde = caiu, vermelho = subiu)', vals: all.map(chg), edges: [-30, -20, -10, -3, 3, 10, 20, 30], fmt: rankMapFmt.pct, noData: 'menos de 50 boletins no período anterior', extra }
        : { title: tipo, unit: cm === 'pop' ? 'boletins por 100 mil habitantes (IBGE, Censo 2022)' : cm === 'km2' ? 'boletins por km²' : 'total de boletins', vals: all.map(i => k === 'dist_low' && cur[i] < 50 ? NaN : met(i)), zeroSpecial: true, fmt: rankMapFmt.auto, noData: k === 'dist_low' ? 'menos de 50 boletins' : 'sem dado', note: cm === 'pop' ? 'Por morador: centro e polos comerciais ficam altos por causa da população flutuante.' : '', extra });
    } else window.rankMap?.(null);
  } else if (k === 'dp' || k === 'bairro' || k === 'sens') {
    const A = k === 'dp' ? (S.aggDp ||= await (await fetch(S.base + 'agg_dp.json')).json()) : (S.aggBairro ||= await (await fetch(S.base + 'agg_bairro.json')).json());
    const only = k === 'sens' ? new Set([S.byId.estupro.idx, S.byId.estupro_vulneravel.idx]) : F.cats, cur = new Map(), prv = new Map(); let ym0 = m0, ym1 = m1, yp0 = pm0, yp1 = pm1; if (k === 'bairro') { ym0 = Math.floor(m0 / 12); ym1 = Math.floor(m1 / 12); yp0 = Math.floor(pm0 / 12); yp1 = Math.floor(pm1 / 12); }
    A.rows.forEach(([ki, c, t, n]) => { if (!only.has(c)) return; if (t >= ym0 && t <= ym1) cur.set(ki, (cur.get(ki) || 0) + n); if (t >= yp0 && t <= yp1) prv.set(ki, (prv.get(ki) || 0) + n); });
    const ids = [...new Set([...cur.keys(), ...prv.keys()])].sort((a, b) => (cur.get(b) || 0) - (cur.get(a) || 0)).slice(0, 20);
    header = [k === 'dp' ? 'Delegacia' : k === 'bairro' ? 'Bairro' : 'Delegacia (circunscrição)', 'Anterior', 'Atual', 'Var.']; rows = ids.map(i => [esc(A.keys[i]), NF(prv.get(i) || 0), NF(cur.get(i) || 0), pctHtml(cur.get(i) || 0, prv.get(i) || 0)]);
    note = k === 'bairro' ? 'Bairro como declarado no BO, agregado por ANO civil (anos tocados pelo período).' : 'Inclui boletins sem coordenada (agrupados pela delegacia de circunscrição).' + (k === 'sens' ? ' Crimes sexuais: apenas totais territoriais; nenhum ponto é exibido.' : '') + dpGap(m0, m1, pm0, pm1);
    P.table = { title: RANKS.find(r => r[0] === k)[1], header, rows: ids.map(i => [A.keys[i], prv.get(i) || 0, cur.get(i) || 0]) };
  } else { // ruas / segmentos / quadras
    await ensureStreets(); const rec = S.rec, isBlk = k === 'quadra', pass = ST.pass; const cats = k === 'rua_roubo' ? new Set([...F.cats].filter(i => S.cats[i].id.startsWith('roubo') || ['latrocinio'].includes(S.cats[i].id))) : k === 'rua_furto' ? new Set([...F.cats].filter(i => S.cats[i].id.startsWith('furto'))) : F.cats;
    const cur = new Map(), prv = new Map(); const b = ST.map.getBounds();
    for (let i = 0; i < rec.n; i++) { const d = rec.day[i], c = d >= R.c0 && d <= R.c1, p = d >= R.p0 && d <= R.p1; if (!c && !p) continue; if (!cats.has(rec.cat[i]) || !pass(d, rec.cat[i], rec.hour[i]) && false) continue; if (!passNoCat(d, rec.hour[i])) continue; const id = isBlk ? rec.blk[i] : rec.seg[i]; if (id < 0 || id === 0xFFFFFFFF) continue; const key = (k === 'rua_roubo' || k === 'rua_furto') ? (S.seg.seg[id][0] | 0) : id; (c ? cur : prv).set(key, ((c ? cur : prv).get(key) || 0) + 1); }
    let ids = [...new Set([...cur.keys()])];
    const midOf = (key) => { if (k === 'rua_roubo' || k === 'rua_furto') { const sg = P.streetMid ||= buildStreetMid(); return sg.get(key); } const flat = k === 'seg' ? S.seg.seg[key][6] : S.blk[key][5]; const n = flat.length / 2; return [flat[Math.floor(n / 2) * 2], flat[Math.floor(n / 2) * 2 + 1]]; };
    if (vis) ids = ids.filter(i => { const m = midOf(i); return m && b.contains(m); });
    ids.sort((a, b2) => (cur.get(b2) || 0) - (cur.get(a) || 0)); ids = ids.slice(0, 20);
    const nameOf = (key) => k === 'seg' ? `${S.seg.keys[S.seg.seg[key][0]]} (${S.seg.seg[key][1]} m)` : k === 'quadra' ? `${S.seg.keys[S.blk[key][0]]}: ${S.blk[key][3] || '…'} → ${S.blk[key][4] || '…'}` : S.seg.keys[key];
    header = [k === 'seg' ? 'Segmento 50 m' : k === 'quadra' ? 'Quadra' : 'Rua', 'Anterior', 'Atual', 'Var.']; rows = ids.map(i => [esc(nameOf(i)), NF(prv.get(i) || 0), NF(cur.get(i)), pctHtml(cur.get(i), prv.get(i) || 0)]);
    go = (r) => { const m = midOf(ids[r]); if (m) ST.map.flyTo({ center: m, zoom: 16.4 }); }; note = 'Boletins georreferenciados associados à via/trecho (cobertura em Metodologia). Área: Butantã e arredores.';
    P.table = { title: RANKS.find(r => r[0] === k)[1], header, rows: ids.map(i => [nameOf(i), prv.get(i) || 0, cur.get(i)]) };
  }
  if (tk !== P.rkTok) return;
  out.innerHTML = tbl(header, rows) + `<p class="note">${note}</p>`; $$('#rankOut tr.click').forEach(tr => tr.onclick = () => go && go(+tr.dataset.i));
}
const passNoCat = (d, h) => { const okD = F.dow.includes(CM.dowOf(d)); const okH = F.hours.length === 24 || F.hours.includes(h); return okD && okH; };
function bboxOf(g) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; const rings = g.type === 'Polygon' ? [g.coordinates[0]] : g.coordinates.map(p => p[0]); rings.forEach(r => r.forEach(([x, y]) => { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); })); return [a, b, c, d]; }
function buildStreetMid() { const S = CM.S, m = new Map(); S.seg.seg.forEach((s) => { const n = s[6].length / 2; if (!m.has(s[0])) m.set(s[0], [s[6][Math.floor(n / 2) * 2], s[6][Math.floor(n / 2) * 2 + 1]]); }); return m; }
async function ensureStreets() { if (!ST.streetsReady) { await CM.loadStreets(); } }

/* ================= COMPARAR ================= */
const SCOPES = [['rua', 'Ruas'], ['quadra', 'Quadras'], ['seg', 'Segmentos de 50 m'], ['dist', 'Distritos'], ['dp', 'Delegacias'], ['ponto', 'Pontos geográficos (Butantã)']];
function renderCmpShell() { $('#tab-cmpT').innerHTML = `<h3>Evolução dos boletins</h3><div class="row" style="margin-top:0"><select id="cmpScope">${SCOPES.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select><select id="cmpSort"><option value="cresc">Maior crescimento</option><option value="reduc">Maior redução</option><option value="maior">Maior quantidade</option><option value="menor">Menor quantidade</option></select></div><div id="cmpOut"></div>
  <h3>Comparar endereços (até 5)</h3><p class="note">Busque um endereço na barra superior e escolha-o para adicioná-lo aqui. Raio: <select id="adR" style="width:auto;display:inline"><option>100</option><option>250</option><option selected>500</option><option>1000</option><option>2000</option><option>5000</option></select> m</p><div class="btns"><button class="btn" id="adCenter">+ Centro do mapa</button><button class="btn" id="adClear">Limpar</button></div><div id="addrOut"></div>`;
  $('#cmpScope').onchange = (e) => { P.cmpScope = e.target.value; renderCmp(); }; $('#cmpSort').onchange = (e) => { P.sort = e.target.value; renderCmp(); };
  $('#adR').onchange = () => renderAddrs(); $('#adCenter').onclick = () => { const c = ST.map.getCenter(); addAddress({ label: `Centro do mapa (${c.lat.toFixed(4)}, ${c.lng.toFixed(4)})`, ll: [c.lng, c.lat] }); }; $('#adClear').onclick = () => { P.addrs = []; renderAddrs(); };
}
async function renderCmp() {
  const out = $('#cmpOut'); if (!out) return; const tk = P.cpTok = (P.cpTok || 0) + 1; out.innerHTML = '<p class="muted">Calculando…</p>'; const S = CM.S, R = ST.R, k = P.cmpScope; let items = []; // [{name,prev,cur,ll}]
  if (k === 'dist') { if (!S.aggDist) S.aggDist = await (await fetch(S.base + 'agg_dist.json')).json(); const A = S.aggDist, m0 = CM.monthOfDay(R.c0), m1 = CM.monthOfDay(R.c1), pm0 = CM.monthOfDay(R.p0), pm1 = CM.monthOfDay(R.p1), cur = A.names.map(() => 0), prv = cur.slice(); A.rows.forEach(([d, c, m, n]) => { if (!F.cats.has(c)) return; if (m >= m0 && m <= m1) cur[d] += n; if (m >= pm0 && m <= pm1) prv[d] += n; }); items = A.names.map((n, i) => ({ name: n, prev: prv[i], cur: cur[i], bb: bboxOf(S.dist.features[i].geometry) })); }
  else if (k === 'dp') { const A = (S.aggDp ||= await (await fetch(S.base + 'agg_dp.json')).json()), m0 = CM.monthOfDay(R.c0), m1 = CM.monthOfDay(R.c1), pm0 = CM.monthOfDay(R.p0), pm1 = CM.monthOfDay(R.p1), cur = new Map(), prv = new Map(); A.rows.forEach(([ki, c, m, n]) => { if (!F.cats.has(c)) return; if (m >= m0 && m <= m1) cur.set(ki, (cur.get(ki) || 0) + n); if (m >= pm0 && m <= pm1) prv.set(ki, (prv.get(ki) || 0) + n); }); items = A.keys.map((n, i) => ({ name: n, prev: prv.get(i) || 0, cur: cur.get(i) || 0 })); }
  else if (k === 'ponto') { items = []; const places = [{ name: 'BNH', ll: REF().bnh.ll }, { name: 'Vila Indiana', ll: REF().vila_indiana.ll }, ...S.butanta.places]; for (const p of places) { const o = await CM.around(p.ll, 500, ST.pass, R); items.push({ name: p.name + ' (500 m)', prev: o.prv, cur: o.cur, ll: p.ll }); } }
  else { await ensureStreets(); const rec = S.rec, isBlk = k === 'quadra', cur = new Map(), prv = new Map(); const keyOf = (i) => k === 'rua' ? S.seg.seg[rec.seg[i]]?.[0] : (isBlk ? rec.blk[i] : rec.seg[i]);
    for (let i = 0; i < rec.n; i++) { const d = rec.day[i], c = d >= R.c0 && d <= R.c1, p = d >= R.p0 && d <= R.p1; if (!c && !p) continue; if (!ST.pass(d, rec.cat[i], rec.hour[i])) continue; if (rec.seg[i] === 0xFFFFFFFF) continue; const key = keyOf(i); if (key == null || key < 0) continue; (c ? cur : prv).set(key, ((c ? cur : prv).get(key) || 0) + 1); }
    const nameOf = (key) => k === 'rua' ? S.seg.keys[key] : k === 'seg' ? `${S.seg.keys[S.seg.seg[key][0]]} (${S.seg.seg[key][1]} m)` : `${S.seg.keys[S.blk[key][0]]}: ${S.blk[key][3] || '…'} → ${S.blk[key][4] || '…'}`;
    const midOf = (key) => { if (k === 'rua') return (P.streetMid ||= buildStreetMid()).get(key); const f = k === 'seg' ? S.seg.seg[key][6] : S.blk[key][5]; const n = f.length / 2; return [f[Math.floor(n / 2) * 2], f[Math.floor(n / 2) * 2 + 1]]; };
    items = [...new Set([...cur.keys(), ...prv.keys()])].map(key => ({ name: nameOf(key), prev: prv.get(key) || 0, cur: cur.get(key) || 0, ll: midOf(key) })); }
  const score = (a) => a.prev === 0 ? (a.cur > 0 ? 1e9 + a.cur : -1) : (a.cur - a.prev) / a.prev;
  const minTot = k === 'dist' || k === 'dp' ? 0 : 3; items = items.filter(i => i.cur + i.prev >= minTot);
  if (P.sort === 'cresc') items.sort((a, b) => score(b) - score(a) || b.cur - a.cur); else if (P.sort === 'reduc') items = items.filter(i => i.prev > 0).sort((a, b) => score(a) - score(b)); else if (P.sort === 'maior') items.sort((a, b) => b.cur - a.cur); else items.sort((a, b) => a.cur - b.cur);
  const shown = items.slice(0, 40);
  if (tk !== P.cpTok) return;
  out.innerHTML = `<table><tr><th>Localidade</th><th>Anterior</th><th>Atual</th><th>Var. abs.</th><th>Var. %</th></tr>${shown.map((a, i) => { const tot = a.cur + a.prev; const p = pct(a.cur, a.prev); const dot = tot < 10 ? '⚪' : p === 'Novo' ? '🔴' : p === null ? '⚪' : Math.abs(p) < 5 ? '🟡' : p > 0 ? '🔴' : '🟢'; return `<tr class="click" data-i="${i}"><td>${dot} ${esc(a.name)}</td><td>${NF(a.prev)}</td><td>${NF(a.cur)}</td><td>${a.cur - a.prev > 0 ? '+' : ''}${NF(a.cur - a.prev)}</td><td>${tot < 10 ? '<span class="na">dados insuficientes</span>' : pctHtml(a.cur, a.prev)}</td></tr>`; }).join('')}</table><p class="note">${periodTxt(R)}. Mínimo de ${minTot} boletins somados para listar; ⚪ = menos de 10 no total (dados insuficientes); “Novo” = zero no período anterior. Ruas/quadras/segmentos: só Butantã e arredores.</p>`;
  if (k === 'dp') out.insertAdjacentHTML('beforeend', `<p class="note">${dpGap(CM.monthOfDay(R.c0), CM.monthOfDay(R.c1), CM.monthOfDay(R.p0), CM.monthOfDay(R.p1))}</p>`);
  $$('#cmpOut tr.click').forEach(tr => tr.onclick = () => { const a = shown[+tr.dataset.i]; if (a.bb) ST.map.fitBounds([[a.bb[0], a.bb[1]], [a.bb[2], a.bb[3]]], { padding: 50 }); else if (a.ll) ST.map.flyTo({ center: a.ll, zoom: 16 }); });
  P.table = { title: 'Evolução dos boletins — ' + SCOPES.find(s => s[0] === k)[1], header: ['Localidade', 'Anterior', 'Atual', 'Var. absoluta', 'Var. %'], rows: shown.map(a => [a.name, a.prev, a.cur, a.cur - a.prev, a.prev ? +((a.cur - a.prev) / a.prev * 100).toFixed(1) : 'Novo']) };
}

/* ---- comparação de endereços ---- */
function addAddress(x) { if (P.addrs.length >= 5) { toast('Máximo de 5 endereços.'); return; } P.addrs.push(x); renderAddrs(); }
async function addrStats(a, r) {
  const R = ST.R, o = await CM.around(a.ll, r, ST.pass, R); const days = R.c1 - R.c0 + 1, S = CM.S;
  const idxPass = CM.makeFilter({ cats: CM.S.cats.filter(c => !CM.S.cats[c.idx].obj && !c.sensitive && !['trafico', 'porte_drogas', 'apreensao_drogas', 'porte_arma', 'homicidio_transito', 'lesao_transito', 'lesao_culposa_outras', 'homicidio_culposo_outros', 'outros'].includes(c.id)).map(c => c.idx), dow: [0, 1, 2, 3, 4, 5, 6], hours: [...Array(24).keys()] });
  const R12 = { c0: CM.S.last - 364, c1: CM.S.last, p0: -1, p1: -1 }; const w = await CM.around(a.ll, r, idxPass, R12);
  const area = Math.PI * (r / 1000) ** 2, muni = await muniAvg(); const idx = CM.indexOf(w.weighted, r);
  const topC = [...o.byCat.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5), topH = o.hours.indexOf(Math.max(...o.hours)), topD = o.dows.indexOf(Math.max(...o.dows));
  return { o, days, idx, area, topC, topH, topD, dens: o.cur / area, muniDens: muni.dens(R) };
}
async function muniAvg() { if (P.muni) return P.muni; const H = await CM.loadHeat(); const S = CM.S; const area = 1521; P.muni = { dens: (R) => { const m0 = CM.monthOfDay(R.c0), m1 = CM.monthOfDay(R.c1); let t = 0; for (let i = 0; i < H.n; i++) if (F.cats.has(H.cat[i]) && H.m[i] >= m0 && H.m[i] <= m1) t += H.cnt[i]; return t / area; } }; return P.muni; }
async function renderAddrs() {
  const out = $('#addrOut'); if (!out) return; if (!P.addrs.length) { out.innerHTML = '<p class="note">Nenhum endereço adicionado.</p>'; return; }
  const r = +$('#adR').value; out.innerHTML = '<p class="muted">Calculando…</p>'; const st = await Promise.all(P.addrs.map(a => addrStats(a, r)));
  const h = P.addrs.map((a, i) => `<th>${i + 1}</th>`).join(''), row = (l, f) => `<tr><td>${l}</td>${st.map(f).map(v => `<td>${v}</td>`).join('')}</tr>`;
  out.innerHTML = `<ol class="note" style="padding-left:18px">${P.addrs.map(a => `<li>${esc(a.label)} <a href="#" data-rm="${P.addrs.indexOf(a)}">remover</a></li>`).join('')}</ol>
   <table><tr><th>Indicador (raio ${r} m)</th>${h}</tr>${row('Total no período', s => NF(s.o.cur))}${row('Período anterior', s => NF(s.o.prv))}${row('Variação', s => pctHtml(s.o.cur, s.o.prv))}${row('Média diária', s => (s.o.cur / s.days).toFixed(2).replace('.', ','))}${row('Média semanal', s => (s.o.cur / s.days * 7).toFixed(1).replace('.', ','))}${row('Média mensal', s => (s.o.cur / s.days * 30.4).toFixed(1).replace('.', ','))}${row('Densidade (bol./km²)', s => NF(s.dens))}${row('Média do município (bol./km²)', s => NF(s.muniDens))}${row('Vs. média municipal', s => s.muniDens ? (s.dens / s.muniDens).toFixed(1).replace('.', ',') + '×' : 'n/d')}${row('Horário mais frequente', s => s.o.cur ? String(s.topH).padStart(2, '0') + 'h' : '—')}${row('Dia mais frequente', s => s.o.cur ? dnames[s.topD] : '—')}${row('Índice de incidência (0–100)', s => s.idx == null ? 'n/d' : `<b>${s.idx}</b> <small>${CM.indexLabel(s.idx)}</small>`)}${row('Crimes mais frequentes', s => s.topC.map(([c, n]) => esc(CM.S.cats[c].label.replace(' (base específica)', '')) + ' ' + n).join('<br>') || '—')}</table>
   <p class="note">Densidade média do município = boletins georreferenciados / 1.521 km² (média simples, inclui áreas não habitadas). O índice usa só os últimos 12 meses e categorias de vitimização; veja Metodologia. Cobertura geográfica global: ${(CM.S.meta.n_geo / CM.S.meta.n_records * 100).toFixed(0)}% dos BOs têm coordenada válida.</p>`;
  $$('#addrOut [data-rm]').forEach(a => a.onclick = (e) => { e.preventDefault(); P.addrs.splice(+a.dataset.rm, 1); renderAddrs(); });
  P.table = { title: 'Comparação de endereços', header: ['Indicador', ...P.addrs.map(a => a.label)], rows: [['Total', ...st.map(s => s.o.cur)], ['Anterior', ...st.map(s => s.o.prv)], ['Índice', ...st.map(s => s.idx ?? '')]] };
}

/* ================= BUTANTÃ ================= */
const BUT_STREETS = () => CM.S.butanta.streets;
function renderButShell() { $('#tab-but').innerHTML = '<div id="butBody"></div>'; }
let butSeq = 0;
async function renderBut() {
  const body = $('#butBody'); if (!body) return; const my = ++butSeq, B = CM.S.butanta, R = ST.R;
  const cards = await Promise.all([['bnh', 'BNH', '#8b5cf6'], ['vila_indiana', 'Vila Indiana', '#22c55e']].map(async ([k, n, col]) => { const ref = B.refs[k], o = await CM.around(ref.ll, P.radius, ST.pass, R); const w = await CM.around(ref.ll, P.radius, CM.makeFilter({ cats: CM.S.cats.filter(c => !c.obj && !c.sensitive && CM.WEIGHT[c.id]).map(c => c.idx).concat(CM.S.cats.filter(c => c.id.startsWith('furto_') && !c.obj).map(c => c.idx)), dow: [0, 1, 2, 3, 4, 5, 6], hours: [...Array(24).keys()] }), { c0: CM.S.last - 364, c1: CM.S.last, p0: -1, p1: -1 }); return { k, n, col, ref, o, idx: CM.indexOf(w.weighted, P.radius) }; }));
  if (my !== butSeq) return;
  const topCats = (o) => [...o.byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([c, v]) => ({ label: CM.S.cats[c].label, v, color: CM.S.cats[c].color }));
  const peak = (o) => o.cur ? `${String(o.hours.indexOf(Math.max(...o.hours))).padStart(2, '0')}h · ${dnames[o.dows.indexOf(Math.max(...o.dows))]}` : '—';
  body.innerHTML = `<h3>Butantã e arredores</h3>
   <div class="row" style="margin-top:0"><select id="butR">${[[100, '100 m (se houver precisão)'], [250, '250 m'], [500, '500 m (padrão)'], [1000, '1 km'], [2000, '2 km'], [5000, '5 km']].map(([v, l]) => `<option value="${v}" ${v === P.radius ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
   ${cards.map(c => `<div class="card" style="border-left:4px solid ${c.col}"><h4><span>${c.n}</span><span>${esc(c.ref.ref)}</span></h4>
     <div class="kpis"><div class="kpi"><b>${NF(c.o.cur)}</b><span>boletins (atual)</span></div><div class="kpi"><b>${NF(c.o.prv)}</b><span>anterior · ${pctHtml(c.o.cur, c.o.prv)}</span></div><div class="kpi"><b>${c.idx ?? 'n/d'}</b><span>índice 0–100 · ${CM.indexLabel(c.idx)}</span></div><div class="kpi"><b>${peak(c.o)}</b><span>pico: hora · dia</span></div></div>
     ${bars(topCats(c.o))}
     <div class="btns"><button class="btn p" data-go="${c.k}">Ver no mapa</button><button class="btn" data-go="${c.k}:s50">Ruas de 50 m</button><button class="btn" data-go="${c.k}:quadra">Entre cruzamentos</button><button class="btn" data-ev="${c.k}">Histórico</button></div></div>`).join('')}
   <div class="btns"><button class="btn" id="butAllStreets">Todas as ruas</button><button class="btn" id="butAll">Todo o Butantã</button><button class="btn" id="butCmp">Comparar endereços</button></div>
   <p class="note">Raio de ${P.radius} m em torno de: BNH = Rua Emmanuel Guedes (ponto central da via no OSM); Vila Indiana = cruzamento Rua Corinto × Rua Sousa Reis. As coordenadas dos BOs podem ser aproximadas ao logradouro; raios de 100 m exigem cautela.</p>
   <h3>Localidades</h3><div class="btns">${B.places.map((p, i) => `<button class="btn" data-pl="${i}">${esc(p.name)}</button>`).join('')}</div>
   <h3>Ruas e avenidas prioritárias</h3><div class="btns">${BUT_STREETS().map((s, i) => `<button class="btn" data-st="${i}" title="${esc(s.name)} (correspondência ${(s.score * 100).toFixed(0)}%)">${esc(s.query.replace(/^(Avenida|Rua|Rodovia) /, ''))}</button>`).join('')}</div><div id="stInfo"></div>
   <p class="note">Inclui também todas as demais vias da região (modos “Ruas 50 m” e “Entre cruzamentos”). “Rua Nicolau Lima” foi associada à “Rua Nicolau Pereira Lima” (OSM) por similaridade — confirme.</p>`;
  $('#butR').onchange = (e) => { P.radius = +e.target.value; renderBut(); };
  $$('#butBody [data-go]').forEach(b => b.onclick = () => { const [k, m] = b.dataset.go.split(':'); ST.map.flyTo({ center: B.refs[k].ll, zoom: m ? 16.2 : 15.4 }); if (m) setMode(m); drawCircle(B.refs[k].ll); });
  $$('#butBody [data-ev]').forEach(b => b.onclick = () => { P.series = [{ name: 'BNH', ll: B.refs.bnh.ll, color: '#8b5cf6' }, { name: 'Vila Indiana', ll: B.refs.vila_indiana.ll, color: '#22c55e' }]; openTab('evo'); });
  $('#butAll').onclick = () => { ST.map.flyTo({ center: [-46.745, -23.585], zoom: 12.2 }); setMode('dist'); }; $('#butAllStreets').onclick = () => { ST.map.flyTo({ center: [-46.7285, -23.5755], zoom: 14.4 }); setMode('s50'); };
  $('#butCmp').onclick = () => { openTab('cmpT'); P.addrs = [{ label: 'BNH — Rua Emmanuel Guedes', ll: B.refs.bnh.ll }, { label: 'Vila Indiana — Corinto × Sousa Reis', ll: B.refs.vila_indiana.ll }]; renderAddrs(); };
  $$('#butBody [data-pl]').forEach(b => b.onclick = () => { const p = B.places[+b.dataset.pl]; ST.map.flyTo({ center: p.ll, zoom: 15.2 }); drawCircle(p.ll); });
  $$('#butBody [data-st]').forEach(b => b.onclick = () => showStreet(BUT_STREETS()[+b.dataset.st]));
}
function drawCircle(ll) { const pts = [], r = P.radius; for (let i = 0; i <= 64; i++) { const a = i / 64 * 2 * Math.PI; pts.push([ll[0] + r / (111320 * Math.cos(ll[1] * Math.PI / 180)) * Math.cos(a), ll[1] + r / 110570 * Math.sin(a)]); } ST.map.getSource('focus')?.setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts }, properties: {} }); }
async function showStreet(s) {
  await ensureStreets(); const S = CM.S, R = ST.R, rec = S.rec, ki = S.seg.keys.indexOf(s.name); if (ki < 0) return; const segs = []; S.seg.seg.forEach((x, i) => { if (x[0] === ki) segs.push(i); });
  const set = new Set(segs), cur = new Map(), prv = new Map(); let c = 0, p = 0; const byCat = new Map();
  for (let i = 0; i < rec.n; i++) { if (rec.seg[i] === 0xFFFFFFFF || !set.has(rec.seg[i])) continue; const d = rec.day[i]; if (!ST.pass(d, rec.cat[i], rec.hour[i])) continue; if (d >= R.c0 && d <= R.c1) { c++; cur.set(rec.seg[i], (cur.get(rec.seg[i]) || 0) + 1); byCat.set(rec.cat[i], (byCat.get(rec.cat[i]) || 0) + 1); } else if (d >= R.p0 && d <= R.p1) { p++; prv.set(rec.seg[i], (prv.get(rec.seg[i]) || 0) + 1); } }
  const top = [...cur.entries()].sort((a, b) => b[1] - a[1])[0]; const len = segs.reduce((a, i) => a + S.seg.seg[i][2], 0);
  $('#stInfo').innerHTML = `<div class="card"><b>${esc(s.name)}</b><br>${NF(len)} m mapeados (${segs.length} trechos de ~50 m)<br>Atual: <b>${c}</b> · anterior: <b>${p}</b> ${pctHtml(c, p)} · ${(c * 100 / Math.max(len, 1)).toFixed(2).replace('.', ',')} bol./100 m${top ? `<br>Trecho com mais registros: <b>${S.seg.seg[top[0]][1]} m</b> do início (${top[1]} boletins)` : ''}${bars([...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => ({ label: S.cats[k].label, v, color: S.cats[k].color })))}</div>`;
  const pts = []; segs.forEach(i => { const f = S.seg.seg[i][6]; for (let j = 0; j < f.length; j += 2) pts.push([f[j], f[j + 1]]); });
  const b = pts.reduce((a, q) => [Math.min(a[0], q[0]), Math.min(a[1], q[1]), Math.max(a[2], q[0]), Math.max(a[3], q[1])], [1e9, 1e9, -1e9, -1e9]); ST.map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 60, maxZoom: 16.5 });
  ST.map.getSource('focus')?.setData({ type: 'FeatureCollection', features: segs.map(i => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coordsOf(S.seg.seg[i][6]) }, properties: {} })) });
}

/* ================= ASSISTENTE (analisador de perguntas sobre os dados carregados — sem LLM) ================= */
function renderIA() {
  $('#tab-ia').innerHTML = `<h3>Assistente de dados</h3><p class="note">Responde em linguagem natural <b>somente com os dados carregados</b> e os filtros atuais, citando período, quantidades e limitações. Não é um modelo generativo: reconhece as perguntas abaixo.</p><div class="btns">${['A criminalidade no BNH está diminuindo?', 'Vila Indiana possui mais roubos que o BNH?', 'Qual trecho da Corifeu possui mais registros?', 'Qual horário apresenta maior concentração de ocorrências?', 'Como está a criminalidade próximo à estação Butantã?', 'Por que determinada rua aparece sem dados?'].map(q => `<button class="btn" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div><div class="ia-log" id="iaLog"></div><div class="row"><input id="iaIn" type="text" placeholder="Pergunte sobre os dados…" style="flex:1;padding:10px;border-radius:10px;border:1px solid var(--bd);background:var(--card)"><button class="btn p" id="iaGo">Enviar</button></div>`;
  const send = (q) => { if (!q.trim()) return; const log = $('#iaLog'); log.insertAdjacentHTML('beforeend', `<div class="u">${esc(q)}</div><div class="a" id="iaA">Analisando…</div>`); const a = $('#iaA'); a.removeAttribute('id'); answer(q).then(h => { a.innerHTML = h; log.lastElementChild.scrollIntoView({ block: 'nearest' }); }).catch(e => a.textContent = 'Não consegui responder: ' + e.message); $('#iaIn').value = ''; };
  $('#iaGo').onclick = () => send($('#iaIn').value); $('#iaIn').onkeydown = (e) => { if (e.key === 'Enter') send($('#iaIn').value); }; $$('#tab-ia [data-q]').forEach(b => b.onclick = () => send(b.dataset.q));
}
const an = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function placeFromText(q) { const t = an(q), B = CM.S.butanta; if (/\bbnh\b/.test(t)) return { name: 'BNH', ll: B.refs.bnh.ll }; if (/vila indiana/.test(t)) return { name: 'Vila Indiana', ll: B.refs.vila_indiana.ll }; for (const p of B.places) { const n = an(p.name).replace(/\(.*?\)/g, '').trim(); if (n.split(/\s+—\s+/)[0] && t.includes(n.split(' ')[0]) && n.split(' ').every(w => t.includes(w.slice(0, 4)))) return p; } if (/estacao butanta|metro butanta/.test(t)) return B.places.find(p => /Estação Butantã/.test(p.name)); return null; }
async function answer(q) {
  const t = an(q), R = ST.R, S = CM.S, scope = `Período: ${CM.br(R.c0)} a ${CM.br(R.c1)} (anterior: ${CM.br(R.p0)} a ${CM.br(R.p1)}). Filtros atuais: ${F.cats.size} tipos de crime, ${F.hours.length === 24 ? 'todos os horários' : F.hours.length + ' horas'}, ${F.dow.length === 7 ? 'todos os dias' : F.dow.length + ' dias da semana'}.`;
  const lim = '<br><small class="muted">Limitações: só boletins com coordenada válida; há subnotificação e atraso de registro; raio de ' + P.radius + ' m; contagens não indicam probabilidade individual de vitimização.</small>';
  const pls = [...CM.S.butanta.places.concat([{ name: 'BNH', ll: REF().bnh.ll }, { name: 'Vila Indiana', ll: REF().vila_indiana.ll }])].filter(p => t.includes(an(p.name).split(' ')[0].replace(/[()]/g, '')) && an(p.name).split(' ')[0].length > 2 || (p.name === 'BNH' && /\bbnh\b/.test(t)));
  if (/sem dados|sem registro|nao aparece|por que.*rua/.test(t)) return `Uma rua pode aparecer <b>sem dados</b> por: (1) nenhum boletim com coordenada válida associado a ela no período/filtros; (2) boletins sem coordenada (agregados só por delegacia/bairro) — <b>não são distribuídos artificialmente</b> pelas ruas; (3) nome da via no BO diferente do cadastro (a associação exige similaridade de nome ≥ 85% e distância ≤ 35 m); (4) via fora da área segmentada (Butantã e arredores). <b>Ausência de registro não significa segurança</b>.`;
  if (/horario|hora|periodo do dia/.test(t)) { const b = viewBBox(), keys = CM.chunkKeysFor(...b), h = new Array(24).fill(0); let n = 0; if (ST.map.getZoom() < 11.5) return 'Aproxime o mapa (zoom 11,5+) para eu calcular o horário na área visível.'; await CM.scanChunks(keys, ST.pass, R, (lon, lat, c, d, hr, isC) => { if (isC && hr < 24 && lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3]) { h[hr]++; n++; } }); const top = h.map((v, i) => [i, v]).sort((a, b) => b[1] - a[1]).slice(0, 3); return `Na área visível, em ${NF(n)} boletins com horário conhecido, a maior concentração é às <b>${top.map(([i, v]) => `${String(i).padStart(2, '0')}h (${NF(v)}, ${(v / n * 100).toFixed(1)}%)`).join('</b>, <b>')}</b>.<br>${scope}${lim}`; }
  if (/trecho|rua|avenida|corifeu|morato|vital brasil|escola politecnica/.test(t) && /(qual|mais).*(trecho|registro|quadra)|mais registros/.test(t)) { const st = BUT_STREETS().find(s => t.includes(an(s.query.replace(/^(Avenida|Rua|Rodovia) (do |da |de )?/, '')).split(' ')[0])); if (!st) return 'Não identifiquei a rua. Cite uma das vias prioritárias do Butantã (ex.: Corifeu, Vital Brasil, Francisco Morato, Escola Politécnica).'; await ensureStreets(); const ki = S.seg.keys.indexOf(st.name), rec = S.rec, cnt = new Map(); const tot = [0, 0]; for (let i = 0; i < rec.n; i++) { if (rec.seg[i] === 0xFFFFFFFF || S.seg.seg[rec.seg[i]][0] !== ki) continue; const d = rec.day[i]; if (d < R.c0 || d > R.c1 || !ST.pass(d, rec.cat[i], rec.hour[i])) continue; cnt.set(rec.seg[i], (cnt.get(rec.seg[i]) || 0) + 1); tot[0]++; } const top = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3); if (!top.length) return `Não há boletins associados a ${esc(st.name)} nos filtros atuais.${lim}`; return `<b>${esc(st.name)}</b>: ${NF(tot[0])} boletins associados a trechos de 50 m no período. Trechos com mais registros: ${top.map(([id, n]) => `a <b>${S.seg.seg[id][1]} m</b> do início do traçado (<b>${n}</b>)`).join('; ')}. <a href="#" id="iaGoTop" data-id="${top[0][0]}">Ver no mapa</a><br>${scope}${lim}`; }
  const pl = placeFromText(q) || (pls[0] ?? null);
  if (/mais roubos|mais furtos|mais crimes|mais boletins/.test(t) && /que/.test(t)) { const both = [placeFromText(t.split(/ que /)[0]) || (/vila indiana/.test(t.split(/ que /)[0]) ? { name: 'Vila Indiana', ll: REF().vila_indiana.ll } : null), placeFromText(t.split(/ que /)[1] || '')].filter(Boolean); const A = both[0] || { name: 'Vila Indiana', ll: REF().vila_indiana.ll }, Bp = both[1] || { name: 'BNH', ll: REF().bnh.ll }; const roub = CM.makeFilter({ cats: [...F.cats].filter(i => S.cats[i].id.startsWith('roubo') || S.cats[i].id === 'latrocinio'), dow: F.dow, hours: F.hours }); const [a, b] = await Promise.all([CM.around(A.ll, P.radius, roub, R), CM.around(Bp.ll, P.radius, roub, R)]); return `Roubos (raio ${P.radius} m): <b>${esc(A.name)} ${NF(a.cur)}</b> × <b>${esc(Bp.name)} ${NF(b.cur)}</b> (anteriores: ${NF(a.prv)} e ${NF(b.prv)}). ${a.cur === b.cur ? 'Empate.' : `<b>${esc(a.cur > b.cur ? A.name : Bp.name)}</b> tem ${NF(Math.abs(a.cur - b.cur))} boletins a mais.`}<br>${scope}${lim}`; }
  if (pl) { const o = await CM.around(pl.ll, P.radius, ST.pass, R), p = pct(o.cur, o.prv); const trend = p === 'Novo' ? 'surgiu (zero no período anterior)' : p === null ? 'sem registros nos dois períodos' : Math.abs(p) < 5 ? 'está <b>estável</b>' : p > 0 ? 'está <b>aumentando</b>' : 'está <b>diminuindo</b>'; const top = [...o.byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => `${S.cats[c].label} (${n})`).join(', '); return `Em <b>${esc(pl.name)}</b> (raio ${P.radius} m) a incidência ${trend}: <b>${NF(o.cur)}</b> boletins no período atual contra <b>${NF(o.prv)}</b> no anterior${typeof p === 'number' ? ` (${p > 0 ? '+' : ''}${p.toFixed(1).replace('.', ',')}%)` : ''}.${top ? ' Mais frequentes: ' + esc(top) + '.' : ''}<br>${scope}${lim}`; }
  return 'Ainda não entendo essa pergunta. Posso responder sobre: tendência de um local (BNH, Vila Indiana, Estação Butantã, Praça Elis Regina…), comparação entre dois locais (“X tem mais roubos que Y?”), trecho de uma via com mais registros (Corifeu, Vital Brasil, Francisco Morato…), horário de maior concentração e por que uma rua aparece sem dados.';
}
document.addEventListener('click', (e) => { const a = e.target.closest('#iaGoTop'); if (a) { e.preventDefault(); const id = +a.dataset.id, f = CM.S.seg.seg[id][6]; ST.map.flyTo({ center: [f[0], f[1]], zoom: 17 }); setMode('s50'); } });

/* ================= METODOLOGIA ================= */
function renderMethodology() {
  const S = CM.S, M = S.meta, cats = S.cats;
  const srcs = [
    ['SPDadosCriminais (boletins de ocorrência — todas as naturezas)', 'https://www.ssp.sp.gov.br/estatistica/dados-abertos', 'Roubo, furto, homicídio, latrocínio, estupro*, lesão, tráfico, armas, trânsito e outras', '2022 → ' + M.last_day, 'Mensal (publicação com atraso)', '≈80% com coordenada', 'Endereço de crimes sexuais vedado; SPDados completo só desde 2022; troca de sistema R.D.O.→S.P.J. (2022/23)', 'Integrada'],
    ['SPSafe (USP) — boletins históricos da SSP-SP, licença MIT', 'https://zenodo.org/records/16739645', 'SÓ homicídio doloso e latrocínio (conferidos com o SPDados de 2022: 96% e 98%). Demais naturezas descartadas: cobrem só 3%–76% do oficial e a proporção muda por ano', '2019 → 2021', 'Mensal', '≈75% com coordenada', 'Município identificado pelas coordenadas (campo cidade vem vazio); sem sistema de registro comparável com 2022+'],
    ['IBGE — Censo 2022: rendimento do responsável pelo domicílio, por setor censitário', 'https://ftp.ibge.gov.br/Censos/Censo_Demografico_2022/Agregados_por_Setores_Censitarios_Rendimento_do_Responsavel/', 'Renda nominal média e mediana mensal do responsável (V06004, V06006) e nº de responsáveis (V06001); malha de setores 2022', '2022 (Censo)', 'Decenal', 'Setor censitário (≈ conjunto de quarteirões); 629 setores da capital sem valor divulgado', 'Não existe renda por rua: nos popups de rua/ponto mostramos a do setor que contém o ponto. É renda do responsável, não da família; a média sofre com valores extremos (use a mediana)', 'Integrada (camada 💰 Renda)'],
    ['Visão 🛡 Segurança relativa (cálculo do app sobre as bases acima)', 'README.md', 'Verde = menos ocorrências registradas, vermelho = mais. Valor = boletins ÷ extensão (100 m) nas vias; nos distritos ÷ população (IBGE, Censo 2022, V0001; por 100 mil hab.) ou ÷ área (km²); opcional índice ponderado por gravidade (pesos editáveis); suavização por prior global (a = 200 m); faixas por quantis ou fixas', 'Período selecionado', 'Mensal/diária', 'Só boletins com coordenada (≈80%)', 'Subnotificação; posição aproximada; circulação de pessoas não normalizada; cinza = sem ocorrência associada ou trecho curto (não indica segurança); ruas/quarteirões só na região oeste (malha OSM carregada)', 'Integrada'],
    ['Celulares subtraídos (SSP-SP)', 'https://www.ssp.sp.gov.br/estatistica/dados-abertos', 'Roubo e furto de celular', '2019 → ' + M.last_day, 'Mensal', '≈72–92% por ano', 'Um BO pode ter vários aparelhos (contado por BO); é recorte de roubo/furto já presentes em SPDados', 'Integrada'],
    ['Veículos subtraídos (SSP-SP)', 'https://www.ssp.sp.gov.br/estatistica/dados-abertos', 'Roubo e furto de veículo', '2019 → ' + M.last_day + ' (2019–2021 complementam SPDados)', 'Mensal', '≈69–93%', 'Não distingue moto/bicicleta de forma utilizável aqui', 'Integrada'],
    ['OpenStreetMap — malha viária e distritos', 'https://www.openstreetmap.org', 'Traçado de ruas, cruzamentos, limites de distritos', 'Coleta em ' + M.generated, 'Colaborativa', '—', 'Substitui a malha de logradouros do IBGE, não integrada nesta versão', 'Integrada'],
    ['Malha de faces de logradouros — IBGE', 'https://www.ibge.gov.br/geociencias/', 'Faces de logradouros (censo)', '—', 'Decenal', '—', 'Arquivo muito pesado; não integrado', 'Pendente'],
    ['GeoSampa / Dados Abertos PMSP', 'https://geosampa.prefeitura.sp.gov.br/', 'Limites de subprefeituras/zonas, equipamentos', '—', 'Variável', '—', 'Subprefeituras/zonas e estações de metrô não integradas nesta versão', 'Pendente'],
    ['Produtividade policial, violência doméstica, segurança viária (SSP)', 'https://www.ssp.sp.gov.br/estatistica/consultas', 'Estatísticas agregadas (consulta pública)', 'Não verificado', 'Mensal', 'Não georreferenciado', 'Sem arquivos abertos localizados programaticamente; não integrado', 'Pendente']];
  const nota = { feminicidio: 'georref. baixa (25%) — por área', roubo_residencia: 'georref. baixa (17%) — por área', furto_residencia: 'georref. baixa (24%) — por área' };
  $('#tab-met').innerHTML = `<h3>Metodologia, fontes e limitações</h3>
  <div class="card"><b>Última atualização dos dados:</b> ${CM.br(S.last)} (último dia com ocorrência na base) · Gerado em ${M.generated}.<br>Total de ${NF(M.n_records)} boletins (município de São Paulo); ${NF(M.n_geo)} (${(M.n_geo / M.n_records * 100).toFixed(1).replace('.', ',')}%) com coordenada válida. A SSP publica com defasagem: os últimos dias/meses podem estar incompletos.</div>
  <h4>Fontes e matriz de cobertura</h4><div style="overflow:auto"><table style="min-width:640px"><tr><th>Fonte</th><th>Categorias</th><th>Período</th><th>Granularidade</th><th>Limitações</th><th>Status</th></tr>${srcs.map(s => `<tr><td style="text-align:left"><a href="${s[1]}" target="_blank" rel="noopener" style="color:var(--pu2)">${esc(s[0])}</a><br><small class="muted">${s[4]} · ${s[5]}</small></td><td style="text-align:left">${esc(s[2])}</td><td>${s[3]}</td><td>${s[0].includes('OpenStreetMap') ? 'geometria' : s[5].includes('Não georref') ? 'agregada' : 'ponto (lat/lon do BO)'}</td><td style="text-align:left">${esc(s[6])}</td><td>${s[7]}</td></tr>`).join('')}</table></div>
  <h4>Disponibilidade por categoria</h4><table><tr><th>Categoria</th><th>Série</th><th>Georref.</th><th></th></tr>${cats.map(c => `<tr><td>${esc(c.label)}</td><td>${c.obj || ['roubo_veiculo', 'furto_veiculo'].includes(c.id) ? '2019+' : '2022+'}</td><td>${(c.geo_pct * 100).toFixed(0)}%</td><td title="${AV[c.avail][1]}">${AV[c.avail][0]}</td></tr>`).join('')}</table>
  <p class="note">🟢 georreferenciado · 🟡 parcial (analisar por área) · 🔒 endereço vedado pela SSP (só totais territoriais; nenhum ponto) · ⚪ sem dados. <b>Categorias pedidas que NÃO existem nas bases abertas integradas</b> (e por isso não foram habilitadas): roubo de carteira/bolsa/relógio/bicicleta/motocicleta separados, roubo em ponto de ônibus/semáforo/estacionamento, a motorista de aplicativo ou entregador, por arma de fogo/branca, arrastão, golpes (Pix, cartão, estelionato), violência doméstica/Maria da Penha, stalking, importunação sexual, perturbação do sossego, vandalismo, racismo, desaparecimento. Quando as bases permitirem (campo CONDUTA/OBJETO), serão adicionadas — nada foi criado de forma ilustrativa.</p>
  <h4>Tratamento dos dados</h4><p class="note">Download dos arquivos oficiais → filtro do município → padronização de colunas (os esquemas mudam entre anos) → <b>deduplicação</b> de boletins (nº BO + delegacia + natureza + data) → <b>validação de coordenadas</b> (dentro do retângulo do município e diferentes de 0; inválidas ficam sem ponto, nunca “corrigidas”) → classificação por RUBRICA / NATUREZA / CONDUTA oficiais. Ocorrências anteriores a 2022 dentro dos arquivos SPDados são BOs registrados com atraso e foram descartadas por não formarem série completa.</p>
  <h4>Ruas de 50 m e quadras</h4><p class="note">Malha viária do OpenStreetMap (SIRGAS 2000 / UTM 23S). Cada via é fundida por nome e dividida em trechos de ~50 m (n = round(L/50), respeitando as curvas). <b>Quadras</b> = trechos entre cruzamentos reais (nós compartilhados com vias de outro nome), com junção de esquinas a menos de 12 m. Cada boletim com coordenada é associado ao trecho de mesmo nome (similaridade ≥ 85% após normalizar acentos, abreviações, Dr/Doutor, Correa/Correia, Theodomiro/Teodomiro…) a até 35 m. Confiança <b>alta</b>: similaridade ≥ 93% e distância ≤ 20 m; <b>média</b>: demais. Boletins sem associação não são distribuídos artificialmente: contam só no cálculo de cobertura. Associados hoje: ${NF(M.street_assoc.assigned)} de ${NF(M.street_assoc.records)} (${(M.street_assoc.assigned / M.street_assoc.records * 100).toFixed(1).replace('.', ',')}%).</p>
  <h4>Índice de incidência (0–100)</h4><p class="note"><b>Fórmula:</b> I = percentil (0–100) de D entre todas as células de 0,005° (~0,28 km²) do município, onde D = Σ(peso × boletins nos últimos 12 meses) ÷ área (km²) dentro do raio. <b>Pesos de gravidade:</b> homicídio/latrocínio/feminicídio 10; extorsão mediante sequestro 8; lesão seguida de morte 8; tentativa de homicídio 7; roubo residencial/bancário 4; demais roubos 3; lesão corporal dolosa 2; furtos 1. Excluídos: recortes por objeto (evita dupla contagem), tráfico/porte/apreensões (atividade policial, não vitimização), crimes de trânsito. Faixas: 0–20 muito baixa · 21–40 baixa · 41–60 moderada · 61–80 alta · 81–100 muito alta. <b>Limitações:</b> não usa população, fluxo de pessoas nem tendência (não há denominadores oficiais integrados); mede registros policiais, sujeito a subnotificação; <b>não é probabilidade de vitimização</b>. Indicadores absolutos, por km² e por 100 m de via são mostrados separadamente; “por 100 mil habitantes” ainda não está disponível.</p>
  <h4>Privacidade e confiabilidade</h4><p class="note">Nenhuma ocorrência, coordenada ou estatística é inventada. Não há dados pessoais de vítimas. Crimes sexuais: a SSP não divulga endereço (campo “VEDAÇÃO DA DIVULGAÇÃO”); só aparecem como totais por distrito policial. Ruas sem registro <b>não</b> são classificadas como seguras. A coordenada dos BOs pode ser aproximada ao logradouro; evite interpretar em escala menor que o quarteirão. Drogas: indicadores refletem atividade policial. Ruptura de série entre os sistemas R.D.O. e S.P.J. (2022/2023).</p>
  <h4>Itens ainda não implementados</h4><p class="note">Subprefeituras e zonas; estações de metrô/trem e ranking de estações; importação manual de CSV/XLSX/GeoJSON; denominadores por população (IBGE); malha IBGE; módulo de segurança comercial com horário de funcionamento; atualização automática agendada (hoje: <code>python scripts/*.py</code>).</p>`;
}

/* ================= EXPORTAÇÃO ================= */
function dlBlob(name, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); }
function exportAs(k) {
  const stamp = `Fonte: SSP-SP (dados abertos) · atualizado até ${CM.br(CM.S.last)} · filtros: ${F.cats.size} tipos, ${periodTxt(ST.R)}`;
  if (k === 'png') { ST.map.once('idle', () => ST.map.getCanvas().toBlob(b => dlBlob('sp-crimemap-mapa.png', b))); ST.map.triggerRepaint(); }
  else if (k === 'chart') { if (!P.chart) { toast('Abra a aba Evolução primeiro.'); return; } const a = document.createElement('a'); a.href = P.chart.toBase64Image(); a.download = 'sp-crimemap-evolucao.png'; a.click(); }
  else if (k === 'pdf') { $('#panel').classList.remove('hide'); window.print(); }
  else { if (!P.table) { toast('Abra uma aba com tabela (Resumo, Rankings, Comparar ou Evolução).'); return; } const T = P.table, rows = [[T.title], [stamp], [], T.header, ...T.rows];
    if (k === 'csv') dlBlob('sp-crimemap-tabela.csv', new Blob(['\ufeff' + rows.map(r => r.map(c => '"' + String(c ?? '').replace(/"/g, '""') + '"').join(';')).join('\n')], { type: 'text/csv' }));
    else { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'SP Mapa do Crime'); XLSX.writeFile(wb, 'sp-crimemap-tabela.xlsx'); } }
}
