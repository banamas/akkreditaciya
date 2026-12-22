'use strict';
/* Аккредитация — экраны. Адрес страницы: #/p/<программа>/<вкладка>/<критерий> */
const isQ = () => ME && (ME.role === 'admin' || ME.role === 'quality');
const CS = { '': ['Не оценён', ''], full: ['Закрыт', 'ok'], part: ['Частично', 'warn'], none: ['Нет данных', 'err'] }, TS = { draft: ['Черновик', ''], ready: ['На проверке', 'warn'], approved: ['Утверждён', 'ok'] };
const chip = ([t, c]) => `<span class="st ${c}">${t}</span>`, bar = (p, t) => p == null ? '<span class="mut">—</span>' : `<div class="bar"><i><b style="width:${p}%"></b></i><span>${t || p + '%'}</span></div>`;
const btn = (a, t, c, d) => `<button type="button" class="btn sm ${c || ''}" data-a="${a}" ${d || ''}>${t}</button>`;
let AIM = [], P = null, ed = null, aiCtl = null;

async function start() {
  const s = await api('GET', 'state'); if (s.setup) return gate(s.local ? 'setup' : 'remote'); if (!s.user) return gate('login');
  ME = s.user; CFG = s.settings; ROLES = s.roles; gate(''); $('#meName').textContent = ME.name; $('#meRole').textContent = ROLES[ME.role]; if (ME.mustChange) return passDlg(true);
  await soon(api('GET', 'ai').then(r => { AIM = r.models; }, () => { AIM = []; }));
  route();
}
const model = () => CFG.model || AIM.find(m => /^gemma3:(27|12)b/.test(m)) || AIM.find(m => /^gemma3:4b/.test(m)) || AIM[0] || '';
let shown = '';
const route = safe(async () => {
  if (!ME || ME.mustChange) return;
  if (ed && ed.dirty && location.hash !== shown) { try { await saveCrit(); } catch (e) { const back = shown; toast('Раздел не сохранён: ' + e.message, 6000); if (!(await ask('Уйти без сохранения?', 'Последние правки раздела не сохранились: ' + e.message, 'Уйти', true))) { history.replaceState(null, '', back); return; } } }
  if (aiCtl) aiCtl.abort(); ed = null; shown = location.hash;
  const [, a, id, tab, sub] = location.hash.split('/'), here = a || '';
  $('#nav').innerHTML = [['', 'Программы'], ['standards', 'Стандарты'], ['docs', 'Общие документы'], ...(ME.role === 'admin' ? [['admin', 'Управление']] : [])].map(([k, t]) => `<a href="#/${k}" class="${here === k || (here === 'p' && !k) ? 'on' : ''}">${t}</a>`).join('');
  const page = { '': vPrograms, p: () => vProgram(+id, tab || 'ready', sub), standards: vStandards, docs: () => vDocs(null), admin: vAdmin }[here] || vPrograms;
  await page(); if (tab !== 'matrix') scrollTo(0, 0);
});
const draw = (h, wide) => { $('#view').className = wide ? 'wide' : ''; $('#view').innerHTML = h; };
const reload = () => { shown = location.hash; return route(); };

/* ---------- Программы ---------- */
let LIST = [];
async function vPrograms() {
  LIST = await api('GET', 'programs');
  draw(`<div class="head"><h1>Программы</h1><span class="sp"></span>${isQ() ? btn('pNew', 'Добавить', LIST.length ? '' : 'pri') : ''}</div>` + (LIST.length ? `<div class="tw"><table><thead><tr><th>Программа</th><th style="width:170px">Данные</th><th class="hm" style="width:170px">Самоотчёт</th><th class="num">Исправить</th></tr></thead><tbody>` +
    LIST.map(p => `<tr class="go" data-go="#/p/${p.id}"${p.archived ? ' style="opacity:.55"' : ''}><td><a class="plain" href="#/p/${p.id}"><b>${esc(p.name)}</b></a><div class="note">${esc([p.kind === 'inst' ? 'университет в целом' : p.level, p.year && 'набор ' + p.year, p.visit && 'визит ' + dRu(p.visit), p.archived && 'архив'].filter(Boolean).join(', '))}</div></td><td>${bar(p.pct)}</td><td class="hm">${bar(p.criteria.pct, `${p.criteria.full}/${p.criteria.total}`)}</td><td class="num">${p.issues}${p.late ? `<div><span class="st err">просрочено ${p.late}</span></div>` : ''}</td></tr>`).join('') + '</tbody></table></div>'
    : `<div class="panel empty">${isQ() ? 'Программ пока нет. Сначала добавьте <a href="#/standards">стандарт агентства</a>, затем программу.' : 'Вам пока не назначили ни одной программы. Обратитесь в департамент качества.'}</div>`));
}
async function programDlg(p) {
  const [st, heads] = await Promise.all([api('GET', 'standards'), api('GET', 'heads')]), c = p ? p.program : { kind: 'program' }, on = new Set(p ? p.heads : []);
  const r = await dlg({ title: p ? 'Изменить программу' : 'Новая программа', html: `<div class="grid">${p ? '' : fld('q_kind', 'Вид аккредитации', c.kind, { opts: [['program', 'Программная: образовательная программа'], ['inst', 'Институциональная: университет в целом']] })}${fld('q_name', 'Название', c.name, { g: 'g4', attr: 'required' })}${fld('q_code', 'Код', c.code, { g: 'g2', ph: '6B06101' })}
    ${fld('q_level', 'Уровень', c.level, { g: 'g2', opts: [['', '—'], ['бакалавриат', 'бакалавриат'], ['магистратура', 'магистратура'], ['докторантура', 'докторантура']] })}${fld('q_year', 'Год набора', c.year, { g: 'g2', ph: '2026' })}${fld('q_credits', 'Кредитов всего', c.credits || '', { g: 'g2', type: 'number', ph: '240' })}
    ${fld('q_std', 'Стандарт', c.standard_id || '', { g: 'g4', opts: [['', '— выберите —'], ...st.map(s => [s.id, s.name])] })}${fld('q_visit', 'Визит экспертов', c.visit, { g: 'g2', type: 'date' })}<div class="fld g6"><span>Руководители программы</span>${heads.map(h => `<label class="opt"><input type="checkbox" data-head="${h.id}"${on.has(h.id) ? ' checked' : ''}>${esc(h.name)}</label>`).join('') || '<div class="note">Нет сотрудников с ролью «Руководитель программы». Их добавляет администратор.</div>'}</div>
    ${p ? `<label class="opt g6"><input type="checkbox" id="q_arch"${c.archived ? ' checked' : ''}>В архиве: только просмотр</label>` : ''}</div>`,
    onOk: () => api(p ? 'PUT' : 'POST', p ? 'programs/' + c.id : 'programs', { kind: p ? c.kind : V('q_kind'), name: V('q_name'), code: V('q_code'), level: V('q_level'), year: V('q_year'), credits: V('q_credits'), standard_id: V('q_std'), visit: V('q_visit'), archived: p && $('#q_arch').checked, heads: $$('[data-head]:checked').map(x => +x.dataset.head) }) });
  if (r) { if (p) reload(); else location.hash = '#/p/' + r.id; }
}
async function vProgram(id, tab, sub) {
  P = await api('GET', 'programs/' + id); const p = P.program, inst = p.kind === 'inst';
  const D = { plan: 'Учебный план', matrix: 'Результаты обучения и матрица', syllabi: 'Силлабусы', teachers: 'Преподаватели', docs: 'Документы-подтверждения' }, main = D[tab] ? 'data' : tab;
  const tabs = [['ready', 'Что сделать'], ['data', 'Данные'], ['criteria', 'Самоотчёт']].filter(t => !inst || t[0] !== 'ready');
  if (inst && tab === 'ready') tab = 'criteria';
  draw(`${back('#/', 'Программы')}<div class="head" style="align-items:flex-start"><div><h1>${esc(p.name)}</h1><div class="note">${esc([p.code, p.level, p.year && 'набор ' + p.year, p.archived && 'в архиве'].filter(Boolean).join(', '))}</div></div><span class="sp"></span>${more([isQ() && btn('pEdit', 'Изменить программу'), isQ() && !inst && btn('pCopy', 'Новый год набора'), `<a class="btn" href="#/p/${id}/history">История изменений</a>`])}</div>
    <div class="tabs">${tabs.map(([k, t]) => `<a href="#/p/${id}/${k}" class="${k === main || (inst && k === 'criteria' && main === 'ready') ? 'on' : ''}">${t}</a>`).join('')}</div>${D[tab] ? `${back(`#/p/${id}/data`, 'Данные')}<h2 style="margin-bottom:16px">${D[tab]}</h2>` : ''}<div id="tab"></div>`, !!sub || tab === 'matrix');
  await ({ ready: tReady, data: () => tData(D, inst), plan: tPlan, matrix: tMatrix, syllabi: tSyllabi, teachers: tTeachers, criteria: () => sub ? tCrit(+sub) : tCriteria(), docs: () => vDocs(p.id), history: tHistory }[tab] || tReady)();
  if (FOC) { const f = FOC; FOC = null; setTimeout(() => safe(openIss)(f), 60); }
}
/* Замечание открывает сразу то, что нужно исправить. */
let FOC = null;
async function openIss(key) {
  const [g, id] = [key.slice(0, key.indexOf(':')), +key.slice(key.indexOf(':') + 1)], s = P.syllabi.find(x => x.disc_id === id), el = $(`[data-f="${g}:${id}"]`);
  if (el) { el.scrollIntoView({ block: 'center' }); el.animate([{ background: 'color-mix(in srgb, var(--brand) 28%, transparent)' }, { background: 'transparent' }], 2600); }
  if (['sect', 'match', 'fresh', 'seen'].includes(g) && s) return sylDlg(s.id);
  if (P.edit && g === 'hours') return discDlg(id); if (P.edit && g === 'qual') return tDlg(id);
}
const T = h => { $('#tab').innerHTML = h; };
/* Пять наборов данных одним списком: видно, где пусто. */
async function tData(D, inst) {
  const id = P.program.id, d = P.disciplines, cov = new Set(P.links.map(l => l.outcome_id)), un = P.outcomes.filter(o => !cov.has(o.id)).length, by = new Set(P.syllabi.map(s => s.disc_id)), ch = P.syllabi.filter(s => !s.checked).length, docs = await api('GET', 'docs?program=' + id), none = '<span class="st warn">не загружено</span>';
  const S = { plan: d.length ? `Дисциплин: ${d.length}, кредитов: ${d.reduce((n, x) => n + x.credits, 0)}${P.program.credits ? ' из ' + P.program.credits : ''}` : none, matrix: P.outcomes.length ? `Результатов: ${P.outcomes.length}${un ? `, не покрыто: ${un}` : ''}` : none, syllabi: P.syllabi.length ? `Есть у ${d.filter(x => by.has(x.id)).length} из ${d.length}${ch ? `, проверить: ${ch}` : ''}` : none, teachers: P.teachers.length ? `Человек: ${P.teachers.length}` : none, docs: docs.length ? `Файлов: ${docs.length}` : none };
  T(`<div class="rows">${Object.keys(D).filter(k => !inst || k === 'docs').map(k => `<a class="row" href="#/p/${id}/${k}"><div><b>${D[k]}</b><div class="note">${S[k]}</div></div></a>`).join('')}</div>`);
}

/* ---------- Готовность ---------- */
const TODO = { 'Силлабусы загружены': 'Нет силлабуса', 'Дисциплины связаны с РО': 'Дисциплина не связана с результатами обучения', 'РО покрыты дисциплинами': 'Результат обучения ничем не покрыт', 'Разбор подтверждён': 'Проверьте разбор силлабуса', 'Разделы силлабусов': 'В силлабусе пустые разделы', 'Силлабус и план': 'Силлабус расходится с планом', 'Актуальность силлабусов': 'Силлабус устарел', 'Кредиты и часы': 'Не сходятся кредиты и часы' };
function tReady() {
  const e = P.eval, today = new Date().toLocaleDateString('sv-SE'), c = e.criteria, live = e.issues.filter(i => !i.skip), off = e.issues.filter(i => i.skip);
  const row = i => `<div class="iss"><div><a href="#/p/${P.program.id}/${i.tab}" data-a="iss" data-k="${esc(i.key)}">${esc(i.text)}</a>${i.skip || i.who || i.due ? `<div class="note">${i.skip ? 'Исключено: ' + esc(i.skip) : esc([i.who, i.due && 'до ' + dRu(i.due)].filter(Boolean).join(', '))}</div>` : ''}</div>${!i.skip && i.due && i.due < today ? '<span class="st err">просрочено</span>' : ''}${P.edit ? btn('task', i.skip ? 'Вернуть' : i.who || i.due ? 'Изменить' : 'Поручить', 'ghost', `data-k="${esc(i.key)}"`) : ''}</div>`;
  const g = e.groups.map(x => ({ ...x, list: live.filter(i => i.group === x.title) })).filter(x => x.list.length);
  T(`<div class="nums"><div><div class="mut">Данные готовы</div><div class="v">${e.pct == null ? '—' : e.pct + '%'}</div><div class="note">проверок пройдено ${e.ok} из ${e.total}</div></div><div><div class="mut">Критерии закрыты</div><div class="v">${c.total ? c.full : '—'}<span class="mut" style="font-size:22px">${c.total ? ' из ' + c.total : ''}</span></div><div class="note">${c.total ? `текст утверждён по ${c.approved}` : 'к программе не привязан стандарт'}</div></div></div>
    <h2 style="margin-bottom:14px">${live.length ? `Осталось исправить: ${live.length}` : 'Замечаний нет'}</h2>${g.map((x, n) => det('g' + P.program.id + x.title, `${esc(TODO[x.title] || x.title)} <span class="mut">${x.list.length}</span>`, x.list.slice(0, 300).map(row).join(''), !n)).join('')}${off.length ? det('goff', `Исключено из проверки <span class="mut">${off.length}</span>`, off.map(row).join('')) : ''}`);
}
async function taskDlg(key) {
  const i = P.eval.issues.find(x => x.key === key);
  if (i.skip) { await api('PUT', `programs/${P.program.id}/tasks`, { key, who: i.who, due: i.due, skip: '' }); return reload(); }
  if (await dlg({ title: 'Поручить исправление', html: `<p style="margin-bottom:12px">${esc(i.text)}</p><div class="grid">${fld('k_who', 'Ответственный', i.who, { g: 'g4' })}${fld('k_due', 'Срок', i.due, { g: 'g2', type: 'date' })}${fld('k_skip', 'Или исключить из проверки: причина', '', { ph: 'Например: по практике силлабус не нужен' })}</div><p class="note" style="margin-top:8px">Исключённое замечание не входит в процент. Причина сохраняется в истории.</p>`, onOk: () => api('PUT', `programs/${P.program.id}/tasks`, { key, who: V('k_who'), due: V('k_due'), skip: V('k_skip') }) })) reload();
}

/* ---------- План ---------- */
const PLAN_COLS = [['name', 'Дисциплина', /наименование|дисциплин|пән атауы|^название/i], ['code', 'Код', /^код/i], ['semester', 'Семестр', /семестр|^сем/i], ['credits', 'Кредиты', /кредит|ects/i], ['hours', 'Всего часов', /всего.*час|часов.*всего|общ.*час|^час/i], ['cycle', 'Цикл', /цикл|компонент/i]];
function tPlan() {
  const d = P.disciplines, by = new Set(P.syllabi.map(s => s.disc_id));
  T(`<div class="head"><span class="mut">Дисциплин: ${d.length}, кредитов: ${d.reduce((n, x) => n + x.credits, 0)}${P.program.credits ? ` из ${P.program.credits}` : ''}</span><span class="sp"></span>${P.edit ? btn('planImp', 'Загрузить из Excel', d.length ? '' : 'pri') + more([btn('discAdd', 'Добавить дисциплину вручную')]) : ''}</div>` + (d.length ? `<div class="tw"><table><thead><tr><th>Дисциплина</th><th>Семестр</th><th class="num">Кредиты</th><th class="num hm">Часы</th><th class="hm">Силлабус</th></tr></thead><tbody>${d.map(x => `<tr data-f="hours:${x.id}" class="${P.edit ? 'go' : ''}" ${P.edit ? `data-a="disc" data-id="${x.id}"` : ''}><td><b>${esc(x.name)}</b><div class="note">${esc([x.code, x.cycle].filter(Boolean).join(', '))}</div></td><td>${esc(x.semester)}</td><td class="num">${x.credits || '—'}</td><td class="num hm">${x.hours || '—'}</td><td class="hm">${by.has(x.id) ? chip(['есть', 'ok']) : chip(['нет', ''])}</td></tr>`).join('')}</tbody></table></div>` : `<div class="panel empty">Загрузите учебный план из Excel. Нужны колонки: дисциплина, код, семестр, кредиты, часы.</div>`));
}
const discRows = () => P.disciplines.map(x => ({ id: x.id, name: x.name, code: x.code, semester: x.semester, credits: x.credits, hours: x.hours, cycle: x.cycle }));
async function discDlg(id) {
  const x = P.disciplines.find(d => d.id === id) || {}, url = `programs/${P.program.id}/plan`; let del = false;
  const p = dlg({ title: id ? 'Дисциплина' : 'Новая дисциплина', html: `<div class="grid">${fld('d_name', 'Название', x.name, { attr: 'required' })}${fld('d_code', 'Код', x.code, { g: 'g2' })}${fld('d_sem', 'Семестр', x.semester, { g: 'g2' })}${fld('d_cycle', 'Цикл', x.cycle, { g: 'g2' })}${fld('d_cr', 'Кредиты', x.credits || '', { g: 'g3' })}${fld('d_h', 'Всего часов', x.hours || '', { g: 'g3' })}</div>${id ? `<label class="opt" style="margin-top:12px"><input type="checkbox" id="d_del">Удалить дисциплину вместе с её связями</label>` : ''}`,
    onOk: () => { del = id && $('#d_del').checked; const f = { id, name: V('d_name'), code: V('d_code'), semester: V('d_sem'), cycle: V('d_cycle'), credits: V('d_cr'), hours: V('d_h') }, rows = discRows(); return api('PUT', url, { rows: del ? rows.filter(r => r.id !== id) : id ? rows.map(r => r.id === id ? f : r) : [...rows, f], clear: true }); } });
  if (await p) reload();
}
async function planImport() {
  const url = `programs/${P.program.id}/plan`;
  const r = await importTable({ title: 'Учебный план', cols: PLAN_COLS, check: async rows => { const x = await api('PUT', url, { rows, dry: true }); return `<div class="msg ok">Новых дисциплин: ${x.added}, обновится: ${x.updated}</div>${x.removed ? `<div class="msg warn">Будет удалено, потому что нет в файле: ${x.removed}</div>` : ''}${x.errors.length ? `<div class="msg warn">${esc(x.errors.slice(0, 5).join('; '))}</div>` : ''}`; }, save: rows => api('PUT', url, { rows }) });
  if (r) { toast('Учебный план загружен'); reload(); }
}

/* ---------- Результаты обучения и матрица ---------- */
function tMatrix() {
  const o = P.outcomes, d = P.disciplines, on = new Set(P.links.map(l => l.disc_id + ':' + l.outcome_id)), cov = new Set(P.links.map(l => l.outcome_id)), lk = new Set(P.links.map(l => l.disc_id));
  const sug = P.syllabi.filter(s => s.disc_id).flatMap(s => s.parsed.outcomes.filter(x => !on.has(s.disc_id + ':' + x)).map(x => ({ d: s.disc_id, o: x, on: true })));
  T(`${det('ro', `Результаты обучения <span class="mut">${o.length}</span>`, `${o.map(x => `<p style="margin:6px 0"><b>${esc(x.code)}</b> ${esc(x.text)} ${cov.has(x.id) ? '' : chip(['не покрыт', 'warn'])}</p>`).join('') || '<p class="note">Список ещё не внесён.</p>'}${P.edit ? `<div style="margin-top:12px">${btn('outc', o.length ? 'Изменить список' : 'Внести', o.length ? '' : 'pri')}</div>` : ''}`, !o.length)}
    ${sug.length && P.edit ? `<div class="msg warn">В силлабусах упомянуты результаты обучения, которых нет в матрице: ${sug.length}. ${btn('sug', 'Просмотреть и добавить')}</div>` : ''}
    ${o.length && d.length ? `<div class="tw mx"><table><thead><tr><th>Дисциплина</th>${o.map(x => `<th data-f="cover:${x.id}" class="o ${cov.has(x.id) ? '' : 'bad'}" title="${esc(x.text)}">${esc(x.code)}</th>`).join('')}</tr></thead><tbody>${d.map(x => `<tr data-f="link:${x.id}"><td class="${lk.has(x.id) ? '' : 'bad'}">${esc(x.name)}${lk.has(x.id) ? '' : '<div class="small" style="color:inherit">нет связей</div>'}</td>${o.map(y => `<td class="o"><input type="checkbox" data-l="${x.id}:${y.id}" aria-label="${esc(x.name)}, ${esc(y.code)}"${on.has(x.id + ':' + y.id) ? ' checked' : ''}${P.edit ? '' : ' disabled'}></td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="note">Отметки сохраняются сразу.</p>` : '<div class="panel empty">Матрица появится, когда будут внесены результаты обучения и учебный план.</div>'}`);
}
async function outcDlg() { if (await dlg({ title: 'Результаты обучения', wide: true, html: fld('o_t', 'По одному в строке: код и текст', P.outcomes.map(o => `${o.code} ${o.text}`).join('\n'), { rows: 16, ph: 'РО1 Применяет методы проектирования информационных систем' }) + '<p class="note" style="margin-top:8px">Код — постоянный ключ: если его не менять, связи с дисциплинами сохранятся. Удалённая строка удалит и свои связи.</p>', onOk: () => api('PUT', `programs/${P.program.id}/outcomes`, { text: $('#o_t').value }) })) reload(); }
async function sugDlg() {
  const on = new Set(P.links.map(l => l.disc_id + ':' + l.outcome_id)), rows = P.syllabi.filter(s => s.disc_id).map(s => ({ d: P.disciplines.find(x => x.id === s.disc_id), o: P.outcomes.filter(o => s.parsed.outcomes.includes(o.id) && !on.has(s.disc_id + ':' + o.id)) })).filter(r => r.d && r.o.length);
  if (await dlg({ title: 'Связи, найденные в силлабусах', ok: 'Добавить отмеченные', html: rows.map(r => `<p style="margin-top:8px"><b>${esc(r.d.name)}</b></p>${r.o.map(o => `<label class="opt"><input type="checkbox" checked data-sg="${r.d.id}:${o.id}"><span>${esc(o.code)}<small>${esc(o.text)}</small></span></label>`).join('')}`).join(''), onOk: () => api('PUT', `programs/${P.program.id}/links`, { items: $$('[data-sg]:checked').map(x => { const [d, o] = x.dataset.sg.split(':'); return { d, o, on: true }; }) }) })) reload();
}

/* ---------- Силлабусы ---------- */
function tSyllabi() {
  const nm = id => (P.disciplines.find(d => d.id === id) || {}).name, miss = P.disciplines.filter(d => !P.syllabi.some(s => s.disc_id === d.id)), need = Object.keys((P.syllabi[0] || { parsed: { sections: {} } }).parsed.sections);
  T(`<div class="head"><span class="mut">Загружено: ${P.syllabi.length}, не хватает: ${miss.length}</span><span class="sp"></span>${P.edit ? btn('sylUp', 'Загрузить файлы Word', 'pri') : ''}</div>` + (P.syllabi.length ? `<div class="tw"><table><thead><tr><th>Дисциплина</th><th class="hm">Учебный год</th><th>Разделы</th><th>Разбор</th></tr></thead><tbody>${P.syllabi.map(s => { const e = need.filter(k => !s.parsed.sections[k]); return `<tr class="go" data-a="syl" data-id="${s.id}"><td>${s.disc_id ? `<b>${esc(nm(s.disc_id))}</b>` : chip(['не определена', 'err'])}<div class="note">${esc(s.name)}</div></td><td class="hm">${s.parsed.year ? `${s.parsed.year}–${s.parsed.year + 1}` : '—'}</td><td>${e.length ? chip(['нет: ' + esc(e.join(', ')), 'warn']) : chip(['все', 'ok'])}</td><td>${s.checked ? chip(['подтверждён', 'ok']) : chip(['проверьте', 'warn'])}</td></tr>`; }).join('')}${miss.map(d => `<tr data-f="syl:${d.id}"><td><b>${esc(d.name)}</b><div class="note">${d.semester ? esc(d.semester) + ' семестр' : ''}</div></td><td class="hm">—</td><td>${chip(['нет файла', 'err'])}</td><td></td></tr>`).join('')}</tbody></table></div>` : '<div class="panel empty">Загрузите силлабусы в Word, можно сразу много файлов. Программа сама определит дисциплину, год, кредиты и разделы, а вы проверите.</div>'));
}
async function sylUpload() {
  const fs = await pick('.docx', true); if (!fs.length) return; let ok = 0, un = 0; const bad = [];
  for (const [i, f] of fs.entries()) { toast(`Загружаю ${i + 1} из ${fs.length}`); try { const r = await api('POST', `programs/${P.program.id}/syllabi?name=${encodeURIComponent(f.name)}`, f); ok++; if (!r.matched) un++; } catch (e) { bad.push(f.name + ': ' + e.message); } }
  await reload(); if (bad.length) dlg({ title: 'Не все файлы загружены', html: `<p>Загружено ${ok}.</p>${bad.map(b => `<div class="msg err">${esc(b)}</div>`).join('')}` }); else toast(`Загружено ${ok}` + (un ? `, у ${un} дисциплину нужно указать вручную` : ''), 5000);
}
async function sylDlg(id) {
  const s = await api('GET', `programs/${P.program.id}/syllabi/${id}`), q = s.parsed, url = `programs/${P.program.id}/syllabi/${id}`, os = P.outcomes.filter(o => q.outcomes.includes(o.id)), dis = P.edit ? '' : 'disabled';
  const p = dlg({ title: s.name, wide: true, ok: 'Всё верно, подтвердить', onOk: P.edit ? async () => { if ($('#y_del').checked) return api('DELETE', url); return api('PUT', url, { disc_id: V('y_d'), year: V('y_y'), credits: V('y_c'), hours: V('y_h'), sections: Object.fromEntries($$('[data-sec]').map(x => [x.dataset.sec, x.checked])), addLinks: $('#y_l') ? $('#y_l').checked : false }); } : null,
    html: `<div class="two"><div><p class="note" style="margin-bottom:10px">Так программа поняла файл. Сверьте с текстом справа и поправьте.</p><div class="grid">${fld('y_d', 'Дисциплина', s.disc_id || '', { attr: dis, opts: [['', '— выберите —'], ...P.disciplines.map(d => [d.id, d.name + (d.semester ? `, ${d.semester} сем.` : '')])] })}${fld('y_y', 'Учебный год с', q.year || '', { g: 'g2', attr: dis })}${fld('y_c', 'Кредиты', q.credits || '', { g: 'g2', attr: dis })}${fld('y_h', 'Часы', q.hours || '', { g: 'g2', attr: dis })}</div><p style="margin:12px 0 2px"><b>Заполненные разделы</b></p>${Object.entries(q.sections).map(([k, v]) => `<label class="opt"><input type="checkbox" data-sec="${esc(k)}"${v ? ' checked' : ''} ${dis}>${esc(k)}</label>`).join('')}
      ${os.length && P.edit ? `<label class="opt" style="margin-top:8px"><input type="checkbox" id="y_l" checked><span>Отметить в матрице: ${esc(os.map(o => o.code).join(', '))}<small>Эти результаты упомянуты в тексте</small></span></label>` : ''}${s.checked ? `<div class="msg ok">Разбор подтвердил(а) ${esc(s.checked)}</div>` : ''}${P.edit ? `<label class="opt" style="margin-top:12px"><input type="checkbox" id="y_del">Удалить этот файл</label>` : ''}</div><div><div class="txt">${esc(s.text)}</div><p style="margin-top:8px"><a href="/api/${url}/file">Скачать исходный файл</a></p></div></div>` });
  if (await p) reload();
}

/* ---------- Преподаватели ---------- */
const T_COLS = [['fio', 'ФИО', /ф\.?\s*и\.?\s*о|фамилия|преподавател/i], ['position', 'Должность', /должност/i], ['degree', 'Степень', /степен|звани/i], ['qual_year', 'Год повышения квалификации', /квалификац|пк|сертификат/i]];
function tTeachers() {
  const t = P.teachers; T(`<div class="head"><span class="mut">Человек: ${t.length}</span><span class="sp"></span>${P.edit ? btn('tImp', 'Загрузить из Excel', t.length ? '' : 'pri') + more([btn('tAdd', 'Добавить вручную')]) : ''}</div>` + (t.length ? `<div class="tw"><table><thead><tr><th>Преподаватель</th><th class="hm">Степень</th><th class="num">Повышение квалификации</th></tr></thead><tbody>${t.map(x => `<tr class="${P.edit ? 'go' : ''}" ${P.edit ? `data-a="tEd" data-id="${x.id}"` : ''}><td><b>${esc(x.fio)}</b><div class="note">${esc(x.position)}</div></td><td class="hm">${esc(x.degree) || '—'}</td><td class="num">${x.qual_year || '—'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="panel empty">Загрузите список преподавателей программы: ФИО, должность, степень, год последнего повышения квалификации.</div>'));
}
const tUrl = () => `programs/${P.program.id}/teachers`;
async function tDlg(id) {
  const x = P.teachers.find(t => t.id === id) || {}, rows = P.teachers.filter(t => t.id !== id);
  if (await dlg({ title: id ? 'Преподаватель' : 'Новый преподаватель', html: `<div class="grid">${fld('t_f', 'ФИО', x.fio, { attr: 'required' })}${fld('t_p', 'Должность', x.position, { g: 'g3' })}${fld('t_d', 'Степень', x.degree, { g: 'g3', ph: 'кандидат наук, PhD, магистр' })}${fld('t_q', 'Год повышения квалификации', x.qual_year || '', { g: 'g3' })}</div>${id ? '<label class="opt" style="margin-top:12px"><input type="checkbox" id="t_del">Убрать из программы</label>' : ''}`, onOk: () => api('PUT', tUrl(), { rows: id && $('#t_del').checked ? rows : [...rows, { fio: V('t_f'), position: V('t_p'), degree: V('t_d'), qual_year: V('t_q') }], clear: true }) })) reload();
}
async function tImport() { if (await importTable({ title: 'Преподаватели', cols: T_COLS, check: async r => `<div class="msg ok">В списке ${r.length} преподавателей.</div>${P.teachers.length ? '<div class="msg warn">Нынешний список заменится этим.</div>' : ''}`, save: rows => api('PUT', tUrl(), { rows }) })) { toast('Список загружен'); reload(); } }

/* ---------- Карта стандарта ---------- */
async function tCriteria() {
  const l = await api('GET', `programs/${P.program.id}/criteria`); let sec = null;
  T(l.length ? `<div class="head"><span class="mut">Закрыто критериев: ${l.filter(c => c.status === 'full').length} из ${l.length}</span><span class="sp"></span>${btn('report', 'Скачать в Word')}</div><div class="tw"><table><thead><tr><th style="width:52px">№</th><th>Критерий</th><th style="width:190px">Состояние</th></tr></thead><tbody>${l.map(c => (c.section !== sec ? `<tr><td colspan="3" style="padding-top:26px"><b>${esc(sec = c.section)}</b></td></tr>` : '') + `<tr class="go" data-go="#/p/${P.program.id}/criteria/${c.id}"><td class="id">${esc(c.num)}</td><td><a class="plain" href="#/p/${P.program.id}/criteria/${c.id}">${esc(c.text)}</a></td><td>${chip(CS[c.status])}<div class="note">${c.open ? `не подтверждено: ${c.open}` : c.sentences ? 'текст: ' + TS[c.state][0].toLowerCase() : 'текста нет'}</div></td></tr>`).join('')}</tbody></table></div>`
    : `<div class="panel empty">К программе не привязан стандарт. ${isQ() ? 'Выберите его в «Ещё», «Изменить программу». Если списка ещё нет, внесите критерии в разделе <a href="#/standards">«Стандарты»</a>.' : 'Обратитесь в департамент качества.'}</div>`);
}
async function tCrit(cid) { const r = await api('GET', `programs/${P.program.id}/criteria/${cid}`); ed = { cid, ...r, sel: new Set(r.sources.slice(0, 4).map(s => s.id)), dirty: false }; paintCrit(); }
const curDocs = () => ed.docs.filter(d => d.on).map(d => d.id);
function paintCrit() {
  const a = ed.answer, c = ed.criterion, lock = !ed.edit || (a.state === 'approved' && !ed.quality), n = a.draft.filter(s => s.why && !s.confirmed).length, all = P.program.id;
  const step = lock ? '' : !a.draft.length ? AIM.length && ed.sources.length ? 'aiDraft' : 'sAdd' : a.state === 'draft' ? (n ? 'cSaveB' : 'toReady') : a.state === 'ready' && ed.quality ? 'toAppr' : '', L = { aiDraft: 'Составить с ИИ', sAdd: 'Написать текст', toReady: 'Готово к проверке', toAppr: 'Утвердить', cSaveB: 'Сохранить' };
  T(`${back(`#/p/${all}/criteria`, 'Все критерии')}<div class="head" style="display:block"><h2>${esc(c.num)} ${esc(c.text)}</h2><div class="note" style="margin-top:4px">${esc(TS[a.state][0])}. <span id="cSave">${ed.dirty ? 'есть несохранённые правки' : a.who ? `Сохранил(а) ${esc(a.who)}, ${when(a.updated)}` : ''}</span></div></div>
    <div class="crit"><div>${lock || AIM.length ? '' : '<p class="note">ИИ не подключён. Текст можно писать самому, сверка с источниками работает.</p>'}
      ${n ? `<div class="msg err" style="margin-top:0">Не подтверждено источником: ${n}. Исправьте предложение, добавьте источник или подтвердите лично.</div>` : ''}
      ${a.draft.map((s, i) => `<div class="sen ${s.why ? s.confirmed ? 'conf' : 'bad' : ''}"><textarea data-s="${i}" aria-label="Предложение ${i + 1}"${lock ? ' readonly' : ''}>${esc(s.text)}</textarea><div class="sf">${s.why ? `<b style="color:var(--${s.confirmed ? 'warn' : 'err'})">${esc(s.confirmed ? 'подтвердил(а) ' + s.confirmed : s.why)}</b>` : ''}${s.src.map((r, j) => `<span title="${esc(r.text || 'Текст виден департаменту качества')}">${esc(r.title)}${lock ? '' : ` <a href="#" data-a="srcDel" data-i="${i}" data-j="${j}" aria-label="Убрать источник">✕</a>`}</span>`).join('')}${lock ? '' : `<span class="sc">${s.why && !s.confirmed ? `<button type="button" class="link" data-a="conf" data-i="${i}">Подтверждаю лично</button>` : ''}<button type="button" class="link" data-a="srcAdd" data-i="${i}">Добавить отмеченные источники</button><button type="button" class="link" data-a="sDel" data-i="${i}">Удалить</button></span>`}</div></div>`).join('') || `<div class="empty" style="padding:0 0 10px">${lock ? 'Текста пока нет.' : 'Текста пока нет. Отметьте подходящие источники, и ИИ напишет черновик только по ним.'}</div>`}<div id="aiMsg"></div>
      ${ed.edit ? `<div class="acts">${step ? `<button type="button" class="btn sm pri" data-a="${step}"${step === 'aiDraft' ? ' id="aiB"' : ''}>${L[step]}</button>` : ''}${lock || step === 'cSaveB' || !a.draft.length && !ed.dirty && !a.rev ? '' : btn('cSaveB', 'Сохранить')}${ed.quality && a.state !== 'draft' ? btn('toDraft', a.state === 'ready' ? 'Вернуть' : 'Открыть для правки') : ''}${lock ? '' : more([step === 'cSaveB' && btn('toReady', 'Готово к проверке'), step !== 'sAdd' && btn('sAdd', 'Добавить предложение'), step !== 'aiDraft' && AIM.length && ed.sources.length ? '<button type="button" class="btn" data-a="aiDraft">Составить заново с ИИ</button>' : ''])}</div>` : ''}</div>
    <div>${det('c1', 'Источники для текста', `<form id="srcQ" style="display:flex;gap:6px;margin-bottom:6px"><input type="search" id="c_q" aria-label="Поиск по документам" placeholder="Искать другими словами" value="${esc(ed.q || '')}"><button class="btn sm">Найти</button></form><div class="srcs">${ed.sources.map(s => `<label class="src"><input type="checkbox" data-src="${esc(s.id)}"${ed.sel.has(s.id) ? ' checked' : ''}><span><b>${esc(s.title)}</b><p>${esc(s.text)}</p></span></label>`).join('') || '<p class="note">По словам критерия ничего не найдено. Попробуйте другие слова или загрузите документы.</p>'}</div>`, true)}
      ${det('c2', `Приложить документы <span class="mut">${ed.docs.filter(d => d.on).length || ''}</span>`, `${ed.docs.map(d => `<label class="opt"><input type="checkbox" data-doc="${d.id}"${d.on ? ' checked' : ''}${lock ? ' disabled' : ''}><span>${esc(d.title)}<small>${[d.common && 'общий документ вуза', !d.readable && 'текст не читается, только приложение'].filter(Boolean).join(', ')}</small></span></label>`).join('') || `<p class="note">Документов нет. <a href="#/p/${all}/docs">Загрузить протоколы, отзывы, договоры</a></p>`}${ed.hiddenDocs ? `<p class="note">И ещё ${ed.hiddenDocs} закрытых, их видит департамент качества.</p>` : ''}`)}
      ${det('c3', `Оценка критерия <span class="mut">${CS[a.status][0].toLowerCase()}</span>`, `<div class="grid">${fld('c_st', 'Состояние', a.status, { attr: lock ? 'disabled' : '', opts: [['', 'Не оценён'], ['full', 'Закрыт'], ['part', 'Закрыт частично'], ['none', 'Нет данных']] })}${fld('c_cm', 'Чего не хватает', a.comment, { rows: 2, attr: lock ? 'disabled' : '' })}</div>`, a.draft.length > 0)}</div></div>`);
  $$('.sen textarea').forEach(grow); $('#srcQ').onsubmit = safe(async e => { e.preventDefault(); ed.q = V('c_q'); const r = await api('GET', `programs/${all}/criteria/${ed.cid}?q=${encodeURIComponent(ed.q)}`); ed.sources = r.sources; ed.sel = new Set(r.sources.slice(0, 4).map(s => s.id)); paintCrit(); });
}
function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; }
function mark() { ed.dirty = true; const e = $('#cSave'); if (e) e.textContent = 'есть несохранённые правки'; }
async function saveCrit(state) {
  const a = ed.answer, r = await api('PUT', `programs/${P.program.id}/criteria/${ed.cid}`, { rev: a.rev, status: a.status, comment: a.comment, draft: a.draft, docs: curDocs(), state: state || a.state });
  ed.answer = r; ed.dirty = false;
}
const crSave = (state, msg) => safe(async () => { await saveCrit(state); paintCrit(); toast(msg || 'Сохранено'); })();
const aiDraft = safe(async () => {
  if (aiCtl) { aiCtl.abort(); return; }
  const src = [...ed.sel].slice(0, 8); if (!src.length) throw new Error('отметьте хотя бы один источник');
  if (ed.answer.draft.length && !(await ask('Заменить текст?', 'Нынешний текст раздела заменится черновиком ИИ.', 'Заменить', true))) return;
  aiCtl = new AbortController(); const me = ed, t0 = Date.now(), b = $('#aiB'); if (b) b.textContent = 'Остановить';
  const tick = () => { const m = $('#aiMsg'); if (m) m.innerHTML = `<div class="msg">ИИ пишет: ${Math.round((Date.now() - t0) / 1000)} с. Обычно одна-две минуты.${b ? '' : ' <button type="button" class="link" data-a="aiDraft">Остановить</button>'}</div>`; }; tick(); const t = setInterval(tick, 1000);
  try { const r = await api('POST', `programs/${P.program.id}/criteria/${ed.cid}/draft`, { sources: src, model: model() }, { signal: aiCtl.signal }); if (ed === me) { ed.answer.draft = r.draft; ed.answer.state = 'draft'; ed.dirty = true; } }
  finally { clearInterval(t); aiCtl = null; if (ed === me) paintCrit(); }
});

/* ---------- Документы ---------- */
let DOCS = [];
async function vDocs(pid) {
  DOCS = await api('GET', 'docs' + (pid ? '?program=' + pid : '')); const can = pid ? P.edit : isQ(), list = pid ? DOCS : DOCS.filter(d => !d.program_id);
  const h = `<div class="head">${pid ? '' : '<h1>Общие документы вуза</h1>'}<span class="${pid ? 'mut' : 'sp'}">${pid ? `Файлов: ${list.length}` : ''}</span>${pid ? '<span class="sp"></span>' : ''}${can ? btn('docUp', 'Загрузить', 'pri', `data-p="${pid || ''}"`) : ''}</div><p class="note" style="margin-bottom:20px">${pid ? 'Протоколы, договоры, отзывы, приказы.' : 'Доступны во всех программах.'} ИИ читает только Word и .txt, остальное хранится как приложения.</p>` +
    (list.length ? `<div class="tw"><table><thead><tr><th>Документ</th><th class="hm">Для ИИ</th><th></th></tr></thead><tbody>${list.map(d => `<tr><td><a href="/api/docs/${d.id}/file" target="_blank" rel="noopener">${esc(d.title)}</a><div class="note">${d.program_id ? '' : 'общий, '}${d.secret ? 'закрытый, ' : ''}${esc(d.who)}, ${dRu(d.created)}</div></td><td class="hm">${d.len ? chip(['читается', 'ok']) : chip(['только файл', ''])}</td><td class="num">${can && (isQ() || d.program_id) ? `<button type="button" class="link" data-a="docEd" data-id="${d.id}">Изменить</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="panel empty">Документов пока нет</div>');
  if (pid) T(h); else draw(h);
}
async function docUpload(pid) { const fs = await pick('.docx,.txt,.pdf,.jpg,.jpeg,.png,.xlsx', true); if (!fs.length) return; const bad = []; for (const f of fs) try { await api('POST', `docs?name=${encodeURIComponent(f.name)}${pid ? '&program=' + pid : ''}`, f); } catch (e) { bad.push(f.name + ': ' + e.message); } await reload(); toast(bad.length ? 'Не загружено: ' + bad.join('; ') : `Загружено: ${fs.length}`, bad.length ? 8000 : 3000); }
async function docDlg(id) { const d = DOCS.find(x => x.id === id); if (await dlg({ title: 'Документ', html: `<div class="grid">${fld('x_t', 'Название', d.title)}</div>${isQ() ? `<label class="opt" style="margin-top:10px"><input type="checkbox" id="x_s"${d.secret ? ' checked' : ''}><span>Закрытый<small>Видит только департамент качества. Например, анкеты и жалобы</small></span></label>` : ''}<label class="opt"><input type="checkbox" id="x_d">Удалить документ</label>`, onOk: () => $('#x_d').checked ? api('DELETE', 'docs/' + id) : api('PUT', 'docs/' + id, { title: V('x_t'), secret: isQ() && $('#x_s').checked }) })) reload(); }
async function tHistory() { const h = await api('GET', `programs/${P.program.id}/history`); T(`<h2 style="margin-bottom:14px">История изменений</h2><div class="tw"><table><tbody>${h.map(x => `<tr><td>${esc(x.action)} <span class="mut">${esc(x.info)}</span><div class="note">${when(x.ts)}, ${esc(x.who)}</div></td></tr>`).join('')}</tbody></table></div>`); }

/* ---------- Стандарты ---------- */
async function vStandards() {
  const l = await api('GET', 'standards');
  draw(`<div class="head"><h1>Стандарты агентств</h1><span class="sp"></span>${isQ() ? btn('sNew', 'Добавить', 'pri') : ''}</div>` + (l.length ? `<div class="tw"><table><thead><tr><th>Стандарт</th><th class="num">Критериев</th><th class="num hm">Программ</th></tr></thead><tbody>${l.map(s => `<tr class="go" data-a="sEd" data-id="${s.id}"><td><b>${esc(s.name)}</b><div class="note">${esc(s.note)}</div></td><td class="num">${s.n}</td><td class="num hm">${s.used}</td></tr>`).join('')}</tbody></table></div>` : `<div class="panel empty">Внесите критерии из официального документа агентства: НААР, IQAA или другого. Программа их не придумывает, потому что они меняются.</div>`));
}
async function stdDlg(id) {
  const s = id ? await api('GET', 'standards/' + id) : { criteria: [] }; let sec = null; const text = s.criteria.map(c => (c.section !== sec ? `# ${sec = c.section}\n` : '') + `${c.num} ${c.text}`).join('\n');
  const p = dlg({ title: id ? 'Стандарт' : 'Новый стандарт', wide: true, onOk: isQ() ? () => api(id ? 'PUT' : 'POST', id ? 'standards/' + id : 'standards', { name: V('z_n'), note: V('z_o'), text: $('#z_t').value }) : null, html: `<div class="grid">${fld('z_n', 'Название', s.name, { g: 'g3', attr: 'required', ph: 'Агентство, вид аккредитации' })}${fld('z_o', 'Откуда: документ, дата, ссылка', s.note, { g: 'g3' })}</div><p class="note" style="margin:12px 0 6px">Раздел начинается с «#», критерий — с номера. Номер — постоянный ключ: при правке текста ответы программ сохранятся.</p>${fld('z_t', 'Критерии', text, { rows: 18, ph: '# Стандарт 1. Название\n1.1 Текст критерия\n1.2 Текст критерия' })}${isQ() ? '<button type="button" class="btn sm" id="z_f" style="margin-top:8px">Взять текст из файла Word</button>' : ''}` });
  if ($('#z_f')) $('#z_f').onclick = safe(async () => { const [f] = await pick('.docx,.txt'); if (!f) return; const r = await api('POST', 'extract?name=' + encodeURIComponent(f.name), f); $('#z_t').value = r.text.split('\n').map(l => l.trim()).filter(Boolean).map(l => /^\d+\.\d/.test(l) ? l : /^(стандарт|раздел|глава|критерий)\s*\S*\d/i.test(l) || /^\d+[.)]?\s+\S/.test(l) ? '# ' + l : l).join('\n'); toast('Проверьте разметку: лишний текст удалите, у разделов должен быть «#»', 7000); });
  if (await p) { toast('Стандарт сохранён'); reload(); }
}

/* ---------- Управление ---------- */
let USERS = [];
async function vAdmin() {
  const [u, log] = await Promise.all([api('GET', 'users'), api('GET', 'audit')]); USERS = u;
  draw(`<div class="head"><h1>Сотрудники</h1><span class="sp"></span>${btn('uNew', 'Добавить', 'pri')}${more([btn('cfg', 'Настройки проверок'), '<a class="btn" href="/api/backup">Скачать копию базы</a>'])}</div><div class="tw"><table><thead><tr><th>Сотрудник</th><th class="hm">Логин</th><th>Роль</th></tr></thead><tbody>${u.map(x => `<tr class="go" data-a="uEd" data-id="${x.id}"${x.active ? '' : ' style="opacity:.55"'}><td><b>${esc(x.name)}</b><div class="note">${x.active ? x.mustChange ? 'ещё не сменил пароль' : '' : 'отключён'}</div></td><td class="hm">${esc(x.login)}</td><td>${esc(ROLES[x.role])}</td></tr>`).join('')}</tbody></table></div>
    ${det('log', 'Последние действия', `<div style="max-height:420px;overflow:auto">${log.map(x => `<p style="padding:6px 0;border-bottom:1px solid var(--line)"><span class="note">${when(x.ts)}</span> ${esc(x.action)}, ${esc(x.who)}${x.info ? ` <span class="note">${esc(x.info)}</span>` : ''}</p>`).join('')}</div>`)}`);
}
async function userDlg(id) { const u = USERS.find(x => x.id === id); if (await dlg({ title: u ? u.name : 'Новый сотрудник', html: `<div class="grid">${fld('u_n', 'Фамилия и имя', u && u.name, { g: 'g3', attr: 'required' })}${fld('u_l', 'Логин', u && u.login, { g: 'g3', attr: u ? 'disabled' : 'required autocomplete="off"' })}${fld('u_r', 'Роль', u ? u.role : 'head', { g: 'g3', opts: Object.entries(ROLES) })}${fld('u_p', u ? 'Новый временный пароль' : 'Временный пароль', '', { g: 'g3', attr: 'autocomplete="off"', ph: 'от 8 символов' })}</div><p class="note" style="margin-top:8px">Руководителя программы нужно ещё назначить в самой программе.</p>${u ? `<label class="opt" style="margin-top:8px"><input type="checkbox" id="u_a"${u.active ? ' checked' : ''}>Может входить</label>` : ''}`, onOk: () => api(u ? 'PUT' : 'POST', u ? 'users/' + id : 'users', { name: V('u_n'), login: V('u_l'), role: V('u_r'), password: $('#u_p').value, active: u ? $('#u_a').checked : true }) })) reload(); }
async function cfgDlg() {
  const r = await dlg({ title: 'Настройки проверок', html: `<div class="grid">${fld('f_o', 'Название университета для отчёта', CFG.orgName)}${fld('f_h', 'Часов в одном кредите', CFG.hoursPerCredit, { g: 'g2', type: 'number' })}${fld('f_s', 'Силлабус может быть старше, лет', CFG.syllabusYears, { g: 'g2', type: 'number' })}${fld('f_q', 'Повышение квалификации, раз в … лет', CFG.qualYears, { g: 'g2', type: 'number' })}${fld('f_k', 'Обязательные разделы силлабуса. «Название: слова, с которых начинается заголовок»', CFG.sections, { rows: 8 })}${fld('f_m', 'Модель ИИ', CFG.model, { opts: [['', 'выбрать автоматически'], ...[...new Set([...AIM, CFG.model])].filter(Boolean).map(m => [m, m])] })}</div><p class="note" style="margin-top:8px">Разделы приведите к шаблону силлабуса вашего университета.</p>`, onOk: async () => { CFG = await api('PUT', 'settings', { orgName: V('f_o'), hoursPerCredit: V('f_h'), syllabusYears: V('f_s'), qualYears: V('f_q'), sections: $('#f_k').value, model: V('f_m') }); } });
  if (r) toast('Настройки сохранены, силлабусы проверены заново');
}

/* ---------- Самоотчёт в Word ---------- */
function reportBlocks(r) {
  const p = r.program, e = r.eval, b = [['h1', p.kind === 'inst' ? 'Отчёт по институциональной самооценке' : 'Отчёт по самооценке образовательной программы'], ['p', r.org], ['p', [{ t: [p.code, p.name].filter(Boolean).join(' '), b: true }]], ['p', [r.standard && 'Стандарт: ' + r.standard, p.level && 'Уровень: ' + p.level, p.year && 'Год набора: ' + p.year].filter(Boolean).join('. ') + '.'], ['note', `Рабочая версия от ${new Date().toLocaleDateString('ru-RU')}. Жёлтым отмечено то, чего не хватает или что не подтверждено.`]];
  const src = [], ref = s => { const k = s.title + '|' + s.text; let i = src.findIndex(x => x.k === k); if (i < 0) i = src.push({ k, ...s }) - 1; return i + 1; }; let sec = null;
  for (const c of r.criteria) {
    if (c.section !== sec) b.push(['h2', sec = c.section || 'Критерии']);
    b.push(['h3', `${c.num} ${c.text}`]);
    const seg = c.draft.flatMap(s => [{ t: s.text.replace(/([^.!?…])$/, '$1.'), hl: !!s.why && !s.confirmed }, { t: (s.src.length ? ` [${[...new Set(s.src.map(ref))].join(', ')}]` : '') + ' ' }]);
    b.push(['p', seg.length ? seg : [{ t: '[нет данных: текст по критерию не подготовлен]', hl: true }]]);
    if (c.status !== 'full') b.push(['p', [{ t: `[${CS[c.status][0]}${c.comment ? ': ' + c.comment : ''}]`, hl: true }]]);
    if (c.docs.length) b.push(['note', 'Подтверждающие документы: ' + c.docs.join('; ')]);
  }
  if (src.length) { b.push(['break'], ['h2', 'Источники']); src.forEach((s, i) => b.push(['note', `[${i + 1}] ${s.title}${s.text ? ': «' + (s.text.length > 300 ? s.text.slice(0, 300) + '…' : s.text).replace(/\s+/g, ' ') + '»' : ''}`])); }
  if (r.disciplines.length) {
    const on = new Set(r.links.map(l => l.disc_id + ':' + l.outcome_id));
    b.push(['break'], ['h2', 'Приложение 1. Учебный план'], ['table', [['Дисциплина', 'Семестр', 'Кредиты', 'Часы'], ...r.disciplines.map(d => [d.name, d.semester, String(d.credits || '—'), String(d.hours || '—')])], [58, 14, 14, 14]]);
    if (r.outcomes.length) { b.push(['h2', 'Приложение 2. Формирование результатов обучения'], ...r.outcomes.map(o => ['li', [{ t: o.code + ' ', b: true }, { t: o.text }]])); for (let i = 0; i < r.outcomes.length; i += 12) { const o = r.outcomes.slice(i, i + 12); b.push(['table', [['Дисциплина', ...o.map(x => x.code)], ...r.disciplines.map(d => [d.name, ...o.map(x => on.has(d.id + ':' + x.id) ? '+' : '')])], [40, ...o.map(() => Math.min(10, 60 / o.length))]]); } }
  }
  if (r.teachers.length) b.push(['h2', 'Приложение 3. Преподаватели'], ['table', [['ФИО', 'Должность', 'Степень', 'Повышение квалификации'], ...r.teachers.map(t => [t.fio, t.position, t.degree || '—', String(t.qual_year || '—')])], [36, 26, 20, 18]]);
  const is = e.issues.filter(i => !i.skip); if (is.length) b.push(['h2', 'Рабочий список: что исправить'], ['note', `Полнота данных ${e.pct}%: проверок выполнено ${e.ok} из ${e.total}. Этот раздел удалите перед отправкой.`], ['table', [['Замечание', 'Ответственный', 'Срок'], ...is.map(i => [i.text, i.who || '—', dRu(i.due) || '—'])], [66, 20, 14]]);
  return b;
}
async function report() {
  const r = await api('GET', `programs/${P.program.id}/report`), open = r.criteria.filter(c => c.state !== 'approved').length;
  if (r.criteria.length && open && !(await ask('Самоотчёт ещё не готов', `Не утверждено разделов: ${open} из ${r.criteria.length}. В файле недостающее будет отмечено жёлтым.`, 'Скачать рабочую версию'))) return;
  saveBytes(wordFile(reportBlocks(r)), `Самоотчёт ${r.program.code || ''} ${r.program.name}`.replace(/[\\/:*?"<>|]/g, '-').trim() + '.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'); toast('Файл сохранён в «Загрузки»');
}

/* ---------- События ---------- */
const A = {
  iss: e => { FOC = e.dataset.k; location.hash = e.getAttribute('href'); },
  pNew: () => programDlg(), pEdit: () => programDlg(P), report, planImp: planImport, discAdd: () => discDlg(0), disc: e => discDlg(+e.dataset.id), outc: outcDlg, sug: sugDlg, sylUp: sylUpload, syl: e => sylDlg(+e.dataset.id), tAdd: () => tDlg(0), tEd: e => tDlg(+e.dataset.id), tImp: tImport,
  pCopy: async () => { const r = await dlg({ title: 'Новый год набора', ok: 'Создать', html: `<div class="grid">${fld('n_y', 'Год набора', '', { attr: 'required', ph: '2027' })}</div><p class="note" style="margin-top:8px">План, результаты обучения и матрица скопируются. Силлабусы и тексты самоотчёта — нет.</p>`, onOk: () => api('POST', `programs/${P.program.id}/copy`, { year: V('n_y') }) }); if (r) location.hash = '#/p/' + r.id; },
  task: e => taskDlg(e.dataset.k), docUp: e => docUpload(e.dataset.p), docEd: e => docDlg(+e.dataset.id), sNew: () => stdDlg(0), sEd: e => stdDlg(+e.dataset.id), uNew: () => userDlg(0), uEd: e => userDlg(+e.dataset.id), cfg: cfgDlg,
  aiDraft, sAdd: () => { ed.answer.draft.push({ text: '', src: ed.sources.filter(s => ed.sel.has(s.id)), why: '' }); mark(); paintCrit(); $$('.sen textarea').at(-1).focus(); }, sDel: e => { ed.answer.draft.splice(+e.dataset.i, 1); mark(); paintCrit(); },
  srcAdd: e => { const s = ed.answer.draft[+e.dataset.i]; for (const x of ed.sources) if (ed.sel.has(x.id) && !s.src.some(y => y.id === x.id)) s.src.push(x); mark(); crSave(); }, srcDel: e => { ed.answer.draft[+e.dataset.i].src.splice(+e.dataset.j, 1); mark(); crSave(); },
  conf: e => { ed.answer.draft[+e.dataset.i].confirmed = ME.name; mark(); crSave(); }, cSaveB: () => crSave(), toReady: () => crSave('ready', 'Отправлено на проверку'), toDraft: () => crSave('draft', 'Раздел снова черновик'), toAppr: () => crSave('approved', 'Раздел утверждён')
};
document.addEventListener('click', e => {
  const a = e.target.closest('[data-a]'); if (a) { if (a.tagName === 'A') e.preventDefault(); return void safe(async () => A[a.dataset.a](a))(); }
  const g = e.target.closest('[data-go]'); if (g && !e.target.closest('a')) location.hash = g.dataset.go;
});
let linkQ = [], linkT = 0;
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.l) { const [d, o] = t.dataset.l.split(':'); linkQ.push({ d, o, on: t.checked }); clearTimeout(linkT); const id = P.program.id; linkT = setTimeout(safe(async () => { const q = linkQ; linkQ = []; try { await api('PUT', `programs/${id}/links`, { items: q }); } catch (x) { await reload(); throw new Error('Отметки не сохранились: ' + x.message); } P = await api('GET', 'programs/' + id); if (/\/matrix/.test(location.hash)) { const m = $('.mx'), y = m && m.scrollTop, x = m && m.scrollLeft; tMatrix(); if (m) $('.mx').scrollTo(x, y); } }), 500); }
  if (!ed) return;
  if (t.dataset.src) { if (t.checked) ed.sel.add(t.dataset.src); else ed.sel.delete(t.dataset.src); }
  if (t.dataset.doc) { ed.docs.find(d => d.id === +t.dataset.doc).on = t.checked; mark(); }
  if (t.id === 'c_st') { ed.answer.status = t.value; mark(); }
});
document.addEventListener('input', e => { if (!ed) return; if (e.target.dataset.s) { ed.answer.draft[+e.target.dataset.s].text = e.target.value; grow(e.target); mark(); } if (e.target.id === 'c_cm') { ed.answer.comment = e.target.value; mark(); } });
addEventListener('hashchange', route);
addEventListener('beforeunload', e => { if ((ed && ed.dirty) || linkQ.length) e.preventDefault(); });
$('#passBtn').onclick = () => passDlg(false); $('#outBtn').onclick = safe(async () => { if (ed && ed.dirty) await saveCrit(); await api('POST', 'logout', {}); location.hash = ''; location.reload(); });
start().catch(e => gate('login', cap(e.message)));
