// Builds app/content/*.json from content/config.yaml and content/<country>/*.md
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const SRC = path.join(ROOT, 'content');
const OUT = path.join(ROOT, 'app', 'content');
fs.mkdirSync(OUT, { recursive: true });

const cfg = yaml.load(fs.readFileSync(path.join(SRC, 'config.yaml'), 'utf8'));
const IMG = fs.existsSync(path.join(SRC, 'images.yaml')) ? yaml.load(fs.readFileSync(path.join(SRC, 'images.yaml'), 'utf8')) : {};
const imgSlug = f => f.replace(/\.[^.]+$/, '').replace(/[^\x00-\x7F]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const words = s => (s || '').split(/\s+/).filter(Boolean).length;
const problems = [];

function parse(file) {
  const raw = fs.readFileSync(file, 'utf8');
  let m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  let meta;
  if (m) meta = yaml.load(m[1]);
  else {
    const x = raw.match(/^@id:\s*(\S+)\s*\n([\s\S]*)$/);
    if (!x) throw new Error('No front matter or @id line: ' + file);
    meta = { extraFor: x[1] };
    m = [null, null, x[2]];
  }
  const sec = {};
  let curName = null, buf = [];
  for (const line of m[2].split('\n')) {
    const h = line.match(/^# (Quick|Deep|Debate|Story|Really)\s*$/);
    if (h) { if (curName) sec[curName] = buf.join('\n').trim(); curName = h[1].toLowerCase(); buf = []; }
    else buf.push(line);
  }
  if (curName) sec[curName] = buf.join('\n').trim();
  let story = null;
  if (sec.story) {
    const parts = sec.story.split(/^## /m);
    const head = parts.shift();
    const title = (head.match(/^title:\s*(.+)$/m) || [])[1];
    const narrator = (head.match(/^narrator:\s*([\s\S]+)$/m) || [])[1];
    story = {
      title: title?.trim(), narrator: narrator?.trim(),
      chapters: parts.map(p => { const i = p.indexOf('\n'); return { title: p.slice(0, i).trim(), body: p.slice(i + 1).trim() }; })
    };
  }
  return { meta, sec, story };
}

const eras = [];
const byCountry = {};
const extras = [];
for (const c of cfg.countries) byCountry[c.id] = [];

for (const dir of fs.readdirSync(SRC)) {
  const d = path.join(SRC, dir);
  if (!fs.statSync(d).isDirectory()) continue;
  for (const f of fs.readdirSync(d).filter(f => f.endsWith('.md')).sort()) {
    const parsed = parse(path.join(d, f));
    if (parsed.meta.extraFor) { extras.push(parsed); continue; }
    const { meta, sec, story } = parsed;
    if (!meta.id) { problems.push('missing id ' + f); continue; }
    if (!cfg.snapshots.includes(String(meta.map))) problems.push(`${meta.id}: map ${meta.map} not a snapshot`);
    if (!sec.quick) problems.push(`${meta.id}: no quick read`);
    eras.push({ meta, sec, story });
  }
}
for (const x of extras) {
  const t = eras.find(e => e.meta.id === x.meta.extraFor);
  if (!t) { problems.push('extra for unknown era ' + x.meta.extraFor); continue; }
  Object.assign(t.sec, x.sec);
  if (x.story) t.story = x.story;
}
const built = [];
for (const { meta, sec, story } of eras) {
  {
    const storyWords = story ? story.chapters.reduce((a, c) => a + words(c.body), 0) : 0;
    const e = {
      id: meta.id, country: meta.country, age: meta.age, order: meta.order ?? 0, title: meta.title, span: meta.span,
      map: String(meta.map), region: meta.region, focus: meta.focus, polities: meta.polities || [], tagline: meta.tagline,
      states: !!meta.states, mapNote: meta.mapNote,
      regions: meta.regions || {}, places: (meta.places || []).map(p => ({ name: p.name, at: p.at, year: p.year, kind: p.kind, text: String(p.text || '').trim() })),
      links: (meta.links || []).map(l => ({ to: l.to, label: l.label, text: l.text })),
      quick: sec.quick, quickWords: words(sec.quick),
      hasDeep: !!sec.deep, deepWords: words(sec.deep) + words(sec.debate),
      hasStory: !!story && story.chapters.length > 0, storyWords, storyTitle: story?.title,
      chapters: story ? story.chapters.map(c => c.title) : [],
      images: (IMG[meta.id] || []).map(im => ({ src: 'img/' + (im.as || imgSlug(im.file)) + '.jpg', caption: im.caption, credit: im.credit, story: !!im.story }))
    };
    for (const im of e.images) if (!fs.existsSync(path.join(ROOT, 'app', im.src))) problems.push(`${e.id}: missing picture ${im.src}`);
    for (const p of e.places) if (!Array.isArray(p.at) || p.at.length !== 2) problems.push(`${e.id}: bad place ${p.name}`);
    built.push(e);
    (byCountry[e.country] ||= []).push(e);
    fs.writeFileSync(path.join(OUT, e.id + '.json'), JSON.stringify({ deep: sec.deep || '', debate: sec.debate || '', story, really: sec.really || '' }));
  }
}
eras.length = 0; eras.push(...built);
const ids = new Set(eras.map(e => e.id));
const cids = new Set(cfg.countries.map(c => c.id));
const pending = [];
for (const e of eras) for (const l of e.links) if (!ids.has(l.to) && !cids.has(l.to)) pending.push(`${e.id} → ${l.to}`);
if (pending.length) console.log(`${pending.length} links wait for eras not yet written (hidden until then): ${pending.join(', ')}`);
for (const c of cfg.countries) {
  byCountry[c.id].sort((a, b) => a.order - b.order || a.span[0] - b.span[0]);
  c.eras = byCountry[c.id].map(e => e.id);
  if (!c.eras.length) problems.push(`country ${c.id} has no eras`);
}
eras.sort((a, b) => a.span[0] - b.span[0]);
const idx = { snapshots: cfg.snapshots, renames: cfg.renames, hide: cfg.hide, countries: cfg.countries, eras };
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(idx));
const tot = eras.reduce((a, e) => a + e.quickWords + e.deepWords + e.storyWords, 0);
console.log(`${eras.length} eras, ${tot.toLocaleString()} words, index ${(fs.statSync(path.join(OUT, 'index.json')).size / 1024).toFixed(0)} KB`);
for (const e of eras) console.log(`  ${e.country.padEnd(12)} ${e.id.padEnd(22)} q${e.quickWords} d${e.deepWords} s${e.storyWords} pins${e.places.length}`);
if (problems.length) { console.log('PROBLEMS:\n  ' + problems.join('\n  ')); process.exitCode = 1; }

// people and places for the reader's tappable names (needs the era files written above)
await import('./tools/glossary.mjs');
