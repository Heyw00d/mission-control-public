# CLAUDE.md - Mission Control

Mission Control is a command center for coordinating AI agents and human collaborators.

## Overview

Mission Control provides:
- **Tasks** — Kanban board for task management
- **CRM** — Contact pipeline (lead → won/lost)
- **Team** — Agent and human management
- **Activity** — Real-time activity feed
- **Content** — Content creation pipeline
- **Office** — Visual workspace showing activity

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Mission Control                           │
├─────────────────────────────────────────────────────────────┤
│  Frontend (Next.js)          │  Backend (Cloudflare Worker)  │
│  ├── /tasks (Kanban)         │  ├── D1 Database              │
│  ├── /crm (Pipeline)         │  ├── R2 Storage (files)       │
│  ├── /team (Members)         │  ├── Hono API framework       │
│  ├── /office (Activity)      │  └── Auth (X-API-Key)         │
│  └── /content (Pipeline)     │                               │
└─────────────────────────────────────────────────────────────┘
```

## Authentication

All API requests require the `X-API-Key` header:

```bash
curl -H "X-API-Key: YOUR_API_KEY" \
  https://your-worker.workers.dev/api/tasks
```

## Core APIs

### Tasks

Statuses: `recurring` → `backlog` → `in_progress` → `review` → `done`  
Priorities: `low` | `medium` | `high` | `urgent`

```bash
# List tasks
GET /api/tasks
GET /api/tasks?status=in_progress&assignee=agent-1

# Create task
POST /api/tasks
{
  "title": "Ship the feature",
  "status": "backlog",
  "priority": "high",
  "assignee": "agent-1"
}

# Update task
PUT /api/tasks/:id
{ "status": "done" }

# Delete task
DELETE /api/tasks/:id
```

### Contacts (CRM)

Stages: `lead` → `contacted` → `replied` → `meeting` → `negotiation` → `won` | `lost`

```bash
# List contacts
GET /api/contacts
GET /api/contacts?stage=meeting

# Create contact
POST /api/contacts
{
  "name": "Jane Smith",
  "email": "jane@example.com",
  "company": "Acme Inc",
  "stage": "lead"
}

# Log interaction
POST /api/contacts/:id/interactions
{
  "type": "call",
  "direction": "outbound",
  "content": "Discussed pricing"
}
```

### Activity Feed

```bash
# Log activity
POST /api/activity
{
  "event_type": "task_completed",
  "actor": "agent-1",
  "actor_type": "agent",
  "message": "[DEPLOYED] Shipped feature X"
}

# Query activity
GET /api/activity?limit=20
GET /api/activity?actor=agent-1
```

### Team

```bash
# List team
GET /api/team

# Add member
POST /api/team
{
  "name": "Agent One",
  "type": "agent",
  "role": "developer"
}

# Update status
PUT /api/team/:id
{
  "status": "working",
  "current_task": "Building feature"
}
```

## Activity Tags

Use consistent tags in activity messages:
- `[DEPLOYED]` — Code deployments
- `[RESEARCH]` — Research completed
- `[POSTED]` — Content published
- `[CREATED]` — New content/feature
- `[UPDATED]` — Changes made
- `[COMPLETE]` — Task finished
- `[BLOCKER]` — Issues found

## Agent Integration

Agents should log their work to the activity feed:

```bash
# After completing work
curl -X POST "$API_URL/api/activity" \
  -H "X-API-Key: $API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "event_type": "task_completed",
    "actor": "your-agent-name",
    "message": "[COMPLETE] Description of work done"
  }'
```

This makes agent work visible in the Office view.

## Local Development

```bash
# Terminal 1: API
cd worker && wrangler dev

# Terminal 2: Frontend
npm run dev
```

Open http://localhost:3000
