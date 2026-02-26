"use client";

import { useState, useEffect, useCallback } from "react";
import { scheduledAPI, ScheduledTask, tasksAPI, Task } from "@/lib/api";

export default function CalendarPage() {
  const [scheduled, setScheduled] = useState<ScheduledTask[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"calendar" | "list">("list");

  const loadData = useCallback(async () => {
    try {
      const [scheduledData, tasksData] = await Promise.all([
        scheduledAPI.list(),
        tasksAPI.list(),
      ]);
      setScheduled(scheduledData);
      setTasks(tasksData.filter((t) => t.due_date));
    } catch (error) {
      console.error("Failed to load data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const cronToHuman = (cron: string): string => {
    if (!cron) return "";
    const parts = cron.split(" ");
    if (parts.length < 5) return cron;
    const [min, hour, dom, , dow] = parts;
    
    if (min.startsWith("*/")) return `Every ${min.slice(2)} minutes`;
    if (hour.startsWith("*/")) return `Every ${hour.slice(2)} hours`;
    if (dom.startsWith("*/")) return `Every ${dom.slice(2)} days`;
    
    if (hour.includes(",")) {
      const hours = hour.split(",").map((h) => {
        const num = parseInt(h);
        return num < 12 ? `${num}am` : num === 12 ? "12pm" : `${num - 12}pm`;
      });
      if (dow === "1-5") return `Mon-Fri at ${hours.join(", ")}`;
      return `Daily at ${hours.join(", ")}`;
    }
    
    if (dow === "0") return `Sundays at ${hour}:${min.padStart(2, "0")}`;
    if (dow === "1-5") return `Mon-Fri at ${hour}:${min.padStart(2, "0")}`;
    if (dow === "3") return `Wednesdays at ${hour}:${min.padStart(2, "0")}`;
    
    const h = parseInt(hour);
    const time = h < 12 ? `${h}:${min.padStart(2, "0")}am` : h === 12 ? `12:${min.padStart(2, "0")}pm` : `${h - 12}:${min.padStart(2, "0")}pm`;
    return `Daily at ${time}`;
  };

  const getAgentEmoji = (agentId: string): string => {
    const emojis: Record<string, string> = {
      agent-5: "📣", agent-6: "🔍", agent-7: "📊", spencer: "📈",
      outreach: "📧", agent-2: "🔧", agent-4: "🎨", agent-1: "⚡",
    };
    return emojis[agentId] || "🤖";
  };

  // Group schedules by agent
  const byAgent = scheduled.reduce((acc, s) => {
    const agent = s.agent_id || "other";
    if (!acc[agent]) acc[agent] = [];
    acc[agent].push(s);
    return acc;
  }, {} as Record<string, ScheduledTask[]>);

  if (loading) {
    return <div className="p-6 text-gray-400">Loading...</div>;
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Calendar</h1>
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-400">{scheduled.length} scheduled jobs</span>
          <button
            onClick={() => setView(view === "list" ? "calendar" : "list")}
            className="px-3 py-1.5 bg-dark-700 rounded-lg text-sm"
          >
            {view === "list" ? "📅 Calendar" : "📋 List"}
          </button>
        </div>
      </div>

      {view === "list" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* By Agent */}
          {Object.entries(byAgent).sort().map(([agent, jobs]) => (
            <div key={agent} className="bg-dark-800 rounded-xl border border-dark-600 p-4">
              <div className="flex items-center gap-2 mb-4">
                <span className="text-xl">{getAgentEmoji(agent)}</span>
                <h2 className="font-semibold capitalize">{agent}</h2>
                <span className="text-xs text-gray-500">({jobs.length} jobs)</span>
              </div>
              <div className="space-y-2">
                {jobs.map((job) => (
                  <div key={job.id} className="bg-dark-700 rounded-lg p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{job.title}</p>
                        {job.description && (
                          <p className="text-xs text-gray-400 truncate">{job.description}</p>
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

          {/* Tasks with Due Dates */}
          {tasks.length > 0 && (
            <div className="bg-dark-800 rounded-xl border border-dark-600 p-4">
              <div className="flex items-center gap-2 mb-4">
                <span className="text-xl">📌</span>
                <h2 className="font-semibold">Tasks with Due Dates</h2>
                <span className="text-xs text-gray-500">({tasks.length})</span>
              </div>
              <div className="space-y-2">
                {tasks.map((task) => (
                  <div key={task.id} className="bg-dark-700 rounded-lg p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium truncate">{task.title}</span>
                      <span className="text-xs text-indigo-400">{task.due_date}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Calendar Grid View */
        <div className="bg-dark-800 rounded-xl border border-dark-600 p-4">
          <div className="grid grid-cols-7 gap-1 mb-2">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
              <div key={day} className="text-center text-xs text-gray-500 py-2">{day}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: 35 }, (_, i) => {
              const day = i - new Date().getDay() + 1;
              const isToday = day === new Date().getDate();
              return (
                <div
                  key={i}
                  className={`min-h-[60px] rounded-lg p-1 text-xs ${
                    isToday ? "bg-indigo-600/20 border border-indigo-500" : "bg-dark-700"
                  }`}
                >
                  {day > 0 && day <= 28 && (
                    <span className={isToday ? "text-indigo-400 font-bold" : "text-gray-400"}>
                      {day}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Summary Stats */}
      <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-dark-800 rounded-xl border border-dark-600 p-4 text-center">
          <div className="text-2xl font-bold text-purple-400">{scheduled.length}</div>
          <div className="text-xs text-gray-400">Scheduled Jobs</div>
        </div>
        <div className="bg-dark-800 rounded-xl border border-dark-600 p-4 text-center">
          <div className="text-2xl font-bold text-green-400">{Object.keys(byAgent).length}</div>
          <div className="text-xs text-gray-400">Agents Working</div>
        </div>
        <div className="bg-dark-800 rounded-xl border border-dark-600 p-4 text-center">
          <div className="text-2xl font-bold text-blue-400">
            {scheduled.filter((s) => s.cron_expression?.includes(",")).length}
          </div>
          <div className="text-xs text-gray-400">Multi-Daily Jobs</div>
        </div>
        <div className="bg-dark-800 rounded-xl border border-dark-600 p-4 text-center">
          <div className="text-2xl font-bold text-orange-400">{tasks.length}</div>
          <div className="text-xs text-gray-400">Due Date Tasks</div>
        </div>
      </div>
    </div>
  );
}
