// Runs by itself every 15 minutes (see netlify.toml). Catches anyone whose email didn't go out,
// for example because they closed the page the second they paid.
// Also emails customers whose order was refunded in Stripe.
const { paidOrders } = require('../lib/shop');
const { emailReady, sendConfirmation, sendRefundEmail } = require('../lib/email');

exports.handler = async () => {
  if (!emailReady()) return { statusCode: 200 };
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  const { orders } = await paidOrders(60);
  const missed = orders.filter(o => !o.emailSentAt && !o.pickedUpAt && !o.refunded && o.pickupDate >= today && Date.now() / 1000 - o.created > 300);
  for (const order of missed.slice(0, 5)) {
    try { await sendConfirmation(order); } catch (err) { console.error('send-missed-emails:', order.id, err.message); }
  }
  const refunds = orders.filter(o => o.refunded > o.refundEmailed);
  for (const order of refunds.slice(0, 5)) {
    try { await sendRefundEmail(order); } catch (err) { console.error('refund email:', order.id, err.message); }
  }
  return { statusCode: 200 };
};
