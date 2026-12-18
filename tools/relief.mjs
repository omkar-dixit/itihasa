// Drawn hills and geographic names for a country's map: node tools/relief.mjs <id> ...
import fs from 'node:fs';
import * as d3 from 'd3';
const CFG = JSON.parse(fs.readFileSync('tools/relief.json', 'utf8'));
const geo = JSON.parse(fs.readFileSync('data/ne/ne_10m_geography_regions_polys.geojson'));
const RENAME = { 'ELBURZ MTS.': 'Elburz', 'ZAGROS MOUNTAINS': 'Zagros', 'CAUCASUS MTS.': 'Caucasus', 'RUB’ AL KHALI': 'Empty Quarter', 'APPENNINI': 'Apennines', 'S. Nevada': 'Sierra Nevada',
  'Cord. Cantábrica': 'Cantabrian Mts', 'CHAÎNE ANNAMITIQUE': 'Annamite Range', 'PENÍNSULA IBÉRICA': 'Iberia', 'HIMALAYAS': 'Himalaya', 'KARAKORAM RA.': 'Karakoram', 'Qinling Mountains': 'Qinling',
  'GARAGUM DESERT': 'Karakum', 'QIZILQUM DESERT': 'Kyzylkum', 'LUT DESERT': 'Dasht-e Lut', 'NORTH CHINA PLAIN': 'North China Plain', 'PLATEAU OF TIBET': 'Plateau of Tibet', 'KJØLEN MOUNTAINS': 'Kjølen', 'QUILIAN MOUNTAINS': 'Qilian', 'TIAN SHAN': 'Tian Shan', 'Pen. De Yucatán': 'Yucatán', 'Alti-Planicie Mexicana': 'Mexican Plateau' };
const pretty = n => RENAME[n] || n.replace(/\s+(MOUNTAINS|Mountains|MTS\.|Mts\.|RANGE|Range|RA\.|Ra\.)$/, '').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\bOf\b/g, 'of').replace(/\bThe\b/g, 'the');
const LABEL_CLASSES = /Desert|Plateau|Plain|Basin|Geoarea|Pen\/cape|Valley|Delta|Lowland/;
for (const id of process.argv.slice(2)) {
  const c = CFG[id];
  const [bx0, by0, bx1, by1] = c.bbox, mx = (bx1 - bx0) * 0.15, my = (by1 - by0) * 0.15;
  const V = [bx0 - mx, by0 - my, bx1 + mx, by1 + my];
  const inV = ([x, y]) => x >= V[0] && x <= V[2] && y >= V[1] && y <= V[3];
  const meets = f => { const [[x0, y0], [x1, y1]] = d3.geoBounds(f); return !(x1 < V[0] || x0 > V[2] || y1 < V[1] || y0 > V[3]); };
  const skip = new RegExp(c.skip || '^$');
  const ranges = geo.features.filter(f => /Range\/mtn/.test(f.properties.FEATURECLA) && f.properties.SCALERANK <= (c.rankMax ?? 4) && meets(f) && !skip.test(f.properties.NAME));
  const step = c.step || Math.max(0.3, 0.62 * (bx1 - bx0) / 32);
  const pts = [];
  for (const f of ranges) {
    const [[x0, y0], [x1, y1]] = d3.geoBounds(f);
    for (let y = Math.max(y0, V[1]); y <= Math.min(y1, V[3]); y += step * 0.8) for (let x = Math.max(x0, V[0]); x <= Math.min(x1, V[2]); x += step) {
      const jx = x + (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453 % 1) * step * 0.45;
      const jy = y + (Math.sin(x * 39.346 + y * 11.135) * 24634.6345 % 1) * step * 0.35;
      if (d3.geoContains(f, [jx, jy])) pts.push([+jx.toFixed(2), +jy.toFixed(2), f.properties.SCALERANK <= 2 ? 1 : 0]);
    }
  }
  const labels = [];
  for (const f of geo.features) {
    const p = f.properties, n = p.NAME;
    if (skip.test(n) || p.FEATURECLA === 'Continent') continue;
    const isR = /Range\/mtn/.test(p.FEATURECLA), isL = LABEL_CLASSES.test(p.FEATURECLA);
    if (!(isR && p.SCALERANK <= 3) && !(isL && p.SCALERANK <= (c.regionRank ?? 3))) continue;
    let ctr = (c.move && c.move[n]) || d3.geoCentroid(f);
    if (!inV(ctr)) continue;
    labels.push({ t: pretty(n), c: ctr.map(v => +v.toFixed(2)), k: isR ? 'mtn' : 'region' });
  }
  for (const l of labels) l.t = l.t.replace(/^Pen\. De /, '').replace(/^Cord\. /, 'Cordillera ').replace('Alti-Planicie Mexicana', 'Mexican Plateau').replace(/\s+/g, ' ');
  for (let i = labels.length - 1; i >= 0; i--) if (labels.findIndex(l => l.t === labels[i].t) < i) labels.splice(i, 1);
  for (const [t, xy, k] of c.extra || []) labels.push({ t, c: xy, k: k || 'region' });
  for (const [t, xy] of c.seas || []) labels.push({ t, c: xy, k: 'sea' });
  fs.writeFileSync(`app/maps/relief-${id}.json`, JSON.stringify({ hills: pts, labels }));
  console.log(id, 'ranges', ranges.length, 'hills', pts.length, 'labels:', labels.map(l => l.t).join(', '));
}
