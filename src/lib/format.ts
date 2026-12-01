export function formatNumberFr(value: number, decimals?: number): string {
  if (decimals !== undefined) {
    return value.toFixed(decimals).replace('.', ',');
  }
  return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '').replace('.', ',');
}

export function formatKg(value: number): string {
  return `${formatNumberFr(value)} kg`;
}

export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatRestShort(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) return '—';
  const s = Math.round(seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m === 0) return `${r}s`;
  if (r === 0) return `${m}m`;
  return `${m}m${String(r).padStart(2, '0')}s`;
}

export function formatDateFr(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function equipmentLabel(type: string): string {
  switch (type) {
    case 'barbell':
      return 'Barre 155 cm';
    case 'dumbbell_1':
      return '1 Haltère';
    case 'dumbbell_2':
      return '2 Haltères';
    case 'kettlebell':
      return 'Kettlebell';
    case 'plate':
      return 'Disque libre';
    default:
      return type;
  }
}
