# Mission Control

> Command center for your digital workforce. Coordinate AI agents and human collaborators.

![Mission Control](https://img.shields.io/badge/Next.js-15-black) ![Cloudflare](https://img.shields.io/badge/Cloudflare-Workers-orange) ![D1](https://img.shields.io/badge/D1-Database-blue)

## Features

- **📋 Tasks** — Kanban board with drag-drop, filters, real-time sync
- **📝 Content** — Pipeline for content creation (idea → script → publish)  
- **📅 Calendar** — View scheduled tasks and deadlines
- **🧠 Memory** — Browse and search agent memories
- **👥 Team** — Manage agents and collaborators
- **🏢 Office** — Visual workspace showing agent activity
- **📊 Activity** — Real-time feed of what's happening

## Quick Start

### 1. Clone and install

```bash
git clone https://github.com/your-username/mission-control.git
cd mission-control
npm install
```

### 2. Deploy the API (Cloudflare Worker)

```bash
cd worker
npm install

# Create D1 database
wrangler d1 create mission-control
# Copy the database_id to wrangler.toml

# Initialize schema
wrangler d1 execute mission-control --file=../schema.sql

# Set your API key
wrangler secret put API_KEY

# Deploy
wrangler deploy
```

Note your worker URL (e.g., `https://mission-control-api.your-subdomain.workers.dev`)

### 3. Configure the frontend

```bash
cd ..
cp .env.example .env.local
# Edit .env.local with your worker URL and API key
```

### 4. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

### 5. Deploy frontend (Cloudflare Pages)

```bash
npm run build
wrangler pages deploy out --project-name=mission-control
```

## Architecture

```
┌─────────────────┐     ┌─────────────────┐
│   Next.js App   │────▶│  CF Worker API  │
│  (Pages/Vercel) │     │    (D1 + R2)    │
└─────────────────┘     └─────────────────┘
         │                       │
         │              ┌────────┴────────┐
         │              │   D1 Database   │
         │              │  (SQLite edge)  │
         │              └─────────────────┘
         │
    ┌────┴────┐
    │ Agents  │  ← AI agents interact via API
    └─────────┘
```

## API Reference

All endpoints require `X-API-Key` header.

### Tasks

```bash
# List tasks
GET /api/tasks
GET /api/tasks?status=in_progress&assignee=agent-1

# Create task
POST /api/tasks
{"title": "Task name", "status": "backlog", "priority": "high", "assignee": "agent-1"}

# Update task
PUT /api/tasks/:id
{"status": "done"}

# Delete task
DELETE /api/tasks/:id
```

**Statuses:** `recurring` → `backlog` → `in_progress` → `review` → `done`  
**Priorities:** `low` | `medium` | `high` | `urgent`

### CRM Contacts

```bash
# List contacts
GET /api/contacts
GET /api/contacts?stage=meeting

# Create contact
POST /api/contacts
{"name": "Jane Smith", "email": "jane@example.com", "company": "Acme", "stage": "lead"}

# Update contact
PUT /api/contacts/:id
{"stage": "meeting", "notes": "Had discovery call"}

# Log interaction
POST /api/contacts/:id/interactions
{"type": "call", "direction": "outbound", "content": "Discussed pricing", "agent": "agent-1"}
```

**Pipeline:** `lead` → `contacted` → `replied` → `meeting` → `negotiation` → `won` | `lost`

### Activity Feed

```bash
# Log activity
POST /api/activity
{"event_type": "task_completed", "actor": "agent-1", "message": "[DEPLOYED] Shipped feature X"}

# Query activity
GET /api/activity?limit=20&actor=agent-1
```

### Team

```bash
# List team members
GET /api/team

# Add member
POST /api/team
{"name": "Agent One", "type": "agent", "role": "developer"}

# Update status
PUT /api/team/:id
{"status": "working", "current_task": "Building feature"}
```

## Integrations

### Clawdbot / Claude Code

Add the Mission Control skill to your agent workspace:

```bash
# Install skill
clawdhub install mission-control
```

Your agent can now create tasks, log activity, and coordinate work.

### Meeting Transcripts (Granola)

Paste a meeting transcript and Mission Control extracts action items:

```typescript
await api.createFromTranscript({
  items: [
    { title: "Follow up with client", assignee: "chris", dueDate: "2024-02-20" },
    { title: "Research competitors", assignee: "agent-1" },
  ]
});
```

## Development

Keep the worker running locally:

```bash
cd worker
wrangler dev
```

And Next.js in another terminal:

```bash
npm run dev
```

## License

MIT
