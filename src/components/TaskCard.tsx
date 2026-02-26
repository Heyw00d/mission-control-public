"use client";

import { useState } from "react";
import { Task, Project, fetchAPI } from "@/lib/api";

interface TaskCardProps {
  task: Task;
  projects: Project[];
  onDragStart: () => void;
  isDragging: boolean;
  onBriefSent?: () => void;
  onTaskUpdated?: () => void;
}

const ASSIGNEE_COLORS: Record<string, string> = {
  owner: "#f59e0b",
  agent-1: "#22c55e",
  alex: "#6366f1",
};

const STATUSES = [
  { id: "recurring", name: "Recurring" },
  { id: "backlog", name: "Backlog" },
  { id: "in_progress", name: "In Progress" },
  { id: "review", name: "Review" },
  { id: "done", name: "Done" },
];

const PRIORITIES = [
  { id: "low", name: "Low" },
  { id: "medium", name: "Medium" },
  { id: "high", name: "High" },
];

export function TaskCard({ task, projects, onDragStart, isDragging, onBriefSent, onTaskUpdated }: TaskCardProps) {
  const [briefing, setBriefing] = useState(false);
  const [briefed, setBriefed] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editData, setEditData] = useState({
    title: task.title,
    description: task.description || '',
    status: task.status,
    priority: task.priority,
    assignee: task.assignee || '',
    project_id: task.project_id || '',
  });
  
  const project = projects.find((p) => p.id === task.project_id);
  const assigneeColor = task.assignee ? ASSIGNEE_COLORS[task.assignee.toLowerCase()] || "#6b7280" : "#6b7280";
  
  const timeAgo = getTimeAgo(task.created_at);

  const handleBrief = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setBriefing(true);
    try {
      await fetchAPI('/api/brief', {
        method: 'POST',
        body: JSON.stringify({ taskId: task.id, message: `Task briefed: ${task.title}\n\n${task.description || ''}` }),
      });
      setBriefed(true);
      onBriefSent?.();
    } catch (err) {
      console.error('Failed to brief:', err);
    } finally {
      setBriefing(false);
    }
  };

  const handleCardClick = (e: React.MouseEvent) => {
    // Don't open modal if dragging
    if (isDragging) return;
    setShowModal(true);
    setEditData({
      title: task.title,
      description: task.description || '',
      status: task.status,
      priority: task.priority,
      assignee: task.assignee || '',
      project_id: task.project_id || '',
    });
  };

  const handleSave = async () => {
    setEditing(true);
    try {
      await fetchAPI(`/api/tasks/${task.id}`, {
        method: 'PUT',
        body: JSON.stringify(editData),
      });
      setShowModal(false);
      onTaskUpdated?.();
    } catch (err) {
      console.error('Failed to update task:', err);
    } finally {
      setEditing(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm('Delete this task? This cannot be undone.')) return;
    setDeleting(true);
    try {
      await fetchAPI(`/api/tasks/${task.id}`, { method: 'DELETE' });
      setShowModal(false);
      onTaskUpdated?.();
    } catch (err) {
      console.error('Failed to delete task:', err);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div
        draggable
        onDragStart={onDragStart}
        onClick={handleCardClick}
        className={`bg-dark-700 rounded-lg p-3 cursor-pointer hover:bg-dark-600 transition-all ${
          isDragging ? "opacity-50 scale-95" : ""
        }`}
      >
      {/* Title */}
      <h3 className="text-sm font-medium text-gray-100 mb-1 line-clamp-2">
        {task.title}
      </h3>

      {/* Description */}
      {task.description && (
        <p className="text-xs text-gray-400 mb-2 line-clamp-2">
          {task.description}
        </p>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center gap-2">
          {/* Assignee */}
          {task.assignee && (
            <div
              className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-medium text-white"
              style={{ backgroundColor: assigneeColor }}
            >
              {task.assignee[0].toUpperCase()}
            </div>
          )}
          
          {/* Project tag */}
          {project && (
            <span
              className="text-xs px-2 py-0.5 rounded"
              style={{ backgroundColor: project.color + "20", color: project.color }}
            >
              {project.name}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Brief button - available on all tasks */}
          {!briefed ? (
            <button
              onClick={handleBrief}
              disabled={briefing}
              className="text-xs px-2 py-1 bg-green-600 hover:bg-green-500 disabled:bg-green-800 rounded text-white transition-colors"
            >
              {briefing ? '...' : '⚡ Brief'}
            </button>
          ) : (
            <span className="text-xs text-green-400">✓ Briefed</span>
          )}
          
          {/* Time */}
          <span className="text-xs text-gray-500">{timeAgo}</span>
        </div>
      </div>
    </div>

    {/* Task Detail/Edit Modal */}
    {showModal && (
      <div 
        className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4"
        onClick={() => setShowModal(false)}
      >
        <div 
          className="bg-dark-800 rounded-lg w-full max-w-lg border border-dark-600"
          onClick={e => e.stopPropagation()}
        >
          <div className="p-4 border-b border-dark-600 flex items-center justify-between">
            <h3 className="font-semibold">Edit Task</h3>
            <button onClick={() => setShowModal(false)} className="text-gray-400 hover:text-white">✕</button>
          </div>
          
          <div className="p-4 space-y-4">
            {/* Title */}
            <div>
              <label className="text-xs text-gray-400 block mb-1">Title</label>
              <input
                type="text"
                value={editData.title}
                onChange={e => setEditData({ ...editData, title: e.target.value })}
                className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
              />
            </div>
            
            {/* Description */}
            <div>
              <label className="text-xs text-gray-400 block mb-1">Description</label>
              <textarea
                value={editData.description}
                onChange={e => setEditData({ ...editData, description: e.target.value })}
                className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm h-24"
              />
            </div>
            
            {/* Status & Priority */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-gray-400 block mb-1">Status</label>
                <select
                  value={editData.status}
                  onChange={e => setEditData({ ...editData, status: e.target.value })}
                  className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
                >
                  {STATUSES.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">Priority</label>
                <select
                  value={editData.priority}
                  onChange={e => setEditData({ ...editData, priority: e.target.value })}
                  className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
                >
                  {PRIORITIES.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            </div>
            
            {/* Assignee & Project */}
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-gray-400 block mb-1">Assignee</label>
                <input
                  type="text"
                  value={editData.assignee}
                  onChange={e => setEditData({ ...editData, assignee: e.target.value })}
                  placeholder="e.g. Owner, Agent-1"
                  className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="text-xs text-gray-400 block mb-1">Project</label>
                <select
                  value={editData.project_id}
                  onChange={e => setEditData({ ...editData, project_id: e.target.value })}
                  className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
                >
                  <option value="">No project</option>
                  {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            </div>
            
            {/* Meta info */}
            <div className="text-xs text-gray-500 pt-2 border-t border-dark-600">
              Created {new Date(task.created_at).toLocaleString()}
              {task.completed_at && ` • Completed ${new Date(task.completed_at).toLocaleString()}`}
            </div>
          </div>
          
          {/* Actions */}
          <div className="p-4 border-t border-dark-600 flex items-center justify-between">
            <button
              onClick={handleDelete}
              disabled={deleting}
              className="px-4 py-2 bg-red-600 hover:bg-red-500 disabled:bg-red-800 rounded text-sm text-white"
            >
              {deleting ? 'Deleting...' : '🗑️ Delete'}
            </button>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowModal(false)}
                className="px-4 py-2 bg-dark-600 hover:bg-dark-500 rounded text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={editing || !editData.title.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:bg-gray-600 rounded text-sm text-white"
              >
                {editing ? 'Saving...' : '💾 Save'}
              </button>
            </div>
          </div>
        </div>
      </div>
    )}
    </>
  );
}

function getTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return `${Math.floor(seconds / 604800)}w ago`;
}
// force rebuild Wed Feb 25 15:36:00 PST 2026
