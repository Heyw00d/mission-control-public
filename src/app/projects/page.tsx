"use client";

import { useState, useEffect, useCallback } from "react";
import { projectsAPI, Project } from "@/lib/api";

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState("");
  const [newIcon, setNewIcon] = useState("📁");
  const [newColor, setNewColor] = useState("#6366f1");

  const loadProjects = useCallback(async () => {
    try {
      const data = await projectsAPI.list();
      setProjects(data);
    } catch (error) {
      console.error('Failed to load projects:', error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    await projectsAPI.create({
      name: newName.trim(),
      icon: newIcon,
      color: newColor,
    });
    setNewName("");
    setShowNew(false);
    loadProjects();
  };

  const colors = ["#ef4444", "#f59e0b", "#22c55e", "#06b6d4", "#6366f1", "#ec4899"];
  const icons = ["📁", "🚀", "💡", "🎯", "📱", "🌐", "💰", "🎬", "📊", "🔧"];

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-full">
        <div className="text-gray-400">Loading...</div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Projects</h1>
        <button
          onClick={() => setShowNew(true)}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 rounded-lg text-sm font-medium"
        >
          <span>+</span> New Project
        </button>
      </div>

      {/* Project Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {projects.map((project) => (
          <div
            key={project.id}
            className="bg-dark-800 rounded-xl border border-dark-600 p-4 hover:border-dark-500 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 mb-2">
              <span className="text-2xl">{project.icon}</span>
              <h3 className="font-semibold">{project.name}</h3>
            </div>
            {project.description && (
              <p className="text-sm text-gray-400 mb-3">{project.description}</p>
            )}
            <div
              className="w-full h-1 rounded-full"
              style={{ backgroundColor: project.color }}
            />
          </div>
        ))}

        {projects.length === 0 && !showNew && (
          <div className="col-span-full text-center py-12 text-gray-500">
            No projects yet. Create one to organize your tasks!
          </div>
        )}
      </div>

      {/* New Project Form */}
      {showNew && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-dark-800 rounded-xl p-6 w-full max-w-md border border-dark-600">
            <h2 className="text-lg font-semibold mb-4">New Project</h2>

            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Project name"
                  className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-sm focus:outline-none focus:border-indigo-500"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Icon</label>
                <div className="flex gap-2 flex-wrap">
                  {icons.map((icon) => (
                    <button
                      key={icon}
                      onClick={() => setNewIcon(icon)}
                      className={`w-10 h-10 rounded-lg flex items-center justify-center text-xl ${
                        newIcon === icon ? "bg-dark-500 ring-2 ring-indigo-500" : "bg-dark-700"
                      }`}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-1">Color</label>
                <div className="flex gap-2">
                  {colors.map((color) => (
                    <button
                      key={color}
                      onClick={() => setNewColor(color)}
                      className={`w-8 h-8 rounded-full ${
                        newColor === color ? "ring-2 ring-white ring-offset-2 ring-offset-dark-800" : ""
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setShowNew(false)}
                className="px-4 py-2 text-sm text-gray-400 hover:text-gray-200"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                disabled={!newName.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg text-sm font-medium"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
