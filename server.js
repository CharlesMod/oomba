require('dotenv').config();
const express = require('express');
const http = require('http');
const fs = require('fs');
const { WebSocketServer } = require('ws');
const dorita980 = require('dorita980');
const path = require('path');

const PORT = process.env.PORT || 3030;
const STREAM_URL = process.env.STREAM_URL || '';

const robotsConfig = JSON.parse(fs.readFileSync(path.join(__dirname, 'robots.json'), 'utf8'));

const robots = new Map(); // id -> { cfg, client, state }

for (const cfg of robotsConfig) {
  console.log(`Connecting to ${cfg.name} (${cfg.id}) at ${cfg.ip}...`);
  const client = new dorita980.Local(cfg.blid, cfg.password, cfg.ip);
  const entry = { cfg, client, state: {} };
  robots.set(cfg.id, entry);

  client.on('connect',  () => console.log(`[${cfg.id}] MQTT connected`));
  client.on('close',    () => console.log(`[${cfg.id}] MQTT closed`));
  client.on('offline',  () => console.log(`[${cfg.id}] MQTT offline`));
  client.on('state', (state) => {
    entry.state = state;
    broadcast({ type: 'state', id: cfg.id, state });
  });
}

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/config', (_req, res) => {
  res.json({
    streamUrl: STREAM_URL,
    robots: robotsConfig.map(r => ({ id: r.id, name: r.name, ip: r.ip })),
  });
});

app.get('/api/robots/:id/state', (req, res) => {
  const r = robots.get(req.params.id);
  if (!r) return res.status(404).json({ error: 'unknown robot' });
  res.json(r.state);
});

const commandFns = {
  start:  (c) => c.start(),
  stop:   (c) => c.stop(),
  pause:  (c) => c.pause(),
  resume: (c) => c.resume(),
  dock:   (c) => c.dock(),
  find:   (c) => c.find(),
  wake:   (c) => c.wake(),
  train:  (c) => c.train(),
  evac:   (c) => c.evac(),
};

app.post('/api/robots/:id/command/:name', async (req, res) => {
  const r = robots.get(req.params.id);
  if (!r) return res.status(404).json({ error: 'unknown robot' });
  const fn = commandFns[req.params.name];
  if (!fn) return res.status(400).json({ error: 'unknown command' });
  try {
    const result = await fn(r.client);
    res.json({ ok: true, result });
  } catch (e) {
    res.status(500).json({ error: e.message || String(e) });
  }
});

app.post('/api/robots/:id/goto', async (req, res) => {
  const r = robots.get(req.params.id);
  if (!r) return res.status(404).json({ error: 'unknown robot' });
  const { x, y, size = 400 } = req.body || {};
  if (typeof x !== 'number' || typeof y !== 'number') {
    return res.status(400).json({ error: 'x and y (numbers, mm) required' });
  }
  const pmap = r.state.pmaps && r.state.pmaps[0];
  if (!pmap) return res.status(400).json({ error: 'no pmap available — run a full mission once to build one' });
  const pmap_id = Object.keys(pmap)[0];
  const user_pmapv_id = pmap[pmap_id];

  const payload = {
    ordered: 1,
    pmap_id,
    user_pmapv_id,
    regions: [{
      type: 'rid',
      region_id: '0',
      params: { cx: x, cy: y, w: size, h: size, angle: 0 },
    }],
  };

  console.log(`[${r.cfg.id}] GOTO payload:`, JSON.stringify(payload));
  try {
    const result = await r.client.cleanRoom(payload);
    res.json({ ok: true, sent: payload, result });
  } catch (e) {
    res.status(500).json({ error: e.message || String(e), sent: payload });
  }
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

function broadcast(msg) {
  const data = JSON.stringify(msg);
  wss.clients.forEach(c => c.readyState === 1 && c.send(data));
}

wss.on('connection', (ws) => {
  // Send current state for every robot
  for (const [id, r] of robots) {
    ws.send(JSON.stringify({ type: 'state', id, state: r.state }));
  }
});

server.listen(PORT, () => {
  console.log(`Dashboard:  http://localhost:${PORT}`);
  console.log(`Stream URL: ${STREAM_URL || '(not configured)'}`);
  console.log(`Robots:     ${[...robots.keys()].join(', ')}`);
});
