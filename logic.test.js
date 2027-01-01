// 运行：node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('./logic.js');

test('判题忽略大小写、标点、多余空格', () => {
  assert.equal(L.check(' ik  ga naar huis', 'Ik ga naar huis.'), 'correct');
  assert.equal(L.check('ja ik kom', 'Ja, ik kom!'), 'correct');
  assert.equal(L.check('foto’s', "foto's"), 'correct');
});
test('重音符号不同单独提示，错误和空答案判错', () => {
  assert.equal(L.check('een cafe', 'een café'), 'accent');
  assert.equal(L.check('ik ga huis', 'Ik ga naar huis.'), 'wrong');
  assert.equal(L.check('', 'huis'), 'wrong');
});
test('拆词保留撇号和连字符', () => {
  assert.deepEqual(L.words("'s Avonds, in Noord-Holland ..."), ["'s", 'Avonds', 'in', 'Noord-Holland']);
});
test('diff 标出漏掉的词', () => {
  assert.deepEqual(L.diff('ik ga huis', 'Ik ga naar huis.').filter(w => !w.ok).map(w => w.text), ['naar']);
});
test('打乱后词不丢且顺序改变；无法打乱时不死循环', () => {
  for (let i = 0; i < 200; i++) {
    const r = L.scramble('Ik ga naar huis.');
    assert.notDeepEqual(r, ['Ik', 'ga', 'naar', 'huis']);
    assert.deepEqual([...r].sort(), ['Ik', 'ga', 'huis', 'naar']);
  }
  assert.deepEqual(L.scramble('ja ja'), ['ja', 'ja']);
});
test('批量解析：识别中英文，报告无效行', () => {
  const r = L.parseBulk('de hond ; the dog ; 狗\nhet huis\thouse\nde kat；猫\nfout\n\n');
  assert.deepEqual(r.entries, [
    { nl: 'de hond', en: 'the dog', zh: '狗' },
    { nl: 'het huis', en: 'house', zh: '' },
    { nl: 'de kat', en: '', zh: '猫' }]);
  assert.deepEqual(r.skipped, ['fout']);
});

test('进度：答对算学会；当天错的当天不算，第二天答对才算', () => {
  const d1 = '2027-01-01', d2 = '2027-01-02';
  assert.deepEqual(L.grade({}, true, d1), { done: d1 });
  const missed = L.grade({}, false, d1);
  assert.deepEqual(L.grade(missed, true, d1), { missed: d1 });
  assert.deepEqual(L.grade(missed, true, d2), { done: d2 });
  assert.deepEqual(L.grade({ done: d1 }, true, d2), { done: d1 });
  assert.deepEqual(L.grade({ done: d1 }, false, d2), { missed: d2 });
});
test('第二天继续：200 条学会 39、错 3，剩 161 条，昨天错的排最前', () => {
  const entries = Array.from({ length: 200 }, (_, i) => ({ id: i, progress:
    i < 39 ? { translate: { done: '2027-01-01' } } : i < 42 ? { translate: { missed: '2027-01-01' } } : undefined }));
  const q = L.plan(entries, 'translate', '2027-01-02');
  assert.equal(q.length, 161);
  assert.deepEqual(q.slice(0, 3).map(e => e.id).sort(), [39, 40, 41]);
  assert.deepEqual(L.plan(entries, 'translate', '2027-01-01').slice(-3).map(e => e.id).sort(), [39, 40, 41]);
  assert.deepEqual(L.stats(entries, 'translate', '2027-01-01'), { total: 200, learned: 39, today: 39, missedToday: 3 });
  assert.equal(L.plan(entries, 'build', '2027-01-02').length, 200);
});
