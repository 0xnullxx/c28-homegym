import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Settings, WifiOff } from 'lucide-react';
import type { CalculatorMode, EquipmentItem, PlateItem, Session, StatsOverview, UserProfile, Workout } from './types';
import { api } from './lib/api';
import { BottomNav, type TabId } from './components/BottomNav';
import { CalculatorView } from './components/CalculatorView';
import { WorkoutsView, type ActiveRestTimer } from './components/WorkoutsView';
import { StatsView } from './components/StatsView';
import { SettingsView } from './components/SettingsView';
import { AuthView } from './components/AuthView';
import { ProfileView } from './components/ProfileView';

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

export const App: React.FC = () => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecking, setAuthChecking] = useState(true);

  const [activeTab, setActiveTab] = useState<TabId>('workouts');
  const [equipment, setEquipment] = useState<EquipmentItem[]>([]);
  const [plates, setPlates] = useState<PlateItem[]>([]);
  const [workouts, setWorkouts] = useState<Workout[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [stats, setStats] = useState<StatsOverview | null>(null);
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
      const [eq, pl, wk, sess, active, st] = await Promise.all([
        api.getEquipment(),
        api.getPlates(),
        api.getWorkouts(),
        api.getSessions(),
        api.getActiveSession(),
        api.getStats(),
      ]);
      setEquipment(eq);
      setPlates(pl);
      setWorkouts(wk);
      setSessions(sess);
      setActiveSession(active);
      setStats(st);
      setOfflineError(false);
    } catch {
      setOfflineError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  // Check authentication status on startup
  useEffect(() => {
    api
      .getMe()
      .then(({ user: me }) => {
        setUser(me);
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => {
        setAuthChecking(false);
      });
  }, []);

  // Load user's data once authenticated
  useEffect(() => {
    if (user) {
      loadAll();
    }
  }, [user, loadAll]);

  const weeklySessionsCount = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return sessions.filter((s) => s.finished_at && new Date(s.started_at).getTime() >= sevenDaysAgo).length;
  }, [sessions]);

  const handleOpenCalculatorFromExercise = (mode: CalculatorMode, weight: number, exerciseName: string) => {
    setCalcMode(mode);
    setCalcWeight(weight);
    setCalcExerciseContext(exerciseName);
    setActiveTab('calculator');
  };

  const handleLoggedOut = () => {
    setUser(null);
    setActiveSession(null);
    setRestTimer(null);
    setEquipment([]);
    setPlates([]);
    setWorkouts([]);
    setSessions([]);
    setStats(null);
    setActiveTab('workouts');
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
    return <AuthView onAuthenticated={(u) => setUser(u)} />;
  }

  const initials = user.username
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-dvh bg-surface text-on-surface">
      {/* Shared Top Header (Stitch Shell + C28 Logo + User Profile Avatar) */}
      <header className="safe-top sticky top-0 z-30 border-b border-outline bg-surface">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 py-3">
          <button
            type="button"
            onClick={() => setActiveTab('workouts')}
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
              onClick={() => setActiveTab((prev) => (prev === 'settings' ? 'workouts' : 'settings'))}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-colors duration-150 ${
                activeTab === 'settings'
                  ? 'border-primary bg-primary-container text-primary'
                  : 'border-outline bg-surface-container text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              aria-label="Mon profil"
              onClick={() => setActiveTab((prev) => (prev === 'profile' ? 'workouts' : 'profile'))}
              style={{ backgroundColor: user.avatar_color || '#F97316' }}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-xl font-headline text-xs font-extrabold text-on-primary transition ${
                activeTab === 'profile' ? 'ring-2 ring-on-surface ring-offset-2 ring-offset-surface' : ''
              }`}
            >
              {initials}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-md px-4 pt-4 pb-24">
        {loading && equipment.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-on-surface-variant">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-outline border-t-primary" />
            <span className="text-sm font-medium">Chargement de votre espace…</span>
          </div>
        ) : (
          <>
            {activeTab === 'calculator' && (
              <CalculatorView
                equipment={equipment}
                plates={plates}
                mode={calcMode}
                targetWeight={calcWeight}
                onModeChange={setCalcMode}
                onTargetWeightChange={setCalcWeight}
                onOpenSettings={() => setActiveTab('settings')}
                onRefreshAll={loadAll}
                contextExerciseName={calcExerciseContext}
                onClearContext={
                  calcExerciseContext
                    ? () => {
                        setCalcExerciseContext(null);
                        setActiveTab('workouts');
                      }
                    : undefined
                }
              />
            )}

            {activeTab === 'workouts' && (
              <WorkoutsView
                workouts={workouts}
                activeSession={activeSession}
                restTimer={restTimer}
                onRefreshWorkouts={loadAll}
                onSessionChange={setActiveSession}
                onRestTimerChange={setRestTimer}
                onOpenCalculator={handleOpenCalculatorFromExercise}
                onSessionFinished={loadAll}
              />
            )}

            {activeTab === 'stats' && <StatsView stats={stats} sessions={sessions} onRefresh={loadAll} />}

            {activeTab === 'settings' && (
              <SettingsView equipment={equipment} plates={plates} onRefreshAll={loadAll} />
            )}

            {activeTab === 'profile' && (
              <ProfileView user={user} onUserUpdated={setUser} onLoggedOut={handleLoggedOut} />
            )}
          </>
        )}
      </main>

      {/* Sticky 3-Tab Bottom Navigation Bar */}
      <BottomNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        hasActiveSession={Boolean(activeSession)}
        readyCount={stats?.summary.ready_count ?? 0}
      />
    </div>
  );
};

export default App;
