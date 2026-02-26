"use client";

import { useState, useEffect, useCallback } from "react";

interface Connection {
  id: string;
  name: string;
  description: string;
  category: "email" | "database" | "messaging" | "analytics" | "payments" | "ai" | "hosting" | "productivity";
  status: "active" | "configured" | "pending" | "inactive";
  icon: string;
  envVar?: string;
  docs?: string;
}

// Example connections - customize for your setup
const CONNECTIONS: Connection[] = [
  // AI
  { id: "anthropic", name: "Anthropic", description: "Claude API", category: "ai", status: "inactive", icon: "🤖", envVar: "ANTHROPIC_API_KEY", docs: "https://console.anthropic.com" },
  { id: "openai", name: "OpenAI", description: "GPT models", category: "ai", status: "inactive", icon: "🧠", envVar: "OPENAI_API_KEY", docs: "https://platform.openai.com" },
  
  // Email
  { id: "resend", name: "Resend", description: "Transactional email", category: "email", status: "inactive", icon: "📧", envVar: "RESEND_API_KEY", docs: "https://resend.com/docs" },
  
  // Database
  { id: "d1", name: "Cloudflare D1", description: "Edge SQL database", category: "database", status: "active", icon: "🗃️", docs: "https://developers.cloudflare.com/d1" },
  
  // Messaging
  { id: "telegram", name: "Telegram", description: "Bot messaging", category: "messaging", status: "inactive", icon: "📱", envVar: "TELEGRAM_BOT_TOKEN", docs: "https://core.telegram.org/bots" },
  { id: "discord", name: "Discord", description: "Webhook integration", category: "messaging", status: "inactive", icon: "💬", docs: "https://discord.com/developers" },
  
  // Hosting
  { id: "cloudflare", name: "Cloudflare", description: "Workers & Pages", category: "hosting", status: "active", icon: "☁️", docs: "https://developers.cloudflare.com" },
  
  // Payments
  { id: "stripe", name: "Stripe", description: "Payment processing", category: "payments", status: "inactive", icon: "💳", envVar: "STRIPE_SK", docs: "https://stripe.com/docs" },
];

const CATEGORY_LABELS: Record<string, string> = {
  ai: "AI Services",
  email: "Email",
  database: "Database",
  messaging: "Messaging",
  analytics: "Analytics",
  payments: "Payments",
  hosting: "Hosting",
  productivity: "Productivity",
};

const STATUS_COLORS: Record<string, string> = {
  active: "bg-green-100 text-green-800",
  configured: "bg-blue-100 text-blue-800",
  pending: "bg-yellow-100 text-yellow-800",
  inactive: "bg-gray-100 text-gray-800",
};

export default function ConnectionsPage() {
  const [connections, setConnections] = useState<Connection[]>(CONNECTIONS);
  const [filter, setFilter] = useState<string>("all");

  const categories = Array.from(new Set(connections.map(c => c.category)));
  
  const filtered = filter === "all" 
    ? connections 
    : connections.filter(c => c.category === filter);

  const grouped = filtered.reduce((acc, conn) => {
    if (!acc[conn.category]) acc[conn.category] = [];
    acc[conn.category].push(conn);
    return acc;
  }, {} as Record<string, Connection[]>);

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-6">
        <h1 className="text-2xl font-bold mb-2">Connections</h1>
        <p className="text-gray-600">Manage your service integrations</p>
      </div>

      {/* Category filter */}
      <div className="flex gap-2 mb-6 flex-wrap">
        <button
          onClick={() => setFilter("all")}
          className={`px-3 py-1 rounded-full text-sm ${filter === "all" ? "bg-gray-900 text-white" : "bg-gray-100 hover:bg-gray-200"}`}
        >
          All
        </button>
        {categories.map(cat => (
          <button
            key={cat}
            onClick={() => setFilter(cat)}
            className={`px-3 py-1 rounded-full text-sm capitalize ${filter === cat ? "bg-gray-900 text-white" : "bg-gray-100 hover:bg-gray-200"}`}
          >
            {CATEGORY_LABELS[cat] || cat}
          </button>
        ))}
      </div>

      {/* Connections by category */}
      {Object.entries(grouped).map(([category, conns]) => (
        <div key={category} className="mb-8">
          <h2 className="text-lg font-semibold mb-3 capitalize">{CATEGORY_LABELS[category] || category}</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {conns.map(conn => (
              <div key={conn.id} className="bg-white rounded-xl shadow-sm border p-4">
                <div className="flex items-start gap-3">
                  <span className="text-2xl">{conn.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-semibold">{conn.name}</h3>
                      <span className={`px-2 py-0.5 rounded-full text-xs capitalize ${STATUS_COLORS[conn.status]}`}>
                        {conn.status}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600 mb-2">{conn.description}</p>
                    {conn.envVar && (
                      <code className="text-xs bg-gray-100 px-1 py-0.5 rounded">{conn.envVar}</code>
                    )}
                  </div>
                </div>
                {conn.docs && (
                  <a
                    href={conn.docs}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-indigo-600 hover:underline mt-2 block"
                  >
                    Documentation →
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
