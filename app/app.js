{
// ---------- helpers ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('itihasa:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('itihasa:' + k, JSON.stringify(v)); } catch {} }
};
const snapNum = s => s.startsWith('bc') ? -parseInt(s.slice(2), 10) : parseInt(s, 10);
const fmtYear = n => n < 0 ? `${-n} BCE` : (n < 1000 ? `${n} CE` : `${n}`);
const fmtSpan = ([a, b]) => {
  if (a < 0 && b < 0) return `${-a}–${-b} BCE`;
  if (a < 0) return `${-a} BCE – ${b} CE`;
  return b >= 2100 ? `${a} – today` : `${a}–${b}`;
};
const mins = w => Math.max(1, Math.round(w / 220));

function inl(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>').replace(/\n/g, ' ');
}
function md(src) {
  if (!src) return '';
  return src.trim().split(/\n\s*\n/).map(b => {
    b = b.trim();
    if (b === '---') return '<hr>';
    const head = b.match(/^(#{2,3}) (.+)(?:\n([\s\S]*))?$/);
    if (head) {
      const tag = head[1].length === 2 ? 'h2' : 'h3';
      return `<${tag}>${inl(head[2])}</${tag}>` + (head[3] ? `<p>${inl(head[3])}</p>` : '');
    }
    if (b.startsWith('>')) return `<blockquote>${inl(b.replace(/^> ?/gm, ''))}</blockquote>`;
    if (/^- /.test(b)) return '<ul>' + b.split(/\n(?=- )/).map(li => `<li>${inl(li.slice(2))}</li>`).join('') + '</ul>';
    return `<p>${inl(b)}</p>`;
  }).join('');
}

// ---------- data ----------
let IDX, ERA = {}, COUNTRY = {};
const cache = new Map();
function getJSON(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.json(); }));
  return cache.get(url);
}
const layerCache = new Map();
function layer(url) {
  if (!layerCache.has(url)) layerCache.set(url, getJSON(url).then(t => {
    const o = t.objects[Object.keys(t.objects)[0]];
    return topojson.feature(t, o);
  }));
  return layerCache.get(url);
}
function nm(name, key) {
  const r = IDX.renames || {};
  return (r[key] && r[key][name]) || (r.all && r.all[name]) || name;
}
const PIG = ['#d9a54a', '#8fb38a', '#cf8a68', '#93a9d1', '#c7a0c4', '#d8c37a', '#a9bd8e', '#e3a88a', '#9cc3c1', '#c9b18f', '#b9c47e', '#d79aa0'];
function hue(name) { let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0; return PIG[Math.abs(h) % PIG.length]; }

// ---------- map ----------
const svg = d3.select('#map');
let W = innerWidth, H = innerHeight, T = d3.zoomIdentity;
const proj = d3.geoNaturalEarth1();
const path = d3.geoPath(proj);
const root = svg.append('g');
const gGrat = root.append('path').attr('class', 'grat');
const gLand = root.append('g');
const gPol = root.append('g');
const gStates = root.append('g');
const gArcs = root.append('g');
const gLbl = root.append('g');
const gMarks = root.append('g');
const gPins = root.append('g');

const state = { mode: 'world', snap: 28, era: null, country: null, layerKey: null, features: [], labels: [] };

const zoom = d3.zoom().scaleExtent([1, 80]).clickDistance(10)
  .on('zoom', ev => { T = ev.transform; root.attr('transform', T); deco(); })
  .on('end', () => placeLabels());
svg.call(zoom).on('dblclick.zoom', null);
svg.on('click', ev => { if (ev.target === svg.node()) closeSheet(); });

function fitProj() {
  W = innerWidth; H = innerHeight;
  proj.fitExtent([[6, 70], [W - 6, H - 40]], { type: 'Sphere' });
}
function redraw() {
  gGrat.attr('d', path(d3.geoGraticule10()));
  gLand.selectAll('path').attr('d', path);
  gPol.selectAll('path').attr('d', d => path(d.f));
  gStates.selectAll('path').attr('d', path);
  gArcs.selectAll('path').attr('d', path);
  computeLabels(); drawMarks(); drawPins(); deco(); placeLabels();
}

const OLD_WORLD = [-18, -36, 150, 68];
function worldTransform() {
  if (W / H >= 1.1) return d3.zoomIdentity;
  return boxTransform(OLD_WORLD, 0);
}
function topH() { return 70 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--st')) || 0); }
function timeH() { return $('#time').offsetHeight; }
function boxTransform(b, extraBottom = 0, extraRight = 0) {
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, x = b[0] + (b[2] - b[0]) * t, y = b[1] + (b[3] - b[1]) * t;
    pts.push([x, b[1]], [x, b[3]], [b[0], y], [b[2], y]);
  }
  const xy = pts.map(p => proj(p)).filter(Boolean);
  const x0 = d3.min(xy, d => d[0]), x1 = d3.max(xy, d => d[0]), y0 = d3.min(xy, d => d[1]), y1 = d3.max(xy, d => d[1]);
  const top = topH(), bottom = timeH() + 6 + extraBottom, availH = Math.max(120, H - top - bottom);
  const w = W - extraRight;
  const k = Math.max(1, Math.min(80, Math.min((w - 16) / (x1 - x0), availH / (y1 - y0))));
  return d3.zoomIdentity.translate(w / 2 - k * (x0 + x1) / 2, top + availH / 2 - k * (y0 + y1) / 2).scale(k);
}
function fitBox(b, dur = 900, extraBottom = 0, extraRight = 0) {
  svg.transition().duration(dur).ease(d3.easeCubicInOut).call(zoom.transform, boxTransform(b, extraBottom, extraRight));
}
function readerSide() { return innerWidth >= 900 ? Math.min(640, innerWidth * 0.58) : 0; }

async function drawLand(url) {
  const fc = await layer(url);
  gLand.selectAll('path').data(fc.features).join('path').attr('class', 'land').attr('d', path);
}

async function drawPolities(url, key, opts = {}) {
  const fc = await layer(url);
  state.layerKey = key;
  const hl = new Set(opts.highlight || []);
  const hide = new Set((IDX.hide && IDX.hide[key]) || []);
  state.features = fc.features.map((f, i) => ({ f, i, k: url + '#' + i, name: nm(f.properties.NAME, key), raw: f.properties.NAME, hidden: hide.has(f.properties.NAME) }));
  gPol.selectAll('path').data(state.features, d => d.k).join(
    en => en.append('path').attr('class', 'pol').style('opacity', 0).call(s => s.transition().duration(450).style('opacity', null)),
    up => up, ex => ex.remove())
    .attr('d', d => path(d.f))
    .attr('fill', d => hue(d.name))
    .classed('hl', d => hl.has(d.name))
    .classed('dim', d => hl.size > 0 && !hl.has(d.name))
    .classed('sel', false)
    .on('click', (ev, d) => { ev.stopPropagation(); onPolity(d, ev); });
  computeLabels(); placeLabels();
}

async function drawStates(on) {
  if (!on) { gStates.selectAll('path').remove(); return; }
  const fc = await layer('maps/india-states.json');
  gStates.selectAll('path').data(fc.features).join('path').attr('class', 'state').attr('d', path)
    .style('pointer-events', 'all').style('fill', 'transparent')
    .on('click', (ev, d) => { ev.stopPropagation(); onState(d.properties.name, d); });
}

function computeLabels() {
  state.labels = state.features.filter(d => !d.hidden).map(d => {
    let best = d.f.geometry, area = 0;
    if (d.f.geometry.type === 'MultiPolygon') {
      let max = -1;
      for (const c of d.f.geometry.coordinates) {
        const g = { type: 'Polygon', coordinates: c }, a = d3.geoArea(g);
        if (a > max) { max = a; best = g; }
      }
    }
    const b = path.bounds(best);
    area = (b[1][0] - b[0][0]) * (b[1][1] - b[0][1]);
    const c = proj(d3.geoCentroid(best));
    return c && isFinite(area) ? { name: d.name, x: c[0], y: c[1], area } : null;
  }).filter(Boolean).sort((a, b) => b.area - a.area);
  gLbl.selectAll('text').data(state.labels, d => d.name + d.x).join('text').attr('class', 'lbl').attr('x', d => d.x).attr('y', d => d.y).text(d => d.name);
}

function placeLabels() {
  const k = T.k, boxes = [], minArea = state.mode === 'world' ? 2600 : 1400;
  const hit = box => boxes.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
  gPins.selectAll('g.pin').each(function (d) {
    const [x, y] = T.apply(d.xy);
    boxes.push([x - 8, y - 8, x + 8, y + 8]);
  });
  gPins.selectAll('g.pin').each(function (d) {
    const [x, y] = T.apply(d.xy);
    const box = [x + 10, y - 10, x + 12 + d.name.length * 7.4, y + 6];
    const ok = !hit(box);
    if (ok) boxes.push(box);
    d3.select(this).select('text').style('display', ok ? null : 'none');
  });
  gMarks.selectAll('g.mark').each(function (d) {
    const [x, y] = T.apply(d.xy);
    const main = d.c.kind === 'main', fs = main ? 22 : 16;
    const w = d.c.name.length * fs * 0.5, top = y - (main ? 16 : 11) - fs;
    const box = [x - w / 2, top, x + w / 2, top + fs + 4];
    const ok = main || (k >= 1.6 && !hit(box));
    if (ok) boxes.push(box, [x - 10, y - 10, x + 10, y + 10]);
    d3.select(this).select('text').style('display', ok ? null : 'none');
  });
  gArcs.selectAll('text').style('display', k >= 2.6 ? null : 'none');
  gLbl.selectAll('text').each(function (d) {
    const sa = d.area * k * k;
    const fs = Math.max(12, Math.min(19, 9 + Math.sqrt(sa) / 22));
    const [x, y] = T.apply([d.x, d.y]);
    const w = d.name.length * fs * 0.46, h = fs;
    const box = [x - w / 2, y - h, x + w / 2, y + 3];
    const vis = sa > minArea && x > -50 && x < W + 50 && y > 40 && y < H && !hit(box);
    if (vis) boxes.push(box);
    d.fs = fs;
    d3.select(this).style('display', vis ? null : 'none').attr('font-size', fs / k).attr('stroke-width', 3 / k);
  });
}

function deco() {
  const k = T.k;
  gLbl.selectAll('text').attr('font-size', d => (d.fs || 13) / k).attr('stroke-width', 3 / k);
  gPins.selectAll('g.pin').attr('transform', d => `translate(${d.xy[0]},${d.xy[1]}) scale(${1 / k})`);
  gMarks.selectAll('g.mark').attr('transform', d => `translate(${d.xy[0]},${d.xy[1]}) scale(${1 / k})`);
  gArcs.selectAll('text').attr('font-size', 14 / k).attr('stroke-width', 3 / k);
}

// ---------- world mode ----------
function snapKey() { return IDX.snapshots[state.snap]; }
function activeEras(y) {
  return IDX.eras.filter(e => COUNTRY[e.country]?.kind === 'main' && e.span[0] <= y + 40 && e.span[1] >= y - 40);
}
function eraNear(country, y) {
  const list = COUNTRY[country].eras.map(id => ERA[id]);
  return list.find(e => e.span[0] <= y && e.span[1] >= y) || list.reduce((a, e) => Math.abs((e.span[0] + e.span[1]) / 2 - y) < Math.abs((a.span[0] + a.span[1]) / 2 - y) ? e : a);
}

async function showWorldYear() {
  const key = snapKey(), y = snapNum(key);
  $('#yearLbl').textContent = fmtYear(y);
  const e = eraNear('india', y);
  $('#yearNote').textContent = `Borders c. ${fmtYear(y)} · India: ${e.title}`;
  store.set('snap', state.snap);
  await drawPolities(`maps/world/${key}.json`, key);
  drawArcs(y);
  drawMarks();
}

function drawArcs(y) {
  gArcs.selectAll('*').remove();
  if (state.mode !== 'world') return;
  const india = COUNTRY.india;
  const seen = new Set();
  for (const e of activeEras(y)) for (const l of e.links || []) {
    const to = COUNTRY[l.to] || COUNTRY[ERA[l.to]?.country];
    if (!to || to === india || seen.has(to.id)) continue;
    seen.add(to.id);
    const line = { type: 'LineString', coordinates: [india.at, to.at] };
    gArcs.append('path').datum(line).attr('class', 'arc').attr('d', path);
    const mid = proj(d3.geoInterpolate(india.at, to.at)(0.5));
    if (mid) gArcs.append('text').attr('class', 'arclbl').attr('x', mid[0]).attr('y', mid[1] - 4).text(l.label).attr('paint-order', 'stroke').attr('stroke', '#0b1531');
  }
  deco();
}

function drawMarks() {
  const data = state.mode === 'world' ? IDX.countries.map(c => ({ c, xy: proj(c.at) })).filter(d => d.xy) : [];
  const g = gMarks.selectAll('g.mark').data(data, d => d.c.id).join(en => {
    const g = en.append('g').attr('class', d => 'mark' + (d.c.kind === 'main' ? '' : ' minor')).style('cursor', 'pointer');
    g.append('circle').attr('class', 'hit').attr('r', 22).attr('fill', 'transparent');
    g.filter(d => d.c.kind === 'main').append('circle').attr('class', 'ring').attr('r', 10).attr('stroke-width', 2);
    g.append('circle').attr('class', 'core').attr('r', d => d.c.kind === 'main' ? 8 : 5.5).attr('stroke-width', 1.5);
    g.append('text').attr('y', d => d.c.kind === 'main' ? -16 : -11).attr('font-size', d => d.c.kind === 'main' ? 22 : 16).attr('stroke-width', 4).text(d => d.c.name);
    return g;
  });
  g.on('click', (ev, d) => { ev.stopPropagation(); onMark(d.c); });
  deco(); placeLabels();
}

function onMark(c) {
  if (c.kind === 'main') { go(c.id); return; }
  const eras = c.eras.map(id => ERA[id]);
  openSheet(`<h2>${esc(c.name)}</h2><p class="meta">${esc(c.short || '')}</p><p>${esc(c.blurb || '')}</p>
    <ul class="list">${eras.map(e => `<li><button data-era="${esc(e.id)}"><b>${esc(e.title)}</b><span>${esc(fmtSpan(e.span))} · ${esc(e.tagline)}</span></button></li>`).join('')}</ul>`);
}

function inBox(ll, b) { return ll && ll[0] >= b[0] && ll[0] <= b[2] && ll[1] >= b[1] && ll[1] <= b[3]; }

function onPolity(d, ev) {
  gPol.selectAll('path').classed('sel', x => x === d);
  if (state.mode === 'world') {
    const [mx, my] = d3.pointer(ev, root.node());
    const ll = proj.invert([mx, my]);
    const y = snapNum(snapKey());
    const c = IDX.countries.find(c => c.kind === 'main' && inBox(ll, c.bbox)) || IDX.countries.find(c => inBox(ll, c.bbox));
    let html = `<h2>${esc(d.name)}</h2><p class="meta">Borders c. ${esc(fmtYear(y))} (approximate)</p>`;
    if (c && c.kind === 'main') {
      const e = eraNear(c.id, y);
      html += `<p>This land lies in <b>${esc(c.name)}</b>. Around this time: <i>${esc(e.title)}</i>. ${esc(e.tagline)}</p>
        <div class="btns"><button class="btn main" data-explore="${esc(c.id)}" data-era-pick="${esc(e.id)}">Explore ${esc(c.name)} in this period</button><button class="btn" data-era="${esc(e.id)}">Quick read</button></div>`;
    } else if (c) {
      html += `<p>${esc(c.blurb)}</p><div class="btns">${c.eras.map(id => `<button class="btn" data-era="${esc(id)}">${esc(ERA[id].title)}</button>`).join('')}</div>`;
    } else {
      html += `<p class="soon">Stories for this part of the world are still to be written. The library grows outward from India, starting with the lands most tied to its history.</p>`;
    }
    openSheet(html);
  } else {
    const e = ERA[state.era];
    const note = e?.regions?.[d.name];
    const others = IDX.eras.filter(x => x.country === state.country && x.id !== state.era && (x.polities || []).includes(d.name));
    let html = `<h2>${esc(d.name)}</h2><p class="meta">${esc(e ? e.title + ' · ' + fmtSpan(e.span) : '')}</p>`;
    html += note ? md(note) : `<p class="soon">One of the powers on the map in this period. Its full story is still to be written.</p>`;
    html += `<div class="btns"><button class="btn main" data-era="${esc(state.era)}" data-tab="deep">Read about this era</button></div>`;
    if (others.length) html += `<ul class="list">${others.map(x => `<li><button data-era="${esc(x.id)}"><b>${esc(x.title)}</b><span>${esc(fmtSpan(x.span))}</span></button></li>`).join('')}</ul>`;
    openSheet(html);
  }
}

function onState(name) {
  const e = ERA[state.era];
  const note = e?.regions?.[name];
  openSheet(`<h2>${esc(name)}</h2><p class="meta">State or union territory today</p>${note ? md(note) : '<p class="soon">Notes for this state are still to be written.</p>'}`);
}

// ---------- country mode ----------
function buildRibbon(cid) {
  const c = COUNTRY[cid];
  let html = `<button class="chip start" data-start="${esc(cid)}"><b>Read from the start</b><span>Every era, in order</span></button>`;
  let age = '';
  for (const id of c.eras) {
    const e = ERA[id];
    if (e.age !== age) { age = e.age; html += `<span class="agehead">${esc(age)}</span>`; }
    html += `<button class="chip" data-chip="${esc(id)}"><b>${esc(e.title)}</b><span>${esc(fmtSpan(e.span))}${e.hasStory ? ' · story' : ''}</span></button>`;
  }
  $('#ribbon').innerHTML = html;
}

async function enterCountry(cid, eraId) {
  const c = COUNTRY[cid];
  const first = state.mode !== 'country' || state.country !== cid;
  state.mode = 'country'; state.country = cid;
  $('#worldTime').hidden = true; $('#countryTime').hidden = false;
  $('#backWorld').hidden = false;
  $('#crumb').textContent = c.name;
  gArcs.selectAll('*').remove(); drawMarks();
  if (first) { buildRibbon(cid); await drawLand('maps/land-sa.json'); }
  setSheetBottom();
  await selectEra(eraId || store.get('era:' + cid, c.start || c.eras[0]), first);
}

async function selectEra(id, zoomIn = true) {
  const e = ERA[id];
  if (!e) return;
  state.era = id;
  store.set('era:' + e.country, id);
  document.querySelectorAll('.chip').forEach(ch => ch.classList.toggle('on', ch.dataset.chip === id));
  const chip = document.querySelector(`.chip[data-chip="${CSS.escape(id)}"]`);
  chip?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  await drawPolities(`maps/sa/${e.map}.json`, e.map, { highlight: e.polities });
  await drawStates(!!e.states);
  drawPins(e);
  $('#eraHint').textContent = e.mapNote || `Borders c. ${fmtYear(snapNum(e.map))} · tap a coloured region or a pin`;
  showEraSheet(e);
  if (zoomIn) fitBox(e.focus || COUNTRY[e.country].bbox, 900, sheetH());
}

function showEraSheet(e) {
  openSheet(`<h2>${esc(e.title)}</h2><p class="meta">${esc(fmtSpan(e.span))} · ${esc(e.tagline)}</p>${readButtons(e)}`, true);
}
function sheetH() { const s = $('#sheet'); return s.classList.contains('open') ? s.offsetHeight + 8 : 0; }
function readButtons(e) {
  return `<div class="btns">
    <button class="btn main" data-era="${esc(e.id)}" data-tab="quick">Quick read<small>${mins(e.quickWords)} min</small></button>
    <button class="btn" data-era="${esc(e.id)}" data-tab="deep" ${e.hasDeep ? '' : 'disabled'}>Deep read<small>${e.hasDeep ? mins(e.deepWords) + ' min' : 'coming'}</small></button>
    <button class="btn" data-era="${esc(e.id)}" data-tab="story" ${e.hasStory ? '' : 'disabled'}>Story<small>${e.hasStory ? mins(e.storyWords) + ' min' : 'coming'}</small></button>
  </div>`;
}

function drawPins(e) {
  e = e || (state.mode === 'country' ? ERA[state.era] : null);
  const data = e && state.mode === 'country' ? (e.places || []).map((p, i) => ({ ...p, i, k: e.id + '#' + i, xy: proj(p.at) })).filter(d => d.xy) : [];
  gPins.selectAll('g.pin').data(data, d => d.k).join(en => {
    const g = en.append('g').attr('class', d => 'pin ' + (d.kind || '')).style('cursor', 'pointer');
    g.append('circle').attr('class', 'hit').attr('r', 20);
    g.append('circle').attr('class', 'dot').attr('r', 7).attr('stroke-width', 2);
    g.append('text').attr('x', 11).attr('y', 5).attr('font-size', 14).attr('stroke-width', 3.5).text(d => d.name);
    return g;
  }).on('click', (ev, d) => {
    ev.stopPropagation();
    gPins.selectAll('g.pin').classed('on', x => x === d);
    const kinds = { battle: 'Battle', city: 'City', culture: 'Culture', politics: 'Politics', fort: 'Fort' };
    openSheet(`<h2>${esc(d.name)}</h2><p class="meta"><span class="kind">${esc(kinds[d.kind] || 'Place')}</span>${esc(d.year != null ? fmtYear(d.year) : '')}</p>${md(d.text)}
      <div class="btns"><button class="btn main" data-era="${esc(e.id)}" data-tab="deep">Read the era</button>${e.hasStory ? `<button class="btn" data-era="${esc(e.id)}" data-tab="story">The story</button>` : ''}</div>`);
  });
  deco(); placeLabels();
}

async function enterWorld() {
  const was = state.mode;
  state.mode = 'world'; state.country = null; state.era = null;
  $('#worldTime').hidden = false; $('#countryTime').hidden = true; $('#backWorld').hidden = true;
  $('#crumb').textContent = 'The world through time';
  gPins.selectAll('*').remove();
  await drawStates(false);
  await drawLand('maps/land-world.json');
  await showWorldYear();
  setSheetBottom();
  if (was !== 'world') svg.transition().duration(900).ease(d3.easeCubicInOut).call(zoom.transform, worldTransform());
}

// ---------- sheet ----------
function setSheetBottom() { document.documentElement.style.setProperty('--sheetBottom', (timeH() + 8) + 'px'); }
function openSheet(html, compact = false) { $('#sheetBody').innerHTML = html; const s = $('#sheet'); s.classList.toggle('compact', compact); s.scrollTop = 0; s.classList.add('open'); }
function closeSheet() { $('#sheet').classList.remove('open'); gPol.selectAll('path').classed('sel', false); gPins.selectAll('g.pin').classed('on', false); }
$('#sheetX').onclick = closeSheet;

// ---------- reader ----------
let cur = null, scrollT = 0;
const fsz = [16, 17, 18, 20, 22, 24];
let fsi = store.get('fsi', 2);
function applyFs() { $('#rbody').style.setProperty('--fs', fsz[fsi] + 'px'); store.set('fsi', fsi); }
$('#fsUp').onclick = () => { fsi = Math.min(fsz.length - 1, fsi + 1); applyFs(); };
$('#fsDown').onclick = () => { fsi = Math.max(0, fsi - 1); applyFs(); };
applyFs();

async function openReader(id, tab) {
  const e = ERA[id];
  if (!e) return;
  closeSheet();
  if (COUNTRY[e.country].kind === 'main' && (state.mode !== 'country' || state.country !== e.country || state.era !== id)) {
    enterCountry(e.country, id);
  }
  const full = await getJSON(`content/${id}.json`).catch(() => ({}));
  const pref = store.get('depth', 'quick');
  tab = tab || store.get('tab:' + id, null) || pref;
  if (tab === 'deep' && !e.hasDeep) tab = 'quick';
  if (tab === 'story' && !e.hasStory) tab = e.hasDeep ? 'deep' : 'quick';
  cur = { e, full, tab };
  store.set('tab:' + id, tab);
  $('#rTitle').textContent = e.title;
  $('#tabs').innerHTML = [['quick', 'Quick', e.quickWords, true], ['deep', 'Deep', e.deepWords, e.hasDeep], ['story', 'Story', e.storyWords, e.hasStory]]
    .map(([k, l, w, ok]) => `<button class="tab${k === tab ? ' on' : ''}" data-tab-switch="${k}" ${ok ? '' : 'disabled'}>${l}<small>${ok ? mins(w) + ' min' : 'coming'}</small></button>`).join('');
  renderBody();
  $('#reader').classList.add('open');
  if (readerSide() && COUNTRY[e.country].kind === 'main') setTimeout(() => fitBox(e.focus || COUNTRY[e.country].bbox, 700, 0, readerSide()), 950);
  const pos = store.get(`pos:${id}:${tab}`, 0);
  requestAnimationFrame(() => { $('#reader').scrollTop = pos; });
}

function renderBody() {
  const { e, full, tab } = cur;
  const c = COUNTRY[e.country];
  let h = `<figure class="mini" id="mini"><figcaption>Borders c. ${esc(fmtYear(snapNum(e.map)))} · approximate</figcaption></figure>`;
  h += `<h1>${esc(e.title)}</h1><p class="dates">${esc(c.name)} · ${esc(fmtSpan(e.span))}</p>`;
  if (tab === 'quick') {
    h += `<p class="tagline">${esc(e.tagline)}</p>` + md(e.quick);
  } else if (tab === 'deep') {
    h += `<p class="tagline">${esc(e.tagline)}</p>` + md(full.deep);
    if (full.debate) h += `<div class="note"><b class="h">Where historians disagree</b>${md(full.debate)}</div>`;
  } else {
    const s = full.story || {};
    h += `<div class="note imagined"><b class="h">${esc(s.title || 'The story')}</b>${md(s.narrator || '')}<p><i>An imagined telling. The events and people are real; the thoughts, conversations and some small details are invented to bring the period to life. “What really happened” at the end separates the two.</i></p></div>`;
    const ch = s.chapters || [];
    h += `<ol class="toc">${ch.map((x, i) => `<li><a href="#" data-goto="ch${i}">${esc(x.title)}</a></li>`).join('')}</ol>`;
    h += ch.map((x, i) => `<span class="chapno">Chapter ${i + 1}</span><h2 class="chap" id="ch${i}">${esc(x.title)}</h2>${md(x.body)}`).join('<hr>');
    if (full.really) h += `<div class="note"><b class="h">What really happened</b>${md(full.really)}</div>`;
  }
  const links = (e.links || []).map(l => ({ l, t: ERA[l.to] || (COUNTRY[l.to] && ERA[COUNTRY[l.to].eras[0]]) })).filter(x => x.t);
  if (links.length) {
    h += `<h2>Connections</h2><div class="links">${links.map(({ l, t }) => `<button class="link" data-era="${esc(t.id)}"><b>${esc(l.label)}</b><span>${esc(l.text)} — <i>${esc(t.title)}</i></span></button>`).join('')}</div>`;
  }
  const list = c.eras, i = list.indexOf(e.id);
  const prev = ERA[list[i - 1]], next = ERA[list[i + 1]];
  h += `<div class="pager">${prev ? `<button class="btn" data-era="${esc(prev.id)}" data-tab="${tab}">‹ Previous<small>${esc(prev.title)}</small></button>` : ''}${next ? `<button class="btn nx" data-era="${esc(next.id)}" data-tab="${tab}">Next ›<small>${esc(next.title)}</small></button>` : ''}</div>`;
  $('#rbody').innerHTML = h;
  miniMap(e).then(s => { const m = $('#mini'); if (m && cur?.e === e) m.insertAdjacentHTML('afterbegin', s); }).catch(() => {});
}

async function miniMap(e) {
  const f = e.focus || COUNTRY[e.country].bbox;
  const inSA = f[0] >= 50 && f[2] <= 105 && f[1] >= -5 && f[3] <= 45;
  const [pol, land] = await Promise.all([layer(inSA ? `maps/sa/${e.map}.json` : `maps/world/${e.map}.json`), layer(inSA ? 'maps/land-sa.json' : 'maps/land-world.json')]);
  const w = 640, h = 380;
  const pts = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([f[0] + (f[2] - f[0]) * t, f[1]], [f[0] + (f[2] - f[0]) * t, f[3]], [f[0], f[1] + (f[3] - f[1]) * t], [f[2], f[1] + (f[3] - f[1]) * t]); }
  const p = d3.geoMercator().fitExtent([[10, 10], [w - 10, h - 10]], { type: 'MultiPoint', coordinates: pts });
  const gp = d3.geoPath(p);
  const hl = new Set(e.polities || []);
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Map of ${esc(e.title)}"><rect width="${w}" height="${h}" fill="#163066"/>`;
  s += land.features.map(x => `<path d="${gp(x)}" fill="#eadfc4" stroke="#8a7a55" stroke-width=".6"/>`).join('');
  s += pol.features.map(x => { const n = nm(x.properties.NAME, e.map); const on = hl.has(n); return `<path d="${gp(x)}" fill="${hue(n)}" fill-opacity="${hl.size && !on ? .5 : 1}" stroke="${on ? '#7a5a10' : '#5b4a2a'}" stroke-width="${on ? 1.6 : .6}" stroke-opacity="${on ? 1 : .5}"/>`; }).join('');
  if (e.states) { const st = await layer('maps/india-states.json'); s += st.features.map(x => `<path d="${gp(x)}" fill="none" stroke="#4a3d22" stroke-opacity=".7" stroke-width=".9" stroke-dasharray="4 3"/>`).join(''); }
  for (const x of pol.features) {
    const n = nm(x.properties.NAME, e.map);
    if (!hl.has(n)) continue;
    const c = p(d3.geoCentroid(x));
    if (c && c[0] > 0 && c[0] < w && c[1] > 0 && c[1] < h) s += `<text x="${c[0]}" y="${c[1]}" text-anchor="middle" font-family="Cormorant,Georgia,serif" font-style="italic" font-weight="600" font-size="20" fill="#2b2414" stroke="#f6efdc" stroke-width="3" paint-order="stroke">${esc(n)}</text>`;
  }
  for (const pl of (e.places || []).slice(0, 14)) {
    const c = p(pl.at);
    if (c) s += `<circle cx="${c[0]}" cy="${c[1]}" r="5" fill="#b23f2a" stroke="#fff6e0" stroke-width="1.5"/>`;
  }
  return s + '</svg>';
}

$('#reader').addEventListener('scroll', () => {
  clearTimeout(scrollT);
  scrollT = setTimeout(() => { if (cur) store.set(`pos:${cur.e.id}:${cur.tab}`, $('#reader').scrollTop); }, 250);
}, { passive: true });

function closeReader() {
  $('#reader').classList.remove('open');
  const e = cur?.e;
  cur = null;
  if (e && COUNTRY[e.country].kind === 'main') { if (location.hash.slice(1) !== e.country) go(e.country); }
  else go('');
}
$('#rBack').onclick = closeReader;

// ---------- library ----------
function renderLib() {
  const depth = store.get('depth', 'quick');
  let h = `<button class="libx" id="libX" aria-label="Close library">×</button><h1>Library</h1><p class="sub">Every era, in order. Pick how deep you want to go, then start anywhere, or read from the beginning like a book.</p>`;
  h += `<div class="depth">${[['quick', 'Quick reads'], ['deep', 'Deep reads'], ['story', 'Stories']].map(([k, l]) => `<button class="tab${k === depth ? ' on' : ''}" data-depth="${k}">${l}</button>`).join('')}</div>`;
  for (const c of IDX.countries.filter(c => c.kind === 'main')) {
    h += `<h2>${esc(c.name)}</h2><div class="btns"><button class="btn main" data-era="${esc(c.eras[0])}" data-tab="${depth}">Read ${esc(c.name)} from the beginning<small>${c.eras.length} eras</small></button></div>`;
    let age = '';
    for (const id of c.eras) {
      const e = ERA[id];
      if (e.age !== age) { age = e.age; h += `<h3>${esc(age)}</h3>`; }
      h += `<button class="era" data-era="${esc(id)}"><span class="yr">${esc(fmtSpan(e.span))}</span><b>${esc(e.title)}${e.hasDeep ? '<span class="has">deep</span>' : ''}${e.hasStory ? '<span class="has s">story</span>' : ''}</b><span>${esc(e.tagline)}</span></button>`;
    }
  }
  const linked = IDX.countries.filter(c => c.kind !== 'main');
  if (linked.length) {
    h += `<h2>Connected worlds</h2><p class="sub">Lands whose stories run into India’s. Fuller histories of each will follow.</p>`;
    for (const c of linked) for (const id of c.eras) {
      const e = ERA[id];
      h += `<button class="era" data-era="${esc(id)}"><span class="yr">${esc(c.name)}</span><b>${esc(e.title)}</b><span>${esc(fmtSpan(e.span))} · ${esc(e.tagline)}</span></button>`;
    }
  }
  h += `<p class="libnote">Borders come from the open <i>historical-basemaps</i> project (A. Ourednik, GPL-3.0) and Natural Earth, and are approximate: frontiers in the past were often fluid, contested or never drawn at all. Modern boundaries in Kashmir and parts of the Himalaya are disputed and shown as drawn by Natural Earth. Stories marked “imagined” are historical fiction anchored in real events.</p>`;
  $('#libin').innerHTML = h;
}
function openLib() { renderLib(); $('#lib').classList.add('open'); }
function closeLib() { $('#lib').classList.remove('open'); }

// ---------- events ----------
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-era],[data-chip],[data-start],[data-explore],[data-tab-switch],[data-goto],[data-depth],#libX');
  if (!b) return;
  if (b.id === 'libX') { closeLib(); if (location.hash === '#library') history.back(); return; }
  if (b.dataset.goto) { ev.preventDefault(); document.getElementById(b.dataset.goto)?.scrollIntoView({ behavior: 'smooth' }); return; }
  if (b.dataset.depth) { store.set('depth', b.dataset.depth); renderLib(); return; }
  if (b.dataset.tabSwitch) { if (cur) { openReader(cur.e.id, b.dataset.tabSwitch); } return; }
  if (b.dataset.explore) { closeSheet(); pendingSelect = b.dataset.eraPick; go(b.dataset.explore); return; }
  if (b.dataset.chip) { selectEra(b.dataset.chip); return; }
  if (b.dataset.start) { const c = COUNTRY[b.dataset.start]; pendingTab = store.get('depth', 'quick'); go(c.eras[0]); return; }
  if (b.dataset.era) { closeLib(); pendingTab = b.dataset.tab || null; if (location.hash.slice(1) === b.dataset.era) route(); else go(b.dataset.era); }
});
let pendingTab = null, pendingSelect = null;

$('#openLib').onclick = () => go('library');
$('#backWorld').onclick = () => go('');
$('#home').onclick = () => go('');
$('#yr').addEventListener('input', ev => { state.snap = +ev.target.value; closeSheet(); showWorldYear(); });
addEventListener('keydown', ev => {
  if (ev.key === 'Escape') { if ($('#reader').classList.contains('open')) closeReader(); else if ($('#lib').classList.contains('open')) go(state.country || ''); else closeSheet(); }
  if (state.mode === 'world' && !$('#reader').classList.contains('open') && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && document.activeElement !== $('#yr')) {
    state.snap = Math.max(0, Math.min(IDX.snapshots.length - 1, state.snap + (ev.key === 'ArrowRight' ? 1 : -1)));
    $('#yr').value = state.snap; showWorldYear();
  }
});
let rz;
addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { fitProj(); redraw(); setSheetBottom(); if (state.mode === 'country' && state.era) fitBox(ERA[state.era].focus || COUNTRY[state.country].bbox, 0, sheetH()); else if (state.mode === 'world') svg.call(zoom.transform, worldTransform()); }, 150); });

// ---------- router ----------
function go(h) { if (location.hash.slice(1) === h) route(); else location.hash = h; }
async function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h === 'library') { if ($('#reader').classList.contains('open')) { $('#reader').classList.remove('open'); cur = null; } openLib(); return; }
  closeLib();
  if (ERA[h]) { const t = pendingTab; pendingTab = null; await openReader(h, t); return; }
  if ($('#reader').classList.contains('open')) { $('#reader').classList.remove('open'); cur = null; }
  if (COUNTRY[h] && COUNTRY[h].kind === 'main') {
    const sel = pendingSelect; pendingSelect = null;
    if (state.mode === 'country' && state.country === h) { if (sel && sel !== state.era) selectEra(sel); }
    else await enterCountry(h, sel);
    return;
  }
  if (state.mode !== 'world') await enterWorld();
}
addEventListener('hashchange', route);

// ---------- boot ----------
async function boot() {
  IDX = await getJSON('content/index.json');
  IDX.eras.forEach(e => ERA[e.id] = e);
  IDX.countries.forEach(c => COUNTRY[c.id] = c);
  const n = IDX.snapshots.length;
  $('#yr').max = n - 1;
  state.snap = Math.min(n - 1, store.get('snap', IDX.snapshots.indexOf('1783')));
  $('#yr').value = state.snap;
  const ticks = ['bc3000', '1000', '1500', '1800', '2010'];
  $('#ticks').innerHTML = ticks.map(t => { const i = IDX.snapshots.indexOf(t); return i < 0 ? '' : `<span style="left:${(i / (n - 1)) * 100}%">${esc(t === 'bc1' ? '1 CE' : fmtYear(snapNum(t)))}</span>`; }).join('');
  fitProj();
  gGrat.attr('d', path(d3.geoGraticule10()));
  await drawLand('maps/land-world.json');
  await showWorldYear();
  setSheetBottom();
  svg.call(zoom.transform, worldTransform());
  $('#load').classList.add('done');
  if (location.hash.length > 1) route();
}
boot().catch(err => { $('#load').textContent = 'The map could not load. ' + err.message; });

try {
  if ('serviceWorker' in navigator && /github\.io$|localhost/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
} catch {}
}
