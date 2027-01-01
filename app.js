const app = document.getElementById('app');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------- 数据 ----------
// lists: [{ id, name, pos, entries: [{ id, nl, en, zh, pos, progress? }] }]，progress 的格式见 logic.js
// 存储和合并在 store.js，云端同步在 sync.js
Store.migrate();
let lists = Store.build(Store.read().recs);
let onData = null; // 当前页面的局部刷新函数，数据被同步更新时调用

function save() {
  try {
    const db = Store.read();
    Store.capture(db.recs, lists);
    Store.write(db);
  } catch { alert('保存失败：浏览器存储不可用或已满。请先导出备份。'); }
  Sync.schedule();
}

// 载入别处改过的数据（另一台设备或标签页）。沿用原来的对象，这样正在显示的页面不会拿着旧数据。
function adopt() {
  const keep = (olds, news, update) => {
    const byId = new Map(olds.map(o => [o.id, o]));
    return news.map(n => (byId.has(n.id) ? update(byId.get(n.id), n) : n));
  };
  lists = keep(lists, Store.build(Store.read().recs), (l, n) => {
    const entries = keep(l.entries, n.entries, (e, m) => { delete e.progress; return Object.assign(e, m); });
    return Object.assign(l, n, { entries });
  });
  const [page, id] = route();
  if (page === 'list' && !lists.some(l => l.id === id)) render();
  else if (onData) onData();
}
addEventListener('storage', e => { if (e.key === Store.KEY) adopt(); });
Sync.onpull = adopt;

// ---------- 工具 ----------
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...children.flat().filter(c => c != null && c !== false));
  return el;
}
const btn = (text, onclick, className = '', props = {}) =>
  h('button', { type: 'button', className, onclick, ...props }, text);
const go = path => { location.hash = path; };
const show = (...nodes) => app.replaceChildren(...nodes.filter(Boolean));

// 按住回车不连续跳题；中文输入法选字时的回车不提交表单
addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' &&
      (e.repeat || e.isComposing || e.keyCode === 229)) e.preventDefault();
}, true);

// ---------- 发音 ----------
const synth = window.speechSynthesis;
function dutchVoice() {
  const nl = synth ? synth.getVoices().filter(v => /^nl/i.test(v.lang)) : [];
  return nl.find(v => /^nl[-_]NL/i.test(v.lang)) || nl[0];
}
function speak(text, rate = 0.9) {
  if (!synth) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'nl-NL';
  u.rate = rate;
  const v = dutchVoice();
  if (v) u.voice = v;
  synth.speak(u);
}
const speakBtn = text => btn('🔊', () => speak(text), 'plain', { ariaLabel: '播放发音：' + text });
function voiceNotice() {
  const el = h('p', { className: 'notice gap', hidden: true },
    '没有检测到荷兰语语音，发音可能不准。可以在 iPhone「设置」或 Mac「系统设置」的「辅助功能」里，找到朗读相关的声音选项，下载荷兰语声音。');
  let waited = false;
  const update = () => { el.hidden = !!dutchVoice() || !(waited || (synth && synth.getVoices().length)); };
  if (synth) synth.onvoiceschanged = update;
  update();
  setTimeout(() => { waited = true; update(); }, 6000); // 语音列表是异步加载的，有时要好几秒
  return el;
}

// ---------- 首页 ----------
const SAMPLE = `de fiets ; the bicycle ; 自行车
gezellig ; cozy, pleasant ; 温馨惬意的
het station ; the station ; 车站
Ik leer elke dag Nederlands. ; I learn Dutch every day. ; 我每天学荷兰语。
Morgen ga ik met de trein naar Utrecht. ; Tomorrow I am taking the train to Utrecht. ; 明天我坐火车去乌得勒支。
Mag ik een kopje koffie, alstublieft? ; May I have a cup of coffee, please? ; 请给我一杯咖啡好吗？`;
const withIds = entries => entries.map(e => ({ id: uid(), nl: e.nl, en: e.en, zh: e.zh, ...(e.progress && { progress: e.progress }) }));

function addList(name, entries = []) {
  const list = { id: uid(), name, entries: withIds(entries) };
  lists.unshift(list);
  save();
  go('/list/' + list.id);
}

function home() {
  const name = h('input', { placeholder: '例如：第一课、动词、日常句子', required: true, ariaLabel: '新 list 名称' });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: importBackup });
  const box = h('div'), exportBtn = btn('导出备份', exportBackup, 'plain');
  onData = () => {
    exportBtn.disabled = !lists.length;
    box.replaceChildren(lists.length
      ? h('div', { className: 'stack' }, lists.map(l =>
          btn([h('strong', {}, l.name), h('span', { className: 'muted' }, `${l.entries.length} 条`)],
            () => go('/list/' + l.id), 'tile')))
      : h('div', { className: 'card stack' },
          h('p', {}, '还没有 list。在上面起个名字新建一个，或者先用示例试试。'),
          h('div', {}, btn('添加示例 list', () => addList('示例：日常荷兰语', Logic.parseBulk(SAMPLE).entries)))));
  };
  onData();
  show(
    h('h1', {}, 'Woordje'),
    h('p', { className: 'muted' }, '自己的荷兰语单词和句子，自己练'),
    h('form', { className: 'row gap', onsubmit: e => {
      e.preventDefault();
      if (name.value.trim()) addList(name.value.trim());
    } }, h('div', { className: 'grow' }, name), h('button', { className: 'primary' }, '新建 list')),
    h('h2', {}, '我的 list'), box,
    h('div', { className: 'row gap' }, exportBtn, btn('导入备份', () => file.click(), 'plain'), file),
    Sync.enabled ? syncBox()
      : h('p', { className: 'muted' }, '数据只保存在这个浏览器里，清除浏览器数据会丢失，建议偶尔导出备份。'));
}

function syncBox() {
  const box = h('div', { className: 'card stack' });
  const status = h('p', { className: 'muted', role: 'status' });
  let shown;
  Sync.onstatus = () => {
    status.textContent = Sync.status;
    const s = Sync.session(), who = s ? s.email : '';
    if (who === shown) return; // 登录状态没变就不重画，免得清掉正在输入的密码
    shown = who;
    box.replaceChildren(...(s ? account(s) : loginForm()));
  };
  const account = s => [
    h('p', {}, '已登录：' + s.email), status,
    h('div', { className: 'row' }, btn('立即同步', Sync.now),
      btn('退出登录', () => {
        if (confirm('退出登录？内容会留在这台设备上，但不再同步。')) Sync.logout();
      }, 'plain')),
  ];
  const loginForm = () => {
    const email = h('input', { type: 'email', required: true, autocomplete: 'username' });
    const pass = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
    const submit = h('button', { className: 'primary' }, '登录');
    return [h('p', {}, '登录后，手机和电脑会自动同步。'),
      h('form', { className: 'stack', onsubmit: async e => {
        e.preventDefault();
        submit.disabled = true;
        status.textContent = '正在登录…';
        try { await Sync.login(email.value.trim(), pass.value); }
        catch (err) {
          status.textContent = err.status === 400 ? '邮箱或密码不对。'
            : err.status ? `登录失败：${err.message}` : '连不上服务器，请检查网络。';
        }
        submit.disabled = false;
      } }, h('label', {}, '邮箱', email), h('label', {}, '密码', pass), h('div', {}, submit)), status];
  };
  Sync.onstatus();
  return h('section', {}, h('h2', {}, '同步'), box);
}

function exportBackup() {
  const file = new File([JSON.stringify(lists, null, 2)], 'woordje-backup.json', { type: 'application/json' });
  // 手机上用系统的分享菜单，可以存到「文件」
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file] }).catch(() => {});
    return;
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: 'woordje-backup.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function cleanProgress(p) {
  const out = {};
  for (const mode of ['translate', 'build'])
    for (const key of ['done', 'missed'])
      if (!out[mode] && p && p[mode] && /^\d{4}-\d\d-\d\d$/.test(p[mode][key])) out[mode] = { [key]: p[mode][key] };
  return Object.keys(out).length ? out : undefined;
}
async function importBackup(e) {
  const f = e.target.files[0];
  if (!f) return;
  const str = v => (typeof v === 'string' ? v.trim() : '');
  try {
    const added = JSON.parse(await f.text()).map(l => ({
      id: uid(), name: str(l.name) || '未命名',
      entries: withIds(l.entries.map(x => ({ nl: str(x.nl), en: str(x.en), zh: str(x.zh), progress: cleanProgress(x.progress) }))
        .filter(x => Logic.words(x.nl).length && (x.en || x.zh))),
    }));
    lists = [...added, ...lists];
    save();
    render();
    alert(`已导入 ${added.length} 个 list。`);
  } catch { alert('导入失败：这不是有效的备份文件。'); }
}

// ---------- 英文建议 ----------
// 输入荷兰语后停一下就查，点一个建议填进英文框；不点就自己输入
function suggestBox(nl, en) {
  const note = h('p', { className: 'muted', role: 'status' }), chips = h('div', { className: 'row' });
  const box = h('div', { className: 'stack', hidden: true }, note, chips);
  let timer, ctl, asked = nl.value.trim();
  const mark = () => chips.querySelectorAll('button').forEach(b => { b.ariaPressed = String(b.textContent === en.value.trim()); });

  async function ask() {
    clearTimeout(timer);
    const text = nl.value.trim();
    if (!nl.isConnected || text === asked) return;
    asked = text;
    if (ctl) ctl.abort();
    chips.replaceChildren();
    box.hidden = !Logic.words(text).length || text.length > 300;
    if (box.hidden) return;
    const mine = ctl = new AbortController();
    note.textContent = '正在查英文…';
    const late = setTimeout(() => mine.abort(), 10000);
    const { items, problem } = await Suggest.find(text, mine.signal);
    clearTimeout(late);
    if (ctl !== mine || nl.value.trim() !== text) return; // 已经在输入别的了
    if (problem) asked = null; // 没查全，下次可以重试
    note.textContent = items.length ? '英文建议，点一下填入（来自 Wiktionary 和 MyMemory）'
      : problem === 'quota' ? '今天的免费翻译次数用完了，请自己输入英文。'
      : problem ? '现在查不到建议，请自己输入英文。' : '没有找到建议，请自己输入英文。';
    chips.replaceChildren(...items.map(t => btn(t, () => { en.value = t; mark(); }, 'chip', { lang: 'en' })));
    mark();
  }
  nl.addEventListener('input', () => {
    clearTimeout(timer);
    // 句子等久一点再查，免得没写完就浪费免费额度
    timer = setTimeout(ask, Suggest.lookup(nl.value) ? 500 : 1000);
  });
  en.addEventListener('focus', ask);
  en.addEventListener('input', mark);
  return box;
}

// ---------- list 详情 ----------
function entryForm(entry, submitText, onSave, onCancel) {
  const nl = h('input', { value: entry.nl, lang: 'nl', autocapitalize: 'off', spellcheck: false });
  const en = h('input', { value: entry.en, lang: 'en' });
  const zh = h('input', { value: entry.zh, lang: 'zh-CN' });
  const error = h('p', { className: 'muted', role: 'alert' });
  const form = h('form', { className: 'stack', onsubmit: e => {
    e.preventDefault();
    const v = { nl: nl.value.trim(), en: en.value.trim(), zh: zh.value.trim() };
    if (!Logic.words(v.nl).length) { error.textContent = '请填写荷兰语。'; nl.focus(); return; }
    if (!v.en && !v.zh) { error.textContent = '英文和中文至少填一个。'; en.focus(); return; }
    onSave(v);
  } },
    h('div', { className: 'fields' },
      h('label', {}, '荷兰语（单词或句子）', nl), h('label', {}, '英文', en), h('label', {}, '中文', zh)),
    suggestBox(nl, en), error,
    h('div', { className: 'row' }, h('button', { className: 'primary' }, submitText),
      onCancel && btn('取消', onCancel)));
  form.focusFirst = () => nl.focus();
  return form;
}

const isSentence = e => Logic.words(e.nl).length >= 2;
const pool = (list, mode) => (mode === 'build' ? list.entries.filter(isSentence) : list.entries);
function progressText(list, mode) {
  const s = Logic.stats(pool(list, mode), mode, Logic.day());
  if (!s.learned && !s.missedToday) return '';
  if (s.learned === s.total) return `${s.total} 条全部学会，点击复习`;
  return `已学会 ${s.learned} / ${s.total}，今天 ${s.today} 条` +
    (s.missedToday ? `；今天错的 ${s.missedToday} 条明天再来` : '');
}
const transText = e => [e.en, e.zh].filter(Boolean).map(t => h('div', {}, t));

function listPage(list) {
  const title = h('h1', { className: 'grow' });
  const count = h('h2');
  const modes = h('div', { className: 'modes' });
  const ul = h('ul', { className: 'entries' });

  const resetBtn = btn('重置学习进度', () => {
    if (!confirm(`清空「${list.name}」的学习进度，从头开始？内容不会删除。`)) return;
    list.entries.forEach(e => { delete e.progress; });
    save(); refresh();
  }, 'plain');

  function refresh() {
    title.textContent = list.name;
    const n = list.entries.length, s = list.entries.filter(isSentence).length;
    count.textContent = `全部内容（${n}）`;
    const mode = (title, desc, path, ok) => btn([h('strong', {}, title), h('span', { className: 'muted' }, desc)],
      () => go(`/list/${list.id}/${path}`), 'tile', { disabled: !ok });
    modes.replaceChildren(
      mode('翻译', progressText(list, 'translate') || '看中英文，写出荷兰语', 'translate', n),
      mode('组句', s ? progressText(list, 'build') || `把打乱的词排成句子，${s} 条可练` : '需要至少两个词的内容', 'build', s),
      mode('背诵', '看列表、听发音、遮住自测', 'study', n));
    resetBtn.hidden = !list.entries.some(e => e.progress);
    ul.hidden = !n;
    ul.replaceChildren(...list.entries.map(row));
  }
  function row(entry) {
    const li = h('li', {});
    const view = () => li.replaceChildren(h('div', { className: 'entry' },
      h('span', { className: 'nl', lang: 'nl' }, entry.nl),
      h('div', { className: 'trans' }, transText(entry)),
      h('div', {},
        btn('编辑', edit, 'plain', { ariaLabel: '编辑 ' + entry.nl }),
        btn('删除', () => {
          if (!confirm(`删除「${entry.nl}」？`)) return;
          list.entries = list.entries.filter(x => x !== entry);
          save(); refresh();
        }, 'plain danger', { ariaLabel: '删除 ' + entry.nl }))));
    const edit = () => {
      const f = entryForm(entry, '保存', v => {
        if (v.nl !== entry.nl) delete entry.progress; // 荷兰语改了就当新内容重新学
        Object.assign(entry, v); save(); refresh();
      }, view);
      li.replaceChildren(f);
      f.focusFirst();
    };
    view();
    return li;
  }

  const addBox = h('div', { className: 'card' });
  function resetAdd(focus) {
    const f = entryForm({ nl: '', en: '', zh: '' }, '添加', v => {
      list.entries.push(...withIds([v]));
      save(); refresh(); resetAdd(true);
    });
    addBox.replaceChildren(f);
    if (focus) f.focusFirst();
  }

  const bulk = h('textarea', { rows: 5, placeholder: 'de hond ; the dog ; 狗\nIk ga naar huis. ; I am going home. ; 我回家。' });
  const bulkMsg = h('p', { className: 'muted', role: 'status' });
  const bulkBox = h('details', { className: 'gap' },
    h('summary', {}, '批量添加'),
    h('div', { className: 'card stack', style: 'margin-top:12px' },
      h('label', {}, '每行一条，用分号隔开：荷兰语 ; 英文 ; 中文。也可以直接从 Excel 粘贴。', bulk),
      h('div', {}, btn('全部添加', () => {
        const { entries, skipped } = Logic.parseBulk(bulk.value);
        list.entries.push(...withIds(entries));
        save(); refresh();
        bulk.value = skipped.join('\n');
        bulkMsg.textContent = `已添加 ${entries.length} 条。` +
          (skipped.length ? `有 ${skipped.length} 行缺少荷兰语或翻译，留在框里了。` : '');
      }, 'primary')), bulkMsg));

  resetAdd(false);
  refresh();
  onData = () => { if (!ul.querySelector('form')) refresh(); }; // 正在编辑某条时不打断
  show(
    btn('← 所有 list', () => go('/'), 'plain'),
    h('div', { className: 'row between' },
      title,
      h('div', {},
        btn('改名', () => {
          const n = prompt('list 名称', list.name);
          if (n && n.trim()) { list.name = n.trim(); save(); render(); }
        }, 'plain'),
        btn('删除 list', () => {
          if (!confirm(`删除「${list.name}」和里面的 ${list.entries.length} 条内容？此操作无法撤销。`)) return;
          lists = lists.filter(l => l !== list);
          save(); go('/');
        }, 'plain danger'))),
    h('h2', {}, '开始学习'), modes, resetBtn,
    h('h2', {}, '添加内容'), addBox, bulkBox,
    count, ul);
}

// ---------- 练习（翻译 / 组句共用） ----------
function practice(list, mode, entries) {
  const back = () => go('/list/' + list.id);
  const queue = entries.slice();
  const total = queue.length;
  const missed = new Set();
  next();

  // 按 id 找当前数据：另一个标签页保存过的话，手里的 list / entry 可能已经是旧对象
  function current() { return lists.find(l => l.id === list.id) || list; }
  function setProgress(entry, value) {
    const e = current().entries.find(x => x.id === entry.id);
    if (!e) return;
    e.progress = { ...e.progress, [mode]: value };
    save();
  }
  function getProgress(entry) {
    return Logic.state(current().entries.find(x => x.id === entry.id) || entry, mode);
  }

  function next() {
    if (!queue.length) return finish();
    const entry = queue[0];
    const area = h('div'), foot = h('div', { role: 'status' });
    const s = Logic.stats(pool(current(), mode), mode, Logic.day());
    const [main, sub] = entry.en ? [entry.en, entry.zh] : [entry.zh, ''];
    show(
      h('div', { className: 'row' }, btn('✕', back, 'plain', { ariaLabel: '退出练习' }),
        h('progress', { max: s.total, value: s.learned, ariaLabel: '学会进度' }),
        h('span', { className: 'muted' }, `已学会 ${s.learned} / ${s.total} · 剩 ${queue.length} 题`)),
      h('p', { className: 'muted gap' }, mode === 'build' ? '点击或拖动单词组成句子。点两个词之间的空隙，可以把单词插在那里。' : '翻译成荷兰语'),
      h('div', { className: 'prompt', style: 'margin-top:8px' }, main, sub && h('small', {}, sub)),
      area, foot);
    (mode === 'build' ? buildInput : typeInput)(entry, area, answer => grade(entry, answer, foot));
  }

  function grade(entry, answer, foot) {
    const result = Logic.check(answer, entry.nl);
    const good = result !== 'wrong';
    const before = getProgress(entry);
    const record = ok => setProgress(entry, Logic.grade(before, ok, Logic.day()));
    record(good); // 立刻保存，答完就关页面也不丢
    const advance = ok => {
      queue.shift();
      if (!ok) { missed.add(entry); queue.push(entry); } // 答错的稍后再出现一次
      next();
    };
    const cont = btn('继续', () => advance(good), 'primary');
    foot.replaceChildren(h('div', { className: 'feedback ' + (good ? 'ok' : 'bad') },
      h('strong', {}, { correct: '正确！', accent: '正确，注意重音符号', wrong: '不对，正确答案是' }[result]),
      h('div', { className: 'right', lang: 'nl' },
        good ? entry.nl : Logic.diff(answer, entry.nl).flatMap(w => [w.ok ? w.text : h('mark', {}, w.text), ' ']),
        speakBtn(entry.nl)),
      h('div', { className: 'row' }, cont,
        !good && answer && btn('我的答案也对', () => { record(true); advance(true); }))));
    cont.focus();
    speak(entry.nl);
  }

  function finish() {
    const wrong = [...missed];
    show(
      h('h1', {}, '练完了！'),
      h('p', { className: 'gap' }, `${total} 条里有 ${total - wrong.length} 条一次答对。`),
      h('p', { className: 'muted' }, progressText(current(), mode)),
      wrong.length > 0 && h('h2', {}, '需要再练'),
      wrong.length > 0 && h('ul', { className: 'entries' }, wrong.map(e => h('li', { className: 'entry' },
        h('span', { className: 'nl', lang: 'nl' }, e.nl), h('div', { className: 'trans' }, transText(e)), speakBtn(e.nl)))),
      h('div', { className: 'row gap' },
        wrong.length > 0 && btn('只练错的', () => practice(list, mode, Logic.shuffle(wrong)), 'primary'),
        btn('全部再来一遍', () => practice(list, mode, Logic.shuffle(entries))),
        btn('返回 list', back)));
  }
}

function typeInput(entry, area, submit) {
  const input = h('input', { className: 'answer', lang: 'nl', autocomplete: 'off', autocapitalize: 'off',
    spellcheck: false, ariaLabel: '荷兰语答案', placeholder: '输入荷兰语' });
  const controls = h('div', { className: 'row between gap' });
  const finish = answer => { input.readOnly = true; controls.remove(); submit(answer); };
  const insert = c => { input.setRangeText(c, input.selectionStart, input.selectionEnd, 'end'); input.focus(); };
  controls.append(
    h('div', { className: 'row' }, ['é', 'ë', 'ï', 'ö', 'ü'].map(c => btn(c, () => insert(c), '', { ariaLabel: '输入 ' + c }))),
    h('div', { className: 'row' }, btn('不知道', () => finish(''), 'plain'), h('button', { className: 'primary' }, '检查')));
  area.append(h('form', { onsubmit: e => {
    e.preventDefault();
    if (!input.readOnly && input.value.trim()) finish(input.value);
  } }, input, controls));
  input.focus();
}

function buildInput(entry, area, submit) {
  const tiles = Logic.scramble(entry.nl).map(text => ({ text }));
  let picked = [], at = 0, locked = false; // at：光标位置，下一个单词插在这里
  const slots = h('div', { className: 'row slots', ariaLabel: '你的句子', role: 'group' });
  const bank = h('div', { className: 'row bank', ariaLabel: '可选单词', role: 'group' });
  const checkBtn = btn('检查', () => finish(picked.map(t => t.text).join(' ')), 'primary');
  const controls = h('div', { className: 'row between gap' }, btn('不知道', () => finish(''), 'plain'), checkBtn);
  function finish(answer) { locked = true; controls.remove(); bank.remove(); draw(); submit(answer); }

  function remove(t) {
    const i = picked.indexOf(t);
    if (i < 0) return;
    picked.splice(i, 1);
    if (i < at) at--;
  }
  // 放到第 index 个空隙；如果是句子里已有的词，就是移动位置
  function place(t, index) {
    const from = picked.indexOf(t);
    remove(t);
    if (from >= 0 && from < index) index--;
    const atEnd = at === picked.length;
    picked.splice(index, 0, t);
    if (from < 0) at = index + 1;
    else if (atEnd) at = picked.length;
    else if (index < at) at++;
  }
  const gaps = () => [...slots.querySelectorAll('.insert')];
  const mark = index => gaps().forEach((g, i) => g.classList.toggle('on', i === index));

  // 离指针最近的空隙（先看哪一行，再看左右）；指针不在句子框附近时返回 -1
  function gapAt(x, y) {
    const box = slots.getBoundingClientRect(), pad = 24;
    if (x < box.left - pad || x > box.right + pad || y < box.top - pad || y > box.bottom + pad) return -1;
    const dist = gaps().map(g => {
      const r = g.getBoundingClientRect();
      return Math.max(r.top - y, y - r.bottom, 0) * 100 + Math.abs(x - (r.left + r.right) / 2);
    });
    return dist.indexOf(Math.min(...dist));
  }

  function word(t, onclick) {
    let start = null, dragging = false;
    const el = btn(t.text, () => { if (!dragging) onclick(); }, 'word', { lang: 'nl', disabled: locked });
    const reset = () => { start = null; el.classList.remove('dragging'); el.style.transform = ''; };
    el.addEventListener('pointerdown', e => {
      if (locked || e.button !== 0 || !e.isPrimary) return;
      start = e; dragging = false;
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', e => {
      if (!start) return;
      const dx = e.clientX - start.clientX, dy = e.clientY - start.clientY;
      if (!dragging && Math.hypot(dx, dy) < 6) return; // 手抖不算拖动
      dragging = true;
      el.classList.add('dragging');
      el.style.transform = `translate(${dx}px, ${dy}px)`;
      mark(gapAt(e.clientX, e.clientY));
    });
    el.addEventListener('pointerup', e => {
      if (!start) return;
      const index = dragging ? gapAt(e.clientX, e.clientY) : -1;
      reset();
      if (!dragging) return; // 普通点击交给 click
      if (index >= 0) place(t, index); else remove(t); // 拖出句子框 = 放回去
      draw();
    });
    el.addEventListener('pointercancel', () => { if (start) { reset(); mark(at); } });
    return el;
  }

  function draw() {
    const gap = i => btn('', () => { at = i; draw(); gaps()[i].focus({ focusVisible: false }); },
      'insert' + (i === at && !locked ? ' on' : ''),
      { disabled: locked, ariaLabel: i ? `插入到「${picked[i - 1].text}」后面` : '插入到句首' });
    slots.replaceChildren(gap(0), ...picked.flatMap((t, i) => [word(t, () => { remove(t); draw(); }), gap(i + 1)]));
    bank.replaceChildren(...tiles.filter(t => !picked.includes(t)).map(t => word(t, () => {
      place(t, at); draw();
      (bank.querySelector('button') || checkBtn).focus({ focusVisible: false });
    })));
    checkBtn.disabled = picked.length < tiles.length;
  }
  draw();
  area.append(slots, bank, controls);
}

// ---------- 背诵 ----------
function study(list) {
  let hide = null, slow = false; // hide: null | 'nl' | 'trans'
  const bar = h('div', { className: 'row gap' });
  const ul = h('ul', { className: 'entries gap' });
  function draw() {
    const toggle = (text, on, fn) => btn(text, () => { fn(); draw(); }, '', { ariaPressed: String(on) });
    bar.replaceChildren(
      toggle('遮住翻译', hide === 'trans', () => { hide = hide === 'trans' ? null : 'trans'; }),
      toggle('遮住荷兰语', hide === 'nl', () => { hide = hide === 'nl' ? null : 'nl'; }),
      toggle('慢速发音', slow, () => { slow = !slow; }));
    ul.replaceChildren(...list.entries.map(e => {
      const say = () => speak(e.nl, slow ? 0.55 : 0.9);
      const nl = btn(e.nl + ' 🔊', say, 'nl', { lang: 'nl', ariaLabel: '播放发音：' + e.nl });
      const trans = h('div', { className: 'trans' }, transText(e));
      const cover = (el, cls, after) => {
        const c = btn('点击显示', () => { box.replaceWith(el); if (after) after(); }, 'cover');
        const box = h('div', { className: cls }, c);
        return box;
      };
      return h('li', { className: 'entry pair' },
        hide === 'nl' ? cover(nl, '', say) : nl,
        hide === 'trans' ? cover(trans, 'trans') : trans);
    }));
  }
  draw();
  show(btn('← 返回 list', () => go('/list/' + list.id), 'plain'),
    h('h1', {}, list.name),
    h('p', { className: 'muted' }, '点击荷兰语听发音'),
    bar, voiceNotice(), ul);
}

// ---------- 路由 ----------
function route() { return location.hash.replace(/^#\//, '').split('/'); } // ['list', id, mode]
function render() {
  if (synth) synth.cancel();
  onData = Sync.onstatus = null;
  const [page, id, mode] = route();
  const list = page === 'list' && lists.find(l => l.id === id);
  if (!list) return home();
  const entries = pool(list, mode);
  if (!mode || !entries.length) return listPage(list);
  if (mode === 'study') return study(list);
  practice(list, mode, Logic.plan(entries, mode, Logic.day()));
}
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
render();
Sync.now();
if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
