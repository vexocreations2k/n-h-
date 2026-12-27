const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ADMIN_USER = process.env.ADMIN_USER || '';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const LOGIN = 'Basic ' + Buffer.from(`${ADMIN_USER}:${ADMIN_PASSWORD}`).toString('base64');
const failures = new Map();
const file = (...p) => path.join(__dirname, ...p);
const load = f => JSON.parse(fs.readFileSync(file('data', f), 'utf8'));
const CATS = load('categories.json');
const LOC = load('locations.json');
const DB = file('data', 'complaints.json');
// A damaged database stops the server here, so it is never overwritten.
const complaints = fs.existsSync(DB) ? load('complaints.json') : [];
const STATUSES = ['Pending', 'In Progress', 'Resolved'];
const hits = new Map();

const fail = (status, message) => Object.assign(new Error(message), { status });
const own = (o, k) => (o && k && Object.hasOwn(o, k) ? o[k] : null);
const hash = s => crypto.createHash('sha256').update(String(s)).digest();
// Ten wrong logins from one address block it for 10 minutes.
function requireAdmin(req) {
  const ip = req.socket.remoteAddress;
  const recent = (failures.get(ip) || []).filter(t => Date.now() - t < 600000);
  if (recent.length >= 10) throw fail(429, 'Too many wrong logins. Try again later.');
  const ok = ADMIN_USER && ADMIN_PASSWORD && crypto.timingSafeEqual(hash(req.headers.authorization || ''), hash(LOGIN));
  if (!ok) {
    failures.set(ip, [...recent, Date.now()]);
    throw fail(401, 'Wrong username or password');
  }
}

function save() {
  fs.writeFileSync(DB + '.tmp', JSON.stringify(complaints, null, 2));
  fs.renameSync(DB + '.tmp', DB);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) throw fail(413, 'Request is too large');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object') return body;
  } catch {}
  throw fail(400, 'Invalid request');
}

function validate(b) {
  const text = (k, max) => {
    const v = typeof b[k] === 'string' ? b[k].trim() : '';
    if (!v || v.length > max || v === '__other') throw fail(400, `Check the ${k} field`);
    return v;
  };
  const c = {
    categoryId: Number(b.categoryId),
    district: text('district', 80), taluk: text('taluk', 80),
    town: text('town', 80), area: text('area', 80),
    ward: text('ward', 3), description: text('description', 1000),
    name: text('name', 60), phone: text('phone', 10)
  };
  if (!CATS.some(x => x.id === c.categoryId)) throw fail(400, 'Choose a problem type');
  if (!own(own(LOC, c.district)?.taluks, c.taluk)) throw fail(400, 'Choose a district and taluk');
  if (!/^\d+$/.test(c.ward) || +c.ward < 1 || +c.ward > 200) throw fail(400, 'Choose a ward');
  if (!/^\d{10}$/.test(c.phone)) throw fail(400, 'Phone must be 10 digits');
  return c;
}

// At most 10 new complaints per address every 10 minutes.
function limit(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < 600000);
  if (recent.length >= 10) throw fail(429, 'Too many complaints. Try again later.');
  hits.set(ip, [...recent, now]);
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const send = (status, data) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  const route = `${req.method} ${url.pathname}`;

  if (route === 'GET /' || route === 'GET /index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(fs.readFileSync(file('public', 'index.html')));
  }
  if (route === 'GET /api/categories') return send(200, CATS);
  if (route === 'GET /api/locations') {
    const d = url.searchParams.get('district');
    const t = url.searchParams.get('taluk');
    const names = o => Object.entries(o).map(([en, v]) => [en, v.ta]);
    if (!d) return send(200, names(LOC));
    const district = own(LOC, d);
    if (!district) throw fail(404, 'District not found');
    if (!t) return send(200, names(district.taluks));
    const taluk = own(district.taluks, t);
    if (!taluk) throw fail(404, 'Taluk not found');
    return send(200, taluk.villages);
  }
  if (route === 'GET /api/complaints') {
    requireAdmin(req);
    return send(200, [...complaints].reverse());
  }
  if (route === 'POST /api/complaints') {
    const data = validate(await readJson(req));
    limit(req.socket.remoteAddress);
    const c = { ...data, id: complaints.reduce((m, x) => Math.max(m, x.id), 1000) + 1, status: 'Pending', createdAt: new Date().toISOString() };
    complaints.push(c);
    save();
    return send(201, { id: c.id });
  }
  const match = url.pathname.match(/^\/api\/complaints\/(\d+)$/);
  if (req.method === 'PATCH' && match) {
    requireAdmin(req);
    const { status } = await readJson(req);
    if (!STATUSES.includes(status)) throw fail(400, 'Unknown status');
    const c = complaints.find(x => x.id === Number(match[1]));
    if (!c) throw fail(404, 'Complaint not found');
    c.status = status;
    save();
    return send(200, { id: c.id, status });
  }
  throw fail(404, 'Not found');
}

http.createServer((req, res) => {
  handle(req, res).catch(err => {
    if (!err.status) console.error(err);
    res.writeHead(err.status || 500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: err.status ? err.message : 'Server error' }));
  });
}).listen(PORT, () => console.log(`Open http://localhost:${PORT}`));
