"use client";

import { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { contentAPI, Content } from "@/lib/api";

const STAGES = ["idea", "script", "production", "editing", "review", "published"];
const STAGE_COLORS: Record<string, string> = {
  idea: "bg-gray-100 text-gray-800",
  script: "bg-blue-100 text-blue-800",
  production: "bg-yellow-100 text-yellow-800",
  editing: "bg-purple-100 text-purple-800",
  review: "bg-orange-100 text-orange-800",
  published: "bg-green-100 text-green-800",
};

function ContentPageInner() {
  const searchParams = useSearchParams();
  const [content, setContent] = useState<Content[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>(searchParams.get("stage") || "all");
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");

  const loadContent = useCallback(async () => {
    try {
      const data = await contentAPI.list();
      setContent(data);
    } catch (error) {
      console.error("Failed to load content:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadContent();
  }, [loadContent]);

  const filteredContent = filter === "all" 
    ? content 
    : content.filter(c => c.stage === filter);

  const handleCreate = async () => {
    if (!newTitle.trim()) return;
    await contentAPI.create({ title: newTitle, stage: "idea" });
    setNewTitle("");
    setShowCreate(false);
    loadContent();
  };

  const moveStage = async (id: string, direction: "next" | "prev") => {
    const item = content.find(c => c.id === id);
    if (!item) return;
    const currentIndex = STAGES.indexOf(item.stage);
    const newIndex = direction === "next" ? currentIndex + 1 : currentIndex - 1;
    if (newIndex < 0 || newIndex >= STAGES.length) return;
    await contentAPI.update(id, { stage: STAGES[newIndex] });
    loadContent();
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-500">Loading content...</div>;
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Content Pipeline</h1>
        <button
          onClick={() => setShowCreate(true)}
          className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
        >
          + New Content
        </button>
      </div>

      {/* Filter tabs */}
      <div className="flex gap-2 mb-6 flex-wrap">
        <button
          onClick={() => setFilter("all")}
          className={`px-3 py-1 rounded-full text-sm ${filter === "all" ? "bg-gray-900 text-white" : "bg-gray-100 hover:bg-gray-200"}`}
        >
          All ({content.length})
        </button>
        {STAGES.map(stage => (
          <button
            key={stage}
            onClick={() => setFilter(stage)}
            className={`px-3 py-1 rounded-full text-sm capitalize ${filter === stage ? "bg-gray-900 text-white" : STAGE_COLORS[stage]}`}
          >
            {stage} ({content.filter(c => c.stage === stage).length})
          </button>
        ))}
      </div>

      {/* Content grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filteredContent.map(item => (
          <div key={item.id} className="bg-white rounded-xl shadow-sm border p-4">
            <div className="flex items-start justify-between mb-2">
              <h3 className="font-semibold">{item.title}</h3>
              <span className={`px-2 py-0.5 rounded-full text-xs capitalize ${STAGE_COLORS[item.stage]}`}>
                {item.stage}
              </span>
            </div>
            {item.description && (
              <p className="text-sm text-gray-600 mb-3">{item.description}</p>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => moveStage(item.id, "prev")}
                disabled={STAGES.indexOf(item.stage) === 0}
                className="px-2 py-1 text-xs bg-gray-100 rounded hover:bg-gray-200 disabled:opacity-50"
              >
                ← Back
              </button>
              <button
                onClick={() => moveStage(item.id, "next")}
                disabled={STAGES.indexOf(item.stage) === STAGES.length - 1}
                className="px-2 py-1 text-xs bg-gray-100 rounded hover:bg-gray-200 disabled:opacity-50"
              >
                Next →
              </button>
            </div>
          </div>
        ))}
      </div>

      {filteredContent.length === 0 && (
        <div className="text-center py-12 text-gray-500">
          No content in this stage. Click "+ New Content" to get started.
        </div>
      )}

      {/* Create modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md">
            <h2 className="text-lg font-semibold mb-4">New Content</h2>
            <input
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Content title..."
              className="w-full px-3 py-2 border rounded-lg mb-4"
              autoFocus
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowCreate(false)}
                className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={handleCreate}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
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

export default function ContentPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center">Loading...</div>}>
      <ContentPageInner />
    </Suspense>
  );
}
