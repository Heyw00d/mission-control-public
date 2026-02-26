"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const navItems = [
  { name: "Office", href: "/office", icon: "🏢" },
  { name: "Tasks", href: "/", icon: "📋" },
  { name: "Meetings", href: "/meetings", icon: "📹" },
  { name: "Team", href: "/team", icon: "👥" },
  { name: "Learnings", href: "/learnings", icon: "🧠" },
  { name: "CRM", href: "/crm", icon: "📧" },
  { name: "Content", href: "/content", icon: "🎬" },
  { name: "Wallets", href: "/wallet", icon: "💰" },
  { name: "Finance", href: "/finance", icon: "📊" },
  { name: "Connections", href: "/connections", icon: "🔌" },
  { name: "Settings", href: "/settings", icon: "⚙️" },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-56 bg-dark-800 border-r border-dark-600 flex flex-col">
      {/* Logo */}
      <div className="p-4 border-b border-dark-600">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold">
          <span className="text-xl">⚡</span>
          <span>Mission Control</span>
        </Link>
      </div>

      {/* Navigation */}
      <nav className="flex-1 p-2">
        {navItems.map((item) => {
          const isActive = pathname === item.href || 
            (item.href !== "/" && pathname.startsWith(item.href));
          
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg mb-1 transition-colors ${
                isActive
                  ? "bg-dark-600 text-white"
                  : "text-gray-400 hover:bg-dark-700 hover:text-gray-200"
              }`}
            >
              <span className="text-base">{item.icon}</span>
              <span className="text-sm font-medium">{item.name}</span>
            </Link>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-dark-600 text-xs text-gray-500">
        Mission Control v2.0
      </div>
    </aside>
  );
}
