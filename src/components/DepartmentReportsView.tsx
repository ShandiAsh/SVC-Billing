import React, { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Printer } from 'lucide-react';
import type {
  BillingInvoice,
  DepartmentSummary,
  TransactionRecord,
} from '../types.ts';
import { formatPeso, formatShortTime } from '../utils/format.ts';

interface DepartmentReportsViewProps {
  summaries: DepartmentSummary[];
  transactions: TransactionRecord[];
  invoices: BillingInvoice[];
  highlightedDept: string | null;
  wsConnected: boolean;
  onPrintInvoice: (invoice: BillingInvoice) => void;
  onQuickPayout: (departmentCode: string, amount: number) => Promise<void>;
}

export const DepartmentReportsView: React.FC<DepartmentReportsViewProps> = ({
  summaries,
  transactions,
  invoices,
  highlightedDept,
  wsConnected,
  onPrintInvoice,
  onQuickPayout,
}) => {
  const [selectedDept, setSelectedDept] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'all' | 'payments' | 'payouts'>('all');
  const [payingOutDept, setPayingOutDept] = useState<string | null>(null);

  const totals = useMemo(() => {
    return summaries.reduce(
      (acc, s) => ({
        billed: acc.billed + s.totalBilled,
        collected: acc.collected + s.totalCollected,
        pending: acc.pending + s.pendingReceivables,
        paidOut: acc.paidOut + s.totalPaidOut,
        available: acc.available + s.availableForPayout,
      }),
      { billed: 0, collected: 0, pending: 0, paidOut: 0, available: 0 }
    );
  }, [summaries]);

  const filteredTransactions = useMemo(() => {
    return transactions.filter((t) => {
      if (selectedDept !== 'ALL' && t.departmentCode !== selectedDept) return false;
      if (typeFilter === 'payments' && t.type === 'department_payout') return false;
      if (typeFilter === 'payouts' && t.type !== 'department_payout') return false;
      return true;
    });
  }, [transactions, selectedDept, typeFilter]);

  const handlePayoutClick = async (deptCode: string, amount: number) => {
    setPayingOutDept(deptCode);
    try {
      await onQuickPayout(deptCode, amount);
    } finally {
      setPayingOutDept(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Total Billed (All Depts)</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatPeso(totals.billed)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Across {summaries.length} departments
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Collected via Stripe</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {formatPeso(totals.collected)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {wsConnected ? 'Live stream active · updates instantly' : 'Reconnecting live stream...'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Pending Receivables</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#8B1E1E] mt-1">
            {formatPeso(totals.pending)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Outstanding tenant balances
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Disbursed Payouts</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatPeso(totals.paidOut)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Available now: <span className="font-mono tabular-nums font-medium">{formatPeso(totals.available)}</span>
          </div>
        </div>
      </div>

      {/* Department Real-Time Report Cards */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Department Real-Time Performance
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any department to filter the live transaction ledger below. Figures update immediately as Stripe payments settle.
            </p>
          </div>
          {selectedDept !== 'ALL' && (
            <button
              type="button"
              onClick={() => setSelectedDept('ALL')}
              className="text-xs font-medium text-[#8B1E1E] hover:underline"
            >
              Show All Departments
            </button>
          )}
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3 text-right">Units</th>
                <th className="py-2.5 px-3 text-right">Billed</th>
                <th className="py-2.5 px-3 text-right">Collected</th>
                <th className="py-2.5 px-3 text-right">Pending</th>
                <th className="py-2.5 px-3 text-right">Paid Out</th>
                <th className="py-2.5 px-3 text-right">Available</th>
                <th className="py-2.5 px-3">Collection Progress</th>
                <th className="py-2.5 px-3 text-right">Payout Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {summaries.map((dept) => {
                const pct =
                  dept.totalBilled > 0
                    ? Math.min(100, Math.round((dept.totalCollected / dept.totalBilled) * 100))
                    : 0;
                const isSelected = selectedDept === dept.departmentCode;
                const isHighlighted = highlightedDept === dept.departmentCode;
                return (
                  <tr
                    key={dept.departmentCode}
                    onClick={() =>
                      setSelectedDept(isSelected ? 'ALL' : dept.departmentCode)
                    }
                    className={`cursor-pointer transition-colors ${
                      isHighlighted
                        ? 'bg-emerald-50/70'
                        : isSelected
                          ? 'bg-slate-100'
                          : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">
                        {dept.departmentCode} · {dept.departmentName}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {dept.floorLabel} · Bank •••• {dept.targetBankLast4}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {dept.unitCount}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900">
                      {formatPeso(dept.totalBilled)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      {formatPeso(dept.totalCollected)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#8B1E1E]">
                      {formatPeso(dept.pendingReceivables)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                      {formatPeso(dept.totalPaidOut)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-medium text-slate-900">
                      {formatPeso(dept.availableForPayout)}
                    </td>
                    <td className="py-3 px-3 min-w-[140px]">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="font-mono tabular-nums text-[11px] text-slate-600 w-9 text-right">
                          {pct}%
                        </span>
                      </div>
                    </td>
                    <td
                      className="py-3 px-3 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {dept.availableForPayout > 0 ? (
                        <button
                          type="button"
                          disabled={payingOutDept === dept.departmentCode}
                          onClick={() =>
                            handlePayoutClick(dept.departmentCode, dept.availableForPayout)
                          }
                          className="px-2.5 py-1 text-[11px] font-medium text-white bg-slate-900 rounded hover:bg-slate-800 disabled:opacity-50 transition-colors"
                        >
                          {payingOutDept === dept.departmentCode
                            ? 'Sending...'
                            : 'Payout Now'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">Settled</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Live Transaction Stream */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Live Transaction Stream
              {selectedDept !== 'ALL' ? ` — Department ${selectedDept}` : ''}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Real-time Stripe billing collections and automated department payouts.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
            <button
              type="button"
              onClick={() => setTypeFilter('all')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                typeFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Activity
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('payments')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                typeFilter === 'payments'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Collections
            </button>
            <button
              type="button"
              onClick={() => setTypeFilter('payouts')}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors ${
                typeFilter === 'payouts'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Payouts
            </button>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-2.5 px-3">Timestamp</th>
                <th className="py-2.5 px-3">Dept</th>
                <th className="py-2.5 px-3">Type</th>
                <th className="py-2.5 px-3">Counterparty / Unit</th>
                <th className="py-2.5 px-3">Method & Stripe Ref</th>
                <th className="py-2.5 px-3 text-right">Amount</th>
                <th className="py-2.5 px-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 px-4 text-center text-slate-500">
                    No transactions recorded for this filter yet.
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((txn) => {
                  const isPayout = txn.type === 'department_payout';
                  const relatedInvoice = txn.invoiceId
                    ? invoices.find((inv) => inv.id === txn.invoiceId)
                    : undefined;
                  return (
                    <tr key={txn.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatShortTime(txn.timestamp)}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900 whitespace-nowrap">
                        {txn.departmentCode}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            isPayout ? 'text-slate-700' : 'text-emerald-700'
                          }`}
                        >
                          {isPayout ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                          )}
                          {isPayout
                            ? 'Dept Payout'
                            : txn.type === 'partial_payment'
                              ? 'Partial Payment'
                              : 'Billing Payment'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900">
                          {txn.unitCode ? `${txn.unitCode} · ` : ''}
                          {txn.counterparty}
                        </div>
                        {txn.notes && (
                          <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                            {txn.notes}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-slate-800">{txn.paymentMethod}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {txn.stripeId}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          isPayout ? 'text-slate-900' : 'text-emerald-700'
                        }`}
                      >
                        {isPayout ? '-' : '+'}
                        {formatPeso(txn.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        {relatedInvoice ? (
                          <button
                            type="button"
                            onClick={() => onPrintInvoice(relatedInvoice)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 border border-slate-200 rounded hover:bg-slate-100 transition-colors"
                          >
                            <Printer className="w-3 h-3" />
                            Receipt
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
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
  );
};
