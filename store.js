// 本地数据和逐条合并。所有内容拆成小记录，两台设备各改各的也能合到一起：
//   l:<listId>          { name, pos }
//   e:<entryId>         { list, pos, nl, en, zh }
//   p:<entryId>:<mode>  { done } 或 { missed }
// 每条记录是 { data, ts, dirty }：data 为 null 表示已删除，ts 是修改时间，dirty 表示还没上传。
// 同一条记录两边都改过时，后改的生效。
(function (root) {
  const KEY = 'dutch-app-v2', OLD_KEY = 'dutch-app-v1';

  // Postgres 的 jsonb 会改变字段顺序，所以比较时先排序
  const canon = d => (d ? JSON.stringify(Object.entries(d).sort(([a], [b]) => (a < b ? -1 : 1))) : 'null');

  function flatten(lists) {
    const out = {};
    let last = 0;
    for (const l of [...lists].reverse()) { // 新 list 排前面，pos 越大越靠前
      if (l.pos == null) l.pos = Math.max(Date.now(), last + 1);
      last = Math.max(last, l.pos);
      out['l:' + l.id] = { name: l.name, pos: l.pos };
      let prev = 0;
      for (const e of l.entries) {
        if (e.pos == null) e.pos = Math.max(Date.now(), prev + 1);
        prev = Math.max(prev, e.pos);
        out['e:' + e.id] = { list: l.id, pos: e.pos, nl: e.nl, en: e.en, zh: e.zh };
        for (const [mode, p] of Object.entries(e.progress || {})) out[`p:${e.id}:${mode}`] = p;
      }
    }
    return out;
  }

  function build(recs) {
    const lists = new Map(), entries = new Map();
    const each = (kind, fn) => {
      for (const [key, r] of Object.entries(recs)) if (r.data && key.startsWith(kind)) fn(key.split(':'), r.data);
    };
    each('l:', ([, id], d) => lists.set(id, { id, name: d.name, pos: d.pos, entries: [] }));
    each('e:', ([, id], d) => {
      if (!lists.has(d.list)) return;
      const e = { id, nl: d.nl, en: d.en, zh: d.zh, pos: d.pos };
      entries.set(id, e);
      lists.get(d.list).entries.push(e);
    });
    each('p:', ([, id, mode], d) => {
      const e = entries.get(id);
      if (e) e.progress = { ...e.progress, [mode]: d };
    });
    const tie = (a, b) => (a.id < b.id ? -1 : 1);
    for (const l of lists.values()) l.entries.sort((a, b) => a.pos - b.pos || tie(a, b));
    return [...lists.values()].sort((a, b) => b.pos - a.pos || tie(a, b));
  }

  // 把页面上的 lists 和记录对比，改动过的标记为待上传
  function capture(recs, lists, now = Date.now()) {
    const before = flatten(build(recs)), after = flatten(lists);
    const set = (key, data) => {
      const old = recs[key];
      recs[key] = { data, ts: Math.max(now, old ? old.ts + 1 : 0), dirty: true };
    };
    for (const key in after) if (!recs[key] || canon(recs[key].data) !== canon(after[key])) set(key, after[key]);
    // 只删除之前看得见的；所属 list 还没同步到的内容不能误删
    for (const key in before) if (!(key in after)) set(key, null);
    return recs;
  }

  const pending = recs => Object.entries(recs).filter(([, r]) => r.dirty).map(([key, r]) => ({ key, data: r.data, ts: r.ts }));

  // 上传成功后合并服务器返回的记录。sent 之后又改过的仍保留为待上传。
  function merge(recs, sent, rows) {
    for (const s of sent) if (recs[s.key] && recs[s.key].ts === s.ts) delete recs[s.key].dirty;
    for (const r of rows) {
      const local = recs[r.key];
      if (!local || r.ts > local.ts || (r.ts === local.ts && !local.dirty)) recs[r.key] = { data: r.data, ts: r.ts };
    }
    return recs;
  }

  // { recs, cursor, uid }：cursor 是已经拉取到的服务器版本号，uid 是数据同步到的账号
  function read() {
    try {
      const db = JSON.parse(localStorage.getItem(KEY));
      if (db && db.recs) return db;
    } catch { /* 当作没有数据 */ }
    return { recs: {}, cursor: 0, uid: null };
  }
  const write = db => localStorage.setItem(KEY, JSON.stringify(db));

  // 旧版数据自动转成新格式（旧数据原样留着，不删除）
  function migrate() {
    if (localStorage.getItem(KEY)) return;
    try {
      const old = JSON.parse(localStorage.getItem(OLD_KEY));
      if (old && old.length) { const db = read(); capture(db.recs, old); write(db); }
    } catch { /* 旧数据无法读取时从空白开始 */ }
  }

  const api = { KEY, flatten, build, capture, pending, merge, read, write, migrate };
  if (typeof module !== 'undefined') module.exports = api; else root.Store = api;
})(typeof window !== 'undefined' ? window : globalThis);
