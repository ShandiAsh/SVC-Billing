import React, { useState } from 'react';
import { Send } from 'lucide-react';
import type {
  Department,
  DepartmentSummary,
  StripeConfigStatus,
  TransactionRecord,
} from '../types.ts';
import { formatPeso, formatShortTime } from '../utils/format.ts';

interface StripePayoutsViewProps {
  departments: Department[];
  summaries: DepartmentSummary[];
  transactions: TransactionRecord[];
  stripeStatus: StripeConfigStatus;
  onUpdateDepartment: (
    code: string,
    patch: Partial<Pick<Department, 'autoPayoutEnabled' | 'payoutSchedule' | 'targetBankLast4'>>
  ) => Promise<void>;
  onDisbursePayout: (departmentCode: string, amount: number, notes?: string) => Promise<void>;
}

export const StripePayoutsView: React.FC<StripePayoutsViewProps> = ({
  departments,
  summaries,
  transactions,
  stripeStatus,
  onUpdateDepartment,
  onDisbursePayout,
}) => {
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});
  const [busyDept, setBusyDept] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');

  const payoutHistory = transactions.filter((t) => t.type === 'department_payout');

  const handleDisburse = async (deptCode: string, available: number) => {
    setErrorMsg('');
    const raw = customAmounts[deptCode];
    const amount = raw && Number(raw) > 0 ? Number(raw) : available;
    if (!Number.isFinite(amount) || amount <= 0 || amount > available) {
      setErrorMsg(`Invalid payout amount for department ${deptCode}.`);
      return;
    }
    setBusyDept(deptCode);
    try {
      await onDisbursePayout(deptCode, amount);
      setCustomAmounts((prev) => ({ ...prev, [deptCode]: '' }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to disburse payout');
    } finally {
      setBusyDept(null);
    }
  };

  return (
    <div className="space-y-6">
      {errorMsg && (
        <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
          {errorMsg}
        </div>
      )}

      {/* Department Payout Automation Table */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Automated Department Payout Rules
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure instant or scheduled Stripe Connect bank disbursements per department. When Instant Auto-Payout is enabled, incoming billing payments trigger an immediate department payout.
            </p>
          </div>
          <div className="text-xs text-slate-600">
            Stripe Engine:{' '}
            <span className="font-semibold text-slate-900">
              {stripeStatus.mode === 'live'
                ? 'Live Mode'
                : stripeStatus.mode === 'test_key'
                  ? 'Stripe Test Key Active'
                  : 'Sandbox Automation Mode'}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-md">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Stripe Account & Bank</th>
                <th className="py-2.5 px-3">Auto-Payout</th>
                <th className="py-2.5 px-3">Schedule</th>
                <th className="py-2.5 px-3 text-right">Available</th>
                <th className="py-2.5 px-3 text-right">Disbursed</th>
                <th className="py-2.5 px-3 text-right">Manual Disbursement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {departments.map((dept) => {
                const summary = summaries.find((s) => s.departmentCode === dept.code);
                const available = summary?.availableForPayout ?? 0;
                const paidOut = summary?.totalPaidOut ?? 0;

                return (
                  <tr key={dept.code} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-semibold text-slate-900">
                        {dept.code} · {dept.name}
                      </div>
                      <div className="text-[11px] text-slate-500">{dept.floorLabel}</div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="font-mono text-[11px] text-slate-700">
                        {dept.stripeAccountId}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Bank Ending •••• {dept.targetBankLast4}
                      </div>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDepartment(dept.code, {
                            autoPayoutEnabled: !dept.autoPayoutEnabled,
                          })
                        }
                        className={`px-2.5 py-1 text-[11px] font-medium rounded border transition-colors ${
                          dept.autoPayoutEnabled
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {dept.autoPayoutEnabled ? 'Enabled' : 'Paused'}
                      </button>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <select
                        value={dept.payoutSchedule}
                        onChange={(e) =>
                          onUpdateDepartment(dept.code, {
                            payoutSchedule: e.target.value as Department['payoutSchedule'],
                          })
                        }
                        aria-label={`Payout schedule for ${dept.name}`}
                        className="px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-800"
                      >
                        <option value="instant">Instant (On Payment)</option>
                        <option value="daily">Daily Batch</option>
                        <option value="weekly">Weekly Batch</option>
                        <option value="manual">Manual Only</option>
                      </select>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                      {formatPeso(available)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                      {formatPeso(paidOut)}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={available}
                          placeholder={available > 0 ? String(available) : '0'}
                          disabled={available <= 0}
                          value={customAmounts[dept.code] ?? ''}
                          onChange={(e) =>
                            setCustomAmounts((prev) => ({
                              ...prev,
                              [dept.code]: e.target.value,
                            }))
                          }
                          className="w-24 px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded disabled:bg-slate-50"
                        />
                        <button
                          type="button"
                          disabled={available <= 0 || busyDept === dept.code}
                          onClick={() => handleDisburse(dept.code, available)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-slate-900 rounded hover:bg-slate-800 disabled:opacity-40 transition-colors"
                        >
                          <Send className="w-3 h-3" />
                          {busyDept === dept.code ? 'Sending...' : 'Disburse'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payout History & Webhook Reference */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Recent Stripe Payouts</h3>
          <div className="overflow-x-auto border border-slate-200 rounded-md">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600 uppercase tracking-wider">
                  <th className="py-2 px-3">Date / Time</th>
                  <th className="py-2 px-3">Dept</th>
                  <th className="py-2 px-3">Destination</th>
                  <th className="py-2 px-3">Stripe Payout ID</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {payoutHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 px-3 text-center text-slate-500">
                      No department payouts have been disbursed yet.
                    </td>
                  </tr>
                ) : (
                  payoutHistory.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatShortTime(p.timestamp)}
                      </td>
                      <td className="py-2 px-3 font-semibold text-slate-900">
                        {p.departmentCode}
                      </td>
                      <td className="py-2 px-3 text-slate-800">{p.counterparty}</td>
                      <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                        {p.stripeId}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatPeso(p.amount)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Stripe Integration Details</h3>
          <div className="space-y-2.5 text-xs text-slate-600 leading-relaxed">
            <p>
              Server-side Stripe orchestration listens for real-time payment settlements and routes payouts directly to each department&apos;s designated account.
            </p>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded font-mono text-[11px] text-slate-800 space-y-1">
              <div>Webhook: POST /api/stripe/webhook</div>
              <div>Checkout: POST /api/stripe/checkout</div>
              <div>Payouts: POST /api/payouts/disburse</div>
            </div>
            <p className="text-[11px] text-slate-500">
              {stripeStatus.configured
                ? 'Live/Test Stripe secret key detected on server. All charges and webhooks authenticate against Stripe.'
                : 'Configure STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in environment secrets to switch from Sandbox to live Stripe keys.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
