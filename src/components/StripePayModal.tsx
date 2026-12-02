import React, { useEffect, useState } from 'react';
import { CreditCard, ExternalLink, X } from 'lucide-react';
import type { BillingInvoice, StripeConfigStatus } from '../types.ts';
import { formatPeso } from '../utils/format.ts';

interface StripePayModalProps {
  invoice: BillingInvoice | null;
  stripeStatus: StripeConfigStatus;
  onClose: () => void;
  onPayInstant: (payload: {
    invoiceId: string;
    amount: number;
    paymentMethod: string;
    receivedBy: string;
  }) => Promise<void>;
  onOpenCheckout: (invoiceId: string, amount: number) => Promise<{ url: string | null; sessionId: string }>;
}

export const StripePayModal: React.FC<StripePayModalProps> = ({
  invoice,
  stripeStatus,
  onClose,
  onPayInstant,
  onOpenCheckout,
}) => {
  const [amount, setAmount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState('Stripe Card •••• 4242');
  const [receivedBy, setReceivedBy] = useState('Stripe Auto-Collect');
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (invoice) {
      setAmount(invoice.remainingBalance);
      setError('');
    }
  }, [invoice]);

  if (!invoice) return null;

  const handleInstantPay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!Number.isFinite(amount) || amount <= 0 || amount > invoice.remainingBalance) {
      setError(`Enter a valid amount up to ${formatPeso(invoice.remainingBalance)}.`);
      return;
    }
    setProcessing(true);
    try {
      await onPayInstant({
        invoiceId: invoice.id,
        amount,
        paymentMethod,
        receivedBy,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setProcessing(false);
    }
  };

  const handleCheckoutSession = async () => {
    setError('');
    setProcessing(true);
    try {
      const res = await onOpenCheckout(invoice.id, amount);
      if (res.url) {
        window.location.assign(res.url);
      } else {
        await onPayInstant({
          invoiceId: invoice.id,
          amount,
          paymentMethod: `Stripe Checkout (${res.sessionId.slice(0, 14)})`,
          receivedBy: 'Stripe Checkout',
        });
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize Stripe Checkout');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stripe-pay-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="stripe-pay-title" className="text-base font-semibold text-slate-900">
              Process Stripe Payment
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {invoice.unitCode} · {invoice.recipientName} · Dept {invoice.departmentCode}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"
            aria-label="Close payment modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleInstantPay} className="p-6 space-y-4">
          {error && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between py-3 px-4 bg-slate-50 border border-slate-200 rounded-md">
            <span className="text-xs font-medium text-slate-600">Remaining Balance</span>
            <span className="text-base font-bold font-mono tabular-nums text-[#8B1E1E]">
              {formatPeso(invoice.remainingBalance)}
            </span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Payment Amount (PHP)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={invoice.remainingBalance}
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="flex-1 px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/20 focus:border-[#8B1E1E]"
              />
              <button
                type="button"
                onClick={() => setAmount(invoice.remainingBalance)}
                className="px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                Full
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Payment Method
            </label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="Stripe Card •••• 4242">Stripe Card •••• 4242</option>
              <option value="Stripe Direct Debit / ACH">Stripe Direct Debit / ACH</option>
              <option value="Stripe Payment Link">Stripe Payment Link</option>
              <option value="Cash / Counter Receipt">Cash / Counter Receipt</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Receipt Acknowledgment (Received By)
            </label>
            <input
              type="text"
              value={receivedBy}
              onChange={(e) => setReceivedBy(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>

          <div className="text-xs text-slate-500 pt-1">
            {stripeStatus.configured
              ? `Stripe API active (${stripeStatus.mode === 'live' ? 'Live' : 'Test Key'}). Reports update instantaneously on settlement.`
              : 'Stripe Sandbox Mode active. Payment settles immediately and broadcasts to all department reports.'}
          </div>

          <div className="flex flex-col gap-2 pt-3 border-t border-slate-200">
            <button
              type="submit"
              disabled={processing}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              <CreditCard className="w-4 h-4" />
              {processing ? 'Processing...' : `Process ${formatPeso(amount)} Now`}
            </button>

            {stripeStatus.configured && (
              <button
                type="button"
                disabled={processing}
                onClick={handleCheckoutSession}
                className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Hosted Stripe Checkout Session
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
