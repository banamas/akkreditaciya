// Проверка агента: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { createApp } from '../server/server.mjs';
import { verify, search, fragments, parseSyllabus, sectionList } from '../server/rules.mjs';

/* Настоящий .docx из строк текста (сжатый, как в Word). */
export function docx(lines) {
  const xml = `<w:document><w:body>${lines.map(l => `<w:p><w:r><w:t xml:space="preserve">${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`;
  const name = Buffer.from('word/document.xml'), raw = Buffer.from(xml), z = zlib.deflateRawSync(raw), lh = Buffer.alloc(30), ch = Buffer.alloc(46), end = Buffer.alloc(22), crc = zlib.crc32(raw);
  lh.writeUInt32LE(0x04034b50); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(z.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(name.length, 26);
  ch.writeUInt32LE(0x02014b50); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(z.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(name.length, 28);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(30 + name.length + z.length, 16);
  return Buffer.concat([lh, name, z, ch, name, end]);
}
const syllabus = (name, { credits = 5, hours = 150, year = '2026-2027', lit = 'Таненбаум Э. Компьютерные сети. Дейт К. Введение в системы баз данных.' } = {}) => docx([`СИЛЛАБУС`, `Дисциплина: ${name}`, `Учебный год ${year}`, `Количество кредитов: ${credits}`, `Всего часов: ${hours}`,
  '1. Цель курса: сформировать у обучающихся знания и практические навыки в предметной области', '2. Результаты обучения', 'РО1 применяет методы проектирования; РО-3 анализирует данные и делает выводы', '3. Тематический план', 'Введение. Основные понятия. Практические занятия по темам курса и лабораторные работы.',
  '4. Политика оценивания', 'Рубежный контроль 60 процентов, экзамен 40 процентов, шкала оценок буквенная', '5. Список литературы', lit, '6. Политика курса', 'Посещение обязательно, сдача работ в установленные сроки, академическая честность']);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'akr-')); let app, base, fake, reply;
function client() { let cookie = ''; return async (m, p, b) => {
  const raw = Buffer.isBuffer(b), r = await fetch(base + '/api/' + p, { method: m, headers: { ...(b ? { 'Content-Type': raw ? 'application/octet-stream' : 'application/json' } : {}), cookie }, body: b ? raw ? b : JSON.stringify(b) : undefined });
  const c = r.headers.get('set-cookie'); if (c) cookie = c.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: r.status, j }; }; }
const ok = r => { assert.equal(r.s, 200, JSON.stringify(r.j)); return r.j; };
const admin = client(), qual = client(), head = client(), other = client(), view = client(); let pid, cid, uid = {};
test.before(async () => {
  fake = http.createServer((q, s) => { q.resume(); q.on('end', () => s.end(JSON.stringify(q.url === '/api/tags' ? { models: [{ name: 'fake:4b' }] } : { message: { content: JSON.stringify(reply) } }))); }); await new Promise(r => fake.listen(0, '127.0.0.1', r));
  app = createApp({ dataDir: dir, ollama: 'http://127.0.0.1:' + fake.address().port, today: () => new Date('2026-12-22T10:00:00') }); await new Promise(r => app.server.listen(0, '127.0.0.1', r)); base = 'http://127.0.0.1:' + app.server.address().port;
});
test.after(async () => { await app.close(); fake.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('вход и роли', async () => {
  ok(await admin('POST', 'setup', { name: 'Админ', login: 'admin', password: 'parol-admin-1' }));
  for (const [c, login, role] of [[qual, 'kach', 'quality'], [head, 'ruk', 'head'], [other, 'ruk2', 'head'], [view, 'dekan', 'viewer']]) { ok(await admin('POST', 'users', { name: login, login, role, password: 'vremenny-1' })); ok(await c('POST', 'login', { login, password: 'vremenny-1' })); assert.equal((await c('GET', 'programs')).s, 403); ok(await c('POST', 'password', { old: 'vremenny-1', password: 'postoyanny-1' })); }
  for (const u of ok(await admin('GET', 'users'))) uid[u.login] = u.id;
  assert.equal((await head('POST', 'programs', { name: 'X' })).s, 403); assert.equal((await qual('GET', 'users')).s, 403); assert.equal((await client()('GET', 'programs')).s, 401);
});
test('стандарт из текста, номера сохраняют ответы', async () => {
  assert.match((await qual('POST', 'standards', { name: 'С', text: 'просто текст' })).j.error, /Не понял/); assert.match((await qual('POST', 'standards', { name: 'С', text: '1.1 а\n1.1 б' })).j.error, /повторяется/);
  const s = ok(await qual('POST', 'standards', { name: 'Тестовый стандарт', text: '# Стандарт 1. Кадры\n1.1 Преподаватели имеют учёную степень\nи повышают квалификацию\n1.2 Работодатели участвуют в разработке программы\n# Стандарт 2. Программа\n2.1 Результаты обучения обеспечены дисциплинами учебного плана' })); assert.equal(s.n, 3);
  const d = ok(await qual('GET', 'standards/' + s.id)); assert.equal(d.criteria[0].text, 'Преподаватели имеют учёную степень и повышают квалификацию');
  pid = ok(await qual('POST', 'programs', { name: 'Информационные системы', code: '6B06101', year: '2024', credits: 15, standard_id: s.id, heads: [uid.ruk] })).id; cid = d.criteria.map(c => c.id);
  assert.equal(ok(await head('GET', 'programs')).length, 1); assert.equal(ok(await other('GET', 'programs')).length, 0); assert.equal((await other('GET', 'programs/' + pid)).s, 404); assert.equal((await view('PUT', `programs/${pid}/plan`, { rows: [] })).s, 403);
});
test('план, результаты обучения, матрица, преподаватели', async () => {
  const rows = [{ code: 'BD1', name: 'Базы данных', semester: '3', credits: 5, hours: 150 }, { name: 'Компьютерные сети', semester: '4', credits: 5, hours: 120 }, { name: 'Производственная практика', semester: '6', credits: 6 }];
  assert.equal(ok(await head('PUT', `programs/${pid}/plan`, { rows, dry: true })).added, 3); assert.equal(ok(await head('GET', 'programs/' + pid)).disciplines.length, 0, 'проверка не пишет');
  ok(await head('PUT', `programs/${pid}/plan`, { rows })); ok(await head('PUT', `programs/${pid}/outcomes`, { text: 'РО1 Применяет методы проектирования\nРО 2. Управляет проектами\nРО-3 – Анализирует данные' }));
  let g = ok(await head('GET', 'programs/' + pid)); assert.deepEqual(g.outcomes.map(o => o.code), ['РО1', 'РО2', 'РО3']);
  ok(await head('PUT', `programs/${pid}/links`, { items: [{ d: g.disciplines[0].id, o: g.outcomes[0].id, on: true }] })); assert.equal((await head('PUT', `programs/${pid}/links`, { items: [{ d: 9999, o: 1, on: true }] })).s, 400);
  ok(await head('PUT', `programs/${pid}/teachers`, { rows: [{ fio: 'Ахметов Д.К.', degree: 'PhD', qual_year: 'сертификат 2025 г.' }, { fio: 'Иванов И.И.', degree: 'нет', qual_year: 2018 }] }));
  g = ok(await head('GET', 'programs/' + pid)); const t = g.eval.issues.map(i => i.text).join('\n');
  assert.match(t, /Компьютерные сети.*5 кр\. × 30 = 150 ч, а в плане 120 ч/); assert.match(t, /Сумма кредитов в плане 16, а по программе 15/); assert.match(t, /РО2: не формируется/); assert.match(t, /Иванов И\.И\.: повышение квалификации в 2018/); assert.doesNotMatch(t, /Ахметов/);
  ok(await head('PUT', `programs/${pid}/plan`, { rows })); assert.equal(ok(await head('GET', 'programs/' + pid)).links.length, 1, 'повторная загрузка плана не теряет связи');
});
test('силлабусы: разбор, подтверждение, расхождения', async () => {
  const up = (n, b) => head('POST', `programs/${pid}/syllabi?name=${encodeURIComponent(n)}`, b);
  assert.equal(ok(await up('bd.docx', syllabus('Базы данных'))).matched, true); assert.equal(ok(await up('seti.docx', syllabus('Компьютерные сети', { credits: 4, year: '2022-2023', lit: '____' }))).matched, true);
  assert.equal((await up('x.docx', Buffer.from('не zip'))).s, 400); assert.equal((await up('x.doc', Buffer.from('x'))).s, 400); assert.equal(ok(await up('bd.docx', syllabus('Базы данных'))).replaced, true);
  let g = ok(await head('GET', 'programs/' + pid)); assert.equal(g.syllabi.length, 2); const bd = g.syllabi.find(s => s.name === 'bd.docx'); assert.deepEqual([bd.parsed.year, bd.parsed.credits, bd.parsed.hours, bd.parsed.outcomes.length], [2026, 5, 150, 2]); assert.ok(Object.values(bd.parsed.sections).every(Boolean), JSON.stringify(bd.parsed.sections));
  const t = g.eval.issues.map(i => i.text).join('\n'); assert.match(t, /Компьютерные сети.*нет или пусто: Литература$/m); assert.match(t, /кредитов 4 вместо 5, часов 150 вместо 120/); assert.match(t, /силлабус 2022 года, нужен не старше 2025/); assert.match(t, /Базы данных.*разбор силлабуса не подтверждён/);
  const before = g.eval.pct; ok(await head('PUT', `programs/${pid}/syllabi/${bd.id}`, { disc_id: bd.disc_id, ...bd.parsed, addLinks: true })); g = ok(await head('GET', 'programs/' + pid)); assert.ok(g.eval.pct > before); assert.equal(g.links.length, 2, 'РО из силлабуса добавлены в матрицу по согласию человека');
  assert.equal((await head('PUT', `programs/${pid}/syllabi/${g.syllabi.find(s => s.id !== bd.id).id}`, { disc_id: bd.disc_id })).s, 400, 'к дисциплине один силлабус');
});
test('исключение замечания с причиной не завышает процент', async () => {
  let g = ok(await head('GET', 'programs/' + pid)); const i = g.eval.issues.find(x => /Производственная практика.*силлабус не загружен/.test(x.text)), total = g.eval.total;
  ok(await head('PUT', `programs/${pid}/tasks`, { key: i.key, who: 'Кафедра', due: '2026-12-01', skip: '' })); assert.equal(ok(await head('GET', 'programs'))[0].late, 1);
  ok(await head('PUT', `programs/${pid}/tasks`, { key: i.key, skip: 'По практике силлабус не нужен' })); g = ok(await head('GET', 'programs/' + pid)); assert.equal(g.eval.total, total - 1); assert.equal(g.eval.skipped, 1); assert.equal((await head('PUT', `programs/${pid}/tasks`, { key: 'syl:777', skip: 'x' })).s, 409);
});
test('документы, источники, черновик ИИ и сверка', async () => {
  const add = (c, n, t, s) => c('POST', `docs?program=${pid}&name=${encodeURIComponent(n)}${s ? '&secret=1' : ''}`, docx(t));
  const pr = ok(await add(head, 'Протокол кафедры.docx', ['Протокол № 7 от 12 марта 2026 года.', 'Работодатели ТОО «Альфа» и ТОО «Бета» участвовали в разработке образовательной программы и предложили 2 новые дисциплины.'])).id, sec = ok(await add(qual, 'Анкеты.docx', ['Работодатели участвуют в разработке программы, 35 анкет заполнено, есть жалобы.'], true)).id;
  assert.ok(!ok(await head('GET', 'docs?program=' + pid)).some(d => d.id === sec)); assert.equal((await head('GET', `docs/${sec}/file`)).s, 404); assert.ok(ok(await qual('GET', 'docs?program=' + pid)).some(d => d.id === sec)); assert.equal((await other('GET', `docs/${pr}/file`)).s, 404);
  assert.equal(JSON.stringify(ok(await head('GET', `programs/${pid}/history`))).includes('Анкеты'), false, 'название закрытого документа не видно в истории'); assert.ok(JSON.stringify(ok(await qual('GET', `programs/${pid}/history`))).includes('Анкеты'));
  const u = `programs/${pid}/criteria/${cid[1]}`; let c = ok(await head('GET', u)); const s = c.sources.find(x => x.title === 'Протокол кафедры'); assert.ok(s, 'нужный документ найден'); assert.ok(!c.sources.some(x => /анкет/.test(x.text)));
  reply = { sentences: [{ text: 'Работодатели ТОО «Альфа» и ТОО «Бета» участвовали в разработке образовательной программы.', sources: [1] }, { text: 'Работодатели предложили 5 новых дисциплин.', sources: [1] }, { text: 'Университет занимает лидирующие позиции на международном рынке.', sources: [1] }] };
  const d = ok(await head('POST', u + '/draft', { sources: [s.id], model: 'fake:4b' })).draft; assert.equal(d[0].why, ''); assert.match(d[1].why, /нет числа 5/); assert.match(d[2].why, /слабо связано/);
  assert.equal((await head('POST', u + '/draft', { sources: ['doc:' + sec + ':0'], model: 'fake:4b' })).s, 400, 'закрытый документ нельзя подать в ИИ');
  assert.match((await head('PUT', u, { rev: 0, status: 'part', state: 'ready', draft: d, docs: [pr] })).j.error, /Не подтверждено источником: 2/);
  d[1].text = 'Работодатели предложили 2 новые дисциплины.'; let a = ok(await head('PUT', u, { rev: 0, status: 'full', state: 'ready', draft: d.slice(0, 2), docs: [pr] })); assert.ok(a.draft.every(x => !x.why));
  assert.equal((await head('PUT', u, { rev: 0, status: 'full' })).s, 409); assert.equal((await head('PUT', u, { rev: 1, status: 'full', state: 'approved', draft: a.draft, docs: [pr] })).s, 403); a = ok(await qual('PUT', u, { rev: 1, status: 'full', state: 'approved', draft: a.draft, docs: [pr] })); assert.equal((await head('PUT', u, { rev: 2, status: 'none' })).s, 409, 'утверждённое закрыто');
  assert.match((await head('PUT', `programs/${pid}/criteria/${cid[0]}`, { rev: 0, status: 'full', draft: [], docs: [] })).j.error, /без подтверждения/); assert.match((await head('DELETE', 'docs/' + pr)).j.error, /подтверждает 1/);
  assert.equal(ok(await head('GET', 'programs/' + pid)).eval.criteria.pct, 33); const f = ok(await head('GET', `programs/${pid}/criteria/${cid[0]}`)).sources.map(x => x.text).join(' '); assert.match(f, /2 преподавателя, из них с учёной или академической степенью 1 \(50%\)/);
  // цитата из закрытого документа не видна руководителю, но не теряется при его сохранении
  const v = `programs/${pid}/criteria/${cid[2]}`; ok(await qual('PUT', v, { rev: 0, status: 'part', state: 'draft', draft: [{ text: 'Работодатели заполнили 35 анкет.', src: [{ id: `doc:${sec}:0` }] }], docs: [sec] })); c = ok(await head('GET', v)); assert.equal(c.answer.draft[0].src[0].text, ''); assert.equal(c.hiddenDocs, 1);
  ok(await head('PUT', v, { rev: 1, status: 'part', state: 'draft', draft: c.answer.draft, docs: [] })); c = ok(await qual('GET', v)); assert.match(c.answer.draft[0].src[0].text, /35 анкет/); assert.ok(c.docs.find(x => x.id === sec).on);
});
test('правка стандарта и новый год набора', async () => {
  const s = ok(await qual('GET', 'standards'))[0]; ok(await qual('PUT', 'standards/' + s.id, { name: s.name, text: '# Р\n1.2 Работодатели участвуют в разработке\n2.1 Результаты обучения\n3.1 Новый критерий' })); const l = ok(await head('GET', `programs/${pid}/criteria`)); assert.deepEqual(l.map(c => [c.num, c.status]), [['1.2', 'full'], ['2.1', 'part'], ['3.1', '']]);
  const id = ok(await qual('POST', `programs/${pid}/copy`, { year: '2025' })).id, g = ok(await head('GET', 'programs/' + id)); assert.deepEqual([g.disciplines.length, g.outcomes.length, g.links.length, g.syllabi.length], [3, 3, 2, 0]);
  const r = ok(await head('GET', `programs/${pid}/report`)); assert.equal(r.criteria.length, 3); assert.ok(r.criteria[0].docs.includes('Протокол кафедры'));
});
test('разбор силлабуса и поиск: трудные случаи', () => {
  const sections = sectionList('Цель: цель, цели\nЛитература: литература, список литературы'), D = [{ id: 1, name: 'Физика', code: '' }, { id: 2, name: 'Физика полупроводников', code: '' }], O = [{ id: 1, code: 'РО1' }, { id: 2, code: 'РО11' }];
  let r = parseSyllabus('Силлабус по дисциплине «Физика полупроводников»\nЦелью нашего заведения является\nЦель\n\nЛитература\n1. ________\nформирует РО 11.', { sections, disciplines: D, outcomes: O }); assert.equal(r.discId, 2, 'длинное название важнее короткого'); assert.deepEqual(r.sections, { 'Цель': false, 'Литература': false }); assert.deepEqual(r.outcomes, [2], 'РО11 не путается с РО1');
  assert.equal(parseSyllabus('Без названия', { sections, disciplines: D, outcomes: [], fileName: 'Физика_2026.docx' }).discId, 1);
  assert.match(verify('Срок до 1 июля 2026 года', [{ text: 'срок согласования до 1 июня 2026 года' }]), /другой месяц/); assert.equal(verify('Срок: май 2026 года', [{ text: 'срок до 1 мая 2026 года' }]), '');
  assert.equal(verify('Набрано 1 200 студентов', [{ text: 'набрано 1200 студентов' }]), ''); assert.match(verify('В 2025 году', []), /нет источника/);
  assert.equal(search('повышение квалификации преподавателей', [{ id: 1, title: 'a', text: 'столовая и общежитие' }, { id: 2, title: 'b', text: 'преподаватели повысили квалификацию' }])[0].id, 2); assert.ok(fragments('слово '.repeat(2000)).every(f => f.length <= 1400));
});
