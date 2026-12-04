export type CalculatorMode = 'barbell' | 'dumbbell_1' | 'dumbbell_2' | 'kettlebell';
export type EquipmentType = CalculatorMode | 'plate';

export type UserRole = 'user' | 'coach' | 'admin';
export type UserPlan = 'free' | 'pro' | 'coach_pro' | 'vip';

export interface UserProfile {
  id: number;
  email: string;
  username: string;
  role: UserRole;
  plan?: UserPlan;
  is_suspended?: number;
  leaderboard_banned?: number;
  coach_code: string | null;
  weekly_goal: number;
  body_weight: number | null;
  experience_level: string;
  main_goal?: string;
  avatar_color: string;
  leaderboard_opt_in?: number;
  email_notifications?: number;
  marketing_opt_in?: number;
  terms_accepted_at?: string | null;
  created_at: string;
}

export interface GlobalAnnouncement {
  enabled: boolean;
  message: string;
  level: 'info' | 'success' | 'warning';
  expires_at: string | null;
  updated_at: string | null;
}

export interface AuditLogEntry {
  id: number;
  admin_id: number | null;
  admin_name: string;
  action: string;
  target_info: string;
  created_at: string;
}

export interface AdminUserRow extends UserProfile {
  plan: UserPlan;
  is_suspended: number;
  leaderboard_banned: number;
  tier_label: string;
  tier_color: string;
  total_score: number;
  sessions_count: number;
  last_session_at: string | null;
  workouts_count: number;
}

export interface AdminUserDetail {
  user: UserProfile;
  rank: RankSummary;
  equipment: Array<{ id: string; name: string; type: string; empty_weight: number }>;
  plates_count: number;
  workouts: Array<{ id: number; name: string; subtitle: string }>;
  recent_sessions: Array<{
    id: number;
    workout_name: string;
    started_at: string;
    finished_at: string;
    duration_seconds: number;
    avg_rest_seconds: number;
    total_tonnage: number;
  }>;
  coach: { id: number; username: string; coach_code: string } | null;
}

export interface AdminOverview {
  summary: {
    total_users: number;
    admins_count: number;
    coaches_count: number;
    athletes_count: number;
    active_7d: number;
    active_30d: number;
    pro_users: number;
    suspended_users: number;
    total_sessions: number;
    total_tonnage: number;
    coach_links: number;
  };
  charts: {
    activity_30d: Array<{ label: string; sessions: number; signups: number }>;
    rank_distribution: Array<{ tier_id: string; label: string; color: string; count: number }>;
    plan_distribution: Array<{ plan: string; label: string; count: number }>;
  };
  system: {
    db_size_bytes: number;
    active_auth_sessions: number;
    coach_ai_mode: 'gemini' | 'local-engine';
    uptime_seconds: number;
    node_version: string;
  };
  announcement: GlobalAnnouncement;
  users: AdminUserRow[];
}

export interface CoachAthleteSummary {
  id: number;
  username: string;
  email: string;
  avatar_color: string;
  experience_level: string;
  weekly_goal: number;
  body_weight: number | null;
  linked_at: string;
  tier_label: string;
  tier_color: string;
  total_score: number;
  weekly_sessions: number;
  total_sessions: number;
  total_tonnage: number;
  last_session_at: string | null;
  days_since_last_session?: number | null;
  is_inactive_7d?: boolean;
  ready_progressions_count?: number;
  workouts_count: number;
}

export interface CoachTemplateExercise {
  name: string;
  equipment_type: EquipmentType;
  sets_count: number;
  rep_min: number;
  rep_max: number;
  rep_unit: string;
  target_rest_seconds: number;
  default_weight: number;
  coach_note?: string;
  muscle_group?: string;
}

export interface CoachTemplate {
  id: number;
  name: string;
  subtitle: string;
  exercises: CoachTemplateExercise[];
  created_at: string;
}

export interface BillingStatus {
  plan: UserPlan;
  plan_label: string;
  ai_quota: {
    used: number;
    limit: number | null; // null = unlimited
    remaining: number | null;
  };
  limits?: {
    max_workouts: number | null;
    ai_messages_per_month: number | null;
    can_export_json: boolean;
    has_coach_space: boolean;
  };
  usage?: {
    workouts_count: number;
  };
  stripe_configured: boolean;
}

export interface AdminBillingMetrics {
  mrr_eur: number;
  arr_eur: number;
  paid_users: number;
  conversion_rate_pct: number;
  ai_messages_this_month: number;
  stripe_configured: boolean;
}

export interface CoachSpaceOverview {
  coach_code: string;
  athletes_count: number;
  athletes: CoachAthleteSummary[];
}

export interface CoachAthleteDetail {
  athlete: UserProfile;
  rank: RankSummary;
  equipment: EquipmentItem[];
  plates: PlateItem[];
  recent_sessions: Array<{
    id: number;
    workout_name: string;
    started_at: string;
    finished_at: string;
    duration_seconds: number;
    avg_rest_seconds: number;
    total_tonnage: number;
  }>;
  workouts: Workout[];
  feedback: Array<{ id: number; message: string; sender_role?: 'coach' | 'athlete'; created_at: string }>;
}

export interface MyCoachInfo {
  coach: {
    id: number;
    username: string;
    email: string;
    avatar_color: string;
    coach_code: string;
    linked_at: string;
  } | null;
  feedback: Array<{
    id: number;
    message: string;
    sender_role?: 'coach' | 'athlete';
    created_at: string;
    coach_name: string;
  }>;
}

export type RankTierId = 'bronze' | 'argent' | 'or' | 'platine' | 'diamant' | 'maitre';

export interface RankSummary {
  tier_id: RankTierId;
  tier_label: string;
  tier_color: string;
  total_score: number;
  next_tier_label: string | null;
  next_tier_min_score: number | null;
  progress_pct: number;
  pillars: {
    force: number;
    consistency: number;
    progression: number;
  };
  metrics: {
    best_relative_1rm: number;
    weekly_streak: number;
    completed_sessions: number;
    ready_progressions: number;
  };
}

export interface LeaderboardEntry {
  rank: number;
  user_id: number;
  username: string;
  avatar_color: string;
  experience_level: string;
  tier_id: RankTierId;
  tier_label: string;
  tier_color: string;
  total_score: number;
  weekly_sessions: number;
  total_sessions: number;
  is_me: boolean;
}

export interface CoachInsight {
  id: string;
  category: 'progression' | 'fatigue' | 'balance' | 'consistency' | 'tip';
  severity: 'success' | 'info' | 'warning';
  title: string;
  description: string;
  action_label?: string;
}

export interface CoachInsightsResponse {
  summary: string;
  readiness_score: number;
  insights: CoachInsight[];
  quick_prompts: string[];
}

export interface CoachChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface EquipmentItem {
  id: string;
  name: string;
  type: 'barbell' | 'dumbbell' | 'kettlebell';
  empty_weight: number;
  max_weight_warning: number | null;
  max_weight_danger: number | null;
  max_weight_per_side: number | null;
  allowed_plates: number[] | null;
  notes: string;
}

export interface PlateItem {
  id: number;
  weight: number;
  quantity: number;
  color: string;
}

export interface WorkoutExercise {
  id: number;
  workout_id: number;
  name: string;
  equipment_type: EquipmentType;
  sets_count: number;
  rep_min: number;
  rep_max: number;
  rep_unit: string;
  target_rest_seconds: number;
  default_weight: number;
  sort_order: number;
  coach_note?: string;
  muscle_group?: string;
  last_weight?: number | null;
  last_sets?: Array<{ weight: number; reps: number }>;
  ready_to_progress?: boolean;
}

export interface Workout {
  id: number;
  name: string;
  subtitle: string;
  sort_order: number;
  exercises: WorkoutExercise[];
}

export interface SessionSet {
  id: number;
  session_id: number;
  workout_exercise_id: number | null;
  exercise_name: string;
  equipment_type: EquipmentType;
  set_number: number;
  weight: number;
  reps: number;
  target_rest_seconds: number;
  actual_rest_seconds: number | null;
  completed_at: string;
}

export interface Session {
  id: number;
  workout_id: number | null;
  workout_name: string;
  started_at: string;
  finished_at: string | null;
  duration_seconds: number;
  avg_rest_seconds: number;
  total_tonnage: number;
  notes: string;
  sets: SessionSet[];
}

export interface ExerciseStatPoint {
  session_id: number;
  date: string;
  max_weight: number;
  tonnage: number;
  est_1rm: number;
  sets_count: number;
  min_reps: number;
  avg_rest: number | null;
}

export interface ExerciseStat {
  name: string;
  workout_name: string;
  sets_count: number;
  rep_min: number;
  rep_max: number;
  ready_to_progress: boolean;
  latest_max_weight: number;
  latest_1rm: number;
  points: ExerciseStatPoint[];
}

export interface StatsOverview {
  summary: {
    total_sessions: number;
    total_tonnage: number;
    global_avg_rest: number;
    ready_count: number;
  };
  exercises: ExerciseStat[];
}
