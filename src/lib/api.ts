const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';
const API_KEY = process.env.NEXT_PUBLIC_API_KEY || '';

export async function fetchAPI<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY,
      ...options?.headers,
    },
  });
  if (!res.ok) {
    throw new Error(`API error: ${res.status}`);
  }
  return res.json();
}

// Tasks
export const tasksAPI = {
  list: (params?: { status?: string; assignee?: string; project_id?: string }) => {
    const query = new URLSearchParams(params as Record<string, string>).toString();
    return fetchAPI<Task[]>(`/api/tasks${query ? `?${query}` : ''}`);
  },
  stats: () => fetchAPI<TaskStats>('/api/tasks/stats'),
  create: (data: Partial<Task>) => fetchAPI<{ id: string }>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: Partial<Task>) => fetchAPI<{ id: string }>(`/api/tasks/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI<{ success: boolean }>(`/api/tasks/${id}`, {
    method: 'DELETE',
  }),
  bulkCreate: (items: Partial<Task>[], project_id?: string) => 
    fetchAPI<{ ids: string[] }>('/api/tasks/bulk', {
      method: 'POST',
      body: JSON.stringify({ items, project_id }),
    }),
};

// Projects
export const projectsAPI = {
  list: (includeArchived = false) => 
    fetchAPI<Project[]>(`/api/projects${includeArchived ? '?includeArchived=true' : ''}`),
  create: (data: Partial<Project>) => fetchAPI<{ id: string }>('/api/projects', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: Partial<Project>) => fetchAPI<{ id: string }>(`/api/projects/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI<{ success: boolean }>(`/api/projects/${id}`, {
    method: 'DELETE',
  }),
};

// Team
export const teamAPI = {
  list: () => fetchAPI<TeamMember[]>('/api/team'),
  get: (id: string) => fetchAPI<TeamMember>(`/api/team/${id}`),
  create: (data: Partial<TeamMember>) => fetchAPI<{ id: string }>('/api/team', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: Partial<TeamMember>) => fetchAPI<{ id: string }>(`/api/team/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
};

// Content
export const contentAPI = {
  list: (params?: { stage?: string }) => {
    const query = new URLSearchParams(params as Record<string, string>).toString();
    return fetchAPI<Content[]>(`/api/content${query ? `?${query}` : ''}`);
  },
  create: (data: Partial<Content>) => fetchAPI<{ id: string }>('/api/content', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: Partial<Content>) => fetchAPI<{ id: string }>(`/api/content/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI<{ success: boolean }>(`/api/content/${id}`, {
    method: 'DELETE',
  }),
};

// Scheduled / Calendar
export const scheduledAPI = {
  list: () => fetchAPI<ScheduledTask[]>('/api/scheduled'),
  create: (data: Partial<ScheduledTask>) => fetchAPI<{ id: string }>('/api/scheduled', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
};

// Memories
export const memoriesAPI = {
  list: () => fetchAPI<Memory[]>('/api/memories'),
  search: (query: string, agentId?: string) => {
    // Use enhanced search that includes both database and filesystem
    const params = new URLSearchParams({ q: query });
    if (agentId) params.set('agent', agentId);
    return fetchAPI<EnhancedMemorySearchResponse>(`/api/memory/search?${params.toString()}`);
  },
  create: (data: Partial<Memory>) => fetchAPI<{ id: string }>('/api/memories', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
};

// Chat
export const chatAPI = {
  list: (limit?: number) => {
    const query = limit ? `?limit=${limit}` : '';
    return fetchAPI<ChatMessage[]>(`/api/chat${query}`);
  },
  send: (data: { from: string; text: string; type?: string }) => 
    fetchAPI<{ id: string }>('/api/chat', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  // Get messages since timestamp for real-time updates
  stream: (since: number) => 
    fetchAPI<{ messages: ChatMessage[]; timestamp: number; count: number }>(`/api/chat/stream?since=${since}`),
};

// Types
export interface Task {
  id: string;
  title: string;
  description?: string;
  status: string;
  priority: string;
  assignee?: string;
  project_id?: string;
  due_date?: string;
  created_at: number;
  updated_at: number;
  completed_at?: number;
  sort_order: number;
}

export interface TaskStats {
  total: number;
  inProgress: number;
  done: number;
  thisWeek: number;
  completion: number;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  color: string;
  icon: string;
  created_at: number;
  archived: boolean;
}

export interface TeamMember {
  id: string;
  name: string;
  type: string;
  role?: string;
  avatar?: string;
  responsibilities?: string;
  status: string;
  current_task?: string;
  agent_id?: string;
  description?: string;
  heartbeat?: string;
  model?: string;
  color?: string;
  mission?: string;
}

export interface Content {
  id: string;
  title: string;
  description?: string;
  script?: string;
  stage: string;
  platform?: string;
  thumbnail_url?: string;
  published_url?: string;
  assignee?: string;
  scheduled_date?: string;
  created_at: number;
  updated_at: number;
  sort_order: number;
}

export interface ScheduledTask {
  id: string;
  title: string;
  description?: string;
  cron_expression?: string;
  scheduled_at: number;
  recurring: boolean;
  agent_id?: string;
  task_id?: string;
  last_run?: number;
  next_run?: number;
  enabled: boolean;
}

export interface Memory {
  id: string;
  date: string;
  content: string;
  source: string;
  tags?: string;
  created_at: number;
}

export interface ChatMessage {
  id: string;
  from: string;
  text: string;
  type: string;
  emoji?: string;
  timestamp: number;
}

// CRM Types
export interface Contact {
  id: string;
  name: string;
  email?: string;
  company?: string;
  role?: string;
  stage: string;
  source?: string;
  notes?: string;
  meeting_notes_url?: string;
  project_id?: string;
  last_contacted_at?: number;
  next_followup_at?: number;
  created_at: number;
  updated_at: number;
  opportunity_size?: number;
  close_probability?: number;
}

export interface Interaction {
  id: string;
  contact_id: string;
  type: string;
  direction: string;
  subject?: string;
  content?: string;
  agent?: string;
  created_at: number;
}

export interface ContactStats {
  total: number;
  lead: number;
  contacted: number;
  replied: number;
  meeting: number;
  negotiation: number;
  won: number;
  lost: number;
}

// Activity Events API
export interface ActivityEvent {
  id: string;
  event_type: string;
  actor: string;
  actor_type: string;
  target_type?: string;
  target_id?: string;
  message?: string;
  details?: string;
  project_id?: string;
  created_at: number;
}

export const activityAPI = {
  list: (params?: { actor?: string; event_type?: string; limit?: number; project_id?: string }) => {
    const query = new URLSearchParams(params as Record<string, string>).toString();
    return fetchAPI<ActivityEvent[]>(`/api/activity${query ? `?${query}` : ''}`);
  },
  log: (data: Partial<ActivityEvent>) => fetchAPI<{ id: string }>('/api/activity', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
};

// Approvals API
export interface Approval {
  id: string;
  action_type: string;
  task_id?: string;
  payload?: string;
  confidence: number;
  status: 'pending' | 'approved' | 'rejected';
  actor: string;
  reviewer?: string;
  reviewer_notes?: string;
  created_at: number;
  reviewed_at?: number;
}

export const approvalsAPI = {
  list: (status?: string) => {
    const query = status ? `?status=${status}` : '';
    return fetchAPI<Approval[]>(`/api/approvals${query}`);
  },
  pending: () => fetchAPI<Approval[]>('/api/approvals/pending'),
  create: (data: Partial<Approval>) => fetchAPI<{ id: string }>('/api/approvals', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  review: (id: string, data: { status: 'approved' | 'rejected'; reviewer?: string; notes?: string }) =>
    fetchAPI<{ id: string; success: boolean }>(`/api/approvals/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
};

// Approval Rules API
export interface ApprovalRule {
  id: string;
  action_type: string;
  requires_approval: number;
  min_confidence: number;
  description?: string;
  created_at: number;
}

export const approvalRulesAPI = {
  list: () => fetchAPI<ApprovalRule[]>('/api/approval-rules'),
  update: (actionType: string, data: { requires_approval: boolean; min_confidence: number }) =>
    fetchAPI<{ success: boolean }>(`/api/approval-rules/${actionType}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  create: (data: Partial<ApprovalRule>) => fetchAPI<{ id: string }>('/api/approval-rules', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  check: (actionType: string) => 
    fetchAPI<{ requires_approval: boolean; min_confidence: number }>(`/api/approval-rules/check/${actionType}`),
};

// Wallets API
export interface Wallet {
  id: string;
  name: string;
  address: string;
  network: string;
  balance: number;
  token: string;
  updated_at: number;
}

export const walletsAPI = {
  list: () => fetchAPI<Wallet[]>('/api/wallets'),
  update: (id: string, data: Partial<Wallet>) => fetchAPI<{ success: boolean }>(`/api/wallets/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
};

// Brief API
export const briefAPI = {
  send: (taskId: string, message?: string) => fetchAPI<{ success: boolean; briefId: string }>('/api/brief', {
    method: 'POST',
    body: JSON.stringify({ taskId, message }),
  }),
};

// Agent Workspace File API
export interface AgentFile {
  name: string;
  path?: string;
  size: number;
  modified?: number;
  lastModified?: string;
  isDirectory?: boolean;
  etag?: string;
}

export interface WorkspaceFileContent {
  content: string;
  filename?: string;
  file?: string;
  agentId?: string;
  agent?: string;
  size?: number;
  modified?: number;
  metadata?: {
    size: number;
    lastModified: string;
    etag?: string;
  };
}

export interface MemorySearchResult {
  filename: string;
  line: string;
  lineNumber: number;
  agentId?: string;
  type: 'global' | 'agent';
}

export interface EnhancedMemorySearchResponse {
  query: string;
  agent: string | null;
  database: {
    results: Memory[];
    count: number;
  };
  filesystem: {
    results: MemorySearchResult[];
    count: number;
    error?: string;
  };
  totalFound: number;
}

export const agentWorkspaceAPI = {
  // List files in agent's workspace directory
  listFiles: (agentId: string) => fetchAPI<{ files: AgentFile[]; agentId: string }>(`/api/agents/${agentId}/files`),
  
  // Read a specific file from agent workspace
  readFile: (agentId: string, filename: string) => {
    const params = new URLSearchParams({ agent: agentId, file: filename });
    return fetchAPI<WorkspaceFileContent>(`/api/workspace/file?${params.toString()}`);
  },
  
  // Enhanced memory search (includes filesystem + database)
  searchMemory: (query: string, agentId?: string) => {
    const params = new URLSearchParams({ q: query });
    if (agentId) params.set('agent', agentId);
    return fetchAPI<EnhancedMemorySearchResponse>(`/api/memory/search?${params.toString()}`);
  },
};

// Meetings Types
export interface Meeting {
  id: string;
  granola_id?: string;
  title: string;
  date: number;
  highlights?: string;
  transcript_url?: string;
  attendees?: string;
  follow_ups?: string;
  status: string;
  created_at: number;
  processed_at?: number;
}

// Meetings API
export const meetingsAPI = {
  list: (params?: { status?: string; limit?: number }) => {
    const query = new URLSearchParams(params as Record<string, string>).toString();
    return fetchAPI<Meeting[]>(`/api/meetings${query ? `?${query}` : ''}`);
  },
  get: (id: string) => fetchAPI<Meeting>(`/api/meetings/${id}`),
  create: (data: Partial<Meeting>) => fetchAPI<{ id: string }>('/api/meetings', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: Partial<Meeting>) => fetchAPI<{ id: string }>(`/api/meetings/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  addToContact: (id: string, data: { name: string; email?: string; company?: string; role?: string; notes?: string }) =>
    fetchAPI<{ contactId: string }>(`/api/meetings/${id}/add-to-crm`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  addTask: (id: string, data: { title: string; description?: string; priority?: string; assignee?: string }) =>
    fetchAPI<{ taskId: string }>(`/api/meetings/${id}/add-task`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

// CRM API
export const contactsAPI = {
  list: (params?: { stage?: string; company?: string; project_id?: string }) => {
    const query = new URLSearchParams(params as Record<string, string>).toString();
    return fetchAPI<Contact[]>(`/api/contacts${query ? `?${query}` : ''}`);
  },
  stats: () => fetchAPI<ContactStats>('/api/contacts/stats'),
  get: (id: string) => fetchAPI<Contact>(`/api/contacts/${id}`),
  create: (data: Partial<Contact>) => fetchAPI<{ id: string }>('/api/contacts', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: Partial<Contact>) => fetchAPI<{ id: string }>(`/api/contacts/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI<{ success: boolean }>(`/api/contacts/${id}`, {
    method: 'DELETE',
  }),
  getInteractions: (id: string) => fetchAPI<Interaction[]>(`/api/contacts/${id}/interactions`),
  addInteraction: (id: string, data: Partial<Interaction>) => 
    fetchAPI<{ id: string }>(`/api/contacts/${id}/interactions`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
};

// Product Demos / Update Videos
export interface ProductDemo {
  id: string;
  title: string;
  description?: string;
  video_url: string;
  thumbnail_url?: string;
  duration_seconds?: number;
  feature_area?: string;
  created_by: string;
  created_at: number;
}

export const demosAPI = {
  list: () => fetchAPI<ProductDemo[]>('/api/demos'),
  get: (id: string) => fetchAPI<ProductDemo>(`/api/demos/${id}`),
  create: (data: Partial<ProductDemo>) => fetchAPI<{ id: string }>('/api/demos', {
    method: 'POST',
    body: JSON.stringify(data),
  }),
  update: (id: string, data: Partial<ProductDemo>) => fetchAPI<{ id: string }>(`/api/demos/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  delete: (id: string) => fetchAPI<{ success: boolean }>(`/api/demos/${id}`, {
    method: 'DELETE',
  }),
  upload: async (file: File, title: string) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('title', title);
    
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || ''}/api/demos/upload`, {
      method: 'POST',
      headers: { 'X-API-Key': process.env.NEXT_PUBLIC_API_KEY || '' },
      body: formData,
    });
    return res.json() as Promise<{ success: boolean; video_url: string; filename: string }>;
  },
};
