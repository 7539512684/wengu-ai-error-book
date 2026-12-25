-- 在已选择的 MySQL 8 数据库中执行。所有时间为 Unix 毫秒，统计按北京时间计算。
CREATE TABLE IF NOT EXISTS students (
  id VARCHAR(64) PRIMARY KEY,
  email VARCHAR(254) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  stage VARCHAR(40) NOT NULL DEFAULT '',
  theme VARCHAR(12) NOT NULL DEFAULT 'system',
  lang VARCHAR(8) NOT NULL DEFAULT 'zh',
  ai_consent BOOLEAN NOT NULL DEFAULT FALSE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  auth_version INT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 个人信息扩展独立成表，已有数据库启动时也会按需创建。
CREATE TABLE IF NOT EXISTS student_profiles (
  student_id VARCHAR(64) PRIMARY KEY,
  avatar MEDIUMTEXT NULL,
  enrollment VARCHAR(40) NOT NULL DEFAULT '',
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS notes (
  id VARCHAR(64) PRIMARY KEY,
  student_id VARCHAR(64) NOT NULL,
  draft BOOLEAN NOT NULL,
  local_solution BOOLEAN NOT NULL DEFAULT FALSE,
  subject VARCHAR(40) NOT NULL,
  question_text MEDIUMTEXT NOT NULL,
  image_url MEDIUMTEXT NOT NULL,
  wrong_answer TEXT NOT NULL,
  answer_text MEDIUMTEXT NOT NULL,
  analysis MEDIUMTEXT NOT NULL,
  mistake_analysis MEDIUMTEXT NOT NULL,
  error_type VARCHAR(100) NOT NULL,
  knowledge_points JSON NOT NULL,
  source VARCHAR(512) NOT NULL,
  user_notes MEDIUMTEXT NOT NULL,
  mastery_level TINYINT NOT NULL DEFAULT 0,
  version INT NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  INDEX idx_notebook (student_id, draft, created_at),
  INDEX idx_subject (student_id, draft, subject, created_at),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 空名称表示学科书本，非空名称表示本学科下的自建知识点。已有题目无需回填。
CREATE TABLE IF NOT EXISTS notebook_sections (
  student_id VARCHAR(64) NOT NULL,
  subject VARCHAR(40) NOT NULL,
  name VARCHAR(200) COLLATE utf8mb4_bin NOT NULL,
  cloth TINYINT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (student_id, subject, name),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 仅保存手动归类。无记录时按第一个知识点显示，空字符串代表明确选了未分类。
CREATE TABLE IF NOT EXISTS note_folders (
  note_id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(200) COLLATE utf8mb4_bin NOT NULL,
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 书架元数据只引用学科和分类，不改写原题。book 与 folder 的空名称分别表示书本和未分类。
CREATE TABLE IF NOT EXISTS library_nodes (
  id CHAR(36) PRIMARY KEY,
  student_id VARCHAR(64) NOT NULL,
  subject VARCHAR(40) NOT NULL,
  kind VARCHAR(8) NOT NULL,
  name VARCHAR(200) COLLATE utf8mb4_bin NOT NULL DEFAULT '',
  rank_no INT NOT NULL DEFAULT 2147483647,
  tone TINYINT NULL,
  design VARCHAR(8) NOT NULL DEFAULT 'auto',
  pattern_no TINYINT NOT NULL DEFAULT 0,
  photo MEDIUMTEXT NULL,
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  revision INT NOT NULL DEFAULT 1,
  UNIQUE KEY library_key (student_id, subject, kind, name),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- NULL 标记跟随知识点，空字符串标记明确移到未分类。一次批量移动共用 batch_id。
CREATE TABLE IF NOT EXISTS library_moves (
  batch_id CHAR(36) NOT NULL,
  note_id VARCHAR(64) NOT NULL,
  student_id VARCHAR(64) NOT NULL,
  subject VARCHAR(40) NOT NULL,
  previous_name VARCHAR(200) NULL,
  previous_id CHAR(36) NOT NULL,
  target_id CHAR(36) NOT NULL,
  note_version INT NOT NULL,
  source VARCHAR(16) NOT NULL DEFAULT 'manual',
  created_at BIGINT NOT NULL,
  undone BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (batch_id, note_id),
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- 每轮每题一行。rating 为空表示尚未完成，仅已自评的记录计入复习次数。
CREATE TABLE IF NOT EXISTS review_records (
  round_id CHAR(36) NOT NULL,
  position_no SMALLINT NOT NULL,
  note_id VARCHAR(64) NOT NULL,
  assigned_at BIGINT NOT NULL,
  answer_text MEDIUMTEXT NULL,
  rating TINYINT NULL,
  reviewed_at BIGINT NULL,
  PRIMARY KEY (round_id, position_no),
  UNIQUE KEY once_per_round (round_id, note_id),
  INDEX idx_review_history (note_id, reviewed_at),
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
  CHECK (rating IS NULL OR rating IN (0, 1, 2))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tutor_messages (
  seq BIGINT PRIMARY KEY AUTO_INCREMENT,
  note_id VARCHAR(64) NOT NULL,
  role_name VARCHAR(12) NOT NULL,
  content MEDIUMTEXT NOT NULL,
  suggestion JSON NULL,
  base_version INT,
  created_at BIGINT NOT NULL,
  INDEX idx_conversation(note_id,seq),
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS password_resets (
  student_id VARCHAR(64) PRIMARY KEY,
  digest CHAR(64) UNIQUE NOT NULL,
  expires_at BIGINT NOT NULL,
  FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- AI-generated SVG explainers are cached separately so existing note rows stay unchanged.
CREATE TABLE IF NOT EXISTS note_svg_animations (
  note_id VARCHAR(64) NOT NULL,
  lang VARCHAR(8) NOT NULL,
  svg MEDIUMTEXT NOT NULL,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (note_id, lang),
  FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
