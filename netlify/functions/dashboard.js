// Data for the private orders page (orders.html). Nothing is returned without the dashboard password.
const crypto = require('crypto');
const { stripe, isOurs, toOrder, paidOrders, json } = require('../lib/shop');
const { emailReady, sendConfirmation } = require('../lib/email');

const COOKIE = '__Host-bayobowls', DAYS = 30;
const password = () => { const p = process.env.DASHBOARD_PASSWORD || ''; return p.length >= 10 ? p : ''; };
const sign = exp => crypto.createHmac('sha256', password() + '|' + (process.env.STRIPE_SECRET_KEY || '')).update('dashboard|' + exp).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());
const cookie = (value, age) => ({ 'Set-Cookie': `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict` });

function signedIn(event) {
  const m = ((event.headers && (event.headers.cookie || event.headers.Cookie)) || '').match(/__Host-bayobowls=(\d+)\.([0-9a-f]+)/);
  return !!m && Number(m[1]) > Date.now() && same(m[2], sign(m[1]));
}

exports.handler = async (event) => {
  if (!password()) return json(503, { error: 'setup' });
  try {
    if (event.httpMethod === 'GET') {
      if (!signedIn(event)) return json(401, { error: 'signin' });
      const { orders, complete } = await paidOrders(730);
      return json(200, { orders, complete, emailReady: emailReady(), testMode: /_test_/.test(process.env.STRIPE_SECRET_KEY || '') });
    }
    if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
    const body = JSON.parse(event.body);

    if (body.action === 'signin') {
      if (!same(body.password, password())) {
        await new Promise(r => setTimeout(r, 1500));   // slows down guessing
        return json(401, { error: 'wrong' });
      }
      const exp = Date.now() + DAYS * 86400000;
      return json(200, { ok: true }, cookie(exp + '.' + sign(exp), DAYS * 86400));
    }
    if (body.action === 'signout') return json(200, { ok: true }, cookie('', 0));
    if (!signedIn(event)) return json(401, { error: 'signin' });

    if (!/^pi_[A-Za-z0-9]+$/.test(body.id)) return json(400, { error: 'bad order' });
    const intent = await stripe().paymentIntents.retrieve(body.id, { expand: ['latest_charge'] });
    if (!isOurs(intent) || intent.status !== 'succeeded') return json(404, { error: 'not found' });

    if (body.action === 'pickup') {
      const at = body.pickedUp ? new Date().toISOString() : '';
      await stripe().paymentIntents.update(body.id, { metadata: { picked_up_at: at } });
      return json(200, { pickedUpAt: at });
    }
    if (body.action === 'email') {
      if (!emailReady()) return json(409, { error: 'email-setup' });
      return json(200, { emailSentAt: await sendConfirmation(toOrder(intent)) });
    }
    return json(400, { error: 'unknown' });
  } catch (err) {
    console.error('dashboard:', err.message);
    return json(500, { error: 'failed' });
  }
};
