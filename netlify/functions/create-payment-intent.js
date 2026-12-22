// Starts a payment. The price is worked out here from menu.html, not taken from the browser.
const { SOURCE, stripe, priceCart, pickupDate, longDate, packItems, json } = require('../lib/shop');

const clean = (v, max) => String(v || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  let body;
  try { body = JSON.parse(event.body) || {}; } catch (e) { return json(400, { error: 'Bad request' }); }

  try {
    const name = clean(body.name, 120), email = clean(body.email, 200), phone = clean(body.phone, 40);
    if (!name || !phone || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(email)) return json(400, { error: 'Please check your name, email and phone number.' });

    const date = pickupDate(body.pickupSlot);
    if (!date) return json(400, { error: 'Please choose a pickup time.' });

    const priced = await priceCart(body.cart);
    if (!priced || priced.total !== Math.round(Number(body.amount) * 100)) {
      return json(409, { error: 'Our menu just changed. Please refresh the page and check your cart.' });
    }

    const intent = await stripe().paymentIntents.create({
      amount: priced.total,
      currency: 'usd',
      automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
      description: 'Bayo Bowls order: ' + name,
      metadata: Object.assign({
        source: SOURCE,
        customer_name: name, customer_email: email, customer_phone: phone,
        promos: body.promos === true ? 'yes' : 'no',
        pickup_date: date, pickup_slot: body.pickupSlot,
        order_summary: priced.items.map(i => i.q + ' x ' + i.n).join(', ').slice(0, 500)
      }, packItems(priced.items))
    });
    return json(200, { clientSecret: intent.client_secret, pickup: longDate(date) });
  } catch (err) {
    console.error('create-payment-intent:', err.message);
    return json(500, { error: 'Could not start the payment. Please try again.' });
  }
};
