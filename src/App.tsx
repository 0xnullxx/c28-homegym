import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Megaphone, Monitor, Settings, WifiOff, X } from 'lucide-react';
import type {
  BillingStatus,
  CalculatorMode,
  CoachInsightsResponse,
  EquipmentItem,
  GlobalAnnouncement,
  LeaderboardEntry,
  MyCoachInfo,
  PlateItem,
  RankSummary,
  Session,
  StatsOverview,
  UserProfile,
  Workout,
} from './types';
import { api } from './lib/api';
import { BottomNav, type TabId } from './components/BottomNav';
import { CalculatorView } from './components/CalculatorView';
import { WorkoutsView, type ActiveRestTimer } from './components/WorkoutsView';
import { StatsView } from './components/StatsView';
import { SettingsView } from './components/SettingsView';
import { AuthView } from './components/AuthView';
import { ProfileView } from './components/ProfileView';
import { DesktopShell, type DesktopTabId } from './components/DesktopShell';

const RanksView = lazy(() => import('./components/RanksView').then((m) => ({ default: m.RanksView })));
const CoachView = lazy(() => import('./components/CoachView').then((m) => ({ default: m.CoachView })));
const DesktopDashboard = lazy(() =>
  import('./components/DesktopDashboard').then((m) => ({ default: m.DesktopDashboard }))
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const CoachSpaceDashboard = lazy(() =>
  import('./components/CoachSpaceDashboard').then((m) => ({ default: m.CoachSpaceDashboard }))
);
const LandingPage = lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const BillingModal = lazy(() =>
  import('./components/BillingModal').then((m) => ({ default: m.BillingModal }))
);
import { FirstDayWizardModal, getOnboardingDoneKey } from './components/FirstDayWizardModal';

const LazyFallback = (
  <div className="flex flex-col items-center justify-center gap-3 py-24 text-on-surface-variant">
    <div className="h-7 w-7 animate-spin rounded-full border-2 border-outline border-t-primary" />
    <span className="text-xs font-medium">Chargement du module…</span>
  </div>
);

const REST_TIMER_STORAGE_KEY = 'c28_rest_timer';

function playTargetBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Ignore audio restrictions
  }
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([120, 80, 120]);
    } catch {
      // Ignore vibration errors
    }
  }
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return isDesktop;
}

export const App: React.FC = () => {
  const isDesktopViewport = useIsDesktop();
  const [forceMobilePreview, setForceMobilePreview] = useState(false);
  const useDesktopLayout = isDesktopViewport && !forceMobilePreview;

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authScreenMode, setAuthScreenMode] = useState<'landing' | 'login' | 'register'>('landing');
  const [showBillingModal, setShowBillingModal] = useState(false);
  const [showFirstDayWizard, setShowFirstDayWizard] = useState(false);
  const [initialDataLoaded, setInitialDataLoaded] = useState(false);

  const [mobileTab, setMobileTab] = useState<TabId>('workouts');
  const [desktopTab, setDesktopTab] = useState<DesktopTabId>('dashboard');

  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [plates, setPlates] = useState<PlateItem[]>([]);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [stats, setStats] = useState<StatsOverview | null>(null);
  const [rank, setRank] = useState<RankSummary | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [coachInsights, setCoachInsights] = useState<CoachInsightsResponse | null>(null);
  const [myCoach, setMyCoach] = useState<MyCoachInfo | null>(null);
  const [billingStatus, setBillingStatus] = useState<BillingStatus | null>(null);
  const [announcement, setAnnouncement] = useState<GlobalAnnouncement | null>(null);
  const [dismissedAnnouncementAt, setDismissedAnnouncementAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem('c28_dismissed_announcement');
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(false);
  const [offlineError, setOfflineError] = useState(false);

  // Calculator state
  const [calcMode, setCalcMode] = useState<CalculatorMode>('barbell');
  const [calcWeight, setCalcWeight] = useState<number>(30);
  const [calcExerciseContext, setCalcExerciseContext] = useState<string | null>(null);

  // Rest timer persisted across tab switches & reloads
  const [restTimer, setRestTimer] = useState<ActiveRestTimer | null>(() => {
    try {
      const raw = localStorage.getItem(REST_TIMER_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ActiveRestTimer) : null;
    } catch {
      return null;
    }
  });
  const beepedForTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      if (restTimer) {
        localStorage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify(restTimer));
      } else {
        localStorage.removeItem(REST_TIMER_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [restTimer]);

  useEffect(() => {
    if (!restTimer) return;
    const id = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - restTimer.startedAt) / 1000);
      if (elapsed >= restTimer.targetSeconds && beepedForTimerRef.current !== restTimer.startedAt) {
        beepedForTimerRef.current = restTimer.startedAt;
        playTargetBeep();
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [restTimer]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [eq, pl, wk, sess, active, st, myRank, lb, insights, ann, coachInfo, billing] = await Promise.all([
        api.getEquipment(),
        api.getPlates(),
        api.getWorkouts(),
        api.getSessions(),
        api.getActiveSession(),
        api.getStats(),
        api.getMyRank(),
        api.getLeaderboard(),
        api.getCoachInsights(),
        api.getAnnouncement().catch(() => null),
        api.getMyCoach().catch(() => null),
        api.getBillingStatus().catch(() => null),
      ]);
      setEquipment(eq);
      setPlates(pl);
      setWorkouts(wk);
      setSessions(sess);
      setActiveSession(active);
      setStats(st);
      setRank(myRank);
      setLeaderboard(lb);
      setCoachInsights(insights);
      setAnnouncement(ann);
      setMyCoach(coachInfo);
      setBillingStatus(billing);
      setOfflineError(false);
      setInitialDataLoaded(true);
    } catch {
      setOfflineError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    api
      .getMe()
      .then(({ user: me }) => {
        setUser(me);
        if (me.role === 'admin') setDesktopTab('admin');
        else if (me.role === 'coach') setDesktopTab('coach-space');
        else setDesktopTab('dashboard');
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setAuthChecking(false);
      });
  }, []);

  useEffect(() => {
    if (user) {
      loadAll();
    }
  }, [user, loadAll]);

  useEffect(() => {
    if (!user || !initialDataLoaded) return;
    if (workouts.length > 0) return;
    try {
      const done = localStorage.getItem(getOnboardingDoneKey(user.id));
      if (!done) {
        setShowFirstDayWizard(true);
      }
    } catch {
      // Ignore storage errors
    }
  }, [user, initialDataLoaded, workouts.length]);

  const handleCloseFirstDayWizard = () => {
    if (user) {
      try {
        localStorage.setItem(getOnboardingDoneKey(user.id), '1');
      } catch {
        // Ignore storage errors
      }
    }
    setShowFirstDayWizard(false);
  };

  const weeklySessionsCount = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return sessions.filter((s) => s.finished_at && new Date(s.started_at).getTime() >= sevenDaysAgo).length;
  }, [sessions]);

  const handleOpenCalculatorFromExercise = (mode: CalculatorMode, weight: number, exerciseName: string) => {
    setCalcMode(mode);
    setCalcWeight(weight);
    setCalcExerciseContext(exerciseName);
    if (useDesktopLayout) {
      setDesktopTab('calculator');
    } else {
      setMobileTab('calculator');
    }
  };

  const handleQuickStartWorkout = async (workout: Workout) => {
    const session = await api.startSession({ workout_id: workout.id, workout_name: workout.name });
    setActiveSession(session);
    setRestTimer(null);
    setDesktopTab('workouts');
  };

  const handleToggleLeaderboardOptIn = async (optIn: boolean) => {
    const { user: updated } = await api.updateProfile({ leaderboard_opt_in: optIn ? 1 : 0 });
    setUser(updated);
    const [myRank, lb] = await Promise.all([api.getMyRank(), api.getLeaderboard()]);
    setRank(myRank);
    setLeaderboard(lb);
  };

  const handleLoggedOut = () => {
    setUser(null);
    setInitialDataLoaded(false);
    setShowFirstDayWizard(false);
    setActiveSession(null);
    setRestTimer(null);
    setEquipment([]);
    setPlates([]);
    setWorkouts([]);
    setSessions([]);
    setStats(null);
    setRank(null);
    setLeaderboard([]);
    setCoachInsights(null);
    setMobileTab('workouts');
    setDesktopTab('dashboard');
  };

  if (authChecking) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-surface text-on-surface-variant">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-outline border-t-primary" />
        <span className="text-xs font-medium">Vérification de la session…</span>
      </div>
    );
  }

  if (!user) {
    if (authScreenMode === 'landing') {
      return (
        <Suspense fallback={LazyFallback}>
          <LandingPage onGetStarted={(m) => setAuthScreenMode(m)} />
        </Suspense>
      );
    }
    return (
      <AuthView
        initialMode={authScreenMode}
        onBackToLanding={() => setAuthScreenMode('landing')}
        onAuthenticated={(u) => {
          setUser(u);
          if (u.role === 'admin') setDesktopTab('admin');
          else if (u.role === 'coach') setDesktopTab('coach-space');
          else setDesktopTab('dashboard');
        }}
      />
    );
  }

  const showAnnouncement =
    Boolean(announcement?.enabled && announcement.message.trim()) &&
    dismissedAnnouncementAt !== (announcement?.updated_at || announcement?.message);

  const announcementBanner = showAnnouncement && announcement ? (
    <div
      className={`mb-4 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
        announcement.level === 'warning'
          ? 'border-warning/50 bg-warning-container text-on-warning-container'
          : announcement.level === 'success'
            ? 'border-secondary/50 bg-secondary-container text-on-secondary-container'
            : 'border-primary/50 bg-primary-container text-on-primary-container'
      }`}
    >
      <div className="flex items-center gap-2">
        <Megaphone className="h-4 w-4 shrink-0" />
        <span>{announcement.message}</span>
      </div>
      <button
        type="button"
        aria-label="Fermer l'annonce"
        onClick={() => {
          const key = announcement.updated_at || announcement.message;
          setDismissedAnnouncementAt(key);
          try {
            localStorage.setItem('c28_dismissed_announcement', key);
          } catch {
            // Ignore storage errors
          }
        }}
        className="shrink-0 opacity-75 hover:opacity-100"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  ) : null;

  // --- DESKTOP COCKPIT (>= 1024px unless Aperçu Mobile is toggled) ---
  if (useDesktopLayout) {
    return (
      <DesktopShell
        user={user}
        rank={rank}
        activeTab={desktopTab}
        onTabChange={setDesktopTab}
        hasActiveSession={Boolean(activeSession)}
        readyCount={stats?.summary.ready_count ?? 0}
        weeklySessionsCount={weeklySessionsCount}
        offlineError={offlineError}
        onSwitchToMobilePreview={() => setForceMobilePreview(true)}
      >
        {announcementBanner}
        {loading && workouts.length === 0 && !rank ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-on-surface-variant">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-outline border-t-primary" />
            <span className="text-sm font-medium">Chargement du Cockpit C28…</span>
          </div>
        ) : (
          <Suspense fallback={LazyFallback}>
            {desktopTab === 'admin' && user.role === 'admin' && (
              <AdminDashboard currentUser={user} onSelfOrDataChanged={loadAll} />
            )}

            {desktopTab === 'coach-space' && (user.role === 'coach' || user.role === 'admin') && (
              <CoachSpaceDashboard currentUser={user} />
            )}

            {desktopTab === 'dashboard' && (
              <DesktopDashboard
                user={user}
                workouts={workouts}
                sessions={sessions}
                stats={stats}
                rank={rank}
                leaderboard={leaderboard}
                coachInsights={coachInsights}
                activeSession={activeSession}
                onNavigate={setDesktopTab}
                onQuickStartWorkout={handleQuickStartWorkout}
              />
            )}

            {desktopTab === 'workouts' && (
              <div className="mx-auto max-w-3xl">
                <WorkoutsView
                  workouts={workouts}
                  activeSession={activeSession}
                  restTimer={restTimer}
                  myCoach={myCoach}
                  maxWorkouts={billingStatus?.limits?.max_workouts ?? null}
                  onOpenBilling={() => setShowBillingModal(true)}
                  onRefreshWorkouts={loadAll}
                  onSessionChange={setActiveSession}
                  onRestTimerChange={setRestTimer}
                  onOpenCalculator={handleOpenCalculatorFromExercise}
                  onSessionFinished={loadAll}
                />
              </div>
            )}

            {desktopTab === 'calculator' && (
              <div className="mx-auto max-w-2xl">
                <CalculatorView
                  equipment={equipment}
                  plates={plates}
                  mode={calcMode}
                  targetWeight={calcWeight}
                  onModeChange={setCalcMode}
                  onTargetWeightChange={setCalcWeight}
                  onOpenSettings={() => setDesktopTab('settings')}
                  onRefreshAll={loadAll}
                  contextExerciseName={calcExerciseContext}
                  onClearContext={
                    calcExerciseContext
                      ? () => {
                          setCalcExerciseContext(null);
                          setDesktopTab('workouts');
                        }
                      : undefined
                  }
                />
              </div>
            )}

            {desktopTab === 'stats' && (
              <div className="mx-auto max-w-4xl">
                <StatsView stats={stats} sessions={sessions} onRefresh={loadAll} />
              </div>
            )}

            {desktopTab === 'ranks' && (
              <RanksView
                rank={rank}
                leaderboard={leaderboard}
                user={user}
                onToggleOptIn={handleToggleLeaderboardOptIn}
                onRefresh={loadAll}
              />
            )}

            {desktopTab === 'coach' && (
              <CoachView
                insightsData={coachInsights}
                user={user}
                billingStatus={billingStatus}
                onOpenBilling={() => setShowBillingModal(true)}
                onRefresh={loadAll}
                onNavigate={(tab) => setDesktopTab(tab as DesktopTabId)}
              />
            )}

            {desktopTab === 'settings' && (
              <div className="mx-auto max-w-2xl">
                <SettingsView
                  equipment={equipment}
                  plates={plates}
                  canExportJson={billingStatus?.limits?.can_export_json ?? true}
                  onOpenBilling={() => setShowBillingModal(true)}
                  onRefreshAll={loadAll}
                />
              </div>
            )}

            {desktopTab === 'profile' && (
              <div className="mx-auto max-w-xl">
                <ProfileView
                  user={user}
                  billingStatus={billingStatus}
                  onOpenBilling={() => setShowBillingModal(true)}
                  onUserUpdated={setUser}
                  onLoggedOut={handleLoggedOut}
                />
              </div>
            )}

            {showBillingModal && (
              <BillingModal
                user={user}
                billingStatus={billingStatus}
                onClose={() => setShowBillingModal(false)}
                onUpgraded={async () => {
                  const { user: refreshed } = await api.getMe();
                  setUser(refreshed);
                  await loadAll();
                }}
              />
            )}

            <FirstDayWizardModal
              open={showFirstDayWizard}
              username={user.username}
              onClose={handleCloseFirstDayWizard}
              onCompleted={async () => {
                if (user) {
                  try {
                    localStorage.setItem(getOnboardingDoneKey(user.id), '1');
                  } catch {
                    // Ignore storage errors
                  }
                }
                await loadAll();
              }}
            />
          </Suspense>
        )}
      </DesktopShell>
    );
  }

  // --- MOBILE PWA SHELL (< 1024px or Aperçu Mobile) — UNCHANGED iPhone Experience ---
  const initials = user.username
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-dvh bg-surface text-on-surface">
      {isDesktopViewport && forceMobilePreview && (
        <div className="border-b border-primary/40 bg-primary-container px-4 py-2 text-center">
          <button
            type="button"
            onClick={() => setForceMobilePreview(false)}
            className="inline-flex items-center gap-1.5 font-label text-xs font-semibold text-on-primary-container hover:underline"
          >
            <Monitor className="h-3.5 w-3.5" />
            Mode Aperçu Mobile actif — Retourner au Cockpit PC
          </button>
        </div>
      )}

      {/* Shared Top Header (Stitch Mobile Shell + C28 Logo + User Profile Avatar) */}
      <header className="safe-top sticky top-0 z-30 border-b border-outline bg-surface">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={() => setMobileTab('workouts')}
            className="flex shrink-0 items-center gap-2 text-left"
          >
            <div className="h-9 w-9 overflow-hidden rounded-xl bg-primary">
              <img
                src="/icons/logo.webp"
                alt="Logo C28"
                className="h-full w-full scale-[1.56] object-cover"
              />
            </div>
            <div className="leading-tight">
              <h1 className="font-headline text-base font-bold tracking-tight text-on-surface">
                Mon HomeGym
              </h1>
              <span className="font-mono text-[10px] font-semibold text-primary">C28 · 28 mm</span>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            {offlineError ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-warning/40 bg-warning-container px-2.5 py-1 font-label text-xs font-semibold text-on-warning-container">
                <WifiOff className="h-3.5 w-3.5" />
                Hors-ligne
              </span>
            ) : (
              <span
                role="status"
                className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary-container px-2.5 py-1 text-on-primary-container"
              >
                <Flame className="h-3.5 w-3.5 fill-current text-primary" />
                <span className="font-mono text-xs font-semibold tabular-nums">
                  {weeklySessionsCount} / {user.weekly_goal} sem
                </span>
              </span>
            )}

            <button
              type="button"
              aria-label="Paramètres et matériel"
              onClick={() => setMobileTab((prev) => (prev === 'settings' ? 'workouts' : 'settings'))}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors duration-150 ${
                mobileTab === 'settings'
                  ? 'border-primary bg-primary-container text-primary'
                  : 'border-outline bg-surface-container text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label="Mon profil"
              onClick={() => setMobileTab((prev) => (prev === 'profile' ? 'workouts' : 'profile'))}
              style={{ backgroundColor: user.avatar_color || '#F97316' }}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl font-headline text-xs font-extrabold text-on-primary transition ${
                mobileTab === 'profile' ? 'ring-2 ring-on-surface ring-offset-2 ring-offset-surface' : ''
              }`}
            >
              {initials}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-md px-4 pt-4 pb-24">
        {announcementBanner}
        {loading && equipment.length === 0 && workouts.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-on-surface-variant">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-outline border-t-primary" />
            <span className="text-sm font-medium">Chargement de votre espace…</span>
          </div>
        ) : (
          <>
            {mobileTab === 'calculator' && (
              <CalculatorView
                equipment={equipment}
                plates={plates}
                mode={calcMode}
                targetWeight={calcWeight}
                onModeChange={setCalcMode}
                onTargetWeightChange={setCalcWeight}
                onOpenSettings={() => setMobileTab('settings')}
                onRefreshAll={loadAll}
                contextExerciseName={calcExerciseContext}
                onClearContext={
                  calcExerciseContext
                    ? () => {
                        setCalcExerciseContext(null);
                        setMobileTab('workouts');
                      }
                    : undefined
                }
              />
            )}

            {mobileTab === 'workouts' && (
              <WorkoutsView
                workouts={workouts}
                activeSession={activeSession}
                restTimer={restTimer}
                myCoach={myCoach}
                maxWorkouts={billingStatus?.limits?.max_workouts ?? null}
                onOpenBilling={() => setShowBillingModal(true)}
                onRefreshWorkouts={loadAll}
                onSessionChange={setActiveSession}
                onRestTimerChange={setRestTimer}
                onOpenCalculator={handleOpenCalculatorFromExercise}
                onSessionFinished={loadAll}
              />
            )}

            {mobileTab === 'stats' && <StatsView stats={stats} sessions={sessions} onRefresh={loadAll} />}

            {mobileTab === 'ranks' && (
              <Suspense fallback={LazyFallback}>
                <RanksView
                  rank={rank}
                  leaderboard={leaderboard}
                  user={user}
                  onToggleOptIn={handleToggleLeaderboardOptIn}
                  onRefresh={loadAll}
                />
              </Suspense>
            )}

            {mobileTab === 'settings' && (
              <SettingsView
                equipment={equipment}
                plates={plates}
                canExportJson={billingStatus?.limits?.can_export_json ?? true}
                onOpenBilling={() => setShowBillingModal(true)}
                onRefreshAll={loadAll}
              />
            )}

            {mobileTab === 'profile' && (
              <ProfileView
                user={user}
                billingStatus={billingStatus}
                onOpenBilling={() => setShowBillingModal(true)}
                onUserUpdated={setUser}
                onLoggedOut={handleLoggedOut}
              />
            )}

            {showBillingModal && (
              <Suspense fallback={LazyFallback}>
                <BillingModal
                  user={user}
                  billingStatus={billingStatus}
                  onClose={() => setShowBillingModal(false)}
                  onUpgraded={async () => {
                    const { user: refreshed } = await api.getMe();
                    setUser(refreshed);
                    await loadAll();
                  }}
                />
              </Suspense>
            )}

            <FirstDayWizardModal
              open={showFirstDayWizard}
              username={user.username}
              onClose={handleCloseFirstDayWizard}
              onCompleted={async () => {
                if (user) {
                  try {
                    localStorage.setItem(getOnboardingDoneKey(user.id), '1');
                  } catch {
                    // Ignore storage errors
                  }
                }
                await loadAll();
              }}
            />
          </>
        )}
      </main>

      {/* Sticky 3-Tab Bottom Navigation Bar */}
      <BottomNav
        activeTab={mobileTab}
        onTabChange={setMobileTab}
        hasActiveSession={Boolean(activeSession)}
        readyCount={stats?.summary.ready_count ?? 0}
      />
    </div>
  );
};

export default App;
