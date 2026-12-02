import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Eye,
  FileText,
  Link2,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiPostJson } from '../lib/api';
import { compileAtsResumePdf, compileCoverLetterPdf } from '../lib/pdfCompiler';
import type {
  ApplicationStatus,
  JobApplication,
  TailorLayout,
  TailoredResumeData,
  UserProfile,
} from '../types';

export interface TailorSeed {
  applicationId?: string;
  company: string;
  roleTitle: string;
  jobUrl: string;
  location?: string;
  source?: string;
  jdText: string;
  fitScore?: number;
  fitSummary?: string;
  tailoredResume?: TailoredResumeData;
  coverLetter?: string;
}

interface TailorStudioViewProps {
  profile: UserProfile;
  seed: TailorSeed | null;
  layoutMode: TailorLayout;
  onChangeLayout: (layout: TailorLayout) => Promise<void>;
  onSaveApplication: (
    appData: Partial<JobApplication> & { id?: string },
    status: ApplicationStatus
  ) => Promise<string>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const TailorStudioView: React.FC<TailorStudioViewProps> = ({
  profile,
  seed,
  layoutMode,
  onChangeLayout,
  onSaveApplication,
  onNotify,
}) => {
  const [applicationId, setApplicationId] = useState<string | undefined>(seed?.applicationId);
  const [company, setCompany] = useState(seed?.company ?? '');
  const [roleTitle, setRoleTitle] = useState(seed?.roleTitle ?? '');
  const [jobUrl, setJobUrl] = useState(seed?.jobUrl ?? '');
  const [jdText, setJdText] = useState(seed?.jdText ?? '');
  const [pageMode, setPageMode] = useState<1 | 2>(seed?.tailoredResume?.pageMode ?? 1);
  const [boostKeywords, setBoostKeywords] = useState<string[]>(
    seed?.tailoredResume?.boostedKeywords ?? []
  );
  const [boostPoints, setBoostPoints] = useState<string[]>(
    seed?.tailoredResume?.supportingPoints ?? []
  );
  const [newKeyword, setNewKeyword] = useState('');
  const [newPoint, setNewPoint] = useState('');
  const [newSkillText, setNewSkillText] = useState('');

  const [tailored, setTailored] = useState<TailoredResumeData | null>(
    seed?.tailoredResume ?? null
  );
  const [coverLetter, setCoverLetter] = useState(seed?.coverLetter ?? '');
  const [extracting, setExtracting] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [generatingCl, setGeneratingCl] = useState(false);
  const [savingApp, setSavingApp] = useState(false);
  const [copiedCl, setCopiedCl] = useState(false);

  // Navigation within Tailor Studio (for Tabbed, Guided, and Mobile views)
  const [activeTab, setActiveTab] = useState<'editor' | 'preview' | 'cover'>('editor');
  const [guidedStep, setGuidedStep] = useState<1 | 2 | 3>(1);
  const [previewKind, setPreviewKind] = useState<'sheet' | 'pdf'>('sheet');

  useEffect(() => {
    if (!seed) return;
    setApplicationId(seed.applicationId);
    setCompany(seed.company);
    setRoleTitle(seed.roleTitle);
    setJobUrl(seed.jobUrl);
    setJdText(seed.jdText);
    if (seed.tailoredResume) {
      setTailored(seed.tailoredResume);
      setPageMode(seed.tailoredResume.pageMode);
      setBoostKeywords(seed.tailoredResume.boostedKeywords || []);
      setBoostPoints(seed.tailoredResume.supportingPoints || []);
    } else {
      setTailored(null);
    }
    setCoverLetter(seed.coverLetter || '');
  }, [seed]);

  const compiledPdf = useMemo(() => {
    if (!tailored) return null;
    return compileAtsResumePdf(profile, { ...tailored, pageMode });
  }, [profile, tailored, pageMode]);

  useEffect(() => {
    return () => {
      if (compiledPdf?.blobUrl) {
        URL.revokeObjectURL(compiledPdf.blobUrl);
      }
    };
  }, [compiledPdf]);

  const handleExtractJd = async () => {
    if (!jobUrl.trim()) return;
    setExtracting(true);
    try {
      const data = await apiPostJson<{
        title: string;
        company: string;
        jdText: string;
      }>('/api/jobs/extract-jd', { url: jobUrl.trim() });
      setJdText(data.jdText);
      if (!roleTitle && data.title) setRoleTitle(data.title);
      if (!company && data.company) setCompany(data.company);
      onNotify('Extracted job description from URL.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to extract JD URL.', 'error');
    } finally {
      setExtracting(false);
    }
  };

  const handleOptimize = async (extraKeywords?: string[], extraPoints?: string[]) => {
    if (!jdText.trim()) {
      onNotify('Paste a Job Description or extract a Job URL first.', 'error');
      return;
    }
    setOptimizing(true);
    try {
      const data = await apiPostJson<{ tailored: TailoredResumeData }>(
        '/api/tailor/optimize',
        {
          profile,
          jdText,
          pageMode,
          targetRole: roleTitle,
          targetCompany: company,
          boostKeywords: extraKeywords ?? boostKeywords,
          boostPoints: extraPoints ?? boostPoints,
        }
      );
      setTailored(data.tailored);
      if (!roleTitle && data.tailored.targetRole) setRoleTitle(data.tailored.targetRole);
      if (!company && data.tailored.targetCompany) setCompany(data.tailored.targetCompany);
      if (layoutMode === 'guided') setGuidedStep(2);
      onNotify(`Tailored ${pageMode}-page ATS resume ready.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Optimization failed.', 'error');
    } finally {
      setOptimizing(false);
    }
  };

  const handleGenerateCoverLetter = async () => {
    if (!jdText.trim()) {
      onNotify('Paste a Job Description first.', 'error');
      return;
    }
    setGeneratingCl(true);
    try {
      const data = await apiPostJson<{ coverLetter: string }>(
        '/api/tailor/cover-letter',
        {
          profile,
          jdText,
          targetRole: roleTitle,
          targetCompany: company,
          tailoredSummary: tailored?.summary || profile.summary,
        }
      );
      setCoverLetter(data.coverLetter);
      setActiveTab('cover');
      if (layoutMode === 'guided') setGuidedStep(3);
      onNotify('Generated tailored cover letter.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cover letter generation failed.', 'error');
    } finally {
      setGeneratingCl(false);
    }
  };

  const triggerDownloadPdf = (blobUrl: string, filename: string) => {
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleDownloadResumePdf = () => {
    if (!compiledPdf) return;
    triggerDownloadPdf(compiledPdf.blobUrl, compiledPdf.filename);
    onNotify(`Downloaded ${compiledPdf.filename}`);
  };

  const handleDownloadCoverLetterPdf = () => {
    if (!coverLetter.trim()) return;
    const res = compileCoverLetterPdf(profile, company, roleTitle, coverLetter);
    triggerDownloadPdf(res.blobUrl, res.filename);
    setTimeout(() => URL.revokeObjectURL(res.blobUrl), 5000);
    onNotify(`Downloaded ${res.filename}`);
  };

  const handleSaveToTracker = async (status: ApplicationStatus) => {
    setSavingApp(true);
    try {
      const savedId = await onSaveApplication(
        {
          id: applicationId,
          company: company || 'Target Company',
          roleTitle: roleTitle || 'Target Role',
          jobUrl,
          location: seed?.location || profile.targetCountry,
          source: seed?.source || 'tailor-studio',
          fitScore: seed?.fitScore,
          fitSummary: seed?.fitSummary,
          jdText,
          tailoredResume: tailored ? { ...tailored, pageMode } : undefined,
          coverLetter,
          appliedAt: status === 'APPLIED' ? new Date().toISOString().slice(0, 10) : undefined,
        },
        status
      );
      setApplicationId(savedId);
      onNotify(`Saved to Tracker as ${status}.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save application.', 'error');
    } finally {
      setSavingApp(false);
    }
  };

  const toggleKeywordBoost = (kw: string) => {
    setBoostKeywords((prev) =>
      prev.includes(kw) ? prev.filter((k) => k !== kw) : [...prev, kw]
    );
  };

  const addCustomSkill = () => {
    const val = newSkillText.trim();
    if (!val || !tailored) return;
    const groups = [...tailored.skillGroups];
    if (groups.length === 0) {
      groups.push({ id: `tsg_${Date.now()}`, category: 'Core Skills', skills: [val] });
    } else {
      groups[0] = {
        ...groups[0],
        skills: groups[0].skills.includes(val) ? groups[0].skills : [...groups[0].skills, val],
      };
    }
    setTailored({ ...tailored, skillGroups: groups });
    setNewSkillText('');
  };

  const inputClass =
    'w-full rounded-lg border px-3 py-2 text-sm outline-none transition-colors';
  const inputStyle: React.CSSProperties = {
    backgroundColor: 'var(--ap-bg)',
    borderColor: 'var(--ap-border)',
    color: 'var(--ap-text)',
  };

  const renderJobInputCard = () => (
    <div
      className="rounded-2xl border p-5 space-y-4"
      style={{
        backgroundColor: 'var(--ap-surface)',
        borderColor: 'var(--ap-border)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-display text-base font-bold">1. Target Job & Page Length</h3>
        <div
          className="inline-flex rounded-lg border p-0.5"
          style={{
            backgroundColor: 'var(--ap-surface-muted)',
            borderColor: 'var(--ap-border)',
          }}
        >
          {([1, 2] as const).map((pm) => (
            <button
              key={pm}
              type="button"
              onClick={() => {
                setPageMode(pm);
                if (tailored) setTailored({ ...tailored, pageMode: pm });
              }}
              className="min-h-[36px] rounded-md px-3 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer"
              style={
                pageMode === pm
                  ? { backgroundColor: 'var(--ap-surface)', color: 'var(--ap-text)' }
                  : { color: 'var(--ap-text-muted)' }
              }
            >
              {pm} Page{pm > 1 ? 's' : ''}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <input
          type="text"
          placeholder="Company Name"
          value={company}
          onChange={(e) => setCompany(e.target.value)}
          className={inputClass}
          style={inputStyle}
        />
        <input
          type="text"
          placeholder="Role Title"
          value={roleTitle}
          onChange={(e) => setRoleTitle(e.target.value)}
          className={inputClass}
          style={inputStyle}
        />
      </div>

      <div className="flex gap-2">
        <input
          type="url"
          placeholder="Paste Job Posting URL (optional)..."
          value={jobUrl}
          onChange={(e) => setJobUrl(e.target.value)}
          className={inputClass}
          style={inputStyle}
        />
        <button
          type="button"
          disabled={extracting || !jobUrl.trim()}
          onClick={handleExtractJd}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          style={{
            borderColor: 'var(--ap-border)',
            backgroundColor: 'var(--ap-surface-muted)',
          }}
        >
          {extracting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
          <span>Fetch JD</span>
        </button>
      </div>

      <textarea
        rows={6}
        placeholder="Paste the full Job Description here..."
        value={jdText}
        onChange={(e) => setJdText(e.target.value)}
        className={inputClass}
        style={inputStyle}
      />

      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          disabled={optimizing || !jdText.trim()}
          onClick={() => handleOptimize()}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50"
          style={{
            backgroundColor: 'var(--ap-accent)',
            color: 'var(--ap-accent-fg)',
          }}
        >
          {optimizing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          <span>{tailored ? 'Re-Optimize Resume' : 'Optimize Resume'}</span>
        </button>

        <button
          type="button"
          disabled={generatingCl || !jdText.trim()}
          onClick={handleGenerateCoverLetter}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium cursor-pointer disabled:opacity-50"
          style={{
            borderColor: 'var(--ap-border)',
            backgroundColor: 'var(--ap-surface)',
          }}
        >
          {generatingCl ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
          <span>Cover Letter</span>
        </button>
      </div>
    </div>
  );

  const renderInlineEditor = () => {
    if (!tailored) {
      return (
        <div
          className="rounded-2xl border p-8 text-center text-sm"
          style={{
            backgroundColor: 'var(--ap-surface)',
            borderColor: 'var(--ap-border)',
            color: 'var(--ap-text-muted)',
          }}
        >
          Paste a Job Description or URL and tap <strong>Optimize Resume</strong> to tailor your summary, skills, experience bullets, and projects.
        </div>
      );
    }

    return (
      <div className="space-y-4">
        {/* Keyword & Supporting Point Boosters */}
        <div
          className="rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--ap-surface)',
            borderColor: 'var(--ap-border)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold">2. Boost Keywords & Supporting Points</h3>
            <button
              type="button"
              disabled={optimizing}
              onClick={() => handleOptimize(boostKeywords, boostPoints)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--ap-accent-soft)',
                color: 'var(--ap-accent-soft-text)',
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Apply Boosts</span>
            </button>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium" style={{ color: 'var(--ap-text-muted)' }}>
              Tap JD keywords to boost in the next optimization pass:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[...new Set([...tailored.missingKeywords, ...tailored.matchedKeywords, ...boostKeywords])].map(
                (kw) => {
                  const boosted = boostKeywords.includes(kw);
                  return (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => toggleKeywordBoost(kw)}
                      className="min-h-[32px] rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors"
                      style={
                        boosted
                          ? {
                              backgroundColor: 'var(--ap-accent)',
                              color: 'var(--ap-accent-fg)',
                              borderColor: 'var(--ap-accent)',
                            }
                          : {
                              backgroundColor: 'var(--ap-bg)',
                              color: 'var(--ap-text)',
                              borderColor: 'var(--ap-border)',
                            }
                      }
                    >
                      {boosted ? `★ ${kw}` : `+ ${kw}`}
                    </button>
                  );
                }
              )}
            </div>
            <div className="flex gap-2 pt-1">
              <input
                type="text"
                placeholder="Add custom keyword to boost..."
                value={newKeyword}
                onChange={(e) => setNewKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (newKeyword.trim()) {
                      setBoostKeywords((prev) => [...new Set([...prev, newKeyword.trim()])]);
                      setNewKeyword('');
                    }
                  }
                }}
                className={inputClass}
                style={inputStyle}
              />
              <button
                type="button"
                onClick={() => {
                  if (newKeyword.trim()) {
                    setBoostKeywords((prev) => [...new Set([...prev, newKeyword.trim()])]);
                    setNewKeyword('');
                  }
                }}
                className="min-h-[40px] rounded-lg border px-3 text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--ap-border)' }}
              >
                Add
              </button>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--ap-border)' }}>
            <div className="text-xs font-medium" style={{ color: 'var(--ap-text-muted)' }}>
              Supporting Points (woven into tailored bullets):
            </div>
            <div className="space-y-1.5">
              {boostPoints.map((pt, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={pt}
                    onChange={(e) => {
                      const next = [...boostPoints];
                      next[idx] = e.target.value;
                      setBoostPoints(next);
                    }}
                    className={inputClass}
                    style={inputStyle}
                  />
                  <button
                    type="button"
                    onClick={() => setBoostPoints(boostPoints.filter((_, i) => i !== idx))}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-red-500 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Add supporting point (e.g. Led migration to Kubernetes cutting latency 35%)"
                  value={newPoint}
                  onChange={(e) => setNewPoint(e.target.value)}
                  className={inputClass}
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (newPoint.trim()) {
                      setBoostPoints([...boostPoints, newPoint.trim()]);
                      setNewPoint('');
                    }
                  }}
                  className="min-h-[40px] rounded-lg border px-3 text-xs font-semibold cursor-pointer"
                  style={{ borderColor: 'var(--ap-border)' }}
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Inline Summary & Skills Editor */}
        <div
          className="rounded-2xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--ap-surface)',
            borderColor: 'var(--ap-border)',
          }}
        >
          <h3 className="font-display text-base font-bold">3. Inline Resume Editor</h3>
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
              Tailored Summary
            </label>
            <textarea
              rows={3}
              value={tailored.summary}
              onChange={(e) => setTailored({ ...tailored, summary: e.target.value })}
              className={inputClass}
              style={inputStyle}
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium" style={{ color: 'var(--ap-text-muted)' }}>
              Tailored Skills
            </label>
            {tailored.skillGroups.map((sg, sIdx) => (
              <div key={sg.id} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={sg.category}
                  onChange={(e) => {
                    const next = [...tailored.skillGroups];
                    next[sIdx] = { ...sg, category: e.target.value };
                    setTailored({ ...tailored, skillGroups: next });
                  }}
                  className="sm:w-40 rounded-lg border px-3 py-2 text-xs font-semibold outline-none"
                  style={inputStyle}
                />
                <input
                  type="text"
                  value={sg.skills.join(', ')}
                  onChange={(e) => {
                    const next = [...tailored.skillGroups];
                    next[sIdx] = {
                      ...sg,
                      skills: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    };
                    setTailored({ ...tailored, skillGroups: next });
                  }}
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
            ))}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Quick-add skill to first group..."
                value={newSkillText}
                onChange={(e) => setNewSkillText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomSkill();
                  }
                }}
                className={inputClass}
                style={inputStyle}
              />
              <button
                type="button"
                onClick={addCustomSkill}
                className="min-h-[40px] rounded-lg border px-3 text-xs font-semibold cursor-pointer"
                style={{ borderColor: 'var(--ap-border)' }}
              >
                + Skill
              </button>
            </div>
          </div>

          {/* Inline Experience Bullets */}
          <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--ap-border)' }}>
            <div className="text-xs font-medium" style={{ color: 'var(--ap-text-muted)' }}>
              Experience Bullets (toggle or edit inline)
            </div>
            {tailored.experience.map((exp, eIdx) => (
              <div
                key={exp.id}
                className="rounded-xl border p-3.5 space-y-2.5"
                style={{ borderColor: 'var(--ap-border)', backgroundColor: 'var(--ap-bg)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exp.included}
                      onChange={(e) => {
                        const next = [...tailored.experience];
                        next[eIdx] = { ...exp, included: e.target.checked };
                        setTailored({ ...tailored, experience: next });
                      }}
                      className="h-4 w-4 accent-blue-600"
                    />
                    <span>
                      {exp.role} — {exp.company}
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...tailored.experience];
                      next[eIdx] = {
                        ...exp,
                        bullets: [
                          ...exp.bullets,
                          { id: `tb_${Date.now()}`, text: '', included: true },
                        ],
                      };
                      setTailored({ ...tailored, experience: next });
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
                    style={{ color: 'var(--ap-accent)' }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Bullet</span>
                  </button>
                </div>

                {exp.included &&
                  exp.bullets.map((b, bIdx) => (
                    <div key={b.id} className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={b.included}
                        onChange={(e) => {
                          const next = [...tailored.experience];
                          const bullets = [...exp.bullets];
                          bullets[bIdx] = { ...b, included: e.target.checked };
                          next[eIdx] = { ...exp, bullets };
                          setTailored({ ...tailored, experience: next });
                        }}
                        className="mt-2.5 h-4 w-4 accent-blue-600 shrink-0"
                      />
                      <textarea
                        rows={2}
                        value={b.text}
                        onChange={(e) => {
                          const next = [...tailored.experience];
                          const bullets = [...exp.bullets];
                          bullets[bIdx] = { ...b, text: e.target.value };
                          next[eIdx] = { ...exp, bullets };
                          setTailored({ ...tailored, experience: next });
                        }}
                        className={inputClass}
                        style={inputStyle}
                      />
                    </div>
                  ))}
              </div>
            ))}
          </div>

          {/* Inline Projects */}
          {tailored.projects.length > 0 && (
            <div className="space-y-3 pt-2 border-t" style={{ borderColor: 'var(--ap-border)' }}>
              <div className="text-xs font-medium" style={{ color: 'var(--ap-text-muted)' }}>
                Projects (toggle or edit inline)
              </div>
              {tailored.projects.map((proj, pIdx) => (
                <div
                  key={proj.id}
                  className="rounded-xl border p-3.5 space-y-2.5"
                  style={{ borderColor: 'var(--ap-border)', backgroundColor: 'var(--ap-bg)' }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={proj.included}
                        onChange={(e) => {
                          const next = [...tailored.projects];
                          next[pIdx] = { ...proj, included: e.target.checked };
                          setTailored({ ...tailored, projects: next });
                        }}
                        className="h-4 w-4 accent-blue-600"
                      />
                      <span>{proj.name}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...tailored.projects];
                        next[pIdx] = {
                          ...proj,
                          bullets: [
                            ...proj.bullets,
                            { id: `tpb_${Date.now()}`, text: '', included: true },
                          ],
                        };
                        setTailored({ ...tailored, projects: next });
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold cursor-pointer"
                      style={{ color: 'var(--ap-accent)' }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Bullet</span>
                    </button>
                  </div>

                  {proj.included &&
                    proj.bullets.map((b, bIdx) => (
                      <div key={b.id} className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={b.included}
                          onChange={(e) => {
                            const next = [...tailored.projects];
                            const bullets = [...proj.bullets];
                            bullets[bIdx] = { ...b, included: e.target.checked };
                            next[pIdx] = { ...proj, bullets };
                            setTailored({ ...tailored, projects: next });
                          }}
                          className="mt-2.5 h-4 w-4 accent-blue-600 shrink-0"
                        />
                        <textarea
                          rows={2}
                          value={b.text}
                          onChange={(e) => {
                            const next = [...tailored.projects];
                            const bullets = [...proj.bullets];
                            bullets[bIdx] = { ...b, text: e.target.value };
                            next[pIdx] = { ...proj, bullets };
                            setTailored({ ...tailored, projects: next });
                          }}
                          className={inputClass}
                          style={inputStyle}
                        />
                      </div>
                    ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderAtsPreview = () => (
    <div
      className="rounded-2xl border p-4 sm:p-5 space-y-4"
      style={{
        backgroundColor: 'var(--ap-surface)',
        borderColor: 'var(--ap-border)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-bold">Single-Column ATS Preview</h3>
          {compiledPdf && (
            <p className="font-mono tabular-nums text-xs" style={{ color: 'var(--ap-text-muted)' }}>
              Compiled {compiledPdf.pageCount} page{compiledPdf.pageCount > 1 ? 's' : ''} · Target {pageMode} page{pageMode > 1 ? 's' : ''}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg border p-0.5"
            style={{
              backgroundColor: 'var(--ap-surface-muted)',
              borderColor: 'var(--ap-border)',
            }}
          >
            <button
              type="button"
              onClick={() => setPreviewKind('sheet')}
              className="min-h-[34px] rounded-md px-2.5 text-xs font-medium cursor-pointer"
              style={
                previewKind === 'sheet'
                  ? { backgroundColor: 'var(--ap-surface)', color: 'var(--ap-text)' }
                  : { color: 'var(--ap-text-muted)' }
              }
            >
              Sheet
            </button>
            <button
              type="button"
              onClick={() => setPreviewKind('pdf')}
              className="min-h-[34px] rounded-md px-2.5 text-xs font-medium cursor-pointer"
              style={
                previewKind === 'pdf'
                  ? { backgroundColor: 'var(--ap-surface)', color: 'var(--ap-text)' }
                  : { color: 'var(--ap-text-muted)' }
              }
            >
              PDF File
            </button>
          </div>

          <button
            type="button"
            disabled={!compiledPdf}
            onClick={handleDownloadResumePdf}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--ap-accent)',
              color: 'var(--ap-accent-fg)',
            }}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PDF</span>
          </button>
        </div>
      </div>

      {!tailored ? (
        <div
          className="rounded-xl border p-8 text-center text-sm"
          style={{ borderColor: 'var(--ap-border)', color: 'var(--ap-text-muted)' }}
        >
          Run Optimize Resume to compile your live single-column ATS resume PDF.
        </div>
      ) : previewKind === 'pdf' && compiledPdf ? (
        <iframe
          title="Compiled ATS Resume PDF"
          src={compiledPdf.blobUrl}
          className="w-full h-[640px] rounded-xl border bg-white"
          style={{ borderColor: 'var(--ap-border)' }}
        />
      ) : (
        <div className="rounded-xl border border-slate-300 bg-white text-slate-900 p-6 sm:p-8 shadow-sm space-y-4 text-[13px] leading-relaxed">
          <header className="border-b border-slate-300 pb-3">
            <h4 className="text-xl font-bold tracking-tight text-slate-900">
              {profile.fullName || 'Candidate Name'}
            </h4>
            <p className="mt-1 text-xs text-slate-600">
              {[profile.location, profile.phone, profile.email, profile.linkedinUrl, profile.portfolioUrl]
                .filter(Boolean)
                .join('  |  ')}
            </p>
          </header>

          {tailored.summary && (
            <section>
              <h5 className="text-xs font-bold tracking-wider text-slate-900 border-b border-slate-200 pb-0.5 mb-1.5">
                SUMMARY
              </h5>
              <p className="text-slate-800">{tailored.summary}</p>
            </section>
          )}

          {tailored.skillGroups.length > 0 && (
            <section>
              <h5 className="text-xs font-bold tracking-wider text-slate-900 border-b border-slate-200 pb-0.5 mb-1.5">
                SKILLS
              </h5>
              <div className="space-y-1">
                {tailored.skillGroups.map((sg) => (
                  <p key={sg.id} className="text-slate-800">
                    <span className="font-semibold">{sg.category}:</span> {sg.skills.join(', ')}
                  </p>
                ))}
              </div>
            </section>
          )}

          {tailored.experience.some((e) => e.included) && (
            <section className="space-y-2.5">
              <h5 className="text-xs font-bold tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                EXPERIENCE
              </h5>
              {tailored.experience
                .filter((e) => e.included)
                .map((exp) => (
                  <div key={exp.id}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {exp.role} — {exp.company}
                      </span>
                      <span className="text-xs text-slate-600">
                        {[exp.location, exp.dates].filter(Boolean).join(' · ')}
                      </span>
                    </div>
                    <ul className="mt-1 list-disc pl-5 space-y-0.5 text-slate-800">
                      {exp.bullets
                        .filter((b) => b.included && b.text.trim())
                        .map((b) => (
                          <li key={b.id}>{b.text}</li>
                        ))}
                    </ul>
                  </div>
                ))}
            </section>
          )}

          {tailored.projects.some((p) => p.included) && (
            <section className="space-y-2">
              <h5 className="text-xs font-bold tracking-wider text-slate-900 border-b border-slate-200 pb-0.5">
                PROJECTS
              </h5>
              {tailored.projects
                .filter((p) => p.included)
                .map((proj) => (
                  <div key={proj.id}>
                    <div className="font-bold text-slate-900">
                      {proj.name}
                      {proj.techStack ? ` (${proj.techStack})` : ''}
                    </div>
                    <ul className="mt-0.5 list-disc pl-5 space-y-0.5 text-slate-800">
                      {proj.bullets
                        .filter((b) => b.included && b.text.trim())
                        .map((b) => (
                          <li key={b.id}>{b.text}</li>
                        ))}
                    </ul>
                  </div>
                ))}
            </section>
          )}

          {profile.education.length > 0 && (
            <section>
              <h5 className="text-xs font-bold tracking-wider text-slate-900 border-b border-slate-200 pb-0.5 mb-1.5">
                EDUCATION
              </h5>
              <div className="space-y-1">
                {profile.education.map((edu) => (
                  <p key={edu.id} className="text-slate-800">
                    {[edu.degree, edu.institution, edu.dates, edu.gpa ? `GPA: ${edu.gpa}` : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );

  const renderCoverLetterCard = () => (
    <div
      className="rounded-2xl border p-5 space-y-3"
      style={{
        backgroundColor: 'var(--ap-surface)',
        borderColor: 'var(--ap-border)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold">Tailored Cover Letter</h3>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={generatingCl || !jdText.trim()}
            onClick={handleGenerateCoverLetter}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer disabled:opacity-50"
            style={{ borderColor: 'var(--ap-border)' }}
          >
            {generatingCl ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            <span>{coverLetter ? 'Regenerate' : 'Generate'}</span>
          </button>

          {coverLetter.trim() && (
            <>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(coverLetter);
                  setCopiedCl(true);
                  setTimeout(() => setCopiedCl(false), 1800);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer"
                style={{ borderColor: 'var(--ap-border)' }}
              >
                {copiedCl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCl ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadCoverLetterPdf}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer"
                style={{ borderColor: 'var(--ap-border)' }}
              >
                <Download className="h-3.5 w-3.5" />
                <span>PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      <textarea
        rows={8}
        value={coverLetter}
        onChange={(e) => setCoverLetter(e.target.value)}
        placeholder="Click Generate to craft a tailored cover letter for this role..."
        className={inputClass}
        style={inputStyle}
      />
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Studio Toolbar: Layout Switcher + Tracker Save Actions */}
      <div
        className="rounded-2xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        style={{
          backgroundColor: 'var(--ap-surface)',
          borderColor: 'var(--ap-border)',
        }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-display text-lg font-bold tracking-tight">Tailor Studio</h2>
          <div
            className="hidden lg:inline-flex items-center rounded-lg border p-0.5"
            style={{
              backgroundColor: 'var(--ap-surface-muted)',
              borderColor: 'var(--ap-border)',
            }}
          >
            {(
              [
                { id: 'side-by-side', label: 'Side-by-Side' },
                { id: 'tabbed', label: 'Tabbed' },
                { id: 'guided', label: 'Guided Wizard' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => onChangeLayout(mode.id)}
                className="min-h-[34px] rounded-md px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer"
                style={
                  layoutMode === mode.id
                    ? { backgroundColor: 'var(--ap-surface)', color: 'var(--ap-text)' }
                    : { color: 'var(--ap-text-muted)' }
                }
              >
                {mode.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={savingApp || (!roleTitle && !company)}
            onClick={() => handleSaveToTracker('TAILORED')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              borderColor: 'var(--ap-border)',
              backgroundColor: 'var(--ap-surface-muted)',
            }}
          >
            <Save className="h-3.5 w-3.5" />
            <span>Save as Tailored</span>
          </button>

          <button
            type="button"
            disabled={savingApp || (!roleTitle && !company)}
            onClick={() => handleSaveToTracker('APPLIED')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--ap-accent)',
              color: 'var(--ap-accent-fg)',
            }}
          >
            <Check className="h-3.5 w-3.5" />
            <span>Mark Applied</span>
          </button>
        </div>
      </div>

      {/* Mobile View Switcher (< lg always uses clean tabs for thumb ergonomics) */}
      <div
        className="flex lg:hidden items-center gap-1 rounded-xl border p-1"
        style={{
          backgroundColor: 'var(--ap-surface-muted)',
          borderColor: 'var(--ap-border)',
        }}
      >
        {(
          [
            { id: 'editor', label: 'JD & Edit' },
            { id: 'preview', label: 'ATS PDF' },
            { id: 'cover', label: 'Cover Letter' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className="min-h-[40px] flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer"
            style={
              activeTab === tab.id
                ? { backgroundColor: 'var(--ap-surface)', color: 'var(--ap-text)' }
                : { color: 'var(--ap-text-muted)' }
            }
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Mobile Content */}
      <div className="lg:hidden space-y-4">
        {activeTab === 'editor' && (
          <>
            {renderJobInputCard()}
            {renderInlineEditor()}
          </>
        )}
        {activeTab === 'preview' && renderAtsPreview()}
        {activeTab === 'cover' && renderCoverLetterCard()}
      </div>

      {/* Desktop Layouts */}
      <div className="hidden lg:block">
        {layoutMode === 'side-by-side' && (
          <div className="grid grid-cols-12 gap-6 items-start">
            <div className="col-span-6 space-y-5">
              {renderJobInputCard()}
              {renderInlineEditor()}
            </div>
            <div className="col-span-6 space-y-5 sticky top-20">
              {renderAtsPreview()}
              {renderCoverLetterCard()}
            </div>
          </div>
        )}

        {layoutMode === 'tabbed' && (
          <div className="space-y-5">
            <div
              className="inline-flex items-center gap-1 rounded-xl border p-1"
              style={{
                backgroundColor: 'var(--ap-surface-muted)',
                borderColor: 'var(--ap-border)',
              }}
            >
              {(
                [
                  { id: 'editor', label: '1. JD & Inline Optimizer' },
                  { id: 'preview', label: '2. ATS PDF Preview & Download' },
                  { id: 'cover', label: '3. Cover Letter Studio' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className="min-h-[40px] rounded-lg px-4 py-1.5 text-xs font-semibold cursor-pointer"
                  style={
                    activeTab === t.id
                      ? { backgroundColor: 'var(--ap-surface)', color: 'var(--ap-text)' }
                      : { color: 'var(--ap-text-muted)' }
                  }
                >
                  {t.label}
                </button>
              ))}
            </div>
            {activeTab === 'editor' && (
              <div className="space-y-5">
                {renderJobInputCard()}
                {renderInlineEditor()}
              </div>
            )}
            {activeTab === 'preview' && renderAtsPreview()}
            {activeTab === 'cover' && renderCoverLetterCard()}
          </div>
        )}

        {layoutMode === 'guided' && (
          <div className="space-y-5">
            <div
              className="grid grid-cols-3 gap-2 rounded-xl border p-1"
              style={{
                backgroundColor: 'var(--ap-surface-muted)',
                borderColor: 'var(--ap-border)',
              }}
            >
              {[
                { step: 1 as const, label: 'Step 1 · Job & Page Length' },
                { step: 2 as const, label: 'Step 2 · Boost & Edit Inline' },
                { step: 3 as const, label: 'Step 3 · ATS PDF & Cover Letter' },
              ].map((s) => (
                <button
                  key={s.step}
                  type="button"
                  onClick={() => setGuidedStep(s.step)}
                  className="min-h-[42px] rounded-lg px-4 py-2 text-xs font-semibold cursor-pointer"
                  style={
                    guidedStep === s.step
                      ? { backgroundColor: 'var(--ap-surface)', color: 'var(--ap-text)' }
                      : { color: 'var(--ap-text-muted)' }
                  }
                >
                  {s.label}
                </button>
              ))}
            </div>

            {guidedStep === 1 && renderJobInputCard()}
            {guidedStep === 2 && (
              <div className="space-y-4">
                {renderInlineEditor()}
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setGuidedStep(3)}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold cursor-pointer"
                    style={{
                      backgroundColor: 'var(--ap-accent)',
                      color: 'var(--ap-accent-fg)',
                    }}
                  >
                    <Eye className="h-4 w-4" />
                    <span>Continue to ATS PDF & Cover Letter</span>
                  </button>
                </div>
              </div>
            )}
            {guidedStep === 3 && (
              <div className="grid grid-cols-12 gap-6 items-start">
                <div className="col-span-7">{renderAtsPreview()}</div>
                <div className="col-span-5">{renderCoverLetterCard()}</div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
