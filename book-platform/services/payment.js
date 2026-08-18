// Modular payment layer.
//
// Nothing here simulates a fake payment gateway. If PAYMENT_PROVIDER is unset,
// online checkout is simply not offered and the platform falls back to the
// direct-contact purchase flow (see routes/orders.js).
//
// To connect a real provider (Stripe, Paymob, etc.):
//   1. npm install the provider's SDK.
//   2. Implement createCheckout()/handleWebhook() below for that provider.
//   3. Set PAYMENT_PROVIDER in .env to enable it.

const PROVIDER = process.env.PAYMENT_PROVIDER || '';

function isOnlinePaymentEnabled() {
  return PROVIDER.length > 0;
}

// order: { id, price, book_id, buyer_id }
// Returns a redirect URL to send the buyer to, or throws if not configured.
async function createCheckout(order) {
  if (!isOnlinePaymentEnabled()) {
    throw new Error('ONLINE_PAYMENT_NOT_CONFIGURED');
  }

  switch (PROVIDER) {
    // case 'stripe': {
    //   const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
    //   const session = await stripe.checkout.sessions.create({ ... });
    //   return session.url;
    // }
    default:
      throw new Error(`PAYMENT_PROVIDER "${PROVIDER}" has no implementation yet`);
  }
}

// Verifies and processes a provider webhook payload. Returns { orderId, status }.
async function handleWebhook(req) {
  throw new Error('No payment provider webhook handler implemented yet');
}

module.exports = { isOnlinePaymentEnabled, createCheckout, handleWebhook };
