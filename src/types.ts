export type DepartmentCode = 'B' | 'G' | '2F' | '3F' | '4F';

export interface Department {
  code: string;
  name: string;
  floorLabel: string;
  stripeAccountId: string;
  payoutSchedule: 'instant' | 'daily' | 'weekly' | 'manual';
  autoPayoutEnabled: boolean;
  targetBankLast4: string;
}

export interface AccountUnit {
  id: string;
  unitCode: string;
  unitNumber: number;
  departmentCode: string;
  tenantName: string;
  baseRental: number;
  electricRate: number;
  waterRate: number;
  parkingFee: number;
  lastElectricReading: number;
  lastWaterReading: number;
  autoBillEnabled: boolean;
  stripeCustomerId: string;
}

export interface BillingInvoice {
  id: string;
  unitCode: string;
  departmentCode: string;
  recipientName: string;
  billingDate: string; // MM-DD-YYYY e.g. 12-01-2026
  billingMonth: string; // e.g. November
  billingYear: number;
  houseRental: number;
  electricPrev: number;
  electricCurr: number;
  electricRate: number;
  electricAmount: number;
  waterPrev: number;
  waterCurr: number;
  waterRate: number;
  waterAmount: number;
  parkingFee: number;
  currentTotal: number;
  previousBalance: number;
  previousBalanceMonth: string;
  grandTotal: number;
  amountPaid: number;
  remainingBalance: number;
  status: 'unpaid' | 'partial' | 'paid';
  receivedBy: string;
  datePaid: string;
  stripePaymentIntentId?: string;
  stripeCheckoutSessionId?: string;
  createdAt: string;
}

export interface TransactionRecord {
  id: string;
  type: 'billing_payment' | 'department_payout' | 'partial_payment';
  departmentCode: string;
  departmentName: string;
  unitCode?: string;
  invoiceId?: string;
  counterparty: string;
  amount: number;
  currency: 'PHP';
  status: 'succeeded' | 'pending' | 'failed';
  stripeId: string;
  stripeMode: 'live' | 'test_key' | 'sandbox';
  paymentMethod: string;
  timestamp: string;
  notes?: string;
}

export interface DepartmentSummary {
  departmentCode: string;
  departmentName: string;
  floorLabel: string;
  unitCount: number;
  totalBilled: number;
  totalCollected: number;
  pendingReceivables: number;
  totalPaidOut: number;
  availableForPayout: number;
  autoPayoutEnabled: boolean;
  payoutSchedule: 'instant' | 'daily' | 'weekly' | 'manual';
  targetBankLast4: string;
  lastTransactionAt: string | null;
}

export interface StripeConfigStatus {
  configured: boolean;
  mode: 'live' | 'test_key' | 'sandbox';
  webhookConfigured: boolean;
}

export interface LedgerSnapshot {
  departments: Department[];
  units: AccountUnit[];
  invoices: BillingInvoice[];
  transactions: TransactionRecord[];
  summaries: DepartmentSummary[];
  stripeStatus: StripeConfigStatus;
}

export type RealtimeEvent =
  | { type: 'init'; payload: LedgerSnapshot }
  | { type: 'transaction:created'; payload: { transaction: TransactionRecord; snapshot: LedgerSnapshot } }
  | { type: 'invoice:updated'; payload: { invoice: BillingInvoice; snapshot: LedgerSnapshot } }
  | { type: 'billing:automated'; payload: { createdCount: number; snapshot: LedgerSnapshot } }
  | { type: 'payout:processed'; payload: { transaction: TransactionRecord; snapshot: LedgerSnapshot } }
  | { type: 'department:updated'; payload: { department: Department; snapshot: LedgerSnapshot } };
