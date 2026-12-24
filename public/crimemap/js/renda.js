/* Renda média por local — IBGE, Censo 2022 (rendimento nominal mensal do RESPONSÁVEL pelo domicílio), por setor censitário.
   Não existe renda por rua em dado público: o menor recorte divulgado é o setor censitário (conjunto de quarteirões).
   Nos popups de rua/ponto, mostramos a renda do setor que contém o ponto. Setor sem valor divulgado fica "sem dado" (nunca zero). */
(function () {
  const R = { on: false, metric: 'm', data: null, loading: null, grid: null, breaks: [], hide: true, op: null, min: 0, max: 1e9, lbl: true };
  const CRIME_LAYERS = ['heat', 'pts', 'clusters', 'cluster-n', 'base', 'hot', 'focus', 'dist-fill', 'dist-line', 'dist-lbl'];
  const PAL_L = ['#a50f15', '#de2d26', '#fb6a4a', '#fdae61', '#fee08b', '#d9ef8b', '#91cf60', '#1a9850', '#00441b'], PAL_D = PAL_L; // vermelho (renda baixa) → amarelo → verde-escuro (renda alta)
  const pal = () => (F.theme === 'dark' ? PAL_D : PAL_L);
  const OP = () => (R.op != null ? R.op : (!R.hide ? 0.45 : F.theme === 'dark' ? 0.72 : 0.58));
  const FLT = () => { const v = ['coalesce', ['get', R.metric], -1]; return ['all', ['>=', v, R.min], ['<=', v, R.max]]; };
  const CELL = 0.01;
  const brl = (v) => v == null ? '—' : 'R$ ' + Math.round(v).toLocaleString('pt-BR');

  async function load() {
    if (R.data) return R.data;
    if (!R.loading) R.loading = fetch(CM.S.base + 'renda/setores.json').then(r => { if (!r.ok) throw new Error('renda/setores.json: HTTP ' + r.status); return r.json(); }).then(d => { R.data = d; index(); breaks(); return d; });
    return R.loading;
  }
  function bboxOf(f) {
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    polys.forEach(p => p[0].forEach(([x, y]) => { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; }));
    f._bb = [a, b, c, d]; return f._bb;
  }
  function index() {
    R.grid = new Map();
    R.data.features.forEach((f, i) => {
      const [a, b, c, d] = bboxOf(f);
      for (let x = Math.floor(a / CELL); x <= Math.floor(c / CELL); x++) for (let y = Math.floor(b / CELL); y <= Math.floor(d / CELL); y++) { const k = x * 100000 + y; let l = R.grid.get(k); if (!l) R.grid.set(k, l = []); l.push(i); }
    });
  }
  function inRing(x, y, ring) { let ins = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; }
  function inFeat(f, x, y) {
    const bb = f._bb; if (x < bb[0] || x > bb[2] || y < bb[1] || y > bb[3]) return false;
    const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    return polys.some(p => inRing(x, y, p[0]) && !p.slice(1).some(h => inRing(x, y, h)));
  }
  function at(lon, lat) {
    if (!R.grid) return null; const l = R.grid.get(Math.floor(lon / CELL) * 100000 + Math.floor(lat / CELL)) || [];
    for (const i of l) { const f = R.data.features[i]; if (inFeat(f, lon, lat)) return f.properties; } return null;
  }
  function breaks() {
    ['m', 'md'].forEach(k => {
      const v = R.data.features.map(f => f.properties[k]).filter(x => x != null).sort((a, b) => a - b);
      R['br_' + k] = [...new Set([1, 2, 3, 4, 5, 6, 7, 8].map(i => Math.round(v[Math.floor(v.length * i / 9)] / 50) * 50))];
    });
  }
  const cur = () => R['br_' + R.metric] || [];

  function addRendaLayers() {
    const m = ST.map; if (!m || m.getLayer('renda-fill')) return;
    if (!m.getSource('renda')) m.addSource('renda', { type: 'geojson', data: R.data || EMPTY, tolerance: 0.5 });
    // abaixo das ruas, prédios e nomes do mapa-base (para as ruas continuarem visíveis sobre a renda)
    const before = ['waterway', 'building', 'aeroway-taxiway', 'highway_path', 'highway_minor'].find(id => m.getLayer(id)) || (m.getLayer('dist-fill') ? 'dist-fill' : undefined);
    m.addLayer({ id: 'renda-fill', type: 'fill', source: 'renda', layout: { visibility: R.on ? 'visible' : 'none' }, filter: FLT(), paint: { 'fill-antialias': false, 'fill-color': colorExpr(), 'fill-opacity': ['case', ['==', ['get', R.metric], null], 0, OP()] } }, before);
    m.addLayer({ id: 'renda-lbl', type: 'symbol', source: 'renda', minzoom: 13.2, filter: FLT(), layout: { visibility: R.on && R.lbl ? 'visible' : 'none', 'text-field': ['concat', 'R$ ', ['number-format', ['get', R.metric], { locale: 'pt-BR', 'max-fraction-digits': 0 }]], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 13.2, 9, 17, 13], 'text-allow-overlap': false }, paint: { 'text-color': F.theme === 'dark' ? '#ffffff' : '#0b1b33', 'text-halo-color': F.theme === 'dark' ? 'rgba(5,10,25,.85)' : 'rgba(255,255,255,.9)', 'text-halo-width': 1.4 } });
    addStreets();
    if (m.getLayer('hot') && !m.getLayer('hot-case')) m.addLayer({ id: 'hot-case', type: 'line', source: 'hot', minzoom: 11.5, layout: { 'line-cap': 'round', 'line-join': 'round', visibility: 'none' }, paint: { 'line-color': '#ffffff', 'line-opacity': .9, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3, 16, 7, 19, 14] } }, 'hot');
    m.addLayer({ id: 'renda-line', type: 'line', source: 'renda', minzoom: 13.5, layout: { visibility: R.on ? 'visible' : 'none' }, paint: { 'line-color': ST.map && F.theme === 'dark' ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.2)', 'line-width': 0.5 } }, before);
  }
  // Sem mapa-base (ambiente que bloqueia tiles externos): desenha a malha viária própria (OSM, região do Butantã e arredores) sobre a renda
  async function addStreets() {
    const m = ST.map; if (!ST.fb || !R.on || !m) return;
    try {
      if (!R.stGeo) {
        const seg = CM.S.seg || await fetch(CM.S.base + 'streets/seg50.json').then(r => r.json());
        const flat = (f) => { const o = []; for (let i = 0; i < f.length; i += 2) o.push([f[i], f[i + 1]]); return o; };
        R.stGeo = { type: 'FeatureCollection', features: seg.seg.map(a => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: flat(a[6]) }, properties: { n: seg.keys[a[0]] } })) };
      }
      if (!m.getSource('renda-st')) m.addSource('renda-st', { type: 'geojson', data: R.stGeo, tolerance: 0.4 });
      const dk = F.theme === 'dark';
      if (!m.getLayer('renda-st-line')) m.addLayer({ id: 'renda-st-line', type: 'line', source: 'renda-st', minzoom: 12.5, layout: { 'line-cap': 'round', visibility: R.on ? 'visible' : 'none' }, paint: { 'line-color': dk ? 'rgba(255,255,255,.55)' : 'rgba(20,25,45,.6)', 'line-width': ['interpolate', ['linear'], ['zoom'], 12.5, 0.4, 15, 1, 18, 3] } }, m.getLayer('dist-fill') ? 'dist-fill' : undefined);
      if (!m.getLayer('renda-st-lbl')) m.addLayer({ id: 'renda-st-lbl', type: 'symbol', source: 'renda-st', minzoom: 15, layout: { visibility: R.on ? 'visible' : 'none', 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 11, 'symbol-spacing': 280, 'text-max-angle': 35 }, paint: { 'text-color': dk ? '#ffffff' : '#0b1b33', 'text-halo-color': dk ? 'rgba(5,10,25,.9)' : 'rgba(255,255,255,.95)', 'text-halo-width': 1.5 } });
    } catch (e) { console.error(e); }
  }
  function colorExpr() {
    const b = cur(); if (!b.length) return 'rgba(0,0,0,0)';
    const P = pal(), e = ['step', ['coalesce', ['get', R.metric], -1], 'rgba(0,0,0,0)', 0, P[0]]; b.forEach((v, i) => e.push(v, P[i + 1])); return e;
  }
  function paint() {
    const m = ST.map; if (!m?.getLayer('renda-fill')) return;
    m.setPaintProperty('renda-fill', 'fill-color', colorExpr()); m.setPaintProperty('renda-fill', 'fill-opacity', ['case', ['==', ['get', R.metric], null], 0, OP()]);
    ['renda-fill', 'renda-line'].forEach(id => m.setLayoutProperty(id, 'visibility', R.on ? 'visible' : 'none'));
    ['renda-st-line', 'renda-st-lbl'].forEach(id => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', R.on ? 'visible' : 'none')); if (R.on) addStreets();
    m.setLayoutProperty('renda-lbl', 'visibility', R.on && R.lbl ? 'visible' : 'none'); m.setLayoutProperty('renda-lbl', 'text-field', ['concat', 'R$ ', ['number-format', ['get', R.metric], { locale: 'pt-BR', 'max-fraction-digits': 0 }]]);
    ['renda-fill', 'renda-lbl'].forEach(id => m.setFilter(id, FLT()));
    window.applyVisibility?.();
  }
  async function toggle(on) {
    R.on = on; $('#btnRenda')?.classList.toggle('on', on); const sec = $('#rendaSec'); if (sec) sec.hidden = !on;
    if (on) {
      try { toast('Carregando renda por setor censitário (IBGE, Censo 2022)…'); await load(); } catch (e) { console.error(e); R.on = false; $('#btnRenda')?.classList.remove('on'); toast('Não foi possível carregar a renda: ' + e.message); return; }
      R.hide = F.mode === 'calor'; const cb = $('#rdCrime'); if (cb) cb.checked = !R.hide;
      addRendaLayers(); ST.map.getSource('renda').setData(R.data); paint();
    } else paint();
    window.renderLegend?.(); window.applyVisibility?.();
  }
  function legendHtml() {
    if (!R.on || !R.data) return '';
    const b = cur(), lab = [`até ${brl(b[0])}`, ...b.slice(0, -1).map((v, i) => `${brl(v)} – ${brl(b[i + 1])}`), `acima de ${brl(b[b.length - 1])}`];
    return lab.map((l, i) => `<div><i style="background:${pal()[i]}"></i>${l}</div>`).join('')
      + `<div><i style="background:transparent;border:1px dashed #888"></i>sem valor divulgado</div><small class="muted">Faixas com o mesmo nº de setores (9 faixas) entre os ${R.data.features.length.toLocaleString('pt-BR')} setores. Vermelho = renda menor, verde-escuro = renda maior. R$ por mês; por setor, não por rua.</small>`;
  }
  function fillSection() { const l = $('#rdLeg'); if (l) l.innerHTML = legendHtml(); }

  function block(ll) {
    const p = at(ll.lng, ll.lat); if (!R.data) return '';
    const hr = '<hr style="border:0;border-top:1px solid var(--bd)">';
    if (!p) return `${hr}<small class="muted">Renda: ponto fora dos setores censitários da capital.</small>`;
    const loc = [p.b, p.d].filter(Boolean).join(' · ');
    if (p.m == null) return `${hr}<b>💰 Renda no setor censitário</b><br><span class="muted">Sem valor divulgado pelo IBGE para este setor (${p.n ?? 0} responsáveis). Isso não significa renda zero.</span>`;
    return `${hr}<b>💰 Renda no setor censitário</b>${loc ? ` <small class="muted">(${esc(loc)})</small>` : ''}<br>Média: <b>${brl(p.m)}</b> · mediana: <b>${brl(p.md)}</b> por mês<br><small class="muted">Responsável pelo domicílio, ${p.n ?? '?'} responsáveis no setor. Renda média por <u>setor</u> (≈ conjunto de quarteirões), não por rua nem por morador; a média é sensível a rendas muito altas — prefira a mediana. Valores nominais, Censo 2022.</small>`;
  }
  // anexa o bloco de renda aos popups existentes (rua, ponto); no modo distritos o clique é do distrito inteiro, então não se aplica
  const origShow = window.showPopup;
  window.showPopup = function (ll, html) {
    const p = origShow(ll, html);
    if (F.mode === 'dist' || !R.on) return p;
    const add = () => { const el = p.getElement()?.querySelector('.maplibregl-popup-content'); if (el && !el.querySelector('[data-renda]')) { const d = document.createElement('div'); d.dataset.renda = '1'; d.innerHTML = block(ll); el.appendChild(d); } };
    if (R.data) add(); else load().then(add).catch(() => { });
    return p;
  };

  const origSet = window.setMode;
  window.setMode = function (mm) {
    origSet(mm);
    if (R.on && mm !== 'calor' && R.hide) { R.hide = false; const cb = $('#rdCrime'); if (cb) cb.checked = true; paint(); }
    $('#btnRenda')?.classList.toggle('on', R.on);
  };
  window.addRendaLayers = addRendaLayers;
  const origLayers = window.addDrawLayers; // reaproveita o gancho do style.load (também após troca de tema)
  window.addDrawLayers = function () { origLayers?.(); addRendaLayers(); };
  const origLegend = window.renderLegend;
  window.renderLegend = function () { origLegend(); fillSection(); if (R.on && R.hide) { const lg = $('#legend'); if (lg) lg.style.display = 'none'; const c = $('#cover'); if (c) c.hidden = true; } };
  const origVis = window.applyVisibility;
  window.applyVisibility = function () {
    origVis(); const m = ST.map;
    if (m.getLayer('hot-case')) m.setLayoutProperty('hot-case', 'visibility', R.on && !R.hide && (F.mode === 's50' || F.mode === 'quadra') ? 'visible' : 'none');
    if (R.on && R.hide) { CRIME_LAYERS.forEach(id => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', 'none')); const c = $('#cover'); if (c) c.hidden = true; const lg = $('#legend'); if (lg) lg.style.display = 'none'; }
  };

  window.initRenda = function () {
    const bar = $('.views'); if (!bar || $('#btnRenda')) return;
    const b = document.createElement('button'); b.id = 'btnRenda'; b.type = 'button'; b.title = 'Camada de renda média (IBGE, Censo 2022) por setor censitário'; b.textContent = '💰 Renda'; b.onclick = () => toggle(!R.on); bar.appendChild(b);
    const sec = document.createElement('section'); sec.id = 'rendaSec'; sec.hidden = true;
    sec.innerHTML = `<h4>💰 Renda (IBGE, Censo 2022)</h4>
      <label class="chk"><input type="checkbox" id="rdCrime"> Mostrar criminalidade junto</label>
      <small class="muted">Atenção ao juntar: nas ruas, vermelho = mais ocorrências; no fundo, vermelho = renda menor.</small>
      <label class="lbl">Medida</label><select id="rendaMet"><option value="m">Média mensal do responsável</option><option value="md">Mediana mensal do responsável</option></select>
      <label class="lbl">Filtrar setores por renda (R$ por mês)</label>
      <div class="row"><input id="rdMin" type="number" min="0" step="500" placeholder="de (mín.)" style="width:48%"><input id="rdMax" type="number" min="0" step="500" placeholder="até (máx.)" style="width:48%"></div>
      <label class="chk"><input type="checkbox" id="rdLbl" checked> Mostrar valores em R$ no mapa (zoom 13,2+)</label>
      <label class="lbl">Transparência da camada</label><input type="range" id="rdOp" min="15" max="95" value="65" style="width:100%">
      <div id="rdLeg" class="rdleg"></div>`;
    $('#side').prepend(sec);
    const upd = () => { paint(); window.renderLegend(); };
    sec.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'rdCrime') { R.hide = !t.checked; paint(); window.refresh?.(true); }
      else if (t.id === 'rendaMet') { R.metric = t.value; upd(); }
      else if (t.id === 'rdMin') { R.min = t.value === '' ? 0 : +t.value; paint(); }
      else if (t.id === 'rdMax') { R.max = t.value === '' ? 1e9 : +t.value; paint(); }
      else if (t.id === 'rdLbl') { R.lbl = t.checked; paint(); }
      else if (t.id === 'rdOp') { R.op = +t.value / 100; paint(); }
    });
    ST.map.on('click', (e) => {
      if (!R.on || window.DRAWING || F.mode === 'dist' || !R.data) return;
      const m = ST.map, f = m.queryRenderedFeatures(e.point, { layers: ['pts', 'clusters', 'hot', 'base'].filter(id => m.getLayer(id) && m.getLayoutProperty(id, 'visibility') !== 'none') })[0];
      if (!f) showPopup(e.lngLat, `<b>Local selecionado</b><br><small class="muted">${e.lngLat.lat.toFixed(5)}, ${e.lngLat.lng.toFixed(5)}</small>`);
    });
  };
  window.__renda = { R, at, load };
})();
