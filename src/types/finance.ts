export type TransactionType = 'EXPENSE' | 'INCOME';

export type AccountType = 'CHECKING' | 'CREDIT_CARD' | 'INVESTMENT' | 'CASH';

export interface Account {
  id: string;
  userId?: string;
  user_id?: string;
  name: string;
  type: AccountType;
  color?: string;
  icon?: string;
  bank?: string;
  initialBalance?: number;
  initial_balance?: number;
  isActive?: boolean;
  is_active?: boolean;
}

export type CategoryId =
  | 'food'
  | 'transport'
  | 'entertainment'
  | 'bills'
  | 'shopping'
  | 'salary'
  | 'others';

export interface CategoryData {
  id: CategoryId;
  name: string;
  color: string;
  budgetLimit: number;
  spent: number;
}

export interface Budget {
  id?: string;
  userId?: string;
  user_id?: string;
  categoryId: CategoryId;
  category_id?: string;
  limitAmount: number;
  limit_amount?: number;
  updatedAt?: string;
  updated_at?: string;
}

export type MonthlyCategoryExpenses = Record<CategoryId, number>;

export interface Transaction {
  id: string;
  userId?: string;
  accountId?: string;
  account_id?: string;
  title: string;
  amount: number;
  type: TransactionType;
  paymentMethod?: 'PIX' | 'DEBIT' | 'CREDIT' | 'TRANSFER' | 'CASH';
  category: CategoryId;
  bankName: string;
  note?: string;
  isBusiness?: boolean;
  installmentGroupId?: string;
  installmentNumber?: number;
  installmentTotal?: number;
  installmentTotalAmount?: number;
  timestamp: number;
  timeFormatted: string;
  dateFormatted: string;
  dateGroup: 'TODAY' | 'YESTERDAY' | 'PAST';
}

export interface NotificationPreferences {
  alert_installments_enabled: boolean;
  alert_limit_enabled: boolean;
  limit_alert_threshold: number;
  local_push_enabled: boolean;
  updated_at?: string;
}

export type AppAlertKind =
  | 'INSTALLMENT_PROGRESS'
  | 'BUDGET_LIMIT_WARNING'
  | 'BUDGET_LIMIT_EXCEEDED';

export type AppAlertSeverity = 'info' | 'warning' | 'danger';

export interface AppAlert {
  id: string;
  kind: AppAlertKind;
  severity: AppAlertSeverity;
  title: string;
  message: string;
  targetScreen?: 'Extrato' | 'Limites';
  targetTabWeb?: 'transactions' | 'budgets';
  relatedId?: string;
  createdAt: number;
}

export interface InstallmentPlanSummary {
  groupId: string;
  title: string;
  bankName: string;
  category: CategoryId;
  totalAmount: number;
  totalInstallments: number;
  paidOrCurrentCount: number;
  remainingCount: number;
  remainingAmount: number;
  currentInstallment: number;
  currentAmount: number;
  nextDueDate: number | null;
}

export interface BankCategoryExpense {
  categoryId: CategoryId;
  categoryName: string;
  color: string;
  amount: number;
  percentage: number;
}

export interface BankSpendingSummary {
  bankName: string;
  totalSpent: number;
  totalReceived: number;
  transactionCount: number;
  topCategoryName: string;
  categoryBreakdown: BankCategoryExpense[];
}

export interface DaySpending {
  dayName: string;
  short: string;
  amount: number;
  isPeak: boolean;
  isToday: boolean;
  height: number;
  percentage: number;
}

export interface MonthSpending {
  monthKey: string;
  monthName: string;
  short: string;
  income: number;
  expense: number;
  balance: number;
}

export interface MonitoredBank {
  id: string;
  name: string;
  packageName: string;
  aliasPackages?: string[];
  isEnabled: boolean;
  color: string;
}
