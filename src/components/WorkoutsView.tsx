import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  CloudUpload,
  Dumbbell,
  Edit3,
  Flame,
  History,
  MessageSquare,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Send,
  SkipForward,
  Square,
  Sun,
  Timer,
  Trash2,
  Volume2,
  VolumeX,
  WifiOff,
  X,
} from 'lucide-react';
import type { CalculatorMode, EquipmentType, MyCoachInfo, Session, SessionSet, Workout, WorkoutExercise } from '../types';
import { api } from '../lib/api';
import { equipmentLabel, formatDateFr, formatDuration, formatKg, formatRestShort } from '../lib/format';
import { EXERCISE_CATALOG, MUSCLE_GROUPS, inferMuscleGroup, type MuscleGroup } from '../lib/exerciseCatalog';
import { enqueueOfflineRequest, isNetworkError, useOfflineSync } from '../lib/offlineQueue';
import type { ShareCardPR } from '../lib/shareCardGenerator';
import { SessionSummaryModal, type SessionSummaryData } from './SessionSummaryModal';

const REST_SOUND_STORAGE_KEY = 'c28_rest_sound_enabled';

function playRestCompleteAlert(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      const playBeep = (startOffset: number, freq: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.18, now + startOffset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + 0.17);
      };
      // Clean short double-beep
      playBeep(0, 880);
      playBeep(0.2, 1174.66);
      window.setTimeout(() => {
        ctx.close().catch(() => {});
      }, 600);
    }
  } catch {
    // Ignore Web Audio restrictions
  }
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    // Ignore vibration errors
  }
}

export interface ActiveRestTimer {
  startedAt: number;
  targetSeconds: number;
  endAt?: number;
  exerciseName: string;
}

interface WorkoutsViewProps {
  workouts: Workout[];
  activeSession: Session | null;
  restTimer: ActiveRestTimer | null;
  myCoach?: MyCoachInfo | null;
  maxWorkouts?: number | null;
  onOpenBilling?: () => void;
  onRefreshWorkouts: () => Promise<void>;
  onSessionChange: (session: Session | null) => void;
  onRestTimerChange: (timer: ActiveRestTimer | null) => void;
  onOpenCalculator: (mode: CalculatorMode, weight: number, exerciseName: string) => void;
  onSessionFinished: () => Promise<void>;
}

const EQUIPMENT_OPTIONS: Array<{ value: EquipmentType; label: string }> = [
  { value: 'barbell', label: 'Barre 155 cm' },
  { value: 'dumbbell_1', label: '1 Haltère' },
  { value: 'dumbbell_2', label: '2 Haltères simultanés' },
  { value: 'kettlebell', label: 'Kettlebell ajustable' },
  { value: 'plate', label: 'Disque libre' },
];

function shortWorkoutPill(w: Workout): string {
  return w.name.length > 26 ? `${w.name.slice(0, 24)}…` : w.name;
}

export const WorkoutsView: React.FC<WorkoutsViewProps> = ({
  workouts,
  activeSession,
  restTimer,
  myCoach,
  maxWorkouts = null,
  onOpenBilling,
  onRefreshWorkouts,
  onSessionChange,
  onRestTimerChange,
  onOpenCalculator,
  onSessionFinished,
}) => {
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<number | null>(workouts[0]?.id ?? null);
  const [editMode, setEditMode] = useState(false);
  const [showAllCoachMsgs, setShowAllCoachMsgs] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [showAddExercise, setShowAddExercise] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showAddWorkout, setShowAddWorkout] = useState(false);
  const [workoutForm, setWorkoutForm] = useState({ name: '', subtitle: '' });
  const [editingExercise, setEditingExercise] = useState<WorkoutExercise | null>(null);
  const [setInputs, setSetInputs] = useState<Record<number, { weight: string; reps: string }>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const [finishedSummary, setFinishedSummary] = useState<SessionSummaryData | null>(null);
  const [restSoundEnabled, setRestSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(REST_SOUND_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const alertedRestKeyRef = useRef<string | null>(null);

  const handleOfflineSynced = useCallback(() => {
    void onRefreshWorkouts();
    void api
      .getActiveSession()
      .then((refreshed) => {
        onSessionChange(refreshed);
      })
      .catch(() => {
        // Ignore if session refresh fails transiently
      });
  }, [onRefreshWorkouts, onSessionChange]);

  const { isOnline, pendingCount, isSyncing, syncNow } = useOfflineSync(handleOfflineSynced);

  const toggleRestSound = () => {
    setRestSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(REST_SOUND_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const [exForm, setExForm] = useState({
    name: '',
    equipment_type: 'barbell' as EquipmentType,
    muscle_group: 'Pectoraux' as MuscleGroup,
    sets_count: 3,
    rep_min: 8,
    rep_max: 12,
    rep_unit: 'reps',
    target_rest_seconds: 90,
    default_weight: 20,
  });

  useEffect(() => {
    if (!selectedWorkoutId && workouts.length > 0) {
      setSelectedWorkoutId(workouts[0].id);
    }
  }, [workouts, selectedWorkoutId]);

  useEffect(() => {
    if (!activeSession && !restTimer) return;
    const syncNowMs = () => setNowMs(Date.now());
    syncNowMs();
    const id = window.setInterval(syncNowMs, 500);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncNowMs();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', syncNowMs);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', syncNowMs);
    };
  }, [activeSession, restTimer]);

  // Wake Lock API: keep screen awake while a session is active
  useEffect(() => {
    let cancelled = false;

    const releaseWakeLock = async () => {
      if (wakeLockRef.current) {
        try {
          await wakeLockRef.current.release();
        } catch {
          // Ignore release errors
        }
        wakeLockRef.current = null;
      }
      if (!cancelled) setWakeLockActive(false);
    };

    const requestWakeLock = async () => {
      if (!activeSession) {
        await releaseWakeLock();
        return;
      }
      try {
        if (typeof navigator !== 'undefined' && navigator.wakeLock?.request) {
          const sentinel = await navigator.wakeLock.request('screen');
          if (cancelled) {
            await sentinel.release().catch(() => {});
            return;
          }
          wakeLockRef.current = sentinel;
          setWakeLockActive(true);
          sentinel.addEventListener('release', () => {
            if (!cancelled) setWakeLockActive(false);
          });
        }
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };

    requestWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && activeSession) {
        requestWakeLock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [activeSession?.id]);

  const currentWorkout = useMemo(() => {
    if (activeSession?.workout_id) {
      return workouts.find((w) => w.id === activeSession.workout_id) || workouts[0] || null;
    }
    return workouts.find((w) => w.id === selectedWorkoutId) || workouts[0] || null;
  }, [workouts, selectedWorkoutId, activeSession]);

  useEffect(() => {
    if (!currentWorkout) return;
    setSetInputs((prev) => {
      const next = { ...prev };
      for (const ex of currentWorkout.exercises) {
        if (!next[ex.id]) {
          next[ex.id] = {
            weight: String(ex.default_weight),
            reps: String(ex.rep_max),
          };
        }
      }
      return next;
    });
  }, [currentWorkout]);

  const sessionElapsedSeconds = activeSession
    ? Math.max(0, Math.floor((nowMs - new Date(activeSession.started_at).getTime()) / 1000))
    : 0;

  const restEndAt = restTimer
    ? restTimer.endAt ?? restTimer.startedAt + restTimer.targetSeconds * 1000
    : 0;
  const restElapsedSeconds = restTimer ? Math.max(0, Math.floor((nowMs - restTimer.startedAt) / 1000)) : 0;
  const restRemainingSeconds = restTimer ? Math.max(0, Math.ceil((restEndAt - nowMs) / 1000)) : 0;
  const restOvertimeSeconds = restTimer && nowMs > restEndAt ? Math.floor((nowMs - restEndAt) / 1000) : 0;
  const restOvertime = restTimer ? nowMs >= restEndAt : false;

  useEffect(() => {
    if (!restTimer) {
      alertedRestKeyRef.current = null;
      return;
    }
    const timerKey = `${restTimer.startedAt}:${restEndAt}`;
    if (nowMs >= restEndAt && alertedRestKeyRef.current !== timerKey) {
      alertedRestKeyRef.current = timerKey;
      if (restSoundEnabled) {
        playRestCompleteAlert();
      }
    }
  }, [restTimer, restEndAt, nowMs, restSoundEnabled]);

  const handleAdjustRestTimer = (deltaSeconds: number) => {
    if (!restTimer) return;
    const now = Date.now();
    const currentEndAt = restTimer.endAt ?? restTimer.startedAt + restTimer.targetSeconds * 1000;
    const baseEnd = deltaSeconds > 0 && currentEndAt < now ? now : currentEndAt;
    const nextEndAt = Math.max(restTimer.startedAt + 5000, baseEnd + deltaSeconds * 1000);
    const nextTargetSeconds = Math.max(5, Math.round((nextEndAt - restTimer.startedAt) / 1000));
    onRestTimerChange({
      ...restTimer,
      targetSeconds: nextTargetSeconds,
      endAt: nextEndAt,
    });
    setNowMs(now);
  };

  const activeSessionAvgRest = useMemo(() => {
    if (!activeSession) return 0;
    const rests = activeSession.sets
      .map((s) => s.actual_rest_seconds)
      .filter((r): r is number => typeof r === 'number' && r > 0);
    if (rests.length === 0) return 0;
    return Math.round(rests.reduce((a, b) => a + b, 0) / rests.length);
  }, [activeSession]);

  const catalogSuggestions = useMemo(() => {
    const q = exForm.name.trim().toLowerCase();
    if (!q) return EXERCISE_CATALOG.slice(0, 6);
    return EXERCISE_CATALOG.filter(
      (item) =>
        item.name.toLowerCase().includes(q) || item.muscle_group.toLowerCase().includes(q)
    ).slice(0, 6);
  }, [exForm.name]);

  const adjustSetInput = (ex: WorkoutExercise, field: 'weight' | 'reps', delta: number) => {
    setSetInputs((prev) => {
      const current = prev[ex.id] || {
        weight: String(ex.default_weight),
        reps: String(ex.rep_max),
      };
      if (field === 'weight') {
        const parsed = parseFloat(current.weight);
        const base = Number.isFinite(parsed) ? parsed : ex.default_weight;
        const nextVal = Math.max(0, Math.round((base + delta) * 2) / 2);
        return { ...prev, [ex.id]: { ...current, weight: String(nextVal) } };
      }
      const parsed = parseInt(current.reps, 10);
      const base = Number.isFinite(parsed) ? parsed : ex.rep_max;
      const nextVal = Math.max(1, base + delta);
      return { ...prev, [ex.id]: { ...current, reps: String(nextVal) } };
    });
  };

  const formatLastSetsRecall = (lastSets: Array<{ weight: number; reps: number }>): string => {
    if (lastSets.length === 0) return '';
    const firstWeight = lastSets[0].weight;
    const sameWeight = lastSets.every((s) => Math.abs(s.weight - firstWeight) < 0.01);
    if (sameWeight) {
      return `${formatKg(firstWeight)} × ${lastSets.map((s) => s.reps).join(' / ')}`;
    }
    return lastSets.map((s) => `${formatKg(s.weight)} × ${s.reps}`).join(' · ');
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = replyText.trim();
    if (!msg || sendingReply) return;
    setSendingReply(true);
    try {
      await api.sendAthleteReply(msg);
      setReplyText('');
      await onRefreshWorkouts();
    } finally {
      setSendingReply(false);
    }
  };

  const handleStartSession = async (workout: Workout) => {
    setBusy(true);
    try {
      const session = await api.startSession({ workout_id: workout.id, workout_name: workout.name });
      onSessionChange(session);
      onRestTimerChange(null);
      setEditMode(false);
    } finally {
      setBusy(false);
    }
  };

  const computeSessionPRs = (session: Session, workout: Workout | null): ShareCardPR[] => {
    if (!workout) return [];
    const prs: ShareCardPR[] = [];
    const bestByExercise = new Map<string, { weight: number; reps: number }>();

    for (const s of session.sets) {
      const current = bestByExercise.get(s.exercise_name);
      if (
        !current ||
        s.weight > current.weight ||
        (s.weight === current.weight && s.reps > current.reps)
      ) {
        bestByExercise.set(s.exercise_name, { weight: s.weight, reps: s.reps });
      }
    }

    for (const ex of workout.exercises) {
      const best = bestByExercise.get(ex.name);
      if (!best || best.weight <= 0) continue;
      const prevMax =
        ex.last_sets && ex.last_sets.length > 0
          ? Math.max(...ex.last_sets.map((ls) => ls.weight))
          : ex.last_weight ?? 0;
      if (prevMax > 0 && best.weight > prevMax) {
        prs.push({
          exerciseName: ex.name,
          value: `${formatKg(best.weight)} × ${best.reps}`,
        });
      }
    }

    return prs.slice(0, 4);
  };

  const handleFinishSession = async () => {
    if (!activeSession) return;
    if (activeSession.sets.length === 0) {
      if (!window.confirm('Aucune série enregistrée. Annuler cette séance ?')) return;
      setBusy(true);
      try {
        try {
          if (!navigator.onLine) {
            throw new TypeError('Offline');
          }
          await api.deleteSession(activeSession.id);
        } catch (err) {
          if (isNetworkError(err)) {
            enqueueOfflineRequest({
              method: 'DELETE',
              url: `/api/sessions/${activeSession.id}`,
              label: `Annulation séance — ${activeSession.workout_name}`,
            });
          } else {
            throw err;
          }
        }
        onSessionChange(null);
        onRestTimerChange(null);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!window.confirm("Terminer et enregistrer cette séance dans l'historique ?")) return;
    setBusy(true);
    try {
      const snapshotWorkoutName = activeSession.workout_name;
      const snapshotDuration = sessionElapsedSeconds;
      const snapshotSetsCount = activeSession.sets.length;
      const snapshotAvgRest = activeSessionAvgRest;
      const snapshotTonnage = activeSession.total_tonnage || 0;
      const sessionPRs = computeSessionPRs(activeSession, currentWorkout);
      const finishedAtIso = new Date().toISOString();

      try {
        if (!navigator.onLine) {
          throw new TypeError('Offline');
        }
        const finished = await api.finishSession(activeSession.id);
        onSessionChange(null);
        onRestTimerChange(null);
        setFinishedSummary({
          workoutName: finished.workout_name || snapshotWorkoutName,
          durationSeconds: finished.duration_seconds || snapshotDuration,
          totalTonnage: finished.total_tonnage ?? snapshotTonnage,
          setsCount: snapshotSetsCount,
          avgRestSeconds: finished.avg_rest_seconds || snapshotAvgRest,
          pointsEstimate: 25,
          date: finished.finished_at || finishedAtIso,
          prs: sessionPRs,
        });
        await onSessionFinished();
      } catch (err) {
        if (isNetworkError(err)) {
          enqueueOfflineRequest({
            method: 'PUT',
            url: `/api/sessions/${activeSession.id}`,
            body: { finish: true },
            label: `Fin de séance — ${snapshotWorkoutName}`,
          });
          onSessionChange(null);
          onRestTimerChange(null);
          setFinishedSummary({
            workoutName: snapshotWorkoutName,
            durationSeconds: snapshotDuration,
            totalTonnage: snapshotTonnage,
            setsCount: snapshotSetsCount,
            avgRestSeconds: snapshotAvgRest,
            pointsEstimate: 25,
            date: finishedAtIso,
            prs: sessionPRs,
          });
        } else {
          throw err;
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleValidateSet = async (ex: WorkoutExercise) => {
    if (!activeSession) return;
    const input = setInputs[ex.id] || { weight: String(ex.default_weight), reps: String(ex.rep_max) };
    const weight = parseFloat(input.weight) || 0;
    const reps = parseInt(input.reps, 10) || 0;
    if (reps <= 0) return;

    const existingSetsForEx = activeSession.sets.filter(
      (s) => s.workout_exercise_id === ex.id || s.exercise_name === ex.name
    );
    const setNumber = existingSetsForEx.length + 1;

    const actualRestSeconds = restTimer
      ? Math.max(1, Math.round((Date.now() - restTimer.startedAt) / 1000))
      : null;

    const setPayload = {
      workout_exercise_id: ex.id,
      exercise_name: ex.name,
      equipment_type: ex.equipment_type,
      set_number: setNumber,
      weight,
      reps,
      target_rest_seconds: ex.target_rest_seconds,
      actual_rest_seconds: actualRestSeconds,
    };

    const startRestTimer = () => {
      const now = Date.now();
      onRestTimerChange({
        startedAt: now,
        targetSeconds: ex.target_rest_seconds,
        endAt: now + ex.target_rest_seconds * 1000,
        exerciseName: ex.name,
      });
    };

    setBusy(true);
    try {
      try {
        if (!navigator.onLine) {
          throw new TypeError('Offline');
        }
        const { set: createdSet, session: updatedSession } = await api.logSet(activeSession.id, setPayload);
        onSessionChange({
          ...updatedSession,
          sets: [...activeSession.sets, createdSet],
        });
        startRestTimer();
      } catch (err) {
        if (isNetworkError(err)) {
          enqueueOfflineRequest({
            method: 'POST',
            url: `/api/sessions/${activeSession.id}/sets`,
            body: setPayload,
            label: `Série ${setNumber} — ${ex.name} (${formatKg(weight)} × ${reps})`,
          });

          const optimisticSet: SessionSet = {
            id: -Date.now(),
            session_id: activeSession.id,
            ...setPayload,
            completed_at: new Date().toISOString(),
          };
          const nextSets = [...activeSession.sets, optimisticSet];
          const nextTonnage = nextSets.reduce((sum, s) => sum + s.weight * s.reps, 0);
          onSessionChange({
            ...activeSession,
            total_tonnage: nextTonnage,
            sets: nextSets,
          });
          startRestTimer();
        } else {
          throw err;
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSet = async (setId: number) => {
    if (!activeSession) return;
    if (setId < 0) {
      const nextSets = activeSession.sets.filter((s) => s.id !== setId);
      const nextTonnage = nextSets.reduce((sum, s) => sum + s.weight * s.reps, 0);
      onSessionChange({
        ...activeSession,
        total_tonnage: nextTonnage,
        sets: nextSets,
      });
      return;
    }

    try {
      if (!navigator.onLine) {
        throw new TypeError('Offline');
      }
      await api.deleteSet(setId);
      const refreshed = await api.getActiveSession();
      onSessionChange(refreshed);
    } catch (err) {
      if (isNetworkError(err)) {
        enqueueOfflineRequest({
          method: 'DELETE',
          url: `/api/session-sets/${setId}`,
          label: `Suppression série #${setId}`,
        });
        const nextSets = activeSession.sets.filter((s) => s.id !== setId);
        const nextTonnage = nextSets.reduce((sum, s) => sum + s.weight * s.reps, 0);
        onSessionChange({
          ...activeSession,
          total_tonnage: nextTonnage,
          sets: nextSets,
        });
      } else {
        throw err;
      }
    }
  };

  const openAddForm = () => {
    setEditingExercise(null);
    setExForm({
      name: '',
      equipment_type: 'barbell',
      muscle_group: 'Pectoraux',
      sets_count: 3,
      rep_min: 8,
      rep_max: 12,
      rep_unit: 'reps',
      target_rest_seconds: 90,
      default_weight: 20,
    });
    setShowSuggestions(false);
    setShowAddExercise(true);
  };

  const openEditForm = (ex: WorkoutExercise) => {
    setEditingExercise(ex);
    setExForm({
      name: ex.name,
      equipment_type: ex.equipment_type,
      muscle_group: inferMuscleGroup(ex.name, ex.muscle_group),
      sets_count: ex.sets_count,
      rep_min: ex.rep_min,
      rep_max: ex.rep_max,
      rep_unit: ex.rep_unit || 'reps',
      target_rest_seconds: ex.target_rest_seconds,
      default_weight: ex.default_weight,
    });
    setShowSuggestions(false);
    setShowAddExercise(true);
  };

  const handleSaveExercise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentWorkout || !exForm.name.trim()) return;
    setBusy(true);
    try {
      if (editingExercise) {
        await api.updateExercise(editingExercise.id, exForm);
      } else {
        await api.addExercise(currentWorkout.id, exForm);
      }
      setShowAddExercise(false);
      await onRefreshWorkouts();
    } finally {
      setBusy(false);
    }
  };

  const handleCreateWorkout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workoutForm.name.trim()) return;
    setBusy(true);
    try {
      const created = await api.createWorkout({
        name: workoutForm.name.trim(),
        subtitle: workoutForm.subtitle.trim(),
      });
      setWorkoutForm({ name: '', subtitle: '' });
      setShowAddWorkout(false);
      await onRefreshWorkouts();
      setSelectedWorkoutId(created.id);
      setEditMode(true);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteWorkout = async (workoutId: number) => {
    if (!window.confirm('Supprimer définitivement cette séance et ses exercices ?')) return;
    setBusy(true);
    try {
      await api.deleteWorkout(workoutId);
      setEditMode(false);
      setSelectedWorkoutId(null);
      await onRefreshWorkouts();
    } finally {
      setBusy(false);
    }
  };

  const handleLoadTemplates = async () => {
    setBusy(true);
    try {
      await api.loadTemplateWorkouts();
      await onRefreshWorkouts();
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteExercise = async (exId: number) => {
    if (!window.confirm('Supprimer cet exercice de la séance ?')) return;
    await api.deleteExercise(exId);
    await onRefreshWorkouts();
  };

  const handleMoveExercise = async (index: number, direction: -1 | 1) => {
    if (!currentWorkout) return;
    const list = [...currentWorkout.exercises];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    [list[index], list[targetIdx]] = [list[targetIdx], list[index]];
    await api.reorderExercises(
      currentWorkout.id,
      list.map((e) => e.id)
    );
    await onRefreshWorkouts();
  };

  const mapToCalculatorMode = (type: EquipmentType): CalculatorMode => {
    if (type === 'barbell' || type === 'dumbbell_1' || type === 'dumbbell_2' || type === 'kettlebell') {
      return type;
    }
    return 'barbell';
  };

  return (
    <div className="flex flex-col gap-4 pb-6">
      {/* Offline Garage Mode Status Banner */}
      {(!isOnline || pendingCount > 0) && (
        <section
          role="status"
          aria-live="polite"
          className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 ${
            !isOnline
              ? 'border-warning/60 bg-warning-container/80 text-on-warning-container'
              : 'border-primary/50 bg-primary-container/80 text-on-primary-container'
          }`}
        >
          <div className="flex min-w-0 items-start gap-2.5">
            {!isOnline ? (
              <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            ) : (
              <CloudUpload className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            )}
            <div className="min-w-0 text-xs leading-snug">
              {!isOnline ? (
                <p className="font-body font-medium">
                  Mode hors-ligne (Garage) — tes séries sont sauvegardées localement et seront synchronisées dès le
                  retour du réseau.
                  {pendingCount > 0 && (
                    <span className="ml-1.5 inline-flex items-center rounded-full border border-warning/40 bg-surface/60 px-2 py-0.5 font-mono text-[10px] font-bold tabular-nums">
                      {pendingCount} en attente
                    </span>
                  )}
                </p>
              ) : (
                <p className="font-body font-medium">
                  Synchronisation de {pendingCount} {pendingCount > 1 ? 'actions' : 'action'} en attente...
                </p>
              )}
            </div>
          </div>

          {isOnline && pendingCount > 0 && (
            <button
              type="button"
              onClick={() => void syncNow()}
              disabled={isSyncing}
              className="inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 font-label text-xs font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Synchroniser</span>
            </button>
          )}
        </section>
      )}

      {/* Coach Messages Card (Bidirectional Coach Chat — Mobile PWA & PC) */}
      {myCoach?.coach && (
        <section className="rounded-2xl border border-secondary/40 bg-secondary-container/40 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 shrink-0 text-secondary" />
              <span className="font-headline text-xs font-bold tracking-wider text-on-secondary-container uppercase">
                Consignes de votre coach ({myCoach.coach.username})
              </span>
            </div>
            {myCoach.feedback.length > 2 && (
              <button
                type="button"
                onClick={() => setShowAllCoachMsgs((v) => !v)}
                className="font-label text-[11px] font-semibold text-secondary hover:underline"
              >
                {showAllCoachMsgs ? 'Réduire' : `Voir tout (${myCoach.feedback.length})`}
              </button>
            )}
          </div>

          {myCoach.feedback.length > 0 ? (
            <div className="mt-2.5 flex flex-col gap-1.5">
              {(showAllCoachMsgs ? myCoach.feedback : myCoach.feedback.slice(0, 2))
                .slice()
                .reverse()
                .map((fb) => {
                  const isAthlete = fb.sender_role === 'athlete';
                  return (
                    <div
                      key={fb.id}
                      className={`flex flex-col ${isAthlete ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[88%] rounded-xl border px-3 py-2 text-xs ${
                          isAthlete
                            ? 'border-primary/40 bg-primary-container/70 text-on-surface'
                            : 'border-secondary/25 bg-surface/80 text-on-surface'
                        }`}
                      >
                        <p className="leading-relaxed">{fb.message}</p>
                        <span
                          className={`mt-1 block font-mono text-[10px] ${
                            isAthlete ? 'text-right text-on-primary-container/80' : 'text-on-surface-variant'
                          }`}
                        >
                          {isAthlete ? 'Vous · ' : `${myCoach.coach?.username || 'Coach'} · `}
                          {formatDateFr(fb.created_at)}
                        </span>
                      </div>
                    </div>
                  );
                })}
            </div>
          ) : (
            <p className="mt-2 font-body text-xs text-on-surface-variant">
              Aucune consigne pour le moment. Envoyez un message à votre coach ci-dessous.
            </p>
          )}

          {/* Compact Inline Athlete Reply Input */}
          <form onSubmit={handleSendReply} className="mt-2.5 flex items-center gap-1.5">
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Répondre à votre coach..."
              maxLength={400}
              className="h-9 flex-1 rounded-xl border border-outline bg-surface px-3 font-body text-xs text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              disabled={sendingReply || !replyText.trim()}
              aria-label="Envoyer la réponse"
              className="inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-xl bg-primary px-3 font-label text-xs font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </section>
      )}

      {/* ACTIVE SESSION: Sticky Rest Timer Banner + Compact Session Bar (Stitch design) */}
      {activeSession && (
        <div className="sticky top-[62px] z-20 flex flex-col gap-2 bg-surface pb-1">
          {/* Session Status Bar */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-outline bg-surface-container px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="h-2 w-2 shrink-0 rounded-full bg-secondary" />
                <span className="truncate font-headline text-sm font-bold text-on-surface">
                  {activeSession.workout_name}
                </span>
                {wakeLockActive && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-secondary/40 bg-secondary-container px-2 py-0.5 font-label text-[10px] font-semibold text-on-secondary-container">
                    <Sun className="h-2.5 w-2.5 text-secondary" />
                    Écran actif
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2.5 font-mono text-xs text-on-surface-variant tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3 text-secondary" />
                  {formatDuration(sessionElapsedSeconds)}
                </span>
                <span>Moy. {formatRestShort(activeSessionAvgRest)}</span>
                <span className="text-primary">{Math.round(activeSession.total_tonnage || 0)} kg</span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleFinishSession}
              disabled={busy}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-secondary px-3 font-label text-xs font-bold text-on-secondary transition active:scale-95"
            >
              <Square className="h-3 w-3 fill-current" />
              Terminer
            </button>
          </div>

          {/* Sticky Floating Rest Timer Banner (Timestamp-accurate + -15s/+15s + Sound/Vibration toggle) */}
          {restTimer && (
            <section
              aria-label="Chronomètre de repos"
              className={`flex flex-col gap-2.5 rounded-2xl border p-3.5 ${
                restOvertime
                  ? 'border-warning bg-warning-container'
                  : 'border-primary bg-primary-container'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <div
                    className={`flex items-center gap-1.5 font-label text-xs font-semibold ${
                      restOvertime ? 'text-on-warning-container' : 'text-on-primary-container'
                    }`}
                  >
                    <Timer className="h-4 w-4" />
                    <span>
                      {restOvertime
                        ? `Repos terminé (+${restOvertimeSeconds}s)`
                        : 'Repos restant :'}
                    </span>
                  </div>
                  <div className="font-mono text-2xl font-bold tracking-tight text-on-surface tabular-nums">
                    {restOvertime ? `+${formatDuration(restOvertimeSeconds)}` : formatDuration(restRemainingSeconds)}{' '}
                    <span className="text-sm font-semibold text-on-surface-variant">
                      ({formatDuration(restElapsedSeconds)} / {formatDuration(restTimer.targetSeconds)})
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold text-on-primary-container tabular-nums">
                    Moy. séance : {formatRestShort(activeSessionAvgRest)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={toggleRestSound}
                  aria-pressed={restSoundEnabled}
                  aria-label={restSoundEnabled ? 'Désactiver le son et la vibration' : 'Activer le son et la vibration'}
                  title={restSoundEnabled ? 'Son & vibration activés' : 'Son & vibration coupés'}
                  className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border px-2.5 font-label text-[11px] font-semibold transition active:scale-95 ${
                    restSoundEnabled
                      ? 'border-primary/40 bg-surface/70 text-on-surface'
                      : 'border-outline bg-surface/40 text-on-surface-variant'
                  }`}
                >
                  {restSoundEnabled ? (
                    <Volume2 className="h-3.5 w-3.5 text-primary" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5 text-on-surface-variant" />
                  )}
                  <span>{restSoundEnabled ? 'Son ON' : 'Muet'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAdjustRestTimer(-15)}
                  aria-label="Retirer 15 secondes de repos"
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-outline bg-surface/75 px-3 font-mono text-xs font-bold text-on-surface transition hover:border-primary active:scale-95"
                >
                  -15s
                </button>
                <button
                  type="button"
                  onClick={() => handleAdjustRestTimer(15)}
                  aria-label="Ajouter 15 secondes de repos"
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-outline bg-surface/75 px-3 font-mono text-xs font-bold text-on-surface transition hover:border-primary active:scale-95"
                >
                  +15s
                </button>
                <button
                  type="button"
                  onClick={() => onRestTimerChange(null)}
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1 rounded-xl bg-primary px-3.5 font-label text-xs font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95"
                >
                  <span>Passer</span>
                  <SkipForward className="h-4 w-4" />
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* NON-ACTIVE: Empty state or Workout Selector Pills & Header Card */}
      {!activeSession && workouts.length === 0 && (
        <section className="flex flex-col items-center gap-4 rounded-2xl border border-outline bg-surface-container px-5 py-10 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/40 bg-primary-container text-primary">
            <Dumbbell className="h-7 w-7" />
          </div>
          <div className="space-y-1">
            <h2 className="font-headline text-lg font-bold text-on-surface">Aucune séance configurée</h2>
            <p className="font-body text-xs text-on-surface-variant">
              Créez votre première séance sur mesure avec vos exercices, ou importez un programme exemple pour démarrer.
            </p>
          </div>
          <div className="flex w-full flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowAddWorkout(true)}
              disabled={busy}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Créer ma première séance
            </button>
            <button
              type="button"
              onClick={handleLoadTemplates}
              disabled={busy}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-outline bg-surface-container-high px-4 font-label text-xs font-semibold text-on-surface-variant transition hover:border-outline-variant hover:text-on-surface active:scale-95"
            >
              Importer un programme exemple (3 séances)
            </button>
          </div>
        </section>
      )}

      {!activeSession && workouts.length > 0 && (
        <>
          <section
            aria-label="Sélection de séance"
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
            className="no-scrollbar flex items-center gap-2 overflow-x-auto scroll-smooth pb-0.5 select-none"
          >
            {workouts.map((w) => {
              const active = currentWorkout?.id === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedWorkoutId(w.id)}
                  className={`min-h-[40px] shrink-0 rounded-full border px-3.5 py-2 font-label text-xs font-semibold transition-colors duration-150 ${
                    active
                      ? 'border-primary bg-primary-container text-on-primary-container'
                      : 'border-outline bg-surface-container text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
                  }`}
                >
                  {shortWorkoutPill(w)}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                if (maxWorkouts !== null && workouts.length >= maxWorkouts) {
                  if (onOpenBilling) {
                    onOpenBilling();
                  } else {
                    window.alert(
                      `Limite de ${maxWorkouts} séances atteinte sur le plan Gratuit. Passez Athlète Pro pour des séances illimitées.`
                    );
                  }
                  return;
                }
                setShowAddWorkout(true);
              }}
              aria-label="Nouvelle séance"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-full border border-dashed border-outline-variant bg-surface-container px-3 py-2 font-label text-xs font-semibold text-primary transition hover:border-primary active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>
                {maxWorkouts !== null && workouts.length >= maxWorkouts
                  ? `Limite (${workouts.length}/${maxWorkouts}) · Pro`
                  : 'Nouvelle'}
              </span>
            </button>
          </section>

          {currentWorkout && (
            <article className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-4">
              <header className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <h2 className="font-headline text-xl font-bold tracking-tight text-on-surface text-balance">
                    {currentWorkout.name}
                  </h2>
                  {currentWorkout.subtitle && (
                    <p className="font-body text-sm text-on-surface-variant">{currentWorkout.subtitle}</p>
                  )}
                </div>
                <span className="inline-flex shrink-0 items-center rounded-full border border-outline bg-surface-container-high px-2.5 py-1 font-mono text-xs font-semibold text-on-surface-variant tabular-nums">
                  {currentWorkout.exercises.length} exos
                </span>
              </header>

              <footer className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditMode((v) => !v)}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-4 font-label text-sm font-semibold transition-colors duration-150 active:scale-95 ${
                    editMode
                      ? 'border-primary bg-primary-container text-on-primary-container'
                      : 'border-outline bg-surface-container-high text-on-surface hover:border-outline-variant'
                  }`}
                >
                  <Edit3 className="h-4 w-4" />
                  <span>{editMode ? 'Terminer' : 'Éditer'}</span>
                </button>
                {editMode ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteWorkout(currentWorkout.id)}
                    disabled={busy}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-error/40 bg-error-container px-4 font-label text-sm font-semibold text-on-error-container transition active:scale-95"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Supprimer la séance</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleStartSession(currentWorkout)}
                    disabled={busy || currentWorkout.exercises.length === 0}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition-colors duration-150 hover:bg-primary-70 active:scale-95 disabled:opacity-40"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    <span>Démarrer</span>
                  </button>
                )}
              </footer>
            </article>
          )}
        </>
      )}

      {/* Exercises List */}
      {currentWorkout && (
        <section aria-label="Liste des exercices" className="flex flex-col gap-2.5">
          {currentWorkout.exercises.map((ex, idx) => {
            const loggedSets = activeSession
              ? activeSession.sets.filter((s) => s.workout_exercise_id === ex.id || s.exercise_name === ex.name)
              : [];
            const input = setInputs[ex.id] || {
              weight: String(ex.default_weight),
              reps: String(ex.rep_max),
            };
            const isDone = activeSession ? loggedSets.length >= ex.sets_count : false;
            const repLabel =
              ex.rep_min === ex.rep_max
                ? `${ex.rep_max} ${ex.rep_unit || 'reps'}`
                : `${ex.rep_min}-${ex.rep_max} ${ex.rep_unit || 'reps'}`;

            return (
              <article
                key={ex.id}
                className={`flex flex-col gap-3 rounded-2xl border p-4 transition-colors duration-150 ${
                  isDone
                    ? 'border-secondary/40 bg-secondary-container/40'
                    : 'border-outline bg-surface-container'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-1 flex-col gap-2">
                    <div className="flex items-center gap-1.5">
                      <h3 className="font-title text-base font-semibold text-on-surface">{ex.name}</h3>
                      {isDone && <CheckCircle2 className="h-4 w-4 shrink-0 text-secondary" />}
                    </div>

                    {/* Stitch Pill Metadata */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-full border border-outline bg-surface-container-high px-2.5 py-1 font-mono text-xs font-semibold text-on-surface-variant tabular-nums">
                        {ex.sets_count} × {repLabel}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-outline bg-surface-container-high px-2.5 py-1 font-mono text-xs font-semibold text-on-surface-variant tabular-nums">
                        Repos {formatRestShort(ex.target_rest_seconds)}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-outline bg-surface-container-high px-2.5 py-1 font-label text-xs font-semibold text-on-surface-variant">
                        {equipmentLabel(ex.equipment_type)}
                      </span>
                      <span className="inline-flex items-center rounded-full border border-primary/40 bg-primary-container px-2.5 py-1 font-mono text-xs font-semibold text-on-primary-container tabular-nums">
                        {formatKg(ex.default_weight)}
                      </span>
                    </div>

                    {/* Double Progression Emerald Pill */}
                    {ex.ready_to_progress && (
                      <div>
                        <span className="inline-flex items-center gap-1 rounded-full border border-secondary/40 bg-secondary-container px-2.5 py-1 font-label text-xs font-semibold text-on-secondary-container">
                          ↑ Prêt à monter (+1 kg ou +2 kg)
                        </span>
                      </div>
                    )}

                    {/* Last-Session Recall */}
                    {ex.last_sets && ex.last_sets.length > 0 && (
                      <div className="flex items-center gap-1.5 font-mono text-[11px] text-on-surface-variant tabular-nums">
                        <History className="h-3 w-3 shrink-0 text-on-surface-variant" />
                        <span>Dernière fois : {formatLastSetsRecall(ex.last_sets)}</span>
                      </div>
                    )}

                    {/* Coach Note per Exercise */}
                    {ex.coach_note && ex.coach_note.trim().length > 0 && (
                      <div className="rounded-xl border border-secondary/40 bg-secondary-container/70 px-2.5 py-1.5 text-xs text-on-secondary-container">
                        <span className="font-label font-bold text-secondary">Consigne coach : </span>
                        <span className="font-body leading-snug">{ex.coach_note.trim()}</span>
                      </div>
                    )}
                  </div>

                  {/* Direct Calculator Button */}
                  {!editMode && ex.equipment_type !== 'plate' && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenCalculator(
                          mapToCalculatorMode(ex.equipment_type),
                          parseFloat(input.weight) || ex.default_weight,
                          ex.name
                        )
                      }
                      aria-label={`Calculer les disques pour ${ex.name}`}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-outline bg-surface-container-high text-primary transition-colors duration-150 hover:border-primary active:scale-95"
                    >
                      <Calculator className="h-5 w-5" />
                    </button>
                  )}

                  {/* Edit Controls */}
                  {editMode && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMoveExercise(idx, -1)}
                        disabled={idx === 0}
                        className="rounded-lg border border-outline bg-surface-container-high p-2 text-on-surface-variant disabled:opacity-30"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveExercise(idx, 1)}
                        disabled={idx === currentWorkout.exercises.length - 1}
                        className="rounded-lg border border-outline bg-surface-container-high p-2 text-on-surface-variant disabled:opacity-30"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditForm(ex)}
                        className="rounded-lg border border-outline bg-surface-container-high p-2 text-primary"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExercise(ex.id)}
                        className="rounded-lg border border-outline bg-surface-container-high p-2 text-error"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Active Session Set Tracking Table (Stitch style) */}
                {activeSession && (
                  <div className="flex flex-col gap-2 pt-1">
                    {/* Completed Sets in Emerald */}
                    {loggedSets.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-secondary/30 bg-secondary-container p-2.5"
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-secondary text-on-secondary">
                            <Check className="h-4 w-4 stroke-[3]" />
                          </span>
                          <span className="font-label text-sm font-semibold text-on-surface">
                            Série {s.set_number}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-on-secondary-container tabular-nums">
                            {formatKg(s.weight)} × {s.reps}
                          </span>
                          {s.actual_rest_seconds != null && (
                            <span className="rounded-md bg-surface/60 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-on-surface-variant tabular-nums">
                              {formatRestShort(s.actual_rest_seconds)}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteSet(s.id)}
                            aria-label="Supprimer la série"
                            className="p-1 text-on-surface-variant hover:text-error"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}

                    {/* Next Active Set Card (Stitch border-primary box + tactile −/+ steppers) */}
                    <div className="flex flex-col gap-2.5 rounded-xl border border-primary bg-surface-container-high p-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-primary bg-primary-container font-mono text-xs font-bold text-on-primary-container tabular-nums">
                            {loggedSets.length + 1}
                          </span>
                          <span className="font-label text-sm font-semibold text-on-surface">
                            Série {loggedSets.length + 1}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                          ±0,5 kg · ±1 rep
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        {/* Weight Stepper */}
                        <div className="flex items-center justify-between gap-1 rounded-xl border border-outline bg-surface p-1">
                          <button
                            type="button"
                            onClick={() => adjustSetInput(ex, 'weight', -0.5)}
                            aria-label="Diminuer la charge de 0,5 kg"
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-outline bg-surface-container-high text-on-surface transition hover:border-primary active:scale-95"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <div className="flex min-w-0 flex-1 items-center justify-center gap-0.5">
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.5"
                              aria-label="Charge en kg"
                              value={input.weight}
                              onChange={(e) =>
                                setSetInputs((prev) => ({
                                  ...prev,
                                  [ex.id]: { ...input, weight: e.target.value },
                                }))
                              }
                              className="h-9 w-14 bg-transparent text-center font-mono text-sm font-bold text-on-surface tabular-nums focus:outline-none"
                            />
                            <span className="font-mono text-[11px] text-on-surface-variant">kg</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => adjustSetInput(ex, 'weight', 0.5)}
                            aria-label="Augmenter la charge de 0,5 kg"
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-outline bg-surface-container-high text-on-surface transition hover:border-primary active:scale-95"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Reps Stepper */}
                        <div className="flex items-center justify-between gap-1 rounded-xl border border-outline bg-surface p-1">
                          <button
                            type="button"
                            onClick={() => adjustSetInput(ex, 'reps', -1)}
                            aria-label="Diminuer les répétitions de 1"
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-outline bg-surface-container-high text-on-surface transition hover:border-primary active:scale-95"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <div className="flex min-w-0 flex-1 items-center justify-center gap-0.5">
                            <input
                              type="number"
                              inputMode="numeric"
                              aria-label="Répétitions"
                              value={input.reps}
                              onChange={(e) =>
                                setSetInputs((prev) => ({
                                  ...prev,
                                  [ex.id]: { ...input, reps: e.target.value },
                                }))
                              }
                              className="h-9 w-12 bg-transparent text-center font-mono text-sm font-bold text-on-surface tabular-nums focus:outline-none"
                            />
                            <span className="font-mono text-[11px] text-on-surface-variant">reps</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => adjustSetInput(ex, 'reps', 1)}
                            aria-label="Augmenter les répétitions de 1"
                            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-outline bg-surface-container-high text-on-surface transition hover:border-primary active:scale-95"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleValidateSet(ex)}
                        disabled={busy}
                        className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition-colors duration-150 hover:bg-primary-70 active:scale-95 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Valider la série</span>
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}

          {editMode && (
            <button
              type="button"
              onClick={openAddForm}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-outline-variant bg-surface-container font-label text-sm font-semibold text-primary transition hover:border-primary active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Ajouter un exercice
            </button>
          )}
        </section>
      )}

      {/* Modal Create Workout */}
      {showAddWorkout && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-4 sm:items-center">
          <form
            onSubmit={handleCreateWorkout}
            className="w-full max-w-md space-y-3.5 rounded-2xl border border-outline bg-surface-container p-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-headline text-base font-bold text-on-surface">
                <Dumbbell className="h-5 w-5 text-primary" />
                Nouvelle séance
              </h3>
              <button
                type="button"
                onClick={() => setShowAddWorkout(false)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                Nom de la séance
              </label>
              <input
                required
                value={workoutForm.name}
                onChange={(e) => setWorkoutForm({ ...workoutForm, name: e.target.value })}
                placeholder="Ex: Push — Pectoraux & Épaules"
                className="h-11 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                Sous-titre (optionnel)
              </label>
              <input
                value={workoutForm.subtitle}
                onChange={(e) => setWorkoutForm({ ...workoutForm, subtitle: e.target.value })}
                placeholder="Ex: Force & Hypertrophie"
                className="h-11 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-label text-sm font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Créer la séance
            </button>
          </form>
        </div>
      )}

      {/* Modal Add/Edit Exercise */}
      {showAddExercise && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-4 sm:items-center">
          <form
            onSubmit={handleSaveExercise}
            className="w-full max-w-md space-y-3.5 rounded-2xl border border-outline bg-surface-container p-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-headline text-base font-bold text-on-surface">
                <Dumbbell className="h-5 w-5 text-primary" />
                {editingExercise ? "Modifier l'exercice" : 'Nouvel exercice'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddExercise(false)}
                className="text-on-surface-variant hover:text-on-surface"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="relative">
              <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                Nom de l'exercice
              </label>
              <input
                required
                value={exForm.name}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => window.setTimeout(() => setShowSuggestions(false), 150)}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setExForm((prev) => ({
                    ...prev,
                    name: nextName,
                    muscle_group: nextName.trim() ? inferMuscleGroup(nextName) : prev.muscle_group,
                  }));
                  setShowSuggestions(true);
                }}
                placeholder="Ex: Développé couché barre"
                className="h-11 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-on-surface focus:border-primary focus:outline-none"
              />
              {showSuggestions && catalogSuggestions.length > 0 && (
                <div className="absolute right-0 left-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-outline-variant bg-surface-container-high p-1">
                  {catalogSuggestions.map((item) => (
                    <button
                      key={item.name}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setExForm((prev) => ({
                          ...prev,
                          name: item.name,
                          equipment_type: item.default_equipment,
                          muscle_group: item.muscle_group,
                        }));
                        setShowSuggestions(false);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-surface-container"
                    >
                      <span className="truncate font-medium text-on-surface">{item.name}</span>
                      <span className="shrink-0 rounded-full border border-outline bg-surface px-2 py-0.5 font-label text-[10px] font-semibold text-primary">
                        {item.muscle_group}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                Groupe musculaire
              </label>
              <select
                value={exForm.muscle_group}
                onChange={(e) => setExForm({ ...exForm, muscle_group: e.target.value as MuscleGroup })}
                className="h-11 w-full rounded-xl border border-outline bg-surface px-2.5 text-sm text-on-surface focus:border-primary focus:outline-none"
              >
                {MUSCLE_GROUPS.map((group) => (
                  <option key={group} value={group}>
                    {group}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">Agrès</label>
                <select
                  value={exForm.equipment_type}
                  onChange={(e) => setExForm({ ...exForm, equipment_type: e.target.value as EquipmentType })}
                  className="h-11 w-full rounded-xl border border-outline bg-surface px-2.5 text-sm text-on-surface focus:border-primary focus:outline-none"
                >
                  {EQUIPMENT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                  Charge départ (kg)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={exForm.default_weight}
                  onChange={(e) => setExForm({ ...exForm, default_weight: parseFloat(e.target.value) || 0 })}
                  className="h-11 w-full rounded-xl border border-outline bg-surface px-3 font-mono text-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">Séries</label>
                <input
                  type="number"
                  min={1}
                  value={exForm.sets_count}
                  onChange={(e) => setExForm({ ...exForm, sets_count: parseInt(e.target.value, 10) || 1 })}
                  className="h-11 w-full rounded-xl border border-outline bg-surface px-3 font-mono text-sm text-on-surface"
                />
              </div>
              <div>
                <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">Reps min</label>
                <input
                  type="number"
                  min={1}
                  value={exForm.rep_min}
                  onChange={(e) => setExForm({ ...exForm, rep_min: parseInt(e.target.value, 10) || 1 })}
                  className="h-11 w-full rounded-xl border border-outline bg-surface px-3 font-mono text-sm text-on-surface"
                />
              </div>
              <div>
                <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">Reps max</label>
                <input
                  type="number"
                  min={1}
                  value={exForm.rep_max}
                  onChange={(e) => setExForm({ ...exForm, rep_max: parseInt(e.target.value, 10) || 1 })}
                  className="h-11 w-full rounded-xl border border-outline bg-surface px-3 font-mono text-sm text-on-surface"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                  Repos cible (sec)
                </label>
                <input
                  type="number"
                  step={5}
                  min={15}
                  value={exForm.target_rest_seconds}
                  onChange={(e) => setExForm({ ...exForm, target_rest_seconds: parseInt(e.target.value, 10) || 60 })}
                  className="h-11 w-full rounded-xl border border-outline bg-surface px-3 font-mono text-sm text-on-surface"
                />
              </div>
              <div>
                <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">Unité</label>
                <input
                  value={exForm.rep_unit}
                  onChange={(e) => setExForm({ ...exForm, rep_unit: e.target.value })}
                  placeholder="reps, reps/bras..."
                  className="h-11 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-on-surface"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary font-label text-sm font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95"
            >
              <Flame className="h-4 w-4" />
              Enregistrer
            </button>
          </form>
        </div>
      )}

      {/* Celebratory Session Summary Modal */}
      {finishedSummary && (
        <SessionSummaryModal summary={finishedSummary} onClose={() => setFinishedSummary(null)} />
      )}
    </div>
  );
};
