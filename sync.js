// 登录和云端同步，直接调用 Supabase 的 HTTP 接口
window.Sync = (function () {
  const { url, key } = window.SYNC_CONFIG || {};
  const enabled = !!(url && key);
  const base = enabled ? url.replace(/\/+$/, '') : '';
  const SESSION = 'dutch-app-session';
  let timer, running = false, again = false;
  const api = { enabled, status: '', onstatus: null, onpull: null, session, login, logout, schedule, now };

  function session() {
    try { return JSON.parse(localStorage.getItem(SESSION)); } catch { return null; }
  }
  function setStatus(text) { api.status = text; if (api.onstatus) api.onstatus(); }

  async function post(path, body, token) {
    const text = JSON.stringify(body);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 20000);
    try {
      const res = await fetch(base + path, {
        method: 'POST', body: text, signal: ctl.signal,
        keepalive: text.length < 15000, // 切到后台时也尽量传完
        headers: { 'Content-Type': 'application/json', apikey: key, ...(token && { Authorization: 'Bearer ' + token }) },
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw Object.assign(new Error((json && (json.msg || json.message || json.error_description)) || 'HTTP ' + res.status), { status: res.status });
      return json;
    } finally { clearTimeout(t); }
  }
  function keep(r) {
    const s = { access: r.access_token, refresh: r.refresh_token, expires: Date.now() + r.expires_in * 1000, uid: r.user.id, email: r.user.email };
    localStorage.setItem(SESSION, JSON.stringify(s));
    return s;
  }

  async function login(email, password) {
    const s = keep(await post('/auth/v1/token?grant_type=password', { email, password }));
    const db = Store.read();
    if (db.uid !== s.uid) { // 第一次登录这个账号：本机内容全部上传，并从头拉取
      db.uid = s.uid;
      db.cursor = 0;
      for (const r of Object.values(db.recs)) r.dirty = true;
      Store.write(db);
    }
    now();
  }
  function logout() {
    localStorage.removeItem(SESSION); // 本机内容保留
    setStatus('');
  }

  async function fresh(force) {
    const s = session();
    if (!s) throw Object.assign(new Error('logged out'), { status: 401 });
    if (!force && s.expires - Date.now() > 60000) return s;
    try {
      const r = await post('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh });
      if (!session()) throw Object.assign(new Error('logged out'), { status: 401 }); // 等待期间退出了登录
      return keep(r);
    } catch (e) {
      if ([400, 401, 403].includes(e.status)) { logout(); e.expired = true; }
      throw e;
    }
  }

  async function round() {
    let s = await fresh();
    for (;;) {
      const db = Store.read();
      if (db.uid !== s.uid) return;
      const sent = Store.pending(db.recs);
      const body = { since: db.cursor, changes: sent };
      let rows;
      try { rows = await post('/rest/v1/rpc/sync', body, s.access); }
      catch (e) {
        if (e.status !== 401) throw e;
        s = await fresh(true);
        rows = await post('/rest/v1/rpc/sync', body, s.access);
      }
      const latest = Store.read(); // 等待期间用户可能又改了内容
      if (latest.uid !== s.uid) return;
      Store.merge(latest.recs, sent, rows);
      if (rows.length) latest.cursor = rows[rows.length - 1].rev;
      Store.write(latest);
      if (rows.length && api.onpull) api.onpull();
      if (rows.length < 1000) return;
    }
  }

  async function now() {
    clearTimeout(timer);
    if (!enabled || !session()) return;
    if (running) { again = true; return; }
    running = true;
    setStatus('正在同步…');
    try {
      // 同一浏览器开多个标签页时轮流同步
      await (navigator.locks ? navigator.locks.request('dutch-sync', round) : round());
      if (session()) setStatus('已同步 ' + new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }));
    } catch (e) {
      if (e.expired) setStatus('登录已过期，请重新登录。内容都还在本机。');
      else if (session()) setStatus(e.status ? `同步失败（${e.message}），稍后自动重试` : '现在连不上网络，联网后自动同步');
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }
  function schedule() {
    if (!enabled) return;
    clearTimeout(timer);
    timer = setTimeout(now, 1500);
  }

  addEventListener('online', now);
  document.addEventListener('visibilitychange', now); // 打开时拉取，切走时上传
  setInterval(() => { if (!document.hidden) now(); }, 60000);
  return api;
})();
