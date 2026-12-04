import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export const dbPath = process.env.DB_PATH || path.join(process.cwd(), 'data', 'muscu.db');
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function needsMultiUserMigration(): boolean {
  const eqTable = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='equipment'")
    .get() as { name: string } | undefined;
  if (!eqTable) return false;
  const cols = db.prepare('PRAGMA table_info(equipment)').all() as Array<{ name: string }>;
  return !cols.some((c) => c.name === 'user_id');
}

export function initDatabase(): void {
  // If an older single-user schema exists, rebuild cleanly for multi-user support
  if (needsMultiUserMigration()) {
    db.pragma('foreign_keys = OFF');
    db.exec(`
      DROP TABLE IF EXISTS session_sets;
      DROP TABLE IF EXISTS sessions;
      DROP TABLE IF EXISTS workout_exercises;
      DROP TABLE IF EXISTS workouts;
      DROP TABLE IF EXISTS plates;
      DROP TABLE IF EXISTS equipment;
    `);
    db.pragma('foreign_keys = ON');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      username TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      coach_code TEXT UNIQUE,
      weekly_goal INTEGER NOT NULL DEFAULT 3,
      body_weight REAL,
      experience_level TEXT NOT NULL DEFAULT 'Intermédiaire',
      avatar_color TEXT NOT NULL DEFAULT '#F97316',
      leaderboard_opt_in INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coach_athletes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coach_id INTEGER NOT NULL,
      athlete_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(coach_id, athlete_id),
      FOREIGN KEY (coach_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (athlete_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS coach_feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coach_id INTEGER NOT NULL,
      athlete_id INTEGER NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (coach_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (athlete_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_id INTEGER,
      admin_name TEXT NOT NULL,
      action TEXT NOT NULL,
      target_info TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS coach_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      coach_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      subtitle TEXT DEFAULT '',
      exercises_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      FOREIGN KEY (coach_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ai_usage (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      month_key TEXT NOT NULL,
      count INTEGER NOT NULL DEFAULT 0,
      UNIQUE(user_id, month_key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS equipment (
      row_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      empty_weight REAL NOT NULL,
      max_weight_warning REAL,
      max_weight_danger REAL,
      max_weight_per_side REAL,
      allowed_plates TEXT,
      notes TEXT DEFAULT '',
      UNIQUE(user_id, id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS plates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      weight REAL NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '#71717A',
      UNIQUE(user_id, weight),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      subtitle TEXT DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS workout_exercises (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workout_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      equipment_type TEXT NOT NULL DEFAULT 'barbell',
      sets_count INTEGER NOT NULL DEFAULT 3,
      rep_min INTEGER NOT NULL DEFAULT 8,
      rep_max INTEGER NOT NULL DEFAULT 12,
      rep_unit TEXT DEFAULT '',
      target_rest_seconds INTEGER NOT NULL DEFAULT 90,
      default_weight REAL NOT NULL DEFAULT 10,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (workout_id) REFERENCES workouts(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      workout_id INTEGER,
      workout_name TEXT NOT NULL,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      duration_seconds INTEGER DEFAULT 0,
      avg_rest_seconds REAL DEFAULT 0,
      total_tonnage REAL DEFAULT 0,
      notes TEXT DEFAULT '',
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (workout_id) REFERENCES workouts(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS session_sets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id INTEGER NOT NULL,
      workout_exercise_id INTEGER,
      exercise_name TEXT NOT NULL,
      equipment_type TEXT NOT NULL DEFAULT 'barbell',
      set_number INTEGER NOT NULL,
      weight REAL NOT NULL,
      reps INTEGER NOT NULL,
      target_rest_seconds INTEGER NOT NULL DEFAULT 90,
      actual_rest_seconds INTEGER,
      completed_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (workout_exercise_id) REFERENCES workout_exercises(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_equipment_user ON equipment(user_id);
    CREATE INDEX IF NOT EXISTS idx_plates_user ON plates(user_id);
    CREATE INDEX IF NOT EXISTS idx_workouts_user ON workouts(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
  `);

  // Safe migration for existing databases: ensure leaderboard_opt_in exists on users
  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'leaderboard_opt_in')) {
    db.exec('ALTER TABLE users ADD COLUMN leaderboard_opt_in INTEGER NOT NULL DEFAULT 1');
  }
  if (!userCols.some((c) => c.name === 'role')) {
    db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
  }
  if (!userCols.some((c) => c.name === 'coach_code')) {
    db.exec('ALTER TABLE users ADD COLUMN coach_code TEXT');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_coach_code ON users(coach_code)');
  }
  if (!userCols.some((c) => c.name === 'plan')) {
    db.exec("ALTER TABLE users ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'");
  }
  if (!userCols.some((c) => c.name === 'is_suspended')) {
    db.exec('ALTER TABLE users ADD COLUMN is_suspended INTEGER NOT NULL DEFAULT 0');
  }
  if (!userCols.some((c) => c.name === 'leaderboard_banned')) {
    db.exec('ALTER TABLE users ADD COLUMN leaderboard_banned INTEGER NOT NULL DEFAULT 0');
  }
  if (!userCols.some((c) => c.name === 'main_goal')) {
    db.exec("ALTER TABLE users ADD COLUMN main_goal TEXT DEFAULT 'Prise de muscle'");
  }
  if (!userCols.some((c) => c.name === 'terms_accepted_at')) {
    db.exec('ALTER TABLE users ADD COLUMN terms_accepted_at TEXT');
  }
  if (!userCols.some((c) => c.name === 'email_notifications')) {
    db.exec('ALTER TABLE users ADD COLUMN email_notifications INTEGER NOT NULL DEFAULT 1');
  }
  if (!userCols.some((c) => c.name === 'marketing_opt_in')) {
    db.exec('ALTER TABLE users ADD COLUMN marketing_opt_in INTEGER NOT NULL DEFAULT 0');
  }

  // Safe migrations for workout_exercises & coach_feedback
  const weCols = db.prepare('PRAGMA table_info(workout_exercises)').all() as Array<{ name: string }>;
  if (!weCols.some((c) => c.name === 'coach_note')) {
    db.exec("ALTER TABLE workout_exercises ADD COLUMN coach_note TEXT DEFAULT ''");
  }
  if (!weCols.some((c) => c.name === 'muscle_group')) {
    db.exec("ALTER TABLE workout_exercises ADD COLUMN muscle_group TEXT DEFAULT ''");
  }

  const fbCols = db.prepare('PRAGMA table_info(coach_feedback)').all() as Array<{ name: string }>;
  if (!fbCols.some((c) => c.name === 'sender_role')) {
    db.exec("ALTER TABLE coach_feedback ADD COLUMN sender_role TEXT NOT NULL DEFAULT 'coach'");
  }

  // Bootstrap: if users exist and none is admin yet, promote the earliest account to admin
  const adminCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }).c;
  if (adminCount === 0) {
    const firstUser = db.prepare('SELECT id FROM users ORDER BY id ASC LIMIT 1').get() as { id: number } | undefined;
    if (firstUser) {
      const code = `C28-${String(firstUser.id).padStart(2, '0')}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
      db.prepare("UPDATE users SET role = 'admin', coach_code = COALESCE(coach_code, ?) WHERE id = ?").run(
        code,
        firstUser.id
      );
    }
  }

  // Ensure all coaches and admins have a coach_code
  const coachesWithoutCode = db
    .prepare("SELECT id FROM users WHERE role IN ('coach', 'admin') AND (coach_code IS NULL OR coach_code = '')")
    .all() as Array<{ id: number }>;
  for (const c of coachesWithoutCode) {
    const code = `C28-${String(c.id).padStart(2, '0')}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    db.prepare('UPDATE users SET coach_code = ? WHERE id = ?').run(code, c.id);
  }
}

export function seedUserDefaults(_userId: number): void {
  // New accounts start completely blank so each user chooses their own equipment, plates, and workouts.
}

export function seedStarterEquipmentForUser(userId: number): void {
  const tx = db.transaction(() => {
    const insertEq = db.prepare(`
      INSERT OR IGNORE INTO equipment (user_id, id, name, type, empty_weight, max_weight_warning, max_weight_danger, max_weight_per_side, allowed_plates, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertEq.run(
      userId,
      'barbell',
      'Barre longue 155 cm',
      'barbell',
      7.8,
      100,
      160,
      null,
      null,
      'Alerte sécurité à 100 kg max sur banc, 160 kg max au sol'
    );
    insertEq.run(
      userId,
      'dumbbell',
      "Paire d'haltères courts 35 cm",
      'dumbbell',
      2.0,
      null,
      null,
      15,
      null,
      '2.0 kg à vide par haltère — Alerte à 15 kg par côté max en prise verticale'
    );
    insertEq.run(
      userId,
      'kettlebell',
      'Kettlebell ajustable',
      'kettlebell',
      12.0,
      null,
      24.0,
      null,
      JSON.stringify([2, 0.5]),
      "Accepte uniquement les disques de 2 kg et 0.5 kg à l'intérieur (max 24 kg)"
    );

    const insertPlate = db.prepare(`
      INSERT OR IGNORE INTO plates (user_id, weight, quantity, color) VALUES (?, ?, ?, ?)
    `);
    insertPlate.run(userId, 5, 8, '#F97316');
    insertPlate.run(userId, 2, 8, '#71717A');
    insertPlate.run(userId, 0.5, 4, '#D4D4D8');
  });

  tx();
}

export function seedSampleWorkoutsForUser(userId: number): void {
  const tx = db.transaction(() => {
    const insertWorkout = db.prepare(`
      INSERT INTO workouts (user_id, name, subtitle, sort_order) VALUES (?, ?, ?, ?)
    `);
    const insertEx = db.prepare(`
      INSERT INTO workout_exercises (
        workout_id, name, equipment_type, sets_count, rep_min, rep_max, rep_unit,
        target_rest_seconds, default_weight, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const w1 = insertWorkout.run(userId, 'Séance 1 — Haut du corps', 'Poussée / Tirage', 1).lastInsertRowid;
    insertEx.run(w1, 'Développé couché barre', 'barbell', 4, 8, 10, 'reps', 120, 30, 1);
    insertEx.run(w1, 'Rowing haltère 1 bras sur banc', 'dumbbell_1', 4, 10, 10, 'reps/bras', 90, 14, 2);
    insertEx.run(w1, 'Développé incliné haltères 30°', 'dumbbell_2', 3, 10, 12, 'reps', 90, 12, 3);
    insertEx.run(w1, 'Rowing barre buste penché', 'barbell', 3, 10, 12, 'reps', 90, 25, 4);
    insertEx.run(w1, 'Kettlebell Pull-Through en planche', 'kettlebell', 3, 12, 12, 'passages', 60, 12, 5);

    const w2 = insertWorkout.run(userId, 'Séance 2 — Bas du corps & Explosivité', 'Padel / Course', 2).lastInsertRowid;
    insertEx.run(w2, 'Kettlebell Swings à deux mains', 'kettlebell', 4, 15, 15, 'reps', 75, 14, 1);
    insertEx.run(w2, 'Fentes arrière haltères', 'dumbbell_2', 3, 10, 10, 'reps/jambe', 90, 10, 2);
    insertEx.run(w2, 'Soulevé de terre roumain sur 1 jambe', 'kettlebell', 3, 8, 10, 'reps/jambe', 60, 12, 3);
    insertEx.run(w2, 'Squat Gobelet kettlebell', 'kettlebell', 3, 12, 12, 'reps', 90, 16, 4);
    insertEx.run(w2, 'Russian Twists avec disque 5 kg', 'plate', 3, 20, 20, 'rotations', 45, 5, 5);

    const w3 = insertWorkout.run(userId, 'Séance 3 — Épaules, Bras & Posture', 'Isolation & Stabilité', 3).lastInsertRowid;
    insertEx.run(w3, 'Développé militaire assis haltères', 'dumbbell_2', 3, 10, 12, 'reps', 90, 10, 1);
    insertEx.run(w3, 'Élévations latérales haltères', 'dumbbell_2', 4, 12, 15, 'reps', 60, 6, 2);
    insertEx.run(w3, 'Superset Curl biceps barre + Barre au front', 'barbell', 3, 10, 12, 'reps', 90, 16, 3);
    insertEx.run(w3, 'Oiseau buste penché haltères', 'dumbbell_2', 3, 15, 15, 'reps', 60, 5, 4);
  });

  tx();
}

export function resetUserDataToDefaults(userId: number): void {
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM workouts WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM plates WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM equipment WHERE user_id = ?').run(userId);
  });
  tx();
  seedUserDefaults(userId);
}
