// Checks that every era's highlighted polities and region notes match names on its map layer.
import fs from 'node:fs';
const idx = JSON.parse(fs.readFileSync('app/content/index.json'));
const C = Object.fromEntries(idx.countries.map(c => [c.id, c]));
const names = f => { const t = JSON.parse(fs.readFileSync(f)); const o = t.objects[Object.keys(t.objects)[0]]; return new Set(o.geometries.map(g => g.properties?.NAME || g.properties?.name).filter(Boolean)); };
const nm = (n, k) => (idx.renames[k] && idx.renames[k][n]) || idx.renames.all[n] || n;
const states = names('app/maps/india-states.json');
let bad = 0;
for (const e of idx.eras) {
  const c = C[e.country];
  const file = `app/maps/${c.kind === 'main' ? (e.region || c.region || 'sa') : 'world'}/${e.map}.json`;
  const ns = new Set([...names(file)].map(n => nm(n, e.map)));
  const badP = e.polities.filter(p => !ns.has(p));
  const badR = Object.keys(e.regions).filter(r => !ns.has(r) && !(e.states && states.has(r)));
  if (badP.length || badR.length) { bad++; console.log(e.id, file, 'polities missing:', badP, 'regions missing:', badR); }
}
console.log('checked', idx.eras.length, bad ? `${bad} with problems` : 'all names match');
