const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./store.js');
const entry = (id, extra) => ({ id, nl: id, en: 'x', zh: '', ...extra });
const ids = lists => lists.map(l => [l.id, l.entries.map(e => e.id)]);

test('拆开再组合，内容、顺序、进度不变', () => {
  const lists = [{ id: 'new', name: 'N', entries: [] },
    { id: 'old', name: 'O', entries: [entry('b', { progress: { build: { done: '2027-01-01' } } }), entry('a')] }];
  const recs = S.capture({}, lists);
  assert.deepEqual(ids(S.build(recs)), [['new', []], ['old', ['b', 'a']]]);
  assert.deepEqual(S.build(recs)[1].entries[0].progress, { build: { done: '2027-01-01' } });
});
test('只有改动过的记录待上传；字段顺序不同不算改动', () => {
  const recs = S.capture({}, [{ id: 'l', name: 'L', entries: [entry('a'), entry('b')] }]);
  S.merge(recs, S.pending(recs), []);
  const d = recs['e:a'].data;
  recs['e:a'].data = { zh: d.zh, pos: d.pos, nl: d.nl, list: d.list, en: d.en };
  const lists = S.build(recs);
  lists[0].entries[1].progress = { translate: { missed: '2027-01-01' } };
  S.capture(recs, lists);
  assert.deepEqual(S.pending(recs).map(r => r.key), ['p:b:translate']);
});
test('两台设备：一边改翻译，一边记进度，都保留；上传期间的新改动不丢', () => {
  const recs = S.capture({}, [{ id: 'l', name: 'L', entries: [entry('a')] }], 100);
  const sent = S.pending(recs);
  const lists = S.build(recs);
  lists[0].entries[0].en = 'changed';
  S.capture(recs, lists, 200);
  S.merge(recs, sent, [{ key: 'p:a:translate', data: { done: '2027-01-01' }, ts: 150 }, { key: 'e:a', ...sent.find(r => r.key === 'e:a') }]);
  const e = S.build(recs)[0].entries[0];
  assert.equal(e.en, 'changed');
  assert.deepEqual(e.progress, { translate: { done: '2027-01-01' } });
  assert.deepEqual(S.pending(recs).map(r => r.key), ['e:a']);
});
test('删除会同步；list 还没到的内容不会被误删', () => {
  const recs = S.capture({}, [{ id: 'l', name: 'L', entries: [entry('a')] }]);
  S.merge(recs, S.pending(recs), [{ key: 'e:z', data: { list: 'later', pos: 1, nl: 'z', en: 'z', zh: '' }, ts: 5 }]);
  S.capture(recs, []);
  assert.deepEqual(S.pending(recs).map(r => [r.key, r.data]).sort(), [['e:a', null], ['l:l', null]]);
  assert.ok(recs['e:z'].data);
});
