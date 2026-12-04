import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Cpu,
  Crown,
  Database,
  Download,
  Dumbbell,
  Eye,
  Info,
  KeyRound,
  LayoutDashboard,
  Link2,
  Loader2,
  Megaphone,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Server,
  Shield,
  ShieldAlert,
  ShieldOff,
  Ticket,
  Trash2,
  Trophy,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { AdminPromosTab } from './AdminPromosTab';
import {
  equipmentLabel,
  formatDateFr,
  formatDuration,
  formatKg,
  formatNumberFr,
} from '../lib/format';
import type {
  AdminOverview,
  AdminUserDetail,
  AdminUserRow,
  AuditLogEntry,
  GlobalAnnouncement,
  UserPlan,
  UserProfile,
  UserRole,
} from '../types';

export interface AdminDashboardProps {
  currentUser: UserProfile;
  onSelfOrDataChanged?: () => Promise<void>;
}

type AdminTab = 'overview' | 'users' | 'promos' | 'broadcast' | 'system';
type UserFilter = 'all' | UserRole | 'suspended';

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: 'user', label: 'Athlète' },
  { value: 'coach', label: 'Coach' },
  { value: 'admin', label: 'Admin' },
];

const PLAN_OPTIONS: Array<{ value: UserPlan; label: string }> = [
  { value: 'free', label: 'Gratuit' },
  { value: 'pro', label: 'Pro' },
  { value: 'coach_pro', label: 'Coach Pro' },
  { value: 'vip', label: 'VIP' },
];

const ANNOUNCEMENT_LEVELS: Array<{
  value: GlobalAnnouncement['level'];
  label: string;
  description: string;
}> = [
  { value: 'info', label: 'Info', description: 'Information générale ou nouveauté' },
  { value: 'success', label: 'Succès', description: 'Mise à jour déployée ou bonne nouvelle' },
  { value: 'warning', label: 'Alerte', description: 'Maintenance ou avis important' },
];

function roleLabel(role: UserRole): string {
  switch (role) {
    case 'admin':
      return 'Admin';
    case 'coach':
      return 'Coach';
    default:
      return 'Athlète';
  }
}

function planLabel(plan: UserPlan | string | undefined): string {
  switch (plan) {
    case 'pro':
      return 'Pro';
    case 'coach_pro':
      return 'Coach Pro';
    case 'vip':
      return 'VIP';
    default:
      return 'Gratuit';
  }
}

function planPillClasses(plan: string): string {
  switch (plan) {
    case 'vip':
      return 'bg-primary-container text-on-primary-container border-primary/40';
    case 'coach_pro':
      return 'bg-secondary-container text-on-secondary-container border-secondary/40';
    case 'pro':
      return 'bg-surface-container-high text-warning border-warning/40';
    default:
      return 'bg-surface-container-high text-on-surface-variant border-outline';
  }
}

function auditActionStyle(action: string): string {
  const upper = action.toUpperCase();
  if (upper.includes('DELETE') || upper.includes('SUSPEND') || upper.includes('BAN')) {
    return 'bg-error-container text-on-error-container border-error/40';
  }
  if (upper.includes('PASSWORD') || upper.includes('ANNOUNCEMENT')) {
    return 'bg-primary-container text-on-primary-container border-primary/40';
  }
  if (upper.includes('PLAN') || upper.includes('ROLE') || upper.includes('REACTIVATE')) {
    return 'bg-secondary-container text-on-secondary-container border-secondary/40';
  }
  return 'bg-surface-container-high text-on-surface border-outline';
}

function getInitials(username: string): string {
  const parts = username.trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatCreatedDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function AdminDashboard({ currentUser, onSelfOrDataChanged }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Users tab state
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingRoleId, setUpdatingRoleId] = useState<number | null>(null);
  const [updatingPlanId, setUpdatingPlanId] = useState<number | null>(null);

  // User Detail Drawer state
  const [inspectedUserId, setInspectedUserId] = useState<number | null>(null);
  const [userDetail, setUserDetail] = useState<AdminUserDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailActionBusy, setDetailActionBusy] = useState<string | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [copiedTempPwd, setCopiedTempPwd] = useState(false);

  // Delete confirmation modal
  const [confirmDeleteUser, setConfirmDeleteUser] = useState<{
    id: number;
    username: string;
    email: string;
  } | null>(null);
  const [deletingUserId, setDeletingUserId] = useState<number | null>(null);

  // Broadcast tab state
  const [announceEnabled, setAnnounceEnabled] = useState(false);
  const [announceLevel, setAnnounceLevel] = useState<GlobalAnnouncement['level']>('info');
  const [announceMessage, setAnnounceMessage] = useState('');
  const [announceDurationHours, setAnnounceDurationHours] = useState<number | null>(null);
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);
  const [announcementInitialized, setAnnouncementInitialized] = useState(false);

  // Toast
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const fetchAll = useCallback(
    async (isManualRefresh = false, syncAnnouncement = false) => {
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const [ov, logs] = await Promise.all([api.getAdminOverview(), api.getAuditLogs()]);
        setOverview(ov);
        setAuditLogs(logs);
        if (syncAnnouncement || !announcementInitialized) {
          setAnnounceEnabled(Boolean(ov.announcement.enabled));
          setAnnounceLevel(ov.announcement.level || 'info');
          setAnnounceMessage(ov.announcement.message || '');
          setAnnouncementInitialized(true);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Impossible de charger les données administrateur.';
        setError(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [announcementInitialized]
  );

  useEffect(() => {
    void fetchAll(false, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openUserDetail = useCallback(
    async (userId: number) => {
      setInspectedUserId(userId);
      setLoadingDetail(true);
      setTempPassword(null);
      setCopiedTempPwd(false);
      try {
        const detail = await api.getAdminUserDetail(userId);
        setUserDetail(detail);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Impossible de charger la fiche utilisateur.';
        showToast('error', msg);
        setInspectedUserId(null);
      } finally {
        setLoadingDetail(false);
      }
    },
    [showToast]
  );

  const closeUserDetail = () => {
    setInspectedUserId(null);
    setUserDetail(null);
    setTempPassword(null);
    setCopiedTempPwd(false);
  };

  const handleRoleChange = async (user: AdminUserRow, nextRole: UserRole) => {
    if (user.id === currentUser.id || user.role === nextRole) return;
    setUpdatingRoleId(user.id);
    try {
      await api.updateUserRole(user.id, nextRole);
      showToast('success', `Rôle de ${user.username} mis à jour : ${roleLabel(nextRole)}.`);
      await fetchAll(true);
      if (inspectedUserId === user.id) {
        const detail = await api.getAdminUserDetail(user.id);
        setUserDetail(detail);
      }
      await onSelfOrDataChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la mise à jour du rôle.';
      showToast('error', msg);
    } finally {
      setUpdatingRoleId(null);
    }
  };

  const handlePlanChange = async (user: AdminUserRow, nextPlan: UserPlan) => {
    if (user.plan === nextPlan) return;
    setUpdatingPlanId(user.id);
    try {
      await api.updateUserPlan(user.id, nextPlan);
      showToast('success', `Plan de ${user.username} mis à jour : ${planLabel(nextPlan)}.`);
      await fetchAll(true);
      if (inspectedUserId === user.id) {
        const detail = await api.getAdminUserDetail(user.id);
        setUserDetail(detail);
      }
      await onSelfOrDataChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la mise à jour du plan.';
      showToast('error', msg);
    } finally {
      setUpdatingPlanId(null);
    }
  };

  const handleToggleSuspend = async (target: UserProfile) => {
    if (target.id === currentUser.id) return;
    const nextSuspended = !Boolean(target.is_suspended);
    setDetailActionBusy('suspend');
    try {
      await api.updateUserStatus(target.id, { is_suspended: nextSuspended });
      showToast(
        'success',
        nextSuspended
          ? `Compte de ${target.username} suspendu.`
          : `Compte de ${target.username} réactivé.`
      );
      await fetchAll(true);
      const detail = await api.getAdminUserDetail(target.id);
      setUserDetail(detail);
      await onSelfOrDataChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la modification du statut.';
      showToast('error', msg);
    } finally {
      setDetailActionBusy(null);
    }
  };

  const handleToggleLeaderboardBan = async (target: UserProfile) => {
    const nextBanned = !Boolean(target.leaderboard_banned);
    setDetailActionBusy('leaderboard');
    try {
      await api.updateUserStatus(target.id, { leaderboard_banned: nextBanned });
      showToast(
        'success',
        nextBanned
          ? `${target.username} exclu du classement global.`
          : `${target.username} réintégré au classement global.`
      );
      await fetchAll(true);
      const detail = await api.getAdminUserDetail(target.id);
      setUserDetail(detail);
      await onSelfOrDataChanged?.();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erreur lors de la modification du classement.';
      showToast('error', msg);
    } finally {
      setDetailActionBusy(null);
    }
  };

  const handleResetPassword = async (target: UserProfile) => {
    setDetailActionBusy('reset-password');
    setTempPassword(null);
    setCopiedTempPwd(false);
    try {
      const res = await api.resetUserPassword(target.id);
      setTempPassword(res.temp_password);
      showToast('success', `Mot de passe temporaire généré pour ${target.username}.`);
      await fetchAll(true);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Erreur lors de la réinitialisation du mot de passe.';
      showToast('error', msg);
    } finally {
      setDetailActionBusy(null);
    }
  };

  const handleCopyTempPassword = async () => {
    if (!tempPassword) return;
    try {
      await navigator.clipboard.writeText(tempPassword);
      setCopiedTempPwd(true);
      window.setTimeout(() => setCopiedTempPwd(false), 2000);
    } catch {
      showToast('error', 'Copie impossible dans le presse-papiers.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteUser || confirmDeleteUser.id === currentUser.id) return;
    const target = confirmDeleteUser;
    setDeletingUserId(target.id);
    try {
      await api.adminDeleteUser(target.id);
      setConfirmDeleteUser(null);
      if (inspectedUserId === target.id) {
        closeUserDetail();
      }
      showToast('success', `Compte « ${target.username} » supprimé définitivement.`);
      await fetchAll(true);
      await onSelfOrDataChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la suppression du compte.';
      showToast('error', msg);
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleSaveAnnouncement = async () => {
    setSavingAnnouncement(true);
    try {
      const updated = await api.updateAnnouncement({
        enabled: announceEnabled,
        message: announceMessage.trim(),
        level: announceLevel,
        duration_hours: announceDurationHours,
      });
      setAnnounceEnabled(updated.enabled);
      setAnnounceLevel(updated.level);
      setAnnounceMessage(updated.message);
      showToast(
        'success',
        updated.enabled
          ? 'Annonce globale publiée et visible par tous les utilisateurs.'
          : 'Annonce globale désactivée et enregistrée.'
      );
      await fetchAll(true, true);
      await onSelfOrDataChanged?.();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Erreur lors de l'enregistrement de l'annonce.";
      showToast('error', msg);
    } finally {
      setSavingAnnouncement(false);
    }
  };

  const filteredUsers = useMemo(() => {
    if (!overview) return [];
    const q = searchQuery.trim().toLowerCase();
    return overview.users.filter((u) => {
      if (userFilter === 'suspended') {
        if (!u.is_suspended) return false;
      } else if (userFilter !== 'all') {
        if (u.role !== userFilter) return false;
      }
      if (!q) return true;
      return (
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.coach_code ? u.coach_code.toLowerCase().includes(q) : false)
      );
    });
  }, [overview, userFilter, searchQuery]);

  const summary = overview?.summary;
  const system = overview?.system;
  const totalTonnes = summary ? summary.total_tonnage / 1000 : 0;

  const planSummaryText = useMemo(() => {
    if (!overview) return '';
    return overview.charts.plan_distribution
      .map((p) => `${p.count} ${p.label}`)
      .join(' · ');
  }, [overview]);

  const filterPills: Array<{ id: UserFilter; label: string; count: number }> = [
    { id: 'all', label: 'Tous', count: summary?.total_users ?? 0 },
    { id: 'admin', label: 'Admins', count: summary?.admins_count ?? 0 },
    { id: 'coach', label: 'Coachs', count: summary?.coaches_count ?? 0 },
    { id: 'user', label: 'Athlètes', count: summary?.athletes_count ?? 0 },
    { id: 'suspended', label: 'Suspendus', count: summary?.suspended_users ?? 0 },
  ];

  const tabs: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard; badge?: string }> = [
    { id: 'overview', label: "Vue d'ensemble", icon: LayoutDashboard },
    {
      id: 'users',
      label: 'Utilisateurs & Modération',
      icon: Users,
      badge: summary ? String(summary.total_users) : undefined,
    },
    { id: 'promos', label: 'Codes Promo', icon: Ticket },
    {
      id: 'broadcast',
      label: 'Annonce globale',
      icon: Megaphone,
      badge: overview?.announcement.enabled ? 'ON' : undefined,
    },
    { id: 'system', label: 'Système & Audit', icon: Server },
  ];

  const previewBannerStyle = (level: GlobalAnnouncement['level']) => {
    switch (level) {
      case 'success':
        return {
          wrap: 'bg-secondary-container border-secondary/40 text-on-secondary-container',
          icon: CheckCircle2,
          iconColor: 'text-secondary',
          tag: 'Succès',
        };
      case 'warning':
        return {
          wrap: 'bg-primary-container border-warning/50 text-on-primary-container',
          icon: AlertTriangle,
          iconColor: 'text-warning',
          tag: 'Alerte',
        };
      default:
        return {
          wrap: 'bg-surface-container-high border-primary/40 text-on-surface',
          icon: Info,
          iconColor: 'text-primary',
          tag: 'Info',
        };
    }
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Top Header */}
      <div className="bg-surface-container border border-outline rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-11 h-11 rounded-lg bg-primary-container border border-primary/40 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-primary" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-headline text-lg sm:text-xl font-bold text-on-surface tracking-tight">
                  Cockpit Administrateur
                </h1>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-label font-semibold uppercase tracking-wider bg-primary-container text-on-primary-container border border-primary/40">
                  <Shield className="w-3 h-3" />
                  SaaS Admin
                </span>
              </div>
              <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5">
                Pilotage analytique, modération des comptes, diffusion globale et audit système.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void fetchAll(true, false)}
            disabled={loading || refreshing}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-surface-container-high border border-outline hover:border-outline-variant text-xs sm:text-sm font-medium text-on-surface transition-colors disabled:opacity-50 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-4 h-4 text-primary ${refreshing ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>

        {/* 4 Crisp Sub-Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-3 border-t border-outline">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-on-primary border-primary font-semibold'
                    : 'bg-surface-container-high text-on-surface-variant border-outline hover:border-outline-variant hover:text-on-surface'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                      active
                        ? 'bg-on-primary/15 text-on-primary'
                        : tab.badge === 'ON'
                        ? 'bg-secondary-container text-on-secondary-container border border-secondary/40'
                        : 'bg-surface-container text-on-surface-variant'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="bg-error-container border border-error/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-error shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-on-error-container">
                Échec du chargement administrateur
              </p>
              <p className="text-xs text-on-error-container/80 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void fetchAll(false, true)}
            className="px-3 py-1.5 rounded-lg bg-surface-container border border-outline text-xs font-semibold text-on-surface hover:border-outline-variant transition-colors cursor-pointer shrink-0"
          >
            Réessayer
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {loading && !overview ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-surface-container border border-outline rounded-xl p-4 animate-pulse space-y-3"
              >
                <div className="h-3 w-24 bg-surface-container-high rounded" />
                <div className="h-7 w-16 bg-surface-container-high rounded" />
                <div className="h-3 w-32 bg-surface-container-high rounded" />
              </div>
            ))}
          </div>
          <div className="bg-surface-container border border-outline rounded-xl p-8 flex items-center justify-center gap-2.5 text-on-surface-variant text-sm">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span>Chargement du cockpit administrateur...</span>
          </div>
        </div>
      ) : null}

      {/* =================================================================== */}
      {/* TAB 1 — VUE D'ENSEMBLE                                              */}
      {/* =================================================================== */}
      {overview && summary && activeTab === 'overview' && (
        <div className="space-y-5">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* KPI 1: Utilisateurs */}
            <div className="bg-surface-container border border-outline rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                  Utilisateurs
                </span>
                <Users className="w-4 h-4 text-primary shrink-0" />
              </div>
              <div className="mt-2.5">
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-on-surface leading-none">
                  {summary.total_users}
                </p>
                <p className="text-[11px] text-on-surface-variant mt-2 font-mono tabular-nums">
                  <span className="text-secondary font-semibold">{summary.active_7d}</span> actifs 7j ·{' '}
                  <span className="text-on-surface">{summary.active_30d}</span> 30j
                </p>
              </div>
            </div>

            {/* KPI 2: Licences Pro / VIP */}
            <div className="bg-surface-container border border-outline rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                  Licences Pro / VIP
                </span>
                <Crown className="w-4 h-4 text-warning shrink-0" />
              </div>
              <div className="mt-2.5">
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-on-surface leading-none">
                  {summary.pro_users}
                </p>
                <p
                  className="text-[11px] text-on-surface-variant mt-2 font-mono tabular-nums truncate"
                  title={planSummaryText}
                >
                  {planSummaryText || 'Répartition des plans'}
                </p>
              </div>
            </div>

            {/* KPI 3: Activité globale */}
            <div className="bg-surface-container border border-outline rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                  Activité globale
                </span>
                <Activity className="w-4 h-4 text-secondary shrink-0" />
              </div>
              <div className="mt-2.5">
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-on-surface leading-none">
                  {summary.total_sessions}{' '}
                  <span className="text-xs sm:text-sm font-normal text-on-surface-variant">
                    séances
                  </span>
                </p>
                <p className="text-[11px] text-on-surface-variant mt-2 font-mono tabular-nums">
                  {formatNumberFr(totalTonnes, 1)} t soulevées ({formatNumberFr(Math.round(summary.total_tonnage), 0)} kg)
                </p>
              </div>
            </div>

            {/* KPI 4: Suivis Coach <-> Élèves */}
            <div className="bg-surface-container border border-outline rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                  Suivis Coach ↔ Élèves
                </span>
                <Link2 className="w-4 h-4 text-primary shrink-0" />
              </div>
              <div className="mt-2.5">
                <p className="font-mono tabular-nums text-2xl sm:text-3xl font-bold text-on-surface leading-none">
                  {summary.coach_links}
                </p>
                <p className="text-[11px] text-on-surface-variant mt-2 font-mono tabular-nums">
                  {summary.coaches_count} {summary.coaches_count > 1 ? 'coachs' : 'coach'} ·{' '}
                  {summary.athletes_count} {summary.athletes_count > 1 ? 'athlètes' : 'athlète'}
                </p>
              </div>
            </div>
          </div>

          {/* 2-Column Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left (7 cols): Activity 30d AreaChart */}
            <div className="lg:col-span-7 bg-surface-container border border-outline rounded-xl p-4 sm:p-5 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="font-headline text-sm sm:text-base font-bold text-on-surface">
                    Activité des 30 derniers jours
                  </h2>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    Évolution quotidienne des séances terminées et nouvelles inscriptions.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-label">
                  <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#F97316]" />
                    Séances
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-on-surface-variant">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#10B981]" />
                    Inscriptions
                  </span>
                </div>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={overview.charts.activity_30d}
                    margin={{ top: 6, right: 8, left: -18, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="adminSessionsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#F97316" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#F97316" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="adminSignupsGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10B981" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="#27272A" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke="#71717A"
                      tick={{ fill: '#A1A1AA', fontSize: 11 }}
                      tickLine={false}
                      axisLine={{ stroke: '#27272A' }}
                      minTickGap={20}
                    />
                    <YAxis
                      allowDecimals={false}
                      stroke="#71717A"
                      tick={{ fill: '#A1A1AA', fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#141417',
                        borderColor: '#3F3F46',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                        color: '#F4F4F5',
                      }}
                      labelStyle={{ color: '#A1A1AA', marginBottom: '4px', fontWeight: 600 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="sessions"
                      name="Séances"
                      stroke="#F97316"
                      strokeWidth={2}
                      fill="url(#adminSessionsGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="signups"
                      name="Inscriptions"
                      stroke="#10B981"
                      strokeWidth={2}
                      fill="url(#adminSignupsGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Right (5 cols): Rank Distribution BarChart + Plan Pills */}
            <div className="lg:col-span-5 bg-surface-container border border-outline rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div>
                <h2 className="font-headline text-sm sm:text-base font-bold text-on-surface">
                  Répartition des rangs
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Distribution des athlètes de Bronze à Maître.
                </p>
              </div>

              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={overview.charts.rank_distribution}
                    margin={{ top: 6, right: 8, left: -22, bottom: 0 }}
                  >
                    <CartesianGrid stroke="#27272A" strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke="#71717A"
                      tick={{ fill: '#A1A1AA', fontSize: 11 }}
                      tickLine={false}
                      axisLine={{ stroke: '#27272A' }}
                    />
                    <YAxis
                      allowDecimals={false}
                      stroke="#71717A"
                      tick={{ fill: '#A1A1AA', fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: '#1C1C21' }}
                      contentStyle={{
                        backgroundColor: '#141417',
                        borderColor: '#3F3F46',
                        borderRadius: '0.5rem',
                        fontSize: '12px',
                        color: '#F4F4F5',
                      }}
                    />
                    <Bar dataKey="count" name="Utilisateurs" radius={[4, 4, 0, 0]}>
                      {overview.charts.rank_distribution.map((entry) => (
                        <Cell key={entry.tier_id} fill={entry.color || '#F97316'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Plan Distribution Pills */}
              <div className="pt-3 border-t border-outline">
                <p className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium mb-2">
                  Répartition par licence
                </p>
                <div className="flex flex-wrap gap-2">
                  {overview.charts.plan_distribution.map((p) => (
                    <span
                      key={p.plan}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium ${planPillClasses(
                        p.plan
                      )}`}
                    >
                      <span>{p.label}</span>
                      <span className="font-mono tabular-nums font-bold">{p.count}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2 — UTILISATEURS & MODÉRATION                                   */}
      {/* =================================================================== */}
      {overview && summary && activeTab === 'users' && (
        <div className="space-y-4">
          {/* Filter Bar & Search */}
          <div className="bg-surface-container border border-outline rounded-xl p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {filterPills.map((pill) => {
                const active = userFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setUserFilter(pill.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-primary text-on-primary border-primary font-semibold'
                        : 'bg-surface-container-high text-on-surface-variant border-outline hover:border-outline-variant hover:text-on-surface'
                    }`}
                  >
                    <span>{pill.label}</span>
                    <span
                      className={`font-mono tabular-nums text-[11px] px-1.5 py-0.2 rounded ${
                        active
                          ? 'bg-on-primary/15 text-on-primary'
                          : pill.id === 'suspended' && pill.count > 0
                          ? 'bg-error-container text-on-error-container'
                          : 'bg-surface-container text-on-surface-variant'
                      }`}
                    >
                      {pill.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Pseudo, email ou code coach..."
                className="w-full bg-surface-container-high border border-outline rounded-lg pl-9 pr-8 py-1.5 text-xs sm:text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Effacer la recherche"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Users Table */}
          <div className="bg-surface-container border border-outline rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-outline flex items-center justify-between gap-2">
              <h2 className="font-headline text-sm font-semibold text-on-surface">
                Annuaire & Modération des comptes
              </h2>
              <span className="font-mono tabular-nums text-xs text-on-surface-variant">
                {filteredUsers.length} / {overview.users.length} affiché
                {filteredUsers.length > 1 ? 's' : ''}
              </span>
            </div>

            {filteredUsers.length === 0 ? (
              <div className="p-10 text-center">
                <Users className="w-8 h-8 text-on-surface-variant/50 mx-auto mb-2.5" />
                <p className="text-sm font-medium text-on-surface">Aucun utilisateur trouvé</p>
                <p className="text-xs text-on-surface-variant mt-1">
                  Ajustez le filtre ou la recherche pour afficher d&apos;autres comptes.
                </p>
              </div>
            ) : (
              <>
                <div className="hidden lg:grid lg:grid-cols-12 gap-3 px-4 py-2.5 bg-surface-container-low border-b border-outline text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                  <div className="col-span-4">Utilisateur & Statut</div>
                  <div className="col-span-2">Rang & Séances</div>
                  <div className="col-span-2">Rôle</div>
                  <div className="col-span-2">Licence</div>
                  <div className="col-span-2 text-right">Actions</div>
                </div>

                <div className="divide-y divide-outline">
                  {filteredUsers.map((u) => {
                    const isSelf = u.id === currentUser.id;
                    const isUpdatingRole = updatingRoleId === u.id;
                    const isUpdatingPlan = updatingPlanId === u.id;
                    const isSuspended = Boolean(u.is_suspended);
                    const isBanned = Boolean(u.leaderboard_banned);

                    return (
                      <div
                        key={u.id}
                        className="p-4 lg:grid lg:grid-cols-12 lg:items-center gap-3 hover:bg-surface-container-high/40 transition-colors"
                      >
                        {/* Identity & Status Pills */}
                        <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
                          <div
                            className="w-10 h-10 rounded-lg border border-outline-variant flex items-center justify-center font-headline text-xs font-bold text-on-primary shrink-0"
                            style={{ backgroundColor: u.avatar_color || '#F97316' }}
                          >
                            {getInitials(u.username)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => void openUserDetail(u.id)}
                                className="font-title text-sm font-semibold text-on-surface hover:text-primary transition-colors truncate cursor-pointer text-left"
                              >
                                {u.username}
                              </button>
                              {isSelf && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-label font-semibold uppercase tracking-wider bg-secondary-container text-on-secondary-container border border-secondary/40">
                                  Vous
                                </span>
                              )}
                              {isSuspended && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-label font-semibold uppercase tracking-wider bg-error-container text-on-error-container border border-error/40">
                                  Suspendu
                                </span>
                              )}
                              {isBanned && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-label font-semibold uppercase tracking-wider bg-primary-container text-warning border border-warning/40">
                                  Hors classement
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 text-xs text-on-surface-variant truncate">
                              <span className="truncate">{u.email}</span>
                              {u.coach_code && (
                                <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-surface-container-high border border-outline text-on-primary-container shrink-0">
                                  {u.coach_code}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Rank & Sessions */}
                        <div className="lg:col-span-2 mt-3 lg:mt-0 flex items-center justify-between lg:block">
                          <span className="lg:hidden text-[11px] text-on-surface-variant uppercase tracking-wider">
                            Rang & Séances
                          </span>
                          <div className="flex items-center gap-2 lg:flex-col lg:items-start lg:gap-1">
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold border bg-surface-container-high"
                              style={{
                                borderColor: `${u.tier_color || '#F97316'}66`,
                                color: u.tier_color || '#F4F4F5',
                              }}
                            >
                              <Trophy className="w-3 h-3" />
                              {u.tier_label}
                            </span>
                            <span className="font-mono tabular-nums text-[11px] text-on-surface-variant">
                              {u.sessions_count} {u.sessions_count > 1 ? 'séances' : 'séance'} ·{' '}
                              {formatNumberFr(u.total_score, 0)} pts
                            </span>
                          </div>
                        </div>

                        {/* Role Select */}
                        <div className="lg:col-span-2 mt-2.5 lg:mt-0 flex items-center justify-between lg:justify-start gap-2">
                          <span className="lg:hidden text-[11px] text-on-surface-variant uppercase tracking-wider">
                            Rôle
                          </span>
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label={`Rôle de ${u.username}`}
                              value={u.role}
                              disabled={isSelf || isUpdatingRole}
                              onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                              title={
                                isSelf
                                  ? 'Impossible de modifier votre propre rôle'
                                  : 'Changer le rôle'
                              }
                              className="bg-surface-container-high border border-outline hover:border-outline-variant rounded-lg px-2.5 py-1.5 text-xs font-medium text-on-surface focus:outline-none focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                            >
                              {ROLE_OPTIONS.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  className="bg-surface-container text-on-surface"
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            {isUpdatingRole && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                            )}
                          </div>
                        </div>

                        {/* Plan Select */}
                        <div className="lg:col-span-2 mt-2 lg:mt-0 flex items-center justify-between lg:justify-start gap-2">
                          <span className="lg:hidden text-[11px] text-on-surface-variant uppercase tracking-wider">
                            Licence
                          </span>
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label={`Plan de ${u.username}`}
                              value={u.plan || 'free'}
                              disabled={isUpdatingPlan}
                              onChange={(e) => void handlePlanChange(u, e.target.value as UserPlan)}
                              className="bg-surface-container-high border border-outline hover:border-outline-variant rounded-lg px-2.5 py-1.5 text-xs font-medium text-on-surface focus:outline-none focus:border-primary disabled:opacity-50 cursor-pointer transition-colors"
                            >
                              {PLAN_OPTIONS.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  className="bg-surface-container text-on-surface"
                                >
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            {isUpdatingPlan && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                            )}
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="lg:col-span-2 mt-3 lg:mt-0 pt-3 lg:pt-0 border-t border-outline lg:border-t-0 flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => void openUserDetail(u.id)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-surface-container-high border border-outline hover:border-primary/60 hover:text-primary text-xs font-medium text-on-surface transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Inspecter</span>
                          </button>
                          <button
                            type="button"
                            disabled={isSelf}
                            onClick={() =>
                              setConfirmDeleteUser({
                                id: u.id,
                                username: u.username,
                                email: u.email,
                              })
                            }
                            title={
                              isSelf
                                ? 'Impossible de supprimer votre propre compte ici'
                                : `Supprimer ${u.username}`
                            }
                            aria-label={`Supprimer ${u.username}`}
                            className="p-1.5 rounded-lg bg-surface-container-high border border-outline text-on-surface-variant hover:text-error hover:border-error/50 hover:bg-error-container/50 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3 — ANNONCE GLOBALE                                             */}
      {/* =================================================================== */}
      {overview && activeTab === 'broadcast' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Form Column */}
          <div className="lg:col-span-7 bg-surface-container border border-outline rounded-xl p-4 sm:p-5 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-headline text-base font-bold text-on-surface">
                  Bannière d&apos;annonce globale
                </h2>
                <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5">
                  Diffusez un message instantané en haut de l&apos;application pour tous les athlètes
                  et coachs connectés.
                </p>
              </div>

              {/* Toggle Switch */}
              <button
                type="button"
                role="switch"
                aria-checked={announceEnabled}
                onClick={() => setAnnounceEnabled((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                  announceEnabled
                    ? 'bg-primary border-primary'
                    : 'bg-surface-container-high border-outline-variant'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                    announceEnabled ? 'translate-x-5.5' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-surface-container-high border border-outline text-xs">
              <span className="text-on-surface-variant">Statut de diffusion</span>
              <span
                className={`inline-flex items-center gap-1.5 font-semibold ${
                  announceEnabled ? 'text-secondary' : 'text-on-surface-variant'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                {announceEnabled ? 'Activée (visible en direct)' : 'Désactivée (brouillon)'}
              </span>
            </div>

            {/* Level Selector */}
            <div className="space-y-2">
              <label className="block text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                Niveau de priorité
              </label>
              <div className="grid grid-cols-3 gap-2">
                {ANNOUNCEMENT_LEVELS.map((lvl) => {
                  const active = announceLevel === lvl.value;
                  return (
                    <button
                      key={lvl.value}
                      type="button"
                      onClick={() => setAnnounceLevel(lvl.value)}
                      className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-primary-container border-primary text-on-primary-container'
                          : 'bg-surface-container-high border-outline text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
                      }`}
                    >
                      <p className="text-xs sm:text-sm font-semibold">{lvl.label}</p>
                      <p className="text-[11px] opacity-80 mt-0.5 line-clamp-2">
                        {lvl.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Expiration Duration Selector */}
            <div className="space-y-2">
              <label className="block text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                Durée d&apos;affichage automatique
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: 'Permanente', hours: null },
                  { label: '24 heures', hours: 24 },
                  { label: '3 jours', hours: 72 },
                  { label: '7 jours', hours: 168 },
                ].map((opt) => {
                  const active = announceDurationHours === opt.hours;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setAnnounceDurationHours(opt.hours)}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-primary-container border-primary text-on-primary-container'
                          : 'bg-surface-container-high border-outline text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {overview.announcement.expires_at && (
                <p className="text-[11px] font-mono text-primary">
                  Expire automatiquement le {formatDateFr(overview.announcement.expires_at)}
                </p>
              )}
            </div>

            {/* Message Textarea */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="admin-announcement-msg"
                  className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium"
                >
                  Message de l&apos;annonce
                </label>
                <span className="font-mono tabular-nums text-[11px] text-on-surface-variant">
                  {announceMessage.length} caractères
                </span>
              </div>
              <textarea
                id="admin-announcement-msg"
                rows={4}
                value={announceMessage}
                onChange={(e) => setAnnounceMessage(e.target.value)}
                placeholder="Ex. Maintenance planifiée dimanche à 23h00, ou nouvelle mise à jour du Coach IA disponible..."
                className="w-full bg-surface-container-high border border-outline rounded-lg px-3.5 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary transition-colors resize-none"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline">
              <span className="text-xs text-on-surface-variant font-mono tabular-nums">
                {overview.announcement.updated_at
                  ? `Dernière mise à jour : ${formatDateFr(overview.announcement.updated_at)}`
                  : 'Aucune publication enregistrée'}
              </span>

              <button
                type="button"
                disabled={savingAnnouncement}
                onClick={() => void handleSaveAnnouncement()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-on-primary border border-primary text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
              >
                {savingAnnouncement ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Enregistrer et appliquer</span>
              </button>
            </div>
          </div>

          {/* Live Preview Column */}
          <div className="lg:col-span-5 bg-surface-container border border-outline rounded-xl p-4 sm:p-5 space-y-4">
            <div>
              <h3 className="font-headline text-sm font-bold text-on-surface">
                Aperçu en direct
              </h3>
              <p className="text-xs text-on-surface-variant mt-0.5">
                Rendu exact de la bannière affichée en haut de l&apos;interface utilisateur.
              </p>
            </div>

            {(() => {
              const style = previewBannerStyle(announceLevel);
              const Icon = style.icon;
              return (
                <div className="space-y-3">
                  <div
                    className={`rounded-xl border px-4 py-3 flex items-start gap-3 transition-opacity ${
                      style.wrap
                    } ${announceEnabled ? 'opacity-100' : 'opacity-45'}`}
                  >
                    <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${style.iconColor}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[10px] font-label uppercase tracking-wider font-bold">
                          Annonce · {style.tag}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm leading-relaxed break-words">
                        {announceMessage.trim() ||
                          'Saisissez un message pour prévisualiser la bannière globale...'}
                      </p>
                    </div>
                  </div>

                  {!announceEnabled && (
                    <p className="text-[11px] text-on-surface-variant">
                      L&apos;annonce est actuellement désactivée. Activez l&apos;interrupteur ci-contre
                      puis enregistrez pour la rendre visible.
                    </p>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 4 — SYSTÈME & AUDIT                                             */}
      {/* =================================================================== */}
      {overview && system && activeTab === 'system' && (
        <div className="space-y-5">
          {/* 4 System Health Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Taille BDD */}
            <div className="bg-surface-container border border-outline rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                  Taille BDD SQLite
                </span>
                <Database className="w-4 h-4 text-primary shrink-0" />
              </div>
              <div className="mt-2.5">
                <p className="font-mono tabular-nums text-2xl font-bold text-on-surface leading-none">
                  {formatNumberFr(system.db_size_bytes / 1024, 1)}{' '}
                  <span className="text-sm font-normal text-on-surface-variant">Ko</span>
                </p>
                <p className="text-[11px] text-on-surface-variant mt-2 font-mono tabular-nums">
                  Stockage persistant WAL
                </p>
              </div>
            </div>

            {/* Sessions connectées */}
            <div className="bg-surface-container border border-outline rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                  Sessions connectées
                </span>
                <UserCheck className="w-4 h-4 text-secondary shrink-0" />
              </div>
              <div className="mt-2.5">
                <p className="font-mono tabular-nums text-2xl font-bold text-on-surface leading-none">
                  {system.active_auth_sessions}
                </p>
                <p className="text-[11px] text-on-surface-variant mt-2">
                  Jetons d&apos;authentification actifs
                </p>
              </div>
            </div>

            {/* Mode Coach IA */}
            <div className="bg-surface-container border border-outline rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                  Mode Coach IA
                </span>
                <Cpu className="w-4 h-4 text-warning shrink-0" />
              </div>
              <div className="mt-2.5">
                <p className="font-headline text-lg sm:text-xl font-bold text-on-surface leading-tight">
                  {system.coach_ai_mode === 'gemini' ? 'Gemini 2.0' : 'Moteur local'}
                </p>
                <p className="text-[11px] text-on-surface-variant mt-2">
                  {system.coach_ai_mode === 'gemini'
                    ? 'API distante connectée'
                    : 'Inférence heuristique locale'}
                </p>
              </div>
            </div>

            {/* Uptime serveur */}
            <div className="bg-surface-container border border-outline rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-label uppercase tracking-wider text-on-surface-variant font-medium">
                  Uptime serveur
                </span>
                <Server className="w-4 h-4 text-primary shrink-0" />
              </div>
              <div className="mt-2.5">
                <p className="font-mono tabular-nums text-2xl font-bold text-on-surface leading-none">
                  {formatDuration(system.uptime_seconds)}
                </p>
                <p className="text-[11px] text-on-surface-variant mt-2 font-mono tabular-nums">
                  Node {system.node_version}
                </p>
              </div>
            </div>
          </div>

          {/* 1-Click SQLite Backup */}
          <div className="bg-surface-container border border-outline rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-secondary-container border border-secondary/40 flex items-center justify-center shrink-0">
                <Database className="w-5 h-5 text-secondary" />
              </div>
              <div>
                <h2 className="font-headline text-sm sm:text-base font-bold text-on-surface">
                  Sauvegarde complète de la base de données
                </h2>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Téléchargez une copie binaire SQLite (.db) cohérente de l&apos;ensemble des
                  utilisateurs, séances et logs.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <a
                href="/api/billing/admin-export-csv"
                download
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-surface-container-high text-on-surface border border-outline text-xs sm:text-sm font-semibold hover:border-primary transition-colors shrink-0"
              >
                <Download className="w-4 h-4 text-primary" />
                <span>Exporter CSV utilisateurs</span>
              </a>

              <a
                href="/api/admin/db-backup"
                download
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary border border-primary text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Backup SQLite (.db)</span>
              </a>
            </div>
          </div>

          {/* Journal d'Audit Table */}
          <div className="bg-surface-container border border-outline rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-outline flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-primary" />
                <h2 className="font-headline text-sm font-semibold text-on-surface">
                  Journal d&apos;Audit
                </h2>
              </div>
              <span className="font-mono tabular-nums text-xs text-on-surface-variant">
                {auditLogs.length} entrée{auditLogs.length > 1 ? 's' : ''}
              </span>
            </div>

            {auditLogs.length === 0 ? (
              <div className="p-8 text-center text-xs sm:text-sm text-on-surface-variant">
                Aucune action administrateur enregistrée pour le moment.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-surface-container-low border-b border-outline text-[11px] font-label uppercase tracking-wider text-on-surface-variant">
                      <th className="py-2.5 px-4 font-medium">Date</th>
                      <th className="py-2.5 px-4 font-medium">Administrateur</th>
                      <th className="py-2.5 px-4 font-medium">Action</th>
                      <th className="py-2.5 px-4 font-medium">Cible / Détails</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-outline text-xs sm:text-sm">
                    {auditLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="hover:bg-surface-container-high/40 transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono tabular-nums text-xs text-on-surface-variant whitespace-nowrap">
                          {formatDateFr(log.created_at)}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-on-surface whitespace-nowrap">
                          {log.admin_name}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded border font-mono text-[11px] font-semibold ${auditActionStyle(
                              log.action
                            )}`}
                          >
                            {log.action}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-xs text-on-surface-variant">
                          {log.target_info}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 5 — CODES PROMO                                                 */}
      {/* =================================================================== */}
      {activeTab === 'promos' && <AdminPromosTab onNotify={showToast} />}

      {/* =================================================================== */}
      {/* FICHE UTILISATEUR DRAWER / MODAL                                    */}
      {/* =================================================================== */}
      {inspectedUserId !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Fiche Utilisateur"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeUserDetail();
          }}
        >
          <div className="bg-surface-container border-l border-outline w-full max-w-xl h-full overflow-y-auto flex flex-col">
            {/* Drawer Header */}
            <div className="sticky top-0 z-10 bg-surface-container border-b border-outline px-5 py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Shield className="w-4 h-4 text-primary shrink-0" />
                <h3 className="font-headline text-base font-bold text-on-surface truncate">
                  Fiche Utilisateur
                </h3>
              </div>
              <button
                type="button"
                onClick={closeUserDetail}
                aria-label="Fermer la fiche"
                className="p-1.5 rounded-lg bg-surface-container-high border border-outline text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingDetail || !userDetail ? (
              <div className="flex-1 flex items-center justify-center p-10 gap-2.5 text-sm text-on-surface-variant">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span>Chargement du profil complet...</span>
              </div>
            ) : (
              <div className="p-5 space-y-5 flex-1">
                {/* Identity Card */}
                <div className="bg-surface-container-high border border-outline rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-3.5">
                    <div
                      className="w-12 h-12 rounded-lg border border-outline-variant flex items-center justify-center font-headline text-sm font-bold text-on-primary shrink-0"
                      style={{ backgroundColor: userDetail.user.avatar_color || '#F97316' }}
                    >
                      {getInitials(userDetail.user.username)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-headline text-base font-bold text-on-surface truncate">
                          {userDetail.user.username}
                        </p>
                        <span className="px-2 py-0.5 rounded text-[10px] font-label font-semibold uppercase tracking-wider bg-surface-container border border-outline text-on-surface">
                          {roleLabel(userDetail.user.role)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-label font-semibold uppercase tracking-wider border ${planPillClasses(
                            userDetail.user.plan || 'free'
                          )}`}
                        >
                          {planLabel(userDetail.user.plan)}
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant truncate mt-0.5">
                        {userDetail.user.email}
                      </p>
                    </div>
                  </div>

                  {/* Status flags */}
                  {(Boolean(userDetail.user.is_suspended) ||
                    Boolean(userDetail.user.leaderboard_banned)) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {Boolean(userDetail.user.is_suspended) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-error-container text-on-error-container border border-error/40">
                          <Ban className="w-3 h-3" />
                          Compte suspendu
                        </span>
                      )}
                      {Boolean(userDetail.user.leaderboard_banned) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold bg-primary-container text-warning border border-warning/40">
                          <ShieldOff className="w-3 h-3" />
                          Exclu du classement
                        </span>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-outline text-xs">
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-on-surface-variant block">
                        Inscrit le
                      </span>
                      <span className="font-mono tabular-nums text-on-surface">
                        {formatCreatedDate(userDetail.user.created_at)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-on-surface-variant block">
                        Poids corps
                      </span>
                      <span className="font-mono tabular-nums text-on-surface">
                        {userDetail.user.body_weight
                          ? formatKg(userDetail.user.body_weight)
                          : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-on-surface-variant block">
                        Objectif
                      </span>
                      <span className="font-mono tabular-nums text-on-surface">
                        {userDetail.user.weekly_goal} séances/sem
                      </span>
                    </div>
                  </div>
                </div>

                {/* Rank & 3 Pillars */}
                <div className="bg-surface-container-high border border-outline rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Trophy
                        className="w-4 h-4"
                        style={{ color: userDetail.rank.tier_color || '#F97316' }}
                      />
                      <span className="font-headline text-sm font-bold text-on-surface">
                        Rang {userDetail.rank.tier_label}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-sm font-bold text-primary">
                      {formatNumberFr(userDetail.rank.total_score, 0)} pts
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Force', value: userDetail.rank.pillars.force },
                      { label: 'Régularité', value: userDetail.rank.pillars.consistency },
                      { label: 'Progression', value: userDetail.rank.pillars.progression },
                    ].map((pillar) => (
                      <div
                        key={pillar.label}
                        className="bg-surface-container border border-outline rounded-lg p-2.5 text-center"
                      >
                        <span className="text-[10px] uppercase tracking-wider text-on-surface-variant block">
                          {pillar.label}
                        </span>
                        <span className="font-mono tabular-nums text-sm font-bold text-on-surface mt-0.5 block">
                          {formatNumberFr(pillar.value, 0)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* HomeGym Stats & Linked Coach */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="bg-surface-container-high border border-outline rounded-xl p-3">
                    <span className="text-[10px] uppercase tracking-wider text-on-surface-variant block">
                      Disques
                    </span>
                    <span className="font-mono tabular-nums text-lg font-bold text-on-surface">
                      {userDetail.plates_count}
                    </span>
                  </div>
                  <div className="bg-surface-container-high border border-outline rounded-xl p-3">
                    <span className="text-[10px] uppercase tracking-wider text-on-surface-variant block">
                      Programmes
                    </span>
                    <span className="font-mono tabular-nums text-lg font-bold text-on-surface">
                      {userDetail.workouts.length}
                    </span>
                  </div>
                  <div className="bg-surface-container-high border border-outline rounded-xl p-3">
                    <span className="text-[10px] uppercase tracking-wider text-on-surface-variant block">
                      Coach lié
                    </span>
                    <span className="text-xs font-semibold text-on-surface truncate block mt-1">
                      {userDetail.coach ? userDetail.coach.username : 'Aucun'}
                    </span>
                  </div>
                </div>

                {/* Equipment List */}
                <div className="bg-surface-container-high border border-outline rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-headline font-semibold text-on-surface flex items-center gap-1.5">
                      <Dumbbell className="w-3.5 h-3.5 text-primary" />
                      Équipement ({userDetail.equipment.length})
                    </span>
                  </div>
                  {userDetail.equipment.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">Aucun équipement configuré.</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {userDetail.equipment.map((eq) => (
                        <span
                          key={eq.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container border border-outline text-xs text-on-surface"
                        >
                          <span>{eq.name}</span>
                          <span className="text-[10px] text-on-surface-variant">
                            ({equipmentLabel(eq.type)} · {formatKg(eq.empty_weight)})
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Sessions */}
                <div className="bg-surface-container-high border border-outline rounded-xl p-4 space-y-2.5">
                  <span className="text-xs font-headline font-semibold text-on-surface block">
                    Séances récentes ({userDetail.recent_sessions.length})
                  </span>
                  {userDetail.recent_sessions.length === 0 ? (
                    <p className="text-xs text-on-surface-variant">
                      Aucune séance enregistrée.
                    </p>
                  ) : (
                    <div className="divide-y divide-outline">
                      {userDetail.recent_sessions.slice(0, 5).map((s) => (
                        <div
                          key={s.id}
                          className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-on-surface truncate">
                              {s.workout_name}
                            </p>
                            <p className="text-[11px] text-on-surface-variant font-mono tabular-nums">
                              {formatDateFr(s.started_at)} · {formatDuration(s.duration_seconds)}
                            </p>
                          </div>
                          <span className="font-mono tabular-nums font-semibold text-primary shrink-0">
                            {formatKg(s.total_tonnage)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Temp Password Highlight Box */}
                {tempPassword && (
                  <div className="bg-primary-container border border-primary/50 rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-on-primary-container flex items-center gap-1.5">
                        <KeyRound className="w-4 h-4 text-primary" />
                        Mot de passe temporaire généré
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyTempPassword()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-surface-container border border-primary/40 text-xs font-medium text-on-surface hover:border-primary cursor-pointer"
                      >
                        {copiedTempPwd ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-secondary" />
                            <span>Copié</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-primary" />
                            <span>Copier</span>
                          </>
                        )}
                      </button>
                    </div>
                    <p className="font-mono tabular-nums text-base font-bold text-on-surface bg-surface-container border border-outline rounded-lg px-3 py-2 select-all">
                      {tempPassword}
                    </p>
                    <p className="text-[11px] text-on-primary-container/80">
                      Transmettez ce mot de passe à l&apos;utilisateur et invitez-le à le modifier
                      dès sa reconnexion.
                    </p>
                  </div>
                )}

                {/* Moderation & Support Actions */}
                <div className="bg-surface-container-high border border-outline rounded-xl p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-headline font-semibold text-on-surface">
                    <ShieldAlert className="w-4 h-4 text-primary" />
                    <span>Modération & Support</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {/* Suspend / Reactivate */}
                    <button
                      type="button"
                      disabled={
                        userDetail.user.id === currentUser.id || detailActionBusy !== null
                      }
                      onClick={() => void handleToggleSuspend(userDetail.user)}
                      className={`inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                        userDetail.user.is_suspended
                          ? 'bg-secondary-container border-secondary/40 text-on-secondary-container hover:opacity-90'
                          : 'bg-error-container border-error/40 text-on-error-container hover:opacity-90'
                      }`}
                    >
                      {detailActionBusy === 'suspend' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : userDetail.user.is_suspended ? (
                        <RotateCcw className="w-3.5 h-3.5" />
                      ) : (
                        <Ban className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {userDetail.user.is_suspended
                          ? 'Réactiver le compte'
                          : 'Suspendre le compte'}
                      </span>
                    </button>

                    {/* Leaderboard Ban / Unban */}
                    <button
                      type="button"
                      disabled={detailActionBusy !== null}
                      onClick={() => void handleToggleLeaderboardBan(userDetail.user)}
                      className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-surface-container border border-outline hover:border-warning/60 text-xs font-semibold text-on-surface transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      {detailActionBusy === 'leaderboard' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldOff className="w-3.5 h-3.5 text-warning" />
                      )}
                      <span>
                        {userDetail.user.leaderboard_banned
                          ? 'Réintégrer au classement'
                          : 'Exclure du classement'}
                      </span>
                    </button>

                    {/* Reset Password */}
                    <button
                      type="button"
                      disabled={detailActionBusy !== null}
                      onClick={() => void handleResetPassword(userDetail.user)}
                      className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-surface-container border border-outline hover:border-primary/60 text-xs font-semibold text-on-surface transition-colors disabled:opacity-40 cursor-pointer"
                    >
                      {detailActionBusy === 'reset-password' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <KeyRound className="w-3.5 h-3.5 text-primary" />
                      )}
                      <span>Réinitialiser mot de passe</span>
                    </button>

                    {/* Delete Account */}
                    <button
                      type="button"
                      disabled={
                        userDetail.user.id === currentUser.id || detailActionBusy !== null
                      }
                      onClick={() =>
                        setConfirmDeleteUser({
                          id: userDetail.user.id,
                          username: userDetail.user.username,
                          email: userDetail.user.email,
                        })
                      }
                      className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-surface-container border border-error/40 text-error hover:bg-error-container/60 text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Supprimer le compte</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* DELETE CONFIRMATION MODAL                                           */}
      {/* =================================================================== */}
      {confirmDeleteUser && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-delete-modal-title"
        >
          <div className="bg-surface-container border border-outline rounded-xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-error-container border border-error/40 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-error" />
              </div>
              <div className="min-w-0">
                <h3
                  id="admin-delete-modal-title"
                  className="font-headline text-base font-bold text-on-surface"
                >
                  Supprimer ce compte ?
                </h3>
                <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
                  Vous êtes sur le point de supprimer définitivement{' '}
                  <span className="font-semibold text-on-surface">
                    {confirmDeleteUser.username}
                  </span>{' '}
                  (<span className="font-mono text-xs">{confirmDeleteUser.email}</span>). Toutes
                  ses séances, programmes et liaisons seront effacés.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-outline">
              <button
                type="button"
                disabled={deletingUserId !== null}
                onClick={() => setConfirmDeleteUser(null)}
                className="px-3.5 py-2 rounded-lg bg-surface-container-high border border-outline text-xs sm:text-sm font-medium text-on-surface hover:border-outline-variant transition-colors disabled:opacity-50 cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={deletingUserId !== null}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-error text-on-error border border-error text-xs sm:text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
              >
                {deletingUserId === confirmDeleteUser.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>Supprimer définitivement</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TOAST NOTIFICATION                                                  */}
      {/* =================================================================== */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 lg:bottom-6 right-4 z-50 max-w-sm flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium ${
            toast.type === 'success'
              ? 'bg-secondary-container border-secondary/40 text-on-secondary-container'
              : 'bg-error-container border-error/40 text-on-error-container'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-secondary shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-error shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Fermer la notification"
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
