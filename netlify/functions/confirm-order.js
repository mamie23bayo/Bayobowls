// Called right after a customer pays: checks with Stripe that they really paid, then emails them.
const { stripe, isOurs, toOrder, json } = require('../lib/shop');
const { emailReady, sendConfirmation } = require('../lib/email');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
  try {
    const { id } = JSON.parse(event.body);
    if (!/^pi_[A-Za-z0-9]+$/.test(id)) return json(400, { emailed: false });
    const intent = await stripe().paymentIntents.retrieve(id);
    if (!isOurs(intent) || intent.status !== 'succeeded') return json(200, { emailed: false });
    if (intent.metadata.email_sent_at) return json(200, { emailed: true });
    if (!emailReady()) return json(200, { emailed: false });
    await sendConfirmation(toOrder(intent));
    return json(200, { emailed: true });
  } catch (err) {
    console.error('confirm-order:', err.message);
    return json(200, { emailed: false });
  }
};
