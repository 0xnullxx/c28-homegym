import React, { useEffect, useState } from 'react';
import { KeyRound, Link2, LogOut, MessageSquare, Save, Shield, Trash2, UserCheck } from 'lucide-react';
import type { BillingStatus, MyCoachInfo, UserProfile } from '../types';
import { api } from '../lib/api';
import { formatDateFr } from '../lib/format';

interface ProfileViewProps {
  user: UserProfile;
  billingStatus?: BillingStatus | null;
  onOpenBilling?: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onLoggedOut: () => void;
}

const AVATAR_COLORS = ['#F97316', '#10B981', '#3B82F6', '#A855F7', '#EF4444', '#F59E0B'];
const LEVELS = ['Débutant', 'Intermédiaire', 'Avancé'];
const MAIN_GOALS = ['Prise de muscle', 'Force', 'Perte de gras', 'Forme & Explosivité'];

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  billingStatus,
  onOpenBilling,
  onUserUpdated,
  onLoggedOut,
}) => {
  const [username, setUsername] = useState(user.username);
  const [email, setEmail] = useState(user.email);
  const [weeklyGoal, setWeeklyGoal] = useState(user.weekly_goal);
  const [bodyWeight, setBodyWeight] = useState(user.body_weight != null ? String(user.body_weight) : '');
  const [level, setLevel] = useState(user.experience_level || 'Intermédiaire');
  const [mainGoal, setMainGoal] = useState(user.main_goal || 'Prise de muscle');
  const [avatarColor, setAvatarColor] = useState(user.avatar_color || '#F97316');
  const [emailNotifications, setEmailNotifications] = useState(user.email_notifications !== 0);
  const [marketingOptIn, setMarketingOptIn] = useState(user.marketing_opt_in === 1);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [coachCodeInput, setCoachCodeInput] = useState('');
  const [coachStatusMsg, setCoachStatusMsg] = useState<string | null>(null);
  const [coachErrorMsg, setCoachErrorMsg] = useState<string | null>(null);
  const [myCoach, setMyCoach] = useState<MyCoachInfo | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .getMyCoach()
      .then(setMyCoach)
      .catch(() => {});
  }, []);

  const handleJoinCoach = async (e: React.FormEvent) => {
    e.preventDefault();
    setCoachErrorMsg(null);
    setCoachStatusMsg(null);
    if (!coachCodeInput.trim()) {
      setCoachErrorMsg('Veuillez saisir le code fourni par votre coach.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.joinCoach(coachCodeInput.trim());
      setCoachCodeInput('');
      const refreshed = await api.getMyCoach();
      setMyCoach(refreshed);
      setCoachStatusMsg(`Rattaché au coach ${res.coach_name} !`);
    } catch (err) {
      setCoachErrorMsg(err instanceof Error ? err.message : 'Code coach invalide');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutAll = async () => {
    if (!window.confirm('Déconnecter toutes vos sessions actives sur tous vos appareils ?')) return;
    await api.logoutAll();
    onLoggedOut();
  };

  const showToast = (msg: string, isError = false) => {
    if (isError) {
      setErrorMsg(msg);
      setStatusMsg(null);
    } else {
      setStatusMsg(msg);
      setErrorMsg(null);
    }
    window.setTimeout(() => {
      setStatusMsg(null);
      setErrorMsg(null);
    }, 3500);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { user: updated } = await api.updateProfile({
        username,
        email,
        weekly_goal: weeklyGoal,
        body_weight: bodyWeight.trim() ? parseFloat(bodyWeight) : null,
        experience_level: level,
        main_goal: mainGoal,
        avatar_color: avatarColor,
        email_notifications: emailNotifications ? 1 : 0,
        marketing_opt_in: marketingOptIn ? 1 : 0,
      });
      onUserUpdated(updated);
      showToast('Profil mis à jour avec succès.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur', true);
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      showToast('Mot de passe modifié.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur', true);
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await api.logout();
    onLoggedOut();
  };

  const handleDeleteAccount = async () => {
    if (
      !window.confirm(
        'Supprimer définitivement votre compte et toutes vos séances, statistiques et données matérielles ?'
      )
    ) {
      return;
    }
    await api.deleteAccount();
    onLoggedOut();
  };

  const initials = (username || user.username || '?')
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex flex-col gap-4 pb-6">
      {statusMsg && (
        <div className="rounded-xl border border-secondary/40 bg-secondary-container px-4 py-3 text-xs font-semibold text-on-secondary-container">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-error/40 bg-error-container px-4 py-3 text-xs font-semibold text-on-error-container">
          {errorMsg}
        </div>
      )}

      {/* Profile Identity Card */}
      <form
        onSubmit={handleSaveProfile}
        className="flex flex-col gap-4 rounded-2xl border border-outline bg-surface-container p-4"
      >
        <div className="flex items-center gap-3.5">
          <div
            style={{ backgroundColor: avatarColor }}
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl font-headline text-xl font-extrabold text-on-primary"
          >
            {initials}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate font-headline text-lg font-bold text-on-surface">{user.username}</h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary-container px-2 py-0.5 font-label text-[10px] font-bold text-on-primary-container uppercase">
                <Shield className="h-3 w-3" />
                {user.role === 'admin' ? 'Admin' : user.role === 'coach' ? 'Coach' : 'Athlète'}
              </span>
            </div>
            <p className="truncate font-body text-xs text-on-surface-variant">{user.email}</p>
            <div className="mt-1.5 flex items-center gap-1.5">
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Couleur ${c}`}
                  onClick={() => setAvatarColor(c)}
                  style={{ backgroundColor: c }}
                  className={`h-5 w-5 rounded-full transition ${
                    avatarColor === c ? 'ring-2 ring-on-surface ring-offset-2 ring-offset-surface-container' : ''
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-3 border-t border-outline pt-3">
          <div>
            <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
              Pseudo / Prénom
            </label>
            <input
              required
              minLength={2}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="h-11 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-on-surface focus:border-primary focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
              Adresse email
            </label>
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-on-surface focus:border-primary focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                Poids corporel (kg)
              </label>
              <input
                type="number"
                step="0.1"
                min="30"
                max="250"
                placeholder="Ex: 75"
                value={bodyWeight}
                onChange={(e) => setBodyWeight(e.target.value)}
                className="h-11 w-full rounded-xl border border-outline bg-surface px-3 font-mono text-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
                Objectif / semaine
              </label>
              <select
                value={weeklyGoal}
                onChange={(e) => setWeeklyGoal(parseInt(e.target.value, 10) || 3)}
                className="h-11 w-full rounded-xl border border-outline bg-surface px-3 font-mono text-sm text-on-surface focus:border-primary focus:outline-none"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <option key={n} value={n}>
                    {n} séances / sem
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
              Niveau
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {LEVELS.map((lv) => (
                <button
                  key={lv}
                  type="button"
                  onClick={() => setLevel(lv)}
                  className={`min-h-[40px] rounded-xl border font-label text-xs font-semibold transition ${
                    level === lv
                      ? 'border-primary bg-primary-container text-on-primary-container'
                      : 'border-outline bg-surface text-on-surface-variant'
                  }`}
                >
                  {lv}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block font-label text-xs font-semibold text-on-surface-variant">
              Objectif principal
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {MAIN_GOALS.map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setMainGoal(g)}
                  className={`min-h-[38px] rounded-xl border font-label text-xs font-semibold transition ${
                    mainGoal === g
                      ? 'border-primary bg-primary-container text-on-primary-container'
                      : 'border-outline bg-surface text-on-surface-variant'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-outline pt-3">
            <label className="block font-label text-xs font-semibold text-on-surface-variant">
              Préférences emails &amp; confidentialité (anti-spam)
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-outline bg-surface px-3 py-2.5 text-xs">
              <div>
                <div className="font-semibold text-on-surface">Notifications par email</div>
                <div className="text-[11px] text-on-surface-variant">Rappels de séances &amp; résumés hebdo</div>
              </div>
              <input
                type="checkbox"
                checked={emailNotifications}
                onChange={(e) => setEmailNotifications(e.target.checked)}
                className="h-4 w-4 rounded border-outline bg-surface-container text-primary"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-outline bg-surface px-3 py-2.5 text-xs">
              <div>
                <div className="font-semibold text-on-surface">Offres &amp; nouveautés C28 (zéro spam)</div>
                <div className="text-[11px] text-on-surface-variant">Désactivable en 1 clic à tout moment</div>
              </div>
              <input
                type="checkbox"
                checked={marketingOptIn}
                onChange={(e) => setMarketingOptIn(e.target.checked)}
                className="h-4 w-4 rounded border-outline bg-surface-container text-primary"
              />
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          Enregistrer mon profil
        </button>
      </form>

      {/* Plan & Abonnement Card */}
      {onOpenBilling && (
        <section className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-primary-container/30 p-4">
          <div className="min-w-0">
            <div className="font-label text-[11px] font-semibold text-on-primary-container uppercase">
              Abonnement actuel
            </div>
            <div className="font-headline text-base font-bold text-on-surface">
              {billingStatus?.plan_label || (user.plan === 'pro' ? 'Athlète Pro' : user.plan === 'coach_pro' ? 'Coach Pro' : 'Gratuit')}
            </div>
            {billingStatus?.limits?.max_workouts !== null && billingStatus?.limits?.max_workouts !== undefined && (
              <div className="mt-0.5 font-mono text-[11px] text-on-surface-variant">
                Séances : {billingStatus.usage?.workouts_count ?? 0}/{billingStatus.limits.max_workouts} · Coach IA : {billingStatus.ai_quota.used}/{billingStatus.ai_quota.limit}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenBilling}
            className="shrink-0 rounded-xl bg-primary px-3.5 py-2 font-label text-xs font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95"
          >
            Gérer mon plan
          </button>
        </section>
      )}

      {/* Mon Coach (Join via Coach Code + Consignes) */}
      <section className="flex flex-col gap-3 rounded-2xl border border-outline bg-surface-container p-4">
        <h3 className="flex items-center gap-2 font-headline text-sm font-bold tracking-wider text-primary uppercase">
          <Link2 className="h-4 w-4" />
          Mon Coach sportif
        </h3>

        {coachStatusMsg && (
          <div className="rounded-xl border border-secondary/40 bg-secondary-container px-3 py-2 text-xs font-semibold text-on-secondary-container">
            {coachStatusMsg}
          </div>
        )}
        {coachErrorMsg && (
          <div className="rounded-xl border border-error/40 bg-error-container px-3 py-2 text-xs font-semibold text-on-error-container">
            {coachErrorMsg}
          </div>
        )}

        {myCoach?.coach ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between rounded-xl border border-secondary/30 bg-secondary-container/40 p-3">
              <div>
                <div className="font-title text-sm font-semibold text-on-surface">{myCoach.coach.username}</div>
                <div className="font-mono text-[11px] text-on-secondary-container">
                  Code : {myCoach.coach.coach_code}
                </div>
              </div>
              <span className="rounded-full bg-secondary px-2.5 py-1 font-label text-[11px] font-bold text-on-secondary">
                Suivi actif
              </span>
            </div>

            {myCoach.feedback.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 font-label text-xs font-semibold text-on-surface-variant">
                  <MessageSquare className="h-3.5 w-3.5 text-primary" />
                  Dernières consignes de votre coach
                </div>
                {myCoach.feedback.map((fb) => (
                  <div key={fb.id} className="rounded-xl border border-outline bg-surface p-3 text-xs">
                    <p className="text-on-surface">{fb.message}</p>
                    <span className="mt-1 block font-mono text-[10px] text-on-surface-variant">
                      {formatDateFr(fb.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleJoinCoach} className="flex gap-2">
            <input
              value={coachCodeInput}
              onChange={(e) => setCoachCodeInput(e.target.value)}
              placeholder="Code coach (ex: C28-01A4F)"
              className="h-11 flex-1 rounded-xl border border-outline bg-surface px-3 font-mono text-sm text-on-surface uppercase focus:border-primary focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-primary px-4 font-label text-xs font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95"
            >
              Rejoindre
            </button>
          </form>
        )}
      </section>

      {/* Change Password Card */}
      <form
        onSubmit={handleChangePassword}
        className="flex flex-col gap-3 rounded-2xl border border-outline bg-surface-container p-4"
      >
        <h3 className="flex items-center gap-2 font-headline text-sm font-bold tracking-wider text-primary uppercase">
          <KeyRound className="h-4 w-4" />
          Sécurité &amp; Mot de passe
        </h3>

        <input
          required
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          placeholder="Mot de passe actuel"
          className="h-11 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-on-surface focus:border-primary focus:outline-none"
        />
        <input
          required
          type="password"
          minLength={6}
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Nouveau mot de passe (6 car. min)"
          className="h-11 w-full rounded-xl border border-outline bg-surface px-3 text-sm text-on-surface focus:border-primary focus:outline-none"
        />

        <button
          type="submit"
          disabled={busy}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-outline bg-surface-container-high px-4 font-label text-xs font-semibold text-on-surface transition hover:border-primary active:scale-95"
        >
          <UserCheck className="h-4 w-4 text-primary" />
          Mettre à jour le mot de passe
        </button>
      </form>

      {/* Session & Account Actions */}
      <section className="flex flex-col gap-2.5 rounded-2xl border border-outline bg-surface-container p-4">
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-outline bg-surface-container-high px-4 font-label text-sm font-semibold text-on-surface transition hover:border-outline-variant active:scale-95"
        >
          <LogOut className="h-4 w-4 text-primary" />
          Se déconnecter
        </button>

        <button
          type="button"
          onClick={handleLogoutAll}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-outline bg-surface px-4 font-label text-xs font-semibold text-on-surface-variant transition hover:border-primary hover:text-on-surface active:scale-95"
        >
          <Shield className="h-4 w-4 text-primary" />
          Déconnecter tous mes appareils
        </button>

        <button
          type="button"
          onClick={handleDeleteAccount}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-error/40 bg-error-container px-4 font-label text-xs font-semibold text-on-error-container active:scale-95"
        >
          <Trash2 className="h-4 w-4" />
          Supprimer mon compte
        </button>
      </section>
    </div>
  );
};
