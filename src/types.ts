export type ThemeSurface = 'slate' | 'paper' | 'midnight';
export type ThemeAccent = 'cobalt' | 'emerald' | 'amber' | 'crimson';
export type TailorLayout = 'side-by-side' | 'tabbed' | 'guided';

export type ApplicationStatus =
  | 'QUEUED'
  | 'TAILORED'
  | 'APPLIED'
  | 'INTERVIEW'
  | 'OFFER'
  | 'REJECTED';

export type AtsType =
  | 'greenhouse'
  | 'lever'
  | 'ashby'
  | 'linkedin'
  | 'indeed'
  | 'custom';

export interface ExperienceItem {
  id: string;
  company: string;
  role: string;
  dates: string;
  location: string;
  bullets: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  techStack: string;
  link: string;
  bullets: string[];
}

export interface SkillGroup {
  id: string;
  category: string;
  skills: string[];
}

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  dates: string;
  gpa?: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface UserProfile {
  id: string;
  userId: string;
  fullName: string;
  email?: string;
  phone?: string;
  location?: string;
  linkedinUrl?: string;
  portfolioUrl?: string;
  summary: string;
  targetRoles: string[];
  targetCountry: string;
  remoteOnly: boolean;
  experience: ExperienceItem[];
  projects: ProjectItem[];
  skillGroups: SkillGroup[];
  education: EducationItem[];
  faqs: FaqItem[];
  rawResumeText?: string;
  themeSurface?: ThemeSurface;
  themeAccent?: ThemeAccent;
  autoScanJobs?: boolean;
  tailorLayout?: TailorLayout;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TargetCompany {
  id: string;
  userId: string;
  name: string;
  atsType: AtsType;
  boardTokenOrUrl: string;
  enabled: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FitScoreResult {
  score: number;
  summary: string;
  matchedKeywords: string[];
  missingKeywords: string[];
}

export interface DiscoveredJob {
  id: string;
  company: string;
  title: string;
  location: string;
  remote: boolean;
  source: AtsType;
  url: string;
  postedAt?: string;
  description: string;
  fit?: FitScoreResult;
}

export interface TailoredBullet {
  id: string;
  text: string;
  included: boolean;
  boosted?: boolean;
}

export interface TailoredExperienceItem {
  id: string;
  company: string;
  role: string;
  dates: string;
  location: string;
  included: boolean;
  bullets: TailoredBullet[];
}

export interface TailoredProjectItem {
  id: string;
  name: string;
  techStack: string;
  link: string;
  included: boolean;
  bullets: TailoredBullet[];
}

export interface TailoredSkillGroup {
  id: string;
  category: string;
  skills: string[];
}

export interface TailoredResumeData {
  pageMode: 1 | 2;
  targetRole: string;
  targetCompany: string;
  summary: string;
  boostedKeywords: string[];
  matchedKeywords: string[];
  missingKeywords: string[];
  supportingPoints: string[];
  skillGroups: TailoredSkillGroup[];
  experience: TailoredExperienceItem[];
  projects: TailoredProjectItem[];
}

export interface JobApplication {
  id: string;
  userId: string;
  company: string;
  roleTitle: string;
  jobUrl?: string;
  location?: string;
  source?: string;
  status: ApplicationStatus;
  fitScore?: number;
  fitSummary?: string;
  jdText?: string;
  tailoredResume?: TailoredResumeData;
  coverLetter?: string;
  notes?: string;
  appliedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}
