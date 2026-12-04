import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  Shield,
  Smartphone,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import type { CalculatorMode, EquipmentItem, PlateItem } from '../types';
import { calculatePlateLoad } from '../lib/plateCalculator';
import { formatKg, formatNumberFr } from '../lib/format';

interface LandingPageProps {
  onGetStarted: (mode: 'register' | 'login') => void;
}

const DEMO_EQUIPMENT: EquipmentItem[] = [
  {
    id: 'barbell',
    name: 'Barre 155 cm',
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

const DEMO_PLATES: PlateItem[] = [
  { id: 1, weight: 5, quantity: 8, color: '#F97316' },
  { id: 2, weight: 2, quantity: 8, color: '#71717A' },
  { id: 3, weight: 0.5, quantity: 4, color: '#D4D4D8' },
];

const MODE_OPTIONS: Array<{ id: CalculatorMode; label: string; defaultTarget: number }> = [
  { id: 'barbell', label: 'Barre 155 cm', defaultTarget: 37.8 },
  { id: 'dumbbell_1', label: '1 Haltère', defaultTarget: 14 },
  { id: 'dumbbell_2', label: '2 Haltères', defaultTarget: 12 },
  { id: 'kettlebell', label: 'Kettlebell', defaultTarget: 16 },
];

const FEATURES = [
  {
    icon: Smartphone,
    title: 'PWA Mobile & Chrono auto',
    badge: 'Terrain',
    description:
      'Loguez chaque série en 1 tap au HomeGym. Chronomètre de repos automatique avec alertes sonores, calculateur 28 mm embarqué et fonctionnement fluide sur mobile.',
  },
  {
    icon: BarChart3,
    title: 'Cockpit PC & Heatmap',
    badge: 'Analytics',
    description:
      'Pilotez votre progression sur grand écran : courbes de 1RM estimé, tonnage cumulé, Heatmap d’assiduité annuelle et détection automatique de double progression.',
  },
  {
    icon: Trophy,
    title: 'Rangs Bronze → Maître',
    badge: 'Compétitif',
    description:
      'Débloquez 6 paliers de rang calculés sur 3 piliers objectifs — Force relative, Régularité hebdomadaire et Progression — et mesurez-vous au classement communautaire.',
  },
  {
    icon: Bot,
    title: 'Coach IA & Espace Coach',
    badge: 'Intelligence',
    description:
      'Interrogez votre Coach IA sur vos charges et votre fatigue, ou rejoignez un coach humain via code d’invitation pour recevoir programmes, notes techniques et retours.',
  },
];

const PLANS = [
  {
    id: 'free',
    name: 'Gratuit',
    price: '0 €',
    period: 'pour toujours',
    description: 'Tout l’essentiel pour structurer votre HomeGym 28 mm.',
    highlighted: false,
    cta: 'Commencer gratuitement',
    features: [
      'Calculateur de disques 28 mm complet',
      'Séances, exercices & historique illimités',
      'Chronomètre de repos automatique (PWA)',
      'Système de rangs Bronze → Maître & Leaderboard',
      '5 messages Coach IA par mois',
    ],
  },
  {
    id: 'pro',
    name: 'Athlète Pro',
    price: '4,99 €',
    period: '/ mois',
    description: 'L’arsenal analytique complet pour exploser vos records.',
    highlighted: true,
    badge: 'Populaire',
    cta: 'Passer Athlète Pro',
    features: [
      'Tout le plan Gratuit inclus',
      'Coach IA illimité & bilans personnalisés',
      'Cockpit PC complet, courbes 1RM & Heatmap',
      'Alertes avancées de double progression',
      'Export / Import JSON intégral de vos données',
    ],
  },
  {
    id: 'coach_pro',
    name: 'Coach Pro',
    price: '19,99 €',
    period: '/ mois',
    description: 'Pilotez vos athlètes à distance depuis un seul cockpit.',
    highlighted: false,
    cta: 'Ouvrir un Espace Coach',
    features: [
      'Tout le plan Athlète Pro inclus',
      'Espace Coach dédié & code d’invitation unique',
      'Bibliothèque de templates de séances réutilisables',
      'Attribution de programmes & consignes par exercice',
      'Messagerie directe et suivi d’assiduité athlètes',
    ],
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({ onGetStarted }) => {
  const [calcMode, setCalcMode] = useState<CalculatorMode>('barbell');
  const [targetWeight, setTargetWeight] = useState<number>(37.8);
  const [showLegalModal, setShowLegalModal] = useState(false);

  const calcResult = useMemo(
    () => calculatePlateLoad(calcMode, targetWeight, DEMO_EQUIPMENT, DEMO_PLATES),
    [calcMode, targetWeight]
  );

  const handleModeChange = (nextMode: CalculatorMode) => {
    setCalcMode(nextMode);
    const preset = MODE_OPTIONS.find((m) => m.id === nextMode);
    if (preset) {
      setTargetWeight(preset.defaultTarget);
    }
  };

  const adjustWeight = (delta: number) => {
    setTargetWeight((prev) => Math.max(0, Math.round((prev + delta) * 10) / 10));
  };

  return (
    <div className="min-h-dvh bg-surface text-on-surface selection:bg-primary/30 selection:text-on-surface">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-outline bg-surface/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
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
                C28 · 28 mm
              </span>
            </div>
          </div>

          <nav className="hidden items-center gap-6 text-xs font-medium text-on-surface-variant md:flex">
            <a href="#demo-calculateur" className="transition-colors hover:text-on-surface">
              Calculateur 28 mm
            </a>
            <a href="#fonctionnalites" className="transition-colors hover:text-on-surface">
              Fonctionnalités
            </a>
            <a href="#tarifs" className="transition-colors hover:text-on-surface">
              Tarifs
            </a>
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
              <span>Essayer gratuitement</span>
              <ArrowRight className="hidden h-3.5 w-3.5 sm:inline" />
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="border-b border-outline">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <div className="mx-auto max-w-3xl text-center">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary-container px-3.5 py-1 text-xs font-semibold text-on-primary-container">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Mobile PWA · Cockpit PC · Coach IA · Rangs</span>
              </div>

              <h1 className="font-headline text-3xl font-extrabold tracking-tight text-on-surface sm:text-5xl sm:leading-[1.1]">
                Maîtrisez chaque kilo. Du HomeGym 28 mm au Cockpit PC.
              </h1>

              <p className="mx-auto mt-5 max-w-2xl font-body text-sm leading-relaxed text-on-surface-variant sm:text-base">
                Le compagnon d’entraînement conçu pour les athlètes équipés à domicile : PWA mobile ultra-rapide avec
                chrono auto, analytique PC avancée, Coach IA intégré et système de rangs de Bronze à Maître.
              </p>

              <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => onGetStarted('register')}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 font-label text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-95 sm:w-auto"
                >
                  <span>Essayer gratuitement</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onGetStarted('login')}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-outline bg-surface-container px-6 font-label text-sm font-semibold text-on-surface transition-colors hover:border-outline-variant hover:bg-surface-container-high sm:w-auto"
                >
                  <span>Se connecter</span>
                </button>
              </div>

              {/* Compact Metrics Bar */}
              <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { value: '28 mm', label: 'Calcul exact au 0,5 kg' },
                  { value: 'PWA', label: 'Mobile + Cockpit PC' },
                  { value: '6 Rangs', label: 'Bronze → Maître' },
                  { value: 'Coach IA', label: 'Analyse & conseils' },
                ].map((stat) => (
                  <div
                    key={stat.value}
                    className="rounded-xl border border-outline bg-surface-container px-3 py-3 text-center"
                  >
                    <div className="font-mono text-base font-bold text-primary tabular-nums">{stat.value}</div>
                    <div className="mt-0.5 font-body text-[11px] text-on-surface-variant">{stat.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Free Plate Calculator Demo */}
        <section id="demo-calculateur" className="border-b border-outline bg-surface-container/40">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-18">
            <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div>
                <div className="mb-2 inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-primary uppercase">
                  <Calculator className="h-3.5 w-3.5" />
                  <span>Démo interactive gratuite</span>
                </div>
                <h2 className="font-headline text-2xl font-extrabold tracking-tight text-on-surface sm:text-3xl">
                  Testez le calculateur de disques 28 mm en direct
                </h2>
                <p className="mt-1.5 max-w-2xl font-body text-sm text-on-surface-variant">
                  Kit préchargé : Barre 155 cm (7,8 kg), Haltères (2 kg), Kettlebell (12 kg) · Disques : 8×5 kg, 8×2 kg,
                  4×0,5 kg.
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
              {/* Controls */}
              <div className="rounded-2xl border border-outline bg-surface-container p-5 lg:col-span-5">
                <div className="mb-4">
                  <span className="mb-2 block font-label text-xs font-semibold text-on-surface-variant uppercase">
                    1. Choisir l’équipement
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {MODE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleModeChange(opt.id)}
                        className={`min-h-[40px] rounded-xl border px-3 font-label text-xs font-semibold transition-colors ${
                          calcMode === opt.id
                            ? 'border-primary bg-primary-container text-on-primary-container'
                            : 'border-outline bg-surface text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-2 block font-label text-xs font-semibold text-on-surface-variant uppercase">
                    2. Charge cible {calcMode === 'dumbbell_2' ? '(par haltère)' : '(totale)'}
                  </span>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="250"
                        value={targetWeight}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          setTargetWeight(Number.isFinite(parsed) ? Math.max(0, parsed) : 0);
                        }}
                        aria-label="Charge cible en kilogrammes"
                        className="h-12 w-full rounded-xl border border-outline bg-surface pr-12 pl-4 font-mono text-xl font-bold text-on-surface tabular-nums focus:border-primary focus:outline-none"
                      />
                      <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 font-mono text-sm font-semibold text-on-surface-variant">
                        kg
                      </span>
                    </div>
                  </div>

                  {/* Quick Delta Buttons */}
                  <div className="mt-3 grid grid-cols-4 gap-2">
                    {[
                      { label: '-1 kg', delta: -1 },
                      { label: '+1 kg', delta: 1 },
                      { label: '+2 kg', delta: 2 },
                      { label: '+5 kg', delta: 5 },
                    ].map((btn) => (
                      <button
                        key={btn.label}
                        type="button"
                        onClick={() => adjustWeight(btn.delta)}
                        className="min-h-[40px] rounded-xl border border-outline bg-surface-container-high font-mono text-xs font-bold text-on-surface tabular-nums transition-colors hover:border-primary/60 hover:text-primary active:scale-95"
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Built-in Kit Summary */}
                <div className="mt-5 rounded-xl border border-outline bg-surface p-3.5">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-on-surface-variant uppercase">
                    <span>Stock de disques démo</span>
                    <span className="font-mono text-on-surface tabular-nums">58 kg total</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {DEMO_PLATES.map((p) => (
                      <span
                        key={p.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-outline bg-surface-container px-2.5 py-1 font-mono text-xs text-on-surface tabular-nums"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: p.color }}
                        />
                        <span>
                          {p.quantity}×{formatNumberFr(p.weight)} kg
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Live Calculation Output */}
              <div className="flex flex-col justify-between rounded-2xl border border-outline bg-surface-container p-5 lg:col-span-7">
                {calcResult ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline pb-4">
                      <div>
                        <span className="block font-label text-xs font-semibold text-on-surface-variant">
                          {calcResult.equipment.name} · À vide : {formatKg(calcResult.emptyWeight)}
                        </span>
                        <div className="mt-1 flex items-baseline gap-2.5">
                          <span className="font-mono text-3xl font-extrabold text-on-surface tabular-nums">
                            {formatKg(calcResult.achieved.totalWeight)}
                          </span>
                          {calcResult.simultaneousCount === 2 && (
                            <span className="font-mono text-xs font-semibold text-on-surface-variant">
                              / haltère ({formatKg(calcResult.achieved.totalWeight * 2)} au total)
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
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning/10 px-3 py-1 font-label text-xs font-semibold text-warning">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>Plus proche (cible {formatKg(calcResult.targetWeight)})</span>
                        </span>
                      )}
                    </div>

                    {/* Plates Breakdown */}
                    <div>
                      <div className="mb-2.5 flex items-center justify-between text-xs">
                        <span className="font-label font-semibold text-on-surface-variant uppercase">
                          {calcResult.isInternalStack
                            ? 'Disques à insérer dans le kettlebell'
                            : calcResult.simultaneousCount === 2
                              ? 'Disques par côté (sur chacun des 2 haltères)'
                              : 'Disques à charger par côté'}
                        </span>
                        <span className="font-mono font-bold text-primary tabular-nums">
                          +{formatKg(calcResult.achieved.weightPerSide)}{' '}
                          {calcResult.isInternalStack ? 'internes' : '/ côté'}
                        </span>
                      </div>

                      {calcResult.achieved.platesPerSide.length === 0 ? (
                        <div className="rounded-xl border border-outline bg-surface px-4 py-4 text-center font-body text-xs text-on-surface-variant">
                          Aucun disque à ajouter — utilisez la charge à vide ({formatKg(calcResult.emptyWeight)}).
                        </div>
                      ) : (
                        <div className="grid gap-2 sm:grid-cols-3">
                          {calcResult.achieved.platesPerSide.map((plate) => (
                            <div
                              key={plate.weight}
                              className="flex items-center justify-between rounded-xl border border-outline bg-surface px-3.5 py-3"
                            >
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="h-3.5 w-3.5 rounded-full"
                                  style={{ backgroundColor: plate.color }}
                                />
                                <span className="font-mono text-sm font-bold text-on-surface tabular-nums">
                                  {formatKg(plate.weight)}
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

                    {/* Closest Suggestions when not exact */}
                    {!calcResult.isExact && (calcResult.closestLower || calcResult.closestHigher) && (
                      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-outline bg-surface px-3.5 py-2.5 text-xs">
                        <span className="text-on-surface-variant">Paliers atteignables :</span>
                        {calcResult.closestLower && (
                          <button
                            type="button"
                            onClick={() => setTargetWeight(calcResult.closestLower!.totalWeight)}
                            className="rounded-lg border border-outline bg-surface-container px-2.5 py-1 font-mono font-semibold text-on-surface tabular-nums hover:border-primary"
                          >
                            {formatKg(calcResult.closestLower.totalWeight)}
                          </button>
                        )}
                        {calcResult.closestHigher && (
                          <button
                            type="button"
                            onClick={() => setTargetWeight(calcResult.closestHigher!.totalWeight)}
                            className="rounded-lg border border-outline bg-surface-container px-2.5 py-1 font-mono font-semibold text-on-surface tabular-nums hover:border-primary"
                          >
                            {formatKg(calcResult.closestHigher.totalWeight)}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Safety Alerts */}
                    {calcResult.alerts.length > 0 && (
                      <div className="space-y-2">
                        {calcResult.alerts.map((alert, idx) => (
                          <div
                            key={idx}
                            className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                              alert.level === 'danger'
                                ? 'border-error/40 bg-error-container text-on-error-container'
                                : 'border-warning/40 bg-warning/10 text-warning'
                            }`}
                          >
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                            <span>{alert.message}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-outline pt-3.5 text-[11px] text-on-surface-variant">
                  <span>
                    Max réalisable avec ce kit :{' '}
                    <strong className="font-mono text-on-surface tabular-nums">
                      {calcResult ? formatKg(calcResult.maxAchievableWeight) : '—'}
                    </strong>
                  </span>
                  <span>Algorithme d’optimisation du nombre de disques</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4 Feature Cards */}
        <section id="fonctionnalites" className="border-b border-outline">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <div className="mb-10 max-w-2xl">
              <span className="font-mono text-xs font-semibold text-primary uppercase">
                Écosystème complet
              </span>
              <h2 className="mt-2 font-headline text-2xl font-extrabold tracking-tight text-on-surface sm:text-3xl">
                Pensé pour la salle à la maison, calibré pour la performance.
              </h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="flex flex-col rounded-2xl border border-outline bg-surface-container p-5 transition-colors hover:border-outline-variant"
                  >
                    <div className="mb-4 flex items-center justify-between">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/30 bg-primary-container text-primary">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="rounded-full border border-outline bg-surface px-2.5 py-0.5 font-mono text-[10px] font-semibold text-on-surface-variant uppercase">
                        {feat.badge}
                      </span>
                    </div>
                    <h3 className="font-headline text-base font-bold text-on-surface">{feat.title}</h3>
                    <p className="mt-2 font-body text-xs leading-relaxed text-on-surface-variant">
                      {feat.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Pricing Section */}
        <section id="tarifs" className="border-b border-outline bg-surface-container/40">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <div className="mx-auto mb-10 max-w-2xl text-center">
              <span className="font-mono text-xs font-semibold text-primary uppercase">Tarifs transparents</span>
              <h2 className="mt-2 font-headline text-2xl font-extrabold tracking-tight text-on-surface sm:text-3xl">
                Démarrez gratuitement, évoluez à votre rythme.
              </h2>
              <p className="mt-2 font-body text-sm text-on-surface-variant">
                Sans engagement. Créez votre espace HomeGym en 30 secondes.
              </p>
            </div>

            <div className="grid gap-5 lg:grid-cols-3">
              {PLANS.map((plan) => (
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
                      <h3 className="font-headline text-lg font-extrabold text-on-surface">{plan.name}</h3>
                      {plan.badge && (
                        <span className="rounded-full border border-primary/40 bg-primary-container px-2.5 py-0.5 font-label text-[11px] font-semibold text-on-primary-container">
                          {plan.badge}
                        </span>
                      )}
                    </div>

                    <div className="mt-4 flex items-baseline gap-1.5">
                      <span className="font-mono text-3xl font-extrabold text-on-surface tabular-nums">
                        {plan.price}
                      </span>
                      <span className="font-body text-xs text-on-surface-variant">{plan.period}</span>
                    </div>

                    <p className="mt-2 font-body text-xs text-on-surface-variant">{plan.description}</p>

                    <ul className="mt-6 space-y-2.5 border-t border-outline pt-5">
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
              ))}
            </div>
          </div>
        </section>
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
                  L’application utilise exclusivement un cookie technique de session <code className="font-mono text-on-surface">HttpOnly</code>{' '}
                  strictement nécessaire à votre authentification. Aucun traceur publicitaire n’est déposé.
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
