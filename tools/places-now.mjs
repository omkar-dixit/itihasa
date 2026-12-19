// Works out where each place on the maps lies today (province and country), from Natural Earth's
// admin-1 boundaries, and caches the answers in content/places-now.json so the build does not need
// the 40 MB boundary file. Run it again after adding places: node tools/places-now.mjs
import fs from 'node:fs';
import yaml from 'js-yaml';
import { geoBounds, geoContains, geoDistance } from 'd3';

const idx = JSON.parse(fs.readFileSync('app/content/index.json'));
const curated = fs.existsSync('content/places.yaml') ? yaml.load(fs.readFileSync('content/places.yaml', 'utf8')) || {} : {};
const OUT = 'content/places-now.json';
const cache = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT)) : {};
const key = at => at.map(v => (+v).toFixed(2)).join(',');
const pts = new Map();
for (const e of idx.eras) for (const p of e.places || []) pts.set(key(p.at), p.at);
for (const v of Object.values(curated)) if (v && v.at) pts.set(key(v.at), v.at);
const todo = [...pts.entries()].filter(([k]) => !cache[k]);
console.log(`${pts.size} points, ${todo.length} to locate`);
if (todo.length) {
  const g = JSON.parse(fs.readFileSync('data/ne/admin1.geojson'));
  const fs1 = g.features.map(f => ({ f, b: geoBounds(f), name: f.properties.name_en || f.properties.name || f.properties.gn_name, admin: f.properties.admin, lab: [f.properties.longitude, f.properties.latitude] }));
  const inB = (b, [x, y]) => y >= b[0][1] - .01 && y <= b[1][1] + .01 && (b[0][0] <= b[1][0] ? x >= b[0][0] - .01 && x <= b[1][0] + .01 : x >= b[0][0] || x <= b[1][0]);
  const find = p => fs1.find(o => inB(o.b, p) && geoContains(o.f, p));
  for (const [k, at] of todo) {
    let hit = find(at), off = false;
    // a coastal pin can fall just into the sea: look around it, a little and then further
    for (const r of [0.03, 0.08, 0.15, 0.3, 0.5]) {
      if (hit) break;
      for (let a = 0; a < 360 && !hit; a += 30) hit = find([at[0] + r * Math.cos(a * Math.PI / 180), at[1] + r * Math.sin(a * Math.PI / 180)]);
      if (hit && r > 0.1) off = true;
    }
    cache[k] = hit ? { r: hit.name, c: hit.admin, near: off } : { r: null, c: null, near: true };
  }
  fs.writeFileSync(OUT, JSON.stringify(cache, null, 0));
}
console.log('done');
