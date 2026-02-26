"use client";

import { useState, useEffect, useCallback } from "react";
import { contactsAPI, projectsAPI, tasksAPI, Contact, ContactStats, Interaction, Project } from "@/lib/api";

const STAGES = [
  { id: "lead", label: "Lead", color: "bg-gray-500" },
  { id: "contacted", label: "Contacted", color: "bg-blue-500" },
  { id: "replied", label: "Replied", color: "bg-yellow-500" },
  { id: "meeting", label: "Meeting", color: "bg-purple-500" },
  { id: "negotiation", label: "Negotiation", color: "bg-orange-500" },
  { id: "won", label: "Won ✓", color: "bg-green-500" },
  { id: "lost", label: "Lost", color: "bg-red-500" },
];

export default function CRMPage() {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<string>("all");
  const [stats, setStats] = useState<ContactStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Contact | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [newContact, setNewContact] = useState({ name: "", email: "", company: "", role: "", source: "", project_id: "", meeting_notes_url: "", opportunity_size: "", close_probability: "" });
  
  // Editable notes state
  const [editedNotes, setEditedNotes] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [notesSaved, setNotesSaved] = useState(false);
  
  // Editable opportunity fields
  const [editedOpportunitySize, setEditedOpportunitySize] = useState<string>("");
  const [editedCloseProb, setEditedCloseProb] = useState<string>("");
  const [savingOpportunity, setSavingOpportunity] = useState(false);
  const [opportunitySaved, setOpportunitySaved] = useState(false);
  
  // Meeting notes URL state
  const [editedMeetingUrl, setEditedMeetingUrl] = useState("");
  const [extractingTasks, setExtractingTasks] = useState(false);
  
  // Follow-ups state
  const [followUps, setFollowUps] = useState<string[]>([]);
  const [loadingFollowUps, setLoadingFollowUps] = useState(false);
  const [addedTasks, setAddedTasks] = useState<Set<string>>(new Set());

  const loadData = useCallback(async () => {
    try {
      const [contactsData, statsData, projectsData] = await Promise.all([
        contactsAPI.list(selectedProject !== "all" ? { project_id: selectedProject } : undefined),
        contactsAPI.stats(),
        projectsAPI.list(),
      ]);
      setContacts(contactsData);
      setStats(statsData);
      setProjects(projectsData);
    } catch (error) {
      console.error("Failed to load data:", error);
    } finally {
      setLoading(false);
    }
  }, [selectedProject]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Update editable fields when selected contact changes
  useEffect(() => {
    if (selected) {
      setEditedNotes(selected.notes || "");
      setEditedMeetingUrl(selected.meeting_notes_url || "");
      setEditedOpportunitySize(selected.opportunity_size?.toString() || "");
      setEditedCloseProb(selected.close_probability?.toString() || "");
      setNotesSaved(false);
      setOpportunitySaved(false);
      setFollowUps([]);
      setAddedTasks(new Set());
    }
  }, [selected]);

  const loadInteractions = async (contact: Contact) => {
    try {
      const data = await contactsAPI.getInteractions(contact.id);
      setInteractions(data);
    } catch (error) {
      console.error("Failed to load interactions:", error);
    }
  };

  const handleSelectContact = (contact: Contact) => {
    setSelected(contact);
    loadInteractions(contact);
  };

  const handleStageChange = async (contactId: string, newStage: string) => {
    await contactsAPI.update(contactId, { stage: newStage });
    loadData();
    if (selected?.id === contactId) {
      setSelected({ ...selected, stage: newStage });
    }
  };

  const handleSaveNotes = async () => {
    if (!selected) return;
    setSavingNotes(true);
    try {
      await contactsAPI.update(selected.id, { notes: editedNotes });
      setSelected({ ...selected, notes: editedNotes });
      setNotesSaved(true);
      setTimeout(() => setNotesSaved(false), 2000);
    } catch (error) {
      console.error("Failed to save notes:", error);
    } finally {
      setSavingNotes(false);
    }
  };

  const handleSaveMeetingUrl = async () => {
    if (!selected) return;
    try {
      await contactsAPI.update(selected.id, { meeting_notes_url: editedMeetingUrl });
      setSelected({ ...selected, meeting_notes_url: editedMeetingUrl });
    } catch (error) {
      console.error("Failed to save meeting URL:", error);
    }
  };

  // Helper function to extract action items from HTML content
  const extractActionItems = (html: string): string[] => {
    const items: string[] = [];
    
    // Try to extract from structured sections
    const actionSectionMatch = html.match(/(?:action items?|follow[- ]?ups?|next steps?|tasks?)[\s\S]*?(?=<h|<\/section|$)/i);
    if (actionSectionMatch) {
      const listItems = actionSectionMatch[0].match(/<li[^>]*>([^<]+)<\/li>/gi);
      if (listItems) {
        listItems.forEach(li => {
          const text = li.replace(/<[^>]+>/g, '').trim();
          if (text.length > 5 && text.length < 200) {
            items.push(text);
          }
        });
      }
    }
    
    // Also look for bullet points
    const bulletMatches = html.match(/[-•*]\s*(.{10,150})/g);
    if (bulletMatches) {
      bulletMatches.forEach(match => {
        const text = match.replace(/^[-•*]\s*/, '').replace(/<[^>]+>/g, '').trim();
        if (text.length > 5 && !items.includes(text)) {
          const actionKeywords = /(?:follow|send|schedule|review|prepare|create|update|call|email|check|discuss|share|set up|confirm|reach out)/i;
          if (actionKeywords.test(text)) {
            items.push(text);
          }
        }
      });
    }
    
    return items.slice(0, 10);
  };

  // Parse Granola page for follow-up items
  const parseGranolaFollowUps = (html: string): string[] => {
    const items: string[] = [];
    
    // Strategy 1: Look for Next Steps in the JSON-embedded content
    // Granola embeds structured data with {type:"text",text:"..."} patterns
    const nextStepsIndex = html.indexOf('"Next Steps"');
    if (nextStepsIndex !== -1) {
      // Extract content after "Next Steps" heading
      const afterNextSteps = html.slice(nextStepsIndex);
      
      // Find all text items that follow (they're the action items)
      const textMatches = afterNextSteps.match(/"text":"([^"]+)"/g);
      if (textMatches) {
        let foundFirstItem = false;
        for (const match of textMatches) {
          const text = match.replace(/"text":"/, '').replace(/"$/, '');
          // Skip the "Next Steps" heading itself and stop at next section
          if (text === 'Next Steps') {
            foundFirstItem = true;
            continue;
          }
          if (foundFirstItem) {
            // Stop if we hit another section heading (usually short text followed by technical content)
            if (text.startsWith('Chat with meeting') || text.includes('://')) break;
            if (text.length > 10 && text.length < 200) {
              items.push(text);
            }
          }
        }
      }
    }
    
    // Strategy 2: Fall back to HTML parsing if Strategy 1 fails
    if (items.length === 0) {
      const decoded = html
        .replace(/\\u003c/g, '<')
        .replace(/\\u003e/g, '>')
        .replace(/\\u0026/g, '&')
        .replace(/\\n/g, '\n');
      
      const nextStepsMatch = decoded.match(/Next Steps<\/h3>([\s\S]*?)(?:<h[1-6]|<hr|$)/i);
      if (nextStepsMatch) {
        const section = nextStepsMatch[1];
        const allItems = section.match(/<li>([^<]*(?:<[^/][^>]*>[^<]*<\/[^>]+>)*[^<]*)<\/li>/gi);
        if (allItems) {
          allItems.forEach(li => {
            let text = li.replace(/<li>/gi, '').replace(/<\/li>/gi, '');
            text = text.replace(/<ul>[\s\S]*?<\/ul>/gi, '').trim();
            if (text.length > 5 && text.length < 200 && !text.endsWith(':')) {
              items.push(text);
            }
          });
        }
      }
    }
    
    return items.slice(0, 15);
  };

  const handleExtractTasks = async () => {
    if (!selected || !editedMeetingUrl) return;
    setExtractingTasks(true);
    
    try {
      // Fetch the meeting notes page content
      const apiKey = process.env.NEXT_PUBLIC_API_KEY || '';
      const response = await fetch(`process.env.NEXT_PUBLIC_API_URL/api/proxy?url=${encodeURIComponent(editedMeetingUrl)}`, {
        headers: { 'X-API-Key': apiKey }
      });
      const html = await response.text();
      
      // Parse for action items / follow-ups - use Granola parser if applicable
      const actionItems = editedMeetingUrl.includes('granola.ai') 
        ? parseGranolaFollowUps(html) 
        : extractActionItems(html);
      
      if (actionItems.length === 0) {
        alert("No action items found in the meeting notes. Check that your meeting has a 'Next Steps' section.");
        setExtractingTasks(false);
        return;
      }
      
      // Create tasks for each action item
      let createdCount = 0;
      for (const item of actionItems) {
        await tasksAPI.create({
          title: item,
          description: `Extracted from meeting notes: ${selected.name}`,
          status: "backlog",
          priority: "medium",
          project_id: selected.project_id,
        });
        createdCount++;
      }
      
      alert(`✓ Created ${createdCount} task${createdCount !== 1 ? 's' : ''} from meeting notes!`);
    } catch (error) {
      console.error("Failed to extract tasks:", error);
      alert("Failed to extract tasks. Make sure the URL is accessible.");
    } finally {
      setExtractingTasks(false);
    }
  };

  // Load follow-ups from Granola meeting notes
  const handleLoadFollowUps = async () => {
    if (!editedMeetingUrl || !editedMeetingUrl.includes('granola.ai')) return;
    setLoadingFollowUps(true);
    
    try {
      const apiKey = process.env.NEXT_PUBLIC_API_KEY || '';
      const response = await fetch(`process.env.NEXT_PUBLIC_API_URL/api/proxy?url=${encodeURIComponent(editedMeetingUrl)}`, {
        headers: { 'X-API-Key': apiKey }
      });
      const html = await response.text();
      
      // Parse for next steps / follow-ups from Granola
      const items = parseGranolaFollowUps(html);
      setFollowUps(items);
      
      if (items.length === 0) {
        alert("No follow-up items found in the meeting notes.");
      }
    } catch (error) {
      console.error("Failed to load follow-ups:", error);
      alert("Failed to load follow-ups. Make sure the URL is accessible.");
    } finally {
      setLoadingFollowUps(false);
    }
  };

  const handleAddFollowUpAsTask = async (item: string) => {
    if (!selected || addedTasks.has(item)) return;
    
    try {
      await tasksAPI.create({
        title: item,
        status: "backlog",
        priority: "medium",
        project_id: selected.project_id,
        assignee: "Owner",
      });
      
      setAddedTasks(prev => new Set(prev).add(item));
    } catch (error) {
      console.error("Failed to add task:", error);
      alert("Failed to add task.");
    }
  };

  // Schedule follow-up by days from now
  const scheduleFollowUp = async (days: number) => {
    if (!selected) return;
    const followUpDate = Date.now() + (days * 24 * 60 * 60 * 1000);
    
    // Update contact with next_followup_at
    await contactsAPI.update(selected.id, { next_followup_at: followUpDate });
    
    // Create a task for that date
    await tasksAPI.create({
      title: `Follow up with ${selected.name}`,
      description: `Scheduled follow-up for ${selected.company || selected.name}`,
      assignee: 'Owner',
      status: 'backlog',
      project_id: selected.project_id,
      due_date: new Date(followUpDate).toISOString().split('T')[0]
    });
    
    setSelected({ ...selected, next_followup_at: followUpDate });
    alert(`Follow-up scheduled for ${new Date(followUpDate).toLocaleDateString()}`);
  };

  // Schedule follow-up by specific date
  const scheduleFollowUpDate = async (dateStr: string) => {
    if (!selected || !dateStr) return;
    const followUpDate = new Date(dateStr).getTime();
    
    // Update contact with next_followup_at
    await contactsAPI.update(selected.id, { next_followup_at: followUpDate });
    
    // Create a task for that date
    await tasksAPI.create({
      title: `Follow up with ${selected.name}`,
      description: `Scheduled follow-up for ${selected.company || selected.name}`,
      assignee: 'Owner',
      status: 'backlog',
      project_id: selected.project_id,
      due_date: dateStr
    });
    
    setSelected({ ...selected, next_followup_at: followUpDate });
    alert(`Follow-up scheduled for ${dateStr}`);
  };

  const handleAddContact = async () => {
    if (!newContact.name) return;
    const contactData = {
      ...newContact,
      project_id: newContact.project_id || (selectedProject !== "all" ? selectedProject : undefined),
      opportunity_size: newContact.opportunity_size ? parseFloat(newContact.opportunity_size) : undefined,
      close_probability: newContact.close_probability ? parseInt(newContact.close_probability) : undefined,
    };
    await contactsAPI.create(contactData);
    setNewContact({ name: "", email: "", company: "", role: "", source: "", project_id: "", meeting_notes_url: "", opportunity_size: "", close_probability: "" });
    setShowAddModal(false);
    loadData();
  };

  const handleDeleteContact = async (id: string) => {
    if (!confirm("Delete this contact?")) return;
    await contactsAPI.delete(id);
    setSelected(null);
    loadData();
  };

  const getContactsByStage = (stage: string) => 
    contacts.filter((c) => c.stage === stage);

  const formatDate = (ts?: number) => {
    if (!ts) return "—";
    return new Date(ts).toLocaleDateString();
  };

  const getProjectName = (projectId?: string) => {
    if (!projectId) return null;
    const project = projects.find(p => p.id === projectId);
    return project?.name || null;
  };

  const truncateUrl = (url: string, maxLength = 35) => {
    if (url.length <= maxLength) return url;
    return url.substring(0, maxLength) + "...";
  };

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-[80vh]">
        <div className="text-neutral-400">Loading CRM...</div>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <span>📧</span> CRM
          </h1>
          <p className="text-neutral-400 text-sm">Manage contacts and conversations</p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-sm font-medium"
        >
          + Add Contact
        </button>
      </div>

      {/* Project Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        <button
          onClick={() => setSelectedProject("all")}
          className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition ${
            selectedProject === "all"
              ? "bg-indigo-600 text-white"
              : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
          }`}
        >
          All Projects
        </button>
        {projects.map((project) => (
          <button
            key={project.id}
            onClick={() => setSelectedProject(project.id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition flex items-center gap-2 ${
              selectedProject === project.id
                ? "bg-indigo-600 text-white"
                : "bg-neutral-800 text-neutral-400 hover:bg-neutral-700"
            }`}
          >
            <span>{project.icon}</span>
            {project.name}
          </button>
        ))}
      </div>

      {/* Pipeline Value */}
      {(() => {
        const activeStages = ["lead", "contacted", "replied", "meeting", "negotiation"];
        const pipelineContacts = contacts.filter(c => activeStages.includes(c.stage));
        const totalPipeline = pipelineContacts.reduce((sum, c) => {
          const size = c.opportunity_size || 0;
          const prob = (c.close_probability || 0) / 100;
          return sum + (size * prob);
        }, 0);
        const rawPipeline = pipelineContacts.reduce((sum, c) => sum + (c.opportunity_size || 0), 0);
        
        return (
          <div className="bg-gradient-to-r from-green-900/30 to-emerald-900/30 border border-green-700/30 rounded-xl p-4 mb-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm text-green-400 font-medium">💰 Weighted Pipeline</div>
                <div className="text-3xl font-bold text-green-300">${totalPipeline.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div>
              </div>
              <div className="text-right">
                <div className="text-sm text-neutral-400">Total Opportunities</div>
                <div className="text-xl font-semibold text-neutral-200">${rawPipeline.toLocaleString(undefined, { maximumFractionDigits: 0 })}</div>
              </div>
              <div className="text-right">
                <div className="text-sm text-neutral-400">Active Deals</div>
                <div className="text-xl font-semibold text-neutral-200">{pipelineContacts.filter(c => c.opportunity_size && c.opportunity_size > 0).length}</div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-4 md:grid-cols-8 gap-3">
          {STAGES.map((stage) => (
            <div key={stage.id} className="bg-neutral-800 rounded-lg p-3 text-center">
              <div className={`w-2 h-2 rounded-full ${stage.color} mx-auto mb-1`} />
              <div className="text-lg font-bold">{stats[stage.id as keyof ContactStats] || 0}</div>
              <div className="text-xs text-neutral-400">{stage.label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Kanban Board */}
      <div className="flex gap-4 overflow-x-auto pb-4">
        {STAGES.filter(s => s.id !== "won" && s.id !== "lost").map((stage) => (
          <div key={stage.id} className="flex-shrink-0 w-72">
            <div className={`${stage.color} bg-opacity-20 rounded-t-lg px-3 py-2 flex items-center gap-2`}>
              <div className={`w-2 h-2 rounded-full ${stage.color}`} />
              <span className="font-medium text-sm">{stage.label}</span>
              <span className="text-xs text-neutral-400 ml-auto">{getContactsByStage(stage.id).length}</span>
            </div>
            <div className="bg-neutral-900 rounded-b-lg p-2 space-y-2 min-h-[300px]">
              {getContactsByStage(stage.id).map((contact) => (
                <div
                  key={contact.id}
                  onClick={() => handleSelectContact(contact)}
                  className={`p-3 rounded-lg cursor-pointer transition ${
                    selected?.id === contact.id ? "bg-blue-900 border border-blue-500" : "bg-neutral-800 hover:bg-neutral-700"
                  }`}
                >
                  <div className="font-medium text-sm">{contact.name}</div>
                  {contact.company && (
                    <div className="text-xs text-neutral-400">{contact.company}</div>
                  )}
                  {contact.email && (
                    <div className="text-xs text-neutral-500 truncate">{contact.email}</div>
                  )}
                  {contact.opportunity_size && contact.opportunity_size > 0 && (
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-green-400 font-medium">
                        ${contact.opportunity_size.toLocaleString()}
                      </span>
                      {contact.close_probability && contact.close_probability > 0 && (
                        <span className="text-xs text-neutral-500">
                          ({contact.close_probability}%)
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-2 text-xs text-neutral-500">
                    {contact.last_contacted_at && (
                      <span>📤 {formatDate(contact.last_contacted_at)}</span>
                    )}
                    {getProjectName(contact.project_id) && (
                      <span className="px-1.5 py-0.5 bg-neutral-700 rounded text-neutral-400">
                        {getProjectName(contact.project_id)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Won/Lost summary */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-green-900 bg-opacity-20 rounded-lg p-4">
          <h3 className="font-medium text-green-400 flex items-center gap-2">
            <span>✓</span> Won ({getContactsByStage("won").length})
          </h3>
          <div className="mt-2 space-y-1">
            {getContactsByStage("won").slice(0, 5).map((c) => (
              <div key={c.id} className="text-sm text-neutral-300">{c.company || c.name}</div>
            ))}
          </div>
        </div>
        <div className="bg-red-900 bg-opacity-20 rounded-lg p-4">
          <h3 className="font-medium text-red-400 flex items-center gap-2">
            <span>✗</span> Lost ({getContactsByStage("lost").length})
          </h3>
          <div className="mt-2 space-y-1">
            {getContactsByStage("lost").slice(0, 5).map((c) => (
              <div key={c.id} className="text-sm text-neutral-300">{c.company || c.name}</div>
            ))}
          </div>
        </div>
      </div>

      {/* Contact Detail Panel */}
      {selected && (
        <div className="fixed inset-y-0 right-0 w-96 bg-neutral-900 border-l border-neutral-800 p-6 overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold">{selected.name}</h2>
            <button onClick={() => setSelected(null)} className="text-neutral-400 hover:text-white">✕</button>
          </div>
          
          <div className="space-y-4">
            <div>
              <label className="text-xs text-neutral-400">Company</label>
              <div>{selected.company || "—"}</div>
            </div>
            <div>
              <label className="text-xs text-neutral-400">Email</label>
              <div>{selected.email || "—"}</div>
            </div>
            <div>
              <label className="text-xs text-neutral-400">Role</label>
              <input
                type="text"
                value={selected.role || ""}
                onChange={async (e) => {
                  const val = e.target.value;
                  setSelected({ ...selected, role: val });
                }}
                onBlur={async (e) => {
                  await contactsAPI.update(selected.id, { role: e.target.value });
                  loadData();
                }}
                placeholder="e.g., CEO, CTO, Head of Marketing"
                className="w-full mt-1 bg-neutral-800 border border-neutral-700 rounded px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs text-neutral-400">Project</label>
              <select
                value={selected.project_id || ""}
                onChange={async (e) => {
                  const val = e.target.value || undefined;
                  await contactsAPI.update(selected.id, { project_id: val });
                  setSelected({ ...selected, project_id: val });
                  loadData();
                }}
                className="w-full mt-1 bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
              >
                <option value="">No project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.icon} {project.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-neutral-400">Stage</label>
              <select
                value={selected.stage}
                onChange={(e) => handleStageChange(selected.id, e.target.value)}
                className="w-full mt-1 bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
              >
                {STAGES.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </div>

            {/* Opportunity Size & Close Probability */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-neutral-400">💰 Opportunity Size</label>
                <div className="relative mt-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500">$</span>
                  <input
                    type="number"
                    value={editedOpportunitySize}
                    onChange={(e) => setEditedOpportunitySize(e.target.value)}
                    placeholder="0"
                    className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2 pl-7"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-neutral-400">📊 Close %</label>
                <div className="relative mt-1">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={editedCloseProb}
                    onChange={(e) => setEditedCloseProb(e.target.value)}
                    placeholder="0"
                    className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2 pr-7"
                  />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-500">%</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={async () => {
                  setSavingOpportunity(true);
                  try {
                    const size = parseFloat(editedOpportunitySize) || 0;
                    const prob = Math.min(100, Math.max(0, parseInt(editedCloseProb) || 0));
                    await contactsAPI.update(selected.id, { 
                      opportunity_size: size, 
                      close_probability: prob 
                    });
                    setSelected({ ...selected, opportunity_size: size, close_probability: prob });
                    setOpportunitySaved(true);
                    setTimeout(() => setOpportunitySaved(false), 2000);
                    loadData();
                  } finally {
                    setSavingOpportunity(false);
                  }
                }}
                disabled={savingOpportunity || (
                  editedOpportunitySize === (selected.opportunity_size?.toString() || "") &&
                  editedCloseProb === (selected.close_probability?.toString() || "")
                )}
                className="px-3 py-1 bg-blue-600 hover:bg-blue-500 disabled:bg-neutral-700 disabled:text-neutral-500 rounded text-sm"
              >
                {savingOpportunity ? "Saving..." : "Save Opportunity"}
              </button>
              {opportunitySaved && (
                <span className="text-green-400 text-sm">✓ Saved</span>
              )}
            </div>
            {parseFloat(editedOpportunitySize) > 0 && parseInt(editedCloseProb) > 0 && (
              <div className="text-sm text-green-400 bg-green-900/20 rounded px-3 py-2">
                Weighted value: ${((parseFloat(editedOpportunitySize) * parseInt(editedCloseProb)) / 100).toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </div>
            )}
            
            {/* Meeting Notes URL */}
            <div>
              <label className="text-xs text-neutral-400 flex items-center gap-1">
                🔗 Meeting Notes URL
              </label>
              <div className="flex gap-2 mt-1">
                <input
                  type="text"
                  value={editedMeetingUrl}
                  onChange={(e) => {
                    // Clean pasted URLs - extract first valid URL from markdown links or duplicates
                    let url = e.target.value;
                    const urlMatch = url.match(/https?:\/\/[^\s\]]+/);
                    if (urlMatch) url = urlMatch[0];
                    setEditedMeetingUrl(url);
                  }}
                  onBlur={handleSaveMeetingUrl}
                  placeholder="https://notes.granola.ai/t/..."
                  className="flex-1 bg-neutral-800 border border-neutral-700 rounded px-3 py-2 text-sm"
                />
                {editedMeetingUrl && (
                  <button
                    onClick={handleExtractTasks}
                    disabled={extractingTasks}
                    className="px-2 py-1 bg-indigo-600 hover:bg-indigo-500 disabled:bg-neutral-700 rounded text-xs whitespace-nowrap"
                    title="Extract tasks from meeting notes"
                  >
                    {extractingTasks ? "..." : "Extract Tasks"}
                  </button>
                )}
              </div>
              {editedMeetingUrl && (
                <a
                  href={editedMeetingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-400 hover:text-blue-300 mt-1 inline-block"
                >
                  🔗 {truncateUrl(editedMeetingUrl)}
                </a>
              )}
            </div>
            
            {/* Editable Notes */}
            <div>
              <label className="text-xs text-neutral-400">Notes</label>
              <textarea
                value={editedNotes}
                onChange={(e) => setEditedNotes(e.target.value)}
                rows={4}
                placeholder="Add notes about this contact..."
                className="w-full mt-1 bg-neutral-800 border border-neutral-700 rounded px-3 py-2 text-sm resize-none"
              />
              <div className="flex items-center gap-2 mt-2">
                <button
                  onClick={handleSaveNotes}
                  disabled={savingNotes || editedNotes === (selected.notes || "")}
                  className="px-3 py-1 bg-blue-600 hover:bg-blue-500 disabled:bg-neutral-700 disabled:text-neutral-500 rounded text-sm"
                >
                  {savingNotes ? "Saving..." : "Save Notes"}
                </button>
                {notesSaved && (
                  <span className="text-green-400 text-sm">✓ Saved</span>
                )}
              </div>
            </div>

            {/* Follow-ups Section */}
            {editedMeetingUrl && editedMeetingUrl.includes('granola.ai') && (
              <div>
                <label className="text-xs text-neutral-400 flex items-center gap-1">
                  📋 Follow-ups
                </label>
                
                {followUps.length === 0 ? (
                  <button
                    onClick={handleLoadFollowUps}
                    disabled={loadingFollowUps}
                    className="mt-2 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 disabled:bg-neutral-800 disabled:text-neutral-500 rounded text-sm w-full"
                  >
                    {loadingFollowUps ? "Loading..." : "Load Follow-ups"}
                  </button>
                ) : (
                  <div className="mt-2 space-y-2">
                    {followUps.map((item, index) => (
                      <div
                        key={index}
                        className="flex items-center gap-2 bg-neutral-800 rounded px-3 py-2"
                      >
                        <span className="text-neutral-500">☐</span>
                        <span className="flex-1 text-sm text-neutral-200 truncate" title={item}>
                          {item}
                        </span>
                        {addedTasks.has(item) ? (
                          <span className="text-green-400 text-xs whitespace-nowrap">✓ Added</span>
                        ) : (
                          <button
                            onClick={() => handleAddFollowUpAsTask(item)}
                            className="px-2 py-1 bg-indigo-600 hover:bg-indigo-500 rounded text-xs whitespace-nowrap"
                          >
                            + Add Task
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Interactions */}
            <div>
              <label className="text-xs text-neutral-400">Interactions</label>
              <div className="mt-2 space-y-2">
                {interactions.length === 0 ? (
                  <div className="text-sm text-neutral-500">No interactions yet</div>
                ) : (
                  interactions.map((i) => (
                    <div key={i.id} className="bg-neutral-800 rounded p-2 text-sm">
                      <div className="flex items-center gap-2 text-xs text-neutral-400">
                        <span>{i.direction === "outbound" ? "📤" : "📥"}</span>
                        <span>{i.type}</span>
                        <span className="ml-auto">{formatDate(i.created_at)}</span>
                      </div>
                      {i.subject && <div className="font-medium mt-1">{i.subject}</div>}
                      {i.content && <div className="text-neutral-300 mt-1 line-clamp-2">{i.content}</div>}
                      {i.agent && <div className="text-xs text-neutral-500 mt-1">by {i.agent}</div>}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Schedule Follow-up */}
            <div>
              <label className="text-xs text-neutral-400">📅 Schedule Follow-up</label>
              <div className="mt-2 flex gap-2 flex-wrap">
                <button onClick={() => scheduleFollowUp(7)} className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 rounded text-xs">1 week</button>
                <button onClick={() => scheduleFollowUp(30)} className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 rounded text-xs">1 month</button>
                <button onClick={() => scheduleFollowUp(90)} className="px-3 py-1 bg-neutral-800 hover:bg-neutral-700 rounded text-xs">3 months</button>
                <input type="date" onChange={(e) => scheduleFollowUpDate(e.target.value)} className="px-2 py-1 bg-neutral-800 rounded text-xs" />
              </div>
              {selected.next_followup_at && (
                <div className="mt-2 text-xs text-indigo-400">
                  Follow-up scheduled: {new Date(selected.next_followup_at).toLocaleDateString()}
                </div>
              )}
            </div>

            <button
              onClick={() => handleDeleteContact(selected.id)}
              className="w-full mt-4 px-4 py-2 bg-red-900 hover:bg-red-800 rounded text-sm"
            >
              Delete Contact
            </button>
          </div>
        </div>
      )}

      {/* Add Contact Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-neutral-900 rounded-lg p-6 w-96 max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-bold mb-4">Add Contact</h2>
            <div className="space-y-3">
              <input
                type="text"
                placeholder="Name *"
                value={newContact.name}
                onChange={(e) => setNewContact({ ...newContact, name: e.target.value })}
                className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
              />
              <input
                type="email"
                placeholder="Email"
                value={newContact.email}
                onChange={(e) => setNewContact({ ...newContact, email: e.target.value })}
                className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
              />
              <input
                type="text"
                placeholder="Company"
                value={newContact.company}
                onChange={(e) => setNewContact({ ...newContact, company: e.target.value })}
                className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
              />
              <input
                type="text"
                placeholder="Role"
                value={newContact.role}
                onChange={(e) => setNewContact({ ...newContact, role: e.target.value })}
                className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
              />
              <input
                type="text"
                placeholder="Source (e.g., outreach, inbound)"
                value={newContact.source}
                onChange={(e) => setNewContact({ ...newContact, source: e.target.value })}
                className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
              />
              <input
                type="text"
                placeholder="🔗 Meeting Notes URL (optional)"
                value={newContact.meeting_notes_url}
                onChange={(e) => {
                  let url = e.target.value;
                  const urlMatch = url.match(/https?:\/\/[^\s\]]+/);
                  if (urlMatch) url = urlMatch[0];
                  setNewContact({ ...newContact, meeting_notes_url: url });
                }}
                className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  placeholder="💰 Opportunity Size ($)"
                  value={newContact.opportunity_size}
                  onChange={(e) => setNewContact({ ...newContact, opportunity_size: e.target.value })}
                  className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
                />
                <input
                  type="number"
                  placeholder="📊 Close % (0-100)"
                  min="0"
                  max="100"
                  value={newContact.close_probability}
                  onChange={(e) => setNewContact({ ...newContact, close_probability: e.target.value })}
                  className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
                />
              </div>
              <select
                value={newContact.project_id}
                onChange={(e) => setNewContact({ ...newContact, project_id: e.target.value })}
                className="w-full bg-neutral-800 border border-neutral-700 rounded px-3 py-2"
              >
                <option value="">Select Project (optional)</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.icon} {project.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2 mt-4">
              <button
                onClick={() => setShowAddModal(false)}
                className="flex-1 px-4 py-2 bg-neutral-700 hover:bg-neutral-600 rounded"
              >
                Cancel
              </button>
              <button
                onClick={handleAddContact}
                className="flex-1 px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded"
              >
                Add
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
