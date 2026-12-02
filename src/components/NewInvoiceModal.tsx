import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { AccountUnit } from '../types.ts';
import { formatPeso } from '../utils/format.ts';

interface NewInvoiceModalProps {
  isOpen: boolean;
  units: AccountUnit[];
  onClose: () => void;
  onCreate: (payload: {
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
  }) => Promise<void>;
}

const MONTHS = [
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
  'November',
  'December',
];

export const NewInvoiceModal: React.FC<NewInvoiceModalProps> = ({
  isOpen,
  units,
  onClose,
  onCreate,
}) => {
  const [unitCode, setUnitCode] = useState(units[0]?.unitCode || '3F-3');
  const [billingMonth, setBillingMonth] = useState('December');
  const [billingYear, setBillingYear] = useState(2026);
  const [houseRental, setHouseRental] = useState(7000);
  const [electricPrev, setElectricPrev] = useState(4181);
  const [electricCurr, setElectricCurr] = useState(4295);
  const [electricRate, setElectricRate] = useState(19);
  const [waterPrev, setWaterPrev] = useState(2057);
  const [waterCurr, setWaterCurr] = useState(2072);
  const [waterRate, setWaterRate] = useState(35);
  const [parkingFee, setParkingFee] = useState(0);
  const [previousBalance, setPreviousBalance] = useState(0);
  const [previousBalanceMonth, setPreviousBalanceMonth] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const selected = units.find((u) => u.unitCode === unitCode);
    if (selected) {
      setHouseRental(selected.baseRental);
      setElectricPrev(selected.lastElectricReading);
      setElectricCurr(selected.lastElectricReading + 120);
      setElectricRate(selected.electricRate);
      setWaterPrev(selected.lastWaterReading);
      setWaterCurr(selected.lastWaterReading + 12);
      setWaterRate(selected.waterRate);
      setParkingFee(selected.parkingFee);
    }
  }, [unitCode, units]);

  if (!isOpen) return null;

  const electricAmount = Math.max(0, electricCurr - electricPrev) * electricRate;
  const waterAmount = Math.max(0, waterCurr - waterPrev) * waterRate;
  const currentTotal = houseRental + electricAmount + waterAmount + parkingFee;
  const grandTotal = currentTotal + previousBalance;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (electricCurr < electricPrev || waterCurr < waterPrev) {
      setError('Current meter reading must be greater than or equal to previous reading.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreate({
        unitCode,
        billingMonth,
        billingYear,
        houseRental,
        electricPrev,
        electricCurr,
        electricRate,
        waterPrev,
        waterCurr,
        waterRate,
        parkingFee,
        previousBalance,
        previousBalanceMonth,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create billing slip');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-invoice-title"
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div>
            <h2 id="new-invoice-title" className="text-base font-semibold text-slate-900">
              Generate Metered Billing Slip
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Computes utility deltas automatically using unit ledger rates.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-md">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-1">
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit / Account</label>
              <select
                value={unitCode}
                onChange={(e) => setUnitCode(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/20 focus:border-[#8B1E1E]"
              >
                {units.map((u) => (
                  <option key={u.unitCode} value={u.unitCode}>
                    {u.unitCode} — {u.tenantName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Billing Month</label>
              <select
                value={billingMonth}
                onChange={(e) => setBillingMonth(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/20 focus:border-[#8B1E1E]"
              >
                {MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Year</label>
              <input
                type="number"
                value={billingYear}
                onChange={(e) => setBillingYear(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/20 focus:border-[#8B1E1E]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">House Rental (₱)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={houseRental}
                onChange={(e) => setHouseRental(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/20 focus:border-[#8B1E1E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Parking Fee (₱)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={parkingFee}
                onChange={(e) => setParkingFee(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#8B1E1E]/20 focus:border-[#8B1E1E]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Electric Prev</label>
              <input
                type="number"
                min={0}
                value={electricPrev}
                onChange={(e) => setElectricPrev(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Electric Current</label>
              <input
                type="number"
                min={0}
                value={electricCurr}
                onChange={(e) => setElectricCurr(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Rate/kWh (Subtotal: {formatPeso(electricAmount)})
              </label>
              <input
                type="number"
                min={0}
                value={electricRate}
                onChange={(e) => setElectricRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Water Prev</label>
              <input
                type="number"
                min={0}
                value={waterPrev}
                onChange={(e) => setWaterPrev(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Water Current</label>
              <input
                type="number"
                min={0}
                value={waterCurr}
                onChange={(e) => setWaterCurr(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Rate/m³ (Subtotal: {formatPeso(waterAmount)})
              </label>
              <input
                type="number"
                min={0}
                value={waterRate}
                onChange={(e) => setWaterRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Previous Balance Carryover (₱)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={previousBalance}
                onChange={(e) => setPreviousBalance(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Previous Balance Month Label</label>
              <input
                type="text"
                placeholder="e.g. October"
                value={previousBalanceMonth}
                onChange={(e) => setPreviousBalanceMonth(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <div>
              <div className="text-xs text-slate-500">Computed Grand Total</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#8B1E1E]">
                {formatPeso(grandTotal)}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-xs font-medium text-white bg-[#8B1E1E] rounded-md hover:bg-[#731717] disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {submitting ? 'Generating...' : 'Create Billing Slip'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
