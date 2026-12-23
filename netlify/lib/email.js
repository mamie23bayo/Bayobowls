// The thank-you email customers get after they pay. Change the wording here.
const { longDate, stripe } = require('./shop');

const FROM = process.env.GMAIL_USER || 'bayobowls@gmail.com';
const MAPS = 'https://www.google.com/maps/search/?api=1&query=61+Rickenbacker+Circle+Livermore+CA+94551';
const emailReady = () => !!process.env.GMAIL_APP_PASSWORD;
const mailer = () => require('nodemailer').createTransport({
  service: 'gmail', auth: { user: FROM, pass: process.env.GMAIL_APP_PASSWORD.replace(/\s/g, '') },
  connectionTimeout: 7000, greetingTimeout: 7000, socketTimeout: 8000
});

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = c => '$' + (c / 100).toFixed(2);

function confirmationEmail(o) {
  const first = o.name.trim().split(/\s+/)[0] || 'there';
  const when = `${longDate(o.pickupDate)}, ${o.time}`;
  const rows = o.items.map(i => `
        <tr>
          <td style="padding:12px 0;border-bottom:1px solid #f0e4d4;font-size:16px;line-height:1.45;color:#1c1c1c;">${i.q} x ${esc(i.n)}${
            i.p ? `<div style="font-size:14px;color:#5c5c5c;padding-top:4px;">${i.p.map(esc).join('<br>')}</div>` : ''}</td>
          <td align="right" valign="top" style="padding:12px 0;border-bottom:1px solid #f0e4d4;font-size:16px;color:#1c1c1c;white-space:nowrap;">${money(i.c * i.q)}</td>
        </tr>`).join('');

  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Your Bayo Bowls order</title></head>
<body style="margin:0;padding:0;background:#fef6ed;">
<div style="display:none;max-height:0;overflow:hidden;">Pickup is ${esc(when)} in Livermore.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fef6ed;"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;">
    <tr><td align="center" style="background:#17390F;padding:26px 24px;font-family:Georgia,serif;font-size:28px;font-weight:bold;color:#ffffff;">BayoBowls</td></tr>
    <tr><td style="padding:32px 28px 8px;">
      <h1 style="margin:0 0 14px;font-family:Georgia,serif;font-size:27px;line-height:1.25;color:#17390F;">Thank you, ${esc(first)}!</h1>
      <p style="margin:0 0 22px;font-size:16px;line-height:1.6;color:#1c1c1c;">We got your order and your payment went through. Thank you so much for ordering from us. I can't wait for you to taste the food!</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#DFE8CF;"><tr><td style="padding:20px 22px;font-size:16px;line-height:1.6;color:#17390F;">
        <strong>Your pickup</strong><br>
        <span style="font-size:19px;font-weight:bold;">${esc(when)}</span><br>
        Amuse Kitchen<br>61 Rickenbacker Circle, Livermore, CA 94551<br>
        <a href="${esc(MAPS)}" style="color:#17390F;font-weight:bold;">Get directions</a>
      </td></tr></table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px;">
        <tr><td colspan="2" style="font-size:16px;font-weight:bold;color:#17390F;padding-bottom:4px;">Order ${o.number}</td></tr>${rows}
        <tr><td style="padding:14px 0;font-size:17px;font-weight:bold;color:#1c1c1c;">Total paid</td><td align="right" style="padding:14px 0;font-size:17px;font-weight:bold;color:#1c1c1c;">${money(o.total)}</td></tr>
      </table>
      <p style="margin:14px 0 22px;font-size:16px;line-height:1.6;color:#1c1c1c;">Running late, can't make it, or something doesn't look right? Just reply to this email or call <a href="tel:+19253074390" style="color:#B9520F;">(925) 307-4390</a>.</p>
      <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#1c1c1c;">See you soon,<br><strong>Sarjo</strong><br>Bayo Bowls</p>
    </td></tr>
    <tr><td align="center" style="background:#17390F;padding:18px 24px;font-size:14px;line-height:1.6;color:#ffffff;"><a href="https://bayobowls.com" style="color:#ffffff;">bayobowls.com</a></td></tr>
  </table>
</td></tr></table>
</body></html>`;

  const text = `Thank you, ${first}!

We got your order and your payment went through. Thank you so much for ordering from us. I can't wait for you to taste the food!

YOUR PICKUP
${when}
Amuse Kitchen, 61 Rickenbacker Circle, Livermore, CA 94551
Directions: ${MAPS}

ORDER ${o.number}
${o.items.map(i => `${i.q} x ${i.n}  ${money(i.c * i.q)}${i.p ? '\n   ' + i.p.join('\n   ') : ''}`).join('\n')}
Total paid: ${money(o.total)}

Running late, can't make it, or something doesn't look right? Just reply to this email or call (925) 307-4390.

See you soon,
Sarjo
Bayo Bowls`;

  return { from: { name: 'Bayo Bowls', address: FROM }, to: { name: o.name, address: o.email }, subject: `Your Bayo Bowls order is confirmed: pickup ${longDate(o.pickupDate)}`, html, text };
}

// The new-order email Bayo Bowls gets. Replying to it writes to the customer.
function alertEmail(o) {
  const oneLine = s => String(s).replace(/[\r\n]+/g, ' ');
  return {
    from: { name: 'Bayo Bowls website', address: FROM }, to: FROM, replyTo: { name: oneLine(o.name), address: o.email },
    subject: `New order ${o.number}: ${oneLine(o.name)}, ${money(o.total)}`,
    text: `New paid order ${o.number}

PICKUP
${longDate(o.pickupDate)}, ${o.time}

CUSTOMER
${o.name}
${o.phone}
${o.email}

ORDER
${o.items.map(i => `${i.q} x ${i.n}  ${money(i.c * i.q)}${i.p ? '\n   ' + i.p.join('\n   ') : ''}`).join('\n')}
Total paid: ${money(o.total)}

See all orders: https://bayobowls.com/orders`
  };
}

// The email customers get after a refund in Stripe. Change the wording here.
// A full refund before pickup means the order is cancelled. Anything else is just a refund.
function refundEmail(o) {
  const first = o.name.trim().split(/\s+/)[0] || 'there';
  const cancelled = o.refunded >= o.total && !o.pickedUpAt;
  const when = `${longDate(o.pickupDate)}, ${o.time}`;
  const amount = money(o.refunded);
  const title = cancelled ? 'Your order has been cancelled' : 'Your refund is on the way';
  const lines = [
    cancelled ? `Your Bayo Bowls order ${o.number} for ${when} has been cancelled, so there's nothing to pick up.`
      : `We refunded ${amount} of the ${money(o.total)} you paid for Bayo Bowls order ${o.number}.` + (o.pickedUpAt || o.refunded >= o.total ? '' : ` The rest of your order is still on for ${when}.`),
    (cancelled ? `We refunded your full payment of ${amount}. ` : '') + 'The money goes back to the way you paid. It can take 5 to 10 business days to show up, depending on your bank.',
    'Have a question, or was this a mistake? Just reply to this email or call (925) 307-4390.'
  ];
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head>
<body style="margin:0;padding:0;background:#fef6ed;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fef6ed;"><tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;">
    <tr><td align="center" style="background:#17390F;padding:26px 24px;font-family:Georgia,serif;font-size:28px;font-weight:bold;color:#ffffff;">BayoBowls</td></tr>
    <tr><td style="padding:32px 28px 12px;">
      <h1 style="margin:0 0 14px;font-family:Georgia,serif;font-size:27px;line-height:1.25;color:#17390F;">${title}</h1>
      <p style="margin:0 0 18px;font-size:16px;line-height:1.6;color:#1c1c1c;">Hi ${esc(first)},</p>
      ${lines.map(l => `<p style="margin:0 0 18px;font-size:16px;line-height:1.6;color:#1c1c1c;">${esc(l)}</p>`).join('\n      ')}
      <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#1c1c1c;">Thank you,<br><strong>Sarjo</strong><br>Bayo Bowls</p>
    </td></tr>
    <tr><td align="center" style="background:#17390F;padding:18px 24px;font-size:14px;line-height:1.6;color:#ffffff;"><a href="https://bayobowls.com" style="color:#ffffff;">bayobowls.com</a></td></tr>
  </table>
</td></tr></table>
</body></html>`;
  const text = `Hi ${first},\n\n${lines.join('\n\n')}\n\nThank you,\nSarjo\nBayo Bowls`;
  return {
    from: { name: 'Bayo Bowls', address: FROM }, to: { name: o.name, address: o.email },
    subject: cancelled ? `Your Bayo Bowls order ${o.number} has been cancelled` : `Your Bayo Bowls refund for order ${o.number}`, html, text
  };
}

// Tells Bayo Bowls about the order (once), emails the customer, then notes on the order that both went out
async function sendConfirmation(order) {
  const transport = mailer();
  if (!order.alertedAt) {
    // If this fails, the customer still gets their email and the order still shows on the orders page
    try {
      await transport.sendMail(alertEmail(order));
      await stripe().paymentIntents.update(order.id, { metadata: { owner_alerted_at: new Date().toISOString() } });
    } catch (err) { console.error('order alert:', order.id, err.message); }
  }
  await transport.sendMail(confirmationEmail(order));
  const emailSentAt = new Date().toISOString();
  await stripe().paymentIntents.update(order.id, { metadata: { email_sent_at: emailSentAt } });
  return emailSentAt;
}

// Emails the customer about their refund, then notes the amount so they only hear about each refund once
async function sendRefundEmail(order) {
  await mailer().sendMail(refundEmail(order));
  await stripe().paymentIntents.update(order.id, { metadata: { refund_emailed_cents: String(order.refunded) } });
}

module.exports = { emailReady, alertEmail, confirmationEmail, refundEmail, sendConfirmation, sendRefundEmail };
