// Builds app/maps/countries.json, today's countries for the place popups, from the same Natural Earth
// provinces that give each place its modern province and country, so the map and the words agree.
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const g = JSON.parse(fs.readFileSync('data/ne/admin1.geojson'));
const RENAME = { 'Hong Kong S.A.R.': 'Hong Kong', 'Macau S.A.R': 'Macau', 'United States of America': 'United States', 'Northern Cyprus': 'N. Cyprus' };
for (const f of g.features) {
  const p = f.properties; let c = p.admin;
  if (c === 'Russia' && /Crimea|Sevastopol/.test(p.name_en || p.name || '')) c = 'Ukraine';
  f.properties = { NAME: RENAME[c] || c };
}
fs.writeFileSync('/tmp/adm1.json', JSON.stringify(g));
execSync('npx mapshaper /tmp/adm1.json -dissolve NAME -simplify 6% keep-shapes -filter-slivers -o format=topojson quantization=60000 app/maps/countries.json', { stdio: 'inherit' });
console.log((fs.statSync('app/maps/countries.json').size / 1024).toFixed(0) + ' KB');
