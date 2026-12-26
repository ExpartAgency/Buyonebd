import React, { useCallback, useEffect, useState } from 'react';
import {
  Database,
  HardDrive,
  RefreshCw,
  Trash2,
  Zap,
  Download,
  Cloud,
  ExternalLink,
  Check,
  AlertCircle,
  Loader2,
  Server,
  Film,
  Image as ImageIcon,
  FileArchive,
  Layers
} from 'lucide-react';
import { getAdminAuthHeaders } from '../../utils/adminAuth';

interface CollectionStat {
  name: string;
  records: number;
  bytes: number;
  pct: number;
}

interface DatabaseUsageResponse {
  generatedAt: string;
  store: {
    fileBytes: number;
    compactBytes: number;
    backupBytes: number;
    savingsBytes: number;
    version: number;
    lastUpdated: string | null;
    totalRecords: number;
    totalCollections: number;
  };
  collections: CollectionStat[];
  media: {
    dataCount: number;
    dataBytes: number;
    publicCount: number;
    publicBytes: number;
    tmpCount: number;
    tmpBytes: number;
    dupCount: number;
    dupBytes: number;
    uniqueUnlinkedCount: number;
    uniqueUnlinkedFiles: string[];
  };
  aiVideos: {
    count: number;
    bytes: number;
  };
  logs: {
    visitorLogs: number;
    securityLogs: number;
    autoMarketingLogs: number;
    pixelEvents: number;
  };
  reclaimableTotalBytes: number;
  firestore: {
    projectId: string;
    databaseId: string;
    tier: string;
    dailyReadUnitCap: number;
    dailyWriteUnitCap: number;
    dailyRealtimeUpdateCap: number;
    consoleUrl: string;
    pricingUrl: string;
  };
  hostinger: {
    configured: boolean;
    enabled: boolean;
    mode: string;
  };
  runtime: {
    nodeVersion: string;
    uptimeSec: number;
    rssBytes: number;
    heapUsedBytes: number;
  };
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${Math.round(bytes)} B`;
}

function formatUptime(sec: number): string {
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m ${sec % 60}s`;
}

export const DatabaseUsagePanel: React.FC<{
  ta: (bn: string, en: string) => string;
  onNavigateTab?: (tab: string) => void;
}> = ({ ta, onNavigateTab }) => {
  const [usage, setUsage] = useState<DatabaseUsageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningAction, setRunningAction] = useState<string>('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [downloading, setDownloading] = useState<string>('');

  const fetchUsage = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await fetch('/api/admin/database/usage', {
        headers: getAdminAuthHeaders()
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data: DatabaseUsageResponse = await resp.json();
      setUsage(data);
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Failed to load database usage.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsage();
  }, [fetchUsage]);

  const runOptimize = async (action: 'compact_store' | 'prune_logs' | 'clean_temp_media' | 'clean_duplicate_media') => {
    setRunningAction(action);
    setNotice(null);
    try {
      const resp = await fetch('/api/admin/database/optimize', {
        method: 'POST',
        headers: getAdminAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ action })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || 'Optimization failed');
      }
      setNotice({ type: 'ok', text: data.message || 'Done!' });
      await fetchUsage();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Optimization error' });
    } finally {
      setRunningAction('');
    }
  };

  const downloadAuthenticatedFile = async (endpoint: string, filename: string, key: string) => {
    setDownloading(key);
    try {
      const resp = await fetch(endpoint, { headers: getAdminAuthHeaders() });
      if (!resp.ok) throw new Error(`Download failed (HTTP ${resp.status})`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Backup download failed.' });
    } finally {
      setDownloading('');
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 md:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-500 to-emerald-600 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-lg md:text-xl font-black text-white">
              {ta('ডাটাবেস ব্যবহার, স্টোরেজ ও স্পিড অপশন', 'Database Usage, Storage & Cleanup')}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {ta(
                'সকল টেবিল/কালেকশনের সাইজ, মিডিয়া স্টোরেজ, Firestore কোটা লিমিট ও ১-ক্লিক অপ্টিমাইজেশন।',
                'Monitor live collection sizes, media storage, Firestore free-tier quota limits, and run safe 1-click database cleanup.'
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={fetchUsage}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{ta('রিফ্রেশ', 'Refresh')}</span>
        </button>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-2xl border text-xs font-bold flex items-center gap-2 ${
            notice.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
          }`}
        >
          {notice.type === 'ok' ? <Check className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {loading && !usage ? (
        <div className="py-16 text-center bg-slate-900 border border-slate-800 rounded-3xl text-slate-400 text-xs flex flex-col items-center gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
          <span>{ta('ডাটাবেস ব্যবহার বিশ্লেষণ করা হচ্ছে...', 'Calculating live database usage...')}</span>
        </div>
      ) : usage ? (
        <>
          {/* KPI Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-slate-400 text-[11px] font-bold">
                <span>{ta('লাইভ স্টোর DB', 'Store Database')}</span>
                <HardDrive className="w-4 h-4 text-sky-400" />
              </div>
              <p className="text-xl font-black text-white tabular-nums">{formatBytes(usage.store.fileBytes)}</p>
              <p className="text-[10px] text-slate-400">
                {usage.store.totalCollections} tables · {usage.store.totalRecords.toLocaleString()} records
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-slate-400 text-[11px] font-bold">
                <span>{ta('মিডিয়া স্টোরেজ', 'Media Storage')}</span>
                <ImageIcon className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xl font-black text-white tabular-nums">{formatBytes(usage.media.dataBytes)}</p>
              <p className="text-[10px] text-slate-400">
                {usage.media.dataCount} files (data) · {usage.media.publicCount} public
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-slate-400 text-[11px] font-bold">
                <span>{ta('খালি করা সম্ভব', 'Reclaimable Space')}</span>
                <Zap className="w-4 h-4 text-amber-400" />
              </div>
              <p className="text-xl font-black text-amber-300 tabular-nums">{formatBytes(usage.reclaimableTotalBytes)}</p>
              <p className="text-[10px] text-slate-400">
                {usage.media.tmpCount} temp · {usage.media.dupCount} duplicate
              </p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-slate-400 text-[11px] font-bold">
                <span>{ta('AI ভিডিও ও সার্ভার RAM', 'AI Videos & RAM')}</span>
                <Film className="w-4 h-4 text-purple-400" />
              </div>
              <p className="text-xl font-black text-white tabular-nums">{formatBytes(usage.runtime.rssBytes)}</p>
              <p className="text-[10px] text-slate-400">
                {usage.aiVideos.count} video(s) ({formatBytes(usage.aiVideos.bytes)}) · Up {formatUptime(usage.runtime.uptimeSec)}
              </p>
            </div>
          </div>

          {/* 1-Click Database Optimization & Backups */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-400" />
                {ta('১-ক্লিক স্পিড ও ক্লিনআপ অপশন', '1-Click Optimize & Cleanup')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => runOptimize('compact_store')}
                  className="p-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-left space-y-0.5 cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-sky-300">{ta('DB কম্প্যাক্ট করুন', 'Compact Store DB')}</span>
                    {runningAction === 'compact_store' && <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />}
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Saves ~{formatBytes(usage.store.savingsBytes)} whitespace
                  </p>
                </button>

                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => runOptimize('clean_temp_media')}
                  className="p-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-left space-y-0.5 cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-amber-300">{ta('টেম্প ফাইল মুছুন', 'Clean Temp Files')}</span>
                    {runningAction === 'clean_temp_media' && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />}
                  </div>
                  <p className="text-[10px] text-slate-400">
                    {usage.media.tmpCount} tmp file(s) ({formatBytes(usage.media.tmpBytes)})
                  </p>
                </button>

                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => runOptimize('clean_duplicate_media')}
                  className="p-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-left space-y-0.5 cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-rose-300">{ta('ডুপ্লিকেট ছবি মুছুন', 'Clean Duplicate Media')}</span>
                    {runningAction === 'clean_duplicate_media' && <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-400" />}
                  </div>
                  <p className="text-[10px] text-slate-400">
                    {usage.media.dupCount} duplicate(s) ({formatBytes(usage.media.dupBytes)})
                  </p>
                </button>

                <button
                  type="button"
                  disabled={Boolean(runningAction)}
                  onClick={() => runOptimize('prune_logs')}
                  className="p-3 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700 text-left space-y-0.5 cursor-pointer disabled:opacity-50"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-emerald-300">{ta('পুরোনো লগ ছাঁটাই', 'Prune Old Logs')}</span>
                    {runningAction === 'prune_logs' && <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />}
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Keeps latest 60 per log table
                  </p>
                </button>
              </div>
              {usage.media.uniqueUnlinkedCount > 0 && (
                <p className="text-[10px] text-slate-400 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
                  <Trash2 className="w-3 h-3 inline mr-1 text-sky-400" />
                  {usage.media.uniqueUnlinkedCount} unique unlinked image(s) are safely preserved ({usage.media.uniqueUnlinkedFiles.join(', ')}).
                </p>
              )}
            </div>

            {/* Database Backups & Cloud Connectors */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Cloud className="w-4 h-4 text-sky-400" />
                {ta('ব্যাকআপ ও ডাটাবেস কানেকশন', 'Backups & Connected Databases')}
              </h3>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={Boolean(downloading)}
                  onClick={() => downloadAuthenticatedFile('/api/store/backup', 'buyonebd-backup.json', 'json')}
                  className="px-3.5 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/40 text-sky-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {downloading === 'json' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  JSON Backup
                </button>
                <button
                  type="button"
                  disabled={Boolean(downloading)}
                  onClick={() => downloadAuthenticatedFile('/api/store/backup/sql-dump', 'buyonebd-dump.sql', 'sql')}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {downloading === 'sql' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                  SQL Dump
                </button>
                <button
                  type="button"
                  disabled={Boolean(downloading)}
                  onClick={() => downloadAuthenticatedFile('/api/store/backup/full-archive', 'buyonebd-full-archive.zip', 'zip')}
                  className="px-3.5 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/35 border border-amber-500/40 text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {downloading === 'zip' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileArchive className="w-3.5 h-3.5" />}
                  Full .ZIP
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">Firebase Firestore ({usage.firestore.tier})</span>
                  <a
                    href={usage.firestore.consoleUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-400 hover:text-sky-300 font-bold inline-flex items-center gap-1"
                  >
                    Console <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-slate-400 font-mono text-[10px] truncate">{usage.firestore.databaseId}</p>
                <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                  <div className="bg-slate-900 rounded-lg py-1.5">
                    <p className="font-black text-emerald-400">{(usage.firestore.dailyReadUnitCap / 1000).toFixed(0)}k</p>
                    <p className="text-[9px] text-slate-400">Read units/day</p>
                  </div>
                  <div className="bg-slate-900 rounded-lg py-1.5">
                    <p className="font-black text-sky-400">{(usage.firestore.dailyWriteUnitCap / 1000).toFixed(0)}k</p>
                    <p className="text-[9px] text-slate-400">Write units/day</p>
                  </div>
                  <div className="bg-slate-900 rounded-lg py-1.5">
                    <p className="font-black text-amber-400">{(usage.firestore.dailyRealtimeUpdateCap / 1000).toFixed(0)}k</p>
                    <p className="text-[9px] text-slate-400">Live updates/day</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <a
                    href={usage.firestore.pricingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[10px] text-slate-400 hover:text-white underline"
                  >
                    Spark / Enterprise Quota Pricing
                  </a>
                  <span className="text-[10px] text-slate-400">
                    Hostinger MySQL:{' '}
                    <strong className={usage.hostinger.configured ? 'text-emerald-400' : 'text-amber-400'}>
                      {usage.hostinger.configured ? (usage.hostinger.enabled ? 'Connected' : 'Configured') : 'Not Set'}
                    </strong>
                  </span>
                </div>
                {onNavigateTab && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onNavigateTab('firebase_hub')}
                      className="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Cloud className="w-3 h-3" /> Open Firebase Cloud
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigateTab('hostinger_mysql')}
                      className="flex-1 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 text-[10px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Server className="w-3 h-3" /> Open Hostinger MySQL
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Collection / Table Size Breakdown */}
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 md:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-emerald-400" />
                {ta('টেবিল ও কালেকশন অনুযায়ী ব্যবহার', 'Storage Usage by Table / Collection')}
              </h3>
              <span className="text-[11px] text-slate-400 font-mono">
                Version #{usage.store.version}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 text-[11px]">
                    <th className="py-2 pr-3 font-bold">Collection / Table</th>
                    <th className="py-2 px-3 font-bold text-right">Records</th>
                    <th className="py-2 px-3 font-bold text-right">Size</th>
                    <th className="py-2 pl-3 font-bold w-48">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {usage.collections.filter((c) => c.bytes > 2).map((col) => (
                    <tr key={col.name} className="hover:bg-slate-800/30">
                      <td className="py-2 pr-3 font-mono font-bold text-white">{col.name}</td>
                      <td className="py-2 px-3 text-right text-slate-300 tabular-nums">{col.records.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right text-emerald-300 font-bold tabular-nums">{formatBytes(col.bytes)}</td>
                      <td className="py-2 pl-3">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-950 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                col.pct >= 25 ? 'bg-amber-500' : col.pct >= 10 ? 'bg-sky-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.min(100, Math.max(2, col.pct))}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono text-slate-400 w-10 text-right">{col.pct}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
};
