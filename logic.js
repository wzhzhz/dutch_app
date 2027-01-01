// 纯逻辑，不碰页面：判题、打乱单词、解析批量粘贴。浏览器和 Node 测试共用。
(function (root) {
  const PUNCT = /[.,!?;:"“”„«»()…。，！？；：]/g;
  const HAN = /\p{Script=Han}/u;

  // 句子 -> 单词。去掉标点，但保留 's avonds / foto's 里的撇号和连字符。
  function words(text) {
    return text.normalize('NFC').replace(/[’‘`]/g, "'").replace(PUNCT, ' ')
      .split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w));
  }
  const norm = text => words(text).join(' ').toLowerCase();
  const stripAccents = s => s.normalize('NFD').replace(/\p{M}/gu, '');

  // 'correct' | 'accent'（只差重音符号，也算对） | 'wrong'
  function check(answer, target) {
    const a = norm(answer), t = norm(target);
    if (!a) return 'wrong';
    if (a === t) return 'correct';
    return stripAccents(a) === stripAccents(t) ? 'accent' : 'wrong';
  }

  // 正确答案逐词标记：用户写对了哪些（最长公共子序列）
  function diff(answer, target) {
    const a = words(answer).map(w => w.toLowerCase());
    const shown = words(target), t = shown.map(w => w.toLowerCase());
    const L = Array.from({ length: a.length + 1 }, () => Array(t.length + 1).fill(0));
    for (let i = a.length - 1; i >= 0; i--)
      for (let j = t.length - 1; j >= 0; j--)
        L[i][j] = a[i] === t[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const ok = Array(t.length).fill(false);
    for (let i = 0, j = 0; i < a.length && j < t.length;) {
      if (a[i] === t[j]) { ok[j] = true; i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) i++;
      else j++;
    }
    return shown.map((text, j) => ({ text, ok: ok[j] }));
  }

  function shuffle(items) {
    const r = items.slice();
    for (let i = r.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [r[i], r[j]] = [r[j], r[i]];
    }
    return r;
  }

  // 打乱单词，并保证不会刚好是原来的顺序
  function scramble(text) {
    const w = words(text);
    if (new Set(w).size < 2) return w;
    let r;
    do r = shuffle(w); while (r.every((x, i) => x === w[i]));
    return r;
  }

  // 每行：荷兰语 ; 英文 ; 中文。也支持 Tab（从 Excel/Quizlet 复制）和 |。自动识别中英文。
  function parseBulk(text) {
    const entries = [], skipped = [];
    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const parts = line.split(line.includes('\t') ? '\t' : /[;；|]/).map(s => s.trim());
      const e = { nl: parts[0], en: '', zh: '' };
      for (const p of parts.slice(1).filter(Boolean)) {
        const key = HAN.test(p) ? 'zh' : 'en';
        e[key] = e[key] ? e[key] + ' / ' + p : p;
      }
      if (words(e.nl).length && (e.en || e.zh)) entries.push(e); else skipped.push(line);
    }
    return { entries, skipped };
  }

  // ---- 学习进度 ----
  // entry.progress[mode] = { done: 学会日期 } 或 { missed: 最近答错日期 }，日期是本地的 YYYY-MM-DD
  function day(d = new Date()) {
    const two = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  }
  const state = (e, mode) => (e.progress && e.progress[mode]) || {};

  // 返回答题后的新状态。当天错过的，当天再答对也不算学会。
  function grade(prev, ok, today) {
    if (!ok) return { missed: today };
    return prev.done || prev.missed === today ? prev : { done: today };
  }

  function stats(entries, mode, today) {
    const s = entries.map(e => state(e, mode));
    return {
      total: s.length,
      learned: s.filter(x => x.done).length,
      today: s.filter(x => x.done === today).length,
      missedToday: s.filter(x => x.missed === today).length,
    };
  }

  // 本轮题目：以前错的 -> 没学过的 -> 今天错过的。全部学会后就是整体复习。
  function plan(entries, mode, today) {
    const left = entries.filter(e => !state(e, mode).done);
    if (!left.length) return shuffle(entries);
    const rank = e => { const m = state(e, mode).missed; return !m ? 1 : m === today ? 2 : 0; };
    return [0, 1, 2].flatMap(r => shuffle(left.filter(e => rank(e) === r)));
  }

  const api = { day, state, grade, stats, plan, words, check, diff, shuffle, scramble, parseBulk };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(typeof window !== 'undefined' ? window : globalThis);
