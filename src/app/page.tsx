"use client";

import { useState, useEffect, useCallback } from "react";
import { tasksAPI, projectsAPI, Task, Project, TaskStats } from "@/lib/api";
import { TaskCard } from "@/components/TaskCard";
import { NewTaskModal } from "@/components/NewTaskModal";

const COLUMNS = [
  { id: "backlog", name: "Backlog", color: "#f59e0b" },
  { id: "in_progress", name: "In Progress", color: "#22c55e" },
  { id: "review", name: "Review", color: "#22c55e" },
  { id: "done", name: "Done", color: "#ef4444" },
];

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [stats, setStats] = useState<TaskStats | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNewTask, setShowNewTask] = useState(false);
  const [filter, setFilter] = useState<{ assignee?: string; project?: string }>({});
  const [draggedTask, setDraggedTask] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [tasksData, statsData, projectsData] = await Promise.all([
        tasksAPI.list(),
        tasksAPI.stats(),
        projectsAPI.list(),
      ]);
      setTasks(tasksData);
      setStats(statsData);
      setProjects(projectsData);
    } catch (error) {
      console.error('Failed to load data:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredTasks = tasks.filter((task) => {
    if (filter.assignee && task.assignee !== filter.assignee) return false;
    if (filter.project && task.project_id !== filter.project) return false;
    return true;
  });

  const handleDragStart = (taskId: string) => {
    setDraggedTask(taskId);
  };

  const handleDrop = async (status: string) => {
    if (!draggedTask) return;
    const tasksInColumn = filteredTasks.filter((t) => t.status === status);
    const maxOrder = tasksInColumn.reduce((max, t) => Math.max(max, t.sort_order), 0);
    
    await tasksAPI.update(draggedTask, { status, sort_order: maxOrder + 1 });
    setDraggedTask(null);
    loadData(); // Refresh
  };

  const handleTaskCreated = () => {
    setShowNewTask(false);
    loadData();
  };

  const assignees = [...new Set(tasks.map((t) => t.assignee).filter(Boolean))] as string[];

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-full">
        <div className="text-gray-400">Loading...</div>
      </div>
    );
  }

  return (
    <div className="p-6">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-8">
          <div className="flex items-center gap-2">
            <span className="text-3xl font-bold">{stats?.thisWeek || 0}</span>
            <span className="text-gray-400 text-sm">This week</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-3xl font-bold text-green-400">{stats?.inProgress || 0}</span>
            <span className="text-gray-400 text-sm">In progress</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-3xl font-bold">{stats?.total || 0}</span>
            <span className="text-gray-400 text-sm">Total</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-3xl font-bold text-blue-400">{stats?.completion || 0}%</span>
            <span className="text-gray-400 text-sm">Completion</span>
          </div>
        </div>
      </div>

      {/* Filters & Actions */}
      <div className="flex items-center gap-4 mb-6">
        <button
          onClick={() => setShowNewTask(true)}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 rounded-lg text-sm font-medium transition-colors"
        >
          <span>+</span> New task
        </button>

        {/* Assignee filters */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setFilter((f) => ({ ...f, assignee: undefined }))}
            className={`px-3 py-1.5 rounded-lg text-sm ${
              !filter.assignee ? "bg-dark-600 text-white" : "bg-dark-700 text-gray-400"
            }`}
          >
            All
          </button>
          {assignees.map((assignee) => (
            <button
              key={assignee}
              onClick={() => setFilter((f) => ({ ...f, assignee }))}
              className={`px-3 py-1.5 rounded-lg text-sm capitalize ${
                filter.assignee === assignee ? "bg-dark-600 text-white" : "bg-dark-700 text-gray-400"
              }`}
            >
              {assignee}
            </button>
          ))}
        </div>

        {/* Project filter */}
        <select
          value={filter.project || ""}
          onChange={(e) => setFilter((f) => ({ ...f, project: e.target.value || undefined }))}
          className="px-3 py-1.5 rounded-lg text-sm bg-dark-700 border border-dark-500 text-gray-300"
        >
          <option value="">All projects</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.icon} {project.name}
            </option>
          ))}
        </select>

        {/* Refresh button */}
        <button
          onClick={loadData}
          className="px-3 py-1.5 rounded-lg text-sm bg-dark-700 text-gray-400 hover:text-white"
        >
          ↻ Refresh
        </button>
      </div>

      {/* Kanban Board */}
      <div className="flex gap-4 overflow-x-auto pb-4">
        {COLUMNS.map((column) => {
          const columnTasks = filteredTasks.filter((t) => t.status === column.id);
          
          return (
            <div
              key={column.id}
              className="flex-shrink-0 w-72"
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDrop(column.id)}
            >
              {/* Column Header */}
              <div className="flex items-center gap-2 mb-3">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: column.color }}
                />
                <span className="font-medium text-sm">{column.name}</span>
                <span className="text-gray-500 text-sm">{columnTasks.length}</span>
              </div>

              {/* Column Content */}
              <div className="space-y-2 min-h-[200px] bg-dark-800/30 rounded-lg p-2">
                {columnTasks.length === 0 ? (
                  <div className="text-gray-500 text-sm py-8 text-center">No tasks</div>
                ) : (
                  columnTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      projects={projects}
                      onDragStart={() => handleDragStart(task.id)}
                      isDragging={draggedTask === task.id}
                      onTaskUpdated={loadData}
                    />
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* New Task Modal */}
      {showNewTask && (
        <NewTaskModal
          projects={projects}
          onClose={() => setShowNewTask(false)}
          onCreated={handleTaskCreated}
        />
      )}
    </div>
  );
}
