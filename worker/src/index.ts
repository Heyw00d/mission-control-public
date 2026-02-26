import { Hono } from 'hono';
import { cors } from 'hono/cors';

type Bindings = {
  DB: D1Database;
  API_KEY: string;
  STRIPE_SK_LIVE?: string;
  STRIPE_SK?: string;
  AGENT_FILES: R2Bucket;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
  ANTHROPIC_API_KEY?: string;
  GOOGLE_SERVICE_ACCOUNT?: string;
};

// Helper: Base64url encode
function base64url(data: string | ArrayBuffer): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let binary = '';
  bytes.forEach(b => binary += String.fromCharCode(b));
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Helper: Create JWT for Google service account
async function createGoogleJWT(serviceAccount: any, scope: string): Promise<string> {
  const header = { alg: 'RS256', typ: 'JWT' };
  const now = Math.floor(Date.now() / 1000);
  const claim = {
    iss: serviceAccount.client_email,
    sub: 'your-email@example.com', // Impersonate this user
    scope: scope,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  };

  const headerB64 = base64url(JSON.stringify(header));
  const claimB64 = base64url(JSON.stringify(claim));
  const unsignedToken = `${headerB64}.${claimB64}`;

  // Import the private key
  const pemKey = serviceAccount.private_key;
  const pemContents = pemKey.replace(/-----BEGIN PRIVATE KEY-----/, '').replace(/-----END PRIVATE KEY-----/, '').replace(/\s/g, '');
  const binaryKey = Uint8Array.from(atob(pemContents), c => c.charCodeAt(0));
  
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    binaryKey,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cryptoKey, new TextEncoder().encode(unsignedToken));
  return `${unsignedToken}.${base64url(signature)}`;
}

// Helper: Get Google access token
async function getGoogleAccessToken(serviceAccount: any, scope: string): Promise<string> {
  const jwt = await createGoogleJWT(serviceAccount, scope);
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`
  });
  const data = await response.json() as { access_token: string };
  return data.access_token;
}

// Helper: Create Gmail draft
async function createGmailDraft(accessToken: string, to: string, subject: string, body: string, threadId?: string): Promise<{ id: string; message: { id: string; threadId: string } }> {
  const message = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    body
  ].join('\r\n');
  
  const encodedMessage = base64url(message);
  
  const requestBody: any = { message: { raw: encodedMessage } };
  if (threadId) requestBody.message.threadId = threadId;
  
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: { 
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(requestBody)
  });
  return response.json() as Promise<{ id: string; message: { id: string; threadId: string } }>;
}

// Helper: Search Gmail for thread
async function findGmailThread(accessToken: string, query: string): Promise<string | null> {
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(query)}&maxResults=1`, {
    headers: { 'Authorization': `Bearer ${accessToken}` }
  });
  const data = await response.json() as { messages?: { id: string; threadId: string }[] };
  return data.messages?.[0]?.threadId || null;
}

const app = new Hono<{ Bindings: Bindings }>();

// CORS
app.use('*', cors({
  origin: '*',
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
}));

// API Key middleware (skip for health check and OPTIONS)
app.use('/api/*', async (c, next) => {
  // Skip OPTIONS preflight
  if (c.req.method === 'OPTIONS') return next();
  
  const apiKey = c.req.header('X-API-Key') || c.req.query('api_key');
  if (!apiKey || apiKey !== c.env.API_KEY) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  return next();
});

// Health check (no auth needed)
app.get('/', (c) => c.json({ 
  status: 'ok', 
  service: 'mission-control-api',
  hasAnthropicKey: !!c.env.ANTHROPIC_API_KEY,
  hasGoogleAccount: !!c.env.GOOGLE_SERVICE_ACCOUNT,
}));

// ============ TASKS ============

app.get('/api/tasks', async (c) => {
  const { status, assignee, project_id } = c.req.query();
  let query = 'SELECT * FROM tasks';
  const conditions: string[] = [];
  const params: string[] = [];

  if (status) { conditions.push('status = ?'); params.push(status); }
  if (assignee) { conditions.push('assignee = ?'); params.push(assignee); }
  if (project_id) { conditions.push('project_id = ?'); params.push(project_id); }

  if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
  query += ' ORDER BY sort_order ASC';

  const result = await c.env.DB.prepare(query).bind(...params).all();
  return c.json(result.results);
});

app.get('/api/tasks/stats', async (c) => {
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const total = await c.env.DB.prepare('SELECT COUNT(*) as count FROM tasks').first<{count: number}>();
  const inProgress = await c.env.DB.prepare('SELECT COUNT(*) as count FROM tasks WHERE status = ?').bind('in_progress').first<{count: number}>();
  const done = await c.env.DB.prepare('SELECT COUNT(*) as count FROM tasks WHERE status = ?').bind('done').first<{count: number}>();
  const thisWeek = await c.env.DB.prepare('SELECT COUNT(*) as count FROM tasks WHERE status = ? AND completed_at > ?').bind('done', weekAgo).first<{count: number}>();

  const totalCount = total?.count || 0;
  const doneCount = done?.count || 0;

  return c.json({
    total: totalCount,
    inProgress: inProgress?.count || 0,
    done: doneCount,
    thisWeek: thisWeek?.count || 0,
    completion: totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0,
  });
});

app.post('/api/tasks', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();
  const maxOrder = await c.env.DB.prepare('SELECT MAX(sort_order) as max FROM tasks WHERE status = ?').bind(body.status || 'backlog').first<{max: number}>();
  
  await c.env.DB.prepare(`
    INSERT INTO tasks (id, title, description, status, priority, assignee, project_id, due_date, created_at, updated_at, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(id, body.title, body.description || null, body.status || 'backlog', body.priority || 'medium', body.assignee || null, body.project_id || null, body.due_date || null, now, now, (maxOrder?.max || 0) + 1).run();

  // Log activity
  await c.env.DB.prepare(`
    INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    'task_created', body.created_by || 'system', body.created_by ? 'human' : 'system',
    'task', id, `Created task: ${body.title}`, now
  ).run();

  return c.json({ id, success: true });
});

app.put('/api/tasks/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const now = Date.now();
  const existing = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(id).first();
  if (!existing) return c.json({ error: 'Task not found' }, 404);

  const updates: string[] = ['updated_at = ?'];
  const params: (string | number | null)[] = [now];

  if (body.title !== undefined) { updates.push('title = ?'); params.push(body.title); }
  if (body.description !== undefined) { updates.push('description = ?'); params.push(body.description); }
  if (body.status !== undefined) { updates.push('status = ?'); params.push(body.status); }
  if (body.priority !== undefined) { updates.push('priority = ?'); params.push(body.priority); }
  if (body.assignee !== undefined) { updates.push('assignee = ?'); params.push(body.assignee); }
  if (body.project_id !== undefined) { updates.push('project_id = ?'); params.push(body.project_id); }
  if (body.due_date !== undefined) { updates.push('due_date = ?'); params.push(body.due_date); }
  if (body.sort_order !== undefined) { updates.push('sort_order = ?'); params.push(body.sort_order); }
  if (body.status === 'done' && (existing as any).status !== 'done') { updates.push('completed_at = ?'); params.push(now); }

  params.push(id);
  await c.env.DB.prepare(`UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`).bind(...params).run();

  // Log activity for status changes
  if (body.status !== undefined) {
    await c.env.DB.prepare(`
      INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID().replace(/-/g, '').slice(0, 16),
      body.status === 'done' ? 'task_completed' : 'task_updated',
      body.updated_by || 'system', body.updated_by ? 'human' : 'system',
      'task', id, `Task ${body.status === 'done' ? 'completed' : 'moved to ' + body.status}`, now
    ).run();
  }

  return c.json({ id, success: true });
});

app.delete('/api/tasks/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM tasks WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ success: true });
});

app.post('/api/tasks/bulk', async (c) => {
  const body = await c.req.json();
  const { items, project_id } = body;
  const now = Date.now();
  const ids: string[] = [];
  const maxOrder = await c.env.DB.prepare('SELECT MAX(sort_order) as max FROM tasks WHERE status = ?').bind('backlog').first<{max: number}>();
  let order = maxOrder?.max || 0;

  for (const item of items) {
    order++;
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    await c.env.DB.prepare(`INSERT INTO tasks (id, title, description, status, priority, assignee, project_id, due_date, created_at, updated_at, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, item.title, item.description || null, 'backlog', item.priority || 'medium', item.assignee || null, project_id || null, item.due_date || null, now, now, order).run();
    ids.push(id);
    
    // Log activity for each task
    await c.env.DB.prepare(`
      INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID().replace(/-/g, '').slice(0, 16),
      'task_created', item.assignee || 'system', item.assignee ? 'agent' : 'system',
      'task', id, `📋 Created task: ${item.title}`, now
    ).run();
  }
  return c.json({ ids, success: true });
});

// ============ PROJECTS ============

app.get('/api/projects', async (c) => {
  const includeArchived = c.req.query('includeArchived') === 'true';
  let query = 'SELECT * FROM projects';
  if (!includeArchived) query += ' WHERE archived = 0';
  const result = await c.env.DB.prepare(query).all();
  return c.json(result.results);
});

app.post('/api/projects', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  await c.env.DB.prepare(`INSERT INTO projects (id, name, description, color, icon, created_at, archived) VALUES (?, ?, ?, ?, ?, ?, 0)`).bind(id, body.name, body.description || null, body.color || '#6366f1', body.icon || '📁', Date.now()).run();
  return c.json({ id, success: true });
});

app.put('/api/projects/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const updates: string[] = [];
  const params: (string | number | null)[] = [];
  if (body.name !== undefined) { updates.push('name = ?'); params.push(body.name); }
  if (body.description !== undefined) { updates.push('description = ?'); params.push(body.description); }
  if (body.color !== undefined) { updates.push('color = ?'); params.push(body.color); }
  if (body.icon !== undefined) { updates.push('icon = ?'); params.push(body.icon); }
  if (body.archived !== undefined) { updates.push('archived = ?'); params.push(body.archived ? 1 : 0); }
  if (updates.length > 0) { params.push(id); await c.env.DB.prepare(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`).bind(...params).run(); }
  return c.json({ id, success: true });
});

app.delete('/api/projects/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('UPDATE tasks SET project_id = NULL WHERE project_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

// ============ TEAM ============

app.get('/api/team', async (c) => {
  const result = await c.env.DB.prepare('SELECT * FROM team ORDER BY sort_order ASC, name ASC').all();
  return c.json(result.results);
});

app.get('/api/team/:id', async (c) => {
  const result = await c.env.DB.prepare('SELECT * FROM team WHERE id = ?').bind(c.req.param('id')).first();
  if (!result) return c.json({ error: 'Not found' }, 404);
  return c.json(result);
});

app.post('/api/team', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  await c.env.DB.prepare(`INSERT INTO team (id, name, type, role, avatar, responsibilities, status, current_task, agent_id, mission) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    id, body.name, body.type, body.role || null, body.avatar || (body.type === 'human' ? '👤' : '🤖'),
    body.responsibilities || null, body.status || 'idle', body.current_task || null, body.agent_id || null, body.mission || null
  ).run();
  return c.json({ id, success: true });
});

app.put('/api/team/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const updates: string[] = [];
  const params: (string | number | null)[] = [];
  if (body.name !== undefined) { updates.push('name = ?'); params.push(body.name); }
  if (body.role !== undefined) { updates.push('role = ?'); params.push(body.role); }
  if (body.avatar !== undefined) { updates.push('avatar = ?'); params.push(body.avatar); }
  if (body.status !== undefined) { updates.push('status = ?'); params.push(body.status); }
  if (body.current_task !== undefined) { updates.push('current_task = ?'); params.push(body.current_task); }
  if (body.responsibilities !== undefined) { updates.push('responsibilities = ?'); params.push(body.responsibilities); }
  if (body.mission !== undefined) { updates.push('mission = ?'); params.push(body.mission); }
  if (body.sort_order !== undefined) { updates.push('sort_order = ?'); params.push(body.sort_order); }
  if (updates.length > 0) { params.push(id); await c.env.DB.prepare(`UPDATE team SET ${updates.join(', ')} WHERE id = ?`).bind(...params).run(); }
  return c.json({ id, success: true });
});

// ============ CONTENT ============

app.get('/api/content', async (c) => {
  const { stage } = c.req.query();
  let query = 'SELECT * FROM content';
  if (stage) query += ' WHERE stage = ?';
  query += ' ORDER BY sort_order ASC';
  const result = stage ? await c.env.DB.prepare(query).bind(stage).all() : await c.env.DB.prepare(query).all();
  return c.json(result.results);
});

app.post('/api/content', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();
  const maxOrder = await c.env.DB.prepare('SELECT MAX(sort_order) as max FROM content WHERE stage = ?').bind(body.stage || 'idea').first<{max: number}>();
  
  await c.env.DB.prepare(`INSERT INTO content (id, title, description, script, stage, platform, thumbnail_url, published_url, assignee, scheduled_date, created_at, updated_at, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    id, body.title, body.description || null, body.script || null, body.stage || 'idea',
    body.platform || null, body.thumbnail_url || null, body.published_url || null,
    body.assignee || null, body.scheduled_date || null, now, now, (maxOrder?.max || 0) + 1
  ).run();
  return c.json({ id, success: true });
});

app.put('/api/content/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const now = Date.now();
  const updates: string[] = ['updated_at = ?'];
  const params: (string | number | null)[] = [now];
  
  if (body.title !== undefined) { updates.push('title = ?'); params.push(body.title); }
  if (body.description !== undefined) { updates.push('description = ?'); params.push(body.description); }
  if (body.script !== undefined) { updates.push('script = ?'); params.push(body.script); }
  if (body.stage !== undefined) { updates.push('stage = ?'); params.push(body.stage); }
  if (body.platform !== undefined) { updates.push('platform = ?'); params.push(body.platform); }
  if (body.thumbnail_url !== undefined) { updates.push('thumbnail_url = ?'); params.push(body.thumbnail_url); }
  if (body.assignee !== undefined) { updates.push('assignee = ?'); params.push(body.assignee); }
  if (body.sort_order !== undefined) { updates.push('sort_order = ?'); params.push(body.sort_order); }
  
  params.push(id);
  await c.env.DB.prepare(`UPDATE content SET ${updates.join(', ')} WHERE id = ?`).bind(...params).run();
  return c.json({ id, success: true });
});

app.delete('/api/content/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM content WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ success: true });
});

// ============ SCHEDULED / CALENDAR ============

app.get('/api/scheduled', async (c) => {
  const result = await c.env.DB.prepare('SELECT * FROM scheduled ORDER BY scheduled_at ASC').all();
  return c.json(result.results);
});

app.post('/api/scheduled', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  await c.env.DB.prepare(`INSERT INTO scheduled (id, title, description, cron_expression, scheduled_at, recurring, agent_id, task_id, enabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    id, body.title, body.description || null, body.cron_expression || null,
    body.scheduled_at, body.recurring ? 1 : 0, body.agent_id || null, body.task_id || null, 1
  ).run();
  return c.json({ id, success: true });
});

// ============ MEMORIES ============

app.get('/api/memories', async (c) => {
  const result = await c.env.DB.prepare('SELECT * FROM memories ORDER BY date DESC LIMIT 100').all();
  return c.json(result.results);
});

app.get('/api/memories/search', async (c) => {
  const q = c.req.query('q') || '';
  const result = await c.env.DB.prepare('SELECT * FROM memories WHERE content LIKE ? ORDER BY date DESC LIMIT 50').bind(`%${q}%`).all();
  return c.json(result.results);
});

app.post('/api/memories', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  await c.env.DB.prepare(`INSERT INTO memories (id, date, content, source, tags, created_at) VALUES (?, ?, ?, ?, ?, ?)`).bind(
    id, body.date, body.content, body.source, body.tags || null, Date.now()
  ).run();
  return c.json({ id, success: true });
});

// ============ CHAT ============

app.get('/api/chat', async (c) => {
  const limit = parseInt(c.req.query('limit') || '100');
  const result = await c.env.DB.prepare('SELECT * FROM activity WHERE action = ? ORDER BY timestamp DESC LIMIT ?').bind('chat', limit).all();
  return c.json(result.results);
});

app.post('/api/chat', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  await c.env.DB.prepare(`INSERT INTO activity (id, actor_id, action, target_type, details, timestamp) VALUES (?, ?, ?, ?, ?, ?)`).bind(
    id, body.from, 'chat', body.type || 'message', JSON.stringify({ text: body.text, emoji: body.emoji }), Date.now()
  ).run();
  return c.json({ id, success: true });
});

// Server-Sent Events for real-time chat updates
app.get('/api/chat/stream', async (c) => {
  // For Cloudflare Workers, we'll use a simple polling approach since true SSE is limited
  // This endpoint returns the latest chat messages since a given timestamp
  const since = parseInt(c.req.query('since') || '0');
  const result = await c.env.DB.prepare(
    'SELECT * FROM activity WHERE action = ? AND timestamp > ? ORDER BY timestamp ASC LIMIT 50'
  ).bind('chat', since).all();
  
  return c.json({ 
    messages: result.results, 
    timestamp: Date.now(),
    count: result.results.length 
  });
});

// ============ ACTIVITY EVENTS (Audit Log) ============

app.get('/api/activity', async (c) => {
  const { actor, event_type, target_type, limit, project_id } = c.req.query();
  let query = 'SELECT * FROM activity_events';
  const conditions: string[] = [];
  const params: string[] = [];

  if (actor) { conditions.push('actor = ?'); params.push(actor); }
  if (event_type) { conditions.push('event_type = ?'); params.push(event_type); }
  if (target_type) { conditions.push('target_type = ?'); params.push(target_type); }
  if (project_id) { conditions.push('project_id = ?'); params.push(project_id); }

  if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
  query += ' ORDER BY created_at DESC LIMIT ' + (parseInt(limit || '100') || 100);

  const result = await c.env.DB.prepare(query).bind(...params).all();
  return c.json(result.results);
});

app.post('/api/activity', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();

  await c.env.DB.prepare(`
    INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, details, project_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, body.event_type, body.actor, body.actor_type || 'agent',
    body.target_type || null, body.target_id || null,
    body.message || null, body.details ? JSON.stringify(body.details) : null, 
    body.project_id || null, now
  ).run();

  return c.json({ id, success: true });
});

// ============ APPROVALS (Human-in-the-Loop) ============

app.get('/api/approvals', async (c) => {
  const { status } = c.req.query();
  let query = 'SELECT * FROM approvals';
  if (status) query += ' WHERE status = ?';
  query += ' ORDER BY created_at DESC';

  const result = status 
    ? await c.env.DB.prepare(query).bind(status).all()
    : await c.env.DB.prepare(query).all();
  return c.json(result.results);
});

app.get('/api/approvals/pending', async (c) => {
  const result = await c.env.DB.prepare(
    'SELECT * FROM approvals WHERE status = ? ORDER BY created_at DESC'
  ).bind('pending').all();
  return c.json(result.results);
});

app.post('/api/approvals', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();

  await c.env.DB.prepare(`
    INSERT INTO approvals (id, action_type, task_id, payload, confidence, status, actor, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, body.action_type, body.task_id || null,
    body.payload ? JSON.stringify(body.payload) : null,
    body.confidence || 0, 'pending', body.actor || 'unknown', now
  ).run();

  // Log activity
  await c.env.DB.prepare(`
    INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    'approval_requested', body.actor || 'unknown', 'agent',
    'approval', id, `Requested approval for: ${body.action_type}`, now
  ).run();

  return c.json({ id, success: true, status: 'pending' });
});

app.put('/api/approvals/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const now = Date.now();

  // Update approval
  await c.env.DB.prepare(`
    UPDATE approvals SET status = ?, reviewer = ?, reviewer_notes = ?, reviewed_at = ?
    WHERE id = ?
  `).bind(body.status, body.reviewer || 'owner', body.notes || null, now, id).run();

  // Log activity
  await c.env.DB.prepare(`
    INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    body.status === 'approved' ? 'approval_granted' : 'approval_rejected',
    body.reviewer || 'owner', 'human', 'approval', id,
    `${body.status === 'approved' ? 'Approved' : 'Rejected'} approval request`, now
  ).run();

  return c.json({ id, success: true, status: body.status });
});

// ============ APPROVAL RULES (Settings) ============

app.get('/api/approval-rules', async (c) => {
  const result = await c.env.DB.prepare('SELECT * FROM approval_rules ORDER BY action_type').all();
  return c.json(result.results);
});

app.put('/api/approval-rules/:action_type', async (c) => {
  const actionType = c.req.param('action_type');
  const body = await c.req.json();
  
  await c.env.DB.prepare(`
    UPDATE approval_rules SET requires_approval = ?, min_confidence = ? WHERE action_type = ?
  `).bind(body.requires_approval ? 1 : 0, body.min_confidence || 80, actionType).run();
  
  return c.json({ success: true, action_type: actionType });
});

app.post('/api/approval-rules', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  
  await c.env.DB.prepare(`
    INSERT INTO approval_rules (id, action_type, requires_approval, min_confidence, description)
    VALUES (?, ?, ?, ?, ?)
  `).bind(id, body.action_type, body.requires_approval ? 1 : 0, body.min_confidence || 80, body.description || null).run();
  
  return c.json({ id, success: true });
});

// Check if action requires approval
app.get('/api/approval-rules/check/:action_type', async (c) => {
  const actionType = c.req.param('action_type');
  const rule = await c.env.DB.prepare(
    'SELECT * FROM approval_rules WHERE action_type = ?'
  ).bind(actionType).first();
  
  if (!rule) {
    return c.json({ requires_approval: false, action_type: actionType });
  }
  
  return c.json({
    requires_approval: (rule as any).requires_approval === 1,
    min_confidence: (rule as any).min_confidence,
    action_type: actionType
  });
});

// ============ WALLETS ============

app.get('/api/wallets', async (c) => {
  const result = await c.env.DB.prepare('SELECT * FROM wallets ORDER BY name').all();
  return c.json(result.results || []);
});

app.post('/api/wallets', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();
  
  await c.env.DB.prepare(`
    INSERT INTO wallets (id, name, type, address, network, balance, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, body.name, body.type, body.address, body.network || 'solana', 
    body.balance || 0.0, now
  ).run();

  // Log activity
  await c.env.DB.prepare(`
    INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    'wallet_created', body.created_by || 'system', body.created_by ? 'human' : 'system',
    'wallet', id, `Created wallet: ${body.name}`, now
  ).run();
  
  return c.json({ id, success: true });
});

app.put('/api/wallets/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const now = Date.now();
  const updates: string[] = ['updated_at = ?'];
  const params: (string | number | null)[] = [now];
  
  if (body.name !== undefined) { updates.push('name = ?'); params.push(body.name); }
  if (body.balance !== undefined) { updates.push('balance = ?'); params.push(body.balance); }
  if (body.address !== undefined) { updates.push('address = ?'); params.push(body.address); }
  if (body.network !== undefined) { updates.push('network = ?'); params.push(body.network); }
  
  params.push(id);
  await c.env.DB.prepare(`UPDATE wallets SET ${updates.join(', ')} WHERE id = ?`).bind(...params).run();
  
  return c.json({ id, success: true });
});

app.delete('/api/wallets/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM transactions WHERE wallet_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM wallets WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

// ============ STRIPE BALANCE ============

app.get('/api/stripe/balance', async (c) => {
  const accounts: any[] = [];
  
  // LinkSwarm Stripe Account
  const stripeKey = c.env.STRIPE_SK;
  if (stripeKey) {
    try {
      const balanceRes = await fetch('https://api.stripe.com/v1/balance', {
        headers: { 'Authorization': `Bearer ${stripeKey}` }
      });
      const balance = await balanceRes.json() as any;
      
      // Get recent charges for revenue info
      const chargesRes = await fetch('https://api.stripe.com/v1/charges?limit=10', {
        headers: { 'Authorization': `Bearer ${stripeKey}` }
      });
      const charges = await chargesRes.json() as any;
      
      // Get subscriptions count
      const subsRes = await fetch('https://api.stripe.com/v1/subscriptions?status=active&limit=100', {
        headers: { 'Authorization': `Bearer ${stripeKey}` }
      });
      const subs = await subsRes.json() as any;
      
      accounts.push({
        name: 'LinkSwarm',
        icon: '🐝',
        available: balance.available?.reduce((sum: number, b: any) => sum + b.amount, 0) / 100 || 0,
        pending: balance.pending?.reduce((sum: number, b: any) => sum + b.amount, 0) / 100 || 0,
        currency: balance.available?.[0]?.currency?.toUpperCase() || 'USD',
        active_subscriptions: subs.data?.length || 0,
        recent_charges: charges.data?.slice(0, 5).map((ch: any) => ({
          id: ch.id,
          amount: ch.amount / 100,
          status: ch.status,
          customer_email: ch.billing_details?.email || ch.receipt_email,
          created: ch.created * 1000
        })) || []
      });
    } catch (err) {
      console.error('LinkSwarm Stripe error:', err);
      accounts.push({ name: 'LinkSwarm', icon: '🐝', error: 'Failed to fetch balance' });
    }
  }
  
  // Add other Stripe accounts here if needed (FabricBloc, Spendbase, etc.)
  
  return c.json({ 
    accounts,
    total_available: accounts.reduce((sum, a) => sum + (a.available || 0), 0),
    total_pending: accounts.reduce((sum, a) => sum + (a.pending || 0), 0)
  });
});

// ============ TRANSACTIONS ============

app.get('/api/transactions', async (c) => {
  const { wallet_id, agent_id, status, limit } = c.req.query();
  let query = `
    SELECT t.*, w.name as wallet_name, w.type as wallet_type 
    FROM transactions t 
    LEFT JOIN wallets w ON t.wallet_id = w.id
  `;
  const conditions: string[] = [];
  const params: string[] = [];

  if (wallet_id) { conditions.push('t.wallet_id = ?'); params.push(wallet_id); }
  if (agent_id) { conditions.push('t.agent_id = ?'); params.push(agent_id); }
  if (status) { conditions.push('t.status = ?'); params.push(status); }

  if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
  query += ' ORDER BY t.created_at DESC LIMIT ' + (parseInt(limit || '100') || 100);

  const result = await c.env.DB.prepare(query).bind(...params).all();
  return c.json(result.results);
});

app.post('/api/transactions', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();
  
  await c.env.DB.prepare(`
    INSERT INTO transactions (id, wallet_id, type, amount, token, recipient, service, agent_id, status, tx_hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, body.wallet_id, body.type, body.amount, body.token || 'USDC',
    body.recipient || null, body.service || null, body.agent_id || null,
    body.status || 'pending', body.tx_hash || null, now
  ).run();

  // Log activity
  await c.env.DB.prepare(`
    INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    'wallet_transaction', body.agent_id || 'system', body.agent_id ? 'agent' : 'system',
    'transaction', id, `${body.type} transaction: $${body.amount} ${body.token || 'USDC'}`, now
  ).run();
  
  return c.json({ id, success: true });
});

app.put('/api/transactions/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const updates: string[] = [];
  const params: (string | number | null)[] = [];
  
  if (body.status !== undefined) { updates.push('status = ?'); params.push(body.status); }
  if (body.tx_hash !== undefined) { updates.push('tx_hash = ?'); params.push(body.tx_hash); }
  if (body.service !== undefined) { updates.push('service = ?'); params.push(body.service); }
  
  if (updates.length > 0) {
    params.push(id);
    await c.env.DB.prepare(`UPDATE transactions SET ${updates.join(', ')} WHERE id = ?`).bind(...params).run();
  }
  
  return c.json({ id, success: true });
});

// ============ SPEND LIMITS ============

app.get('/api/spend-limits', async (c) => {
  const { agent_id } = c.req.query();
  let query = 'SELECT * FROM spend_limits';
  if (agent_id) query += ' WHERE agent_id = ?';
  query += ' ORDER BY agent_id, period';
  
  const result = agent_id 
    ? await c.env.DB.prepare(query).bind(agent_id).all()
    : await c.env.DB.prepare(query).all();
  return c.json(result.results);
});

app.put('/api/spend-limits', async (c) => {
  const body = await c.req.json();
  const now = Date.now();
  
  // Calculate reset time based on period
  let resetAt = now;
  const resetTime = new Date();
  if (body.period === 'daily') {
    resetTime.setDate(resetTime.getDate() + 1);
    resetTime.setHours(0, 0, 0, 0);
    resetAt = resetTime.getTime();
  } else if (body.period === 'weekly') {
    resetTime.setDate(resetTime.getDate() + (7 - resetTime.getDay()));
    resetTime.setHours(0, 0, 0, 0);
    resetAt = resetTime.getTime();
  } else if (body.period === 'monthly') {
    resetTime.setMonth(resetTime.getMonth() + 1, 1);
    resetTime.setHours(0, 0, 0, 0);
    resetAt = resetTime.getTime();
  }
  
  // Upsert spend limit
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  await c.env.DB.prepare(`
    INSERT INTO spend_limits (id, agent_id, period, max_amount, current_spent, reset_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(agent_id, period) DO UPDATE SET 
      max_amount = ?, reset_at = ?, updated_at = ?
  `).bind(
    id, body.agent_id, body.period, body.max_amount, 0.0, resetAt, now, now,
    body.max_amount, resetAt, now
  ).run();

  // Log activity
  await c.env.DB.prepare(`
    INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    'spend_limit_updated', body.updated_by || 'system', body.updated_by ? 'human' : 'system',
    'spend_limit', id, `Updated ${body.period} spend limit for ${body.agent_id}: $${body.max_amount}`, now
  ).run();
  
  return c.json({ success: true });
});

// Check if transaction is within limits (pre-flight for agents)
app.post('/api/transactions/check-limit', async (c) => {
  const body = await c.req.json();
  const { agent_id, amount } = body;
  
  if (!agent_id || !amount) {
    return c.json({ error: 'agent_id and amount required' }, 400);
  }
  
  const now = Date.now();
  
  // Get all active spend limits for this agent
  const limits = await c.env.DB.prepare(
    'SELECT * FROM spend_limits WHERE agent_id = ? AND reset_at > ?'
  ).bind(agent_id, now).all();
  
  const results = limits.results as any[];
  
  for (const limit of results) {
    if (limit.current_spent + amount > limit.max_amount) {
      return c.json({
        allowed: false,
        reason: `Would exceed ${limit.period} limit of $${limit.max_amount} (current: $${limit.current_spent})`,
        limit_type: limit.period,
        limit_amount: limit.max_amount,
        current_spent: limit.current_spent
      });
    }
  }
  
  return c.json({ 
    allowed: true,
    message: 'Transaction within all limits'
  });
});

// ============ BRIEF HENRY ============

app.post('/api/brief', async (c) => {
  const body = await c.req.json();
  const { taskId, message } = body;
  
  // Get task details
  const task = await c.env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
  if (!task) return c.json({ error: 'Task not found' }, 404);
  
  const taskData = task as { title: string; description?: string; assignee?: string; priority?: string };
  
  // Store brief in activity log
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  await c.env.DB.prepare(`
    INSERT INTO activity (id, actor_id, action, target_type, target_id, details, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, 'owner', 'brief', 'task', taskId,
    JSON.stringify({ message, task: { title: taskData.title, description: taskData.description } }),
    Date.now()
  ).run();
  
  // Send Telegram notification to Owner
  const telegramToken = c.env.TELEGRAM_BOT_TOKEN;
  const telegramChatId = c.env.TELEGRAM_CHAT_ID;
  
  if (telegramToken && telegramChatId) {
    // Format: structured so Agent-1 can parse and track the task
    const briefMessage = `📋 **TASK BRIEFED** [task:${taskId}]

**${taskData.title}**
${taskData.description ? '\n' + taskData.description + '\n' : ''}
Priority: ${taskData.priority || 'medium'} | Assignee: ${taskData.assignee || 'Unassigned'}

What would you like me to do with this task?`;
    
    try {
      await fetch(`https://api.telegram.org/bot${telegramToken}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: telegramChatId,
          text: briefMessage,
          parse_mode: 'Markdown'
        })
      });
    } catch (e) {
      console.error('Failed to send Telegram notification:', e);
    }
  }
  
  // Store as "current briefed task" so it can be referenced
  await c.env.DB.prepare(`
    INSERT OR REPLACE INTO kv_store (key, value, updated_at)
    VALUES ('current_briefed_task', ?, ?)
  `).bind(JSON.stringify({ taskId, title: taskData.title, briefedAt: Date.now() }), Date.now()).run();
  
  return c.json({ success: true, briefId: id, task });
});

// ============ CRM / CONTACTS ============

app.get('/api/contacts', async (c) => {
  const { stage, company, project_id } = c.req.query();
  let query = 'SELECT * FROM contacts';
  const conditions: string[] = [];
  const params: string[] = [];

  if (stage) { conditions.push('stage = ?'); params.push(stage); }
  if (company) { conditions.push('company = ?'); params.push(company); }
  if (project_id) { conditions.push('project_id = ?'); params.push(project_id); }

  if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
  query += ' ORDER BY updated_at DESC';

  const result = await c.env.DB.prepare(query).bind(...params).all();
  return c.json(result.results);
});

app.get('/api/contacts/stats', async (c) => {
  const lead = await c.env.DB.prepare('SELECT COUNT(*) as count FROM contacts WHERE stage = ?').bind('lead').first<{count: number}>();
  const contacted = await c.env.DB.prepare('SELECT COUNT(*) as count FROM contacts WHERE stage = ?').bind('contacted').first<{count: number}>();
  const replied = await c.env.DB.prepare('SELECT COUNT(*) as count FROM contacts WHERE stage = ?').bind('replied').first<{count: number}>();
  const meeting = await c.env.DB.prepare('SELECT COUNT(*) as count FROM contacts WHERE stage = ?').bind('meeting').first<{count: number}>();
  const negotiation = await c.env.DB.prepare('SELECT COUNT(*) as count FROM contacts WHERE stage = ?').bind('negotiation').first<{count: number}>();
  const won = await c.env.DB.prepare('SELECT COUNT(*) as count FROM contacts WHERE stage = ?').bind('won').first<{count: number}>();
  const lost = await c.env.DB.prepare('SELECT COUNT(*) as count FROM contacts WHERE stage = ?').bind('lost').first<{count: number}>();
  const total = await c.env.DB.prepare('SELECT COUNT(*) as count FROM contacts').first<{count: number}>();

  return c.json({
    total: total?.count || 0,
    lead: lead?.count || 0,
    contacted: contacted?.count || 0,
    replied: replied?.count || 0,
    meeting: meeting?.count || 0,
    negotiation: negotiation?.count || 0,
    won: won?.count || 0,
    lost: lost?.count || 0,
  });
});

app.get('/api/contacts/:id', async (c) => {
  const result = await c.env.DB.prepare('SELECT * FROM contacts WHERE id = ?').bind(c.req.param('id')).first();
  if (!result) return c.json({ error: 'Contact not found' }, 404);
  return c.json(result);
});

app.post('/api/contacts', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();

  await c.env.DB.prepare(`
    INSERT INTO contacts (id, name, email, company, role, stage, source, notes, meeting_notes_url, project_id, last_contacted_at, next_followup_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, body.name, body.email || null, body.company || null, body.role || null,
    body.stage || 'lead', body.source || null, body.notes || null, body.meeting_notes_url || null,
    body.project_id || null, body.last_contacted_at || null, body.next_followup_at || null, now, now
  ).run();

  // Log activity
  await c.env.DB.prepare(`
    INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    'contact_created', body.created_by || 'system', body.created_by ? 'agent' : 'system',
    'contact', id, `👤 Added contact: ${body.name}${body.company ? ' (' + body.company + ')' : ''}`, now
  ).run();

  return c.json({ id, success: true });
});

app.put('/api/contacts/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const now = Date.now();
  const updates: string[] = ['updated_at = ?'];
  const params: (string | number | null)[] = [now];

  if (body.name !== undefined) { updates.push('name = ?'); params.push(body.name); }
  if (body.email !== undefined) { updates.push('email = ?'); params.push(body.email); }
  if (body.company !== undefined) { updates.push('company = ?'); params.push(body.company); }
  if (body.role !== undefined) { updates.push('role = ?'); params.push(body.role); }
  if (body.stage !== undefined) { updates.push('stage = ?'); params.push(body.stage); }
  if (body.source !== undefined) { updates.push('source = ?'); params.push(body.source); }
  if (body.notes !== undefined) { updates.push('notes = ?'); params.push(body.notes); }
  if (body.meeting_notes_url !== undefined) { updates.push('meeting_notes_url = ?'); params.push(body.meeting_notes_url); }
  if (body.project_id !== undefined) { updates.push('project_id = ?'); params.push(body.project_id); }
  if (body.last_contacted_at !== undefined) { updates.push('last_contacted_at = ?'); params.push(body.last_contacted_at); }
  if (body.next_followup_at !== undefined) { updates.push('next_followup_at = ?'); params.push(body.next_followup_at); }
  if (body.opportunity_size !== undefined) { updates.push('opportunity_size = ?'); params.push(body.opportunity_size); }
  if (body.close_probability !== undefined) { updates.push('close_probability = ?'); params.push(body.close_probability); }

  params.push(id);
  await c.env.DB.prepare(`UPDATE contacts SET ${updates.join(', ')} WHERE id = ?`).bind(...params).run();
  return c.json({ id, success: true });
});

app.delete('/api/contacts/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM interactions WHERE contact_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM contacts WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

// ============ INTERACTIONS (for CRM) ============

app.get('/api/contacts/:id/interactions', async (c) => {
  const contactId = c.req.param('id');
  const result = await c.env.DB.prepare('SELECT * FROM interactions WHERE contact_id = ? ORDER BY created_at DESC').bind(contactId).all();
  return c.json(result.results);
});

app.post('/api/contacts/:id/interactions', async (c) => {
  const contactId = c.req.param('id');
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();

  await c.env.DB.prepare(`
    INSERT INTO interactions (id, contact_id, type, direction, subject, content, agent, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, contactId, body.type || 'email', body.direction || 'outbound',
    body.subject || null, body.content || null, body.agent || null, now
  ).run();

  // Update last_contacted_at on contact
  await c.env.DB.prepare('UPDATE contacts SET last_contacted_at = ?, updated_at = ? WHERE id = ?').bind(now, now, contactId).run();

  return c.json({ id, success: true });
});

// ============ MEETINGS (Granola sync) ============

app.get('/api/meetings', async (c) => {
  const { status, limit } = c.req.query();
  let query = 'SELECT * FROM meetings';
  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (status) { conditions.push('status = ?'); params.push(status); }
  if (conditions.length > 0) query += ' WHERE ' + conditions.join(' AND ');
  query += ' ORDER BY date DESC';
  if (limit) query += ` LIMIT ${parseInt(limit)}`;

  const result = await c.env.DB.prepare(query).bind(...params).all();
  return c.json(result.results);
});

app.get('/api/meetings/:id', async (c) => {
  const id = c.req.param('id');
  const meeting = await c.env.DB.prepare('SELECT * FROM meetings WHERE id = ?').bind(id).first();
  if (!meeting) return c.json({ error: 'Meeting not found' }, 404);
  return c.json(meeting);
});

app.post('/api/meetings', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();

  await c.env.DB.prepare(`
    INSERT INTO meetings (id, granola_id, title, date, highlights, transcript, transcript_url, attendees, follow_ups, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, body.granola_id || null, body.title, body.date, 
    body.highlights || null, body.transcript || null, body.transcript_url || null,
    body.attendees || null, body.follow_ups || null, body.status || 'pending', now
  ).run();

  return c.json({ id, success: true });
});

app.post('/api/meetings/bulk', async (c) => {
  const body = await c.req.json();
  const meetings = body.meetings || [];
  let inserted = 0;
  let skipped = 0;

  for (const m of meetings) {
    // Check if granola_id already exists
    if (m.granola_id) {
      const existing = await c.env.DB.prepare('SELECT id FROM meetings WHERE granola_id = ?').bind(m.granola_id).first();
      if (existing) {
        // Update existing
        await c.env.DB.prepare(`
          UPDATE meetings SET title = ?, date = ?, highlights = ?, transcript = ?, transcript_url = ?, attendees = ?, follow_ups = ?, status = ?
          WHERE granola_id = ?
        `).bind(m.title, m.date, m.highlights || null, m.transcript || null, m.transcript_url || null, m.attendees || null, m.follow_ups || null, m.status || 'pending', m.granola_id).run();
        skipped++;
        continue;
      }
    }

    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const now = Date.now();

    await c.env.DB.prepare(`
      INSERT INTO meetings (id, granola_id, title, date, highlights, transcript, transcript_url, attendees, follow_ups, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      id, m.granola_id || null, m.title, m.date,
      m.highlights || null, m.transcript || null, m.transcript_url || null,
      m.attendees || null, m.follow_ups || null, m.status || 'pending', now
    ).run();
    
    // Log activity for new meetings
    await c.env.DB.prepare(`
      INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      crypto.randomUUID().replace(/-/g, '').slice(0, 16),
      'meeting_synced', 'granola', 'system',
      'meeting', id, `📅 Meeting synced: ${m.title}`, now
    ).run();
    
    inserted++;
  }

  return c.json({ success: true, inserted, skipped });
});

app.put('/api/meetings/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const now = Date.now();

  const updates: string[] = [];
  const params: (string | number | null)[] = [];

  if (body.title !== undefined) { updates.push('title = ?'); params.push(body.title); }
  if (body.status !== undefined) { updates.push('status = ?'); params.push(body.status); }
  if (body.highlights !== undefined) { updates.push('highlights = ?'); params.push(body.highlights); }
  if (body.transcript !== undefined) { updates.push('transcript = ?'); params.push(body.transcript); }
  if (body.attendees !== undefined) { updates.push('attendees = ?'); params.push(body.attendees); }
  if (body.follow_ups !== undefined) { updates.push('follow_ups = ?'); params.push(body.follow_ups); }
  if (body.status === 'processed') { updates.push('processed_at = ?'); params.push(now); }

  if (updates.length === 0) return c.json({ error: 'No updates provided' }, 400);

  params.push(id);
  await c.env.DB.prepare(`UPDATE meetings SET ${updates.join(', ')} WHERE id = ?`).bind(...params).run();
  return c.json({ success: true });
});

app.delete('/api/meetings/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM meetings WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

app.post('/api/meetings/:id/add-to-crm', async (c) => {
  const meetingId = c.req.param('id');
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();

  // Get meeting for context
  const meeting = await c.env.DB.prepare('SELECT title FROM meetings WHERE id = ?').bind(meetingId).first<{title: string}>();

  await c.env.DB.prepare(`
    INSERT INTO contacts (id, name, email, company, role, notes, stage, source, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, body.name, body.email || null, body.company || null, body.role || null,
    body.notes || `From meeting: ${meeting?.title || meetingId}`, 'lead', 'meeting', now, now
  ).run();

  return c.json({ id, success: true });
});

app.post('/api/meetings/:id/add-task', async (c) => {
  const meetingId = c.req.param('id');
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();

  // Get meeting for context
  const meeting = await c.env.DB.prepare('SELECT title FROM meetings WHERE id = ?').bind(meetingId).first<{title: string}>();

  await c.env.DB.prepare(`
    INSERT INTO tasks (id, title, description, status, priority, assignee, created_at, updated_at, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, body.title, body.description || `From meeting: ${meeting?.title || meetingId}`,
    'backlog', body.priority || 'medium', body.assignee || null, now, now, 0
  ).run();

  // Log activity
  await c.env.DB.prepare(`
    INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    crypto.randomUUID().replace(/-/g, '').slice(0, 16),
    'task_created', body.assignee || 'system', body.assignee ? 'agent' : 'system',
    'task', id, `📋 Task from meeting: ${body.title}`, now
  ).run();

  return c.json({ id, success: true });
});

// Draft email follow-up for a meeting
app.post('/api/meetings/:id/draft-followup', async (c) => {
  const meetingId = c.req.param('id');
  const body = await c.req.json() as { to?: string };
  
  if (!c.env.ANTHROPIC_API_KEY || !c.env.GOOGLE_SERVICE_ACCOUNT) {
    return c.json({ error: 'AI or Google credentials not configured' }, 500);
  }
  
  // Get meeting details
  const meeting = await c.env.DB.prepare(`
    SELECT id, title, date, highlights, transcript, attendees, follow_ups 
    FROM meetings WHERE id = ?
  `).bind(meetingId).first<any>();
  
  if (!meeting) return c.json({ error: 'Meeting not found' }, 404);
  
  // Parse attendees to find recipient
  let attendees: { name: string; email?: string }[] = [];
  try { attendees = JSON.parse(meeting.attendees || '[]'); } catch {}
  
  // Find external attendee (not owner@)
  const externalAttendee = attendees.find(a => a.email && !a.email.includes('your-domain.com'));
  const recipientEmail = body.to || externalAttendee?.email;
  const recipientName = externalAttendee?.name || recipientEmail?.split('@')[0] || 'there';
  
  if (!recipientEmail) {
    return c.json({ error: 'No recipient email found. Add attendees or specify "to" in request.' }, 400);
  }
  
  // Parse highlights and follow-ups
  let highlights: any[] = [];
  let followUps: string[] = [];
  try { highlights = JSON.parse(meeting.highlights || '[]'); } catch {}
  try { followUps = JSON.parse(meeting.follow_ups || '[]'); } catch {}
  
  // Build context for AI
  const meetingContext = `
Meeting: ${meeting.title}
Date: ${new Date(meeting.date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
Attendees: ${attendees.map(a => a.name).join(', ')}

Highlights/Notes:
${highlights.map((h: any) => h.text || h).join('\n')}

Action Items:
${followUps.map(f => `- ${f}`).join('\n')}

${meeting.transcript ? `Transcript excerpt:\n${meeting.transcript.slice(0, 2000)}` : ''}
`.trim();

  // Generate email with Claude
  const aiResponse = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': c.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 1024,
      messages: [{
        role: 'user',
        content: `You are drafting a follow-up email from Owner after a meeting. Write like a friendly human, not AI.

${meetingContext}

Write a brief, professional follow-up email to ${recipientName} (${recipientEmail}):
- Thank them for the meeting
- Summarize 2-3 key points discussed
- List clear action items (who's doing what)
- End with next steps or a question to keep momentum

Keep it under 200 words. Be warm but professional. Sign off as "Owner" only (no last name needed).

Return ONLY the email body, no subject line.`
      }]
    })
  });
  
  const aiData = await aiResponse.json() as { content: { text: string }[] };
  const emailBody = aiData.content?.[0]?.text || 'Error generating email';
  
  // Create Gmail draft
  const serviceAccount = JSON.parse(c.env.GOOGLE_SERVICE_ACCOUNT);
  const accessToken = await getGoogleAccessToken(serviceAccount, 'https://www.googleapis.com/auth/gmail.compose https://www.googleapis.com/auth/gmail.readonly');
  
  // Try to find existing thread
  const threadId = await findGmailThread(accessToken, `subject:"${meeting.title}" to:${recipientEmail}`);
  
  const subject = threadId ? `Re: ${meeting.title}` : `Following up: ${meeting.title}`;
  const draft = await createGmailDraft(accessToken, recipientEmail, subject, emailBody, threadId || undefined);
  
  return c.json({ 
    success: true, 
    draftId: draft.id,
    to: recipientEmail,
    subject,
    body: emailBody,
    threadId: draft.message?.threadId,
    gmailUrl: `https://mail.google.com/mail/u/0/#drafts`
  });
});

// ============ PRODUCT DEMOS / UPDATE VIDEOS ============

app.get('/api/demos', async (c) => {
  const result = await c.env.DB.prepare('SELECT * FROM product_demos ORDER BY created_at DESC').all();
  return c.json(result.results);
});

app.get('/api/demos/:id', async (c) => {
  const result = await c.env.DB.prepare('SELECT * FROM product_demos WHERE id = ?').bind(c.req.param('id')).first();
  if (!result) return c.json({ error: 'Not found' }, 404);
  return c.json(result);
});

app.post('/api/demos', async (c) => {
  const body = await c.req.json();
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const now = Date.now();
  
  await c.env.DB.prepare(`
    INSERT INTO product_demos (id, title, description, video_url, thumbnail_url, duration_seconds, feature_area, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    id, 
    body.title, 
    body.description || null,
    body.video_url,
    body.thumbnail_url || null,
    body.duration_seconds || null,
    body.feature_area || null,
    body.created_by || 'agent-1',
    now
  ).run();
  
  // Log activity
  const activityId = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const createdBy = body.created_by || 'agent-1';
  const featureArea = body.feature_area ? ` (${body.feature_area})` : '';
  await c.env.DB.prepare(`
    INSERT INTO activity_events (id, event_type, actor, actor_type, target_type, target_id, message, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).bind(
    activityId,
    'video_created',
    createdBy,
    'agent',
    'demo',
    id,
    `🎬 Created feature video: "${body.title}"${featureArea}`,
    now
  ).run();
  
  return c.json({ id, success: true });
});

app.put('/api/demos/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json();
  const updates: string[] = [];
  const params: (string | number | null)[] = [];
  
  if (body.title !== undefined) { updates.push('title = ?'); params.push(body.title); }
  if (body.description !== undefined) { updates.push('description = ?'); params.push(body.description); }
  if (body.video_url !== undefined) { updates.push('video_url = ?'); params.push(body.video_url); }
  if (body.thumbnail_url !== undefined) { updates.push('thumbnail_url = ?'); params.push(body.thumbnail_url); }
  if (body.duration_seconds !== undefined) { updates.push('duration_seconds = ?'); params.push(body.duration_seconds); }
  if (body.feature_area !== undefined) { updates.push('feature_area = ?'); params.push(body.feature_area); }
  
  if (updates.length === 0) return c.json({ error: 'No updates' }, 400);
  
  params.push(id);
  await c.env.DB.prepare(`UPDATE product_demos SET ${updates.join(', ')} WHERE id = ?`).bind(...params).run();
  return c.json({ id, success: true });
});

app.delete('/api/demos/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM product_demos WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

// Upload video to R2 and return URL
app.post('/api/demos/upload', async (c) => {
  const formData = await c.req.formData();
  const file = formData.get('file') as File;
  const title = formData.get('title') as string || 'untitled';
  
  if (!file) return c.json({ error: 'No file provided' }, 400);
  
  const ext = file.name.split('.').pop() || 'mp4';
  const filename = `demos/${Date.now()}-${title.toLowerCase().replace(/[^a-z0-9]/g, '-')}.${ext}`;
  
  const arrayBuffer = await file.arrayBuffer();
  await c.env.AGENT_FILES.put(filename, arrayBuffer, {
    httpMetadata: { contentType: file.type }
  });
  
  // R2 public URL (assuming public bucket or use signed URL)
  const videoUrl = `https://pub-mc-files.r2.dev/${filename}`;
  
  return c.json({ 
    success: true, 
    filename,
    video_url: videoUrl,
    size: file.size
  });
});

// ============ DB MIGRATIONS (add columns if missing) ============

// Get current briefed task
app.get('/api/brief/current', async (c) => {
  try {
    const result = await c.env.DB.prepare('SELECT value FROM kv_store WHERE key = ?').bind('current_briefed_task').first<{value: string}>();
    if (!result) return c.json({ task: null });
    return c.json({ task: JSON.parse(result.value) });
  } catch {
    return c.json({ task: null });
  }
});

app.get('/api/migrate', async (c) => {
  const migrations: string[] = [];
  
  // Create kv_store table if it doesn't exist
  try {
    await c.env.DB.prepare('SELECT key FROM kv_store LIMIT 1').first();
  } catch {
    await c.env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS kv_store (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at INTEGER
      )
    `).run();
    migrations.push('Created kv_store table');
  }
  
  // Create product_demos table if it doesn't exist
  try {
    await c.env.DB.prepare('SELECT id FROM product_demos LIMIT 1').first();
  } catch {
    await c.env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS product_demos (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT,
        video_url TEXT NOT NULL,
        thumbnail_url TEXT,
        duration_seconds INTEGER,
        feature_area TEXT,
        created_by TEXT DEFAULT 'agent-1',
        created_at INTEGER NOT NULL
      )
    `).run();
    migrations.push('Created product_demos table');
  }
  
  // Add mission column to team table if it doesn't exist
  try {
    await c.env.DB.prepare('SELECT mission FROM team LIMIT 1').first();
  } catch {
    await c.env.DB.prepare('ALTER TABLE team ADD COLUMN mission TEXT').run();
    migrations.push('Added mission column to team table');
  }
  
  // Add sort_order column to team table if it doesn't exist
  try {
    await c.env.DB.prepare('SELECT sort_order FROM team LIMIT 1').first();
  } catch {
    await c.env.DB.prepare('ALTER TABLE team ADD COLUMN sort_order INTEGER DEFAULT 99').run();
    migrations.push('Added sort_order column to team table');
  }
  
  // Add project_id column to contacts table if it doesn't exist
  try {
    await c.env.DB.prepare('SELECT project_id FROM contacts LIMIT 1').first();
  } catch {
    await c.env.DB.prepare('ALTER TABLE contacts ADD COLUMN project_id TEXT').run();
    migrations.push('Added project_id column to contacts table');
  }
  
  // Add project_id column to activity_events table if it doesn't exist
  try {
    await c.env.DB.prepare('SELECT project_id FROM activity_events LIMIT 1').first();
  } catch {
    await c.env.DB.prepare('ALTER TABLE activity_events ADD COLUMN project_id TEXT').run();
    migrations.push('Added project_id column to activity_events table');
  }
  
  // Add meeting_notes_url column to contacts table if it doesn't exist
  try {
    await c.env.DB.prepare('SELECT meeting_notes_url FROM contacts LIMIT 1').first();
  } catch {
    await c.env.DB.prepare('ALTER TABLE contacts ADD COLUMN meeting_notes_url TEXT').run();
    migrations.push('Added meeting_notes_url column to contacts table');
  }

  // Create wallet tables if they don't exist
  try {
    await c.env.DB.prepare('SELECT id FROM wallets LIMIT 1').first();
  } catch {
    // Create wallets table
    await c.env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS wallets (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
        name TEXT NOT NULL,
        type TEXT NOT NULL,
        address TEXT NOT NULL,
        network TEXT NOT NULL DEFAULT 'solana',
        balance REAL NOT NULL DEFAULT 0.0,
        updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
      )
    `).run();
    
    await c.env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_wallets_type ON wallets(type)').run();
    migrations.push('Created wallets table');
  }

  // Create transactions table if it doesn't exist
  try {
    await c.env.DB.prepare('SELECT id FROM transactions LIMIT 1').first();
  } catch {
    await c.env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
        wallet_id TEXT NOT NULL,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        token TEXT NOT NULL DEFAULT 'USDC',
        recipient TEXT,
        service TEXT,
        agent_id TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        tx_hash TEXT,
        created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
      )
    `).run();
    
    await c.env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_transactions_wallet ON transactions(wallet_id)').run();
    await c.env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_transactions_agent ON transactions(agent_id)').run();
    await c.env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_transactions_status ON transactions(status)').run();
    await c.env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_transactions_created ON transactions(created_at)').run();
    migrations.push('Created transactions table');
  }

  // Create spend_limits table if it doesn't exist
  try {
    await c.env.DB.prepare('SELECT id FROM spend_limits LIMIT 1').first();
  } catch {
    await c.env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS spend_limits (
        id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(8)))),
        agent_id TEXT NOT NULL,
        period TEXT NOT NULL,
        max_amount REAL NOT NULL,
        current_spent REAL NOT NULL DEFAULT 0.0,
        reset_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
        updated_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
      )
    `).run();
    
    await c.env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_spend_limits_agent ON spend_limits(agent_id)').run();
    await c.env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_spend_limits_period ON spend_limits(period)').run();
    migrations.push('Created spend_limits table');
  }
  
  return c.json({ success: true, migrations });
});


// ============ AGENT WORKSPACE FILE ACCESS ============

// List files in agent's workspace directory from R2
app.get('/api/agents/:id/files', async (c) => {
  const agentId = c.req.param('id');
  if (!agentId) {
    return c.json({ error: 'Agent ID required' }, 400);
  }
  
  try {
    const prefix = `agents/${agentId}/`;
    const objects = await c.env.AGENT_FILES.list({ prefix });
    
    const files = objects.objects.map(obj => ({
      name: obj.key.replace(prefix, ''),
      path: obj.key,
      size: obj.size,
      lastModified: obj.uploaded,
      etag: obj.etag
    }));
    
    return c.json({
      agentId,
      files,
      count: files.length
    });
  } catch (error) {
    console.error('R2 list error:', error);
    return c.json({ 
      error: 'Failed to list agent files',
      message: error.message || 'R2 storage error'
    }, 500);
  }
});

// Read a specific file from agent workspace from R2
app.get('/api/workspace/file', async (c) => {
  const agent = c.req.query('agent');
  const file = c.req.query('file');
  
  if (!agent || !file) {
    return c.json({ error: 'Both agent and file parameters required' }, 400);
  }
  
  try {
    const key = `agents/${agent}/${file}`;
    const object = await c.env.AGENT_FILES.get(key);
    
    if (!object) {
      return c.json({ 
        error: 'File not found',
        agent,
        file,
        key
      }, 404);
    }
    
    const content = await object.text();
    const metadata = object.customMetadata || {};
    
    return c.json({
      agent,
      file,
      content,
      metadata: {
        size: object.size,
        lastModified: object.uploaded,
        etag: object.etag,
        ...metadata
      }
    });
  } catch (error) {
    console.error('R2 get error:', error);
    return c.json({ 
      error: 'Failed to read file',
      message: error.message || 'R2 storage error',
      agent,
      file
    }, 500);
  }
});

// Enhanced memory search that includes R2 objects
app.get('/api/memory/search', async (c) => {
  const query = c.req.query('q');
  const agent = c.req.query('agent');
  
  if (!query) {
    return c.json({ error: 'Search query required' }, 400);
  }
  
  try {
    let dbResults = { results: [] };
    let dbError = null;
    
    // Try to search the database (existing functionality)
    try {
      dbResults = await c.env.DB.prepare('SELECT * FROM memories WHERE content LIKE ? ORDER BY date DESC LIMIT 25').bind(`%${query}%`).all();
    } catch (error) {
      console.warn('Database search failed:', error);
      dbError = 'Database table not available';
    }
    
    // Search R2 files
    let fileResults = [];
    let fileError = null;
    try {
      const searchPrefixes = agent ? [`agents/${agent}/`] : ['memory/', 'agents/'];
      const queryLower = query.toLowerCase();
      
      for (const prefix of searchPrefixes) {
        const objects = await c.env.AGENT_FILES.list({ prefix });
        
        for (const obj of objects.objects) {
          if (!obj.key.endsWith('.md')) continue;
          
          try {
            const object = await c.env.AGENT_FILES.get(obj.key);
            if (!object) continue;
            
            const content = await object.text();
            
            // Simple text search - check if content contains query (case-insensitive)
            if (content.toLowerCase().includes(queryLower)) {
              // Extract context around matches (first 200 chars containing the query)
              const matchIndex = content.toLowerCase().indexOf(queryLower);
              const contextStart = Math.max(0, matchIndex - 100);
              const contextEnd = Math.min(content.length, matchIndex + 200);
              const context = content.substring(contextStart, contextEnd);
              
              fileResults.push({
                file: obj.key,
                type: obj.key.startsWith('memory/') ? 'memory' : 'agent',
                agent: obj.key.startsWith('agents/') ? obj.key.split('/')[1] : null,
                content: context,
                size: obj.size,
                lastModified: obj.uploaded,
                matches: (content.toLowerCase().match(new RegExp(queryLower, 'g')) || []).length
              });
            }
          } catch (objError) {
            console.warn(`Failed to search object ${obj.key}:`, objError);
            // Continue with other files
          }
        }
      }
      
      // Sort by relevance (number of matches, then by last modified)
      fileResults.sort((a, b) => {
        if (a.matches !== b.matches) return b.matches - a.matches;
        return new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime();
      });
      
      // Limit results
      fileResults = fileResults.slice(0, 25);
      
    } catch (error) {
      console.warn('R2 search failed:', error);
      fileError = 'R2 storage error: ' + (error.message || 'Unknown error');
    }
    
    // Combine results
    const combinedResults = {
      query,
      agent: agent || null,
      database: {
        results: dbResults.results || [],
        count: (dbResults.results || []).length,
        error: dbError
      },
      filesystem: {
        results: fileResults,
        count: fileResults.length,
        error: fileError
      },
      totalFound: (dbResults.results || []).length + fileResults.length
    };
    
    return c.json(combinedResults);
  } catch (error) {
    console.error('Memory search failed:', error);
    return c.json({
      query,
      agent: agent || null,
      database: {
        results: [],
        count: 0,
        error: 'Search failed'
      },
      filesystem: {
        results: [],
        count: 0,
        error: 'Search failed'
      },
      totalFound: 0
    }, 500);
  }
});

// ============ PROXY (for CORS bypass) ============

app.get('/api/proxy', async (c) => {
  const url = c.req.query('url');
  if (!url) {
    return c.json({ error: 'URL required' }, 400);
  }
  
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; MissionControl/1.0)'
      }
    });
    const html = await response.text();
    return c.text(html);
  } catch (error) {
    return c.json({ error: 'Failed to fetch URL' }, 500);
  }
});

// ============ SERVICE BALANCE (for Connections page) ============

app.get('/api/service-balance/:service', async (c) => {
  const service = c.req.param('service').toLowerCase();
  
  try {
    switch (service) {
      case 'anthropic': {
        // Anthropic doesn't have a public credits API
        // We could track usage ourselves but for now return status
        return c.json({ balance: 'Pay-as-you-go', status: 'active' });
      }
      
      case 'openai': {
        // OpenAI billing requires dashboard access, not API
        return c.json({ balance: 'API Active', status: 'active' });
      }
      
      case 'brave': {
        // Brave Search API - check usage (they have a usage endpoint)
        // For now return estimated based on plan
        return c.json({ 
          credits: null, 
          balance: '2000/mo plan',
          status: 'active',
          note: 'Usage tracking not available via API'
        });
      }
      
      case 'resend': {
        // Resend has domain/email stats but not direct credit balance in free tier
        return c.json({ 
          credits: null,
          balance: '3000 emails/mo (free)',
          status: 'active',
          note: 'Check dashboard for usage'
        });
      }
      
      case 'recraft': {
        // Recraft API doesn't expose credits balance
        return c.json({ 
          credits: null,
          balance: 'Check dashboard',
          status: 'active',
          note: 'Credits visible in Recraft dashboard'
        });
      }
      
      case 'stripe': {
        // Can get actual Stripe balance
        const stripeKey = c.env.STRIPE_SK_LIVE || c.env.STRIPE_SK;
        if (!stripeKey) {
          return c.json({ error: 'Stripe not configured' }, 404);
        }
        
        const res = await fetch('https://api.stripe.com/v1/balance', {
          headers: { 'Authorization': `Bearer ${stripeKey}` }
        });
        const data = await res.json() as any;
        
        const available = data.available?.reduce((sum: number, b: any) => sum + b.amount, 0) / 100 || 0;
        const pending = data.pending?.reduce((sum: number, b: any) => sum + b.amount, 0) / 100 || 0;
        
        return c.json({
          balance: `$${available.toFixed(2)} available`,
          available,
          pending,
          status: 'active'
        });
      }
      
      default:
        return c.json({ 
          error: 'Unknown service',
          note: 'Balance check not implemented for this service'
        }, 404);
    }
  } catch (error) {
    console.error(`Service balance check failed for ${service}:`, error);
    return c.json({ error: 'Failed to check balance' }, 500);
  }
});

// Get all service balances at once
app.get('/api/service-balances', async (c) => {
  const services = ['anthropic', 'openai', 'brave', 'resend', 'recraft', 'stripe'];
  const results: Record<string, any> = {};
  
  for (const service of services) {
    try {
      // Reuse the individual endpoint logic
      const url = new URL(c.req.url);
      url.pathname = `/api/service-balance/${service}`;
      
      // Simple inline check for each service
      switch (service) {
        case 'anthropic':
          results[service] = { balance: 'Pay-as-you-go', status: 'active' };
          break;
        case 'openai':
          results[service] = { balance: 'API Active', status: 'active' };
          break;
        case 'brave':
          results[service] = { balance: '2000/mo plan', status: 'active' };
          break;
        case 'resend':
          results[service] = { balance: '3000 emails/mo', status: 'active' };
          break;
        case 'recraft':
          results[service] = { balance: 'Check dashboard', status: 'active' };
          break;
        case 'stripe':
          const stripeKey = c.env.STRIPE_SK_LIVE || c.env.STRIPE_SK;
          if (stripeKey) {
            try {
              const res = await fetch('https://api.stripe.com/v1/balance', {
                headers: { 'Authorization': `Bearer ${stripeKey}` }
              });
              const data = await res.json() as any;
              const available = data.available?.reduce((sum: number, b: any) => sum + b.amount, 0) / 100 || 0;
              results[service] = { balance: `$${available.toFixed(2)}`, available, status: 'active' };
            } catch {
              results[service] = { balance: 'Error', status: 'error' };
            }
          } else {
            results[service] = { balance: 'Not configured', status: 'inactive' };
          }
          break;
      }
    } catch {
      results[service] = { error: 'Failed to check' };
    }
  }
  
  return c.json({ services: results, checkedAt: Date.now() });
});

export default app;
