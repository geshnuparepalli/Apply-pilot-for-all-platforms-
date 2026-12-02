import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  JobApplication,
  TargetCompany,
  UserProfile,
} from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    // Permission denied on /test/connection simply confirms server connectivity
    return true;
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function signInWithGoogle() {
  return signInWithPopup(auth, googleProvider);
}

export async function logoutUser() {
  return signOut(auth);
}

// Defensive payload clamping aligned strictly with firebase-blueprint.json boundaries
export function clampStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.slice(0, maxLen);
}

export function clampId(val: string): string {
  const cleaned = val.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

export function sanitizeProfileForCreate(
  userId: string,
  profile: Partial<UserProfile>
) {
  return {
    userId,
    fullName: clampStr(profile.fullName ?? '', 200),
    email: clampStr(profile.email ?? '', 320),
    phone: clampStr(profile.phone ?? '', 64),
    location: clampStr(profile.location ?? '', 200),
    linkedinUrl: clampStr(profile.linkedinUrl ?? '', 500),
    portfolioUrl: clampStr(profile.portfolioUrl ?? '', 500),
    summary: clampStr(profile.summary ?? '', 5000),
    targetRoles: (profile.targetRoles ?? []).slice(0, 25).map((r) => clampStr(r, 120)).filter(Boolean),
    targetCountry: clampStr(profile.targetCountry ?? 'United States', 120),
    remoteOnly: Boolean(profile.remoteOnly ?? false),
    experience: (profile.experience ?? []).slice(0, 40),
    projects: (profile.projects ?? []).slice(0, 30),
    skillGroups: (profile.skillGroups ?? []).slice(0, 25),
    education: (profile.education ?? []).slice(0, 15),
    faqs: (profile.faqs ?? []).slice(0, 40),
    rawResumeText: clampStr(profile.rawResumeText ?? '', 50000),
    themeSurface: profile.themeSurface ?? 'slate',
    themeAccent: profile.themeAccent ?? 'cobalt',
    autoScanJobs: Boolean(profile.autoScanJobs ?? false),
    tailorLayout: profile.tailorLayout ?? 'side-by-side',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function sanitizeProfileContentUpdate(profile: Partial<UserProfile>) {
  return {
    fullName: clampStr(profile.fullName ?? '', 200),
    email: clampStr(profile.email ?? '', 320),
    phone: clampStr(profile.phone ?? '', 64),
    location: clampStr(profile.location ?? '', 200),
    linkedinUrl: clampStr(profile.linkedinUrl ?? '', 500),
    portfolioUrl: clampStr(profile.portfolioUrl ?? '', 500),
    summary: clampStr(profile.summary ?? '', 5000),
    targetRoles: (profile.targetRoles ?? []).slice(0, 25).map((r) => clampStr(r, 120)).filter(Boolean),
    targetCountry: clampStr(profile.targetCountry ?? 'United States', 120),
    remoteOnly: Boolean(profile.remoteOnly ?? false),
    experience: (profile.experience ?? []).slice(0, 40),
    projects: (profile.projects ?? []).slice(0, 30),
    skillGroups: (profile.skillGroups ?? []).slice(0, 25),
    education: (profile.education ?? []).slice(0, 15),
    faqs: (profile.faqs ?? []).slice(0, 40),
    rawResumeText: clampStr(profile.rawResumeText ?? '', 50000),
    updatedAt: serverTimestamp(),
  };
}

export function sanitizeCompanyForCreate(
  userId: string,
  company: Omit<TargetCompany, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
) {
  return {
    userId,
    name: clampStr(company.name, 200) || 'Unnamed Company',
    atsType: company.atsType,
    boardTokenOrUrl: clampStr(company.boardTokenOrUrl, 500) || 'board',
    enabled: Boolean(company.enabled),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function sanitizeApplicationForCreate(
  userId: string,
  appData: Partial<JobApplication>
) {
  const payload: Record<string, unknown> = {
    userId,
    company: clampStr(appData.company ?? 'Company', 200) || 'Company',
    roleTitle: clampStr(appData.roleTitle ?? 'Role', 250) || 'Role',
    jobUrl: clampStr(appData.jobUrl ?? '', 1000),
    location: clampStr(appData.location ?? '', 200),
    source: clampStr(appData.source ?? 'manual', 80),
    status: appData.status ?? 'QUEUED',
    fitSummary: clampStr(appData.fitSummary ?? '', 3000),
    jdText: clampStr(appData.jdText ?? '', 40000),
    coverLetter: clampStr(appData.coverLetter ?? '', 20000),
    notes: clampStr(appData.notes ?? '', 10000),
    appliedAt: clampStr(appData.appliedAt ?? '', 64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof appData.fitScore === 'number' && !Number.isNaN(appData.fitScore)) {
    payload.fitScore = Math.max(0, Math.min(100, Math.round(appData.fitScore)));
  }
  if (appData.tailoredResume) {
    payload.tailoredResume = appData.tailoredResume;
  }
  return payload;
}

export function getFirebaseProjectInfo() {
  return {
    projectId: firebaseConfig.projectId,
    databaseId: firebaseConfig.firestoreDatabaseId,
  };
}
