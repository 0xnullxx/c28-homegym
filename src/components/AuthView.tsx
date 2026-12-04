import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, KeyRound, Lock, Mail, User } from 'lucide-react';
import type { UserProfile } from '../types';
import { api } from '../lib/api';

interface AuthViewProps {
  onAuthenticated: (user: UserProfile) => void;
  initialMode?: 'login' | 'register';
  onBackToLanding?: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  onAuthenticated,
  initialMode = 'login',
  onBackToLanding,
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [weeklyGoal, setWeeklyGoal] = useState(3);
  const [rememberMe, setRememberMe] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // 2-step password reset state
  const [resetStep, setResetStep] = useState<1 | 2>(1);
  const [resetToken, setResetToken] = useState('');
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setInfoMessage(null);
  }, [initialMode]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      if (mode === 'register') {
        const { user } = await api.register({
          email,
          username,
          password,
          weekly_goal: weeklyGoal,
        });
        onAuthenticated(user);
      } else if (mode === 'login') {
        const { user } = await api.login({ email, password, remember_me: rememberMe });
        onAuthenticated(user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue');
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
      const res = await api.forgotPassword(email);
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
      await api.resetPasswordWithToken(resetToken, newPassword);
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
    <div className="flex min-h-dvh flex-col items-center justify-center bg-surface px-4 py-10 text-on-surface">
      <div className="w-full max-w-sm space-y-6">
        {onBackToLanding && (
          <div>
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-label text-xs font-semibold text-on-surface-variant transition-colors hover:text-on-surface"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Retour à l&apos;accueil</span>
            </button>
          </div>
        )}

        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 h-16 w-16 overflow-hidden rounded-2xl bg-primary">
            <img
              src="/icons/logo.webp"
              alt="Logo C28"
              className="h-full w-full scale-[1.56] object-cover"
            />
          </div>
          <h1 className="font-headline text-2xl font-extrabold tracking-tight text-on-surface">
            Mon HomeGym
          </h1>
          <p className="mt-1 font-body text-sm text-on-surface-variant">
            C28 · Suivi musculation, charges 28 mm &amp; double progression
          </p>
        </div>

        {/* Auth Card */}
        <div className="rounded-2xl border border-outline bg-surface-container p-5">
          {mode !== 'forgot' ? (
            <>
              {/* Segmented Mode Switch */}
              <div className="mb-5 grid grid-cols-2 gap-1.5 rounded-xl border border-outline bg-surface p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={`min-h-[40px] rounded-lg font-label text-xs font-semibold transition-colors ${
                    mode === 'login'
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Connexion
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                    setInfoMessage(null);
                  }}
                  className={`min-h-[40px] rounded-lg font-label text-xs font-semibold transition-colors ${
                    mode === 'register'
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  Créer un compte
                </button>
              </div>

              {error && (
                <div className="mb-4 rounded-xl border border-error/40 bg-error-container px-3.5 py-2.5 text-xs font-semibold text-on-error-container">
                  {error}
                </div>
              )}

              {infoMessage && (
                <div className="mb-4 flex items-start gap-2 rounded-xl border border-secondary/40 bg-secondary-container px-3.5 py-2.5 text-xs font-semibold text-on-secondary-container">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{infoMessage}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <div>
                    <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                      Pseudo / Prénom
                    </label>
                    <div className="relative">
                      <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                      <input
                        required
                        minLength={2}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Ex: Alex"
                        className="h-11 w-full rounded-xl border border-outline bg-surface pr-3 pl-9 text-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                    Adresse email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="vous@exemple.fr"
                      className="h-11 w-full rounded-xl border border-outline bg-surface pr-3 pl-9 text-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                    Mot de passe
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                    <input
                      required
                      type="password"
                      minLength={6}
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="6 caractères minimum"
                      className="h-11 w-full rounded-xl border border-outline bg-surface pr-3 pl-9 text-sm text-on-surface focus:border-primary focus:outline-none"
                    />
                  </div>
                  {mode === 'login' && (
                    <div className="mt-1.5 flex justify-end">
                      <button
                        type="button"
                        onClick={openForgotMode}
                        className="font-label text-xs font-semibold text-primary transition-colors hover:underline"
                      >
                        Mot de passe oublié ?
                      </button>
                    </div>
                  )}
                </div>

                {mode === 'login' && (
                  <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs text-on-surface-variant select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-4 w-4 rounded border-outline bg-surface text-primary focus:ring-primary"
                    />
                    <span>Rester connecté (30 jours sur athlète · 4h admin · 24h coach)</span>
                  </label>
                )}

                {mode === 'register' && (
                  <div>
                    <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                      Objectif séances / semaine
                    </label>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[2, 3, 4, 5, 6].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setWeeklyGoal(n)}
                          className={`h-10 rounded-xl border font-mono text-sm font-bold tabular-nums transition ${
                            weeklyGoal === n
                              ? 'border-primary bg-primary-container text-on-primary-container'
                              : 'border-outline bg-surface text-on-surface-variant'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="mt-2 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95 disabled:opacity-50"
                >
                  <span>{mode === 'register' ? 'Créer mon espace HomeGym' : 'Se connecter'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </>
          ) : (
            <div>
              <div className="mb-4 flex items-center justify-between border-b border-outline pb-3">
                <div>
                  <h2 className="font-headline text-base font-bold text-on-surface">
                    Réinitialiser le mot de passe
                  </h2>
                  <p className="font-mono text-[11px] text-on-surface-variant">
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
                  className="inline-flex items-center gap-1 rounded-lg border border-outline bg-surface px-2.5 py-1 font-label text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Connexion</span>
                </button>
              </div>

              {error && (
                <div className="mb-4 rounded-xl border border-error/40 bg-error-container px-3.5 py-2.5 text-xs font-semibold text-on-error-container">
                  {error}
                </div>
              )}

              {infoMessage && (
                <div className="mb-4 rounded-xl border border-secondary/40 bg-secondary-container px-3.5 py-2.5 text-xs font-semibold text-on-secondary-container">
                  {infoMessage}
                </div>
              )}

              {resetStep === 1 ? (
                <form onSubmit={handleRequestReset} className="space-y-3.5">
                  <div>
                    <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                      Adresse email du compte
                    </label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                      <input
                        required
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="vous@exemple.fr"
                        className="h-11 w-full rounded-xl border border-outline bg-surface pr-3 pl-9 text-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95 disabled:opacity-50"
                  >
                    <span>Générer un code de réinitialisation</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-3.5">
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
                    <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                      Code de réinitialisation
                    </label>
                    <div className="relative">
                      <KeyRound className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                      <input
                        required
                        value={resetToken}
                        onChange={(e) => setResetToken(e.target.value)}
                        placeholder="Ex: C28R-1A2B3C4D"
                        className="h-11 w-full rounded-xl border border-outline bg-surface pr-3 pl-9 font-mono text-sm text-on-surface uppercase focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                      Nouveau mot de passe
                    </label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-on-surface-variant" />
                      <input
                        required
                        type="password"
                        minLength={6}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="6 caractères minimum"
                        className="h-11 w-full rounded-xl border border-outline bg-surface pr-3 pl-9 text-sm text-on-surface focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95 disabled:opacity-50"
                  >
                    <span>Valider le nouveau mot de passe</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setResetStep(1);
                      setError(null);
                      setInfoMessage(null);
                    }}
                    className="w-full py-1 text-center font-label text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                  >
                    Renvoyer un nouveau code
                  </button>
                </form>
              )}
            </div>
          )}
        </div>

        <p className="text-center font-body text-xs text-on-surface-variant">
          {mode === 'register'
            ? 'Créez vos propres séances sur mesure et personnalisez votre matériel dans les paramètres.'
            : mode === 'forgot'
              ? 'Le code de réinitialisation est valable 30 minutes et révoque les sessions actives.'
              : 'Chaque compte dispose de son propre matériel, historique et suivi de progression.'}
        </p>
      </div>
    </div>
  );
};
