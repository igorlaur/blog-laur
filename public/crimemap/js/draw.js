/* SP Mapa do Crime — desenho de área (polígono/círculo) com comparação por ano + aviso de início da série de dados.
   Tudo roda no navegador, com os mesmos blocos de pontos já carregados (nada é enviado a serviços externos). */
(() => {
  const D = { tool: null, pts: [], ring: null, cursor: null, chart: null, mode: 'same', from: null, token: 0, res: null, hooked: false };
  const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  window.DRAWING = false;
  let YR = null, MO = null;
  const S = () => CM.S;
  const catYear = (i) => +((S().cats[i].first || '2022').slice(0, 4));
  const lastDate = () => CM.dateOf(S().last);
  function buildLookup() {
    if (YR) return; const n = S().last + 1; YR = new Uint8Array(n); MO = new Uint8Array(n);
    for (let d = 0; d < n; d++) { const t = CM.dateOf(d); YR[d] = t.getUTCFullYear() - 2019; MO[d] = t.getUTCMonth(); }
  }

  /* ---------- geometria ---------- */
  const inRing = (x, y, r) => { let ins = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins; } return ins; };
  const distM = (a, b) => { const k = 111320, ky = 110570, la = (a[1] + b[1]) / 2 * Math.PI / 180; return Math.hypot((a[0] - b[0]) * k * Math.cos(la), (a[1] - b[1]) * ky); };
  function circleRing(c, r) { const out = [], dlat = r / 110570, dlon = r / (111320 * Math.cos(c[1] * Math.PI / 180)); for (let i = 0; i < 72; i++) { const a = i / 72 * 2 * Math.PI; out.push([c[0] + dlon * Math.cos(a), c[1] + dlat * Math.sin(a)]); } out.push(out[0]); return out; }
  function areaKm2(r) { const lat0 = r[0][1] * Math.PI / 180, kx = 111.32 * Math.cos(lat0), ky = 110.57; let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] * kx) * (r[i][1] * ky) - (r[i][0] * kx) * (r[j][1] * ky); return Math.abs(a) / 2; }

  /* ---------- camadas do desenho (recriadas a cada troca de estilo) ---------- */
  window.addDrawLayers = () => {
    const m = ST.map; if (m.getSource('draw')) return;
    m.addSource('draw', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    m.addLayer({ id: 'draw-fill', type: 'fill', source: 'draw', filter: ['==', '$type', 'Polygon'], paint: { 'fill-color': '#8b5cf6', 'fill-opacity': 0.16 } });
    m.addLayer({ id: 'draw-line', type: 'line', source: 'draw', filter: ['!=', '$type', 'Point'], paint: { 'line-color': '#c4b5fd', 'line-width': 2.6, 'line-dasharray': [2, 1.4] } });
    m.addLayer({ id: 'draw-pts', type: 'circle', source: 'draw', filter: ['==', '$type', 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': '#7c3aed', 'circle-stroke-width': 2.5 } });
    render(); if (D.ring && typeof P !== 'undefined' && P.tab === 'area') renderArea();
  };
  function render() {
    const m = ST.map, src = m?.getSource('draw'); if (!src) return; const f = [];
    const poly = (ring) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } });
    if (D.tool === 'poly') {
      const p = D.pts.slice(); if (D.cursor && p.length) p.push(D.cursor);
      if (p.length >= 2) f.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: p } });
      if (p.length >= 3) f.push(poly([...p, p[0]]));
      D.pts.forEach(q => f.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: q } }));
    } else if (D.tool === 'circle' && D.pts.length) {
      f.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: D.pts[0] } });
      if (D.cursor) f.push(poly(circleRing(D.pts[0], distM(D.pts[0], D.cursor))));
    } else if (D.ring) f.push(poly(D.ring));
    src.setData({ type: 'FeatureCollection', features: f });
  }

  /* ---------- interação ---------- */
  function hook() {
    if (D.hooked) return; D.hooked = true; const m = ST.map;
    m.on('click', (e) => {
      if (!D.tool) return; const ll = [e.lngLat.lng, e.lngLat.lat];
      if (D.tool === 'poly') {
        if (D.pts.length >= 3) { const a = m.project(D.pts[0]), b = e.point; if (Math.hypot(a.x - b.x, a.y - b.y) < 14) return finish(); }
        D.pts.push(ll); hint(); render();
      } else if (D.tool === 'circle') { if (!D.pts.length) { D.pts.push(ll); hint(); render(); } else finish(distM(D.pts[0], ll)); }
    });
    m.on('mousemove', (e) => { if (!D.tool || !D.pts.length) return; D.cursor = [e.lngLat.lng, e.lngLat.lat]; render(); });
    document.addEventListener('keydown', (e) => {
      if (!D.tool) return; if (e.key === 'Escape') cancel(); else if (e.key === 'Enter' && D.tool === 'poly') finish(); else if (e.key === 'Backspace' && D.pts.length) { D.pts.pop(); render(); hint(); e.preventDefault(); }
    });
  }
  function start(tool) {
    hook(); cancel(true); D.tool = tool; D.pts = []; D.ring = null; D.cursor = null; window.DRAWING = true;
    ST.map.doubleClickZoom.disable(); ST.map.getCanvas().style.cursor = 'crosshair'; $('#popupClose')?.click(); document.querySelector('.maplibregl-popup')?.remove();
    hint(); bar(); render();
  }
  function cancel(silent) { D.tool = null; D.pts = []; D.cursor = null; window.DRAWING = false; if (ST.map) { ST.map.doubleClickZoom.enable(); ST.map.getCanvas().style.cursor = ''; } if (!silent) { render(); hint(); bar(); } }
  function finish(radius) {
    let ring;
    if (D.tool === 'poly') { if (D.pts.length < 3) { toast('Marque ao menos 3 pontos.'); return; } ring = [...D.pts, D.pts[0]]; }
    else { if (!radius || radius < 20) { toast('Raio muito pequeno.'); return; } ring = circleRing(D.pts[0], radius); }
    D.ring = ring; cancel(true); render(); bar(); hint();
    $('#panel').classList.remove('hide'); if (typeof mobileNav === 'function' && innerWidth <= 900) mobileNav('rank');
    openTab('area');
  }
  function clearAll() { cancel(true); D.ring = null; D.res = null; render(); bar(); hint(); if (P.tab === 'area') renderArea(); }
  function hint() {
    const h = $('#drawHint'); if (!h) return;
    h.textContent = D.tool === 'poly' ? (D.pts.length < 3 ? `Clique para marcar os vértices (${D.pts.length}). Mín. 3.` : 'Clique no 1º ponto ou use “Concluir” / Enter. Backspace desfaz.')
      : D.tool === 'circle' ? (D.pts.length ? 'Clique de novo para definir o raio.' : 'Clique no centro do círculo.') : '';
  }
  function bar() {
    const b = $('#drawbar'); if (!b) return; const drawing = !!D.tool;
    b.querySelector('[data-d=done]').hidden = !(drawing && D.tool === 'poly'); b.querySelector('[data-d=cancel]').hidden = !drawing; b.querySelector('[data-d=clear]').hidden = drawing || !D.ring;
    b.querySelector('[data-d=poly]').classList.toggle('on', D.tool === 'poly'); b.querySelector('[data-d=circle]').classList.toggle('on', D.tool === 'circle');
  }

  /* ---------- cálculo por ano ---------- */
  async function compute() {
    const tk = ++D.token; buildLookup(); const s = S(), ring = D.ring; if (!ring) return null;
    const lastY = lastDate().getUTCFullYear(), lastM = lastDate().getUTCMonth(), lastD = lastDate().getUTCDate(), ny = lastY - 2018;
    const cut = Array.from({ length: ny }, (_, y) => (2019 + y === lastY) ? s.last : CM.dayOf(2019 + y, lastM, lastD));
    const sel = [...F.cats];
    if (D.from == null) { let y = 2019; while (y < lastY && sel.filter(i => catYear(i) <= y).length < 0.9 * sel.length) y++; D.from = y; }
    const yFrom = D.from, ok0 = sel.filter(i => catYear(i) <= yFrom), excluded = sel.filter(i => catYear(i) > yFrom);
    const nonObj = ok0.filter(i => !s.cats[i].obj), use = nonObj.length ? nonObj : ok0, droppedObj = ok0.filter(i => s.cats[i].obj && nonObj.length);
    const pass = CM.makeFilter({ cats: use, dow: F.dow, hours: F.hours });
    let w = 1e9, e = -1e9, so = 1e9, n = -1e9; ring.forEach(([x, y]) => { w = Math.min(w, x); e = Math.max(e, x); so = Math.min(so, y); n = Math.max(n, y); });
    const keys = CM.chunkKeysFor(w, so, e, n);
    const tot = new Float64Array(ny), same = new Float64Array(ny), month = Array.from({ length: ny }, () => new Float64Array(12)), byCat = new Map();
    const y0 = yFrom - 2019;
    for (const k of keys) {
      const c = await CM.loadChunk(k); if (tk !== D.token) return null;
      for (let i = 0; i < c.n; i++) {
        const d = c.day[i]; if (d >= YR.length) continue; const y = YR[d]; if (y < y0) continue;
        if (!pass(d, c.cat[i], c.hour[i])) continue;
        const lon = CM.chunkLon(c, i), lat = CM.chunkLat(c, i); if (lon < w || lon > e || lat < so || lat > n || !inRing(lon, lat, ring)) continue;
        tot[y]++; month[y][MO[d]]++; if (d <= cut[y]) same[y]++;
        let a = byCat.get(c.cat[i]); if (!a) byCat.set(c.cat[i], a = { tot: new Float64Array(ny), same: new Float64Array(ny) }); a.tot[y]++; if (d <= cut[y]) a.same[y]++;
      }
    }
    return { tk, ring, area: areaKm2(ring), ny, y0, lastY, lastM, lastD, tot, same, month, byCat, use, excluded, droppedObj, yFrom };
  }

  /* ---------- painel "Área" ---------- */
  async function renderArea() {
    const root = $('#tab-area'); if (!root) return;
    if (!D.ring) {
      root.innerHTML = `<h3>Comparar uma área desenhada</h3><p class="note">Desenhe um polígono ou círculo no mapa para ver, ano a ano, quantos boletins foram registrados dentro dele (com os tipos, dias e horários marcados nos filtros).</p>
        <div class="btns"><button class="btn pri" data-start="poly">✏️ Desenhar polígono</button><button class="btn" data-start="circle">◯ Desenhar círculo</button></div>
        <p class="note">${coverageText()}</p>`; return;
    }
    root.innerHTML = '<p class="muted">Calculando…</p>';
    const r = await compute(); if (!r || r.tk !== D.token) return; D.res = r;
    const s = S(), years = []; for (let y = r.y0; y < r.ny; y++) years.push(y);
    const yearOpts = []; for (let y = 2019; y <= r.lastY; y++) { const k = F.cats.size ? [...F.cats].filter(i => catYear(i) <= y).length : 0; yearOpts.push(`<option value="${y}" ${y === r.yFrom ? 'selected' : ''}>${y} · ${k} de ${F.cats.size} tipos</option>`); }
    const label = (y) => `${2019 + y}${y === r.ny - 1 && D.mode !== 'same' ? '*' : ''}`;
    const rowsTot = years.map(y => D.mode === 'full' ? r.tot[y] : r.same[y]);
    const interval = `01/01 a ${String(r.lastD).padStart(2, '0')}/${String(r.lastM + 1).padStart(2, '0')}`;
    root.innerHTML = `<h3>Área desenhada</h3>
      <p class="note">Área ≈ <b>${r.area < 1 ? (r.area * 100).toFixed(1).replace('.', ',') + ' ha' : r.area.toFixed(2).replace('.', ',') + ' km²'}</b> · ${CM.fmt(rowsTot.reduce((a, b) => a + b, 0))} boletins no gráfico</p>
      <div class="btns"><button class="btn" data-start="poly">✏️ Redesenhar</button><button class="btn" data-fit>Ver na tela</button><button class="btn" data-clear>🗑 Limpar</button></div>
      <label class="lbl">Início da série</label><select id="arFrom">${yearOpts.join('')}</select>
      <label class="lbl">Visão</label><select id="arMode"><option value="same" ${D.mode === 'same' ? 'selected' : ''}>Mesmo intervalo (${interval}) · justo</option><option value="full" ${D.mode === 'full' ? 'selected' : ''}>Ano completo (último parcial*)</option><option value="month" ${D.mode === 'month' ? 'selected' : ''}>Mês a mês (linha por ano)</option></select>
      <div class="card" id="arSum"></div><div class="chartbox"><canvas id="arChart"></canvas></div><div id="arTable"></div><div id="arNotes"></div>`;
    // gráfico
    const pal = ['#38bdf8', '#22d3ee', '#34d399', '#facc15', '#fb923c', '#f87171', '#c084fc', '#a855f7'];
    const lastIdx = r.ny - 1; let cfg;
    if (D.mode === 'month') {
      cfg = { type: 'line', data: { labels: MES, datasets: years.map((y, k) => ({ label: String(2019 + y), data: r.month[y].map((v, m) => (y === lastIdx && m > r.lastM) ? null : v), borderColor: pal[k % pal.length], backgroundColor: pal[k % pal.length], tension: .25, borderWidth: y === lastIdx ? 3.2 : 1.8, pointRadius: 2 })) } };
    } else {
      cfg = { type: 'bar', data: { labels: years.map(label), datasets: [{ label: D.mode === 'full' ? 'Ano completo' : 'Mesmo intervalo (' + interval + ')', data: rowsTot, backgroundColor: years.map(y => y === lastIdx ? '#a855f7' : '#6366f1'), borderRadius: 6 }] } };
    }
    const dark = F.theme === 'dark', tx = dark ? '#c9cde6' : '#3a4060', gr = dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.08)';
    cfg.options = { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: tx }, display: D.mode === 'month' }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${CM.fmt(c.parsed.y)} boletins` } } }, scales: { x: { ticks: { color: tx }, grid: { color: gr } }, y: { beginAtZero: true, ticks: { color: tx }, grid: { color: gr } } } };
    if (D.chart) { try { D.chart.destroy(); } catch (e) { } D.chart = null; }
    if (typeof Chart === 'undefined') $('.chartbox').innerHTML = '<p class="note">Gráfico indisponível: a biblioteca Chart.js não carregou (sem rede?). A tabela abaixo traz os mesmos números.</p>';
    else D.chart = new Chart($('#arChart'), cfg);
    // tabela de totais com variação
    const arr = (y) => D.mode === 'full' ? r.tot[y] : r.same[y];
    const trs = years.map((y, k) => { const v = arr(y), pv = k ? arr(years[k - 1]) : null; return `<tr><td>${label(y)}</td><td>${CM.fmt(v)}</td><td>${pv == null ? '—' : pctHtml(v, pv)}</td></tr>`; }).join('');
    { const a = years.length > 1 ? arr(years[0]) : null, b = years.length > 1 ? arr(years[years.length - 1]) : null, d = a ? (b - a) / a * 100 : null, nfp = (v) => (+Math.abs(v).toFixed(1)).toLocaleString('pt-BR');
      $('#arSum').innerHTML = d == null ? '<span class="note">Sem base para calcular a variação total.</span>' : `<div style="font-size:26px;font-weight:800">${d > 0 ? '▲ +' : d < 0 ? '▼ −' : '■ '}${nfp(d)}%</div><div style="font-size:13px">${d < 0 ? 'Redução' : d > 0 ? 'Aumento' : 'Sem variação'} de <b>${label(years[0])}</b> (${CM.fmt(a)}) para <b>${label(years[years.length - 1])}</b> (${CM.fmt(b)}) boletins na área desenhada.</div>${D.mode === 'full' ? '<div class="note">O último ano está incompleto*: prefira “Mesmo intervalo”.</div>' : ''}`; }
    $('#arTable').innerHTML = `<table><tr><th>Ano</th><th>Boletins</th><th>vs. ano anterior</th></tr>${trs}</table>`;
    // por tipo (mesma base da visão escolhida)
    const catRows = [...r.byCat.entries()].map(([c, a]) => [c, D.mode === 'full' ? a.tot : a.same]).sort((a, b) => b[1].reduce((x, y) => x + y, 0) - a[1].reduce((x, y) => x + y, 0)).slice(0, 10);
    const head = `<tr><th>Tipo</th>${years.map(y => `<th>${2019 + y}</th>`).join('')}</tr>`;
    const body = catRows.map(([c, a]) => `<tr><td><span style="color:${s.cats[c].color}">●</span> ${esc(s.cats[c].label)}</td>${years.map(y => `<td>${CM.fmt(a[y])}</td>`).join('')}</tr>`).join('');
    $('#arTable').innerHTML += `<h4 style="margin:12px 0 4px">Principais tipos</h4><table>${head}${body}</table>`;
    // avisos
    const names = (l) => l.map(i => esc(s.cats[i].label)).join(', ');
    let notes = `<p class="note">${coverageText()}</p>`;
    if (r.excluded.length) notes += `<p class="note"><b>⚠ ${r.excluded.length} tipo(s) ficaram de fora</b> porque só têm dados a partir de ${Math.min(...r.excluded.map(catYear))}: ${names(r.excluded)}. Escolha um início mais recente para incluí-los.</p>`;
    if (r.yFrom < 2022) notes += `<p class="note">⚠ Antes de 2022 só há dados abertos de <b>celular, veículo, homicídio doloso e latrocínio</b> (os dois últimos via SPSafe). Roubos e furtos de outros tipos do SPSafe cobrem só 3%–76% do oficial e <b>não</b> foram usados. ${r.use.length ? 'Contados aqui: ' + names(r.use) + '.' : 'Nenhum dos tipos marcados tem dados nesse período — marque celular, veículo, homicídio doloso ou latrocínio nos filtros.'}</p>`;
    if (r.droppedObj.length) notes += `<p class="note">Os recortes de celular (${names(r.droppedObj)}) não entram na soma porque já estão contidos nos roubos/furtos gerais.</p>`;
    notes += `<p class="note">${D.mode === 'full' ? '* ano em andamento: não compare com anos completos.' : ''} Só boletins com coordenada válida entram na contagem (cerca de 80% do total). A SSP trocou o sistema de registro em 2022–2023: variações bruscas nesse período podem refletir o sistema, não a criminalidade. Zero não significa segurança.</p>`;
    $('#arNotes').innerHTML = notes;
    P.table = { title: 'Área desenhada — comparação por ano', header: ['Tipo', ...years.map(y => String(2019 + y))], rows: [['TOTAL', ...years.map(arr)], ...catRows.map(([c, a]) => [s.cats[c].label, ...years.map(y => a[y])])] };
  }
  function coverageText() {
    const g = {}; S().cats.forEach(c => { if (c.avail === 'none') return; const y = (c.first || '').slice(0, 4); if (y) g[y] = (g[y] || 0) + 1; });
    return 'Início dos dados: ' + Object.entries(g).sort().map(([y, n]) => `${n} ${n === 1 ? 'tipo' : 'tipos'} desde ${y}`).join(' · ') + '. A SSP não publica 2019–2021 em formato aberto, exceto celular e veículo; homicídio doloso e latrocínio vêm do SPSafe (conferido com o SPDados de 2022).';
  }

  /* ---------- aviso "desde quando há dados" ---------- */
  function updateDataNote() {
    const el = $('#dataNote'); if (!el || !ST.R) return; const s = S();
    const start = Math.min(ST.R.c0, ST.R.p0), sel = [...F.cats];
    const miss = sel.filter(i => { const f = s.cats[i].first; return f && CM.dayOf(+f.slice(0, 4), +f.slice(5, 7) - 1, 1) > start + 31; });
    if (!miss.length) { el.hidden = true; return; }
    const full = miss.length === sel.length;
    el.innerHTML = `⚠ ${full ? 'Nenhum' : miss.length + ' de ' + sel.length}  dos tipos marcados ${full ? 'tem' : 'têm'} dados antes de <b>jan/2022</b>: o período (${CM.br(start)}…) aparece como zero, <b>não</b> como ausência de crimes. <button class="btn" data-only-old>Ver só os tipos com dados desde 2019</button> <button class="btn" data-hide-note>✕</button>`;
    el.hidden = false;
  }

  /* ---------- montagem da interface ---------- */
  function init() {
    if ($('#drawbar')) return;
    document.body.insertAdjacentHTML('beforeend', `<div id="drawbar" class="glass drawbar"><button data-d="poly">✏️ Desenhar área</button><button data-d="circle">◯ Círculo</button><button data-d="done" hidden>✔ Concluir</button><button data-d="cancel" hidden>✕ Cancelar</button><button data-d="clear" hidden>🗑 Limpar área</button><span id="drawHint" class="muted"></span></div><div id="dataNote" class="glass datanote" hidden></div>`);
    const tabs = $('#tabs'); if (tabs && !tabs.querySelector('[data-t=area]')) tabs.querySelector('[data-t=cmpT]').insertAdjacentHTML('afterend', '<button data-t="area">Área</button>');
    const pnl = $('#tab-cmpT'); if (pnl && !$('#tab-area')) pnl.insertAdjacentHTML('afterend', '<div id="tab-area" class="tab"></div>');
    const per = $('#cmp')?.closest('section'); if (per && !$('#dataSince')) per.insertAdjacentHTML('beforeend', `<p class="note" id="dataSince">${coverageText()}</p>`);
    $('#drawbar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.d; if (a === 'poly' || a === 'circle') start(a); else if (a === 'done') finish(); else if (a === 'cancel') cancel(); else if (a === 'clear') clearAll(); });
    document.addEventListener('click', (e) => {
      const t = e.target; let b;
      if ((b = t.closest('[data-start]'))) start(b.dataset.start);
      else if (t.closest('[data-fit]') && D.ring) { let w = 1e9, ea = -1e9, so = 1e9, n = -1e9; D.ring.forEach(([x, y]) => { w = Math.min(w, x); ea = Math.max(ea, x); so = Math.min(so, y); n = Math.max(n, y); }); ST.map.fitBounds([[w, so], [ea, n]], { padding: 80, maxZoom: 17 }); }
      else if (t.closest('[data-clear]')) clearAll();
      else if (t.closest('[data-hide-note]')) { ST.noteOff = true; $('#dataNote').hidden = true; }
      else if (t.closest('[data-only-old]')) { const s = S(); F.cats = new Set(s.cats.filter(c => c.avail !== 'none' && (c.first || '').startsWith('2019')).map(c => c.idx)); buildCatUI(); onCatsChanged(); }
    });
    document.addEventListener('change', (e) => { if (e.target.id === 'arFrom') { D.from = +e.target.value; renderArea(); } else if (e.target.id === 'arMode') { D.mode = e.target.value; renderArea(); } });
    const prevTab = window.onTab; window.onTab = (t) => { prevTab?.(t); if (t === 'area') renderArea(); };
    const prevView = window.onViewChanged; let tm; window.onViewChanged = (my) => { prevView?.(my); if (!ST.noteOff) updateDataNote(); else $('#dataNote').hidden = true; const key = JSON.stringify([[...F.cats], F.dow, F.hours]); if (P.tab === 'area' && key !== D.key) { D.key = key; clearTimeout(tm); tm = setTimeout(renderArea, 250); } D.key = key; };
    bar();
  }
  window.initDraw = init;
  window.__draw = D;
  window.renderArea = renderArea;
})();
