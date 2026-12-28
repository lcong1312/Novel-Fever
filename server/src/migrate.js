import {pool, query} from './db.js';
import {epubSchema,ensureUserRole} from './epubSchema.js';

// Only prefixed application tables are created. The crawler's tables stay intact.
const statements = [
  `CREATE TABLE IF NOT EXISTS nf_users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    isactive BOOLEAN NOT NULL DEFAULT FALSE,
    role TINYINT UNSIGNED NOT NULL DEFAULT 0,
    settings LONGTEXT NOT NULL,
    score INT UNSIGNED NOT NULL DEFAULT 0,
    tokens INT UNSIGNED NOT NULL DEFAULT 0,
    ballot INT UNSIGNED NOT NULL DEFAULT 5,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  epubSchema,
  `CREATE TABLE IF NOT EXISTS nf_sessions (
    id CHAR(36) PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    token_hash CHAR(64) NOT NULL UNIQUE,
    refresh_hash CHAR(64) NOT NULL UNIQUE,
    device VARCHAR(200) NOT NULL,
    ip VARCHAR(64) NOT NULL,
    expires_at DATETIME NOT NULL,
    refresh_expires_at DATETIME NOT NULL,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES nf_users(id) ON DELETE CASCADE,
    INDEX (user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS nf_library (
    user_id INT UNSIGNED NOT NULL,
    novel_id INT NOT NULL,
    bookmarked BOOLEAN NOT NULL DEFAULT 0,
    following BOOLEAN NOT NULL DEFAULT 0,
    chapter_id BIGINT DEFAULT NULL,
    scroll_offset DOUBLE NOT NULL DEFAULT 0,
    scroll_percent DOUBLE NOT NULL DEFAULT 0,
    progress_updated_at DATETIME(3) DEFAULT NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (user_id, novel_id),
    FOREIGN KEY (user_id) REFERENCES nf_users(id) ON DELETE CASCADE,
    FOREIGN KEY (novel_id) REFERENCES novels(id) ON DELETE CASCADE,
    FOREIGN KEY (chapter_id) REFERENCES chapters(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS nf_records (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    kind VARCHAR(32) NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    target VARCHAR(100) NOT NULL DEFAULT '',
    payload LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES nf_users(id) ON DELETE CASCADE,
    INDEX idx_kind_target (kind, target),
    INDEX idx_kind_user (kind, user_id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS nf_claims (
    user_id INT UNSIGNED NOT NULL,
    task_id VARCHAR(32) NOT NULL,
    claim_day DATE NOT NULL,
    PRIMARY KEY (user_id, task_id, claim_day),
    FOREIGN KEY (user_id) REFERENCES nf_users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS nf_daily_views (
    novel_id INT NOT NULL, day DATE NOT NULL, views BIGINT UNSIGNED NOT NULL DEFAULT 0,
    PRIMARY KEY (day,novel_id), FOREIGN KEY (novel_id) REFERENCES novels(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS nf_book_stats (
    novel_id INT PRIMARY KEY,
    views BIGINT UNSIGNED NOT NULL DEFAULT 0,
    votes BIGINT UNSIGNED NOT NULL DEFAULT 0,
    gifts BIGINT UNSIGNED NOT NULL DEFAULT 0,
    FOREIGN KEY (novel_id) REFERENCES novels(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

try {
  for (const sql of statements) await query(sql);
  const [activation] = await query("SHOW COLUMNS FROM nf_users LIKE 'isactive'");
  if (!activation) await query('ALTER TABLE nf_users ADD COLUMN isactive BOOLEAN NOT NULL DEFAULT FALSE AFTER password_hash');
  await ensureUserRole(pool);
  const [column] = await query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='nf_library' AND COLUMN_NAME='progress_updated_at'");
  if (!column) await query('ALTER TABLE nf_library ADD COLUMN progress_updated_at DATETIME(3) DEFAULT NULL');
  console.log('Application tables ready; source novels and chapters preserved.');
} finally {
  await pool.end();
}
