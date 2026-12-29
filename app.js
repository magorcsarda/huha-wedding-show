import { CATS, icon } from './icons.js';
import { cnpOk, cuiOk, ibanOk, parseDoc } from './parse.js';
import { readId, readFirm, sheet as idSheet } from './olvaso.js';

const VERSION = '20261229180641'; // közzétételkor együtt lép a version.json-nal (kozzetetel.sh)
const API = 'https://ovvppazstupzgoadtfht.supabase.co/functions/v1/api';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const store = { get: k => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch {} } };

let code = '', S = { rev: -1, booths: [], vendors: [], documents: [] };
let day = '', filter = 'mind', edit = false, sel = null, cur = null, pick = null, open = null, busyDrag = false;

/* ---------- Kapcsolat a szerverrel ---------- */
class ApiError extends Error { constructor(m, status) { super(m); this.status = status } }
async function api(action, p = {}) {
  let r;
  try { r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', 'x-huha-code': code }, body: JSON.stringify({ action, ...p }) }) }
  catch { throw new ApiError('Nincs internetkapcsolat.', 0) }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(d.error || 'Valami hiba történt, próbáld újra.', r.status);
  return d;
}
let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200) };
const sync = m => { $('#sync').textContent = m };
async function run(f, ok) { try { const r = await f(); await refresh(); if (ok) toast(ok); return r } catch (e) { toast(e.message); return null } }

let refreshing = null;
function refresh() {
  return refreshing = (refreshing || Promise.resolve()).catch(() => {}).then(async () => {
    const d = await api('state', { rev: S.rev });
    if (!d.same) {
      S = d; for (const [id, p] of pend) applyLocal(id, p);
      if (!busyDrag) draw();
      if (open?.type === 'booth' && !sheetBusy()) drawSheet();
    }
    if (!pend.size) sync(S.last ? `Minden mentve · ${S.last.actor}, ${when(S.last.at)}` : 'Minden mentve');
  });
}
const when = t => { const d = new Date(t), n = new Date(), hm = d.toLocaleTimeString('hu', { hour: '2-digit', minute: '2-digit' }); return d.toDateString() === n.toDateString() ? hm : d.toLocaleDateString('hu', { month: 'short', day: 'numeric' }) + ' ' + hm };
const sheetBusy = () => pend.size || working.size || $('#sheet').contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);

/* ---------- Automatikus mentés: mezőnként, hiba esetén újrapróbálja ---------- */
const pend = new Map(), working = new Map(); let pt, flushing = false;
const applyLocal = (id, p) => { const v = S.vendors.find(v => v.id === id); if (v) { Object.assign(v, p.patch); v.fields = { ...v.fields, ...p.fields } } };
function save(id, patch = {}, fields = {}, wait = 600) {
  const o = pend.get(id) || { patch: {}, fields: {} };
  const p = { patch: { ...o.patch, ...patch }, fields: { ...o.fields, ...fields } };
  pend.set(id, p); applyLocal(id, p); sync('Mentés…'); draw();
  clearTimeout(pt); pt = setTimeout(flush, wait);
}
async function flush() {
  clearTimeout(pt); if (flushing) { pt = setTimeout(flush, 200); return }
  flushing = true;
  try {
    for (const [id, p] of [...pend]) { await api('vendor.save', { id, ...p }); if (pend.get(id) === p) pend.delete(id) }
    if (!pend.size) await refresh();
  } catch (e) {
    sync('Nincs mentve, újrapróbálom…');
    if (e.status >= 400 && e.status < 500) { pend.clear(); toast(e.message) } else pt = setTimeout(flush, 3000);
  } finally { flushing = false }
}
addEventListener('beforeunload', e => { if (pend.size || working.size) e.preventDefault() });

/* ---------- Adat-segédek ---------- */
const F = {
  ceg_nev: 'Cég hivatalos neve', cui: 'CUI', reg_com: 'Cégjegyzékszám (Reg. Com.)', szekhely: 'Székhely',
  szemely_nev: 'Teljes név', kepviselo_tisztseg: 'Tisztség (pl. administrator)', cnp: 'CNP', ci_serie: 'Buletin széria', ci_numar: 'Buletin szám',
  ci_kiallito: 'Kiállító hatóság', ci_kiallitas: 'Kiállítás dátuma', ci_lejarat: 'Lejárat', lakcim: 'Lakcím', iban: 'IBAN', bank: 'Bank' };
const FIRM = ['ceg_nev', 'cui', 'reg_com', 'szekhely'], PERS = ['szemely_nev', 'cnp', 'ci_serie', 'ci_numar', 'ci_kiallito', 'ci_kiallitas', 'ci_lejarat', 'lakcim'], BANK = ['iban', 'bank'];
const NEED = { ceg: [...FIRM, 'szemely_nev'], maganszemely: ['szemely_nev', 'cnp', 'ci_serie', 'ci_numar', 'lakcim'] };
const DAYS = { '': 'Mindkét nap', 9: 'Január 9.', 10: 'Január 10.' };
const DK = { ceg: 'Cégbizonyítvány', szemelyi: 'Személyi (buletin)', egyeb: 'Egyéb dokumentum' };
const docsOf = id => S.documents.filter(d => d.vendor_id === id);
const inDay = v => !day || !v.day || v.day === 'mind' || v.day === day;
const at = b => S.vendors.filter(v => v.booth_id === b.id);
const boothOf = v => S.booths.find(b => b.id === v.booth_id);
function missing(v) {
  if (!v.party_type) return { n: 8, left: ['Cég vagy magánszemély'], done: v.phone ? 1 : 0 };
  const ds = docsOf(v.id), left = NEED[v.party_type].filter(k => !v.fields[k]).map(k => F[k]);
  if (v.party_type === 'ceg' && !ds.some(d => d.kind === 'ceg')) left.push('Cégbizonyítvány');
  if (!ds.some(d => d.kind === 'szemelyi')) left.push('Személyi'); if (!v.phone) left.push('Telefonszám');
  const n = NEED[v.party_type].length + (v.party_type === 'ceg' ? 3 : 2);
  return { n, left, done: n - left.length };
}
const order = { nagy: 0, kicsi: 1, szemely: 2, zona: 3 };
const byCode = (a, b) => order[a.kind] - order[b.kind] || a.code.localeCompare(b.code, 'hu', { numeric: true });

/* ---------- Alaprajz (a kékes tervrajz arányai) ---------- */
const pillars = [[733,308],[733,378],[733,551],[733,640],[735,794],[737,938],[511,386],[511,527],[511,645]];
$('#plan').innerHTML = `<defs><pattern id="hatch" width="16" height="16" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><rect width="5" height="16" fill="#f7cfe3"/></pattern></defs>
<path class="floor" d="M160 65H888V216H1292V824H888V1065H520V1078H152V785H160Z"/>
<path class="svc" d="M160 65H735V250H633V333H447V597H160Z"/>
<path class="path" d="M452 672H738V798H452Z"/>
<path class="wall" d="M160 597V65H738M784 65H888V490M888 666V972M888 1034V1065H520V1078H152V968M152 895V785H160V597H447M735 65V250H633V333H447M447 65V508M447 576V622M447 765V792H514V806M160 792H182M514 1044V1065M888 216H1292V320M1292 356V548M1292 584V824H992M922 824H888"/>
<path class="wall" d="M160 245H447M250 245V378H160M160 484H447M550 65V250" style="stroke-width:4;opacity:.45"/>
<path class="door" d="M742 65H780M888 976V1030M152 900V963M1292 324V352M1292 552V580M926 824H988M447 512V572"/>
${pillars.map(([x, y]) => `<rect class="pillar" x="${x - 7}" y="${y - 7}" width="14" height="14" rx="2"/>`).join('')}
<rect class="pillar" x="1094" y="402" width="8" height="30"/><rect class="pillar" x="1094" y="640" width="8" height="30"/>
<text class="lbl" x="330" y="425">Konyha</text><text class="lbl" x="642" y="165">Mosdók</text>
<text class="lbl" x="304" y="705">Kisterem</text>
<g class="arrow"><path d="M172 931h54v-19l40 33-40 33v-19h-54z" transform="translate(0 -13)"/></g><text class="entry" x="372" y="941">FŐBEJÁRAT</text>`;

const BOX = { egesz: [128, 40, 1190, 1062], nagy: [440, 240, 462, 440], bejarat: [440, 620, 462, 456], oldal: [878, 206, 428, 632] };
const VIEWS = { egesz: 'Egész', nagy: 'Nagyterem', bejarat: 'Bejárat', oldal: 'Oldalterem' };
let T = { x: 0, y: 0, k: .3 }, view = 'egesz', anim;
const map = $('#map');
function put(t) {
  T = t; $('#world').setAttribute('transform', `translate(${t.x} ${t.y}) scale(${t.k})`);
  map.classList.toggle('far', t.k < .46);
}
function fit([x, y, w, h], ms = 550, pad = 8) {
  const r = map.getBoundingClientRect(); if (!r.width) return;
  const bottom = edit ? ($('#tools').offsetHeight || 0) : 66, H = r.height - bottom, k = Math.min((r.width - pad * 2) / w, (H - pad * 2) / h);
  fly({ k, x: (r.width - w * k) / 2 - x * k, y: (H - h * k) / 2 - y * k }, ms);
}
function fly(to, ms = 550) {
  cancelAnimationFrame(anim); if (calm || !ms) return put(to);
  const a = { ...T }, t0 = performance.now();
  const f = n => { const p = Math.min(1, (n - t0) / ms), e = 1 - (1 - p) ** 4; put({ x: a.x + (to.x - a.x) * e, y: a.y + (to.y - a.y) * e, k: a.k + (to.k - a.k) * e }); if (p < 1) anim = requestAnimationFrame(f) };
  anim = requestAnimationFrame(f);
}
function flyTo(b) {
  const r = map.getBoundingClientRect(), k = Math.max(T.k, .95);
  view = ''; drawViews(); fly({ k, x: r.width / 2 - (+b.x + b.w / 2) * k, y: r.height * .45 - (+b.y + b.h / 2) * k });
}
function goView(v) { view = v; drawViews(); fit(BOX[v]) }
const drawViews = () => { $('#views').innerHTML = Object.entries(VIEWS).map(([k, t]) => `<button data-view="${k}" aria-pressed="${view === k}">${t}</button>`).join('') };

function wrap(name, w, h) {
  const words = name.split(/\s+/).filter(Boolean);
  for (let fs = Math.min(17, w / 6); ; fs -= .5) {
    const max = (w - 8) / (fs * .56), lines = []; let l = '';
    for (const x of words) { if ((l + ' ' + x).trim().length <= max) l = (l + ' ' + x).trim(); else { if (l) lines.push(l); l = x } } if (l) lines.push(l);
    if (fs <= 7 || lines.every(x => x.length <= max) && lines.length * fs * 1.1 <= h) return { fs, lines };
  }
}
const texts = (t, x, y) => t.lines.map((l, i) => `<text class="nm" font-size="${t.fs}" x="${x}" y="${y + t.fs * (.85 + i * 1.1)}">${esc(l)}</text>`).join('');
function spot(b, i) {
  const w = +b.w, h = +b.h, vs = at(b).filter(inDay), free = !vs.length && b.kind !== 'zona', round = b.kind === 'szemely';
  const names = b.kind === 'zona' ? ['Zóna'] : free ? ['Szabad'] : vs.map(v => (!day && (v.day === '9' || v.day === '10') ? v.day + '.: ' : '') + (v.name || 'Névtelen'));
  const full = vs.length && vs.every(v => !missing(v).left.length), big = Math.min(w, h) * (b.code.length > 2 ? .34 : .62);
  let near;
  if (round) near = `<text class="code" font-size="${h * .55}" x="${w / 2}" y="${h * .69}">${esc(b.code)}</text>` + (free ? '' : names.map((n, j) => `<text class="nm tag" font-size="13" x="${w / 2}" y="${h + 14 + j * 14}">${esc(n)}</text>`).join(''));
  else {
    const top = Math.min(24, h * .3), each = (h - top - 7) / names.length;
    near = `<text class="code" font-size="${b.code.length > 2 ? 15 : top}" x="${b.code.length > 2 ? 26 : 15}" y="${top}">${esc(b.code)}</text>` +
      icon(vs[0]?.category, '').replace('<svg', `<svg x="${w - 23}" y="6" width="17" height="17"`) +
      names.map((n, j) => { const t = wrap(n, w, each - 2); return texts(t, w / 2, top + 5 + j * each + (each - t.lines.length * t.fs * 1.1) / 2) }).join('');
  }
  const s = (edit ? sel : cur) === b.id, shape = (c, o = 0) => round ? `<ellipse class="${c}" cx="${w / 2}" cy="${h / 2}" rx="${w / 2 + o}" ry="${h / 2 + o}"/>` : `<rect class="${c}" width="${w - 4 + o * 2}" height="${h - 4 + o * 2}" x="${2 - o}" y="${2 - o}" rx="${11 + o}"/>`;
  return `<g class="spot ${b.kind}${free ? ' free' : ''}${s ? ' sel' : ''}${pick === b.id ? ' src' : ''}" data-b="${b.id}" style="--i:${i}" transform="translate(${b.x} ${b.y})" tabindex="0" role="button" aria-label="${esc(b.code + ' hely: ' + names.join(', '))}">
  <g class="in">${s ? `<g class="glow">${shape('g3', 4)}${shape('g2', 4)}${shape('g1', 4)}</g>` : ''}${shape('bg')}
  <g class="near">${near}</g><g class="away"><text class="code" font-size="${big}" x="${w / 2}" y="${h / 2 + big * .35}">${esc(b.code)}</text></g>
  ${full ? `<circle class="okdot" cx="${w - 8}" cy="${h - 8}" r="7"/>` : ''}</g>
  ${edit && s ? `<rect class="grip" data-grip="1" x="${w - 13}" y="${h - 13}" width="26" height="26" rx="8"/>` : ''}</g>`;
}
function drawSpots() {
  const act = document.activeElement?.dataset?.b;
  $('#spots').innerHTML = [...S.booths].sort((a, b) => (a.id === (edit ? sel : cur)) - (b.id === (edit ? sel : cur)) || byCode(a, b)).map(spot).join('');
  if (act) $(`[data-b="${act}"]`)?.focus();
}
function draw() { drawSpots(); drawList(); drawBar() }

/* ---------- Lista ---------- */
const ring = m => { const c = 81.7, p = m.done / m.n; return `<svg class="ring${m.left.length ? '' : ' done'}" viewBox="0 0 32 32" role="img" aria-label="${m.left.length ? `${m.left.length} adat hiányzik` : 'Szerződéshez kész'}"><circle cx="16" cy="16" r="13"/><circle class="p" cx="16" cy="16" r="13" transform="rotate(-90 16 16)" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}"/>${m.left.length ? '' : '<path d="m10.5 16.5 3.8 3.8 7.5-8"/>'}</svg>` };
const badge = (b, free) => b ? `<span class="badge ${b.kind}${free ? ' free' : ''}${b.code.length > 2 ? ' long' : ''}">${esc(b.code)}</span>` : '<span class="badge free">?</span>';
function drawList() {
  $('#days').innerHTML = Object.entries(DAYS).sort((a, b) => (a[0] === '' ? -1 : b[0] === '' ? 1 : a[0] - b[0])).map(([k, t]) => `<button data-day="${k}" aria-pressed="${day === k}">${t}</button>`).join('');
  const vs = S.vendors.filter(inDay), free = S.booths.filter(b => b.kind !== 'zona' && !at(b).some(inDay)), lost = S.vendors.filter(v => !boothOf(v));
  const N = { mind: ['Mind', vs.length], hianyos: ['Hiányos', vs.filter(v => missing(v).left.length).length], kesz: ['Szerződéshez kész', vs.filter(v => !missing(v).left.length).length], szabad: ['Szabad hely', free.length] };
  if (lost.length) N.nincs = ['Hely nélkül', lost.length]; if (!N[filter]) filter = 'mind';
  $('#filters').innerHTML = Object.entries(N).map(([k, [t, n]]) => `<button data-filter="${k}" aria-pressed="${filter === k}">${t} (${n})</button>`).join('');
  const q = $('#q').value.trim(), ql = q.toLocaleLowerCase('hu');
  const hit = (b, v) => !q || b?.code === q || q.length > 1 && [v?.name, CATS[v?.category], v?.presents, v?.phone, v?.fields?.ceg_nev].some(x => x?.toLocaleLowerCase('hu').includes(ql));
  let rows = filter === 'szabad' ? [] : (filter === 'nincs' ? lost : vs).filter(v => filter === 'hianyos' ? missing(v).left.length : filter === 'kesz' ? !missing(v).left.length : true).map(v => ({ v, b: boothOf(v) }));
  if (filter === 'mind' || filter === 'szabad') rows.push(...free.map(b => ({ b })));
  rows = rows.filter(r => hit(r.b, r.v)).sort((x, y) => !x.b - !y.b || (x.b ? byCode(x.b, y.b) : 0));
  $('#list').innerHTML = rows.map(({ b, v }) => v
    ? `<button class="row-v" data-v="${v.id}">${badge(b)}<span class="t"><b>${esc(v.name || 'Névtelen kiállító')}</b><small>${esc([v.day === '9' || v.day === '10' ? DAYS[v.day] : '', CATS[v.category], v.headcount ? v.headcount + ' fő' : ''].filter(Boolean).join(' · '))}</small></span>${icon(v.category)}${ring(missing(v))}</button>`
    : `<button class="row-v" data-row-b="${b.id}">${badge(b, 1)}<span class="t"><b>${b.code === 'KIDS' ? 'Gyereksarok, szabad' : 'Szabad hely'}</b><small>Koppints, és írd be, ki lesz itt</small></span></button>`).join('') || `<p class="empty">Nincs találat. Próbálj más nevet vagy szűrőt.</p>`;
}

/* ---------- Átrendezés és csere ---------- */
function drawBar() {
  const bn = $('#banner'), tl = $('#tools');
  $('#app').classList.toggle('editing', edit); $('#app').classList.toggle('picking', !!pick); $('#bEdit').setAttribute('aria-pressed', edit);
  bn.hidden = !pick; if (pick) bn.innerHTML = `<span>Koppints arra a helyre, amivel cserélnéd (${esc(S.booths.find(b => b.id === pick)?.code)})</span><button data-act="unpick">Mégse</button>`;
  tl.hidden = !edit; if (!edit) return;
  const b = S.booths.find(b => b.id === sel), key = b ? b.id : '-';
  if (tl.dataset.k === key && tl.contains(document.activeElement)) return; tl.dataset.k = key;
  tl.innerHTML = b ? `<div class="row"><div class="f"><label for="bc">Hely jele</label><input id="bc" value="${esc(b.code)}" maxlength="6" autocomplete="off"></div>
    <div class="f" style="flex:1.7"><label for="bk">Típus</label><select id="bk">${Object.entries({ nagy: 'Nagy stand', kicsi: 'Kis stand', szemely: 'Személy', zona: 'Zóna' }).map(([k, t]) => `<option value="${k}"${b.kind === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div></div>
    <p class="note">Húzd a helyére, a sárga sarkával méretezd.</p>
    <div class="row"><button class="btn danger" data-act="delbooth" data-sure="Biztos?">Törlés</button><button class="btn" data-act="desel">Vissza</button><button class="btn primary" data-act="done">Kész</button></div>`
    : `<p>Húzd a helyeket az új helyükre. Minden mozdulat azonnal mentődik.</p><div class="row"><button class="btn" data-act="newbooth">${I.plus}Új hely</button><button class="btn primary" data-act="done">Kész</button></div>`;
}
function setEdit(on) { if (!on && sel) cur = sel; edit = on; sel = null; pick = null; $('#tools').dataset.k = ''; draw(); setTimeout(() => goView('egesz'), 460) }
// Új hely: a nézet közepéhez legközelebbi üres foltra kerül, a következő szabad kisbetűvel.
function freePlace(w, h) {
  const r = map.getBoundingClientRect(), hit = (s, m, x, y) => [...document.querySelectorAll(s)].some(p => p[m](new DOMPoint(x, y)));
  const c = view === 'egesz' || edit ? { x: 640, y: 560 } : { x: (r.width / 2 - T.x) / T.k, y: (r.height / 2 - 30 - T.y) / T.k };
  const block = [...S.booths.map(b => [+b.x, +b.y, +b.w, +b.h]), ...pillars.map(([x, y]) => [x - 8, y - 8, 16, 16]), [160, 890, 330, 80], [452, 672, 286, 126]];
  const pts = []; for (let x = 172; x < 1290 - w; x += 12) for (let y = 76; y < 1070 - h; y += 12) pts.push([x, y, Math.hypot(x + w / 2 - c.x, y + h / 2 - c.y)]);
  const ok = ([x, y]) => {
    if (block.some(([a, b, i, j]) => x < a + i + 8 && x + w + 8 > a && y < b + j + 8 && y + h + 8 > b)) return false;
    for (let i = 0; i <= 6; i++) for (let j = 0; j <= 6; j++) { const u = x + w * i / 6, v = y + h * j / 6; if (!hit('.floor', 'isPointInFill', u, v) || hit('.svc', 'isPointInFill', u, v) || hit('.wall', 'isPointInStroke', u, v)) return false }
    return true;
  };
  const p = pts.sort((a, b) => a[2] - b[2]).find(ok); return p ? { x: p[0], y: p[1] } : { x: 330, y: 800 };
}
async function newBooth(t) {
  if (t.disabled) return; t.disabled = true;
  const used = new Set(S.booths.map(b => b.code)), next = [...'abcdefghijklmnopqrstuvwxyz'].find(c => !used.has(c)) || 'ÚJ';
  const r = await run(() => api('booth.save', { patch: { ...freePlace(76, 76), w: 76, h: 76, kind: 'kicsi', code: next } }), `Itt az új hely (${next}), húzd a helyére!`);
  t.disabled = false; if (!r) return; if (!edit) setEdit(true); sel = r.id; draw();
}
const saveBooth = (b, patch) => { Object.assign(b, patch); sync('Mentés…'); draw(); return run(() => api('booth.save', { id: b.id, patch })) };

/* ---------- Érintés a térképen: húzás, csípés, koppintás ---------- */
const P = new Map(); let G = null;
const local = e => { const r = map.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } };
map.addEventListener('pointerdown', e => {
  cancelAnimationFrame(anim); const p = local(e); P.set(e.pointerId, p); try { map.setPointerCapture(e.pointerId) } catch {}
  if (P.size === 2) { const [a, b] = [...P.values()]; if (G?.b) { Object.assign(G.b, G.o); busyDrag = false; drawSpots() } G = { pinch: Math.hypot(a.x - b.x, a.y - b.y), T: { ...T }, c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }; return }
  const el = e.target.closest('[data-b]'), b = el && S.booths.find(b => b.id === el.dataset.b);
  G = { p, T: { ...T }, el, hit: b, moved: false };
  if (edit && b) { G.b = b; G.grip = !!e.target.closest('[data-grip]'); G.o = { x: +b.x, y: +b.y, w: +b.w, h: +b.h } }
});
map.addEventListener('pointermove', e => {
  if (!P.has(e.pointerId) || !G) return; const p = local(e); P.set(e.pointerId, p);
  if (G.pinch) {
    if (P.size < 2) return; const [a, b] = [...P.values()], c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const k = Math.min(3, Math.max(.2, G.T.k * Math.hypot(a.x - b.x, a.y - b.y) / G.pinch)), q = k / G.T.k;
    if (view) { view = ''; drawViews() } return put({ k, x: c.x - (G.c.x - G.T.x) * q, y: c.y - (G.c.y - G.T.y) * q });
  }
  const dx = p.x - G.p.x, dy = p.y - G.p.y; if (!G.moved && Math.hypot(dx, dy) < 8) return; G.moved = true;
  if (G.b) {
    busyDrag = true; sel = G.b.id; const s = v => Math.round(v / 4) * 4, o = G.o;
    if (G.grip) { G.b.w = Math.max(32, s(o.w + dx / T.k)); G.b.h = Math.max(32, s(o.h + dy / T.k)) }
    else { G.b.x = Math.min(1300, Math.max(100, s(o.x + dx / T.k))); G.b.y = Math.min(1080, Math.max(40, s(o.y + dy / T.k))) }
    drawSpots();
  } else { if (view) { view = ''; drawViews() } put({ k: T.k, x: G.T.x + dx, y: G.T.y + dy }) }
});
function up(e) {
  if (!P.delete(e.pointerId) || !G) return; const g = G;
  if (g.pinch) { if (!P.size) G = null; return } G = null;
  if (g.b && g.moved) { busyDrag = false; const { x, y, w, h } = g.b; if (e.type === 'pointercancel') { Object.assign(g.b, g.o); return draw() } return void saveBooth(g.b, { x, y, w, h }) }
  if (!g.moved && e.type === 'pointerup') g.hit ? tap(g.hit) : (edit ? sel = null : cur = null, draw());
}
map.addEventListener('pointerup', up); map.addEventListener('pointercancel', up);
map.addEventListener('wheel', e => { e.preventDefault(); const p = local(e), k = Math.min(3, Math.max(.2, T.k * Math.exp(-e.deltaY * .002))), q = k / T.k; view = ''; drawViews(); put({ k, x: p.x - (p.x - T.x) * q, y: p.y - (p.y - T.y) * q }) }, { passive: false });
map.addEventListener('keydown', e => { const id = e.target.dataset?.b; if (id && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); tap(S.booths.find(b => b.id === id)) } });
function tap(b) {
  if (edit) { sel = b.id; return draw() }
  burst(b);
  if (pick) { const a = pick; pick = null; if (a === b.id) return draw(); return void run(() => api('booth.swap', { a, b: b.id }), 'Kicserélve!').then(draw) }
  if (b.kind === 'zona') return toast('Ez egy zóna, nem kiállítóhely.');
  openBooth(b);
}
function burst(b) {
  if (calm) return; const fx = $('#fx'), cx = +b.x + b.w / 2, cy = +b.y + b.h / 2;
  for (let i = 0; i < 9; i++) {
    const h = document.createElementNS('http://www.w3.org/2000/svg', 'path'); h.setAttribute('d', 'M0 6C-9-1-5-8 0-3 5-8 9-1 0 6z'); h.setAttribute('fill', ['#ff2f9e', '#ffb3dc', '#fff', '#e4007c'][i % 4]); fx.append(h);
    const a = i / 9 * 6.28 + Math.random() * .5, d = 60 + Math.random() * 45, s = 1.4 + Math.random() * 1.5;
    h.animate([{ transform: `translate(${cx}px,${cy}px) scale(.2)`, opacity: 1 }, { transform: `translate(${cx + Math.cos(a) * d}px,${cy + Math.sin(a) * d - 20}px) scale(${s}) rotate(${a * 30}deg)`, opacity: 0 }], { duration: 750, easing: 'cubic-bezier(.1,.7,.3,1)' }).onfinish = () => h.remove();
  }
}

/* ---------- Adatlap ---------- */
const chev = '<svg class="cv" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const I = { doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/></svg>', id: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3z"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16c.5-2 5.5-2 6 0M14.5 10H18M14.5 14H18"/></svg>', pen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-5L16 4l4 4L9 19zM13 7l4 4"/></svg>', plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>', tel: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3C10 20.5 3.5 14 3 6a3 3 0 0 1 3-3z"/></svg>', x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>', swap: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h15l-4-4M20 16H5l4 4"/></svg>' };
let sections = new Set(['alap']), back = null;
function openBooth(b, vid) { cur = b?.id; drawSpots(); back = document.activeElement; open = { type: 'booth', b: b?.id, v: vid || at(b).filter(inDay)[0]?.id || at(b)[0]?.id }; sections = new Set(['alap']); drawSheet(); show() }
function show() { const s = $('#sheet'); s.inert = false; s.classList.add('on'); $('#scrim').classList.add('on'); $('#app').inert = true; s.focus({ preventScroll: true }); s.classList.remove('go'); requestAnimationFrame(() => s.classList.add('go')) }
function close() { if (!open) return; document.activeElement?.blur?.(); open = null; const s = $('#sheet'); s.style.transform = ''; s.classList.remove('on'); s.inert = true; $('#scrim').classList.remove('on'); $('#app').inert = false; if (pend.size) flush(); back?.isConnected && back.focus?.({ preventScroll: true }); draw() }
const inp = (id, label, val, o = '') => `<div class="f"><label for="${id}">${label}</label><input id="${id}" value="${esc(val)}" ${o}></div>`;
const seg = (name, cur, opts) => `<div class="seg" role="group">${opts.map(([k, t]) => `<button data-set="${name}" data-val="${k}" aria-pressed="${cur === k}">${t}</button>`).join('')}</div>`;
const sec = (k, ic, title, info, body) => `<details data-sec="${k}"${sections.has(k) ? ' open' : ''}><summary>${ic}${title}<em>${info}</em>${chev}</summary><div class="db">${body}</div></details>`;

function hint(k, v) {
  if (!v) return ''; const r = k === 'cnp' ? cnpOk(v) : k === 'cui' ? cuiOk(v) : k === 'iban' ? ibanOk(v) : null;
  if (k === 'ci_lejarat') { const m = v.match(/(\d{2})\.(\d{2})\.(\d{4})/); if (m && new Date(+m[3], m[2] - 1, +m[1], 23) < new Date(2027, 0, 9)) return '<span class="hint">Figyelem: a rendezvény napján már lejárt.</span>' }
  return r === null ? '' : r ? '<span class="hint good">Ellenőrizve, a szám helyes.</span>' : '<span class="hint">Ez a szám nem stimmel, nézd meg még egyszer.</span>';
}
function field(v, k, label = F[k]) {
  const cur = v.fields[k] || '', sug = [...new Set(docsOf(v.id).map(d => d.extracted?.fields?.[k]).filter(x => x && x !== cur))];
  const num = ['cnp', 'ci_numar'].includes(k) ? 'inputmode="numeric"' : '';
  return `<div class="f"><label for="f_${k}">${label}</label><input id="f_${k}" data-f="${k}" value="${esc(cur)}" ${num} autocomplete="off"><span data-hint="${k}">${hint(k, cur)}</span>${sug.map(s => `<button class="sug" data-sug="${k}" data-val="${esc(s)}">A dokumentumon ez áll: ${esc(s)}. Átveszem</button>`).join('')}</div>`;
}
function docCard(d) {
  const w = working.get(d.id), n = Object.keys(d.extracted?.fields || {}).length;
  const st = w || (d.status === 'kesz' ? `${n} adat kiolvasva. Nézd át a szerződésadatoknál!` : d.status === 'nincs_adat' ? 'Nem találtam benne adatot. Élesebb fotóval jobban megy, vagy írd be kézzel.' : 'Feltöltve, még nincs kiolvasva.');
  return `<div class="doc"><div><b>${DK[d.kind]}</b><small>${esc(d.name)}</small><small>${esc(st)}</small></div>${w ? '<div class="scan"><i></i></div>' : `<div class="acts"><button class="btn" data-doc="open" data-id="${d.id}">Megnyitás</button><button class="btn" data-doc="read" data-id="${d.id}">Újraolvasás</button><button class="btn danger" data-doc="del" data-id="${d.id}" data-sure="Végleg törlöd?">Törlés</button></div>`}</div>`;
}
const upBtn = (kind, ic, t, s, cls = '') => `<label class="${cls}">${ic}<span>${t}</span><small>${s}</small><input class="vh" type="file" accept="image/*,application/pdf" data-up="${kind}"></label>`;

function drawSheet() {
  const el = $('#sheet'), scroll = el.querySelector('.sh-b')?.scrollTop || 0;
  if (open.type === 'history') return;
  const b = S.booths.find(b => b.id === open.b), list = b ? at(b) : S.vendors.filter(v => v.id === open.v), v = list.find(x => x.id === open.v) || list[0];
  if (!b && !v) return close(); open.v = v?.id;
  const head = (t, s) => `<div class="sh-h">${badge(b, !v)}<h2 id="sheetTitle">${esc(t)}<small>${s}</small></h2><button class="ib" data-act="close" aria-label="Bezárás">${I.x}</button></div>`;
  if (!v) {
    const lost = S.vendors.filter(v => !boothOf(v));
    el.innerHTML = head(b.code === 'KIDS' ? 'Gyereksarok' : 'Szabad hely', 'Ki lesz itt?') + `<div class="sh-b"><form id="newV" class="db" style="padding:0">${inp('nv', 'Kiállító neve', '', 'required autocomplete="off" placeholder="Pl. virágkötészet"')}<button class="btn primary">${I.plus}Hozzáadás</button></form>
      ${lost.length ? `<p class="note">Vagy tedd ide valamelyik hely nélküli kiállítót:</p>${lost.map(x => `<button class="btn line" data-here="${x.id}">${esc(x.name || 'Névtelen')}</button>`).join('')}` : ''}
      <button class="btn" data-act="pick">${I.swap}Csere másik hellyel</button></div>`; return;
  }
  const m = missing(v), ds = docsOf(v.id), pt = v.party_type;
  el.innerHTML = head(v.name || 'Névtelen kiállító', icon(v.category) + esc(CATS[v.category])) + `<div class="sh-b">
  ${b ? `<div class="seg">${list.length > 1 ? list.map(x => `<button data-tab="${x.id}" aria-pressed="${x.id === v.id}">${esc((x.day === '9' || x.day === '10' ? x.day + '.: ' : '') + (x.name || 'Névtelen'))}</button>`).join('') : ''}<button data-act="add">${list.length > 1 ? '+ Még egy' : '+ Még egy kiállító erre a helyre'}</button></div>` : '<p class="note">Ennek a kiállítónak még nincs helye. Koppints egy szabad helyre a térképen, és onnan add hozzá.</p>'}
  ${sec('alap', icon(v.category), 'Kiállító', v.headcount ? v.headcount + ' fő' : '', `
    ${inp('v_name', 'Név', v.name, 'data-p="name" autocomplete="off"')}
    <div class="f"><label for="v_cat">Mivel foglalkozik</label><select id="v_cat" data-p="category">${Object.entries(CATS).map(([k, t]) => `<option value="${k}"${v.category === k ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="f"><span class="l">Melyik nap lesz itt</span>${seg('day', v.day, [['9', 'Jan. 9.'], ['10', 'Jan. 10.'], ['mind', 'Mindkettő']])}</div>
    <div class="f"><label for="v_hc">Hány személy lesz ott</label><div class="step"><button data-step="-1" aria-label="Eggyel kevesebb">−</button><input id="v_hc" data-p="headcount" inputmode="numeric" value="${v.headcount ?? ''}" placeholder="?"><button data-step="1" aria-label="Eggyel több">+</button></div></div>
    <div class="f"><label for="v_pr">Mit fog bemutatni</label><textarea id="v_pr" data-p="presents">${esc(v.presents)}</textarea></div>
    <div class="f"><label for="v_ph">Telefonszám</label><div class="with"><input id="v_ph" data-p="phone" type="tel" value="${esc(v.phone)}" autocomplete="off">${v.phone ? `<a class="btn primary" href="tel:${esc(v.phone.replace(/[^+\d]/g, ''))}" aria-label="Hívás">${I.tel}</a>` : ''}</div></div>
    ${inp('v_em', 'E-mail', v.email, 'data-p="email" type="email" autocomplete="off"')}
    <div class="f"><label for="v_no">Megjegyzés</label><textarea id="v_no" data-p="notes">${esc(v.notes)}</textarea></div>`)}
  ${sec('doc', I.id, 'Dokumentumok', ds.length ? ds.length + ' db' : 'nincs még', `
    <div class="f"><span class="l">Milyen formában állít ki</span>${seg('party_type', pt, [['ceg', 'Cég, PFA, II'], ['maganszemely', 'Magánszemély']])}</div>
    <div class="up">${upBtn('ceg', I.doc, 'Cégbizonyítvány', 'certificat, fotó vagy PDF')}${upBtn('szemelyi', I.id, 'Személyi (buletin)', 'fotó vagy PDF')}${upBtn('egyeb', I.plus, 'Egyéb dokumentum', '', 'wide')}</div>
    ${[...working].filter(([k, w]) => w.vendor === v.id).map(([, w]) => `<div class="doc"><b>${esc(w.name)}</b><small>Feltöltés…</small><div class="scan"><i></i></div></div>`).join('')}${ds.map(docCard).join('')}`)}
  ${sec('szer', I.pen, 'Szerződésadatok', m.left.length ? `${m.done} / ${m.n}` : 'kész', `
    <p class="note" id="left">${leftText(m)}</p>
    ${pt !== 'maganszemely' ? FIRM.map(k => field(v, k)).join('') : ''}
    ${field(v, 'szemely_nev', pt === 'maganszemely' ? 'Teljes név' : 'Képviselő neve')}${pt !== 'maganszemely' ? field(v, 'kepviselo_tisztseg') : ''}${field(v, 'cnp')}
    <div class="two">${field(v, 'ci_serie')}${field(v, 'ci_numar')}</div>${field(v, 'ci_kiallito')}<div class="two">${field(v, 'ci_kiallitas')}${field(v, 'ci_lejarat')}</div>${field(v, 'lakcim')}${BANK.map(k => field(v, k)).join('')}`)}
  ${b ? `<button class="btn" data-act="pick">${I.swap}Csere másik hellyel</button><button class="btn line" data-act="unseat">Levétel erről a helyről</button>` : ''}
  <button class="btn danger" data-act="delv" data-sure="Biztosan törlöd?">Kiállító törlése</button></div>`;
  el.querySelector('.sh-b').scrollTop = scroll;
}
const leftText = m => m.left.length ? 'Még hiányzik: ' + esc(m.left.join(', ')) + '.' : 'Minden megvan a szerződéshez.';
const curV = () => S.vendors.find(v => v.id === open?.v);

const sheet = $('#sheet');
sheet.addEventListener('toggle', e => { const k = e.target.dataset?.sec; if (k) e.target.open ? sections.add(k) : sections.delete(k) }, true);
sheet.addEventListener('input', e => {
  const t = e.target, v = curV(); if (!v) return;
  if (t.dataset.p === 'headcount') { const n = t.value.replace(/\D/g, '').slice(0, 3); t.value = n; save(v.id, { headcount: n ? +n : null }) }
  else if (t.dataset.p) { save(v.id, { [t.dataset.p]: t.value }); if (t.dataset.p === 'name') sheet.querySelector('h2').firstChild.textContent = t.value || 'Névtelen kiállító' }
  else if (t.dataset.f) { save(v.id, {}, { [t.dataset.f]: t.value.trim() }); sheet.querySelector(`[data-hint="${t.dataset.f}"]`).innerHTML = hint(t.dataset.f, t.value.trim()) }
  const l = $('#left'); if (l) l.innerHTML = leftText(missing(v));
});
sheet.addEventListener('change', e => {
  const t = e.target, v = curV();
  if (t.dataset.up && t.files[0]) { upload(v, t.dataset.up, t.files[0]); t.value = '' }
  if (t.dataset.p === 'category') { t.blur(); drawSheet(); sheet.classList.remove('go'); requestAnimationFrame(() => sheet.classList.add('go')) }
});
sheet.addEventListener('submit', async e => {
  e.preventDefault(); const name = $('#nv').value.trim(); if (!name) return; e.submitter && (e.submitter.disabled = true); document.activeElement.blur();
  const r = await run(() => api('vendor.save', { patch: { name, booth_id: open.b, day: day || '' } }), 'Hozzáadva!'); if (open) { if (r) open.v = r.id; drawSheet() }
});
// Végleges művelethez két koppintás kell
function sure(t) { if (!t.dataset.sure || t.classList.contains('sure')) return true; const o = t.textContent; t.textContent = t.dataset.sure; t.classList.add('sure'); setTimeout(() => { if (t.isConnected) { t.textContent = o; t.classList.remove('sure') } }, 3500); return false }

sheet.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset, v = curV();
  if (d.act === 'close') return close();
  if (d.tab) { open.v = d.tab; return drawSheet() }
  if (d.set) { save(v.id, { [d.set]: d.val === v[d.set] && d.set === 'day' ? '' : d.val }, {}, 50); return drawSheet() }
  if (d.step) { save(v.id, { headcount: Math.min(999, Math.max(0, (v.headcount || 0) + +d.step)) }); $('#v_hc').value = v.headcount; return }
  if (d.sug) { save(v.id, {}, { [d.sug]: d.val }, 50); return drawSheet() }
  if (d.here) { await flush(); await run(() => api('vendor.save', { id: d.here, patch: { booth_id: open.b } }), 'A helyére került!'); if (open) { open.v = d.here; drawSheet() } return }
  if (d.act === 'add') { const r = await run(() => api('vendor.save', { patch: { name: '', booth_id: open.b } })); if (r && open) { open.v = r.id; drawSheet(); $('#v_name')?.focus() } return }
  if (d.act === 'pick') { const id = open.b; close(); pick = id; goView('egesz'); return draw() }
  if (d.act === 'unseat') { save(v.id, { booth_id: null }, {}, 0); close(); return toast('Levéve. A „Hely nélkül” szűrőnél találod.') }
  if (d.act === 'delv') { if (!sure(t)) return; pend.delete(v.id); close(); return void run(() => api('vendor.delete', { id: v.id }), 'Törölve. Az előzményekből visszahozható.') }
  if (d.restore) { t.disabled = true; await run(() => undo(hist.find(h => h.id === +d.restore)), 'Visszavonva!'); return void drawHistory() }
  if (d.doc === 'open') { const w = window.open('', '_blank'); try { const r = await api('doc.url', { id: d.id }); if (w) { w.opener = null; w.location = r.url } else location.href = r.url } catch (x) { w?.close(); toast(x.message) } return }
  if (d.doc === 'del') { if (sure(t)) await run(() => api('doc.delete', { id: d.id }), 'Dokumentum törölve.'); if (open && t.classList.contains('sure')) drawSheet(); return }
  if (d.doc === 'read') { const doc = S.documents.find(x => x.id === d.id); return void readDoc(doc) }
});
// Lehúzással is bezárható
let sy = null; sheet.addEventListener('pointerdown', e => { if (e.target.closest('.sh-h') && !e.target.closest('button')) { sy = e.clientY; sheet.setPointerCapture(e.pointerId) } });
sheet.addEventListener('pointermove', e => { if (sy !== null) { sheet.style.transition = 'none'; sheet.style.transform = `translateY(${Math.max(0, e.clientY - sy)}px)` } });
const sEnd = e => { if (sy === null) return; const d = e.clientY - sy; sy = null; sheet.style.transition = ''; sheet.style.transform = ''; if (d > 110) close() };
sheet.addEventListener('pointerup', sEnd); sheet.addEventListener('pointercancel', sEnd);
$('#scrim').addEventListener('click', close);
addEventListener('keydown', e => { if (e.key === 'Escape') open ? close() : pick ? (pick = null, draw()) : edit && setEdit(false) });

/* ---------- Dokumentum: eredeti feltöltése, majd kiolvasás ---------- */
const redraw = () => { if (open?.type === 'booth') { const a = document.activeElement; if (!(sheet.contains(a) && /INPUT|TEXTAREA/.test(a.tagName))) drawSheet() } };
async function upload(v, kind, file) {
  const mime = file.type || (/\.pdf$/i.test(file.name) ? 'application/pdf' : /\.hei[cf]$/i.test(file.name) ? 'image/heic' : ''), tmp = 'up' + Math.random();
  working.set(tmp, { vendor: v.id, name: file.name }); sections.add('doc'); redraw();
  try {
    if (kind === 'ceg' && v.party_type !== 'ceg') save(v.id, { party_type: 'ceg' }, {}, 0);
    const s = await api('doc.start', { vendor_id: v.id, kind, name: file.name, mime, size: file.size });
    const r = await fetch(s.url, { method: 'PUT', headers: { 'content-type': mime }, body: file }).catch(() => null);
    if (!r?.ok) throw new Error('A feltöltés nem sikerült, próbáld újra.');
    await api('doc.finish', { id: s.id }); working.delete(tmp); await refresh();
    if (kind === 'egyeb') { toast('Dokumentum elmentve.'); return redraw() }
    await readDoc({ id: s.id, kind, mime, vendor_id: v.id }, file);
  } catch (e) { working.delete(tmp); toast(e.message); redraw() }
}
async function shrink(blob, max = 2200) {
  const im = await createImageBitmap(blob, { imageOrientation: 'from-image' }), q = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
  c.width = im.width * q; c.height = im.height * q; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return c;
}
async function readDoc(doc, file) {
  const say = m => { working.set(doc.id, m); redraw() }; say('Adatok kiolvasása a háttérben…');
  try {
    if (!file) { const { url } = await api('doc.url', { id: doc.id }); file = await (await fetch(url)).blob() }
    const pdf = doc.mime === 'application/pdf', canvas = pdf ? null : await shrink(file).catch(() => null);
    let r = await api('doc.extract', { id: doc.id, image: canvas?.toDataURL('image/jpeg', .86).split(',')[1] });
    if (r.mode === 'local') { const src = pdf ? file : await shrink(file, 3000); r = await api('doc.extracted', { id: doc.id, fields: await ocr(src, pdf, say, doc.kind) }) }
    working.delete(doc.id); await refresh(); if (r.found) sections.add('szer');
    toast(r.found ? `${r.found} adatot kiolvastam. Nézd át őket!` : 'Elmentve, de adatot nem tudtam kiolvasni belőle.');
  } catch (e) { console.error(e); working.delete(doc.id); toast('A dokumentum el van mentve, de a kiolvasás nem sikerült.'); refresh().catch(() => {}) }
  redraw();
}
const CDN = 'https://cdn.jsdelivr.net/npm/';
async function ocr(src, pdf, say, kind) {
  const pages = []; let text = '';
  if (pdf) {
    const P = await import(CDN + 'pdfjs-dist@6.5.438/build/pdf.min.mjs'); P.GlobalWorkerOptions.workerSrc = CDN + 'pdfjs-dist@6.5.438/build/pdf.worker.min.mjs';
    const d = await P.getDocument({ data: await src.arrayBuffer() }).promise;
    for (let i = 1; i <= Math.min(4, d.numPages); i++) {
      const p = await d.getPage(i), tc = await p.getTextContent(); text += tc.items.map(x => x.str + (x.hasEOL ? '\n' : ' ')).join('') + '\n';
      const vp = p.getViewport({ scale: 2.2 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; pages.push([p, c, vp]);
    }
    if (text.replace(/\s/g, '').length > 80) return { ...parseDoc(text, kind), ...idSheet(text) };
    for (const [p, c, viewport] of pages) await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport }).promise;
  }
  say('Szöveg felismerése… ez akár fél percig is tarthat');
  const T = (await import(CDN + 'tesseract.js@7.0.0/dist/tesseract.esm.min.js')).default, w = await T.createWorker(kind === 'ceg' ? 'ron' : ['ron', 'hun']), mk = (a, b) => Object.assign(document.createElement('canvas'), { width: a, height: b }), out = {};
  try { for (const c of pdf ? pages.map(p => p[1]) : [src]) for (const [k, v] of Object.entries(await (kind === 'ceg' ? readFirm : readId)(c, w, mk, m => say(m + ' Ez akár egy percig is tarthat.')))) out[k] ??= v } finally { await w.terminate() }
  return out;
}

/* ---------- Előzmények ---------- */
const VL = { booth_id: 'hely', name: 'név', category: 'kategória', headcount: 'létszám', presents: 'mit mutat be', phone: 'telefonszám', email: 'e-mail', notes: 'megjegyzés', party_type: 'cég / magánszemély', day: 'nap', fields: 'szerződésadatok' };
function tell(h) {
  const o = h.after || h.before, b = h.before || {}, a = h.after || {};
  if (h.entity === 'documents') return [`${DK[o.kind]} ${h.action === 'delete' ? 'törölve' : h.action === 'insert' ? 'feltöltve' : 'feldolgozva'}`, o.name];
  if (h.entity === 'booths') return h.action === 'insert' ? [`${o.code} hely létrehozva`] : a.deleted_at && !b.deleted_at ? [`${o.code} hely törölve`] : b.deleted_at && !a.deleted_at ? [`${o.code} hely visszahozva`] : a.x !== b.x || a.y !== b.y ? [`${o.code} hely elmozdítva`] : [`${o.code} hely módosítva`];
  const n = o.name || 'Névtelen kiállító'; if (h.action === 'insert') return [`${n} hozzáadva`]; if (a.deleted_at && !b.deleted_at) return [`${n} törölve`]; if (b.deleted_at && !a.deleted_at) return [`${n} visszahozva`];
  return [`${n} módosítva`, Object.keys(VL).filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(k => VL[k]).join(', ')];
}
async function openHistory() { back = document.activeElement; open = { type: 'history' }; sheet.innerHTML = `<div class="sh-h"><h2 id="sheetTitle">Mentések<small>Minden változás itt marad, és visszaállítható</small></h2><button class="ib" data-act="close" aria-label="Bezárás">${I.x}</button></div><div class="sh-b"><div id="hl"><p class="empty">Betöltés…</p></div></div>`; show(); drawHistory() }
let hist = [];
// Csak azt állítja vissza, amit az adott lépés módosított; a későbbi beírások megmaradnak.
function undo(h) {
  const b = h.before, a = h.after; if (!b || !a || b.deleted_at !== a.deleted_at) return api('history.restore', { id: h.id });
  const diff = (x, y) => Object.keys({ ...x, ...y }).filter(k => JSON.stringify(x[k]) !== JSON.stringify(y[k]));
  const patch = Object.fromEntries(diff(b, a).filter(k => !['fields', 'updated_at', 'updated_by'].includes(k)).map(k => [k, b[k]]));
  if (h.entity === 'booths') return api('booth.save', { id: h.entity_id, patch });
  return api('vendor.save', { id: h.entity_id, patch, fields: Object.fromEntries(diff(b.fields, a.fields).map(k => [k, b.fields[k] ?? ''])) });
}
async function drawHistory() {
  try {
    const hs = hist = (await api('history.list')).filter(h => h.actor !== 'Kezdő adat' && !(h.entity === 'documents' && h.action === 'update')); if (open?.type !== 'history') return;
    $('#hl').innerHTML = hs.map(h => { const [t, s] = tell(h); return `<div class="h-row"><div><b>${esc(t)}</b>${s ? `<small>${esc(s)}</small>` : ''}<small>${esc(h.actor)}, ${when(h.at)}</small></div>${h.entity === 'documents' ? '' : `<button class="btn" data-restore="${h.id}">Visszavonás</button>`}</div>` }).join('') || '<p class="empty">Még nem módosítottatok semmit.</p>';
  } catch (e) { toast(e.message) }
}

/* ---------- Gombok a főképernyőn ---------- */
$('#app').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return; const d = t.dataset;
  if (d.view) return goView(d.view); if (d.day !== undefined) { day = d.day; return draw() } if (d.filter) { filter = d.filter; return drawList() }
  if (d.v) { const v = S.vendors.find(v => v.id === d.v), b = boothOf(v); if (b) { flyTo(b); burst(b) } t.classList.add('go'); return void setTimeout(() => b ? openBooth(b, v.id) : (back = t, open = { type: 'booth', v: v.id }, sections = new Set(['alap']), drawSheet(), show()), calm ? 0 : 260) }
  if (d.rowB) { const b = S.booths.find(b => b.id === d.rowB); flyTo(b); return openBooth(b) }
  if (t.id === 'logo') return goView('egesz'); if (t.id === 'bHist') return void openHistory(); if (t.id === 'bEdit') return setEdit(!edit); if (t.id === 'bPlus') return void newBooth(t);
  const b = S.booths.find(b => b.id === sel);
  ({ unpick() { pick = null; draw() }, done() { setEdit(false) }, desel() { sel = null; draw() },
    newbooth() { return newBooth(t) },
    async delbooth() { if (!sure(t)) return; sel = cur = null; await run(() => api('booth.delete', { id: b.id }), 'Hely törölve. Az előzményekből visszahozható.'); draw() } })[d.act]?.();
});
$('#tools').addEventListener('change', e => { const b = S.booths.find(b => b.id === sel); if (!b) return; if (e.target.id === 'bc' && e.target.value.trim()) saveBooth(b, { code: e.target.value.trim() }); if (e.target.id === 'bk') saveBooth(b, { kind: e.target.value }) });
$('#q').addEventListener('input', drawList);
let rs; new ResizeObserver(() => { clearTimeout(rs); rs = setTimeout(() => view && fit(BOX[view], 250), 120) }).observe(map);

/* ---------- Élő frissítés és új verzió ---------- */
async function poll() {
  if (!document.hidden && code && !busyDrag && !pend.size) { try { await refresh() } catch (e) { if (e.status === 401) return logout('Ez a belépőkód már nem érvényes.'); sync(e.status ? e.message : 'Nincs internet, várok…') } }
  setTimeout(poll, 4000);
}
async function checkVersion() {
  if (document.hidden) return;
  try {
    const { v } = await (await fetch('version.json?' + Date.now(), { cache: 'no-store' })).json(), last = +sessionStorage.getItem('huha-up' + v) || 0;
    if (v !== VERSION && !open && !edit && !pick && !pend.size && !working.size && !busyDrag && Date.now() - last > 3e5) {
      // A böngésző gyorsítótárát is frissíti, hogy ne keveredjen régi és új fájl
      const got = await Promise.all([location.pathname + location.search, 'style.css', 'app.js', 'icons.js', 'parse.js', 'olvaso.js'].map(u => fetch(u, { cache: 'reload' }).then(async r => (await r.text(), r.ok))));
      if (got.every(Boolean) && !open && !pend.size && !working.size) { sessionStorage.setItem('huha-up' + v, Date.now()); location.reload() }
    }
  } catch {}
}
setInterval(checkVersion, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && code) { refresh().catch(() => {}); checkVersion() } else if (pend.size) flush() });

/* ---------- Belépés ---------- */
function logout(m) { store.set('huha-code', null); code = ''; $('#app').hidden = true; $('#login').hidden = false; $('#loginErr').textContent = m || '' }
async function enter(c) {
  code = c.trim().toUpperCase(); await api('login'); store.set('huha-code', code);
  $('#login').hidden = true; $('#app').hidden = false; drawViews(); $('#spots').classList.add('intro'); await refresh(); fit(BOX.egesz, 0);
  setTimeout(() => $('#spots').classList.remove('intro'), 1800); setTimeout(poll, 4000); checkVersion();
}
$('#loginForm').addEventListener('submit', async e => { e.preventDefault(); $('#loginErr').textContent = ''; const b = e.submitter; b && (b.disabled = true); try { await enter($('#code').value) } catch (x) { logout(x.message) } finally { b && (b.disabled = false) } });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
(async () => {
  const c = new URLSearchParams(location.hash.slice(1)).get('k') || store.get('huha-code'); if (!c) return logout();
  for (;;) try { return await enter(c) } catch (e) { if (e.status === 401) return logout(e.message); $('#login').hidden = true; $('#app').hidden = false; sync('Nincs kapcsolat, újrapróbálom…'); await new Promise(r => setTimeout(r, 3000)) }
})();
