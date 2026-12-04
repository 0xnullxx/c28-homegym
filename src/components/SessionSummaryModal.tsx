import React, { useState } from 'react';
import { Check, Clock, Copy, Dumbbell, Flame, Layers, Timer, Trophy, X } from 'lucide-react';
import { formatDuration, formatNumberFr, formatRestShort } from '../lib/format';

export interface SessionSummaryData {
  workoutName: string;
  durationSeconds: number;
  totalTonnage: number;
  setsCount: number;
  avgRestSeconds: number;
  pointsEstimate: number;
}

interface SessionSummaryModalProps {
  summary: SessionSummaryData;
  onClose: () => void;
}

export const SessionSummaryModal: React.FC<SessionSummaryModalProps> = ({ summary, onClose }) => {
  const [copied, setCopied] = useState(false);

  const handleCopySummary = async () => {
    const tonnageLabel = `${formatNumberFr(Math.round(summary.totalTonnage))} kg`;
    const lines = [
      `🔥 Séance terminée — ${summary.workoutName}`,
      `⏱ Durée : ${formatDuration(summary.durationSeconds)}`,
      `🏋️ Tonnage total : ${tonnageLabel}`,
      `📊 Séries validées : ${summary.setsCount}`,
      `⏳ Repos moyen : ${formatRestShort(summary.avgRestSeconds)}`,
      `🏆 +${summary.pointsEstimate} pts de régularité sur Mon HomeGym`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback for non-HTTPS or restricted clipboard environments
      const textarea = document.createElement('textarea');
      textarea.value = lines.join('\n');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Résumé de la séance"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-4 sm:items-center"
    >
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-outline bg-surface-container p-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-primary/40 bg-primary-container text-primary">
              <Trophy className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 font-label text-[11px] font-bold tracking-wider text-primary uppercase">
                <Flame className="h-3.5 w-3.5" />
                Séance terminée
              </div>
              <h3 className="truncate font-headline text-lg font-bold text-on-surface">
                {summary.workoutName}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="rounded-lg p-1 text-on-surface-variant transition hover:text-on-surface"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 4 KPI Tiles */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl border border-outline bg-surface-container-high p-3">
            <div className="flex items-center gap-1.5 font-label text-[11px] font-semibold text-on-surface-variant uppercase">
              <Clock className="h-3.5 w-3.5 text-primary" />
              Durée
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-on-surface tabular-nums">
              {formatDuration(summary.durationSeconds)}
            </div>
          </div>

          <div className="rounded-xl border border-outline bg-surface-container-high p-3">
            <div className="flex items-center gap-1.5 font-label text-[11px] font-semibold text-on-surface-variant uppercase">
              <Dumbbell className="h-3.5 w-3.5 text-secondary" />
              Tonnage
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-primary tabular-nums">
              {formatNumberFr(Math.round(summary.totalTonnage))} kg
            </div>
          </div>

          <div className="rounded-xl border border-outline bg-surface-container-high p-3">
            <div className="flex items-center gap-1.5 font-label text-[11px] font-semibold text-on-surface-variant uppercase">
              <Layers className="h-3.5 w-3.5 text-secondary" />
              Séries
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-on-surface tabular-nums">
              {summary.setsCount}
            </div>
          </div>

          <div className="rounded-xl border border-outline bg-surface-container-high p-3">
            <div className="flex items-center gap-1.5 font-label text-[11px] font-semibold text-on-surface-variant uppercase">
              <Timer className="h-3.5 w-3.5 text-primary" />
              Repos moy.
            </div>
            <div className="mt-1 font-mono text-xl font-bold text-on-surface tabular-nums">
              {formatRestShort(summary.avgRestSeconds)}
            </div>
          </div>
        </div>

        {/* Points Banner */}
        <div className="flex items-center justify-center gap-2 rounded-xl border border-secondary/40 bg-secondary-container px-3.5 py-2.5 text-center">
          <Flame className="h-4 w-4 shrink-0 text-secondary" />
          <span className="font-label text-xs font-bold text-on-secondary-container">
            +{summary.pointsEstimate} pts de régularité gagnés !
          </span>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-outline-variant bg-surface-container-high px-4 font-label text-sm font-semibold text-on-surface transition hover:border-primary active:scale-95"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-secondary" />
                <span className="text-secondary">Copié !</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-primary" />
                <span>Copier le résumé (partage)</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 font-label text-sm font-semibold text-on-primary transition hover:bg-primary-70 active:scale-95"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
