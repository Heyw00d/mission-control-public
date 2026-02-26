"use client";

import { useState, useEffect, useCallback } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';
const API_KEY = process.env.NEXT_PUBLIC_API_KEY || '';

interface Meeting {
  id: string;
  granola_id?: string;
  title: string;
  date: number;
  highlights?: string;
  transcript?: string;
  transcript_url?: string;
  attendees?: string; // JSON array of {email, name}
  follow_ups?: string;
  status: string;
  created_at: number;
  processed_at?: number;
}

const STATUSES = [
  { id: "pending", label: "Pending", color: "bg-yellow-500" },
  { id: "processed", label: "Processed", color: "bg-green-500" },
];

const DATE_FILTERS = [
  { id: "all", label: "All Time" },
  { id: "week", label: "This Week" },
  { id: "month", label: "Last Month" },
];

async function fetchAPI<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': API_KEY,
      ...options?.headers,
    },
  });
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

export default function MeetingsPage() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Meeting | null>(null);
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>("all");
  
  // Transcript modal
  const [showTranscript, setShowTranscript] = useState(false);
  
  // CRM modal state
  const [showCrmModal, setShowCrmModal] = useState(false);
  const [crmData, setCrmData] = useState({ name: "", email: "", company: "", role: "", notes: "" });
  const [suggestedContacts, setSuggestedContacts] = useState<any[]>([]);
  const [addingToCrm, setAddingToCrm] = useState(false);
  const [addedContacts, setAddedContacts] = useState<Set<string>>(new Set()); // Track added emails
  const [lastAddedContactId, setLastAddedContactId] = useState<string | null>(null);
  
  // Toast state
  const [toast, setToast] = useState<{ message: string; contactId?: string } | null>(null);
  
  // Delete confirmation modal
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [meetingToDelete, setMeetingToDelete] = useState<Meeting | null>(null);
  const [deleting, setDeleting] = useState(false);
  
  // Task modal state  
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [taskData, setTaskData] = useState({ title: "", description: "", priority: "medium", assignee: "Owner" });
  const [addingTask, setAddingTask] = useState(false);
  const [addedTasks, setAddedTasks] = useState<Set<string>>(new Set()); // Track which follow-ups have been added
  
  // Edit meeting state
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editHighlights, setEditHighlights] = useState("");
  const [saving, setSaving] = useState(false);
  
  // New meeting modal state
  const [showNewMeetingModal, setShowNewMeetingModal] = useState(false);
  const [newMeeting, setNewMeeting] = useState({ title: "", date: "", highlights: "" });
  
  // Email follow-up state
  const [draftingEmail, setDraftingEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState<{ to: string; subject: string; body: string; gmailUrl: string } | null>(null);
  const [showEmailModal, setShowEmailModal] = useState(false);

  // Granola sync state
  const [syncingFromGranola, setSyncingFromGranola] = useState(false);

  // Load persisted state from localStorage on mount + fetch existing CRM contacts
  useEffect(() => {
    try {
      const savedTasks = localStorage.getItem('mc-added-tasks');
      const savedContacts = localStorage.getItem('mc-added-contacts');
      if (savedTasks) setAddedTasks(new Set(JSON.parse(savedTasks)));
      if (savedContacts) setAddedContacts(new Set(JSON.parse(savedContacts)));
    } catch (e) {
      console.error('Failed to load persisted state:', e);
    }
    
    // Also fetch existing CRM contacts to mark them as added
    const loadExistingContacts = async () => {
      try {
        const contacts = await fetchAPI<any[]>('/api/contacts');
        const existingEmails = new Set<string>();
        contacts.forEach(c => {
          if (c.email) existingEmails.add(c.email.toLowerCase());
          if (c.name) existingEmails.add(c.name.toLowerCase());
        });
        setAddedContacts(prev => new Set([...prev, ...existingEmails]));
      } catch (e) {
        console.error('Failed to load CRM contacts:', e);
      }
    };
    loadExistingContacts();
  }, []);

  // Persist addedTasks to localStorage
  useEffect(() => {
    if (addedTasks.size > 0) {
      localStorage.setItem('mc-added-tasks', JSON.stringify([...addedTasks]));
    }
  }, [addedTasks]);

  // Persist addedContacts to localStorage
  useEffect(() => {
    if (addedContacts.size > 0) {
      localStorage.setItem('mc-added-contacts', JSON.stringify([...addedContacts]));
    }
  }, [addedContacts]);

  const loadMeetings = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      params.set('limit', '200');
      if (selectedStatus !== "all") params.set('status', selectedStatus);
      
      let data = await fetchAPI<Meeting[]>(`/api/meetings?${params}`);
      
      // Client-side date filtering
      if (selectedDateFilter !== "all") {
        const now = Date.now();
        const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
        const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
        
        if (selectedDateFilter === "week") {
          data = data.filter(m => m.date > weekAgo);
        } else if (selectedDateFilter === "month") {
          data = data.filter(m => m.date > monthAgo);
        }
      }
      
      setMeetings(data);
    } catch (error) {
      console.error("Failed to load meetings:", error);
    } finally {
      setLoading(false);
    }
  }, [selectedStatus, selectedDateFilter]);

  useEffect(() => {
    loadMeetings();
  }, [loadMeetings]);

  // Delete meeting - show confirmation modal
  const handleDeleteClick = (meeting: Meeting) => {
    setMeetingToDelete(meeting);
    setShowDeleteModal(true);
  };

  // Actually delete after confirmation
  const handleDeleteConfirm = async () => {
    if (!meetingToDelete) return;
    setDeleting(true);
    try {
      await fetchAPI(`/api/meetings/${meetingToDelete.id}`, { method: 'DELETE' });
      setMeetings(meetings.filter(m => m.id !== meetingToDelete.id));
      if (selected?.id === meetingToDelete.id) setSelected(null);
      setShowDeleteModal(false);
      setMeetingToDelete(null);
    } catch (error) {
      setToast({ message: '❌ Failed to delete meeting' });
      setTimeout(() => setToast(null), 3000);
    } finally {
      setDeleting(false);
    }
  };

  // Parse attendees from meeting
  const parseAttendees = (attendeesJson?: string): { email: string; name: string }[] => {
    if (!attendeesJson) return [];
    try {
      const parsed = JSON.parse(attendeesJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  // Extract contacts from meeting - prioritize calendar attendees
  const extractContactsFromMeeting = (meeting: Meeting) => {
    const contacts: any[] = [];
    
    // First, use calendar attendees if available (has email!)
    const attendees = parseAttendees(meeting.attendees);
    if (attendees.length > 0) {
      attendees.forEach(att => {
        // Skip self (cgale@)
        if (att.email.toLowerCase().includes('cgale@')) return;
        contacts.push({
          name: att.name || att.email.split('@')[0],
          company: att.email.split('@')[1]?.split('.')[0] || '',
          email: att.email,
          role: '',
          suggested: true
        });
      });
      return contacts;
    }
    
    // Fallback: extract names from title
    const title = meeting.title || '';
    const titleParts = title.split(/[\/\-<>]/).map(s => s.trim()).filter(s => s.length > 1);
    
    // Skip these names/words (including yourself!)
    const skipNames = ['owner', 'owner gale', 'cgale', 'and', 'with', 'meeting', 'call', 'intro', 'catchup', 'catch up', 're:', 'null', 'teams'];
    
    titleParts.forEach(part => {
      // Skip common words and yourself
      if (skipNames.includes(part.toLowerCase())) return;
      // Check if it looks like a name or company
      if (part.length > 2 && part.length < 50) {
        contacts.push({
          name: part,
          company: '',
          email: '',
          role: '',
          suggested: true
        });
      }
    });
    
    return contacts;
  };

  const handleSelectMeeting = (meeting: Meeting) => {
    setSelected(meeting);
    // Extract suggested contacts
    const suggested = extractContactsFromMeeting(meeting);
    setSuggestedContacts(suggested);
    // Don't reset addedTasks - they persist across meetings via localStorage
  };

  const parseHighlights = (highlightsJson?: string): { type?: string; text: string; isPlainText?: boolean }[] => {
    if (!highlightsJson) return [];
    try {
      const parsed = JSON.parse(highlightsJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      // Plain text - split by newlines and return as array
      const lines = highlightsJson.split('\n').filter(line => line.trim());
      if (lines.length > 0) {
        return lines.map(line => ({ text: line.trim(), isPlainText: true }));
      }
      // Single line plain text
      return [{ text: highlightsJson.trim(), isPlainText: true }];
    }
  };

  const parseFollowUps = (followUpsJson?: string): string[] => {
    if (!followUpsJson) return [];
    try {
      const parsed = JSON.parse(followUpsJson);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      // Plain text - split by newlines
      return followUpsJson.split('\n').filter(line => line.trim()).map(line => line.trim());
    }
  };

  const handleAddToCrm = async () => {
    if (!selected || !crmData.name.trim()) return;
    setAddingToCrm(true);
    try {
      const result = await fetchAPI<{ id: string; success: boolean }>(`/api/meetings/${selected.id}/add-to-crm`, {
        method: 'POST',
        body: JSON.stringify(crmData)
      });
      
      // Track as added (by email or name if no email)
      const trackKey = crmData.email || crmData.name.toLowerCase();
      setAddedContacts(prev => new Set([...prev, trackKey]));
      setLastAddedContactId(result.id);
      
      // Show toast
      setToast({ message: `✓ Added ${crmData.name} to CRM!`, contactId: result.id });
      setTimeout(() => setToast(null), 5000);
      
      setShowCrmModal(false);
      setCrmData({ name: "", email: "", company: "", role: "", notes: "" });
    } catch (error) {
      setToast({ message: '❌ Failed to add to CRM' });
      setTimeout(() => setToast(null), 3000);
    } finally {
      setAddingToCrm(false);
    }
  };

  const handleAddTask = async (title?: string) => {
    if (!selected) return;
    const taskTitle = title || taskData.title;
    if (!taskTitle.trim()) return;
    
    // Create unique key for this follow-up (meeting ID + text)
    const taskKey = `${selected.id}:${taskTitle}`;
    
    // Prevent duplicate adds
    if (title && addedTasks.has(taskKey)) return;
    
    setAddingTask(true);
    try {
      await fetchAPI(`/api/meetings/${selected.id}/add-task`, {
        method: 'POST',
        body: JSON.stringify({
          title: taskTitle,
          description: taskData.description || `From meeting: ${selected.title}`,
          priority: taskData.priority,
          assignee: taskData.assignee
        })
      });
      
      // Track that this task was added (with meeting-specific key)
      if (title) {
        setAddedTasks(prev => new Set([...prev, taskKey]));
      } else {
        setShowTaskModal(false);
        setTaskData({ title: "", description: "", priority: "medium", assignee: "Owner" });
      }
    } catch (error) {
      alert('Failed to create task');
    } finally {
      setAddingTask(false);
    }
  };

  const markAsProcessed = async (meeting: Meeting) => {
    try {
      await fetchAPI(`/api/meetings/${meeting.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: 'processed' })
      });
      loadMeetings();
    } catch (error) {
      alert('Failed to update meeting');
    }
  };

  // Start editing a meeting
  const startEditing = () => {
    if (!selected) return;
    setEditTitle(selected.title);
    setEditHighlights(selected.highlights || '');
    setIsEditing(true);
  };

  // Save meeting edits
  const saveEdits = async () => {
    if (!selected) return;
    setSaving(true);
    try {
      await fetchAPI(`/api/meetings/${selected.id}`, {
        method: 'PUT',
        body: JSON.stringify({ 
          title: editTitle,
          highlights: editHighlights 
        })
      });
      setIsEditing(false);
      loadMeetings();
      // Keep the same meeting selected but with updated data
      setSelected({ ...selected, title: editTitle, highlights: editHighlights });
    } catch (error) {
      alert('Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  // Create a new meeting manually
  const createMeeting = async () => {
    if (!newMeeting.title.trim()) {
      alert('Please enter a meeting title');
      return;
    }
    try {
      const dateMs = newMeeting.date ? new Date(newMeeting.date).getTime() : Date.now();
      await fetchAPI('/api/meetings', {
        method: 'POST',
        body: JSON.stringify({
          title: newMeeting.title,
          date: dateMs,
          highlights: newMeeting.highlights || null,
          status: 'pending'
        })
      });
      setShowNewMeetingModal(false);
      setNewMeeting({ title: "", date: "", highlights: "" });
      loadMeetings();
    } catch (error) {
      alert('Failed to create meeting');
    }
  };

  // Draft email follow-up
  const draftEmailFollowup = async () => {
    if (!selected) return;
    setDraftingEmail(true);
    try {
      const result = await fetchAPI<{ 
        success: boolean; 
        to: string; 
        subject: string; 
        body: string; 
        gmailUrl: string;
        error?: string;
      }>(`/api/meetings/${selected.id}/draft-followup`, {
        method: 'POST',
        body: JSON.stringify({})
      });
      
      if (result.error) {
        alert(result.error);
        return;
      }
      
      setEmailDraft({
        to: result.to,
        subject: result.subject,
        body: result.body,
        gmailUrl: result.gmailUrl
      });
      setShowEmailModal(true);
    } catch (error: any) {
      alert('Failed to draft email: ' + (error.message || 'Unknown error'));
    } finally {
      setDraftingEmail(false);
    }
  };

  // Sync from Granola
  const syncFromGranola = async () => {
    setSyncingFromGranola(true);
    try {
      const result = await fetchAPI<{ 
        success: boolean; 
        meetingsSynced: number; 
        contactsCreated: number;
        tasksCreated: number;
        error?: string;
      }>('/api/meetings/sync-granola', {
        method: 'POST',
        body: JSON.stringify({})
      });
      
      if (result.error) {
        setToast({ message: `❌ ${result.error}` });
      } else {
        setToast({ 
          message: `✅ Synced ${result.meetingsSynced} meetings, created ${result.contactsCreated} contacts and ${result.tasksCreated} tasks!` 
        });
        // Reload meetings to show new ones
        loadMeetings();
      }
      setTimeout(() => setToast(null), 5000);
    } catch (error: any) {
      setToast({ message: `❌ Failed to sync: ${error.message || 'Unknown error'}` });
      setTimeout(() => setToast(null), 3000);
    } finally {
      setSyncingFromGranola(false);
    }
  };

  if (loading) {
    return <div className="p-6"><h1 className="text-2xl font-bold mb-6">📹 Meetings</h1><div className="text-gray-400">Loading...</div></div>;
  }

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">📹 Meetings</h1>
        <div className="flex items-center gap-3">
          <select
            value={selectedDateFilter}
            onChange={(e) => setSelectedDateFilter(e.target.value)}
            className="bg-dark-700 border border-dark-600 rounded px-3 py-1.5 text-sm"
          >
            {DATE_FILTERS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="bg-dark-700 border border-dark-600 rounded px-3 py-1.5 text-sm"
          >
            <option value="all">All Status</option>
            {STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <button onClick={loadMeetings} className="px-3 py-1.5 bg-dark-700 hover:bg-dark-600 rounded text-sm">🔄</button>
          <button 
            onClick={syncFromGranola}
            disabled={syncingFromGranola}
            className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 disabled:bg-purple-800 rounded text-sm"
          >
            {syncingFromGranola ? '⏳ Syncing...' : '🥣 Sync from Granola'}
          </button>
          <button 
            onClick={() => setShowNewMeetingModal(true)} 
            className="px-3 py-1.5 bg-green-600 hover:bg-green-500 rounded text-sm"
          >
            + New Meeting
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Meeting List - narrower */}
        <div className="lg:col-span-2 space-y-2 max-h-[calc(100vh-160px)] overflow-auto">
          {meetings.length === 0 ? (
            <div className="bg-dark-800 rounded-lg p-6 text-gray-400">No meetings found. Sync from Granola to get started.</div>
          ) : (
            meetings.map(meeting => (
              <div
                key={meeting.id}
                onClick={() => handleSelectMeeting(meeting)}
                className={`bg-dark-800 rounded-lg p-3 cursor-pointer border transition-colors ${selected?.id === meeting.id ? 'border-indigo-500 bg-dark-700' : 'border-dark-600 hover:border-dark-500'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <h3 className="font-medium text-white truncate">{meeting.title}</h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {new Date(meeting.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-xs flex-shrink-0 ${meeting.status === 'processed' ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                    {meeting.status}
                  </span>
                </div>
                {parseFollowUps(meeting.follow_ups).length > 0 && (
                  <div className="mt-1 text-xs text-gray-500">
                    📋 {parseFollowUps(meeting.follow_ups).length} follow-ups
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Meeting Detail - wider */}
        <div className="lg:col-span-3">
          {selected ? (
            <div className="bg-dark-800 rounded-lg border border-dark-600 sticky top-6">
              <div className="p-4 border-b border-dark-600">
                <div className="flex items-start justify-between">
                  <div className="flex-1 mr-2">
                    {isEditing ? (
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full bg-dark-700 border border-dark-500 rounded px-2 py-1 text-lg font-semibold"
                        placeholder="Meeting title"
                      />
                    ) : (
                      <h2 className="font-semibold text-lg">{selected.title}</h2>
                    )}
                    <p className="text-sm text-gray-400 mt-1">
                      {new Date(selected.date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {isEditing ? (
                      <>
                        <button
                          onClick={saveEdits}
                          disabled={saving}
                          className="p-2 text-green-400 hover:text-green-300 hover:bg-dark-700 rounded transition-colors"
                          title="Save changes"
                        >
                          {saving ? '...' : '✓'}
                        </button>
                        <button
                          onClick={() => setIsEditing(false)}
                          className="p-2 text-gray-400 hover:text-gray-300 hover:bg-dark-700 rounded transition-colors"
                          title="Cancel"
                        >
                          ✕
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={startEditing}
                        className="p-2 text-gray-400 hover:text-blue-400 hover:bg-dark-700 rounded transition-colors"
                        title="Edit meeting"
                      >
                        ✏️
                      </button>
                    )}
                    <button
                      onClick={() => handleDeleteClick(selected)}
                      className="p-2 text-gray-400 hover:text-red-400 hover:bg-dark-700 rounded transition-colors"
                      title="Delete meeting"
                    >
                      🗑️
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-4 space-y-4 max-h-[calc(100vh-280px)] overflow-auto">
                {/* Action Buttons */}
                <div className="flex flex-wrap gap-2">
                  {selected.status !== 'processed' && (
                    <button
                      onClick={() => markAsProcessed(selected)}
                      className="px-3 py-1.5 bg-green-600 hover:bg-green-500 rounded text-sm"
                    >
                      ✓ Mark Processed
                    </button>
                  )}
                  <button
                    onClick={draftEmailFollowup}
                    disabled={draftingEmail}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 rounded text-sm disabled:opacity-50"
                  >
                    {draftingEmail ? '✉️ Drafting...' : '✉️ Email Follow-up'}
                  </button>
                </div>

                {/* Notes/Highlights editing in edit mode */}
                {isEditing && (
                  <div>
                    <h4 className="text-sm font-medium text-gray-400 mb-2">📝 Meeting Notes</h4>
                    <textarea
                      value={editHighlights}
                      onChange={(e) => setEditHighlights(e.target.value)}
                      rows={8}
                      className="w-full bg-dark-700 border border-dark-500 rounded px-3 py-2 text-sm"
                      placeholder="Add meeting notes, key points, or paste from Granola...&#10;&#10;Format as JSON array for structured highlights:&#10;[{&quot;type&quot;: &quot;heading&quot;, &quot;text&quot;: &quot;Topic&quot;}, {&quot;text&quot;: &quot;Point 1&quot;}]&#10;&#10;Or just paste plain text."
                    />
                    <p className="text-xs text-gray-500 mt-1">
                      Plain text or JSON array of highlights
                    </p>
                  </div>
                )}

                {/* Suggested Contacts */}
                {suggestedContacts.length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium text-gray-400 mb-2">👥 Suggested Contacts</h4>
                    <div className="space-y-2">
                      {suggestedContacts.map((contact, i) => {
                        const trackKey = contact.email || contact.name.toLowerCase();
                        const isAdded = addedContacts.has(trackKey);
                        return (
                          <div key={i} className="flex items-center justify-between bg-dark-700 p-2 rounded text-sm">
                            <div>
                              <span className="font-medium">{contact.name}</span>
                              {contact.email && (
                                <span className="text-gray-500 text-xs ml-2">{contact.email}</span>
                              )}
                            </div>
                            {isAdded ? (
                              <span className="text-green-400 text-xs flex items-center gap-1">
                                ✅ Added
                              </span>
                            ) : (
                              <button
                                onClick={() => {
                                  setCrmData({ 
                                    ...crmData, 
                                    name: contact.name, 
                                    email: contact.email || '',
                                    company: contact.company || '',
                                    notes: `From meeting: ${selected.title}` 
                                  });
                                  setShowCrmModal(true);
                                }}
                                className="text-green-400 hover:text-green-300 text-xs"
                              >
                                + Add to CRM
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Follow-ups with Add Task button - ABOVE highlights for priority */}
                {parseFollowUps(selected.follow_ups).length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium text-gray-400 mb-2">📋 Follow-ups</h4>
                    <ul className="space-y-2">
                      {parseFollowUps(selected.follow_ups).map((followUp, i) => {
                        const taskKey = `${selected.id}:${followUp}`;
                        const isAdded = addedTasks.has(taskKey);
                        return (
                          <li key={i} className={`flex items-start justify-between gap-2 bg-dark-700 p-2 rounded ${isAdded ? 'opacity-60' : ''}`}>
                            <span className={`text-sm flex-1 ${isAdded ? 'line-through text-gray-500' : 'text-gray-300'}`}>{followUp}</span>
                            {isAdded ? (
                              <span className="text-green-400 text-xs whitespace-nowrap">
                                ✅ Added
                              </span>
                            ) : (
                              <button
                                onClick={() => handleAddTask(followUp)}
                                disabled={addingTask}
                                className="text-blue-400 hover:text-blue-300 text-xs whitespace-nowrap disabled:text-gray-500"
                                title="Add as task"
                              >
                                + Task
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {/* Highlights / Notes */}
                {parseHighlights(selected.highlights).length > 0 && (
                  <div>
                    <h4 className="text-sm font-medium text-gray-400 mb-2">
                      {parseHighlights(selected.highlights).some((h: any) => h.isPlainText) ? '📝 Notes' : '✨ Highlights'}
                    </h4>
                    <ul className="space-y-2">
                      {parseHighlights(selected.highlights).map((h: any, i: number) => {
                        const noteKey = `${selected.id}:${h.text}`;
                        const isAdded = addedTasks.has(noteKey);
                        
                        // Plain text notes can be added as tasks
                        if (h.isPlainText) {
                          return (
                            <li key={i} className={`flex items-start justify-between gap-2 bg-dark-700 p-2 rounded ${isAdded ? 'opacity-60' : ''}`}>
                              <span className={`text-sm flex-1 ${isAdded ? 'line-through text-gray-500' : 'text-gray-300'}`}>
                                {h.text}
                              </span>
                              {isAdded ? (
                                <span className="text-green-400 text-xs whitespace-nowrap">✅ Added</span>
                              ) : (
                                <button
                                  onClick={() => handleAddTask(h.text)}
                                  disabled={addingTask}
                                  className="text-blue-400 hover:text-blue-300 text-xs whitespace-nowrap disabled:text-gray-500"
                                  title="Add as task"
                                >
                                  + Task
                                </button>
                              )}
                            </li>
                          );
                        }
                        
                        // Regular structured highlights
                        return (
                          <li key={i} className="text-sm text-gray-300">
                            {h.type === 'heading' ? <strong>{h.text}</strong> : `• ${h.text}`}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {/* External Link */}
                {selected.transcript_url && (
                  <a
                    href={selected.transcript_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-sm text-indigo-400 hover:text-indigo-300"
                  >
                    🔗 Open in Granola →
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="bg-dark-800 rounded-lg border border-dark-600 p-6 text-gray-400 text-center">
              Select a meeting to view details
            </div>
          )}
        </div>
      </div>

      {/* Transcript Modal */}
      {showTranscript && selected && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowTranscript(false)}>
          <div className="bg-dark-800 rounded-lg w-full max-w-4xl max-h-[80vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-dark-600 flex items-center justify-between">
              <h3 className="font-semibold">📜 Transcript: {selected.title}</h3>
              <button onClick={() => setShowTranscript(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div className="p-4 overflow-auto flex-1">
              {selected.transcript ? (
                <pre className="text-sm text-gray-300 whitespace-pre-wrap font-mono leading-relaxed">
                  {selected.transcript}
                </pre>
              ) : (
                <div className="text-gray-400 text-center py-8">
                  <p>No transcript stored yet.</p>
                  <p className="text-sm mt-2">Re-sync this meeting to fetch the transcript, or</p>
                  <a 
                    href={selected.transcript_url} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="text-indigo-400 hover:text-indigo-300 text-sm mt-2 inline-block"
                  >
                    View on Granola →
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CRM Modal */}
      {showCrmModal && selected && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowCrmModal(false)}>
          <div className="bg-dark-800 rounded-lg w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-dark-600 flex items-center justify-between">
              <h3 className="font-semibold">👤 Add to CRM</h3>
              <button onClick={() => setShowCrmModal(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-4">
              <input
                type="text"
                placeholder="Name *"
                value={crmData.name}
                onChange={e => setCrmData({...crmData, name: e.target.value})}
                className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
              />
              <input
                type="email"
                placeholder="Email"
                value={crmData.email}
                onChange={e => setCrmData({...crmData, email: e.target.value})}
                className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Company"
                value={crmData.company}
                onChange={e => setCrmData({...crmData, company: e.target.value})}
                className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Role"
                value={crmData.role}
                onChange={e => setCrmData({...crmData, role: e.target.value})}
                className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
              />
              <textarea
                placeholder="Notes"
                value={crmData.notes}
                onChange={e => setCrmData({...crmData, notes: e.target.value})}
                className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm h-20"
              />
              <button
                onClick={handleAddToCrm}
                disabled={addingToCrm || !crmData.name.trim()}
                className="w-full bg-green-600 hover:bg-green-500 disabled:bg-gray-600 py-2 rounded font-medium"
              >
                {addingToCrm ? 'Adding...' : '+ Add Contact'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Task Modal */}
      {showTaskModal && selected && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setShowTaskModal(false)}>
          <div className="bg-dark-800 rounded-lg w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-dark-600 flex items-center justify-between">
              <h3 className="font-semibold">✅ Add Task</h3>
              <button onClick={() => setShowTaskModal(false)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div className="p-4 space-y-4">
              <input
                type="text"
                placeholder="Task title *"
                value={taskData.title}
                onChange={e => setTaskData({...taskData, title: e.target.value})}
                className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
              />
              <textarea
                placeholder="Description"
                value={taskData.description}
                onChange={e => setTaskData({...taskData, description: e.target.value})}
                className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm h-20"
              />
              <div className="grid grid-cols-2 gap-4">
                <select
                  value={taskData.priority}
                  onChange={e => setTaskData({...taskData, priority: e.target.value})}
                  className="bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
                >
                  <option value="low">Low Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="high">High Priority</option>
                </select>
                <input
                  type="text"
                  placeholder="Assignee"
                  value={taskData.assignee}
                  onChange={e => setTaskData({...taskData, assignee: e.target.value})}
                  className="bg-dark-700 border border-dark-600 rounded px-3 py-2 text-sm"
                />
              </div>
              <button
                onClick={() => handleAddTask()}
                disabled={addingTask || !taskData.title.trim()}
                className="w-full bg-blue-600 hover:bg-blue-500 disabled:bg-gray-600 py-2 rounded font-medium"
              >
                {addingTask ? 'Creating...' : '+ Create Task'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 bg-dark-800 border border-dark-600 rounded-lg shadow-xl p-4 z-50 animate-in slide-in-from-bottom-4">
          <div className="flex items-center gap-3">
            <span className="text-white">{toast.message}</span>
            {toast.contactId && (
              <a
                href={`/crm?id=${toast.contactId}`}
                className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 rounded text-sm text-white"
              >
                View in CRM →
              </a>
            )}
            <button
              onClick={() => setToast(null)}
              className="text-gray-400 hover:text-white ml-2"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteModal && meetingToDelete && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => !deleting && setShowDeleteModal(false)}>
          <div className="bg-dark-800 rounded-lg w-full max-w-md border border-dark-600" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-dark-600">
              <h3 className="font-semibold text-lg flex items-center gap-2">
                <span className="text-red-400">⚠️</span> Delete Meeting
              </h3>
            </div>
            <div className="p-4 space-y-4">
              <p className="text-gray-300">
                Are you sure you want to delete <strong>"{meetingToDelete.title}"</strong>?
              </p>
              <p className="text-sm text-red-400 bg-red-900/20 rounded px-3 py-2">
                This action cannot be undone. The meeting and all associated data will be permanently removed.
              </p>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => { setShowDeleteModal(false); setMeetingToDelete(null); }}
                  disabled={deleting}
                  className="flex-1 px-4 py-2 bg-dark-600 hover:bg-dark-500 disabled:bg-dark-700 rounded font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={handleDeleteConfirm}
                  disabled={deleting}
                  className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-500 disabled:bg-red-800 rounded font-medium transition-colors"
                >
                  {deleting ? 'Deleting...' : 'Delete Meeting'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Meeting Modal */}
      {showNewMeetingModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-dark-800 rounded-lg border border-dark-600 w-full max-w-lg mx-4">
            <div className="p-4 border-b border-dark-600 flex justify-between items-center">
              <h3 className="font-semibold">📹 New Meeting</h3>
              <button onClick={() => setShowNewMeetingModal(false)} className="text-gray-400 hover:text-gray-200">✕</button>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <label className="block text-sm text-gray-400 mb-1">Title *</label>
                <input
                  type="text"
                  value={newMeeting.title}
                  onChange={(e) => setNewMeeting({...newMeeting, title: e.target.value})}
                  className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2"
                  placeholder="Meeting with..."
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Date & Time</label>
                <input
                  type="datetime-local"
                  value={newMeeting.date}
                  onChange={(e) => setNewMeeting({...newMeeting, date: e.target.value})}
                  className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-sm text-gray-400 mb-1">Notes / Highlights</label>
                <textarea
                  value={newMeeting.highlights}
                  onChange={(e) => setNewMeeting({...newMeeting, highlights: e.target.value})}
                  rows={6}
                  className="w-full bg-dark-700 border border-dark-600 rounded px-3 py-2"
                  placeholder="Key points, action items, or paste notes..."
                />
              </div>
            </div>
            <div className="p-4 border-t border-dark-600 flex justify-end gap-2">
              <button
                onClick={() => setShowNewMeetingModal(false)}
                className="px-4 py-2 bg-dark-700 hover:bg-dark-600 rounded"
              >
                Cancel
              </button>
              <button
                onClick={createMeeting}
                className="px-4 py-2 bg-green-600 hover:bg-green-500 rounded"
              >
                Create Meeting
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Email Draft Modal */}
      {showEmailModal && emailDraft && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-dark-800 rounded-lg border border-dark-600 w-full max-w-2xl mx-4 max-h-[80vh] flex flex-col">
            <div className="p-4 border-b border-dark-600 flex justify-between items-center">
              <h3 className="font-semibold">✉️ Email Draft Created</h3>
              <button onClick={() => setShowEmailModal(false)} className="text-gray-400 hover:text-gray-200">✕</button>
            </div>
            <div className="p-4 space-y-4 overflow-auto flex-1">
              <div className="flex gap-2">
                <span className="text-gray-400 text-sm w-16">To:</span>
                <span className="text-sm">{emailDraft.to}</span>
              </div>
              <div className="flex gap-2">
                <span className="text-gray-400 text-sm w-16">Subject:</span>
                <span className="text-sm">{emailDraft.subject}</span>
              </div>
              <div>
                <span className="text-gray-400 text-sm block mb-2">Body:</span>
                <div className="bg-dark-700 rounded p-3 text-sm whitespace-pre-wrap">
                  {emailDraft.body}
                </div>
              </div>
            </div>
            <div className="p-4 border-t border-dark-600 flex justify-between items-center">
              <p className="text-xs text-gray-500">Draft saved to Gmail</p>
              <div className="flex gap-2">
                <button
                  onClick={() => setShowEmailModal(false)}
                  className="px-4 py-2 bg-dark-700 hover:bg-dark-600 rounded text-sm"
                >
                  Close
                </button>
                <a
                  href={emailDraft.gmailUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded text-sm"
                >
                  Open Gmail →
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
