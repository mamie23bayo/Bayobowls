// Runs by itself every 15 minutes (see netlify.toml). Catches anyone whose email didn't go out,
// for example because they closed the page the second they paid.
const { paidOrders } = require('../lib/shop');
const { emailReady, sendConfirmation } = require('../lib/email');

exports.handler = async () => {
  if (!emailReady()) return { statusCode: 200 };
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  const { orders } = await paidOrders(14);
  const missed = orders.filter(o => !o.emailSentAt && !o.pickedUpAt && !o.refunded && o.pickupDate >= today && Date.now() / 1000 - o.created > 300);
  for (const order of missed.slice(0, 5)) {
    try { await sendConfirmation(order); } catch (err) { console.error('send-missed-emails:', order.id, err.message); }
  }
  return { statusCode: 200 };
};
