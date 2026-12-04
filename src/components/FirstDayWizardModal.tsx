import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Dumbbell,
  Layers,
  Loader2,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { formatKg, formatNumberFr, formatRestShort } from '../lib/format';
import { STARTER_PROGRAMS, type StarterProgram } from '../lib/starterPrograms';
import type { EquipmentItem } from '../types';

export interface FirstDayWizardModalProps {
  open: boolean;
  username: string;
  onClose: () => void;
  onCompleted: () => void | Promise<void>;
}

export function getOnboardingDoneKey(userId: number): string {
  return `mon_homegym_onboarding_done_${userId}`;
}

type GearPresetId = 'domyos-28' | 'olympic-50' | 'dumbbells-only';

interface PlateSpec {
  weight: number;
  quantity: number;
  color: string;
}

interface GearPreset {
  id: GearPresetId;
  title: string;
  subtitle: string;
  badge: string;
  defaultBarWeight: number;
  barName: string;
  barWarning: number | null;
  barDanger: number | null;
  barNotes: string;
  dumbbellWeight: number;
  plates: PlateSpec[];
}

const GEAR_PRESETS: GearPreset[] = [
  {
    id: 'domyos-28',
    title: 'HomeGym 28 mm (Decathlon / Domyos)',
    subtitle: 'Barre 7,5 kg ou 10 kg · Disques fonte 20 / 10 / 5 / 2 / 1 / 0,5 kg',
    badge: 'Le plus courant',
    defaultBarWeight: 7.5,
    barName: 'Barre longue 28 mm',
    barWarning: 100,
    barDanger: 160,
    barNotes: 'Configuré pour barre standard 28 mm (Decathlon / Domyos)',
    dumbbellWeight: 2,
    plates: [
      { weight: 20, quantity: 2, color: '#3B82F6' },
      { weight: 10, quantity: 2, color: '#10B981' },
      { weight: 5, quantity: 4, color: '#F97316' },
      { weight: 2, quantity: 4, color: '#71717A' },
      { weight: 1, quantity: 4, color: '#A855F7' },
      { weight: 0.5, quantity: 4, color: '#D4D4D8' },
    ],
  },
  {
    id: 'olympic-50',
    title: 'HomeGym Olympique 50 mm',
    subtitle: 'Barre 20 kg · Disques 25 / 20 / 15 / 10 / 5 / 2,5 / 1,25 kg',
    badge: 'Standard salle',
    defaultBarWeight: 20,
    barName: 'Barre Olympique 50 mm',
    barWarning: 160,
    barDanger: 250,
    barNotes: 'Configuré pour barre olympique 50 mm (20 kg)',
    dumbbellWeight: 2.5,
    plates: [
      { weight: 25, quantity: 2, color: '#EF4444' },
      { weight: 20, quantity: 2, color: '#3B82F6' },
      { weight: 15, quantity: 2, color: '#F59E0B' },
      { weight: 10, quantity: 2, color: '#10B981' },
      { weight: 5, quantity: 4, color: '#F97316' },
      { weight: 2.5, quantity: 4, color: '#71717A' },
      { weight: 1.25, quantity: 4, color: '#D4D4D8' },
    ],
  },
  {
    id: 'dumbbells-only',
    title: 'Haltères uniquement',
    subtitle: 'Haltères 2 kg à vide · Petits disques 5 / 2 / 1 / 0,5 kg',
    badge: 'Compact',
    defaultBarWeight: 2,
    barName: 'Barre courte / Haltère',
    barWarning: null,
    barDanger: null,
    barNotes: 'Configuration compacte orientée haltères ajustables',
    dumbbellWeight: 2,
    plates: [
      { weight: 5, quantity: 4, color: '#F97316' },
      { weight: 2, quantity: 8, color: '#71717A' },
      { weight: 1, quantity: 8, color: '#A855F7' },
      { weight: 0.5, quantity: 4, color: '#D4D4D8' },
    ],
  },
];

const BAR_WEIGHT_OPTIONS = [7.5, 10, 20];

export const FirstDayWizardModal: React.FC<FirstDayWizardModalProps> = ({
  open,
  username,
  onClose,
  onCompleted,
}) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedPresetId, setSelectedPresetId] = useState<GearPresetId>('domyos-28');
  const [barWeight, setBarWeight] = useState<number>(7.5);
  const [savingGear, setSavingGear] = useState(false);

  const [selectedProgramId, setSelectedProgramId] = useState<StarterProgram['id']>('full-body');
  const [expandedProgramId, setExpandedProgramId] = useState<StarterProgram['id'] | null>('full-body');
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isBusy = savingGear || importing;

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setErrorMsg(null);
    setImportProgress(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, isBusy, onClose]);

  const selectedPreset = useMemo(
    () => GEAR_PRESETS.find((p) => p.id === selectedPresetId) || GEAR_PRESETS[0],
    [selectedPresetId]
  );

  const selectedProgram = useMemo(
    () => STARTER_PROGRAMS.find((p) => p.id === selectedProgramId) || STARTER_PROGRAMS[0],
    [selectedProgramId]
  );

  const totalPlateStockKg = useMemo(
    () => selectedPreset.plates.reduce((sum, p) => sum + p.weight * p.quantity, 0),
    [selectedPreset]
  );

  const weightChoices = useMemo(() => {
    if (selectedPresetId === 'dumbbells-only') {
      return [2, ...BAR_WEIGHT_OPTIONS];
    }
    return BAR_WEIGHT_OPTIONS;
  }, [selectedPresetId]);

  if (!open) return null;

  const handleSelectPreset = (preset: GearPreset) => {
    setSelectedPresetId(preset.id);
    setBarWeight(preset.defaultBarWeight);
    setErrorMsg(null);
  };

  const upsertEquipmentItem = async (existingList: EquipmentItem[], item: EquipmentItem) => {
    const exists = existingList.some((eq) => eq.id === item.id);
    if (exists) {
      await api.updateEquipment(item.id, {
        name: item.name,
        empty_weight: item.empty_weight,
        max_weight_warning: item.max_weight_warning,
        max_weight_danger: item.max_weight_danger,
        max_weight_per_side: item.max_weight_per_side,
        allowed_plates: item.allowed_plates,
        notes: item.notes,
      });
    } else {
      await api.createEquipment(item);
    }
  };

  const handleSaveGearAndNext = async () => {
    setSavingGear(true);
    setErrorMsg(null);
    try {
      const [existingEq, existingPlates] = await Promise.all([api.getEquipment(), api.getPlates()]);

      const isDumbbellOnly = selectedPreset.id === 'dumbbells-only';

      await upsertEquipmentItem(existingEq, {
        id: 'barbell',
        name: selectedPreset.barName,
        type: 'barbell',
        empty_weight: barWeight,
        max_weight_warning: selectedPreset.barWarning,
        max_weight_danger: selectedPreset.barDanger,
        max_weight_per_side: null,
        allowed_plates: null,
        notes: selectedPreset.barNotes,
      });

      await upsertEquipmentItem(existingEq, {
        id: 'dumbbell',
        name: "Paire d'haltères",
        type: 'dumbbell',
        empty_weight: isDumbbellOnly ? barWeight : selectedPreset.dumbbellWeight,
        max_weight_warning: null,
        max_weight_danger: null,
        max_weight_per_side: 15,
        allowed_plates: null,
        notes: 'Poids à vide par haltère et limite par côté',
      });

      const weightKey = (w: number) => Math.round(w * 100);
      const targetMap = new Map(selectedPreset.plates.map((p) => [weightKey(p.weight), p]));
      const existingMap = new Map(existingPlates.map((p) => [weightKey(p.weight), p]));

      for (const existing of existingPlates) {
        if (!targetMap.has(weightKey(existing.weight))) {
          await api.deletePlate(existing.id);
        }
      }

      for (const plate of selectedPreset.plates) {
        const match = existingMap.get(weightKey(plate.weight));
        if (match) {
          await api.updatePlate(match.id, { quantity: plate.quantity, color: plate.color });
        } else {
          await api.createPlate({ weight: plate.weight, quantity: plate.quantity, color: plate.color });
        }
      }

      setStep(2);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer votre matériel. Vous pourrez le modifier plus tard dans Matériel."
      );
    } finally {
      setSavingGear(false);
    }
  };

  const handleImportProgram = async () => {
    setImporting(true);
    setErrorMsg(null);
    const totalWorkouts = selectedProgram.workouts.length;
    try {
      for (let i = 0; i < totalWorkouts; i += 1) {
        const workout = selectedProgram.workouts[i];
        setImportProgress(`Création des séances ${i + 1}/${totalWorkouts}…`);
        const created = await api.createWorkout({
          name: workout.name,
          subtitle: workout.subtitle,
        });

        for (const ex of workout.exercises) {
          await api.addExercise(created.id, {
            name: ex.name,
            equipment_type: ex.equipment_type,
            sets_count: ex.sets,
            rep_min: ex.rep_min,
            rep_max: ex.rep_max,
            rep_unit: ex.rep_unit,
            target_rest_seconds: ex.rest_seconds,
            default_weight: ex.target_weight ?? 10,
            muscle_group: ex.muscle_group,
            coach_note: ex.notes,
          });
        }
      }

      setImportProgress('Finalisation de votre espace…');
      await onCompleted();
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'import du programme. Vérifiez vos séances existantes."
      );
    } finally {
      setImporting(false);
      setImportProgress(null);
    }
  };

  const handleSkipAll = async () => {
    if (isBusy) return;
    if (step === 2) {
      try {
        await onCompleted();
      } catch {
        // Ignore refresh error on skip
      }
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Configuration initiale Mon HomeGym"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/85 p-3 sm:items-center sm:p-4"
    >
      <div className="flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container">
        {/* Top Header + Progress Indicator */}
        <header className="border-b border-outline bg-surface-container px-5 pt-5 pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary-container text-primary">
                {step === 1 ? <Wrench className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-label text-[11px] font-bold tracking-wider text-primary uppercase">
                  <span>Démarrage rapide · Étape {step}/2</span>
                </div>
                <h2 className="truncate font-headline text-lg font-bold text-on-surface">
                  {step === 1
                    ? `Bienvenue${username ? ` ${username}` : ''} ! Ton matériel HomeGym`
                    : 'Ton 1er programme clé en main'}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSkipAll}
              disabled={isBusy}
              aria-label="Fermer"
              className="rounded-lg p-1.5 text-on-surface-variant transition hover:text-on-surface disabled:opacity-40"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* 2-Step Visual Progress Bar */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => setStep(1)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition ${
                step === 1
                  ? 'border-primary bg-primary-container text-on-primary-container'
                  : 'border-secondary/40 bg-secondary-container/60 text-on-secondary-container'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                  step === 1
                    ? 'bg-primary text-on-primary'
                    : 'bg-secondary text-on-secondary'
                }`}
              >
                {step > 1 ? <Check className="h-3 w-3" /> : '1'}
              </span>
              <span className="truncate font-label text-xs font-semibold">Matériel &amp; disques</span>
            </button>

            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${
                step === 2
                  ? 'border-primary bg-primary-container text-on-primary-container'
                  : 'border-outline bg-surface-container-high text-on-surface-variant'
              }`}
            >
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold ${
                  step === 2
                    ? 'bg-primary text-on-primary'
                    : 'border border-outline-variant bg-surface text-on-surface-variant'
                }`}
              >
                2
              </span>
              <span className="truncate font-label text-xs font-semibold">1er programme</span>
            </div>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {errorMsg && (
            <div className="rounded-xl border border-error/40 bg-error-container px-3.5 py-2.5 text-xs font-semibold text-on-error-container">
              {errorMsg}
            </div>
          )}

          {step === 1 ? (
            <>
              <p className="font-body text-xs leading-relaxed text-on-surface-variant">
                Choisis la configuration la plus proche de ton HomeGym pour calibrer le calculateur de chargement dès ta
                première séance. Tout reste modifiable dans l’onglet <strong className="text-on-surface">Matériel</strong>.
              </p>

              {/* Gear Presets */}
              <div className="flex flex-col gap-2.5">
                {GEAR_PRESETS.map((preset) => {
                  const active = preset.id === selectedPresetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSelectPreset(preset)}
                      className={`w-full rounded-xl border p-3.5 text-left transition ${
                        active
                          ? 'border-primary bg-primary-container/55'
                          : 'border-outline bg-surface-container-high hover:border-outline-variant'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-headline text-sm font-bold text-on-surface">
                              {preset.title}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 font-label text-[10px] font-bold uppercase ${
                                active
                                  ? 'border-primary/50 bg-primary-container text-on-primary-container'
                                  : 'border-outline bg-surface text-on-surface-variant'
                              }`}
                            >
                              {preset.badge}
                            </span>
                          </div>
                          <p className="mt-1 font-body text-xs text-on-surface-variant">{preset.subtitle}</p>
                        </div>
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            active
                              ? 'border-primary bg-primary text-on-primary'
                              : 'border-outline-variant bg-surface'
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5" />}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Quick Bar Weight Tweak */}
              <section className="rounded-xl border border-outline bg-surface-container-high p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-xs font-bold tracking-wider text-on-surface uppercase">
                    {selectedPresetId === 'dumbbells-only'
                      ? 'Poids à vide (haltère / barre)'
                      : 'Poids de ta barre à vide'}
                  </span>
                  <span className="font-mono text-sm font-bold text-primary tabular-nums">
                    {formatKg(barWeight)}
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-2">
                  {weightChoices.map((w) => {
                    const selected = Math.abs(barWeight - w) < 0.01;
                    return (
                      <button
                        key={w}
                        type="button"
                        disabled={isBusy}
                        onClick={() => setBarWeight(w)}
                        className={`min-h-[38px] flex-1 rounded-xl border px-3 font-mono text-xs font-bold tabular-nums transition active:scale-95 ${
                          selected
                            ? 'border-primary bg-primary text-on-primary'
                            : 'border-outline bg-surface text-on-surface hover:border-outline-variant'
                        }`}
                      >
                        {formatNumberFr(w)} kg
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Selected Plates Visual Summary */}
              <section className="rounded-xl border border-outline bg-surface p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-xs font-bold tracking-wider text-on-surface-variant uppercase">
                    Disques pré-configurés
                  </span>
                  <span className="font-mono text-xs font-semibold text-secondary tabular-nums">
                    Stock : {formatKg(totalPlateStockKg)}
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {selectedPreset.plates.map((plate) => (
                    <div
                      key={plate.weight}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-outline bg-surface-container-high px-2.5 py-1.5"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-white/20"
                        style={{ backgroundColor: plate.color }}
                      />
                      <span className="font-mono text-xs font-bold text-on-surface tabular-nums">
                        {formatNumberFr(plate.weight)} kg
                      </span>
                      <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                        ×{plate.quantity}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <>
              <p className="font-body text-xs leading-relaxed text-on-surface-variant">
                Sélectionne un programme prêt à l’emploi pour démarrer immédiatement. Chaque programme contient{' '}
                <strong className="text-on-surface">3 séances max</strong>, compatible avec le plan Gratuit.
              </p>

              {/* Starter Program Cards */}
              <div className="flex flex-col gap-3">
                {STARTER_PROGRAMS.map((program) => {
                  const selected = program.id === selectedProgramId;
                  const expanded = expandedProgramId === program.id;
                  const totalExercises = program.workouts.reduce((acc, w) => acc + w.exercises.length, 0);

                  return (
                    <article
                      key={program.id}
                      className={`rounded-xl border transition ${
                        selected
                          ? 'border-primary bg-primary-container/35'
                          : 'border-outline bg-surface-container-high'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setSelectedProgramId(program.id);
                          setExpandedProgramId(program.id);
                          setErrorMsg(null);
                        }}
                        className="w-full p-3.5 text-left"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="font-headline text-sm font-bold text-on-surface">
                                {program.name}
                              </h3>
                              <span
                                className={`rounded-full border px-2 py-0.5 font-label text-[10px] font-bold uppercase ${
                                  selected
                                    ? 'border-primary/50 bg-primary-container text-on-primary-container'
                                    : 'border-outline bg-surface text-on-surface-variant'
                                }`}
                              >
                                {program.badge}
                              </span>
                            </div>

                            <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-on-surface-variant tabular-nums">
                              <span className="inline-flex items-center gap-1 text-secondary">
                                <Layers className="h-3 w-3" />
                                {program.frequency}
                              </span>
                              <span>·</span>
                              <span>{program.level}</span>
                              <span>·</span>
                              <span>{totalExercises} exos</span>
                            </div>

                            <p className="mt-1.5 font-body text-xs leading-relaxed text-on-surface-variant">
                              {program.description}
                            </p>
                          </div>

                          <span
                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                              selected
                                ? 'border-primary bg-primary text-on-primary'
                                : 'border-outline-variant bg-surface'
                            }`}
                          >
                            {selected && <Check className="h-3.5 w-3.5" />}
                          </span>
                        </div>
                      </button>

                      {/* Preview Toggle */}
                      <div className="border-t border-outline/80 px-3.5 py-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            setExpandedProgramId((prev) => (prev === program.id ? null : program.id))
                          }
                          className="flex w-full items-center justify-between font-label text-[11px] font-semibold text-on-surface-variant hover:text-on-surface"
                        >
                          <span>
                            {expanded
                              ? 'Masquer le détail des séances'
                              : `Voir les ${program.workouts.length} séances incluses`}
                          </span>
                          {expanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>

                        {expanded && (
                          <div className="mt-2.5 flex flex-col gap-2 pb-1">
                            {program.workouts.map((w) => (
                              <div
                                key={w.name}
                                className="rounded-lg border border-outline bg-surface p-2.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-headline text-xs font-bold text-on-surface">
                                    {w.name}
                                  </span>
                                  <span className="font-mono text-[10px] text-primary tabular-nums">
                                    {w.exercises.length} exos
                                  </span>
                                </div>
                                <ul className="mt-1.5 space-y-1">
                                  {w.exercises.map((ex) => (
                                    <li
                                      key={ex.name}
                                      className="flex items-center justify-between gap-2 text-[11px]"
                                    >
                                      <span className="truncate text-on-surface-variant">{ex.name}</span>
                                      <span className="shrink-0 font-mono text-[11px] text-on-surface tabular-nums">
                                        {ex.sets}×{ex.reps} · {formatRestShort(ex.rest_seconds)}
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Sticky Footer Actions */}
        <footer className="border-t border-outline bg-surface-container px-5 py-4">
          {step === 1 ? (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={handleSaveGearAndNext}
                disabled={isBusy}
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-bold text-on-primary transition hover:bg-primary-70 active:scale-95 disabled:opacity-60"
              >
                {savingGear ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Enregistrement du matériel…</span>
                  </>
                ) : (
                  <>
                    <span>Enregistrer mon matériel et continuer</span>
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setErrorMsg(null);
                  setStep(2);
                }}
                className="inline-flex min-h-[38px] w-full items-center justify-center rounded-xl font-label text-xs font-semibold text-on-surface-variant transition hover:text-on-surface disabled:opacity-40"
              >
                Passer cette étape
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setErrorMsg(null);
                    setStep(1);
                  }}
                  aria-label="Retour à l'étape 1"
                  className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-1 rounded-xl border border-outline bg-surface-container-high px-3.5 font-label text-xs font-semibold text-on-surface transition hover:border-outline-variant active:scale-95 disabled:opacity-40"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span className="hidden sm:inline">Matériel</span>
                </button>

                <button
                  type="button"
                  onClick={handleImportProgram}
                  disabled={isBusy}
                  className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-bold text-on-primary transition hover:bg-primary-70 active:scale-95 disabled:opacity-60"
                >
                  {importing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{importProgress || 'Import en cours…'}</span>
                    </>
                  ) : (
                    <>
                      <Dumbbell className="h-4 w-4" />
                      <span>Importer ce programme et commencer</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={handleSkipAll}
                className="inline-flex min-h-[38px] w-full items-center justify-center rounded-xl font-label text-xs font-semibold text-on-surface-variant transition hover:text-on-surface disabled:opacity-40"
              >
                Passer, je créerai mes séances moi-même
              </button>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
};
