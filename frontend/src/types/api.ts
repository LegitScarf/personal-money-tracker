export type PoolType = 'food_travel' | 'general';
export type ThemeType = 'dusk' | 'almanac';
export type CycleStatus = 'active' | 'closed';
export type DayStatus = 'past' | 'today' | 'future';
export type LoanStatus = 'open' | 'settled';
export type BudgetMode = 'monthly_rolling' | 'weekly_carry_forward';
export type AppTab = 'overview' | 'ledger' | 'lending' | 'history' | 'settings';

export interface AuthStatusResponse {
  lock_enabled: boolean;
  authenticated: boolean;
}

export interface QuickPreset {
  label: string;
  amount_paise: number;
  category: string;
  pool: PoolType;
}

export interface SettingsRead {
  net_pool_paise: number;
  food_travel_budget_paise: number;
  general_budget_paise: number;
  use_fixed_30_days: boolean;
  budget_mode: BudgetMode;
  daily_cap_paise: number | null;
  default_theme: ThemeType;
  quick_presets: QuickPreset[];
  food_travel_categories: string[];
  general_categories: string[];
  income_sources: string[];
}

export interface SettingsUpdate {
  net_pool_paise?: number;
  food_travel_budget_paise?: number;
  use_fixed_30_days?: boolean;
  budget_mode?: BudgetMode;
  daily_cap_paise?: number;
  clear_daily_cap?: boolean;
  default_theme?: ThemeType;
  quick_presets?: QuickPreset[];
  apply_to_active_cycle?: boolean;
}

export interface TransactionCreate {
  pool: PoolType;
  category: string;
  amount_paise: number;
  spent_date?: string;
  note?: string;
  cycle_id?: number;
  assign_to_next_cycle?: boolean;
}

export interface TransactionUpdate {
  pool?: PoolType;
  category?: string;
  amount_paise?: number;
  spent_date?: string;
  note?: string;
  cycle_id?: number;
}

export interface TransactionRead {
  id: number;
  cycle_id: number;
  month_key: string;
  pool: PoolType;
  category: string;
  amount_paise: number;
  spent_date: string;
  note: string;
  is_sample: boolean;
  created_at: string;
}

export interface AdditionalIncomeCreate {
  pool: PoolType;
  source: string;
  amount_paise: number;
  received_date?: string;
  note?: string;
  cycle_id?: number;
  assign_to_next_cycle?: boolean;
}

export interface AdditionalIncomeUpdate {
  pool?: PoolType;
  source?: string;
  amount_paise?: number;
  received_date?: string;
  note?: string;
  cycle_id?: number;
}

export interface AdditionalIncomeRead {
  id: number;
  cycle_id: number;
  month_key: string;
  pool: PoolType;
  source: string;
  amount_paise: number;
  received_date: string;
  note: string;
  created_at: string;
}

export interface LoanCreate {
  person_name: string;
  principal_paise: number;
  lent_date?: string;
  note?: string;
}

export interface LoanUpdate {
  person_name?: string;
  principal_paise?: number;
  repaid_paise?: number;
  lent_date?: string;
  note?: string;
  status?: LoanStatus;
}

export interface LoanRepayRequest {
  amount_paise?: number;
  settle_in_full?: boolean;
  settled_date?: string;
}

export interface LoanRead {
  id: number;
  person_name: string;
  person_key: string;
  principal_paise: number;
  repaid_paise: number;
  outstanding_paise: number;
  status: LoanStatus;
  lent_date: string;
  settled_date: string | null;
  note: string;
  created_at: string;
}

export interface PersonDebtSummary {
  person_key: string;
  person_name: string;
  open_count: number;
  total_principal_paise: number;
  total_repaid_paise: number;
  outstanding_paise: number;
  last_lent_date: string;
  items: LoanRead[];
}

export interface LendingOverviewResponse {
  total_outstanding_paise: number;
  open_people_count: number;
  open_loans_count: number;
  total_collected_paise: number;
  total_principal_lent_paise: number;
  people: PersonDebtSummary[];
  settled_loans: LoanRead[];
  known_people: string[];
}

export interface DailyPoint {
  day_index: number;
  date: string;
  week_index: number | null;
  week_day_index: number | null;
  week_total_days: number | null;
  base_daily_paise: number;
  carry_in_paise: number;
  carry_out_paise: number;
  raw_allowance_paise: number;
  effective_allowance_paise: number;
  spent_paise: number;
  remaining_today_paise: number;
  cumulative_spent_paise: number;
  remaining_days: number;
  status: DayStatus;
  is_over_allowance: boolean;
}

export interface CategoryBreakdownItem {
  category: string;
  pool: PoolType;
  amount_paise: number;
  count: number;
  share_bps: number;
}

export interface CycleSummary {
  id: number;
  month_key: string;
  label: string;
  start_date: string;
  end_date: string;
  calendar_days: number;
  nominal_days: number;
  budget_mode: BudgetMode;
  weekly_food_travel_budget_paise: number;
  status: CycleStatus;
  is_sample: boolean;
  base_net_pool_paise: number;
  base_food_travel_budget_paise: number;
  base_general_budget_paise: number;
  food_travel_income_paise: number;
  general_income_paise: number;
  total_additional_income_paise: number;
  net_pool_paise: number;
  food_travel_budget_paise: number;
  general_budget_paise: number;
  daily_cap_paise: number | null;
  base_daily_allowance_paise: number;
  food_travel_spent_paise: number;
  food_travel_remaining_paise: number;
  food_travel_overrun_paise: number;
  food_travel_saved_paise: number;
  general_spent_paise: number;
  general_remaining_paise: number;
  general_effective_remaining_paise: number;
  total_spent_paise: number;
  net_saved_paise: number;
  savings_rate_bps: number;
  transaction_count: number;
  income_count: number;
}

export interface TodayPulse {
  reference_date: string;
  day_index: number;
  week_index: number | null;
  week_day_index: number | null;
  week_total_days: number | null;
  week_budget_paise: number | null;
  week_spent_paise: number | null;
  week_remaining_paise: number | null;
  base_daily_paise: number;
  carry_in_paise: number;
  next_day_base_paise: number;
  remaining_days_including_today: number;
  days_after_today: number;
  is_near_cycle_end: boolean;
  next_month_key: string;
  raw_allowance_paise: number;
  effective_allowance_paise: number;
  locked_surplus_daily_paise: number;
  spent_today_paise: number;
  general_spent_today_paise: number;
  remaining_today_paise: number;
  tomorrow_allowance_paise: number;
  tomorrow_delta_paise: number;
  is_over_today_allowance: boolean;
  is_pool_exhausted: boolean;
}

export interface DashboardResponse {
  today_ist: string;
  cycle: CycleSummary;
  today: TodayPulse;
  daily_strip: DailyPoint[];
  category_breakdown: CategoryBreakdownItem[];
  recent_transactions: TransactionRead[];
  recent_incomes: AdditionalIncomeRead[];
  open_loans_paise: number;
  open_loans_people_count: number;
  available_cycles: CycleSummary[];
}

export interface HistoryResponse {
  cycles: CycleSummary[];
  all_time_net_pool_paise: number;
  all_time_additional_income_paise: number;
  all_time_spent_paise: number;
  all_time_saved_paise: number;
  all_time_food_travel_saved_paise: number;
  average_monthly_saved_paise: number;
  has_sample_data: boolean;
}
