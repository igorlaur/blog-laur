/* Colore os distritos no mapa conforme o ranking escolhido na aba Rankings (verde = menor valor / melhora, vermelho = maior valor / piora).
   Usa exatamente os mesmos números do ranking (agg_dist.json + pop_dist.json do IBGE). Sem dado = cinza. */
(function () {
  const PAL = ['#00441b', '#1a9850', '#66bd63', '#a6d96a', '#fee08b', '#fdae61', '#f46d43', '#d73027', '#a50f15'];
  const HIDE = ['heat', 'pts', 'clusters', 'cluster-n', 'dist-fill', 'dist-lbl', 'safe-poly', 'safe-plbl', 'safe-poly-line'];
  const RM = { spec: null, fc: null };
  const num = (v, d) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });

  function classes(spec) {
    const zs = !!spec.zeroSpecial, ok = spec.vals.filter(v => isFinite(v) && (!zs || v > 0)).sort((a, b) => a - b);
    let edges = spec.edges;
    if (!edges) edges = [...new Set([1, 2, 3, 4, 5, 6, 7, 8].map(i => +ok[Math.min(ok.length - 1, Math.floor(ok.length * i / 9))].toPrecision(3)))].filter(e => e > 0);
    return { edges, zs, cls: spec.vals.map(v => { if (!isFinite(v)) return -1; if (zs && v === 0) return -2; let c = 0; while (c < edges.length && v >= edges[c]) c++; return c; }), sorted: ok };
  }
  function addLayers() {
    const m = ST.map; if (!m || m.getLayer('rkmap-fill')) return;
    if (!m.getSource('rkmap')) m.addSource('rkmap', { type: 'geojson', data: RM.fc || EMPTY });
    const under = ['waterway', 'building', 'aeroway-taxiway', 'highway_path', 'highway_minor'].find(id => m.getLayer(id)) || (m.getLayer('heat') ? 'heat' : undefined);
    const col = ['match', ['get', 'c']]; PAL.forEach((p, i) => col.push(i, p)); col.push(-2, '#cbd5e1'); col.push('rgba(148,163,184,.35)');
    m.addLayer({ id: 'rkmap-fill', type: 'fill', source: 'rkmap', layout: { visibility: 'none' }, paint: { 'fill-color': col, 'fill-opacity': 0.62 } }, under);
    m.addLayer({ id: 'rkmap-line', type: 'line', source: 'rkmap', layout: { visibility: 'none' }, paint: { 'line-color': 'rgba(255,255,255,.6)', 'line-width': 1 } }, m.getLayer('heat') ? 'heat' : undefined);
    m.addLayer({ id: 'rkmap-lbl', type: 'symbol', source: 'rkmap', layout: { visibility: 'none', 'text-field': ['get', 'lbl'], 'text-font': FONT, 'text-size': 11 }, paint: { 'text-color': F.theme === 'dark' ? '#fff' : '#0b1b33', 'text-halo-color': F.theme === 'dark' ? 'rgba(5,10,25,.9)' : 'rgba(255,255,255,.95)', 'text-halo-width': 1.4 } });
    m.on('click', 'rkmap-fill', (e) => { const f = e.features?.[0]; if (f) popup(+f.properties.i, e.lngLat); });
    m.on('mouseenter', 'rkmap-fill', () => m.getCanvas().style.cursor = 'pointer'); m.on('mouseleave', 'rkmap-fill', () => m.getCanvas().style.cursor = '');
    draw();
  }
  function draw() {
    const m = ST.map; if (!m?.getLayer('rkmap-fill')) return; const s = RM.spec, vis = s ? 'visible' : 'none';
    if (s) {
      const k = classes(s); RM.k = k;
      RM.fc = { type: 'FeatureCollection', features: CM.S.dist.features.map((f, i) => ({ type: 'Feature', geometry: f.geometry, properties: { i, c: k.cls[i], lbl: f.properties.name + (isFinite(s.vals[i]) ? '\n' + s.fmt(s.vals[i]) : '') } })) };
      m.getSource('rkmap').setData(RM.fc);
    }
    ['rkmap-fill', 'rkmap-line', 'rkmap-lbl'].forEach(id => m.setLayoutProperty(id, 'visibility', vis));
    window.applyVisibility?.(); legend();
  }
  function legend() {
    const el = $('#rkLeg'); if (!el) return; const s = RM.spec; if (!s || !RM.k) { el.innerHTML = ''; return; }
    const e = RM.k.edges, lab = [`menor que ${s.fmt(e[0])}`, ...e.slice(0, -1).map((v, i) => `${s.fmt(v)} a ${s.fmt(e[i + 1])}`), `${s.fmt(e[e.length - 1])} ou mais`];
    el.innerHTML = `<b>No mapa: ${esc(s.title)}</b><br><small class="muted">${esc(s.unit)}${s.edges ? ' (faixas fixas)' : ' (faixas com o mesmo nº de distritos)'}</small>` + lab.map((l, i) => `<div><i style="background:${PAL[i]}"></i>${l}</div>`).join('') + (RM.k.zs ? `<div><i style="background:#cbd5e1"></i>nenhum registro no período (não indica segurança)</div>` : '') + `<div><i style="background:rgba(148,163,184,.5)"></i>${esc(s.noData || 'sem dado suficiente')}</div>${s.note ? `<small class="muted">${esc(s.note)}</small>` : ''}`;
  }
  function popup(i, ll) {
    const s = RM.spec; if (!s) return; const v = s.vals[i], f = CM.S.dist.features[i];
    const pos = isFinite(v) && (!RM.k.zs || v > 0) ? RM.k.sorted.filter(x => x > v).length + 1 : null;
    showPopup(ll, `<b>Distrito ${esc(f.properties.name)}</b><br>${esc(s.title)}: <b>${isFinite(v) ? s.fmt(v) : '—'}</b> <small class="muted">${esc(s.unit)}</small><br>${pos ? `Posição: <b>${pos}º</b> maior de ${RM.k.sorted.length}<br>` : ''}${s.extra ? s.extra(i) : ''}${periodHtml(ST.R)}<small class="muted">Só boletins com coordenada; resolução mensal. Menor valor não significa segurança (há subnotificação).</small>`);
  }
  window.rankMap = function (spec) { RM.spec = spec; addLayers(); draw(); };
  window.rankMapFmt = { auto: (v) => (v >= 100 ? num(Math.round(v), 0) : v >= 10 ? num(v, 1) : num(v, 2)), int: (v) => num(Math.round(v), 0), dec: (v) => num(v, 1), pct: (v) => (v > 0 ? '+' : '') + num(v, 1) + '%' };

  window.initRankMap = function () {
    const ov = window.applyVisibility;
    window.applyVisibility = function () { ov(); const m = ST.map; if (RM.spec && m) HIDE.forEach(id => m.getLayer(id) && m.setLayoutProperty(id, 'visibility', 'none')); };
    const oad = window.addDrawLayers; window.addDrawLayers = function () { oad?.(); addLayers(); };
  };
  window.__rankmap = RM;
})();
