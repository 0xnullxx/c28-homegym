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
  FileText,
  Layers,
  Loader2,
  MessageSquarePlus,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Timer,
  Trash2,
  TrendingUp,
  UserMinus,
  Users,
  Wrench,
  X,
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
  CoachTemplate,
  CoachTemplateExercise,
  EquipmentType,
  UserProfile,
  WorkoutExercise,
} from '../types';

interface CoachSpaceDashboardProps {
  currentUser: UserProfile;
}

type CoachSubTab = 'athletes' | 'templates';

interface NewExerciseDraft {
  name: string;
  equipment_type: EquipmentType;
  sets_count: string;
  rep_min: string;
  rep_max: string;
  target_rest_seconds: string;
  default_weight: string;
  coach_note: string;
}

const DEFAULT_EXERCISE_DRAFT: NewExerciseDraft = {
  name: '',
  equipment_type: 'barbell',
  sets_count: '4',
  rep_min: '8',
  rep_max: '12',
  target_rest_seconds: '120',
  default_weight: '20',
  coach_note: '',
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
  const [activeSubTab, setActiveSubTab] = useState<CoachSubTab>('athletes');

  const [overview, setOverview] = useState<CoachSpaceOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [copiedCode, setCopiedCode] = useState(false);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<CoachAthleteDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Templates state
  const [templates, setTemplates] = useState<CoachTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [deletingTemplateId, setDeletingTemplateId] = useState<number | null>(null);

  // Quick-assign template to athlete
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [assigningTemplate, setAssigningTemplate] = useState(false);

  // New template builder form
  const [tplName, setTplName] = useState('');
  const [tplSubtitle, setTplSubtitle] = useState('');
  const [tplExercises, setTplExercises] = useState<NewExerciseDraft[]>([{ ...DEFAULT_EXERCISE_DRAFT }]);
  const [creatingTemplate, setCreatingTemplate] = useState(false);
  const [tplFormStatus, setTplFormStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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

  // Inline exercise editing (coach_note + parameters)
  const [editingExerciseId, setEditingExerciseId] = useState<number | null>(null);
  const [editExerciseDraft, setEditExerciseDraft] = useState<NewExerciseDraft | null>(null);
  const [savingExerciseId, setSavingExerciseId] = useState<number | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    setTemplatesError(null);
    try {
      const list = await api.getCoachTemplates();
      setTemplates(list);
      setSelectedTemplateId((prev) => {
        if (list.length === 0) return '';
        if (prev && list.some((t) => String(t.id) === prev)) return prev;
        return String(list[0].id);
      });
    } catch (err) {
      setTemplatesError(err instanceof Error ? err.message : 'Impossible de charger vos modèles.');
    } finally {
      setLoadingTemplates(false);
    }
  }, []);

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
    setEditingExerciseId(null);
    setEditExerciseDraft(null);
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
    void loadTemplates();
  }, [loadOverview, loadTemplates]);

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
    await Promise.all([loadOverview(true), loadTemplates()]);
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
        coach_note: draft.coach_note.trim(),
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
      if (editingExerciseId === exerciseId) {
        setEditingExerciseId(null);
        setEditExerciseDraft(null);
      }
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

  const startEditExercise = (ex: WorkoutExercise) => {
    setEditingExerciseId(ex.id);
    setEditExerciseDraft({
      name: ex.name,
      equipment_type: ex.equipment_type,
      sets_count: String(ex.sets_count),
      rep_min: String(ex.rep_min),
      rep_max: String(ex.rep_max),
      target_rest_seconds: String(ex.target_rest_seconds),
      default_weight: String(ex.default_weight),
      coach_note: ex.coach_note || '',
    });
  };

  const cancelEditExercise = () => {
    setEditingExerciseId(null);
    setEditExerciseDraft(null);
  };

  const handleSaveEditExercise = async (e: React.FormEvent, workoutId: number, exerciseId: number) => {
    e.preventDefault();
    if (selectedId === null || !editExerciseDraft) return;
    const name = editExerciseDraft.name.trim();
    if (!name) return;

    const setsCount = Math.max(1, parseInt(editExerciseDraft.sets_count, 10) || 4);
    const repMin = Math.max(1, parseInt(editExerciseDraft.rep_min, 10) || 8);
    const repMax = Math.max(repMin, parseInt(editExerciseDraft.rep_max, 10) || repMin);
    const restSeconds = Math.max(0, parseInt(editExerciseDraft.target_rest_seconds, 10) || 0);
    const parsedWeight = parseFloat(editExerciseDraft.default_weight.replace(',', '.'));
    const defaultWeight = Number.isFinite(parsedWeight) && parsedWeight >= 0 ? parsedWeight : 0;

    setSavingExerciseId(exerciseId);
    setExerciseStatusByWorkout((prev) => ({ ...prev, [workoutId]: null }));
    try {
      await api.updateAthleteExercise(selectedId, exerciseId, {
        name,
        equipment_type: editExerciseDraft.equipment_type,
        sets_count: setsCount,
        rep_min: repMin,
        rep_max: repMax,
        target_rest_seconds: restSeconds,
        default_weight: defaultWeight,
        coach_note: editExerciseDraft.coach_note.trim(),
      });
      await refreshAthleteDetailSilently(selectedId);
      setEditingExerciseId(null);
      setEditExerciseDraft(null);
      setExerciseStatusByWorkout((prev) => ({
        ...prev,
        [workoutId]: { type: 'ok', text: `Exercice « ${name} » mis à jour.` },
      }));
    } catch (err) {
      setExerciseStatusByWorkout((prev) => ({
        ...prev,
        [workoutId]: {
          type: 'err',
          text: err instanceof Error ? err.message : "Impossible de modifier cet exercice.",
        },
      }));
    } finally {
      setSavingExerciseId(null);
    }
  };

  const handleAssignTemplate = async () => {
    if (selectedId === null || !selectedTemplateId) return;
    const tplId = Number(selectedTemplateId);
    if (!Number.isFinite(tplId)) return;

    setAssigningTemplate(true);
    setWorkoutStatus(null);
    try {
      const created = await api.assignCoachTemplate(selectedId, tplId);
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
        text: `Modèle « ${created.name} » (${normalizedCreated.exercises.length} exercice${normalizedCreated.exercises.length > 1 ? 's' : ''}) assigné en 1 clic !`,
      });
    } catch (err) {
      setWorkoutStatus({
        type: 'err',
        text: err instanceof Error ? err.message : "Impossible d'assigner ce modèle.",
      });
    } finally {
      setAssigningTemplate(false);
    }
  };

  const updateTplExercise = (index: number, patch: Partial<NewExerciseDraft>) => {
    setTplExercises((prev) => prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)));
  };

  const addTplExerciseRow = () => {
    setTplExercises((prev) => [...prev, { ...DEFAULT_EXERCISE_DRAFT }]);
  };

  const removeTplExerciseRow = (index: number) => {
    setTplExercises((prev) => (prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)));
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = tplName.trim();
    if (!name) return;

    const preparedExercises: CoachTemplateExercise[] = tplExercises
      .filter((row) => row.name.trim() !== '')
      .map((row) => {
        const setsCount = Math.max(1, parseInt(row.sets_count, 10) || 4);
        const repMin = Math.max(1, parseInt(row.rep_min, 10) || 8);
        const repMax = Math.max(repMin, parseInt(row.rep_max, 10) || repMin);
        const restSeconds = Math.max(0, parseInt(row.target_rest_seconds, 10) || 0);
        const parsedWeight = parseFloat(row.default_weight.replace(',', '.'));
        const defaultWeight = Number.isFinite(parsedWeight) && parsedWeight >= 0 ? parsedWeight : 0;
        return {
          name: row.name.trim(),
          equipment_type: row.equipment_type,
          sets_count: setsCount,
          rep_min: repMin,
          rep_max: repMax,
          rep_unit: 'reps',
          target_rest_seconds: restSeconds,
          default_weight: defaultWeight,
          coach_note: row.coach_note.trim(),
        };
      });

    if (preparedExercises.length === 0) {
      setTplFormStatus({ type: 'err', text: 'Ajoutez au moins un exercice avec un nom.' });
      return;
    }

    setCreatingTemplate(true);
    setTplFormStatus(null);
    try {
      const created = await api.createCoachTemplate({
        name,
        subtitle: tplSubtitle.trim() || undefined,
        exercises: preparedExercises,
      });
      setTemplates((prev) => [created, ...prev]);
      setSelectedTemplateId((prev) => prev || String(created.id));
      setTplName('');
      setTplSubtitle('');
      setTplExercises([{ ...DEFAULT_EXERCISE_DRAFT }]);
      setTplFormStatus({
        type: 'ok',
        text: `Modèle « ${created.name} » enregistré (${created.exercises.length} exercice${created.exercises.length > 1 ? 's' : ''}).`,
      });
    } catch (err) {
      setTplFormStatus({
        type: 'err',
        text: err instanceof Error ? err.message : 'Impossible de créer ce modèle.',
      });
    } finally {
      setCreatingTemplate(false);
    }
  };

  const handleDeleteTemplate = async (templateId: number) => {
    setDeletingTemplateId(templateId);
    setTemplatesError(null);
    try {
      await api.deleteCoachTemplate(templateId);
      setTemplates((prev) => {
        const next = prev.filter((t) => t.id !== templateId);
        setSelectedTemplateId((curr) =>
          curr === String(templateId) ? (next[0] ? String(next[0].id) : '') : curr
        );
        return next;
      });
    } catch (err) {
      setTemplatesError(err instanceof Error ? err.message : 'Impossible de supprimer ce modèle.');
    } finally {
      setDeletingTemplateId(null);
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

      {/* Top Sub-Tab Switcher: Mes Élèves vs Mes Modèles (Templates) */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-outline bg-surface-container p-1.5">
        <button
          type="button"
          onClick={() => setActiveSubTab('athletes')}
          className={`inline-flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeSubTab === 'athletes'
              ? 'border border-primary/50 bg-primary text-on-primary'
              : 'border border-transparent text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>Mes Élèves</span>
          <span
            className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
              activeSubTab === 'athletes'
                ? 'bg-surface/20 text-on-primary'
                : 'border border-outline bg-surface text-on-surface-variant'
            }`}
          >
            {overview?.athletes_count ?? 0}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('templates')}
          className={`inline-flex flex-1 sm:flex-none items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
            activeSubTab === 'templates'
              ? 'border border-primary/50 bg-primary text-on-primary'
              : 'border border-transparent text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>Mes Modèles (Templates)</span>
          <span
            className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
              activeSubTab === 'templates'
                ? 'bg-surface/20 text-on-primary'
                : 'border border-outline bg-surface text-on-surface-variant'
            }`}
          >
            {templates.length}
          </span>
        </button>
      </div>

      {activeSubTab === 'templates' ? (
        /* ==================== MES MODÈLES (TEMPLATES) TAB ==================== */
        <div className="space-y-4">
          {templatesError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error/50 bg-error-container px-4 py-3 text-sm text-on-error-container">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-error" />
                <span>{templatesError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadTemplates()}
                className="rounded-md border border-error/40 bg-surface px-3 py-1 text-xs font-semibold text-on-surface hover:bg-surface-container-high"
              >
                Réessayer
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
            {/* LEFT (5 cols): Saved Templates List */}
            <section className="lg:col-span-5 rounded-xl border border-outline bg-surface-container overflow-hidden">
              <div className="flex items-center justify-between border-b border-outline px-4 py-3.5">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-primary" />
                  <h2 className="font-headline text-sm font-bold tracking-tight text-on-surface">
                    Modèles enregistrés ({templates.length})
                  </h2>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                  Réutilisables
                </span>
              </div>

              {loadingTemplates ? (
                <div className="p-6 flex items-center gap-3 text-sm text-on-surface-variant">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span>Chargement de vos modèles...</span>
                </div>
              ) : templates.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-outline bg-surface-container-high text-on-surface-variant">
                    <Layers className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="font-headline text-sm font-semibold text-on-surface">
                      Aucun modèle de séance enregistré
                    </p>
                    <p className="text-xs leading-relaxed text-on-surface-variant">
                      Créez vos séances types (Push, Pull, Legs, Full Body…) à droite pour les
                      assigner en 1 clic à n&apos;importe quel élève.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-outline">
                  {templates.map((tpl) => (
                    <div key={tpl.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate font-headline text-sm font-bold text-on-surface">
                              {tpl.name}
                            </p>
                            <span className="rounded-full border border-outline bg-surface px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-primary">
                              {tpl.exercises.length} exercice{tpl.exercises.length > 1 ? 's' : ''}
                            </span>
                          </div>
                          {tpl.subtitle && (
                            <p className="truncate text-xs text-on-surface-variant">{tpl.subtitle}</p>
                          )}
                          <p className="font-mono text-[10px] tabular-nums text-on-surface-variant/80">
                            Créé le {formatShortDate(tpl.created_at)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleDeleteTemplate(tpl.id)}
                          disabled={deletingTemplateId === tpl.id}
                          title="Supprimer ce modèle"
                          aria-label={`Supprimer le modèle ${tpl.name}`}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-outline bg-surface text-on-surface-variant transition-colors hover:border-error/50 hover:text-error disabled:opacity-50"
                        >
                          {deletingTemplateId === tpl.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>

                      {tpl.exercises.length > 0 && (
                        <div className="space-y-1.5 rounded-lg border border-outline bg-surface-container-low p-2.5">
                          {tpl.exercises.map((ex, idx) => (
                            <div
                              key={`${tpl.id}-ex-${idx}`}
                              className="flex flex-col gap-0.5 border-b border-outline/50 pb-1.5 last:border-b-0 last:pb-0"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="truncate font-medium text-on-surface">
                                  {idx + 1}. {ex.name}
                                </span>
                                <span className="shrink-0 font-mono text-[11px] tabular-nums text-on-surface-variant">
                                  {ex.sets_count}×{ex.rep_min}-{ex.rep_max} ·{' '}
                                  <span className="text-primary">{formatKg(ex.default_weight)}</span>
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[10px] text-on-surface-variant">
                                <span>{equipmentLabel(ex.equipment_type)}</span>
                                <span className="font-mono tabular-nums">
                                  Repos {formatRestShort(ex.target_rest_seconds)}
                                </span>
                                {ex.coach_note && (
                                  <span className="truncate text-on-primary-container">
                                    · {ex.coach_note}
                                  </span>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* RIGHT (7 cols): Create New Reusable Template Form */}
            <section className="lg:col-span-7 rounded-xl border border-outline bg-surface-container p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-primary" />
                  <h2 className="font-headline text-sm font-bold text-on-surface">
                    Créer un nouveau modèle réutilisable
                  </h2>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-on-surface-variant">
                  {tplExercises.length} ligne{tplExercises.length > 1 ? 's' : ''}
                </span>
              </div>

              <form onSubmit={(e) => void handleCreateTemplate(e)} className="space-y-4">
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                      Nom du modèle *
                    </span>
                    <input
                      type="text"
                      value={tplName}
                      onChange={(e) => setTplName(e.target.value)}
                      placeholder="Ex. Upper Body Force"
                      required
                      className="w-full rounded-lg border border-outline bg-surface px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                      Sous-titre / Focus
                    </span>
                    <input
                      type="text"
                      value={tplSubtitle}
                      onChange={(e) => setTplSubtitle(e.target.value)}
                      placeholder="Ex. Poussée & Tirage · Hypertrophie"
                      className="w-full rounded-lg border border-outline bg-surface px-3 py-2 text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                    />
                  </label>
                </div>

                {/* Dynamic Exercises List */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-variant">
                      Exercices du modèle
                    </p>
                    <button
                      type="button"
                      onClick={addTplExerciseRow}
                      className="inline-flex items-center gap-1 rounded-md border border-outline bg-surface px-2.5 py-1 text-[11px] font-semibold text-primary transition-colors hover:border-primary/50 hover:bg-surface-container-high"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Ajouter un exercice</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {tplExercises.map((row, idx) => (
                      <div
                        key={`tpl-draft-${idx}`}
                        className="rounded-lg border border-outline bg-surface-container-low p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                            Exercice #{idx + 1}
                          </span>
                          {tplExercises.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeTplExerciseRow(idx)}
                              title="Retirer cette ligne"
                              className="inline-flex h-6 w-6 items-center justify-center rounded border border-outline bg-surface text-on-surface-variant hover:border-error/50 hover:text-error"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                          <label className="sm:col-span-7 space-y-1">
                            <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                              Nom de l&apos;exercice *
                            </span>
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) => updateTplExercise(idx, { name: e.target.value })}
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
                              value={row.equipment_type}
                              onChange={(e) =>
                                updateTplExercise(idx, {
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
                              value={row.sets_count}
                              onChange={(e) => updateTplExercise(idx, { sets_count: e.target.value })}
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
                              value={row.rep_min}
                              onChange={(e) => updateTplExercise(idx, { rep_min: e.target.value })}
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
                              value={row.rep_max}
                              onChange={(e) => updateTplExercise(idx, { rep_max: e.target.value })}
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
                              value={row.target_rest_seconds}
                              onChange={(e) =>
                                updateTplExercise(idx, { target_rest_seconds: e.target.value })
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
                              value={row.default_weight}
                              onChange={(e) =>
                                updateTplExercise(idx, { default_weight: e.target.value })
                              }
                              className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                            />
                          </label>
                        </div>

                        <label className="block space-y-1">
                          <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                            Consigne technique (coach_note)
                          </span>
                          <input
                            type="text"
                            value={row.coach_note}
                            onChange={(e) => updateTplExercise(idx, { coach_note: e.target.value })}
                            placeholder="Ex. Tempo 3-1-1, coudes à 45°, contrôle excentrique"
                            className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                          />
                        </label>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline pt-3">
                  <div className="min-h-[20px]">
                    {tplFormStatus && (
                      <span
                        className={`text-xs font-medium ${
                          tplFormStatus.type === 'ok' ? 'text-secondary' : 'text-error'
                        }`}
                      >
                        {tplFormStatus.text}
                      </span>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={creatingTemplate || !tplName.trim()}
                    className="inline-flex items-center gap-2 rounded-lg border border-primary bg-primary px-4 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-70 disabled:opacity-50"
                  >
                    {creatingTemplate ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    <span>Enregistrer le modèle</span>
                  </button>
                </div>
              </form>
            </section>
          </div>
        </div>
      ) : (
        /* ==================== MES ÉLÈVES TAB ==================== */
        <>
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

                      {/* Alert pills: Inactif > 7j & Ready progressions */}
                      {(athlete.is_inactive_7d || (athlete.ready_progressions_count ?? 0) > 0) && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {athlete.is_inactive_7d && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[10px] font-semibold text-warning">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              <span>
                                Inactif &gt; 7j
                                {typeof athlete.days_since_last_session === 'number'
                                  ? ` (${athlete.days_since_last_session}j)`
                                  : ''}
                              </span>
                            </span>
                          )}
                          {(athlete.ready_progressions_count ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-secondary/40 bg-secondary-container px-2 py-0.5 font-mono text-[10px] font-semibold tabular-nums text-on-secondary-container">
                              <span>
                                ↑ {athlete.ready_progressions_count} prêt
                                {(athlete.ready_progressions_count ?? 0) > 1 ? 's' : ''}
                              </span>
                            </span>
                          )}
                        </div>
                      )}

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

                  {/* Bidirectional Chat Thread */}
                  <div className="border-t border-outline pt-3 space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-variant">
                      Fil d&apos;échanges (Coach ↔ Élève)
                    </p>
                    {detail.feedback.length === 0 ? (
                      <p className="rounded-lg border border-outline bg-surface-container-low px-3 py-2.5 text-xs text-on-surface-variant">
                        Aucun message échangé avec cet élève pour l&apos;instant.
                      </p>
                    ) : (
                      <div className="max-h-64 space-y-2.5 overflow-y-auto pr-1">
                        {[...detail.feedback].reverse().map((note) => {
                          const isAthlete = note.sender_role === 'athlete';
                          return (
                            <div
                              key={note.id}
                              className={`flex flex-col ${isAthlete ? 'items-start' : 'items-end'}`}
                            >
                              <div
                                className={`max-w-[85%] rounded-xl border px-3.5 py-2.5 space-y-1 ${
                                  isAthlete
                                    ? 'rounded-tl-sm border-secondary/40 bg-secondary-container/50 text-on-surface'
                                    : 'rounded-tr-sm border-primary/40 bg-primary-container/70 text-on-surface'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <span
                                    className={`text-[10px] font-semibold uppercase tracking-[0.08em] ${
                                      isAthlete ? 'text-on-secondary-container' : 'text-on-primary-container'
                                    }`}
                                  >
                                    {isAthlete ? detail.athlete.username : 'Vous · Coach'}
                                  </span>
                                  <span className="font-mono text-[10px] tabular-nums text-on-surface-variant">
                                    {formatDateFr(note.created_at)}
                                  </span>
                                </div>
                                <p className="text-xs leading-relaxed text-on-surface whitespace-pre-wrap">
                                  {note.message}
                                </p>
                              </div>
                            </div>
                          );
                        })}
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

                  {/* Quick bar: Assigner un modèle en 1 clic */}
                  <div className="rounded-lg border border-primary/30 bg-surface-container-low p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-primary">
                        <Layers className="h-3.5 w-3.5" />
                        <span>Assigner un modèle en 1 clic</span>
                      </span>
                      {templates.length === 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveSubTab('templates')}
                          className="text-[11px] font-semibold text-primary hover:underline"
                        >
                          Créer un modèle →
                        </button>
                      )}
                    </div>
                    {templates.length === 0 ? (
                      <p className="text-xs text-on-surface-variant">
                        Aucun modèle enregistré pour le moment. Créez vos séances types dans l&apos;onglet{' '}
                        <span className="font-semibold text-on-surface">Mes Modèles (Templates)</span>.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <select
                          value={selectedTemplateId}
                          onChange={(e) => setSelectedTemplateId(e.target.value)}
                          className="flex-1 rounded-lg border border-outline bg-surface px-3 py-2 text-xs text-on-surface focus:border-primary focus:outline-none"
                        >
                          {templates.map((tpl) => (
                            <option key={tpl.id} value={String(tpl.id)}>
                              {tpl.name} ({tpl.exercises.length} exercice{tpl.exercises.length > 1 ? 's' : ''})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => void handleAssignTemplate()}
                          disabled={assigningTemplate || !selectedTemplateId}
                          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-primary bg-primary px-3.5 py-2 text-xs font-semibold text-on-primary transition-colors hover:bg-primary-70 disabled:opacity-50"
                        >
                          {assigningTemplate ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Zap className="h-3.5 w-3.5" />
                          )}
                          <span>Assigner en 1 clic</span>
                        </button>
                      </div>
                    )}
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
                                      {exercises.map((ex) => {
                                        const isEditingThis =
                                          editingExerciseId === ex.id && editExerciseDraft !== null;
                                        return (
                                          <div
                                            key={ex.id}
                                            className="rounded-lg border border-outline bg-surface-container px-3 py-2.5"
                                          >
                                            {isEditingThis ? (
                                              <form
                                                onSubmit={(e) =>
                                                  void handleSaveEditExercise(e, w.id, ex.id)
                                                }
                                                className="space-y-2.5"
                                              >
                                                <div className="flex items-center justify-between gap-2">
                                                  <span className="text-[10px] font-semibold uppercase tracking-[0.1em] text-primary">
                                                    Modifier l&apos;exercice &amp; consigne technique
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={cancelEditExercise}
                                                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-outline bg-surface text-on-surface-variant hover:text-on-surface"
                                                  >
                                                    <X className="h-3.5 w-3.5" />
                                                  </button>
                                                </div>

                                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                                                  <input
                                                    type="text"
                                                    value={editExerciseDraft.name}
                                                    onChange={(e) =>
                                                      setEditExerciseDraft((prev) =>
                                                        prev ? { ...prev, name: e.target.value } : prev
                                                      )
                                                    }
                                                    required
                                                    className="sm:col-span-7 rounded-md border border-outline bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                                                  />
                                                  <select
                                                    value={editExerciseDraft.equipment_type}
                                                    onChange={(e) =>
                                                      setEditExerciseDraft((prev) =>
                                                        prev
                                                          ? {
                                                              ...prev,
                                                              equipment_type: e.target
                                                                .value as EquipmentType,
                                                            }
                                                          : prev
                                                      )
                                                    }
                                                    className="sm:col-span-5 rounded-md border border-outline bg-surface px-2.5 py-1.5 text-xs text-on-surface focus:border-primary focus:outline-none"
                                                  >
                                                    {EQUIPMENT_TYPE_OPTIONS.map((opt) => (
                                                      <option key={opt} value={opt}>
                                                        {equipmentLabel(opt)}
                                                      </option>
                                                    ))}
                                                  </select>
                                                </div>

                                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                                  <input
                                                    type="number"
                                                    min={1}
                                                    max={20}
                                                    value={editExerciseDraft.sets_count}
                                                    onChange={(e) =>
                                                      setEditExerciseDraft((prev) =>
                                                        prev
                                                          ? { ...prev, sets_count: e.target.value }
                                                          : prev
                                                      )
                                                    }
                                                    title="Séries"
                                                    className="rounded-md border border-outline bg-surface px-2 py-1 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                                                  />
                                                  <input
                                                    type="number"
                                                    min={1}
                                                    max={100}
                                                    value={editExerciseDraft.rep_min}
                                                    onChange={(e) =>
                                                      setEditExerciseDraft((prev) =>
                                                        prev
                                                          ? { ...prev, rep_min: e.target.value }
                                                          : prev
                                                      )
                                                    }
                                                    title="Reps min"
                                                    className="rounded-md border border-outline bg-surface px-2 py-1 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                                                  />
                                                  <input
                                                    type="number"
                                                    min={1}
                                                    max={100}
                                                    value={editExerciseDraft.rep_max}
                                                    onChange={(e) =>
                                                      setEditExerciseDraft((prev) =>
                                                        prev
                                                          ? { ...prev, rep_max: e.target.value }
                                                          : prev
                                                      )
                                                    }
                                                    title="Reps max"
                                                    className="rounded-md border border-outline bg-surface px-2 py-1 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                                                  />
                                                  <input
                                                    type="number"
                                                    min={0}
                                                    step={15}
                                                    value={editExerciseDraft.target_rest_seconds}
                                                    onChange={(e) =>
                                                      setEditExerciseDraft((prev) =>
                                                        prev
                                                          ? {
                                                              ...prev,
                                                              target_rest_seconds: e.target.value,
                                                            }
                                                          : prev
                                                      )
                                                    }
                                                    title="Repos (s)"
                                                    className="rounded-md border border-outline bg-surface px-2 py-1 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                                                  />
                                                  <input
                                                    type="number"
                                                    min={0}
                                                    step={0.5}
                                                    value={editExerciseDraft.default_weight}
                                                    onChange={(e) =>
                                                      setEditExerciseDraft((prev) =>
                                                        prev
                                                          ? {
                                                              ...prev,
                                                              default_weight: e.target.value,
                                                            }
                                                          : prev
                                                      )
                                                    }
                                                    title="Charge (kg)"
                                                    className="col-span-2 sm:col-span-1 rounded-md border border-outline bg-surface px-2 py-1 font-mono text-xs tabular-nums text-on-surface focus:border-primary focus:outline-none"
                                                  />
                                                </div>

                                                <label className="block space-y-1">
                                                  <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                                                    Consigne technique (coach_note)
                                                  </span>
                                                  <input
                                                    type="text"
                                                    value={editExerciseDraft.coach_note}
                                                    onChange={(e) =>
                                                      setEditExerciseDraft((prev) =>
                                                        prev
                                                          ? { ...prev, coach_note: e.target.value }
                                                          : prev
                                                      )
                                                    }
                                                    placeholder="Ex. Tempo 3-1-1, coudes à 45°"
                                                    className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                                                  />
                                                </label>

                                                <div className="flex items-center justify-end gap-2">
                                                  <button
                                                    type="button"
                                                    onClick={cancelEditExercise}
                                                    className="rounded-md border border-outline bg-surface px-2.5 py-1 text-xs font-medium text-on-surface-variant hover:text-on-surface"
                                                  >
                                                    Annuler
                                                  </button>
                                                  <button
                                                    type="submit"
                                                    disabled={savingExerciseId === ex.id}
                                                    className="inline-flex items-center gap-1.5 rounded-md border border-primary bg-primary px-3 py-1 text-xs font-semibold text-on-primary hover:bg-primary-70 disabled:opacity-50"
                                                  >
                                                    {savingExerciseId === ex.id ? (
                                                      <Loader2 className="h-3 w-3 animate-spin" />
                                                    ) : (
                                                      <Check className="h-3 w-3" />
                                                    )}
                                                    <span>Enregistrer</span>
                                                  </button>
                                                </div>
                                              </form>
                                            ) : (
                                              <div className="flex items-start justify-between gap-3">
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
                                                  {ex.coach_note && ex.coach_note.trim() !== '' && (
                                                    <p className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary-container/50 px-2 py-0.5 text-[11px] text-on-primary-container">
                                                      <span className="font-semibold text-primary">
                                                        Consigne :
                                                      </span>
                                                      <span>{ex.coach_note}</span>
                                                    </p>
                                                  )}
                                                </div>

                                                <div className="flex shrink-0 items-center gap-1.5">
                                                  <button
                                                    type="button"
                                                    onClick={() => startEditExercise(ex)}
                                                    title="Modifier cet exercice / consigne technique"
                                                    aria-label={`Modifier ${ex.name}`}
                                                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-outline bg-surface text-on-surface-variant transition-colors hover:border-primary/50 hover:text-primary"
                                                  >
                                                    <Pencil className="h-3.5 w-3.5" />
                                                  </button>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      void handleDeleteExercise(w.id, ex.id)
                                                    }
                                                    disabled={deletingExerciseId === ex.id}
                                                    title="Supprimer cet exercice"
                                                    aria-label={`Supprimer ${ex.name}`}
                                                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-outline bg-surface text-on-surface-variant transition-colors hover:border-error/50 hover:text-error disabled:opacity-50"
                                                  >
                                                    {deletingExerciseId === ex.id ? (
                                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                                    ) : (
                                                      <Trash2 className="h-3.5 w-3.5" />
                                                    )}
                                                  </button>
                                                </div>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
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

                                    <label className="block space-y-1">
                                      <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-on-surface-variant">
                                        Consigne technique (optionnelle)
                                      </span>
                                      <input
                                        type="text"
                                        value={draft.coach_note}
                                        onChange={(e) =>
                                          updateExerciseDraft(w.id, {
                                            coach_note: e.target.value,
                                          })
                                        }
                                        placeholder="Ex. Tempo 3-1-1, coudes à 45°"
                                        className="w-full rounded-md border border-outline bg-surface px-2.5 py-1.5 text-xs text-on-surface placeholder:text-on-surface-variant/60 focus:border-primary focus:outline-none"
                                      />
                                    </label>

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
        </>
      )}
    </div>
  );
}
