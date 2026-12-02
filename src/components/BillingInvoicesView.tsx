import React, { useMemo, useState } from 'react';
import { CreditCard, Plus, Printer, RefreshCw, Search } from 'lucide-react';
import type { BillingInvoice, Department } from '../types.ts';
import { formatPeso } from '../utils/format.ts';
import { SingleBillingSlip } from './BillingSlipTemplate.tsx';

interface BillingInvoicesViewProps {
  departments: Department[];
  invoices: BillingInvoice[];
  selectedInvoiceId: string;
  onSelectInvoice: (id: string) => void;
  onOpenNewInvoice: () => void;
  onRunAutomatedBilling: (departmentCode: string, month: string) => Promise<void>;
  onOpenPayModal: (invoice: BillingInvoice) => void;
  onPrintInvoice: (invoice: BillingInvoice) => void;
}

const MONTHS = [
  'November',
  'December',
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
];

export const BillingInvoicesView: React.FC<BillingInvoicesViewProps> = ({
  departments,
  invoices,
  selectedInvoiceId,
  onSelectInvoice,
  onOpenNewInvoice,
  onRunAutomatedBilling,
  onOpenPayModal,
  onPrintInvoice,
}) => {
  const [deptFilter, setDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unpaid' | 'partial' | 'paid'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [autoMonth, setAutoMonth] = useState('December');
  const [automating, setAutomating] = useState(false);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (deptFilter !== 'ALL' && inv.departmentCode !== deptFilter) return false;
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (q) {
        const match =
          inv.unitCode.toLowerCase().includes(q) ||
          inv.recipientName.toLowerCase().includes(q) ||
          inv.billingMonth.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [invoices, deptFilter, statusFilter, searchQuery]);

  const activeInvoice = useMemo(() => {
    return (
      invoices.find((i) => i.id === selectedInvoiceId) ||
      filteredInvoices[0] ||
      invoices[0] ||
      null
    );
  }, [invoices, filteredInvoices, selectedInvoiceId]);

  const handleAutomate = async () => {
    setAutomating(true);
    try {
      await onRunAutomatedBilling(deptFilter, autoMonth);
    } finally {
      setAutomating(false);
    }
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left Column: Automated Billing Ledger & Controls */}
      <div className="xl:col-span-7 space-y-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Billing Queue & Automation
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Select any account to inspect its billing slip, collect via Stripe, or print.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={autoMonth}
                onChange={(e) => setAutoMonth(e.target.value)}
                aria-label="Billing cycle month"
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
              >
                {MONTHS.map((m) => (
                  <option key={m} value={m}>
                    Cycle: {m}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAutomate}
                disabled={automating}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${automating ? 'animate-spin' : ''}`} />
                {automating ? 'Running Batch...' : 'Auto-Bill Units'}
              </button>
              <button
                type="button"
                onClick={onOpenNewInvoice}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Slip
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md overflow-x-auto">
              <button
                type="button"
                onClick={() => setDeptFilter('ALL')}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  deptFilter === 'ALL'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                All Depts
              </button>
              {departments.map((d) => (
                <button
                  key={d.code}
                  type="button"
                  onClick={() => setDeptFilter(d.code)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    deptFilter === d.code
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {d.code}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Unit or tenant..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md w-40 focus:outline-none focus:border-slate-500"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'all' | 'unpaid' | 'partial' | 'paid')
                }
                aria-label="Filter by payment status"
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="all">All Statuses</option>
                <option value="unpaid">Unpaid</option>
                <option value="partial">Partial</option>
                <option value="paid">Paid</option>
              </select>
            </div>
          </div>

          {/* High-Density Billing Table */}
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-2.5 px-3">Unit</th>
                  <th className="py-2.5 px-3">Recipient</th>
                  <th className="py-2.5 px-3">Cycle</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-right">Remaining</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                      No billing slips match your filters. Click Auto-Bill Units or New Slip to create one.
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => {
                    const isSelected = activeInvoice?.id === inv.id;
                    return (
                      <tr
                        key={inv.id}
                        onClick={() => onSelectInvoice(inv.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-slate-100/90' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-semibold text-[#8B1E1E] whitespace-nowrap">
                          {inv.unitCode}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-900 max-w-[160px] truncate">
                          {inv.recipientName}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {inv.billingMonth}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {formatPeso(inv.grandTotal)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                          {formatPeso(inv.remainingBalance)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              inv.status === 'paid'
                                ? 'text-emerald-700'
                                : inv.status === 'partial'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {inv.status === 'paid'
                              ? 'Paid'
                              : inv.status === 'partial'
                                ? 'Partial'
                                : 'Unpaid'}
                          </span>
                        </td>
                        <td
                          className="py-2.5 px-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            {inv.remainingBalance > 0 && (
                              <button
                                type="button"
                                onClick={() => onOpenPayModal(inv)}
                                className="px-2 py-1 text-[11px] font-medium text-white bg-slate-900 rounded hover:bg-slate-800 transition-colors"
                              >
                                Pay
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onPrintInvoice(inv)}
                              className="p-1 text-slate-600 hover:text-slate-900 border border-slate-200 rounded hover:bg-white transition-colors"
                              title="Print receipt slip"
                              aria-label={`Print ${inv.unitCode} slip`}
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right Column: Exact Invoice Template Live Preview */}
      <div className="xl:col-span-5 space-y-3">
        {activeInvoice ? (
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Invoice & Receipt Template
                </div>
                <div className="text-[11px] text-slate-500">
                  {activeInvoice.unitCode} · Dept {activeInvoice.departmentCode} · {activeInvoice.billingDate}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {activeInvoice.remainingBalance > 0 && (
                  <button
                    type="button"
                    onClick={() => onOpenPayModal(activeInvoice)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#8B1E1E] rounded-md hover:bg-[#731717] transition-colors whitespace-nowrap"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    Pay with Stripe
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onPrintInvoice(activeInvoice)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Receipt
                </button>
              </div>
            </div>

            <div className="bg-slate-100 p-3 rounded border border-slate-200">
              <SingleBillingSlip invoice={activeInvoice} />
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
            Select an invoice to preview its printable slip.
          </div>
        )}
      </div>
    </div>
  );
};
