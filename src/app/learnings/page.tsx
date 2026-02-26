"use client";

import { useState, useEffect, useCallback } from "react";
import { teamAPI, agentWorkspaceAPI, TeamMember, WorkspaceFileContent } from "@/lib/api";

interface AgentLearning {
  agentId: string;
  agentName: string;
  content: string;
  lastModified?: string;
  avatar?: string;
  color?: string;
  error?: string;
}

interface ParsedLearning {
  type: 'works' | 'doesnt_work' | 'lesson' | 'note';
  content: string;
  date?: string;
  title?: string;
}

export default function LearningsPage() {
  const [learnings, setLearnings] = useState<AgentLearning[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<string>("all");
  const [lastSync, setLastSync] = useState<number>(0);

  const loadAgentLearnings = useCallback(async () => {
    try {
      const teamData = await teamAPI.list();
      const agents = teamData.filter((member) => member.type === "agent");
      
      const learningsPromises = agents.map(async (agent): Promise<AgentLearning> => {
        try {
          const fileContent = await agentWorkspaceAPI.readFile(agent.agent_id || agent.name.toLowerCase(), 'LEARNINGS.md');
          return {
            agentId: agent.agent_id || agent.name.toLowerCase(),
            agentName: agent.name,
            content: fileContent.content,
            lastModified: fileContent.metadata?.lastModified,
            avatar: agent.avatar,
            color: agent.color,
          };
        } catch (error) {
          return {
            agentId: agent.agent_id || agent.name.toLowerCase(),
            agentName: agent.name,
            content: "",
            avatar: agent.avatar,
            color: agent.color,
            error: `Failed to load LEARNINGS.md: ${error instanceof Error ? error.message : 'Unknown error'}`
          };
        }
      });

      const results = await Promise.all(learningsPromises);
      setLearnings(results);
      setLastSync(Date.now());
    } catch (error) {
      console.error("Failed to load learnings:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAgentLearnings();
  }, [loadAgentLearnings]);

  // Parse learning content into structured sections
  const parseLearning = (content: string): ParsedLearning[] => {
    if (!content) return [];
    
    const lines = content.split('\n');
    const sections: ParsedLearning[] = [];
    let currentSection: ParsedLearning | null = null;
    let isInSection = false;
    
    for (const line of lines) {
      const trimmed = line.trim();
      
      // Skip metadata sections and headers
      if (trimmed.startsWith('##') && (trimmed.includes('Mission Control') || trimmed.includes('LEARNINGS.md'))) {
        continue;
      }
      
      // Section headers
      if (trimmed.includes('✅ What Works') || trimmed.includes('What Works')) {
        isInSection = true;
        continue;
      } else if (trimmed.includes('❌ What Doesn\'t Work') || trimmed.includes('What Doesn\'t Work')) {
        isInSection = true;
        continue;
      } else if (trimmed.includes('💡 Lessons Learned') || trimmed.includes('Lessons Learned')) {
        isInSection = true;
        continue;
      } else if (trimmed.includes('📋 Notes')) {
        isInSection = true;
        continue;
      } else if (trimmed.startsWith('##') || trimmed.startsWith('---')) {
        isInSection = false;
        currentSection = null;
        continue;
      }
      
      if (!isInSection) continue;
      
      // Date-specific lessons
      if (trimmed.startsWith('###') && trimmed.includes(':')) {
        if (currentSection) sections.push(currentSection);
        const [dateStr, ...titleParts] = trimmed.replace('###', '').split(':');
        currentSection = {
          type: 'lesson',
          content: '',
          date: dateStr.trim(),
          title: titleParts.join(':').trim()
        };
      } else if (trimmed.startsWith('-') && trimmed.includes('**')) {
        // Bold lesson points
        if (currentSection) {
          currentSection.content += trimmed.replace(/^\-\s*/, '').replace(/\*\*(.*?)\*\*/, '$1') + '\n';
        }
      } else if (trimmed && !trimmed.startsWith('*To be documented*') && trimmed !== '---') {
        if (currentSection) {
          currentSection.content += trimmed + '\n';
        } else {
          // Standalone content
          sections.push({
            type: 'note',
            content: trimmed
          });
        }
      }
    }
    
    if (currentSection) sections.push(currentSection);
    return sections.filter(s => s.content.trim() || s.title);
  };

  // Get all parsed learnings for search and filtering
  const allLearnings = learnings.flatMap(learning => 
    parseLearning(learning.content).map(parsed => ({
      ...parsed,
      agentId: learning.agentId,
      agentName: learning.agentName,
      avatar: learning.avatar,
      color: learning.color,
      error: learning.error
    }))
  );

  // Filter learnings
  const filteredLearnings = allLearnings.filter(learning => {
    // Text search
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      const matchesContent = learning.content.toLowerCase().includes(query);
      const matchesTitle = learning.title?.toLowerCase().includes(query);
      const matchesAgent = learning.agentName.toLowerCase().includes(query);
      if (!matchesContent && !matchesTitle && !matchesAgent) return false;
    }
    
    // Type filter
    if (filterType !== "all" && learning.type !== filterType) return false;
    
    // Agent filter
    if (selectedAgent && learning.agentId !== selectedAgent) return false;
    
    return true;
  });

  // Group by date (most recent first)
  const groupedByDate = filteredLearnings.reduce((acc, learning) => {
    const date = learning.date || 'Undated';
    if (!acc[date]) acc[date] = [];
    acc[date].push(learning);
    return acc;
  }, {} as Record<string, typeof filteredLearnings>);

  const sortedDates = Object.keys(groupedByDate).sort((a, b) => {
    if (a === 'Undated') return 1;
    if (b === 'Undated') return -1;
    return new Date(b).getTime() - new Date(a).getTime();
  });

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'lesson': return '💡';
      case 'works': return '✅';
      case 'doesnt_work': return '❌';
      case 'note': return '📝';
      default: return '📄';
    }
  };

  const getTypeColor = (type: string) => {
    switch (type) {
      case 'lesson': return 'bg-yellow-500/20 text-yellow-400';
      case 'works': return 'bg-green-500/20 text-green-400';
      case 'doesnt_work': return 'bg-red-500/20 text-red-400';
      case 'note': return 'bg-blue-500/20 text-blue-400';
      default: return 'bg-gray-500/20 text-gray-400';
    }
  };

  if (loading) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-6">🧠 Team Learnings</h1>
        <div className="text-gray-400">Loading agent learnings...</div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">🧠 Team Learnings</h1>
          <p className="text-gray-400 mt-1">
            Collective knowledge from {learnings.filter(l => !l.error).length} agents
            {lastSync && (
              <span className="ml-2 text-xs">
                • Last synced {new Date(lastSync).toLocaleTimeString()}
              </span>
            )}
          </p>
        </div>
        <button
          onClick={() => {
            setLoading(true);
            loadAgentLearnings();
          }}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm"
        >
          🔄 Refresh Learnings
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-4 mb-6 p-4 bg-dark-800 rounded-lg border border-dark-600">
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-400">Search:</span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search learnings..."
            className="px-3 py-1.5 bg-dark-700 border border-dark-500 rounded text-sm w-64"
          />
        </div>
        
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-400">Agent:</span>
          <select
            value={selectedAgent || ""}
            onChange={(e) => setSelectedAgent(e.target.value || null)}
            className="px-3 py-1.5 bg-dark-700 border border-dark-500 rounded text-sm"
          >
            <option value="">All Agents</option>
            {learnings.filter(l => !l.error).map(learning => (
              <option key={learning.agentId} value={learning.agentId}>
                {learning.agentName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-400">Type:</span>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="px-3 py-1.5 bg-dark-700 border border-dark-500 rounded text-sm"
          >
            <option value="all">All Types</option>
            <option value="lesson">💡 Lessons</option>
            <option value="works">✅ What Works</option>
            <option value="doesnt_work">❌ What Doesn't</option>
            <option value="note">📝 Notes</option>
          </select>
        </div>
      </div>

      {/* Results */}
      {filteredLearnings.length === 0 ? (
        <div className="text-center py-12 text-gray-500">
          {searchQuery || selectedAgent || filterType !== "all" 
            ? "No learnings match your filters" 
            : "No learnings found"}
        </div>
      ) : (
        <div className="space-y-6">
          {sortedDates.map(date => (
            <div key={date} className="bg-dark-800 rounded-xl border border-dark-600">
              <div className="px-6 py-4 border-b border-dark-600">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <span className="text-indigo-400">📅</span>
                  {date === 'Undated' ? 'General Notes' : new Date(date).toLocaleDateString('en-US', { 
                    weekday: 'long', 
                    year: 'numeric', 
                    month: 'long', 
                    day: 'numeric' 
                  })}
                  <span className="text-sm text-gray-500">
                    ({groupedByDate[date].length} {groupedByDate[date].length === 1 ? 'item' : 'items'})
                  </span>
                </h2>
              </div>
              <div className="p-6 space-y-4">
                {groupedByDate[date].map((learning, index) => (
                  <div key={index} className="bg-dark-700 rounded-lg p-4 border border-dark-500">
                    <div className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-full bg-dark-600 flex items-center justify-center text-lg">
                        {learning.avatar || '🤖'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2">
                          <span className="font-medium text-indigo-400">{learning.agentName}</span>
                          <span className={`text-xs px-2 py-0.5 rounded ${getTypeColor(learning.type)}`}>
                            {getTypeIcon(learning.type)} {learning.type.replace('_', ' ')}
                          </span>
                          {learning.title && (
                            <span className="text-sm text-gray-300 font-medium">{learning.title}</span>
                          )}
                        </div>
                        <div className="prose prose-invert prose-sm max-w-none">
                          <div
                            className="text-gray-300 text-sm leading-relaxed"
                            dangerouslySetInnerHTML={{
                              __html: learning.content
                                .replace(/\*\*(.*?)\*\*/g, '<strong class="text-white">$1</strong>')
                                .replace(/\*(.*?)\*/g, '<em class="text-gray-400">$1</em>')
                                .replace(/`(.*?)`/g, '<code class="bg-dark-600 px-1 rounded text-indigo-300">$1</code>')
                                .replace(/\n/g, '<br>')
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error states for agents that failed to load */}
      {learnings.some(l => l.error) && (
        <div className="mt-6 p-4 bg-red-900/20 border border-red-500/30 rounded-lg">
          <h3 className="text-red-400 font-medium mb-2">⚠️ Some agents couldn't be loaded:</h3>
          <ul className="space-y-1">
            {learnings.filter(l => l.error).map(learning => (
              <li key={learning.agentId} className="text-sm text-red-300">
                <strong>{learning.agentName}:</strong> {learning.error}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}