"use client";

import { useState, useEffect } from "react";

interface FinancialSummary {
  totalSpend: number;
  monthlyBudget: number;
  apiCosts: { name: string; cost: number; trend: string }[];
  projectedMonthly: number;
}

export default function FinancePage() {
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<"day" | "week" | "month">("month");
  
  // Mock data - replace with actual API calls
  const [summary] = useState<FinancialSummary>({
    totalSpend: 127.45,
    monthlyBudget: 500,
    projectedMonthly: 285.30,
    apiCosts: [
      { name: "Anthropic (Claude)", cost: 89.20, trend: "+12%" },
      { name: "OpenAI (Embeddings)", cost: 15.30, trend: "-5%" },
      { name: "Brave Search", cost: 8.50, trend: "+2%" },
      { name: "Recraft (Images)", cost: 12.45, trend: "+8%" },
      { name: "Resend (Email)", cost: 2.00, trend: "0%" },
    ],
  });

  useEffect(() => {
    // Simulate loading
    setTimeout(() => setLoading(false), 500);
  }, []);

  if (loading) {
    return <div className="p-6 text-gray-400">Loading financial data...</div>;
  }

  const budgetUsed = (summary.totalSpend / summary.monthlyBudget) * 100;

  return (
    <div className="p-6 max-w-6xl">
      <div className="flex items-center justify-between mb-2">
        <h1 className="text-2xl font-bold">Finance</h1>
        <div className="flex gap-2">
          {(["day", "week", "month"] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-lg text-sm capitalize ${
                period === p
                  ? "bg-indigo-600 text-white"
                  : "bg-dark-700 text-gray-400 hover:text-white"
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
      <p className="text-gray-400 mb-6">Track API costs and spending across all services</p>

      {/* Summary Cards */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        <div className="bg-dark-800 rounded-xl border border-dark-600 p-4">
          <div className="text-sm text-gray-400 mb-1">Total Spend (MTD)</div>
          <div className="text-3xl font-bold text-green-400">${summary.totalSpend.toFixed(2)}</div>
        </div>
        <div className="bg-dark-800 rounded-xl border border-dark-600 p-4">
          <div className="text-sm text-gray-400 mb-1">Monthly Budget</div>
          <div className="text-3xl font-bold text-blue-400">${summary.monthlyBudget}</div>
        </div>
        <div className="bg-dark-800 rounded-xl border border-dark-600 p-4">
          <div className="text-sm text-gray-400 mb-1">Projected Monthly</div>
          <div className="text-3xl font-bold text-yellow-400">${summary.projectedMonthly.toFixed(2)}</div>
        </div>
        <div className="bg-dark-800 rounded-xl border border-dark-600 p-4">
          <div className="text-sm text-gray-400 mb-1">Budget Used</div>
          <div className="text-3xl font-bold text-purple-400">{budgetUsed.toFixed(1)}%</div>
        </div>
      </div>

      {/* Budget Progress */}
      <div className="bg-dark-800 rounded-xl border border-dark-600 p-4 mb-6">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm text-gray-400">Budget Progress</span>
          <span className="text-sm text-gray-400">${summary.totalSpend.toFixed(2)} / ${summary.monthlyBudget}</span>
        </div>
        <div className="w-full bg-dark-600 rounded-full h-4">
          <div
            className={`h-4 rounded-full transition-all ${
              budgetUsed > 80 ? "bg-red-500" : budgetUsed > 60 ? "bg-yellow-500" : "bg-green-500"
            }`}
            style={{ width: `${Math.min(budgetUsed, 100)}%` }}
          />
        </div>
      </div>

      {/* API Costs Breakdown */}
      <div className="bg-dark-800 rounded-xl border border-dark-600 overflow-hidden">
        <div className="px-4 py-3 border-b border-dark-600">
          <h2 className="font-semibold">API Costs Breakdown</h2>
        </div>
        <table className="w-full">
          <thead className="bg-dark-700">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-400 uppercase">Service</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-400 uppercase">Cost (MTD)</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-400 uppercase">% of Total</th>
              <th className="px-4 py-3 text-right text-xs font-medium text-gray-400 uppercase">Trend</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-dark-600">
            {summary.apiCosts.map((api) => (
              <tr key={api.name} className="hover:bg-dark-700/50">
                <td className="px-4 py-3 font-medium">{api.name}</td>
                <td className="px-4 py-3 text-right font-mono text-green-400">
                  ${api.cost.toFixed(2)}
                </td>
                <td className="px-4 py-3 text-right text-gray-400">
                  {((api.cost / summary.totalSpend) * 100).toFixed(1)}%
                </td>
                <td className={`px-4 py-3 text-right ${
                  api.trend.startsWith("+") ? "text-red-400" : 
                  api.trend.startsWith("-") ? "text-green-400" : "text-gray-400"
                }`}>
                  {api.trend}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cost Optimization Tips */}
      <div className="mt-6 p-4 bg-dark-800 rounded-lg border border-dark-600">
        <h3 className="font-semibold mb-2">💡 Cost Optimization Tips</h3>
        <ul className="text-sm text-gray-400 space-y-1">
          <li>• Use Claude Haiku for simple tasks, Opus only when needed</li>
          <li>• Cache embeddings to reduce OpenAI calls</li>
          <li>• Batch operations where possible</li>
          <li>• Monitor token usage with /status command</li>
        </ul>
      </div>
    </div>
  );
}
