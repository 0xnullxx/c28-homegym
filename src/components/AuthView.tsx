import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Calculator,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Lock,
  Mail,
  Scale,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  User,
  X,
} from 'lucide-react';
import type { UserProfile } from '../types';
import { api } from '../lib/api';

interface AuthViewProps {
  onAuthenticated: (user: UserProfile) => void;
  initialMode?: 'login' | 'register';
  onBackToLanding?: () => void;
}

const AVATAR_COLORS = ['#F97316', '#10B981', '#3B82F6', '#A855F7', '#EF4444', '#F59E0B'] as const;
const EXPERIENCE_LEVELS = ['Débutant', 'Intermédiaire', 'Avancé'] as const;
const MAIN_GOALS = [
  { id: 'Prise de muscle', label: 'Prise de muscle', hint: 'Hypertrophie & volume' },
  { id: 'Force', label: 'Force', hint: 'Charges lourdes & 1RM' },
  { id: 'Perte de gras', label: 'Perte de gras', hint: 'Sèche & maintien musculaire' },
  { id: 'Forme & Explosivité', label: 'Forme & Explosivité', hint: 'Athlétisme & régularité' },
] as const;

const WIZARD_STEPS = [
  { step: 1 as const, label: 'Identifiants' },
  { step: 2 as const, label: 'Profil' },
  { step: 3 as const, label: 'Chartes & Préférences' },
];

type PasswordStrength = {
  level: 0 | 1 | 2 | 3;
  label: string;
  barClass: string;
  textClass: string;
};

function evaluatePasswordStrength(pwd: string): PasswordStrength {
  if (!pwd) {
    return { level: 0, label: '', barClass: 'bg-outline', textClass: 'text-on-surface-variant' };
  }
  let score = 0;
  if (pwd.length >= 6) score += 1;
  if (pwd.length >= 10) score += 1;
  if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score += 1;
  if (/\d/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

  if (pwd.length < 6 || score <= 1) {
    return { level: 1, label: 'Faible', barClass: 'bg-error', textClass: 'text-error' };
  }
  if (score <= 3) {
    return { level: 2, label: 'Moyen', barClass: 'bg-warning', textClass: 'text-warning' };
  }
  return { level: 3, label: 'Fort', barClass: 'bg-secondary', textClass: 'text-secondary' };
}

function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return 'C28';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export const AuthView: React.FC<AuthViewProps> = ({
  onAuthenticated,
  initialMode = 'login',
  onBackToLanding,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);

  // Shared / Login state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // 3-step Registration state
  const [regStep, setRegStep] = useState<1 | 2 | 3>(1);
  const [username, setUsername] = useState('');
  const [avatarColor, setAvatarColor] = useState<string>('#F97316');
  const [bodyWeightInput, setBodyWeightInput] = useState('');
  const [experienceLevel, setExperienceLevel] = useState<string>('Intermédiaire');
  const [mainGoal, setMainGoal] = useState<string>('Prise de muscle');
  const [weeklyGoal, setWeeklyGoal] = useState<number>(3);

  // Step 3 RGPD & preferences
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [leaderboardOptIn, setLeaderboardOptIn] = useState(true);
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [legalTab, setLegalTab] = useState<'cgu' | 'rgpd'>('cgu');

  // 2-step password reset state
  const [resetStep, setResetStep] = useState<1 | 2>(1);
  const [resetToken, setResetToken] = useState('');
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Feedback & busy
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const passwordStrength = useMemo(() => evaluatePasswordStrength(password), [password]);
  const initials = useMemo(() => getInitials(username), [username]);

  useEffect(() => {
    setMode(initialMode);
    setRegStep(1);
    setError(null);
    setInfoMessage(null);
  }, [initialMode]);

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    if (nextMode === 'register') {
      setRegStep(1);
    }
    setError(null);
    setInfoMessage(null);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      const { user } = await api.login({ email: email.trim(), password, remember_me: rememberMe });
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Identifiants incorrects ou erreur serveur');
    } finally {
      setBusy(false);
    }
  };

  const handleStep1Next = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedUser = username.trim();
    const trimmedEmail = email.trim();
    if (trimmedUser.length < 2) {
      setError('Ton pseudo / prénom doit contenir au moins 2 caractères.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Merci de saisir une adresse email valide.');
      return;
    }
    if (password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    setRegStep(2);
  };

  const parseBodyWeight = (): { valid: boolean; value: number | null } => {
    const raw = bodyWeightInput.trim();
    if (!raw) return { valid: true, value: null };
    const normalized = raw.replace(',', '.');
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 25 || parsed > 300) {
      return { valid: false, value: null };
    }
    return { valid: true, value: Math.round(parsed * 10) / 10 };
  };

  const handleStep2Next = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const bw = parseBodyWeight();
    if (!bw.valid) {
      setError('Le poids corporel doit être compris entre 25 kg et 300 kg (ou laissé vide).');
      return;
    }
    setRegStep(3);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!termsAccepted) {
      setError(
        'Vous devez accepter les Conditions Générales d’Utilisation (CGU) et la Politique de Confidentialité (RGPD) pour créer votre compte.'
      );
      return;
    }

    const bw = parseBodyWeight();
    if (!bw.valid) {
      setError('Le poids corporel renseigné est invalide.');
      setRegStep(2);
      return;
    }

    setBusy(true);
    try {
      const { user } = await api.register({
        email: email.trim(),
        username: username.trim(),
        password,
        weekly_goal: weeklyGoal,
        body_weight: bw.value,
        experience_level: experienceLevel,
        main_goal: mainGoal,
        avatar_color: avatarColor,
        terms_accepted: true,
        email_notifications: emailNotifications,
        marketing_opt_in: marketingOptIn,
        leaderboard_opt_in: leaderboardOptIn,
      });
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de créer le compte');
    } finally {
      setBusy(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      const res = await api.forgotPassword(email.trim());
      setInfoMessage(res.message);
      if (res.dev_reset_token) {
        setDevResetToken(res.dev_reset_token);
        setResetToken(res.dev_reset_token);
      } else {
        setDevResetToken(null);
      }
      setResetStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de générer un code');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      await api.resetPasswordWithToken(resetToken.trim(), newPassword);
      setPassword('');
      setNewPassword('');
      setResetToken('');
      setDevResetToken(null);
      setResetStep(1);
      setMode('login');
      setInfoMessage('Mot de passe réinitialisé avec succès. Vous pouvez vous connecter.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code invalide ou expiré');
    } finally {
      setBusy(false);
    }
  };

  const openForgotMode = () => {
    setMode('forgot');
    setResetStep(1);
    setResetToken('');
    setDevResetToken(null);
    setNewPassword('');
    setError(null);
    setInfoMessage(null);
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-surface px-4 py-6 text-on-surface sm:px-6 lg:py-10">
      <div className="w-full max-w-5xl">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
          {/* LEFT BRAND PANEL (Desktop) */}
          <aside className="hidden flex-col justify-between rounded-2xl border border-outline bg-surface-container p-7 lg:col-span-5 lg:flex">
            <div>
              {/* Brand Mark */}
              <div className="flex items-center gap-3.5">
                <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-outline bg-primary">
                  <img
                    src="/icons/logo.webp"
                    alt="Logo C28"
                    className="h-full w-full scale-[1.56] object-cover"
                  />
                </div>
                <div>
                  <span className="inline-flex items-center rounded-md border border-primary/40 bg-primary-container px-2 py-0.5 font-mono text-[10px] font-bold tracking-wider text-on-primary-container uppercase">
                    C28 · HomeGym OS
                  </span>
                  <p className="mt-0.5 font-headline text-lg font-extrabold tracking-tight text-on-surface">
                    Mon HomeGym
                  </p>
                </div>
              </div>

              {/* Headline */}
              <h1 className="mt-7 font-headline text-3xl leading-tight font-extrabold tracking-tight text-on-surface">
                Votre HomeGym, calibré au{' '}
                <span className="text-primary">demi-kilo près.</span>
              </h1>
              <p className="mt-3 font-body text-sm leading-relaxed text-on-surface-variant">
                Pensé pour les pratiquants à domicile exigeants : chargez vos barres sans calcul mental et
                progressez séance après séance.
              </p>

              {/* 3 Benefit Rows */}
              <div className="mt-7 space-y-3.5">
                <div className="flex items-start gap-3 rounded-xl border border-outline bg-surface-container-high p-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary-container text-on-primary-container">
                    <Calculator className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="font-title text-sm font-bold text-on-surface">
                      Calculateur 28 mm &amp; Olympique
                    </p>
                    <p className="mt-0.5 font-body text-xs text-on-surface-variant">
                      Répartition exacte par côté selon votre stock réel de disques et limites d&apos;agrès.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-xl border border-outline bg-surface-container-high p-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-secondary/30 bg-secondary-container text-on-secondary-container">
                    <Timer className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="font-title text-sm font-bold text-on-surface">
                      Chrono auto + Double progression
                    </p>
                    <p className="mt-0.5 font-body text-xs text-on-surface-variant">
                      Repos mesuré automatiquement et détection des exercices prêts à monter en charge.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-xl border border-outline bg-surface-container-high p-3.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-outline-variant bg-surface text-primary">
                    <Trophy className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="font-title text-sm font-bold text-on-surface">
                      Cockpit PC, Coach IA &amp; Rangs Bronze → Maître
                    </p>
                    <p className="mt-0.5 font-body text-xs text-on-surface-variant">
                      Analyses de force relative, suivi coach intégré et progression gamifiée.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Trust Card */}
            <div className="mt-7 rounded-xl border border-secondary/30 bg-secondary-container/70 p-4">
              <div className="flex items-center gap-2 text-on-secondary-container">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span className="font-label text-xs font-bold tracking-wide uppercase">
                  Confiance &amp; Transparence
                </span>
              </div>
              <p className="mt-1.5 font-body text-xs leading-relaxed text-on-secondary-container/90">
                Gratuit à vie sur l&apos;essentiel · Sans carte bancaire · Données exportables
              </p>
            </div>
          </aside>

          {/* RIGHT AUTH PANEL */}
          <section className="flex flex-col justify-between rounded-2xl border border-outline bg-surface-container p-5 sm:p-7 lg:col-span-7">
            <div>
              {/* Mobile Brand Header */}
              <div className="mb-5 flex items-center justify-between border-b border-outline pb-4 lg:hidden">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-outline bg-primary">
                    <img
                      src="/icons/logo.webp"
                      alt="Logo C28"
                      className="h-full w-full scale-[1.56] object-cover"
                    />
                  </div>
                  <div>
                    <p className="font-headline text-base font-extrabold tracking-tight text-on-surface">
                      Mon HomeGym
                    </p>
                    <p className="font-body text-xs text-on-surface-variant">
                      C28 · Calibré au demi-kilo près
                    </p>
                  </div>
                </div>
                {onBackToLanding && (
                  <button
                    type="button"
                    onClick={onBackToLanding}
                    className="inline-flex items-center gap-1 rounded-lg border border-outline bg-surface px-2.5 py-1.5 font-label text-xs font-semibold text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Accueil</span>
                  </button>
                )}
              </div>

              {/* Top Bar (Desktop Back Link + Mode Tabs) */}
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                {onBackToLanding ? (
                  <button
                    type="button"
                    onClick={onBackToLanding}
                    className="hidden items-center gap-1.5 rounded-lg border border-outline bg-surface px-3 py-1.5 font-label text-xs font-semibold text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface lg:inline-flex"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Retour à l&apos;accueil</span>
                  </button>
                ) : (
                  <div className="hidden lg:block" />
                )}

                {mode !== 'forgot' && (
                  <div className="grid w-full grid-cols-2 gap-1 rounded-xl border border-outline bg-surface p-1 sm:w-auto sm:min-w-[270px]">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className={`min-h-[38px] rounded-lg px-3.5 font-label text-xs font-semibold transition-colors ${
                        mode === 'login'
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      Connexion
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className={`min-h-[38px] rounded-lg px-3.5 font-label text-xs font-semibold transition-colors ${
                        mode === 'register'
                          ? 'bg-primary text-on-primary'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      Créer un compte
                    </button>
                  </div>
                )}
              </div>

              {/* Global Alerts */}
              {error && (
                <div className="mb-4 rounded-xl border border-error/50 bg-error-container px-3.5 py-2.5 text-xs font-semibold text-on-error-container">
                  {error}
                </div>
              )}

              {infoMessage && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-secondary/40 bg-secondary-container px-3.5 py-2.5 text-xs font-semibold text-on-secondary-container">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{infoMessage}</span>
                </div>
              )}

              {/* ===================== LOGIN MODE ===================== */}
              {mode === 'login' && (
                <div>
                  <div className="mb-5">
                    <h2 className="font-headline text-xl font-extrabold tracking-tight text-on-surface">
                      Bon retour dans votre HomeGym
                    </h2>
                    <p className="mt-1 font-body text-xs text-on-surface-variant">
                      Connectez-vous pour retrouver vos séances, votre matériel et votre historique.
                    </p>
                  </div>

                  <form onSubmit={handleLoginSubmit} className="space-y-4">
                    <div>
                      <label className="mb-1.5 block font-label text-xs font-semibold text-on-surface-variant">
                        Adresse email
                      </label>
                      <div className="relative">
                        <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                        <input
                          required
                          type="email"
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="vous@exemple.fr"
                          className="h-11 w-full rounded-xl border border-outline bg-surface pr-3.5 pl-10 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label className="block font-label text-xs font-semibold text-on-surface-variant">
                          Mot de passe
                        </label>
                        <button
                          type="button"
                          onClick={openForgotMode}
                          className="font-label text-xs font-semibold text-primary transition-colors hover:underline"
                        >
                          Mot de passe oublié ?
                        </button>
                      </div>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                        <input
                          required
                          type={showPassword ? 'text' : 'password'}
                          minLength={6}
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Votre mot de passe"
                          className="h-11 w-full rounded-xl border border-outline bg-surface pr-11 pl-10 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={
                            showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
                          }
                          className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-outline bg-surface px-3.5 py-2.5 text-xs text-on-surface-variant select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-outline-variant bg-surface-container accent-primary"
                      />
                      <span>Rester connecté (30 jours sur athlète · 4h admin · 24h coach)</span>
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-[0.99] disabled:opacity-50"
                    >
                      <span>{busy ? 'Connexion en cours…' : 'Se connecter'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </form>

                  <div className="mt-5 border-t border-outline pt-4 text-center">
                    <p className="font-body text-xs text-on-surface-variant">
                      Nouveau sur Mon HomeGym ?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className="font-label font-semibold text-primary hover:underline"
                      >
                        Créer un compte gratuitement
                      </button>
                    </p>
                  </div>
                </div>
              )}

              {/* ===================== REGISTER 3-STEP WIZARD ===================== */}
              {mode === 'register' && (
                <div>
                  {/* Step Indicator */}
                  <div className="mb-5">
                    <div className="grid grid-cols-3 gap-2">
                      {WIZARD_STEPS.map(({ step, label }) => {
                        const isActive = regStep === step;
                        const isCompleted = regStep > step;
                        const canJumpBack = isCompleted;
                        return (
                          <button
                            key={step}
                            type="button"
                            disabled={!canJumpBack}
                            onClick={() => {
                              if (canJumpBack) {
                                setError(null);
                                setRegStep(step);
                              }
                            }}
                            className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                              isActive
                                ? 'border-primary bg-primary-container text-on-primary-container'
                                : isCompleted
                                  ? 'cursor-pointer border-secondary/40 bg-secondary-container/70 text-on-secondary-container hover:border-secondary'
                                  : 'cursor-default border-outline bg-surface text-on-surface-variant'
                            }`}
                          >
                            <span
                              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold tabular-nums ${
                                isActive
                                  ? 'bg-primary text-on-primary'
                                  : isCompleted
                                    ? 'bg-secondary text-on-secondary'
                                    : 'border border-outline-variant bg-surface-container text-on-surface-variant'
                              }`}
                            >
                              {isCompleted ? <Check className="h-3 w-3" /> : step}
                            </span>
                            <span className="truncate font-label text-[11px] font-semibold">
                              {label}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* STEP 1 — IDENTIFIANTS */}
                  {regStep === 1 && (
                    <form onSubmit={handleStep1Next} className="space-y-4">
                      <div>
                        <h2 className="font-headline text-xl font-extrabold tracking-tight text-on-surface">
                          Étape 1 — Identifiants
                        </h2>
                        <p className="mt-1 font-body text-xs text-on-surface-variant">
                          Créez vos accès personnels. Aucune carte bancaire demandée.
                        </p>
                      </div>

                      <div>
                        <label className="mb-1.5 block font-label text-xs font-semibold text-on-surface-variant">
                          Pseudo / Prénom
                        </label>
                        <div className="relative">
                          <User className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                          <input
                            required
                            minLength={2}
                            autoComplete="nickname"
                            value={username}
                            onChange={(e) => setUsername(e.target.value)}
                            placeholder="Ex : Alex"
                            className="h-11 w-full rounded-xl border border-outline bg-surface pr-3.5 pl-10 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block font-label text-xs font-semibold text-on-surface-variant">
                          Adresse email
                        </label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                          <input
                            required
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="vous@exemple.fr"
                            className="h-11 w-full rounded-xl border border-outline bg-surface pr-3.5 pl-10 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block font-label text-xs font-semibold text-on-surface-variant">
                          Mot de passe
                        </label>
                        <div className="relative">
                          <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                          <input
                            required
                            type={showPassword ? 'text' : 'password'}
                            minLength={6}
                            autoComplete="new-password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="6 caractères minimum"
                            className="h-11 w-full rounded-xl border border-outline bg-surface pr-11 pl-10 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={
                              showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'
                            }
                            className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
                          >
                            {showPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>

                        {/* Live Password Strength Bar */}
                        <div className="mt-2">
                          <div className="grid grid-cols-3 gap-1.5">
                            {[1, 2, 3].map((segment) => (
                              <div
                                key={segment}
                                className={`h-1.5 rounded-full transition-colors ${
                                  passwordStrength.level >= segment
                                    ? passwordStrength.barClass
                                    : 'bg-outline'
                                }`}
                              />
                            ))}
                          </div>
                          <div className="mt-1 flex items-center justify-between">
                            <span className="font-body text-[11px] text-on-surface-variant">
                              Min. 6 caractères · majuscule &amp; chiffre recommandés
                            </span>
                            {passwordStrength.label && (
                              <span
                                className={`font-mono text-[11px] font-bold ${passwordStrength.textClass}`}
                              >
                                {passwordStrength.label}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-[0.99]"
                      >
                        <span>Continuer</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </form>
                  )}

                  {/* STEP 2 — TON PROFIL ATHLÈTE */}
                  {regStep === 2 && (
                    <form onSubmit={handleStep2Next} className="space-y-4">
                      <div>
                        <h2 className="font-headline text-xl font-extrabold tracking-tight text-on-surface">
                          Étape 2 — Ton Profil Athlète
                        </h2>
                        <p className="mt-1 font-body text-xs text-on-surface-variant">
                          Personnalise ton espace pour calibrer ton rang et tes recommandations.
                        </p>
                      </div>

                      {/* Avatar Preview + Color Swatches */}
                      <div className="flex flex-wrap items-center gap-4 rounded-xl border border-outline bg-surface p-3.5">
                        <div
                          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-outline-variant font-headline text-lg font-extrabold text-on-primary"
                          style={{ backgroundColor: avatarColor }}
                        >
                          {initials}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-title text-sm font-bold text-on-surface">
                            {username.trim() || 'Athlète C28'}
                          </p>
                          <p className="mb-2 font-body text-[11px] text-on-surface-variant">
                            Couleur de ton avatar
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            {AVATAR_COLORS.map((color) => {
                              const selected = avatarColor === color;
                              return (
                                <button
                                  key={color}
                                  type="button"
                                  onClick={() => setAvatarColor(color)}
                                  aria-label={`Choisir la couleur ${color}`}
                                  className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-transform ${
                                    selected
                                      ? 'scale-110 border-on-surface'
                                      : 'border-outline-variant opacity-80 hover:opacity-100'
                                  }`}
                                  style={{ backgroundColor: color }}
                                >
                                  {selected && <Check className="h-3.5 w-3.5 text-on-primary" />}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      {/* Body Weight + Experience Level */}
                      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                        <div>
                          <label className="mb-1.5 block font-label text-xs font-semibold text-on-surface-variant">
                            Poids corporel (kg, optionnel)
                          </label>
                          <div className="relative">
                            <Scale className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                            <input
                              type="text"
                              inputMode="decimal"
                              value={bodyWeightInput}
                              onChange={(e) => setBodyWeightInput(e.target.value)}
                              placeholder="Ex : 76,5"
                              className="h-11 w-full rounded-xl border border-outline bg-surface pr-10 pl-10 font-mono text-sm tabular-nums text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
                            />
                            <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 font-mono text-xs text-on-surface-variant">
                              kg
                            </span>
                          </div>
                          <p className="mt-1 font-body text-[11px] text-on-surface-variant">
                            Utilisé pour ton score de force relative
                          </p>
                        </div>

                        <div>
                          <label className="mb-1.5 block font-label text-xs font-semibold text-on-surface-variant">
                            Niveau d&apos;expérience
                          </label>
                          <div className="grid grid-cols-3 gap-1.5">
                            {EXPERIENCE_LEVELS.map((lvl) => (
                              <button
                                key={lvl}
                                type="button"
                                onClick={() => setExperienceLevel(lvl)}
                                className={`h-11 rounded-xl border px-1.5 font-label text-xs font-semibold transition-colors ${
                                  experienceLevel === lvl
                                    ? 'border-primary bg-primary-container text-on-primary-container'
                                    : 'border-outline bg-surface text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
                                }`}
                              >
                                {lvl}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Main Goal */}
                      <div>
                        <label className="mb-1.5 block font-label text-xs font-semibold text-on-surface-variant">
                          Objectif principal
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          {MAIN_GOALS.map((goal) => {
                            const selected = mainGoal === goal.id;
                            return (
                              <button
                                key={goal.id}
                                type="button"
                                onClick={() => setMainGoal(goal.id)}
                                className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                                  selected
                                    ? 'border-primary bg-primary-container text-on-primary-container'
                                    : 'border-outline bg-surface text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
                                }`}
                              >
                                <span className="block font-label text-xs font-bold">
                                  {goal.label}
                                </span>
                                <span className="mt-0.5 block font-body text-[11px] opacity-80">
                                  {goal.hint}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Weekly Goal */}
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <label className="font-label text-xs font-semibold text-on-surface-variant">
                            Objectif hebdomadaire
                          </label>
                          <span className="font-mono text-xs font-bold tabular-nums text-primary">
                            {weeklyGoal} séances / sem
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1.5">
                          {[2, 3, 4, 5, 6].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() => setWeeklyGoal(n)}
                              className={`h-10 rounded-xl border font-mono text-sm font-bold tabular-nums transition-colors ${
                                weeklyGoal === n
                                  ? 'border-primary bg-primary-container text-on-primary-container'
                                  : 'border-outline bg-surface text-on-surface-variant hover:border-outline-variant hover:text-on-surface'
                              }`}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Navigation */}
                      <div className="flex items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setRegStep(1);
                          }}
                          className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-outline bg-surface px-4 font-label text-sm font-semibold text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface"
                        >
                          <ArrowLeft className="h-4 w-4" />
                          <span>Retour</span>
                        </button>
                        <button
                          type="submit"
                          className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-[0.99]"
                        >
                          <span>Continuer</span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </form>
                  )}

                  {/* STEP 3 — CHARTES, CONFIDENTIALITÉ & PRÉFÉRENCES (RGPD) */}
                  {regStep === 3 && (
                    <form onSubmit={handleRegisterSubmit} className="space-y-4">
                      <div>
                        <h2 className="font-headline text-xl font-extrabold tracking-tight text-on-surface">
                          Étape 3 — Chartes &amp; Préférences
                        </h2>
                        <p className="mt-1 font-body text-xs text-on-surface-variant">
                          Vos données vous appartiennent. Choisissez librement vos préférences.
                        </p>
                      </div>

                      {/* Mandatory CGU / RGPD Box */}
                      <div
                        className={`rounded-xl border p-3.5 transition-colors ${
                          termsAccepted
                            ? 'border-secondary/50 bg-secondary-container/40'
                            : 'border-outline bg-surface'
                        }`}
                      >
                        <label className="flex cursor-pointer items-start gap-3 select-none">
                          <input
                            type="checkbox"
                            checked={termsAccepted}
                            onChange={(e) => {
                              setTermsAccepted(e.target.checked);
                              if (e.target.checked) setError(null);
                            }}
                            className="mt-0.5 h-4 w-4 shrink-0 rounded border-outline-variant bg-surface-container accent-primary"
                          />
                          <span className="font-body text-xs leading-relaxed text-on-surface">
                            J&apos;accepte les{' '}
                            <strong className="font-semibold">
                              Conditions Générales d&apos;Utilisation (CGU)
                            </strong>{' '}
                            et la{' '}
                            <strong className="font-semibold">
                              Politique de Confidentialité (RGPD)
                            </strong>
                            .{' '}
                            <span className="font-mono text-[10px] font-bold text-primary uppercase">
                              Requis
                            </span>
                          </span>
                        </label>
                        <div className="mt-2.5 flex items-center justify-between border-t border-outline pt-2.5 pl-7">
                          <span className="font-body text-[11px] text-on-surface-variant">
                            Export JSON &amp; suppression du compte à tout moment
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setLegalTab('cgu');
                              setShowLegalModal(true);
                            }}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-outline-variant bg-surface-container-high px-2.5 py-1 font-label text-[11px] font-semibold text-primary transition-colors hover:border-primary"
                          >
                            <FileText className="h-3 w-3" />
                            <span>Lire les chartes</span>
                          </button>
                        </div>
                      </div>

                      {/* 3 Honest Opt-In Preference Switches */}
                      <div className="space-y-2.5">
                        <p className="font-label text-[11px] font-bold tracking-wider text-on-surface-variant uppercase">
                          Préférences (modifiables à tout moment)
                        </p>

                        {/* 1. Email Notifications */}
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-outline bg-surface p-3.5">
                          <div className="flex items-start gap-3">
                            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-outline bg-surface-container-high text-primary">
                              <Bell className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="font-label text-xs font-bold text-on-surface">
                                Notifications par email
                              </p>
                              <p className="mt-0.5 font-body text-[11px] text-on-surface-variant">
                                Rappels de séances &amp; résumés hebdomadaires
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={emailNotifications}
                            aria-label="Notifications par email"
                            onClick={() => setEmailNotifications((prev) => !prev)}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                              emailNotifications
                                ? 'border-primary bg-primary'
                                : 'border-outline-variant bg-surface-container-high'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full transition-transform ${
                                emailNotifications
                                  ? 'translate-x-5.5 bg-on-primary'
                                  : 'translate-x-1 bg-on-surface-variant'
                              }`}
                            />
                          </button>
                        </div>

                        {/* 2. Marketing Opt-In (default false) */}
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-outline bg-surface p-3.5">
                          <div className="flex items-start gap-3">
                            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-outline bg-surface-container-high text-on-surface-variant">
                              <Sparkles className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="font-label text-xs font-bold text-on-surface">
                                Actualités &amp; offres C28 (zéro spam)
                              </p>
                              <p className="mt-0.5 font-body text-[11px] text-on-surface-variant">
                                Nouveautés produit et offres exclusives, désinscription en 1 clic
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={marketingOptIn}
                            aria-label="Actualités et offres C28"
                            onClick={() => setMarketingOptIn((prev) => !prev)}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                              marketingOptIn
                                ? 'border-primary bg-primary'
                                : 'border-outline-variant bg-surface-container-high'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full transition-transform ${
                                marketingOptIn
                                  ? 'translate-x-5.5 bg-on-primary'
                                  : 'translate-x-1 bg-on-surface-variant'
                              }`}
                            />
                          </button>
                        </div>

                        {/* 3. Community Leaderboard */}
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-outline bg-surface p-3.5">
                          <div className="flex items-start gap-3">
                            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-outline bg-surface-container-high text-secondary">
                              <Trophy className="h-4 w-4" />
                            </div>
                            <div>
                              <p className="font-label text-xs font-bold text-on-surface">
                                Classement communautaire
                              </p>
                              <p className="mt-0.5 font-body text-[11px] text-on-surface-variant">
                                Apparaître dans le classement Bronze → Maître
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={leaderboardOptIn}
                            aria-label="Classement communautaire"
                            onClick={() => setLeaderboardOptIn((prev) => !prev)}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                              leaderboardOptIn
                                ? 'border-secondary bg-secondary'
                                : 'border-outline-variant bg-surface-container-high'
                            }`}
                          >
                            <span
                              className={`inline-block h-4 w-4 rounded-full transition-transform ${
                                leaderboardOptIn
                                  ? 'translate-x-5.5 bg-on-secondary'
                                  : 'translate-x-1 bg-on-surface-variant'
                              }`}
                            />
                          </button>
                        </div>
                      </div>

                      {/* Navigation */}
                      <div className="flex items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setError(null);
                            setRegStep(2);
                          }}
                          className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-xl border border-outline bg-surface px-4 font-label text-sm font-semibold text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface"
                        >
                          <ArrowLeft className="h-4 w-4" />
                          <span>Retour</span>
                        </button>
                        <button
                          type="submit"
                          disabled={busy || !termsAccepted}
                          className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <span>
                            {busy ? 'Création du compte…' : 'Créer mon espace HomeGym'}
                          </span>
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* ===================== FORGOT PASSWORD 2-STEP FLOW ===================== */}
              {mode === 'forgot' && (
                <div>
                  <div className="mb-5 flex items-center justify-between border-b border-outline pb-3.5">
                    <div>
                      <h2 className="font-headline text-lg font-extrabold tracking-tight text-on-surface">
                        Réinitialiser le mot de passe
                      </h2>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-on-surface-variant">
                        Étape {resetStep} / 2
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                        setInfoMessage(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-outline bg-surface px-3 py-1.5 font-label text-xs font-semibold text-on-surface-variant transition-colors hover:border-outline-variant hover:text-on-surface"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      <span>Connexion</span>
                    </button>
                  </div>

                  {resetStep === 1 ? (
                    <form onSubmit={handleRequestReset} className="space-y-4">
                      <div>
                        <label className="mb-1.5 block font-label text-xs font-semibold text-on-surface-variant">
                          Adresse email du compte
                        </label>
                        <div className="relative">
                          <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                          <input
                            required
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="vous@exemple.fr"
                            className="h-11 w-full rounded-xl border border-outline bg-surface pr-3.5 pl-10 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-[0.99] disabled:opacity-50"
                      >
                        <span>
                          {busy
                            ? 'Génération du code…'
                            : 'Générer un code de réinitialisation'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleConfirmReset} className="space-y-4">
                      {devResetToken && (
                        <div className="rounded-xl border border-primary/40 bg-primary-container px-3.5 py-2.5 text-xs text-on-primary-container">
                          <span className="block font-label font-semibold">
                            Code généré (mode auto-hébergé) :
                          </span>
                          <span className="mt-1 block font-mono text-sm font-bold tracking-wider">
                            {devResetToken}
                          </span>
                        </div>
                      )}

                      <div>
                        <label className="mb-1.5 block font-label text-xs font-semibold text-on-surface-variant">
                          Code de réinitialisation
                        </label>
                        <div className="relative">
                          <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                          <input
                            required
                            value={resetToken}
                            onChange={(e) => setResetToken(e.target.value)}
                            placeholder="Ex : C28R-1A2B3C4D"
                            className="h-11 w-full rounded-xl border border-outline bg-surface pr-3.5 pl-10 font-mono text-sm text-on-surface uppercase placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="mb-1.5 block font-label text-xs font-semibold text-on-surface-variant">
                          Nouveau mot de passe
                        </label>
                        <div className="relative">
                          <Lock className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                          <input
                            required
                            type={showNewPassword ? 'text' : 'password'}
                            minLength={6}
                            autoComplete="new-password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            placeholder="6 caractères minimum"
                            className="h-11 w-full rounded-xl border border-outline bg-surface pr-11 pl-10 text-sm text-on-surface placeholder:text-on-surface-variant/50 focus:border-primary focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPassword((prev) => !prev)}
                            aria-label={
                              showNewPassword
                                ? 'Masquer le nouveau mot de passe'
                                : 'Afficher le nouveau mot de passe'
                            }
                            className="absolute top-1/2 right-2.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-on-surface-variant transition-colors hover:bg-surface-container-high hover:text-on-surface"
                          >
                            {showNewPassword ? (
                              <EyeOff className="h-4 w-4" />
                            ) : (
                              <Eye className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={busy}
                        className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition-colors hover:bg-primary-70 active:scale-[0.99] disabled:opacity-50"
                      >
                        <span>
                          {busy ? 'Validation en cours…' : 'Valider le nouveau mot de passe'}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setResetStep(1);
                          setError(null);
                          setInfoMessage(null);
                        }}
                        className="w-full py-1 text-center font-label text-xs font-semibold text-on-surface-variant transition-colors hover:text-on-surface"
                      >
                        Renvoyer un nouveau code
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>

            {/* Subtle Footer Hint */}
            <div className="mt-6 border-t border-outline pt-4">
              <p className="text-center font-body text-[11px] text-on-surface-variant">
                {mode === 'register'
                  ? 'Personnalisez ensuite vos barres, haltères et disques dans les paramètres de votre HomeGym.'
                  : mode === 'forgot'
                    ? 'Le code de réinitialisation est valable 30 minutes et révoque automatiquement les sessions actives.'
                    : 'Gratuit à vie sur l’essentiel · Sans carte bancaire · Données exportables en JSON.'}
              </p>
            </div>
          </section>
        </div>
      </div>

      {/* ===================== INLINE CGU & RGPD MODAL ===================== */}
      {showLegalModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-surface/85 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-title"
        >
          <div className="flex max-h-[85dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-outline-variant bg-surface-container">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-outline px-5 py-4">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-secondary" />
                <h3
                  id="legal-modal-title"
                  className="font-headline text-base font-extrabold text-on-surface"
                >
                  Chartes &amp; Confidentialité C28
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                aria-label="Fermer"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-outline bg-surface text-on-surface-variant transition-colors hover:text-on-surface"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-2 gap-1.5 border-b border-outline bg-surface px-5 py-2.5">
              <button
                type="button"
                onClick={() => setLegalTab('cgu')}
                className={`rounded-lg py-2 font-label text-xs font-semibold transition-colors ${
                  legalTab === 'cgu'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Conditions Générales (CGU)
              </button>
              <button
                type="button"
                onClick={() => setLegalTab('rgpd')}
                className={`rounded-lg py-2 font-label text-xs font-semibold transition-colors ${
                  legalTab === 'rgpd'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Politique de Confidentialité (RGPD)
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 font-body text-xs leading-relaxed text-on-surface-variant">
              {legalTab === 'cgu' ? (
                <>
                  <div>
                    <h4 className="font-title text-sm font-bold text-on-surface">
                      1. Objet du service Mon HomeGym (C28)
                    </h4>
                    <p className="mt-1">
                      Mon HomeGym est une application de suivi d&apos;entraînement, de calcul de charges
                      (28 mm &amp; olympique) et d&apos;accompagnement sportif à domicile. Les
                      recommandations de charges, progressions ou réponses du Coach IA sont fournies à
                      titre indicatif et ne remplacent pas un avis médical ou un encadrement professionnel.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-title text-sm font-bold text-on-surface">
                      2. Sécurité du matériel et pratique sportive
                    </h4>
                    <p className="mt-1">
                      L&apos;utilisateur reste seul responsable de la vérification de son matériel
                      (barres, stop-disques, banc, charges maximales) et de l&apos;exécution sécuritaire
                      de ses exercices.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-title text-sm font-bold text-on-surface">
                      3. Compte &amp; usage loyal
                    </h4>
                    <p className="mt-1">
                      L&apos;accès de base est gratuit sans limitation de durée. L&apos;utilisateur
                      s&apos;engage à renseigner des performances sincères s&apos;il participe au
                      classement communautaire.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <h4 className="font-title text-sm font-bold text-on-surface">
                      1. Données collectées &amp; finalité
                    </h4>
                    <p className="mt-1">
                      Nous collectons uniquement les données nécessaires à votre entraînement : adresse
                      email, pseudo, mot de passe chiffré, profil athlète (poids corporel optionnel,
                      niveau, objectif) et journaux de séances. Aucune donnée n&apos;est vendue ni
                      partagée à des régies publicitaires.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-title text-sm font-bold text-on-surface">
                      2. Contrôle, consentement &amp; opt-in
                    </h4>
                    <p className="mt-1">
                      Les notifications email, actualités produit et la visibilité dans le classement
                      communautaire sont entièrement contrôlables depuis votre profil à tout moment.
                    </p>
                  </div>
                  <div>
                    <h4 className="font-title text-sm font-bold text-on-surface">
                      3. Vos droits RGPD (export &amp; suppression)
                    </h4>
                    <p className="mt-1">
                      Conformément au Règlement Général sur la Protection des Données, vous pouvez
                      exporter l&apos;intégralité de vos données au format JSON ou supprimer
                      définitivement votre compte et toutes ses données associées en un clic depuis
                      votre profil.
                    </p>
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-end gap-2.5 border-t border-outline px-5 py-3.5">
              <button
                type="button"
                onClick={() => setShowLegalModal(false)}
                className="rounded-xl border border-outline bg-surface px-4 py-2 font-label text-xs font-semibold text-on-surface-variant transition-colors hover:text-on-surface"
              >
                Fermer
              </button>
              <button
                type="button"
                onClick={() => {
                  setTermsAccepted(true);
                  setError(null);
                  setShowLegalModal(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 font-label text-xs font-semibold text-on-primary transition-colors hover:bg-primary-70"
              >
                <Check className="h-3.5 w-3.5" />
                <span>J&apos;ai lu et j&apos;accepte</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
