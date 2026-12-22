// Правила без ИИ: разбор силлабуса, проверки полноты, поиск фрагментов, сверка черновика с источниками.
import zlib from 'node:zlib';

const norm = s => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"“”]/g, '').replace(/\s+/g, ' ').trim();
export const plural = (n, a, b, c) => { const x = n % 10, y = n % 100; return x === 1 && y !== 11 ? a : x >= 2 && x <= 4 && (y < 10 || y >= 20) ? b : c; };

/* ---------- Текст из .docx ---------- */
export function docxText(buf) {
  let e = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('это не файл .docx или он повреждён');
  let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n > 0; n--) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), off = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + nl) === 'word/document.xml') {
      const s = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), d = buf.subarray(s, s + size);
      const xml = (method ? zlib.inflateRawSync(d, { maxOutputLength: 60e6 }) : d).toString('utf8');
      const dec = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, c) => String.fromCodePoint(+c)).replace(/&amp;/g, '&');
      return xml.split('</w:p>').map(par => [...par.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br)\b[^>]*\/>/g)].map(m => m[1] !== undefined ? dec(m[1]) : m[2] === 'tab' ? '\t' : '\n').join('')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
    }
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  throw new Error('в файле не найден текст');
}

/* ---------- Силлабус ---------- */
/* «Цель: цель, цели» → [{name, syn}] */
export function sectionList(cfg) {
  return String(cfg || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const i = l.indexOf(':'), name = (i < 0 ? l : l.slice(0, i)).trim();
    return { name, syn: [...new Set([name, ...(i < 0 ? [] : l.slice(i + 1).split(','))].map(norm).filter(Boolean))].sort((a, b) => b.length - a.length) };
  });
}
const codeRe = code => { const m = /^([^\d]*?)[\s.-]*(\d+(?:\.\d+)*)$/.exec(norm(code)); const e = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); return m ? new RegExp(`(?<![а-яa-z\\d])${e(m[1].trim())}[\\s.-]*${e(m[2])}(?![\\d])(?!\\.\\d)`) : new RegExp(`(?<![а-яa-z\\d])${e(norm(code))}(?![а-яa-z\\d])`); };

export function parseSyllabus(text, { sections, disciplines, outcomes, fileName = '' }) {
  const parts = new Map(sections.map(s => [s.name, []]));
  let cur = null;
  for (const raw of text.split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const body = line.replace(/^[\d.\s)IVXivx–—-]+(?=[^\d.\s)])/, ''), n = norm(body);
    let hit = null;
    for (const s of sections) for (const w of s.syn) if (n.startsWith(w) && !/[а-яa-z]/.test(n[w.length] || '') && (body.length <= 90 || /^[^:]{0,40}:/.test(body)) && (!hit || w.length > hit.w.length)) hit = { s, w };
    if (hit) { cur = hit.s.name; const c = body.indexOf(':'); if (c > 0) parts.get(cur).push(body.slice(c + 1)); }
    else if (cur) parts.get(cur).push(line);
  }
  const found = {};
  for (const [k, v] of parts) found[k] = v.join(' ').replace(/[_.…\s]{3,}/g, ' ').replace(/[^\p{L}]/gu, '').length >= 30;
  const head = text.slice(0, 4000), hn = norm(head), fn = norm(fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
  // Дисциплина: название рядом со словом «дисциплина», иначе самое раннее в документе; из совпавших в одном месте — самое длинное.
  let disc = null;
  for (const src of [hn, fn]) {
    let best = null;
    for (const d of disciplines) {
      const nm = norm(d.name); if (nm.length < 4) continue;
      for (let i = src.indexOf(nm); i >= 0; i = src.indexOf(nm, i + 1)) {
        if (/[а-яa-z]/.test(src[i - 1] || '') || /[а-яa-z]/.test(src[i + nm.length] || '')) continue;
        const near = /(дисциплин|пән|курса?|предмет)[^а-яa-z]{0,6}$/.test(src.slice(0, i)) || /дисциплин|пән/.test(src.slice(Math.max(0, i - 40), i)), c = { d, near, i, n: nm.length };
        if (!best || (c.near !== best.near ? c.near : c.i !== best.i ? c.i < best.i : c.n > best.n)) best = c;
      }
    }
    if (best) disc = best.d;
    if (!disc) for (const d of disciplines) { const c = norm(d.code); if (c.length > 3 && src.includes(c)) disc = d; }
    if (disc) break;
  }
  const y = /(20\d\d)\s*[-–—/]\s*(?:20)?\d\d(?!\d)/.exec(head), ys = [...head.matchAll(/(?<!\d)(20[1-4]\d)(?!\d)/g)].map(m => +m[1]);
  const cr = /(?<!\d)(\d{1,2})\s*(?:академическ\S*\s+)?(?:кредит|ects)/i.exec(head) || /(?:кредит|ects)[^\d]{0,30}(\d{1,2})(?!\d)/i.exec(head);
  const hr = /(?:всего|общее\s+количество)\s*(?:часов)?[^\d]{0,20}(\d{2,3})(?!\d)/i.exec(head) || /(?<!\d)(\d{2,3})\s*(?:академическ\S*\s+)?час/i.exec(head), tn = norm(text);
  return { discId: disc ? disc.id : null, year: y ? +y[1] : ys.length ? Math.max(...ys) : null, credits: cr ? +cr[1] : null, hours: hr ? +hr[1] : null, sections: found, outcomes: outcomes.filter(o => codeRe(o.code).test(tn)).map(o => o.id) };
}

/* ---------- Проверки полноты ---------- */
/* Каждая проверка — отдельная единица: выполнена или нет. Процент готовности = выполненные / все. */
export function runChecks(d, opt) {
  const out = [], add = (group, key, ok, text, tab) => out.push({ group, key: group + ':' + key, ok: !!ok, text: ok ? '' : text, tab });
  const y = opt.today.getMonth() >= 7 ? opt.today.getFullYear() : opt.today.getFullYear() - 1;      // учебный год начинается в сентябре, силлабусы готовят в августе
  const bySyl = new Map(d.syllabi.filter(s => s.disc_id).map(s => [s.disc_id, s])), linked = new Set(d.links.map(l => l.disc_id)), covered = new Set(d.links.map(l => l.outcome_id));
  const nm = x => `«${x.name}»${x.semester ? `, ${x.semester} сем.` : ''}`;
  if (!d.disciplines.length) add('plan', 'empty', false, 'Учебный план не загружен', 'plan');
  if (!d.outcomes.length) add('cover', 'empty', false, 'Результаты обучения программы не внесены', 'matrix');
  for (const x of d.disciplines) {
    const s = bySyl.get(x.id);
    add('syl', x.id, s, `${nm(x)}: силлабус не загружен`, 'syllabi');
    if (d.outcomes.length) add('link', x.id, linked.has(x.id), `${nm(x)}: нет связи с результатами обучения`, 'matrix');
    if (!x.credits) add('hours', x.id, false, `${nm(x)}: в плане не указаны кредиты`, 'plan');
    else if (x.hours) add('hours', x.id, Math.abs(x.credits * opt.hoursPerCredit - x.hours) < 0.01, `${nm(x)}: ${x.credits} кр. × ${opt.hoursPerCredit} = ${x.credits * opt.hoursPerCredit} ч, а в плане ${x.hours} ч`, 'plan');
    if (!s) continue;
    const empty = opt.sections.filter(k => !s.parsed.sections[k]);
    add('sect', x.id, !empty.length, `${nm(x)}: в силлабусе нет или пусто: ${empty.join(', ')}`, 'syllabi');
    const diff = [];
    if (s.parsed.credits && x.credits && s.parsed.credits !== x.credits) diff.push(`кредитов ${s.parsed.credits} вместо ${x.credits}`);
    if (s.parsed.hours && x.hours && s.parsed.hours !== x.hours) diff.push(`часов ${s.parsed.hours} вместо ${x.hours}`);
    if (s.parsed.credits || s.parsed.hours) add('match', x.id, !diff.length, `${nm(x)}: силлабус расходится с планом — ${diff.join(', ')}`, 'syllabi');
    add('fresh', x.id, s.parsed.year && s.parsed.year >= y - opt.syllabusYears, `${nm(x)}: ${s.parsed.year ? `силлабус ${s.parsed.year} года, нужен не старше ${y - opt.syllabusYears}` : 'в силлабусе не найден учебный год'}`, 'syllabi');
    add('seen', x.id, s.checked, `${nm(x)}: разбор силлабуса не подтверждён человеком`, 'syllabi');
  }
  for (const o of d.outcomes) add('cover', o.id, covered.has(o.id), `${o.code}: не формируется ни одной дисциплиной`, 'matrix');
  if (d.program.credits && d.disciplines.length) { const s = d.disciplines.reduce((n, x) => n + (x.credits || 0), 0); add('plan', 'sum', s === d.program.credits, `Сумма кредитов в плане ${s}, а по программе ${d.program.credits}`, 'plan'); }
  for (const t of d.teachers) add('qual', t.id, t.qual_year && t.qual_year >= opt.today.getFullYear() - opt.qualYears, `${t.fio}: ${t.qual_year ? `повышение квалификации в ${t.qual_year} году, больше ${opt.qualYears} лет назад` : 'нет данных о повышении квалификации'}`, 'teachers');
  return out;
}
export const GROUPS = { plan: 'Учебный план', hours: 'Кредиты и часы', syl: 'Силлабусы загружены', sect: 'Разделы силлабусов', match: 'Силлабус и план', fresh: 'Актуальность силлабусов', seen: 'Разбор подтверждён', link: 'Дисциплины связаны с РО', cover: 'РО покрыты дисциплинами', qual: 'Повышение квалификации' };

/* ---------- Факты для самоотчёта: только посчитанное ---------- */
export function facts(d) {
  const f = [], n = d.disciplines.length, pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  if (n) {
    const cr = d.disciplines.reduce((s, x) => s + (x.credits || 0), 0);
    f.push(`Учебный план программы включает ${n} ${plural(n, 'дисциплину', 'дисциплины', 'дисциплин')} общим объёмом ${cr} ${plural(cr, 'кредит', 'кредита', 'кредитов')}.`);
    const k = new Set(d.syllabi.filter(s => s.disc_id).map(s => s.disc_id)).size; f.push(`Силлабусы загружены по ${k} из ${n} дисциплин (${pct(k, n)}%).`);
  }
  const m = d.outcomes.length;
  if (m) {
    const c = new Set(d.links.map(l => l.outcome_id)).size;
    f.push(`Для программы определено ${m} ${plural(m, 'результат', 'результата', 'результатов')} обучения; дисциплинами учебного плана обеспечено формирование ${c} из ${m}.`);
    for (const o of d.outcomes) { const ds = d.links.filter(l => l.outcome_id === o.id).map(l => d.disciplines.find(x => x.id === l.disc_id)).filter(Boolean); if (ds.length) f.push(`Результат обучения ${o.code} («${o.text}») формируется дисциплинами: ${ds.slice(0, 12).map(x => x.name).join(', ')}.`); }
  }
  const t = d.teachers.length;
  if (t) {
    const g = d.teachers.filter(x => x.degree.trim() && !/^(нет|без|-|—)/i.test(x.degree.trim())).length, q = d.teachers.filter(x => x.qual_year).length;
    f.push(`Программу обеспечивают ${t} ${plural(t, 'преподаватель', 'преподавателя', 'преподавателей')}, из них с учёной или академической степенью ${g} (${pct(g, t)}%).`);
    if (q) f.push(`Сведения о повышении квалификации есть по ${q} из ${t} преподавателей.`);
  }
  return f.map((text, i) => ({ id: 'fact:' + i, title: 'Данные программы', text }));
}

/* ---------- Поиск фрагментов по словам ---------- */
const STOP = new Set('который которая которые также этого этой быть была были есть если либо может должен должна должны свою своих свои через между после перед более менее чтобы только всех всего данный данная данные следующ образом рамках уровне уровень'.split(' '));
const ENDINGS = /(иями|ями|ами|иях|ях|ах|ией|иям|ием|ого|его|ому|ему|ыми|ими|ые|ие|ый|ий|ой|ая|яя|ую|юю|ое|ее|ых|их|ым|им|ов|ев|ей|ам|ям|ом|ем|ью|ия|ию|ии|ают|яют|ют|ет|ит|ат|ят|ала|али|или|ал|ил|ть|а|я|о|е|у|ю|ы|и|ь)$/;
export const stems = s => (norm(s).match(/[\p{L}\d]{3,}/gu) || []).filter(w => !STOP.has(w)).map(w => /\d/.test(w) ? w : w.replace(ENDINGS, (m, _e, i) => i >= 3 ? '' : m).slice(0, 6));
export function fragments(text, size = 700) {
  const out = []; let b = '';
  for (const p of String(text).split(/\n+/).map(s => s.trim()).filter(Boolean)) for (const s of p.length > size ? p.match(/[^.!?;]+[.!?;]*\s*/g) || [p] : [p]) {
    if (b && b.length + s.length > size) { out.push(b.trim()); b = ''; }
    b += s + (s === p ? '\n' : '');
  }
  if (b.trim()) out.push(b.trim());
  return out.flatMap(x => x.length > size * 2 ? x.match(new RegExp(`[\\s\\S]{1,${size}}`, 'g')) : [x]);
}
export function search(query, docs, limit = 8) {           // docs: [{id, title, text}]
  const q = [...new Set(stems(query))]; if (!q.length || !docs.length) return [];
  const sets = docs.map(d => { const w = stems(d.title + ' ' + d.text), m = new Map(); for (const x of w) m.set(x, (m.get(x) || 0) + 1); return { m, n: w.length }; });
  const avg = sets.reduce((s, x) => s + x.n, 0) / sets.length || 1, idf = new Map(q.map(w => { const n = sets.filter(s => s.m.has(w)).length; return [w, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))]; }));
  return docs.map((d, i) => { const s = sets[i]; let score = 0, hits = 0; for (const w of q) { const f = s.m.get(w); if (f) { hits++; score += idf.get(w) * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * s.n / avg)); } } return { ...d, score, hits }; })
    .filter(x => x.hits >= Math.min(2, q.length)).sort((a, b) => b.score - a.score).slice(0, limit);
}

/* ---------- Сверка предложения с источниками ---------- */
const nums = s => (String(s).replace(/(\d)[\s\u00a0](?=\d{3}(?!\d))/g, '$1').match(/\d+(?:[.,]\d+)?/g) || []).map(x => x.replace(',', '.'));
const MONTHS = /(?<![а-я])(январ|феврал|март|апрел|ма[йяе](?![а-я])|июн|июл|август|сентябр|октябр|ноябр|декабр)/g;
const months = s => new Set((norm(s).match(MONTHS) || []).map(m => m.slice(0, 3) === 'мая' || m === 'май' || m === 'мае' ? 'май' : m));
export function verify(sentence, sources) {
  if (!sources.length) return 'нет источника';
  const all = sources.map(s => s.text).join('\n'), have = new Set(nums(all)), miss = nums(sentence).filter(n => !have.has(n));
  if (miss.length) return `в источнике нет числа ${[...new Set(miss)].join(', ')}`;
  const ms = months(all), mm = [...months(sentence)].filter(m => !ms.has(m));
  if (mm.length) return 'в источнике другой месяц';
  const a = [...new Set(stems(sentence))], b = new Set(stems(all));
  if (a.length && a.filter(w => b.has(w)).length / a.length < 0.45) return 'слабо связано с источником';
  return '';
}
