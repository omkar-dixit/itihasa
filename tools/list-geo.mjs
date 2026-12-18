import fs from 'node:fs';
import * as d3 from 'd3';
const [,, x0, y0, x1, y1, maxRank = '4'] = process.argv.map((v, i) => i > 1 ? +v : v);
const d = JSON.parse(fs.readFileSync('data/ne/ne_10m_geography_regions_polys.geojson'));
const out = {};
for (const f of d.features) {
  const [cx, cy] = d3.geoCentroid(f);
  if (cx < x0 || cx > x1 || cy < y0 || cy > y1 || f.properties.SCALERANK > maxRank) continue;
  (out[f.properties.FEATURECLA] ||= []).push(`${f.properties.NAME}(${f.properties.SCALERANK})`);
}
for (const [k, v] of Object.entries(out)) console.log(k + ': ' + v.join(', '));
