import type { CalculatorMode, EquipmentItem, PlateItem } from '../types';

export interface PlateSelection {
  weight: number;
  count: number; // per side (barbell/dumbbell) or inside (kettlebell)
  color: string;
}

export interface AchievableConfig {
  totalWeight: number; // total weight of barbell, 1 dumbbell, or kettlebell
  weightPerSide: number; // plates weight on 1 side (or total plates inside kettlebell)
  platesPerSide: PlateSelection[];
  totalPlateCount: number;
}

export interface SafetyAlert {
  level: 'warning' | 'danger';
  message: string;
}

export interface CalculationResult {
  mode: CalculatorMode;
  equipment: EquipmentItem;
  targetWeight: number;
  emptyWeight: number;
  isExact: boolean;
  isBelowEmpty: boolean;
  achieved: AchievableConfig;
  closestLower: AchievableConfig | null;
  closestHigher: AchievableConfig | null;
  maxAchievableWeight: number;
  alerts: SafetyAlert[];
  isInternalStack: boolean; // true for kettlebell
  simultaneousCount: number; // 2 for dumbbell_2, else 1
}

const toTenths = (w: number) => Math.round(w * 10);
const fromTenths = (t: number) => Math.round(t) / 10;

export function calculatePlateLoad(
  mode: CalculatorMode,
  targetWeight: number,
  equipmentList: EquipmentItem[],
  plates: PlateItem[]
): CalculationResult | null {
  const eqId = mode === 'barbell' ? 'barbell' : mode === 'kettlebell' ? 'kettlebell' : 'dumbbell';
  const equipment = equipmentList.find((e) => e.id === eqId);
  if (!equipment) return null;

  const isInternalStack = mode === 'kettlebell';
  const simultaneousCount = mode === 'dumbbell_2' ? 2 : 1;
  // Number of physical plates consumed from inventory for each 1 plate placed in the diagram slot
  const inventoryMultiplier = isInternalStack ? 1 : 2 * simultaneousCount;
  // Weight added to the tracked implement (1 barbell, 1 dumbbell, or 1 kettlebell) per 1 plate in the diagram slot
  const weightMultiplier = isInternalStack ? 1 : 2;

  const emptyTenths = toTenths(equipment.empty_weight);
  const maxAllowedTotalTenths =
    isInternalStack && equipment.max_weight_danger != null
      ? toTenths(equipment.max_weight_danger)
      : Number.POSITIVE_INFINITY;

  // Filter usable plates sorted heavy -> light
  const usablePlates = [...plates]
    .filter((p) => {
      if (p.quantity < inventoryMultiplier || p.weight <= 0) return false;
      if (equipment.allowed_plates && equipment.allowed_plates.length > 0) {
        return equipment.allowed_plates.some((aw) => toTenths(aw) === toTenths(p.weight));
      }
      return true;
    })
    .sort((a, b) => b.weight - a.weight)
    .map((p) => ({
      weight: p.weight,
      weightTenths: toTenths(p.weight),
      maxSlotCount: Math.floor(p.quantity / inventoryMultiplier),
      color: p.color,
    }));

  // Dynamic programming over achievable slot weights (in tenths of kg)
  // Key: slotWeightTenths -> best combination (fewest plates, preferring heavier plates)
  type Combo = { counts: number[]; totalPlates: number };
  let dp = new Map<number, Combo>();
  dp.set(0, { counts: new Array(usablePlates.length).fill(0), totalPlates: 0 });

  for (let i = 0; i < usablePlates.length; i++) {
    const plate = usablePlates[i];
    const nextDp = new Map<number, Combo>(dp);

    for (const [currentSlotTenths, combo] of dp.entries()) {
      for (let c = 1; c <= plate.maxSlotCount; c++) {
        const newSlotTenths = currentSlotTenths + c * plate.weightTenths;
        const newTotalTenths = emptyTenths + newSlotTenths * weightMultiplier;
        if (newTotalTenths > maxAllowedTotalTenths) break;

        const newTotalPlates = combo.totalPlates + c;
        const existing = nextDp.get(newSlotTenths);
        if (!existing || newTotalPlates < existing.totalPlates) {
          const newCounts = [...combo.counts];
          newCounts[i] = c;
          nextDp.set(newSlotTenths, { counts: newCounts, totalPlates: newTotalPlates });
        }
      }
    }
    dp = nextDp;
  }

  // Convert DP map to sorted array of AchievableConfig
  const configs: AchievableConfig[] = Array.from(dp.entries())
    .map(([slotTenths, combo]) => {
      const platesPerSide: PlateSelection[] = [];
      for (let i = 0; i < usablePlates.length; i++) {
        if (combo.counts[i] > 0) {
          platesPerSide.push({
            weight: usablePlates[i].weight,
            count: combo.counts[i],
            color: usablePlates[i].color,
          });
        }
      }
      return {
        totalWeight: fromTenths(emptyTenths + slotTenths * weightMultiplier),
        weightPerSide: fromTenths(slotTenths),
        platesPerSide,
        totalPlateCount: combo.totalPlates,
      };
    })
    .sort((a, b) => a.totalWeight - b.totalWeight);

  const safeTarget = Math.max(0, targetWeight);
  const targetTenths = toTenths(safeTarget);
  const isBelowEmpty = targetTenths < emptyTenths;

  let exactMatch: AchievableConfig | null = null;
  let closestLower: AchievableConfig | null = null;
  let closestHigher: AchievableConfig | null = null;

  for (const cfg of configs) {
    const cfgTenths = toTenths(cfg.totalWeight);
    if (cfgTenths === targetTenths) {
      exactMatch = cfg;
      break;
    }
    if (cfgTenths < targetTenths) {
      closestLower = cfg;
    } else if (cfgTenths > targetTenths && !closestHigher) {
      closestHigher = cfg;
    }
  }

  let achieved: AchievableConfig;
  if (exactMatch) {
    achieved = exactMatch;
  } else if (closestLower && closestHigher) {
    const diffLow = Math.abs(safeTarget - closestLower.totalWeight);
    const diffHigh = Math.abs(closestHigher.totalWeight - safeTarget);
    achieved = diffLow <= diffHigh ? closestLower : closestHigher;
  } else {
    achieved = closestLower || closestHigher || configs[0];
  }

  const maxAchievableWeight = configs.length > 0 ? configs[configs.length - 1].totalWeight : equipment.empty_weight;

  // Build safety alerts
  const alerts: SafetyAlert[] = [];
  const checkWeight = Math.max(safeTarget, achieved.totalWeight);

  if (mode === 'barbell') {
    if (equipment.max_weight_danger && checkWeight > equipment.max_weight_danger) {
      alerts.push({
        level: 'danger',
        message: `Danger : charge > ${equipment.max_weight_danger} kg (limite maximale au sol dépassée).`,
      });
    } else if (equipment.max_weight_warning && checkWeight > equipment.max_weight_warning) {
      alerts.push({
        level: 'warning',
        message: `Alerte sécurité : charge > ${equipment.max_weight_warning} kg (limite max sur banc dépassée — autorisé au sol jusqu'à ${equipment.max_weight_danger ?? 160} kg).`,
      });
    }
  } else if (mode === 'dumbbell_1' || mode === 'dumbbell_2') {
    const maxSide = equipment.max_weight_per_side ?? 15;
    const neededPerSide = Math.max(0, (safeTarget - equipment.empty_weight) / 2);
    if (achieved.weightPerSide > maxSide || neededPerSide > maxSide) {
      alerts.push({
        level: 'warning',
        message: `Alerte sécurité : > ${maxSide} kg par côté (limite prise verticale dépassée sur haltère 35 cm).`,
      });
    }
  } else if (mode === 'kettlebell') {
    const maxKb = equipment.max_weight_danger ?? 24;
    if (safeTarget > maxKb) {
      alerts.push({
        level: 'danger',
        message: `Limite Kettlebell dépassée : charge maximale autorisée de ${maxKb} kg.`,
      });
    }
  }

  return {
    mode,
    equipment,
    targetWeight: safeTarget,
    emptyWeight: equipment.empty_weight,
    isExact: Boolean(exactMatch),
    isBelowEmpty,
    achieved,
    closestLower: exactMatch ? null : closestLower,
    closestHigher: exactMatch ? null : closestHigher,
    maxAchievableWeight,
    alerts,
    isInternalStack,
    simultaneousCount,
  };
}
