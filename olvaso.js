// Buletin kiolvasása fotóról: egyenesbe forgatás, a kártya megkeresése a gépi sor alapján, majd nagyított újraolvasás.
import { cnpOk, parseDoc } from './parse.js';

const AL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';
// Fekete szöveg kiemelése: a színes címer és a kék háttér eltűnik, az árnyék kiegyenlítődik.
function ink(c, gray) {
  const x = c.getContext('2d'), W = c.width, H = c.height, im = x.getImageData(0, 0, W, H), d = im.data, g = new Uint8Array(W * H);
  for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = gray ? d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11 : Math.max(d[i], d[i + 1], d[i + 2]);
  const S = new Float64Array((W + 1) * (H + 1)), r = Math.max(12, Math.round(W / 45));
  for (let y = 0; y < H; y++) { let s = 0; for (let q = 0; q < W; q++) { s += g[y * W + q]; S[(y + 1) * (W + 1) + q + 1] = S[y * (W + 1) + q + 1] + s } }
  for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) {
    const a = Math.max(0, q - r), b = Math.min(W, q + r), e = Math.max(0, y - r), f = Math.min(H, y + r);
    const m = (S[f * (W + 1) + b] - S[e * (W + 1) + b] - S[f * (W + 1) + a] + S[e * (W + 1) + a]) / ((b - a) * (f - e));
    const v = Math.max(0, Math.min(255, (g[y * W + q] / m - .45) / .45 * 255)), k = (y * W + q) * 4; d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); return c;
}
// Kivágás: a (cx,cy) közepű, `ang` szögben álló w×h téglalap, `out` képpont szélesen.
function cut(mk, src, cx, cy, w, h, ang, out) {
  const k = out / w, c = mk(Math.round(out), Math.round(h * k)), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
  x.translate(c.width / 2, c.height / 2); x.scale(k, k); x.rotate(-ang); x.translate(-cx, -cy); x.drawImage(src, 0, 0); return c;
}
function turn(mk, src, deg, max) {
  const q = Math.min(max / Math.max(src.width, src.height), 2), s = deg % 180 ? [src.height, src.width] : [src.width, src.height], c = mk(Math.round(s[0] * q), Math.round(s[1] * q)), x = c.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.translate(c.width / 2, c.height / 2); x.rotate(deg * Math.PI / 180); x.scale(q, q); x.drawImage(src, -src.width / 2, -src.height / 2); return c;
}
const linesOf = d => (d.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => ({ t: l.text.trim(), b: l.bbox, base: l.baseline, sy: l.words.flatMap(w => w.symbols) }));
const tight = t => t.toUpperCase().replace(/«/g, '<<').replace(/[^A-Z0-9<]/g, '');
const isMrz = t => { const s = tight(t); return s.length > 14 && (/[I1L]DR[O0]U/.test(s) || /<{4,}/.test(s) || /[A-Z]{2}\d{5,7}<?\d?R[O0]U\d/.test(s) || /R[O0]U\d{6,7}[MF]\d{5}/.test(s)) };

/* ---------- Gépi sor ---------- */
const val = ch => ch === '<' ? 0 : /\d/.test(ch) ? +ch : ch.charCodeAt(0) - 55;
const chk = s => [...s].reduce((a, c, i) => a + val(c) * [7, 3, 1][i % 3], 0) % 10;
const dig = s => s.replace(/[OQDU]/g, '0').replace(/[IL]/g, '1').replace(/Z/g, '2').replace(/S/g, '5').replace(/B/g, '8').replace(/G/g, '6').replace(/T/g, '7').replace(/A/g, '4');
const pad = n => String(n).padStart(2, '0');
export function mrz(rows) {
  const f = {}, L = rows.map(tight);
  for (const l of L) {
    const m = l.match(/([A-Z0-9]{2})([A-Z0-9]{6})[<KCE]?([A-Z0-9])R[O0Q]U([A-Z0-9]{6})([A-Z0-9])([MFN])([A-Z0-9]{6})([A-Z0-9])([A-Z0-9]{7})([A-Z0-9])?/); if (!m) continue;
    const serie = m[1].replace(/0/g, 'O').replace(/1/g, 'I').replace(/8/g, 'B').replace(/5/g, 'S').replace(/2/g, 'Z'), [nr, c1, dob, c2, exp, c3, opt] = [m[2], m[3], m[4], m[5], m[7], m[8], m[9]].map(dig);
    if (/^\d{6}$/.test(nr) && chk(serie + nr + '<') === +c1) { f.ci_serie = serie; f.ci_numar = nr }
    if (/^\d{6}$/.test(exp) && chk(exp) === +c3 && +exp.slice(2, 4) <= 12) f.ci_lejarat = `${exp.slice(4)}.${exp.slice(2, 4)}.20${exp.slice(0, 2)}`;
    const cnp = opt[0] + dob + opt.slice(1); if (cnpOk(cnp)) f.cnp = cnp;
  }
  for (const l of L) {
    const m = l.match(/[I1L]DR[O0Q]U([A-Z0-9<]{6,})/); if (!m) continue;
    const [sur, giv = ''] = m[1].replace(/0/g, 'O').replace(/1/g, 'I').split(/<{2,}/);
    if (/^[A-Z<]{2,}$/.test(sur) && /^[A-Z<]{2,}$/.test(giv)) { f.sur = sur.replace(/</g, ' ').trim(); f.giv = giv.replace(/</g, ' ').trim(); break }
  }
  return f;
}

/* ---------- A kártya nyomtatott szövege ---------- */
const plain = s => s.toUpperCase().replace(/[ÖŐ]/g, 'O').replace(/[ÜŰ]/g, 'U').normalize('NFD').replace(/[^A-Z ]/g, m => m === '-' ? ' ' : '').replace(/\s+/g, ' ').trim();
const same = (a, b) => { const n = s => plain(s).replace(/OE/g, 'O').replace(/UE/g, 'U').replace(/ /g, ''); return n(a) === n(b) };
const HU = /^(SANDOR|ISTVAN|JANOS|JANOSI|MARTON|ARPAD|GASPAR|BALAZS|TAMAS|MATYAS|ANDRAS|BARNABAS|MARIA|AGNES|KATA|SZILARD|LASZLO|GABOR|ADAM|ABEL|BALINT|DAVID|DANIEL|SARA|HANNA|ILDIKO|KALMAN|LORAND|ROLAND|NANDOR|CSABA|ZOLTAN|KOVACS|SZABO|SANDORNE|FABIAN|BARTALIS|ALMOS|AKOS|ADEL|ANNA|BEATA|BORBALA|MARK|TIHAMER|VILMOS|ZALAN)$/;
// A gépi sorban nincs ékezet: megkeresi ugyanazt a nevet a nyomtatott sorok között, és a legteljesebb ékezetűt adja.
function printed(lines, name) {
  const c = {}; if (!name) return '';
  for (const l of lines) { const w = l.split(/\s+/); for (let i = 0; i < w.length; i++) for (let j = i + 1; j <= Math.min(w.length, i + 4); j++) { const s = w.slice(i, j).join(' ').replace(/[^\p{L} -]/gu, '').replace(/^[\s-]+|[\s-]+$/g, ''); if (s === s.toUpperCase() && same(s, name)) c[s] = (c[s] || 0) + 1 } }
  const pts = s => (s.match(/[^A-Z -]/g) || []).length - (s.match(/[ÂÀÄ]/g) || []).length * .5 + (s.includes('-') ? .4 : 0) + c[s] * .1;
  const best = Object.keys(c).sort((a, b) => pts(b) - pts(a))[0] || name;
  return best.replace(/\p{L}+/gu, w => HU.test(plain(w)) ? w.replace(/[ÂÀÄĂ]/g, 'Á') : w);
}
const okDate = (d, m, y) => +d > 0 && +d < 32 && +m > 0 && +m < 13 && +y > 2000 && +y < 2075;
const addr = t => {
  t = t.replace(/[|_~«»"<>=*;]/g, ' ').replace(/^J[uo]d[.,\s]*/i, 'Jud.').replace(/(?<=[a-zăâîșț])1/g, 'i').replace(/0(?=\p{Ll}{2})/gu, 'O').replace(/\s+/g, ' ').replace(/ [\p{Lu}]{1,2}(?= (?:nr|bl|Str|Bd|Cal)\b)/gu, '');
  const e = [...t.matchAll(/\b(?:nr|bl|sc|et|ap)[.\s]*(?:\d+(?:\/?[A-Z]\b|\/\d+)?|[A-Z]\b)/gi)].at(-1); if (e) t = t.slice(0, e.index + e[0].length); else t = t.replace(/(\)).*$/, '$1');
  return t.replace(/[\s.,-]+$/, '').trim();
};
const addrPts = t => (/\bnr[.\s]*\d/i.test(t) ? 3 : 0) + (/Str|Bd|Cal|bl/.test(t) ? 1 : 0) + (/\bCom\.|\bOr[sșş]\.|\bMun\./.test(t) ? 1 : 0) + (/[șțăâîáéóöőüű]/.test(t) ? .5 : 0) - ((t.match(/\(/g) || []).length !== (t.match(/\)/g) || []).length ? 3 : 0);
export function card(rows) {
  const f = {}, flat = rows.join(' ');
  for (const m of flat.matchAll(/(\d{2})[.,: ]{1,2}(\d{2})[.,: ]{1,2}(\d{4}|\d{2})\s*[-–—~]+\s*(\d{2})[.,: ]{1,2}(\d{2})[.,: ]{1,2}(\d{4})/g)) {
    const y = m[3].length === 2 ? '20' + m[3] : m[3];
    if (okDate(m[1], m[2], y) && okDate(m[4], m[5], m[6])) { f.ci_kiallitas = `${m[1]}.${m[2]}.${y}`; f.ci_lejarat = `${m[4]}.${m[5]}.${m[6]}`; break }
  }
  const sp = flat.match(/S\.?P\.?[CE]\.?(?:L|J)\.?E\.?P\.?\s+([\p{Lu}][\p{L}.\-]+(?:[ ][\p{Lu}][\p{Ll}]{2,})?)/u); if (sp) f.ci_kiallito = 'SPCLEP ' + sp[1];
  const jud = rows.map((l, i) => [i, l.search(/J[uo]d[.,\s]?\s?[A-Z]{1,2}\b/i)]).filter(x => x[1] >= 0);
  if (jud.length >= 2) {
    const [i, at] = jud[1], end = rows.findIndex((l, j) => j > i && /S\.?P\.?C\.?[LJ]|Emis|Deliv|Valab|\d{2}\.\d{2}\.\d{2}/.test(l)), out = [rows[i].slice(at)];
    for (let j = i + 1; j < (end < 0 ? i + 2 : Math.min(end, i + 3)); j++) { const s = rows[j].match(/(?:Str|Bd|B-dul|Al|Calea|Cal|P-[țt]a|Sat)[.\s].*/) || rows[j].match(/(?:[\p{Lu}][\p{L}.]{3,}\s+)*(?:nr|bl|sc|ap)[.\s].*/iu); if (s) out.push(s[0]) }
    f.lakcim = addr(out.join(' '));
  }
  return f;
}
// Az új, elektronikus buletin kinyomtatott adatlapja: „Címke: érték” sorok.
export function sheet(text) {
  if (!/Nume de familie\s*:/i.test(text)) return {};
  const g = re => (text.match(re)?.[1] || '').trim(), f = {}, sur = g(/Nume de familie\s*:\s*([^\n]+)/i), giv = g(/(?:^|\n)\s*Prenume\s*:\s*([^\n]+)/i), nr = g(/document\s*:\s*([A-Z]{2}\s?\d{6,7})/), D = '\\s*:\\s*(\\d{2}\\.\\d{2}\\.\\d{4})';
  if (sur && giv) f.szemely_nev = sur + ' ' + giv; if (nr) { f.ci_serie = nr.slice(0, 2); f.ci_numar = nr.slice(2).trim() }
  f.ci_kiallitas = g(new RegExp('Data emiterii' + D, 'i')); f.ci_lejarat = g(new RegExp('Data expir[aă]rii' + D, 'i'));
  f.ci_kiallito = g(/Autoritatea[^\n]*?((?:SPCLEP|SPCJEP|DGEP|MAI)[^\n]*)/i); f.lakcim = g(/Domiciliu\s*:\s*([^\n]+)/i);
  const c = g(/CNP\s*:\s*(\d{13})/); if (cnpOk(c)) f.cnp = c;
  return Object.fromEntries(Object.entries(f).filter(x => x[1]));
}

export async function readId(src, w, mk, say = () => {}, dbg = () => {}) {
  const R = async (c, p) => { await w.setParameters({ tessedit_pageseg_mode: '3', tessedit_char_whitelist: '', ...p }); return (await w.recognize(c, {}, { text: true, blocks: true })).data };
  let best = null, first = '';
  for (const deg of [0, 90, 270, 180]) {
    say(deg ? 'A kép elfordítása…' : 'Szöveg felismerése…');
    const c = turn(mk, src, deg, 2000), d = await R(ink(turn(mk, src, deg, 2000))), ls = linesOf(d), m = ls.filter(l => isMrz(l.t) && l.b.x1 - l.b.x0 > 4 * (l.b.y1 - l.b.y0));
    if (deg === 0) first = d.text; const sh = sheet(d.text); dbg('ford', deg, 'gépi', m.length);
    if (Object.keys(sh).length > 4) return sh;
    if (m.length) { best = { c, m }; break }
  }
  if (!best) return parseDoc(first, /[iî]nregistrare|constatator|Registrul Comer/i.test(first) ? '' : 'szemelyi');
  say('A kártya nagyítása…');
  // Betűköz és dőlés a leghosszabb gépi sorból
  const l = best.m.sort((a, b) => tight(b.t).length - tight(a.t).length)[0], sy = l.sy.filter(s => /[A-Z0-9<]/i.test(s.text)), mid = s => [(s.bbox.x0 + s.bbox.x1) / 2, (s.bbox.y0 + s.bbox.y1) / 2];
  const gaps = sy.slice(1).map((s, i) => mid(s)[0] - mid(sy[i])[0]).filter(x => x > 0).sort((a, b) => a - b), pitch = gaps[gaps.length >> 1] || (l.b.x1 - l.b.x0) / 36;
  const ang = Math.atan2(l.base.y1 - l.base.y0, l.base.x1 - l.base.x0), W = pitch * 36 / .84;
  const t = tight(l.t), second = /R[O0]U\d{5}/.test(t), start = /^([I1L]DR|[A-Z]{2}\d{5})/.test(t), end = /<{5,}$|\d{9}$/.test(t);
  const x0 = l.b.x0, x1 = l.b.x1, full = (x1 - x0) > pitch * 32, cx = full || !(start || end) ? (x0 + x1) / 2 : start ? x0 + pitch * 18 : x1 - pitch * 18, cy = (l.b.y0 + l.b.y1) / 2;
  const at = (dx, dy) => [cx + dx * Math.cos(ang) - dy * Math.sin(ang), cy + dx * Math.sin(ang) + dy * Math.cos(ang)], H = W * .64, up = second ? .91 : .83;
  dbg('dőlés', (ang * 57.3).toFixed(1), 'szél', Math.round(W), 'sor', second ? 2 : 1);
  const vote = {}, add = (f, n = 1) => { for (const [k, v] of Object.entries(f)) if (v) (vote[k] ??= {})[v] = (vote[k][v] || 0) + n };
  const [mx, my] = at(0, (second ? -.04 : .04) * H);
  for (const [out, gray] of [[1500, 0], [1150, 1], [2000, 1]]) {
    const d = await R(ink(cut(mk, best.c, mx, my, W * 1.06, H * .26, ang, out), gray), { tessedit_pageseg_mode: '6', tessedit_char_whitelist: AL }); const f = mrz(d.text.split('\n')); dbg('gépi', Object.keys(f).join(',')); add(f);
    if (f.cnp && f.ci_numar && f.ci_lejarat && f.sur) break;
  }
  add(mrz(best.m.map(x => x.t)));
  const [kx, ky] = at(0, (.5 - up) * H), rows = [], cs = [];
  for (const [out, gray] of [[2000, 0], [1600, 1], [2600, 0]]) { if (gray + cs.length === 2 && cs.some(c => c.ci_kiallito) && cs.some(c => c.lakcim && addrPts(c.lakcim) >= 3)) break; const d = await R(ink(cut(mk, best.c, kx, ky, W * 1.06, H * 1.1, ang, out), gray), { tessedit_pageseg_mode: '6' }); const r = d.text.split('\n').map(s => s.trim()).filter(Boolean); rows.push(...r); cs.push(card(r)); dbg('kártya', Object.keys(cs.at(-1)).join(','), '\n' + d.text) }
  const top = k => Object.entries(vote[k] || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || '', o = {};
  for (const k of ['cnp', 'ci_serie', 'ci_numar', 'ci_lejarat']) if (top(k)) o[k] = top(k);
  for (const c of cs) for (const [k, v] of Object.entries(c)) if (!o[k] && !(k === 'ci_kiallitas' && o.ci_lejarat && c.ci_lejarat !== o.ci_lejarat)) o[k] = v;
  const la = cs.map(c => c.lakcim).filter(Boolean).sort((a, b) => addrPts(b) - addrPts(a))[0]; if (la) o.lakcim = la;
  if (top('sur') && top('giv')) o.szemely_nev = printed(rows, top('sur')) + ' ' + printed(rows, top('giv'));
  const old = parseDoc(rows.join('\n'), 'szemelyi'); for (const k of ['szemely_nev', 'ci_serie', 'ci_numar', 'cnp']) if (!o[k] && old[k]) o[k] = old[k];
  return o;
}

// Cégpapír fotója: ha így nem olvasható, elfordítva is megpróbálja.
export async function readFirm(src, w, mk, say = () => {}) {
  let best = {};
  for (const deg of [0, 90, 270, 180]) {
    say(deg ? 'A kép elfordítása…' : 'Szöveg felismerése…');
    const f = parseDoc((await w.recognize(ink(turn(mk, src, deg, 2600), 1))).data.text, 'ceg');
    if (Object.keys(f).length > Object.keys(best).length) best = f; if (Object.keys(best).length >= 2) break;
  }
  return best;
}
