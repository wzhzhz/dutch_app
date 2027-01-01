// 荷兰语 -> 英文建议。单词查 Wiktionary 词典，句子和变形词用 MyMemory 翻译，都不需要注册。
(function (root) {
  const words = typeof module !== 'undefined' ? require('./logic.js').words : root.Logic.words;
  const norm = s => words(s).join(' ').toLowerCase();
  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  const plain = html => html.replace(/<[^>]*>/g, '')
    .replace(/&#(x?)([\da-f]+);/gi, (m, x, n) => { try { return String.fromCodePoint(parseInt(n, x ? 16 : 10)); } catch { return ''; } })
    .replace(/&(\w+);/g, (m, n) => ENTITIES[n] || m)
    .replace(/\s+/g, ' ').trim();

  // 'de fiets' -> { article: 'de', word: 'fiets' }；句子返回 null
  function lookup(text) {
    const w = words(text);
    if (w.length === 1) return { article: '', word: w[0] };
    if (w.length === 2 && /^(de|het|een)$/i.test(w[0])) return { article: w[0].toLowerCase(), word: w[1] };
    return null;
  }

  // 太长的释义只留逗号前的几个词；还是太长就不要
  function short(s) {
    if (s.length <= 30) return s;
    const parts = s.split(/,\s*/);
    while (parts.length && (parts.length > 3 || parts.join(', ').length > 30)) parts.pop();
    return parts.join(', ');
  }

  // 词典释义 -> 简短的英文，各词性轮流取，常用义在前
  function fromWiktionary(json, article) {
    const groups = (json.nl || []).filter(g => !article || g.partOfSpeech === 'Noun').map(g => g.definitions
      .filter(d => d.definition && !d.definition.includes('form-of-definition')) // 跳过「某词的复数」这类说明
      .map(d => plain(d.definition).replace(/\([^()]*\)/g, '').split(';')
        .map(s => s.replace(/\s+/g, ' ').replace(/\s+,/g, ',').replace(/^[\s,:]+|[\s,.:]+$/g, '')).map(short).find(Boolean))
      .filter(Boolean));
    const out = [];
    for (let i = 0; groups.some(g => i < g.length); i++) for (const g of groups) if (i < g.length) out.push(g[i]);
    if (!article) return out;
    return out.map(s => s.replace(/^(an?|the) /i, ''))
      .map(s => (article !== 'een' ? 'the ' : /^[aeiou]/i.test(s) ? 'an ' : 'a ') + s);
  }

  // 只要原文完全一致的结果，不要「相似句子」的翻译
  function fromMyMemory(json, text) {
    return (json.matches || [])
      .filter(m => norm(m.segment || '') === norm(text) && Number(m.quality) > 0)
      .map(m => plain(m.translation || ''))
      .map(t => (lookup(text) ? t.replace(/^(The|An?) /, a => a.toLowerCase()).replace(/[.\s]+$/, '') : t))
      .filter(t => norm(t) !== norm(text)) // 翻译不了时会原样返回；真正同形的词（water）词典里有
      .filter(t => /\p{L}/u.test(t) && !/^MYMEMORY WARNING/i.test(t));
  }

  function combine(translated, dictionary) {
    const all = dictionary.length ? [...translated.slice(0, 1), ...dictionary] : translated.slice(0, 3);
    const seen = new Set();
    return all.filter(s => { const k = norm(s); return k && !seen.has(k) && seen.add(k); }).slice(0, 6);
  }

  const cache = new Map();
  async function get(url, signal) {
    const res = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (res.status === 404) return {};
    if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status });
    return res.json();
  }
  async function dictionary({ article, word }, signal) {
    for (const w of new Set([word, word.toLowerCase()])) {
      const r = fromWiktionary(await get('https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(w) + '?redirect=true', signal), article);
      if (r.length) return r;
    }
    return [];
  }
  async function translate(text, signal) {
    const json = await get('https://api.mymemory.translated.net/get?langpair=nl%7Cen&q=' + encodeURIComponent(text), signal);
    if (json.quotaFinished || Number(json.responseStatus) === 429) throw Object.assign(new Error('quota'), { status: 429 });
    return fromMyMemory(json, text);
  }

  // 返回 { items, problem }，problem 是 '' | 'quota' | 'network'
  async function find(text, signal) {
    const q = text.trim(), one = lookup(q);
    if (cache.has(q)) return cache.get(q);
    const [t, d] = await Promise.allSettled([translate(q, signal), one ? dictionary(one, signal) : []]);
    const items = combine(t.value || [], d.value || []);
    const failed = [t, d].filter(r => r.status === 'rejected');
    const problem = !failed.length ? '' : failed.some(r => r.reason.status === 429) ? 'quota' : 'network';
    if (!problem) cache.set(q, { items, problem });
    return { items, problem };
  }

  const api = { lookup, fromWiktionary, fromMyMemory, combine, find };
  if (typeof module !== 'undefined') module.exports = api; else root.Suggest = api;
})(typeof window !== 'undefined' ? window : globalThis);
