import type {
  AdminBillingMetrics,
  AdminOverview,
  AdminUserDetail,
  AuditLogEntry,
  BillingStatus,
  CoachAthleteDetail,
  CoachChatMessage,
  CoachInsightsResponse,
  CoachSpaceOverview,
  CoachTemplate,
  CoachTemplateExercise,
  EquipmentItem,
  GlobalAnnouncement,
  LeaderboardEntry,
  MyCoachInfo,
  PlateItem,
  RankSummary,
  Session,
  SessionSet,
  StatsOverview,
  UserPlan,
  UserProfile,
  UserRole,
  Workout,
  WorkoutExercise,
} from '../types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `Erreur HTTP ${res.status}` }));
    throw new Error(err.error || `Erreur HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  // Auth & Profile
  getMe: () => request<{ user: UserProfile }>('/api/auth/me'),
  register: (body: {
    email: string;
    username: string;
    password: string;
    weekly_goal?: number;
    body_weight?: number | null;
    experience_level?: string;
    main_goal?: string;
    avatar_color?: string;
    terms_accepted: boolean;
    email_notifications?: boolean;
    marketing_opt_in?: boolean;
    leaderboard_opt_in?: boolean;
  }) => request<{ user: UserProfile }>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string; remember_me?: boolean }) =>
    request<{ user: UserProfile }>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  logoutAll: () => request<{ ok: boolean }>('/api/auth/logout-all', { method: 'POST' }),
  forgotPassword: (email: string) =>
    request<{ ok: boolean; message: string; dev_reset_token?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  resetPasswordWithToken: (token: string, new_password: string) =>
    request<{ ok: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, new_password }),
    }),
  updateProfile: (
    body: Partial<
      Pick<
        UserProfile,
        | 'username'
        | 'email'
        | 'weekly_goal'
        | 'body_weight'
        | 'experience_level'
        | 'main_goal'
        | 'avatar_color'
        | 'leaderboard_opt_in'
        | 'email_notifications'
        | 'marketing_opt_in'
      >
    >
  ) => request<{ user: UserProfile }>('/api/profile', { method: 'PUT', body: JSON.stringify(body) }),
  changePassword: (body: { current_password: string; new_password: string }) =>
    request<{ ok: boolean }>('/api/profile/password', { method: 'PUT', body: JSON.stringify(body) }),
  deleteAccount: () => request<{ ok: boolean }>('/api/profile', { method: 'DELETE' }),
  getEquipment: () => request<EquipmentItem[]>('/api/equipment'),
  createEquipment: (body: EquipmentItem) =>
    request<EquipmentItem>('/api/equipment', { method: 'POST', body: JSON.stringify(body) }),
  updateEquipment: (id: string, body: Partial<EquipmentItem>) =>
    request<EquipmentItem>(`/api/equipment/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteEquipment: (id: string) =>
    request<{ ok: boolean }>(`/api/equipment/${id}`, { method: 'DELETE' }),

  getPlates: () => request<PlateItem[]>('/api/plates'),
  createPlate: (body: { weight: number; quantity: number; color: string }) =>
    request<PlateItem>('/api/plates', { method: 'POST', body: JSON.stringify(body) }),
  updatePlate: (id: number, body: Partial<PlateItem>) =>
    request<PlateItem>(`/api/plates/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deletePlate: (id: number) => request<{ ok: boolean }>(`/api/plates/${id}`, { method: 'DELETE' }),

  getWorkouts: () => request<Workout[]>('/api/workouts'),
  loadTemplateWorkouts: () => request<{ ok: boolean }>('/api/workouts/load-templates', { method: 'POST' }),
  createWorkout: (body: { name: string; subtitle?: string }) =>
    request<Workout>('/api/workouts', { method: 'POST', body: JSON.stringify(body) }),
  updateWorkout: (id: number, body: { name?: string; subtitle?: string }) =>
    request<Workout>(`/api/workouts/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteWorkout: (id: number) => request<{ ok: boolean }>(`/api/workouts/${id}`, { method: 'DELETE' }),

  addExercise: (workoutId: number, body: Partial<WorkoutExercise>) =>
    request<WorkoutExercise>(`/api/workouts/${workoutId}/exercises`, { method: 'POST', body: JSON.stringify(body) }),
  updateExercise: (id: number, body: Partial<WorkoutExercise>) =>
    request<WorkoutExercise>(`/api/workout-exercises/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteExercise: (id: number) => request<{ ok: boolean }>(`/api/workout-exercises/${id}`, { method: 'DELETE' }),
  reorderExercises: (workoutId: number, exerciseIds: number[]) =>
    request<{ ok: boolean }>(`/api/workouts/${workoutId}/reorder`, {
      method: 'PUT',
      body: JSON.stringify({ exerciseIds }),
    }),

  getSessions: () => request<Session[]>('/api/sessions'),
  getActiveSession: () => request<Session | null>('/api/sessions/active'),
  startSession: (body: { workout_id: number | null; workout_name: string }) =>
    request<Session>('/api/sessions', { method: 'POST', body: JSON.stringify(body) }),
  finishSession: (id: number, notes?: string) =>
    request<Session>(`/api/sessions/${id}`, { method: 'PUT', body: JSON.stringify({ finish: true, notes }) }),
  deleteSession: (id: number) => request<{ ok: boolean }>(`/api/sessions/${id}`, { method: 'DELETE' }),

  logSet: (sessionId: number, body: Omit<SessionSet, 'id' | 'session_id' | 'completed_at'>) =>
    request<{ set: SessionSet; session: Session }>(`/api/sessions/${sessionId}/sets`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteSet: (setId: number) => request<{ ok: boolean }>(`/api/session-sets/${setId}`, { method: 'DELETE' }),

  getStats: () => request<StatsOverview>('/api/stats/overview'),

  getMyRank: () => request<RankSummary>('/api/ranks/me'),
  getLeaderboard: () => request<LeaderboardEntry[]>('/api/ranks/leaderboard'),

  getCoachInsights: () => request<CoachInsightsResponse>('/api/coach/insights'),
  sendCoachMessage: (body: { message: string; history?: CoachChatMessage[] }) =>
    request<{ reply: string; mode: 'gemini' | 'local-engine'; suggestions?: string[] }>('/api/coach/chat', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // Athlete <-> Coach link
  getMyCoach: () => request<MyCoachInfo>('/api/profile/my-coach'),
  joinCoach: (coach_code: string) =>
    request<{ ok: boolean; coach_name: string }>('/api/profile/join-coach', {
      method: 'POST',
      body: JSON.stringify({ coach_code }),
    }),
  sendAthleteReply: (message: string) =>
    request<{ id: number; message: string; sender_role: 'athlete'; created_at: string }>('/api/profile/coach-reply', {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),

  // Coach Space
  getCoachSpaceOverview: () => request<CoachSpaceOverview>('/api/coach-space/overview'),
  getCoachAthleteDetail: (athleteId: number) =>
    request<CoachAthleteDetail>(`/api/coach-space/athletes/${athleteId}`),
  sendAthleteFeedback: (athleteId: number, message: string) =>
    request<{ id: number; message: string; sender_role: 'coach'; created_at: string }>(
      `/api/coach-space/athletes/${athleteId}/feedback`,
      {
        method: 'POST',
        body: JSON.stringify({ message }),
      }
    ),
  assignAthleteWorkout: (athleteId: number, body: { name: string; subtitle?: string }) =>
    request<Workout>(`/api/coach-space/athletes/${athleteId}/workouts`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  deleteAthleteWorkout: (athleteId: number, workoutId: number) =>
    request<{ ok: boolean }>(`/api/coach-space/athletes/${athleteId}/workouts/${workoutId}`, { method: 'DELETE' }),
  addAthleteExercise: (athleteId: number, workoutId: number, body: Partial<WorkoutExercise>) =>
    request<WorkoutExercise>(`/api/coach-space/athletes/${athleteId}/workouts/${workoutId}/exercises`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateAthleteExercise: (athleteId: number, exerciseId: number, body: Partial<WorkoutExercise>) =>
    request<WorkoutExercise>(`/api/coach-space/athletes/${athleteId}/exercises/${exerciseId}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  deleteAthleteExercise: (athleteId: number, exerciseId: number) =>
    request<{ ok: boolean }>(`/api/coach-space/athletes/${athleteId}/exercises/${exerciseId}`, { method: 'DELETE' }),
  unlinkAthlete: (athleteId: number) =>
    request<{ ok: boolean }>(`/api/coach-space/athletes/${athleteId}`, { method: 'DELETE' }),

  // Coach Templates
  getCoachTemplates: () => request<CoachTemplate[]>('/api/coach-space/templates'),
  createCoachTemplate: (body: { name: string; subtitle?: string; exercises: CoachTemplateExercise[] }) =>
    request<CoachTemplate>('/api/coach-space/templates', { method: 'POST', body: JSON.stringify(body) }),
  deleteCoachTemplate: (templateId: number) =>
    request<{ ok: boolean }>(`/api/coach-space/templates/${templateId}`, { method: 'DELETE' }),
  assignCoachTemplate: (athleteId: number, templateId: number) =>
    request<Workout>(`/api/coach-space/athletes/${athleteId}/assign-template/${templateId}`, { method: 'POST' }),

  // Billing & Quotas
  getBillingStatus: () => request<BillingStatus>('/api/billing/status'),
  validatePromoCode: (body: { code: string; plan: 'pro' | 'coach_pro'; interval?: 'monthly' | 'annual' }) =>
    request<{
      valid: boolean;
      code: string;
      discount_pct: number;
      label: string;
      original_price: number;
      discount_amount: number;
      final_price: number;
    }>('/api/billing/validate-promo', { method: 'POST', body: JSON.stringify(body) }),
  startCheckout: (
    plan: 'pro' | 'coach_pro',
    options?: { interval?: 'monthly' | 'annual'; provider?: 'stripe' | 'paypal' | 'promo_free'; promo_code?: string }
  ) =>
    request<{ mode: 'stripe' | 'demo' | 'promo_free'; activated?: boolean; checkout_url?: string; user?: UserProfile; message?: string }>(
      '/api/billing/checkout',
      { method: 'POST', body: JSON.stringify({ plan, ...(options || {}) }) }
    ),
  getAdminBillingMetrics: () => request<AdminBillingMetrics>('/api/billing/admin-metrics'),

  // Global Announcement
  getAnnouncement: () => request<GlobalAnnouncement>('/api/announcement'),

  // Admin Panel
  getAdminOverview: () => request<AdminOverview>('/api/admin/overview'),
  getAdminUserDetail: (userId: number) => request<AdminUserDetail>(`/api/admin/users/${userId}/detail`),
  updateUserRole: (userId: number, role: UserRole) =>
    request<{ user: UserProfile }>(`/api/admin/users/${userId}/role`, {
      method: 'PUT',
      body: JSON.stringify({ role }),
    }),
  updateUserPlan: (userId: number, plan: UserPlan) =>
    request<{ user: UserProfile }>(`/api/admin/users/${userId}/plan`, {
      method: 'PUT',
      body: JSON.stringify({ plan }),
    }),
  updateUserStatus: (userId: number, body: { is_suspended?: boolean; leaderboard_banned?: boolean }) =>
    request<{ user: UserProfile }>(`/api/admin/users/${userId}/status`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  resetUserPassword: (userId: number) =>
    request<{ temp_password: string }>(`/api/admin/users/${userId}/reset-password`, { method: 'POST' }),
  adminDeleteUser: (userId: number) =>
    request<{ ok: boolean }>(`/api/admin/users/${userId}`, { method: 'DELETE' }),
  updateAnnouncement: (body: {
    enabled: boolean;
    message: string;
    level: 'info' | 'success' | 'warning';
    duration_hours?: number | null;
  }) =>
    request<GlobalAnnouncement>('/api/admin/announcement', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  getAuditLogs: () => request<AuditLogEntry[]>('/api/admin/audit-logs'),

  exportBackup: () => request<unknown>('/api/backup/export'),
  importBackup: (payload: unknown) =>
    request<{ ok: boolean }>('/api/backup/import', { method: 'POST', body: JSON.stringify(payload) }),
  resetBackup: () => request<{ ok: boolean }>('/api/backup/reset', { method: 'POST' }),
};
