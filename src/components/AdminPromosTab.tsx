import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Copy,
  Dices,
  Gift,
  History,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Ticket,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { formatDateFr } from '../lib/format';

type PromoPlanScope = 'all' | 'pro' | 'coach_pro';

interface PromoCodeItem {
  id: number;
  code: string;
  label: string;
  discount_pct: number;
  applies_to_plan: PromoPlanScope;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: number;
  created_by: number | null;
  created_at: string;
}

interface PromoRedemptionItem {
  id: number;
  promo_code_id: number;
  code: string;
  user_id: number;
  username: string;
  email: string;
  plan: string;
  discount_pct: number;
  created_at: string;
}

interface PromosResponse {
  kpis: {
    total_codes: number;
    active_codes: number;
    total_redemptions: number;
    free_100_codes: number;
  };
  codes: PromoCodeItem[];
  recent_redemptions: PromoRedemptionItem[];
}

export interface AdminPromosTabProps {
  onNotify?: (type: 'success' | 'error', message: string) => void;
}

const DISCOUNT_PRESETS = [10, 25, 50, 100] as const;
const MAX_USES_PRESETS: Array<{ label: string; value: string }> = [
  { label: 'Illimité', value: '' },
  { label: '1', value: '1' },
  { label: '5', value: '5' },
  { label: '10', value: '10' },
  { label: '25', value: '25' },
];

const PLAN_SCOPE_OPTIONS: Array<{ value: PromoPlanScope; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'pro', label: 'Athlète Pro' },
  { value: 'coach_pro', label: 'Coach Pro' },
];

const RANDOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateClientPromoCode(prefix = 'C28'): string {
  const clean =
    prefix
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8) || 'C28';
  const pick = (len: number) =>
    Array.from({ length: len }, () => RANDOM_CHARS[Math.floor(Math.random() * RANDOM_CHARS.length)]).join('');
  return `${clean}-${pick(4)}-${pick(2)}`;
}

async function promoRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `Erreur HTTP ${res.status}` }));
    throw new Error(err.error || `Erreur HTTP ${res.status}`);
  }
  return res.json();
}

function isExpiredDate(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  const trimmed = expiresAt.trim();
  const ts = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? Date.parse(`${trimmed}T23:59:59.999Z`)
    : Date.parse(trimmed);
  if (Number.isNaN(ts)) return false;
  return Date.now() > ts;
}

function formatExpiryFr(expiresAt: string | null): string {
  if (!expiresAt) return 'Jamais';
  try {
    const d = /^\d{4}-\d{2}-\d{2}$/.test(expiresAt) ? new Date(`${expiresAt}T12:00:00Z`) : new Date(expiresAt);
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch {
    return expiresAt;
  }
}

function planScopeLabel(scope: string): string {
  if (scope === 'pro') return 'Athlète Pro';
  if (scope === 'coach_pro') return 'Coach Pro';
  return 'Tous les plans';
}

export function AdminPromosTab({ onNotify }: AdminPromosTabProps) {
  const [data, setData] = useState<PromosResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Single creation form state
  const [codeInput, setCodeInput] = useState('');
  const [prefixInput, setPrefixInput] = useState('C28');
  const [labelInput, setLabelInput] = useState('');
  const [discountPct, setDiscountPct] = useState<number>(100);
  const [planScope, setPlanScope] = useState<PromoPlanScope>('all');
  const [maxUsesInput, setMaxUsesInput] = useState('');
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [creating, setCreating] = useState(false);

  // Batch generator state
  const [showBatchPanel, setShowBatchPanel] = useState(false);
  const [batchCount, setBatchCount] = useState<number>(5);
  const [batchPrefix, setBatchPrefix] = useState('C28');
  const [batchDiscount, setBatchDiscount] = useState<number>(100);
  const [batchPlan, setBatchPlan] = useState<PromoPlanScope>('all');
  const [batchMaxUses, setBatchMaxUses] = useState<string>('1');
  const [batchExpires, setBatchExpires] = useState('');
  const [batchLabel, setBatchLabel] = useState('');
  const [generatingBatch, setGeneratingBatch] = useState(false);
  const [lastBatchCodes, setLastBatchCodes] = useState<string[]>([]);
  const [copiedBatchAll, setCopiedBatchAll] = useState(false);

  // Row interactions
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const notify = useCallback(
    (type: 'success' | 'error', message: string) => {
      onNotify?.(type, message);
    },
    [onNotify]
  );

  const loadPromos = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const res = await promoRequest<PromosResponse>('/api/admin/promos');
      setData(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Impossible de charger les codes promo.';
      setError(msg);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadPromos(false);
  }, [loadPromos]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(key);
      window.setTimeout(() => {
        setCopiedCode((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      notify('error', 'Copie impossible dans le presse-papiers.');
    }
  };

  const handleCopyBatchAll = async () => {
    if (lastBatchCodes.length === 0) return;
    try {
      await navigator.clipboard.writeText(lastBatchCodes.join('\n'));
      setCopiedBatchAll(true);
      notify('success', `${lastBatchCodes.length} codes copiés dans le presse-papiers.`);
      window.setTimeout(() => setCopiedBatchAll(false), 2000);
    } catch {
      notify('error', 'Copie impossible dans le presse-papiers.');
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await promoRequest<{ promo: PromoCodeItem }>('/api/admin/promos', {
        method: 'POST',
        body: JSON.stringify({
          code: codeInput.trim() || undefined,
          prefix: prefixInput.trim() || 'C28',
          label: labelInput.trim() || undefined,
          discount_pct: discountPct,
          applies_to_plan: planScope,
          max_uses: maxUsesInput.trim() === '' ? null : Number(maxUsesInput),
          expires_at: expiresAtInput.trim() || null,
        }),
      });
      notify('success', `Code promo ${res.promo.code} (−${res.promo.discount_pct} %) créé.`);
      setCodeInput('');
      setLabelInput('');
      setMaxUsesInput('');
      setExpiresAtInput('');
      await loadPromos(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la création du code promo.';
      notify('error', msg);
    } finally {
      setCreating(false);
    }
  };

  const handleGenerateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setGeneratingBatch(true);
    try {
      const res = await promoRequest<{ count: number; codes: PromoCodeItem[] }>(
        '/api/admin/promos/generate-batch',
        {
          method: 'POST',
          body: JSON.stringify({
            count: batchCount,
            prefix: batchPrefix.trim() || 'C28',
            label: batchLabel.trim() || undefined,
            discount_pct: batchDiscount,
            applies_to_plan: batchPlan,
            max_uses: batchMaxUses.trim() === '' ? null : Number(batchMaxUses),
            expires_at: batchExpires.trim() || null,
          }),
        }
      );
      setLastBatchCodes(res.codes.map((c) => c.code));
      notify('success', `Lot de ${res.count} codes généré avec succès.`);
      await loadPromos(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la génération du lot.';
      notify('error', msg);
    } finally {
      setGeneratingBatch(false);
    }
  };

  const handleToggleActive = async (item: PromoCodeItem) => {
    setTogglingId(item.id);
    try {
      const nextActive = item.is_active !== 1;
      await promoRequest<{ promo: PromoCodeItem }>(`/api/admin/promos/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: nextActive }),
      });
      notify(
        'success',
        nextActive ? `Code ${item.code} activé.` : `Code ${item.code} désactivé.`
      );
      await loadPromos(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la mise à jour du code.';
      notify('error', msg);
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeletePromo = async (item: PromoCodeItem) => {
    setDeletingId(item.id);
    try {
      await promoRequest<{ ok: boolean }>(`/api/admin/promos/${item.id}`, {
        method: 'DELETE',
      });
      setConfirmDeleteId(null);
      notify('success', `Code promo ${item.code} supprimé.`);
      await loadPromos(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la suppression du code.';
      notify('error', msg);
    } finally {
      setDeletingId(null);
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-[#141417] border border-[#27272A] rounded-xl p-8 flex items-center justify-center gap-2.5 text-on-surface-variant text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" />
        <span>Chargement des codes promo...</span>
      </div>
    );
  }

  const kpis = data?.kpis ?? {
    total_codes: 0,
    active_codes: 0,
    total_redemptions: 0,
    free_100_codes: 0,
  };
  const codes = data?.codes ?? [];
  const recentRedemptions = data?.recent_redemptions ?? [];

  return (
    <div className="space-y-5">
      {error && (
        <div className="bg-error-container border border-error/40 rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm text-on-error-container">
            <AlertTriangle className="w-4 h-4 text-error shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadPromos(true)}
            className="px-3 py-1.5 rounded-lg bg-[#141417] border border-[#27272A] text-xs font-semibold text-on-surface hover:border-outline-variant cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-[#141417] border border-[#27272A] rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
              Codes actifs
            </span>
            <Ticket className="w-4 h-4 text-[#F97316] shrink-0" />
          </div>
          <div className="mt-2.5">
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-on-surface leading-none">
              {kpis.active_codes}
            </p>
            <p className="text-[11px] text-on-surface-variant mt-2 font-mono tabular-nums">
              sur {kpis.total_codes} code{kpis.total_codes > 1 ? 's' : ''} au total
            </p>
          </div>
        </div>

        <div className="bg-[#141417] border border-[#27272A] rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
              Utilisations totales
            </span>
            <TrendingUp className="w-4 h-4 text-[#10B981] shrink-0" />
          </div>
          <div className="mt-2.5">
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-on-surface leading-none">
              {kpis.total_redemptions}
            </p>
            <p className="text-[11px] text-on-surface-variant mt-2">
              Activations suivies en base SQLite
            </p>
          </div>
        </div>

        <div className="bg-[#141417] border border-[#27272A] rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
              Codes 100 % gratuits
            </span>
            <Gift className="w-4 h-4 text-[#10B981] shrink-0" />
          </div>
          <div className="mt-2.5">
            <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-[#10B981] leading-none">
              {kpis.free_100_codes}
            </p>
            <p className="text-[11px] text-on-surface-variant mt-2">
              Codes d&apos;accès offert actuellement actifs
            </p>
          </div>
        </div>
      </div>

      {/* Creation & Quick Batch Generator Card */}
      <div className="bg-[#141417] border border-[#27272A] rounded-xl p-4 sm:p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#27272A]">
          <div>
            <h2 className="font-headline text-sm sm:text-base font-bold text-on-surface flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#F97316]" />
              Créer un code promo
            </h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Créez un code personnalisé, générez un code aléatoire ou créez un lot à usage unique.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowBatchPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                showBatchPanel
                  ? 'bg-[#F97316]/15 border-[#F97316]/50 text-[#F97316]'
                  : 'bg-[#09090B] border-[#27272A] text-on-surface hover:border-outline-variant'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Générer un lot (ex: 5 codes à usage unique)</span>
            </button>
            <button
              type="button"
              onClick={() => void loadPromos(true)}
              disabled={refreshing}
              title="Actualiser les codes promo"
              className="p-2 rounded-lg bg-[#09090B] border border-[#27272A] text-on-surface-variant hover:text-on-surface hover:border-outline-variant transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#F97316]' : ''}`} />
            </button>
          </div>
        </div>

        {/* Single Promo Form */}
        <form onSubmit={(e) => void handleCreatePromo(e)} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            {/* Code + Random Button */}
            <div className="lg:col-span-5 space-y-1.5">
              <label className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant block">
                Code promo
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="Ex: C28-7X9K-4M (vide = auto)"
                  maxLength={32}
                  className="flex-1 min-w-0 bg-[#09090B] border border-[#27272A] focus:border-[#F97316] rounded-lg px-3 py-2 font-mono text-xs sm:text-sm text-on-surface placeholder:text-on-surface-variant/60 outline-none uppercase"
                />
                <button
                  type="button"
                  onClick={() => setCodeInput(generateClientPromoCode(prefixInput))}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#09090B] border border-[#27272A] hover:border-[#F97316] text-xs font-semibold text-on-surface whitespace-nowrap transition-colors cursor-pointer shrink-0"
                  title="Générer un code aléatoire"
                >
                  <Dices className="w-3.5 h-3.5 text-[#F97316]" />
                  <span className="hidden sm:inline">Générer un code aléatoire</span>
                  <span className="sm:hidden">Aléatoire</span>
                </button>
              </div>
            </div>

            {/* Prefix (for random generation) */}
            <div className="lg:col-span-2 space-y-1.5">
              <label className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant block">
                Préfixe auto
              </label>
              <input
                type="text"
                value={prefixInput}
                onChange={(e) => setPrefixInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
                placeholder="C28"
                maxLength={8}
                className="w-full bg-[#09090B] border border-[#27272A] focus:border-[#F97316] rounded-lg px-3 py-2 font-mono text-xs sm:text-sm text-on-surface outline-none uppercase"
              />
            </div>

            {/* Label */}
            <div className="lg:col-span-5 space-y-1.5">
              <label className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant block">
                Libellé / Campagne
              </label>
              <input
                type="text"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
                placeholder="Ex: Offre lancement, VIP bêta, Partenaire..."
                maxLength={80}
                className="w-full bg-[#09090B] border border-[#27272A] focus:border-[#F97316] rounded-lg px-3 py-2 text-xs sm:text-sm text-on-surface placeholder:text-on-surface-variant/60 outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5">
            {/* Discount % + Presets */}
            <div className="lg:col-span-4 space-y-1.5">
              <label className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant block">
                Réduction (%)
              </label>
              <div className="flex items-center gap-2">
                <div className="relative w-24 shrink-0">
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={discountPct}
                    onChange={(e) => {
                      const v = Math.max(1, Math.min(100, Number(e.target.value) || 1));
                      setDiscountPct(v);
                    }}
                    className="w-full bg-[#09090B] border border-[#27272A] focus:border-[#F97316] rounded-lg pl-3 pr-7 py-2 font-mono tabular-nums text-xs sm:text-sm font-semibold text-on-surface outline-none"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-on-surface-variant font-mono">
                    %
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {DISCOUNT_PRESETS.map((pct) => {
                    const active = discountPct === pct;
                    const isFree = pct === 100;
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setDiscountPct(pct)}
                        className={`px-2 py-1.5 rounded-md border font-mono text-[11px] font-semibold transition-colors cursor-pointer ${
                          active
                            ? isFree
                              ? 'bg-[#10B981]/20 border-[#10B981] text-[#10B981]'
                              : 'bg-[#F97316]/20 border-[#F97316] text-[#F97316]'
                            : 'bg-[#09090B] border-[#27272A] text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {pct}%
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Plan ciblé */}
            <div className="lg:col-span-3 space-y-1.5">
              <label className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant block">
                Plan ciblé
              </label>
              <div className="grid grid-cols-3 gap-1">
                {PLAN_SCOPE_OPTIONS.map((opt) => {
                  const active = planScope === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setPlanScope(opt.value)}
                      className={`px-2 py-2 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer truncate ${
                        active
                          ? 'bg-[#F97316] border-[#F97316] text-[#09090B]'
                          : 'bg-[#09090B] border-[#27272A] text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Max Uses */}
            <div className="lg:col-span-3 space-y-1.5">
              <label className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant block">
                Limite d&apos;utilisations
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  value={maxUsesInput}
                  onChange={(e) => setMaxUsesInput(e.target.value)}
                  placeholder="∞ Illimité"
                  className="w-24 bg-[#09090B] border border-[#27272A] focus:border-[#F97316] rounded-lg px-2.5 py-2 font-mono tabular-nums text-xs text-on-surface placeholder:text-on-surface-variant/60 outline-none"
                />
                <div className="flex flex-wrap gap-1">
                  {MAX_USES_PRESETS.slice(0, 4).map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() => setMaxUsesInput(p.value)}
                      className={`px-1.5 py-1 rounded border font-mono text-[10px] font-medium cursor-pointer transition-colors ${
                        maxUsesInput === p.value
                          ? 'bg-[#F97316]/20 border-[#F97316] text-[#F97316]'
                          : 'bg-[#09090B] border-[#27272A] text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {p.value === '' ? '∞' : p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Expiration Date */}
            <div className="lg:col-span-2 space-y-1.5">
              <label className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant block">
                Expiration (opt.)
              </label>
              <input
                type="date"
                value={expiresAtInput}
                onChange={(e) => setExpiresAtInput(e.target.value)}
                className="w-full bg-[#09090B] border border-[#27272A] focus:border-[#F97316] rounded-lg px-2.5 py-2 font-mono text-xs text-on-surface outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end pt-1">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#F97316] text-[#09090B] border border-[#F97316] text-xs sm:text-sm font-bold hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>Créer le code promo</span>
            </button>
          </div>
        </form>

        {/* Batch Generator Panel */}
        {showBatchPanel && (
          <div className="pt-4 border-t border-[#27272A] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#10B981]" />
                <h3 className="font-headline text-sm font-bold text-on-surface">
                  Générateur de lot (1 à 20 codes uniques)
                </h3>
              </div>
              <span className="text-[11px] font-mono text-on-surface-variant">
                Idéal pour invitations VIP / ambassadeurs
              </span>
            </div>

            <form
              onSubmit={(e) => void handleGenerateBatch(e)}
              className="bg-[#09090B] border border-[#27272A] rounded-xl p-4 space-y-3.5"
            >
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-label uppercase tracking-wider text-on-surface-variant block">
                    Quantité (1–20)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={batchCount}
                    onChange={(e) =>
                      setBatchCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
                    }
                    className="w-full bg-[#141417] border border-[#27272A] focus:border-[#10B981] rounded-lg px-2.5 py-2 font-mono text-xs text-on-surface outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-label uppercase tracking-wider text-on-surface-variant block">
                    Préfixe
                  </label>
                  <input
                    type="text"
                    value={batchPrefix}
                    onChange={(e) =>
                      setBatchPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))
                    }
                    placeholder="VIP"
                    className="w-full bg-[#141417] border border-[#27272A] focus:border-[#10B981] rounded-lg px-2.5 py-2 font-mono text-xs text-on-surface outline-none uppercase"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-label uppercase tracking-wider text-on-surface-variant block">
                    Réduction (%)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={batchDiscount}
                    onChange={(e) =>
                      setBatchDiscount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))
                    }
                    className="w-full bg-[#141417] border border-[#27272A] focus:border-[#10B981] rounded-lg px-2.5 py-2 font-mono text-xs text-on-surface outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-label uppercase tracking-wider text-on-surface-variant block">
                    Plan ciblé
                  </label>
                  <select
                    value={batchPlan}
                    onChange={(e) => setBatchPlan(e.target.value as PromoPlanScope)}
                    className="w-full bg-[#141417] border border-[#27272A] focus:border-[#10B981] rounded-lg px-2.5 py-2 text-xs text-on-surface outline-none"
                  >
                    <option value="all">Tous</option>
                    <option value="pro">Athlète Pro</option>
                    <option value="coach_pro">Coach Pro</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-label uppercase tracking-wider text-on-surface-variant block">
                    Max utilisations
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={batchMaxUses}
                    onChange={(e) => setBatchMaxUses(e.target.value)}
                    placeholder="1 (usage unique)"
                    className="w-full bg-[#141417] border border-[#27272A] focus:border-[#10B981] rounded-lg px-2.5 py-2 font-mono text-xs text-on-surface outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-label uppercase tracking-wider text-on-surface-variant block">
                    Expiration
                  </label>
                  <input
                    type="date"
                    value={batchExpires}
                    onChange={(e) => setBatchExpires(e.target.value)}
                    className="w-full bg-[#141417] border border-[#27272A] focus:border-[#10B981] rounded-lg px-2.5 py-2 font-mono text-xs text-on-surface outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <input
                  type="text"
                  value={batchLabel}
                  onChange={(e) => setBatchLabel(e.target.value)}
                  placeholder="Libellé du lot (ex: Invitations partenaires avril)"
                  maxLength={80}
                  className="flex-1 bg-[#141417] border border-[#27272A] focus:border-[#10B981] rounded-lg px-3 py-2 text-xs text-on-surface placeholder:text-on-surface-variant/60 outline-none"
                />
                <button
                  type="submit"
                  disabled={generatingBatch}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#10B981] text-[#09090B] border border-[#10B981] text-xs font-bold hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {generatingBatch ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Layers className="w-3.5 h-3.5" />
                  )}
                  <span>
                    Générer {batchCount} code{batchCount > 1 ? 's' : ''}
                  </span>
                </button>
              </div>
            </form>

            {lastBatchCodes.length > 0 && (
              <div className="bg-[#10B981]/10 border border-[#10B981]/40 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#10B981]">
                    Dernier lot généré ({lastBatchCodes.length} codes)
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyBatchAll()}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#09090B] border border-[#10B981]/40 text-[11px] font-semibold text-on-surface hover:border-[#10B981] cursor-pointer"
                  >
                    {copiedBatchAll ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#10B981]" />
                        <span>Tous copiés</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#10B981]" />
                        <span>Tout copier</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {lastBatchCodes.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => void handleCopy(c, `batch-${c}`)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#09090B] border border-[#27272A] hover:border-[#10B981] font-mono text-xs text-on-surface cursor-pointer"
                    >
                      <span>{c}</span>
                      {copiedCode === `batch-${c}` ? (
                        <Check className="w-3 h-3 text-[#10B981]" />
                      ) : (
                        <Copy className="w-3 h-3 text-on-surface-variant" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Promo Codes Table */}
      <div className="bg-[#141417] border border-[#27272A] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#27272A] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ticket className="w-4 h-4 text-[#F97316]" />
            <h2 className="font-headline text-sm font-semibold text-on-surface">
              Tous les codes promo
            </h2>
          </div>
          <span className="font-mono tabular-nums text-xs text-on-surface-variant">
            {codes.length} code{codes.length > 1 ? 's' : ''}
          </span>
        </div>

        {codes.length === 0 ? (
          <div className="p-8 text-center text-xs sm:text-sm text-on-surface-variant">
            Aucun code promo configuré pour le moment.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#09090B] border-b border-[#27272A] text-[11px] font-label uppercase tracking-wider text-on-surface-variant">
                  <th className="py-2.5 px-4 font-medium">Code & Libellé</th>
                  <th className="py-2.5 px-3 font-medium">Réduction</th>
                  <th className="py-2.5 px-3 font-medium">Plan</th>
                  <th className="py-2.5 px-3 font-medium">Utilisations</th>
                  <th className="py-2.5 px-3 font-medium">Expiration</th>
                  <th className="py-2.5 px-3 font-medium">Statut</th>
                  <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A] text-xs sm:text-sm">
                {codes.map((item) => {
                  const expired = isExpiredDate(item.expires_at);
                  const exhausted = item.max_uses !== null && item.used_count >= item.max_uses;
                  const isFree = item.discount_pct === 100;
                  const isActive = item.is_active === 1;
                  const isCopied = copiedCode === `row-${item.id}`;

                  return (
                    <tr
                      key={item.id}
                      className={`hover:bg-[#1C1C21]/70 transition-colors ${
                        !isActive || expired || exhausted ? 'opacity-70' : ''
                      }`}
                    >
                      {/* Code + Copy + Label */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs sm:text-sm text-on-surface tracking-wide bg-[#09090B] border border-[#27272A] px-2 py-0.5 rounded">
                            {item.code}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(item.code, `row-${item.id}`)}
                            title="Copier le code"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#09090B] border border-[#27272A] hover:border-[#F97316] text-[11px] font-medium text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
                          >
                            {isCopied ? (
                              <>
                                <Check className="w-3 h-3 text-[#10B981]" />
                                <span className="text-[#10B981]">Copié</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span className="hidden sm:inline">Copier</span>
                              </>
                            )}
                          </button>
                        </div>
                        <p className="text-[11px] text-on-surface-variant mt-1 truncate max-w-xs">
                          {item.label}
                        </p>
                      </td>

                      {/* Discount Badge */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border font-mono tabular-nums text-xs font-bold ${
                            isFree
                              ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                              : 'bg-[#F97316]/15 text-[#F97316] border-[#F97316]/40'
                          }`}
                        >
                          −{item.discount_pct} %
                        </span>
                      </td>

                      {/* Plan Scope Badge */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded border border-[#27272A] bg-[#09090B] text-[11px] font-medium text-on-surface">
                          {planScopeLabel(item.applies_to_plan)}
                        </span>
                      </td>

                      {/* Usage */}
                      <td className="py-3 px-3 whitespace-nowrap font-mono tabular-nums text-xs">
                        <span className={exhausted ? 'text-error font-semibold' : 'text-on-surface font-semibold'}>
                          {item.used_count}
                        </span>
                        <span className="text-on-surface-variant">
                          {' '}
                          / {item.max_uses === null ? '∞' : item.max_uses}
                        </span>
                        {exhausted && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-error-container text-on-error-container text-[10px] font-sans font-semibold">
                            Épuisé
                          </span>
                        )}
                      </td>

                      {/* Expiration */}
                      <td className="py-3 px-3 whitespace-nowrap text-xs">
                        <span
                          className={`inline-flex items-center gap-1 font-mono ${
                            expired ? 'text-error font-semibold' : 'text-on-surface-variant'
                          }`}
                        >
                          {item.expires_at && <Calendar className="w-3 h-3 shrink-0" />}
                          <span>{formatExpiryFr(item.expires_at)}</span>
                        </span>
                        {expired && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-error-container text-on-error-container text-[10px] font-semibold">
                            Expiré
                          </span>
                        )}
                      </td>

                      {/* Active Toggle Switch */}
                      <td className="py-3 px-3 whitespace-nowrap">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isActive}
                          disabled={togglingId === item.id}
                          onClick={() => void handleToggleActive(item)}
                          className={`relative inline-flex h-5 w-9 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
                            isActive
                              ? 'bg-[#10B981] border-[#10B981]'
                              : 'bg-[#09090B] border-[#27272A]'
                          }`}
                          title={isActive ? 'Désactiver le code' : 'Activer le code'}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                              isActive ? 'translate-x-4' : 'translate-x-0.5'
                            }`}
                          />
                        </button>
                      </td>

                      {/* Delete */}
                      <td className="py-3 px-4 whitespace-nowrap text-right">
                        {confirmDeleteId === item.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => void handleDeletePromo(item)}
                              className="px-2 py-1 rounded bg-error text-on-error text-[11px] font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50"
                            >
                              {deletingId === item.id ? '...' : 'Confirmer'}
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === item.id}
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 rounded bg-[#09090B] border border-[#27272A] text-[11px] text-on-surface-variant hover:text-on-surface cursor-pointer"
                            >
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            title={`Supprimer ${item.code}`}
                            className="p-1.5 rounded-lg bg-[#09090B] border border-[#27272A] text-on-surface-variant hover:text-error hover:border-error/50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Redemptions */}
      <div className="bg-[#141417] border border-[#27272A] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#27272A] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#10B981]" />
            <h2 className="font-headline text-sm font-semibold text-on-surface">
              Utilisations récentes
            </h2>
          </div>
          <span className="font-mono tabular-nums text-xs text-on-surface-variant">
            {recentRedemptions.length} entrée{recentRedemptions.length > 1 ? 's' : ''}
          </span>
        </div>

        {recentRedemptions.length === 0 ? (
          <div className="p-8 text-center text-xs sm:text-sm text-on-surface-variant">
            Aucune utilisation de code promo enregistrée pour le moment.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#09090B] border-b border-[#27272A] text-[11px] font-label uppercase tracking-wider text-on-surface-variant">
                  <th className="py-2.5 px-4 font-medium">Date</th>
                  <th className="py-2.5 px-4 font-medium">Utilisateur</th>
                  <th className="py-2.5 px-4 font-medium">Code utilisé</th>
                  <th className="py-2.5 px-4 font-medium">Plan activé</th>
                  <th className="py-2.5 px-4 font-medium text-right">Remise</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A] text-xs sm:text-sm">
                {recentRedemptions.map((r) => (
                  <tr key={r.id} className="hover:bg-[#1C1C21]/70 transition-colors">
                    <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-on-surface-variant whitespace-nowrap">
                      {formatDateFr(r.created_at)}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-on-surface">{r.username}</p>
                      <p className="text-[11px] text-on-surface-variant font-mono">{r.email}</p>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="font-mono font-semibold text-xs text-on-surface bg-[#09090B] border border-[#27272A] px-2 py-0.5 rounded">
                        {r.code}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded border border-[#27272A] bg-[#09090B] text-[11px] font-medium text-on-surface">
                        {planScopeLabel(r.plan)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap text-right">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded border font-mono tabular-nums text-xs font-bold ${
                          r.discount_pct === 100
                            ? 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/40'
                            : 'bg-[#F97316]/15 text-[#F97316] border-[#F97316]/40'
                        }`}
                      >
                        −{r.discount_pct} %
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
