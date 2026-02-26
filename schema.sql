-- Mission Control D1 Schema

-- Tasks (Kanban board)
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'backlog',
  priority TEXT DEFAULT 'medium',
  assignee TEXT,
  project_id TEXT,
  due_date TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  completed_at INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);

-- Projects
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  name TEXT NOT NULL,
  description TEXT,
  color TEXT DEFAULT '#6366f1',
  icon TEXT DEFAULT '📁',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  archived INTEGER NOT NULL DEFAULT 0
);

-- Content Pipeline
CREATE TABLE IF NOT EXISTS content (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  title TEXT NOT NULL,
  description TEXT,
  script TEXT,
  stage TEXT NOT NULL DEFAULT 'idea',
  platform TEXT,
  thumbnail_url TEXT,
  published_url TEXT,
  assignee TEXT,
  scheduled_date TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_content_stage ON content(stage);

-- Scheduled tasks / Calendar
CREATE TABLE IF NOT EXISTS scheduled (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  title TEXT NOT NULL,
  description TEXT,
  cron_expression TEXT,
  scheduled_at INTEGER NOT NULL,
  recurring INTEGER NOT NULL DEFAULT 0,
  agent_id TEXT,
  task_id TEXT,
  last_run INTEGER,
  next_run INTEGER,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_scheduled_at ON scheduled(scheduled_at);

-- Memories
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  date TEXT NOT NULL,
  content TEXT NOT NULL,
  source TEXT NOT NULL,
  tags TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE INDEX IF NOT EXISTS idx_memories_date ON memories(date);

-- Team members
CREATE TABLE IF NOT EXISTS team (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  role TEXT,
  avatar TEXT,
  responsibilities TEXT,
  status TEXT NOT NULL DEFAULT 'idle',
  current_task TEXT,
  agent_id TEXT
);

-- Activity log
CREATE TABLE IF NOT EXISTS activity (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  actor_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  details TEXT,
  timestamp INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE INDEX IF NOT EXISTS idx_activity_timestamp ON activity(timestamp);

-- Wallets
CREATE TABLE IF NOT EXISTS wallets (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  name TEXT NOT NULL,
  type TEXT NOT NULL, -- 'crossmint' | 'coinbase'
  address TEXT NOT NULL,
  network TEXT NOT NULL DEFAULT 'solana',
  balance REAL NOT NULL DEFAULT 0.0,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE INDEX IF NOT EXISTS idx_wallets_type ON wallets(type);

-- Transactions
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  wallet_id TEXT NOT NULL,
  type TEXT NOT NULL, -- 'received' | 'sent' | 'transfer' | 'failed'
  amount REAL NOT NULL,
  token TEXT NOT NULL DEFAULT 'USDC',
  recipient TEXT,
  service TEXT, -- linked service for the transaction
  agent_id TEXT, -- which agent initiated it
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'completed' | 'failed'
  tx_hash TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  FOREIGN KEY(wallet_id) REFERENCES wallets(id)
);

CREATE INDEX IF NOT EXISTS idx_transactions_wallet ON transactions(wallet_id);
CREATE INDEX IF NOT EXISTS idx_transactions_agent ON transactions(agent_id);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status);
CREATE INDEX IF NOT EXISTS idx_transactions_created ON transactions(created_at);

-- Spend Limits
CREATE TABLE IF NOT EXISTS spend_limits (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  agent_id TEXT NOT NULL,
  period TEXT NOT NULL, -- 'daily' | 'weekly' | 'monthly'
  max_amount REAL NOT NULL,
  current_spent REAL NOT NULL DEFAULT 0.0,
  reset_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE INDEX IF NOT EXISTS idx_spend_limits_agent ON spend_limits(agent_id);
CREATE INDEX IF NOT EXISTS idx_spend_limits_period ON spend_limits(period);

-- Activity Events (extend existing table for wallet events)
-- Add some wallet-specific event types:
-- 'wallet_transaction', 'spend_limit_reached', 'spend_limit_updated', 'wallet_created'

-- Approval Rules (extend existing for spending approvals)
-- Add action types: 'wallet_send', 'wallet_transfer'

-- Approvals (use existing table for spending approvals)

-- Meetings (from Granola sync)
CREATE TABLE IF NOT EXISTS meetings (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  granola_id TEXT UNIQUE,
  title TEXT NOT NULL,
  date INTEGER NOT NULL,
  highlights TEXT,
  transcript TEXT,
  transcript_url TEXT,
  attendees TEXT, -- JSON array of {email, name}
  follow_ups TEXT, -- JSON array of strings
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  processed_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_meetings_date ON meetings(date);
CREATE INDEX IF NOT EXISTS idx_meetings_status ON meetings(status);
CREATE INDEX IF NOT EXISTS idx_meetings_granola ON meetings(granola_id);

-- Contacts (CRM)
CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
  name TEXT NOT NULL,
  email TEXT,
  company TEXT,
  role TEXT,
  stage TEXT DEFAULT 'lead',
  source TEXT,
  notes TEXT,
  meeting_notes_url TEXT,
  project_id TEXT,
  last_contacted_at INTEGER,
  next_followup_at INTEGER,
  opportunity_size REAL DEFAULT 0,
  close_probability INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE INDEX IF NOT EXISTS idx_contacts_stage ON contacts(stage);
CREATE INDEX IF NOT EXISTS idx_contacts_project ON contacts(project_id);
