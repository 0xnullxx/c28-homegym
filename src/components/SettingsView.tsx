import React, { useRef, useState } from 'react';
import { Download, Plus, RotateCcw, Save, Trash2, Upload } from 'lucide-react';
import type { EquipmentItem, PlateItem } from '../types';
import { api } from '../lib/api';
import { formatNumberFr } from '../lib/format';

interface SettingsViewProps {
  equipment: EquipmentItem[];
  plates: PlateItem[];
  canExportJson?: boolean;
  onOpenBilling?: () => void;
  onRefreshAll: () => Promise<void>;
}

const EQUIPMENT_TEMPLATES: EquipmentItem[] = [
  {
    id: 'barbell',
    name: 'Barre longue',
    type: 'barbell',
    empty_weight: 10,
    max_weight_warning: 100,
    max_weight_danger: 160,
    max_weight_per_side: null,
    allowed_plates: null,
    notes: 'Alerte sécurité banc / sol modifiable ci-dessus',
  },
  {
    id: 'dumbbell',
    name: "Paire d'haltères",
    type: 'dumbbell',
    empty_weight: 2,
    max_weight_warning: null,
    max_weight_danger: null,
    max_weight_per_side: 15,
    allowed_plates: null,
    notes: 'Poids à vide par haltère et limite par côté',
  },
  {
    id: 'kettlebell',
    name: 'Kettlebell ajustable',
    type: 'kettlebell',
    empty_weight: 12,
    max_weight_warning: null,
    max_weight_danger: 24,
    max_weight_per_side: null,
    allowed_plates: [2, 0.5],
    notes: 'Chargement interne (disques 2 kg et 0,5 kg par défaut)',
  },
];

const QUICK_PLATES: Array<{ weight: number; quantity: number; color: string }> = [
  { weight: 20, quantity: 2, color: '#3B82F6' },
  { weight: 10, quantity: 2, color: '#10B981' },
  { weight: 5, quantity: 4, color: '#F97316' },
  { weight: 2, quantity: 4, color: '#71717A' },
  { weight: 1, quantity: 4, color: '#A855F7' },
  { weight: 0.5, quantity: 4, color: '#D4D4D8' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  equipment,
  plates,
  canExportJson = true,
  onOpenBilling,
  onRefreshAll,
}) => {
  const [eqDrafts, setEqDrafts] = useState<Record<string, EquipmentItem>>(() =>
    Object.fromEntries(equipment.map((e) => [e.id, { ...e }]))
  );
  const [newPlate, setNewPlate] = useState({ weight: '1', quantity: '2', color: '#10B981' });
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const handleSaveEquipment = async (id: string) => {
    const draft = eqDrafts[id];
    if (!draft) return;
    try {
      await api.updateEquipment(id, {
        name: draft.name,
        empty_weight: Number(draft.empty_weight),
        max_weight_warning: draft.max_weight_warning ? Number(draft.max_weight_warning) : null,
        max_weight_danger: draft.max_weight_danger ? Number(draft.max_weight_danger) : null,
        max_weight_per_side: draft.max_weight_per_side ? Number(draft.max_weight_per_side) : null,
        allowed_plates: draft.allowed_plates,
        notes: draft.notes,
      });
      await onRefreshAll();
      showToast(`Agrès « ${draft.name} » mis à jour.`);
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleAddEquipment = async (tpl: EquipmentItem) => {
    try {
      await api.createEquipment(tpl);
      await onRefreshAll();
      showToast(`Agrès « ${tpl.name} » ajouté.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur', true);
    }
  };

  const handleDeleteEquipment = async (id: string, name: string) => {
    if (!window.confirm(`Retirer « ${name} » de votre matériel ?`)) return;
    await api.deleteEquipment(id);
    await onRefreshAll();
    showToast(`Agrès « ${name} » retiré.`);
  };

  const handleQuickAddPlate = async (preset: { weight: number; quantity: number; color: string }) => {
    try {
      await api.createPlate(preset);
      await onRefreshAll();
      showToast(`Disque ${formatNumberFr(preset.weight)} kg ajouté.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Déjà présent', true);
    }
  };

  const handleUpdatePlateQty = async (plate: PlateItem, delta: number) => {
    const nextQty = Math.max(0, plate.quantity + delta);
    await api.updatePlate(plate.id, { quantity: nextQty });
    await onRefreshAll();
  };

  const handleAddPlate = async (e: React.FormEvent) => {
    e.preventDefault();
    const weight = parseFloat(newPlate.weight);
    const quantity = parseInt(newPlate.quantity, 10);
    if (!weight || weight <= 0) return;
    try {
      await api.createPlate({ weight, quantity: Math.max(0, quantity || 0), color: newPlate.color });
      await onRefreshAll();
      showToast(`Disque ${formatNumberFr(weight)} kg ajouté.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Erreur', true);
    }
  };

  const handleDeletePlate = async (id: number) => {
    if (!window.confirm('Supprimer ce format de disque ?')) return;
    await api.deletePlate(id);
    await onRefreshAll();
  };

  const handleExport = async () => {
    try {
      const payload = await api.exportBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `c28-homegym-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Sauvegarde JSON téléchargée.');
    } catch (err) {
      showToast(String(err), true);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!window.confirm('Remplacer toute la base actuelle par cette sauvegarde JSON ?')) return;
      await api.importBackup(parsed);
      await onRefreshAll();
      showToast('Sauvegarde importée avec succès !');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Fichier JSON invalide', true);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleReset = async () => {
    if (!window.confirm("Réinitialiser tout le matériel, les séances et effacer l'historique ?")) return;
    await api.resetBackup();
    await onRefreshAll();
    showToast('Base réinitialisée aux valeurs par défaut.');
  };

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

      {/* Plates Inventory */}
      <section className="rounded-2xl border border-outline bg-surface-container p-4">
        <h2 className="mb-3 font-headline text-sm font-bold tracking-wider text-primary uppercase">
          Stock de disques (fonte 28 mm)
        </h2>

        <div className="flex flex-col gap-2">
          {plates.map((plate) => (
            <div
              key={plate.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-outline bg-surface-container-high px-3.5 py-2.5"
            >
              <div className="flex items-center gap-3">
                <span
                  className="h-4 w-4 rounded-full border border-white/20"
                  style={{ backgroundColor: plate.color }}
                />
                <div>
                  <div className="font-mono text-base font-bold text-on-surface tabular-nums">
                    {formatNumberFr(plate.weight)} kg
                  </div>
                  <div className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                    Total : {formatNumberFr(plate.weight * plate.quantity)} kg
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleUpdatePlateQty(plate, -1)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-outline bg-surface font-mono text-lg font-bold text-on-surface active:scale-95"
                >
                  −
                </button>
                <span className="w-8 text-center font-mono text-base font-bold text-on-surface tabular-nums">
                  {plate.quantity}
                </span>
                <button
                  type="button"
                  onClick={() => handleUpdatePlateQty(plate, 1)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary/50 bg-primary-container font-mono text-lg font-bold text-on-primary-container active:scale-95"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePlate(plate.id)}
                  className="ml-0.5 rounded-lg p-2 text-on-surface-variant hover:text-error"
                  title="Supprimer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Quick-add common plate presets */}
        {QUICK_PLATES.some((qp) => !plates.some((p) => Math.round(p.weight * 10) === Math.round(qp.weight * 10))) && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-outline pt-3">
            <span className="text-[11px] font-medium text-on-surface-variant">Ajout rapide :</span>
            {QUICK_PLATES.filter(
              (qp) => !plates.some((p) => Math.round(p.weight * 10) === Math.round(qp.weight * 10))
            ).map((qp) => (
              <button
                key={qp.weight}
                type="button"
                onClick={() => handleQuickAddPlate(qp)}
                className="inline-flex items-center gap-1 rounded-full border border-outline bg-surface-container-high px-2.5 py-1 font-mono text-xs font-semibold text-on-surface hover:border-primary active:scale-95"
              >
                <Plus className="h-3 w-3 text-primary" />
                {formatNumberFr(qp.weight)} kg
              </button>
            ))}
          </div>
        )}

        {/* Add custom plate */}
        <form onSubmit={handleAddPlate} className="mt-3 flex flex-wrap items-end gap-2 border-t border-outline pt-3">
          <div className="w-24">
            <label className="mb-1 block text-[11px] text-on-surface-variant">Poids (kg)</label>
            <input
              type="number"
              step="0.25"
              min="0.25"
              value={newPlate.weight}
              onChange={(e) => setNewPlate({ ...newPlate, weight: e.target.value })}
              className="h-10 w-full rounded-xl border border-outline bg-surface px-2.5 font-mono text-sm font-bold text-on-surface"
            />
          </div>
          <div className="w-20">
            <label className="mb-1 block text-[11px] text-on-surface-variant">Qté</label>
            <input
              type="number"
              min="1"
              value={newPlate.quantity}
              onChange={(e) => setNewPlate({ ...newPlate, quantity: e.target.value })}
              className="h-10 w-full rounded-xl border border-outline bg-surface px-2.5 font-mono text-sm font-bold text-on-surface"
            />
          </div>
          <div className="w-12">
            <label className="mb-1 block text-[11px] text-on-surface-variant">Coul.</label>
            <input
              type="color"
              value={newPlate.color}
              onChange={(e) => setNewPlate({ ...newPlate, color: e.target.value })}
              className="h-10 w-full cursor-pointer rounded-xl border border-outline bg-surface p-1"
            />
          </div>
          <button
            type="submit"
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary/40 bg-primary-container px-3 font-label text-xs font-semibold text-on-primary-container active:scale-95"
          >
            <Plus className="h-4 w-4" />
            Ajouter
          </button>
        </form>
      </section>

      {/* Equipment Settings */}
      <section className="rounded-2xl border border-outline bg-surface-container p-4">
        <h2 className="mb-3 font-headline text-sm font-bold tracking-wider text-primary uppercase">
          Agrès &amp; Limites de sécurité
        </h2>
        <div className="flex flex-col gap-3">
          {equipment.map((eq) => {
            const draft = eqDrafts[eq.id] || eq;
            const updateDraft = (patch: Partial<EquipmentItem>) =>
              setEqDrafts((prev) => ({ ...prev, [eq.id]: { ...draft, ...patch } }));

            return (
              <div key={eq.id} className="space-y-2.5 rounded-xl border border-outline bg-surface-container-high p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-title text-sm font-semibold text-on-surface">{draft.name}</div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSaveEquipment(eq.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 font-label text-xs font-semibold text-on-primary active:scale-95"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Sauver
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEquipment(eq.id, draft.name)}
                      title="Retirer cet agrès"
                      className="rounded-lg border border-outline bg-surface p-1.5 text-on-surface-variant hover:text-error"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label className="mb-1 block text-on-surface-variant">Poids à vide (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={draft.empty_weight}
                      onChange={(e) => updateDraft({ empty_weight: parseFloat(e.target.value) || 0 })}
                      className="h-10 w-full rounded-lg border border-outline bg-surface px-2.5 font-mono font-bold text-on-surface"
                    />
                  </div>

                  {eq.type === 'barbell' && (
                    <>
                      <div>
                        <label className="mb-1 block text-on-surface-variant">Alerte banc (kg)</label>
                        <input
                          type="number"
                          value={draft.max_weight_warning ?? ''}
                          onChange={(e) =>
                            updateDraft({ max_weight_warning: e.target.value ? parseFloat(e.target.value) : null })
                          }
                          className="h-10 w-full rounded-lg border border-outline bg-surface px-2.5 font-mono font-bold text-on-surface"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="mb-1 block text-on-surface-variant">Limite max au sol (kg)</label>
                        <input
                          type="number"
                          value={draft.max_weight_danger ?? ''}
                          onChange={(e) =>
                            updateDraft({ max_weight_danger: e.target.value ? parseFloat(e.target.value) : null })
                          }
                          className="h-10 w-full rounded-lg border border-outline bg-surface px-2.5 font-mono font-bold text-on-surface"
                        />
                      </div>
                    </>
                  )}

                  {eq.type === 'dumbbell' && (
                    <div>
                      <label className="mb-1 block text-on-surface-variant">Max / côté (kg)</label>
                      <input
                        type="number"
                        value={draft.max_weight_per_side ?? ''}
                        onChange={(e) =>
                          updateDraft({ max_weight_per_side: e.target.value ? parseFloat(e.target.value) : null })
                        }
                        className="h-10 w-full rounded-lg border border-outline bg-surface px-2.5 font-mono font-bold text-on-surface"
                      />
                    </div>
                  )}

                  {eq.type === 'kettlebell' && (
                    <div>
                      <label className="mb-1 block text-on-surface-variant">Charge max (kg)</label>
                      <input
                        type="number"
                        value={draft.max_weight_danger ?? ''}
                        onChange={(e) =>
                          updateDraft({ max_weight_danger: e.target.value ? parseFloat(e.target.value) : null })
                        }
                        className="h-10 w-full rounded-lg border border-outline bg-surface px-2.5 font-mono font-bold text-on-surface"
                      />
                    </div>
                  )}
                </div>

                {draft.notes && <p className="text-[11px] text-on-surface-variant">{draft.notes}</p>}
              </div>
            );
          })}
        </div>

        {/* Add missing equipment */}
        {EQUIPMENT_TEMPLATES.some((t) => !equipment.some((e) => e.id === t.id)) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-outline pt-3">
            <span className="text-[11px] font-medium text-on-surface-variant">Ajouter un agrès :</span>
            {EQUIPMENT_TEMPLATES.filter((t) => !equipment.some((e) => e.id === t.id)).map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => handleAddEquipment(tpl)}
                className="inline-flex items-center gap-1 rounded-xl border border-primary/40 bg-primary-container px-3 py-1.5 font-label text-xs font-semibold text-on-primary-container active:scale-95"
              >
                <Plus className="h-3.5 w-3.5" />
                {tpl.name}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* JSON Backup & Restore */}
      <section className="rounded-2xl border border-outline bg-surface-container p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="font-headline text-sm font-bold tracking-wider text-primary uppercase">
            Sauvegarde &amp; Restauration (JSON)
          </h2>
          {!canExportJson && (
            <span className="rounded-full border border-primary/40 bg-primary-container px-2 py-0.5 font-label text-[10px] font-bold text-on-primary-container uppercase">
              Athlète Pro
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => {
              if (!canExportJson) {
                onOpenBilling?.();
                return;
              }
              void handleExport();
            }}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-outline bg-surface-container-high px-4 font-label text-xs font-semibold text-on-surface transition hover:border-primary active:scale-95"
          >
            <Download className="h-4 w-4 text-primary" />
            {canExportJson ? 'Exporter la base JSON' : 'Exporter JSON (Pro)'}
          </button>

          <button
            type="button"
            onClick={() => {
              if (!canExportJson) {
                onOpenBilling?.();
                return;
              }
              fileInputRef.current?.click();
            }}
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-outline bg-surface-container-high px-4 font-label text-xs font-semibold text-on-surface transition hover:border-secondary active:scale-95"
          >
            <Upload className="h-4 w-4 text-secondary" />
            {canExportJson ? 'Importer une sauvegarde' : 'Importer JSON (Pro)'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="mt-2.5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-error/40 bg-error-container px-4 font-label text-xs font-semibold text-on-error-container active:scale-95"
        >
          <RotateCcw className="h-4 w-4" />
          Réinitialiser les données par défaut
        </button>
      </section>
    </div>
  );
};
