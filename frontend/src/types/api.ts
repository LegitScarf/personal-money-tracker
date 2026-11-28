export type PoolType = 'food_travel' | 'general';
export type ThemeType = 'dusk' | 'almanac';
export type CycleStatus = 'active' | 'closed';
export type DayStatus = 'past' | 'today' | 'future';
export type AppTab = 'overview' | 'ledger' | 'history' | 'settings';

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
  daily_cap_paise: number | null;
  default_theme: ThemeType;
  quick_presets: QuickPreset[];
  food_travel_categories: string[];
  general_categories: string[];
}

export interface SettingsUpdate {
  net_pool_paise?: number;
  food_travel_budget_paise?: number;
  use_fixed_30_days?: boolean;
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

export interface DailyPoint {
  day_index: number;
  date: string;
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
  status: CycleStatus;
  is_sample: boolean;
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
}

export interface TodayPulse {
  reference_date: string;
  day_index: number;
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
  available_cycles: CycleSummary[];
}

export interface HistoryResponse {
  cycles: CycleSummary[];
  all_time_net_pool_paise: number;
  all_time_spent_paise: number;
  all_time_saved_paise: number;
  all_time_food_travel_saved_paise: number;
  average_monthly_saved_paise: number;
  has_sample_data: boolean;
}
