// 用真实 UA + cookie 打开 B 站空间页，抓视频卡片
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
  const mid = process.argv[2];
  const out = process.argv[3];
  const targets = await getJSON('/json/list');
  const page = targets.find(t => t.type === 'page');

  // 先拿 buvid
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  let spi = {};
  try {
    const j = await fetch('https://api.bilibili.com/x/frontend/finger/spi', { headers: { 'User-Agent': UA } }).then(r => r.json());
    spi = j.data || {};
  } catch (e) { spi = {}; }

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
  await send('Network.enable');
  await send('Emulation.setUserAgentOverride', { userAgent: UA, acceptLanguage: 'zh-CN,zh;q=0.9', platform: 'Win32' });

  const cookies = [];
  if (spi.b_3) cookies.push({ name: 'buvid3', value: spi.b_3, domain: '.bilibili.com', path: '/' });
  if (spi.b_4) cookies.push({ name: 'buvid4', value: encodeURIComponent(spi.b_4), domain: '.bilibili.com', path: '/' });
  cookies.push({ name: 'b_nut', value: String(Math.floor(Date.now() / 1000)), domain: '.bilibili.com', path: '/' });
  for (const c of cookies) await send('Network.setCookie', c);

  await send('Page.navigate', { url: 'https://www.bilibili.com/' });
  await new Promise(r => setTimeout(r, 6000));
  await send('Page.navigate', { url: 'https://space.bilibili.com/' + mid + '/video' });
  await new Promise(r => setTimeout(r, 10000));
  for (let i = 0; i < 4; i++) {
    await send('Runtime.evaluate', { expression: 'window.scrollBy(0, 1200)' });
    await new Promise(r => setTimeout(r, 2000));
  }

  const expr = `(() => {
    const items = [];
    document.querySelectorAll('a[href*="/video/BV"]').forEach(a => {
      const t = (a.getAttribute('title') || a.textContent || '').trim().replace(/\\s+/g, ' ');
      if (t.length > 3) items.push({ t, href: a.getAttribute('href') });
    });
    const m = document.body.innerText.match(/(\\\\d+)\\\\s*视频/);
    return { text: document.body.innerText.slice(0, 200), n: items.length, items: items.slice(0, 100) };
  })()`;
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  const data = (r.result && r.result.result) ? r.result.result.value : null;
  fs.writeFileSync(out, JSON.stringify(data, null, 1));
  console.log(JSON.stringify(data && { n: data.n, sample: (data.items || []).slice(0, 4).map(x => x.t) }));
  ws.close();
})().catch(e => { console.error('ERR', e && e.message); process.exit(1); });
