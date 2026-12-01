import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Dumbbell, Info, Plus, Settings, ShieldAlert } from 'lucide-react';
import type { CalculatorMode, EquipmentItem, PlateItem } from '../types';
import { calculatePlateLoad, type PlateSelection } from '../lib/plateCalculator';
import { formatKg, formatNumberFr } from '../lib/format';
import { api } from '../lib/api';

interface CalculatorViewProps {
  equipment: EquipmentItem[];
  plates: PlateItem[];
  mode: CalculatorMode;
  targetWeight: number;
  onModeChange: (mode: CalculatorMode) => void;
  onTargetWeightChange: (weight: number) => void;
  onOpenSettings: () => void;
  onRefreshAll: () => Promise<void>;
  contextExerciseName?: string | null;
  onClearContext?: () => void;
}

const EQUIPMENT_PRESETS: Array<EquipmentItem & { desc: string }> = [
  {
    id: 'barbell',
    name: 'Barre longue',
    type: 'barbell',
    empty_weight: 10,
    max_weight_warning: 100,
    max_weight_danger: 160,
    max_weight_per_side: null,
    allowed_plates: null,
    notes: 'Poids à vide et limites modifiables dans Matériel',
    desc: 'Ex: barre 155 cm (7,8 kg) ou olympique (20 kg)',
  },
  {
    id: 'dumbbell',
    name: "Paire d'haltères",
    type: 'dumbbell',
    empty_weight: 2,
    max_weight_warning: null,
    max_weight_danger: null,
    max_weight_per_side: 15,
    allowed_plates: null,
    notes: 'Permet le calcul sur 1 haltère ou 2 haltères simultanés',
    desc: 'Haltères ajustables (1 ou 2 en simultané)',
  },
  {
    id: 'kettlebell',
    name: 'Kettlebell ajustable',
    type: 'kettlebell',
    empty_weight: 12,
    max_weight_warning: null,
    max_weight_danger: 24,
    max_weight_per_side: null,
    allowed_plates: [2, 0.5],
    notes: 'Chargement interne avec disques compatibles',
    desc: 'Kettlebell à charge interne',
  },
];

const QUICK_STEPS = [-2, -1, -0.5, 0.5, 1, 2];

function flattenPlates(selections: PlateSelection[]): Array<{ weight: number; color: string }> {
  const list: Array<{ weight: number; color: string }> = [];
  for (const s of selections) {
    for (let i = 0; i < s.count; i++) {
      list.push({ weight: s.weight, color: s.color });
    }
  }
  return list;
}

function plateDims(weight: number): { w: number; h: number; rx: number } {
  if (weight >= 10) return { w: 13, h: 104, rx: 3 };
  if (weight >= 5) return { w: 11, h: 96, rx: 3 };
  if (weight >= 2) return { w: 9, h: 72, rx: 2.5 };
  if (weight >= 1) return { w: 7, h: 58, rx: 2 };
  return { w: 6, h: 48, rx: 2 };
}

export const CalculatorView: React.FC<CalculatorViewProps> = ({
  equipment,
  plates,
  mode,
  targetWeight,
  onModeChange,
  onTargetWeightChange,
  onOpenSettings,
  onRefreshAll,
  contextExerciseName,
  onClearContext,
}) => {
  const [addingId, setAddingId] = useState<string | null>(null);
  const eqMap = useMemo(() => Object.fromEntries(equipment.map((e) => [e.id, e])), [equipment]);

  // Only show calculator modes for equipment the user actually owns
  const modeTabs = useMemo(() => {
    const tabs: Array<{ id: CalculatorMode; label: string }> = [];
    if (eqMap.barbell) {
      tabs.push({
        id: 'barbell',
        label: `${eqMap.barbell.name} (${formatKg(eqMap.barbell.empty_weight)})`,
      });
    }
    if (eqMap.dumbbell) {
      tabs.push({
        id: 'dumbbell_1',
        label: `1 Haltère (${formatKg(eqMap.dumbbell.empty_weight)})`,
      });
      tabs.push({
        id: 'dumbbell_2',
        label: '2 Haltères',
      });
    }
    if (eqMap.kettlebell) {
      tabs.push({
        id: 'kettlebell',
        label: `${eqMap.kettlebell.name} (${formatKg(eqMap.kettlebell.empty_weight)})`,
      });
    }
    return tabs;
  }, [eqMap]);

  const effectiveMode: CalculatorMode = useMemo(() => {
    if (modeTabs.some((t) => t.id === mode)) return mode;
    return modeTabs[0]?.id ?? 'barbell';
  }, [mode, modeTabs]);

  useEffect(() => {
    if (modeTabs.length > 0 && !modeTabs.some((t) => t.id === mode)) {
      onModeChange(modeTabs[0].id);
    }
  }, [modeTabs, mode, onModeChange]);

  const result = useMemo(
    () => calculatePlateLoad(effectiveMode, targetWeight, equipment, plates),
    [effectiveMode, targetWeight, equipment, plates]
  );

  const flatPlates = useMemo(
    () => (result ? flattenPlates(result.achieved.platesPerSide) : []),
    [result]
  );

  const handleQuickAddEquipment = async (preset: EquipmentItem) => {
    setAddingId(preset.id);
    try {
      await api.createEquipment(preset);
      await onRefreshAll();
    } finally {
      setAddingId(null);
    }
  };

  // Remaining stock after loading current achieved config
  const remainingStock = useMemo(() => {
    if (!result) return plates.map((p) => ({ ...p, remaining: p.quantity }));
    const mult = result.isInternalStack ? 1 : 2 * result.simultaneousCount;
    return plates.map((p) => {
      const usedPerSlot =
        result.achieved.platesPerSide.find((s) => Math.round(s.weight * 10) === Math.round(p.weight * 10))?.count ?? 0;
      return {
        ...p,
        remaining: Math.max(0, p.quantity - usedPerSlot * mult),
      };
    });
  }, [plates, result]);

  const adjustWeight = (delta: number) => {
    const next = Math.max(0, Math.round((targetWeight + delta) * 10) / 10);
    onTargetWeightChange(next);
  };

  // Compute SVG plate positions (inner -> outer from x=118 left and x=222 right)
  const svgBarbellPlates = useMemo(() => {
    const left: Array<{ x: number; y: number; w: number; h: number; rx: number; color: string; weight: number }> = [];
    const right: Array<{ x: number; y: number; w: number; h: number; rx: number; color: string; weight: number }> = [];
    let lx = 117;
    let rxPos = 223;
    const cy = 66;
    for (const p of flatPlates) {
      const d = plateDims(p.weight);
      lx -= d.w + 1.5;
      left.push({ x: lx, y: cy - d.h / 2, w: d.w, h: d.h, rx: d.rx, color: p.color, weight: p.weight });
      right.push({ x: rxPos, y: cy - d.h / 2, w: d.w, h: d.h, rx: d.rx, color: p.color, weight: p.weight });
      rxPos += d.w + 1.5;
    }
    return {
      left,
      right,
      leftClampX: Math.max(10, lx - 11),
      rightClampX: Math.min(321, rxPos + 2),
    };
  }, [flatPlates]);

  const platesAddedTotal = result ? Math.max(0, Math.round((result.achieved.totalWeight - result.emptyWeight) * 10) / 10) : 0;

  if (equipment.length === 0) {
    return (
      <div className="flex flex-col gap-4 pb-6">
        <section className="flex flex-col items-center gap-3 rounded-2xl border border-outline bg-surface-container p-5 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-primary/40 bg-primary-container text-primary">
            <Dumbbell className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h2 className="font-headline text-lg font-bold text-on-surface">
              Choisissez votre matériel
            </h2>
            <p className="font-body text-xs text-on-surface-variant">
              Ajoutez uniquement les agrès que vous possédez pour activer le calculateur de charges personnalisé.
            </p>
          </div>
        </section>

        <section className="flex flex-col gap-2.5">
          {EQUIPMENT_PRESETS.map((preset) => (
            <div
              key={preset.id}
              className="flex items-center justify-between gap-3 rounded-2xl border border-outline bg-surface-container p-4"
            >
              <div className="min-w-0">
                <div className="font-title text-sm font-semibold text-on-surface">{preset.name}</div>
                <p className="mt-0.5 font-body text-xs text-on-surface-variant">{preset.desc}</p>
              </div>
              <button
                type="button"
                disabled={addingId === preset.id}
                onClick={() => handleQuickAddEquipment(preset)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl bg-primary px-3.5 font-label text-xs font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter
              </button>
            </div>
          ))}
        </section>

        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-outline bg-surface-container-high px-4 font-label text-xs font-semibold text-on-surface transition hover:border-primary active:scale-95"
        >
          <Settings className="h-4 w-4 text-primary" />
          Configurer mes disques &amp; poids exacts dans Matériel
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 pb-6">
      {plates.length === 0 && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-warning/40 bg-warning-container px-3.5 py-2.5 text-xs text-on-warning-container">
          <span className="font-medium">Aucun disque enregistré dans votre stock.</span>
          <button
            type="button"
            onClick={onOpenSettings}
            className="shrink-0 rounded-lg bg-warning px-2.5 py-1 font-label font-semibold text-on-warning active:scale-95"
          >
            Ajouter mes disques
          </button>
        </div>
      )}
      {contextExerciseName && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/50 bg-primary-container px-3.5 py-2.5 text-xs">
          <div className="truncate">
            <span className="text-on-surface-variant">Exercice : </span>
            <span className="font-semibold text-on-primary-container">{contextExerciseName}</span>
          </div>
          {onClearContext && (
            <button
              type="button"
              onClick={onClearContext}
              className="shrink-0 rounded-lg bg-primary px-2.5 py-1 font-label font-semibold text-on-primary active:scale-95"
            >
              Retour séance
            </button>
          )}
        </div>
      )}

      {/* Equipment Segmented Control (Stitch 2x2) */}
      <section aria-label="Choix de l'équipement">
        <div
          role="tablist"
          aria-label="Équipement"
          className="grid grid-cols-2 gap-1.5 rounded-2xl border border-outline bg-surface-container p-1.5"
        >
          {modeTabs.map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => onModeChange(tab.id)}
                className={`min-h-[42px] rounded-lg px-2.5 py-2 text-center font-label text-xs font-semibold transition-colors duration-150 ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Central Target Weight Display & Quick Adjustments */}
      <section className="flex flex-col items-center gap-4 rounded-2xl border border-outline bg-surface-container p-4">
        <div className="flex w-full flex-col items-center gap-1">
          <span className="font-label text-xs font-semibold tracking-wider text-on-surface-variant uppercase">
            {mode === 'dumbbell_2' ? 'Charge cible (par haltère)' : 'Charge cible totale'}
          </span>

          <div className="flex items-baseline justify-center gap-1">
            <input
              type="number"
              inputMode="decimal"
              step="0.5"
              min="0"
              aria-label="Charge cible en kilogrammes"
              value={Number.isNaN(targetWeight) ? '' : targetWeight}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                onTargetWeightChange(Number.isNaN(v) ? 0 : Math.max(0, v));
              }}
              className="w-36 bg-transparent text-center font-mono text-4xl font-bold tracking-tight text-primary tabular-nums focus:outline-none"
            />
            <span className="font-mono text-2xl font-bold text-primary/80">kg</span>
          </div>

          {result && (
            <span className="font-body text-xs font-medium text-on-surface-variant">
              {mode === 'barbell'
                ? 'Barre'
                : mode === 'kettlebell'
                  ? 'Kettlebell'
                  : 'Haltère'}{' '}
              {formatKg(result.emptyWeight)} + Disques {formatKg(platesAddedTotal)}
              {mode === 'dumbbell_2' ? ` (Total ×2 : ${formatKg(result.achieved.totalWeight * 2)})` : ''}
            </span>
          )}
        </div>

        {/* 3x2 Quick Adjustment Grid (Stitch style) */}
        <div className="grid w-full grid-cols-3 gap-2">
          {QUICK_STEPS.map((step) => {
            const isPositive = step > 0;
            return (
              <button
                key={step}
                type="button"
                onClick={() => adjustWeight(step)}
                className={`min-h-[44px] rounded-xl border font-mono text-xs font-semibold tabular-nums transition-colors duration-150 active:scale-95 ${
                  isPositive
                    ? 'border-primary/50 bg-primary-container text-on-primary-container hover:border-primary'
                    : 'border-outline bg-surface-container-high text-on-surface hover:border-outline-variant'
                }`}
              >
                {isPositive ? `+${formatNumberFr(step)}` : formatNumberFr(step)} kg
              </button>
            );
          })}
        </div>
      </section>

      {/* Closest Lower / Higher Picker when exact target unreachable */}
      {result && !result.isExact && (
        <section className="flex flex-col gap-2.5 rounded-2xl border border-warning/40 bg-warning-container p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-on-warning-container">
            <Info className="h-4 w-4 shrink-0" />
            <span>
              {result.isBelowEmpty
                ? `Inférieur au poids à vide (${formatKg(result.emptyWeight)})`
                : `Charge exacte impossible — plus proche : ${formatKg(result.achieved.totalWeight)}`}
            </span>
          </div>
          {(result.closestLower || result.closestHigher) && (
            <div className="grid grid-cols-2 gap-2">
              {result.closestLower ? (
                <button
                  type="button"
                  onClick={() => onTargetWeightChange(result.closestLower!.totalWeight)}
                  className="flex flex-col items-center rounded-xl border border-outline bg-surface-container px-3 py-2 transition hover:border-primary active:scale-95"
                >
                  <span className="text-[11px] font-medium text-on-surface-variant">Inférieur possible</span>
                  <span className="font-mono text-base font-bold text-on-surface tabular-nums">
                    {formatKg(result.closestLower.totalWeight)}
                  </span>
                </button>
              ) : (
                <div className="flex items-center justify-center rounded-xl border border-outline/60 bg-surface-container/50 text-xs text-on-surface-variant">
                  Min atteint
                </div>
              )}

              {result.closestHigher ? (
                <button
                  type="button"
                  onClick={() => onTargetWeightChange(result.closestHigher!.totalWeight)}
                  className="flex flex-col items-center rounded-xl border border-outline bg-surface-container px-3 py-2 transition hover:border-primary active:scale-95"
                >
                  <span className="text-[11px] font-medium text-on-surface-variant">Supérieur possible</span>
                  <span className="font-mono text-base font-bold text-primary tabular-nums">
                    {formatKg(result.closestHigher.totalWeight)}
                  </span>
                </button>
              ) : (
                <div className="flex items-center justify-center rounded-xl border border-outline/60 bg-surface-container/50 text-xs text-on-surface-variant">
                  Stock max atteint
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Visual Diagram Card (Stitch SVG style) */}
      {result && (
        <section className="flex flex-col gap-2 rounded-2xl border border-outline bg-surface-container p-4">
          <div className="flex items-center justify-between">
            <span className="font-label text-xs font-semibold text-on-surface-variant">
              {result.isInternalStack
                ? 'Chargement interne'
                : mode === 'dumbbell_2'
                  ? 'Chargement symétrique (×2 haltères)'
                  : 'Chargement symétrique'}
            </span>
            <span className="font-mono text-xs font-semibold text-primary tabular-nums">
              {result.isInternalStack
                ? `+${formatKg(result.achieved.weightPerSide)} internes`
                : `${formatKg(result.achieved.weightPerSide)} / côté`}
            </span>
          </div>

          <div className="w-full py-1">
            {result.isInternalStack ? (
              /* Kettlebell SVG Diagram */
              <svg viewBox="0 0 340 140" className="h-auto w-full" role="img" aria-label="Schéma Kettlebell">
                {/* Handle */}
                <path
                  d="M126 48 C126 14, 214 14, 214 48"
                  fill="none"
                  stroke="#71717A"
                  strokeWidth="12"
                  strokeLinecap="round"
                />
                {/* Shell */}
                <rect x="96" y="42" width="148" height="88" rx="28" fill="#1C1C21" stroke="#52525B" strokeWidth="3" />
                {flatPlates.length === 0 ? (
                  <text
                    x="170"
                    y="90"
                    textAnchor="middle"
                    fill="#A1A1AA"
                    fontFamily="Spline Sans Mono, monospace"
                    fontSize="12"
                    fontWeight="600"
                  >
                    À vide ({formatKg(result.emptyWeight)})
                  </text>
                ) : (
                  flatPlates.slice(0, 6).map((p, idx) => {
                    const y = 114 - (idx + 1) * 11;
                    return (
                      <g key={idx}>
                        <rect
                          x="114"
                          y={y}
                          width="112"
                          height="9"
                          rx="3"
                          fill={p.color}
                          stroke="#09090B"
                          strokeWidth="1"
                        />
                      </g>
                    );
                  })
                )}
                <text
                  x="170"
                  y="138"
                  textAnchor="middle"
                  fill="#A1A1AA"
                  fontFamily="Spline Sans Mono, monospace"
                  fontSize="10"
                >
                  Disques 2 kg &amp; 0,5 kg uniquement (max 24 kg)
                </text>
              </svg>
            ) : (
              /* Barbell / Dumbbell Stitch SVG Diagram */
              <svg viewBox="0 0 340 132" className="h-auto w-full" role="img" aria-label="Schéma de chargement">
                {/* Steel Bar Shaft & Sleeves */}
                <rect x="8" y="61" width="324" height="10" rx="3" fill="#52525B" />
                {/* Center Knurling */}
                <rect x="142" y="61" width="56" height="10" fill="#3F3F46" />
                {/* Inner Sleeve Collars */}
                <rect x="118" y="54" width="7" height="24" rx="2" fill="#A1A1AA" />
                <rect x="215" y="54" width="7" height="24" rx="2" fill="#A1A1AA" />

                {/* Left Plates */}
                {svgBarbellPlates.left.map((p, idx) => (
                  <rect
                    key={`l-${idx}`}
                    x={p.x}
                    y={p.y}
                    width={p.w}
                    height={p.h}
                    rx={p.rx}
                    fill={p.color}
                    stroke="#09090B"
                    strokeWidth="1.5"
                  />
                ))}

                {/* Right Plates */}
                {svgBarbellPlates.right.map((p, idx) => (
                  <rect
                    key={`r-${idx}`}
                    x={p.x}
                    y={p.y}
                    width={p.w}
                    height={p.h}
                    rx={p.rx}
                    fill={p.color}
                    stroke="#09090B"
                    strokeWidth="1.5"
                  />
                ))}

                {/* Red Collar Clamps when loaded */}
                {flatPlates.length > 0 && (
                  <>
                    <rect
                      x={svgBarbellPlates.leftClampX}
                      y="50"
                      width="9"
                      height="32"
                      rx="2.5"
                      fill="#DE3730"
                      stroke="#09090B"
                      strokeWidth="1"
                    />
                    <rect
                      x={svgBarbellPlates.rightClampX}
                      y="50"
                      width="9"
                      height="32"
                      rx="2.5"
                      fill="#DE3730"
                      stroke="#09090B"
                      strokeWidth="1"
                    />
                  </>
                )}

                {/* Legend */}
                <text
                  x="170"
                  y="126"
                  textAnchor="middle"
                  fill="#A1A1AA"
                  fontFamily="Spline Sans Mono, monospace"
                  fontSize="10"
                  fontWeight="600"
                >
                  {formatKg(result.achieved.totalWeight)} total · {formatKg(result.emptyWeight)} à vide
                </text>
              </svg>
            )}
          </div>
        </section>
      )}

      {/* Breakdown, Remaining Inventory & Safety Status Card */}
      {result && (
        <section className="flex flex-col gap-3 rounded-2xl border border-outline bg-surface-container p-4">
          <div className="flex flex-col gap-1">
            <span className="font-label text-xs font-semibold text-on-surface-variant">
              {result.isInternalStack ? 'À insérer dans la kettlebell :' : 'À charger de chaque côté :'}
            </span>
            <p className="font-mono text-base font-semibold text-on-surface tabular-nums">
              {result.achieved.platesPerSide.length === 0
                ? `Agrès à vide (${formatKg(result.emptyWeight)})`
                : result.achieved.platesPerSide
                    .map((p) => `${p.count} × ${formatNumberFr(p.weight)} kg`)
                    .join(' + ')}
            </p>
          </div>

          {/* Remaining stock pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-body text-xs font-medium text-on-surface-variant">Stock restant :</span>
            {remainingStock.map((p) => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-container-high px-2.5 py-1 font-mono text-xs font-semibold text-on-surface-variant tabular-nums"
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: p.color }} />
                {p.remaining}×{formatNumberFr(p.weight)} kg
              </span>
            ))}
          </div>

          {/* Safety Badge(s) */}
          <div className="flex flex-col gap-2 pt-0.5">
            {result.alerts.length === 0 ? (
              <span
                role="status"
                className="inline-flex w-fit items-center gap-1.5 rounded-full border border-secondary/40 bg-secondary-container px-3 py-1.5 font-label text-xs font-semibold text-on-secondary-container"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {mode === 'barbell'
                  ? `Charge banc OK (max ${result.equipment.max_weight_warning ?? 100} kg)`
                  : mode === 'kettlebell'
                    ? `Charge Kettlebell OK (max ${result.equipment.max_weight_danger ?? 24} kg)`
                    : `Charge haltère OK (max ${result.equipment.max_weight_per_side ?? 15} kg / côté)`}
              </span>
            ) : (
              result.alerts.map((alert, idx) => (
                <div
                  key={idx}
                  role="alert"
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${
                    alert.level === 'danger'
                      ? 'border-error/50 bg-error-container text-on-error-container'
                      : 'border-warning/50 bg-warning-container text-on-warning-container'
                  }`}
                >
                  {alert.level === 'danger' ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>{alert.message}</span>
                </div>
              ))
            )}
          </div>
        </section>
      )}
    </div>
  );
};
