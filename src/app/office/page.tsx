"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { teamAPI, TeamMember } from "@/lib/api";
import { showSuccessToast, showInfoToast } from "@/components/ToastContainer";

interface Position {
  x: number;
  y: number;
  location: string;
}

interface ActivityEvent {
  id: string;
  event_type: string;
  actor: string;
  actor_type: string;
  target_type?: string;
  target_id?: string;
  message: string;
  details?: string;
  created_at: number;
}

const LOCATIONS: Record<string, { x: number; y: number; label: string }> = {
  desk_agent-1: { x: 15, y: 20, label: "Agent-1's Desk" },
  desk_agent-6: { x: 15, y: 40, label: "Scout's Desk" },
  desk_agent-5: { x: 15, y: 60, label: "Pulse's Desk" },
  desk_agent-2: { x: 15, y: 80, label: "Agent-2's Desk" },
  desk_agent-4: { x: 38, y: 80, label: "Pixel's Desk" },
  desk_spencer: { x: 38, y: 40, label: "Spencer's Desk" },
  desk_agent-7: { x: 38, y: 60, label: "Rank's Desk" },
  desk_outreach: { x: 38, y: 20, label: "Outreach's Desk" },
  coffee: { x: 65, y: 18, label: "Coffee Machine" },
  water: { x: 65, y: 45, label: "Water Cooler" },
  meeting: { x: 65, y: 75, label: "Meeting Area" },
  whiteboard: { x: 80, y: 30, label: "Whiteboard" },
  center: { x: 50, y: 50, label: "Center" },
};

const AGENT_COLORS: Record<string, { skin: string; shirt: string; pants: string }> = {
  agent-1: { skin: "#ffd5b5", shirt: "#10b981", pants: "#1e40af" },
  agent-6: { skin: "#ffd5b5", shirt: "#06b6d4", pants: "#374151" },
  agent-5: { skin: "#ffd5b5", shirt: "#ec4899", pants: "#374151" },
  agent-2: { skin: "#ffd5b5", shirt: "#f97316", pants: "#1e3a5f" },
  agent-4: { skin: "#ffd5b5", shirt: "#8b5cf6", pants: "#374151" },
  spencer: { skin: "#ffd5b5", shirt: "#22c55e", pants: "#374151" },
  agent-7: { skin: "#ffd5b5", shirt: "#3b82f6", pants: "#374151" },
  outreach: { skin: "#ffd5b5", shirt: "#eab308", pants: "#374151" },
  owner: { skin: "#ffd5b5", shirt: "#6366f1", pants: "#1e3a5f" },
};

const EVENT_ICONS: Record<string, string> = {
  task_created: "📋",
  task_completed: "✅",
  task_updated: "📝",
  video_created: "🎬",
  contact_created: "👤",
  contact_updated: "📇",
  meeting_synced: "📅",
  status_changed: "🔄",
  message: "💬",
  file_updated: "📄",
  memory_updated: "🧠",
  learning_added: "💡",
  deployment: "🚀",
  default: "📌",
};

function Character({ name, colors, isWalking, direction }: { 
  name: string; 
  colors: typeof AGENT_COLORS.agent-1; 
  isWalking: boolean; 
  direction: "left" | "right";
}) {
  return (
    <div className={`relative ${direction === "left" ? "scale-x-[-1]" : ""}`}>
      <svg width="40" height="56" viewBox="0 0 40 56">
        <ellipse cx="20" cy="54" rx="12" ry="3" fill="rgba(0,0,0,0.2)" />
        <g className={isWalking ? "animate-[legMove_0.4s_ease-in-out_infinite]" : ""} style={{ transformOrigin: "14px 38px" }}>
          <rect x="12" y="38" width="6" height="14" rx="2" fill={colors.pants} />
          <rect x="11" y="49" width="8" height="4" rx="1" fill="#2d2d2d" />
        </g>
        <g className={isWalking ? "animate-[legMove_0.4s_ease-in-out_infinite_0.2s]" : ""} style={{ transformOrigin: "26px 38px" }}>
          <rect x="22" y="38" width="6" height="14" rx="2" fill={colors.pants} />
          <rect x="21" y="49" width="8" height="4" rx="1" fill="#2d2d2d" />
        </g>
        <rect x="10" y="24" width="20" height="16" rx="3" fill={colors.shirt} />
        <rect x="4" y="26" width="6" height="12" rx="2" fill={colors.shirt} />
        <rect x="30" y="26" width="6" height="12" rx="2" fill={colors.shirt} />
        <circle cx="7" cy="38" r="3" fill={colors.skin} />
        <circle cx="33" cy="38" r="3" fill={colors.skin} />
        <circle cx="20" cy="14" r="12" fill={colors.skin} />
        <ellipse cx="20" cy="8" rx="10" ry="6" fill="#4a3728" />
        <circle cx="16" cy="14" r="2" fill="#2d2d2d" />
        <circle cx="24" cy="14" r="2" fill="#2d2d2d" />
        <circle cx="16.5" cy="13.5" r="0.8" fill="white" />
        <circle cx="24.5" cy="13.5" r="0.8" fill="white" />
        <path d="M16 19 Q20 22 24 19" stroke="#2d2d2d" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export default function OfficePage() {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const [walking, setWalking] = useState<Record<string, boolean>>({});
  const [directions, setDirections] = useState<Record<string, "left" | "right">>({});
  const [newMessage, setNewMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<TeamMember | null>(null);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [filter, setFilter] = useState<"all" | "tasks" | "messages" | "files">("all");
  const [search, setSearch] = useState("");
  const activityEndRef = useRef<HTMLDivElement>(null);
  const lastActivityIdRef = useRef<string>("");

  const loadData = useCallback(async () => {
    try {
      const teamData = await teamAPI.list();
      const agents = teamData.filter((m) => m.type === "agent" || m.type === "human");
      setTeam(agents);
      
      // Initialize positions at desks
      const initial: Record<string, Position> = {};
      const initialDir: Record<string, "left" | "right"> = {};
      agents.forEach((agent) => {
        const deskKey = `desk_${agent.name.toLowerCase()}`;
        if (LOCATIONS[deskKey]) {
          initial[agent.name] = { ...LOCATIONS[deskKey], location: deskKey };
        } else {
          initial[agent.name] = { ...LOCATIONS.center, location: "center" };
        }
        initialDir[agent.name] = "right";
      });
      setPositions(initial);
      setDirections(initialDir);

      // Load activity
      await loadActivity();
    } catch (error) {
      console.error("Failed to load data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadActivity = async () => {
    try {
      const res = await fetch("process.env.NEXT_PUBLIC_API_URL/api/activity?limit=100", {
        headers: { "X-API-Key": "mission-control-2024" }
      });
      if (res.ok) {
        const data = await res.json();
        const reversed = data.reverse();
        
        // Check for new activities to show toast notifications
        if (lastActivityIdRef.current && reversed.length > 0) {
          const lastId = lastActivityIdRef.current;
          const lastIndex = reversed.findIndex((a: ActivityEvent) => a.id === lastId);
          
          if (lastIndex > 0) {
            // New activities found
            const newActivities = reversed.slice(0, lastIndex);
            
            // Show toast for significant events
            newActivities.forEach((event: ActivityEvent) => {
              if (event.event_type === 'task_completed' && event.actor_type === 'agent') {
                showSuccessToast(
                  `${event.actor} completed: ${event.message}`,
                  {
                    label: 'View Tasks',
                    onClick: () => window.location.href = '/'
                  }
                );
              } else if (event.event_type === 'deployment') {
                showInfoToast(
                  `${event.actor}: ${event.message}`,
                  {
                    label: 'View Details',
                    onClick: () => window.location.href = '/projects'
                  }
                );
              } else if (event.event_type.includes('scheduled') || event.message.includes('cron') || event.message.includes('scheduled')) {
                showInfoToast(
                  `⏰ ${event.actor}: ${event.message}`
                );
              }
            });
          }
        }
        
        // Update last activity ID
        if (reversed.length > 0) {
          lastActivityIdRef.current = reversed[0].id;
        }
        
        setActivity(reversed);
      }
    } catch (e) {
      console.error("Failed to load activity:", e);
    }
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Random movement every 4-8 seconds
  useEffect(() => {
    if (team.length === 0 || isFullScreen) return;

    const moveAgent = () => {
      const agent = team[Math.floor(Math.random() * team.length)];
      const locationKeys = Object.keys(LOCATIONS);
      const newLocationKey = locationKeys[Math.floor(Math.random() * locationKeys.length)];
      const newLocation = LOCATIONS[newLocationKey];

      const oldPos = positions[agent.name] || { x: 50 };
      const newDirection = newLocation.x < oldPos.x ? "left" : "right";

      setWalking((prev) => ({ ...prev, [agent.name]: true }));
      setDirections((prev) => ({ ...prev, [agent.name]: newDirection }));
      setPositions((prev) => ({
        ...prev,
        [agent.name]: { ...newLocation, location: newLocationKey },
      }));

      setTimeout(() => {
        setWalking((prev) => ({ ...prev, [agent.name]: false }));
      }, 2000);
    };

    const interval = setInterval(moveAgent, 4000 + Math.random() * 4000);
    return () => clearInterval(interval);
  }, [team, positions, isFullScreen]);

  // Poll activity
  useEffect(() => {
    const poll = setInterval(loadActivity, 5000);
    return () => clearInterval(poll);
  }, []);

  useEffect(() => {
    activityEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activity]);

  const sendMessage = async () => {
    if (!newMessage.trim()) return;
    try {
      await fetch("process.env.NEXT_PUBLIC_API_URL/api/activity", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": "mission-control-2024" },
        body: JSON.stringify({ 
          event_type: "message", 
          actor: "owner", 
          actor_type: "human",
          message: newMessage 
        }),
      });
      setNewMessage("");
      loadActivity();
    } catch (e) {
      console.error("Failed to send message:", e);
    }
  };

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString();
  };

  const filteredActivity = activity.filter(e => {
    // Search filter
    if (search) {
      const searchLower = search.toLowerCase();
      const matchesSearch = 
        e.message.toLowerCase().includes(searchLower) ||
        e.actor.toLowerCase().includes(searchLower) ||
        e.event_type.toLowerCase().includes(searchLower) ||
        (e.target_id && e.target_id.toLowerCase().includes(searchLower));
      if (!matchesSearch) return false;
    }
    
    // Type filter
    if (filter === "all") return true;
    if (filter === "messages") return e.event_type === "message";
    if (filter === "tasks") return e.event_type.includes("task");
    if (filter === "files") return e.event_type === "file_updated" || e.event_type === "memory_updated";
    return true;
  });

  if (loading) {
    return <div className="p-6 text-gray-400">Loading...</div>;
  }

  const agents = team.filter((m) => m.type === "agent");

  // Full screen activity view
  if (isFullScreen) {
    return (
      <div className="p-6 h-full flex flex-col">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl font-bold">📊 Office Activity</h1>
          <div className="flex items-center gap-3">
            <div className="relative">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search activity..."
                className="px-4 py-1.5 pl-9 bg-dark-700 border border-dark-500 rounded-lg text-sm w-64"
              />
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500">🔍</span>
              {search && (
                <button 
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300"
                >
                  ✕
                </button>
              )}
            </div>
            <div className="flex bg-dark-700 rounded-lg p-1">
              <button 
                onClick={() => setFilter("all")}
                className={`px-3 py-1 rounded text-sm ${filter === "all" ? "bg-indigo-600" : ""}`}
              >
                All
              </button>
              <button 
                onClick={() => setFilter("tasks")}
                className={`px-3 py-1 rounded text-sm ${filter === "tasks" ? "bg-indigo-600" : ""}`}
              >
                Tasks
              </button>
              <button 
                onClick={() => setFilter("files")}
                className={`px-3 py-1 rounded text-sm ${filter === "files" ? "bg-indigo-600" : ""}`}
              >
                Files
              </button>
              <button 
                onClick={() => setFilter("messages")}
                className={`px-3 py-1 rounded text-sm ${filter === "messages" ? "bg-indigo-600" : ""}`}
              >
                Messages
              </button>
            </div>
            <button
              onClick={() => setIsFullScreen(false)}
              className="px-3 py-1.5 bg-dark-700 hover:bg-dark-600 rounded-lg text-sm"
            >
              🏢 Show Office
            </button>
          </div>
        </div>

        <div className="flex-1 bg-dark-800 rounded-xl border border-dark-600 flex flex-col min-h-0">
          <div className="flex-1 overflow-auto p-4 space-y-3">
            {filteredActivity.length === 0 ? (
              <p className="text-gray-500 text-center py-8">
                {search ? `No results for "${search}"` : "No activity yet"}
              </p>
            ) : (
              <>
                {search && (
                  <p className="text-sm text-gray-500 mb-2">
                    {filteredActivity.length} result{filteredActivity.length !== 1 ? "s" : ""} for "{search}"
                  </p>
                )}
                {filteredActivity.map((event) => (
                  <div key={event.id} className="flex gap-3 p-3 bg-dark-700 rounded-lg hover:bg-dark-600 transition-colors">
                    <span className="text-xl">{EVENT_ICONS[event.event_type] || EVENT_ICONS.default}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className={`text-sm font-medium ${event.actor_type === "human" ? "text-indigo-400" : "text-emerald-400"}`}>
                          {event.actor}
                        </span>
                        <span className="text-xs text-gray-500">{formatTime(event.created_at)}</span>
                        <span className="text-xs px-1.5 py-0.5 bg-dark-600 rounded text-gray-400">
                          {event.event_type.replace(/_/g, " ")}
                        </span>
                        {event.target_id && (
                          <span className="text-xs px-1.5 py-0.5 bg-dark-500 rounded text-gray-300 font-mono">
                            {event.target_id}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-gray-300 mt-1">{event.message}</p>
                    </div>
                  </div>
                ))}
              </>
            )}
            <div ref={activityEndRef} />
          </div>

          <div className="p-4 border-t border-dark-600">
            <div className="flex gap-2">
              <input
                type="text"
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendMessage()}
                placeholder="Send a message to the team..."
                className="flex-1 px-4 py-2 bg-dark-700 border border-dark-500 rounded-lg text-sm"
              />
              <button onClick={sendMessage} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 rounded-lg text-sm font-medium">
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-2xl font-bold">🏢 Virtual Office</h1>
        <span className="text-sm text-gray-400">
          {agents.filter((a) => a.status === "online" || a.status === "active").length} online
        </span>
      </div>

      <div className="flex-1 flex gap-4 min-h-0">
        {/* Office Floor */}
        <div className="flex-1 bg-dark-800 rounded-xl border border-dark-600 relative overflow-hidden">
          <div
            className="absolute inset-0 opacity-5"
            style={{
              backgroundImage: `linear-gradient(to right, #6366f1 1px, transparent 1px), linear-gradient(to bottom, #6366f1 1px, transparent 1px)`,
              backgroundSize: "40px 40px",
            }}
          />

          <div className="absolute inset-0">
            {Object.entries(LOCATIONS)
              .filter(([key]) => key.startsWith("desk_"))
              .map(([key, loc]) => (
                <div
                  key={key}
                  className="absolute w-16 h-10 bg-dark-600 rounded border border-dark-500 flex items-center justify-center"
                  style={{ left: `${loc.x - 4}%`, top: `${loc.y - 5}%` }}
                >
                  <span className="text-xs">💻</span>
                </div>
              ))}

            <div className="absolute text-2xl" style={{ left: `${LOCATIONS.coffee.x}%`, top: `${LOCATIONS.coffee.y}%` }}>☕</div>
            <div className="absolute text-2xl" style={{ left: `${LOCATIONS.water.x}%`, top: `${LOCATIONS.water.y}%` }}>🚰</div>
            <div
              className="absolute w-20 h-12 bg-dark-700/50 rounded-lg border border-dark-500 flex items-center justify-center"
              style={{ left: `${LOCATIONS.meeting.x - 5}%`, top: `${LOCATIONS.meeting.y - 5}%` }}
            >
              <span className="text-xs text-gray-500">Meeting</span>
            </div>
            <div
              className="absolute w-16 h-10 bg-white/10 rounded border border-dark-500"
              style={{ left: `${LOCATIONS.whiteboard.x - 4}%`, top: `${LOCATIONS.whiteboard.y - 5}%` }}
            />
            <div className="absolute bottom-4 right-4 text-2xl">🪴</div>
          </div>

          {agents.map((agent) => {
            const pos = positions[agent.name] || { x: 50, y: 50 };
            const isWalking = walking[agent.name] || false;
            const direction = directions[agent.name] || "right";
            const colors = AGENT_COLORS[agent.name.toLowerCase()] || AGENT_COLORS.agent-1;

            return (
              <div
                key={agent.id}
                className="absolute cursor-pointer transition-all duration-2000 ease-in-out group"
                style={{ left: `${pos.x}%`, top: `${pos.y}%`, transform: "translate(-50%, -50%)" }}
                onClick={() => setSelected(agent)}
              >
                <Character name={agent.name} colors={colors} isWalking={isWalking} direction={direction} />
                <div className="absolute -top-1 -right-1 text-sm bg-dark-800 rounded-full w-5 h-5 flex items-center justify-center border border-dark-600">
                  {agent.avatar}
                </div>
                <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                  <span className="text-xs bg-dark-900 px-2 py-1 rounded text-gray-300">{agent.name}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Activity Panel */}
        <div className="w-96 bg-dark-800 rounded-xl border border-dark-600 flex flex-col">
          <div className="p-3 border-b border-dark-600 flex items-center justify-between">
            <h2 className="font-semibold text-sm">📊 Office Activity</h2>
            <button
              onClick={() => setIsFullScreen(true)}
              className="text-xs px-2 py-1 bg-dark-700 hover:bg-dark-600 rounded text-gray-400"
              title="Expand to full screen"
            >
              ⛶ Expand
            </button>
          </div>

          <div className="flex-1 overflow-auto p-3 space-y-2 min-h-0">
            {activity.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-4">No activity yet</p>
            ) : (
              activity.slice(-50).map((event) => (
                <div key={event.id} className="flex gap-2 p-2 rounded hover:bg-dark-700 transition-colors">
                  <span className="text-lg">{EVENT_ICONS[event.event_type] || EVENT_ICONS.default}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className={`text-xs font-medium ${event.actor_type === "human" ? "text-indigo-400" : "text-emerald-400"}`}>
                        {event.actor}
                      </span>
                      <span className="text-xs text-gray-500">{formatTime(event.created_at)}</span>
                    </div>
                    <p className="text-sm text-gray-300 break-words line-clamp-2">{event.message}</p>
                  </div>
                </div>
              ))
            )}
            <div ref={activityEndRef} />
          </div>

          <div className="p-3 border-t border-dark-600">
            <div className="flex gap-2">
              <input
                type="text"
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendMessage()}
                placeholder="Message the team..."
                className="flex-1 px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-sm"
              />
              <button onClick={sendMessage} className="px-3 py-2 bg-indigo-600 hover:bg-indigo-700 rounded-lg text-sm">
                Send
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Agent Detail Modal */}
      {selected && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-dark-800 rounded-xl p-6 w-full max-w-md border border-dark-600">
            <div className="flex items-center gap-4 mb-4">
              <div className="w-12 h-12 rounded-full bg-dark-600 flex items-center justify-center text-2xl">
                {selected.avatar}
              </div>
              <div>
                <h3 className="font-bold text-lg">{selected.name}</h3>
                <p className="text-sm text-gray-400">{selected.role}</p>
              </div>
              <button onClick={() => setSelected(null)} className="ml-auto text-gray-400 hover:text-white text-xl">
                ×
              </button>
            </div>
            <p className="text-sm text-gray-300 bg-dark-700 rounded-lg p-3">
              {selected.responsibilities || "No responsibilities defined"}
            </p>
          </div>
        </div>
      )}

      <style jsx>{`
        @keyframes legMove {
          0%, 100% { transform: rotate(0deg); }
          50% { transform: rotate(20deg); }
        }
      `}</style>
    </div>
  );
}
// Rebuild Wed Feb 25 20:24:10 PST 2026
