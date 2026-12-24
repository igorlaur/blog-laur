/* SP Mapa do Crime — interface, mapa e camadas */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* ---------- mapa-base ----------
   Padrão: OpenFreeMap (sem chave, estilos "dark" e "positron"), recolorido em tempo de execução para não competir com a escala de calor.
   Opcional: MapTiler (dataviz-dark/-light) se window.CRIMEMAP_CONFIG.maptilerKey existir (ver config.example.js).
   Reserva: CARTO; se nada carregar em 5 s, fundo liso (os dados continuam funcionando). */
const CFG = window.CRIMEMAP_CONFIG || {};
const OFM = { dark: 'https://tiles.openfreemap.org/styles/dark', light: 'https://tiles.openfreemap.org/styles/positron' };
const MAPTILER = (t) => `https://api.maptiler.com/maps/${t === 'dark' ? 'dataviz-dark' : 'dataviz-light'}/style.json?key=${encodeURIComponent(CFG.maptilerKey)}`;
const CARTO = { dark: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json', light: 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json' };
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
const FONT = ['Noto Sans Regular'];
const BASE_ATTR = ['OpenFreeMap © OpenMapTiles', 'Dados © OpenStreetMap', 'Ocorrências: SSP‑SP'];
// Sem mapa-base externo as fontes (glifos) também ficam inacessíveis; um glifo que falha derruba o tile inteiro
// (inclusive os preenchimentos). Este protocolo local devolve um PBF vazio: as cores continuam a aparecer e só o texto some.
try { maplibregl.addProtocol('noglyph', async () => ({ data: new ArrayBuffer(0) })); } catch (e) { /* já registrado */ }
const BLANK = (bg) => ({ version: 8, glyphs: 'noglyph://{fontstack}/{range}', sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': bg } }] });
const styleFor = (t) => ST.fb ? BLANK(t === 'dark' ? '#0b1020' : '#eceff6') : (ST.styles?.[t] || CARTO[t]);

/* recolore o estilo: ruas secundárias discretas, água e parques destacados, rótulos legíveis, tons neutros */
function tuneStyle(st, t) {
  const D = t === 'dark';
  const c = D ? { bg: '#0b1020', water: '#12294a', park: '#0f2e27', res: '#0e1429', bld: '#151b33', minor: '#2b3252', major: '#454e78', mot: '#5a648f', rail: '#3b4268', lbl: '#a3aacb', halo: 'rgba(11,16,32,.92)', place: '#c4c9e6' }
              : { bg: '#eef0f6', water: '#bcd7f0', park: '#d3e8cb', res: '#e8eaf3', bld: '#dfe2ee', minor: '#d6d9e7', major: '#bcc1d6', mot: '#a6adc8', rail: '#b6bace', lbl: '#586080', halo: 'rgba(255,255,255,.92)', place: '#2e3350' };
  for (const l of st.layers) {
    const p = (l.paint ||= {}), id = l.id;
    if (l.type === 'background') p['background-color'] = c.bg;
    else if (id === 'water') { p['fill-color'] = c.water; p['fill-antialias'] = true; }
    else if (id === 'waterway') p['line-color'] = c.water;
    else if (id === 'landuse_park' || id === 'park') { p['fill-color'] = c.park; p['fill-opacity'] = 1; }
    else if (id === 'landcover_wood') { p['fill-color'] = c.park; p['fill-opacity'] = .55; }
    else if (id === 'landuse_residential') { p['fill-color'] = c.res; p['fill-opacity'] = .6; }
    else if (id === 'building') { p['fill-color'] = c.bld; p['fill-outline-color'] = c.bg; }
    else if (/^highway_(minor|path)$/.test(id)) { p['line-color'] = c.minor; p['line-opacity'] = .85; }
    else if (/^highway_major/.test(id)) { if (/casing/.test(id)) p['line-opacity'] = 0; else p['line-color'] = c.major; }
    else if (/^highway_motorway/.test(id)) { if (/casing/.test(id)) p['line-opacity'] = 0; else p['line-color'] = c.mot; }
    else if (/^railway/.test(id) && l.type === 'line') p['line-color'] = c.rail;
    else if (l.type === 'symbol' && l.layout?.['text-field']) {
      const place = /^(place_|label_)/.test(id);
      p['text-color'] = place ? c.place : c.lbl; p['text-halo-color'] = c.halo; p['text-halo-width'] = 1.4;
    }
  }
  return st;
}
async function loadStyleJson(url) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 4500);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(tm); }
}
async function prepareStyles() {
  ST.styles = {};
  await Promise.all(['dark', 'light'].map(async (t) => {
    try { ST.styles[t] = tuneStyle(await loadStyleJson(CFG.maptilerKey ? MAPTILER(t) : OFM[t]), t); }
    catch (e) { ST.styles[t] = null; }   // cai para CARTO e, depois, para o fundo liso
  }));
}
const SCALE = [[1, '#22c55e', 'Verde — 1 boletim'], [2, '#facc15', 'Amarelo — 2'], [3, '#fb923c', 'Laranja — 3'], [4, '#ef4444', 'Vermelho — 4 a 6'], [7, '#a855f7', 'Roxo — 7 a 9'], [10, '#991b1b', 'Vermelho-escuro — 10 ou mais']];
const GREY = '#9ca3af';
const NAMEPT = (n) => n;

const PROFILES = [
  { id: 'geral', label: '📊 Visão geral', cats: null },
  { id: 'pedestre', label: '🚶 Pedestre', cats: ['roubo_pedestre', 'furto_pedestre', 'roubo_celular', 'furto_celular', 'lesao_dolosa'] },
  { id: 'noite', label: '🌙 Caminhar à noite', cats: ['roubo_pedestre', 'roubo_outros', 'roubo_celular', 'lesao_dolosa', 'homicidio_doloso', 'latrocinio'], hours: [18, 19, 20, 21, 22, 23, 0, 1, 2, 3, 4, 5] },
  { id: 'mulher', label: '👩 Segurança feminina', cats: ['estupro', 'estupro_vulneravel', 'feminicidio', 'lesao_dolosa'], note: 'Crimes sexuais só existem agregados por área (a SSP veda a divulgação do endereço). Importunação sexual não consta nas bases abertas integradas.' },
  { id: 'imovel', label: '🏠 Comprar imóvel', cats: ['roubo_residencia', 'furto_residencia', 'roubo_pedestre', 'roubo_outros', 'lesao_dolosa', 'homicidio_doloso', 'latrocinio'] },
  { id: 'alugar', label: '🏢 Alugar apartamento', cats: ['roubo_residencia', 'furto_residencia', 'furto_interior_veiculo', 'roubo_pedestre', 'furto_pedestre'] },
  { id: 'comercio', label: '🏪 Abrir comércio', cats: ['roubo_comercio', 'furto_comercio', 'roubo_banco', 'furto_banco'] },
  { id: 'estac', label: '🚗 Estacionar veículo', cats: ['roubo_veiculo', 'furto_veiculo', 'roubo_interior_veiculo', 'furto_interior_veiculo'] },
  { id: 'moto', label: '🏍️ Motociclista', cats: [], disabled: 'As bases abertas não distinguem motocicleta de outros veículos.' },
  { id: 'transp', label: '🚇 Transporte público', cats: ['roubo_transporte', 'furto_transporte'], note: 'Importunação sexual em transporte não consta nas bases abertas integradas.' },
  { id: 'familia', label: '👨‍👩‍👧 Segurança familiar', cats: ['lesao_dolosa', 'roubo_pedestre', 'roubo_residencia', 'homicidio_doloso', 'roubo_outros'] },
  { id: 'bike', label: '🚲 Ciclista', cats: [], disabled: 'As bases abertas não identificam bicicleta como objeto.' },
  { id: 'log', label: '🚚 Logística', cats: ['roubo_carga', 'furto_carga'], note: 'Roubo/furto a entregadores não é identificado nas bases abertas.' },
  { id: 'viol', label: '⚠️ Crimes violentos', cats: ['homicidio_doloso', 'latrocinio', 'tentativa_homicidio', 'extorsao_sequestro', 'lesao_dolosa', 'lesao_morte', 'feminicidio'] }
];
const AV = { geo: ['🟢', 'Georreferenciado'], area: ['🟡', 'Parcialmente georreferenciado — melhor por área'], sens: ['🔒', 'Endereço vedado pela SSP — só agregado por área'], none: ['⚪', 'Sem dados'] };

const F = { profile: 'geral', cats: new Set(), period: { kind: '12m', cmp: 'prev', year: 2026, from: 0, to: 0 }, dow: [0, 1, 2, 3, 4, 5, 6], hours: [...Array(24).keys()], mode: 'calor', minc: 1, norm: false, theme: 'dark', hourSel: new Set(['0', '1', '2', '3']) };
const ST = { map: null, R: null, pass: null, seq: 0, selected: null };
window.ST = ST; window.F = F;

/* ---------- utilidades de UI ---------- */
function toast(msg, ms = 4200) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, ms); }
const pct = (cur, prv) => prv === 0 ? (cur === 0 ? null : 'Novo') : ((cur - prv) / prv * 100);
function pctHtml(cur, prv, inv = true) {
  const p = pct(cur, prv);
  if (p === null) return '<span class="na">—</span>'; if (p === 'Novo') return '<span class="up">Novo</span>';
  const cls = Math.abs(p) < 5 ? 'flat' : p > 0 ? 'up' : 'down';
  return `<span class="${cls}">${p > 0 ? '▲' : p < 0 ? '▼' : '■'} ${Math.abs(p).toFixed(1).replace('.', ',')}%</span>`;
}
function bars(items, color) { // [{label,v,color,extra}]
  const mx = Math.max(1, ...items.map(i => i.v));
  return `<div class="bars">${items.map(i => `<div class="b"><span title="${esc(i.label)}">${esc(i.label)}</span><div><i style="width:${(i.v / mx * 100).toFixed(1)}%;background:${i.color || color || 'var(--pu)'}"></i></div><em>${CM.fmt(i.v)}${i.extra || ''}</em></div>`).join('')}</div>`;
}
const periodHtml = (R) => `<div class="perbox">📅 <b>Atual:</b> ${CM.br(R.c0)} a ${CM.br(R.c1)}<br><b>Anterior:</b> ${CM.br(R.p0)} a ${CM.br(R.p1)} <button class="btn" data-chper type="button">Mudar período / comparar</button></div>`;
const periodTxt = (R) => `${CM.br(R.c0)} a ${CM.br(R.c1)}  ×  ${CM.br(R.p0)} a ${CM.br(R.p1)}`;

/* ---------- filtros ---------- */
function applyProfile(id) {
  const p = PROFILES.find(x => x.id === id); if (p.disabled) { toast(p.disabled); return; }
  F.profile = id;
  const core = CM.S.cats.filter(c => !c.obj && !c.sensitive).map(c => c.idx);
  F.cats = new Set(p.cats ? p.cats.map(k => CM.S.byId[k].idx) : core);
  F.hours = p.hours || [...Array(24).keys()];
  buildCatUI(); buildHourUI(); $$('#profiles .chip').forEach(b => b.classList.toggle('on', b.dataset.p === id));
  $('#dataNote').textContent = p.note || '';
  refresh();
}
function buildProfiles() {
  $('#profiles').innerHTML = PROFILES.map(p => `<button class="chip ${p.id === F.profile ? 'on' : ''}" data-p="${p.id}" ${p.disabled ? 'disabled title="' + esc(p.disabled) + '"' : ''}>${p.label}</button>`).join('');
  $$('#profiles .chip').forEach(b => b.onclick = () => applyProfile(b.dataset.p));
}
function buildCatUI() {
  const S = CM.S, groups = {};
  S.cats.forEach(c => (groups[c.group] ||= []).push(c));
  $('#cats').innerHTML = Object.entries(groups).map(([g, list]) => `<details class="g" ${['roubos', 'furtos'].includes(g) ? 'open' : ''}><summary><span>${esc(S.groups[g])}</span><label><input type="checkbox" data-g="${g}" ${list.filter(c => !c.sensitive || true).every(c => F.cats.has(c.idx)) ? 'checked' : ''}> todos</label></summary>
    ${list.map(c => `<label class="cat"><input type="checkbox" data-c="${c.idx}" ${F.cats.has(c.idx) ? 'checked' : ''} ${c.avail === 'none' ? 'disabled' : ''}><i style="background:${c.color}"></i><span>${esc(c.label)}${c.obj ? ' <em>(recorte)</em>' : ''}<small class="since">dados desde ${(c.first || '').slice(0, 4) || '—'}</small></span><em title="${AV[c.avail][1]}">${AV[c.avail][0]}</em></label>`).join('')}</details>`).join('');
  $$('#cats [data-c]').forEach(i => i.onchange = () => { i.checked ? F.cats.add(+i.dataset.c) : F.cats.delete(+i.dataset.c); onCatsChanged(); });
  $$('#cats [data-g]').forEach(i => { i.onclick = (e) => e.stopPropagation(); i.onchange = () => { groups[i.dataset.g].forEach(c => { if (c.avail === 'none') return; i.checked ? F.cats.add(c.idx) : F.cats.delete(c.idx); }); buildCatUI(); onCatsChanged(); }; });
  $('#catCount').textContent = F.cats.size + ' selecionadas';
}
function onCatsChanged() { F.profile = ''; $$('#profiles .chip').forEach(b => b.classList.remove('on')); $('#catCount').textContent = F.cats.size + ' selecionadas'; refresh(); }
function buildDowUI() {
  const names = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const presets = [['Todos', [0, 1, 2, 3, 4, 5, 6]], ['Dias úteis', [1, 2, 3, 4, 5]], ['Fim de semana', [0, 6]]];
  $('#dowc').innerHTML = presets.map(([l, v], i) => `<button class="chip" data-pre="${i}">${l}</button>`).join('') + names.map((n, i) => `<button class="chip ${F.dow.includes(i) ? 'on' : ''}" data-d="${i}">${n}</button>`).join('');
  const sync = () => $$('#dowc [data-d]').forEach(b => b.classList.toggle('on', F.dow.includes(+b.dataset.d)));
  $$('#dowc [data-pre]').forEach(b => b.onclick = () => { F.dow = presets[+b.dataset.pre][1].slice(); sync(); refresh(); });
  $$('#dowc [data-d]').forEach(b => b.onclick = () => { const d = +b.dataset.d; F.dow = F.dow.includes(d) ? F.dow.filter(x => x !== d) : [...F.dow, d]; if (!F.dow.length) F.dow = [d]; sync(); refresh(); });
}
function buildHourUI() {
  const P = [['Madrugada 00–05h', 0, 5], ['Manhã 06–11h', 6, 11], ['Tarde 12–17h', 12, 17], ['Noite 18–23h', 18, 23]];
  const on = (a, b) => { for (let h = a; h <= b; h++) if (!F.hours.includes(h)) return false; return true; };
  $('#hrc').innerHTML = `<button class="chip ${F.hours.length === 24 ? 'on' : ''}" data-h="all">Todo o dia</button>` + P.map(([l, a, b], i) => `<button class="chip ${F.hours.length < 24 && on(a, b) ? 'on' : ''}" data-h="${i}">${l}</button>`).join('') +
    `<select id="hrSel" style="width:auto"><option value="">Hora específica…</option>${[...Array(24).keys()].map(h => `<option value="${h}">${String(h).padStart(2, '0')}h</option>`).join('')}</select>`;
  $$('#hrc [data-h]').forEach(b => b.onclick = () => {
    if (b.dataset.h === 'all') F.hours = [...Array(24).keys()];
    else { const [, a, z] = P[+b.dataset.h]; const cur = new Set(F.hours.length === 24 ? [] : F.hours); const has = on(a, z) && F.hours.length < 24; for (let h = a; h <= z; h++) has ? cur.delete(h) : cur.add(h); F.hours = cur.size ? [...cur].sort((x, y) => x - y) : [...Array(24).keys()]; }
    buildHourUI(); refresh();
  });
  $('#hrSel').onchange = (e) => { if (e.target.value !== '') { F.hours = [+e.target.value]; buildHourUI(); refresh(); } };
}
function buildPeriodUI() {
  const upd = () => {
    const k = $('#per').value; F.period.kind = k; F.period.cmp = $('#cmp').value; const ex = $('#perExtra'); ex.hidden = !['year', 'custom', 'month'].includes(k);
    if (k === 'month') { const L = CM.dateOf(CM.S.last), def = F.period.month || `${L.getUTCFullYear()}-${String(L.getUTCMonth() + 1).padStart(2, '0')}`; F.period.month = def; ex.innerHTML = `<input type="month" id="pmonth" min="2019-01" max="${def.slice(0, 0)}${L.getUTCFullYear()}-${String(L.getUTCMonth() + 1).padStart(2, '0')}" value="${def}">`; }
    const cx = $('#cmpExtra'); cx.hidden = F.period.cmp !== 'custom';
    if (F.period.cmp === 'custom') { const lo = CM.S.last - 364; if (!F.period.cfrom) { F.period.cfrom = lo - 29; F.period.cto = lo; } cx.innerHTML = `<input type="date" id="cfrom" min="2019-01-01" max="${CM.iso(CM.S.last)}" value="${CM.iso(F.period.cfrom)}"><input type="date" id="cto" min="2019-01-01" max="${CM.iso(CM.S.last)}" value="${CM.iso(F.period.cto)}">`; $$('#cmpExtra input').forEach(i => i.onchange = () => { const pd = (v) => CM.dayOf(...v.split('-').map((x, j) => j === 1 ? +x - 1 : +x)); F.period.cfrom = pd($('#cfrom').value); F.period.cto = pd($('#cto').value); refresh(); }); }
    if (k === 'year') ex.innerHTML = `<select id="pyear">${[2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026].map(y => `<option ${y === F.period.year ? 'selected' : ''}>${y}</option>`).join('')}</select>`;
    if (k === 'custom') ex.innerHTML = `<input type="date" id="pfrom" min="2019-01-01" max="${CM.iso(CM.S.last)}" value="${CM.iso(F.period.from || CM.S.last - 29)}"><input type="date" id="pto" min="2019-01-01" max="${CM.iso(CM.S.last)}" value="${CM.iso(F.period.to || CM.S.last)}">`;
    $$('#perExtra select,#perExtra input').forEach(i => i.onchange = () => { if (k === 'year') F.period.year = +$('#pyear').value; else if (k === 'month') F.period.month = $('#pmonth').value; else { F.period.from = CM.dayOf(...$('#pfrom').value.split('-').map((x, i) => i === 1 ? +x - 1 : +x)); F.period.to = CM.dayOf(...$('#pto').value.split('-').map((x, i) => i === 1 ? +x - 1 : +x)); } refresh(); });
    if (k === 'custom') { F.period.from = CM.dayOf(...$('#pfrom').value.split('-').map((x, i) => i === 1 ? +x - 1 : +x)); F.period.to = CM.dayOf(...$('#pto').value.split('-').map((x, i) => i === 1 ? +x - 1 : +x)); }
    refresh();
  };
  $('#per').onchange = upd; $('#cmp').onchange = upd;
}
function recompute() {
  F.cats.forEach(i => { if (!CM.S.cats[i]) F.cats.delete(i); });
  ST.R = CM.ranges(F.period);
  ST.pass = CM.makeFilter({ cats: [...F.cats], dow: F.dow, hours: F.hours });
}
const RAW_FILTER = () => ({ cats: [...F.cats], dow: F.dow, hours: F.hours });

/* ---------- mapa ---------- */
const MODES = { calor: 'calor', pontos: 'pontos', s50: 's50', quadra: 'quadra', dist: 'dist' };
function initMap() {
  ST.map = new maplibregl.Map({ container: 'map', style: styleFor(F.theme), center: [-46.64, -23.58], zoom: 10.6, minZoom: 9, maxZoom: 19.5, attributionControl: { compact: true, customAttribution: BASE_ATTR }, preserveDrawingBuffer: true, maxBounds: [[-47.4, -24.3], [-46.0, -23.0]] });
  const m = ST.map;
  m.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), 'bottom-right');
  m.addControl(new maplibregl.ScaleControl(), 'bottom-left');
  m.on('style.load', () => { ST.styleOk = true; addLayers(); window.addDrawLayers?.(); refresh(true); });
  // Ambientes que bloqueiam o mapa-base externo (ex.: página hospedada com CSP): usa fundo liso; os dados continuam funcionando.
  setTimeout(() => { if (!ST.styleOk) { ST.fb = true; m.setStyle(BLANK(F.theme === 'dark' ? '#0b1020' : '#eceff6'), { diff: false }); toast('Mapa-base externo indisponível neste ambiente: exibindo fundo liso. Os dados são os mesmos.'); } }, 5000);
  let t; m.on('moveend', () => { clearTimeout(t); t = setTimeout(() => refresh(), 220); });
  m.on('click', onMapClick);
}
const EMPTY = { type: 'FeatureCollection', features: [] };
function addLayers() {
  const m = ST.map;
  const src = (id, data, o = {}) => { if (!m.getSource(id)) m.addSource(id, Object.assign({ type: 'geojson', data }, o)); };
  src('dist', CM.S.dist, { promoteId: 'id' }); src('heat', EMPTY); src('pts', EMPTY, { cluster: true, clusterRadius: 38, clusterMaxZoom: 15.4 }); src('base', EMPTY); src('hot', EMPTY); src('focus', EMPTY);
  m.addLayer({ id: 'dist-fill', type: 'fill', source: 'dist', layout: { visibility: 'none' }, paint: { 'fill-color': ['coalesce', ['feature-state', 'c'], 'rgba(0,0,0,0)'], 'fill-opacity': 0.6 } });
  m.addLayer({ id: 'dist-line', type: 'line', source: 'dist', paint: { 'line-color': '#a78bfa', 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.6, 14, 1.6], 'line-opacity': 0.7, 'line-dasharray': [3, 2] }, layout: { visibility: 'none' } });
  m.addLayer({ id: 'dist-lbl', type: 'symbol', source: 'dist', layout: { visibility: 'none', 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11 }, paint: { 'text-color': '#c4b5fd', 'text-halo-color': 'rgba(0,0,0,.6)', 'text-halo-width': 1 } });
  m.addLayer({ id: 'heat', type: 'heatmap', source: 'heat', maxzoom: 18, paint: {
    'heatmap-weight': ['get', 'w'],
    'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 9, 0.55, 12, 0.9, 14, 1.2, 17, 1.8],
    'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 9, 9, 11, 16, 13, 26, 15, 38, 17, 52],
    'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(76,29,149,0)', .15, 'rgba(99,102,241,.55)', .35, 'rgba(34,211,238,.7)', .55, 'rgba(250,204,21,.8)', .8, 'rgba(249,115,22,.9)', 1, 'rgba(220,38,38,.95)'],
    'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 16, .95, 18.5, .35] } });
  m.addLayer({ id: 'base', type: 'line', source: 'base', minzoom: 11.5, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': F.theme === 'dark' ? '#475077' : '#b7bad4', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, .5, 16, 2.2, 19, 6], 'line-opacity': .8 } });
  m.addLayer({ id: 'hot', type: 'line', source: 'hot', minzoom: 11.5, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['match', ['get', 'c'], 0, GREY, 1, SCALE[0][1], 2, SCALE[1][1], 3, SCALE[2][1], 4, SCALE[3][1], 5, SCALE[4][1], 6, SCALE[5][1], '#fff'], 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1.2, 16, 4.5, 19, 11], 'line-opacity': .95 } });
  m.addLayer({ id: 'focus', type: 'line', source: 'focus', paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3, 19, 14], 'line-opacity': .85, 'line-blur': 1 } });
  m.addLayer({ id: 'clusters', type: 'circle', source: 'pts', filter: ['has', 'point_count'], paint: { 'circle-color': '#7c3aed', 'circle-opacity': .85, 'circle-stroke-width': 4, 'circle-stroke-color': 'rgba(167,139,250,.5)', 'circle-radius': ['step', ['get', 'point_count'], 14, 20, 18, 100, 24, 500, 30] } });
  m.addLayer({ id: 'cluster-n', type: 'symbol', source: 'pts', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-font': FONT, 'text-size': 12 }, paint: { 'text-color': '#fff' } });
  m.addLayer({ id: 'pts', type: 'symbol', source: 'pts', filter: ['!', ['has', 'point_count']], layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-size': ['interpolate', ['linear'], ['get', 'n'], 1, 0.62, 3, .8, 8, 1, 30, 1.3] } });
  const dz = 3; m.getStyle();
  ['hot', 'base', 'pts', 'clusters', 'dist-fill'].forEach(id => { m.on('mouseenter', id, () => m.getCanvas().style.cursor = 'pointer'); m.on('mouseleave', id, () => m.getCanvas().style.cursor = ''); });
  m.on('styleimagemissing', (e) => { const img = pieIcon(e.id); if (img && !m.hasImage(e.id)) m.addImage(e.id, img, { pixelRatio: 2 }); });
  applyVisibility();
}
function applyVisibility() {
  const m = ST.map; if (!m.getLayer('heat')) return;
  const mode = F.mode, vis = (id, v) => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', v ? 'visible' : 'none');
  vis('heat', mode === 'calor' || (mode === 'pontos' && m.getZoom() < 14)); vis('pts', mode === 'pontos' || (mode === 'calor' && m.getZoom() >= 16));
  vis('clusters', mode === 'pontos'); vis('cluster-n', mode === 'pontos');
  vis('base', mode === 's50' || mode === 'quadra'); vis('hot', mode === 's50' || mode === 'quadra');
  ['dist-fill', 'dist-line', 'dist-lbl'].forEach(id => vis(id, mode === 'dist' || (mode !== 'dist' && id === 'dist-line' && m.getZoom() < 13.5)));
  $('#streetOpts').hidden = !['s50', 'quadra'].includes(mode);
  // "Calor" (ou o modo ativo) desmarcado: some toda a criminalidade e fica só o que estiver ligado em Renda/Segurança/Rankings
  if (ST.crimeOff) { ['heat', 'pts', 'clusters', 'cluster-n', 'base', 'hot', 'hot-case', 'dist-fill', 'dist-line', 'dist-lbl'].forEach(id => vis(id, false)); const c = $('#cover'); if (c) c.hidden = true; }
}
// ícones circulares segmentados (proporcionais por categoria). id = "pie:#aaa:12|#bbb:3"
function pieIcon(id) {
  if (!id || !id.startsWith('pie:')) return null;
  const parts = id.slice(4).split('|').map(s => { const [c, n] = s.split(':'); const i = s.lastIndexOf(':'); return [s.slice(0, i), +s.slice(i + 1)]; });
  const size = 36, cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d'); const tot = parts.reduce((a, p) => a + p[1], 0); let a0 = -Math.PI / 2;
  parts.forEach(([c, n]) => { const a1 = a0 + n / tot * 2 * Math.PI; g.beginPath(); g.moveTo(size / 2, size / 2); g.arc(size / 2, size / 2, size / 2 - 3, a0, a1); g.closePath(); g.fillStyle = c; g.fill(); a0 = a1; });
  g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 3, 0, 2 * Math.PI); g.stroke();
  return g.getImageData(0, 0, size, size);
}

/* ---------- ciclo de atualização ---------- */
let refreshT;
function refresh(now) { clearTimeout(refreshT); refreshT = setTimeout(doRefresh, now ? 0 : 120); }
async function doRefresh() {
  if (!ST.map || !ST.map.getSource('heat')) return;
  recompute(); applyVisibility(); const my = ++ST.seq;
  try {
    if (F.mode === 'calor' || F.mode === 'pontos') await updatePoints(my);
    else if (F.mode === 's50' || F.mode === 'quadra') await updateStreets(my);
    else if (F.mode === 'dist') await updateDistricts(my);
    else $('#cover').hidden = true;
    if (F.mode !== 'calor' && F.mode !== 'pontos') ST.map.getSource('heat').setData(EMPTY);
  } catch (e) { console.error(e); toast('Erro ao atualizar o mapa: ' + e.message); }
  renderLegend(); if (window.onViewChanged) window.onViewChanged(my);
  writeHash();
}
function viewBBox() { const b = ST.map.getBounds(); return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]; }

async function updatePoints(my) {
  const m = ST.map, z = m.getZoom(), R = ST.R, mode = F.mode; const cover = $('#cover');
  if (!F.cats.size) { m.getSource('heat').setData(EMPTY); m.getSource('pts').setData(EMPTY); cover.hidden = true; return; }
  if (z < 12.5) { // granularidade da cidade: grade 500 m (resolução mensal)
    const H = await CM.loadHeat(); const m0 = CM.monthOfDay(R.c0), m1 = CM.monthOfDay(R.c1), cells = new Map(); const ok = new Uint8Array(CM.S.cats.length); F.cats.forEach(i => ok[i] = 1);
    for (let i = 0; i < H.n; i++) { if (!ok[H.cat[i]] || H.m[i] < m0 || H.m[i] > m1) continue; const k = H.gx[i] * 256 + H.gy[i]; cells.set(k, (cells.get(k) || 0) + H.cnt[i]); }
    const I = CM.S.chunkIdx, feats = [], p95 = pctl([...cells.values()], .95) || 1; cells.forEach((w, k) => feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [I.lon0 + ((k >> 8) + .5) * 0.005, I.lat0 + ((k & 255) + .5) * 0.005] }, properties: { w: Math.min(1, w / p95) } }));
    if (my !== ST.seq) return; m.getSource('heat').setData({ type: 'FeatureCollection', features: feats }); m.getSource('pts').setData(EMPTY);
    cover.hidden = false; cover.innerHTML = `Visão da cidade: grade de 500 m com resolução mensal — filtros de dia/hora valem a partir do zoom 12,5. ${mode === 'pontos' ? 'Aproxime (zoom 14+) para ver os pontos.' : ''}`; return;
  }
  const bb = viewBBox(), keys = CM.chunkKeysFor(...bb), pass = ST.pass; let total = 0, totalPrev = 0;
  const cs = z < 14 ? 0.0010 : z < 15.5 ? 0.0005 : 0.00025, cells = new Map(), groups = new Map(), wantPts = (mode === 'pontos' && z >= 14) || z >= 16;
  for (const k of keys) {
    const c = await CM.loadChunk(k); if (my !== ST.seq) return;
    for (let i = 0; i < c.n; i++) {
      const d = c.day[i], isCur = d >= R.c0 && d <= R.c1, isPrv = d >= R.p0 && d <= R.p1; if (!isCur && !isPrv) continue;
      if (!pass(d, c.cat[i], c.hour[i])) continue;
      const lon = CM.chunkLon(c, i), lat = CM.chunkLat(c, i); if (lon < bb[0] || lon > bb[2] || lat < bb[1] || lat > bb[3]) continue;
      if (isCur) total++; else totalPrev++;
      if (wantPts) { const gk = k + ':' + c.x[i] + ':' + c.y[i]; let g = groups.get(gk); if (!g) groups.set(gk, g = { lon, lat, cur: new Map(), prv: 0, recs: [] }); if (isCur) g.cur.set(c.cat[i], (g.cur.get(c.cat[i]) || 0) + 1); else g.prv++; g.recs.push([d, c.cat[i], c.hour[i], isCur ? 1 : 0]); }
      else if (isCur) { const ck = Math.floor(lon / cs) * 100000 + Math.floor(lat / cs); let g = cells.get(ck); if (!g) cells.set(ck, g = [0, 0, 0]); g[0] += lon; g[1] += lat; g[2]++; }
    }
  }
  if (my !== ST.seq) return;
  if (wantPts) {
    if (groups.size > 90000) { toast('Muitos pontos na tela — aproxime o mapa para ver cada ocorrência.'); }
    const feats = []; ST.groups = []; let n = 0;
    groups.forEach(g => {
      if (n++ > 90000) return; const id = ST.groups.push(g) - 1; const cur = [...g.cur.entries()]; const sum = cur.reduce((a, b) => a + b[1], 0);
      let icon;
      if (!sum) icon = 'pie:#ffffff:1'; else { const byCol = new Map(); cur.forEach(([cat, v]) => { const col = CM.S.cats[cat].color; byCol.set(col, (byCol.get(col) || 0) + v); }); icon = 'pie:' + [...byCol.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c, v]) => c + ':' + Math.max(1, Math.round(v / sum * 10))).join('|'); }
      feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [g.lon, g.lat] }, properties: { gid: id, n: Math.max(1, sum), icon } });
    });
    m.getSource('pts').setData({ type: 'FeatureCollection', features: feats });
    if (mode === 'calor') m.getSource('heat').setData(cellFeatures(cells, groups)); else m.getSource('heat').setData(z < 14 ? cellFeatures(cells, groups) : EMPTY);
  } else { m.getSource('pts').setData(EMPTY); m.getSource('heat').setData(cellFeatures(cells)); }
  cover.hidden = false;
  cover.innerHTML = `<b>${CM.fmt(total)}</b> boletins na área visível (${periodTxt(R).split('  ×  ')[0]}) · anterior: <b>${CM.fmt(totalPrev)}</b> ${pctHtml(total, totalPrev)} · só ocorrências com coordenada válida (${(CM.S.meta.n_geo / CM.S.meta.n_records * 100).toFixed(0)}% do total)`;
}
function pctl(a, p) { if (!a.length) return 0; a.sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(p * a.length))]; }
function cellFeatures(cells, groups) {
  const f = [];
  if (groups && groups.size) groups.forEach(g => { const n = [...g.cur.values()].reduce((a, b) => a + b, 0); if (n) f.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [g.lon, g.lat] }, properties: { w: n } }); });
  else cells.forEach(g => f.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [g[0] / g[2], g[1] / g[2]] }, properties: { w: g[2] } }));
  const p95 = pctl(f.map(x => x.properties.w), .95) || 1; f.forEach(x => x.properties.w = Math.min(1, x.properties.w / p95));
  return { type: 'FeatureCollection', features: f };
}

/* ---------- ruas (50 m e quadras) ---------- */
let streetState = null;
async function ensureStreets() {
  if (ST.streetsReady) return;
  $('#loadMsg').textContent = 'Carregando malha viária e boletins associados (≈27 MB)…'; $('#loading').classList.remove('done');
  await CM.loadStreets();
  const S = CM.S, mk = (arr, f) => arr.map((a, i) => ({ type: 'Feature', id: i, geometry: { type: 'LineString', coordinates: coordsOf(a[a.length - 1]) }, properties: { id: i } }));
  S.segGeo = S.seg.seg.map((a, i) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coordsOf(a[6]) }, properties: { id: i } }));
  S.blkGeo = S.blk.map((a, i) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coordsOf(a[5]) }, properties: { id: i } }));
  ST.streetsReady = true; $('#loading').classList.add('done');
}
function coordsOf(flat) { const o = []; for (let i = 0; i < flat.length; i += 2) o.push([flat[i], flat[i + 1]]); return o; }
function classOf(n) { return n >= 10 ? 6 : n >= 7 ? 5 : n >= 4 ? 4 : n; }
async function updateStreets(my) {
  await ensureStreets(); if (my !== ST.seq) return;
  const S = CM.S, R = ST.R, rec = S.rec, pass = ST.pass, isBlk = F.mode === 'quadra', N = isBlk ? S.blk.length : S.seg.seg.length;
  const cur = new Uint16Array(N), prv = new Uint16Array(N); let totalC = 0, assignedC = 0, totalP = 0, assignedP = 0;
  for (let i = 0; i < rec.n; i++) {
    const d = rec.day[i], c = d >= R.c0 && d <= R.c1, p = d >= R.p0 && d <= R.p1; if (!c && !p) continue;
    if (!pass(d, rec.cat[i], rec.hour[i])) continue;
    const id = isBlk ? rec.blk[i] : (rec.seg[i] === 0xFFFFFFFF ? -1 : rec.seg[i]);
    if (c) { totalC++; if (id >= 0) { assignedC++; cur[id]++; } } else { totalP++; if (id >= 0) { assignedP++; prv[id]++; } }
  }
  streetState = { cur, prv, isBlk };
  // base (todas as vias, cinza) + camada quente
  const base = isBlk ? S.blkGeo : S.segGeo; const lens = isBlk ? S.blk.map(b => b[2]) : S.seg.seg.map(s => s[2]);
  if (ST.baseKind !== F.mode) { ST.map.getSource('base').setData({ type: 'FeatureCollection', features: base }); ST.baseKind = F.mode; }
  let thr = null;
  if (F.norm) { const vals = []; for (let i = 0; i < N; i++) if (cur[i] > 0 && lens[i] > 0) vals.push(cur[i] * 100 / lens[i]); vals.sort((a, b) => a - b); const q = (p) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] || 0; thr = [q(.25), q(.5), q(.7), q(.85), q(.95)]; }
  const feats = [], min = F.minc;
  for (let i = 0; i < N; i++) {
    const n = cur[i], p = prv[i]; if (!n && !p) continue;
    let c; if (n) { if (n < min) continue; c = thr ? 1 + thr.filter(t => cur[i] * 100 / lens[i] > t).length : classOf(n); } else { if (min > 1) continue; c = 0; }
    feats.push({ type: 'Feature', geometry: base[i].geometry, properties: { id: i, c, n, p } });
  }
  ST.map.getSource('hot').setData({ type: 'FeatureCollection', features: feats });
  ST.streetThr = thr;
  const cov = totalC ? assignedC / totalC * 100 : 0;
  const cover = $('#cover'); cover.hidden = false;
  cover.innerHTML = `<b>${CM.fmt(assignedC)}</b> de <b>${CM.fmt(totalC)}</b> boletins georreferenciados associados ${isBlk ? 'a uma quadra' : 'a um trecho de 50 m'}. <b>Cobertura de ${cov.toFixed(1).replace('.', ',')}%</b>` + (ST.map.getZoom() < 11.5 ? ' · aproxime o mapa (zoom 11,5+) para ver as vias' : '') + `<br><small class="muted">Área: Butantã e arredores (OSM) · período atual · anterior: ${CM.fmt(assignedP)} de ${CM.fmt(totalP)}</small>`;
  ST.streetCov = { totalC, assignedC, totalP, assignedP };
}

/* ---------- distritos ---------- */
async function updateDistricts(my) {
  if (!CM.S.aggDist) CM.S.aggDist = await (await fetch(CM.S.base + 'agg_dist.json')).json();
  const A = CM.S.aggDist, R = ST.R, m0 = CM.monthOfDay(R.c0), m1 = CM.monthOfDay(R.c1), cur = new Array(A.names.length).fill(0), prv = new Array(A.names.length).fill(0);
  const pm0 = CM.monthOfDay(R.p0), pm1 = CM.monthOfDay(R.p1);
  A.rows.forEach(([d, c, m, n]) => { if (!F.cats.has(c)) return; if (m >= m0 && m <= m1) cur[d] += n; if (m >= pm0 && m <= pm1) prv[d] += n; });
  const feats = CM.S.dist.features, dens = cur.map((v, i) => v / feats[i].properties.area_km2), sorted = dens.slice().sort((a, b) => a - b);
  const col = ['#1e1b4b', '#4338ca', '#7c3aed', '#c026d3', '#f97316', '#dc2626'];
  dens.forEach((v, i) => { const q = sorted.indexOf(v) / sorted.length; ST.map.setFeatureState({ source: 'dist', id: i }, { c: col[Math.min(5, Math.floor(q * 6))] }); });
  ST.dist = { cur, prv, dens };
  $('#cover').hidden = false; $('#cover').innerHTML = `Distritos coloridos por <b>boletins por km²</b> (georreferenciados no período; resolução mensal). Clique em um distrito para detalhes.`;
}

/* ---------- clique no mapa ---------- */
let popup;
function onMapClick(e) {
  if (window.DRAWING) return;
  const m = ST.map; const f = m.queryRenderedFeatures(e.point, { layers: ['pts', 'clusters', 'hot', 'base', 'dist-fill'].filter(id => m.getLayer(id) && m.getLayoutProperty(id, 'visibility') !== 'none') })[0];
  if (!f) return;
  if (f.layer.id === 'clusters') { m.getSource('pts').getClusterExpansionZoom(f.properties.cluster_id).then(z => m.easeTo({ center: f.geometry.coordinates, zoom: z + .4 })); return; }
  if (f.layer.id === 'pts') return pointPopup(ST.groups[f.properties.gid], e.lngLat);
  if (f.layer.id === 'hot' || f.layer.id === 'base') return streetPopup(+f.properties.id, e.lngLat);
  if (f.layer.id === 'dist-fill') return distPopup(+f.id ?? +f.properties.id, e.lngLat);
}
function showPopup(ll, html) { popup?.remove(); popup = new maplibregl.Popup({ maxWidth: '330px' }).setLngLat(ll).setHTML(html).addTo(ST.map); return popup; }
function pointPopup(g, ll) {
  if (!g) return; const R = ST.R, S = CM.S; const byCat = new Map(), hrs = new Array(24).fill(0), dw = new Array(7).fill(0); let cur = 0, prv = 0;
  g.recs.forEach(([d, c, h, isC]) => { if (isC) { cur++; byCat.set(c, (byCat.get(c) || 0) + 1); if (h < 24) hrs[h]++; dw[CM.dowOf(d)]++; } else prv++; });
  const dn = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'], topH = hrs.indexOf(Math.max(...hrs)), topD = dw.indexOf(Math.max(...dw));
  showPopup(ll, `<b>${cur} boletim(ns)</b> neste ponto · ${CM.br(R.c0)} a ${CM.br(R.c1)}<br>${[...byCat.entries()].map(([c, n]) => `<span style="color:${S.cats[c].color}">●</span> ${esc(S.cats[c].label)}: <b>${n}</b>`).join('<br>') || '<span class="muted">Somente no período anterior</span>'}
    <hr style="border:0;border-top:1px solid var(--bd)">Período anterior: <b>${prv}</b> · variação ${pctHtml(cur, prv)}<br>${cur ? `Horário mais frequente: <b>${String(topH).padStart(2, '0')}h</b> · dia: <b>${dn[topD]}</b><br>` : ''}
    <small class="muted">Precisão: coordenada registrada no BO (pode ser aproximada ao logradouro/CEP; não é o endereço exato da vítima).</small>`);
}
function segInfo(id) { const S = CM.S, isBlk = streetState?.isBlk; return isBlk ? { key: S.blk[id][0], start: S.blk[id][1], len: S.blk[id][2], from: S.blk[id][3], to: S.blk[id][4], coords: S.blk[id][5] } : { key: S.seg.seg[id][0], start: S.seg.seg[id][1], len: S.seg.seg[id][2], comp: S.seg.seg[id][3], seq: S.seg.seg[id][4], n: S.seg.seg[id][5], coords: S.seg.seg[id][6] }; }
function streetPopup(id, ll) {
  if (!streetState) return; const S = CM.S, st = streetState, info = segInfo(id), name = S.seg.keys[info.key], R = ST.R, rec = S.rec, pass = ST.pass;
  const byCat = new Map(); let conf = [0, 0, 0];
  for (let i = 0; i < rec.n; i++) { const t = st.isBlk ? rec.blk[i] : rec.seg[i]; if (t !== id) continue; const d = rec.day[i]; if (d < R.c0 || d > R.c1 || !pass(d, rec.cat[i], rec.hour[i])) continue; byCat.set(rec.cat[i], (byCat.get(rec.cat[i]) || 0) + 1); conf[rec.conf[i]]++; }
  const cur = st.cur[id], prv = st.prv[id], per100 = info.len ? (cur * 100 / info.len) : 0;
  let nav = '';
  if (!st.isBlk) { const prevOK = id > 0 && S.seg.seg[id - 1][0] === info.key && S.seg.seg[id - 1][3] === info.comp, nextOK = id + 1 < S.seg.seg.length && S.seg.seg[id + 1][0] === info.key && S.seg.seg[id + 1][3] === info.comp; nav = `<div class="btns"><button class="btn" data-nav="${id - 1}" ${prevOK ? '' : 'disabled'}>◀ Trecho anterior</button><button class="btn" data-nav="${id + 1}" ${nextOK ? '' : 'disabled'}>Próximo ▶</button></div>`; }
  else { const prevOK = id > 0 && S.blk[id - 1][0] === info.key, nextOK = id + 1 < S.blk.length && S.blk[id + 1][0] === info.key; nav = `<div class="btns"><button class="btn" data-nav="${id - 1}" ${prevOK ? '' : 'disabled'}>◀ Quadra anterior</button><button class="btn" data-nav="${id + 1}" ${nextOK ? '' : 'disabled'}>Próxima ▶</button></div>`; }
  const confTxt = cur ? (conf[2] >= conf[1] ? 'Alta (nome da via confere e coordenada a ≤ 20 m)' : 'Média (nome confere; coordenada a até 35 m)') : '—';
  const html = `<b>${esc(name)}</b><br>${st.isBlk ? `Entre <b>${esc(info.from || 'início da via')}</b> e <b>${esc(info.to || 'fim da via')}</b><br>Extensão aprox.: <b>${CM.fmt(info.len)} m</b> · a ${CM.fmt(info.start)} m do início do traçado` : `Trecho ${info.seq + 1} de ${info.n} · a <b>${CM.fmt(info.start)} m</b> do início do traçado · comprimento <b>${info.len.toFixed(0)} m</b>`}
    <hr style="border:0;border-top:1px solid var(--bd)">Atual: <b>${cur}</b> · anterior: <b>${prv}</b> · variação ${pctHtml(cur, prv)}<br>${periodHtml(ST.R)}<small class="muted">${per100.toFixed(1).replace('.', ',')} boletins por 100 m</small><br>
    ${[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => `<span style="color:${S.cats[c].color}">●</span> ${esc(S.cats[c].label)}: <b>${n}</b>`).join('<br>')}
    <br><small>Confiabilidade da associação: <b>${confTxt}</b></small>${nav}<small class="muted">Zero registro associado não significa segurança: pode haver ocorrência sem coordenada ou subnotificação.</small>`;
  const p = showPopup(ll, html);
  ST.map.getSource('focus').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: coordsOf(info.coords) }, properties: {} });
  p.on('close', () => ST.map.getSource('focus').setData(EMPTY));
  p.getElement().querySelectorAll('[data-nav]').forEach(b => b.onclick = () => { const n = +b.dataset.nav; const c = coordsOf(segInfo(n).coords); const mid = c[Math.floor(c.length / 2)]; ST.map.easeTo({ center: mid, duration: 500 }); setTimeout(() => streetPopup(n, mid), 520); });
}
function distPopup(id, ll) {
  if (!ST.dist) return; const f = CM.S.dist.features[id], d = ST.dist;
  showPopup(ll, `<b>Distrito ${esc(f.properties.name)}</b><br>Área: ${f.properties.area_km2.toString().replace('.', ',')} km²<br>${periodHtml(ST.R)}Atual: <b>${CM.fmt(d.cur[id])}</b> · anterior: <b>${CM.fmt(d.prv[id])}</b> ${pctHtml(d.cur[id], d.prv[id])}<br>${d.dens[id].toFixed(0)} boletins/km²<br><small class="muted">Só ocorrências georreferenciadas; resolução mensal; sem normalização por população nesta versão.</small>`);
}

/* ---------- legenda e hash ---------- */
function renderLegend() {
  const L = $('#legend'); const m = F.mode; let h = '';
  if (m === 's50' || m === 'quadra') h = `<b>${m === 's50' ? 'Trechos de ~50 m' : 'Quadras entre cruzamentos'}</b>` + (F.norm ? ['Muito baixo', 'Baixo', 'Médio', 'Alto', 'Muito alto', 'Extremo'].map((l, i) => `<div><i style="background:${SCALE[i][1]}"></i>${l} (por 100 m)</div>`).join('') : SCALE.map(s => `<div><i style="background:${s[1]}"></i>${s[2]}</div>`).join('')) + `<div><i style="background:${GREY}"></i>Só no período anterior</div><div><i style="background:${F.theme === 'dark' ? '#475077' : '#b7bad4'}"></i>Via sem ocorrência associada*</div><small class="muted">*não indica segurança</small>`;
  else if (m === 'dist') h = '<b>Distritos</b><div><i style="background:#1e1b4b"></i>menos boletins/km²</div><div><i style="background:#dc2626"></i>mais boletins/km²</div>';
  else h = `<b>Tipos (cores do ponto)</b>` + [['furto_celular', 'Furto de celular'], ['roubo_celular', 'Roubo de celular'], ['furto_veiculo', 'Furto de veículo'], ['roubo_veiculo', 'Roubo de veículo']].map(([k, l]) => `<div><i class="c" style="background:${CM.MAIN[k]}"></i>${l}</div>`).join('') + '<div><i class="c" style="background:#fff;border:1px solid #888"></i>Só período anterior</div><div><i class="c" style="background:linear-gradient(90deg,#14b8a6 50%,#f97316 50%)"></i>Círculo segmentado = vários tipos</div><small class="muted">Demais tipos: cor do grupo</small>';
  L.innerHTML = h; L.style.display = window.innerWidth > 900 ? 'block' : (m === 's50' || m === 'quadra' ? 'block' : 'none');
}
function writeHash() { const o = { m: F.mode, p: F.profile, c: [...F.cats], k: F.period.kind, y: F.period.year, cm: F.period.cmp, z: +ST.map.getZoom().toFixed(2), x: +ST.map.getCenter().lng.toFixed(5), yy: +ST.map.getCenter().lat.toFixed(5) }; try { history.replaceState(null, '', '#' + btoa(unescape(encodeURIComponent(JSON.stringify(o))))); } catch (e) { } }
function readHash() { try { const o = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(1))))); if (o.c?.length) F.cats = new Set(o.c); F.profile = o.p ?? F.profile; F.mode = o.m || F.mode; F.period.kind = o.k || F.period.kind; F.period.year = o.y || F.period.year; F.period.cmp = o.cm || 'prev'; return o; } catch (e) { return null; } }

/* ---------- inicialização ---------- */
(async function boot() {
  try {
    await CM.init('data/'); const h = readHash();
    if (!F.cats.size) applyProfileSilent('geral');
    buildProfiles(); buildCatUI(); buildDowUI(); buildHourUI(); buildPeriodUI();
    $('#per').value = F.period.kind; $('#cmp').value = F.period.cmp;
    $$('.views button[data-mode]').forEach(b => { b.classList.toggle('on', b.dataset.mode === F.mode); b.onclick = () => { if (b.dataset.mode === F.mode) { ST.crimeOff = !ST.crimeOff; b.classList.toggle('on', !ST.crimeOff); applyVisibility(); window.renderLegend?.(); toast(ST.crimeOff ? 'Criminalidade oculta: clique de novo no botão para mostrar.' : 'Criminalidade visível.'); } else setMode(b.dataset.mode); }; b.title = 'Clique de novo no botão ativo para ocultar/mostrar a criminalidade'; });
    await prepareStyles(); initMap(); if (h) ST.map.jumpTo({ center: [h.x, h.yy], zoom: h.z }); const INITS = ['initDraw', 'initRenda', 'initEmoji', 'initSeg', 'initRankMap', 'initAnos'], bad = {};
    const runInits = (only) => (only || INITS).forEach(n => { try { window[n]?.(); delete bad[n]; } catch (e) { bad[n] = e; console.error('falha ao iniciar ' + n, e); } });
    // se o arquivo de algum módulo não chegou a carregar (falha de rede), baixa de novo antes de iniciar
    const SRC = { initDraw: 'js/draw.js', initRenda: 'js/renda.js', initEmoji: 'js/emoji.js', initSeg: 'js/seguranca.js', initRankMap: 'js/rankmap.js', initAnos: 'js/anos.js' };
    for (let tent = 0; tent < 3 && INITS.some(n => !window[n]); tent++) for (const n of INITS) if (!window[n]) await new Promise(res => { const sc = document.createElement('script'); sc.src = SRC[n] + '?r=' + Date.now(); sc.onload = sc.onerror = res; document.head.appendChild(sc); });
    INITS.filter(n => !window[n]).forEach(n => { bad[n] = new Error('arquivo não carregou'); });
    runInits(INITS.filter(n => window[n]));
    // recuperação: se algum módulo opcional falhou (ex.: ambiente restrito), tenta de novo e avisa qual foi
    if (Object.keys(bad).length) setTimeout(() => { runInits(Object.keys(bad)); const f = Object.keys(bad); if (f.length) toast('Parte dos recursos não carregou (' + f.map(n => n.replace('init', '') + ': ' + (bad[n].message || bad[n])).join('; ') + '). Recarregue a página e, se persistir, me envie esta mensagem.'); }, 2500);
    $('#btnSide').onclick = () => $('#side').classList.toggle('hide');
    $('#btnPanelClose').onclick = () => $('#panel').classList.add('hide'); $('#btnSum').onclick = () => { $('#panel').classList.remove('hide'); openTab('res'); };
    $('#btnTheme').onclick = toggleTheme; $('#btnFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    $('#btnLoc').onclick = () => navigator.geolocation ? navigator.geolocation.getCurrentPosition(p => { ST.map.flyTo({ center: [p.coords.longitude, p.coords.latitude], zoom: 15.5 }); }, () => toast('Localização não autorizada ou indisponível.')) : toast('Geolocalização indisponível.');
    $('#btnInfo').onclick = () => { $('#panel').classList.remove('hide'); openTab('met'); }; $('#btnBut').onclick = () => { $('#panel').classList.remove('hide'); openTab('but'); window.goButanta?.(); };
    initSearch();
    $('#minc').onchange = () => { F.minc = +$('#minc').value; refresh(); }; $('#norm').onchange = () => { F.norm = $('#norm').checked; refresh(); };
    $('#btnExp').onclick = (e) => { e.stopPropagation(); $('#expMenu').hidden = !$('#expMenu').hidden; }; document.addEventListener('click', () => $('#expMenu').hidden = true);
    $$('.mnav button').forEach(b => b.onclick = () => mobileNav(b.dataset.go));
    if (window.innerWidth <= 900) { $('#side').classList.add('hide'); $('#panel').classList.add('hide'); } else $('#panel').classList.remove('hide');
    window.initPanels?.();
    const p = $('#loading'); setTimeout(() => p.classList.add('done'), 600);
  } catch (e) { console.error(e); $('#loadMsg').textContent = 'Falha ao carregar os dados: ' + e.message; }
})();
function applyProfileSilent(id) { const core = CM.S.cats.filter(c => !c.obj && !c.sensitive).map(c => c.idx); F.cats = new Set(core); F.profile = id; }
// a barra de modos pode quebrar em 2 linhas: empurra "Desenhar área" e o aviso de dados para baixo dela
function placeBelowViews() { const v = $('.views'); if (!v) return; const b = Math.round(v.getBoundingClientRect().bottom) + 8; const d = $('#drawbar'), n = $('.datanote'); if (d) d.style.top = b + 'px'; if (n) n.style.top = (b + (d ? d.offsetHeight + 8 : 0)) + 'px'; }
window.addEventListener('load', () => { const v = $('.views'); if (v && window.ResizeObserver) new ResizeObserver(placeBelowViews).observe(v); window.addEventListener('resize', placeBelowViews); setTimeout(placeBelowViews, 800); setTimeout(placeBelowViews, 2500); });
function setMode(m) { F.mode = m; ST.crimeOff = false; $$('.views button[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === m)); ST.map.getSource('heat')?.setData(EMPTY); ST.map.getSource('pts')?.setData(EMPTY); if (m === 's50' || m === 'quadra') { $('#cover').hidden = true; if (ST.map.getZoom() < 12.5) ST.map.easeTo({ zoom: 14.2, center: CM.S.butanta.refs.bnh.ll }); toast('Segmentação de ruas disponível para Butantã e arredores.'); } if (m === 'dist' && ST.map.getZoom() > 12.5) ST.map.easeTo({ zoom: 10.6 }); refresh(true); }
function toggleTheme() { F.theme = F.theme === 'dark' ? 'light' : 'dark'; document.body.className = F.theme; ST.baseKind = null; ST.map.setStyle(styleFor(F.theme), { diff: false }); }
function mobileNav(go) { $$('.mnav button').forEach(b => b.classList.toggle('on', b.dataset.go === go)); const side = $('#side'), panel = $('#panel'); if (go === 'map') { side.classList.add('hide'); panel.classList.add('hide'); } else if (go === 'side') { side.classList.toggle('hide'); panel.classList.add('hide'); } else { panel.classList.remove('hide'); side.classList.add('hide'); openTab(go); } }
function openTab(t) { $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t)); $$('.tab').forEach(x => x.classList.toggle('on', x.id === 'tab-' + t)); window.onTab?.(t); }
document.addEventListener('click', (e) => { const b = e.target.closest('#tabs button'); if (b) openTab(b.dataset.t); });

/* ---------- busca de endereços (Nominatim, restrito a São Paulo) ---------- */
function initSearch() {
  const q = $('#q'), sug = $('#sug'); let t;
  window.geocode = async (text, n = 6) => { const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=' + n + '&countrycodes=br&viewbox=-46.85,-23.35,-46.35,-24.0&bounded=1&q=' + encodeURIComponent(text + ', São Paulo')); return (await r.json()).map(x => ({ label: x.display_name.replace(/, Região.*|, Brasil/g, ''), ll: [+x.lon, +x.lat] })); };
  q.oninput = () => { clearTimeout(t); const v = q.value.trim(); if (v.length < 4) { sug.hidden = true; return; } t = setTimeout(async () => { try { const r = await window.geocode(v); sug.innerHTML = r.map((x, i) => `<li data-i="${i}">${esc(x.label)}</li>`).join('') || '<li class="muted">Nenhum endereço encontrado</li>'; sug.hidden = false; sug.querySelectorAll('li[data-i]').forEach(li => li.onclick = () => { const x = r[+li.dataset.i]; sug.hidden = true; q.value = x.label; ST.map.flyTo({ center: x.ll, zoom: 16.3 }); window.onAddressPicked?.(x); }); } catch (e) { } }, 450); };
  q.onkeydown = (e) => { if (e.key === 'Enter') sug.querySelector('li[data-i]')?.click(); };
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) sug.hidden = true; });
}

/* botão "Mudar período" dentro dos popups: abre os filtros e foca o seletor */
document.addEventListener('click', (e) => { if (!e.target.closest('[data-chper]')) return; const side = $('#side'); side.classList.remove('hide'); $('#per').scrollIntoView({ block: 'center' }); $('#per').focus(); side.classList.add('flash'); setTimeout(() => side.classList.remove('flash'), 1600); });
