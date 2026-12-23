// Shared by the website's functions: prices, pickup dates, reading and updating orders.
// Orders and customer details live in Stripe, never in this repository.
const fs = require('fs');
const path = require('path');

const SOURCE = 'bayobowls-website';
const FIRST_PICKUP = '2027-01-09';       // no pickup date is ever earlier than this Saturday
const SLOTS = {                          // must match ORDER_DAYS in menu.html
  'Saturday, 2 to 4 PM': { afterWednesday: 3, time: '2 to 4 PM' },
  'Sunday, 2 to 4 PM':   { afterWednesday: 4, time: '2 to 4 PM', closed: true },  // no longer offered; kept so older orders still show their time
  'Sunday, 5 to 6 PM':   { afterWednesday: 4, time: '5 to 6 PM' }
};

function stripe() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set');
  return require('stripe')(process.env.STRIPE_SECRET_KEY);
}

// ----- Menu: names and prices are read from menu.html, so they only ever change in one place -----
let menuCache;
async function menu() {
  if (menuCache) return menuCache;
  let html;
  for (const dir of [process.env.LAMBDA_TASK_ROOT, process.cwd()]) {
    try { if (dir) { html = fs.readFileSync(path.join(dir, 'menu.html'), 'utf8'); break; } } catch (e) {}
  }
  if (!html) html = await (await fetch(process.env.URL + '/menu.html')).text();
  const dishes = {}, plans = {};
  for (const m of html.matchAll(/onclick="addToCart\('([^']+)','([^']*)',([\d.]+),/g)) {
    dishes[m[1]] = { name: m[2].replace(/&amp;/g, '&'), price: Math.round(parseFloat(m[3]) * 100) };
  }
  for (const m of html.matchAll(/id: '(plan-[a-z]+)',\s+name: '([^']+)', price: ([\d.]+), meals: (\d+), sides: (\d+)/g)) {
    plans[m[1]] = { name: m[2], price: Math.round(parseFloat(m[3]) * 100), count: Number(m[4]) + Number(m[5]) };
  }
  if (!Object.keys(dishes).length || !Object.keys(plans).length) throw new Error('Could not read the menu');
  return (menuCache = { dishes, plans });
}

// Turns what the browser sent into order lines with our own prices. Returns null if anything is off.
async function priceCart(cart) {
  const { dishes, plans } = await menu();
  if (!Array.isArray(cart) || !cart.length || cart.length > 40) return null;
  const items = [];
  for (const line of cart) {
    const qty = Number(line && line.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 100) return null;
    if (Array.isArray(line.dishIds)) {
      const plan = plans[Object.keys(plans).find(id => String(line.id).startsWith(id + '-'))];
      if (!plan || line.dishIds.length !== plan.count || !line.dishIds.every(id => Object.hasOwn(dishes, id))) return null;
      const tally = {};
      line.dishIds.forEach(id => { tally[id] = (tally[id] || 0) + 1; });
      items.push({ n: plan.name, q: qty, c: plan.price, p: Object.keys(tally).map(id => (tally[id] > 1 ? tally[id] + ' x ' : '') + dishes[id].name) });
    } else {
      if (!Object.hasOwn(dishes, line.id)) return null;
      items.push({ n: dishes[line.id].name, q: qty, c: dishes[line.id].price });
    }
  }
  return { items, total: items.reduce((s, i) => s + i.c * i.q, 0) };
}

// ----- Pickup dates: orders close Wednesday at midnight, California time -----
function pickupDate(slot, now = new Date()) {
  const s = SLOTS[slot];
  if (!s || s.closed) return null;
  const today = new Date(now.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }) + 'T12:00:00Z');
  const first = new Date(FIRST_PICKUP + 'T12:00:00Z');
  const d = new Date(today);
  d.setUTCDate(d.getUTCDate() + (3 - d.getUTCDay() + 7) % 7 + s.afterWednesday);
  const offset = s.afterWednesday - 3;
  first.setUTCDate(first.getUTCDate() + offset);
  return (d < first ? first : d).toISOString().slice(0, 10);
}
function longDate(iso) {
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'long', month: 'long', day: 'numeric' });
}

// ----- Orders in Stripe. Each text field there holds at most 500 characters, so items are split up. -----
function packItems(items) {
  const text = JSON.stringify(items), out = {};
  for (let i = 0; i * 490 < text.length; i++) out['items_' + (i + 1)] = text.slice(i * 490, (i + 1) * 490);
  return out;
}
function unpackItems(meta) {
  let text = '';
  for (let i = 1; meta['items_' + i]; i++) text += meta['items_' + i];
  try { return JSON.parse(text); } catch (e) { return []; }
}
function isOurs(pi) { return !!pi && pi.metadata && pi.metadata.source === SOURCE; }

function toOrder(pi) {
  const m = pi.metadata;
  const charge = pi.latest_charge && typeof pi.latest_charge === 'object' ? pi.latest_charge : null;
  return {
    id: pi.id,
    number: pi.id.slice(-6).toUpperCase(),
    created: pi.created,
    total: pi.amount,
    refunded: charge ? charge.amount_refunded : 0,
    name: m.customer_name || '', email: m.customer_email || '', phone: m.customer_phone || '',
    promos: m.promos === 'yes',
    pickupDate: m.pickup_date || '',
    slot: m.pickup_slot || '',
    time: (SLOTS[m.pickup_slot] || {}).time || '',
    items: unpackItems(m),
    pickedUpAt: m.picked_up_at || '',
    emailSentAt: m.email_sent_at || '',
    alertedAt: m.owner_alerted_at || '',
    refundEmailed: Number(m.refund_emailed_cents) || 0   // how much of the refund the customer has been told about
  };
}

async function paidOrders(sinceDays, max = 3000) {
  const found = [];
  let seen = 0;
  const since = Math.floor(Date.now() / 1000) - sinceDays * 86400;
  for await (const pi of stripe().paymentIntents.list({ limit: 100, created: { gte: since }, expand: ['data.latest_charge'] })) {
    if (isOurs(pi) && pi.status === 'succeeded') found.push(toOrder(pi));
    if (++seen >= max) return { orders: found, complete: false };
  }
  return { orders: found, complete: true };
}

const json = (statusCode, body, headers) => ({
  statusCode,
  headers: Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, headers),
  body: JSON.stringify(body)
});

module.exports = { SOURCE, stripe, menu, priceCart, pickupDate, longDate, packItems, isOurs, toOrder, paidOrders, json };
