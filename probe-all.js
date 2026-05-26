const dgram = require('dgram');
const server = dgram.createSocket('udp4');
const message = Buffer.from('irobotmcs');
const seen = new Set();

server.on('message', (msg, rinfo) => {
  const str = msg.toString();
  if (str === 'irobotmcs') return; // our own broadcast
  try {
    const parsed = JSON.parse(str);
    if (seen.has(parsed.robotid)) return;
    seen.add(parsed.robotid);
    console.log(`\n=== Robot at ${rinfo.address} ===`);
    console.log('  name     :', parsed.robotname);
    console.log('  sku      :', parsed.sku);
    console.log('  sw       :', parsed.sw);
    console.log('  ver      :', parsed.ver, '(protocol version — 2/3 = dorita980 OK, 4 = unsupported)');
    console.log('  proto    :', parsed.proto);
    console.log('  blid     :', parsed.robotid);
    console.log('  caps     :', JSON.stringify(parsed.cap));
  } catch (e) {}
});

server.on('listening', () => {
  server.setBroadcast(true);
  // Send a few broadcasts in case packets get lost
  for (let i = 0; i < 3; i++) {
    setTimeout(() => server.send(message, 0, message.length, 5678, '255.255.255.255'), i * 1000);
  }
  console.log('Broadcasting iRobot discovery (waiting 8s for all replies)...');
});

server.bind(5678);

setTimeout(() => {
  console.log(`\n\nFound ${seen.size} robot(s).`);
  process.exit(0);
}, 8000);
