"use client";

import { useState, useEffect, useCallback } from "react";
import { approvalRulesAPI, ApprovalRule, projectsAPI, Project, approvalsAPI, Approval } from "@/lib/api";

export default function SettingsPage() {
  const [tab, setTab] = useState<"projects" | "rules" | "queue">("projects");
  const [rules, setRules] = useState<ApprovalRule[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  
  // Add rule modal
  const [showAddRule, setShowAddRule] = useState(false);
  const [newRule, setNewRule] = useState({ action_type: "", description: "", min_confidence: 80 });
  
  // Add project modal
  const [showAddProject, setShowAddProject] = useState(false);
  const [newProject, setNewProject] = useState({ name: "", icon: "📁", color: "#6366f1", description: "" });
  
  // Edit project modal
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [rulesData, projectsData, approvalsData, pendingData] = await Promise.all([
        approvalRulesAPI.list(),
        projectsAPI.list(),
        approvalsAPI.list(),
        approvalsAPI.pending()
      ]);
      setRules(rulesData);
      setProjects(projectsData);
      setApprovals(approvalsData);
      setPendingCount(pendingData.length);
    } catch (error) {
      console.error("Failed to load data:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    // Poll for updates when on queue tab
    const interval = setInterval(loadData, 30000);
    return () => clearInterval(interval);
  }, [loadData]);

  const handleApproval = async (id: string, status: 'approved' | 'rejected') => {
    await approvalsAPI.review(id, { status, reviewer: 'owner' });
    loadData();
  };

  const formatTime = (ts: number) => {
    const date = new Date(ts);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    
    if (diff < 60000) return 'just now';
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
    return date.toLocaleDateString();
  };

  // Approval rule functions
  const toggleApproval = async (rule: ApprovalRule) => {
    setSaving(rule.action_type);
    await approvalRulesAPI.update(rule.action_type, {
      requires_approval: !rule.requires_approval,
      min_confidence: rule.min_confidence,
    });
    loadData();
    setSaving(null);
  };

  const updateConfidence = async (rule: ApprovalRule, value: number) => {
    setSaving(rule.action_type);
    await approvalRulesAPI.update(rule.action_type, {
      requires_approval: !!rule.requires_approval,
      min_confidence: value,
    });
    loadData();
    setSaving(null);
  };

  const addRule = async () => {
    if (!newRule.action_type) return;
    await approvalRulesAPI.create({
      action_type: newRule.action_type,
      description: newRule.description,
      min_confidence: newRule.min_confidence,
      requires_approval: 1,
    });
    setNewRule({ action_type: "", description: "", min_confidence: 80 });
    setShowAddRule(false);
    loadData();
  };

  // Project functions
  const addProject = async () => {
    if (!newProject.name.trim()) return;
    await projectsAPI.create(newProject);
    setNewProject({ name: "", icon: "📁", color: "#6366f1", description: "" });
    setShowAddProject(false);
    loadData();
  };

  const updateProject = async () => {
    if (!editingProject) return;
    await projectsAPI.update(editingProject.id, editingProject);
    setEditingProject(null);
    loadData();
  };

  const deleteProject = async (id: string) => {
    if (!confirm("Delete this project? Tasks won't be deleted.")) return;
    await projectsAPI.delete(id);
    loadData();
  };

  const colors = ["#ef4444", "#f59e0b", "#22c55e", "#06b6d4", "#6366f1", "#ec4899", "#8b5cf6", "#14b8a6"];
  const icons = ["📁", "🚀", "💡", "🎯", "📱", "🌐", "💰", "🎬", "📊", "🔧", "🏢", "⚡", "🔍", "📣"];

  if (loading) {
    return <div className="p-6 text-gray-400">Loading...</div>;
  }

  return (
    <div className="p-6 max-w-4xl">
      <h1 className="text-2xl font-bold mb-2">Settings</h1>
      <p className="text-gray-400 mb-6">Manage projects and agent permissions</p>

      {/* Clawdbot Updates Section */}
      <div className="bg-dark-800 rounded-xl border border-dark-600 p-4 mb-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-semibold flex items-center gap-2">
              <span>🤖</span> Clawdbot
            </h2>
            <p className="text-sm text-gray-400">Check for updates to Clawdbot gateway</p>
          </div>
          <button
            onClick={async () => {
              const btn = document.getElementById('update-btn');
              if (btn) btn.textContent = 'Checking...';
              try {
                const res = await fetch('http://localhost:18789/api/version');
                if (res.ok) {
                  const data = await res.json();
                  alert(`Current version: ${data.version || 'unknown'}\nLatest: Check npm for @clawdbot/gateway\n\nRun: clawdbot update`);
                } else {
                  alert('Could not connect to Clawdbot gateway. Make sure it is running.');
                }
              } catch (e) {
                alert('Could not connect to Clawdbot gateway. Make sure it is running on port 18789.');
              }
              if (btn) btn.textContent = '🔄 Check for Updates';
            }}
            id="update-btn"
            className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 rounded-lg text-sm font-medium transition-colors"
          >
            🔄 Check for Updates
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setTab("projects")}
          className={`px-4 py-2 rounded-lg text-sm font-medium ${
            tab === "projects" ? "bg-indigo-600" : "bg-dark-700 text-gray-400"
          }`}
        >
          📁 Projects
        </button>
        <button
          onClick={() => setTab("rules")}
          className={`px-4 py-2 rounded-lg text-sm font-medium ${
            tab === "rules" ? "bg-indigo-600" : "bg-dark-700 text-gray-400"
          }`}
        >
          ⚙️ Approval Rules
        </button>
        <button
          onClick={() => setTab("queue")}
          className={`px-4 py-2 rounded-lg text-sm font-medium flex items-center gap-2 ${
            tab === "queue" ? "bg-indigo-600" : "bg-dark-700 text-gray-400"
          }`}
        >
          ⏳ Approval Queue
          {pendingCount > 0 && (
            <span className="bg-orange-500 text-white text-xs px-2 py-0.5 rounded-full">
              {pendingCount}
            </span>
          )}
        </button>
      </div>

      {tab === "queue" ? (
        <>
          {/* Approval Queue */}
          <div className="bg-dark-800 rounded-xl border border-dark-600 overflow-hidden">
            <div className="px-4 py-3 border-b border-dark-600">
              <h2 className="font-semibold">Pending Approvals</h2>
            </div>
            <div className="p-4 space-y-3 max-h-[60vh] overflow-auto">
              {approvals.length === 0 ? (
                <div className="text-center py-12 text-gray-500">No approvals yet</div>
              ) : (
                approvals.map((approval) => (
                  <div
                    key={approval.id}
                    className={`p-4 rounded-lg border ${
                      approval.status === 'pending'
                        ? 'bg-orange-900/20 border-orange-500/30'
                        : approval.status === 'approved'
                        ? 'bg-green-900/20 border-green-500/30'
                        : 'bg-red-900/20 border-red-500/30'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-lg">
                          {approval.status === 'pending' ? '⏳' : approval.status === 'approved' ? '✅' : '❌'}
                        </span>
                        <span className="font-medium">{approval.action_type}</span>
                        <span className="text-xs text-gray-500">by {approval.actor}</span>
                      </div>
                      <span className="text-xs text-gray-500">{formatTime(approval.created_at)}</span>
                    </div>
                    
                    {approval.payload && (
                      <pre className="text-xs bg-dark-900 p-2 rounded mt-2 overflow-auto max-h-32">
                        {approval.payload}
                      </pre>
                    )}

                    {approval.confidence > 0 && (
                      <div className="mt-2 text-xs text-gray-400">
                        Confidence: {approval.confidence}%
                      </div>
                    )}

                    {approval.status === 'pending' && (
                      <div className="flex gap-2 mt-3">
                        <button
                          onClick={() => handleApproval(approval.id, 'approved')}
                          className="px-4 py-1.5 bg-green-600 hover:bg-green-500 rounded text-sm font-medium"
                        >
                          ✓ Approve
                        </button>
                        <button
                          onClick={() => handleApproval(approval.id, 'rejected')}
                          className="px-4 py-1.5 bg-red-600 hover:bg-red-500 rounded text-sm font-medium"
                        >
                          ✗ Reject
                        </button>
                      </div>
                    )}

                    {approval.reviewer && (
                      <div className="mt-2 text-xs text-gray-500">
                        Reviewed by {approval.reviewer}
                        {approval.reviewer_notes && `: ${approval.reviewer_notes}`}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      ) : tab === "projects" ? (
        <>
          {/* Projects Section */}
          <div className="bg-dark-800 rounded-xl border border-dark-600 overflow-hidden">
            <div className="px-4 py-3 border-b border-dark-600 flex items-center justify-between">
              <h2 className="font-semibold">Projects</h2>
              <button
                onClick={() => setShowAddProject(true)}
                className="text-sm px-3 py-1 bg-indigo-600 hover:bg-indigo-500 rounded"
              >
                + New Project
              </button>
            </div>
            
            <div className="divide-y divide-dark-600">
              {projects.length === 0 ? (
                <div className="p-8 text-center text-gray-500">
                  No projects yet. Create one to organize your tasks!
                </div>
              ) : (
                projects.map((project) => (
                  <div key={project.id} className="px-4 py-3 flex items-center gap-4">
                    <span className="text-2xl">{project.icon}</span>
                    <div className="flex-1">
                      <div className="font-medium">{project.name}</div>
                      {project.description && (
                        <div className="text-xs text-gray-500">{project.description}</div>
                      )}
                    </div>
                    <div
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: project.color }}
                    />
                    <button
                      onClick={() => setEditingProject(project)}
                      className="text-gray-400 hover:text-white text-sm"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => deleteProject(project.id)}
                      className="text-gray-400 hover:text-red-400 text-sm"
                    >
                      Delete
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="mt-4 p-4 bg-dark-800 rounded-lg border border-dark-600">
            <h3 className="font-semibold mb-2">About Projects</h3>
            <ul className="text-sm text-gray-400 space-y-1">
              <li>• Projects organize tasks across Mission Control</li>
              <li>• Assign tasks to projects for better tracking</li>
              <li>• Filter tasks by project on the main Tasks page</li>
            </ul>
          </div>
        </>
      ) : (
        <>
          {/* Approval Rules */}
          <div className="bg-dark-800 rounded-xl border border-dark-600 overflow-hidden">
            <div className="px-4 py-3 border-b border-dark-600 flex items-center justify-between">
              <h2 className="font-semibold">Approval Rules</h2>
              <button
                onClick={() => setShowAddRule(true)}
                className="text-sm px-3 py-1 bg-indigo-600 hover:bg-indigo-500 rounded"
              >
                + Add Rule
              </button>
            </div>
            
            <div className="divide-y divide-dark-600">
              {rules.map((rule) => (
                <div key={rule.id} className="px-4 py-3 flex items-center gap-4">
                  <button
                    onClick={() => toggleApproval(rule)}
                    disabled={saving === rule.action_type}
                    className={`w-12 h-6 rounded-full relative transition-colors ${
                      rule.requires_approval ? 'bg-green-600' : 'bg-gray-600'
                    }`}
                  >
                    <span
                      className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-transform ${
                        rule.requires_approval ? 'left-7' : 'left-1'
                      }`}
                    />
                  </button>
                  <div className="flex-1">
                    <div className="font-medium text-sm">{rule.action_type.replace(/_/g, ' ')}</div>
                    {rule.description && (
                      <div className="text-xs text-gray-500">{rule.description}</div>
                    )}
                  </div>
                  {rule.requires_approval ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-400">Min confidence:</span>
                      <select
                        value={rule.min_confidence}
                        onChange={(e) => updateConfidence(rule, parseInt(e.target.value))}
                        className="bg-dark-700 border border-dark-500 rounded px-2 py-1 text-sm"
                      >
                        <option value={50}>50%</option>
                        <option value={60}>60%</option>
                        <option value={70}>70%</option>
                        <option value={80}>80%</option>
                        <option value={90}>90%</option>
                        <option value={95}>95%</option>
                      </select>
                    </div>
                  ) : (
                    <span className="text-xs text-gray-500">No approval needed</span>
                  )}
                  <span className={`text-xs px-2 py-1 rounded ${
                    rule.requires_approval 
                      ? 'bg-orange-900/30 text-orange-400' 
                      : 'bg-green-900/30 text-green-400'
                  }`}>
                    {rule.requires_approval ? '⏳ Requires Approval' : '✓ Auto-approve'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4 p-4 bg-dark-800 rounded-lg border border-dark-600">
            <h3 className="font-semibold mb-2">How it works</h3>
            <ul className="text-sm text-gray-400 space-y-1">
              <li>• When an agent attempts an action, it checks if approval is required</li>
              <li>• If required, the action goes to the Approval Queue for your review</li>
              <li>• You can approve or reject from the Approval Queue tab above</li>
            </ul>
          </div>
        </>
      )}

      {/* Add Project Modal */}
      {showAddProject && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-dark-800 rounded-xl border border-dark-600 p-6 w-full max-w-md">
            <h3 className="text-lg font-bold mb-4">New Project</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name</label>
                <input
                  type="text"
                  value={newProject.name}
                  onChange={(e) => setNewProject({ ...newProject, name: e.target.value })}
                  placeholder="Project name"
                  className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-sm"
                  autoFocus
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Description</label>
                <input
                  type="text"
                  value={newProject.description}
                  onChange={(e) => setNewProject({ ...newProject, description: e.target.value })}
                  placeholder="Optional description"
                  className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Icon</label>
                <div className="flex gap-2 flex-wrap">
                  {icons.map((icon) => (
                    <button
                      key={icon}
                      onClick={() => setNewProject({ ...newProject, icon })}
                      className={`w-10 h-10 rounded-lg flex items-center justify-center text-xl ${
                        newProject.icon === icon ? "bg-dark-500 ring-2 ring-indigo-500" : "bg-dark-700"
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
                      onClick={() => setNewProject({ ...newProject, color })}
                      className={`w-8 h-8 rounded-full ${
                        newProject.color === color ? "ring-2 ring-white ring-offset-2 ring-offset-dark-800" : ""
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="flex gap-2 mt-6">
              <button
                onClick={() => setShowAddProject(false)}
                className="flex-1 px-4 py-2 bg-dark-700 rounded"
              >
                Cancel
              </button>
              <button
                onClick={addProject}
                disabled={!newProject.name.trim()}
                className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 rounded"
              >
                Create
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Project Modal */}
      {editingProject && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-dark-800 rounded-xl border border-dark-600 p-6 w-full max-w-md">
            <h3 className="text-lg font-bold mb-4">Edit Project</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Name</label>
                <input
                  type="text"
                  value={editingProject.name}
                  onChange={(e) => setEditingProject({ ...editingProject, name: e.target.value })}
                  className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Description</label>
                <input
                  type="text"
                  value={editingProject.description || ""}
                  onChange={(e) => setEditingProject({ ...editingProject, description: e.target.value })}
                  className="w-full px-3 py-2 bg-dark-700 border border-dark-500 rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Icon</label>
                <div className="flex gap-2 flex-wrap">
                  {icons.map((icon) => (
                    <button
                      key={icon}
                      onClick={() => setEditingProject({ ...editingProject, icon })}
                      className={`w-10 h-10 rounded-lg flex items-center justify-center text-xl ${
                        editingProject.icon === icon ? "bg-dark-500 ring-2 ring-indigo-500" : "bg-dark-700"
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
                      onClick={() => setEditingProject({ ...editingProject, color })}
                      className={`w-8 h-8 rounded-full ${
                        editingProject.color === color ? "ring-2 ring-white ring-offset-2 ring-offset-dark-800" : ""
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            </div>
            <div className="flex gap-2 mt-6">
              <button
                onClick={() => setEditingProject(null)}
                className="flex-1 px-4 py-2 bg-dark-700 rounded"
              >
                Cancel
              </button>
              <button
                onClick={updateProject}
                className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Rule Modal */}
      {showAddRule && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-dark-800 rounded-xl border border-dark-600 p-6 w-96">
            <h3 className="text-lg font-bold mb-4">Add Approval Rule</h3>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Action type (e.g., send_slack_message)"
                value={newRule.action_type}
                onChange={(e) => setNewRule({ ...newRule, action_type: e.target.value })}
                className="w-full bg-dark-700 border border-dark-500 rounded px-3 py-2"
              />
              <input
                type="text"
                placeholder="Description"
                value={newRule.description}
                onChange={(e) => setNewRule({ ...newRule, description: e.target.value })}
                className="w-full bg-dark-700 border border-dark-500 rounded px-3 py-2"
              />
              <select
                value={newRule.min_confidence}
                onChange={(e) => setNewRule({ ...newRule, min_confidence: parseInt(e.target.value) })}
                className="w-full bg-dark-700 border border-dark-500 rounded px-3 py-2"
              >
                <option value={50}>Min confidence: 50%</option>
                <option value={70}>Min confidence: 70%</option>
                <option value={80}>Min confidence: 80%</option>
                <option value={90}>Min confidence: 90%</option>
              </select>
            </div>
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => setShowAddRule(false)}
                className="flex-1 px-4 py-2 bg-dark-700 rounded"
              >
                Cancel
              </button>
              <button
                onClick={addRule}
                className="flex-1 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded"
              >
                Add Rule
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
