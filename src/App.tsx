import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Briefcase,
  Compass,
  FileUser,
  Loader2,
  Palette,
  Wand2,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { JobDiscoveryView } from './components/JobDiscoveryView';
import { MasterProfileView } from './components/MasterProfileView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TailorStudioView, type TailorSeed } from './components/TailorStudioView';
import { ThemeModal } from './components/ThemeModal';
import { TrackerCrmView } from './components/TrackerCrmView';
import {
  auth,
  db,
  handleFirestoreError,
  logoutUser,
  OperationType,
  sanitizeApplicationForCreate,
  sanitizeCompanyForCreate,
  sanitizeProfileContentUpdate,
  sanitizeProfileForCreate,
  signInWithGoogle,
  testConnection,
} from './lib/firebase';
import type {
  ApplicationStatus,
  DiscoveredJob,
  JobApplication,
  TailorLayout,
  TargetCompany,
  ThemeAccent,
  ThemeSurface,
  UserProfile,
} from './types';

type NavTab = 'profile' | 'discover' | 'tailor' | 'tracker';

function makeEmptyProfile(user: User): UserProfile {
  return {
    id: 'default',
    userId: user.uid,
    fullName: user.displayName || '',
    email: user.email || '',
    phone: '',
    location: '',
    linkedinUrl: '',
    portfolioUrl: '',
    summary: '',
    targetRoles: [],
    targetCountry: 'United States',
    remoteOnly: false,
    experience: [],
    projects: [],
    skillGroups: [],
    education: [],
    faqs: [],
    rawResumeText: '',
    themeSurface: 'slate',
    themeAccent: 'cobalt',
    autoScanJobs: false,
    tailorLayout: 'side-by-side',
  };
}

function ApplyPilotWorkspace() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('profile');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileDocId, setProfileDocId] = useState<string>('default');
  const [companies, setCompanies] = useState<TargetCompany[]>([]);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [cachedJobs, setCachedJobs] = useState<DiscoveredJob[]>([]);
  const [tailorSeed, setTailorSeed] = useState<TailorSeed | null>(null);

  const [savingProfile, setSavingProfile] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [surface, setSurface] = useState<ThemeSurface>(
    () => (localStorage.getItem('ap_surface') as ThemeSurface) || 'slate'
  );
  const [accent, setAccent] = useState<ThemeAccent>(
    () => (localStorage.getItem('ap_accent') as ThemeAccent) || 'cobalt'
  );
  const [tailorLayout, setTailorLayout] = useState<TailorLayout>(
    () => (localStorage.getItem('ap_tailor_layout') as TailorLayout) || 'side-by-side'
  );
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  const notify = (text: string, tone: 'info' | 'error' = 'info') => {
    setToast({ text, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3600);
  };

  // Apply theme tokens to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-surface', surface);
    root.setAttribute('data-accent', accent);
    if (surface === 'midnight') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('ap_surface', surface);
    localStorage.setItem('ap_accent', accent);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', surface === 'midnight' ? '#0B1120' : '#F8FAFC');
    }
  }, [surface, accent]);

  // Verify Firestore connectivity on boot
  useEffect(() => {
    testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      setAuthReady(true);
      if (u) {
        try {
          const userRef = doc(db, 'users', u.uid);
          const snap = await getDoc(userRef);
          if (!snap.exists()) {
            await setDoc(userRef, {
              uid: u.uid,
              email: u.email || '',
              displayName: u.displayName || '',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.warn('User root ensure check:', err);
        }
      } else {
        setProfile(null);
        setCompanies([]);
        setApplications([]);
      }
    });
    return () => unsub();
  }, []);

  // Firestore real-time subscriptions (only when auth is ready and signed in)
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    const profilePath = `users/${uid}/profile`;
    const unsubProfile = onSnapshot(
      collection(db, profilePath),
      async (snapshot) => {
        if (snapshot.empty) {
          const starter = makeEmptyProfile(user);
          setProfile(starter);
          setProfileDocId('default');
          try {
            await setDoc(
              doc(db, profilePath, 'default'),
              sanitizeProfileForCreate(uid, starter)
            );
          } catch (err) {
            handleFirestoreError(err, OperationType.CREATE, `${profilePath}/default`);
          }
          return;
        }
        const preferred = snapshot.docs.find((d) => d.id === 'default') || snapshot.docs[0];
        const data = preferred.data() as Partial<UserProfile>;
        setProfileDocId(preferred.id);
        const hydrated: UserProfile = {
          ...makeEmptyProfile(user),
          ...data,
          id: preferred.id,
          userId: uid,
          targetRoles: Array.isArray(data.targetRoles) ? data.targetRoles : [],
          experience: Array.isArray(data.experience) ? data.experience : [],
          projects: Array.isArray(data.projects) ? data.projects : [],
          skillGroups: Array.isArray(data.skillGroups) ? data.skillGroups : [],
          education: Array.isArray(data.education) ? data.education : [],
          faqs: Array.isArray(data.faqs) ? data.faqs : [],
        };
        setProfile(hydrated);
        if (data.themeSurface) setSurface(data.themeSurface);
        if (data.themeAccent) setAccent(data.themeAccent);
        if (data.tailorLayout) setTailorLayout(data.tailorLayout);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, profilePath);
      }
    );

    const companiesPath = `users/${uid}/targetCompanies`;
    const unsubCompanies = onSnapshot(
      query(collection(db, companiesPath), orderBy('name', 'asc')),
      (snapshot) => {
        setCompanies(
          snapshot.docs.map((d) => ({
            ...(d.data() as Omit<TargetCompany, 'id'>),
            id: d.id,
          }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, companiesPath);
      }
    );

    const appsPath = `users/${uid}/applications`;
    const unsubApps = onSnapshot(
      query(collection(db, appsPath), orderBy('updatedAt', 'desc')),
      (snapshot) => {
        setApplications(
          snapshot.docs.map((d) => ({
            ...(d.data() as Omit<JobApplication, 'id'>),
            id: d.id,
          }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, appsPath);
      }
    );

    return () => {
      unsubProfile();
      unsubCompanies();
      unsubApps();
    };
  }, [authReady, user]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Google Sign-In failed.', 'error');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSaveProfile = async (updated: UserProfile) => {
    if (!user) return;
    setSavingProfile(true);
    const docPath = `users/${user.uid}/profile/${profileDocId}`;
    try {
      const ref = doc(db, docPath);
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        await updateDoc(ref, sanitizeProfileContentUpdate(updated));
      } else {
        await setDoc(ref, sanitizeProfileForCreate(user.uid, updated));
      }
      notify('Master Profile synced to Firestore.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePrefs = async (
    prefs: Partial<Pick<UserProfile, 'themeSurface' | 'themeAccent' | 'autoScanJobs' | 'tailorLayout'>>
  ) => {
    if (!user || !profile) return;
    const docPath = `users/${user.uid}/profile/${profileDocId}`;
    try {
      await updateDoc(doc(db, docPath), {
        ...prefs,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const handleChangeTheme = async (nextSurface: ThemeSurface, nextAccent: ThemeAccent) => {
    setSurface(nextSurface);
    setAccent(nextAccent);
    await handleUpdatePrefs({ themeSurface: nextSurface, themeAccent: nextAccent });
  };

  const handleChangeLayout = async (nextLayout: TailorLayout) => {
    setTailorLayout(nextLayout);
    localStorage.setItem('ap_tailor_layout', nextLayout);
    await handleUpdatePrefs({ tailorLayout: nextLayout });
  };

  const handleAddCompany = async (
    company: Omit<TargetCompany, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => {
    if (!user) return;
    const colPath = `users/${user.uid}/targetCompanies`;
    try {
      await addDoc(collection(db, colPath), sanitizeCompanyForCreate(user.uid, company));
      notify(`Added ${company.name} to Target Companies.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, colPath);
    }
  };

  const handleToggleCompany = async (company: TargetCompany) => {
    if (!user) return;
    const docPath = `users/${user.uid}/targetCompanies/${company.id}`;
    try {
      await updateDoc(doc(db, docPath), {
        enabled: !company.enabled,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const handleDeleteCompany = async (companyId: string) => {
    if (!user) return;
    const docPath = `users/${user.uid}/targetCompanies/${companyId}`;
    try {
      await deleteDoc(doc(db, docPath));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  const handleSaveApplication = async (
    appData: Partial<JobApplication> & { id?: string },
    status: ApplicationStatus
  ): Promise<string> => {
    if (!user) throw new Error('Sign in required');
    const colPath = `users/${user.uid}/applications`;

    if (appData.id) {
      const docPath = `${colPath}/${appData.id}`;
      try {
        const updatePayload: Record<string, unknown> = {
          status,
          updatedAt: serverTimestamp(),
        };
        if (appData.fitScore !== undefined) updatePayload.fitScore = appData.fitScore;
        if (appData.fitSummary !== undefined) updatePayload.fitSummary = appData.fitSummary;
        if (appData.jdText !== undefined) updatePayload.jdText = appData.jdText;
        if (appData.tailoredResume !== undefined) updatePayload.tailoredResume = appData.tailoredResume;
        if (appData.coverLetter !== undefined) updatePayload.coverLetter = appData.coverLetter;
        if (appData.notes !== undefined) updatePayload.notes = appData.notes;
        if (appData.appliedAt !== undefined) updatePayload.appliedAt = appData.appliedAt;
        await updateDoc(doc(db, docPath), updatePayload);
        return appData.id;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, docPath);
      }
    }

    try {
      const ref = await addDoc(
        collection(db, colPath),
        sanitizeApplicationForCreate(user.uid, { ...appData, status })
      );
      return ref.id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, colPath);
    }
  };

  const handleQueueJob = async (job: DiscoveredJob) => {
    await handleSaveApplication(
      {
        company: job.company,
        roleTitle: job.title,
        jobUrl: job.url,
        location: job.location,
        source: job.source,
        fitScore: job.fit?.score,
        fitSummary: job.fit?.summary,
        jdText: job.description,
      },
      'QUEUED'
    );
    notify(`Queued ${job.title} at ${job.company}.`);
  };

  const handleOpenJobInTailor = (job: DiscoveredJob) => {
    setTailorSeed({
      company: job.company,
      roleTitle: job.title,
      jobUrl: job.url,
      location: job.location,
      source: job.source,
      jdText: job.description,
      fitScore: job.fit?.score,
      fitSummary: job.fit?.summary,
    });
    setActiveTab('tailor');
  };

  const handleOpenAppInTailor = (app: JobApplication) => {
    setTailorSeed({
      applicationId: app.id,
      company: app.company,
      roleTitle: app.roleTitle,
      jobUrl: app.jobUrl || '',
      location: app.location,
      source: app.source,
      jdText: app.jdText || '',
      fitScore: app.fitScore,
      fitSummary: app.fitSummary,
      tailoredResume: app.tailoredResume,
      coverLetter: app.coverLetter,
    });
    setActiveTab('tailor');
  };

  const handleUpdateAppStatus = async (app: JobApplication, status: ApplicationStatus) => {
    if (!user) return;
    const docPath = `users/${user.uid}/applications/${app.id}`;
    try {
      await updateDoc(doc(db, docPath), {
        status,
        appliedAt:
          status === 'APPLIED' && !app.appliedAt
            ? new Date().toISOString().slice(0, 10)
            : app.appliedAt || '',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const handleUpdateAppNotes = async (app: JobApplication, notes: string) => {
    if (!user) return;
    const docPath = `users/${user.uid}/applications/${app.id}`;
    try {
      await updateDoc(doc(db, docPath), {
        notes: notes.slice(0, 10000),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  };

  const handleDeleteApp = async (id: string) => {
    if (!user) return;
    const docPath = `users/${user.uid}/applications/${id}`;
    try {
      await deleteDoc(doc(db, docPath));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, docPath);
    }
  };

  if (!authReady) {
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: 'var(--ap-bg)', color: 'var(--ap-text)' }}
      >
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  // Signed-Out Entry Screen
  if (!user) {
    return (
      <div
        className="min-h-screen flex flex-col justify-between p-6 sm:p-10"
        style={{ backgroundColor: 'var(--ap-bg)', color: 'var(--ap-text)' }}
      >
        <header className="max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
          <span className="font-display text-xl font-extrabold tracking-tight">
            ApplyPilot
          </span>
          <PWAInstallButton />
        </header>

        <main className="max-w-5xl w-full mx-auto py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-5">
            <h1
              className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight"
              style={{ textWrap: 'balance' }}
            >
              One Master Resume, Synced Across Every Screen.
            </h1>
            <p className="text-base sm:text-lg max-w-xl" style={{ color: 'var(--ap-text-muted)' }}>
              Parse your resume once, scan role- and country-matched openings across Greenhouse, Lever, Ashby, LinkedIn, and Indeed, tailor ATS-clean PDFs with Gemini, and track every application from your phone or desktop.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={signingIn}
                onClick={handleGoogleSignIn}
                className="inline-flex min-h-[48px] items-center gap-3 rounded-xl px-6 py-3 text-sm font-semibold shadow-sm cursor-pointer disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--ap-accent)',
                  color: 'var(--ap-accent-fg)',
                }}
              >
                {signingIn ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <span>Sign in with Google</span>
                )}
              </button>
            </div>
          </div>

          <div
            className="lg:col-span-5 rounded-2xl border p-6 space-y-4"
            style={{
              backgroundColor: 'var(--ap-surface)',
              borderColor: 'var(--ap-border)',
            }}
          >
            <h2 className="font-display text-base font-bold">Cross-Device Sync Ready</h2>
            <div className="space-y-3 text-sm" style={{ color: 'var(--ap-text-muted)' }}>
              <div className="pb-3 border-b" style={{ borderColor: 'var(--ap-border)' }}>
                <div className="font-semibold" style={{ color: 'var(--ap-text)' }}>
                  01. Master Profile & Quick-Copy FAQs
                </div>
                <div className="text-xs mt-0.5">
                  Upload PDF, Word (.docx), TXT, RTF, or Markdown for structured extraction.
                </div>
              </div>
              <div className="pb-3 border-b" style={{ borderColor: 'var(--ap-border)' }}>
                <div className="font-semibold" style={{ color: 'var(--ap-text)' }}>
                  02. Filtered Discovery & 1-Tap Fit Score
                </div>
                <div className="text-xs mt-0.5">
                  Strictly matched to your Target Roles, Country, and Remote preference.
                </div>
              </div>
              <div>
                <div className="font-semibold" style={{ color: 'var(--ap-text)' }}>
                  03. Tailor Studio & Application CRM
                </div>
                <div className="text-xs mt-0.5">
                  Compile 1- or 2-page single-column ATS PDFs and track stages across iPhone, Android, and desktop.
                </div>
              </div>
            </div>
          </div>
        </main>

        <footer
          className="max-w-5xl w-full mx-auto text-xs flex items-center justify-between"
          style={{ color: 'var(--ap-text-muted)' }}
        >
          <span>ApplyPilot PWA</span>
          <span>iPhone Safari · Android Chrome · Desktop</span>
        </footer>
        <OfflineIndicator />
      </div>
    );
  }

  const navItems: { id: NavTab; label: string; mobileLabel: string; icon: React.ReactNode }[] = [
    { id: 'profile', label: 'Master Profile', mobileLabel: 'Profile', icon: <FileUser className="h-5 w-5" /> },
    { id: 'discover', label: 'Job Discovery', mobileLabel: 'Discover', icon: <Compass className="h-5 w-5" /> },
    { id: 'tailor', label: 'Tailor Studio', mobileLabel: 'Tailor', icon: <Wand2 className="h-5 w-5" /> },
    { id: 'tracker', label: 'Tracker CRM', mobileLabel: 'Tracker', icon: <Briefcase className="h-5 w-5" /> },
  ];

  const activeProfile = profile ?? makeEmptyProfile(user);

  return (
    <div
      className="min-h-screen flex flex-col lg:flex-row"
      style={{ backgroundColor: 'var(--ap-bg)', color: 'var(--ap-text)' }}
    >
      {/* Desktop Left Sidebar */}
      <aside
        className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 border-r"
        style={{
          backgroundColor: 'var(--ap-surface)',
          borderColor: 'var(--ap-border)',
        }}
      >
        <div className="h-16 px-6 flex items-center justify-between border-b" style={{ borderColor: 'var(--ap-border)' }}>
          <span className="font-display text-lg font-extrabold tracking-tight">ApplyPilot</span>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className="w-full min-h-[44px] flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--ap-accent-soft)',
                        color: 'var(--ap-accent-soft-text)',
                      }
                    : { color: 'var(--ap-text-muted)' }
                }
              >
                {item.icon}
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t space-y-3" style={{ borderColor: 'var(--ap-border)' }}>
          <button
            type="button"
            onClick={() => setThemeModalOpen(true)}
            className="w-full min-h-[44px] flex items-center justify-between rounded-xl border px-3.5 py-2 text-xs font-medium cursor-pointer"
            style={{
              borderColor: 'var(--ap-border)',
              backgroundColor: 'var(--ap-bg)',
            }}
          >
            <span className="flex items-center gap-2">
              <Palette className="h-4 w-4" />
              <span>Themes & Account</span>
            </span>
          </button>
          <div className="px-1 text-xs truncate" style={{ color: 'var(--ap-text-muted)' }}>
            {user.email}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
        {/* Compact Top Header (52px mobile / 64px desktop) */}
        <header
          className="sticky top-0 z-30 h-13 lg:h-16 pt-safe px-4 lg:px-8 border-b flex items-center justify-between gap-4 backdrop-blur-md"
          style={{
            backgroundColor:
              surface === 'midnight'
                ? 'rgba(17, 24, 39, 0.88)'
                : 'rgba(255, 255, 255, 0.88)',
            borderColor: 'var(--ap-border)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden font-display text-base font-extrabold tracking-tight whitespace-nowrap">
              ApplyPilot
            </span>
            <span className="hidden lg:inline font-display text-base font-bold tracking-tight whitespace-nowrap">
              {navItems.find((n) => n.id === activeTab)?.label}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => setThemeModalOpen(true)}
              aria-label="Themes and Account"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border cursor-pointer"
              style={{
                borderColor: 'var(--ap-border)',
                backgroundColor: 'var(--ap-surface)',
              }}
            >
              <Palette className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-10">
          {activeTab === 'profile' && (
            <MasterProfileView
              profile={activeProfile}
              saving={savingProfile}
              onSaveProfile={handleSaveProfile}
              onNotify={notify}
            />
          )}

          {activeTab === 'discover' && (
            <JobDiscoveryView
              profile={activeProfile}
              companies={companies}
              cachedJobs={cachedJobs}
              onSetCachedJobs={setCachedJobs}
              onAddCompany={handleAddCompany}
              onToggleCompany={handleToggleCompany}
              onDeleteCompany={handleDeleteCompany}
              onToggleAutoScan={(enabled) =>
                handleUpdatePrefs({ autoScanJobs: enabled })
              }
              onSendToTailor={handleOpenJobInTailor}
              onQueueApplication={handleQueueJob}
              onNotify={notify}
            />
          )}

          {activeTab === 'tailor' && (
            <TailorStudioView
              profile={activeProfile}
              seed={tailorSeed}
              layoutMode={tailorLayout}
              onChangeLayout={handleChangeLayout}
              onSaveApplication={handleSaveApplication}
              onNotify={notify}
            />
          )}

          {activeTab === 'tracker' && (
            <TrackerCrmView
              profile={activeProfile}
              applications={applications}
              onCreateApplication={handleSaveApplication}
              onUpdateStatus={handleUpdateAppStatus}
              onUpdateNotes={handleUpdateAppNotes}
              onDeleteApplication={handleDeleteApp}
              onOpenInTailor={handleOpenAppInTailor}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (Thumb Zone, <=15% sticky cap) */}
      <nav
        aria-label="Primary mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t backdrop-blur-md pb-safe"
        style={{
          backgroundColor:
            surface === 'midnight'
              ? 'rgba(17, 24, 39, 0.92)'
              : 'rgba(255, 255, 255, 0.92)',
          borderColor: 'var(--ap-border)',
        }}
      >
        <div className="grid grid-cols-4 h-16 items-center">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className="min-h-[48px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer"
                style={{
                  color: active ? 'var(--ap-accent)' : 'var(--ap-text-muted)',
                }}
              >
                {item.icon}
                <span>{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Theme & Account Sheet */}
      <ThemeModal
        open={themeModalOpen}
        onClose={() => setThemeModalOpen(false)}
        surface={surface}
        accent={accent}
        userEmail={user.email || ''}
        onChangeTheme={handleChangeTheme}
        onSignOut={async () => {
          setThemeModalOpen(false);
          await logoutUser();
        }}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-50 max-w-sm rounded-xl border px-4 py-3 text-xs sm:text-sm font-medium shadow-lg"
          style={{
            backgroundColor:
              toast.tone === 'error' ? '#dc2626' : 'var(--ap-surface)',
            borderColor:
              toast.tone === 'error' ? '#b91c1c' : 'var(--ap-border)',
            color: toast.tone === 'error' ? '#ffffff' : 'var(--ap-text)',
          }}
        >
          {toast.text}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ApplyPilotWorkspace />
    </ErrorBoundary>
  );
}
