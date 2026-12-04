import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  Dumbbell,
  Flame,
  Monitor,
  Shield,
  ShieldAlert,
  Smartphone,
  Sparkles,
  Timer,
  TrendingUp,
  Trophy,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { CalculatorMode, EquipmentItem, PlateItem } from '../types';
import {
  calculatePlateLoad,
  type AchievableConfig,
  type CalculationResult,
  type PlateSelection,
  type SafetyAlert,
} from '../lib/plateCalculator';
import { formatKg, formatNumberFr } from '../lib/format';

interface LandingPageProps {
  onGetStarted: (mode: 'register' | 'login') => void;
}

type LandingRoute = 'home' | 'calculator' | 'features' | 'pricing';
type DemoPresetId = 'barbell_28' | 'barbell_oly' | 'dumbbell_1' | 'dumbbell_2' | 'kettlebell';
type BillingCycle = 'monthly' | 'annual';

const ROUTE_TO_PATH: Record<LandingRoute, string> = {
  home: '/',
  calculator: '/calculateur',
  features: '/fonctionnalites',
  pricing: '/tarifs',
};

function pathToRoute(pathname: string): LandingRoute {
  const p = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (p === '/calculateur') return 'calculator';
  if (p === '/fonctionnalites') return 'features';
  if (p === '/tarifs') return 'pricing';
  return 'home';
}

const LANDING_NAV: Array<{ id: LandingRoute; label: string; path: string }> = [
  { id: 'home', label: 'Accueil', path: '/' },
  { id: 'calculator', label: 'Calculateur', path: '/calculateur' },
  { id: 'features', label: 'Fonctionnalités', path: '/fonctionnalites' },
  { id: 'pricing', label: 'Tarifs', path: '/tarifs' },
];

/* -------------------------------------------------------------------------- */
/*  DEMO CALCULATOR DATA (28 mm + Olympic 50 mm)                              */
/* -------------------------------------------------------------------------- */

const DEMO_EQUIPMENT_28: EquipmentItem[] = [
  {
    id: 'barbell',
    name: 'Barre 28 mm (155 cm)',
    type: 'barbell',
    empty_weight: 7.8,
    max_weight_warning: 100,
    max_weight_danger: 160,
    max_weight_per_side: null,
    allowed_plates: null,
    notes: 'Barre 28 mm — 7,8 kg à vide',
  },
  {
    id: 'dumbbell',
    name: 'Haltères 35 cm',
    type: 'dumbbell',
    empty_weight: 2.0,
    max_weight_warning: null,
    max_weight_danger: null,
    max_weight_per_side: 15,
    allowed_plates: null,
    notes: '2,0 kg à vide par haltère',
  },
  {
    id: 'kettlebell',
    name: 'Kettlebell ajustable',
    type: 'kettlebell',
    empty_weight: 12.0,
    max_weight_warning: null,
    max_weight_danger: 24.0,
    max_weight_per_side: null,
    allowed_plates: [2, 0.5],
    notes: 'Disques 2 kg et 0,5 kg à l’intérieur (max 24 kg)',
  },
];

const DEMO_PLATES_28: PlateItem[] = [
  { id: 1, weight: 5, quantity: 8, color: '#F97316' },
  { id: 2, weight: 2, quantity: 8, color: '#71717A' },
  { id: 3, weight: 0.5, quantity: 4, color: '#D4D4D8' },
];

const DEMO_EQUIPMENT_OLY: EquipmentItem = {
  id: 'barbell',
  name: 'Barre Olympique 50 mm',
  type: 'barbell',
  empty_weight: 20,
  max_weight_warning: 200,
  max_weight_danger: 300,
  max_weight_per_side: null,
  allowed_plates: null,
  notes: 'Barre olympique 220 cm — 20 kg à vide',
};

const DEMO_PLATES_OLY: PlateItem[] = [
  { id: 101, weight: 20, quantity: 4, color: '#2563EB' },
  { id: 102, weight: 10, quantity: 4, color: '#10B981' },
  { id: 103, weight: 5, quantity: 4, color: '#F97316' },
  { id: 104, weight: 2.5, quantity: 4, color: '#A1A1AA' },
  { id: 105, weight: 1.25, quantity: 4, color: '#E4E4E7' },
];

const DEMO_PRESETS: Array<{
  id: DemoPresetId;
  label: string;
  shortLabel: string;
  mode: CalculatorMode;
  defaultTarget: number;
}> = [
  { id: 'barbell_28', label: 'Barre 28 mm (7,8 kg)', shortLabel: '28 mm', mode: 'barbell', defaultTarget: 37.8 },
  { id: 'barbell_oly', label: 'Barre Olympique (20 kg)', shortLabel: '50 mm', mode: 'barbell', defaultTarget: 85 },
  { id: 'dumbbell_1', label: '1 Haltère (2 kg)', shortLabel: '1×', mode: 'dumbbell_1', defaultTarget: 14 },
  { id: 'dumbbell_2', label: '2 Haltères', shortLabel: '2×', mode: 'dumbbell_2', defaultTarget: 12 },
  { id: 'kettlebell', label: 'Kettlebell (12 kg)', shortLabel: 'KB', mode: 'kettlebell', defaultTarget: 16 },
];

const QUICK_DELTAS = [-5, -2, -1, -0.5, 0.5, 1, 2, 5];

/** Format weights cleanly in French, supporting .25 / .75 Olympic micro-plates. */
function formatWeightFr(weight: number): string {
  const hundredths = Math.round(weight * 100);
  if (hundredths % 10 !== 0) {
    return formatNumberFr(weight, 2);
  }
  return formatNumberFr(weight);
}

function formatWeightKgFr(weight: number): string {
  return `${formatWeightFr(weight)} kg`;
}

/** Exact hundredths-based DP for the Olympic preset (supports 1.25 kg plates accurately). */
function calculateOlympicLoad(targetWeight: number): CalculationResult {
  const toH = (w: number) => Math.round(w * 100);
  const fromH = (h: number) => Math.round(h) / 100;
  const emptyH = toH(DEMO_EQUIPMENT_OLY.empty_weight);

  const usable = [...DEMO_PLATES_OLY]
    .sort((a, b) => b.weight - a.weight)
    .map((p) => ({
      weight: p.weight,
      weightH: toH(p.weight),
      maxSlotCount: Math.floor(p.quantity / 2),
      color: p.color,
    }));

  type Combo = { counts: number[]; totalPlates: number };
  let dp = new Map<number, Combo>();
  dp.set(0, { counts: new Array(usable.length).fill(0), totalPlates: 0 });

  for (let i = 0; i < usable.length; i++) {
    const plate = usable[i];
    const nextDp = new Map<number, Combo>(dp);
    for (const [curH, combo] of dp.entries()) {
      for (let c = 1; c <= plate.maxSlotCount; c++) {
        const newH = curH + c * plate.weightH;
        const newPlates = combo.totalPlates + c;
        const existing = nextDp.get(newH);
        if (!existing || newPlates < existing.totalPlates) {
          const nextCounts = [...combo.counts];
          nextCounts[i] = c;
          nextDp.set(newH, { counts: nextCounts, totalPlates: newPlates });
        }
      }
    }
    dp = nextDp;
  }

  const configs: AchievableConfig[] = Array.from(dp.entries())
    .map(([slotH, combo]) => {
      const platesPerSide: PlateSelection[] = [];
      for (let i = 0; i < usable.length; i++) {
        if (combo.counts[i] > 0) {
          platesPerSide.push({
            weight: usable[i].weight,
            count: combo.counts[i],
            color: usable[i].color,
          });
        }
      }
      return {
        totalWeight: fromH(emptyH + slotH * 2),
        weightPerSide: fromH(slotH),
        platesPerSide,
        totalPlateCount: combo.totalPlates,
      };
    })
    .sort((a, b) => a.totalWeight - b.totalWeight);

  const safeTarget = Math.max(0, targetWeight);
  const targetH = toH(safeTarget);
  let exactMatch: AchievableConfig | null = null;
  let closestLower: AchievableConfig | null = null;
  let closestHigher: AchievableConfig | null = null;

  for (const cfg of configs) {
    const cfgH = toH(cfg.totalWeight);
    if (cfgH === targetH) {
      exactMatch = cfg;
      break;
    }
    if (cfgH < targetH) closestLower = cfg;
    else if (cfgH > targetH && !closestHigher) closestHigher = cfg;
  }

  let achieved: AchievableConfig;
  if (exactMatch) {
    achieved = exactMatch;
  } else if (closestLower && closestHigher) {
    achieved =
      Math.abs(safeTarget - closestLower.totalWeight) <= Math.abs(closestHigher.totalWeight - safeTarget)
        ? closestLower
        : closestHigher;
  } else {
    achieved = closestLower || closestHigher || configs[0];
  }

  const alerts: SafetyAlert[] = [];
  const checkWeight = Math.max(safeTarget, achieved.totalWeight);
  if (checkWeight > 300) {
    alerts.push({
      level: 'danger',
      message: 'Danger : charge > 300 kg (limite maximale barre olympique dépassée).',
    });
  } else if (checkWeight > 200) {
    alerts.push({
      level: 'warning',
      message: 'Alerte sécurité : charge > 200 kg (vérifiez vos chandelles et sécurités de rack).',
    });
  }

  return {
    mode: 'barbell',
    equipment: DEMO_EQUIPMENT_OLY,
    targetWeight: safeTarget,
    emptyWeight: DEMO_EQUIPMENT_OLY.empty_weight,
    isExact: Boolean(exactMatch),
    isBelowEmpty: targetH < emptyH,
    achieved,
    closestLower: exactMatch ? null : closestLower,
    closestHigher: exactMatch ? null : closestHigher,
    maxAchievableWeight: configs[configs.length - 1]?.totalWeight ?? 20,
    alerts,
    isInternalStack: false,
    simultaneousCount: 1,
  };
}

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
  if (weight >= 20) return { w: 14, h: 108, rx: 3 };
  if (weight >= 10) return { w: 13, h: 100, rx: 3 };
  if (weight >= 5) return { w: 11, h: 90, rx: 3 };
  if (weight >= 2) return { w: 9, h: 70, rx: 2.5 };
  if (weight >= 1) return { w: 7, h: 56, rx: 2 };
  return { w: 6, h: 46, rx: 2 };
}

/* -------------------------------------------------------------------------- */
/*  STATIC CONTENT (HOME, FEATURES, PRICING)                                  */
/* -------------------------------------------------------------------------- */

const HEATMAP_12W: number[][] = [
  [0, 2, 0, 3, 0, 2, 0],
  [1, 0, 3, 0, 2, 0, 1],
  [0, 3, 0, 2, 0, 3, 0],
  [2, 0, 2, 0, 3, 0, 0],
  [0, 3, 0, 3, 0, 2, 1],
  [2, 0, 3, 0, 2, 0, 0],
  [0, 2, 0, 3, 0, 3, 0],
  [3, 0, 2, 0, 3, 0, 1],
  [0, 3, 0, 3, 0, 2, 0],
  [2, 0, 3, 0, 3, 0, 0],
  [0, 3, 0, 2, 0, 3, 1],
  [3, 0, 3, 0, 3, 2, 0],
];

const HEATMAP_CELL_CLASS: Record<number, string> = {
  0: 'bg-surface-container-high border-outline/60',
  1: 'bg-primary/25 border-primary/30',
  2: 'bg-primary/55 border-primary/60',
  3: 'bg-primary border-primary',
};

const BEFORE_ITEMS = [
  'Calcul mental approximatif des disques 28 mm entre deux séries',
  'Notes iPhone éparpillées ou tableur Excel pénible sur smartphone',
  'Chronomètre séparé et écran qui s’éteint en plein repos',
  'Aucun calcul de 1RM Epley, ni vue sur le volume musculaire hebdo',
  'Apps génériques pensées uniquement pour des barres 20 kg de salle commerciale',
];

const AFTER_ITEMS = [
  'Calculateur exact au 0,5 kg calibré sur votre vrai stock de disques',
  'PWA mobile tactile ultra-rapide (steppers −/+) + Wake Lock intégré',
  'Chrono de repos automatique avec rappel de votre dernière séance',
  'Cockpit PC complet : Heatmap 12 semaines, 1RM Epley & Coach IA',
  'Rangs Bronze → Maître et Espace Coach Pro avec suivi d’élèves en direct',
];

const TESTIMONIALS = [
  {
    initials: 'LM',
    name: 'Lucas M.',
    role: 'HomeGym 28 mm · Kit 93 kg',
    metric: '+14 kg au Développé couché',
    quote:
      '« Avec ma barre 155 cm de 7,8 kg, toutes les applis me donnaient des charges fausses. Sur C28, je tape ma cible et je sais en une seconde quels disques charger. »',
  },
  {
    initials: 'SK',
    name: 'Sarah K.',
    role: 'Athlète intermédiaire · Rang Platine',
    metric: '4 séances / sem. depuis 5 mois',
    quote:
      '« La PWA sur iPhone pendant la séance + le Cockpit PC le dimanche pour analyser mes courbes 1RM et mon volume par muscle : je n’ai jamais été aussi régulière. »',
  },
  {
    initials: 'MD',
    name: 'Marc D.',
    role: 'Coach indépendant · 18 athlètes',
    metric: 'Templates envoyés en 1 clic',
    quote:
      '« Je partage mon code d’invitation, j’assigne mes séances avec mes consignes techniques par exercice et je suis les charges réelles de chaque élève sans fichier Excel. »',
  },
];

const RANK_LADDER = [
  { id: 'bronze', label: 'Bronze', minScore: '0 pts', color: '#CD7F32', barPct: 16 },
  { id: 'argent', label: 'Argent', minScore: '250 pts', color: '#CBD5E1', barPct: 30 },
  { id: 'or', label: 'Or', minScore: '600 pts', color: '#F59E0B', barPct: 48 },
  { id: 'platine', label: 'Platine', minScore: '1 100 pts', color: '#38BDF8', barPct: 66 },
  { id: 'diamant', label: 'Diamant', minScore: '1 800 pts', color: '#A855F7', barPct: 84 },
  { id: 'maitre', label: 'Maître', minScore: '2 600 pts', color: '#F97316', barPct: 100 },
];

const COMPARISON_ROWS: Array<{
  criterion: string;
  c28: string;
  notes: string;
  generic: string;
}> = [
  {
    criterion: 'Calculateur 28 mm & 50 mm sur stock réel',
    c28: 'Exact + schéma SVG',
    notes: 'Manuel',
    generic: 'Barres 20 kg seules',
  },
  {
    criterion: 'PWA Mobile + Cockpit PC synchronisés',
    c28: 'Inclus temps réel',
    notes: 'Basique',
    generic: 'Mobile uniquement',
  },
  {
    criterion: 'Chrono auto + Wake Lock + rappel séance',
    c28: 'Natifs en 1 tap',
    notes: 'Absent',
    generic: 'Partiel',
  },
  {
    criterion: 'Heatmap 12 sem. + 1RM Epley + volume muscle',
    c28: 'Automatique',
    notes: 'Formules manuelles',
    generic: 'Paywall élevé',
  },
  {
    criterion: 'Coach IA connecté à vos vraies stats',
    c28: 'Inclus (contexte réel)',
    notes: 'Absent',
    generic: 'Générique',
  },
  {
    criterion: 'Rangs Bronze → Maître & Espace Coach Pro',
    c28: 'Intégrés',
    notes: 'Absent',
    generic: 'Absent',
  },
  {
    criterion: 'Export JSON intégral & RGPD sans traceur',
    c28: '1 clic, 0 pub',
    notes: 'Copier-coller',
    generic: 'Données verrouillées',
  },
];

const PRICING_PLANS = [
  {
    id: 'free',
    name: 'Gratuit',
    monthlyPrice: '0 €',
    annualPrice: '0 €',
    annualSub: 'Gratuit à vie, sans carte bancaire',
    period: 'pour toujours',
    description: 'Tout l’essentiel pour structurer votre HomeGym 28 mm ou 50 mm.',
    highlighted: false,
    badge: null as string | null,
    cta: 'Créer mon compte gratuit',
    features: [
      'Calculateur de disques 28 mm & 50 mm complet',
      'Séances, exercices & historique illimités',
      'Chronomètre de repos automatique & Wake Lock (PWA)',
      'Système de rangs Bronze → Maître & Leaderboard',
      '5 messages Coach IA par mois',
    ],
  },
  {
    id: 'pro',
    name: 'Athlète Pro',
    monthlyPrice: '4,99 €',
    annualPrice: '3,75 €',
    annualSub: 'Facturé 45 € / an (−25 %)',
    period: '/ mois',
    description: 'L’arsenal analytique complet pour exploser vos records et suivre votre volume.',
    highlighted: true,
    badge: 'Populaire',
    cta: 'Passer Athlète Pro',
    features: [
      'Tout le plan Gratuit inclus',
      'Coach IA illimité connecté à vos vraies stats',
      'Cockpit PC complet, courbes 1RM Epley & Heatmap',
      'Alertes automatiques de double progression',
      'Export / Import JSON intégral en 1 clic',
    ],
  },
  {
    id: 'coach_pro',
    name: 'Coach Pro',
    monthlyPrice: '19,99 €',
    annualPrice: '14,99 €',
    annualSub: 'Facturé 179 € / an (−25 %)',
    period: '/ mois',
    description: 'Pilotez vos athlètes à distance depuis un seul cockpit professionnel.',
    highlighted: false,
    badge: 'Coachs',
    cta: 'Ouvrir un Espace Coach',
    features: [
      'Tout le plan Athlète Pro inclus',
      'Espace Coach dédié & code d’invitation unique',
      'Bibliothèque de templates de séances en 1 clic',
      'Attribution de programmes & consignes par exercice',
      'Messagerie directe et suivi d’assiduité en direct',
    ],
  },
];

const FAQ_ITEMS = [
  {
    question: 'Comment installer C28 sur iPhone ou Android sans passer par l’App Store ?',
    answer:
      'C28 est une Progressive Web App (PWA) complète. Sur iPhone (Safari), touchez le bouton Partager puis « Sur l’écran d’accueil ». Sur Android (Chrome), touchez « Installer l’application ». L’icône C28 s’affiche comme une app native, en plein écran, avec Wake Lock et chrono auto.',
  },
  {
    question: 'Est-ce compatible à la fois avec le matériel 28 mm (Decathlon) et les barres olympiques 50 mm ?',
    answer:
      'Oui. Vous configurez librement le poids à vide de vos barres (7,8 kg, 10 kg, 20 kg…), haltères et kettlebells, ainsi que votre stock exact de disques (0,5 kg, 1,25 kg, 2 kg, 2,5 kg, 5 kg, 10 kg, 20 kg…). Le calculateur s’adapte instantanément à votre inventaire.',
  },
  {
    question: 'Mes données m’appartiennent-elles ? Puis-je tout exporter ?',
    answer:
      'Absolument. Vous pouvez exporter l’intégralité de votre historique, de vos programmes et de votre matériel au format JSON en un clic depuis les Paramètres. Aucune revente de données, aucun traceur publicitaire, conformité RGPD totale.',
  },
  {
    question: 'Comment fonctionne l’Espace Coach Pro avec mes élèves ?',
    answer:
      'Depuis votre cockpit Coach Pro, partagez votre code d’invitation unique à vos athlètes. Une fois reliés, vous leur envoyez vos templates de séances en 1 clic avec vos consignes par exercice, et vous suivez leurs charges, séries et assiduité en temps réel.',
  },
  {
    question: 'Puis-je annuler mon abonnement Athlète Pro ou Coach Pro à tout moment ?',
    answer:
      'Oui, sans aucun engagement. L’annulation se fait en un clic depuis votre compte. À la fin de la période payée, votre compte bascule automatiquement sur le plan Gratuit et vous conservez 100 % de votre historique de séances.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onGetStarted }) => {
  const [route, setRoute] = useState<LandingRoute>(() =>
    typeof window !== 'undefined' ? pathToRoute(window.location.pathname) : 'home'
  );
  const [demoPreset, setDemoPreset] = useState<DemoPresetId>('barbell_28');
  const [targetWeight, setTargetWeight] = useState<number>(37.8);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('annual');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [showLegalModal, setShowLegalModal] = useState(false);

  useEffect(() => {
    const onPopState = () => setRoute(pathToRoute(window.location.pathname));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (next: LandingRoute) => {
    setRoute(next);
    const nextPath = ROUTE_TO_PATH[next];
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const activePresetMeta = useMemo(
    () => DEMO_PRESETS.find((p) => p.id === demoPreset) ?? DEMO_PRESETS[0],
    [demoPreset]
  );

  const activeDemoPlates = demoPreset === 'barbell_oly' ? DEMO_PLATES_OLY : DEMO_PLATES_28;

  const activeStockTotalKg = useMemo(
    () => activeDemoPlates.reduce((sum, p) => sum + p.weight * p.quantity, 0),
    [activeDemoPlates]
  );

  const calcResult: CalculationResult | null = useMemo(() => {
    if (demoPreset === 'barbell_oly') {
      return calculateOlympicLoad(targetWeight);
    }
    return calculatePlateLoad(activePresetMeta.mode, targetWeight, DEMO_EQUIPMENT_28, DEMO_PLATES_28);
  }, [demoPreset, activePresetMeta.mode, targetWeight]);

  const flatPlates = useMemo(
    () => (calcResult ? flattenPlates(calcResult.achieved.platesPerSide) : []),
    [calcResult]
  );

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

  const handlePresetChange = (nextId: DemoPresetId) => {
    setDemoPreset(nextId);
    const preset = DEMO_PRESETS.find((p) => p.id === nextId);
    if (preset) {
      setTargetWeight(preset.defaultTarget);
    }
  };

  const adjustWeight = (delta: number) => {
    setTargetWeight((prev) => Math.max(0, Math.round((prev + delta) * 100) / 100));
  };

  return (
    <div className="min-h-dvh bg-surface text-on-surface selection:bg-primary/30 selection:text-on-surface">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-outline bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-3 text-left"
          >
            <div className="h-9 w-9 overflow-hidden rounded-xl bg-primary">
              <img
                src="/icons/logo.webp"
                alt="Logo C28"
                className="h-full w-full scale-[1.56] object-cover"
              />
            </div>
            <div className="leading-tight">
              <span className="block font-headline text-base font-extrabold tracking-tight text-on-surface">
                Mon HomeGym
              </span>
              <span className="block font-mono text-[10px] font-semibold tracking-wider text-on-surface-variant uppercase">
                C28 · 28 mm &amp; 50 mm
              </span>
            </div>
          </button>

          <nav className="hidden items-center gap-1.5 text-xs font-medium md:flex" aria-label="Navigation principale">
            {LANDING_NAV.map((item) => {
              const active = route === item.id;
              return (
                <a
                  key={item.id}
                  href={item.path}
                  onClick={(e) => {
                    e.preventDefault();
                    navigate(item.id);
                  }}
                  className={`rounded-lg border px-3 py-1.5 font-label text-xs font-semibold transition-colors ${
                    active
                      ? 'border-primary/40 bg-primary-container text-on-primary-container'
                      : 'border-transparent text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => onGetStarted('login')}
              className="min-h-[38px] rounded-xl border border-outline bg-surface-container px-3.5 font-label text-xs font-semibold text-on-surface transition-colors hover:border-outline-variant hover:bg-surface-container-high"
            >
              Se connecter
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('register')}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-primary px-3.5 font-label text-xs font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-95"
            >
              <span>Créer mon compte</span>
              <ArrowRight className="hidden h-3.5 w-3.5 sm:inline" />
            </button>
          </div>
        </div>

        {/* Mobile sub-nav */}
        <nav
          className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-t border-outline px-4 py-2 md:hidden"
          aria-label="Navigation mobile"
        >
          {LANDING_NAV.map((item) => {
            const active = route === item.id;
            return (
              <a
                key={item.id}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(item.id);
                }}
                className={`shrink-0 rounded-full border px-3 py-1 font-label text-xs font-semibold transition-colors ${
                  active
                    ? 'border-primary/40 bg-primary-container text-on-primary-container'
                    : 'border-outline bg-surface-container text-on-surface-variant'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>
      </header>

      <main className="min-h-[calc(100dvh-10rem)]">
        {/* ================================================================ */}
        {/* PAGE 1: ACCUEIL (/)                                              */}
        {/* ================================================================ */}
        {route === 'home' && (
          <>
            {/* Hero + Dual-UI Visual Mockup Showcase */}
            <section className="border-b border-outline">
              <div className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 sm:pt-18 sm:pb-20">
                <div className="mx-auto max-w-3xl text-center">
                  <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary-container px-3.5 py-1 text-xs font-semibold text-on-primary-container">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>PWA Terrain · Cockpit PC · Coach IA · Rangs Bronze → Maître</span>
                  </div>

                  <h1 className="font-headline text-3xl font-extrabold tracking-tight text-on-surface sm:text-5xl sm:leading-[1.08]">
                    Maîtrisez chaque kilo. Du HomeGym 28 mm au Cockpit PC.
                  </h1>

                  <p className="mx-auto mt-5 max-w-2xl font-body text-sm leading-relaxed text-on-surface-variant sm:text-base">
                    Calculez vos disques au 0,5 kg près, loguez vos séries en 1 tap sur iPhone avec chrono auto, puis
                    pilotez vos courbes 1RM, votre Heatmap 12 semaines et votre Coach IA sur grand écran.
                  </p>

                  {/* Dual CTAs */}
                  <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => onGetStarted('register')}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 font-label text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-95 sm:w-auto"
                    >
                      <span>Créer mon compte gratuit (30 sec)</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('calculator')}
                      className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-outline bg-surface-container px-6 font-label text-sm font-semibold text-on-surface transition-colors hover:border-primary/60 hover:bg-surface-container-high sm:w-auto"
                    >
                      <Calculator className="h-4 w-4 text-primary" />
                      <span>Tester le calculateur sans compte →</span>
                    </button>
                  </div>

                  {/* Trust Strip Badges */}
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-[11px] font-medium text-on-surface-variant">
                    {[
                      'Sans App Store',
                      'iPhone/Android/PC',
                      'Sans carte bancaire',
                      'Export JSON',
                    ].map((badge) => (
                      <span
                        key={badge}
                        className="inline-flex items-center gap-1.5 rounded-full border border-outline bg-surface-container px-3 py-1 font-label text-on-surface-variant"
                      >
                        <Check className="h-3 w-3 text-secondary" />
                        <span>{badge}</span>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Dual-UI Visual Mockup Showcase */}
                <div className="mt-12 grid items-stretch gap-5 lg:grid-cols-12">
                  {/* LEFT (4 cols): iPhone PWA Mockup Frame */}
                  <div className="flex flex-col lg:col-span-4">
                    <div className="flex h-full flex-col justify-between rounded-[28px] border-2 border-outline-variant bg-surface p-3">
                      <div>
                        {/* iPhone Notch & Status Bar */}
                        <div className="mb-3 flex items-center justify-between px-2 pt-0.5">
                          <span className="font-mono text-[10px] font-semibold text-on-surface-variant tabular-nums">
                            18:42
                          </span>
                          <div className="h-4 w-20 rounded-full bg-surface-container-high border border-outline" />
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-secondary">
                            <span className="h-1.5 w-1.5 rounded-full bg-secondary" />
                            PWA
                          </span>
                        </div>

                        {/* Active Workout Header */}
                        <div className="rounded-2xl border border-outline bg-surface-container p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-md border border-primary/40 bg-primary-container px-2 py-0.5 font-mono text-[10px] font-bold text-on-primary-container uppercase">
                              Séance en cours
                            </span>
                            <span className="font-mono text-[11px] font-semibold text-on-surface-variant tabular-nums">
                              Série 3/4
                            </span>
                          </div>

                          <h2 className="mt-2 font-headline text-sm font-extrabold text-on-surface">
                            Développé couché barre
                          </h2>
                          <p className="mt-0.5 font-mono text-xs font-bold text-primary tabular-nums">
                            {formatKg(42.8)} × 10 reps
                          </p>
                          <p className="mt-0.5 font-body text-[11px] text-on-surface-variant">
                            Barre 7,8 kg · 3×5 kg + 1×2 kg + 1×0,5 kg / côté
                          </p>

                          {/* Completed Sets Badges */}
                          <div className="mt-3 space-y-1.5 border-t border-outline pt-3">
                            {[
                              { set: 'S1', load: '42,8 kg × 10', done: true },
                              { set: 'S2', load: '42,8 kg × 10', done: true },
                              { set: 'S3', load: '42,8 kg × 10', done: false },
                            ].map((row) => (
                              <div
                                key={row.set}
                                className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-xs ${
                                  row.done
                                    ? 'border-secondary/40 bg-secondary-container text-on-secondary-container'
                                    : 'border-primary/50 bg-surface-container-high text-on-surface'
                                }`}
                              >
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[11px] font-bold tabular-nums">{row.set}</span>
                                  <span className="font-mono text-[11px] font-semibold tabular-nums">{row.load}</span>
                                </div>
                                {row.done ? (
                                  <span className="inline-flex items-center gap-1 font-label text-[10px] font-bold">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-secondary" />
                                    Validée
                                  </span>
                                ) : (
                                  <span className="rounded-md bg-primary px-2 py-0.5 font-label text-[10px] font-bold text-on-primary">
                                    En cours
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Live Orange Rest Timer Pill */}
                      <div className="mt-3 flex items-center justify-between rounded-2xl border border-primary/50 bg-primary-container px-3.5 py-2.5">
                        <div className="flex items-center gap-2">
                          <Timer className="h-4 w-4 text-primary" />
                          <div>
                            <span className="block font-label text-[10px] font-semibold text-on-primary-container uppercase">
                              Repos auto
                            </span>
                            <span className="font-mono text-sm font-extrabold text-primary tabular-nums">
                              01:12 <span className="text-xs font-semibold text-on-primary-container">/ 01:30</span>
                            </span>
                          </div>
                        </div>
                        <span className="rounded-lg border border-primary/40 bg-surface px-2 py-1 font-mono text-[10px] font-bold text-on-surface tabular-nums">
                          +15s
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* RIGHT (8 cols): PC Cockpit Desktop Mockup Frame */}
                  <div className="flex flex-col lg:col-span-8">
                    <div className="flex h-full flex-col justify-between rounded-2xl border border-outline-variant bg-surface p-4 sm:p-5">
                      <div>
                        {/* Mini Window Bar */}
                        <div className="mb-4 flex items-center justify-between border-b border-outline pb-3">
                          <div className="flex items-center gap-1.5">
                            <span className="h-2.5 w-2.5 rounded-full bg-error/80" />
                            <span className="h-2.5 w-2.5 rounded-full bg-warning/80" />
                            <span className="h-2.5 w-2.5 rounded-full bg-secondary/80" />
                            <span className="ml-2 rounded-md border border-outline bg-surface-container px-2.5 py-0.5 font-mono text-[10px] text-on-surface-variant">
                              monhomegym.app / cockpit-pc
                            </span>
                          </div>
                          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold text-primary uppercase">
                            <Monitor className="h-3.5 w-3.5" />
                            Cockpit PC
                          </span>
                        </div>

                        {/* 3 Mini KPIs */}
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div className="rounded-xl border border-outline bg-surface-container p-3.5">
                            <div className="flex items-center justify-between">
                              <span className="font-label text-[11px] font-semibold text-on-surface-variant">
                                Rang actuel
                              </span>
                              <Trophy className="h-4 w-4 text-[#A855F7]" />
                            </div>
                            <div className="mt-1.5 font-headline text-base font-extrabold text-on-surface">
                              Rang Diamant
                            </div>
                            <div className="mt-0.5 font-mono text-xs font-bold text-[#A855F7] tabular-nums">
                              1 940 pts · Top 8 %
                            </div>
                          </div>

                          <div className="rounded-xl border border-outline bg-surface-container p-3.5">
                            <div className="flex items-center justify-between">
                              <span className="font-label text-[11px] font-semibold text-on-surface-variant">
                                Force (1RM Epley)
                              </span>
                              <TrendingUp className="h-4 w-4 text-secondary" />
                            </div>
                            <div className="mt-1.5 font-mono text-base font-extrabold text-secondary tabular-nums">
                              +12,4 % 1RM
                            </div>
                            <div className="mt-0.5 font-body text-[11px] text-on-surface-variant">
                              Sur les 90 derniers jours
                            </div>
                          </div>

                          <div className="rounded-xl border border-outline bg-surface-container p-3.5">
                            <div className="flex items-center justify-between">
                              <span className="font-label text-[11px] font-semibold text-on-surface-variant">
                                Volume mensuel
                              </span>
                              <Flame className="h-4 w-4 text-primary" />
                            </div>
                            <div className="mt-1.5 font-mono text-base font-extrabold text-on-surface tabular-nums">
                              Tonnage 14,2 t
                            </div>
                            <div className="mt-0.5 font-body text-[11px] text-on-surface-variant">
                              16 séances validées
                            </div>
                          </div>
                        </div>

                        {/* Mini 12-week Orange Activity Heatmap Grid */}
                        <div className="mt-4 rounded-xl border border-outline bg-surface-container p-4">
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-headline text-xs font-bold text-on-surface">
                                Assiduité — 12 dernières semaines
                              </span>
                              <span className="ml-2 font-mono text-[11px] text-secondary tabular-nums">
                                Série active : 6 sem.
                              </span>
                            </div>
                            <div className="flex items-center gap-1 text-[10px] text-on-surface-variant">
                              <span>Repos</span>
                              {[0, 1, 2, 3].map((lvl) => (
                                <span
                                  key={lvl}
                                  className={`h-2.5 w-2.5 rounded-[2px] border ${HEATMAP_CELL_CLASS[lvl]}`}
                                />
                              ))}
                              <span>Intense</span>
                            </div>
                          </div>

                          <div className="grid grid-cols-12 gap-1.5" aria-label="Heatmap d'activité sur 12 semaines">
                            {HEATMAP_12W.map((week, wIdx) => (
                              <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                                {week.map((level, dIdx) => (
                                  <div
                                    key={`${wIdx}-${dIdx}`}
                                    className={`aspect-square w-full rounded-[3px] border ${HEATMAP_CELL_CLASS[level]}`}
                                  />
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Coach IA Insight Pill */}
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary-container px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary/40 bg-surface text-primary">
                            <Bot className="h-4 w-4" />
                          </div>
                          <div>
                            <span className="block font-mono text-[10px] font-bold text-primary uppercase">
                              Coach IA · Double progression détectée
                            </span>
                            <span className="font-body text-xs font-semibold text-on-primary-container">
                              « Prêt à monter (+2 kg) au Développé couché »
                            </span>
                          </div>
                        </div>
                        <span className="rounded-lg border border-primary/40 bg-surface px-2.5 py-1 font-mono text-[11px] font-bold text-primary tabular-nums">
                          44,8 kg cible
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Section Avant / Après C28 */}
            <section className="border-b border-outline bg-surface-container/40">
              <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18">
                <div className="mb-8 max-w-2xl">
                  <span className="font-mono text-xs font-semibold text-primary uppercase">
                    Avant / Après C28
                  </span>
                  <h2 className="mt-2 font-headline text-2xl font-extrabold tracking-tight text-on-surface sm:text-3xl">
                    Fini le bricolage entre deux séries.
                  </h2>
                </div>

                <div className="grid gap-5 md:grid-cols-2">
                  {/* Sans C28 */}
                  <div className="rounded-2xl border border-outline bg-surface-container p-6">
                    <div className="mb-4 flex items-center justify-between border-b border-outline pb-3">
                      <h3 className="font-headline text-base font-extrabold text-on-surface-variant">
                        Sans C28
                      </h3>
                      <span className="rounded-full border border-outline bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-on-surface-variant uppercase">
                        Friction quotidienne
                      </span>
                    </div>
                    <ul className="space-y-3">
                      {BEFORE_ITEMS.map((item) => (
                        <li key={item} className="flex items-start gap-3 font-body text-sm text-on-surface-variant">
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-outline bg-surface text-on-surface-variant">
                            <X className="h-3.5 w-3.5" />
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Avec C28 */}
                  <div className="rounded-2xl border border-secondary/40 bg-surface-container p-6">
                    <div className="mb-4 flex items-center justify-between border-b border-outline pb-3">
                      <h3 className="font-headline text-base font-extrabold text-on-surface">
                        Avec C28 — Mon HomeGym
                      </h3>
                      <span className="rounded-full border border-secondary/40 bg-secondary-container px-2.5 py-0.5 font-mono text-[10px] font-semibold text-on-secondary-container uppercase">
                        Progression mesurée
                      </span>
                    </div>
                    <ul className="space-y-3">
                      {AFTER_ITEMS.map((item) => (
                        <li key={item} className="flex items-start gap-3 font-body text-sm text-on-surface">
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-secondary/40 bg-secondary-container text-secondary">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            </section>

            {/* Preuve sociale (3 Témoignages) */}
            <section className="border-b border-outline">
              <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18">
                <div className="mb-8 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                  <div>
                    <span className="font-mono text-xs font-semibold text-primary uppercase">
                      Preuve sociale
                    </span>
                    <h2 className="mt-2 font-headline text-2xl font-extrabold tracking-tight text-on-surface sm:text-3xl">
                      Adopté par les pratiquants HomeGym &amp; les coachs.
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => onGetStarted('register')}
                    className="inline-flex min-h-[40px] w-fit items-center gap-1.5 rounded-xl bg-primary px-4 font-label text-xs font-semibold text-on-primary transition-colors hover:bg-primary-70"
                  >
                    <span>Rejoindre C28 gratuitement</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-3">
                  {TESTIMONIALS.map((t) => (
                    <article
                      key={t.name}
                      className="flex flex-col justify-between rounded-2xl border border-outline bg-surface-container p-5"
                    >
                      <div>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-secondary/40 bg-secondary-container px-2.5 py-0.5 font-mono text-[10px] font-semibold text-on-secondary-container">
                          <Zap className="h-3 w-3" />
                          {t.metric}
                        </span>
                        <p className="mt-4 font-body text-sm leading-relaxed text-on-surface">{t.quote}</p>
                      </div>

                      <div className="mt-5 flex items-center gap-3 border-t border-outline pt-4">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary-container font-mono text-xs font-bold text-on-primary-container">
                          {t.initials}
                        </div>
                        <div className="leading-tight">
                          <div className="font-headline text-sm font-bold text-on-surface">{t.name}</div>
                          <div className="font-body text-xs text-on-surface-variant">{t.role}</div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>

                {/* Quick-route cards at the bottom */}
                <div className="mt-10 grid gap-3 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => navigate('calculator')}
                    className="group flex items-center justify-between rounded-2xl border border-outline bg-surface-container p-4 text-left transition-colors hover:border-primary"
                  >
                    <div>
                      <div className="font-headline text-sm font-bold text-on-surface">Calculateur gratuit</div>
                      <div className="mt-0.5 text-xs text-on-surface-variant">
                        Barre 28 mm, Olympique 50 mm, Haltères, KB
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('features')}
                    className="group flex items-center justify-between rounded-2xl border border-outline bg-surface-container p-4 text-left transition-colors hover:border-primary"
                  >
                    <div>
                      <div className="font-headline text-sm font-bold text-on-surface">Fonctionnalités</div>
                      <div className="mt-0.5 text-xs text-on-surface-variant">
                        PWA iPhone, Cockpit PC, Coach IA, Rangs
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('pricing')}
                    className="group flex items-center justify-between rounded-2xl border border-outline bg-surface-container p-4 text-left transition-colors hover:border-primary"
                  >
                    <div>
                      <div className="font-headline text-sm font-bold text-on-surface">Tarifs transparents</div>
                      <div className="mt-0.5 text-xs text-on-surface-variant">
                        Gratuit à vie, Athlète Pro &amp; Coach Pro
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
                  </button>
                </div>
              </div>
            </section>
          </>
        )}

        {/* ================================================================ */}
        {/* PAGE 2: CALCULATEUR (/calculateur)                               */}
        {/* ================================================================ */}
        {route === 'calculator' && (
          <section id="demo-calculateur" className="border-b border-outline bg-surface-container/30">
            <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
              <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
                <div>
                  <div className="mb-2 inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-primary uppercase">
                    <Calculator className="h-3.5 w-3.5" />
                    <span>Calculateur gratuit · 28 mm &amp; 50 mm</span>
                  </div>
                  <h1 className="font-headline text-2xl font-extrabold tracking-tight text-on-surface sm:text-3xl">
                    Calculez vos disques au demi-kilo près, avec schéma en direct.
                  </h1>
                  <p className="mt-1.5 max-w-2xl font-body text-sm text-on-surface-variant">
                    Choisissez l’un des 5 agrès préconfigurés (barre 28 mm, barre olympique 20 kg, haltères ou
                    kettlebell) et ajustez votre charge cible.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onGetStarted('register')}
                  className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-primary/40 bg-primary-container px-4 font-label text-xs font-semibold text-on-primary-container transition-colors hover:bg-primary/20"
                >
                  <span>Personnaliser mon propre matériel</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="grid gap-5 lg:grid-cols-12">
                {/* Left Controls (5 cols) */}
                <div className="flex flex-col justify-between rounded-2xl border border-outline bg-surface-container p-5 lg:col-span-5">
                  <div className="space-y-5">
                    {/* 5 Equipment Presets */}
                    <div>
                      <span className="mb-2 block font-label text-xs font-semibold text-on-surface-variant uppercase">
                        1. Choisir l’équipement (5 presets)
                      </span>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {DEMO_PRESETS.map((opt) => {
                          const active = demoPreset === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handlePresetChange(opt.id)}
                              className={`flex min-h-[42px] items-center justify-between gap-2 rounded-xl border px-3 text-left font-label text-xs font-semibold transition-colors ${
                                active
                                  ? 'border-primary bg-primary-container text-on-primary-container'
                                  : 'border-outline bg-surface text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
                              }`}
                            >
                              <span className="truncate">{opt.label}</span>
                              <span
                                className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                                  active ? 'bg-primary text-on-primary' : 'bg-surface-container-high text-on-surface-variant'
                                }`}
                              >
                                {opt.shortLabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Target Weight Input + 8 Quick Steppers */}
                    <div>
                      <span className="mb-2 block font-label text-xs font-semibold text-on-surface-variant uppercase">
                        2. Charge cible {activePresetMeta.mode === 'dumbbell_2' ? '(par haltère)' : '(totale)'}
                      </span>

                      <div className="relative">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="350"
                          value={Number.isNaN(targetWeight) ? '' : targetWeight}
                          onChange={(e) => {
                            const parsed = parseFloat(e.target.value);
                            setTargetWeight(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
                          }}
                          aria-label="Charge cible en kilogrammes"
                          className="h-12 w-full rounded-xl border border-outline bg-surface pr-12 pl-4 font-mono text-2xl font-bold text-primary tabular-nums focus:border-primary focus:outline-none"
                        />
                        <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 font-mono text-sm font-semibold text-on-surface-variant">
                          kg
                        </span>
                      </div>

                      {/* 8 Quick Steppers: -5, -2, -1, -0,5, +0,5, +1, +2, +5 */}
                      <div className="mt-3 grid grid-cols-4 gap-2">
                        {QUICK_DELTAS.map((delta) => {
                          const isPositive = delta > 0;
                          return (
                            <button
                              key={delta}
                              type="button"
                              onClick={() => adjustWeight(delta)}
                              className={`min-h-[40px] rounded-xl border font-mono text-xs font-bold tabular-nums transition-colors active:scale-95 ${
                                isPositive
                                  ? 'border-primary/40 bg-primary-container text-on-primary-container hover:border-primary'
                                  : 'border-outline bg-surface-container-high text-on-surface hover:border-outline-variant'
                              }`}
                            >
                              {isPositive ? `+${formatNumberFr(delta)}` : formatNumberFr(delta)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Built-in Kit Summary */}
                  <div className="mt-5 rounded-xl border border-outline bg-surface p-3.5">
                    <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-on-surface-variant uppercase">
                      <span>
                        {demoPreset === 'barbell_oly' ? 'Stock démo Olympique 50 mm' : 'Stock démo HomeGym 28 mm'}
                      </span>
                      <span className="font-mono text-on-surface tabular-nums">
                        {formatWeightKgFr(activeStockTotalKg)} total
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeDemoPlates.map((p) => (
                        <span
                          key={p.id}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-outline bg-surface-container px-2.5 py-1 font-mono text-xs text-on-surface tabular-nums"
                        >
                          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                          <span>
                            {p.quantity}×{formatWeightFr(p.weight)} kg
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Live Visual & Breakdown (7 cols) */}
                <div className="flex flex-col justify-between rounded-2xl border border-outline bg-surface-container p-5 lg:col-span-7">
                  {calcResult && (
                    <div className="space-y-4">
                      {/* Header Result + Exact/Closest Badge */}
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline pb-4">
                        <div>
                          <span className="block font-label text-xs font-semibold text-on-surface-variant">
                            {calcResult.equipment.name} · À vide : {formatWeightKgFr(calcResult.emptyWeight)}
                          </span>
                          <div className="mt-1 flex items-baseline gap-2.5">
                            <span className="font-mono text-3xl font-extrabold text-on-surface tabular-nums">
                              {formatWeightKgFr(calcResult.achieved.totalWeight)}
                            </span>
                            {calcResult.simultaneousCount === 2 && (
                              <span className="font-mono text-xs font-semibold text-on-surface-variant tabular-nums">
                                / haltère ({formatWeightKgFr(calcResult.achieved.totalWeight * 2)} au total)
                              </span>
                            )}
                          </div>
                        </div>

                        {calcResult.isExact ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-secondary/40 bg-secondary-container px-3 py-1 font-label text-xs font-semibold text-on-secondary-container">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Charge exacte</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning-container px-3 py-1 font-label text-xs font-semibold text-on-warning-container">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            <span>Plus proche (cible {formatWeightKgFr(calcResult.targetWeight)})</span>
                          </span>
                        )}
                      </div>

                      {/* Proportional SVG Diagram */}
                      <div className="rounded-xl border border-outline bg-surface p-3.5">
                        <div className="mb-1 flex items-center justify-between text-xs">
                          <span className="font-label font-semibold text-on-surface-variant">
                            {calcResult.isInternalStack
                              ? 'Chargement interne Kettlebell'
                              : calcResult.simultaneousCount === 2
                                ? 'Schéma symétrique (×2 haltères)'
                                : 'Schéma symétrique proportionnel'}
                          </span>
                          <span className="font-mono font-bold text-primary tabular-nums">
                            +{formatWeightKgFr(calcResult.achieved.weightPerSide)}{' '}
                            {calcResult.isInternalStack ? 'internes' : '/ côté'}
                          </span>
                        </div>

                        {calcResult.isInternalStack ? (
                          <svg viewBox="0 0 340 140" className="mx-auto h-auto w-full max-w-md" role="img" aria-label="Schéma Kettlebell">
                            <path
                              d="M126 48 C126 14, 214 14, 214 48"
                              fill="none"
                              stroke="#71717A"
                              strokeWidth="12"
                              strokeLinecap="round"
                            />
                            <rect
                              x="96"
                              y="42"
                              width="148"
                              height="88"
                              rx="28"
                              fill="#1C1C21"
                              stroke="#52525B"
                              strokeWidth="3"
                            />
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
                                À vide ({formatWeightKgFr(calcResult.emptyWeight)})
                              </text>
                            ) : (
                              flatPlates.slice(0, 6).map((p, idx) => {
                                const y = 114 - (idx + 1) * 11;
                                return (
                                  <rect
                                    key={idx}
                                    x="114"
                                    y={y}
                                    width="112"
                                    height="9"
                                    rx="3"
                                    fill={p.color}
                                    stroke="#09090B"
                                    strokeWidth="1"
                                  />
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
                          <svg
                            viewBox="0 0 340 132"
                            className="mx-auto h-auto w-full max-w-lg"
                            role="img"
                            aria-label="Schéma de chargement proportionnel"
                          >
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

                            {/* Red Outer Collar Clamps */}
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

                            <text
                              x="170"
                              y="126"
                              textAnchor="middle"
                              fill="#A1A1AA"
                              fontFamily="Spline Sans Mono, monospace"
                              fontSize="10"
                              fontWeight="600"
                            >
                              {formatWeightKgFr(calcResult.achieved.totalWeight)} total ·{' '}
                              {formatWeightKgFr(calcResult.emptyWeight)} à vide
                            </text>
                          </svg>
                        )}
                      </div>

                      {/* Plates Breakdown */}
                      <div>
                        <span className="mb-2 block font-label text-xs font-semibold text-on-surface-variant uppercase">
                          {calcResult.isInternalStack
                            ? 'Disques à insérer dans le kettlebell'
                            : calcResult.simultaneousCount === 2
                              ? 'Disques par côté (sur chacun des 2 haltères)'
                              : 'Disques à charger par côté'}
                        </span>

                        {calcResult.achieved.platesPerSide.length === 0 ? (
                          <div className="rounded-xl border border-outline bg-surface px-4 py-3.5 text-center font-body text-xs text-on-surface-variant">
                            Aucun disque à ajouter — utilisez la charge à vide ({formatWeightKgFr(calcResult.emptyWeight)}).
                          </div>
                        ) : (
                          <div className="grid gap-2 sm:grid-cols-3">
                            {calcResult.achieved.platesPerSide.map((plate) => (
                              <div
                                key={plate.weight}
                                className="flex items-center justify-between rounded-xl border border-outline bg-surface px-3.5 py-2.5"
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className="h-3.5 w-3.5 rounded-full"
                                    style={{ backgroundColor: plate.color }}
                                  />
                                  <span className="font-mono text-sm font-bold text-on-surface tabular-nums">
                                    {formatWeightKgFr(plate.weight)}
                                  </span>
                                </div>
                                <span className="rounded-lg bg-surface-container-high px-2 py-0.5 font-mono text-xs font-bold text-primary tabular-nums">
                                  × {plate.count}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Closest Suggestions */}
                      {!calcResult.isExact && (calcResult.closestLower || calcResult.closestHigher) && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-outline bg-surface px-3.5 py-2.5 text-xs">
                          <span className="text-on-surface-variant">Paliers atteignables :</span>
                          {calcResult.closestLower && (
                            <button
                              type="button"
                              onClick={() => setTargetWeight(calcResult.closestLower!.totalWeight)}
                              className="rounded-lg border border-outline bg-surface-container px-2.5 py-1 font-mono font-semibold text-on-surface tabular-nums hover:border-primary"
                            >
                              {formatWeightKgFr(calcResult.closestLower.totalWeight)}
                            </button>
                          )}
                          {calcResult.closestHigher && (
                            <button
                              type="button"
                              onClick={() => setTargetWeight(calcResult.closestHigher!.totalWeight)}
                              className="rounded-lg border border-outline bg-surface-container px-2.5 py-1 font-mono font-semibold text-primary tabular-nums hover:border-primary"
                            >
                              {formatWeightKgFr(calcResult.closestHigher.totalWeight)}
                            </button>
                          )}
                        </div>
                      )}

                      {/* Safety Status Badge */}
                      <div className="space-y-2">
                        {calcResult.alerts.length === 0 ? (
                          <span
                            role="status"
                            className="inline-flex items-center gap-1.5 rounded-full border border-secondary/40 bg-secondary-container px-3 py-1.5 font-label text-xs font-semibold text-on-secondary-container"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {activePresetMeta.mode === 'barbell'
                              ? `Sécurité OK (max conseillé ${formatKg(calcResult.equipment.max_weight_warning ?? 100)})`
                              : activePresetMeta.mode === 'kettlebell'
                                ? `Sécurité Kettlebell OK (max ${formatKg(calcResult.equipment.max_weight_danger ?? 24)})`
                                : `Sécurité haltère OK (max ${formatKg(calcResult.equipment.max_weight_per_side ?? 15)} / côté)`}
                          </span>
                        ) : (
                          calcResult.alerts.map((alert, idx) => (
                            <div
                              key={idx}
                              role="alert"
                              className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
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
                    </div>
                  )}

                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-outline pt-3.5 text-[11px] text-on-surface-variant">
                    <span>
                      Max réalisable avec ce kit :{' '}
                      <strong className="font-mono text-on-surface tabular-nums">
                        {calcResult ? formatWeightKgFr(calcResult.maxAchievableWeight) : '—'}
                      </strong>
                    </span>
                    <span>Optimisation automatique du nombre de disques</span>
                  </div>
                </div>
              </div>

              {/* Strong Conversion CTA Banner */}
              <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-2xl border border-primary/40 bg-primary-container p-6 sm:flex-row sm:items-center">
                <div className="max-w-2xl">
                  <span className="font-mono text-[11px] font-bold text-primary uppercase">
                    Passez à votre propre matériel
                  </span>
                  <h2 className="mt-1 font-headline text-lg font-extrabold text-on-surface">
                    Enregistrez votre propre stock de disques et lancez vos séances avec ce calculateur
                  </h2>
                  <p className="mt-1 font-body text-xs text-on-primary-container">
                    Définissez vos barres 28 mm / 50 mm, haltères, kettlebells et quantités exactes de disques en 30
                    secondes.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onGetStarted('register')}
                  className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 font-label text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-95"
                >
                  <span>Créer mon compte gratuit</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ================================================================ */}
        {/* PAGE 3: FONCTIONNALITÉS (/fonctionnalites)                       */}
        {/* ================================================================ */}
        {route === 'features' && (
          <section id="fonctionnalites" className="border-b border-outline">
            <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
              <div className="mb-12 max-w-2xl">
                <span className="font-mono text-xs font-semibold text-primary uppercase">
                  Écosystème complet
                </span>
                <h1 className="mt-2 font-headline text-3xl font-extrabold tracking-tight text-on-surface sm:text-4xl">
                  Pensé pour la salle à la maison, calibré pour la performance.
                </h1>
                <p className="mt-3 font-body text-sm text-on-surface-variant sm:text-base">
                  Trois piliers complémentaires : une PWA ultra-réactive sous la barre, un Cockpit PC analytique avec
                  Coach IA, et un système de rangs doublé d’un Espace Coach Pro.
                </p>
              </div>

              <div className="space-y-8">
                {/* PILLAR 1: À l'entraînement (PWA iPhone) */}
                <div className="grid items-center gap-6 rounded-2xl border border-outline bg-surface-container p-6 lg:grid-cols-12">
                  <div className="lg:col-span-6">
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary-container px-3 py-1 font-mono text-[11px] font-bold text-on-primary-container uppercase">
                      <Smartphone className="h-3.5 w-3.5" />
                      Pilier 01 · Terrain
                    </div>
                    <h2 className="font-headline text-xl font-extrabold text-on-surface sm:text-2xl">
                      À l’entraînement (PWA iPhone &amp; Android)
                    </h2>
                    <p className="mt-2 font-body text-sm leading-relaxed text-on-surface-variant">
                      Conçue pour être utilisée d’une seule main entre deux séries, sans jamais quitter votre séance ni
                      perdre le fil de vos charges.
                    </p>
                    <ul className="mt-5 space-y-2.5">
                      {[
                        'Steppers tactiles −/+ pour ajuster charge et répétitions en 1 tap',
                        'Chronomètre de repos automatique avec alertes sonores',
                        'Wake Lock intégré : l’écran reste allumé pendant toute la séance',
                        'Rappel automatique de la dernière séance (poids, reps, progression)',
                        'Consignes techniques de votre coach affichées sous chaque exercice',
                      ].map((point) => (
                        <li key={point} className="flex items-start gap-2.5 text-xs text-on-surface sm:text-sm">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Illustration Pillar 1 */}
                  <div className="rounded-2xl border border-outline-variant bg-surface p-4 lg:col-span-6">
                    <div className="flex items-center justify-between border-b border-outline pb-3">
                      <div>
                        <span className="font-headline text-sm font-bold text-on-surface">Rowing barre pronation</span>
                        <span className="mt-0.5 block font-mono text-[11px] text-secondary tabular-nums">
                          Dernière séance : 47,8 kg × 10 reps
                        </span>
                      </div>
                      <span className="rounded-full border border-secondary/40 bg-secondary-container px-2.5 py-0.5 font-mono text-[10px] font-bold text-on-secondary-container">
                        Wake Lock ON
                      </span>
                    </div>

                    <div className="mt-3 rounded-xl border border-outline bg-surface-container px-3 py-2 text-xs text-on-surface-variant">
                      <span className="font-semibold text-primary">Consigne coach :</span> Buste à 45°, pause 1 s en
                      haut, contrôle excentrique 2 s.
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-outline bg-surface-container p-3">
                        <span className="block font-label text-[10px] font-semibold text-on-surface-variant uppercase">
                          Charge (kg)
                        </span>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-outline bg-surface font-mono text-sm font-bold text-on-surface">
                            −
                          </span>
                          <span className="font-mono text-lg font-extrabold text-primary tabular-nums">49,8</span>
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/40 bg-primary-container font-mono text-sm font-bold text-on-primary-container">
                            +
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl border border-outline bg-surface-container p-3">
                        <span className="block font-label text-[10px] font-semibold text-on-surface-variant uppercase">
                          Répétitions
                        </span>
                        <div className="mt-2 flex items-center justify-between">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-outline bg-surface font-mono text-sm font-bold text-on-surface">
                            −
                          </span>
                          <span className="font-mono text-lg font-extrabold text-on-surface tabular-nums">10</span>
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-primary/40 bg-primary-container font-mono text-sm font-bold text-on-primary-container">
                            +
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between rounded-xl bg-primary px-4 py-2.5 font-label text-xs font-bold text-on-primary">
                      <span>Valider Série 3/4</span>
                      <span className="font-mono">Chrono 01:30 →</span>
                    </div>
                  </div>
                </div>

                {/* PILLAR 2: Sur grand écran (Cockpit PC & Coach IA) */}
                <div className="grid items-center gap-6 rounded-2xl border border-outline bg-surface-container p-6 lg:grid-cols-12">
                  {/* Illustration Pillar 2 */}
                  <div className="order-2 rounded-2xl border border-outline-variant bg-surface p-4 lg:order-1 lg:col-span-6">
                    <div className="mb-3 flex items-center justify-between border-b border-outline pb-2.5">
                      <span className="font-headline text-xs font-bold text-on-surface">
                        Volume hebdo par groupe musculaire
                      </span>
                      <span className="font-mono text-[11px] font-bold text-primary tabular-nums">
                        1RM Epley : 82,4 kg
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {[
                        { muscle: 'Pectoraux', sets: '14 séries', pct: 88, color: '#F97316' },
                        { muscle: 'Dos', sets: '16 séries', pct: 100, color: '#10B981' },
                        { muscle: 'Jambes', sets: '12 séries', pct: 75, color: '#38BDF8' },
                        { muscle: 'Épaules', sets: '10 séries', pct: 62, color: '#F59E0B' },
                      ].map((row) => (
                        <div key={row.muscle}>
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="font-label font-semibold text-on-surface">{row.muscle}</span>
                            <span className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                              {row.sets}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-container-high">
                            <div
                              className="h-full rounded-full"
                              style={{ width: `${row.pct}%`, backgroundColor: row.color }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 rounded-xl border border-primary/40 bg-primary-container p-3">
                      <div className="flex items-center gap-2 font-mono text-[10px] font-bold text-primary uppercase">
                        <Bot className="h-3.5 w-3.5" />
                        Coach IA · Analyse sur vos 30 derniers jours
                      </div>
                      <p className="mt-1 font-body text-xs text-on-primary-container">
                        « Ton 1RM estimé au Squat a progressé de +6,5 kg. Ajoute 2 séries d’arrière d’épaule cette
                        semaine pour équilibrer ton ratio tirage/poussée. »
                      </p>
                    </div>
                  </div>

                  <div className="order-1 lg:order-2 lg:col-span-6">
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary-container px-3 py-1 font-mono text-[11px] font-bold text-on-primary-container uppercase">
                      <BarChart3 className="h-3.5 w-3.5" />
                      Pilier 02 · Analytics &amp; IA
                    </div>
                    <h2 className="font-headline text-xl font-extrabold text-on-surface sm:text-2xl">
                      Sur grand écran (Cockpit PC &amp; Coach IA)
                    </h2>
                    <p className="mt-2 font-body text-sm leading-relaxed text-on-surface-variant">
                      Prenez du recul sur votre progression depuis votre ordinateur grâce à un tableau de bord
                      analytique synchronisé instantanément avec vos séances mobiles.
                    </p>
                    <ul className="mt-5 space-y-2.5">
                      {[
                        'Heatmap d’assiduité sur 12 semaines et séries consécutives',
                        'Volume hebdomadaire détaillé par groupe musculaire',
                        'Courbes de 1RM estimé (formule d’Epley) et tonnage cumulé',
                        'Coach IA connecté en direct à vos vraies charges, volumes et PRs',
                        'Détection automatique de double progression exercice par exercice',
                      ].map((point) => (
                        <li key={point} className="flex items-start gap-2.5 text-xs text-on-surface sm:text-sm">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                          <span>{point}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* PILLAR 3: Rangs & Espace Coach Pro */}
                <div className="rounded-2xl border border-outline bg-surface-container p-6">
                  <div className="grid gap-6 lg:grid-cols-12">
                    {/* 6-tier Rank Ladder */}
                    <div className="lg:col-span-6">
                      <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary-container px-3 py-1 font-mono text-[11px] font-bold text-on-primary-container uppercase">
                        <Trophy className="h-3.5 w-3.5" />
                        Pilier 03 · Rangs &amp; Coaching
                      </div>
                      <h2 className="font-headline text-xl font-extrabold text-on-surface sm:text-2xl">
                        Rangs Bronze → Maître &amp; Espace Coach Pro
                      </h2>
                      <p className="mt-2 font-body text-sm leading-relaxed text-on-surface-variant">
                        6 paliers objectifs calculés sur votre force relative, votre régularité hebdomadaire et votre
                        progression — plus un cockpit complet pour les coachs indépendants.
                      </p>

                      {/* Visual 6-tier Rank Ladder */}
                      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                        {RANK_LADDER.map((tier) => (
                          <div
                            key={tier.id}
                            className="rounded-xl border border-outline bg-surface p-3"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-headline text-xs font-extrabold" style={{ color: tier.color }}>
                                {tier.label}
                              </span>
                              <span
                                className="h-2.5 w-2.5 rounded-full"
                                style={{ backgroundColor: tier.color }}
                              />
                            </div>
                            <div className="mt-1 font-mono text-[11px] font-bold text-on-surface tabular-nums">
                              {tier.minScore}
                            </div>
                            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-container-high">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${tier.barPct}%`, backgroundColor: tier.color }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Coach <-> Élève Workflow */}
                    <div className="flex flex-col justify-between rounded-2xl border border-outline-variant bg-surface p-5 lg:col-span-6">
                      <div>
                        <div className="flex items-center justify-between border-b border-outline pb-3">
                          <span className="font-headline text-sm font-extrabold text-on-surface">
                            Workflow Coach ↔ Élève
                          </span>
                          <span className="rounded-full border border-secondary/40 bg-secondary-container px-2.5 py-0.5 font-mono text-[10px] font-bold text-on-secondary-container uppercase">
                            Temps réel
                          </span>
                        </div>

                        <div className="mt-4 space-y-3">
                          {[
                            {
                              step: '01',
                              icon: UserPlus,
                              title: 'Code d’invitation unique',
                              desc: 'L’élève saisit votre code Coach en 5 secondes pour lier son compte HomeGym.',
                            },
                            {
                              step: '02',
                              icon: Dumbbell,
                              title: 'Templates 1 clic + consignes',
                              desc: 'Assignez vos séances types avec objectifs de séries, repos et notes techniques.',
                            },
                            {
                              step: '03',
                              icon: Users,
                              title: 'Suivi en direct & messagerie',
                              desc: 'Consultez les séances réalisées, les charges exactes et échangez depuis le cockpit.',
                            },
                          ].map((item) => {
                            const Icon = item.icon;
                            return (
                              <div
                                key={item.step}
                                className="flex items-start gap-3 rounded-xl border border-outline bg-surface-container p-3.5"
                              >
                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary-container text-primary">
                                  <Icon className="h-4 w-4" />
                                </div>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[10px] font-bold text-primary">
                                      ÉTAPE {item.step}
                                    </span>
                                    <h3 className="font-headline text-sm font-bold text-on-surface">{item.title}</h3>
                                  </div>
                                  <p className="mt-0.5 font-body text-xs text-on-surface-variant">{item.desc}</p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Tableau comparatif */}
              <div className="mt-14">
                <div className="mb-6">
                  <span className="font-mono text-xs font-semibold text-primary uppercase">Comparatif</span>
                  <h2 className="mt-1.5 font-headline text-2xl font-extrabold text-on-surface">
                    Pourquoi C28 surpasse les notes et les apps génériques
                  </h2>
                </div>

                <div className="overflow-x-auto rounded-2xl border border-outline bg-surface-container">
                  <table className="w-full min-w-[640px] border-collapse text-left text-xs sm:text-sm">
                    <thead>
                      <tr className="border-b border-outline bg-surface-container-high">
                        <th className="px-4 py-3.5 font-headline font-bold text-on-surface">Critère</th>
                        <th className="border-x border-primary/30 bg-primary-container/60 px-4 py-3.5 font-headline font-extrabold text-on-primary-container">
                          C28 — Mon HomeGym
                        </th>
                        <th className="px-4 py-3.5 font-headline font-bold text-on-surface-variant">
                          Notes iPhone / Excel
                        </th>
                        <th className="px-4 py-3.5 font-headline font-bold text-on-surface-variant">
                          Apps génériques
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline">
                      {COMPARISON_ROWS.map((row) => (
                        <tr key={row.criterion}>
                          <td className="px-4 py-3 font-medium text-on-surface">{row.criterion}</td>
                          <td className="border-x border-primary/30 bg-primary-container/25 px-4 py-3 font-semibold text-on-surface">
                            <span className="inline-flex items-center gap-1.5">
                              <Check className="h-4 w-4 shrink-0 text-secondary" />
                              <span>{row.c28}</span>
                            </span>
                          </td>
                          <td className="px-4 py-3 text-on-surface-variant">{row.notes}</td>
                          <td className="px-4 py-3 text-on-surface-variant">{row.generic}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => onGetStarted('register')}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-primary px-6 font-label text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-95"
                  >
                    <span>Créer mon compte gratuit</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('pricing')}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-outline bg-surface-container px-6 font-label text-sm font-semibold text-on-surface transition-colors hover:border-outline-variant"
                  >
                    <span>Voir les tarifs</span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ================================================================ */}
        {/* PAGE 4: TARIFS (/tarifs)                                         */}
        {/* ================================================================ */}
        {route === 'pricing' && (
          <section id="tarifs" className="border-b border-outline bg-surface-container/30">
            <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
              <div className="mx-auto mb-10 max-w-2xl text-center">
                <span className="font-mono text-xs font-semibold text-primary uppercase">Tarifs transparents</span>
                <h1 className="mt-2 font-headline text-3xl font-extrabold tracking-tight text-on-surface sm:text-4xl">
                  Démarrez gratuitement, évoluez à votre rythme.
                </h1>
                <p className="mt-2 font-body text-sm text-on-surface-variant">
                  Sans engagement. Créez votre espace HomeGym en 30 secondes.
                </p>

                {/* Interactive Mensuel / Annuel (-25 %) Toggle */}
                <div className="mt-6 inline-flex items-center gap-1 rounded-2xl border border-outline bg-surface-container p-1.5">
                  <button
                    type="button"
                    onClick={() => setBillingCycle('monthly')}
                    className={`min-h-[38px] rounded-xl px-4 font-label text-xs font-semibold transition-colors ${
                      billingCycle === 'monthly'
                        ? 'bg-surface-container-high text-on-surface border border-outline-variant'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    Mensuel
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle('annual')}
                    className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl px-4 font-label text-xs font-semibold transition-colors ${
                      billingCycle === 'annual'
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <span>Annuel</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        billingCycle === 'annual'
                          ? 'bg-surface text-primary'
                          : 'border border-secondary/40 bg-secondary-container text-on-secondary-container'
                      }`}
                    >
                      −25 %
                    </span>
                  </button>
                </div>
              </div>

              {/* 3 Plans Grid */}
              <div className="grid gap-5 lg:grid-cols-3">
                {PRICING_PLANS.map((plan) => {
                  const displayPrice = billingCycle === 'annual' ? plan.annualPrice : plan.monthlyPrice;
                  return (
                    <div
                      key={plan.id}
                      className={`flex flex-col justify-between rounded-2xl border p-6 ${
                        plan.highlighted
                          ? 'border-primary bg-surface-container'
                          : 'border-outline bg-surface-container'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="font-headline text-lg font-extrabold text-on-surface">{plan.name}</h2>
                          {plan.badge && (
                            <span
                              className={`rounded-full border px-2.5 py-0.5 font-label text-[11px] font-semibold ${
                                plan.highlighted
                                  ? 'border-primary/40 bg-primary-container text-on-primary-container'
                                  : 'border-outline bg-surface text-on-surface-variant'
                              }`}
                            >
                              {plan.badge}
                            </span>
                          )}
                        </div>

                        <div className="mt-4 flex items-baseline gap-1.5">
                          <span className="font-mono text-3xl font-extrabold text-on-surface tabular-nums">
                            {displayPrice}
                          </span>
                          <span className="font-body text-xs text-on-surface-variant">{plan.period}</span>
                        </div>

                        <div className="mt-1 min-h-[18px] font-mono text-[11px] text-secondary">
                          {billingCycle === 'annual' && plan.id !== 'free'
                            ? plan.annualSub
                            : plan.id === 'free'
                              ? plan.annualSub
                              : 'Facturation mensuelle, annulable en 1 clic'}
                        </div>

                        <p className="mt-2.5 font-body text-xs text-on-surface-variant">{plan.description}</p>

                        <ul className="mt-5 space-y-2.5 border-t border-outline pt-5">
                          {plan.features.map((item) => (
                            <li key={item} className="flex items-start gap-2.5 text-xs text-on-surface">
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        onClick={() => onGetStarted('register')}
                        className={`mt-7 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 font-label text-sm font-semibold transition-colors active:scale-95 ${
                          plan.highlighted
                            ? 'bg-primary text-on-primary hover:bg-primary-70'
                            : 'border border-outline bg-surface-container-high text-on-surface hover:border-outline-variant'
                        }`}
                      >
                        <span>{plan.cta}</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Trust Guarantee Strip */}
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-outline bg-surface-container px-5 py-4 text-xs text-on-surface">
                {[
                  'Gratuit à vie sur l’essentiel',
                  'Sans carte bancaire',
                  'Export JSON en 1 clic',
                ].map((item) => (
                  <span key={item} className="inline-flex items-center gap-2 font-label font-semibold">
                    <Shield className="h-4 w-4 text-secondary" />
                    <span>{item}</span>
                  </span>
                ))}
              </div>

              {/* Interactive Accordion FAQ (5 key questions) */}
              <div className="mx-auto mt-14 max-w-3xl">
                <div className="mb-6 text-center">
                  <span className="font-mono text-xs font-semibold text-primary uppercase">Questions fréquentes</span>
                  <h2 className="mt-1.5 font-headline text-2xl font-extrabold text-on-surface">
                    Tout savoir avant de démarrer
                  </h2>
                </div>

                <div className="space-y-2.5">
                  {FAQ_ITEMS.map((item, idx) => {
                    const isOpen = openFaqIdx === idx;
                    return (
                      <div
                        key={item.question}
                        className={`rounded-2xl border transition-colors ${
                          isOpen
                            ? 'border-primary/50 bg-surface-container'
                            : 'border-outline bg-surface-container'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                          aria-expanded={isOpen}
                          className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                        >
                          <span className="font-headline text-sm font-bold text-on-surface">{item.question}</span>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-on-surface-variant transition-transform duration-150 ${
                              isOpen ? 'rotate-180 text-primary' : ''
                            }`}
                          />
                        </button>
                        {isOpen && (
                          <div className="border-t border-outline px-5 py-3.5 font-body text-xs leading-relaxed text-on-surface-variant sm:text-sm">
                            {item.answer}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="bg-surface">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-on-surface-variant sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="h-6 w-6 overflow-hidden rounded-lg bg-primary">
              <img
                src="/icons/logo.webp"
                alt="Logo C28"
                className="h-full w-full scale-[1.56] object-cover"
              />
            </div>
            <span className="font-headline font-bold text-on-surface">C28 · Mon HomeGym</span>
            <span>— Tous droits réservés</span>
          </div>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowLegalModal(true)}
              className="inline-flex items-center gap-1.5 font-label font-semibold text-on-surface-variant transition-colors hover:text-on-surface"
            >
              <Shield className="h-3.5 w-3.5 text-secondary" />
              <span>CGU &amp; Confidentialité (RGPD)</span>
            </button>
            <button
              type="button"
              onClick={() => onGetStarted('login')}
              className="font-label font-semibold text-on-surface-variant transition-colors hover:text-on-surface"
            >
              Connexion
            </button>
          </div>
        </div>
      </footer>

      {/* CGU & Confidentialité (RGPD) Modal */}
      {showLegalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
        >
          <div className="max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-outline bg-surface-container p-6">
            <div className="mb-4 flex items-center justify-between border-b border-outline pb-3">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-secondary" />
                <h3 id="legal-modal-title" className="font-headline text-base font-extrabold text-on-surface">
                  CGU &amp; Politique de Confidentialité (RGPD)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                aria-label="Fermer"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-outline bg-surface text-on-surface-variant hover:text-on-surface"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 font-body text-xs leading-relaxed text-on-surface-variant">
              <section>
                <h4 className="mb-1 font-headline text-sm font-bold text-on-surface">
                  1. Conditions Générales d’Utilisation
                </h4>
                <p>
                  C28 — Mon HomeGym est un outil de suivi sportif, de calcul de charges 28 mm et d’analyse de
                  progression. Les recommandations du Coach IA et les calculs de charges sont fournis à titre informatif
                  et ne remplacent pas un avis médical ou l’encadrement d’un professionnel diplômé. Vérifiez toujours la
                  sécurité de votre matériel avant chaque série.
                </p>
              </section>

              <section>
                <h4 className="mb-1 font-headline text-sm font-bold text-on-surface">
                  2. Données collectées &amp; Finalité (RGPD)
                </h4>
                <p>
                  Nous collectons uniquement les données strictement nécessaires au fonctionnement de votre compte :
                  adresse email, pseudo, mot de passe chiffré (scrypt), inventaire matériel, programmes et historique de
                  séances. Vos données ne sont jamais revendues à des tiers.
                </p>
              </section>

              <section>
                <h4 className="mb-1 font-headline text-sm font-bold text-on-surface">
                  3. Cookies &amp; Sécurité
                </h4>
                <p>
                  L’application utilise exclusivement un cookie technique de session{' '}
                  <code className="font-mono text-on-surface">HttpOnly</code> strictement nécessaire à votre
                  authentification. Aucun traceur publicitaire n’est déposé.
                </p>
              </section>

              <section>
                <h4 className="mb-1 font-headline text-sm font-bold text-on-surface">
                  4. Vos droits (Accès, Portabilité, Suppression)
                </h4>
                <p>
                  Conformément au RGPD, vous pouvez à tout moment exporter l’intégralité de vos données au format JSON,
                  désactiver votre participation au classement public ou supprimer définitivement votre compte et toutes
                  vos séances directement depuis l’onglet Paramètres.
                </p>
              </section>
            </div>

            <div className="mt-6 flex justify-end border-t border-outline pt-4">
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                className="min-h-[40px] rounded-xl bg-primary px-5 font-label text-xs font-semibold text-on-primary transition-colors hover:bg-primary-70"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
