// node tools/rivers.mjs <region> <x0,y0,x1,y1> <maxScalerank>
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const [,, r, b, maxR] = process.argv;
const MS = 'node_modules/.bin/mapshaper';
const tmp = `/tmp/riv_${r}.geojson`;
execSync(`${MS} -i data/ne/ne_10m_rivers_lake_centerlines.geojson -filter 'scalerank<=${maxR} && !!name' -clip bbox=${b} -filter-fields name,scalerank -simplify 22% -o ${tmp} force`, { stdio: 'ignore' });
const fc = JSON.parse(fs.readFileSync(tmp));
const by = new Map();
for (const f of fc.features) {
  if (!f.geometry) continue;
  const n = f.properties.name; const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const o = by.get(n) || { lines: [], rank: 99 }; o.lines.push(...lines); o.rank = Math.min(o.rank, f.properties.scalerank); by.set(n, o);
}
const out = { type: 'FeatureCollection', features: [...by].map(([name, o]) => ({ type: 'Feature', properties: { name, scalerank: o.rank }, geometry: { type: 'MultiLineString', coordinates: o.lines } })) };
fs.writeFileSync(tmp, JSON.stringify(out));
execSync(`${MS} -i ${tmp} -rename-layers rivers -o app/maps/rivers-${r}.json format=topojson quantization=50000 force`, { stdio: 'ignore' });
console.log(r, by.size, 'rivers', (fs.statSync(`app/maps/rivers-${r}.json`).size / 1024).toFixed(0) + ' KB:', [...by].filter(([, o]) => o.rank <= 5).map(([n]) => n).join(', '));
