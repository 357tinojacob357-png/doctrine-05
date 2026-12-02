import 'dotenv/config';
import express from 'express';
import Stripe from 'stripe';
import {
  getOrCreatePlayer,
  setPlayerMode,
  pingPlayer,
  saveGameFree,
  creditFiveHoursOnce
} from './db.js';

const app = express();
const stripeEnabled = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.startsWith('sk_'));
const stripe = stripeEnabled ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

// Webhook Stripe (actif dès que les clés Stripe sont configurées)
app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), (req, res) => {
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
    return res.status(503).send('Stripe non configuré');
  }

  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const playerId = session.metadata?.playerId;
    if (playerId && session.payment_status === 'paid') {
      creditFiveHoursOnce(session.id, playerId);
    }
  }

  res.json({ received: true });
});

app.use(express.json({ limit: '512kb' }));
app.use(express.static('public'));

app.get('/api/session/:playerId', (req, res) => {
  const player = getOrCreatePlayer(req.params.playerId);
  res.json({
    remainingSeconds: player.remaining_seconds,
    mode: player.mode,
    stripeEnabled,
    saveData: player.save_data ? JSON.parse(player.save_data) : null
  });
});

app.post('/api/session/:playerId/mode', (req, res) => {
  const { mode } = req.body;
  if (mode !== 'LECTURE' && mode !== 'PAUSE') {
    return res.status(400).json({ error: 'Mode invalide' });
  }
  const player = setPlayerMode(req.params.playerId, mode);
  res.json({
    remainingSeconds: player.remaining_seconds,
    mode: player.mode,
    blocked: Boolean(player.blocked || player.remaining_seconds <= 0)
  });
});

app.post('/api/session/:playerId/ping', (req, res) => {
  const player = pingPlayer(req.params.playerId);
  res.json({
    remainingSeconds: player.remaining_seconds,
    mode: player.mode,
    blocked: player.remaining_seconds <= 0
  });
});

app.post('/api/session/:playerId/save', (req, res) => {
  saveGameFree(req.params.playerId, req.body.state);
  res.json({ ok: true, savedAt: Date.now() });
});

app.post('/api/checkout/3eur', async (req, res) => {
  const { playerId } = req.body;
  if (!playerId) return res.status(400).json({ error: 'playerId manquant' });

  if (!stripe) {
    return res.status(503).json({
      error: 'STRIPE_PENDING',
      message: 'Le module de paiement Stripe est en cours d’activation. Ta sauvegarde gratuite est bien conservée.'
    });
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    payment_method_types: ['card'],
    metadata: { playerId },
    line_items: [
      {
        price_data: {
          currency: 'eur',
          unit_amount: 300,
          product_data: {
            name: 'Doctrine 05 — Recharge +5h',
            description: 'Ajoute 5 heures de jeu actif en mode Lecture (sauvegarde gratuite conservée).'
          }
        },
        quantity: 1
      }
    ],
    success_url: `${process.env.BASE_URL || 'http://localhost:3000'}/?payment=success`,
    cancel_url: `${process.env.BASE_URL || 'http://localhost:3000'}/?payment=cancel`
  });

  res.json({ url: session.url });
});

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Doctrine 05 actif sur le port ${port} (Stripe: ${stripeEnabled ? 'OUI' : 'EN ATTENTE'})`);
});
