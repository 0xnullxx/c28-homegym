import type { EquipmentType } from '../types';

export type MuscleGroup = 'Pectoraux' | 'Dos' | 'Jambes' | 'Épaules' | 'Bras' | 'Abdos / Core';

export const MUSCLE_GROUPS: MuscleGroup[] = [
  'Pectoraux',
  'Dos',
  'Jambes',
  'Épaules',
  'Bras',
  'Abdos / Core',
];

export interface CatalogExercise {
  name: string;
  muscle_group: MuscleGroup;
  default_equipment: EquipmentType;
}

export const EXERCISE_CATALOG: CatalogExercise[] = [
  // Pectoraux (9)
  { name: 'Développé couché barre', muscle_group: 'Pectoraux', default_equipment: 'barbell' },
  { name: 'Développé incliné barre', muscle_group: 'Pectoraux', default_equipment: 'barbell' },
  { name: 'Développé couché haltères', muscle_group: 'Pectoraux', default_equipment: 'dumbbell_2' },
  { name: 'Développé incliné haltères', muscle_group: 'Pectoraux', default_equipment: 'dumbbell_2' },
  { name: 'Développé au sol (Floor Press)', muscle_group: 'Pectoraux', default_equipment: 'barbell' },
  { name: 'Écartés couchés haltères', muscle_group: 'Pectoraux', default_equipment: 'dumbbell_2' },
  { name: 'Écartés inclinés haltères', muscle_group: 'Pectoraux', default_equipment: 'dumbbell_2' },
  { name: 'Pull-over haltère', muscle_group: 'Pectoraux', default_equipment: 'dumbbell_1' },
  { name: 'Pompes lestées', muscle_group: 'Pectoraux', default_equipment: 'plate' },

  // Dos (9)
  { name: 'Rowing barre buste penché', muscle_group: 'Dos', default_equipment: 'barbell' },
  { name: 'Rowing Pendlay barre', muscle_group: 'Dos', default_equipment: 'barbell' },
  { name: 'Rowing unilatéral haltère', muscle_group: 'Dos', default_equipment: 'dumbbell_1' },
  { name: 'Rowing 2 haltères buste penché', muscle_group: 'Dos', default_equipment: 'dumbbell_2' },
  { name: 'Rowing kettlebell unilatéral', muscle_group: 'Dos', default_equipment: 'kettlebell' },
  { name: 'Rowing Gorilla kettlebell', muscle_group: 'Dos', default_equipment: 'kettlebell' },
  { name: 'Tractions pronation lestées', muscle_group: 'Dos', default_equipment: 'plate' },
  { name: 'Shrugs barre', muscle_group: 'Dos', default_equipment: 'barbell' },
  { name: 'Shrugs haltères', muscle_group: 'Dos', default_equipment: 'dumbbell_2' },

  // Jambes (12)
  { name: 'Squat barre (Back Squat)', muscle_group: 'Jambes', default_equipment: 'barbell' },
  { name: 'Front Squat barre', muscle_group: 'Jambes', default_equipment: 'barbell' },
  { name: 'Goblet Squat kettlebell', muscle_group: 'Jambes', default_equipment: 'kettlebell' },
  { name: 'Goblet Squat haltère', muscle_group: 'Jambes', default_equipment: 'dumbbell_1' },
  { name: 'Soulevé de terre conventionnel', muscle_group: 'Jambes', default_equipment: 'barbell' },
  { name: 'Soulevé de terre roumain barre', muscle_group: 'Jambes', default_equipment: 'barbell' },
  { name: 'Soulevé de terre roumain haltères', muscle_group: 'Jambes', default_equipment: 'dumbbell_2' },
  { name: 'Soulevé de terre sumo', muscle_group: 'Jambes', default_equipment: 'barbell' },
  { name: 'Fentes bulgares haltères', muscle_group: 'Jambes', default_equipment: 'dumbbell_2' },
  { name: 'Fentes marchées haltères', muscle_group: 'Jambes', default_equipment: 'dumbbell_2' },
  { name: 'Hip Thrust barre', muscle_group: 'Jambes', default_equipment: 'barbell' },
  { name: 'Kettlebell Swing', muscle_group: 'Jambes', default_equipment: 'kettlebell' },
  { name: 'Extensions mollets debout', muscle_group: 'Jambes', default_equipment: 'dumbbell_2' },

  // Épaules (8)
  { name: 'Développé militaire barre', muscle_group: 'Épaules', default_equipment: 'barbell' },
  { name: 'Développé épaules haltères', muscle_group: 'Épaules', default_equipment: 'dumbbell_2' },
  { name: 'Développé Arnold haltères', muscle_group: 'Épaules', default_equipment: 'dumbbell_2' },
  { name: 'Clean & Press kettlebell', muscle_group: 'Épaules', default_equipment: 'kettlebell' },
  { name: 'Élévations latérales haltères', muscle_group: 'Épaules', default_equipment: 'dumbbell_2' },
  { name: 'Élévations frontales disque', muscle_group: 'Épaules', default_equipment: 'plate' },
  { name: 'Oiseau buste penché haltères', muscle_group: 'Épaules', default_equipment: 'dumbbell_2' },
  { name: 'Tirage menton barre', muscle_group: 'Épaules', default_equipment: 'barbell' },

  // Bras (8)
  { name: 'Curl biceps barre', muscle_group: 'Bras', default_equipment: 'barbell' },
  { name: 'Curl biceps haltères', muscle_group: 'Bras', default_equipment: 'dumbbell_2' },
  { name: 'Curl marteau haltères', muscle_group: 'Bras', default_equipment: 'dumbbell_2' },
  { name: 'Curl concentré haltère', muscle_group: 'Bras', default_equipment: 'dumbbell_1' },
  { name: 'Barre au front (Skull Crusher)', muscle_group: 'Bras', default_equipment: 'barbell' },
  { name: 'Extension triceps nuque haltère', muscle_group: 'Bras', default_equipment: 'dumbbell_1' },
  { name: 'Kickback triceps haltère', muscle_group: 'Bras', default_equipment: 'dumbbell_1' },
  { name: 'Développé couché prise serrée', muscle_group: 'Bras', default_equipment: 'barbell' },

  // Abdos / Core (6)
  { name: 'Planche lestée', muscle_group: 'Abdos / Core', default_equipment: 'plate' },
  { name: 'Russian Twist disque', muscle_group: 'Abdos / Core', default_equipment: 'plate' },
  { name: 'Russian Twist kettlebell', muscle_group: 'Abdos / Core', default_equipment: 'kettlebell' },
  { name: 'Gainage latéral', muscle_group: 'Abdos / Core', default_equipment: 'plate' },
  { name: 'Crunch lesté disque', muscle_group: 'Abdos / Core', default_equipment: 'plate' },
  { name: 'Marche du fermier (Farmer Walk)', muscle_group: 'Abdos / Core', default_equipment: 'dumbbell_2' },
];

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function inferMuscleGroup(exerciseName: string, explicitGroup?: string): MuscleGroup {
  if (explicitGroup && (MUSCLE_GROUPS as string[]).includes(explicitGroup)) {
    return explicitGroup as MuscleGroup;
  }

  const norm = normalizeText(exerciseName || '');
  if (!norm) return 'Dos';

  const exactMatch = EXERCISE_CATALOG.find((item) => normalizeText(item.name) === norm);
  if (exactMatch) return exactMatch.muscle_group;

  // Bras (check before pectoraux/dos because "développé couché prise serrée" or "curl")
  if (
    /(curl|biceps|triceps|barre au front|skull|kickback|marteau|extension nuque|prise serree|avant-bras)/.test(norm)
  ) {
    return 'Bras';
  }

  // Pectoraux
  if (/(developpe couche|developpe incline|developpe decline|floor press|pompe|ecarte|pec|dips|pull-over|pullover)/.test(norm)) {
    return 'Pectoraux';
  }

  // Épaules
  if (/(militaire|elevation|oiseau|epaule|arnold|overhead|clean & press|clean and press|tirage menton|face pull)/.test(norm)) {
    return 'Épaules';
  }

  // Abdos / Core
  if (/(planche|twist|gainage|abdo|pull-through|pull through|crunch|hollow|dead bug|farmer|fermier|releve de jambes|roue)/.test(norm)) {
    return 'Abdos / Core';
  }

  // Jambes
  if (/(squat|fente|souleve|deadlift|rdl|swing|mollet|hip thrust|fessier|ischio|quadri|goblet|bulgare|step-up|good morning)/.test(norm)) {
    return 'Jambes';
  }

  // Dos
  if (/(rowing|traction|tirage|shrug|dos|lombaire|hyperextension)/.test(norm)) {
    return 'Dos';
  }

  return 'Dos';
}
