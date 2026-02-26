# AGENTS.md - Mission Control

This file provides context for AI coding agents working on Mission Control.

## Setup Commands

```bash
# Install dependencies
npm install

# Run dev server
npm run dev

# Build for production
npm run build

# Deploy frontend (Cloudflare Pages)
wrangler pages deploy out --project-name=mission-control

# Deploy API worker
cd worker && wrangler deploy
```

## Project Structure

```
mission-control/
├── src/
│   ├── app/           # Next.js app router pages
│   ├── components/    # Reusable React components
│   └── lib/           # API client, utilities
├── worker/
│   └── src/index.ts   # Cloudflare Worker API (Hono)
├── schema.sql         # D1 database schema
└── public/            # Static assets
```

## Code Style

- **TypeScript** — Strict mode enabled
- **React** — Functional components with hooks
- **Tailwind CSS** — Utility-first styling
- **Hono** — Lightweight API framework for Worker

### Conventions
- Single quotes for strings
- No semicolons
- 2-space indentation
- Descriptive variable names

## API Patterns

All endpoints require `X-API-Key` header:

```typescript
// Frontend API client (src/lib/api.ts)
const res = await fetch(`${API_BASE}/api/tasks`, {
  headers: {
    'X-API-Key': API_KEY,
    'Content-Type': 'application/json'
  }
})
```

### Common Endpoints
- `GET /api/tasks` — List tasks (filterable)
- `POST /api/tasks` — Create task
- `PUT /api/tasks/:id` — Update task
- `POST /api/activity` — Log activity event
- `GET /api/team` — List team members

## Testing

```bash
# Lint code
npm run lint

# Type check
npx tsc --noEmit

# Build (validates everything)
npm run build
```

## Database Schema

Key tables in `schema.sql`:
- `tasks` — Kanban board items
- `projects` — Project groupings
- `contacts` — CRM pipeline
- `activity_events` — Activity feed
- `team_members` — Agents and humans
- `meetings` — Synced meeting notes

## Environment Variables

```bash
# .env.local
NEXT_PUBLIC_API_URL=https://your-worker.workers.dev
NEXT_PUBLIC_API_KEY=your-api-key
```

## Deployment

1. **API Worker** — `cd worker && wrangler deploy`
2. **Frontend** — `npm run build && wrangler pages deploy out`

Both deploy to Cloudflare (Workers + Pages).

## Contributing

1. Create feature branch
2. Make changes
3. Run `npm run build` to validate
4. Commit with descriptive message
5. Open PR
