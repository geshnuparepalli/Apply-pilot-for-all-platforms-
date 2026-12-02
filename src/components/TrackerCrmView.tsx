import React, { useMemo, useState } from 'react';
import {
  Download,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { compileAtsResumePdf } from '../lib/pdfCompiler';
import type {
  ApplicationStatus,
  JobApplication,
  UserProfile,
} from '../types';

const STATUSES: ApplicationStatus[] = [
  'QUEUED',
  'TAILORED',
  'APPLIED',
  'INTERVIEW',
  'OFFER',
  'REJECTED',
];

const STATUS_STYLE: Record<ApplicationStatus, { color: string; label: string }> = {
  QUEUED: { color: '#64748b', label: 'Queued' },
  TAILORED: { color: '#2563eb', label: 'Tailored' },
  APPLIED: { color: '#0284c7', label: 'Applied' },
  INTERVIEW: { color: '#d97706', label: 'Interview' },
  OFFER: { color: '#16a34a', label: 'Offer' },
  REJECTED: { color: '#dc2626', label: 'Rejected' },
};

interface TrackerCrmViewProps {
  profile: UserProfile;
  applications: JobApplication[];
  onCreateApplication: (
    data: Partial<JobApplication>,
    status: ApplicationStatus
  ) => Promise<string>;
  onUpdateStatus: (app: JobApplication, status: ApplicationStatus) => Promise<void>;
  onUpdateNotes: (app: JobApplication, notes: string) => Promise<void>;
  onDeleteApplication: (id: string) => Promise<void>;
  onOpenInTailor: (app: JobApplication) => void;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const TrackerCrmView: React.FC<TrackerCrmViewProps> = ({
  profile,
  applications,
  onCreateApplication,
  onUpdateStatus,
  onUpdateNotes,
  onDeleteApplication,
  onOpenInTailor,
  onNotify,
}) => {
  const [filterStatus, setFilterStatus] = useState<'ALL' | ApplicationStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedApp, setSelectedApp] = useState<JobApplication | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [showNewModal, setShowNewModal] = useState(false);
  const [newCompany, setNewCompany] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newStatus, setNewStatus] = useState<ApplicationStatus>('QUEUED');

  const counts = useMemo(() => {
    const map: Record<string, number> = { ALL: applications.length };
    for (const s of STATUSES) map[s] = 0;
    for (const a of applications) {
      map[a.status] = (map[a.status] || 0) + 1;
    }
    return map;
  }, [applications]);

  const filtered = useMemo(() => {
    return applications.filter((a) => {
      if (filterStatus !== 'ALL' && a.status !== filterStatus) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        a.company.toLowerCase().includes(q) ||
        a.roleTitle.toLowerCase().includes(q) ||
        (a.notes || '').toLowerCase().includes(q)
      );
    });
  }, [applications, filterStatus, searchQuery]);

  const openDetail = (app: JobApplication) => {
    setSelectedApp(app);
    setNotesDraft(app.notes || '');
  };

  const handleSaveNotes = async () => {
    if (!selectedApp) return;
    await onUpdateNotes(selectedApp, notesDraft);
    setSelectedApp({ ...selectedApp, notes: notesDraft });
    onNotify('Saved application notes.');
  };

  const handleDownloadSavedPdf = (app: JobApplication) => {
    if (!app.tailoredResume) return;
    const res = compileAtsResumePdf(profile, app.tailoredResume);
    const a = document.createElement('a');
    a.href = res.blobUrl;
    a.download = res.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(res.blobUrl), 4000);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompany.trim() || !newRole.trim()) return;
    await onCreateApplication(
      {
        company: newCompany.trim(),
        roleTitle: newRole.trim(),
        jobUrl: newUrl.trim(),
        source: 'manual',
      },
      newStatus
    );
    setNewCompany('');
    setNewRole('');
    setNewUrl('');
    setShowNewModal(false);
    onNotify('Added application to CRM.');
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div
        className="rounded-2xl border p-5 space-y-4"
        style={{
          backgroundColor: 'var(--ap-surface)',
          borderColor: 'var(--ap-border)',
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold tracking-tight">
              Application Tracker CRM
            </h2>
            <p className="mt-1 font-mono tabular-nums text-xs" style={{ color: 'var(--ap-text-muted)' }}>
              {counts.ALL} Total · {counts.APPLIED} Applied · {counts.INTERVIEW} Interview ·{' '}
              {counts.OFFER} Offer
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative flex-1 sm:w-56">
              <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search company or role..."
                className="w-full rounded-lg border pl-8 pr-3 py-2 text-xs outline-none"
                style={{
                  backgroundColor: 'var(--ap-bg)',
                  borderColor: 'var(--ap-border)',
                  color: 'var(--ap-text)',
                }}
              />
            </div>

            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: 'var(--ap-accent)',
                color: 'var(--ap-accent-fg)',
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Log Role</span>
            </button>
          </div>
        </div>

        {/* Status Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(['ALL', ...STATUSES] as const).map((status) => {
            const active = filterStatus === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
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
                {status === 'ALL' ? 'All' : STATUS_STYLE[status].label}{' '}
                <span className="font-mono tabular-nums">({counts[status] ?? 0})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Table View + Mobile Tap List */}
      <div
        className="rounded-2xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--ap-surface)',
          borderColor: 'var(--ap-border)',
        }}
      >
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <h3 className="font-display text-base font-bold">No Applications Found</h3>
            <p className="text-sm max-w-md mx-auto" style={{ color: 'var(--ap-text-muted)' }}>
              Queue opportunities from Job Discovery, save tailored applications from Tailor Studio, or tap Log Role above.
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--ap-border)' }}>
            {filtered.map((app) => {
              const st = STATUS_STYLE[app.status] || STATUS_STYLE.QUEUED;
              return (
                <div
                  key={app.id}
                  onClick={() => openDetail(app)}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 hover:opacity-95 cursor-pointer transition-colors"
                  style={{ borderColor: 'var(--ap-border)' }}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-display text-sm sm:text-base font-bold truncate">
                        {app.roleTitle}
                      </span>
                      <span
                        className="text-xs font-semibold"
                        style={{ color: st.color }}
                      >
                        {st.label}
                      </span>
                    </div>
                    <div className="text-xs" style={{ color: 'var(--ap-text-muted)' }}>
                      {app.company}
                      {app.location ? ` · ${app.location}` : ''}
                      {typeof app.fitScore === 'number' ? ` · ${app.fitScore}/100 Fit` : ''}
                      {app.appliedAt ? ` · Applied ${app.appliedAt}` : ''}
                    </div>
                    {app.notes && (
                      <p className="text-xs truncate max-w-2xl" style={{ color: 'var(--ap-text-muted)' }}>
                        Note: {app.notes}
                      </p>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <select
                      aria-label={`Status for ${app.roleTitle}`}
                      value={app.status}
                      onChange={(e) =>
                        onUpdateStatus(app, e.target.value as ApplicationStatus)
                      }
                      className="min-h-[38px] rounded-lg border px-2.5 py-1.5 text-xs font-medium outline-none cursor-pointer"
                      style={{
                        backgroundColor: 'var(--ap-bg)',
                        borderColor: 'var(--ap-border)',
                        color: 'var(--ap-text)',
                      }}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_STYLE[s].label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => onOpenInTailor(app)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer"
                      style={{
                        borderColor: 'var(--ap-border)',
                        backgroundColor: 'var(--ap-surface-muted)',
                      }}
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>Tailor</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Application Detail Drawer / Modal */}
      {selectedApp && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4">
          <div
            className="w-full sm:max-w-xl max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border p-5 sm:p-6 space-y-4 shadow-xl"
            style={{
              backgroundColor: 'var(--ap-surface)',
              borderColor: 'var(--ap-border)',
              color: 'var(--ap-text)',
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-bold">{selectedApp.roleTitle}</h3>
                <p className="text-xs sm:text-sm" style={{ color: 'var(--ap-text-muted)' }}>
                  {selectedApp.company}
                  {selectedApp.location ? ` · ${selectedApp.location}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                aria-label="Close application details"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--ap-text-muted)' }}>
                  Pipeline Stage
                </label>
                <select
                  value={selectedApp.status}
                  onChange={async (e) => {
                    const next = e.target.value as ApplicationStatus;
                    await onUpdateStatus(selectedApp, next);
                    setSelectedApp({ ...selectedApp, status: next });
                  }}
                  className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
                  style={{
                    backgroundColor: 'var(--ap-bg)',
                    borderColor: 'var(--ap-border)',
                    color: 'var(--ap-text)',
                  }}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_STYLE[s].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-end gap-2">
                {selectedApp.jobUrl && (
                  <a
                    href={selectedApp.jobUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold"
                    style={{ borderColor: 'var(--ap-border)' }}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>View Posting</span>
                  </a>
                )}
                {selectedApp.tailoredResume && (
                  <button
                    type="button"
                    onClick={() => handleDownloadSavedPdf(selectedApp)}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer"
                    style={{ borderColor: 'var(--ap-border)' }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Resume PDF</span>
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
                Application Notes & Interview Log
              </label>
              <textarea
                rows={4}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                placeholder="Recruiter contacts, interview dates, referral details..."
                className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
                style={{
                  backgroundColor: 'var(--ap-bg)',
                  borderColor: 'var(--ap-border)',
                  color: 'var(--ap-text)',
                }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  await onDeleteApplication(selectedApp.id);
                  setSelectedApp(null);
                  onNotify('Deleted application.');
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-red-500/30 px-3 py-2 text-xs font-semibold text-red-500 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onOpenInTailor(selectedApp);
                    setSelectedApp(null);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--ap-border)' }}
                >
                  <Wand2 className="h-3.5 w-3.5" />
                  <span>Open in Tailor</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveNotes}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor: 'var(--ap-accent)',
                    color: 'var(--ap-accent-fg)',
                  }}
                >
                  Save Notes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Log New Application Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4">
          <form
            onSubmit={handleCreate}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl border p-6 space-y-4 shadow-xl"
            style={{
              backgroundColor: 'var(--ap-surface)',
              borderColor: 'var(--ap-border)',
              color: 'var(--ap-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Log Application</h3>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              type="text"
              required
              placeholder="Company Name"
              value={newCompany}
              onChange={(e) => setNewCompany(e.target.value)}
              className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--ap-bg)',
                borderColor: 'var(--ap-border)',
              }}
            />
            <input
              type="text"
              required
              placeholder="Role Title"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--ap-bg)',
                borderColor: 'var(--ap-border)',
              }}
            />
            <input
              type="url"
              placeholder="Job Posting URL (optional)"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--ap-bg)',
                borderColor: 'var(--ap-border)',
              }}
            />
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as ApplicationStatus)}
              className="w-full rounded-lg border px-3 py-2.5 text-sm outline-none"
              style={{
                backgroundColor: 'var(--ap-bg)',
                borderColor: 'var(--ap-border)',
              }}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_STYLE[s].label}
                </option>
              ))}
            </select>

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: 'var(--ap-accent)',
                color: 'var(--ap-accent-fg)',
              }}
            >
              Save Application
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
