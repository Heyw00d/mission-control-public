"use client";

import { useEffect, useState } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';
const API_KEY = process.env.NEXT_PUBLIC_API_KEY || '';

interface AgentFile {
  name: string;
  path: string;
  size: number;
  lastModified: string;
}

interface Agent {
  id: string;
  name: string;
  files: AgentFile[];
  identity?: string;
  purpose?: string;
}

const AGENT_IDS = ['agent-1', 'agent-2', 'agent-3', 'advisor', 'agent-4', 'agent-5', 'agent-7', 'agent-6'];

const FILE_ICONS: Record<string, string> = {
  'IDENTITY.md': '🎭',
  'KNOWLEDGE.md': '📚',
  'LEARNINGS.md': '💡',
  'TOOLS.md': '🔧',
  'SOUL.md': '✨',
  'memory.md': '🧠',
  'MEMORY.md': '🧠',
  'AGENTS.md': '📋',
};

const FILE_DESCRIPTIONS: Record<string, string> = {
  'IDENTITY.md': 'Role, mission, responsibilities',
  'KNOWLEDGE.md': 'Domain expertise, project info',
  'LEARNINGS.md': 'Lessons learned, best practices',
  'TOOLS.md': 'Commands, credentials, examples',
  'SOUL.md': 'Personality, tone, boundaries',
  'memory.md': 'Working memory, current state',
  'MEMORY.md': 'Long-term memory',
  'AGENTS.md': 'Agent configuration',
};

async function fetchAPI<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'X-API-Key': API_KEY,
    },
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

function extractPurpose(content: string): string {
  // Try to extract first meaningful line after # heading
  const lines = content.split('\n').filter(l => l.trim());
  for (const line of lines) {
    if (line.startsWith('#')) continue;
    if (line.startsWith('-')) continue;
    if (line.trim().length > 10) {
      return line.trim().slice(0, 150) + (line.length > 150 ? '...' : '');
    }
  }
  return 'No description available';
}

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([]);
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadingFile, setLoadingFile] = useState(false);

  useEffect(() => {
    loadAgents();
  }, []);

  async function loadAgents() {
    setLoading(true);
    const loadedAgents: Agent[] = [];

    for (const agentId of AGENT_IDS) {
      try {
        const data = await fetchAPI<{ files: AgentFile[], agentId: string }>(`/api/agents/${agentId}/files`);
        if (data.files && data.files.length > 0) {
          // Try to load identity for purpose
          let purpose = '';
          try {
            const identityFile = data.files.find(f => f.name === 'IDENTITY.md');
            if (identityFile) {
              const content = await fetchAPI<{ content: string }>(`/api/workspace/file?agent=${agentId}&file=IDENTITY.md`);
              purpose = extractPurpose(content.content);
            }
          } catch {}

          loadedAgents.push({
            id: agentId,
            name: agentId.charAt(0).toUpperCase() + agentId.slice(1),
            files: data.files,
            purpose,
          });
        }
      } catch (err) {
        // Agent doesn't exist in R2, skip
      }
    }

    setAgents(loadedAgents);
    setLoading(false);
  }

  async function loadFile(agentId: string, fileName: string) {
    setLoadingFile(true);
    setSelectedAgent(agentId);
    setSelectedFile(fileName);
    try {
      const data = await fetchAPI<{ content: string }>(`/api/workspace/file?agent=${agentId}&file=${fileName}`);
      setFileContent(data.content);
    } catch (err) {
      setFileContent('Error loading file');
    }
    setLoadingFile(false);
  }

  if (loading) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-6">🤖 Agents</h1>
        <div className="text-gray-400">Loading agents...</div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">🤖 Agents</h1>
        <button
          onClick={loadAgents}
          className="px-3 py-1 bg-dark-700 hover:bg-dark-600 rounded text-sm"
        >
          🔄 Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Agent Cards */}
        <div className="lg:col-span-2 space-y-4">
          {agents.length === 0 ? (
            <div className="bg-dark-800 rounded-lg p-6 text-gray-400">
              No agents found. Run the sync script to populate agent files.
            </div>
          ) : (
            agents.map((agent) => (
              <div
                key={agent.id}
                className={`bg-dark-800 rounded-lg p-4 border transition-colors ${
                  selectedAgent === agent.id ? 'border-indigo-500' : 'border-dark-600 hover:border-dark-500'
                }`}
              >
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h2 className="text-lg font-semibold flex items-center gap-2">
                      <span className="text-2xl">🤖</span>
                      {agent.name}
                    </h2>
                    {agent.purpose && (
                      <p className="text-sm text-gray-400 mt-1">{agent.purpose}</p>
                    )}
                  </div>
                  <span className="text-xs text-gray-500">{agent.files.length} files</span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {agent.files.map((file) => (
                    <button
                      key={file.name}
                      onClick={() => loadFile(agent.id, file.name)}
                      className={`px-3 py-1.5 rounded text-sm flex items-center gap-1.5 transition-colors ${
                        selectedAgent === agent.id && selectedFile === file.name
                          ? 'bg-indigo-600 text-white'
                          : 'bg-dark-700 hover:bg-dark-600 text-gray-300'
                      }`}
                      title={FILE_DESCRIPTIONS[file.name] || file.name}
                    >
                      <span>{FILE_ICONS[file.name] || '📄'}</span>
                      <span>{file.name.replace('.md', '')}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>

        {/* File Viewer */}
        <div className="lg:col-span-1">
          <div className="bg-dark-800 rounded-lg border border-dark-600 sticky top-6">
            <div className="p-3 border-b border-dark-600 flex items-center justify-between">
              <h3 className="font-medium">
                {selectedFile ? (
                  <span className="flex items-center gap-2">
                    <span>{FILE_ICONS[selectedFile] || '📄'}</span>
                    {selectedAgent}/{selectedFile}
                  </span>
                ) : (
                  'Select a file to view'
                )}
              </h3>
              {selectedFile && (
                <a
                  href={`${API_BASE}/api/workspace/file?agent=${selectedAgent}&file=${selectedFile}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-indigo-400 hover:text-indigo-300"
                >
                  Raw ↗
                </a>
              )}
            </div>
            <div className="p-4 max-h-[600px] overflow-auto">
              {loadingFile ? (
                <div className="text-gray-400">Loading...</div>
              ) : fileContent ? (
                <pre className="text-sm text-gray-300 whitespace-pre-wrap font-mono">
                  {fileContent}
                </pre>
              ) : (
                <div className="text-gray-500 text-sm">
                  Click on a file button to view its contents.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Sync Info */}
      <div className="mt-6 p-4 bg-dark-800 rounded-lg border border-dark-600">
        <h3 className="font-medium mb-2">📡 Auto-Sync</h3>
        <p className="text-sm text-gray-400">
          Agent files sync automatically from <code className="bg-dark-700 px-1 rounded">~/clawd/agents/</code> to R2 storage.
          Changes made locally will appear here within 5 minutes.
        </p>
      </div>
    </div>
  );
}
