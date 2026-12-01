import type {
  EquipmentItem,
  PlateItem,
  Session,
  SessionSet,
  StatsOverview,
  UserProfile,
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
  register: (body: { email: string; username: string; password: string; weekly_goal?: number }) =>
    request<{ user: UserProfile }>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) =>
    request<{ user: UserProfile }>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  updateProfile: (body: Partial<Pick<UserProfile, 'username' | 'email' | 'weekly_goal' | 'body_weight' | 'experience_level' | 'avatar_color'>>) =>
    request<{ user: UserProfile }>('/api/profile', { method: 'PUT', body: JSON.stringify(body) }),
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

  exportBackup: () => request<unknown>('/api/backup/export'),
  importBackup: (payload: unknown) =>
    request<{ ok: boolean }>('/api/backup/import', { method: 'POST', body: JSON.stringify(payload) }),
  resetBackup: () => request<{ ok: boolean }>('/api/backup/reset', { method: 'POST' }),
};
