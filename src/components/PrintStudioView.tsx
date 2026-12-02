import React, { useMemo, useState } from 'react';
import { Columns2, FileText, Printer } from 'lucide-react';
import type { BillingInvoice } from '../types.ts';
import { SingleBillingSlip, TwoUpBillingSheet } from './BillingSlipTemplate.tsx';

interface PrintStudioViewProps {
  invoices: BillingInvoice[];
  initialLeftId?: string;
  onTriggerPrint: (sheets: { left: BillingInvoice; right?: BillingInvoice | null }[], layout: '1up' | '2up') => void;
}

export const PrintStudioView: React.FC<PrintStudioViewProps> = ({
  invoices,
  initialLeftId,
  onTriggerPrint,
}) => {
  const defaultLeft =
    invoices.find((i) => i.id === initialLeftId)?.id ||
    invoices.find((i) => i.unitCode === '3F-3')?.id ||
    invoices[0]?.id ||
    '';
  const defaultRight =
    invoices.find((i) => i.unitCode === '4F-2')?.id ||
    invoices.find((i) => i.id !== defaultLeft)?.id ||
    '';

  const [layoutMode, setLayoutMode] = useState<'2up' | '1up'>('2up');
  const [leftId, setLeftId] = useState<string>(defaultLeft);
  const [rightId, setRightId] = useState<string>(defaultRight);

  const leftInvoice = useMemo(
    () => invoices.find((i) => i.id === leftId) || invoices[0] || null,
    [invoices, leftId]
  );
  const rightInvoice = useMemo(
    () => invoices.find((i) => i.id === rightId) || null,
    [invoices, rightId]
  );

  const handlePrintCurrent = () => {
    if (!leftInvoice) return;
    if (layoutMode === '1up') {
      onTriggerPrint([{ left: leftInvoice }], '1up');
    } else {
      onTriggerPrint([{ left: leftInvoice, right: rightInvoice }], '2up');
    }
  };

  const handlePrintBatchUnpaid = () => {
    const unpaid = invoices.filter((i) => i.remainingBalance > 0);
    const list = unpaid.length > 0 ? unpaid : invoices;
    const sheets: { left: BillingInvoice; right?: BillingInvoice | null }[] = [];
    for (let i = 0; i < list.length; i += 2) {
      sheets.push({
        left: list[i],
        right: list[i + 1] ?? null,
      });
    }
    onTriggerPrint(sheets, '2up');
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Receipt & 2-Up Billing Sheet Print Studio
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Formatted directly from your billing slip template. Print individual receipts or side-by-side 2-up sheets cleanly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => setLayoutMode('2up')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors ${
                  layoutMode === '2up'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                2-Up Sheet
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('1up')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors ${
                  layoutMode === '1up'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                1-Up Receipt
              </button>
            </div>

            <button
              type="button"
              onClick={handlePrintBatchUnpaid}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print All Unpaid (2-Up)
            </button>

            <button
              type="button"
              onClick={handlePrintCurrent}
              disabled={!leftInvoice}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-[#8B1E1E] rounded-md hover:bg-[#731717] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Sheet Now
            </button>
          </div>
        </div>

        {/* Slip Selectors */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {layoutMode === '2up' ? 'Left Billing Slip (Slot A)' : 'Selected Receipt / Slip'}
            </label>
            <select
              value={leftInvoice?.id || ''}
              onChange={(e) => setLeftId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
            >
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.unitCode} — {inv.recipientName} ({inv.billingMonth}) · {inv.status.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          {layoutMode === '2up' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Right Billing Slip (Slot B)
              </label>
              <select
                value={rightInvoice?.id || ''}
                onChange={(e) => setRightId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="">— Leave Right Side Blank —</option>
                {invoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.unitCode} — {inv.recipientName} ({inv.billingMonth}) · {inv.status.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Paper Sheet Preview */}
      {leftInvoice ? (
        <div className="bg-slate-200/70 border border-slate-300 rounded-lg p-6 flex justify-center overflow-x-auto">
          <div className={layoutMode === '2up' ? 'w-full max-w-[920px] shadow-sm' : 'w-full max-w-[460px] shadow-sm'}>
            {layoutMode === '2up' ? (
              <TwoUpBillingSheet leftInvoice={leftInvoice} rightInvoice={rightInvoice} />
            ) : (
              <SingleBillingSlip invoice={leftInvoice} />
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-500">
          No billing slips available to print.
        </div>
      )}
    </div>
  );
};
