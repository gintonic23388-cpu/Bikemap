// CDP 抓 B 站空间页：导航 + 滚动 + 从 DOM 提取视频卡片 title/href
const http = require('http');
const fs = require('fs');

function getJSON(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: 9222, path }, r => {
      let d = '';
      r.on('data', c => (d += c));
      r.on('end', () => res(JSON.parse(d)));
    }).on('error', rej);
  });
}

(async () => {
  const url = process.argv[2];
  const out = process.argv[3];
  const targets = await getJSON('/json/list');
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const send = (m, p) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  await new Promise(r => ws.addEventListener('open', r));
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url });
  await new Promise(r => setTimeout(r, 9000));

  // 滚两屏，触发懒加载
  for (let i = 0; i < 3; i++) {
    await send('Runtime.evaluate', { expression: 'window.scrollBy(0, 900)' });
    await new Promise(r => setTimeout(r, 1800));
  }

  const expr = `(() => {
    const out = [];
    document.querySelectorAll('a[href*="/video/BV"]').forEach(a => {
      const t = (a.getAttribute('title') || a.textContent || '').trim().replace(/\\s+/g, ' ');
      if (t && t.length > 3) out.push({ t, href: a.getAttribute('href') });
    });
    const seen = {}, uniq = [];
    for (const v of out) { if (!seen[v.href]) { seen[v.href] = 1; uniq.push(v); } }
    return { title: document.title, n: uniq.length, items: uniq.slice(0, 80) };
  })()`;
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  const data = r.result && r.result.result ? r.result.result.value : null;
  fs.writeFileSync(out, JSON.stringify(data, null, 1));
  console.log(JSON.stringify(data && { title: data.title, n: data.n, first: (data.items || []).slice(0, 5) }));
  ws.close();
})().catch(e => { console.error('ERR', e && e.message); process.exit(1); });
