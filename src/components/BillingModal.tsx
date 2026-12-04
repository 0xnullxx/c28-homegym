import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Crown,
  Infinity as InfinityIcon,
  Loader2,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type { BillingStatus, UserPlan, UserProfile } from '../types';
import { api } from '../lib/api';
import { formatNumberFr } from '../lib/format';

interface BillingModalProps {
  user: UserProfile;
  billingStatus: BillingStatus | null;
  onClose: () => void;
  onUpgraded: () => Promise<void>;
}

interface PlanCardDef {
  id: 'free' | 'pro' | 'coach_pro';
  name: string;
  priceEur: number;
  periodLabel: string;
  tagline: string;
  recommended?: boolean;
  icon: React.ReactNode;
  features: string[];
}

const PLAN_CARDS: PlanCardDef[] = [
  {
    id: 'free',
    name: 'Gratuit',
    priceEur: 0,
    periodLabel: '/ mois',
    tagline: 'L’essentiel pour piloter votre HomeGym au quotidien.',
    icon: <Zap className="h-4 w-4 text-on-surface-variant" />,
    features: [
      'Calculateur de charges & alertes sécurité',
      'Séances, séries & historique illimités',
      'Suivi double progression & statistiques',
      '5 messages Coach IA par mois',
    ],
  },
  {
    id: 'pro',
    name: 'Athlète Pro',
    priceEur: 4.99,
    periodLabel: '/ mois',
    tagline: 'Coaching IA illimité pour maximiser chaque cycle.',
    recommended: true,
    icon: <Sparkles className="h-4 w-4 text-primary" />,
    features: [
      'Tout le plan Gratuit inclus',
      'Coach IA illimité sans quota mensuel',
      'Analyses personnalisées sur vos charges',
      'Badge Athlète Pro sur votre profil',
    ],
  },
  {
    id: 'coach_pro',
    name: 'Coach Pro',
    priceEur: 19.99,
    periodLabel: '/ mois',
    tagline: 'Pilotez vos athlètes, templates et retours en un clic.',
    icon: <Users className="h-4 w-4 text-secondary" />,
    features: [
      'Tout le plan Athlète Pro inclus',
      'Accès Espace Coach & code d’invitation',
      'Bibliothèque de templates & assignation',
      'Messagerie directe avec vos athlètes',
    ],
  },
];

function getPlanLabel(plan: UserPlan, billingStatus: BillingStatus | null): string {
  if (billingStatus?.plan_label) return billingStatus.plan_label;
  switch (plan) {
    case 'pro':
      return 'Athlète Pro';
    case 'coach_pro':
      return 'Coach Pro';
    case 'vip':
      return 'VIP';
    case 'free':
    default:
      return 'Gratuit';
  }
}

export const BillingModal: React.FC<BillingModalProps> = ({
  user,
  billingStatus,
  onClose,
  onUpgraded,
}) => {
  const [loadingPlan, setLoadingPlan] = useState<'pro' | 'coach_pro' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const currentPlan: UserPlan = billingStatus?.plan ?? user.plan ?? 'free';
  const currentPlanLabel = getPlanLabel(currentPlan, billingStatus);
  const aiQuota = billingStatus?.ai_quota ?? {
    used: 0,
    limit: currentPlan === 'free' ? 5 : null,
    remaining: currentPlan === 'free' ? 5 : null,
  };

  const isUnlimited = aiQuota.limit === null;
  const quotaPct = isUnlimited
    ? 100
    : aiQuota.limit && aiQuota.limit > 0
      ? Math.min(100, Math.round((aiQuota.used / aiQuota.limit) * 100))
      : 0;
  const isQuotaExhausted = !isUnlimited && (aiQuota.remaining ?? 0) <= 0;

  const handleCheckout = async (plan: 'pro' | 'coach_pro') => {
    if (loadingPlan) return;
    setErrorMsg(null);
    setSuccessToast(null);
    setLoadingPlan(plan);
    try {
      const res = await api.startCheckout(plan);
      if (res.mode === 'stripe' && res.checkout_url) {
        window.location.href = res.checkout_url;
        return;
      }
      await onUpgraded();
      setSuccessToast(
        res.message ||
          `Plan ${plan === 'coach_pro' ? 'Coach Pro' : 'Athlète Pro'} activé avec succès !`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de lancer le changement de plan.');
    } finally {
      setLoadingPlan(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-surface/85 p-3 sm:p-5 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="billing-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container">
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-outline bg-surface-container-high px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary-container text-primary">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="billing-modal-title"
                  className="font-headline text-base font-bold text-on-surface sm:text-lg"
                >
                  Abonnements &amp; Quotas IA
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary-container px-2.5 py-0.5 font-label text-[11px] font-semibold text-on-primary-container">
                  Plan actuel : {currentPlanLabel}
                </span>
              </div>
              <p className="mt-0.5 font-body text-xs text-on-surface-variant">
                Choisissez la formule adaptée à votre entraînement ou à votre activité de coaching.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre des abonnements"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-outline bg-surface text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex flex-col gap-4 overflow-y-auto p-4 sm:p-6">
          {/* Success Toast */}
          {successToast && (
            <div className="flex items-center gap-2.5 rounded-xl border border-secondary/40 bg-secondary-container px-4 py-3 font-body text-xs font-medium text-on-secondary-container">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-secondary" />
              <span>{successToast}</span>
            </div>
          )}

          {/* Error Banner */}
          {errorMsg && (
            <div className="rounded-xl border border-error/40 bg-error-container px-4 py-3 font-body text-xs text-on-error-container">
              {errorMsg}
            </div>
          )}

          {/* AI Quota Progress Card */}
          <section className="flex flex-col gap-2.5 rounded-xl border border-outline bg-surface-container-high p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" />
                <span className="font-title text-xs font-semibold text-on-surface">
                  Quota Coach IA ce mois-ci
                </span>
              </div>

              {isUnlimited ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-secondary/40 bg-secondary-container px-2.5 py-0.5 font-mono text-[11px] font-semibold text-on-secondary-container tabular-nums">
                  <InfinityIcon className="h-3.5 w-3.5" />
                  Illimité ({aiQuota.used} envoyé{aiQuota.used > 1 ? 's' : ''})
                </span>
              ) : (
                <span
                  className={`font-mono text-xs font-bold tabular-nums ${
                    isQuotaExhausted ? 'text-error' : 'text-on-surface'
                  }`}
                >
                  {aiQuota.used} / {aiQuota.limit} messages
                  <span className="ml-1.5 font-body font-normal text-on-surface-variant">
                    ({aiQuota.remaining ?? 0} restant{(aiQuota.remaining ?? 0) > 1 ? 's' : ''})
                  </span>
                </span>
              )}
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-surface">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isUnlimited
                    ? 'bg-secondary'
                    : isQuotaExhausted
                      ? 'bg-error'
                      : quotaPct >= 80
                        ? 'bg-warning'
                        : 'bg-primary'
                }`}
                style={{ width: `${quotaPct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 font-body text-[11px] text-on-surface-variant">
              <span>
                {isUnlimited
                  ? 'Votre abonnement vous donne un accès illimité au Coach IA.'
                  : isQuotaExhausted
                    ? 'Quota mensuel atteint. Passez sur Athlète Pro ou Coach Pro pour débloquer le Coach IA en illimité.'
                    : 'Le compteur se réinitialise automatiquement le 1er de chaque mois.'}
              </span>
              <span className="inline-flex items-center gap-1 font-label text-[10px] font-semibold uppercase tracking-wider text-on-surface-variant">
                <ShieldCheck className="h-3.5 w-3.5 text-secondary" />
                {billingStatus?.stripe_configured ? 'Paiement sécurisé Stripe' : 'Mode démo instantané'}
              </span>
            </div>
          </section>

          {/* Plan Comparison Grid */}
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-3">
            {PLAN_CARDS.map((card) => {
              const isCurrent = currentPlan === card.id;
              const isVipCovered = currentPlan === 'vip' && card.id !== 'coach_pro';
              const isLoading = loadingPlan === card.id;

              return (
                <article
                  key={card.id}
                  className={`flex flex-col justify-between gap-4 rounded-2xl border p-4 sm:p-5 ${
                    isCurrent
                      ? 'border-secondary/60 bg-surface-container-high'
                      : card.recommended
                        ? 'border-primary/60 bg-surface-container-high'
                        : 'border-outline bg-surface'
                  }`}
                >
                  <div className="flex flex-col gap-3">
                    {/* Card Top Row */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-outline bg-surface-container">
                          {card.icon}
                        </div>
                        <h3 className="font-headline text-sm font-bold text-on-surface">
                          {card.name}
                        </h3>
                      </div>

                      {isCurrent ? (
                        <span className="rounded-full border border-secondary/40 bg-secondary-container px-2 py-0.5 font-label text-[10px] font-bold uppercase tracking-wider text-on-secondary-container">
                          Actif
                        </span>
                      ) : card.recommended ? (
                        <span className="rounded-full border border-primary/40 bg-primary-container px-2 py-0.5 font-label text-[10px] font-bold uppercase tracking-wider text-on-primary-container">
                          Populaire
                        </span>
                      ) : null}
                    </div>

                    {/* Price */}
                    <div className="flex items-baseline gap-1">
                      <span className="font-mono text-2xl font-extrabold text-on-surface tabular-nums">
                        {card.priceEur === 0 ? '0 €' : `${formatNumberFr(card.priceEur, 2)} €`}
                      </span>
                      <span className="font-body text-xs text-on-surface-variant">
                        {card.periodLabel}
                      </span>
                    </div>

                    <p className="font-body text-xs leading-relaxed text-on-surface-variant">
                      {card.tagline}
                    </p>

                    {/* Feature Checklist */}
                    <ul className="mt-1 flex flex-col gap-2 border-t border-outline pt-3">
                      {card.features.map((feat) => (
                        <li
                          key={feat}
                          className="flex items-start gap-2 font-body text-xs text-on-surface"
                        >
                          <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-secondary" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* CTA Button */}
                  <div className="pt-1">
                    {card.id === 'free' ? (
                      <div className="flex h-10 w-full items-center justify-center rounded-xl border border-outline bg-surface-container font-label text-xs font-semibold text-on-surface-variant">
                        {isCurrent ? 'Plan actuel' : 'Inclus de base'}
                      </div>
                    ) : isCurrent ? (
                      <div className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-secondary/40 bg-secondary-container font-label text-xs font-bold text-on-secondary-container">
                        <CheckCircle2 className="h-4 w-4" />
                        Plan actuel
                      </div>
                    ) : isVipCovered ? (
                      <div className="flex h-10 w-full items-center justify-center rounded-xl border border-outline bg-surface-container font-label text-xs font-semibold text-on-surface-variant">
                        Inclus dans votre accès VIP
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={loadingPlan !== null}
                        onClick={() => void handleCheckout(card.id as 'pro' | 'coach_pro')}
                        className={`inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl font-label text-xs font-bold transition-colors disabled:opacity-50 ${
                          card.recommended
                            ? 'bg-primary text-on-primary hover:opacity-90'
                            : 'border border-outline-variant bg-surface-container-high text-on-surface hover:border-primary hover:text-primary'
                        }`}
                      >
                        {isLoading ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Activation…
                          </>
                        ) : (
                          'Choisir ce plan'
                        )}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
