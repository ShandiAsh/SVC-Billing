/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  FileSpreadsheet,
  Landmark,
  Printer,
  RotateCcw,
} from 'lucide-react';
import { BillingInvoicesView } from './components/BillingInvoicesView.tsx';
import { SingleBillingSlip, TwoUpBillingSheet } from './components/BillingSlipTemplate.tsx';
import { DepartmentReportsView } from './components/DepartmentReportsView.tsx';
import { NewInvoiceModal } from './components/NewInvoiceModal.tsx';
import { PrintStudioView } from './components/PrintStudioView.tsx';
import { StripePayModal } from './components/StripePayModal.tsx';
import { StripePayoutsView } from './components/StripePayoutsView.tsx';
import type {
  BillingInvoice,
  Department,
  LedgerSnapshot,
  RealtimeEvent,
} from './types.ts';
import { formatPeso } from './utils/format.ts';

type NavTab = 'billing' | 'reports' | 'payouts' | 'print';

interface PrintJob {
  layout: '1up' | '2up';
  sheets: { left: BillingInvoice; right?: BillingInvoice | null }[];
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('billing');
  const [snapshot, setSnapshot] = useState<LedgerSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [wsConnected, setWsConnected] = useState(false);
  const [highlightedDept, setHighlightedDept] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('INV-202611-3F3');
  const [newInvoiceOpen, setNewInvoiceOpen] = useState(false);
  const [payModalInvoice, setPayModalInvoice] = useState<BillingInvoice | null>(null);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);

  const highlightTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4500);
  }, []);

  const flashDepartment = useCallback((deptCode: string) => {
    setHighlightedDept(deptCode);
    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => setHighlightedDept(null), 2200);
  }, []);

  const fetchLedger = useCallback(async () => {
    try {
      const res = await fetch('/api/ledger');
      if (!res.ok) throw new Error('Failed to load billing ledger');
      const data = (await res.json()) as LedgerSnapshot;
      setSnapshot(data);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to connect to server');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLedger();
  }, [fetchLedger]);

  // Real-time WebSocket connection for instant department transaction reports
  useEffect(() => {
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (!unmounted) setWsConnected(true);
      };

      socket.onmessage = (evt) => {
        try {
          const message = JSON.parse(evt.data as string) as RealtimeEvent;
          if (message.type === 'init') {
            setSnapshot(message.payload);
            setLoading(false);
          } else if (message.type === 'transaction:created') {
            setSnapshot(message.payload.snapshot);
            flashDepartment(message.payload.transaction.departmentCode);
            showNotice(
              `Dept ${message.payload.transaction.departmentCode}: Received ${formatPeso(
                message.payload.transaction.amount
              )} (${message.payload.transaction.counterparty})`
            );
          } else if (message.type === 'payout:processed') {
            setSnapshot(message.payload.snapshot);
            flashDepartment(message.payload.transaction.departmentCode);
            showNotice(
              `Dept ${message.payload.transaction.departmentCode}: Stripe payout ${formatPeso(
                message.payload.transaction.amount
              )} processed`
            );
          } else if (message.type === 'invoice:updated') {
            setSnapshot(message.payload.snapshot);
          } else if (message.type === 'billing:automated') {
            setSnapshot(message.payload.snapshot);
            showNotice(
              `Automated billing generated ${message.payload.createdCount} new billing slip(s)`
            );
          } else if (message.type === 'department:updated') {
            setSnapshot(message.payload.snapshot);
          }
        } catch {
          // Ignore malformed frame
        }
      };

      socket.onclose = () => {
        if (!unmounted) {
          setWsConnected(false);
          reconnectTimerRef.current = window.setTimeout(connect, 2000);
        }
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [flashDepartment, showNotice]);

  // Handle return from hosted Stripe Checkout
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('stripe_session_id');
    const invoiceId = params.get('invoice_id');
    if (sessionId && invoiceId) {
      window.history.replaceState({}, '', window.location.pathname);
      fetchLedger().then(() => {
        showNotice(`Stripe Checkout completed for ${invoiceId}`);
      });
    } else if (params.get('stripe_canceled')) {
      window.history.replaceState({}, '', window.location.pathname);
      showNotice('Stripe Checkout was canceled.');
    }
  }, [fetchLedger, showNotice]);

  // Trigger browser print dialog whenever printJob is queued
  useEffect(() => {
    if (!printJob) return;
    const timer = window.setTimeout(() => {
      window.print();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [printJob]);

  const handleCreateInvoice = async (payload: {
    unitCode: string;
    billingMonth: string;
    billingYear: number;
    houseRental: number;
    electricPrev: number;
    electricCurr: number;
    electricRate: number;
    waterPrev: number;
    waterCurr: number;
    waterRate: number;
    parkingFee: number;
    previousBalance: number;
    previousBalanceMonth: string;
  }) => {
    const res = await fetch('/api/invoices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to create billing slip');
    setSnapshot(data.snapshot);
    setSelectedInvoiceId(data.invoice.id);
    showNotice(`Created billing slip for ${data.invoice.unitCode}`);
  };

  const handleRunAutomatedBilling = async (departmentCode: string, billingMonth: string) => {
    const res = await fetch('/api/billing/automate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ departmentCode, billingMonth, billingYear: 2026 }),
    });
    const data = await res.json();
    if (!res.ok) {
      showNotice(data.error || 'Automated billing failed');
      return;
    }
    setSnapshot(data.snapshot);
    if (data.createdCount === 0) {
      showNotice(`All eligible units already have ${billingMonth} 2026 billing slips.`);
    }
  };

  const handlePayInstant = async (payload: {
    invoiceId: string;
    amount: number;
    paymentMethod: string;
    receivedBy: string;
  }) => {
    const res = await fetch('/api/transactions/pay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Payment failed');
    setSnapshot(data.snapshot);
    setSelectedInvoiceId(data.invoice.id);
  };

  const handleOpenCheckout = async (invoiceId: string, amount: number) => {
    const res = await fetch('/api/stripe/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoiceId, amount }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Checkout session failed');
    return data as { url: string | null; sessionId: string };
  };

  const handleDisbursePayout = async (
    departmentCode: string,
    amount: number,
    notes?: string
  ) => {
    const res = await fetch('/api/payouts/disburse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ departmentCode, amount, notes }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Payout failed');
    setSnapshot(data.snapshot);
  };

  const handleUpdateDepartment = async (
    code: string,
    patch: Partial<Pick<Department, 'autoPayoutEnabled' | 'payoutSchedule' | 'targetBankLast4'>>
  ) => {
    const res = await fetch(`/api/departments/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      showNotice(data.error || 'Update failed');
      return;
    }
    setSnapshot(data.snapshot);
    showNotice(`Updated ${code} payout automation rule`);
  };

  const handlePrintSingleInvoice = (invoice: BillingInvoice) => {
    setPrintJob({
      layout: '1up',
      sheets: [{ left: invoice }],
    });
  };

  const handleTriggerPrintSheets = (
    sheets: { left: BillingInvoice; right?: BillingInvoice | null }[],
    layout: '1up' | '2up'
  ) => {
    setPrintJob({ layout, sheets });
  };

  const handleResetDemo = async () => {
    const res = await fetch('/api/reset', { method: 'POST' });
    if (res.ok) {
      const data = (await res.json()) as LedgerSnapshot;
      setSnapshot(data);
      setSelectedInvoiceId('INV-202611-3F3');
      showNotice('Ledger reset to original template baseline.');
    }
  };

  const activePrintFallback = useMemo(() => {
    if (printJob) return printJob;
    if (!snapshot || snapshot.invoices.length === 0) return null;
    const inv =
      snapshot.invoices.find((i) => i.id === selectedInvoiceId) || snapshot.invoices[0];
    return { layout: '1up' as const, sheets: [{ left: inv }] };
  }, [printJob, snapshot, selectedInvoiceId]);

  const navItems: { id: NavTab; label: string; icon: React.ReactNode }[] = [
    {
      id: 'billing',
      label: 'Billing & Invoices',
      icon: <FileSpreadsheet className="w-4 h-4" />,
    },
    {
      id: 'reports',
      label: 'Department Reports',
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      id: 'payouts',
      label: 'Stripe Payouts',
      icon: <Landmark className="w-4 h-4" />,
    },
    {
      id: 'print',
      label: 'Print Receipt Studio',
      icon: <Printer className="w-4 h-4" />,
    },
  ];

  const pageTitle: Record<NavTab, string> = {
    billing: 'Billing & Invoices',
    reports: 'Real-Time Department Reports',
    payouts: 'Automated Stripe Payouts',
    print: 'Print Receipt Studio',
  };

  return (
    <>
      {/* Main Interactive Workspace (hidden during print) */}
      <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50 text-slate-900 no-print">
        {/* Sidebar Navigation */}
        <aside className="w-full lg:w-60 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col justify-between">
          <div>
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between lg:block">
              <div className="font-serif text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap">
                LedgerSlip
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 hidden lg:block">
                Billing · Stripe · Receipts
              </div>
            </div>

            <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden lg:block p-4 border-t border-slate-200 space-y-3 text-xs">
            <div className="space-y-1 text-slate-600">
              <div className="flex items-center justify-between">
                <span>Real-Time Sync</span>
                <span className={wsConnected ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                  {wsConnected ? 'Connected' : 'Reconnecting'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Stripe Gateway</span>
                <span className="font-medium text-slate-900">
                  {snapshot?.stripeStatus.mode === 'live'
                    ? 'Live'
                    : snapshot?.stripeStatus.mode === 'test_key'
                      ? 'Test Key'
                      : 'Sandbox'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleResetDemo}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-slate-600 border border-slate-200 rounded hover:bg-slate-50 hover:text-slate-900 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Ledger Baseline
            </button>
          </div>
        </aside>

        {/* Main Viewport */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Clean Top Bar Contract */}
          <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8">
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{pageTitle[activeTab]}</h1>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const inv =
                    snapshot?.invoices.find((i) => i.id === selectedInvoiceId) ||
                    snapshot?.invoices[0];
                  if (inv) handlePrintSingleInvoice(inv);
                }}
                disabled={!snapshot || snapshot.invoices.length === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#8B1E1E] rounded-md hover:bg-[#731717] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Selected Receipt
              </button>
            </div>
          </header>

          {/* Instant Event Toast */}
          {notice && (
            <div className="mx-6 mt-4 px-4 py-2.5 bg-slate-900 text-white text-xs rounded-md flex items-center justify-between gap-4">
              <span>{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-slate-300 hover:text-white text-[11px]"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Content Area */}
          <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
            {loading ? (
              <div className="space-y-4">
                <div className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
                <div className="h-72 bg-white border border-slate-200 rounded-lg animate-pulse" />
              </div>
            ) : errorMsg || !snapshot ? (
              <div className="bg-white border border-red-200 rounded-lg p-6 text-xs text-red-700">
                {errorMsg || 'Unable to load ledger data.'}
              </div>
            ) : (
              <>
                {activeTab === 'billing' && (
                  <BillingInvoicesView
                    departments={snapshot.departments}
                    invoices={snapshot.invoices}
                    selectedInvoiceId={selectedInvoiceId}
                    onSelectInvoice={setSelectedInvoiceId}
                    onOpenNewInvoice={() => setNewInvoiceOpen(true)}
                    onRunAutomatedBilling={handleRunAutomatedBilling}
                    onOpenPayModal={(inv) => setPayModalInvoice(inv)}
                    onPrintInvoice={handlePrintSingleInvoice}
                  />
                )}

                {activeTab === 'reports' && (
                  <DepartmentReportsView
                    summaries={snapshot.summaries}
                    transactions={snapshot.transactions}
                    invoices={snapshot.invoices}
                    highlightedDept={highlightedDept}
                    wsConnected={wsConnected}
                    onPrintInvoice={handlePrintSingleInvoice}
                    onQuickPayout={(deptCode, amount) =>
                      handleDisbursePayout(deptCode, amount)
                    }
                  />
                )}

                {activeTab === 'payouts' && (
                  <StripePayoutsView
                    departments={snapshot.departments}
                    summaries={snapshot.summaries}
                    transactions={snapshot.transactions}
                    stripeStatus={snapshot.stripeStatus}
                    onUpdateDepartment={handleUpdateDepartment}
                    onDisbursePayout={handleDisbursePayout}
                  />
                )}

                {activeTab === 'print' && (
                  <PrintStudioView
                    invoices={snapshot.invoices}
                    initialLeftId={selectedInvoiceId}
                    onTriggerPrint={handleTriggerPrintSheets}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      {/* Modals */}
      {snapshot && (
        <>
          <NewInvoiceModal
            isOpen={newInvoiceOpen}
            units={snapshot.units}
            onClose={() => setNewInvoiceOpen(false)}
            onCreate={handleCreateInvoice}
          />
          <StripePayModal
            invoice={payModalInvoice}
            stripeStatus={snapshot.stripeStatus}
            onClose={() => setPayModalInvoice(null)}
            onPayInstant={handlePayInstant}
            onOpenCheckout={handleOpenCheckout}
          />
        </>
      )}

      {/* Print-Only Container: Prints exact invoice template layout cleanly */}
      {activePrintFallback && (
        <div className="hidden print:block print-only-container space-y-6">
          {activePrintFallback.sheets.map((sheet, idx) => (
            <div key={`${sheet.left.id}-${idx}`} className="print-slip-page">
              {activePrintFallback.layout === '2up' ? (
                <TwoUpBillingSheet leftInvoice={sheet.left} rightInvoice={sheet.right} />
              ) : (
                <div className="max-w-[460px] mx-auto">
                  <SingleBillingSlip invoice={sheet.left} />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
