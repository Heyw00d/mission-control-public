"use client";

import { useState, useEffect } from "react";
import { walletsAPI, fetchAPI, Wallet as ApiWallet } from "@/lib/api";

// Types
interface Wallet extends Omit<ApiWallet, 'token'> {
  type?: 'crossmint' | 'coinbase' | string;
  token?: string;
}

interface Transaction {
  id: string;
  wallet_id: string;
  wallet_name: string;
  wallet_type: string;
  type: 'received' | 'sent' | 'transfer' | 'failed';
  amount: number;
  token: string;
  recipient?: string;
  service?: string;
  agent_id?: string;
  status: 'pending' | 'completed' | 'failed';
  tx_hash?: string;
  created_at: number;
}

interface SpendLimit {
  id: string;
  agent_id: string;
  period: 'daily' | 'weekly' | 'monthly';
  max_amount: number;
  current_spent: number;
  reset_at: number;
}

// Blockchain Transaction from Explorer
interface BlockchainTx {
  hash: string;
  from: string;
  to: string;
  value: string;
  timeStamp: string;
  gasUsed: string;
  gasPrice: string;
  isError: string;
  functionName?: string;
  tokenSymbol?: string;
  tokenDecimal?: string;
}

// Explorer API configs - Using Etherscan V2 unified API
// All EVM chains now use api.etherscan.io/v2/api with chainid parameter
const EXPLORER_APIS: Record<string, { chainId?: number; url: string; name: string }> = {
  polygon: { 
    chainId: 137,
    url: 'https://api.etherscan.io/v2/api',
    name: 'Polygonscan'
  },
  base: { 
    chainId: 8453,
    url: 'https://api.etherscan.io/v2/api',
    name: 'Basescan'
  },
  ethereum: { 
    chainId: 1,
    url: 'https://api.etherscan.io/v2/api',
    name: 'Etherscan'
  },
  solana: {
    url: 'https://api.solscan.io',
    name: 'Solscan'
  }
};

// Etherscan API key (free tier - get from etherscan.io)
const ETHERSCAN_API_KEY = process.env.NEXT_PUBLIC_ETHERSCAN_API_KEY || '';

// Stripe Balance Types
interface StripeAccount {
  name: string;
  icon: string;
  available?: number;
  pending?: number;
  currency?: string;
  active_subscriptions?: number;
  recent_charges?: {
    id: string;
    amount: number;
    status: string;
    customer_email?: string;
    created: number;
  }[];
  error?: string;
}

interface StripeBalanceResponse {
  accounts: StripeAccount[];
  total_available: number;
  total_pending: number;
}

// Fetch blockchain transactions from explorer (native + ERC-20 tokens)
async function fetchBlockchainTxs(network: string, address: string): Promise<BlockchainTx[]> {
  const explorer = EXPLORER_APIS[network.toLowerCase()];
  if (!explorer) return [];
  
  try {
    // Handle Solana differently (Solscan has different API)
    if (network.toLowerCase() === 'solana') {
      const res = await fetch(`https://api.solscan.io/account/transactions?account=${address}&limit=20`, {
        headers: { 'Accept': 'application/json' }
      });
      if (!res.ok) return [];
      const data = await res.json();
      // Transform Solscan format to our format
      return (data.data || []).map((tx: any) => ({
        hash: tx.txHash,
        from: tx.signer?.[0] || '',
        to: '',
        value: tx.lamport?.toString() || '0',
        timeStamp: Math.floor(tx.blockTime).toString(),
        gasUsed: tx.fee?.toString() || '0',
        gasPrice: '0',
        isError: tx.status === 'Success' ? '0' : '1',
      }));
    }
    
    // EVM chains (Polygon, Base, Ethereum) - Using Etherscan V2 API
    // Fetch both native txs and token transfers
    const baseParams = {
      address: address,
      startblock: '0',
      endblock: '99999999',
      page: '1',
      offset: '15',
      sort: 'desc',
    };
    
    const buildUrl = (action: string) => {
      const params = new URLSearchParams({ ...baseParams, module: 'account', action });
      if (explorer.chainId) params.append('chainid', explorer.chainId.toString());
      if (ETHERSCAN_API_KEY) params.append('apikey', ETHERSCAN_API_KEY);
      return `${explorer.url}?${params}`;
    };
    
    // Fetch native txs and token transfers in parallel
    const [nativeRes, tokenRes] = await Promise.all([
      fetch(buildUrl('txlist')),
      fetch(buildUrl('tokentx'))
    ]);
    
    const [nativeData, tokenData] = await Promise.all([
      nativeRes.json(),
      tokenRes.json()
    ]);
    
    // Combine results
    const nativeTxs = (nativeData.status === '1' ? nativeData.result : []) || [];
    const tokenTxs = (tokenData.status === '1' ? tokenData.result : []) || [];
    
    // Mark token txs with their symbol/decimal
    const allTxs = [
      ...nativeTxs,
      ...tokenTxs.map((tx: any) => ({
        ...tx,
        tokenSymbol: tx.tokenSymbol,
        tokenDecimal: tx.tokenDecimal,
        tokenName: tx.tokenName,
      }))
    ];
    
    // Sort by timestamp descending and dedupe by hash
    const seen = new Set<string>();
    const sorted = allTxs
      .sort((a: any, b: any) => parseInt(b.timeStamp) - parseInt(a.timeStamp))
      .filter((tx: any) => {
        if (seen.has(tx.hash)) return false;
        seen.add(tx.hash);
        return true;
      })
      .slice(0, 25);
    
    return sorted;
  } catch (err) {
    console.error(`Failed to fetch ${network} transactions:`, err);
    return [];
  }
}

// Wrapper for wallet-specific API calls
const api = {
  getWallets: () => walletsAPI.list() as Promise<Wallet[]>,
  getTransactions: () => fetchAPI<Transaction[]>('/api/transactions'),
  getSpendLimits: () => fetchAPI<SpendLimit[]>('/api/spend-limits'),
  getStripeBalance: () => fetchAPI<StripeBalanceResponse>('/api/stripe/balance'),
  createWallet: (data: Record<string, any>) => fetchAPI<{success: boolean}>('/api/wallets', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
};

// Agent emoji mapping
const agentEmojis: Record<string, string> = {
  agent-1: "⚡",
  agent-5: "📣",
  agent-6: "🔍",
  agent-7: "📊",
  spencer: "📈",
  outreach: "📧",
  agent-2: "🔧",
  agent-4: "🎨",
  agent-3: "🏭",
};

export default function WalletsPage() {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [blockchainTxs, setBlockchainTxs] = useState<BlockchainTx[]>([]);
  const [loadingBlockchain, setLoadingBlockchain] = useState(false);
  const [spendLimits, setSpendLimits] = useState<SpendLimit[]>([]);
  const [stripeBalance, setStripeBalance] = useState<StripeBalanceResponse | null>(null);
  const [activeTab, setActiveTab] = useState<'transactions' | 'blockchain' | 'cards' | 'agents' | 'stripe'>('transactions');
  const [selectedWallet, setSelectedWallet] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showSendModal, setShowSendModal] = useState(false);

  // Load data on mount
  useEffect(() => {
    loadData();
  }, []);

  // Load blockchain transactions when wallet selected
  useEffect(() => {
    const loadBlockchainTxs = async () => {
      if (selectedWallet === 'all') {
        setBlockchainTxs([]);
        return;
      }
      
      const wallet = wallets.find(w => w.id === selectedWallet);
      if (!wallet || !wallet.address || !wallet.network) {
        setBlockchainTxs([]);
        return;
      }
      
      setLoadingBlockchain(true);
      try {
        const txs = await fetchBlockchainTxs(wallet.network, wallet.address);
        setBlockchainTxs(txs);
      } catch (err) {
        console.error('Failed to load blockchain txs:', err);
        setBlockchainTxs([]);
      } finally {
        setLoadingBlockchain(false);
      }
    };
    
    loadBlockchainTxs();
  }, [selectedWallet, wallets]);

  const loadData = async () => {
    try {
      setIsLoading(true);
      setError(null);

      // Initialize default wallets if none exist
      const [walletsData, transactionsData, spendLimitsData, stripeData] = await Promise.all([
        api.getWallets().catch(() => []),
        api.getTransactions().catch(() => []),
        api.getSpendLimits().catch(() => []),
        api.getStripeBalance().catch(() => null)
      ]);
      
      setStripeBalance(stripeData);

      // If no wallets exist, create default ones
      if (walletsData.length === 0) {
        await initializeDefaultWallets();
        const newWallets = await api.getWallets().catch(() => []);
        setWallets(newWallets);
      } else {
        setWallets(walletsData);
      }

      setTransactions(transactionsData);
      setSpendLimits(spendLimitsData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data');
      console.error('Failed to load wallet data:', err);
      
      // Fall back to mock data if API fails
      setWallets([
        {
          id: '1',
          name: 'Crossmint Wallet',
          type: 'crossmint',
          address: '2MNfcjUBBHQ9ov6Hpa4US5NbUQnP1uJ268uJQmBuJXZk',
          network: 'solana',
          balance: 0.00,
          updated_at: Date.now()
        },
        {
          id: '2',
          name: 'Coinbase x402 Wallet',
          type: 'coinbase',
          address: '0x1234...abcd',
          network: 'base',
          balance: 0.00,
          updated_at: Date.now()
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const initializeDefaultWallets = async () => {
    try {
      await Promise.all([
        api.createWallet({
          name: 'Crossmint Wallet',
          type: 'crossmint',
          address: '2MNfcjUBBHQ9ov6Hpa4US5NbUQnP1uJ268uJQmBuJXZk',
          network: 'solana',
          balance: 0.0,
          created_by: 'system'
        }),
        api.createWallet({
          name: 'Coinbase x402 Wallet',
          type: 'coinbase',
          address: '0x1234...abcd',
          network: 'base',
          balance: 0.0,
          created_by: 'system'
        })
      ]);
    } catch (err) {
      console.error('Failed to initialize default wallets:', err);
    }
  };

  // Calculate total balance
  const totalBalance = wallets.reduce((sum, wallet) => sum + wallet.balance, 0);

  // Filter transactions by wallet if needed
  const filteredTransactions = selectedWallet === 'all' 
    ? transactions 
    : transactions.filter(tx => tx.wallet_id === selectedWallet);

  // Group spending by agent
  const spendingByAgent = transactions
    .filter(tx => tx.agent_id && tx.status === 'completed')
    .reduce((acc, tx) => {
      if (!acc[tx.agent_id!]) {
        acc[tx.agent_id!] = {
          agent_id: tx.agent_id!,
          total_spent: 0,
          transaction_count: 0,
          last_transaction: 0
        };
      }
      acc[tx.agent_id!].total_spent += tx.amount;
      acc[tx.agent_id!].transaction_count++;
      acc[tx.agent_id!].last_transaction = Math.max(acc[tx.agent_id!].last_transaction, tx.created_at);
      return acc;
    }, {} as Record<string, any>);

  const formatDate = (timestamp: number) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffInHours = (now.getTime() - date.getTime()) / (1000 * 60 * 60);
    
    if (diffInHours < 1) return `${Math.floor(diffInHours * 60)} minutes ago`;
    if (diffInHours < 24) return `${Math.floor(diffInHours)} hours ago`;
    return date.toLocaleDateString();
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2
    }).format(amount);
  };

  const getTransactionIcon = (type: Transaction['type']) => {
    switch (type) {
      case 'received': return '📥';
      case 'sent': return '📤';
      case 'transfer': return '🔄';
      case 'failed': return '❌';
      default: return '💸';
    }
  };

  const getStatusColor = (status: Transaction['status']) => {
    switch (status) {
      case 'completed': return 'text-green-400';
      case 'pending': return 'text-yellow-400';
      case 'failed': return 'text-red-400';
      default: return 'text-gray-400';
    }
  };

  if (isLoading) {
    return (
      <div className="p-6 max-w-6xl">
        <div className="flex items-center justify-center h-96">
          <div className="text-center">
            <div className="w-12 h-12 border-4 border-gray-600 border-t-blue-500 rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-gray-400">Loading wallets...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold">💰 Wallets</h1>
          <p className="text-gray-400">Multi-wallet transaction interface for agent spending</p>
        </div>
        <button
          onClick={loadData}
          disabled={isLoading}
          className="px-4 py-2 bg-dark-700 hover:bg-dark-600 rounded-lg text-sm transition-colors disabled:opacity-50"
        >
          ↻ Refresh
        </button>
      </div>

      {/* Error Message */}
      {error && (
        <div className="bg-red-900/20 border border-red-600/30 rounded-lg p-4 mb-6">
          <div className="flex items-center gap-2">
            <span className="text-red-400">⚠️</span>
            <span className="text-red-400 text-sm">{error}</span>
          </div>
        </div>
      )}

      {/* Wallet Balance Cards */}
      {wallets.length > 0 && (
        <div className="flex flex-wrap items-center gap-4 mb-6">
          {wallets.map((wallet) => (
            <div 
              key={wallet.id} 
              className="flex items-center gap-3 bg-dark-800 border border-dark-600 px-4 py-3 rounded-xl hover:border-dark-500 transition-colors cursor-pointer"
              onClick={() => setSelectedWallet(wallet.id)}
            >
              <span className="text-2xl">💰</span>
              <div>
                <div className="text-sm text-gray-400">{wallet.name}</div>
                <div className="text-lg font-bold text-green-400">
                  ${wallet.balance.toLocaleString()} {wallet.token || 'USDC'}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Balance Card */}
      <div className="bg-dark-800 rounded-xl border border-dark-600 p-6 mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="text-sm text-gray-400 mb-1">Your balance</div>
            <div className="text-4xl font-bold">{formatCurrency(totalBalance)}</div>
          </div>
          <button className="w-12 h-12 bg-dark-700 hover:bg-dark-600 rounded-full flex items-center justify-center transition-colors">
            <span className="text-lg">⋮</span>
          </button>
        </div>
        
        <div className="flex items-center gap-4">
          <button
            onClick={() => setShowSendModal(true)}
            className="flex items-center gap-2 bg-dark-700 hover:bg-dark-600 text-white px-6 py-2 rounded-full transition-colors"
          >
            <span>↗</span>
            <span>Send</span>
          </button>
          
          {/* Wallet Selector */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-400">Wallet:</span>
            <select
              value={selectedWallet}
              onChange={(e) => setSelectedWallet(e.target.value)}
              className="bg-dark-700 border border-dark-600 rounded-lg px-3 py-1 text-sm text-white focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Wallets</option>
              {wallets.map(wallet => (
                <option key={wallet.id} value={wallet.id}>
                  {wallet.name} ({formatCurrency(wallet.balance)})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Stripe Balance Card */}
      {stripeBalance && stripeBalance.accounts.length > 0 && (
        <div className="bg-gradient-to-r from-purple-900/30 to-blue-900/30 rounded-xl border border-purple-500/30 p-6 mb-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="text-2xl">💳</span>
              <h2 className="text-lg font-semibold">Stripe Balance</h2>
            </div>
            <div className="text-right">
              <div className="text-sm text-gray-400">Total Available</div>
              <div className="text-2xl font-bold text-green-400">{formatCurrency(stripeBalance.total_available)}</div>
            </div>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {stripeBalance.accounts.map((account, idx) => (
              <div key={idx} className="bg-dark-800/50 rounded-lg p-4">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xl">{account.icon}</span>
                    <span className="font-medium">{account.name}</span>
                  </div>
                  {account.active_subscriptions !== undefined && (
                    <span className="text-xs bg-green-500/20 text-green-400 px-2 py-1 rounded">
                      {account.active_subscriptions} active subs
                    </span>
                  )}
                </div>
                {account.error ? (
                  <p className="text-red-400 text-sm">{account.error}</p>
                ) : (
                  <div className="grid grid-cols-2 gap-4 text-center">
                    <div>
                      <div className="text-sm text-gray-400">Available</div>
                      <div className="text-xl font-semibold text-green-400">{formatCurrency(account.available || 0)}</div>
                    </div>
                    <div>
                      <div className="text-sm text-gray-400">Pending</div>
                      <div className="text-xl font-semibold text-yellow-400">{formatCurrency(account.pending || 0)}</div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="bg-dark-800 rounded-xl border border-dark-600 overflow-hidden">
        <div className="flex border-b border-dark-600">
          {(['transactions', 'blockchain', 'stripe', 'cards', 'agents'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-6 py-4 text-sm font-medium capitalize transition-colors border-b-2 -mb-px ${
                activeTab === tab
                  ? 'border-red-500 text-white bg-dark-700'
                  : 'border-transparent text-gray-400 hover:text-white hover:bg-dark-700/50'
              }`}
            >
              {tab === 'blockchain' ? '⛓️ On-Chain' : tab}
            </button>
          ))}
        </div>

        <div className="p-6">
          {/* Transactions Tab */}
          {activeTab === 'transactions' && (
            <div>
              {filteredTransactions.length === 0 ? (
                <div className="text-center py-12">
                  <div className="w-16 h-16 bg-dark-700 rounded-full flex items-center justify-center mx-auto mb-4">
                    <span className="text-2xl">📄</span>
                  </div>
                  <h3 className="text-lg font-medium mb-2">No transactions</h3>
                  <p className="text-gray-400 text-sm">
                    Your transactions will appear once<br />
                    your agent starts transacting.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredTransactions.map((tx) => (
                    <div key={tx.id} className="flex items-center justify-between p-4 bg-dark-700 rounded-lg">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-dark-600 rounded-full flex items-center justify-center">
                          <span className="text-lg">{getTransactionIcon(tx.type)}</span>
                        </div>
                        <div>
                          <div className="font-medium flex items-center gap-2">
                            <span className="capitalize">{tx.type}</span>
                            {tx.agent_id && (
                              <span className="text-xs bg-purple-600/20 text-purple-400 px-2 py-0.5 rounded">
                                {agentEmojis[tx.agent_id] || '🤖'} {tx.agent_id}
                              </span>
                            )}
                          </div>
                          <div className="text-sm text-gray-400">
                            {tx.service || 'Unknown'} • {formatDate(tx.created_at)}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-medium">
                          {tx.type === 'received' ? '+' : '-'}{formatCurrency(tx.amount)}
                        </div>
                        <div className={`text-sm ${getStatusColor(tx.status)}`}>
                          {tx.status}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Blockchain Tab */}
          {activeTab === 'blockchain' && (
            <div>
              {selectedWallet === 'all' ? (
                <div className="text-center py-12">
                  <div className="w-16 h-16 bg-dark-700 rounded-full flex items-center justify-center mx-auto mb-4">
                    <span className="text-2xl">⛓️</span>
                  </div>
                  <h3 className="text-lg font-medium mb-2">Select a wallet</h3>
                  <p className="text-gray-400 text-sm">
                    Choose a specific wallet above to view<br />
                    its on-chain transaction history.
                  </p>
                </div>
              ) : loadingBlockchain ? (
                <div className="text-center py-12">
                  <div className="w-12 h-12 border-4 border-gray-600 border-t-purple-500 rounded-full animate-spin mx-auto mb-4"></div>
                  <p className="text-gray-400">Loading blockchain data...</p>
                </div>
              ) : blockchainTxs.length === 0 ? (
                <div className="text-center py-12">
                  <div className="w-16 h-16 bg-dark-700 rounded-full flex items-center justify-center mx-auto mb-4">
                    <span className="text-2xl">📭</span>
                  </div>
                  <h3 className="text-lg font-medium mb-2">No on-chain transactions</h3>
                  <p className="text-gray-400 text-sm">
                    {!ETHERSCAN_API_KEY ? (
                      <>
                        Etherscan API key required for blockchain data.<br />
                        <a href="https://etherscan.io/register" target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:text-indigo-300">
                          Get a free API key →
                        </a>
                      </>
                    ) : (
                      <>
                        No transactions found for this wallet on the blockchain.<br />
                        This could be a new wallet or the network isn't supported yet.
                      </>
                    )}
                  </p>
                  {(() => {
                    const wallet = wallets.find(w => w.id === selectedWallet);
                    return wallet && (
                      <p className="text-xs text-gray-500 mt-4">
                        Network: {wallet.network || 'unknown'} | Address: {wallet.address?.slice(0, 10)}...
                      </p>
                    );
                  })()}
                </div>
              ) : (
                <div>
                  {(() => {
                    const wallet = wallets.find(w => w.id === selectedWallet);
                    const explorerBase = wallet?.network === 'polygon' ? 'https://polygonscan.com/tx/' 
                      : wallet?.network === 'base' ? 'https://basescan.org/tx/'
                      : wallet?.network === 'ethereum' ? 'https://etherscan.io/tx/'
                      : wallet?.network === 'solana' ? 'https://solscan.io/tx/'
                      : '';
                    return (
                      <>
                        <div className="flex items-center justify-between mb-4">
                          <div className="flex items-center gap-2">
                            <span className="text-lg">⛓️</span>
                            <span className="font-medium">{EXPLORER_APIS[wallet?.network?.toLowerCase() || '']?.name || 'Explorer'} History</span>
                          </div>
                          <span className="text-xs text-gray-500">{blockchainTxs.length} transactions</span>
                        </div>
                        <div className="space-y-3">
                          {blockchainTxs.map((tx) => {
                            const isOutgoing = tx.from.toLowerCase() === wallet?.address?.toLowerCase();
                            const timestamp = parseInt(tx.timeStamp) * 1000;
                            
                            // Handle token vs native transactions
                            const isToken = !!(tx.tokenSymbol);
                            const decimals = isToken ? parseInt(tx.tokenDecimal || '18') : 18;
                            const value = parseFloat(tx.value) / Math.pow(10, decimals);
                            const symbol = isToken 
                              ? (tx.tokenSymbol || 'TOKEN')
                              : (wallet?.network === 'polygon' ? 'MATIC' : wallet?.network === 'solana' ? 'SOL' : 'ETH');
                            
                            // Format value based on size
                            const displayValue = value < 0.000001 ? value.toExponential(2) 
                              : value < 1 ? value.toFixed(6)
                              : value < 1000 ? value.toFixed(2)
                              : value.toLocaleString(undefined, { maximumFractionDigits: 2 });
                            
                            return (
                              <a
                                key={tx.hash + (tx.tokenSymbol || '')}
                                href={`${explorerBase}${tx.hash}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center justify-between p-4 bg-dark-700 rounded-lg hover:bg-dark-600 transition-colors block"
                              >
                                <div className="flex items-center gap-3">
                                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                                    tx.isError === '1' ? 'bg-red-600/20' : isOutgoing ? 'bg-orange-600/20' : 'bg-green-600/20'
                                  }`}>
                                    <span className="text-lg">
                                      {tx.isError === '1' ? '❌' : isOutgoing ? '📤' : '📥'}
                                    </span>
                                  </div>
                                  <div>
                                    <div className="font-medium flex items-center gap-2">
                                      <span>{isOutgoing ? 'Sent' : 'Received'}</span>
                                      {isToken && (
                                        <span className="text-xs bg-green-600/20 text-green-400 px-2 py-0.5 rounded">
                                          {symbol}
                                        </span>
                                      )}
                                      {tx.functionName && !isToken && (
                                        <span className="text-xs bg-purple-600/20 text-purple-400 px-2 py-0.5 rounded">
                                          {tx.functionName.split('(')[0]}
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-sm text-gray-400">
                                      {isOutgoing ? `To: ${tx.to.slice(0, 8)}...${tx.to.slice(-6)}` : `From: ${tx.from.slice(0, 8)}...${tx.from.slice(-6)}`}
                                    </div>
                                    <div className="text-xs text-gray-500">
                                      {formatDate(timestamp)}
                                    </div>
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className={`font-medium ${tx.isError === '1' ? 'text-red-400' : isOutgoing ? 'text-orange-400' : 'text-green-400'}`}>
                                    {isOutgoing ? '-' : '+'}{displayValue} {symbol}
                                  </div>
                                  <div className="text-xs text-gray-500">
                                    {tx.hash.slice(0, 8)}...{tx.hash.slice(-6)} ↗
                                  </div>
                                </div>
                              </a>
                            );
                          })}
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* Stripe Tab */}
          {activeTab === 'stripe' && (
            <div>
              {!stripeBalance || stripeBalance.accounts.length === 0 ? (
                <div className="text-center py-12">
                  <div className="w-16 h-16 bg-dark-700 rounded-full flex items-center justify-center mx-auto mb-4">
                    <span className="text-2xl">💳</span>
                  </div>
                  <h3 className="text-lg font-medium mb-2">No Stripe accounts</h3>
                  <p className="text-gray-400 text-sm">
                    Stripe account data will appear here<br />
                    once configured.
                  </p>
                </div>
              ) : (
                <div className="space-y-6">
                  {stripeBalance.accounts.map((account, idx) => (
                    <div key={idx}>
                      <div className="flex items-center gap-2 mb-4">
                        <span className="text-xl">{account.icon}</span>
                        <h3 className="font-medium">{account.name} Recent Charges</h3>
                      </div>
                      
                      {account.recent_charges && account.recent_charges.length > 0 ? (
                        <div className="space-y-3">
                          {account.recent_charges.map((charge) => (
                            <div key={charge.id} className="flex items-center justify-between p-4 bg-dark-700 rounded-lg">
                              <div className="flex items-center gap-3">
                                <div className="w-10 h-10 bg-green-600/20 rounded-full flex items-center justify-center">
                                  <span className="text-lg">💰</span>
                                </div>
                                <div>
                                  <div className="font-medium">
                                    {charge.customer_email || 'Customer'}
                                  </div>
                                  <div className="text-sm text-gray-400">
                                    {formatDate(charge.created)}
                                  </div>
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="font-medium text-green-400">
                                  +{formatCurrency(charge.amount)}
                                </div>
                                <div className={`text-sm ${charge.status === 'succeeded' ? 'text-green-400' : 'text-yellow-400'}`}>
                                  {charge.status}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-gray-400 text-sm">No recent charges</p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Cards Tab */}
          {activeTab === 'cards' && (
            <div className="text-center py-12">
              <div className="w-16 h-16 bg-dark-700 rounded-full flex items-center justify-center mx-auto mb-4">
                <span className="text-2xl">💳</span>
              </div>
              <h3 className="text-lg font-medium mb-2">Virtual Cards</h3>
              <p className="text-gray-400 text-sm">
                Crossmint virtual cards coming soon.<br />
                Perfect for agent subscriptions and recurring payments.
              </p>
            </div>
          )}

          {/* Agents Tab */}
          {activeTab === 'agents' && (
            <div>
              {Object.keys(spendingByAgent).length === 0 ? (
                <div className="text-center py-12">
                  <div className="w-16 h-16 bg-dark-700 rounded-full flex items-center justify-center mx-auto mb-4">
                    <span className="text-2xl">🤖</span>
                  </div>
                  <h3 className="text-lg font-medium mb-2">No agent spending</h3>
                  <p className="text-gray-400 text-sm">
                    Agent spending will appear here once<br />
                    agents start making transactions.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {Object.values(spendingByAgent).map((agent: any) => {
                    const limits = spendLimits.filter(limit => limit.agent_id === agent.agent_id);
                    const dailyLimit = limits.find(l => l.period === 'daily');
                    
                    return (
                      <div key={agent.agent_id} className="bg-dark-700 rounded-lg p-4">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 bg-dark-600 rounded-full flex items-center justify-center">
                              <span className="text-lg">{agentEmojis[agent.agent_id] || '🤖'}</span>
                            </div>
                            <div>
                              <div className="font-medium capitalize">{agent.agent_id}</div>
                              <div className="text-sm text-gray-400">
                                {agent.transaction_count} transactions
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-medium">{formatCurrency(agent.total_spent)}</div>
                            <div className="text-sm text-gray-400">Total spent</div>
                          </div>
                        </div>
                        
                        {dailyLimit && (
                          <div className="mt-3">
                            <div className="flex items-center justify-between text-sm mb-1">
                              <span className="text-gray-400">Daily limit</span>
                              <span>
                                {formatCurrency(dailyLimit.current_spent)} / {formatCurrency(dailyLimit.max_amount)}
                              </span>
                            </div>
                            <div className="w-full bg-dark-600 rounded-full h-2">
                              <div 
                                className="bg-blue-500 h-2 rounded-full"
                                style={{ 
                                  width: `${Math.min((dailyLimit.current_spent / dailyLimit.max_amount) * 100, 100)}%` 
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Send Modal (placeholder) */}
      {showSendModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-dark-800 rounded-xl border border-dark-600 p-6 max-w-md w-full">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">Send Payment</h3>
              <button
                onClick={() => setShowSendModal(false)}
                className="text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            
            <div className="bg-blue-900/20 border border-blue-600/30 rounded-lg p-4 mb-4">
              <p className="text-sm text-blue-400">
                💡 To send payments, tell your agent:<br />
                <em>"Pay $50 USDC to [address] for [reason]"</em>
              </p>
            </div>
            
            <p className="text-sm text-gray-400">
              Manual sending interface coming soon. For now, ask Agent-1 to make payments via chat.
            </p>
            
            <button
              onClick={() => setShowSendModal(false)}
              className="w-full bg-dark-700 hover:bg-dark-600 text-white py-2 rounded-lg mt-4 transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}