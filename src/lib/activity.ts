// Activity logging utility for Mission Control

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'process.env.NEXT_PUBLIC_API_URL';
const API_KEY = process.env.NEXT_PUBLIC_API_KEY || 'mission-control-2024';

export interface ActivityLogData {
  event_type: string;
  actor: string;
  actor_type: 'agent' | 'human' | 'system';
  target_type?: string;
  target_id?: string;
  message: string;
  details?: string;
  project_id?: string;
}

/**
 * Log an activity event to Mission Control
 */
export async function logActivity(data: ActivityLogData): Promise<{ id: string } | null> {
  try {
    const res = await fetch(`${API_BASE}/api/activity`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': API_KEY,
      },
      body: JSON.stringify(data),
    });

    if (!res.ok) {
      throw new Error(`API error: ${res.status}`);
    }

    return await res.json();
  } catch (error) {
    console.error('Failed to log activity:', error);
    return null;
  }
}

/**
 * Pre-configured activity loggers for common events
 */
export const ActivityLogger = {
  // Task events
  taskCreated: (actor: string, taskTitle: string, taskId?: string) =>
    logActivity({
      event_type: 'task_created',
      actor,
      actor_type: 'agent',
      target_type: 'task',
      target_id: taskId,
      message: `Created task: ${taskTitle}`,
    }),

  taskCompleted: (actor: string, taskTitle: string, taskId?: string) =>
    logActivity({
      event_type: 'task_completed',
      actor,
      actor_type: 'agent',
      target_type: 'task',
      target_id: taskId,
      message: `Completed task: ${taskTitle}`,
    }),

  taskUpdated: (actor: string, taskTitle: string, taskId?: string) =>
    logActivity({
      event_type: 'task_updated',
      actor,
      actor_type: 'agent',
      target_type: 'task',
      target_id: taskId,
      message: `Updated task: ${taskTitle}`,
    }),

  // Meeting events
  meetingSynced: (actor: string, meetingCount: number) =>
    logActivity({
      event_type: 'meeting_synced',
      actor,
      actor_type: 'agent',
      message: `Synced ${meetingCount} meetings from Granola`,
    }),

  // Contact events
  contactCreated: (actor: string, contactName: string, contactId?: string) =>
    logActivity({
      event_type: 'contact_created',
      actor,
      actor_type: 'agent',
      target_type: 'contact',
      target_id: contactId,
      message: `Added contact: ${contactName}`,
    }),

  // File events
  fileUpdated: (actor: string, fileName: string, details?: string) =>
    logActivity({
      event_type: 'file_updated',
      actor,
      actor_type: 'agent',
      message: `Updated ${fileName}`,
      details,
    }),

  memoryUpdated: (actor: string, details?: string) =>
    logActivity({
      event_type: 'memory_updated',
      actor,
      actor_type: 'agent',
      message: 'Updated memory files',
      details,
    }),

  learningAdded: (actor: string, learningTitle: string) =>
    logActivity({
      event_type: 'learning_added',
      actor,
      actor_type: 'agent',
      message: `Added learning: ${learningTitle}`,
    }),

  // Deployment events
  deployment: (actor: string, projectName: string, environment: string = 'production') =>
    logActivity({
      event_type: 'deployment',
      actor,
      actor_type: 'agent',
      message: `Deployed ${projectName} to ${environment}`,
    }),

  // Scheduled task events
  scheduledTaskCompleted: (actor: string, taskName: string, taskId?: string) =>
    logActivity({
      event_type: 'scheduled_task_completed',
      actor,
      actor_type: 'agent',
      target_type: 'scheduled_task',
      target_id: taskId,
      message: `Completed scheduled task: ${taskName}`,
    }),

  // Status changes
  statusChanged: (actor: string, oldStatus: string, newStatus: string) =>
    logActivity({
      event_type: 'status_changed',
      actor,
      actor_type: 'agent',
      message: `Status changed from ${oldStatus} to ${newStatus}`,
    }),

  // General message
  message: (actor: string, message: string, actorType: 'agent' | 'human' = 'agent') =>
    logActivity({
      event_type: 'message',
      actor,
      actor_type: actorType,
      message,
    }),

  // Video/demo creation
  videoCreated: (actor: string, videoTitle: string, videoId?: string) =>
    logActivity({
      event_type: 'video_created',
      actor,
      actor_type: 'agent',
      target_type: 'video',
      target_id: videoId,
      message: `Created video: ${videoTitle}`,
    }),
};

/**
 * Helper for agents to log their current activity
 */
export function logAgentActivity(agentName: string, activity: string, eventType: string = 'message') {
  return logActivity({
    event_type: eventType,
    actor: agentName.toLowerCase(),
    actor_type: 'agent',
    message: activity,
  });
}