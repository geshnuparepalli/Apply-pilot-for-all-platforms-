import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileUp,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiPostForm, apiPostJson } from '../lib/api';
import type {
  EducationItem,
  ExperienceItem,
  FaqItem,
  ProjectItem,
  SkillGroup,
  UserProfile,
} from '../types';

interface MasterProfileViewProps {
  profile: UserProfile;
  saving: boolean;
  onSaveProfile: (updated: UserProfile) => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'error') => void;
}

export const MasterProfileView: React.FC<MasterProfileViewProps> = ({
  profile,
  saving,
  onSaveProfile,
  onNotify,
}) => {
  const [draft, setDraft] = useState<UserProfile>(profile);
  const [newRole, setNewRole] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [copiedFaqId, setCopiedFaqId] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<
    'basics' | 'experience' | 'projects' | 'skills' | 'faqs'
  >('basics');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Keep draft synchronized when external Firestore snapshot updates on initial load
  React.useEffect(() => {
    setDraft(profile);
  }, [profile]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const { profile: parsed } = await apiPostForm<{ profile: Partial<UserProfile> }>(
        '/api/profile/parse',
        formData
      );
      const merged: UserProfile = {
        ...draft,
        fullName: parsed.fullName || draft.fullName,
        email: parsed.email || draft.email,
        phone: parsed.phone || draft.phone,
        location: parsed.location || draft.location,
        linkedinUrl: parsed.linkedinUrl || draft.linkedinUrl,
        portfolioUrl: parsed.portfolioUrl || draft.portfolioUrl,
        summary: parsed.summary || draft.summary,
        targetRoles: parsed.targetRoles?.length ? parsed.targetRoles : draft.targetRoles,
        targetCountry: parsed.targetCountry || draft.targetCountry,
        experience: parsed.experience?.length ? parsed.experience : draft.experience,
        projects: parsed.projects?.length ? parsed.projects : draft.projects,
        skillGroups: parsed.skillGroups?.length ? parsed.skillGroups : draft.skillGroups,
        education: parsed.education?.length ? parsed.education : draft.education,
        faqs: parsed.faqs?.length ? parsed.faqs : draft.faqs,
        rawResumeText: parsed.rawResumeText || draft.rawResumeText,
      };
      setDraft(merged);
      await onSaveProfile(merged);
      onNotify(`Parsed ${file.name} and saved Master Profile.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to parse resume file.', 'error');
    } finally {
      setParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleParseText = async () => {
    if (!pasteText.trim()) return;
    setParsing(true);
    try {
      const { profile: parsed } = await apiPostJson<{ profile: Partial<UserProfile> }>(
        '/api/profile/parse',
        { text: pasteText }
      );
      const merged: UserProfile = {
        ...draft,
        fullName: parsed.fullName || draft.fullName,
        email: parsed.email || draft.email,
        phone: parsed.phone || draft.phone,
        location: parsed.location || draft.location,
        linkedinUrl: parsed.linkedinUrl || draft.linkedinUrl,
        portfolioUrl: parsed.portfolioUrl || draft.portfolioUrl,
        summary: parsed.summary || draft.summary,
        targetRoles: parsed.targetRoles?.length ? parsed.targetRoles : draft.targetRoles,
        targetCountry: parsed.targetCountry || draft.targetCountry,
        experience: parsed.experience?.length ? parsed.experience : draft.experience,
        projects: parsed.projects?.length ? parsed.projects : draft.projects,
        skillGroups: parsed.skillGroups?.length ? parsed.skillGroups : draft.skillGroups,
        education: parsed.education?.length ? parsed.education : draft.education,
        faqs: parsed.faqs?.length ? parsed.faqs : draft.faqs,
        rawResumeText: pasteText.slice(0, 45000),
      };
      setDraft(merged);
      await onSaveProfile(merged);
      setShowPasteBox(false);
      setPasteText('');
      onNotify('Parsed resume text and saved Master Profile.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to parse pasted text.', 'error');
    } finally {
      setParsing(false);
    }
  };

  const addRole = () => {
    const val = newRole.trim();
    if (!val || draft.targetRoles.includes(val)) return;
    setDraft({ ...draft, targetRoles: [...draft.targetRoles, val] });
    setNewRole('');
  };

  const removeRole = (role: string) => {
    setDraft({
      ...draft,
      targetRoles: draft.targetRoles.filter((r) => r !== role),
    });
  };

  const copyFaq = async (faq: FaqItem) => {
    try {
      await navigator.clipboard.writeText(faq.answer);
      setCopiedFaqId(faq.id);
      setTimeout(() => setCopiedFaqId(null), 1800);
    } catch {
      onNotify('Clipboard access denied by browser.', 'error');
    }
  };

  const addExperience = () => {
    const item: ExperienceItem = {
      id: `exp_${Date.now()}`,
      company: '',
      role: '',
      dates: '',
      location: '',
      bullets: [''],
    };
    setDraft({ ...draft, experience: [item, ...draft.experience] });
  };

  const addProject = () => {
    const item: ProjectItem = {
      id: `proj_${Date.now()}`,
      name: '',
      techStack: '',
      link: '',
      bullets: [''],
    };
    setDraft({ ...draft, projects: [item, ...draft.projects] });
  };

  const addSkillGroup = () => {
    const item: SkillGroup = {
      id: `sg_${Date.now()}`,
      category: 'Core Stack',
      skills: [],
    };
    setDraft({ ...draft, skillGroups: [...draft.skillGroups, item] });
  };

  const addEducation = () => {
    const item: EducationItem = {
      id: `edu_${Date.now()}`,
      institution: '',
      degree: '',
      dates: '',
      gpa: '',
    };
    setDraft({ ...draft, education: [...draft.education, item] });
  };

  const addFaq = () => {
    const item: FaqItem = {
      id: `faq_${Date.now()}`,
      question: 'Work Authorization',
      answer: '',
    };
    setDraft({ ...draft, faqs: [...draft.faqs, item] });
  };

  const inputClass =
    'w-full rounded-lg border px-3 py-2.5 text-sm outline-none transition-colors focus:ring-2';
  const inputStyle: React.CSSProperties = {
    backgroundColor: 'var(--ap-bg)',
    borderColor: 'var(--ap-border)',
    color: 'var(--ap-text)',
  };

  return (
    <div className="space-y-6">
      {/* Top Ingestion & Save Bar */}
      <div
        className="rounded-2xl border p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
        style={{
          backgroundColor: 'var(--ap-surface)',
          borderColor: 'var(--ap-border)',
        }}
      >
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight">
            Master Resume & Quick-Copy Profile
          </h2>
          <p className="mt-1 text-sm" style={{ color: 'var(--ap-text-muted)' }}>
            Upload PDF, Word (.docx), TXT, RTF, or Markdown to extract structured sections with Gemini.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.rtf,.md"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={parsing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            style={{
              borderColor: 'var(--ap-border)',
              backgroundColor: 'var(--ap-surface-muted)',
              color: 'var(--ap-text)',
            }}
          >
            {parsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
            <span>Upload Resume</span>
          </button>

          <button
            type="button"
            disabled={parsing}
            onClick={() => setShowPasteBox((v) => !v)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            style={{
              borderColor: 'var(--ap-border)',
              backgroundColor: 'var(--ap-surface)',
              color: 'var(--ap-text)',
            }}
          >
            <Sparkles className="h-4 w-4" />
            <span>Paste Text</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => onSaveProfile(draft)}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-5 py-2 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            style={{
              backgroundColor: 'var(--ap-accent)',
              color: 'var(--ap-accent-fg)',
            }}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            <span>Save Profile</span>
          </button>
        </div>
      </div>

      {showPasteBox && (
        <div
          className="rounded-2xl border p-5 space-y-3"
          style={{
            backgroundColor: 'var(--ap-surface)',
            borderColor: 'var(--ap-border)',
          }}
        >
          <label className="block text-sm font-semibold">Paste Raw Resume Text</label>
          <textarea
            rows={6}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Paste your full resume content here..."
            className={inputClass}
            style={inputStyle}
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPasteBox(false)}
              className="min-h-[40px] rounded-lg border px-4 py-2 text-sm font-medium cursor-pointer"
              style={{ borderColor: 'var(--ap-border)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={parsing || !pasteText.trim()}
              onClick={handleParseText}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--ap-accent)',
                color: 'var(--ap-accent-fg)',
              }}
            >
              {parsing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              <span>Parse with Gemini</span>
            </button>
          </div>
        </div>
      )}

      {/* Sub-Section Segmented Tabs */}
      <div
        className="flex items-center gap-1 overflow-x-auto rounded-xl border p-1"
        style={{
          backgroundColor: 'var(--ap-surface-muted)',
          borderColor: 'var(--ap-border)',
        }}
      >
        {(
          [
            { id: 'basics', label: 'Basics & Targets' },
            { id: 'experience', label: `Experience (${draft.experience.length})` },
            { id: 'projects', label: `Projects (${draft.projects.length})` },
            { id: 'skills', label: `Skills & Edu (${draft.skillGroups.length})` },
            { id: 'faqs', label: `Quick-Copy FAQs (${draft.faqs.length})` },
          ] as const
        ).map((tab) => {
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className="min-h-[40px] flex-1 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              style={
                active
                  ? {
                      backgroundColor: 'var(--ap-surface)',
                      color: 'var(--ap-text)',
                    }
                  : { color: 'var(--ap-text-muted)' }
              }
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* SECTION 1: BASICS & TARGETS */}
      {activeSection === 'basics' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div
            className="lg:col-span-7 rounded-2xl border p-5 space-y-4"
            style={{
              backgroundColor: 'var(--ap-surface)',
              borderColor: 'var(--ap-border)',
            }}
          >
            <h3 className="font-display text-base font-bold">Identity & Contact</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
                  Full Name
                </label>
                <input
                  type="text"
                  value={draft.fullName}
                  onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
                  Email
                </label>
                <input
                  type="email"
                  value={draft.email || ''}
                  onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
                  Phone
                </label>
                <input
                  type="text"
                  value={draft.phone || ''}
                  onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
                  Current Location
                </label>
                <input
                  type="text"
                  value={draft.location || ''}
                  onChange={(e) => setDraft({ ...draft, location: e.target.value })}
                  placeholder="San Francisco, CA"
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
                  LinkedIn URL
                </label>
                <input
                  type="url"
                  value={draft.linkedinUrl || ''}
                  onChange={(e) => setDraft({ ...draft, linkedinUrl: e.target.value })}
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
                  Portfolio / GitHub URL
                </label>
                <input
                  type="url"
                  value={draft.portfolioUrl || ''}
                  onChange={(e) => setDraft({ ...draft, portfolioUrl: e.target.value })}
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
                Base Professional Summary
              </label>
              <textarea
                rows={4}
                value={draft.summary}
                onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
                placeholder="Concise summary of your experience, core domains, and measurable outcomes..."
                className={inputClass}
                style={inputStyle}
              />
            </div>
          </div>

          <div
            className="lg:col-span-5 rounded-2xl border p-5 space-y-5"
            style={{
              backgroundColor: 'var(--ap-surface)',
              borderColor: 'var(--ap-border)',
            }}
          >
            <div>
              <h3 className="font-display text-base font-bold">Job Discovery Targets</h3>
              <p className="mt-1 text-xs" style={{ color: 'var(--ap-text-muted)' }}>
                Job Discovery strictly filters scraped openings to these roles and country.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
                Target Country
              </label>
              <input
                type="text"
                value={draft.targetCountry}
                onChange={(e) => setDraft({ ...draft, targetCountry: e.target.value })}
                placeholder="United States"
                className={inputClass}
                style={inputStyle}
              />
            </div>

            <label className="flex items-center justify-between gap-3 rounded-xl border p-3.5 cursor-pointer" style={{ borderColor: 'var(--ap-border)' }}>
              <div>
                <div className="text-sm font-medium">Remote Only Filter</div>
                <div className="text-xs" style={{ color: 'var(--ap-text-muted)' }}>
                  Restrict job discovery results to remote roles
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.remoteOnly}
                onChange={(e) => setDraft({ ...draft, remoteOnly: e.target.checked })}
                className="h-5 w-5 accent-blue-600 cursor-pointer"
              />
            </label>

            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--ap-text-muted)' }}>
                Target Roles ({draft.targetRoles.length}/25)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addRole();
                    }
                  }}
                  placeholder="e.g. Senior Frontend Engineer"
                  className={inputClass}
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={addRole}
                  className="min-h-[44px] min-w-[44px] rounded-lg px-3.5 text-sm font-medium shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--ap-accent)',
                    color: 'var(--ap-accent-fg)',
                  }}
                >
                  Add
                </button>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {draft.targetRoles.map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => removeRole(role)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer hover:opacity-80"
                    style={{
                      borderColor: 'var(--ap-border)',
                      backgroundColor: 'var(--ap-surface-muted)',
                      color: 'var(--ap-text)',
                    }}
                    title="Click to remove role"
                  >
                    <span>{role}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
                {draft.targetRoles.length === 0 && (
                  <p className="text-xs" style={{ color: 'var(--ap-text-muted)' }}>
                    No target roles yet. Add at least one role to enable Job Discovery.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: EXPERIENCE */}
      {activeSection === 'experience' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold">Work Experience</h3>
            <button
              type="button"
              onClick={addExperience}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
              style={{
                borderColor: 'var(--ap-border)',
                backgroundColor: 'var(--ap-surface)',
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Add Role</span>
            </button>
          </div>

          {draft.experience.map((exp, idx) => (
            <div
              key={exp.id}
              className="rounded-2xl border p-5 space-y-4"
              style={{
                backgroundColor: 'var(--ap-surface)',
                borderColor: 'var(--ap-border)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="grid flex-1 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <input
                    type="text"
                    placeholder="Role Title"
                    value={exp.role}
                    onChange={(e) => {
                      const next = [...draft.experience];
                      next[idx] = { ...exp, role: e.target.value };
                      setDraft({ ...draft, experience: next });
                    }}
                    className={inputClass}
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Company"
                    value={exp.company}
                    onChange={(e) => {
                      const next = [...draft.experience];
                      next[idx] = { ...exp, company: e.target.value };
                      setDraft({ ...draft, experience: next });
                    }}
                    className={inputClass}
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Dates (e.g. 2022 - Present)"
                    value={exp.dates}
                    onChange={(e) => {
                      const next = [...draft.experience];
                      next[idx] = { ...exp, dates: e.target.value };
                      setDraft({ ...draft, experience: next });
                    }}
                    className={inputClass}
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Location"
                    value={exp.location}
                    onChange={(e) => {
                      const next = [...draft.experience];
                      next[idx] = { ...exp, location: e.target.value };
                      setDraft({ ...draft, experience: next });
                    }}
                    className={inputClass}
                    style={inputStyle}
                  />
                </div>
                <button
                  type="button"
                  aria-label="Delete experience"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      experience: draft.experience.filter((item) => item.id !== exp.id),
                    })
                  }
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border text-red-500 cursor-pointer"
                  style={{ borderColor: 'var(--ap-border)' }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium" style={{ color: 'var(--ap-text-muted)' }}>
                    Impact Bullets
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...draft.experience];
                      next[idx] = { ...exp, bullets: [...exp.bullets, ''] };
                      setDraft({ ...draft, experience: next });
                    }}
                    className="text-xs font-semibold cursor-pointer"
                    style={{ color: 'var(--ap-accent)' }}
                  >
                    + Add Bullet
                  </button>
                </div>
                {exp.bullets.map((bullet, bIdx) => (
                  <div key={bIdx} className="flex items-start gap-2">
                    <textarea
                      rows={2}
                      value={bullet}
                      onChange={(e) => {
                        const next = [...draft.experience];
                        const nextBullets = [...exp.bullets];
                        nextBullets[bIdx] = e.target.value;
                        next[idx] = { ...exp, bullets: nextBullets };
                        setDraft({ ...draft, experience: next });
                      }}
                      className={inputClass}
                      style={inputStyle}
                    />
                    <button
                      type="button"
                      aria-label="Remove bullet"
                      onClick={() => {
                        const next = [...draft.experience];
                        next[idx] = {
                          ...exp,
                          bullets: exp.bullets.filter((_, i) => i !== bIdx),
                        };
                        setDraft({ ...draft, experience: next });
                      }}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-xs cursor-pointer"
                      style={{ color: 'var(--ap-text-muted)' }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {draft.experience.length === 0 && (
            <div
              className="rounded-2xl border p-8 text-center text-sm"
              style={{
                backgroundColor: 'var(--ap-surface)',
                borderColor: 'var(--ap-border)',
                color: 'var(--ap-text-muted)',
              }}
            >
              No work experience added yet. Upload a resume or click Add Role.
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: PROJECTS */}
      {activeSection === 'projects' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold">Projects</h3>
            <button
              type="button"
              onClick={addProject}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
              style={{
                borderColor: 'var(--ap-border)',
                backgroundColor: 'var(--ap-surface)',
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Add Project</span>
            </button>
          </div>

          {draft.projects.map((proj, idx) => (
            <div
              key={proj.id}
              className="rounded-2xl border p-5 space-y-4"
              style={{
                backgroundColor: 'var(--ap-surface)',
                borderColor: 'var(--ap-border)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="grid flex-1 grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    placeholder="Project Name"
                    value={proj.name}
                    onChange={(e) => {
                      const next = [...draft.projects];
                      next[idx] = { ...proj, name: e.target.value };
                      setDraft({ ...draft, projects: next });
                    }}
                    className={inputClass}
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Tech Stack (e.g. React, TypeScript, Go)"
                    value={proj.techStack}
                    onChange={(e) => {
                      const next = [...draft.projects];
                      next[idx] = { ...proj, techStack: e.target.value };
                      setDraft({ ...draft, projects: next });
                    }}
                    className={inputClass}
                    style={inputStyle}
                  />
                  <input
                    type="text"
                    placeholder="Repository / Live Link"
                    value={proj.link}
                    onChange={(e) => {
                      const next = [...draft.projects];
                      next[idx] = { ...proj, link: e.target.value };
                      setDraft({ ...draft, projects: next });
                    }}
                    className={inputClass}
                    style={inputStyle}
                  />
                </div>
                <button
                  type="button"
                  aria-label="Delete project"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      projects: draft.projects.filter((item) => item.id !== proj.id),
                    })
                  }
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border text-red-500 cursor-pointer"
                  style={{ borderColor: 'var(--ap-border)' }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium" style={{ color: 'var(--ap-text-muted)' }}>
                    Project Bullets
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...draft.projects];
                      next[idx] = { ...proj, bullets: [...proj.bullets, ''] };
                      setDraft({ ...draft, projects: next });
                    }}
                    className="text-xs font-semibold cursor-pointer"
                    style={{ color: 'var(--ap-accent)' }}
                  >
                    + Add Bullet
                  </button>
                </div>
                {proj.bullets.map((bullet, bIdx) => (
                  <div key={bIdx} className="flex items-start gap-2">
                    <textarea
                      rows={2}
                      value={bullet}
                      onChange={(e) => {
                        const next = [...draft.projects];
                        const nextBullets = [...proj.bullets];
                        nextBullets[bIdx] = e.target.value;
                        next[idx] = { ...proj, bullets: nextBullets };
                        setDraft({ ...draft, projects: next });
                      }}
                      className={inputClass}
                      style={inputStyle}
                    />
                    <button
                      type="button"
                      aria-label="Remove bullet"
                      onClick={() => {
                        const next = [...draft.projects];
                        next[idx] = {
                          ...proj,
                          bullets: proj.bullets.filter((_, i) => i !== bIdx),
                        };
                        setDraft({ ...draft, projects: next });
                      }}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-xs cursor-pointer"
                      style={{ color: 'var(--ap-text-muted)' }}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SECTION 4: SKILLS & EDUCATION */}
      {activeSection === 'skills' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Skill Groups</h3>
              <button
                type="button"
                onClick={addSkillGroup}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                style={{
                  borderColor: 'var(--ap-border)',
                  backgroundColor: 'var(--ap-surface)',
                }}
              >
                <Plus className="h-4 w-4" />
                <span>Add Group</span>
              </button>
            </div>

            {draft.skillGroups.map((sg, idx) => (
              <div
                key={sg.id}
                className="rounded-2xl border p-4 space-y-3"
                style={{
                  backgroundColor: 'var(--ap-surface)',
                  borderColor: 'var(--ap-border)',
                }}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Category (e.g. Languages)"
                    value={sg.category}
                    onChange={(e) => {
                      const next = [...draft.skillGroups];
                      next[idx] = { ...sg, category: e.target.value };
                      setDraft({ ...draft, skillGroups: next });
                    }}
                    className={inputClass}
                    style={inputStyle}
                  />
                  <button
                    type="button"
                    aria-label="Delete skill group"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        skillGroups: draft.skillGroups.filter((item) => item.id !== sg.id),
                      })
                    }
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border text-red-500 cursor-pointer"
                    style={{ borderColor: 'var(--ap-border)' }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <input
                  type="text"
                  placeholder="Comma-separated skills (e.g. TypeScript, React, Node.js)"
                  value={sg.skills.join(', ')}
                  onChange={(e) => {
                    const next = [...draft.skillGroups];
                    next[idx] = {
                      ...sg,
                      skills: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    };
                    setDraft({ ...draft, skillGroups: next });
                  }}
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
            ))}
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Education</h3>
              <button
                type="button"
                onClick={addEducation}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
                style={{
                  borderColor: 'var(--ap-border)',
                  backgroundColor: 'var(--ap-surface)',
                }}
              >
                <Plus className="h-4 w-4" />
                <span>Add Education</span>
              </button>
            </div>

            {draft.education.map((edu, idx) => (
              <div
                key={edu.id}
                className="rounded-2xl border p-4 space-y-3"
                style={{
                  backgroundColor: 'var(--ap-surface)',
                  borderColor: 'var(--ap-border)',
                }}
              >
                <div className="flex items-start gap-2">
                  <div className="grid flex-1 grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="Institution"
                      value={edu.institution}
                      onChange={(e) => {
                        const next = [...draft.education];
                        next[idx] = { ...edu, institution: e.target.value };
                        setDraft({ ...draft, education: next });
                      }}
                      className={inputClass}
                      style={inputStyle}
                    />
                    <input
                      type="text"
                      placeholder="Degree & Major"
                      value={edu.degree}
                      onChange={(e) => {
                        const next = [...draft.education];
                        next[idx] = { ...edu, degree: e.target.value };
                        setDraft({ ...draft, education: next });
                      }}
                      className={inputClass}
                      style={inputStyle}
                    />
                    <input
                      type="text"
                      placeholder="Dates"
                      value={edu.dates}
                      onChange={(e) => {
                        const next = [...draft.education];
                        next[idx] = { ...edu, dates: e.target.value };
                        setDraft({ ...draft, education: next });
                      }}
                      className={inputClass}
                      style={inputStyle}
                    />
                    <input
                      type="text"
                      placeholder="GPA (optional)"
                      value={edu.gpa || ''}
                      onChange={(e) => {
                        const next = [...draft.education];
                        next[idx] = { ...edu, gpa: e.target.value };
                        setDraft({ ...draft, education: next });
                      }}
                      className={inputClass}
                      style={inputStyle}
                    />
                  </div>
                  <button
                    type="button"
                    aria-label="Delete education"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        education: draft.education.filter((item) => item.id !== edu.id),
                      })
                    }
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border text-red-500 cursor-pointer"
                    style={{ borderColor: 'var(--ap-border)' }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 5: QUICK-COPY FAQs */}
      {activeSection === 'faqs' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-base font-bold">Quick-Copy Application FAQs</h3>
              <p className="text-xs" style={{ color: 'var(--ap-text-muted)' }}>
                Tap Copy while filling mobile or desktop job portals for work auth, notice period, or links.
              </p>
            </div>
            <button
              type="button"
              onClick={addFaq}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold cursor-pointer"
              style={{
                borderColor: 'var(--ap-border)',
                backgroundColor: 'var(--ap-surface)',
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Add FAQ</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {draft.faqs.map((faq, idx) => (
              <div
                key={faq.id}
                className="rounded-2xl border p-4 space-y-3"
                style={{
                  backgroundColor: 'var(--ap-surface)',
                  borderColor: 'var(--ap-border)',
                }}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    placeholder="Question / Label"
                    value={faq.question}
                    onChange={(e) => {
                      const next = [...draft.faqs];
                      next[idx] = { ...faq, question: e.target.value };
                      setDraft({ ...draft, faqs: next });
                    }}
                    className={inputClass}
                    style={inputStyle}
                  />
                  <button
                    type="button"
                    onClick={() => copyFaq(faq)}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--ap-accent-soft)',
                      color: 'var(--ap-accent-soft-text)',
                    }}
                  >
                    {copiedFaqId === faq.id ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete FAQ"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        faqs: draft.faqs.filter((item) => item.id !== faq.id),
                      })
                    }
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border text-red-500 cursor-pointer"
                    style={{ borderColor: 'var(--ap-border)' }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  placeholder="Quick-copy answer..."
                  value={faq.answer}
                  onChange={(e) => {
                    const next = [...draft.faqs];
                    next[idx] = { ...faq, answer: e.target.value };
                    setDraft({ ...draft, faqs: next });
                  }}
                  className={inputClass}
                  style={inputStyle}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
