import React from 'react';
import type { BillingInvoice } from '../types.ts';
import { formatNumber, formatPeso } from '../utils/format.ts';

interface BillingSlipProps {
  invoice: BillingInvoice;
  isSideBySide?: boolean;
}

function DottedLeader() {
  return (
    <span
      aria-hidden="true"
      className="mx-2 flex-1 border-b border-dotted border-slate-600 relative -top-[4px]"
    />
  );
}

export const SingleBillingSlip: React.FC<BillingSlipProps> = ({
  invoice,
  isSideBySide = false,
}) => {
  const electricUsage = Math.max(0, invoice.electricCurr - invoice.electricPrev);
  const waterUsage = Math.max(0, invoice.waterCurr - invoice.waterPrev);
  const hasPreviousBalance = invoice.previousBalance > 0;
  const isPaid = invoice.status === 'paid';
  const isPartial = invoice.status === 'partial';

  return (
    <div
      className={`bg-white text-slate-950 font-serif px-6 py-5 flex flex-col justify-between min-h-[430px] ${
        isSideBySide ? '' : 'border border-slate-900'
      }`}
    >
      <div>
        {/* Title */}
        <div className="text-center mb-3">
          <h3 className="inline-block text-xl font-bold tracking-[0.22em] underline underline-offset-4 decoration-[1.5px] uppercase text-slate-950">
            BILLING
          </h3>
        </div>

        {/* Unit Code + Billing Date */}
        <div className="flex items-baseline justify-between mb-3">
          <span className="text-base font-bold text-[#8B1E1E] tracking-tight">
            {invoice.unitCode}
          </span>
          <div className="flex items-center gap-2">
            {isPaid && (
              <span className="text-[11px] font-sans font-semibold uppercase tracking-wider text-emerald-800 border border-emerald-700 px-1.5 py-0.5">
                PAID
              </span>
            )}
            <span className="text-sm font-bold tabular-nums text-slate-900">
              {invoice.billingDate}
            </span>
          </div>
        </div>

        {/* Recipient & Period */}
        <div className="mb-4">
          <div className="text-[15px] leading-snug">
            <span className="font-normal">TO: </span>
            <span className="font-bold underline underline-offset-2 decoration-1 uppercase">
              {invoice.recipientName}
            </span>
          </div>
          <div className="text-center text-[13px] mt-1 text-slate-800">
            (For The Month of {invoice.billingMonth})
          </div>
        </div>

        {/* Itemized Lines with Dotted Leaders */}
        <div className="space-y-2.5 text-[13.5px] leading-snug">
          {/* House Rental */}
          <div className="flex items-baseline">
            <span className="uppercase whitespace-nowrap">HOUSE RENTAL</span>
            <DottedLeader />
            <span className="font-semibold tabular-nums whitespace-nowrap">
              {formatNumber(invoice.houseRental)}
            </span>
          </div>

          {/* Electric Bill */}
          <div>
            <div className="uppercase text-slate-900">
              ELECTRIC BILL ({invoice.electricCurr}-{invoice.electricPrev})
            </div>
            <div className="flex items-baseline pl-3">
              <span className="tabular-nums whitespace-nowrap text-slate-800">
                {electricUsage} * {invoice.electricRate} ={' '}
                {invoice.electricAmount.toLocaleString('en-US')}
              </span>
              <DottedLeader />
              <span className="font-semibold tabular-nums whitespace-nowrap">
                {formatNumber(invoice.electricAmount)}
              </span>
            </div>
          </div>

          {/* Water Bill */}
          <div>
            <div className="uppercase text-slate-900">
              WATER BILL ({invoice.waterCurr}-{invoice.waterPrev})
            </div>
            <div className="flex items-baseline pl-3">
              <span className="tabular-nums whitespace-nowrap text-slate-800">
                {waterUsage} * {invoice.waterRate} ={' '}
                {invoice.waterAmount.toLocaleString('en-US')}
              </span>
              <DottedLeader />
              <span className="font-semibold tabular-nums whitespace-nowrap">
                {formatNumber(invoice.waterAmount)}
              </span>
            </div>
          </div>

          {/* Parking Fee (shown when > 0, matching 4F-2 in template) */}
          {invoice.parkingFee > 0 && (
            <div className="flex items-baseline">
              <span className="uppercase whitespace-nowrap">PARKING FEE</span>
              <DottedLeader />
              <span className="font-semibold tabular-nums whitespace-nowrap">
                {formatNumber(invoice.parkingFee)}
              </span>
            </div>
          )}
        </div>

        {/* Current Total Divider */}
        <div className="border-t-[1.5px] border-slate-900 mt-3 pt-1.5">
          <div className="flex items-baseline justify-between">
            <span className="text-[15px] font-bold uppercase tracking-wide">TOTAL:</span>
            <span
              className={`text-[16px] font-bold tabular-nums ${
                hasPreviousBalance
                  ? 'text-slate-950'
                  : 'text-[#8B1E1E] underline underline-offset-2'
              }`}
            >
              {formatPeso(invoice.currentTotal)}
            </span>
          </div>
        </div>

        {/* Previous Balance & Grand Total (matches 4F-2 layout in attached photo) */}
        {hasPreviousBalance && (
          <>
            <div className="mt-2.5 text-[13.5px] leading-snug">
              <div className="flex items-baseline">
                <span className="uppercase whitespace-nowrap">PREVIOUS BAL</span>
                <DottedLeader />
                <span className="font-semibold tabular-nums whitespace-nowrap">
                  + {formatNumber(invoice.previousBalance)}
                </span>
              </div>
              {invoice.previousBalanceMonth && (
                <div className="text-[12.5px] text-slate-800">
                  (Month of {invoice.previousBalanceMonth})
                </div>
              )}
            </div>

            <div className="border-t-[1.5px] border-slate-900 mt-2 pt-1.5">
              <div className="flex items-baseline justify-between">
                <span className="text-[15px] font-bold uppercase tracking-wide">TOTAL:</span>
                <span className="text-[16px] font-bold tabular-nums text-[#8B1E1E] underline underline-offset-2">
                  {formatPeso(invoice.grandTotal)}
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Receipt Acknowledgment Lines */}
      <div className="mt-8 pt-2 space-y-2.5 text-[12.5px] text-slate-900">
        <div className="flex items-baseline gap-3">
          <div className="flex items-baseline flex-1 min-w-0">
            <span className="font-semibold whitespace-nowrap mr-1">Received By:</span>
            <span className="flex-1 border-b border-slate-800 px-1 truncate min-h-[16px] text-[11.5px]">
              {invoice.receivedBy || ''}
            </span>
          </div>
          <div className="flex items-baseline flex-1 min-w-0">
            <span className="font-semibold whitespace-nowrap mr-1">Date of Paid:</span>
            <span className="flex-1 border-b border-slate-800 px-1 tabular-nums truncate min-h-[16px] text-[11.5px]">
              {invoice.datePaid || ''}
            </span>
          </div>
        </div>

        <div className="flex items-baseline">
          <span className="font-semibold whitespace-nowrap mr-1.5">Remaining Balance:</span>
          <span className="flex-1 border-b border-slate-800 px-1 tabular-nums min-h-[16px] text-[11.5px]">
            {isPaid
              ? `₱ 0.00${
                  invoice.stripePaymentIntentId
                    ? ` (Stripe Ref: ${invoice.stripePaymentIntentId})`
                    : ''
                }`
              : isPartial
                ? `${formatPeso(invoice.remainingBalance)} (Paid: ${formatPeso(invoice.amountPaid)})`
                : ''}
          </span>
        </div>
      </div>
    </div>
  );
};

interface TwoUpSheetProps {
  leftInvoice: BillingInvoice;
  rightInvoice?: BillingInvoice | null;
}

export const TwoUpBillingSheet: React.FC<TwoUpSheetProps> = ({
  leftInvoice,
  rightInvoice,
}) => {
  return (
    <div className="bg-white border border-slate-900 grid grid-cols-1 md:grid-cols-2 print:grid-cols-2 print-slip-page">
      <div className="border-b md:border-b-0 md:border-r print:border-b-0 print:border-r border-slate-900">
        <SingleBillingSlip invoice={leftInvoice} isSideBySide />
      </div>
      <div>
        {rightInvoice ? (
          <SingleBillingSlip invoice={rightInvoice} isSideBySide />
        ) : (
          <div className="h-full min-h-[430px] flex items-center justify-center text-xs text-slate-400 font-sans p-6 text-center">
            Select a second billing slip to populate the right half of this 2-up print sheet.
          </div>
        )}
      </div>
    </div>
  );
};
