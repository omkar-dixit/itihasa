// node tools/names.mjs <region> <snap> x0,y0,x1,y1  -> polity names whose largest part's centroid lies in the box
import fs from 'node:fs';
import * as d3 from 'd3';
import * as topojson from 'topojson-client';
const [,, r, s, b] = process.argv;
const [x0, y0, x1, y1] = (b || '-180,-90,180,90').split(',').map(Number);
const t = JSON.parse(fs.readFileSync(`app/maps/${r}/${s}.json`)); const fc = topojson.feature(t, t.objects[Object.keys(t.objects)[0]]);
const out = [];
for (const f of fc.features) {
  const [[a, c], [bb, d]] = d3.geoBounds(f);
  if (bb < x0 || a > x1 || d < y0 || c > y1) continue;
  out.push(`${f.properties.NAME} [${d3.geoCentroid(f).map(v => v.toFixed(0)).join(',')}]`);
}
console.log(s + ': ' + out.join(' | '));
