import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  Clock,
  Dumbbell,
  Loader2,
  MessageSquarePlus,
  Plus,
  RefreshCw,
  Send,
  Timer,
  Trash2,
  TrendingUp,
  UserMinus,
  Users,
  Wrench,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  equipmentLabel,
  formatDateFr,
  formatDuration,
  formatKg,
  formatNumberFr,
  formatRestShort,
  formatShortDate,
} from '../lib/format';
import type {
  CoachAthleteDetail,
  CoachAthleteSummary,
  CoachSpaceOverview,
  EquipmentType,
  UserProfile,
} from '../types';

interface CoachSpaceDashboardProps {
  currentUser: UserProfile;
}

interface NewExerciseDraft {
  name: string;
  equipment_type: EquipmentType;
  sets_count: string;
  rep_min: string;
  rep_max: string;
  target_rest_seconds: string;
  default_weight: string;
}

const DEFAULT_EXERCISE_DRAFT: NewExerciseDraft = {
  name: '',
  equipment_type: 'barbell',
  sets_count: '4',
  rep_min: '8',
  rep_max: '12',
  target_rest_seconds: '120',
  default_weight: '20',
};

const EQUIPMENT_TYPE_OPTIONS: EquipmentType[] = [
  'barbell',
  'dumbbell_1',
  'dumbbell_2',
  'kettlebell',
  'plate',
];

function formatEquipmentCategory(type: 'barbell' | 'dumbbell' | 'kettlebell'): string {
  switch (type) {
    case 'barbell':
      return 'Barre';
    case 'dumbbell':
      return 'Haltère';
    case 'kettlebell':
      return 'Kettlebell';
    default:
      return type;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatExperienceLevel(level: string): string {
  const normalized = level.trim().toLowerCase();
  switch (normalized) {
    case 'debutant':
    case 'débutant':
    case 'beginner':
      return 'Débutant';
    case 'intermediaire':
    case 'intermédiaire':
    case 'intermediate':
      return 'Intermédiaire';
    case 'avance':
    case 'avancé':
    case 'advanced':
      return 'Avancé';
    case 'expert':
      return 'Expert';
    default:
      return level ? level.charAt(0).toUpperCase() + level.slice(1) : '—';
  }
}

export function CoachSpaceDashboard({ currentUser }: CoachSpaceDashboardProps) {
  const [overview, setOverview] = useState<CoachSpaceOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [copiedCode, setCopiedCode] = useState(false);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CoachAthleteDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Unlink confirmation
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);

  // Feedback form
  const [feedbackText, setFeedbackText] = useState('');
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const [feedbackStatus, setFeedbackStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Assign workout form
  const [workoutName, setWorkoutName] = useState('');
  const [workoutSubtitle, setWorkoutSubtitle] = useState('');
  const [assigningWorkout, setAssigningWorkout] = useState(false);
  const [workoutStatus, setWorkoutStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Expanded workouts & inline exercise management
  const [expandedWorkouts, setExpandedWorkouts] = useState<Record<number, boolean>>({});
  const [deletingWorkoutId, setDeletingWorkoutId] = useState<number | null>(null);
  const [deletingExerciseId, setDeletingExerciseId] = useState<number | null>(null);
  const [exerciseDrafts, setExerciseDrafts] = useState<Record<number, NewExerciseDraft>>({});
  const [addingExerciseWorkoutId, setAddingExerciseWorkoutId] = useState<number | null>(null);
  const [exerciseStatusByWorkout, setExerciseStatusByWorkout] = useState<
    Record<number, { type: 'ok' | 'err'; text: string } | null>
  >({});

  const loadOverview = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoadingOverview(true);
    }
    setOverviewError(null);
    try {
      const data = await api.getCoachSpaceOverview();
      setOverview(data);
      setSelectedId((prev) => {
        if (data.athletes.length === 0) return null;
        if (prev !== null && data.athletes.some((a) => a.id === prev)) return prev;
        return data.athletes[0].id;
      });
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Impossible de charger votre espace coach.');
    } finally {
      setLoadingOverview(false);
      setRefreshing(false);
    }
  }, []);

  const loadAthleteDetail = useCallback(async (athleteId: number) => {
    setLoadingDetail(true);
    setDetailError(null);
    setConfirmUnlink(false);
    setFeedbackStatus(null);
    setWorkoutStatus(null);
    setExpandedWorkouts({});
    setExerciseDrafts({});
    setExerciseStatusByWorkout({});
    try {
      const data = await api.getCoachAthleteDetail(athleteId);
      setDetail(data);
    } catch (err) {
      setDetail(null);
      setDetailError(err instanceof Error ? err.message : "Impossible de charger le suivi de l'élève.");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const refreshAthleteDetailSilently = useCallback(async (athleteId: number) => {
    const data = await api.getCoachAthleteDetail(athleteId);
    setDetail(data);
  }, []);

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  useEffect(() => {
    if (selectedId === null) {
      setDetail(null);
      setDetailError(null);
      return;
    }
    void loadAthleteDetail(selectedId);
  }, [selectedId, loadAthleteDetail]);

  const coachCode = overview?.coach_code || currentUser.coach_code || '—';

  const handleCopyCode = async () => {
    if (!coachCode || coachCode === '—') return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(coachCode);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = coachCode;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(false);
    }
  };

  const handleRefreshAll = async () => {
    await loadOverview(true);
    if (selectedId !== null) {
      await loadAthleteDetail(selectedId);
    }
  };

  const handleUnlink = async () => {
    if (selectedId === null) return;
    setUnlinking(true);
    setDetailError(null);
    try {
      await api.unlinkAthlete(selectedId);
      setConfirmUnlink(false);
      setDetail(null);
      await loadOverview(true);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Impossible de retirer cet élève.");
    } finally {
      setUnlinking(false);
    }
  };

  const handleSendFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedId === null) return;
    const trimmed = feedbackText.trim();
    if (!trimmed) return;

    setSendingFeedback(true);
    setFeedbackStatus(null);
    try {
      const created = await api.sendAthleteFeedback(selectedId, trimmed);
      setFeedbackText('');
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              feedback: [created, ...prev.feedback],
            }
          : prev
      );
      setFeedbackStatus({ type: 'ok', text: 'Consigne envoyée à votre élève.' });
    } catch (err) {
      setFeedbackStatus({
        type: 'err',
        text: err instanceof Error ? err.message : "Erreur lors de l'envoi de la consigne.",
      });
    } finally {
      setSendingFeedback(false);
    }
  };

  const handleAssignWorkout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedId === null) return;
    const name = workoutName.trim();
    const subtitle = workoutSubtitle.trim();
    if (!name) return;

    setAssigningWorkout(true);
    setWorkoutStatus(null);
    try {
      const created = await api.assignAthleteWorkout(selectedId, {
        name,
        subtitle: subtitle || undefined,
      });
      setWorkoutName('');
      setWorkoutSubtitle('');
      const normalizedCreated = {
        ...created,
        exercises: created.exercises ?? [],
      };
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              workouts: [...prev.workouts, normalizedCreated],
            }
          : prev
      );
      setExpandedWorkouts((prev) => ({ ...prev, [created.id]: true }));
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              athletes: prev.athletes.map((a) =>
                a.id === selectedId ? { ...a, workouts_count: a.workouts_count + 1 } : a
              ),
            }
          : prev
      );
      setWorkoutStatus({
        type: 'ok',
        text: `Séance « ${created.name} » créée et ouverte ci-dessous — ajoutez vos exercices.`,
      });
    } catch (err) {
      setWorkoutStatus({
        type: 'err',
        text: err instanceof Error ? err.message : "Impossible d'assigner cette séance.",
      });
    } finally {
      setAssigningWorkout(false);
    }
  };

  const toggleWorkoutExpanded = (workoutId: number) => {
    setExpandedWorkouts((prev) => ({
      ...prev,
      [workoutId]: !prev[workoutId],
    }));
  };

  const getExerciseDraft = (workoutId: number): NewExerciseDraft =>
    exerciseDrafts[workoutId] ?? DEFAULT_EXERCISE_DRAFT;

  const updateExerciseDraft = (workoutId: number, patch: Partial<NewExerciseDraft>) => {
    setExerciseDrafts((prev) => ({
      ...prev,
      [workoutId]: {
        ...(prev[workoutId] ?? DEFAULT_EXERCISE_DRAFT),
        ...patch,
      },
    }));
  };

  const handleDeleteWorkout = async (workoutId: number, workoutTitle: string) => {
    if (selectedId === null) return;
    setDeletingWorkoutId(workoutId);
    setWorkoutStatus(null);
    try {
      await api.deleteAthleteWorkout(selectedId, workoutId);
      setExpandedWorkouts((prev) => {
        const next = { ...prev };
        delete next[workoutId];
        return next;
      });
      await refreshAthleteDetailSilently(selectedId);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              athletes: prev.athletes.map((a) =>
                a.id === selectedId
                  ? { ...a, workouts_count: Math.max(0, a.workouts_count - 1) }
                  : a
              ),
            }
          : prev
      );
      setWorkoutStatus({ type: 'ok', text: `Séance « ${workoutTitle} » supprimée.` });
    } catch (err) {
      setWorkoutStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Impossible de supprimer cette séance.',
      });
    } finally {
      setDeletingWorkoutId(null);
    }
  };

  const handleAddExercise = async (e: React.FormEvent, workoutId: number) => {
    e.preventDefault();
    if (selectedId === null) return;
    const draft = getExerciseDraft(workoutId);
    const name = draft.name.trim();
    if (!name) return;

    const setsCount = Math.max(1, parseInt(draft.sets_count, 10) || 4);
    const repMin = Math.max(1, parseInt(draft.rep_min, 10) || 8);
    const repMax = Math.max(repMin, parseInt(draft.rep_max, 10) || repMin);
    const restSeconds = Math.max(0, parseInt(draft.target_rest_seconds, 10) || 0);
    const parsedWeight = parseFloat(draft.default_weight.replace(',', '.'));
    const defaultWeight = Number.isFinite(parsedWeight) && parsedWeight >= 0 ? parsedWeight : 0;

    setAddingExerciseWorkoutId(workoutId);
    setExerciseStatusByWorkout((prev) => ({ ...prev, [workoutId]: null }));
    try {
      await api.addAthleteExercise(selectedId, workoutId, {
        name,
        equipment_type: draft.equipment_type,
        sets_count: setsCount,
        rep_min: repMin,
        rep_max: repMax,
        target_rest_seconds: restSeconds,
        default_weight: defaultWeight,
      });
      await refreshAthleteDetailSilently(selectedId);
      setExerciseDrafts((prev) => ({
        ...prev,
        [workoutId]: {
          ...DEFAULT_EXERCISE_DRAFT,
          equipment_type: draft.equipment_type,
        },
      }));
      setExerciseStatusByWorkout((prev) => ({
        ...prev,
        [workoutId]: { type: 'ok', text: `Exercice « ${name} » ajouté.` },
      }));
    } catch (err) {
      setExerciseStatusByWorkout((prev) => ({
        ...prev,
        [workoutId]: {
          type: 'err',
          text: err instanceof Error ? err.message : "Impossible d'ajouter cet exercice.",
        },
      }));
    } finally {
      setAddingExerciseWorkoutId(null);
    }
  };

  const handleDeleteExercise = async (workoutId: number, exerciseId: number) => {
    if (selectedId === null) return;
    setDeletingExerciseId(exerciseId);
    setExerciseStatusByWorkout((prev) => ({ ...prev, [workoutId]: null }));
    try {
      await api.deleteAthleteExercise(selectedId, exerciseId);
      await refreshAthleteDetailSilently(selectedId);
    } catch (err) {
      setExerciseStatusByWorkout((prev) => ({
        ...prev,
        [workoutId]: {
          type: 'err',
          text: err instanceof Error ? err.message : "Impossible de supprimer cet exercice.",
        },
      }));
    } finally {
      setDeletingExerciseId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
            Espace Coach
          </p>
          <h1 className="font-headline text-xl sm:text-2xl font-bold tracking-tight text-on-surface">
            Suivi de vos élèves · {currentUser.username}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void handleRefreshAll()}
          disabled={loadingOverview || refreshing}
          className="inline-flex items-center gap-2 rounded-lg border border-outline bg-surface-container px-3 py-2 text-xs font-medium text-on-surface transition-colors hover:border-outline-variant hover:bg-surface-container-high disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-primary ${refreshing ? 'animate-spin' : ''}`} />
          <span>Actualiser</span>
        </button>
      </div>

      {/* Top Coach Invite Banner */}
      <section className="rounded-xl border border-primary/40 bg-primary-container p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-on-primary-container">
              <Zap className="h-3.5 w-3.5 text-primary" />
              <span>Code d&apos;invitation personnel</span>
            </div>
            <p className="max-w-2xl text-sm text-on-primary-container/90">
              Partagez ce code à vos élèves : ils peuvent le saisir dans leur onglet{' '}
              <span className="font-semibold text-on-surface">Mon Profil</span> pour rejoindre votre
              suivi.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-lg border border-primary/40 bg-surface/80 px-4 py-2.5">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-on-surface-variant">
                Code Coach
              </span>
              <span className="font-mono text-2xl sm:text-3xl font-bold tracking-wider tabular-nums text-primary">
                {coachCode}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleCopyCode()}
              disabled={coachCode === '—'}
              className="inline-flex items-center gap-2 rounded-lg border border-primary bg-primary px-4 py-3 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 disabled:opacity-50"
            >
              {copiedCode ? (
                <>
                  <Check className="h-4 w-4" />
                  <span>Copié !</span>
                </>
              ) : (
                <>
                  <ClipboardCopy className="h-4 w-4" />
                  <span>Copier le code</span>
                </>
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Overview Error */}
      {overviewError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error/50 bg-error-container px-4 py-3 text-sm text-on-error-container">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 text-error" />
            <span>{overviewError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview(false)}
            className="rounded-md border border-error/40 bg-surface px-3 py-1 text-xs font-semibold text-on-surface hover:bg-surface-container-high"
          >
            Réessayer
          </button>
        </div>
      )}

      {/* Loading Overview */}
      {loadingOverview ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5 rounded-xl border border-outline bg-surface-container p-6">
            <div className="flex items-center gap-3 text-sm text-on-surface-variant">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>Chargement de vos élèves...</span>
            </div>
          </div>
          <div className="lg:col-span-7 rounded-xl border border-outline bg-surface-container p-6">
            <div className="flex items-center gap-3 text-sm text-on-surface-variant">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              <span>Préparation du suivi détaillé...</span>
            </div>
          </div>
        </div>
      ) : (
        /* 2-column desktop split */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
          {/* LEFT (5 cols): Mes Élèves */}
          <section className="lg:col-span-5 rounded-xl border border-outline bg-surface-container overflow-hidden">
            <div className="flex items-center justify-between border-b border-outline px-4 py-3.5">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <h2 className="font-headline text-sm font-bold tracking-tight text-on-surface">
                  Mes Élèves ({overview?.athletes_count ?? 0})
                </h2>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                {overview?.athletes.length ?? 0} actif{(overview?.athletes.length ?? 0) > 1 ? 's' : ''}
              </span>
            </div>

            {!overview || overview.athletes.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-outline bg-surface-container-high text-on-surface-variant">
                  <Users className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <p className="font-headline text-sm font-semibold text-on-surface">
                    Aucun élève rattaché pour le moment
                  </p>
                  <p className="text-xs leading-relaxed text-on-surface-variant">
                    Transmettez votre code{' '}
                    <span className="font-mono font-semibold text-primary">{coachCode}</span> à vos
                    athlètes. Dès qu&apos;ils le renseignent dans{' '}
                    <span className="text-on-surface">Mon Profil</span>, leur suivi apparaît
                    instantanément ici.
                  </p>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-outline">
                {overview.athletes.map((athlete: CoachAthleteSummary) => {
                  const isSelected = athlete.id === selectedId;
                  const weeklyPct =
                    athlete.weekly_goal > 0
                      ? Math.min(100, Math.round((athlete.weekly_sessions / athlete.weekly_goal) * 100))
                      : 0;
                  const goalReached =
                    athlete.weekly_goal > 0 && athlete.weekly_sessions >= athlete.weekly_goal;

                  return (
                    <button
                      key={athlete.id}
                      type="button"
                      onClick={() => setSelectedId(athlete.id)}
                      className={`w-full text-left p-4 transition-colors ${
                        isSelected
                          ? 'bg-surface-container-high border-l-2 border-l-primary'
                          : 'bg-surface-container hover:bg-surface-container-high/60 border-l-2 border-l-transparent'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-outline-variant font-headline text-xs font-bold text-on-primary"
                            style={{ backgroundColor: athlete.avatar_color || '#F97316' }}
                          >
                            {getInitials(athlete.username)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-headline text-sm font-bold text-on-surface">
                              {athlete.username}
                            </p>
                            <p className="truncate text-xs text-on-surface-variant">
                              {athlete.last_session_at
                                ? `Dernière séance : ${formatShortDate(athlete.last_session_at)}`
                                : 'Aucune séance enregistrée'}
                            </p>
                          </div>
                        </div>

                        {/* Rank pill */}
                        <span
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-surface px-2.5 py-0.5 text-[11px] font-semibold"
                          style={{
                            borderColor: `${athlete.tier_color}55`,
                            color: athlete.tier_color,
                          }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: athlete.tier_color }}
                          />
                          {athlete.tier_label}
                        </span>
                      </div>

                      {/* Weekly progress & Total tonnage */}
                      <div className="mt-3 grid grid-cols-2 gap-3 pt-2.5 border-t border-outline/70">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-on-surface-variant">Objectif hebdo</span>
                            <span
                              className={`font-mono font-semibold tabular-nums ${
                                goalReached ? 'text-secondary' : 'text-on-surface'
                              }`}
                            >
                              {athlete.weekly_sessions} / {athlete.weekly_goal} sem
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                            <div
                              className={`h-full rounded-full transition-all ${
                                goalReached ? 'bg-secondary' : 'bg-primary'
                              }`}
                              style={{ width: `${weeklyPct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex flex-col items-end justify-center">
                          <span className="text-[11px] text-on-surface-variant">Tonnage total</span>
                          <span className="font-mono text-xs font-semibold tabular-nums text-on-surface">
                            {formatKg(athlete.total_tonnage)}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* RIGHT (7 cols): Suivi détaillé de l'élève sélectionné */}
          <section className="lg:col-span-7 space-y-4">
            {selectedId === null ? (
              <div className="rounded-xl border border-outline bg-surface-container p-8 text-center space-y-2">
                <Award className="mx-auto h-7 w-7 text-on-surface-variant" />
                <h3 className="font-headline text-sm font-bold text-on-surface">
                  Suivi détaillé de l&apos;élève
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Sélectionnez un élève dans la liste à gauche pour consulter son rang, ses
                  séances, lui envoyer des consignes ou lui assigner un entraînement.
                </p>
              </div>
            ) : loadingDetail ? (
              <div className="rounded-xl border border-outline bg-surface-container p-8 flex items-center justify-center gap-3 text-sm text-on-surface-variant">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                <span>Chargement du profil de l&apos;élève...</span>
              </div>
            ) : detailError ? (
              <div className="rounded-xl border border-error/50 bg-error-container p-5 flex flex-wrap items-center justify-between gap-3 text-sm text-on-error-container">
                <div className="flex items-center gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0 text-error" />
                  <span>{detailError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void loadAthleteDetail(selectedId)}
                  className="rounded-md border border-error/40 bg-surface px-3 py-1.5 text-xs font-semibold text-on-surface hover:bg-surface-container-high"
                >
                  Réessayer
                </button>
              </div>
            ) : detail ? (
              <>
                {/* 1. Athlete Header + Rank & 3 Pillars */}
                <div className="rounded-xl border border-outline bg-surface-container p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-outline-variant font-headline text-sm font-bold text-on-primary"
                        style={{ backgroundColor: detail.athlete.avatar_color || '#F97316' }}
                      >
                        {getInitials(detail.athlete.username)}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate font-headline text-lg font-bold text-on-surface">
                            {detail.athlete.username}
                          </h2>
                          <span className="rounded border border-outline bg-surface-container-high px-2 py-0.5 text-[11px] font-medium text-on-surface-variant">
                            {formatExperienceLevel(detail.athlete.experience_level)}
                          </span>
                        </div>
                        <p className="truncate text-xs text-on-surface-variant">
                          {detail.athlete.email}
                          {detail.athlete.body_weight !== null && (
                            <> · <span className="font-mono tabular-nums">{formatKg(detail.athlete.body_weight)}</span></>
                          )}
                          {' · '}Objectif{' '}
                          <span className="font-mono tabular-nums text-on-surface">
                            {detail.athlete.weekly_goal}
                          </span>{' '}
                          séances/sem
                        </p>
                      </div>
                    </div>

                    {/* Unlink button with 2-step confirmation */}
                    <div className="flex items-center gap-2">
                      {!confirmUnlink ? (
                        <button
                          type="button"
                          onClick={() => setConfirmUnlink(true)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-outline bg-surface px-3 py-1.5 text-xs font-medium text-on-surface-variant transition-colors hover:border-error/50 hover:text-error"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          <span>Délier</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 rounded-lg border border-error/50 bg-error-container px-2.5 py-1.5">
                          <span className="text-[11px] font-medium text-on-error-container">
                            Retirer ?
                          </span>
                          <button
                            type="button"
                            disabled={unlinking}
                            onClick={() => void handleUnlink()}
                            className="rounded bg-error px-2 py-0.5 text-[11px] font-semibold text-on-error hover:opacity-90 disabled:opacity-50"
                          >
                            {unlinking ? '...' : 'Confirmer'}
                          </button>
                          <button
                            type="button"
                            disabled={unlinking}
                            onClick={() => setConfirmUnlink(false)}
                            className="rounded border border-outline bg-surface px-2 py-0.5 text-[11px] font-medium text-on-surface hover:bg-surface-container-high"
                          >
                            Annuler
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Rank + 3 Pillar Scores */}
                  <div className="rounded-lg border border-outline bg-surface-container-low p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Award className="h-4 w-4" style={{ color: detail.rank.tier_color }} />
                        <span className="font-headline text-sm font-bold text-on-surface">
                          Rang {detail.rank.tier_label}
                        </span>
                        <span
                          className="rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
                          style={{
                            borderColor: `${detail.rank.tier_color}55`,
                            color: detail.rank.tier_color,
                          }}
                        >
                          {formatNumberFr(detail.rank.total_score, 0)} pts
                        </span>
                      </div>
                      <span className="text-[11px] text-on-surface-variant font-mono tabular-nums">
                        {detail.rank.metrics.completed_sessions} séances · série{' '}
                        {detail.rank.metrics.weekly_streak} sem
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      {[
                        {
                          label: 'Force',
                          value: detail.rank.pillars.force,
                          colorClass: 'bg-primary',
                          textClass: 'text-primary',
                        },
                        {
                          label: 'Régularité',
                          value: detail.rank.pillars.consistency,
                          colorClass: 'bg-secondary',
                          textClass: 'text-secondary',
                        },
                        {
                          label: 'Progression',
                          value: detail.rank.pillars.progression,
                          colorClass: 'bg-warning',
                          textClass: 'text-warning',
                        },
                      ].map((pillar) => {
                        const clamped = Math.max(0, Math.min(100, Math.round(pillar.value)));
                        return (
                          <div
                            key={pillar.label}
                            className="rounded-lg border border-outline bg-surface-container p-2.5 space-y-1.5"
                          >
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-on-surface-variant">{pillar.label}</span>
                              <span className={`font-mono font-bold tabular-nums ${pillar.textClass}`}>
                                {clamped}/100
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface">
                              <div
                                className={`h-full rounded-full ${pillar.colorClass}`}
                                style={{ width: `${clamped}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 2. Envoyer une consigne / feedback + Historique */}
                <div className="rounded-xl border border-outline bg-surface-container p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MessageSquarePlus className="h-4 w-4 text-primary" />
                      <h3 className="font-headline text-sm font-bold text-on-surface">
                        Envoyer une consigne / feedback
                      </h3>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                      {detail.feedback.length} note{detail.feedback.length > 1 ? 's' : ''}
                    </span>
                  </div>

                  <form onSubmit={(e) => void handleSendFeedback(e)} className="space-y-2.5">
                    <textarea
                      value={feedbackText}
                      onChange={(e) => setFeedbackText(e.target.value)}
                      rows={3}
                      placeholder={`Écrivez un retour technique, un ajustement de charge ou un encouragement pour ${detail.athlete.username}...`}
                      className="w-full resize-none rounded-lg border border-outline bg-surface px-3 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-h-[20px]">
                        {feedbackStatus && (
                          <span
                            className={`text-xs font-medium ${
                              feedbackStatus.type === 'ok' ? 'text-secondary' : 'text-error'
                            }`}
                          >
                            {feedbackStatus.text}
                          </span>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={sendingFeedback || !feedbackText.trim()}
                        className="inline-flex items-center gap-2 rounded-lg border border-primary bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-70 disabled:opacity-50"
                      >
                        {sendingFeedback ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>Envoyer la consigne</span>
                      </button>
                    </div>
                  </form>

                  {/* Feedback History */}
                  <div className="border-t border-outline pt-3 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-variant">
                      Historique des notes envoyées
                    </p>
                    {detail.feedback.length === 0 ? (
                      <p className="rounded-lg border border-outline bg-surface-container-low px-3 py-2.5 text-xs text-on-surface-variant">
                        Aucune note envoyée à cet élève pour l&apos;instant.
                      </p>
                    ) : (
                      <div className="max-h-52 space-y-2 overflow-y-auto pr-1">
                        {detail.feedback.map((note) => (
                          <div
                            key={note.id}
                            className="rounded-lg border border-outline bg-surface-container-low px-3 py-2.5 space-y-1"
                          >
                            <p className="text-xs leading-relaxed text-on-surface whitespace-pre-wrap">
                              {note.message}
                            </p>
                            <p className="font-mono text-[10px] tabular-nums text-on-surface-variant">
                              {formatDateFr(note.created_at)}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Matériel & Disques de l'élève */}
                <div className="rounded-xl border border-outline bg-surface-container p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wrench className="h-4 w-4 text-primary" />
                      <h3 className="font-headline text-sm font-bold text-on-surface">
                        Matériel &amp; Disques de l&apos;élève
                      </h3>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                      {detail.equipment.length} équip. ·{' '}
                      {detail.plates.reduce((sum, p) => sum + p.quantity, 0)} disque
                      {detail.plates.reduce((sum, p) => sum + p.quantity, 0) > 1 ? 's' : ''}
                    </span>
                  </div>

                  {detail.equipment.length === 0 && detail.plates.length === 0 ? (
                    <div className="flex items-start gap-2.5 rounded-lg border border-warning/40 bg-warning/10 px-3.5 py-3 text-xs text-warning">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                      <span>
                        Cet élève n&apos;a pas encore configuré son matériel ni ses disques.
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {/* Equipment list */}
                      <div className="space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-variant">
                          Équipements disponibles
                        </p>
                        {detail.equipment.length === 0 ? (
                          <p className="rounded-lg border border-outline bg-surface-container-low px-3 py-2 text-xs text-on-surface-variant">
                            Aucun équipement enregistré.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {detail.equipment.map((item) => {
                              const hasSafetyLimits =
                                item.max_weight_warning !== null ||
                                item.max_weight_danger !== null ||
                                item.max_weight_per_side !== null;
                              return (
                                <div
                                  key={item.id}
                                  className="rounded-lg border border-outline bg-surface-container-low p-3 space-y-1.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <p className="truncate font-headline text-xs font-bold text-on-surface">
                                      {item.name}
                                    </p>
                                    <span className="shrink-0 rounded border border-outline bg-surface-container-high px-1.5 py-0.5 text-[10px] font-medium text-on-surface-variant">
                                      {formatEquipmentCategory(item.type)}
                                    </span>
                                  </div>

                                  <p className="text-[11px] text-on-surface-variant">
                                    Poids à vide :{' '}
                                    <span className="font-mono font-semibold tabular-nums text-on-surface">
                                      {formatKg(item.empty_weight)}
                                    </span>
                                  </p>

                                  {hasSafetyLimits && (
                                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                      {item.max_weight_warning !== null && (
                                        <span className="inline-flex items-center gap-1 rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-warning">
                                          Alerte {formatKg(item.max_weight_warning)}
                                        </span>
                                      )}
                                      {item.max_weight_danger !== null && (
                                        <span className="inline-flex items-center gap-1 rounded border border-error/40 bg-error-container px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-on-error-container">
                                          Max {formatKg(item.max_weight_danger)}
                                        </span>
                                      )}
                                      {item.max_weight_per_side !== null && (
                                        <span className="inline-flex items-center gap-1 rounded border border-outline-variant bg-surface px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-on-surface-variant">
                                          Max/côté {formatKg(item.max_weight_per_side)}
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  {item.notes && item.notes.trim() !== '' && (
                                    <p className="text-[11px] text-on-surface-variant/80">
                                      {item.notes}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Plates stock */}
                      <div className="border-t border-outline pt-3 space-y-2">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-variant">
                          Stock de disques
                        </p>
                        {detail.plates.length === 0 ? (
                          <p className="rounded-lg border border-outline bg-surface-container-low px-3 py-2 text-xs text-on-surface-variant">
                            Aucun disque enregistré.
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-2">
                            {[...detail.plates]
                              .sort((a, b) => b.weight - a.weight)
                              .map((plate) => (
                                <span
                                  key={plate.id}
                                  className="inline-flex items-center gap-2 rounded-full border border-outline bg-surface-container-low px-2.5 py-1 text-xs"
                                >
                                  <span
                                    className="h-2.5 w-2.5 shrink-0 rounded-full border border-outline-variant"
                                    style={{ backgroundColor: plate.color || '#F97316' }}
                                  />
                                  <span className="font-mono font-semibold tabular-nums text-on-surface">
                                    {plate.quantity} × {formatNumberFr(plate.weight)} kg
                                  </span>
                                </span>
                              ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* 4. Programmes & Exercices à distance */}
                <div className="rounded-xl border border-outline bg-surface-container p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Dumbbell className="h-4 w-4 text-primary" />
                      <h3 className="font-headline text-sm font-bold text-on-surface">
                        Programmes &amp; Exercices à distance
                      </h3>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                      {detail.workouts.length} séance{detail.workouts.length > 1 ? 's' : ''}
                    </span>
                  </div>

                  <form
                    onSubmit={(e) => void handleAssignWorkout(e)}
                    className="grid grid-cols-1 gap-2.5 sm:grid-cols-12"
                  >
                    <input
                      type="text"
                      value={workoutName}
                      onChange={(e) => setWorkoutName(e.target.value)}
                      placeholder="Nom de la séance (ex. Push Hypertrophie)"
                      required
                      className="sm:col-span-5 rounded-lg border border-outline bg-surface px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                    />
                    <input
                      type="text"
                      value={workoutSubtitle}
                      onChange={(e) => setWorkoutSubtitle(e.target.value)}
                      placeholder="Sous-titre / focus (ex. Pecs · Épaules · Triceps)"
                      className="sm:col-span-4 rounded-lg border border-outline bg-surface px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={assigningWorkout || !workoutName.trim()}
                      className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-secondary/50 bg-secondary-container px-3 py-2 text-xs font-semibold text-on-secondary-container transition-colors hover:border-secondary disabled:opacity-50"
                    >
                      {assigningWorkout ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      <span>Créer la séance</span>
                    </button>
                  </form>

                  {workoutStatus && (
                    <p
                      className={`text-xs font-medium ${
                        workoutStatus.type === 'ok' ? 'text-secondary' : 'text-error'
                      }`}
                    >
                      {workoutStatus.text}
                    </p>
                  )}

                  {/* Athlete's current workouts (expandable + exercises + inline add form) */}
                  <div className="border-t border-outline pt-3 space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-variant">
                      Programme actuel de {detail.athlete.username}
                    </p>
                    {detail.workouts.length === 0 ? (
                      <p className="rounded-lg border border-outline bg-surface-container-low px-3 py-2.5 text-xs text-on-surface-variant">
                        Aucune séance configurée dans le programme de cet élève.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {detail.workouts.map((w) => {
                          const isExpanded = Boolean(expandedWorkouts[w.id]);
                          const exercises = w.exercises ?? [];
                          const draft = getExerciseDraft(w.id);
                          const isAddingHere = addingExerciseWorkoutId === w.id;
                          const exStatus = exerciseStatusByWorkout[w.id];

                          return (
                            <div
                              key={w.id}
                              className="rounded-lg border border-outline bg-surface-container-low overflow-hidden"
                            >
                              {/* Workout Header Row */}
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => toggleWorkoutExpanded(w.id)}
                                  className="flex min-w-0 flex-1 items-center justify-between gap-3 px-3.5 py-3 text-left transition-colors hover:bg-surface-container-high/50"
                                >
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    {isExpanded ? (
                                      <ChevronDown className="h-4 w-4 shrink-0 text-primary" />
                                    ) : (
                                      <ChevronRight className="h-4 w-4 shrink-0 text-on-surface-variant" />
                                    )}
                                    <div className="min-w-0">
                                      <p className="truncate font-headline text-xs sm:text-sm font-bold text-on-surface">
                                        {w.name}
                                      </p>
                                      <p className="truncate text-[11px] text-on-surface-variant">
                                        {w.subtitle || 'Sans sous-titre'}
                                      </p>
                                    </div>
                                  </div>

                                  <span className="shrink-0 rounded-full border border-outline bg-surface px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-on-surface-variant">
                                    {exercises.length} exercice{exercises.length > 1 ? 's' : ''}
                                  </span>
                                </button>

                                <div className="pr-2.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteWorkout(w.id, w.name)}
                                    disabled={deletingWorkoutId === w.id}
                                    title="Supprimer cette séance"
                                    aria-label={`Supprimer la séance ${w.name}`}
                                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-outline bg-surface text-on-surface-variant transition-colors hover:border-error/50 hover:text-error disabled:opacity-50"
                                  >
                                    {deletingWorkoutId === w.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <Trash2 className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                </div>
                              </div>

                              {/* Expanded Workout Body */}
                              {isExpanded && (
                                <div className="border-t border-outline bg-surface/60 p-3.5 space-y-3.5">
                                  {/* Exercise List */}
                                  {exercises.length === 0 ? (
                                    <p className="rounded-lg border border-outline bg-surface-container px-3 py-2.5 text-xs text-on-surface-variant">
                                      Aucun exercice dans cette séance. Ajoutez le premier exercice
                                      ci-dessous.
                                    </p>
                                  ) : (
                                    <div className="space-y-2">
                                      {exercises.map((ex) => (
                                        <div
                                          key={ex.id}
                                          className="flex items-center justify-between gap-3 rounded-lg border border-outline bg-surface-container px-3 py-2.5"
                                        >
                                          <div className="min-w-0 space-y-1">
                                            <p className="truncate font-headline text-xs font-bold text-on-surface">
                                              {ex.name}
                                            </p>
                                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-on-surface-variant">
                                              <span className="font-mono font-semibold tabular-nums text-on-surface">
                                                {ex.sets_count} × {ex.rep_min}-{ex.rep_max}{' '}
                                                {ex.rep_unit || 'reps'}
                                              </span>
                                              <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                                                <Timer className="h-3 w-3 text-primary" />
                                                {formatRestShort(ex.target_rest_seconds)}
                                              </span>
                                              <span className="rounded border border-outline bg-surface-container-high px-1.5 py-0.5 text-[10px] font-medium text-on-surface-variant">
                                                {equipmentLabel(ex.equipment_type)}
                                              </span>
                                              <span className="font-mono font-semibold tabular-nums text-primary">
                                                {formatKg(ex.default_weight)}
                                              </span>
                                            </div>
                                          </div>

                                          <button
                                            type="button"
                                            onClick={() => void handleDeleteExercise(w.id, ex.id)}
                                            disabled={deletingExerciseId === ex.id}
                                            title="Supprimer cet exercice"
                                            aria-label={`Supprimer ${ex.name}`}
                                            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-outline bg-surface text-on-surface-variant transition-colors hover:border-error/50 hover:text-error disabled:opacity-50"
                                          >
                                            {deletingExerciseId === ex.id ? (
                                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            ) : (
                                              <Trash2 className="h-3.5 w-3.5" />
                                            )}
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {/* Inline "+ Ajouter un exercice à cette séance" Form */}
                                  <form
                                    onSubmit={(e) => void handleAddExercise(e, w.id)}
                                    className="rounded-lg border border-outline bg-surface-container p-3 space-y-2.5"
                                  >
                                    <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-primary">
                                      + Ajouter un exercice à cette séance
                                    </p>

                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                                      <label className="sm:col-span-7 space-y-1">
                                        <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                                          Nom de l&apos;exercice
                                        </span>
                                        <input
                                          type="text"
                                          value={draft.name}
                                          onChange={(e) =>
                                            updateExerciseDraft(w.id, { name: e.target.value })
                                          }
                                          placeholder="Ex. Développé couché barre"
                                          required
                                          className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                                        />
                                      </label>

                                      <label className="sm:col-span-5 space-y-1">
                                        <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                                          Matériel
                                        </span>
                                        <select
                                          value={draft.equipment_type}
                                          onChange={(e) =>
                                            updateExerciseDraft(w.id, {
                                              equipment_type: e.target.value as EquipmentType,
                                            })
                                          }
                                          className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                                        >
                                          {EQUIPMENT_TYPE_OPTIONS.map((opt) => (
                                            <option key={opt} value={opt}>
                                              {equipmentLabel(opt)}
                                            </option>
                                          ))}
                                        </select>
                                      </label>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                      <label className="space-y-1">
                                        <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                                          Séries
                                        </span>
                                        <input
                                          type="number"
                                          min={1}
                                          max={20}
                                          value={draft.sets_count}
                                          onChange={(e) =>
                                            updateExerciseDraft(w.id, {
                                              sets_count: e.target.value,
                                            })
                                          }
                                          className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                                        />
                                      </label>

                                      <label className="space-y-1">
                                        <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                                          Reps min
                                        </span>
                                        <input
                                          type="number"
                                          min={1}
                                          max={100}
                                          value={draft.rep_min}
                                          onChange={(e) =>
                                            updateExerciseDraft(w.id, { rep_min: e.target.value })
                                          }
                                          className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                                        />
                                      </label>

                                      <label className="space-y-1">
                                        <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                                          Reps max
                                        </span>
                                        <input
                                          type="number"
                                          min={1}
                                          max={100}
                                          value={draft.rep_max}
                                          onChange={(e) =>
                                            updateExerciseDraft(w.id, { rep_max: e.target.value })
                                          }
                                          className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                                        />
                                      </label>

                                      <label className="space-y-1">
                                        <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                                          Repos (s)
                                        </span>
                                        <input
                                          type="number"
                                          min={0}
                                          step={15}
                                          value={draft.target_rest_seconds}
                                          onChange={(e) =>
                                            updateExerciseDraft(w.id, {
                                              target_rest_seconds: e.target.value,
                                            })
                                          }
                                          className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                                        />
                                      </label>

                                      <label className="col-span-2 sm:col-span-1 space-y-1">
                                        <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                                          Charge (kg)
                                        </span>
                                        <input
                                          type="number"
                                          min={0}
                                          step={0.5}
                                          value={draft.default_weight}
                                          onChange={(e) =>
                                            updateExerciseDraft(w.id, {
                                              default_weight: e.target.value,
                                            })
                                          }
                                          className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                                        />
                                      </label>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                      <div className="min-h-[18px]">
                                        {exStatus && (
                                          <span
                                            className={`text-xs font-medium ${
                                              exStatus.type === 'ok'
                                                ? 'text-secondary'
                                                : 'text-error'
                                            }`}
                                          >
                                            {exStatus.text}
                                          </span>
                                        )}
                                      </div>

                                      <button
                                        type="submit"
                                        disabled={isAddingHere || !draft.name.trim()}
                                        className="inline-flex items-center gap-1.5 rounded-md border border-primary bg-primary px-3 py-1.5 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-70 disabled:opacity-50"
                                      >
                                        {isAddingHere ? (
                                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        ) : (
                                          <Plus className="h-3.5 w-3.5" />
                                        )}
                                        <span>Ajouter l&apos;exercice</span>
                                      </button>
                                    </div>
                                  </form>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. Dernières séances terminées */}
                <div className="rounded-xl border border-outline bg-surface-container overflow-hidden">
                  <div className="flex items-center justify-between border-b border-outline px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="h-4 w-4 text-primary" />
                      <h3 className="font-headline text-sm font-bold text-on-surface">
                        Dernières séances terminées
                      </h3>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                      {detail.recent_sessions.length} affichée
                      {detail.recent_sessions.length > 1 ? 's' : ''}
                    </span>
                  </div>

                  {detail.recent_sessions.length === 0 ? (
                    <div className="p-6 text-center text-xs text-on-surface-variant">
                      Aucune séance terminée enregistrée pour cet élève.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-outline bg-surface-container-low text-[11px] uppercase tracking-[0.08em] text-on-surface-variant">
                            <th className="px-4 py-2.5 font-semibold">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3 w-3" /> Date
                              </span>
                            </th>
                            <th className="px-4 py-2.5 font-semibold">Séance</th>
                            <th className="px-4 py-2.5 font-semibold text-right">
                              <span className="inline-flex items-center justify-end gap-1">
                                <Clock className="h-3 w-3" /> Durée
                              </span>
                            </th>
                            <th className="px-4 py-2.5 font-semibold text-right">Tonnage</th>
                            <th className="px-4 py-2.5 font-semibold text-right">
                              <span className="inline-flex items-center justify-end gap-1">
                                <Timer className="h-3 w-3" /> Repos moy.
                              </span>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline">
                          {detail.recent_sessions.map((session) => (
                            <tr
                              key={session.id}
                              className="transition-colors hover:bg-surface-container-high/50"
                            >
                              <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] tabular-nums text-on-surface-variant">
                                {formatDateFr(session.finished_at || session.started_at)}
                              </td>
                              <td className="px-4 py-3 font-medium text-on-surface">
                                {session.workout_name}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-on-surface">
                                {formatDuration(session.duration_seconds)}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold tabular-nums text-primary">
                                {formatKg(session.total_tonnage)}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right font-mono tabular-nums text-on-surface-variant">
                                {formatRestShort(session.avg_rest_seconds)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
