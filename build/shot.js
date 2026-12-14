// CDP 截图 + 控制台采集：node shot.js <url> <out.png> [waitMs] [evalJs]
const fs = require('fs');
const http = require('http');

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
  const waitMs = parseInt(process.argv[4] || '5000', 10);
  const evalJs = process.argv[5] || '';

  const targets = await getJSON('/json/list');
  const page = targets.find(t => t.type === 'page');
  if (!page) throw new Error('no page target');

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const logs = [];

  ws.addEventListener('message', ev => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); return; }
    if (msg.method === 'Runtime.consoleAPICalled') {
      logs.push('[console.' + msg.params.type + '] ' +
        msg.params.args.map(a => a.value !== undefined ? a.value : (a.description || '')).join(' '));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails;
      logs.push('[exception] ' + ((d.exception && d.exception.description) || d.text));
    }
    if (msg.method === 'Log.entryAdded') logs.push('[log] ' + msg.params.entry.text);
  });

  await new Promise(r => ws.addEventListener('open', r));
  const send = (method, params) => new Promise(res => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });

  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  var vp = (process.argv[6] || '1440x900').split('x');
  var vw = parseInt(vp[0], 10), vh = parseInt(vp[1], 10);
  await send('Emulation.setDeviceMetricsOverride', { width: vw, height: vh, deviceScaleFactor: vw < 600 ? 2 : 1, mobile: vw < 600 });

  await send('Page.navigate', { url });
  await new Promise(r => setTimeout(r, waitMs));

  let evalResult = null;
  if (evalJs) {
    const r = await send('Runtime.evaluate', { expression: evalJs, returnByValue: true, awaitPromise: true });
    evalResult = r.result && r.result.result ? r.result.result.value : r;
    await new Promise(r2 => setTimeout(r2, 2200));
  }

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));

  if (logs.length) console.log(logs.join('\n'));
  if (evalResult !== null) console.log('EVAL: ' + JSON.stringify(evalResult));
  ws.close();
})().catch(e => { console.error('ERR', e && e.message); process.exit(1); });
