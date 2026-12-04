import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  CreditCard,
  Crown,
  Lock,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type { BillingStatus, UserProfile } from '../types';
import { api } from '../lib/api';
import { formatNumberFr } from '../lib/format';

interface BillingModalProps {
  user: UserProfile;
  billingStatus: BillingStatus | null;
  onClose: () => void;
  onUpgraded: () => Promise<void>;
}

interface PromoApplied {
  code: string;
  discount_pct: number;
  label: string;
  original_price: number;
  discount_amount: number;
  final_price: number;
}

const PLAN_CARDS = [
  {
    id: 'free' as const,
    name: 'Gratuit',
    monthlyPrice: 0,
    annualPrice: 0,
    subtitle: 'Pour démarrer ton HomeGym',
    features: [
      'Calculateur 28 mm & Olympique complet',
      'Jusqu’à 3 séances personnalisées',
      '5 messages Coach IA / mois',
      'Chrono auto + Rangs Bronze → Maître',
    ],
  },
  {
    id: 'pro' as const,
    name: 'Athlète Pro',
    monthlyPrice: 4.99,
    annualPrice: 45.0,
    badge: 'Populaire',
    subtitle: 'Sans limite pour exploser tes records',
    features: [
      'Séances et exercices illimités',
      'Coach IA illimité (24/7)',
      'Export & Import JSON complets',
      'Cockpit PC, Heatmap & Volume par muscle',
    ],
  },
  {
    id: 'coach_pro' as const,
    name: 'Coach Pro',
    monthlyPrice: 19.99,
    annualPrice: 179.0,
    badge: 'Coachs',
    subtitle: 'Pilote tes élèves à distance',
    features: [
      'Tout Athlète Pro inclus',
      'Espace Coach & code d’invitation unique',
      'Modèles de séances assignables en 1 clic',
      'Suivi élèves, consignes & chat direct',
    ],
  },
];

export const BillingModal: React.FC<BillingModalProps> = ({
  user,
  billingStatus,
  onClose,
  onUpgraded,
}) => {
  const [step, setStep] = useState<'plans' | 'checkout'>('plans');
  const [interval, setInterval] = useState<'monthly' | 'annual'>('monthly');
  const [selectedPlan, setSelectedPlan] = useState<'pro' | 'coach_pro'>('pro');

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<PromoApplied | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [validatingPromo, setValidatingPromo] = useState(false);

  const [paying, setPaying] = useState(false);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const currentPlan = billingStatus?.plan || user.plan || 'free';
  const activePlanMeta = useMemo(
    () => PLAN_CARDS.find((p) => p.id === selectedPlan) || PLAN_CARDS[1],
    [selectedPlan]
  );

  const basePrice = interval === 'annual' ? activePlanMeta.annualPrice : activePlanMeta.monthlyPrice;
  const discountAmount = appliedPromo
    ? Math.round(basePrice * (appliedPromo.discount_pct / 100) * 100) / 100
    : 0;
  const finalPrice = Math.max(0, Math.round((basePrice - discountAmount) * 100) / 100);
  const isFreeWithPromo = Boolean(appliedPromo && appliedPromo.discount_pct === 100 && finalPrice === 0);

  const handleOpenCheckout = (planId: 'pro' | 'coach_pro') => {
    setSelectedPlan(planId);
    setStep('checkout');
    setPaymentNotice(null);
    setPromoError(null);
    setSuccessMsg(null);
  };

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setPromoError(null);
    setPaymentNotice(null);
    const trimmed = promoInput.trim();
    if (!trimmed) {
      setAppliedPromo(null);
      return;
    }
    setValidatingPromo(true);
    try {
      const res = await api.validatePromoCode({
        code: trimmed,
        plan: selectedPlan,
        interval,
      });
      setAppliedPromo(res);
    } catch (err) {
      setAppliedPromo(null);
      setPromoError(err instanceof Error ? err.message : 'Code promo invalide');
    } finally {
      setValidatingPromo(false);
    }
  };

  const handlePaymentAction = async (provider: 'stripe' | 'paypal' | 'promo_free') => {
    setPaying(true);
    setPaymentNotice(null);
    setSuccessMsg(null);
    try {
      const res = await api.startCheckout(selectedPlan, {
        interval,
        provider,
        promo_code: appliedPromo?.code,
      });
      if (res.mode === 'stripe' && res.checkout_url) {
        window.location.href = res.checkout_url;
        return;
      }
      if (res.activated) {
        setSuccessMsg(res.message || 'Votre plan a été activé avec succès !');
        await onUpgraded();
      }
    } catch (err) {
      setPaymentNotice(
        err instanceof Error
          ? err.message
          : 'Ce moyen de paiement sera bientôt disponible.'
      );
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 overflow-y-auto">
      <div className="my-auto w-full max-w-3xl rounded-2xl border border-outline bg-surface-container p-5 sm:p-6">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-outline pb-4">
          <div className="flex items-center gap-2.5">
            {step === 'checkout' && (
              <button
                type="button"
                onClick={() => {
                  setStep('plans');
                  setPaymentNotice(null);
                  setSuccessMsg(null);
                }}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-outline bg-surface text-on-surface-variant hover:text-on-surface"
                aria-label="Retour aux offres"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <div>
              <div className="flex items-center gap-2">
                <Crown className="h-5 w-5 text-primary" />
                <h2 className="font-headline text-lg font-extrabold text-on-surface">
                  {step === 'plans' ? 'Choisissez votre plan C28' : `Paiement — ${activePlanMeta.name}`}
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-on-surface-variant">
                Plan actuel : <strong className="text-on-surface">{billingStatus?.plan_label || 'Gratuit'}</strong>
                {billingStatus?.ai_quota.limit !== null && billingStatus?.ai_quota.limit !== undefined
                  ? ` · Coach IA : ${billingStatus.ai_quota.used}/${billingStatus.ai_quota.limit} ce mois`
                  : ' · Coach IA illimité'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-outline bg-surface text-on-surface-variant hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* STEP 1: PLANS */}
        {step === 'plans' && (
          <div className="mt-5 space-y-5">
            {/* Monthly / Annual Toggle */}
            <div className="flex items-center justify-center">
              <div className="inline-flex items-center gap-1 rounded-xl border border-outline bg-surface p-1">
                <button
                  type="button"
                  onClick={() => setInterval('monthly')}
                  className={`rounded-lg px-3.5 py-1.5 font-label text-xs font-semibold transition ${
                    interval === 'monthly'
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Mensuel
                </button>
                <button
                  type="button"
                  onClick={() => setInterval('annual')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-label text-xs font-semibold transition ${
                    interval === 'annual'
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  <span>Annuel</span>
                  <span className="rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-bold text-on-secondary">
                    −25%
                  </span>
                </button>
              </div>
            </div>

            <div className="grid gap-3.5 md:grid-cols-3">
              {PLAN_CARDS.map((p) => {
                const isCurrent = currentPlan === p.id;
                const displayPrice =
                  p.id === 'free'
                    ? '0 €'
                    : interval === 'annual'
                      ? `${formatNumberFr(p.annualPrice / 12, 2)} €`
                      : `${formatNumberFr(p.monthlyPrice, 2)} €`;

                return (
                  <div
                    key={p.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 ${
                      p.id === 'pro'
                        ? 'border-primary bg-surface-container-high'
                        : 'border-outline bg-surface'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-headline text-base font-bold text-on-surface">{p.name}</h3>
                        {p.badge && (
                          <span className="rounded-full border border-primary/40 bg-primary-container px-2 py-0.5 font-label text-[10px] font-bold text-on-primary-container">
                            {p.badge}
                          </span>
                        )}
                      </div>
                      <div className="mt-3 flex items-baseline gap-1">
                        <span className="font-mono text-2xl font-extrabold text-on-surface tabular-nums">
                          {displayPrice}
                        </span>
                        {p.id !== 'free' && (
                          <span className="text-xs text-on-surface-variant">/ mois</span>
                        )}
                      </div>
                      {p.id !== 'free' && interval === 'annual' && (
                        <div className="mt-0.5 font-mono text-[11px] text-secondary">
                          Facturé {formatNumberFr(p.annualPrice, 0)} € / an
                        </div>
                      )}
                      <p className="mt-1.5 text-xs text-on-surface-variant">{p.subtitle}</p>

                      <ul className="mt-4 space-y-2 border-t border-outline pt-3.5">
                        {p.features.map((f) => (
                          <li key={f} className="flex items-start gap-2 text-xs text-on-surface">
                            <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-secondary" />
                            <span>{f}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {p.id === 'free' ? (
                      <div className="mt-5 rounded-xl border border-outline bg-surface-container py-2.5 text-center font-label text-xs font-semibold text-on-surface-variant">
                        {isCurrent ? 'Plan actuel' : 'Inclus de base'}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleOpenCheckout(p.id)}
                        className={`mt-5 inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl px-4 font-label text-xs font-semibold transition active:scale-95 ${
                          isCurrent
                            ? 'border border-secondary/40 bg-secondary-container text-on-secondary-container'
                            : 'bg-primary text-on-primary hover:bg-primary-70'
                        }`}
                      >
                        {isCurrent ? 'Plan actif · Gérer' : `Passer ${p.name}`}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 2: CHECKOUT & PAYMENT PAGE */}
        {step === 'checkout' && (
          <div className="mt-5 grid gap-5 md:grid-cols-12">
            {/* Left: Order Summary + Promo Code */}
            <div className="space-y-4 md:col-span-6">
              <div className="rounded-2xl border border-outline bg-surface p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-headline text-sm font-bold text-on-surface">Récapitulatif</span>
                  <span className="rounded-full border border-outline bg-surface-container px-2.5 py-0.5 font-mono text-[11px] text-on-surface-variant">
                    {interval === 'annual' ? 'Facturation annuelle' : 'Facturation mensuelle'}
                  </span>
                </div>

                <div className="space-y-2 border-t border-outline pt-3 text-xs">
                  <div className="flex justify-between">
                    <span className="text-on-surface-variant">Plan {activePlanMeta.name}</span>
                    <span className="font-mono font-semibold text-on-surface tabular-nums">
                      {formatNumberFr(basePrice, 2)} €
                    </span>
                  </div>

                  {appliedPromo && (
                    <div className="flex justify-between text-secondary">
                      <span className="font-semibold">
                        Code {appliedPromo.code} (−{appliedPromo.discount_pct} %)
                      </span>
                      <span className="font-mono font-bold tabular-nums">
                        −{formatNumberFr(discountAmount, 2)} €
                      </span>
                    </div>
                  )}

                  <div className="flex items-baseline justify-between border-t border-outline pt-2.5">
                    <span className="font-headline text-sm font-bold text-on-surface">Total à payer</span>
                    <span className="font-mono text-2xl font-extrabold text-primary tabular-nums">
                      {formatNumberFr(finalPrice, 2)} €
                    </span>
                  </div>
                </div>
              </div>

              {/* Promo Code Input */}
              <form onSubmit={handleApplyPromo} className="rounded-2xl border border-outline bg-surface p-4 space-y-2.5">
                <label className="flex items-center gap-1.5 font-label text-xs font-semibold text-on-surface">
                  <Tag className="h-3.5 w-3.5 text-primary" />
                  Code promo
                </label>
                <div className="flex gap-2">
                  <input
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="Ex: BIENVENUE10"
                    className="h-10 flex-1 rounded-xl border border-outline bg-surface-container px-3 font-mono text-xs text-on-surface uppercase focus:border-primary focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={validatingPromo}
                    className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary-container px-3.5 font-label text-xs font-semibold text-on-primary-container transition hover:border-primary active:scale-95 disabled:opacity-50"
                  >
                    {validatingPromo ? '...' : 'Appliquer'}
                  </button>
                </div>

                {appliedPromo && (
                  <div className="flex items-center justify-between rounded-xl border border-secondary/40 bg-secondary-container px-3 py-2 text-xs text-on-secondary-container">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {appliedPromo.code} · {appliedPromo.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedPromo(null);
                        setPromoInput('');
                      }}
                      className="text-[11px] underline"
                    >
                      Retirer
                    </button>
                  </div>
                )}

                {promoError && (
                  <div className="rounded-xl border border-error/40 bg-error-container px-3 py-2 text-xs font-semibold text-on-error-container">
                    {promoError}
                  </div>
                )}
              </form>
            </div>

            {/* Right: Payment Methods (Stripe, PayPal, or Free 100% Promo Activation) */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-outline bg-surface p-4 md:col-span-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-headline text-sm font-bold text-on-surface">Moyen de paiement</h3>
                  <span className="inline-flex items-center gap-1 text-[11px] text-on-surface-variant">
                    <Lock className="h-3 w-3 text-secondary" />
                    Paiement sécurisé
                  </span>
                </div>

                {successMsg && (
                  <div className="rounded-xl border border-secondary/50 bg-secondary-container p-3 text-xs font-semibold text-on-secondary-container">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>{successMsg}</span>
                    </div>
                  </div>
                )}

                {paymentNotice && (
                  <div className="rounded-xl border border-warning/40 bg-warning-container p-3 text-xs font-semibold text-on-warning-container">
                    {paymentNotice}
                  </div>
                )}

                {isFreeWithPromo ? (
                  <button
                    type="button"
                    disabled={paying}
                    onClick={() => void handlePaymentAction('promo_free')}
                    className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-secondary px-4 font-label text-sm font-bold text-on-secondary transition hover:opacity-90 active:scale-95 disabled:opacity-50"
                  >
                    <Sparkles className="h-4 w-4" />
                    <span>{paying ? 'Activation...' : `Activer ${activePlanMeta.name} gratuitement (0,00 €)`}</span>
                  </button>
                ) : (
                  <div className="space-y-2.5">
                    {/* Stripe Button (placeholder / coming soon) */}
                    <button
                      type="button"
                      disabled={paying}
                      onClick={() => void handlePaymentAction('stripe')}
                      className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border border-outline bg-surface-container-high px-4 py-3 text-left transition hover:border-primary active:scale-[0.99]"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#635BFF]/20 text-[#A5A0FF]">
                          <CreditCard className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="font-label text-sm font-semibold text-on-surface">
                            Payer par carte · Stripe
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            Visa, Mastercard, Apple Pay
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full border border-warning/40 bg-warning-container px-2 py-0.5 font-label text-[10px] font-bold text-on-warning-container">
                        Bientôt
                      </span>
                    </button>

                    {/* PayPal Button (placeholder / coming soon) */}
                    <button
                      type="button"
                      disabled={paying}
                      onClick={() => void handlePaymentAction('paypal')}
                      className="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border border-outline bg-surface-container-high px-4 py-3 text-left transition hover:border-primary active:scale-[0.99]"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0070BA]/20 font-headline text-sm font-extrabold text-[#38BDF8]">
                          P
                        </div>
                        <div>
                          <div className="font-label text-sm font-semibold text-on-surface">
                            Payer avec PayPal
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            Compte PayPal ou paiement en 4×
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full border border-warning/40 bg-warning-container px-2 py-0.5 font-label text-[10px] font-bold text-on-warning-container">
                        Bientôt
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <p className="text-[11px] leading-relaxed text-on-surface-variant">
                Sans engagement · Annulable en 1 clic depuis Mon Profil. Vos données restent exportables à tout moment.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
