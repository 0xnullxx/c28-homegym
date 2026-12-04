import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  CalendarCheck,
  CheckCircle2,
  Crown,
  Lightbulb,
  Loader2,
  RefreshCw,
  Scale,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type {
  BillingStatus,
  CoachChatMessage,
  CoachInsight,
  CoachInsightsResponse,
  UserProfile,
} from '../types';
import { api } from '../lib/api';

interface CoachViewProps {
  insightsData: CoachInsightsResponse | null;
  user: UserProfile;
  onRefresh: () => Promise<void>;
  onNavigate?: (tab: string) => void;
  billingStatus?: BillingStatus | null;
  onOpenBilling?: () => void;
}

function getInsightContainerClasses(severity: CoachInsight['severity']): string {
  if (severity === 'success') {
    return 'border-secondary/40 bg-secondary-container';
  }
  if (severity === 'warning') {
    return 'border-warning/40 bg-warning-container';
  }
  return 'border-outline bg-surface-container-high';
}

function getInsightAccentClass(severity: CoachInsight['severity']): string {
  if (severity === 'success') return 'text-on-secondary-container';
  if (severity === 'warning') return 'text-on-warning-container';
  return 'text-primary';
}

function InsightCategoryIcon({
  category,
  severity,
}: {
  category: CoachInsight['category'];
  severity: CoachInsight['severity'];
}) {
  const colorClass = getInsightAccentClass(severity);
  switch (category) {
    case 'progression':
      return <TrendingUp className={`h-4 w-4 shrink-0 ${colorClass}`} />;
    case 'fatigue':
      return <Activity className={`h-4 w-4 shrink-0 ${colorClass}`} />;
    case 'balance':
      return <Scale className={`h-4 w-4 shrink-0 ${colorClass}`} />;
    case 'consistency':
      return <CalendarCheck className={`h-4 w-4 shrink-0 ${colorClass}`} />;
    case 'tip':
    default:
      return severity === 'warning' ? (
        <AlertTriangle className={`h-4 w-4 shrink-0 ${colorClass}`} />
      ) : severity === 'success' ? (
        <CheckCircle2 className={`h-4 w-4 shrink-0 ${colorClass}`} />
      ) : (
        <Lightbulb className={`h-4 w-4 shrink-0 ${colorClass}`} />
      );
  }
}

function getTargetTabForCategory(category: CoachInsight['category']): string {
  switch (category) {
    case 'progression':
    case 'consistency':
      return 'workouts';
    case 'balance':
    case 'fatigue':
      return 'stats';
    case 'tip':
    default:
      return 'calculator';
  }
}

export const CoachView: React.FC<CoachViewProps> = ({
  insightsData,
  user,
  onRefresh,
  onNavigate,
  billingStatus,
  onOpenBilling,
}) => {
  const [messages, setMessages] = useState<CoachChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [chatMode, setChatMode] = useState<'gemini' | 'local-engine' | null>(null);
  const [dynamicSuggestions, setDynamicSuggestions] = useState<string[] | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const effectivePlan = billingStatus?.plan ?? user.plan ?? 'free';
  const isFreePlan = effectivePlan === 'free';
  const quotaLimit = billingStatus ? billingStatus.ai_quota.limit : isFreePlan ? 5 : null;
  const quotaUsed = billingStatus ? billingStatus.ai_quota.used : 0;
  const quotaRemaining = billingStatus
    ? billingStatus.ai_quota.remaining
    : quotaLimit !== null
      ? Math.max(0, quotaLimit - quotaUsed)
      : null;
  const isQuotaExhausted = quotaLimit !== null && (quotaRemaining ?? 0) <= 0;
  const proBadgeLabel =
    effectivePlan === 'vip'
      ? 'Illimité · VIP'
      : effectivePlan === 'coach_pro'
        ? 'Illimité · Coach Pro'
        : 'Illimité · Pro';

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const readinessScore = Math.max(0, Math.min(100, Math.round(insightsData?.readiness_score ?? 0)));

  const readinessColorClass =
    readinessScore >= 75
      ? 'text-secondary'
      : readinessScore >= 50
        ? 'text-warning'
        : 'text-primary';

  const readinessBarColor =
    readinessScore >= 75 ? '#10B981' : readinessScore >= 50 ? '#F59E0B' : '#F97316';

  const quickPrompts = dynamicSuggestions?.length
    ? dynamicSuggestions
    : insightsData?.quick_prompts || [];

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

    setErrorMsg(null);
    const historySnapshot = [...messages];
    const userMessage: CoachChatMessage = { role: 'user', content: trimmed };
    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setSending(true);

    try {
      const res = await api.sendCoachMessage({
        message: trimmed,
        history: historySnapshot,
      });
      setChatMode(res.mode);
      if (res.suggestions && res.suggestions.length > 0) {
        setDynamicSuggestions(res.suggestions);
      }
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de joindre le Coach IA.');
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleInsightAction = (insight: CoachInsight) => {
    if (onNavigate) {
      onNavigate(getTargetTabForCategory(insight.category));
      return;
    }
    void sendMessage(`Explique-moi ce point et comment agir : ${insight.title}`);
  };

  return (
    <div className="grid grid-cols-1 gap-4 pb-6 lg:grid-cols-12 lg:items-start">
      {/* Left Column: Readiness Score + Diagnostic Insights */}
      <div className="flex flex-col gap-4 lg:col-span-5">
        {/* Readiness / Forme Score Header Card */}
        <section className="flex flex-col gap-3.5 rounded-2xl border border-outline bg-surface-container p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-label text-[11px] font-semibold tracking-wider text-on-surface-variant uppercase">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Indice de forme
              </div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className={`font-mono text-3xl font-extrabold tabular-nums ${readinessColorClass}`}>
                  {insightsData ? readinessScore : '—'}
                </span>
                <span className="font-mono text-sm font-semibold text-on-surface-variant tabular-nums">
                  / 100
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              aria-label="Actualiser les diagnostics du coach"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-outline bg-surface-container-high text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin text-primary' : ''}`} />
            </button>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-container-high">
            <div
              className="h-full rounded-full transition-all duration-500 ease-out"
              style={{
                width: `${insightsData ? readinessScore : 0}%`,
                backgroundColor: readinessBarColor,
              }}
            />
          </div>

          <p className="font-body text-xs leading-relaxed text-on-surface-variant">
            {insightsData?.summary ||
              'Analyse de vos séances récentes, de votre volume et de votre récupération en cours…'}
          </p>
        </section>

        {/* Diagnostic Insight Cards List */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between px-0.5">
            <h2 className="font-label text-xs font-semibold tracking-wider text-on-surface-variant uppercase">
              Diagnostics &amp; conseils ({insightsData?.insights.length ?? 0})
            </h2>
          </div>

          {!insightsData || insightsData.insights.length === 0 ? (
            <div className="rounded-2xl border border-outline bg-surface-container p-5 text-center font-body text-xs text-on-surface-variant">
              Enregistrez quelques séances pour débloquer les diagnostics personnalisés du Coach.
            </div>
          ) : (
            insightsData.insights.map((insight) => (
              <article
                key={insight.id}
                className={`flex flex-col gap-2 rounded-2xl border p-4 ${getInsightContainerClasses(
                  insight.severity
                )}`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5">
                    <InsightCategoryIcon category={insight.category} severity={insight.severity} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-title text-sm font-semibold text-on-surface">
                      {insight.title}
                    </h3>
                    <p className="mt-1 font-body text-xs leading-relaxed text-on-surface-variant">
                      {insight.description}
                    </p>
                  </div>
                </div>

                {insight.action_label && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => handleInsightAction(insight)}
                      className="inline-flex items-center gap-1 rounded-lg border border-outline bg-surface/80 px-2.5 py-1.5 font-label text-[11px] font-semibold text-on-surface transition-colors hover:border-primary hover:text-primary"
                    >
                      {insight.action_label}
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </section>
      </div>

      {/* Right Column: Interactive Coach IA Chat Panel */}
      <section className="flex flex-col overflow-hidden rounded-2xl border border-outline bg-surface-container lg:col-span-7">
        {/* Chat Header */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-outline bg-surface-container-high px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary/40 bg-primary-container text-primary">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-headline text-sm font-bold text-on-surface">Coach HomeGym</h2>
              <p className="font-body text-[11px] text-on-surface-variant">
                Conseils personnalisés sur vos séances &amp; charges
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* AI Quota Pill */}
            {quotaLimit !== null ? (
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                  isQuotaExhausted
                    ? 'border-error/40 bg-error-container text-on-error-container'
                    : (quotaRemaining ?? 0) <= 1
                      ? 'border-warning/40 bg-warning-container text-on-warning-container'
                      : 'border-outline bg-surface text-on-surface-variant'
                }`}
              >
                {quotaUsed} / {quotaLimit} messages ce mois
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full border border-secondary/40 bg-secondary-container px-2.5 py-0.5 font-label text-[10px] font-semibold text-on-secondary-container">
                <Crown className="h-3 w-3 text-secondary" />
                {proBadgeLabel}
              </span>
            )}

            {/* Upgrade CTA when free or exhausted */}
            {(isFreePlan || isQuotaExhausted) && onOpenBilling && (
              <button
                type="button"
                onClick={onOpenBilling}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-label text-[10px] font-bold transition-opacity hover:opacity-90 ${
                  isQuotaExhausted
                    ? 'bg-primary text-on-primary'
                    : 'border border-primary/40 bg-primary-container text-on-primary-container'
                }`}
              >
                <Crown className="h-3 w-3" />
                Passer Pro
              </button>
            )}

            <span
              className={`rounded-full border px-2.5 py-0.5 font-label text-[10px] font-semibold ${
                chatMode === 'gemini'
                  ? 'border-primary/40 bg-primary-container text-on-primary-container'
                  : 'border-outline bg-surface text-on-surface-variant'
              }`}
            >
              {chatMode === 'gemini' ? 'Coach IA' : 'Analyse locale'}
            </span>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setDynamicSuggestions(null);
                  setErrorMsg(null);
                }}
                aria-label="Effacer la conversation"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-outline bg-surface text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </header>

        {/* Messages Stream */}
        <div className="flex min-h-[320px] max-h-[500px] flex-col gap-3 overflow-y-auto p-4">
          {/* Welcome Bubble */}
          <div className="flex justify-start">
            <div className="max-w-[88%] rounded-2xl rounded-tl-md border border-outline bg-surface-container-high px-3.5 py-2.5 font-body text-xs leading-relaxed text-on-surface whitespace-pre-line">
              {`Salut ${user.username} ! Je suis ton Coach HomeGym.\nPose-moi une question sur ta double progression, ton tonnage, tes temps de repos ou l'adaptation de ta prochaine séance.`}
            </div>
          </div>

          {messages.map((msg, idx) => {
            const isUser = msg.role === 'user';
            return (
              <div key={idx} className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 font-body text-xs leading-relaxed whitespace-pre-line ${
                    isUser
                      ? 'rounded-tr-md bg-primary font-medium text-on-primary'
                      : 'rounded-tl-md border border-outline bg-surface-container-high text-on-surface'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-md border border-outline bg-surface-container-high px-3.5 py-2.5 font-body text-xs text-on-surface-variant">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                Le coach analyse vos données…
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-error/40 bg-error-container px-3 py-2 font-body text-xs text-on-error-container">
              {errorMsg}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Quick-Prompt Chips */}
        {quickPrompts.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-t border-outline bg-surface/60 px-4 py-2.5">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(prompt)}
                className="rounded-full border border-outline bg-surface-container-high px-3 py-1.5 text-left font-label text-[11px] font-medium text-on-surface transition-colors hover:border-primary hover:text-primary disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        {/* Input Bar */}
        <form
          onSubmit={handleFormSubmit}
          className="flex items-center gap-2 border-t border-outline bg-surface-container-high p-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            placeholder="Posez une question au Coach…"
            className="h-11 flex-1 rounded-xl border border-outline bg-surface px-3.5 font-body text-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Envoyer le message"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 font-label text-xs font-bold text-on-primary transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="hidden sm:inline">Envoyer</span>
          </button>
        </form>
      </section>
    </div>
  );
};
