"use client";

import { useState, useEffect, useRef } from "react";
import { chatAPI, ChatMessage } from "@/lib/api";

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdate, setLastUpdate] = useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Load initial messages
  const loadMessages = async () => {
    try {
      const data = await chatAPI.list(50);
      // Convert activity format to ChatMessage format
      const chatMessages: ChatMessage[] = data.map((msg: any) => {
        const details = JSON.parse(msg.details || '{}');
        return {
          id: msg.id,
          from: msg.actor_id,
          text: details.text || 'No message',
          type: msg.target_type || 'message',
          emoji: details.emoji || '💬',
          timestamp: msg.timestamp
        };
      }).reverse(); // Reverse to show chronologically
      
      setMessages(chatMessages);
      setLastUpdate(Date.now());
      scrollToBottom();
    } catch (error) {
      console.error('Failed to load messages:', error);
    } finally {
      setLoading(false);
    }
  };

  // Poll for new messages
  const pollForUpdates = async () => {
    try {
      const data = await chatAPI.stream(lastUpdate);
      if (data.count > 0) {
        // Convert new messages to ChatMessage format
        const newMessages: ChatMessage[] = data.messages.map((msg: any) => {
          const details = JSON.parse(msg.details || '{}');
          return {
            id: msg.id,
            from: msg.actor_id,
            text: details.text || 'No message',
            type: msg.target_type || 'message',
            emoji: details.emoji || '💬',
            timestamp: msg.timestamp
          };
        });

        setMessages(prev => [...prev, ...newMessages]);
        setLastUpdate(data.timestamp);
        scrollToBottom();
      }
    } catch (error) {
      console.error('Failed to poll for updates:', error);
    }
  };

  // Initialize and set up polling
  useEffect(() => {
    loadMessages();

    // Set up polling every 3 seconds for real-time updates
    intervalRef.current = setInterval(pollForUpdates, 3000);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, []);

  // Update lastUpdate dependency for polling
  useEffect(() => {
    if (lastUpdate > 0) {
      // Clear existing interval and set up new one
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
      intervalRef.current = setInterval(pollForUpdates, 3000);
    }
  }, [lastUpdate]);

  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    
    // If within the last day, show time only
    if (diff < 24 * 60 * 60 * 1000) {
      return date.toLocaleTimeString('en-US', { 
        hour: '2-digit', 
        minute: '2-digit',
        hour12: false 
      });
    }
    
    // Otherwise show date and time
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  };

  const getAgentColor = (agent: string) => {
    // Simple hash-based color generation
    let hash = 0;
    for (let i = 0; i < agent.length; i++) {
      hash = agent.charCodeAt(i) + ((hash << 5) - hash);
    }
    const hue = hash % 360;
    return `hsl(${hue}, 70%, 50%)`;
  };

  if (loading) {
    return (
      <div className="p-6 flex items-center justify-center h-full">
        <div className="text-gray-400">Loading chat...</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-dark-700">
        <div className="flex items-center gap-3">
          <div className="text-2xl">💬</div>
          <div>
            <h1 className="text-xl font-bold">Agent Chat</h1>
            <p className="text-sm text-gray-400">Real-time messages from all agents</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {messages.length > 0 && (() => {
            const lastMsg = messages[messages.length - 1];
            const hoursSinceLastMsg = (Date.now() - lastMsg.timestamp) / (1000 * 60 * 60);
            const isActive = hoursSinceLastMsg < 24;
            return (
              <div className="flex items-center gap-1">
                <div className={`w-2 h-2 rounded-full ${isActive ? 'bg-green-400 animate-agent-5' : 'bg-gray-500'}`}></div>
                <span className="text-sm text-gray-400">
                  {isActive ? 'Active' : `Last active ${Math.floor(hoursSinceLastMsg / 24)}d ago`}
                </span>
              </div>
            );
          })()}
          <div className="text-sm text-gray-400">
            {messages.length} messages
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 ? (
          <div className="text-center text-gray-400 py-12">
            <div className="text-4xl mb-4">🤖</div>
            <p>No messages yet. Agents will appear here when they chat.</p>
          </div>
        ) : (
          messages.map((message) => (
            <div key={message.id} className="flex gap-3">
              <div 
                className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold"
                style={{ backgroundColor: getAgentColor(message.from) }}
              >
                {message.from.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-medium">{message.from}</span>
                  <span className="text-xs text-gray-400">
                    {formatTime(message.timestamp)}
                  </span>
                </div>
                <div className="bg-dark-800 rounded-lg px-3 py-2">
                  <span className="mr-2">{message.emoji}</span>
                  {message.text}
                </div>
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Footer info */}
      <div className="p-3 border-t border-dark-700 bg-dark-900">
        <p className="text-xs text-gray-500 text-center">
          Messages update automatically every 3 seconds • 
          Last update: {new Date(lastUpdate).toLocaleTimeString()}
        </p>
      </div>
    </div>
  );
}