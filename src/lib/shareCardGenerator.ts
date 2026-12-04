export type ShareCardFormat = 'story' | 'square';

export interface ShareCardPR {
  exerciseName: string;
  value: string;
}

export interface ShareCardData {
  workoutName: string;
  durationSeconds: number;
  totalTonnage: number;
  setsCount: number;
  avgRestSeconds?: number;
  pointsEstimate?: number;
  date?: string;
  prs?: ShareCardPR[];
}

const COLORS = {
  bg: '#09090B',
  card: '#141417',
  cardElevated: '#1A1A1F',
  border: '#27272A',
  accent: '#F97316',
  accentSoft: 'rgba(249, 115, 22, 0.14)',
  accentBorder: 'rgba(249, 115, 22, 0.42)',
  emerald: '#10B981',
  emeraldSoft: 'rgba(16, 185, 129, 0.14)',
  emeraldBorder: 'rgba(16, 185, 129, 0.40)',
  textPrimary: '#FAFAFA',
  textSecondary: '#A1A1AA',
  textMuted: '#71717A',
} as const;

const FONT_SANS = 'Inter, "Segoe UI", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

function formatTonnageFr(value: number): string {
  const rounded = Math.round(Math.max(0, value));
  return `${new Intl.NumberFormat('fr-FR').format(rounded).replace(/\u202f/g, ' ')} kg`;
}

function formatDurationCard(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} s`;
  const totalMinutes = Math.round(s / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins === 0 ? `${hrs} h` : `${hrs}h ${String(mins).padStart(2, '0')}`;
}

function formatCardDate(iso?: string): string {
  try {
    const d = iso ? new Date(iso) : new Date();
    return new Intl.DateTimeFormat('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
      .format(d)
      .toUpperCase();
  } catch {
    return '';
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['Séance HomeGym'];

  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(word);
        current = '';
      }
      if (lines.length === maxLines - 1) {
        break;
      }
    }
  }

  if (lines.length < maxLines && current) {
    lines.push(current);
  }

  // Ellipsize last line if overflow
  const consumedWords = lines.join(' ').split(/\s+/).length;
  if (consumedWords < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines;
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 1 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1).trimEnd();
  }
  return `${result}…`;
}

function drawTrophyIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2.2, size * 0.11);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const r = size * 0.45;
  // Cup body
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.72, cy - r * 0.85);
  ctx.lineTo(cx + r * 0.72, cy - r * 0.85);
  ctx.lineTo(cx + r * 0.52, cy + r * 0.1);
  ctx.quadraticCurveTo(cx, cy + r * 0.48, cx - r * 0.52, cy + r * 0.1);
  ctx.closePath();
  ctx.stroke();

  // Stem & base
  ctx.beginPath();
  ctx.moveTo(cx, cy + r * 0.3);
  ctx.lineTo(cx, cy + r * 0.78);
  ctx.moveTo(cx - r * 0.48, cy + r * 0.78);
  ctx.lineTo(cx + r * 0.48, cy + r * 0.78);
  ctx.stroke();

  // Handles
  ctx.beginPath();
  ctx.arc(cx - r * 0.72, cy - r * 0.42, r * 0.28, Math.PI * 0.5, Math.PI * 1.5);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx + r * 0.72, cy - r * 0.42, r * 0.28, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();

  ctx.restore();
}

function renderShareCardCanvas(data: ShareCardData, format: ShareCardFormat): HTMLCanvasElement {
  const isStory = format === 'story';
  const width = 1080;
  const height = isStory ? 1920 : 1080;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Impossible de créer le contexte Canvas 2D');
  }

  // 1. Background (#09090B) + subtle top-right athletic orange radial glow
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * 0.82, height * 0.12, 40, width * 0.82, height * 0.12, width * 0.72);
  glow.addColorStop(0, 'rgba(249, 115, 22, 0.16)');
  glow.addColorStop(0.55, 'rgba(249, 115, 22, 0.04)');
  glow.addColorStop(1, 'rgba(9, 9, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Subtle geometric grid dots for athletic texture
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  for (let gx = 48; gx < width; gx += 48) {
    for (let gy = 48; gy < height; gy += 48) {
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  // Top orange accent bar
  ctx.fillStyle = COLORS.accent;
  ctx.fillRect(0, 0, width, 12);

  const padX = 72;
  const contentWidth = width - padX * 2;
  let cursorY = isStory ? 116 : 74;

  // 2. Header Row: C28 — MON HOMEGYM badge + Date
  const badgeText = 'C28 — MON HOMEGYM';
  ctx.font = `700 24px ${FONT_SANS}`;
  const badgeMetrics = ctx.measureText(badgeText);
  const badgeW = badgeMetrics.width + 64;
  const badgeH = 54;

  drawRoundedRect(ctx, padX, cursorY, badgeW, badgeH, 27);
  ctx.fillStyle = COLORS.accentSoft;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = COLORS.accentBorder;
  ctx.stroke();

  // Orange dot inside badge
  ctx.beginPath();
  ctx.arc(padX + 26, cursorY + badgeH / 2, 6, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.accent;
  ctx.fill();

  ctx.fillStyle = COLORS.accent;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(badgeText, padX + 44, cursorY + badgeH / 2 + 1);

  // Date on the right
  const dateLabel = formatCardDate(data.date);
  ctx.font = `600 24px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.textSecondary;
  ctx.textAlign = 'right';
  ctx.fillText(dateLabel, width - padX, cursorY + badgeH / 2 + 1);

  cursorY += badgeH + (isStory ? 84 : 48);

  // 3. Kicker + Workout Title
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `700 24px ${FONT_SANS}`;
  ctx.fillStyle = COLORS.accent;
  ctx.fillText('SÉANCE TERMINÉE', padX, cursorY);

  cursorY += isStory ? 28 : 20;

  const titleFontSize = isStory ? 84 : 68;
  const titleLineHeight = isStory ? 96 : 78;
  ctx.font = `800 ${titleFontSize}px ${FONT_SANS}`;
  const titleLines = wrapText(ctx, data.workoutName || 'Séance HomeGym', contentWidth, 2);

  ctx.fillStyle = COLORS.textPrimary;
  for (const line of titleLines) {
    cursorY += titleLineHeight;
    ctx.fillText(line, padX, cursorY);
  }

  // Accent bar under title
  cursorY += isStory ? 38 : 26;
  drawRoundedRect(ctx, padX, cursorY, 112, 8, 4);
  ctx.fillStyle = COLORS.accent;
  ctx.fill();

  cursorY += isStory ? 76 : 52;

  // 4. 3 KPI Boxes: Tonnage total, Séries validées, Durée
  const kpiGap = 24;
  const tonnageLabel = formatTonnageFr(data.totalTonnage);
  const setsLabel = String(Math.max(0, Math.round(data.setsCount)));
  const durationLabel = formatDurationCard(data.durationSeconds);

  if (isStory) {
    // Hero full-width Tonnage card + 2 side-by-side cards (Séries & Durée)
    const heroH = 248;
    drawRoundedRect(ctx, padX, cursorY, contentWidth, heroH, 28);
    ctx.fillStyle = COLORS.card;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.border;
    ctx.stroke();

    // Subtle orange left bar inside hero card
    drawRoundedRect(ctx, padX + 28, cursorY + 34, 8, heroH - 68, 4);
    ctx.fillStyle = COLORS.accent;
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `700 24px ${FONT_SANS}`;
    ctx.fillStyle = COLORS.textSecondary;
    ctx.fillText('TONNAGE TOTAL', padX + 60, cursorY + 72);

    ctx.font = `800 96px ${FONT_MONO}`;
    ctx.fillStyle = COLORS.accent;
    ctx.fillText(truncateText(ctx, tonnageLabel, contentWidth - 96), padX + 60, cursorY + 188);

    cursorY += heroH + kpiGap;

    const halfW = (contentWidth - kpiGap) / 2;
    const subH = 216;
    const subCards = [
      { label: 'SÉRIES VALIDÉES', value: setsLabel },
      { label: 'DURÉE', value: durationLabel },
    ];

    subCards.forEach((card, i) => {
      const cx = padX + i * (halfW + kpiGap);
      drawRoundedRect(ctx, cx, cursorY, halfW, subH, 28);
      ctx.fillStyle = COLORS.card;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = COLORS.border;
      ctx.stroke();

      ctx.font = `700 22px ${FONT_SANS}`;
      ctx.fillStyle = COLORS.textSecondary;
      ctx.fillText(card.label, cx + 36, cursorY + 66);

      ctx.font = `800 72px ${FONT_MONO}`;
      ctx.fillStyle = COLORS.textPrimary;
      ctx.fillText(truncateText(ctx, card.value, halfW - 72), cx + 36, cursorY + 162);
    });

    cursorY += subH + 56;
  } else {
    // Square 1:1 — 3-column KPI row
    const colW = (contentWidth - kpiGap * 2) / 3;
    const kpiH = 204;
    const kpis = [
      { label: 'TONNAGE TOTAL', value: tonnageLabel, highlight: true },
      { label: 'SÉRIES VALIDÉES', value: setsLabel, highlight: false },
      { label: 'DURÉE', value: durationLabel, highlight: false },
    ];

    kpis.forEach((kpi, i) => {
      const cx = padX + i * (colW + kpiGap);
      drawRoundedRect(ctx, cx, cursorY, colW, kpiH, 24);
      ctx.fillStyle = COLORS.card;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = kpi.highlight ? COLORS.accentBorder : COLORS.border;
      ctx.stroke();

      ctx.font = `700 19px ${FONT_SANS}`;
      ctx.fillStyle = COLORS.textSecondary;
      ctx.fillText(kpi.label, cx + 26, cursorY + 58);

      const fontSize = kpi.value.length > 8 ? 44 : 52;
      ctx.font = `800 ${fontSize}px ${FONT_MONO}`;
      ctx.fillStyle = kpi.highlight ? COLORS.accent : COLORS.textPrimary;
      ctx.fillText(truncateText(ctx, kpi.value, colW - 52), cx + 26, cursorY + 146);
    });

    cursorY += kpiH + 40;
  }

  // 5. New PRs Section (up to 4 PRs if present, with emerald trophy pill)
  const prs = (data.prs || []).slice(0, 4);
  if (prs.length > 0) {
    const headerH = 44;
    const rowH = isStory ? 96 : 70;
    const rowGap = isStory ? 18 : 12;
    const panelPad = isStory ? 34 : 26;
    const panelH = panelPad * 2 + headerH + 18 + prs.length * rowH + (prs.length - 1) * rowGap;

    drawRoundedRect(ctx, padX, cursorY, contentWidth, panelH, 28);
    ctx.fillStyle = COLORS.card;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.emeraldBorder;
    ctx.stroke();

    // Emerald Trophy Pill Header
    const pillH = 42;
    const pillLabel = prs.length > 1 ? `NOUVEAUX RECORDS (${prs.length})` : 'NOUVEAU RECORD PERSONNEL';
    ctx.font = `700 20px ${FONT_SANS}`;
    const pillW = ctx.measureText(pillLabel).width + 66;
    const pillX = padX + panelPad;
    const pillY = cursorY + panelPad;

    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 21);
    ctx.fillStyle = COLORS.emeraldSoft;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = COLORS.emeraldBorder;
    ctx.stroke();

    drawTrophyIcon(ctx, pillX + 26, pillY + pillH / 2, 22, COLORS.emerald);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = COLORS.emerald;
    ctx.fillText(pillLabel, pillX + 46, pillY + pillH / 2 + 1);

    let prY = pillY + pillH + 22;
    for (const pr of prs) {
      drawRoundedRect(ctx, pillX, prY, contentWidth - panelPad * 2, rowH, 18);
      ctx.fillStyle = COLORS.cardElevated;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = COLORS.border;
      ctx.stroke();

      const innerW = contentWidth - panelPad * 2;
      ctx.font = `700 ${isStory ? 28 : 24}px ${FONT_MONO}`;
      const valWidth = ctx.measureText(pr.value).width;

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 ${isStory ? 28 : 23}px ${FONT_SANS}`;
      ctx.fillStyle = COLORS.textPrimary;
      const maxNameW = Math.max(120, innerW - valWidth - 88);
      ctx.fillText(truncateText(ctx, pr.exerciseName, maxNameW), pillX + 24, prY + rowH / 2 + 1);

      ctx.textAlign = 'right';
      ctx.font = `700 ${isStory ? 28 : 24}px ${FONT_MONO}`;
      ctx.fillStyle = COLORS.emerald;
      ctx.fillText(pr.value, pillX + innerW - 24, prY + rowH / 2 + 1);

      prY += rowH + rowGap;
    }

    cursorY += panelH + 32;
  } else if (data.pointsEstimate) {
    // Clean emerald regularity highlight when no PRs are present
    const bannerH = isStory ? 112 : 84;
    drawRoundedRect(ctx, padX, cursorY, contentWidth, bannerH, 24);
    ctx.fillStyle = COLORS.emeraldSoft;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.emeraldBorder;
    ctx.stroke();

    drawTrophyIcon(ctx, padX + 44, cursorY + bannerH / 2, isStory ? 34 : 28, COLORS.emerald);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${isStory ? 30 : 25}px ${FONT_SANS}`;
    ctx.fillStyle = COLORS.emerald;
    ctx.fillText(
      `+${data.pointsEstimate} pts de régularité gagnés`,
      padX + 76,
      cursorY + bannerH / 2 + 1
    );
  }

  // 6. Footer: subtle divider + c28.loannvnrr.fr
  const footerY = height - (isStory ? 104 : 74);
  ctx.strokeStyle = COLORS.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, footerY - 38);
  ctx.lineTo(width - padX, footerY - 38);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `700 26px ${FONT_MONO}`;
  ctx.fillStyle = COLORS.textPrimary;
  ctx.fillText('c28.loannvnrr.fr', padX, footerY);

  ctx.textAlign = 'right';
  ctx.font = `600 22px ${FONT_SANS}`;
  ctx.fillStyle = COLORS.textMuted;
  ctx.fillText('TRACKER HOMEGYM', width - padX, footerY);

  return canvas;
}

export function generateShareCardDataUrl(data: ShareCardData, format: ShareCardFormat): string {
  const canvas = renderShareCardCanvas(data, format);
  return canvas.toDataURL('image/png');
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Échec de la génération du fichier PNG'));
      }
    }, 'image/png');
  });
}

function buildFilename(workoutName: string, format: ShareCardFormat): string {
  const slug = (workoutName || 'seance')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `mon-homegym-${slug || 'seance'}-${format}.png`;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function shareOrDownloadCard(
  data: ShareCardData,
  format: ShareCardFormat
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const canvas = renderShareCardCanvas(data, format);
  const blob = await canvasToBlob(canvas);
  const filename = buildFilename(data.workoutName, format);

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
      if (canShareFiles) {
        await navigator.share({
          title: `Séance terminée — ${data.workoutName}`,
          text: `${formatTonnageFr(data.totalTonnage)} soulevés en ${data.setsCount} séries sur Mon HomeGym !`,
          files: [file],
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to clean PNG download if native share fails
    }
  }

  triggerDownload(blob, filename);
  return 'downloaded';
}
