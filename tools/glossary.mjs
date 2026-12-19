// Builds the people-and-places glossary used by the reader's tappable names.
//   people:  content/people/*.yaml (written by hand) + the imagined narrator of every story
//   places:  every place on the maps + content/places.yaml (extra places and modern names)
// For each era it records which names in that era's text point to which entry, choosing between
// people who share a name by country and date. Writes app/content/glossary.json and adds `gl`
// to each era's own file. Run after build.mjs.
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const C = 'app/content';
const idx = JSON.parse(fs.readFileSync(`${C}/index.json`));
const ERA = Object.fromEntries(idx.eras.map(e => [e.id, e]));
const COUNTRY = Object.fromEntries(idx.countries.map(c => [c.id, c]));
const full = Object.fromEntries(idx.eras.map(e => [e.id, JSON.parse(fs.readFileSync(`${C}/${e.id}.json`))]));
const NOW = fs.existsSync('content/places-now.json') ? JSON.parse(fs.readFileSync('content/places-now.json')) : {};
const problems = [];
const slug = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---- years: '1483–1530', '356–323 BCE', 'c. 1200', 'r. 1556–1605', '6th century BCE' -> [from, to]
function years(y) {
  if (!y) return null;
  const s = String(y), bce = /BCE/.test(s);
  const cent = s.match(/(\d+)(st|nd|rd|th) century/);
  if (cent) { const c = +cent[1]; return bce ? [-(c * 100), -(c * 100) + 100] : [(c - 1) * 100, c * 100]; }
  const ns = (s.match(/\d+/g) || []).map(Number);
  if (!ns.length) return null;
  let [a, b] = [ns[0], ns[ns.length - 1]];
  if (bce) { a = -a; b = /–.*BCE|-.*BCE/.test(s) && !/CE\s*–|BCE\s*–\s*\d+\s*CE/.test(s) ? -b : (/\d+\s*CE/.test(s.replace(/BCE/g, '')) ? b : -b); }
  if (/^(died|d\.)/i.test(s)) return [b - 60, b];
  if (/^(born|b\.)/i.test(s)) return [a, a + 80];
  return [Math.min(a, b), Math.max(a, b)];
}

// ---- people
const P = {};
const pdir = 'content/people';
for (const f of fs.existsSync(pdir) ? fs.readdirSync(pdir).filter(f => f.endsWith('.yaml')).sort() : []) {
  const data = yaml.load(fs.readFileSync(path.join(pdir, f), 'utf8')) || {};
  for (const [id, v] of Object.entries(data)) {
    if (P[id]) problems.push(`person ${id} defined twice (${f})`);
    if (!v || !v.n || !v.a) { problems.push(`person ${id} needs n and a (${f})`); continue; }
    const home = f.replace(/\.yaml$/, '');
    P[id] = { ...v, src: f, w: [home, ...(v.w || [])] };
  }
}
// imagined narrators (real narrators are written into the people files)
const REAL_NARRATOR = new Set(['akkad-babylon', 'tang', 'aztecs', 'mughals-rise', 'mughal-zenith', 'shivaji', 'company', 'revolt-1857', 'adwa', 'freedom', 'rome-late', 'peshwas', 'modern-peru', 'sengoku']);
for (const e of idx.eras) {
  const st = full[e.id].story; if (!st || !st.narrator) continue;
  const nar = st.narrator;
  if (REAL_NARRATOR.has(e.id) || !/\b(imagined|invented|composite)\b/i.test(nar)) continue;
  const bolds = [...nar.matchAll(/\*\*(.+?)\*\*/g)];
  if (!bolds.length) continue;
  let pick = bolds[0], extra = [];
  const poss = nar.match(/\*\*[^*]+\*\*'s imagined[^*]*\*\*([^*]+)\*\*/);
  if (poss) pick = bolds.find(b => b[1] === poss[1]);
  else extra = bolds.slice(1).filter(b => b.index < (nar.search(/imagined|invented/) + 1 || 0)).map(b => b[1]);
  const name = pick[1].trim();
  if (P['real-' + e.id]) continue;
  let about = nar.slice(pick.index + pick[0].length).replace(/^[,\s]*/, '');
  about = about.split(/(?<=\.)\s+(?=The events|The story|She is|He is|They are|We do|Most of)/)[0].trim();
  if (poss) about = `${bolds[0][1]}'s ${nar.slice(nar.indexOf('imagined'), pick.index).trim()}`;
  about = about.replace(/^an? /, m => m.toUpperCase().trim() + ' ').replace(/^([a-z])/, c => c.toUpperCase());
  if (!/[.!?]$/.test(about)) about += '.';
  const k = [name, ...extra];
  const parts = name.split(/\s+/);
  if (parts.length > 1 && !/ of /.test(name)) k.push(parts[0]);
  if (/ of /.test(name)) k.push(name.split(' of ')[0]);
  P['nar-' + e.id] = { n: name, k: [...new Set(k)].map(x => `${x}@${e.id}`), r: `Imagined narrator of “${st.title || 'the story'}”`, a: about, inv: true, w: [e.country] };
}

// ---- places
const L = {};
const curated = fs.existsSync('content/places.yaml') ? yaml.load(fs.readFileSync('content/places.yaml', 'utf8')) || {} : {};
const near = (a, b) => Math.abs(a[0] - b[0]) < 2.5 && Math.abs(a[1] - b[1]) < 2.5;
function placeAliases(name) {
  const out = new Set([name]);
  const m = name.match(/^(.*?)\s*\((.+)\)$/);
  if (m) { out.delete(name); out.add(m[1].trim()); for (const x of m[2].split(/[;,]/)) if (x.trim().length > 2) out.add(x.trim()); }
  for (const x of [...out]) { if (/^The /.test(x)) out.add(x.slice(4)); const c = x.split(',')[0].trim(); if (c !== x && c.length > 3) out.add(c); }
  const r = [...out].filter(x => x.length >= 2);
  return r.length ? r : [name];
}
for (const e of idx.eras) (e.places || []).forEach((p, i) => {
  const al = placeAliases(p.name);
  const main = al[0];
  let id = Object.keys(L).find(k => L[k].k.some(a => al.includes(a)) && near(L[k].at, p.at));
  if (!id) { id = slug(main); let n = 2; while (L[id]) id = slug(main) + '-' + n++; L[id] = { n: main, at: p.at, k: [], pins: [], kind: p.kind }; }
  const pl = L[id];
  for (const a of al) if (!pl.k.includes(a)) pl.k.push(a);
  pl.pins.push({ e: e.id, i, t: p.text, y: p.year });
});
for (const [id0, v] of Object.entries(curated)) {
  if (!v) continue;
  const al = [v.n || id0, ...(v.k || [])];
  let id = v.at ? Object.keys(L).find(k => L[k].k.some(a => al.includes(a)) && near(L[k].at, v.at)) : Object.keys(L).find(k => L[k].k.includes(al[0]));
  if (!id) { id = id0; if (!v.at) { problems.push(`place ${id0} has no position`); continue; } L[id] = { n: v.n || id0, at: v.at, k: [], pins: [] }; }
  const pl = L[id];
  for (const a of al) if (!pl.k.includes(a)) pl.k.push(a);
  if (v.now) pl.now = v.now;
  if (v.a) pl.a = v.a;
  if (v.kind) pl.kind = v.kind;
  if (v.zoom) pl.zoom = v.zoom;
  if (v.g) pl.g = 1;
  if (v.local) pl.local = 1;
}
for (const pl of Object.values(L)) {
  if (!pl.now) {
    const w = NOW[pl.at.map(x => (+x).toFixed(2)).join(',')];
    if (w && w.c) {
      let r = w.r, c = w.c;
      if (/Hong Kong/.test(c)) { r = null; c = 'Hong Kong, China'; }
      if (/Macau/.test(c)) { r = null; c = 'Macau, China'; }
      if (c === 'Russia' && /Crimea|Sevastopol/.test(r)) c = 'Ukraine (occupied by Russia since 2014)';
      if (c === 'Northern Cyprus') { r = null; c = 'the north of Cyprus, run by Turkish Cypriots'; }
      if (/^(Northern|Southern|Central|Eastern|Western|North|South|East|West)$/.test(r)) r += ' region';
      pl.where = (w.near ? 'In the sea off ' : '') + (r && r !== c ? `${r}, ${c}` : c);
    }
  }
}

// ---- aliases
// 'Name@a,b' limits a name to eras or countries a and b.
const AL = new Map();
const addAlias = (alias, ref, scope) => { if (!alias || alias.length < 2) return; if (/^al-/.test(alias)) addAlias('A' + alias.slice(1), ref, scope); if (!AL.has(alias)) AL.set(alias, []); const l = AL.get(alias); const same = l.find(x => x.ref === ref); if (same) { if (!scope || !same.scope) same.scope = null; else same.scope = [...new Set([...same.scope, ...scope])]; return; } l.push({ ref, scope }); };
for (const [id, p] of Object.entries(P)) {
  const scoped = new Set((p.k || []).filter(a => String(a).includes('@')).map(a => String(a).split('@')[0].trim()));
  const raw = p.inv ? p.k : [...(scoped.has(p.n) ? [] : [p.n]), ...(p.k || [])];
  for (const a of raw) { const [name, sc] = String(a).split('@'); addAlias(name.trim(), 'p:' + id, sc ? sc.split(/[|,]/).map(s => s.trim()) : null); }
  p.t = years(p.y);
}
for (const [id, l] of Object.entries(L)) for (const a of l.k) { const [name, sc] = a.split('@'); addAlias(name, 'l:' + id, sc ? sc.split(/[|,]/) : null); }

// phrases that contain a name but mean something else: matched so the name inside is not linked
const STOP = ['Great Buddha', 'Buddha Amida', 'Amida Buddha', 'Medicine Buddha', 'Laughing Buddha', 'Gandhi Marg', 'Bahadur Shah Zafar Marg',
  'Peter and Paul', 'Lake Victoria', 'Victoria Terminus', 'Victoria Cross',
  'Battle of the Pyramids', 'Chipko', 'Sea of Galilee', 'Caesarea', 'Augusta', 'St Paul\'s', 'Saint Paul\'s', 'St Peter\'s', 'Saint Peter\'s', 'Basilica of St Peter',
  'Champs-Élysées', 'Napoleonic', 'Victorian', 'Elizabethan', 'Augustan', 'Confucian', 'Buddhist', 'Marxist', 'Leninist', 'Stalinist', 'Maoist', 'Gandhian', 'Nehruvian'];
for (const x of STOP) if (!x.includes('@')) addAlias(x, null, null);

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const names = [...AL.keys()].sort((a, b) => b.length - a.length);
const RE = new RegExp(`(?<![\\p{L}\\p{N}])(?<![\\p{L}\\p{N}][-‑])(?:${names.map(esc).join('|')})(?![\\p{L}\\p{N}])(?![-‑][\\p{L}\\p{N}])`, 'gu');
const ROMAN = /^\s+(?:I{1,3}|IV|V|VI{1,3}|IX|X|XI{1,3}|XIV|XV|XVI)\b/;
const MAX_ALIAS = names[0]?.length || 0;

function textOf(id) {
  const e = ERA[id], f = full[id];
  return [e.quick, e.tagline, f.deep, f.debate, f.really, f.story?.narrator, ...(f.story?.chapters || []).map(c => c.body)].join('\n');
}
function resolve(alias, e) {
  let c = AL.get(alias).filter(x => !x.scope || x.scope.includes(e.id) || x.scope.includes(e.country));
  if (c.some(x => x.ref === null)) return null;
  if (c.length <= 1) return c[0]?.ref;
  const span = [e.span[0], Math.min(e.span[1], 2030)];
  const score = x => {
    const [t, id] = x.ref.split(':');
    let s = x.scope ? 4 : 0;
    if (t === 'l') { s -= 1; if ((L[id].pins || []).some(p => p.e === e.id)) s += 3; if ((L[id].pins || []).some(p => ERA[p.e].country === e.country)) s += 1; return s; }
    const p = P[id];
    if (p.w && p.w.includes(e.country)) s += 2;
    if (p.t && p.t[1] >= span[0] - 80 && p.t[0] <= span[1] + 80) s += 2;
    return s;
  };
  const sc = c.map(x => [score(x), x]).sort((a, b) => b[0] - a[0]);
  if (sc[0][0] === sc[1][0]) return null;   // still ambiguous: leave it unlinked
  return sc[0][1].ref;
}
// a place named in another country's era is linked only if its name is long enough not to be a common word, or it is marked global
const placeOK = (id, alias, e) => { const l = L[id]; if (l.g) return true; if ((l.pins || []).some(p => p.e === e.id || ERA[p.e].country === e.country)) return true; return alias.length >= 5 && !l.local; };
const used = new Set(), appears = {};
for (const e of idx.eras) {
  const gl = {};
  const tx = textOf(e.id);
  for (const m of tx.matchAll(RE)) {
    const a = m[0]; if (a in gl) continue;
    if (ROMAN.test(tx.slice(m.index + a.length, m.index + a.length + 6))) continue;
    let ref = resolve(a, e);
    if (ref && ref.startsWith('l:') && !placeOK(ref.slice(2), a, e)) ref = null;
    gl[a] = ref || null;
    if (ref) { used.add(ref); (appears[ref] ||= new Set()).add(e.id); }
  }
  for (const k of Object.keys(gl)) if (!gl[k]) delete gl[k];
  full[e.id].gl = gl;
  fs.writeFileSync(`${C}/${e.id}.json`, JSON.stringify(full[e.id]));
}
// people referred to in connections must exist
for (const [id, p] of Object.entries(P)) for (const k of Object.keys(p.c || {})) if (!P[k]) problems.push(`person ${id} links to unknown ${k}`);
const unknownLinks = problems.filter(x => /links to unknown/.test(x)).length;

const outP = {}, outL = {};
const order = e => idx.eras.findIndex(x => x.id === e);
for (const [id, p] of Object.entries(P)) {
  const ap = [...(appears['p:' + id] || [])].sort((a, b) => order(a) - order(b));
  if (!ap.length && !p.inv && !Object.values(P).some(q => q.c && id in q.c)) problems.push(`person ${id} (${p.n}) is never mentioned`);
  outP[id] = { n: p.n, y: p.y, r: p.r, a: p.a, c: p.c, e: ap, inv: p.inv || undefined };
}
for (const [id, l] of Object.entries(L)) {
  const ap = [...(appears['l:' + id] || [])].sort((a, b) => order(a) - order(b));
  const k = [...new Set(l.k.filter(x => !x.includes('@') && x !== l.n && !x.includes(',') && !/^The /.test(x)))];
  outL[id] = { n: l.n, k: k.length ? k : undefined, at: l.at, now: l.now, w: l.where, a: l.a, kind: l.kind, p: l.pins.map(p => [p.e, p.i]), e: ap };
}
fs.writeFileSync(`${C}/glossary.json`, JSON.stringify({ p: outP, l: outL }));
const nP = Object.keys(P).length, nL = Object.keys(L).length;
console.log(`glossary: ${nP} people (${Object.values(P).filter(p => p.inv).length} narrators), ${nL} places, ${used.size} linked, ${(fs.statSync(`${C}/glossary.json`).size / 1024).toFixed(0)} KB`);
if (problems.length) { console.log('GLOSSARY PROBLEMS\n  ' + problems.join('\n  ')); }
