/* Alertas em emoji (OPCIONAL, desligado por padrão).
   Marca no mapa as células (~100–200 m, conforme o zoom) onde o nº de boletins de um tipo grave, no período atual, atinge o mínimo escolhido.
   Só dados reais (mesmos pontos do mapa), posição = centro de massa das coordenadas do BO (aproximada, não é o endereço da vítima).
   Crimes sexuais nunca entram (só agregados, sem coordenada). Emoji e mínimo de cada tipo são editáveis e ficam salvos neste navegador. */
(function () {
  // ordem = gravidade (o emoji mostrado em cada célula é o do primeiro tipo, nesta ordem, que atingir o mínimo)
  const DEF = [
    ['latrocinio', '🚨', 2, 1], ['homicidio_doloso', '💀', 2, 1], ['tentativa_homicidio', '🔪', 2, 1], ['extorsao_sequestro', '⛓️', 1, 0], ['roubo_pedestre', '👜', 10, 1],
    ['roubo_veiculo', '🚗', 10, 0], ['roubo_celular', '📱', 15, 0], ['roubo_comercio', '🏪', 5, 0], ['roubo_carga', '🚚', 3, 0], ['roubo_transporte', '🚌', 3, 0],
    ['porte_arma', '🔫', 3, 0], ['lesao_dolosa', '🩹', 10, 0], ['trafico', '💊', 10, 0]
  ];
  const KEY = 'crimemap.emoji.v1', MAXM = 120, MINZ = 13;
  const E = { on: false, rows: DEF.map(([id, emo, min, on]) => ({ id, emo, min, on: !!on })), t: null, fc: null, key: '' };
  try { const sv = JSON.parse(localStorage.getItem(KEY) || 'null'); if (sv && Array.isArray(sv.rows)) E.rows = E.rows.map(r => Object.assign(r, sv.rows.find(x => x.id === r.id) || {})); } catch (e) { }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ rows: E.rows })); } catch (e) { } };
  const catIdx = (id) => CM.S.cats.findIndex(c => c.id === id);
  const label = (id) => { const c = CM.S.cats.find(c => c.id === id); return c ? c.label : id; };

  /* Grade FIXA (a mesma em qualquer zoom) + camada do próprio mapa: os emojis ficam presos ao local e não "andam" ao dar zoom/pan.
     A posição é o centro da célula (~165 m); o zoom só decide quais ícones cabem na tela (colisão), nunca muda a posição. */
  const CS = 0.0015, KEYS = (cx, cy) => cx * 100000 + cy;
  let cells = null, loading = null, dirty = true, handlers = false; // cells: Map chave -> {cx, cy, r: [mes, cat, n, ...]}
  function note(msg) { const n = $('#emNote'); if (n) n.innerHTML = msg || ''; }

  function mkIcon(id) { // id = "emk:<emoji>:<n>"
    const [, emo, n] = id.split(':'); const sz = 72, cv = document.createElement('canvas'); cv.width = cv.height = sz; const g = cv.getContext('2d');
    g.beginPath(); g.arc(sz / 2, sz / 2 + 2, 26, 0, 7); g.fillStyle = 'rgba(255,255,255,.96)'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#dc2626'; g.stroke();
    g.font = '30px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(emo, sz / 2, sz / 2 + 4);
    if (+n > 1) { g.beginPath(); g.arc(sz - 16, 16, 13, 0, 7); g.fillStyle = '#dc2626'; g.fill(); g.fillStyle = '#fff'; g.font = '700 ' + (n.length > 2 ? 12 : 15) + 'px system-ui,sans-serif'; g.fillText(n.length > 3 ? '999+' : n, sz - 16, 17); }
    return g.getImageData(0, 0, sz, sz);
  }
  function addEmojiLayers() {
    const m = ST.map; if (!m || m.getLayer('emoji-pts')) return;
    if (!handlers) { handlers = true; m.on('styleimagemissing', (e) => { if (e.id.startsWith('emk:') && !m.hasImage(e.id)) m.addImage(e.id, mkIcon(e.id), { pixelRatio: 2 }); }); m.on('click', 'emoji-pts', onClickEmoji); m.on('mouseenter', 'emoji-pts', () => m.getCanvas().style.cursor = 'pointer'); m.on('mouseleave', 'emoji-pts', () => m.getCanvas().style.cursor = ''); }
    if (!m.getSource('emoji')) m.addSource('emoji', { type: 'geojson', data: E.fc || EMPTY });
    m.addLayer({ id: 'emoji-pts', type: 'symbol', source: 'emoji', layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': false, 'icon-ignore-placement': false, 'icon-padding': 2, 'symbol-sort-key': ['get', 'k'], visibility: E.on ? 'visible' : 'none', 'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 13, 0.85, 16, 0.95, 18, 1.05] } });
  }
  function selected() { const sel = new Map(); E.rows.forEach((r, order) => { if (r.on) { const i = catIdx(r.id); if (i >= 0) sel.set(i, { r, order }); } }); return sel; }
  // base da cidade toda (células fixas x tipo x mês), carregada uma vez
  async function loadCells() {
    if (cells) return cells; if (!loading) loading = (async () => {
      const buf = await (await fetch(CM.S.base + 'emoji_cells.bin')).arrayBuffer(), hd = new Int32Array(buf, 0, 3), n = hd[0], cx0 = hd[1], cy0 = hd[2];
      const cx = new Uint16Array(buf, 12, n), cy = new Uint16Array(buf, 12 + 2 * n, n), cat = new Uint8Array(buf, 12 + 4 * n, n), mes = new Uint8Array(buf, 12 + 5 * n, n), cnt = new Uint16Array(buf, 12 + 6 * n + (n % 2 ? 0 : 0), n);
      const mp = new Map(); for (let i = 0; i < n; i++) { const x = cx[i] + cx0, y = cy[i] + cy0, k = KEYS(x, y); let g = mp.get(k); if (!g) mp.set(k, g = { cx: x, cy: y, r: [] }); g.r.push(mes[i], cat[i], cnt[i]); }
      cells = mp; return mp;
    })(); return loading;
  }
  function build() {
    const R = ST.R, sel = selected(), feats = [], m0 = CM.monthOfDay(R.c0), m1 = CM.monthOfDay(R.c1);
    cells.forEach((g, key) => {
      const by = new Map(); for (let i = 0; i < g.r.length; i += 3) { const mo = g.r[i], c = g.r[i + 1]; if (mo >= m0 && mo <= m1 && sel.has(c)) by.set(c, (by.get(c) || 0) + g.r[i + 2]); }
      let best = null; by.forEach((n, ci) => { const s = sel.get(ci); if (n >= s.r.min && (!best || s.order < best.order)) best = { order: s.order, ci, n, r: s.r }; });
      if (!best) return;
      feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [(g.cx + 0.5) * CS, (g.cy + 0.5) * CS] }, properties: { key, icon: 'emk:' + best.r.emo + ':' + best.n, k: best.order * 10000 - Math.min(best.n, 9999) } });
    });
    E.fc = { type: 'FeatureCollection', features: feats }; ST.map.getSource('emoji')?.setData(E.fc); return feats.length;
  }
  function onClickEmoji(ev) {
    const f = ev.features?.[0]; if (!f) return; const g = cells?.get(+f.properties.key); if (!g) return; const R = ST.R, by = new Map(), m0 = CM.monthOfDay(R.c0), m1 = CM.monthOfDay(R.c1);
    for (let i = 0; i < g.r.length; i += 3) { const mo = g.r[i], c = g.r[i + 1]; if (mo >= m0 && mo <= m1) by.set(c, (by.get(c) || 0) + g.r[i + 2]); }
    const rows = [...by.entries()].map(([ci, n]) => [CM.S.cats[ci], n]).sort((a, b) => b[1] - a[1]);
    ev.originalEvent?.stopPropagation?.(); const ll = f.geometry.coordinates;
    showPopup(ll, `<b>Alertas nesta célula (~165 m)</b><br>${rows.map(([c, n]) => `<span style="color:${c.color}">●</span> ${esc(c.label)}: <b>${n}</b>`).join('<br>')}
      <hr style="border:0;border-top:1px solid var(--bd)">📅 meses de ${CM.br(R.c0)} a ${CM.br(R.c1)} (resolução mensal)<br><small class="muted">Boletins agrupados numa célula fixa do mapa (a posição do emoji é o centro da célula, aproximada; não é endereço de vítima). Só ocorrências com coordenada. Ausência de emoji não significa segurança.</small>`);
  }
  async function update(force) {
    const m = ST.map; if (!m || !CM.S?.cats) return; addEmojiLayers();
    if (m.getLayer('emoji-pts')) m.setLayoutProperty('emoji-pts', 'visibility', E.on ? 'visible' : 'none');
    if (!E.on) { note(''); return; }
    if (!selected().size) { note('Marque ao menos um tipo.'); return; }
    const key = JSON.stringify([ST.R, E.rows.map(r => [r.id, r.on, r.emo, r.min])]); if (!cells) { note('Carregando alertas da cidade (≈6 MB)…'); await loadCells(); }
    if (force || key !== E.key || dirty) { E.key = key; dirty = false; const n = build(); note(`${CM.fmt(n)} local(is) com alerta na cidade (células fixas de ~165 m, resolução mensal) · meses de ${CM.br(ST.R.c0)} a ${CM.br(ST.R.c1)}. Os emojis ficam fixos em qualquer zoom; com o mapa afastado aparecem os mais graves e, ao aproximar, os demais.`); }
  }
  function schedule(force) { clearTimeout(E.t); E.t = setTimeout(() => update(force), force ? 30 : 250); }

  window.initEmoji = function () {
    const side = $('#side'); if (!side || $('#emSec')) return;
    const sec = document.createElement('section'); sec.id = 'emSec';
    const rowsHtml = () => E.rows.map((r, i) => `<div class="emrow"><label class="chk" title="${esc(label(r.id))}"><input type="checkbox" data-i="${i}" data-k="on" ${r.on ? 'checked' : ''}><span>${esc(label(r.id))}</span></label><input class="emo" data-i="${i}" data-k="emo" value="${esc(r.emo)}" maxlength="8" aria-label="Emoji"><input type="number" class="emmin" data-i="${i}" data-k="min" min="1" value="${r.min}" aria-label="Mínimo de boletins"></div>`).join('');
    sec.innerHTML = `<h4>😀 Alertas em emoji <small>(opcional)</small></h4>
      <label class="chk"><input type="checkbox" id="emOn"> Mostrar emojis nos locais com muitas ocorrências graves</label>
      <div id="emBox" hidden>
        <div class="emhead"><span>Tipo</span><span>Emoji</span><span>Mín.</span></div>
        <div id="emRows">${rowsHtml()}</div>
        <small class="muted">“Mín.” = nº de boletins na mesma célula (≈100–200 m, conforme o zoom) no período atual para o emoji aparecer. Você pode trocar o emoji de cada tipo. Crimes sexuais nunca aparecem.</small>
        <button class="btn" id="emReset" type="button">Restaurar padrão</button>
      </div><p class="note" id="emNote"></p>`;
    side.insertBefore(sec, $('#dataNote') || null);
    sec.addEventListener('input', (e) => {
      const t = e.target;
      if (t.id === 'emOn') { E.on = t.checked; $('#emBox').hidden = !E.on; schedule(true); return; }
      const i = t.dataset.i; if (i == null) return; const r = E.rows[+i], k = t.dataset.k;
      if (k === 'on') r.on = t.checked; else if (k === 'emo') r.emo = t.value.trim() || r.emo; else if (k === 'min') r.min = Math.max(1, +t.value || 1);
      save(); schedule();
    });
    $('#emReset').onclick = () => { E.rows = DEF.map(([id, emo, min, on]) => ({ id, emo, min, on: !!on })); save(); $('#emRows').innerHTML = rowsHtml(); schedule(true); };
    const o = window.onViewChanged; window.onViewChanged = function (my) { if (o) o(my); if (E.on) schedule(false); };
    const oad = window.addDrawLayers; window.addDrawLayers = function () { oad?.(); addEmojiLayers(); if (E.on) { dirty = true; schedule(true); } };
  };
  window.__emoji = { E, update, cells };
})();
