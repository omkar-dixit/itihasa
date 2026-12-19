// Builds the Home Screen icon as SVG: an antique globe centred on India, with a brass dial ring,
// a compass rose behind, the app's red marks and dotted routes, on a parchment ground.
import fs from 'node:fs';
import * as d3 from 'd3';
import * as topojson from 'topojson-client';
const S = +(process.argv[2] || 1024), K = +(process.argv[3] || 1);   // canvas size, content scale (maskable)
const C = S / 2, R = S * 0.315 * K;
const topo = JSON.parse(fs.readFileSync('/home/claude/app/maps/land-50.json'));
const land = topojson.feature(topo, topo.objects[Object.keys(topo.objects)[0]]);
const ring = r => d3.geoArea({ type: 'Polygon', coordinates: [r] }) > 2 * Math.PI;
for (const f of land.features) {
  const g = f.geometry; if (!g) continue;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const p of polys) for (const r of p) if (ring(r)) r.reverse();
}
const proj = d3.geoOrthographic().rotate([-72, -16, 0]).translate([C, C]).scale(R).clipAngle(90).precision(0.3);
const path = d3.geoPath(proj);
const grat = path(d3.geoGraticule10());
const landD = path(land);
const coast = path(topojson.mesh(topo, topo.objects[Object.keys(topo.objects)[0]]));
const pt = ll => proj(ll).map(v => v.toFixed(1));
const arc = (a, b) => path({ type: 'LineString', coordinates: [a, b] });
const india = [78.5, 22.5];
const routes = [[india, [44, 24]], [india, [104, 12]], [india, [32, 30]], [india, [68, 39]]].map(([a, b]) => arc(a, b));
const marks = [india, [44, 24], [104, 12], [32, 30], [68, 39], [53, 32]];
const f = n => (n * K).toFixed(1);
// compass rose behind the globe
const rose = (() => {
  const out = []; const r1 = S * 0.47 * K, r2 = S * 0.12 * K;
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8 - Math.PI / 2, long = i % 4 === 0, mid = i % 2 === 0;
    const L = long ? r1 : mid ? r1 * 0.78 : r1 * 0.6, w = long ? 0.11 : 0.085;
    const tip = [C + L * Math.cos(a), C + L * Math.sin(a)];
    const l = [C + r2 * Math.cos(a - w * 4), C + r2 * Math.sin(a - w * 4)], rr = [C + r2 * Math.cos(a + w * 4), C + r2 * Math.sin(a + w * 4)];
    out.push(`<path d="M${l}L${tip}L${C},${C}Z" fill="${long ? '#7a5a2e' : '#9c7a48'}" opacity="${long ? .5 : .32}"/>`);
    out.push(`<path d="M${rr}L${tip}L${C},${C}Z" fill="${long ? '#b8955c' : '#c4a676'}" opacity="${long ? .5 : .32}"/>`);
  }
  return out.join('');
})();
// brass dial ring with ticks
const dialR = R * 1.105, ticks = [];
for (let i = 0; i < 72; i++) {
  const a = i * Math.PI / 36, big = i % 6 === 0, len = big ? R * 0.07 : R * 0.035;
  const x1 = C + (dialR - R * 0.045) * Math.cos(a), y1 = C + (dialR - R * 0.045) * Math.sin(a);
  const x2 = C + (dialR - R * 0.045 - len) * Math.cos(a), y2 = C + (dialR - R * 0.045 - len) * Math.sin(a);
  ticks.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#5a3f16" stroke-width="${big ? f(5) : f(2.6)}" stroke-linecap="round"/>`);
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
<defs>
  <radialGradient id="paper" cx="45%" cy="40%" r="75%"><stop offset="0" stop-color="#f7ecd0"/><stop offset=".65" stop-color="#ead8ab"/><stop offset="1" stop-color="#cdb27a"/></radialGradient>
  <filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${(0.9 * 1024 / S).toFixed(3)}" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.25  0 0 0 0 0.1  0 0 0 .18 0"/><feComposite in2="SourceGraphic" operator="in"/></filter>
  <radialGradient id="sea" cx="40%" cy="36%" r="70%"><stop offset="0" stop-color="#cfe2db"/><stop offset=".55" stop-color="#8fb6b0"/><stop offset="1" stop-color="#46767b"/></radialGradient>
  <radialGradient id="shade" cx="35%" cy="30%" r="80%"><stop offset=".45" stop-color="#20160a" stop-opacity="0"/><stop offset="1" stop-color="#20160a" stop-opacity=".42"/></radialGradient>
  <radialGradient id="shine" cx="34%" cy="28%" r="30%"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <linearGradient id="brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3d58e"/><stop offset=".45" stop-color="#c79a45"/><stop offset=".7" stop-color="#e6c375"/><stop offset="1" stop-color="#8a6326"/></linearGradient>
  <radialGradient id="halo"><stop offset=".45" stop-color="#9b1f16" stop-opacity=".45"/><stop offset="1" stop-color="#9b1f16" stop-opacity="0"/></radialGradient>
  <clipPath id="ball"><circle cx="${C}" cy="${C}" r="${R}"/></clipPath>
</defs>
<rect width="${S}" height="${S}" fill="url(#paper)"/>
<rect width="${S}" height="${S}" fill="#000" filter="url(#grain)"/>
${rose}
<circle cx="${C}" cy="${C}" r="${S * 0.095 * K}" fill="none" stroke="#7a5a2e" stroke-width="${f(3)}" opacity=".35"/>
<ellipse cx="${C + R * 0.06}" cy="${C + R * 0.1}" rx="${R * 1.2}" ry="${R * 1.2}" fill="#3b2a12" opacity=".22"/>
<circle cx="${C}" cy="${C}" r="${dialR}" fill="none" stroke="#3b2a12" stroke-width="${f(30)}" opacity=".25" transform="translate(${f(4)},${f(7)})"/>
<circle cx="${C}" cy="${C}" r="${dialR}" fill="none" stroke="url(#brass)" stroke-width="${f(26)}"/>
<circle cx="${C}" cy="${C}" r="${dialR + R * 0.045}" fill="none" stroke="#6b4b1c" stroke-width="${f(2.5)}"/>
<circle cx="${C}" cy="${C}" r="${dialR - R * 0.045}" fill="none" stroke="#6b4b1c" stroke-width="${f(2.5)}"/>
${ticks.join('')}
<g clip-path="url(#ball)">
  <circle cx="${C}" cy="${C}" r="${R}" fill="url(#sea)"/>
  <path d="${grat}" fill="none" stroke="#24484c" stroke-width="${f(1.6)}" opacity=".35"/>
  <path d="${landD}" fill="#f1e2bb"/>
  <path d="${coast}" fill="none" stroke="#5a4628" stroke-width="${f(3.2)}" stroke-linejoin="round"/>
  ${routes.map(d => `<path d="${d}" fill="none" stroke="#9b1f16" stroke-width="${f(4)}" stroke-dasharray="${f(2)} ${f(9)}" stroke-linecap="round"/>`).join('')}
  <circle cx="${C}" cy="${C}" r="${R}" fill="url(#shade)"/>
  <circle cx="${C}" cy="${C}" r="${R}" fill="url(#shine)"/>
</g>
${marks.map((m, i) => { const [x, y] = pt(m); const r = i === 0 ? R * 0.085 : R * 0.046; return `<circle cx="${x}" cy="${y}" r="${(r * 2.1).toFixed(1)}" fill="url(#halo)"/><circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="#9b1f16" stroke="#f7ecd0" stroke-width="${f(i === 0 ? 5 : 3.5)}"/>`; }).join('')}
<circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="#3b2d18" stroke-width="${f(4)}"/>
<circle cx="${C}" cy="${C - dialR}" r="${R * 0.07}" fill="url(#brass)" stroke="#6b4b1c" stroke-width="${f(2.5)}"/>
<circle cx="${C}" cy="${C + dialR}" r="${R * 0.07}" fill="url(#brass)" stroke="#6b4b1c" stroke-width="${f(2.5)}"/>
</svg>`;
fs.writeFileSync(process.argv[4] || 'icon.svg', svg);
