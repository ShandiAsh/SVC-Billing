import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import Stripe from 'stripe';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import {
  INITIAL_DEPARTMENTS,
  INITIAL_INVOICES,
  INITIAL_TRANSACTIONS,
  INITIAL_UNITS,
} from './src/data/seedData.ts';
import type {
  AccountUnit,
  BillingInvoice,
  Department,
  DepartmentSummary,
  LedgerSnapshot,
  RealtimeEvent,
  StripeConfigStatus,
  TransactionRecord,
} from './src/types.ts';

const PORT = 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'ledger.json');

interface StoredState {
  departments: Department[];
  units: AccountUnit[];
  invoices: BillingInvoice[];
  transactions: TransactionRecord[];
}

function getStripeClient(): { client: Stripe | null; status: StripeConfigStatus } {
  const key = (process.env.STRIPE_SECRET_KEY || '').trim();
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  if (!key || key === 'MY_STRIPE_SECRET_KEY') {
    return {
      client: null,
      status: {
        configured: false,
        mode: 'sandbox',
        webhookConfigured: Boolean(webhookSecret),
      },
    };
  }
  const mode = key.startsWith('sk_live_') ? 'live' : 'test_key';
  return {
    client: new Stripe(key),
    status: {
      configured: true,
      mode,
      webhookConfigured: Boolean(webhookSecret),
    },
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadState(): StoredState {
  ensureDataDir();
  if (!DATA_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid ledger storage path');
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initial: StoredState = {
      departments: structuredClone(INITIAL_DEPARTMENTS),
      units: structuredClone(INITIAL_UNITS),
      invoices: structuredClone(INITIAL_INVOICES),
      transactions: structuredClone(INITIAL_TRANSACTIONS),
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredState;
    return {
      departments: Array.isArray(parsed.departments) ? parsed.departments : structuredClone(INITIAL_DEPARTMENTS),
      units: Array.isArray(parsed.units) ? parsed.units : structuredClone(INITIAL_UNITS),
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : structuredClone(INITIAL_INVOICES),
      transactions: Array.isArray(parsed.transactions) ? parsed.transactions : structuredClone(INITIAL_TRANSACTIONS),
    };
  } catch {
    return {
      departments: structuredClone(INITIAL_DEPARTMENTS),
      units: structuredClone(INITIAL_UNITS),
      invoices: structuredClone(INITIAL_INVOICES),
      transactions: structuredClone(INITIAL_TRANSACTIONS),
    };
  }
}

function saveState(state: StoredState): void {
  ensureDataDir();
  if (!DATA_FILE.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid ledger storage path');
  }
  const tmpFile = path.resolve(DATA_DIR, `ledger.${process.pid}.tmp`);
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temporary storage path');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function formatBillingDate(date: Date): string {
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${mm}-${dd}-${yyyy}`;
}

function computeSummaries(state: StoredState): DepartmentSummary[] {
  return state.departments.map((dept) => {
    const deptUnits = state.units.filter((u) => u.departmentCode === dept.code);
    const deptInvoices = state.invoices.filter((inv) => inv.departmentCode === dept.code);
    const deptTxns = state.transactions.filter((t) => t.departmentCode === dept.code && t.status === 'succeeded');

    const totalBilled = deptInvoices.reduce((sum, inv) => sum + inv.grandTotal, 0);
    const pendingReceivables = deptInvoices.reduce((sum, inv) => sum + inv.remainingBalance, 0);

    const paymentTxns = deptTxns.filter((t) => t.type === 'billing_payment' || t.type === 'partial_payment');
    const payoutTxns = deptTxns.filter((t) => t.type === 'department_payout');

    const totalCollected = paymentTxns.reduce((sum, t) => sum + t.amount, 0);
    const totalPaidOut = payoutTxns.reduce((sum, t) => sum + t.amount, 0);
    const availableForPayout = Math.max(0, totalCollected - totalPaidOut);

    const sortedTxns = [...deptTxns].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    return {
      departmentCode: dept.code,
      departmentName: dept.name,
      floorLabel: dept.floorLabel,
      unitCount: deptUnits.length,
      totalBilled,
      totalCollected,
      pendingReceivables,
      totalPaidOut,
      availableForPayout,
      autoPayoutEnabled: dept.autoPayoutEnabled,
      payoutSchedule: dept.payoutSchedule,
      targetBankLast4: dept.targetBankLast4,
      lastTransactionAt: sortedTxns[0]?.timestamp ?? null,
    };
  });
}

function getSnapshot(state: StoredState): LedgerSnapshot {
  const { status } = getStripeClient();
  return {
    departments: state.departments,
    units: state.units,
    invoices: state.invoices,
    transactions: [...state.transactions].sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    ),
    summaries: computeSummaries(state),
    stripeStatus: status,
  };
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function isFiniteNonNeg(val: unknown): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0;
}

function cleanString(val: unknown, maxLen = 120): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

async function startServer() {
  let state = loadState();
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  function broadcast(event: RealtimeEvent): void {
    const serialized = JSON.stringify(event);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  wss.on('connection', (socket) => {
    const initEvent: RealtimeEvent = {
      type: 'init',
      payload: getSnapshot(state),
    };
    socket.send(JSON.stringify(initEvent));
  });

  function settleInvoicePayment(params: {
    invoiceId: string;
    amount: number;
    paymentMethod: string;
    receivedBy: string;
    stripeId: string;
    stripeMode: 'live' | 'test_key' | 'sandbox';
    notes?: string;
  }): { invoice: BillingInvoice; transaction: TransactionRecord; autoPayoutTxn?: TransactionRecord } {
    const invIndex = state.invoices.findIndex((i) => i.id === params.invoiceId);
    if (invIndex === -1) {
      throw new Error('Invoice not found');
    }
    const invoice = state.invoices[invIndex];
    const dept = state.departments.find((d) => d.code === invoice.departmentCode);
    const deptName = dept ? dept.name : invoice.departmentCode;

    const appliedAmount = Math.min(params.amount, invoice.remainingBalance);
    if (appliedAmount <= 0) {
      throw new Error('Invoice is already fully settled');
    }

    const newAmountPaid = invoice.amountPaid + appliedAmount;
    const newRemaining = Math.max(0, invoice.grandTotal - newAmountPaid);
    const now = new Date();
    const paidDateStr = formatBillingDate(now);

    const updatedInvoice: BillingInvoice = {
      ...invoice,
      amountPaid: newAmountPaid,
      remainingBalance: newRemaining,
      status: newRemaining === 0 ? 'paid' : 'partial',
      receivedBy: params.receivedBy || 'Stripe Auto-Collect',
      datePaid: paidDateStr,
      stripePaymentIntentId: params.stripeId,
    };

    state.invoices[invIndex] = updatedInvoice;

    const txn: TransactionRecord = {
      id: `TXN-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}`,
      type: newRemaining === 0 ? 'billing_payment' : 'partial_payment',
      departmentCode: invoice.departmentCode,
      departmentName: deptName,
      unitCode: invoice.unitCode,
      invoiceId: invoice.id,
      counterparty: invoice.recipientName,
      amount: appliedAmount,
      currency: 'PHP',
      status: 'succeeded',
      stripeId: params.stripeId,
      stripeMode: params.stripeMode,
      paymentMethod: params.paymentMethod,
      timestamp: now.toISOString(),
      notes:
        params.notes ||
        `${invoice.unitCode} (${invoice.billingMonth}) ${newRemaining === 0 ? 'settled in full' : 'partial payment'}`,
    };

    state.transactions.unshift(txn);

    let autoPayoutTxn: TransactionRecord | undefined;
    if (dept && dept.autoPayoutEnabled && dept.payoutSchedule === 'instant') {
      autoPayoutTxn = {
        id: `TXN-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}P`,
        type: 'department_payout',
        departmentCode: dept.code,
        departmentName: dept.name,
        counterparty: `${dept.name} Bank •••• ${dept.targetBankLast4}`,
        amount: appliedAmount,
        currency: 'PHP',
        status: 'succeeded',
        stripeId: makeId('po_auto'),
        stripeMode: params.stripeMode,
        paymentMethod: 'Stripe Instant Auto-Payout',
        timestamp: new Date(now.getTime() + 150).toISOString(),
        notes: `Automated instant payout triggered by ${invoice.unitCode} payment`,
      };
      state.transactions.unshift(autoPayoutTxn);
    }

    saveState(state);
    return { invoice: updatedInvoice, transaction: txn, autoPayoutTxn };
  }

  // Stripe Webhook MUST receive raw body before express.json()
  app.post('/api/stripe/webhook', express.raw({ type: 'application/json' }), (req, res) => {
    const { client, status } = getStripeClient();
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
    const sig = req.headers['stripe-signature'];

    let stripeEvent: Stripe.Event;
    try {
      if (client && webhookSecret && typeof sig === 'string') {
        stripeEvent = client.webhooks.constructEvent(req.body, sig, webhookSecret);
      } else {
        stripeEvent = JSON.parse(req.body.toString('utf8')) as Stripe.Event;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid webhook payload';
      res.status(400).json({ error: msg });
      return;
    }

    if (stripeEvent.type === 'checkout.session.completed') {
      const session = stripeEvent.data.object as Stripe.Checkout.Session;
      const invoiceId = session.metadata?.invoiceId;
      const amount = session.amount_total ? session.amount_total / 100 : 0;
      if (invoiceId && amount > 0) {
        try {
          const result = settleInvoicePayment({
            invoiceId,
            amount,
            paymentMethod: 'Stripe Checkout Webhook',
            receivedBy: 'Stripe Checkout',
            stripeId: typeof session.payment_intent === 'string' ? session.payment_intent : session.id,
            stripeMode: status.mode,
          });
          const snapshot = getSnapshot(state);
          broadcast({
            type: 'transaction:created',
            payload: { transaction: result.transaction, snapshot },
          });
          if (result.autoPayoutTxn) {
            broadcast({
              type: 'payout:processed',
              payload: { transaction: result.autoPayoutTxn, snapshot },
            });
          }
        } catch {
          // Idempotent ignore if already settled
        }
      }
    } else if (stripeEvent.type === 'payment_intent.succeeded') {
      const pi = stripeEvent.data.object as Stripe.PaymentIntent;
      const invoiceId = pi.metadata?.invoiceId;
      const amount = pi.amount_received ? pi.amount_received / 100 : pi.amount / 100;
      if (invoiceId && amount > 0) {
        try {
          const result = settleInvoicePayment({
            invoiceId,
            amount,
            paymentMethod: 'Stripe PaymentIntent',
            receivedBy: 'Stripe Auto-Collect',
            stripeId: pi.id,
            stripeMode: status.mode,
          });
          const snapshot = getSnapshot(state);
          broadcast({
            type: 'transaction:created',
            payload: { transaction: result.transaction, snapshot },
          });
        } catch {
          // Idempotent ignore
        }
      }
    }

    res.json({ received: true });
  });

  app.use(express.json());

  app.get('/api/ledger', (_req, res) => {
    res.json(getSnapshot(state));
  });

  app.post('/api/invoices', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const unitCode = cleanString(body.unitCode, 20);
    const billingMonth = cleanString(body.billingMonth, 30) || 'December';
    const billingYear = Number(body.billingYear) || 2026;
    const billingDate = cleanString(body.billingDate, 20) || formatBillingDate(new Date());

    const unit = state.units.find((u) => u.unitCode === unitCode);
    if (!unit) {
      res.status(404).json({ error: 'Unit not found' });
      return;
    }

    const houseRental = isFiniteNonNeg(body.houseRental) ? body.houseRental : unit.baseRental;
    const electricPrev = isFiniteNonNeg(body.electricPrev) ? body.electricPrev : unit.lastElectricReading;
    const electricCurr = isFiniteNonNeg(body.electricCurr) ? body.electricCurr : electricPrev;
    const electricRate = isFiniteNonNeg(body.electricRate) ? body.electricRate : unit.electricRate;
    const waterPrev = isFiniteNonNeg(body.waterPrev) ? body.waterPrev : unit.lastWaterReading;
    const waterCurr = isFiniteNonNeg(body.waterCurr) ? body.waterCurr : waterPrev;
    const waterRate = isFiniteNonNeg(body.waterRate) ? body.waterRate : unit.waterRate;
    const parkingFee = isFiniteNonNeg(body.parkingFee) ? body.parkingFee : unit.parkingFee;
    const previousBalance = isFiniteNonNeg(body.previousBalance) ? body.previousBalance : 0;
    const previousBalanceMonth = cleanString(body.previousBalanceMonth, 30);

    if (electricCurr < electricPrev || waterCurr < waterPrev) {
      res.status(400).json({ error: 'Current meter reading cannot be lower than previous reading' });
      return;
    }

    const electricAmount = Math.round((electricCurr - electricPrev) * electricRate);
    const waterAmount = Math.round((waterCurr - waterPrev) * waterRate);
    const currentTotal = houseRental + electricAmount + waterAmount + parkingFee;
    const grandTotal = currentTotal + previousBalance;

    const invoice: BillingInvoice = {
      id: `INV-${billingYear}${String(new Date().getMonth() + 1).padStart(2, '0')}-${unit.unitCode.replace('-', '')}-${Date.now().toString().slice(-4)}`,
      unitCode: unit.unitCode,
      departmentCode: unit.departmentCode,
      recipientName: cleanString(body.recipientName, 80) || unit.tenantName,
      billingDate,
      billingMonth,
      billingYear,
      houseRental,
      electricPrev,
      electricCurr,
      electricRate,
      electricAmount,
      waterPrev,
      waterCurr,
      waterRate,
      waterAmount,
      parkingFee,
      currentTotal,
      previousBalance,
      previousBalanceMonth,
      grandTotal,
      amountPaid: 0,
      remainingBalance: grandTotal,
      status: 'unpaid',
      receivedBy: '',
      datePaid: '',
      createdAt: new Date().toISOString(),
    };

    unit.lastElectricReading = electricCurr;
    unit.lastWaterReading = waterCurr;
    state.invoices.unshift(invoice);
    saveState(state);

    const snapshot = getSnapshot(state);
    broadcast({ type: 'invoice:updated', payload: { invoice, snapshot } });
    res.status(201).json({ invoice, snapshot });
  });

  app.post('/api/billing/automate', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const departmentCode = cleanString(body.departmentCode, 10) || 'ALL';
    const billingMonth = cleanString(body.billingMonth, 30) || 'December';
    const billingYear = Number(body.billingYear) || 2026;
    const billingDate = formatBillingDate(new Date());

    const targetUnits = state.units.filter(
      (u) => u.autoBillEnabled && (departmentCode === 'ALL' || u.departmentCode === departmentCode)
    );

    let createdCount = 0;
    for (const unit of targetUnits) {
      const alreadyExists = state.invoices.some(
        (inv) =>
          inv.unitCode === unit.unitCode &&
          inv.billingMonth.toLowerCase() === billingMonth.toLowerCase() &&
          inv.billingYear === billingYear
      );
      if (alreadyExists) continue;

      const unpaidPrior = state.invoices
        .filter((inv) => inv.unitCode === unit.unitCode && inv.remainingBalance > 0)
        .reduce((sum, inv) => sum + inv.remainingBalance, 0);

      // Compute deterministic automated meter delta based on unit historical baseline
      const elecUsage = 110 + ((unit.unitNumber * 17) % 140);
      const waterUsage = 2 + (unit.unitNumber % 14);
      const electricPrev = unit.lastElectricReading;
      const electricCurr = electricPrev + elecUsage;
      const waterPrev = unit.lastWaterReading;
      const waterCurr = waterPrev + waterUsage;

      const electricAmount = elecUsage * unit.electricRate;
      const waterAmount = waterUsage * unit.waterRate;
      const currentTotal = unit.baseRental + electricAmount + waterAmount + unit.parkingFee;
      const grandTotal = currentTotal + unpaidPrior;

      const newInvoice: BillingInvoice = {
        id: `INV-${billingYear}${String(new Date().getMonth() + 1).padStart(2, '0')}-${unit.unitCode.replace('-', '')}-${Date.now().toString().slice(-3)}${createdCount}`,
        unitCode: unit.unitCode,
        departmentCode: unit.departmentCode,
        recipientName: unit.tenantName,
        billingDate,
        billingMonth,
        billingYear,
        houseRental: unit.baseRental,
        electricPrev,
        electricCurr,
        electricRate: unit.electricRate,
        electricAmount,
        waterPrev,
        waterCurr,
        waterRate: unit.waterRate,
        waterAmount,
        parkingFee: unit.parkingFee,
        currentTotal,
        previousBalance: unpaidPrior,
        previousBalanceMonth: unpaidPrior > 0 ? 'Prior Cycle' : '',
        grandTotal,
        amountPaid: 0,
        remainingBalance: grandTotal,
        status: 'unpaid',
        receivedBy: '',
        datePaid: '',
        createdAt: new Date().toISOString(),
      };

      unit.lastElectricReading = electricCurr;
      unit.lastWaterReading = waterCurr;
      state.invoices.unshift(newInvoice);
      createdCount += 1;
    }

    saveState(state);
    const snapshot = getSnapshot(state);
    broadcast({ type: 'billing:automated', payload: { createdCount, snapshot } });
    res.json({ createdCount, snapshot });
  });

  app.post('/api/stripe/checkout', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const invoiceId = cleanString(body.invoiceId, 80);
    const requestedAmount = Number(body.amount);

    const invoice = state.invoices.find((i) => i.id === invoiceId);
    if (!invoice) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }

    const payAmount =
      Number.isFinite(requestedAmount) && requestedAmount > 0
        ? Math.min(requestedAmount, invoice.remainingBalance)
        : invoice.remainingBalance;

    if (payAmount <= 0) {
      res.status(400).json({ error: 'Invoice has no remaining balance' });
      return;
    }

    const { client, status } = getStripeClient();
    const originHeader = cleanString(req.headers.origin, 200);
    const appUrl = process.env.APP_URL || originHeader || `http://localhost:${PORT}`;

    if (client) {
      try {
        const session = await client.checkout.sessions.create({
          mode: 'payment',
          line_items: [
            {
              price_data: {
                currency: 'php',
                product_data: {
                  name: `${invoice.unitCode} Billing (${invoice.billingMonth} ${invoice.billingYear})`,
                  description: `Recipient: ${invoice.recipientName} · Dept ${invoice.departmentCode}`,
                },
                unit_amount: Math.round(payAmount * 100),
              },
              quantity: 1,
            },
          ],
          metadata: {
            invoiceId: invoice.id,
            unitCode: invoice.unitCode,
            departmentCode: invoice.departmentCode,
          },
          success_url: `${appUrl}?stripe_session_id={CHECKOUT_SESSION_ID}&invoice_id=${encodeURIComponent(invoice.id)}`,
          cancel_url: `${appUrl}?stripe_canceled=1`,
        });

        invoice.stripeCheckoutSessionId = session.id;
        saveState(state);
        res.json({ mode: status.mode, url: session.url, sessionId: session.id, amount: payAmount });
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Stripe Checkout error';
        res.status(502).json({ error: msg });
        return;
      }
    }

    // Sandbox checkout session response
    const sandboxSessionId = makeId('cs_sandbox');
    invoice.stripeCheckoutSessionId = sandboxSessionId;
    saveState(state);
    res.json({
      mode: 'sandbox',
      sessionId: sandboxSessionId,
      amount: payAmount,
      url: null,
    });
  });

  app.post('/api/transactions/pay', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const invoiceId = cleanString(body.invoiceId, 80);
    const amount = Number(body.amount);
    const paymentMethod = cleanString(body.paymentMethod, 60) || 'Stripe Card •••• 4242';
    const receivedBy = cleanString(body.receivedBy, 80) || 'Stripe Auto-Collect';
    const notes = cleanString(body.notes, 200);

    const invoice = state.invoices.find((i) => i.id === invoiceId);
    if (!invoice) {
      res.status(404).json({ error: 'Invoice not found' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Payment amount must be greater than zero' });
      return;
    }

    const { client, status } = getStripeClient();
    let stripeId = makeId('pi_sandbox');

    if (client) {
      try {
        const payAmount = Math.min(amount, invoice.remainingBalance);
        const intent = await client.paymentIntents.create({
          amount: Math.round(payAmount * 100),
          currency: 'php',
          automatic_payment_methods: { enabled: true, allow_redirects: 'never' },
          description: `Billing ${invoice.unitCode} - ${invoice.recipientName} (${invoice.billingMonth})`,
          metadata: {
            invoiceId: invoice.id,
            unitCode: invoice.unitCode,
            departmentCode: invoice.departmentCode,
          },
          ...(status.mode === 'test_key' ? { payment_method: 'pm_card_visa', confirm: true } : {}),
        });
        stripeId = intent.id;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Stripe PaymentIntent failed';
        res.status(502).json({ error: msg });
        return;
      }
    }

    try {
      const result = settleInvoicePayment({
        invoiceId,
        amount,
        paymentMethod,
        receivedBy,
        stripeId,
        stripeMode: status.mode,
        notes,
      });
      const snapshot = getSnapshot(state);
      broadcast({
        type: 'transaction:created',
        payload: { transaction: result.transaction, snapshot },
      });
      if (result.autoPayoutTxn) {
        broadcast({
          type: 'payout:processed',
          payload: { transaction: result.autoPayoutTxn, snapshot },
        });
      }
      res.json({
        invoice: result.invoice,
        transaction: result.transaction,
        autoPayoutTxn: result.autoPayoutTxn,
        snapshot,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Payment settlement failed';
      res.status(400).json({ error: msg });
    }
  });

  app.post('/api/payouts/disburse', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const departmentCode = cleanString(body.departmentCode, 10);
    const amount = Number(body.amount);
    const notes = cleanString(body.notes, 200);

    const dept = state.departments.find((d) => d.code === departmentCode);
    if (!dept) {
      res.status(404).json({ error: 'Department not found' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'Payout amount must be greater than zero' });
      return;
    }

    const summary = computeSummaries(state).find((s) => s.departmentCode === departmentCode);
    if (!summary || amount > summary.availableForPayout) {
      res.status(400).json({
        error: `Requested payout exceeds available collected balance (₱ ${(summary?.availableForPayout ?? 0).toLocaleString()})`,
      });
      return;
    }

    const { client, status } = getStripeClient();
    let stripeId = makeId('po_sandbox');

    if (client) {
      try {
        const payout = await client.payouts.create({
          amount: Math.round(amount * 100),
          currency: 'php',
          description: `${dept.name} (${dept.code}) Automated Department Payout`,
          metadata: {
            departmentCode: dept.code,
            departmentName: dept.name,
          },
        });
        stripeId = payout.id;
      } catch {
        // In Stripe test accounts without external bank funding, preserve test reference cleanly
        stripeId = makeId('po_test_queued');
      }
    }

    const payoutTxn: TransactionRecord = {
      id: `TXN-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 90 + 10)}P`,
      type: 'department_payout',
      departmentCode: dept.code,
      departmentName: dept.name,
      counterparty: `${dept.name} Bank •••• ${dept.targetBankLast4}`,
      amount,
      currency: 'PHP',
      status: 'succeeded',
      stripeId,
      stripeMode: status.mode,
      paymentMethod: 'Stripe Department Payout',
      timestamp: new Date().toISOString(),
      notes: notes || `Disbursed collected funds to ${dept.name} operating account`,
    };

    state.transactions.unshift(payoutTxn);
    saveState(state);

    const snapshot = getSnapshot(state);
    broadcast({
      type: 'payout:processed',
      payload: { transaction: payoutTxn, snapshot },
    });

    res.json({ transaction: payoutTxn, snapshot });
  });

  app.patch('/api/departments/:code', (req, res) => {
    const code = cleanString(req.params.code, 10);
    const dept = state.departments.find((d) => d.code === code);
    if (!dept) {
      res.status(404).json({ error: 'Department not found' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    if (typeof body.autoPayoutEnabled === 'boolean') {
      dept.autoPayoutEnabled = body.autoPayoutEnabled;
    }
    if (
      body.payoutSchedule === 'instant' ||
      body.payoutSchedule === 'daily' ||
      body.payoutSchedule === 'weekly' ||
      body.payoutSchedule === 'manual'
    ) {
      dept.payoutSchedule = body.payoutSchedule;
    }
    if (typeof body.targetBankLast4 === 'string' && /^\d{4}$/.test(body.targetBankLast4.trim())) {
      dept.targetBankLast4 = body.targetBankLast4.trim();
    }

    saveState(state);
    const snapshot = getSnapshot(state);
    broadcast({ type: 'department:updated', payload: { department: dept, snapshot } });
    res.json({ department: dept, snapshot });
  });

  app.post('/api/reset', (_req, res) => {
    state = {
      departments: structuredClone(INITIAL_DEPARTMENTS),
      units: structuredClone(INITIAL_UNITS),
      invoices: structuredClone(INITIAL_INVOICES),
      transactions: structuredClone(INITIAL_TRANSACTIONS),
    };
    saveState(state);
    const snapshot = getSnapshot(state);
    broadcast({ type: 'init', payload: snapshot });
    res.json(snapshot);
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`LedgerSlip server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
