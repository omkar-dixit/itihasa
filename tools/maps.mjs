// Builds regional map layers: node tools/maps.mjs wa ea eu
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const REGIONS = { wa: [10, 8, 75, 48], ea: [70, 5, 150, 56], eu: [-12, 22, 48, 66], am: [-125, -45, -30, 35], se: [88, -12, 142, 30] };
const MS = 'node_modules/.bin/mapshaper';
const run = c => execSync(`${MS} ${c}`, { stdio: ['ignore', 'ignore', 'inherit'] });
const cfgSnaps = fs.readFileSync('content/config.yaml', 'utf8').match(/^snapshots:\s*\[([^\]]+)\]/m)[1].split(',').map(s => s.trim().replace(/'/g, ''));
for (const r of process.argv.slice(2)) {
  const b = REGIONS[r].join(',');
  fs.mkdirSync(`app/maps/${r}`, { recursive: true });
  run(`-i data/land50.geojson -clip bbox=${b} -o data/land50_${r}.geojson force`);
  run(`-i data/land50_${r}.geojson -simplify 60% keep-shapes -rename-layers land -o app/maps/land-${r}.json format=topojson quantization=50000 force`);
  run(`-i data/ne/ne_10m_rivers_lake_centerlines.geojson -filter 'scalerank<=8 && !!name' -clip bbox=${b} -dissolve name copy-fields=scalerank -simplify 40% -rename-layers rivers -o app/maps/rivers-${r}.json format=topojson quantization=50000 force`);
  for (const s of cfgSnaps) {
    run(`-i data/hb/geojson/world_${s}.geojson name=world_${s} -clip bbox=${b} -clip data/land50_${r}.geojson -filter '!!NAME' -filter-fields NAME -simplify 40% keep-shapes -o app/maps/${r}/${s}.json format=topojson quantization=50000 force`);
  }
  const size = fs.readdirSync(`app/maps/${r}`).reduce((a, f) => a + fs.statSync(`app/maps/${r}/${f}`).size, 0);
  console.log(r, 'polities', (size / 1024).toFixed(0) + ' KB', 'land', (fs.statSync(`app/maps/land-${r}.json`).size / 1024).toFixed(0) + ' KB', 'rivers', (fs.statSync(`app/maps/rivers-${r}.json`).size / 1024).toFixed(0) + ' KB');
}
