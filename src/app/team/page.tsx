"use client";

import { useState, useEffect, useCallback } from "react";
import { teamAPI, tasksAPI, scheduledAPI, agentWorkspaceAPI, memoriesAPI, TeamMember, Task, ScheduledTask, AgentFile, WorkspaceFileContent, Memory } from "@/lib/api";

export default function TeamPage() {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [schedules, setSchedules] = useState<ScheduledTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<TeamMember | null>(null);
  
  // Agent workspace file state
  const [agentFiles, setAgentFiles] = useState<AgentFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [selectedFile, setSelectedFile] = useState<WorkspaceFileContent | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  
  // Memory archive state
  const [showMemoryArchive, setShowMemoryArchive] = useState(false);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [memoriesLoading, setMemoriesLoading] = useState(false);
  const [selectedMemory, setSelectedMemory] = useState<Memory | null>(null);
  
  // Scheduled tasks modal state
  const [showScheduledTasks, setShowScheduledTasks] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [teamData, tasksData, schedulesData] = await Promise.all([
        teamAPI.list(),
        tasksAPI.list(),
        scheduledAPI.list(),
      ]);
      // Filter to only show actual team members (not schedule entries)
      setTeam(teamData.filter((m) => m.type === "agent" || m.type === "human"));
      setTasks(tasksData);
      setSchedules(schedulesData);
    } catch (error) {
      console.error("Failed to load data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const getMemberTasks = (member: TeamMember) => {
    const assignee = member.name.toLowerCase();
    return tasks.filter((t) => t.assignee?.toLowerCase() === assignee);
  };

  const getMemberSchedules = (member: TeamMember) => {
    const agentId = member.agent_id || member.name.toLowerCase();
    return schedules.filter((s) => s.agent_id === agentId);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "online": case "active": return "bg-green-400";
      case "idle": return "bg-yellow-400";
      default: return "bg-gray-500";
    }
  };

  const getAgentEmoji = (agentId: string): string => {
    const emojis: Record<string, string> = {
      agent-5: "📣", agent-6: "🔍", agent-7: "📊", spencer: "📈",
      outreach: "📧", agent-2: "🔧", agent-4: "🎨", agent-1: "⚡",
    };
    return emojis[agentId] || "🤖";
  };

  // Group schedules by agent for modal
  const schedulesByAgent = schedules.reduce((acc, s) => {
    const agent = s.agent_id || "other";
    if (!acc[agent]) acc[agent] = [];
    acc[agent].push(s);
    return acc;
  }, {} as Record<string, ScheduledTask[]>);

  // Load agent workspace files
  const loadAgentFiles = useCallback(async (agentId: string) => {
    if (!agentId) return;
    
    setFilesLoading(true);
    try {
      const response = await agentWorkspaceAPI.listFiles(agentId);
      setAgentFiles(response.files);
    } catch (error) {
      console.error("Failed to load agent files:", error);
      setAgentFiles([]);
    } finally {
      setFilesLoading(false);
    }
  }, []);

  // Read agent file content
  const readAgentFile = useCallback(async (agentId: string, filename: string) => {
    if (!agentId || !filename) return;
    
    setFileLoading(true);
    try {
      const content = await agentWorkspaceAPI.readFile(agentId, filename);
      setSelectedFile(content);
    } catch (error) {
      console.error("Failed to read file:", error);
    } finally {
      setFileLoading(false);
    }
  }, []);

  // Handle agent selection and load files
  const handleAgentSelect = useCallback((member: TeamMember) => {
    setSelected(member);
    if (member.agent_id && member.type === "agent") {
      loadAgentFiles(member.agent_id);
    } else {
      setAgentFiles([]);
    }
  }, [loadAgentFiles]);

  // Load memory archive
  const loadMemories = useCallback(async () => {
    setMemoriesLoading(true);
    try {
      const data = await memoriesAPI.list();
      setMemories(data);
    } catch (error) {
      console.error("Failed to load memories:", error);
    } finally {
      setMemoriesLoading(false);
    }
  }, []);

  // Open memory archive
  const openMemoryArchive = useCallback(() => {
    setShowMemoryArchive(true);
    loadMemories();
  }, [loadMemories]);

  const cronToHuman = (cron: string): string => {
    if (!cron) return "";
    const parts = cron.split(" ");
    if (parts.length < 5) return cron;
    
    const [min, hour, dom, mon, dow] = parts;
    
    // Every X minutes
    if (min.startsWith("*/")) return `Every ${min.slice(2)} min`;
    
    // Specific hours
    if (hour.includes(",")) {
      const hours = hour.split(",").map((h) => {
        const num = parseInt(h);
        return num < 12 ? `${num}am` : num === 12 ? "12pm" : `${num - 12}pm`;
      });
      return hours.join(", ");
    }
    
    // Every X hours
    if (hour.startsWith("*/")) return `Every ${hour.slice(2)}h`;
    
    // Specific days
    if (dow === "0") return "Sundays";
    if (dow === "1-5") return "Mon-Fri";
    if (dow === "3") return "Wednesdays";
    
    // Every X days
    if (dom.startsWith("*/")) return `Every ${dom.slice(2)} days`;
    
    // Single time
    const h = parseInt(hour);
    const time = h < 12 ? `${h}am` : h === 12 ? "12pm" : `${h - 12}pm`;
    return `Daily ${time}`;
  };

  if (loading) {
    return <div className="p-6 text-gray-400">Loading...</div>;
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Team</h1>
        <div className="flex items-center gap-3">
          <button
            onClick={() => setShowScheduledTasks(true)}
            className="text-sm px-3 py-1.5 bg-dark-700 hover:bg-dark-600 rounded text-gray-400 hover:text-gray-200"
          >
            📅 Scheduled Tasks
          </button>
          <button
            onClick={openMemoryArchive}
            className="text-sm px-3 py-1.5 bg-dark-700 hover:bg-dark-600 rounded text-gray-400 hover:text-gray-200"
          >
            🧠 Memory Archive
          </button>
          <span className="text-sm text-gray-400">{team.length} members</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {team.map((member) => {
          const memberTasks = getMemberTasks(member);
          const memberSchedules = getMemberSchedules(member);
          const activeTasks = memberTasks.filter((t) => t.status === "in_progress").length;

          return (
            <div
              key={member.id}
              onClick={() => handleAgentSelect(member)}
              className="bg-dark-800 rounded-xl border border-dark-600 p-4 hover:border-indigo-500 transition-colors cursor-pointer"
            >
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-full bg-dark-600 flex items-center justify-center text-2xl">
                  {member.avatar || "🤖"}
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">{member.name}</h3>
                    <span className={`w-2 h-2 rounded-full ${getStatusColor(member.status)}`} />
                  </div>
                  <p className="text-sm text-gray-400">{member.role}</p>
                  {member.mission && (
                    <p className="text-xs text-gray-500 mt-1 line-clamp-2 italic">{member.mission}</p>
                  )}
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <span className={`text-xs px-2 py-0.5 rounded ${
                      member.type === "agent" ? "bg-indigo-500/20 text-indigo-400" : "bg-gray-500/20 text-gray-400"
                    }`}>
                      {member.type}
                    </span>
                    {memberSchedules.length > 0 && (
                      <span className="text-xs px-2 py-0.5 rounded bg-purple-500/20 text-purple-400">
                        {memberSchedules.length} jobs
                      </span>
                    )}
                    {activeTasks > 0 && (
                      <span className="text-xs px-2 py-0.5 rounded bg-green-500/20 text-green-400">
                        {activeTasks} active
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Memory Archive Modal */}
      {showMemoryArchive && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-dark-800 rounded-xl border border-dark-600 w-full max-w-4xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-dark-600">
              <div>
                <h2 className="text-lg font-bold">🧠 Memory Archive</h2>
                <p className="text-sm text-gray-400">Historical context and agent memories</p>
              </div>
              <button onClick={() => { setShowMemoryArchive(false); setSelectedMemory(null); }} className="text-gray-400 hover:text-white text-2xl">×</button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {memoriesLoading ? (
                <div className="text-center text-gray-400 py-8">Loading...</div>
              ) : selectedMemory ? (
                <div>
                  <button
                    onClick={() => setSelectedMemory(null)}
                    className="text-sm text-indigo-400 hover:text-indigo-300 mb-4"
                  >
                    ← Back to list
                  </button>
                  <div className="bg-dark-700 rounded-lg p-4">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-sm font-medium text-indigo-400">{selectedMemory.date}</span>
                      <span className="text-xs px-2 py-0.5 bg-dark-600 rounded text-gray-400">{selectedMemory.source}</span>
                    </div>
                    <pre className="text-sm text-gray-300 whitespace-pre-wrap font-mono">{selectedMemory.content}</pre>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {memories.map((memory) => (
                    <button
                      key={memory.id}
                      onClick={() => setSelectedMemory(memory)}
                      className="text-left bg-dark-700 rounded-lg p-4 hover:bg-dark-600 transition-colors"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-sm font-medium text-indigo-400">{memory.date}</span>
                        <span className="text-xs px-2 py-0.5 bg-dark-600 rounded text-gray-400">{memory.source}</span>
                      </div>
                      <p className="text-sm text-gray-400 line-clamp-3">{memory.content.slice(0, 200)}...</p>
                    </button>
                  ))}
                  {memories.length === 0 && (
                    <div className="col-span-2 text-center text-gray-500 py-8">No memories in archive</div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Member Detail Modal */}
      {selected && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-dark-800 rounded-xl border border-dark-600 w-full max-w-3xl max-h-[85vh] flex flex-col">
            {/* Header */}
            <div className="flex items-start gap-4 p-6 border-b border-dark-600">
              <div className="w-16 h-16 rounded-full bg-dark-600 flex items-center justify-center text-3xl">
                {selected.avatar || "🤖"}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-bold">{selected.name}</h2>
                  <span className={`w-2 h-2 rounded-full ${getStatusColor(selected.status)}`} />
                  <span className="text-sm text-gray-400 capitalize">{selected.status}</span>
                </div>
                <p className="text-gray-400">{selected.role}</p>
                <div className="flex gap-2 mt-1">
                  <span className={`text-xs px-2 py-0.5 rounded ${
                    selected.type === "agent" ? "bg-indigo-500/20 text-indigo-400" : "bg-gray-500/20 text-gray-400"
                  }`}>
                    {selected.type}
                  </span>
                  {selected.agent_id && (
                    <span className="text-xs px-2 py-0.5 rounded bg-dark-600 text-gray-400 font-mono">
                      {selected.agent_id}
                    </span>
                  )}
                </div>
              </div>
              <button onClick={() => setSelected(null)} className="text-gray-400 hover:text-white text-2xl">×</button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-auto p-6 space-y-6">
              {/* Mission Statement */}
              {selected.mission && (
                <div>
                  <h3 className="text-sm font-semibold text-gray-400 mb-2">MISSION</h3>
                  <p className="text-sm bg-indigo-900/20 border border-indigo-500/30 rounded-lg p-3 italic">
                    {selected.mission}
                  </p>
                </div>
              )}

              {/* Responsibilities */}
              <div>
                <h3 className="text-sm font-semibold text-gray-400 mb-2">RESPONSIBILITIES</h3>
                <p className="text-sm bg-dark-700 rounded-lg p-3">
                  {selected.responsibilities || "No responsibilities defined"}
                </p>
              </div>

              {/* Scheduled Jobs */}
              {getMemberSchedules(selected).length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-gray-400 mb-2">
                    SCHEDULED JOBS ({getMemberSchedules(selected).length})
                  </h3>
                  <div className="space-y-2">
                    {getMemberSchedules(selected).map((job) => (
                      <div key={job.id} className="bg-dark-700 rounded-lg p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">{job.title}</span>
                          <span className="text-xs px-2 py-0.5 bg-purple-500/20 text-purple-400 rounded font-mono">
                            {cronToHuman(job.cron_expression || "")}
                          </span>
                        </div>
                        {job.description && (
                          <p className="text-xs text-gray-400 mt-1">{job.description}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Agent Workspace Files - Primary Buttons */}
              {selected.type === "agent" && selected.agent_id && (
                <div>
                  <h3 className="text-sm font-semibold text-gray-400 mb-3">AGENT FILES</h3>
                  
                  {/* Primary file buttons */}
                  <div className="flex flex-wrap gap-2 mb-4">
                    {['IDENTITY.md', 'SOUL.md', 'MEMORY.md', 'LEARNINGS.md', 'TOOLS.md'].map((filename) => {
                      const file = agentFiles.find(f => f.name === filename);
                      const currentFile = selectedFile?.filename || selectedFile?.file;
                      const isActive = currentFile === filename;
                      return (
                        <button
                          key={filename}
                          onClick={() => file && selected.agent_id && readAgentFile(selected.agent_id, filename)}
                          disabled={!file || filesLoading}
                          className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                            isActive
                              ? 'bg-indigo-600 text-white'
                              : file
                                ? 'bg-dark-600 hover:bg-dark-500 text-gray-200'
                                : 'bg-dark-700 text-gray-500 cursor-not-allowed'
                          }`}
                        >
                          {filename.replace('.md', '')}
                        </button>
                      );
                    })}
                  </div>

                  {/* File content rendered inline */}
                  {selectedFile && (
                    <div className="bg-dark-700 rounded-lg border border-dark-500">
                      <div className="flex items-center justify-between px-4 py-2 border-b border-dark-500">
                        <span className="text-sm font-medium text-indigo-400">{selectedFile.filename || selectedFile.file}</span>
                        <button
                          onClick={() => setSelectedFile(null)}
                          className="text-gray-400 hover:text-white text-sm"
                        >
                          ✕ Close
                        </button>
                      </div>
                      <div className="p-4 max-h-[300px] overflow-auto">
                        {fileLoading ? (
                          <div className="text-gray-400 text-sm">Loading...</div>
                        ) : (
                          <div 
                            className="prose prose-invert prose-sm max-w-none"
                            dangerouslySetInnerHTML={{
                              __html: selectedFile.content
                                .replace(/^# (.*$)/gim, '<h1 class="text-lg font-bold text-white mb-3">$1</h1>')
                                .replace(/^## (.*$)/gim, '<h2 class="text-md font-semibold text-gray-200 mb-2 mt-4">$1</h2>')
                                .replace(/^### (.*$)/gim, '<h3 class="text-sm font-medium text-gray-300 mb-1 mt-3">$1</h3>')
                                .replace(/\*\*(.*?)\*\*/gim, '<strong class="text-white">$1</strong>')
                                .replace(/\*(.*?)\*/gim, '<em class="text-gray-300">$1</em>')
                                .replace(/^- (.*$)/gim, '<li class="ml-4 mb-1 text-sm">• $1</li>')
                                .replace(/\n/g, '<br>')
                            }}
                          />
                        )}
                      </div>
                    </div>
                  )}

                  {/* Other files dropdown */}
                  {agentFiles.filter(f => !['IDENTITY.md', 'SOUL.md', 'MEMORY.md', 'LEARNINGS.md', 'TOOLS.md'].includes(f.name) && !f.isDirectory).length > 0 && (
                    <details className="mt-3">
                      <summary className="text-xs text-gray-500 cursor-pointer hover:text-gray-400">
                        Other files ({agentFiles.filter(f => !['IDENTITY.md', 'SOUL.md', 'MEMORY.md', 'LEARNINGS.md', 'TOOLS.md'].includes(f.name) && !f.isDirectory).length})
                      </summary>
                      <div className="mt-2 space-y-1">
                        {agentFiles
                          .filter(f => !['IDENTITY.md', 'SOUL.md', 'MEMORY.md', 'LEARNINGS.md', 'TOOLS.md'].includes(f.name) && !f.isDirectory)
                          .map((file) => (
                            <button
                              key={file.name}
                              onClick={() => selected.agent_id && readAgentFile(selected.agent_id, file.name)}
                              className="w-full text-left p-2 rounded bg-dark-700 hover:bg-dark-600 text-sm"
                            >
                              {file.name}
                            </button>
                          ))
                        }
                      </div>
                    </details>
                  )}
                </div>
              )}

              {/* Assigned Tasks */}
              <div>
                <h3 className="text-sm font-semibold text-gray-400 mb-2">
                  ASSIGNED TASKS ({getMemberTasks(selected).length})
                </h3>
                <div className="space-y-2">
                  {getMemberTasks(selected).length === 0 ? (
                    <p className="text-sm text-gray-500">No tasks assigned</p>
                  ) : (
                    getMemberTasks(selected).slice(0, 10).map((task) => (
                      <div key={task.id} className="bg-dark-700 rounded-lg p-3">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-medium">{task.title}</span>
                          <span className={`text-xs px-2 py-0.5 rounded ${
                            task.status === "done" ? "bg-green-500/20 text-green-400" :
                            task.status === "in_progress" ? "bg-blue-500/20 text-blue-400" :
                            "bg-gray-500/20 text-gray-400"
                          }`}>
                            {task.status.replace("_", " ")}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Scheduled Tasks Modal */}
      {showScheduledTasks && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-dark-800 rounded-xl border border-dark-600 w-full max-w-4xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-dark-600">
              <div>
                <h2 className="text-lg font-bold">📅 Scheduled Tasks</h2>
                <p className="text-sm text-gray-400">{schedules.length} scheduled jobs across {Object.keys(schedulesByAgent).length} agents</p>
              </div>
              <button onClick={() => setShowScheduledTasks(false)} className="text-gray-400 hover:text-white text-2xl">×</button>
            </div>
            <div className="flex-1 overflow-auto p-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {Object.entries(schedulesByAgent).sort().map(([agent, jobs]) => (
                  <div key={agent} className="bg-dark-700 rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-3">
                      <span className="text-xl">{getAgentEmoji(agent)}</span>
                      <h3 className="font-semibold capitalize">{agent}</h3>
                      <span className="text-xs text-gray-500">({jobs.length} jobs)</span>
                    </div>
                    <div className="space-y-2">
                      {jobs.map((job) => (
                        <div key={job.id} className="bg-dark-600 rounded-lg p-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{job.title}</p>
                              {job.description && (
                                <p className="text-xs text-gray-400 truncate mt-1">{job.description}</p>
                              )}
                            </div>
                            <span className="text-xs px-2 py-1 bg-purple-500/20 text-purple-400 rounded whitespace-nowrap">
                              {cronToHuman(job.cron_expression || "")}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {schedules.length === 0 && (
                <div className="text-center text-gray-500 py-8">No scheduled tasks</div>
              )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
