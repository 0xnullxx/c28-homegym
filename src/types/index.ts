export type CalculatorMode = 'barbell' | 'dumbbell_1' | 'dumbbell_2' | 'kettlebell';
export type EquipmentType = CalculatorMode | 'plate';

export interface UserProfile {
  id: number;
  email: string;
  username: string;
  weekly_goal: number;
  body_weight: number | null;
  experience_level: string;
  avatar_color: string;
  created_at: string;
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
  last_weight?: number | null;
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
