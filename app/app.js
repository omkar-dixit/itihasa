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
// d3 reads polygons on the sphere; a ring wound the wrong way covers the whole globe, so turn it round
function rewind(g) {
  if (!g) return;
  const fix = poly => d3.geoArea({ type: 'Polygon', coordinates: poly }) > 2 * Math.PI ? poly.map(r => r.slice().reverse()) : poly;
  if (g.type === 'Polygon') g.coordinates = fix(g.coordinates);
  else if (g.type === 'MultiPolygon') g.coordinates = g.coordinates.map(fix);
}
function layer(url) {
  if (!layerCache.has(url)) layerCache.set(url, getJSON(url).then(t => {
    const o = t.objects[Object.keys(t.objects)[0]];
    const fc = topojson.feature(t, o);
    if (fc.features) fc.features = fc.features.filter(f => f.geometry && isFinite(d3.geoCentroid(f)[0]));
    for (const f of fc.features || [fc]) rewind(f.geometry);
    return fc;
  }));
  return layerCache.get(url);
}
const regionOf = cid => (COUNTRY[cid] && COUNTRY[cid].region) || 'sa';
// An era can use the world layers when its story reaches far beyond its country's region.
const eraRegion = e => e.region || regionOf(e.country);
const polUrl = e => eraRegion(e) === 'world' ? `maps/world/${e.map}.json` : `maps/${eraRegion(e)}/${e.map}.json`;
// Country maps share one detailed world coastline, so no region ever ends in a straight cut.
const landUrl = reg => reg === 'world' ? 'maps/land-world.json' : 'maps/land-50.json';
function nm(name, key) {
  const r = IDX.renames || {};
  return (r[key] && r[key][name]) || (r.all && r.all[name]) || name;
}
// Consistent colours for the great powers; quiet hashed tones for everyone else.
const POWER = [
  [/Mughal/, '#4f7f3a'], [/Maratha/, '#d9771c'], [/Company|British Raj|Bengal \(Company\)|Madras \(Company\)|Circars/, '#b0302a'],
  [/Sultanate of Delhi/, '#2c6788'], [/Vijayanagara/, '#b0712a'], [/Maurya|Magadha/, '#74498f'], [/Gupta/, '#c0961c'],
  [/Chola/, '#237a70'], [/Kushan/, '#8a5636'], [/Satavahana|Vakataka/, '#8c6a2a'], [/Indus/, '#a3532e'], [/Vedic/, '#9a6a2c'],
  [/^India$/, '#d9771c'], [/^Pakistan$/, '#3e7a4c'], [/Bangladesh|East Pakistan/, '#2a8866'], [/Hyderabad|Nizam/, '#8a3c6c'],
  [/Mysore/, '#55559f'], [/Oudh/, '#3f80a6'], [/Sikh/, '#c99a12'], [/Rajput|Chauhan/, '#bb4b33'], [/Safavid|Persia|^Iran/, '#3a74a3'],
  [/Afghan|Durrani/, '#7a6634'], [/Timurid/, '#2f8796'], [/Palas/, '#9c4f86'], [/Chalukya|Rashtrakuta/, '#6d7f2a'],
  [/Ming|Qing|Manchu|^China/, '#b5645c'], [/Tibet/, '#998764'], [/Nepal|Bhutan/, '#8a7a55'], [/Ottoman/, '#9b3d3d'], [/Russian|USSR/, '#7d6c8c'],
  [/Achaemenid|Parthian|Sasanian/, '#4a77a0'], [/Roman|Rome/, '#9b2335'], [/Byzantine|Eastern Roman/, '#7b3f8c'], [/Egypt/, '#c08a2e'],
  [/Han|Tang|Song|Yuan|Jin Empire|Zhou|Qin|Shang|Wei|Sui/, '#b5645c'], [/Japan|Yamato|Tokugawa|Ashikaga|Kamakura/, '#a8423a'], [/Abbasid|Umayyad|Caliphate|Rashidun/, '#2f7d5b'],
  [/Mongol|Golden Horde|Ilkhan|Chagatai/, '#6d6a3a'], [/Seleucid|Ptolem|Macedon/, '#6a5a9e'], [/Athen|Sparta|Greek|Greece|Hellenic/, '#3b6fa8'], [/England|English|Britain|United Kingdom|Wessex/, '#b0302a'],
  [/Assyria|Babylon|Akkad|Sumer|Ur III|Mitanni|Hittite/, '#8c5a2b'], [/France|Frank/, '#2e5e9e'], [/Venice|Genoa|Papal/, '#8a6a3a'], [/Seljuk|Rum/, '#5f7f3a'], [/Bahmani|Bijapur|Ahmadnagar|Golkonda|Golconda|Bidar/, '#5c8f7a']
];
const QUIET = ['#b59e6c', '#9eab84', '#bf9a84', '#97a5b6', '#b49fb4', '#c6b27c', '#a9b48e', '#c2a08e'];
function hue(name) {
  for (const [re, c] of POWER) if (re.test(name)) return c;
  let h = 7; for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0; return QUIET[Math.abs(h) % QUIET.length];
}
const INK = '#3b2d18';
const RIVER_NAMES = { Nile: 'Nile', Tigris: 'Tigris', Euphrates: 'Euphrates', 'Amu  Darya': 'Oxus', 'Syr  Darya': 'Jaxartes', 'Chang Jiang': 'Yangtze', Yangtze: 'Yangtze', Huang: 'Yellow River', Xi: 'Xi Jiang', Amur: 'Amur', Thames: 'Thames', Seine: 'Seine', Loire: 'Loire', Rhine: 'Rhine', Danube: 'Danube', Donau: 'Danube', Po: 'Po', Tiber: 'Tiber', Tevere: 'Tiber', Volga: 'Volga', Dnipro: 'Dnieper', Ebro: 'Ebro', Elbe: 'Elbe', Rhône: 'Rhône', Kura: 'Kura', Karun: 'Karun', Jordan: 'Jordan', Kizilirmak: 'Halys', Mekong: 'Mekong', Ganges: 'Ganga', Indus: 'Indus', Yamuna: 'Yamuna', Narmada: 'Narmada', Godavari: 'Godavari', Krishna: 'Krishna', Cauvery: 'Kaveri', Brahmaputra: 'Brahmaputra', Sutlej: 'Sutlej', Chambal: 'Chambal', 'Mahana Nadi': 'Mahanadi', Tapi: 'Tapti', Son: 'Son', Jhelum: 'Jhelum', Chenab: 'Chenab', Ravi: 'Ravi', Ghaghara: 'Ghaghara', Tungabhadra: 'Tungabhadra', Helmand: 'Helmand', Gandak: 'Gandak' };

// ---------- map ----------
const svg = d3.select('#map');
let W = innerWidth, H = innerHeight, T = d3.zoomIdentity;
// Two projections: a spinnable globe for the world, a flat atlas map for a country.
const flat = d3.geoNaturalEarth1();
const globe = d3.geoOrthographic().clipAngle(90).precision(0.6);
let proj = flat;
const path = d3.geoPath(proj);
const GRAT = d3.geoGraticule10(), SPHERE = { type: 'Sphere' };
const G = { on: false, rot: store.get('globeRot', [-62, -22, 0]), k: 1, base: 200, spin: null, raf: 0, moving: false };
const defs = svg.append('defs');
const seaGrad = defs.append('radialGradient').attr('id', 'seaGrad').attr('cx', '38%').attr('cy', '34%').attr('r', '72%');
seaGrad.append('stop').attr('offset', '0%').attr('stop-color', '#e3ece4');
seaGrad.append('stop').attr('offset', '62%').attr('stop-color', '#bcd0c6');
seaGrad.append('stop').attr('offset', '100%').attr('stop-color', '#93aea3');
const globeClip = defs.append('clipPath').attr('id', 'globeClip').append('path');
const root = svg.append('g');
const gShadow = root.append('ellipse').attr('class', 'gshadow');
const gSphere = root.append('path').attr('class', 'sphere');
const gGrat = root.append('path').attr('class', 'grat');
const gWl = root.append('g');
const gLand = root.append('g');
const gPol = root.append('g');
const gEdge = root.append('g');
const gRelief = root.append('g');
const gLakes = root.append('g');
const gRiv = root.append('g');
const gStates = root.append('g');
const gArcs = root.append('g');
const gGeo = root.append('g');
const gRivLbl = root.append('g');
const gLbl = root.append('g');
const gMarks = root.append('g');
const gPins = root.append('g');
const gRim = root.append('g').attr('class', 'rim');
gRim.append('path').attr('class', 'rim1'); gRim.append('path').attr('class', 'rim2');

const state = { mode: 'world', snap: 28, era: null, country: null, layerKey: null, features: [], labels: [], hl: new Set(), landFc: null };

let lastZ = d3.zoomIdentity, vel = [0, 0], lastMove = 0, zoomQuiet = false;
// How far the globe can be enlarged: enough to read the regions inside a country.
const G_MAXK = 14, FINE_K = 3.2;
const zoom = d3.zoom().scaleExtent([1, 80]).clickDistance(10)
  .on('start', ev => { if (G.on) { lastZ = ev.transform; if (ev.sourceEvent) { stopSpin(); vel = [0, 0]; } } })
  .on('zoom', ev => {
    if (G.on) { globeZoom(ev); return; }
    T = ev.transform; root.attr('transform', T); deco();
  })
  .on('end', ev => {
    if (!G.on) { placeLabels(); return; }
    if (!ev.sourceEvent) return;
    if (!startInertia()) settleGlobe();
  });
// The globe reads gestures from d3-zoom: a drag turns it, a pinch or wheel grows or shrinks it.
function globeZoom(ev) {
  const t = ev.transform;
  if (zoomQuiet || !ev.sourceEvent) { lastZ = t; return; }
  const ratio = t.k / lastZ.k;
  if (Math.abs(ratio - 1) > 1e-4) {
    // grow or shrink about the point under the fingers, so the place being pinched stays put
    const pts = d3.pointers(ev.sourceEvent, svg.node());
    const c = pts.length ? [d3.mean(pts, p => p[0]), d3.mean(pts, p => p[1])] : null;
    globe.scale(G.base * G.k).rotate(G.rot);
    const ll = c && globe.invert(c);
    G.k = Math.max(0.8, Math.min(G_MAXK, G.k * ratio));
    globe.scale(G.base * G.k);
    if (ll && isFinite(ll[0]) && isFinite(ll[1]) && d3.geoDistance(ll, globeCentre()) < 1.4) {
      for (let i = 0; i < 5; i++) {
        const q = globe(ll); if (!q || Math.hypot(c[0] - q[0], c[1] - q[1]) < 0.5) break;
        const deg = 180 / (Math.PI * globe.scale());
        G.rot = [G.rot[0] + (c[0] - q[0]) * deg, Math.max(-80, Math.min(80, G.rot[1] - (c[1] - q[1]) * deg)), 0];
        globe.rotate(G.rot);
      }
    }
  } else {
    const dx = t.x - lastZ.x, dy = t.y - lastZ.y, deg = 180 / (Math.PI * globe.scale());
    G.rot = [G.rot[0] + dx * deg, Math.max(-80, Math.min(80, G.rot[1] - dy * deg)), 0];
    const now = performance.now(), dt = Math.max(8, now - lastMove); lastMove = now;
    vel = [dx * deg / dt, -dy * deg / dt];
  }
  lastZ = t;
  renderGlobeSoon();
}
function resetGlobeZoom() {
  // keep d3-zoom's own scale in the middle of its range so pinching works both ways
  zoomQuiet = true; svg.call(zoom.transform, d3.zoomIdentity.scale(8)); zoomQuiet = false;
  T = d3.zoomIdentity; root.attr('transform', null);
}
function stopSpin() { if (G.spin) { G.spin.stop(); G.spin = null; } }
function startInertia() {
  let [vx, vy] = vel;
  if (performance.now() - lastMove > 90 || Math.hypot(vx, vy) < 0.01) return false;
  let prev = performance.now();
  G.spin = d3.timer(() => {
    const now = performance.now(), dt = Math.min(40, now - prev); prev = now;
    const f = Math.pow(0.996, dt); vx *= f; vy *= f;
    G.rot = [G.rot[0] + vx * dt, Math.max(-80, Math.min(80, G.rot[1] + vy * dt)), 0];
    renderGlobe(true);
    if (Math.hypot(vx, vy) < 0.004) { stopSpin(); settleGlobe(); }
  });
  return true;
}
function settleGlobe() {
  renderGlobe(false);
  store.set('globeRot', G.rot.map(v => Math.round(v * 10) / 10));
  resetGlobeZoom();
}
function renderGlobeSoon() {
  if (G.raf) return;
  G.raf = requestAnimationFrame(() => { G.raf = 0; renderGlobe(true); });
}
function globeCentre() { return [-G.rot[0], -G.rot[1]]; }
function facing(ll, margin = 0.08) { return !G.on || d3.geoDistance(ll, globeCentre()) < Math.PI / 2 - margin; }
function globeArea() {
  // the world view has no title box, so the globe can use the space up to the top edge
  const st = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--st')) || 0;
  const top = st + 18, bottom = timeH() + tabH() + 16, avail = Math.max(160, H - top - bottom);
  return { cx: W / 2, cy: top + avail / 2, r: Math.max(90, Math.min(W - 30, avail) / 2) };
}
function fitGlobe() {
  const a = globeArea(); G.base = a.r;
  globe.translate([a.cx, a.cy]).scale(a.r * G.k).rotate(G.rot).clipExtent([[-40, -40], [W + 40, H + 40]]);
}
// Close up, the coarse world coastline looks crude, so the globe swaps to the detailed one.
function globeLandUrl() { return G.k >= FINE_K ? 'maps/land-50.json' : 'maps/land-world.json'; }
let landSwap = null;
function checkGlobeLand() {
  const want = globeLandUrl();
  if (want === state.landUrl || landSwap === want) return;
  landSwap = want;
  drawLand(want).then(() => { landSwap = null; if (G.on && globeLandUrl() !== want) checkGlobeLand(); })
    .catch(() => { landSwap = null; });   // offline before the detailed coast was saved: keep the coarse one
}
function renderGlobe(moving) {
  if (!G.on) return;
  globe.scale(G.base * G.k).rotate(G.rot);
  G.moving = moving;
  const [cx, cy] = globe.translate(), r = globe.scale();
  gShadow.attr('cx', cx + r * 0.05).attr('cy', cy + r * 0.08).attr('rx', r * 1.02).attr('ry', r * 1.02);
  const sd = path(SPHERE);
  gSphere.attr('d', sd); globeClip.attr('d', sd);
  gRim.select('.rim1').attr('d', sd);
  gRim.select('.rim2').attr('d', d3.geoPath(d3.geoOrthographic().translate([cx, cy]).scale(r + 6).clipAngle(90))(SPHERE));
  gGrat.attr('d', path(GRAT));
  if (state.landFc) drawLandPaths(state.landFc);
  gPol.selectAll('path').attr('d', d => path(d.f));
  gRiv.selectAll('path').attr('d', path);
  gLakes.selectAll('path').attr('d', path);
  gArcs.selectAll('path').attr('d', path);
  gArcs.selectAll('text').each(function (d) { const m = proj(d.mid); d3.select(this).attr('x', m[0]).attr('y', m[1] - 4).style('visibility', facing(d.mid, 0.2) ? null : 'hidden'); });
  gMarks.selectAll('g.mark').each(d => { d.xy = proj(d.c.at); d.vis = facing(d.c.at); })
    .style('display', d => d.vis ? null : 'none');
  deco();
  gLbl.style('display', moving ? 'none' : null);
  if (!moving) { computeLabels(); placeLabels(); checkGlobeLand(); }
}
function flyGlobe(toRot, toK, dur = 800) {
  stopSpin();
  const r0 = G.rot.slice(), k0 = G.k;
  let lon = toRot[0]; while (lon - r0[0] > 180) lon -= 360; while (lon - r0[0] < -180) lon += 360;
  const ir = d3.interpolate(r0, [lon, toRot[1], 0]), ik = d3.interpolateNumber(k0, toK);
  return new Promise(res => {
    if (!dur) { G.rot = ir(1); G.k = toK; renderGlobe(false); res(); return; }
    const t = d3.timer(el => {
      const p = d3.easeCubicInOut(Math.min(1, el / dur));
      G.rot = ir(p); G.k = ik(p); renderGlobe(p < 1);
      if (p >= 1) { t.stop(); G.rot[0] = ((G.rot[0] + 540) % 360) - 180; res(); }
    });
  });
}
function useGlobe(on) {
  G.on = on; proj = on ? globe : flat; path.projection(proj);
  document.documentElement.classList.toggle('globe', on);
  gSphere.style('display', on ? null : 'none'); gRim.style('display', on ? null : 'none'); gShadow.style('display', on ? null : 'none');
  gWl.attr('clip-path', on ? 'url(#globeClip)' : null);
  if (on) { fitGlobe(); resetGlobeZoom(); }
  else { G.k = 1; gLbl.style('display', null); }
}
svg.call(zoom).on('dblclick.zoom', null);
svg.on('click', ev => { if (ev.target === svg.node()) closeSheet(); });

// The window can report a size of zero, or a stale size, when iOS starts or restores the app in
// the background, which happens most when it loads instantly from its offline copy. So the size is
// read from the map itself when the window gives nothing, and the map is re-fitted when it changes.
function viewSize() {
  const r = $('#map').getBoundingClientRect();
  return [Math.round(innerWidth || r.width || 0), Math.round(innerHeight || r.height || 0)];
}
function sizeReady(maxMs = 3000) {
  const t0 = performance.now();
  return new Promise(res => {
    const tick = () => { const [w, h] = viewSize(); if ((w > 100 && h > 100) || performance.now() - t0 > maxMs) res(); else requestAnimationFrame(tick); };
    tick();
  });
}
function fitProj() {
  [W, H] = viewSize();
  flat.fitExtent([[6, 70], [W - 6, H - 40]], SPHERE);
  fitGlobe();
}
function redraw() {
  if (G.on) { drawGeography(); renderGlobe(false); return; }
  gGrat.attr('d', path(GRAT));
  if (state.landFc) drawLandPaths(state.landFc);
  gPol.selectAll('path').attr('d', d => path(d.f));
  gEdge.selectAll('path').attr('d', d => path(d.f));
  defs.selectAll('clipPath.cp path').attr('d', d => path(d.f));
  gStates.selectAll('path').attr('d', path);
  gArcs.selectAll('path').attr('d', path);
  drawGeography();
  computeLabels(); drawMarks(); drawPins(); deco(); placeLabels();
}

const OLD_WORLD = [-12, 2, 146, 60];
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
  const top = topH() + 38, bottom = timeH() + tabH() + 6 + extraBottom, availH = Math.max(120, H - top - bottom);
  const w = W - extraRight;
  const k = Math.max(1, Math.min(80, Math.min((w - 16) / (x1 - x0), availH / (y1 - y0))));
  return d3.zoomIdentity.translate(w / 2 - k * (x0 + x1) / 2, top + availH / 2 - k * (y0 + y1) / 2).scale(k);
}
function fitBox(b, dur = 900, extraBottom = 0, extraRight = 0) {
  svg.transition().duration(dur).ease(d3.easeCubicInOut).call(zoom.transform, boxTransform(b, extraBottom, extraRight));
}
function readerSide() { return innerWidth >= 900 ? Math.min(640, innerWidth * 0.58) : 0; }

function drawLandPaths(fc) {
  const d = path(fc);
  // On the globe, coasts are drawn as lines so that nothing is stroked along the horizon.
  const coast = G.on && state.coast ? path(state.coast) : null;
  gWl.selectAll('path').data([16, 10, 5.5, 2.5]).join('path').attr('class', 'wl').attr('d', coast || d)
    .attr('stroke-width', w => w * 2).attr('stroke-opacity', (w, i) => [0.16, 0.24, 0.36, 0.55][i]);
  gLand.selectAll('path.land').data([fc]).join('path').attr('class', 'land').attr('d', d);
  gLand.selectAll('path.coast').data(coast ? [coast] : []).join('path').attr('class', 'coast').attr('d', c => c);
}
const meshCache = new Map();
async function drawLand(url) {
  const fc = await layer(url);
  state.landFc = fc; state.landUrl = url;
  if (!meshCache.has(url)) { const t = await getJSON(url); meshCache.set(url, topojson.mesh(t, t.objects[Object.keys(t.objects)[0]])); }
  state.coast = meshCache.get(url);
  drawLandPaths(fc);
}

async function drawPolities(url, key, opts = {}) {
  const fc = await layer(url);
  state.layerKey = key;
  const hl = new Set(opts.highlight || []);
  state.hl = hl;
  const country = state.mode === 'country';
  const hide = new Set((IDX.hide && IDX.hide[key]) || []);
  state.features = fc.features.map((f, i) => ({ f, i, k: key + '-' + (country ? 'c' : 'w') + i, name: nm(f.properties.NAME, key), raw: f.properties.NAME, hidden: hide.has(f.properties.NAME) }));
  const fillOp = d => hl.has(d.name) ? 0.4 : country ? (hl.size ? 0.13 : 0.22) : 0.3;
  gPol.selectAll('path').data(state.features, d => d.k).join(
    en => en.append('path').attr('class', 'pol').attr('fill-opacity', 0),
    up => up, ex => ex.remove())
    .attr('d', d => path(d.f)).attr('fill', d => hue(d.name)).classed('sel', false)
    .on('click', (ev, d) => { ev.stopPropagation(); onPolity(d, ev); })
    .transition().duration(600).attr('fill-opacity', fillOp);
  if (country) {
    defs.selectAll('clipPath.cp').data(state.features, d => d.k).join(en => { const c = en.append('clipPath').attr('class', 'cp').attr('id', d => 'cp-' + d.k); c.append('path'); return c; })
      .select('path').attr('d', d => path(d.f));
    gEdge.selectAll('path').data(state.features, d => d.k).join(en => en.append('path').attr('class', 'edge').attr('stroke-opacity', 0))
      .attr('d', d => path(d.f)).attr('clip-path', d => `url(#cp-${d.k})`).attr('stroke', d => hue(d.name))
      .attr('stroke-width', d => hl.has(d.name) ? 13 : 7)
      .transition().duration(600).attr('stroke-opacity', d => hl.has(d.name) ? 0.8 : hl.size ? 0.3 : 0.5);
  } else { defs.selectAll('clipPath.cp').remove(); gEdge.selectAll('path').remove(); }
  computeLabels(); placeLabels();
}

async function drawStates(on) {
  if (!on) { gStates.selectAll('path').remove(); return; }
  const fc = await layer('maps/india-states.json');
  gStates.selectAll('path').data(fc.features).join('path').attr('class', 'state').attr('d', path)
    .style('pointer-events', 'all').style('fill', 'transparent')
    .on('click', (ev, d) => { ev.stopPropagation(); onState(d.properties.name, d); });
}

// rivers, lakes, drawn mountains and geographic names
let geoData = null;
async function drawGeography() {
  const country = state.mode === 'country';
  const [riv, relief, lakes] = await Promise.all([
    layer(country ? `maps/rivers-${regionOf(state.country)}.json` : 'maps/rivers-world.json'),
    country ? getJSON(`maps/relief-${state.country}.json`).catch(() => null) : null,
    layer('maps/lakes-world.json')
  ]);
  geoData = { riv, relief };
  gRiv.selectAll('path').data(riv.features.filter(f => f.geometry)).join('path').attr('class', 'riv').attr('d', path)
    .attr('stroke-width', f => { const r = f.properties.scalerank ?? 9; return country ? (r <= 3 ? 2 : r <= 6 ? 1.4 : 0.9) : 1; })
    .attr('stroke-opacity', country ? 0.9 : 0.55);
  gLakes.selectAll('path').data(lakes ? lakes.features : []).join('path').attr('class', 'lake').attr('d', path);
  // river names along their course
  const rlBy = new Map();
  if (country) for (const f of riv.features) {
    const label = RIVER_NAMES[f.properties.name];
    if (!label || !f.geometry) continue;
    const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    let best = null, bl = 0;
    for (const ln of lines) { const pts = ln.map(c => proj(c)).filter(Boolean); let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (L > bl) { bl = L; best = pts; } }
    if (!best || best.length < 2) continue;
    if (best[0][0] > best[best.length - 1][0]) best = best.slice().reverse();
    const id = 'rv-' + label.replace(/\W/g, '');
    if (!rlBy.has(id) || rlBy.get(id).len < bl) rlBy.set(id, { id, label, d: 'M' + best.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join('L'), len: bl });
  }
  const rl = [...rlBy.values()];
  defs.selectAll('path.rvp').data(rl, d => d.id).join('path').attr('class', 'rvp').attr('id', d => d.id).attr('d', d => d.d);
  gRivLbl.selectAll('text').data(rl, d => d.id).join(en => { const t = en.append('text').attr('class', 'rlbl'); t.append('textPath').attr('startOffset', '50%').attr('text-anchor', 'middle'); return t; })
    .select('textPath').attr('href', d => '#' + d.id).text(d => d.label);
  // hills drawn like an old atlas
  let hd = '', sd = '';
  if (country && relief) {
    const kRef = boxTransform(COUNTRY[state.country].bbox).k;
    for (const [lon, lat, big] of relief.hills) {
      const p = proj([lon, lat]); if (!p) continue;
      const hw = (big ? 5.4 : 4) / kRef, h = hw * (big ? 1.45 : 1.1), [x, y] = p;
      hd += `M${(x - hw).toFixed(2)},${(y + hw * 0.3).toFixed(2)}Q${x.toFixed(2)},${(y - h).toFixed(2)} ${(x + hw).toFixed(2)},${(y + hw * 0.3).toFixed(2)}`;
      sd += `M${(x + hw * 0.12).toFixed(2)},${(y - h * 0.3).toFixed(2)}L${(x + hw * 0.6).toFixed(2)},${(y + hw * 0.18).toFixed(2)}`;
    }
  }
  gRelief.selectAll('path').data(hd ? [['hills', hd, 1], ['hshade', sd, 0.8]] : []).join('path').attr('class', d => d[0]).attr('d', d => d[1]).attr('stroke-width', d => d[2]);
  const gl = country && relief ? relief.labels.map(l => { const p = proj(l.c); return p ? { ...l, x: p[0], y: p[1] } : null; }).filter(Boolean) : [];
  gGeo.selectAll('text').data(gl, d => d.t).join('text').attr('class', d => 'glbl ' + d.k).attr('x', d => d.x).attr('y', d => d.y).text(d => d.t);
  deco(); placeLabels();
}

function computeLabels() {
  state.labels = state.features.filter(d => !d.hidden).map(d => {
    let best = d.f.geometry;
    if (d.f.geometry.type === 'MultiPolygon') {
      let max = -1;
      for (const c of d.f.geometry.coordinates) {
        const g = { type: 'Polygon', coordinates: c }, a = d3.geoArea(g);
        if (a > max) { max = a; best = g; }
      }
    }
    const b = path.bounds(best);
    const area = (b[1][0] - b[0][0]) * (b[1][1] - b[0][1]);
    const cll = d3.geoCentroid(best);
    if (!facing(cll, 0.25)) return null;
    const c = proj(cll);
    return c && isFinite(area) ? { name: d.name, x: c[0], y: c[1], area, hl: state.hl.has(d.name) } : null;
  }).filter(Boolean).sort((a, b) => (b.hl - a.hl) || (b.area - a.area));
  gLbl.selectAll('text').data(state.labels, d => d.name + d.x).join('text').attr('class', 'lbl').attr('x', d => d.x).attr('y', d => d.y).text(d => d.name)
    .attr('fill', d => d.hl ? d3.color(hue(d.name)).darker(1.5).formatHex() : INK);
}

const GEO_FS = { sea: 17, mtn: 10.5, region: 13, coast: 12 };
function placeLabels() {
  const k = T.k, boxes = [], minArea = state.mode === 'world' ? 2600 : 1600;
  const hit = box => boxes.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
  const inView = (x, y) => x > -40 && x < W + 40 && y > 50 && y < H - 60;
  gGeo.selectAll('text.sea').each(function (d) {
    const [x, y] = T.apply([d.x, d.y]); const fs = GEO_FS.sea, w = d.t.length * fs * 0.75;
    const box = [x - w / 2, y - fs, x + w / 2, y + 4]; if (inView(x, y)) boxes.push(box);
    d3.select(this).style('display', inView(x, y) ? null : 'none');
  });
  const polLabel = hlPass => function (d) {
    if (!!d.hl !== hlPass) return;
    const sa = d.area * k * k;
    const fs = Math.max(10.5, Math.min(d.hl ? 19 : 15, (d.hl ? 10 : 8) + Math.sqrt(sa) / 26));
    const [x, y] = T.apply([d.x, d.y]);
    const w = d.name.length * fs * 0.8, h = fs;
    const box = [x - w / 2, y - h, x + w / 2, y + 3];
    const vis = (d.hl ? sa > 400 : sa > minArea) && inView(x, y) && !hit(box);
    if (vis) boxes.push(box);
    d.fs = fs;
    d3.select(this).style('display', vis ? null : 'none').attr('font-size', fs / k).attr('stroke-width', 3.5 / k);
  };
  // the era's own powers are named first, so pins and other labels make way for them
  gLbl.selectAll('text').each(polLabel(true));
  gPins.selectAll('g.pin').each(function (d) { const [x, y] = T.apply(d.xy); boxes.push([x - 9, y - 9, x + 9, y + 9]); });
  gPins.selectAll('g.pin').each(function (d) {
    const [x, y] = T.apply(d.xy);
    const box = [x + 11, y - 10, x + 13 + d.name.length * 7.2, y + 7];
    const ok = !hit(box); if (ok) boxes.push(box);
    d3.select(this).select('text').style('display', ok ? null : 'none');
  });
  gMarks.selectAll('g.mark').each(function (d) {
    if (d.vis === false) return;
    const [x, y] = T.apply(d.xy), r = d.c.kind === 'main' ? 9 : 6;
    boxes.push([x - r, y - r, x + r, y + r]);
  });
  gMarks.selectAll('g.mark').each(function (d) {
    if (d.vis === false) return;
    const [x, y] = T.apply(d.xy);
    const main = d.c.kind === 'main', fs = main ? 22 : 16;
    const w = d.c.name.length * fs * 0.55, top = y - (main ? 16 : 11) - fs;
    const box = [x - w / 2, top, x + w / 2, top + fs + 4];
    const ok = main ? !hit(box) : ((G.on ? G.k : k) >= 1.6 && !hit(box));
    if (ok) boxes.push(box);
    d3.select(this).select('text').style('display', ok ? null : 'none');
  });
  gArcs.selectAll('text').style('display', k >= 4.5 ? null : 'none');
  gLbl.selectAll('text').each(polLabel(false));
  gGeo.selectAll('text:not(.sea)').each(function (d) {
    const [x, y] = T.apply([d.x, d.y]); const fs = GEO_FS[d.k] || 12;
    const w = d.t.length * fs * (d.k === 'mtn' ? 0.95 : 0.55); const box = [x - w / 2, y - fs, x + w / 2, y + 3];
    const ok = inView(x, y) && !hit(box); if (ok) boxes.push(box);
    d3.select(this).style('display', ok ? null : 'none');
  });
}

function deco() {
  const k = T.k;
  gLbl.selectAll('text').attr('font-size', d => (d.fs || 13) / k).attr('stroke-width', 3.5 / k);
  gGeo.selectAll('text').attr('font-size', d => (GEO_FS[d.k] || 12) / k).attr('stroke-width', 3 / k);
  gRivLbl.selectAll('text').attr('font-size', 12.5 / k).attr('stroke-width', 3 / k).attr('dy', -3 / k);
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
  const n = IDX.countries.filter(c => c.kind === 'main').length;
  $('#yearNote').textContent = `Borders c. ${fmtYear(y)} · tap a land to explore`;
  $('#tpillT').textContent = fmtYear(y);
  setCart('The World', `as it stood c. ${fmtYear(y)}`, 'Spin the globe · slide through time');
  store.set('snap', state.snap);
  await drawPolities(`maps/world/${key}.json`, key);
  drawArcs(y);
  drawMarks();
}

function drawArcs(y) {
  gArcs.selectAll('*').remove();
  if (state.mode !== 'world') return;
  const seen = new Set();
  for (const e of activeEras(y)) for (const l of e.links || []) {
    const from = COUNTRY[e.country];
    const to = COUNTRY[l.to] || COUNTRY[ERA[l.to]?.country];
    const key = [from.id, to?.id].sort().join('|');
    if (!to || to === from || seen.has(key)) continue;
    seen.add(key);
    const line = { type: 'LineString', coordinates: [from.at, to.at] };
    gArcs.append('path').datum(line).attr('class', 'arc').attr('d', path);
    const mll = d3.geoInterpolate(from.at, to.at)(0.5), mid = proj(mll);
    if (mid) gArcs.append('text').datum({ mid: mll }).attr('class', 'arclbl').attr('x', mid[0]).attr('y', mid[1] - 4).text(l.label).attr('paint-order', 'stroke').attr('stroke', '#0b1531').style('visibility', facing(mll, 0.2) ? null : 'hidden');
  }
  deco();
}

function drawMarks() {
  const data = state.mode === 'world' ? IDX.countries.map(c => ({ c, xy: proj(c.at), vis: facing(c.at) })).filter(d => d.xy).sort((a, b) => (a.c.kind === 'main' ? 0 : 1) - (b.c.kind === 'main' ? 0 : 1)) : [];
  const g = gMarks.selectAll('g.mark').data(data, d => d.c.id).join(en => {
    const g = en.append('g').attr('class', d => 'mark' + (d.c.kind === 'main' ? '' : ' minor')).style('cursor', 'pointer');
    g.append('circle').attr('class', 'hit').attr('r', 22).attr('fill', 'transparent');
    g.filter(d => d.c.kind === 'main').append('circle').attr('class', 'ring').attr('r', 10).attr('stroke-width', 2);
    g.append('circle').attr('class', 'core').attr('r', d => d.c.kind === 'main' ? 8 : 5.5).attr('stroke-width', 1.5);
    g.append('text').attr('y', d => d.c.kind === 'main' ? -16 : -11).attr('font-size', d => d.c.kind === 'main' ? 22 : 16).attr('stroke-width', 4).text(d => d.c.name);
    return g;
  });
  g.on('click', (ev, d) => { ev.stopPropagation(); onMark(d.c); });
  g.style('display', d => d.vis === false ? 'none' : null);
  deco(); placeLabels();
}

function onMark(c) {
  if (c.kind === 'main') { pendingSelect = eraNear(c.id, snapNum(snapKey())).id; go(c.id); return; }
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
    const area = b => (b[2] - b[0]) * (b[3] - b[1]);
    const c = IDX.countries.filter(c => c.kind === 'main' && inBox(ll, c.bbox)).sort((a, b) => area(a.bbox) - area(b.bbox))[0] || IDX.countries.find(c => inBox(ll, c.bbox));
    let html = `<h2>${esc(d.name)}</h2><p class="meta">Borders c. ${esc(fmtYear(y))} (approximate)</p>`;
    if (c && c.kind === 'main') {
      const e = eraNear(c.id, y);
      html += `<p>This land lies in <b>${esc(c.name)}</b>. Around this time: <i>${esc(e.title)}</i>. ${esc(e.tagline)}</p>
        <div class="btns"><button class="btn main" data-explore="${esc(c.id)}" data-era-pick="${esc(e.id)}">Explore ${esc(c.name)} in this period</button><button class="btn" data-era="${esc(e.id)}">Quick read</button></div>`;
    } else if (c) {
      html += `<p>${esc(c.blurb)}</p><div class="btns">${c.eras.map(id => `<button class="btn" data-era="${esc(id)}">${esc(ERA[id].title)}</button>`).join('')}</div>`;
    } else {
      html += `<p class="soon">Stories for this part of the world are still to be written. The library is growing outward, starting with the lands with the longest recorded histories.</p>`;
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
  let html = '';
  let age = '';
  for (const id of c.eras) {
    const e = ERA[id];
    if (e.age !== age) { age = e.age; html += `<span class="agehead">${esc(age)}</span>`; }
    html += `<button class="chip" data-chip="${esc(id)}"><b>${esc(e.title)}</b><span>${esc(fmtSpan(e.span))}${e.hasStory ? ' · story' : ''}</span></button>`;
  }
  $('#ribbon').innerHTML = html;
}

let instantFit = false;
async function enterCountry(cid, eraId) {
  const c = COUNTRY[cid];
  const first = state.mode !== 'country' || state.country !== cid;
  const fromGlobe = G.on;
  if (fromGlobe) {
    closeSheet();
    await flyGlobe([-c.at[0], -c.at[1], 0], Math.max(3.4, G.k), 850);
    await svg.transition().duration(160).style('opacity', 0).end().catch(() => {});
    useGlobe(false); gGrat.attr('d', path(GRAT)); instantFit = true;
  }
  state.mode = 'country'; state.country = cid;
  $('#worldTime').hidden = true; $('#countryTime').hidden = false;
  gArcs.selectAll('*').remove(); drawMarks();
  if (first) { buildRibbon(cid); state.landUrl = null; }
  await selectEra(eraId || store.get('era:' + cid, c.start || c.eras[0]), first);
  if (fromGlobe) svg.transition().duration(320).style('opacity', 1);
}

async function selectEra(id, zoomIn = true) {
  const e = ERA[id];
  if (!e) return;
  state.era = id;
  store.set('era:' + e.country, id);
  closeSheet();
  document.querySelectorAll('.chip').forEach(ch => ch.classList.toggle('on', ch.dataset.chip === id));
  const chip = document.querySelector(`.chip[data-chip="${CSS.escape(id)}"]`);
  chip?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  $('#tpillT').textContent = `${e.title} · ${fmtSpan(e.span)}`;
  $('#eraCard').innerHTML = `<div><h2>${esc(e.title)}</h2><p>${esc(fmtSpan(e.span))} · ${esc(e.tagline)}</p></div>${readButtons(e)}`;
  setSheetBottom();
  setCart(e.title, fmtSpan(e.span), (e.mapNote || `Borders c. ${fmtYear(snapNum(e.map))}`).split(' · ')[0], [['World', ''], [COUNTRY[e.country].name, e.country]]);
  if (zoomIn) { if (instantFit) svg.call(zoom.transform, boxTransform(e.focus || COUNTRY[e.country].bbox)); else fitBox(e.focus || COUNTRY[e.country].bbox, 900); }
  instantFit = false;
  const lu = landUrl(eraRegion(e));
  if (state.landUrl !== lu) { state.landUrl = lu; await drawLand(lu); drawGeography(); }
  await drawPolities(polUrl(e), e.map, { highlight: e.polities });
  await drawStates(!!e.states);
  drawPins(e);
  if (pendingPin != null) { const i = pendingPin; pendingPin = null; setTimeout(() => openPin(i), 950); }
}

function readButtons(e) {
  return `<div class="reads">
    <button class="main" data-era="${esc(e.id)}" data-tab="quick">Quick<small>${mins(e.quickWords)} min</small></button>
    <button data-era="${esc(e.id)}" data-tab="deep" ${e.hasDeep ? '' : 'disabled'}>Deep<small>${e.hasDeep ? mins(e.deepWords) + ' min' : 'coming'}</small></button>
    <button data-era="${esc(e.id)}" data-tab="story" ${e.hasStory ? '' : 'disabled'}>Story<small>${e.hasStory ? mins(e.storyWords) + ' min' : 'coming'}</small></button>
  </div>`;
}

const ICON = {
  battle: { d: 'M-6,-6 L6,6 M6,-6 L-6,6 M-7,-2.6 L-2.6,-7 M7,-2.6 L2.6,-7', stroke: '#8a1e14', fill: 'none', w: 2 },
  fort: { d: 'M-5,7 V-1.5 H-6.5 V-7 H-3.8 V-4.6 H-1.3 V-7 H1.3 V-4.6 H3.8 V-7 H6.5 V-1.5 H5 V7 Z', stroke: INK, fill: '#5a4628', w: 1.2 },
  culture: { d: 'M-7,7 H7 M-6,7 V3.6 H6 V7 M-4.6,3.6 C-4.6,-4 4.6,-4 4.6,3.6 M0,-2.4 V-7', stroke: INK, fill: 'none', w: 1.7 },
  politics: { d: 'M-4,8 V-7.5 M-4,-7 H6 L3.4,-3.8 L6,-0.6 H-4', stroke: INK, fill: '#b0302a', w: 1.6 },
  city: { d: 'M0,-5.2 A5.2,5.2 0 1 1 -0.01,-5.2 Z M0,-2 A2,2 0 1 0 0.01,-2 Z', stroke: INK, fill: INK, w: 1.4, rule: 'evenodd' }
};
const KINDS = { battle: 'Battle', city: 'City', culture: 'Culture', politics: 'Politics', fort: 'Fort' };
function pinSheet(e, d) {
  gPins.selectAll('g.pin').classed('on', x => x === d);
  openSheet(`<h2>${esc(d.name)}</h2><p class="meta"><span class="kind">${esc(KINDS[d.kind] || 'Place')}</span>${esc(d.year != null ? fmtYear(d.year) : '')}</p>${md(d.text)}
    <div class="btns"><button class="btn main" data-era="${esc(e.id)}" data-tab="deep">Read the era</button>${e.hasStory ? `<button class="btn" data-era="${esc(e.id)}" data-tab="story">The story</button>` : ''}</div>`);
}
function openPin(i) {
  const e = ERA[state.era]; const d = gPins.selectAll('g.pin').data().find(x => x.i === i);
  if (e && d) pinSheet(e, d);
}
function drawPins(e) {
  e = e || (state.mode === 'country' ? ERA[state.era] : null);
  const data = e && state.mode === 'country' ? (e.places || []).map((p, i) => ({ ...p, i, k: e.id + '#' + i, xy: proj(p.at) })).filter(d => d.xy) : [];
  gPins.selectAll('g.pin').data(data, d => d.k).join(en => {
    const g = en.append('g').attr('class', d => 'pin ' + (d.kind || 'city')).style('cursor', 'pointer');
    g.append('circle').attr('class', 'hit').attr('r', 20);
    g.append('path').attr('class', 'halo').attr('d', d => (ICON[d.kind] || ICON.city).d).attr('stroke-width', 6);
    g.append('path').attr('class', 'ico').attr('d', d => (ICON[d.kind] || ICON.city).d)
      .attr('stroke', d => (ICON[d.kind] || ICON.city).stroke).attr('fill', d => (ICON[d.kind] || ICON.city).fill)
      .attr('stroke-width', d => (ICON[d.kind] || ICON.city).w).attr('fill-rule', d => (ICON[d.kind] || ICON.city).rule || null);
    g.append('text').attr('x', 11).attr('y', 5).attr('font-size', 15).attr('stroke-width', 4).text(d => d.name);
    return g;
  }).on('click', (ev, d) => { ev.stopPropagation(); pinSheet(e, d); });
  deco(); placeLabels();
}

async function enterWorld() {
  const was = state.mode;
  const from = state.era && ERA[state.era];
  const fromC = state.country && COUNTRY[state.country];
  if (from) { const i = IDX.snapshots.indexOf(from.map); if (i >= 0) { state.snap = i; $('#yr').value = i; } }
  state.mode = 'world'; state.country = null; state.era = null;
  $('#worldTime').hidden = false; $('#countryTime').hidden = true;
  gPins.selectAll('*').remove();
  closeSheet();
  await drawStates(false);
  const swap = !G.on;
  if (swap) {
    await svg.transition().duration(150).style('opacity', 0).end().catch(() => {});
    if (fromC) { G.rot = [-fromC.at[0], -fromC.at[1], 0]; G.k = 3.4; }
    useGlobe(true);
  }
  await drawLand(globeLandUrl());
  drawGeography();
  setSheetBottom();
  await showWorldYear();
  if (swap) {
    renderGlobe(false);
    svg.transition().duration(260).style('opacity', 1);
    await flyGlobe([G.rot[0], Math.max(-35, Math.min(-10, G.rot[1])), 0], 1, 950);
    settleGlobe();
  }
}

// ---------- sheet, title panel, tab bar ----------
function tabH() { return $('#tabbar').offsetHeight; }
function setSheetBottom() {
  const b = timeH() + tabH();
  document.documentElement.style.setProperty('--sheetBottom', (b + 10) + 'px');
  document.documentElement.style.setProperty('--compassB', (b + 14) + 'px');
}
function setCart(t, sub, note = '', crumbs = null) {
  $('#cartT').textContent = t; $('#cartS').textContent = sub; $('#cartN').textContent = note || '';
  const c = crumbs || [];
  document.documentElement.classList.toggle('deep', c.length > 0);
  $('#backBtn').hidden = !c.length;
  $('#backBtn').setAttribute('aria-label', 'Back to the world map');
  $('#crumbs').innerHTML = c.length ? c.map(([l, h]) => `<button data-go="${esc(h)}">${esc(l)}</button>`).join('<i>›</i>') + '<i>›</i>' : '<span>Itihasa</span>';
}
function openSheet(html) { $('#sheetBody').innerHTML = html; const s = $('#sheet'); s.scrollTop = 0; s.classList.add('open'); $('#toast').hidden = true; }
function closeSheet() { $('#sheet').classList.remove('open'); gPol.selectAll('path').classed('sel', false); gPins.selectAll('g.pin').classed('on', false); }
$('#sheetX').onclick = closeSheet;
function updateTabs() {
  const on = $('#lib').classList.contains('open') ? 'library' : $('#reader').classList.contains('open') ? 'reading' : 'map';
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.nav === on));
}

// ---------- reader ----------
let cur = null, scrollT = 0;
const fsz = [16, 17, 18, 20, 22, 24];
let fsi = store.get('fsi', 2);
function applyFs() { $('#rbody').style.setProperty('--fs', fsz[fsi] + 'px'); store.set('fsi', fsi); }
$('#fsUp').onclick = () => { fsi = Math.min(fsz.length - 1, fsi + 1); applyFs(); };
$('#fsDown').onclick = () => { fsi = Math.max(0, fsi - 1); applyFs(); };
applyFs();
function applyTheme() {
  const t = store.get('theme', 'auto');
  for (const el of [$('#reader'), $('#lib')]) { if (t === 'auto') el.removeAttribute('data-read'); else el.setAttribute('data-read', t); }
  document.querySelectorAll('#themeRow button').forEach(b => b.classList.toggle('on', b.dataset.themeSet === t));
}
applyTheme();
$('#aaBtn').onclick = ev => { ev.stopPropagation(); $('#aaPop').hidden = !$('#aaPop').hidden; };
document.addEventListener('click', ev => { if (!ev.target.closest('#aaPop,#aaBtn')) $('#aaPop').hidden = true; });

const TABNAME = { quick: 'Quick read', deep: 'Deep read', story: 'Story' };
async function openReader(id, tab, ch) {
  const e = ERA[id];
  if (!e) return;
  closeSheet(); $('#toast').hidden = true;
  if (COUNTRY[e.country].kind === 'main' && (state.mode !== 'country' || state.country !== e.country || state.era !== id)) {
    enterCountry(e.country, id);
  }
  const full = await getJSON(`content/${id}.json`).catch(() => ({}));
  tab = tab || store.get('tab:' + id, null) || 'quick';
  if (tab === 'deep' && !e.hasDeep) tab = 'quick';
  if (tab === 'story' && !e.hasStory) tab = e.hasDeep ? 'deep' : 'quick';
  const chN = (full.story?.chapters || []).length;
  ch = Math.max(0, Math.min(chN - 1, ch ?? store.get('ch:' + id, 0)));
  cur = { e, full, tab, ch };
  store.set('tab:' + id, tab);
  $('#rCrumb').textContent = `${COUNTRY[e.country].name} · ${fmtSpan(e.span)}`;
  $('#rTitle').textContent = e.title;
  $('#tabs').innerHTML = [['quick', 'Quick', e.quickWords, true], ['deep', 'Deep', e.deepWords, e.hasDeep], ['story', 'Story', e.storyWords, e.hasStory]]
    .map(([k, l, w, ok]) => `<button class="tab${k === tab ? ' on' : ''}" data-tab-switch="${k}" ${ok ? '' : 'disabled'}>${l}<small>${ok ? mins(w) + ' min' : 'coming'}</small></button>`).join('');
  renderBody();
  $('#reader').classList.add('open');
  updateTabs();
  if (readerSide() && COUNTRY[e.country].kind === 'main') setTimeout(() => fitBox(e.focus || COUNTRY[e.country].bbox, 700, 0, readerSide()), 950);
  const pos = store.get(`pos:${id}:${tab}${tab === 'story' ? ':' + ch : ''}`, 0);
  requestAnimationFrame(() => { $('#reader').scrollTop = pos; onReaderScroll(); });
  saveLast();
}
function saveLast() { if (cur) store.set('last', { id: cur.e.id, tab: cur.tab, ch: cur.ch, t: Date.now() }); }

function pic(im, hero) {
  return `<figure class="pic${hero ? ' hero' : ''}"><img src="${esc(im.src)}" alt="${esc(im.caption)}" loading="${hero ? 'eager' : 'lazy'}" decoding="async"><figcaption>${esc(im.caption)}<span>${esc(im.credit)}</span></figcaption></figure>`;
}
function leadPara(html) { return html.replace('<p>', '<p class="lead">'); }

function renderBody() {
  const { e, full, tab, ch } = cur;
  const c = COUNTRY[e.country];
  const imgs = e.images || [];
  const hero = tab === 'story' ? (imgs.find(i => i.story) || imgs[0]) : imgs[0];
  const rest = imgs.filter(i => i !== hero);
  const mini = `<figure class="mini" id="mini"><figcaption>Borders c. ${esc(fmtYear(snapNum(e.map)))}</figcaption></figure>`;
  const later = tab === 'story' && ch > 0;
  let h = hero && !later ? pic(hero, true) : '';
  if (!later) h += `<h1>${esc(e.title)}</h1><p class="dates">${esc(c.name)} · ${esc(fmtSpan(e.span))}</p>`;
  if (tab === 'quick') {
    h += `<p class="tagline">${esc(e.tagline)}</p>` + leadPara(md(e.quick));
    h += rest.slice(0, 2).map(im => pic(im)).join('') + mini;
  } else if (tab === 'deep') {
    let body = leadPara(md(full.deep));
    const heads = [];
    let n = 0;
    body = body.replace(/<h2>(.*?)<\/h2>/g, (m, t) => { heads.push(t); return `<h2 id="s${n++}">${t}</h2>`; });
    if (rest.length && heads.length > 1) {
      const parts = body.split(/(?=<h2 id="s)/);
      const every = Math.max(1, Math.floor(parts.length / (rest.length + 1)));
      let r = 0;
      body = parts.map((p, i) => (i > 0 && i % every === 0 && r < rest.length ? pic(rest[r++]) : '') + p).join('') + rest.slice(r).map(im => pic(im)).join('');
    } else body += rest.map(im => pic(im)).join('');
    h += `<p class="tagline">${esc(e.tagline)}</p>`;
    if (heads.length > 2) h += `<nav class="contents"><b>In this read</b><ol>${heads.map((t, i) => `<li><a href="#" data-goto="s${i}">${t}</a></li>`).join('')}</ol></nav>`;
    h += mini + body;
    if (full.debate) h += `<div class="note"><b class="h">Where historians disagree</b>${md(full.debate)}</div>`;
  } else {
    const s = full.story || { chapters: [] };
    const chs = s.chapters;
    if (ch === 0) h += `<div class="note imagined"><b class="h">${esc(s.title || 'The story')}</b>${md(s.narrator || '')}<p><i>An imagined telling. The events and people are real; the thoughts, conversations and some small details are invented to bring the period to life. “What really happened”, after the last chapter, separates the two.</i></p></div>`;
    h += `<nav class="contents"><b>Chapters</b><ol>${chs.map((x, i) => `<li><a href="#" data-ch="${i}"${i === ch ? ' aria-current="true" style="font-weight:700"' : ''}>${esc(x.title)}</a></li>`).join('')}</ol></nav>`;
    const x = chs[ch];
    if (x) h += `<span class="chapno">Chapter ${ch + 1} of ${chs.length}</span><h2 class="chap" id="chTop">${esc(x.title)}</h2>${leadPara(md(x.body))}`;
    if (ch === chs.length - 1 && full.really) h += `<div class="note"><b class="h">What really happened</b>${md(full.really)}</div>`;
    h += `<div class="chapnav">${ch > 0 ? `<button class="btn" data-ch="${ch - 1}">‹ Chapter ${ch}<small>${esc(chs[ch - 1].title)}</small></button>` : ''}${ch < chs.length - 1 ? `<button class="btn main nx" data-ch="${ch + 1}">Chapter ${ch + 2} ›<small>${esc(chs[ch + 1].title)}</small></button>` : ''}</div>`;
  }
  const links = (e.links || []).map(l => ({ l, t: ERA[l.to] || (COUNTRY[l.to] && eraNear(l.to, (e.span[0] + Math.min(e.span[1], 2025)) / 2)) })).filter(x => x.t);
  if (links.length) h += `<h2>Connections</h2><div class="links">${links.map(({ l, t }) => `<button class="link" data-era="${esc(t.id)}"><b>${esc(l.label)}</b><span>${esc(l.text)} · <i>${esc(t.title)}</i></span></button>`).join('')}</div>`;
  if (c.kind === 'main') h += `<div class="btns"><button class="btn onmap" data-onmap="${esc(e.id)}">Show this era on the map</button></div>`;
  const list = c.eras, i = list.indexOf(e.id);
  const prev = ERA[list[i - 1]], next = ERA[list[i + 1]];
  h += `<div class="pager">${prev ? `<button class="btn" data-era="${esc(prev.id)}" data-tab="${tab}">‹ Previous era<small>${esc(prev.title)}</small></button>` : ''}${next ? `<button class="btn nx" data-era="${esc(next.id)}" data-tab="${tab}">Next era ›<small>${esc(next.title)}</small></button>` : ''}</div>`;
  $('#rbody').innerHTML = h;
  if ($('#mini')) miniMap(e).then(s => { const m = $('#mini'); if (m && cur?.e === e) m.insertAdjacentHTML('afterbegin', s); }).catch(() => {});
}

async function miniMap(e) {
  const f = e.focus || COUNTRY[e.country].bbox;
  const reg = COUNTRY[e.country].kind === 'main' ? eraRegion(e) : 'world';
  const [pol, land] = await Promise.all([layer(reg === 'world' ? `maps/world/${e.map}.json` : polUrl(e)), layer(reg === 'world' ? 'maps/land-world.json' : `maps/land-${reg}.json`)]);
  const w = 640, h = 380;
  const pts = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([f[0] + (f[2] - f[0]) * t, f[1]], [f[0] + (f[2] - f[0]) * t, f[3]], [f[0], f[1] + (f[3] - f[1]) * t], [f[2], f[1] + (f[3] - f[1]) * t]); }
  const p = d3.geoMercator().fitExtent([[10, 10], [w - 10, h - 10]], { type: 'MultiPoint', coordinates: pts });
  const gp = d3.geoPath(p);
  const hl = new Set(e.polities || []);
  let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Map of ${esc(e.title)}"><rect width="${w}" height="${h}" fill="#cfddd5"/>`;
  s += land.features.map(x => `<path d="${gp(x)}" fill="#f2e7c9" stroke="#5a4628" stroke-width=".8"/>`).join('');
  s += pol.features.map(x => { const n = nm(x.properties.NAME, e.map); const on = hl.has(n); return `<path d="${gp(x)}" fill="${hue(n)}" fill-opacity="${on ? .5 : hl.size ? .14 : .25}" stroke="${on ? hue(n) : '#5a4628'}" stroke-width="${on ? 2.2 : .7}" stroke-opacity="${on ? .9 : .55}" ${on ? '' : 'stroke-dasharray="1 3"'}/>`; }).join('');
  if (e.states) { const st = await layer('maps/india-states.json'); s += st.features.map(x => `<path d="${gp(x)}" fill="none" stroke="#4a3d22" stroke-opacity=".7" stroke-width=".9" stroke-dasharray="4 3"/>`).join(''); }
  for (const x of pol.features) {
    const n = nm(x.properties.NAME, e.map);
    if (!hl.has(n)) continue;
    const c = p(d3.geoCentroid(x));
    if (c && c[0] > 0 && c[0] < w && c[1] > 0 && c[1] < h) s += `<text x="${c[0]}" y="${c[1]}" text-anchor="middle" font-family="Cormorant,Georgia,serif" font-weight="600" font-size="19" fill="${d3.color(hue(n)).darker(1.6).formatHex()}" stroke="#f6efdc" stroke-width="3" paint-order="stroke" letter-spacing="2">${esc(n.toUpperCase())}</text>`;
  }
  for (const pl of (e.places || []).slice(0, 14)) {
    const c = p(pl.at);
    if (c) s += `<circle cx="${c[0]}" cy="${c[1]}" r="4.5" fill="#f6eed6" stroke="#3b2d18" stroke-width="1.6"/><circle cx="${c[0]}" cy="${c[1]}" r="1.6" fill="#3b2d18"/>`;
  }
  return s + '</svg>';
}

function onReaderScroll() {
  const r = $('#reader'); if (!cur) return;
  const max = r.scrollHeight - r.clientHeight;
  const pct = max > 0 ? r.scrollTop / max : 1;
  $('#prog').style.width = (pct * 100).toFixed(1) + '%';
  clearTimeout(scrollT);
  scrollT = setTimeout(() => {
    if (!cur) return;
    store.set(`pos:${cur.e.id}:${cur.tab}${cur.tab === 'story' ? ':' + cur.ch : ''}`, r.scrollTop);
    const chs = cur.full.story?.chapters || [];
    if (pct > 0.9 && (cur.tab !== 'story' || cur.ch === chs.length - 1)) store.set(`done:${cur.e.id}:${cur.tab}`, true);
    saveLast();
  }, 250);
}
$('#reader').addEventListener('scroll', onReaderScroll, { passive: true });

function closeReader() {
  $('#reader').classList.remove('open');
  const e = cur?.e;
  cur = null;
  if (e && COUNTRY[e.country].kind === 'main') { if (location.hash.slice(1) !== e.country) go(e.country); else updateTabs(); }
  else go('');
}
$('#rBack').onclick = closeReader;
$('#rMap').onclick = () => { if (cur) { const e = cur.e; if (COUNTRY[e.country].kind === 'main') { pendingSelect = e.id; closeReader(); } else closeReader(); } };

// ---------- library ----------
let libFilter = 'all', SEARCH = [];
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function buildSearch() {
  SEARCH = [];
  for (const e of IDX.eras) {
    SEARCH.push({ type: 'era', e, head: fold(e.title), text: fold([e.title, e.tagline, e.quick, e.storyTitle, (e.chapters || []).join(' '), e.polities.join(' '), Object.keys(e.regions || {}).join(' '), Object.values(e.regions || {}).join(' '), COUNTRY[e.country].name].join(' ')) });
    (e.places || []).forEach((p, i) => SEARCH.push({ type: 'place', e, p, i, head: fold(p.name), text: fold(p.name + ' ' + p.text) }));
  }
}
function doneMarks(e) {
  const d = t => store.get(`done:${e.id}:${t}`, false);
  return [e.hasStory ? `<i class="s${d('story') ? ' done' : ''}">Story${d('story') ? ' ✓' : ''}</i>` : '', e.hasDeep ? `<i class="${d('deep') ? 'done' : ''}">Deep${d('deep') ? ' ✓' : ''}</i>` : '', `<i class="${d('quick') ? 'done' : ''}">Quick${d('quick') ? ' ✓' : ''}</i>`].join('');
}
function isRead(e) { return ['quick', 'deep', 'story'].some(t => store.get(`done:${e.id}:${t}`, false)); }
// ---------- dismissing "continue reading" ----------
// Hiding it lasts until the next time something is opened (saveLast changes the time stamp).
function contHidden(last) { return !last || store.get('contHide', 0) === last.t; }
function hideCont() { const last = store.get('last', null); if (last) store.set('contHide', last.t); }
let swipeBlock = 0;
document.addEventListener('click', ev => { if (Date.now() < swipeBlock) { ev.stopPropagation(); ev.preventDefault(); } }, true);
function swipeAway(el, onGone) {
  let x0 = 0, y0 = 0, dx = 0, on = false, horiz = null, pid = null;
  el.addEventListener('pointerdown', ev => { if (ev.button) return; x0 = ev.clientX; y0 = ev.clientY; dx = 0; on = true; horiz = null; pid = ev.pointerId; });
  el.addEventListener('pointermove', ev => {
    if (!on || ev.pointerId !== pid) return;
    const mx = ev.clientX - x0, my = ev.clientY - y0;
    if (horiz === null) {
      if (Math.hypot(mx, my) < 10) return;
      horiz = Math.abs(mx) > Math.abs(my) * 1.2;
      if (!horiz) { on = false; return; }
      try { el.setPointerCapture(pid); } catch (_) {}
      el.style.transition = 'none';
    }
    dx = mx; el.style.transform = `translateX(${dx}px)`; el.style.opacity = String(Math.max(.15, 1 - Math.abs(dx) / 280));
  });
  const end = () => {
    if (!on) return; on = false;
    if (!horiz) return;
    swipeBlock = Date.now() + 400;
    el.style.transition = 'transform .22s ease, opacity .22s ease';
    if (Math.abs(dx) > 70) { el.style.transform = `translateX(${dx > 0 ? 110 : -110}%)`; el.style.opacity = '0'; setTimeout(onGone, 220); }
    else { el.style.transform = ''; el.style.opacity = ''; }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
function eraCardHtml(e, label, tab, ch) {
  const im = (e.images || [])[0];
  const th = im ? `<img class="th" src="${esc(im.src)}" alt="" loading="lazy" decoding="async">` : `<span class="seal" style="background:${hue(e.polities[0] || e.title)}">${esc(e.title.replace(/^The /, '')[0])}</span>`;
  return `<button class="card" data-era="${esc(e.id)}"${tab ? ` data-tab="${esc(tab)}"` : ''}${ch != null ? ` data-chn="${ch}"` : ''}>${th}<span class="ct"><span class="yr">${esc(label || fmtSpan(e.span))}</span><b>${esc(e.title)}</b><span class="tg">${esc(e.tagline)}</span><span class="marks">${doneMarks(e)}</span></span></button>`;
}
function renderLib() {
  const q = fold($('#q').value.trim());
  document.querySelectorAll('#filters button').forEach(b => b.classList.toggle('on', b.dataset.f === libFilter));
  let h = '';
  if (q) {
    const terms = q.split(/\s+/).filter(Boolean);
    const hits = SEARCH.filter(s => terms.every(t => s.text.includes(t)))
      .map(s => ({ s, score: (terms.every(t => s.head.includes(t)) ? 10 : 0) + (s.type === 'era' ? 2 : 0) }))
      .sort((a, b) => b.score - a.score).slice(0, 40);
    h += hits.length ? `<ul class="res">${hits.map(({ s }) => s.type === 'era'
      ? `<li><button data-era="${esc(s.e.id)}"><em>Era</em><b>${esc(s.e.title)}</b><span>${esc(COUNTRY[s.e.country].name)} · ${esc(fmtSpan(s.e.span))} · ${esc(s.e.tagline)}</span></button></li>`
      : `<li><button data-place="${esc(s.e.id)}|${s.i}"><em>${esc(KINDS[s.p.kind] || 'Place')}</em><b>${esc(s.p.name)}</b><span>${esc(s.p.year != null ? fmtYear(s.p.year) + ' · ' : '')}${esc(s.e.title)}</span></button></li>`).join('')}</ul>`
      : `<p class="sub">Nothing found for “${esc($('#q').value.trim())}”. Try a person, place or battle, like Akbar, Panipat or Plassey.</p>`;
  } else {
    const last = store.get('last', null);
    if (last && ERA[last.id] && libFilter === 'all' && !contHidden(last)) {
      const e = ERA[last.id], c = COUNTRY[e.country], i = c.eras.indexOf(e.id), nx = ERA[c.eras[i + 1]];
      const lbl = `Continue · ${TABNAME[last.tab] || 'Quick read'}${last.tab === 'story' ? `, chapter ${(last.ch || 0) + 1}` : ''}`;
      h += `<div class="cont" id="cont"><div class="conthd"><span>Pick up where you left off</span><button class="contx" id="contX" aria-label="Hide continue reading">×</button></div>${eraCardHtml(e, lbl, last.tab, last.ch)}${nx ? eraCardHtml(nx, 'Up next') : ''}</div>`;
    }
    const keep = e => libFilter === 'story' ? e.hasStory : libFilter === 'deep' ? e.hasDeep : libFilter === 'unread' ? !isRead(e) : true;
    const mains = IDX.countries.filter(c => c.kind === 'main');
    if (mains.length > 1) h += `<div class="filters jump">${mains.map(c => `<button data-jump="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div>`;
    for (const c of mains) {
      h += `<h2 id="lib-${esc(c.id)}">${esc(c.name)}</h2>`;
      let age = '', group = '';
      const flush = () => { if (group) h += `<div class="cards">${group}</div>`; group = ''; };
      for (const id of c.eras) {
        const e = ERA[id]; if (!keep(e)) continue;
        if (e.age !== age) { flush(); age = e.age; h += `<h3>${esc(age)}</h3>`; }
        group += eraCardHtml(e);
      }
      flush();
    }
    const linked = IDX.countries.filter(c => c.kind !== 'main').flatMap(c => c.eras.map(id => ERA[id])).filter(keep);
    if (linked.length) h += `<h2>Connected worlds</h2><p class="sub">Lands whose stories run into India's.</p><div class="cards">${linked.map(e => eraCardHtml(e, `${COUNTRY[e.country].name} · ${fmtSpan(e.span)}`)).join('')}</div>`;
  }
  $('#libList').innerHTML = h;
  const ct = $('#cont');
  if (ct) {
    const gone = () => { hideCont(); ct.style.transition = 'opacity .2s ease, margin .25s ease, max-height .25s ease'; ct.style.maxHeight = ct.offsetHeight + 'px'; requestAnimationFrame(() => { ct.style.opacity = '0'; ct.style.maxHeight = '0px'; ct.style.margin = '0'; }); setTimeout(() => ct.remove(), 260); };
    swipeAway(ct, gone);
    $('#contX').onclick = ev => { ev.stopPropagation(); gone(); };
  }
  $('#libNote').innerHTML = ($('#libNote').dataset.ver ? `<b>${esc($('#libNote').dataset.ver)}</b><br>` : '') + 'Borders come from the open <i>historical-basemaps</i> project (A. Ourednik, GPL-3.0) and Natural Earth, and are approximate: frontiers in the past were often fluid or contested. Modern boundaries in Kashmir and parts of the Himalaya are disputed. Pictures are from Wikimedia Commons; each is credited under its picture. Stories marked "imagined" are historical fiction anchored in real events.';
}
function openLib(focus) {
  renderLib(); $('#lib').classList.add('open'); updateTabs();
  if (focus) setTimeout(() => $('#q').focus(), 320);
}
function closeLib() { $('#lib').classList.remove('open'); updateTabs(); }
let qT;
$('#q').addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(renderLib, 120); });

// ---------- events ----------
let pendingTab = null, pendingSelect = null, pendingPin = null, pendingCh = null;
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-jump],[data-era],[data-chip],[data-explore],[data-tab-switch],[data-goto],[data-ch],[data-f],[data-go],[data-nav],[data-place],[data-onmap],[data-theme-set]');
  if (!b || b.disabled) return;
  if (b.dataset.jump) { document.getElementById('lib-' + b.dataset.jump)?.scrollIntoView({ behavior: 'smooth' }); return; }
  if (b.dataset.themeSet) { store.set('theme', b.dataset.themeSet); applyTheme(); return; }
  if (b.dataset.nav) { nav(b.dataset.nav); return; }
  if (b.dataset.go != null && b.closest('#crumbs')) { if (state.mode === 'country' && b.dataset.go === state.country) { closeSheet(); fitBox(COUNTRY[state.country].bbox, 700); } else go(b.dataset.go); return; }
  if (b.dataset.f) { libFilter = b.dataset.f; renderLib(); return; }
  if (b.dataset.goto) { ev.preventDefault(); document.getElementById(b.dataset.goto)?.scrollIntoView({ behavior: 'smooth' }); return; }
  if (b.dataset.ch != null && cur) { ev.preventDefault(); cur.ch = +b.dataset.ch; store.set('ch:' + cur.e.id, cur.ch); renderBody(); $('#reader').scrollTop = 0; saveLast(); onReaderScroll(); return; }
  if (b.dataset.tabSwitch) { if (cur) openReader(cur.e.id, b.dataset.tabSwitch); return; }
  if (b.dataset.onmap) { pendingSelect = b.dataset.onmap; closeReader(); return; }
  if (b.dataset.place) { const [id, i] = b.dataset.place.split('|'); const e = ERA[id]; closeLib(); pendingPin = +i; if (state.mode === 'country' && state.country === e.country && state.era === id) { pendingPin = null; go(e.country); setTimeout(() => openPin(+i), 200); } else { pendingSelect = id; go(e.country); } return; }
  if (b.dataset.explore) { closeSheet(); pendingSelect = b.dataset.eraPick; go(b.dataset.explore); return; }
  if (b.dataset.chip) { selectEra(b.dataset.chip); return; }
  if (b.dataset.era) { closeLib(); pendingTab = b.dataset.tab || null; pendingCh = b.dataset.chn != null ? +b.dataset.chn : null; if (location.hash.slice(1) === b.dataset.era) route(); else go(b.dataset.era); }
});
function nav(where) {
  if (where === 'library') { go('library'); return; }
  if (where === 'reading') {
    const last = store.get('last', null);
    if (last && ERA[last.id]) { pendingTab = last.tab; pendingCh = last.ch; if (location.hash.slice(1) === last.id) route(); else go(last.id); }
    else go('library');
    return;
  }
  if ($('#reader').classList.contains('open')) { closeReader(); return; }
  go(state.mode === 'country' ? state.country : '');
}
function goBack() {
  if ($('#sheet').classList.contains('open')) { closeSheet(); return; }
  if (state.mode === 'country') go('');
}
$('#backBtn').onclick = goBack;

// iOS Home Screen apps can leave the page shorter than the screen (often after the
// keyboard has been up), which shows as an empty band under the tab bar. Measure it,
// fold it into the safe-area padding, and nudge WebKit to re-measure after typing.
const IOS = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const STANDALONE = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
let maxH = innerHeight;
function measureGap() {
  maxH = Math.max(maxH, innerHeight);
  let gap = 0;
  if (IOS && STANDALONE && /iPhone|iPod/.test(navigator.userAgent)) {
    const portrait = innerHeight > innerWidth;
    const full = portrait ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    const g = full - innerHeight;
    if (g > 4 && g < 100) gap = g;
  }
  document.documentElement.style.setProperty('--gap', gap + 'px');
  setSheetBottom();
}
function nudgeViewport() {
  if (!(IOS && STANDALONE)) return;
  setTimeout(() => {
    if (innerHeight >= maxH - 4) return;
    const m = $('#map'), d = m.style.display;
    m.style.display = 'none'; void m.offsetHeight; m.style.display = d;
    setTimeout(measureGap, 60);
  }, 150);
}
document.addEventListener('focusout', ev => { if (ev.target.matches('input')) nudgeViewport(); });
addEventListener('resize', measureGap);
visualViewport?.addEventListener('resize', measureGap);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { nudgeViewport(); measureGap(); } });
measureGap();

$('#searchBtn').onclick = () => { if (location.hash === '#library') openLib(true); else { go('library'); setTimeout(() => $('#q').focus(), 350); } };
// the time bar folds away into a small pill
function foldTime(folded, save = true) {
  $('#time').classList.toggle('folded', folded);
  $('#tpill').hidden = !folded;
  $('#tfold').setAttribute('aria-expanded', String(!folded));
  if (save) store.set('timeFolded', folded);
  setSheetBottom();
  if (G.on) { fitGlobe(); renderGlobe(false); }
}
$('#tfold').onclick = () => foldTime(true);
$('#tpill').onclick = () => foldTime(false);
$('#yr').addEventListener('input', ev => { state.snap = +ev.target.value; closeSheet(); showWorldYear(); });
function closeToast() { const t = $('#toast'); if (!t.classList.contains('up')) hideCont(); t.hidden = true; t.style.transform = t.style.opacity = t.style.transition = ''; }
$('#toastNo').onclick = closeToast;
swipeAway($('#toast'), closeToast);
$('#toastGo').onclick = () => { $('#toast').hidden = true; nav('reading'); };
addEventListener('keydown', ev => {
  if (ev.key === 'Escape') { if ($('#reader').classList.contains('open')) closeReader(); else if ($('#lib').classList.contains('open')) go(state.country || ''); else goBack(); }
  if (state.mode === 'world' && !$('#reader').classList.contains('open') && !$('#lib').classList.contains('open') && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && document.activeElement !== $('#yr')) {
    state.snap = Math.max(0, Math.min(IDX.snapshots.length - 1, state.snap + (ev.key === 'ArrowRight' ? 1 : -1)));
    $('#yr').value = state.snap; showWorldYear();
  }
});
let rz;
function refit() {
  if (!IDX) return;
  fitProj(); redraw(); setSheetBottom();
  if (state.mode === 'country' && state.era) fitBox(ERA[state.era].focus || COUNTRY[state.country].bbox, 0);
  else if (state.mode === 'world') renderGlobe(false);
}
function refitSoon(ms = 150) { clearTimeout(rz); rz = setTimeout(refit, ms); }
// re-fit only when the real size differs from the one the map was drawn for
function checkSize() { const [w, h] = viewSize(); if (w > 100 && h > 100 && (Math.abs(w - W) > 1 || Math.abs(h - H) > 1)) refitSoon(30); }
addEventListener('resize', () => refitSoon());
addEventListener('orientationchange', () => refitSoon(300));
addEventListener('pageshow', () => { setTimeout(checkSize, 60); setTimeout(checkSize, 700); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { setTimeout(checkSize, 60); setTimeout(checkSize, 700); } });
if ('ResizeObserver' in window) new ResizeObserver(checkSize).observe($('#map'));

// ---------- router ----------
function go(h) { if (location.hash.slice(1) === h) route(); else location.hash = h; }
async function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (h === 'library') { if ($('#reader').classList.contains('open')) { $('#reader').classList.remove('open'); cur = null; } openLib(); return; }
  closeLib();
  if (ERA[h]) { const t = pendingTab, c = pendingCh; pendingTab = null; pendingCh = null; await openReader(h, t, c); return; }
  if ($('#reader').classList.contains('open')) { $('#reader').classList.remove('open'); cur = null; }
  updateTabs();
  if (COUNTRY[h] && COUNTRY[h].kind === 'main') {
    const sel = pendingSelect; pendingSelect = null;
    if (state.mode === 'country' && state.country === h) { if (sel && sel !== state.era) selectEra(sel); else if (sel) fitBox(ERA[sel].focus || COUNTRY[h].bbox, 700); }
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
  buildSearch();
  const n = IDX.snapshots.length;
  $('#yr').max = n - 1;
  state.snap = Math.min(n - 1, store.get('snap', IDX.snapshots.indexOf('1783')));
  $('#yr').value = state.snap;
  const ticks = ['bc3000', '1000', '1500', '1800', '2010'];
  $('#ticks').innerHTML = ticks.map(t => { const i = IDX.snapshots.indexOf(t); return i < 0 ? '' : `<span style="left:${(i / (n - 1)) * 100}%">${esc(fmtYear(snapNum(t)))}</span>`; }).join('');
  foldTime(store.get('timeFolded', false), false);
  await sizeReady();
  fitProj();
  useGlobe(true);
  await drawLand(globeLandUrl());
  drawGeography();
  setSheetBottom();
  await showWorldYear();
  fitProj(); fitGlobe(); renderGlobe(false);
  $('#load').classList.add('done');
  setTimeout(checkSize, 1000); setTimeout(checkSize, 3000);
  if (location.hash.length > 1) route();
  else {
    const last = store.get('last', null);
    if (last && ERA[last.id] && !contHidden(last)) {
      const e = ERA[last.id];
      $('#toastGo').innerHTML = `Continue reading<small>${esc(e.title)} · ${esc(TABNAME[last.tab] || 'Quick read')}${last.tab === 'story' ? `, chapter ${(last.ch || 0) + 1}` : ''}</small>`;
      $('#toast').hidden = false;
    }
  }
}
boot().catch(err => { $('#load').textContent = 'The map could not load. ' + err.message; });

// ---------- updates ----------
// The service worker keeps a full copy for offline use. When a new version is
// published it downloads in the background; then we offer (or do) a reload.
try {
  if ('serviceWorker' in navigator && /github\.io$|localhost/.test(location.hostname)) {
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      // Compare the version this copy is running with the one on the web. If they differ, ask the
      // worker to update; if that has not taken over within 20 seconds, offer a clean refresh.
      let offered = false;
      const check = async () => {
        reg.update().catch(() => {});
        try {
          const [run, live] = await Promise.all([
            fetch('version.json').then(r => r.json()),
            fetch('version.json?live=' + Date.now(), { cache: 'no-store' }).then(r => r.json())
          ]);
          if (!live?.version || !run?.version || live.version === run.version || offered) return;
          setTimeout(() => { if (shown || offered) return; offered = true; offerRefresh(); }, 20000);
        } catch {}
      };
      check();
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      addEventListener('pageshow', check);
      setInterval(check, 30 * 60 * 1000);
    }).catch(() => {});
    // Ask the worker to finish saving every picture, map and read for offline use.
    navigator.serviceWorker.ready.then(r => r.active && r.active.postMessage('fill')).catch(() => {});
    let shown = false;
    function offerRefresh() {
      $('#toastGo').innerHTML = 'A new version is available<small>Tap to update. Your place is kept.</small>';
      $('#toastGo').onclick = hardRefresh;
      $('#toast').classList.add('up');
      $('#toast').hidden = false;
    }
    async function hardRefresh() {
      // never throw away the offline copy without a connection to fetch a new one
      if (!navigator.onLine) { $('#toastGo').innerHTML = 'You are offline<small>Connect to the internet, then tap again.</small>'; return; }
      $('#toastGo').innerHTML = 'Updating…<small>One moment</small>';
      try { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); } catch {}
      try { for (const k of await caches.keys()) await caches.delete(k); } catch {}
      location.replace(location.pathname + '?u=' + Date.now() + location.hash);
    }
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!had || shown) return;
      shown = true;
      const reading = $('#reader').classList.contains('open') || $('#lib').classList.contains('open');
      if (!reading) { location.reload(); return; }
      $('#toastGo').innerHTML = 'A new version is ready<small>Tap to load it. Your place is kept.</small>';
      $('#toastGo').onclick = () => location.reload();
      $('#toast').classList.add('up');
      $('#toast').hidden = false;
    });
  }
} catch {}
getJSON('version.json').then(v => { const n = $('#libNote'); if (n && v?.date) n.dataset.ver = `Version ${v.version.slice(0, 6)} · ${v.date}`; }).catch(() => {});
}
