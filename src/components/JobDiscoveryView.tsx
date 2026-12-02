import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Building2,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { apiPostJson } from '../lib/api';
import type {
  AtsType,
  DiscoveredJob,
  FitScoreResult,
  TargetCompany,
  UserProfile,
} from '../types';

interface JobDiscoveryViewProps {
  profile: UserProfile;
  companies: TargetCompany[];
  cachedJobs: DiscoveredJob[];
  onSetCachedJobs: (jobs: DiscoveredJob[]) => void;
  onAddCompany: (company: Omit<TargetCompany, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onToggleCompany: (company: TargetCompany) => Promise<void>;
  onDeleteCompany: (companyId: string) => Promise<void>;
  onToggleAutoScan: (enabled: boolean) => Promise<void>;
  onSendToTailor: (job: DiscoveredJob) => void;
  onQueueApplication: (job: DiscoveredJob) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

const ALL_BOARDS: { id: AtsType; label: string }[] = [
  { id: 'greenhouse', label: 'Greenhouse' },
  { id: 'lever', label: 'Lever' },
  { id: 'ashby', label: 'Ashby' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'indeed', label: 'Indeed' },
];

export const JobDiscoveryView: React.FC<JobDiscoveryViewProps> = ({
  profile,
  companies,
  cachedJobs,
  onSetCachedJobs,
  onAddCompany,
  onToggleCompany,
  onDeleteCompany,
  onToggleAutoScan,
  onSendToTailor,
  onQueueApplication,
  onNotify,
}) => {
  const [selectedBoards, setSelectedBoards] = useState<string[]>([
    'greenhouse',
    'lever',
    'ashby',
    'linkedin',
    'indeed',
  ]);
  const [scanning, setScanning] = useState(false);
  const [scoringIds, setScoringIds] = useState<Record<string, boolean>>({});
  const [batchScoring, setBatchScoring] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  // Target Company form
  const [showCompanies, setShowCompanies] = useState(false);
  const [newCompName, setNewCompName] = useState('');
  const [newCompAts, setNewCompAts] = useState<AtsType>('greenhouse');
  const [newCompBoard, setNewCompBoard] = useState('');

  const autoScanRanRef = useRef(false);

  const handleScan = async () => {
    if (profile.targetRoles.length === 0) {
      onNotify('Add at least one Target Role in Master Profile first.', 'error');
      return;
    }
    setScanning(true);
    setWarnings([]);
    try {
      const data = await apiPostJson<{
        jobs: DiscoveredJob[];
        warnings: string[];
      }>('/api/jobs/discover', {
        targetRoles: profile.targetRoles,
        targetCountry: profile.targetCountry,
        remoteOnly: profile.remoteOnly,
        targetCompanies: companies,
        boards: selectedBoards,
      });
      onSetCachedJobs(data.jobs || []);
      setWarnings(data.warnings || []);
      onNotify(`Found ${data.jobs?.length ?? 0} matching openings.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Job scan failed.', 'error');
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (profile.autoScanJobs && !autoScanRanRef.current && cachedJobs.length === 0 && profile.targetRoles.length > 0) {
      autoScanRanRef.current = true;
      handleScan();
    }
  }, [profile.autoScanJobs, profile.targetRoles.length]);

  const handleScoreSingle = async (job: DiscoveredJob) => {
    setScoringIds((prev) => ({ ...prev, [job.id]: true }));
    try {
      const data = await apiPostJson<{
        results: Array<{ id: string } & FitScoreResult>;
      }>('/api/jobs/score', {
        profile,
        jobs: [job],
      });
      const result = data.results?.[0];
      if (result) {
        onSetCachedJobs(
          cachedJobs.map((j) =>
            j.id === job.id
              ? {
                  ...j,
                  fit: {
                    score: result.score,
                    summary: result.summary,
                    matchedKeywords: result.matchedKeywords,
                    missingKeywords: result.missingKeywords,
                  },
                }
              : j
          )
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Fit scoring failed.', 'error');
    } finally {
      setScoringIds((prev) => ({ ...prev, [job.id]: false }));
    }
  };

  const handleScoreAll = async () => {
    const unscored = cachedJobs.filter((j) => !j.fit).slice(0, 15);
    if (unscored.length === 0) {
      onNotify('All visible jobs already have Fit Scores.');
      return;
    }
    setBatchScoring(true);
    try {
      const data = await apiPostJson<{
        results: Array<{ id: string } & FitScoreResult>;
      }>('/api/jobs/score', {
        profile,
        jobs: unscored,
      });
      const map = new Map(data.results.map((r) => [r.id, r]));
      onSetCachedJobs(
        cachedJobs.map((j) => {
          const hit = map.get(j.id);
          return hit
            ? {
                ...j,
                fit: {
                  score: hit.score,
                  summary: hit.summary,
                  matchedKeywords: hit.matchedKeywords,
                  missingKeywords: hit.missingKeywords,
                },
              }
            : j;
        })
      );
      onNotify(`Scored ${data.results.length} listings with Gemini.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Batch scoring failed.', 'error');
    } finally {
      setBatchScoring(false);
    }
  };

  const submitCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompName.trim() || !newCompBoard.trim()) return;
    await onAddCompany({
      name: newCompName.trim(),
      atsType: newCompAts,
      boardTokenOrUrl: newCompBoard.trim(),
      enabled: true,
    });
    setNewCompName('');
    setNewCompBoard('');
  };

  const toggleBoard = (id: string) => {
    setSelectedBoards((prev) =>
      prev.includes(id) ? prev.filter((b) => b !== id) : [...prev, id]
    );
  };

  const filteredJobs = cachedJobs.filter((j) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      j.title.toLowerCase().includes(q) ||
      j.company.toLowerCase().includes(q) ||
      j.location.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Control Header */}
      <div
        className="rounded-2xl border p-5 space-y-4"
        style={{
          backgroundColor: 'var(--ap-surface)',
          borderColor: 'var(--ap-border)',
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight">
              Targeted Job Discovery
            </h2>
            <p className="mt-1 text-xs sm:text-sm" style={{ color: 'var(--ap-text-muted)' }}>
              Roles: {profile.targetRoles.join(', ') || 'None set'} · Country:{' '}
              {profile.targetCountry || 'Any'} ·{' '}
              {profile.remoteOnly ? 'Remote Only' : 'All Work Modes'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowCompanies((v) => !v)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                borderColor: 'var(--ap-border)',
                backgroundColor: 'var(--ap-surface-muted)',
              }}
            >
              <Building2 className="h-4 w-4" />
              <span>Target Companies ({companies.length})</span>
            </button>

            <button
              type="button"
              disabled={batchScoring || cachedJobs.length === 0}
              onClick={handleScoreAll}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              style={{
                borderColor: 'var(--ap-border)',
                backgroundColor: 'var(--ap-surface)',
              }}
            >
              {batchScoring ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              <span>Score All</span>
            </button>

            <button
              type="button"
              disabled={scanning}
              onClick={handleScan}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--ap-accent)',
                color: 'var(--ap-accent-fg)',
              }}
            >
              {scanning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span>{scanning ? 'Scanning...' : 'Scan Jobs'}</span>
            </button>
          </div>
        </div>

        {/* Board Filter + Auto-Scan Toggle + Search */}
        <div
          className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t"
          style={{ borderColor: 'var(--ap-border)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {ALL_BOARDS.map((b) => {
              const active = selectedBoards.includes(b.id);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => toggleBoard(b.id)}
                  className="min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--ap-accent-soft)',
                          color: 'var(--ap-accent-soft-text)',
                          borderColor: 'var(--ap-accent)',
                        }
                      : {
                          backgroundColor: 'var(--ap-bg)',
                          color: 'var(--ap-text-muted)',
                          borderColor: 'var(--ap-border)',
                        }
                  }
                >
                  {b.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer" style={{ color: 'var(--ap-text-muted)' }}>
              <input
                type="checkbox"
                checked={Boolean(profile.autoScanJobs)}
                onChange={(e) => onToggleAutoScan(e.target.checked)}
                className="h-4 w-4 accent-blue-600 cursor-pointer"
              />
              <span>Auto-scan on tab open</span>
            </label>

            <div className="relative flex-1 sm:w-56">
              <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter results..."
                className="w-full rounded-lg border pl-8 pr-3 py-2 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--ap-bg)',
                  borderColor: 'var(--ap-border)',
                  color: 'var(--ap-text)',
                }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Target Companies Drawer */}
      {showCompanies && (
        <div
          className="rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--ap-surface)',
            borderColor: 'var(--ap-border)',
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold">
                Target Companies (Synced to Firestore)
              </h3>
              <p className="text-xs" style={{ color: 'var(--ap-text-muted)' }}>
                Add Greenhouse, Lever, or Ashby board tokens (e.g. stripe, figma, anthropic, linear) to scrape directly.
              </p>
            </div>
          </div>

          <form onSubmit={submitCompany} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              placeholder="Company Name (e.g. Stripe)"
              value={newCompName}
              onChange={(e) => setNewCompName(e.target.value)}
              className="sm:col-span-4 rounded-lg border px-3 py-2.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--ap-bg)',
                borderColor: 'var(--ap-border)',
              }}
            />
            <select
              value={newCompAts}
              onChange={(e) => setNewCompAts(e.target.value as AtsType)}
              className="sm:col-span-3 rounded-lg border px-3 py-2.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--ap-bg)',
                borderColor: 'var(--ap-border)',
              }}
            >
              <option value="greenhouse">Greenhouse</option>
              <option value="lever">Lever</option>
              <option value="ashby">Ashby</option>
            </select>
            <input
              type="text"
              placeholder="Board Slug or URL (e.g. stripe)"
              value={newCompBoard}
              onChange={(e) => setNewCompBoard(e.target.value)}
              className="sm:col-span-3 rounded-lg border px-3 py-2.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--ap-bg)',
                borderColor: 'var(--ap-border)',
              }}
            />
            <button
              type="submit"
              className="sm:col-span-2 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--ap-accent)',
                color: 'var(--ap-accent-fg)',
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Add</span>
            </button>
          </form>

          <div className="divide-y" style={{ borderColor: 'var(--ap-border)' }}>
            {companies.map((c) => (
              <div key={c.id} className="flex items-center justify-between py-2.5 gap-3">
                <label className="flex items-center gap-3 cursor-pointer min-w-0">
                  <input
                    type="checkbox"
                    checked={c.enabled}
                    onChange={() => onToggleCompany(c)}
                    className="h-4 w-4 accent-blue-600"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{c.name}</div>
                    <div className="text-xs truncate" style={{ color: 'var(--ap-text-muted)' }}>
                      {c.atsType} · {c.boardTokenOrUrl}
                    </div>
                  </div>
                </label>
                <button
                  type="button"
                  onClick={() => onDeleteCompany(c.id)}
                  aria-label={`Remove ${c.name}`}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-red-500 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
            {companies.length === 0 && (
              <p className="py-3 text-xs" style={{ color: 'var(--ap-text-muted)' }}>
                No target companies added yet. LinkedIn and Indeed still scan automatically by role and country.
              </p>
            )}
          </div>
        </div>
      )}

      {warnings.length > 0 && (
        <div
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs space-y-1"
          style={{ color: 'var(--ap-text)' }}
        >
          <div className="font-semibold">Some job boards returned partial notices:</div>
          {warnings.map((w, i) => (
            <div key={i} style={{ color: 'var(--ap-text-muted)' }}>
              {w}
            </div>
          ))}
        </div>
      )}

      {/* Results List */}
      <div className="space-y-3">
        {filteredJobs.map((job) => {
          const isScoring = Boolean(scoringIds[job.id]);
          return (
            <div
              key={job.id}
              className="rounded-2xl border p-5 transition-colors"
              style={{
                backgroundColor: 'var(--ap-surface)',
                borderColor: 'var(--ap-border)',
              }}
            >
              <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="font-display text-base font-bold tracking-tight">
                      {job.title}
                    </h3>
                    {job.fit && (
                      <span
                        className="font-mono tabular-nums text-xs font-semibold"
                        style={{
                          color:
                            job.fit.score >= 75
                              ? '#16a34a'
                              : job.fit.score >= 50
                              ? '#d97706'
                              : '#dc2626',
                        }}
                      >
                        {job.fit.score}/100 Fit
                      </span>
                    )}
                  </div>
                  <div className="text-xs sm:text-sm" style={{ color: 'var(--ap-text-muted)' }}>
                    {job.company} · {job.location} · {job.source.toUpperCase()}
                    {job.remote ? ' · Remote' : ''}
                  </div>
                  {job.fit ? (
                    <div className="pt-2 space-y-1 text-xs">
                      <p style={{ color: 'var(--ap-text)' }}>{job.fit.summary}</p>
                      <p style={{ color: 'var(--ap-text-muted)' }}>
                        Matched: {job.fit.matchedKeywords.slice(0, 6).join(', ') || '—'}
                        {job.fit.missingKeywords.length > 0
                          ? ` · Gaps: ${job.fit.missingKeywords.slice(0, 4).join(', ')}`
                          : ''}
                      </p>
                    </div>
                  ) : (
                    <p
                      className="pt-1 text-xs line-clamp-2"
                      style={{ color: 'var(--ap-text-muted)' }}
                    >
                      {job.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isScoring}
                    onClick={() => handleScoreSingle(job)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-50"
                    style={{
                      borderColor: 'var(--ap-border)',
                      backgroundColor: 'var(--ap-surface-muted)',
                    }}
                  >
                    {isScoring ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>{job.fit ? 'Re-Score' : 'Fit Score'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onQueueApplication(job)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
                    style={{ borderColor: 'var(--ap-border)' }}
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    <span>Queue</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSendToTailor(job)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer"
                    style={{
                      backgroundColor: 'var(--ap-accent)',
                      color: 'var(--ap-accent-fg)',
                    }}
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>Tailor</span>
                  </button>

                  {job.url && (
                    <a
                      href={job.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border"
                      style={{ borderColor: 'var(--ap-border)' }}
                      aria-label={`Open ${job.title} posting`}
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {!scanning && filteredJobs.length === 0 && (
          <div
            className="rounded-2xl border p-10 text-center space-y-3"
            style={{
              backgroundColor: 'var(--ap-surface)',
              borderColor: 'var(--ap-border)',
            }}
          >
            <h3 className="font-display text-base font-bold">No Job Listings Cached Yet</h3>
            <p className="text-sm max-w-md mx-auto" style={{ color: 'var(--ap-text-muted)' }}>
              Add your Target Roles and Target Country in Master Profile, optionally add Greenhouse/Lever/Ashby target companies, and tap Scan Jobs.
            </p>
            <button
              type="button"
              onClick={handleScan}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--ap-accent)',
                color: 'var(--ap-accent-fg)',
              }}
            >
              <RefreshCw className="h-4 w-4" />
              <span>Scan Jobs Now</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
