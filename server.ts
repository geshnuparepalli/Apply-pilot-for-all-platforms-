import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dns from 'dns/promises';
import net from 'net';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import mammoth from 'mammoth';
import * as cheerio from 'cheerio';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  apiKey: string;
  projectId: string;
};

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// --- Auth Verification via Google Identity Toolkit (no Admin IAM needed) ---
interface VerifiedUser {
  uid: string;
  email: string;
  exp: number;
}

const tokenCache = new Map<string, VerifiedUser>();

async function verifyFirebaseToken(idToken: string): Promise<VerifiedUser> {
  const cached = tokenCache.get(idToken);
  if (cached && cached.exp > Date.now()) {
    return cached;
  }

  const lookupUrl = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
  const resp = await fetch(lookupUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });

  if (!resp.ok) {
    throw new Error('Invalid or expired authentication token.');
  }

  const data = (await resp.json()) as {
    users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
  };
  const user = data.users?.[0];
  if (!user?.localId) {
    throw new Error('Authentication user record not found.');
  }
  if (!user.emailVerified) {
    throw new Error('Verified email address is required.');
  }

  const verified: VerifiedUser = {
    uid: user.localId,
    email: user.email ?? '',
    exp: Date.now() + 60_000,
  };
  if (tokenCache.size >= 500) {
    const firstKey = tokenCache.keys().next().value;
    if (firstKey) tokenCache.delete(firstKey);
  }
  tokenCache.set(idToken, verified);
  return verified;
}

interface AuthedRequest extends Request {
  user?: VerifiedUser;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Missing Bearer authentication token.' });
      return;
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token || token.length > 8192) {
      res.status(401).json({ error: 'Malformed authentication token.' });
      return;
    }
    req.user = await verifyFirebaseToken(token);
    next();
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Authentication failed.',
    });
  }
}

// --- SSRF Protection for Server-Side Fetching ---
function isPrivateOrBlockedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateOrBlockedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Please provide a valid http or https URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http and https URLs are permitted.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new Error('Blocked internal or metadata hostname.');
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrBlockedIp(hostname)) {
      throw new Error('Blocked private or loopback IP address.');
    }
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true });
  if (!records.length || records.some((r) => isPrivateOrBlockedIp(r.address))) {
    throw new Error('URL resolves to a restricted network address.');
  }
  return parsed;
}

async function safeFetchText(rawUrl: string, timeoutMs = 10000): Promise<{ text: string; contentType: string; finalUrl: string }> {
  const safeUrl = await assertSafeExternalUrl(rawUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(safeUrl.toString(), {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ApplyPilotBot/1.0; +https://applypilot.app)',
        Accept: 'text/html,application/json,application/xhtml+xml,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    if (response.url) {
      await assertSafeExternalUrl(response.url);
    }
    if (!response.ok) {
      throw new Error(`Upstream returned HTTP ${response.status}`);
    }
    const text = await response.text();
    return {
      text: text.slice(0, 500_000),
      contentType: response.headers.get('content-type') || '',
      finalUrl: response.url || safeUrl.toString(),
    };
  } finally {
    clearTimeout(timer);
  }
}

function stripRtf(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\'[0-9a-fA-F]{2}/g, ' ')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function htmlToPlainText(html: string): string {
  const $ = cheerio.load(html);
  $('script, style, noscript, svg, nav, footer, header').remove();
  const text = $('body').text() || $.text();
  return text.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
}

// --- Country & Role Filtering Helpers ---
const COUNTRY_ALIASES: Record<string, string[]> = {
  'united states': ['united states', 'usa', 'u.s.', 'u.s.a.', 'us', 'america'],
  'united kingdom': ['united kingdom', 'uk', 'u.k.', 'england', 'london', 'britain', 'great britain'],
  'canada': ['canada', 'ca', 'toronto', 'vancouver', 'montreal', 'ottawa'],
  'india': ['india', 'in', 'bengaluru', 'bangalore', 'hyderabad', 'mumbai', 'pune', 'delhi', 'noida', 'gurgaon'],
  'germany': ['germany', 'de', 'berlin', 'munich', 'hamburg', 'frankfurt'],
  'australia': ['australia', 'au', 'sydney', 'melbourne', 'brisbane'],
  'singapore': ['singapore', 'sg'],
  'ireland': ['ireland', 'ie', 'dublin'],
  'netherlands': ['netherlands', 'nl', 'amsterdam'],
  'france': ['france', 'fr', 'paris'],
};

function matchesCountry(locationText: string, descriptionText: string, targetCountry: string, remoteOnly: boolean): boolean {
  const countryNorm = targetCountry.trim().toLowerCase();
  if (!countryNorm) return true;
  const loc = locationText.toLowerCase();
  const desc = descriptionText.slice(0, 1500).toLowerCase();

  const aliases = COUNTRY_ALIASES[countryNorm] ?? [countryNorm];
  const hasExplicitCountry = aliases.some((alias) => {
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`, 'i');
    return regex.test(loc);
  });
  if (hasExplicitCountry) return true;

  // US state codes check if targetCountry is United States
  if (countryNorm === 'united states' && /,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b/.test(locationText)) {
    return true;
  }

  if (remoteOnly) {
    if (loc.includes('anywhere') || loc.includes('global') || loc.includes('worldwide')) {
      return true;
    }
    return aliases.some((alias) => desc.includes(alias));
  }

  return false;
}

function matchesRemote(locationText: string, titleText: string, descriptionText: string, remoteOnly: boolean): boolean {
  if (!remoteOnly) return true;
  const combined = `${locationText} ${titleText} ${descriptionText.slice(0, 800)}`.toLowerCase();
  return /\b(remote|work from home|wfh|distributed|telecommute|anywhere)\b/.test(combined);
}

function matchesTargetRoles(titleText: string, targetRoles: string[]): boolean {
  const cleanRoles = targetRoles.map((r) => r.trim().toLowerCase()).filter(Boolean);
  if (cleanRoles.length === 0) return false;
  const title = titleText.toLowerCase();
  const titleWords = title.split(/[^a-z0-9+#]+/).filter((w) => w.length >= 2);

  return cleanRoles.some((role) => {
    if (title.includes(role)) return true;
    const roleTokens = role
      .split(/[^a-z0-9+#]+/)
      .filter((w) => w.length >= 2 && !['senior', 'staff', 'junior', 'lead', 'principal', 'the', 'and', 'for', 'of'].includes(w));
    if (roleTokens.length === 0) return false;
    const hits = roleTokens.filter((token) => title.includes(token) || titleWords.includes(token));
    return hits.length >= Math.max(1, Math.ceil(roleTokens.length * 0.6));
  });
}

function extractBoardToken(boardTokenOrUrl: string, atsType: string): string {
  const trimmed = boardTokenOrUrl.trim();
  if (!trimmed.includes('/')) return trimmed;
  try {
    const u = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const parts = u.pathname.split('/').filter(Boolean);
    if (atsType === 'greenhouse' || atsType === 'lever' || atsType === 'ashby') {
      return parts[0] || trimmed;
    }
    return parts[parts.length - 1] || trimmed;
  } catch {
    return trimmed;
  }
}

// --- Express App Setup ---
const app = express();
app.use(express.json({ limit: '4mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

// 1. Parse Resume (PDF, DOCX, TXT, RTF, MD, or pasted text) with Gemini
app.post('/api/profile/parse', requireAuth, upload.single('file'), async (req: AuthedRequest, res: Response) => {
  try {
    const ai = getGeminiClient();
    const rawTextBody = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const file = req.file;

    if (!file && !rawTextBody) {
      res.status(400).json({ error: 'Provide a resume file (.pdf, .docx, .txt, .rtf, .md) or paste resume text.' });
      return;
    }

    let extractedPlainText = rawTextBody;
    let pdfInlinePart: { inlineData: { mimeType: string; data: string } } | null = null;

    if (file) {
      const ext = path.extname(file.originalname || '').toLowerCase();
      const mime = (file.mimetype || '').toLowerCase();

      if (ext === '.pdf' || mime === 'application/pdf') {
        pdfInlinePart = {
          inlineData: {
            mimeType: 'application/pdf',
            data: file.buffer.toString('base64'),
          },
        };
      } else if (
        ext === '.docx' ||
        mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ) {
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        extractedPlainText = result.value.trim();
      } else if (ext === '.rtf' || mime === 'application/rtf' || mime === 'text/rtf') {
        extractedPlainText = stripRtf(file.buffer.toString('utf-8'));
      } else if (ext === '.txt' || ext === '.md' || mime.startsWith('text/')) {
        extractedPlainText = file.buffer.toString('utf-8').trim();
      } else {
        res.status(400).json({ error: 'Unsupported file format. Upload PDF, Word (.docx), TXT, RTF, or MD.' });
        return;
      }
    }

    if (!pdfInlinePart && !extractedPlainText) {
      res.status(400).json({ error: 'Could not extract readable text from the uploaded resume.' });
      return;
    }

    const promptText = `Parse the candidate's resume into structured JSON. Preserve concrete metrics, companies, dates, technologies, and accomplishments accurately without inventing experience. Also suggest 3-5 concise Target Roles matching their background and 3 starter quick-copy application FAQs (e.g., LinkedIn/Portfolio summary, Core Stack, Work Summary) inferred strictly from the resume.`;

    const contents = pdfInlinePart
      ? { parts: [pdfInlinePart, { text: promptText }] }
      : `${promptText}\n\nRESUME TEXT:\n${extractedPlainText.slice(0, 45000)}`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents,
      config: {
        systemInstruction: 'You are an expert ATS resume parser. Extract structured career profile data faithfully and concisely.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            fullName: { type: Type.STRING },
            email: { type: Type.STRING },
            phone: { type: Type.STRING },
            location: { type: Type.STRING },
            linkedinUrl: { type: Type.STRING },
            portfolioUrl: { type: Type.STRING },
            summary: { type: Type.STRING },
            targetRoles: { type: Type.ARRAY, items: { type: Type.STRING } },
            targetCountry: { type: Type.STRING },
            experience: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  company: { type: Type.STRING },
                  role: { type: Type.STRING },
                  dates: { type: Type.STRING },
                  location: { type: Type.STRING },
                  bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['company', 'role', 'dates', 'location', 'bullets'],
              },
            },
            projects: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  techStack: { type: Type.STRING },
                  link: { type: Type.STRING },
                  bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['name', 'techStack', 'link', 'bullets'],
              },
            },
            skillGroups: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING },
                  skills: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['category', 'skills'],
              },
            },
            education: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  institution: { type: Type.STRING },
                  degree: { type: Type.STRING },
                  dates: { type: Type.STRING },
                  gpa: { type: Type.STRING },
                },
                required: ['institution', 'degree', 'dates'],
              },
            },
            faqs: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  answer: { type: Type.STRING },
                },
                required: ['question', 'answer'],
              },
            },
          },
          required: ['fullName', 'summary', 'targetRoles', 'experience', 'projects', 'skillGroups', 'education'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const withIds = {
      ...parsed,
      rawResumeText: extractedPlainText.slice(0, 45000),
      experience: (parsed.experience ?? []).map((e: Record<string, unknown>, idx: number) => ({
        id: `exp_${Date.now()}_${idx}`,
        ...e,
      })),
      projects: (parsed.projects ?? []).map((p: Record<string, unknown>, idx: number) => ({
        id: `proj_${Date.now()}_${idx}`,
        ...p,
      })),
      skillGroups: (parsed.skillGroups ?? []).map((s: Record<string, unknown>, idx: number) => ({
        id: `skill_${Date.now()}_${idx}`,
        ...s,
      })),
      education: (parsed.education ?? []).map((ed: Record<string, unknown>, idx: number) => ({
        id: `edu_${Date.now()}_${idx}`,
        ...ed,
      })),
      faqs: (parsed.faqs ?? []).map((f: Record<string, unknown>, idx: number) => ({
        id: `faq_${Date.now()}_${idx}`,
        ...f,
      })),
    };

    res.json({ profile: withIds });
  } catch (err) {
    console.error('Profile parse error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to parse resume.' });
  }
});

// 2. Server-Side Job Discovery (Greenhouse, Lever, Ashby, LinkedIn, Indeed)
app.post('/api/jobs/discover', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body as {
      targetRoles?: string[];
      targetCountry?: string;
      remoteOnly?: boolean;
      targetCompanies?: Array<{ name: string; atsType: string; boardTokenOrUrl: string; enabled: boolean }>;
      boards?: string[];
    };

    const targetRoles = Array.isArray(body.targetRoles) ? body.targetRoles.filter((r) => typeof r === 'string' && r.trim()) : [];
    const targetCountry = typeof body.targetCountry === 'string' ? body.targetCountry.trim() : '';
    const remoteOnly = Boolean(body.remoteOnly);
    const companies = Array.isArray(body.targetCompanies) ? body.targetCompanies.filter((c) => c.enabled) : [];
    const enabledBoards = Array.isArray(body.boards) ? body.boards : ['greenhouse', 'lever', 'ashby', 'linkedin', 'indeed'];

    if (targetRoles.length === 0) {
      res.status(400).json({ error: 'Add at least one Target Role in Master Profile before scanning job boards.' });
      return;
    }

    const discovered: Array<{
      id: string;
      company: string;
      title: string;
      location: string;
      remote: boolean;
      source: string;
      url: string;
      postedAt?: string;
      description: string;
    }> = [];
    const warnings: string[] = [];

    // Helper for scraping Target Companies
    await Promise.allSettled(
      companies.map(async (comp) => {
        const token = extractBoardToken(comp.boardTokenOrUrl, comp.atsType);
        if (!token) return;

        if (comp.atsType === 'greenhouse' && enabledBoards.includes('greenhouse')) {
          try {
            const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(token)}/jobs?content=true`;
            const { text } = await safeFetchText(url);
            const data = JSON.parse(text) as {
              jobs?: Array<{
                id: number;
                title: string;
                absolute_url: string;
                location?: { name?: string };
                updated_at?: string;
                content?: string;
              }>;
            };
            for (const job of data.jobs ?? []) {
              const loc = job.location?.name ?? '';
              const desc = job.content ? htmlToPlainText(job.content) : '';
              if (
                matchesTargetRoles(job.title, targetRoles) &&
                matchesCountry(loc, desc, targetCountry, remoteOnly) &&
                matchesRemote(loc, job.title, desc, remoteOnly)
              ) {
                discovered.push({
                  id: `gh_${token}_${job.id}`,
                  company: comp.name,
                  title: job.title,
                  location: loc || (remoteOnly ? 'Remote' : targetCountry),
                  remote: matchesRemote(loc, job.title, desc, true),
                  source: 'greenhouse',
                  url: job.absolute_url,
                  postedAt: job.updated_at,
                  description: desc.slice(0, 6000),
                });
              }
            }
          } catch (err) {
            warnings.push(`Greenhouse (${comp.name}): ${err instanceof Error ? err.message : 'Fetch failed'}`);
          }
        } else if (comp.atsType === 'lever' && enabledBoards.includes('lever')) {
          try {
            const url = `https://api.lever.co/v0/postings/${encodeURIComponent(token)}?mode=json`;
            const { text } = await safeFetchText(url);
            const jobs = JSON.parse(text) as Array<{
              id: string;
              text: string;
              hostedUrl: string;
              createdAt?: number;
              categories?: { location?: string; commitment?: string };
              workplaceType?: string;
              descriptionPlain?: string;
            }>;
            for (const job of jobs ?? []) {
              const loc = `${job.categories?.location ?? ''} ${job.workplaceType ?? ''}`.trim();
              const desc = job.descriptionPlain ?? '';
              if (
                matchesTargetRoles(job.text, targetRoles) &&
                matchesCountry(loc, desc, targetCountry, remoteOnly) &&
                matchesRemote(loc, job.text, desc, remoteOnly)
              ) {
                discovered.push({
                  id: `lever_${token}_${job.id}`,
                  company: comp.name,
                  title: job.text,
                  location: job.categories?.location || loc || targetCountry,
                  remote: matchesRemote(loc, job.text, desc, true),
                  source: 'lever',
                  url: job.hostedUrl,
                  postedAt: job.createdAt ? new Date(job.createdAt).toISOString() : undefined,
                  description: desc.slice(0, 6000),
                });
              }
            }
          } catch (err) {
            warnings.push(`Lever (${comp.name}): ${err instanceof Error ? err.message : 'Fetch failed'}`);
          }
        } else if (comp.atsType === 'ashby' && enabledBoards.includes('ashby')) {
          try {
            const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(token)}`;
            const { text } = await safeFetchText(url);
            const data = JSON.parse(text) as {
              jobs?: Array<{
                id: string;
                title: string;
                location?: string;
                isRemote?: boolean;
                jobUrl?: string;
                publishedAt?: string;
                descriptionPlain?: string;
              }>;
            };
            for (const job of data.jobs ?? []) {
              const loc = `${job.location ?? ''} ${job.isRemote ? 'Remote' : ''}`.trim();
              const desc = job.descriptionPlain ?? '';
              if (
                matchesTargetRoles(job.title, targetRoles) &&
                matchesCountry(loc, desc, targetCountry, remoteOnly) &&
                (!remoteOnly || Boolean(job.isRemote) || matchesRemote(loc, job.title, desc, true))
              ) {
                discovered.push({
                  id: `ashby_${token}_${job.id}`,
                  company: comp.name,
                  title: job.title,
                  location: job.location || (job.isRemote ? 'Remote' : targetCountry),
                  remote: Boolean(job.isRemote) || matchesRemote(loc, job.title, desc, true),
                  source: 'ashby',
                  url: job.jobUrl || `https://jobs.ashbyhq.com/${encodeURIComponent(token)}/${encodeURIComponent(job.id)}`,
                  postedAt: job.publishedAt,
                  description: desc.slice(0, 6000),
                });
              }
            }
          } catch (err) {
            warnings.push(`Ashby (${comp.name}): ${err instanceof Error ? err.message : 'Fetch failed'}`);
          }
        }
      })
    );

    // Public LinkedIn guest search across Target Roles + Country
    if (enabledBoards.includes('linkedin')) {
      for (const role of targetRoles.slice(0, 3)) {
        try {
          const params = new URLSearchParams({
            keywords: role,
            location: targetCountry || 'United States',
            ...(remoteOnly ? { f_WT: '2' } : {}),
          });
          const url = `https://www.linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?${params.toString()}`;
          const { text } = await safeFetchText(url, 8000);
          const $ = cheerio.load(text);
          $('li').each((idx, el) => {
            if (idx >= 12) return;
            const title = $(el).find('h3.base-search-card__title').text().trim();
            const company = $(el).find('h4.base-search-card__subtitle').text().trim();
            const location = $(el).find('span.job-search-card__location').text().trim();
            const link = $(el).find('a.base-card__full-link').attr('href')?.split('?')[0] || '';
            const timeAttr = $(el).find('time').attr('datetime') || '';
            if (
              title &&
              company &&
              link &&
              matchesTargetRoles(title, targetRoles) &&
              matchesCountry(location, title, targetCountry, remoteOnly) &&
              matchesRemote(location, title, '', remoteOnly)
            ) {
              discovered.push({
                id: `li_${Buffer.from(link).toString('base64url').slice(0, 24)}`,
                company,
                title,
                location: location || (remoteOnly ? 'Remote' : targetCountry),
                remote: matchesRemote(location, title, '', true),
                source: 'linkedin',
                url: link,
                postedAt: timeAttr || undefined,
                description: `${title} at ${company} (${location}). Paste or extract full JD inside Tailor Studio for deeper optimization.`,
              });
            }
          });
        } catch (err) {
          warnings.push(`LinkedIn (${role}): ${err instanceof Error ? err.message : 'Rate-limited or unavailable'}`);
        }
      }
    }

    // Public Indeed search across Target Roles + Country
    if (enabledBoards.includes('indeed')) {
      for (const role of targetRoles.slice(0, 2)) {
        try {
          const params = new URLSearchParams({
            q: remoteOnly ? `${role} remote` : role,
            l: targetCountry || 'United States',
            ...(remoteOnly ? { sc: '0kf:attr(DSQF7);' } : {}),
          });
          const url = `https://www.indeed.com/jobs?${params.toString()}`;
          const { text } = await safeFetchText(url, 8000);
          const $ = cheerio.load(text);
          const cards = $('.job_seen_beacon, .resultContent');
          cards.each((idx, el) => {
            if (idx >= 10) return;
            const titleEl = $(el).find('h2.jobTitle a, a.jcs-JobTitle');
            const title = titleEl.text().trim();
            const href = titleEl.attr('href') || '';
            const company = $(el).find('[data-testid="company-name"], .companyName').text().trim();
            const location = $(el).find('[data-testid="text-location"], .companyLocation').text().trim();
            const snippet = $(el).find('.job-snippet').text().trim();
            if (
              title &&
              company &&
              matchesTargetRoles(title, targetRoles) &&
              matchesCountry(location, snippet, targetCountry, remoteOnly) &&
              matchesRemote(location, title, snippet, remoteOnly)
            ) {
              const fullUrl = href.startsWith('http') ? href : `https://www.indeed.com${href}`;
              discovered.push({
                id: `indeed_${Buffer.from(fullUrl).toString('base64url').slice(0, 24)}`,
                company,
                title,
                location: location || (remoteOnly ? 'Remote' : targetCountry),
                remote: matchesRemote(location, title, snippet, true),
                source: 'indeed',
                url: fullUrl,
                description: snippet || `${title} at ${company} (${location}).`,
              });
            }
          });
        } catch (err) {
          warnings.push(`Indeed (${role}): ${err instanceof Error ? err.message : 'Rate-limited or unavailable'}`);
        }
      }
    }

    // Deduplicate by company+title
    const seen = new Set<string>();
    const uniqueJobs = discovered.filter((j) => {
      const key = `${j.company.toLowerCase()}::${j.title.toLowerCase()}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    res.json({
      jobs: uniqueJobs.slice(0, 80),
      warnings,
      scannedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Job discovery error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Job discovery failed.' });
  }
});

// 3. 1-Tap & Batch Gemini Fit Scoring
app.post('/api/jobs/score', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const ai = getGeminiClient();
    const { profile, jobs } = req.body as {
      profile?: Record<string, unknown>;
      jobs?: Array<{ id: string; company: string; title: string; location: string; description: string }>;
    };

    if (!profile || !Array.isArray(jobs) || jobs.length === 0) {
      res.status(400).json({ error: 'Profile and at least one job are required for Fit Scoring.' });
      return;
    }

    const compactProfile = {
      summary: profile.summary,
      targetRoles: profile.targetRoles,
      skillGroups: profile.skillGroups,
      experience: Array.isArray(profile.experience) ? profile.experience.slice(0, 6) : [],
      projects: Array.isArray(profile.projects) ? profile.projects.slice(0, 4) : [],
    };

    const compactJobs = jobs.slice(0, 15).map((j) => ({
      id: j.id,
      company: j.company,
      title: j.title,
      location: j.location,
      description: (j.description || '').slice(0, 2200),
    }));

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Score how well the candidate profile matches each job posting from 0 to 100.\n\nCANDIDATE PROFILE:\n${JSON.stringify(compactProfile)}\n\nJOBS:\n${JSON.stringify(compactJobs)}`,
      config: {
        systemInstruction: 'You are a rigorous technical recruiter evaluating resume-to-job fit. Return realistic integer scores 0-100, concise 1-2 sentence summaries, matched keywords, and key missing keywords.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            results: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  score: { type: Type.INTEGER },
                  summary: { type: Type.STRING },
                  matchedKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                  missingKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['id', 'score', 'summary', 'matchedKeywords', 'missingKeywords'],
              },
            },
          },
          required: ['results'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{"results":[]}').trim());
    res.json(parsed);
  } catch (err) {
    console.error('Fit scoring error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Fit scoring failed.' });
  }
});

// 4. Extract Job Description from URL (with SSRF guard)
app.post('/api/jobs/extract-jd', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!rawUrl) {
      res.status(400).json({ error: 'Job URL is required.' });
      return;
    }

    const { text, contentType, finalUrl } = await safeFetchText(rawUrl, 10000);
    let title = '';
    let company = '';
    let extractedText = '';

    if (contentType.includes('application/json')) {
      extractedText = text.slice(0, 30000);
    } else {
      const $ = cheerio.load(text);
      title = $('meta[property="og:title"]').attr('content') || $('h1').first().text().trim() || $('title').text().trim();
      company = $('meta[property="og:site_name"]').attr('content') || '';
      $('script, style, noscript, svg, nav, footer').remove();
      const mainBlock = $('main, article, [class*="description"], [id*="description"], .job-description, #job-details').first();
      const rawBody = (mainBlock.length ? mainBlock.text() : $('body').text()) || '';
      extractedText = rawBody.replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim().slice(0, 30000);
    }

    if (!extractedText || extractedText.length < 40) {
      res.status(422).json({ error: 'Could not extract job description from that page. Paste the JD text directly.' });
      return;
    }

    res.json({ title: title.slice(0, 200), company: company.slice(0, 150), jdText: extractedText, finalUrl });
  } catch (err) {
    console.error('JD extraction error:', err);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to extract JD URL.' });
  }
});

// 5. Tailor Studio Optimization (1 Page or 2 Pages + keyword/point boosting)
app.post('/api/tailor/optimize', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const ai = getGeminiClient();
    const {
      profile,
      jdText,
      pageMode = 1,
      targetRole = '',
      targetCompany = '',
      boostKeywords = [],
      boostPoints = [],
    } = req.body as {
      profile?: Record<string, unknown>;
      jdText?: string;
      pageMode?: 1 | 2;
      targetRole?: string;
      targetCompany?: string;
      boostKeywords?: string[];
      boostPoints?: string[];
    };

    if (!profile || !jdText || jdText.trim().length < 20) {
      res.status(400).json({ error: 'Master Profile and Job Description text are required.' });
      return;
    }

    const densityDirective =
      pageMode === 1
        ? 'Target a strict 1-PAGE ATS resume: select the top 3-4 most relevant experiences (2-3 crisp bullets each) and up to 2 projects (1-2 bullets each).'
        : 'Target a comprehensive 2-PAGE ATS resume: include full relevant experience (3-5 bullets each) and up to 4 relevant projects (2-3 bullets each).';

    const prompt = `Tailor the candidate's Master Profile for the following Job Description.
${densityDirective}
Target Company: ${targetCompany || 'Not specified'}
Target Role: ${targetRole || 'Infer from JD'}
Priority Boost Keywords to emphasize authentically where supported: ${JSON.stringify(boostKeywords)}
Priority Supporting Points to weave in: ${JSON.stringify(boostPoints)}

Never fabricate employers, degrees, or false credentials—reframe and sharpen authentic accomplishments with JD keywords and measurable impact.

CANDIDATE PROFILE:
${JSON.stringify(profile)}

JOB DESCRIPTION:
${jdText.slice(0, 20000)}`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        systemInstruction: 'You are an executive ATS resume strategist. Return clean, ATS-parseable single-column content tailored precisely to the job description.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            targetRole: { type: Type.STRING },
            targetCompany: { type: Type.STRING },
            summary: { type: Type.STRING },
            matchedKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
            supportingPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
            skillGroups: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  category: { type: Type.STRING },
                  skills: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['category', 'skills'],
              },
            },
            experience: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  company: { type: Type.STRING },
                  role: { type: Type.STRING },
                  dates: { type: Type.STRING },
                  location: { type: Type.STRING },
                  bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['company', 'role', 'dates', 'location', 'bullets'],
              },
            },
            projects: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  techStack: { type: Type.STRING },
                  link: { type: Type.STRING },
                  bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                },
                required: ['name', 'techStack', 'link', 'bullets'],
              },
            },
          },
          required: ['targetRole', 'targetCompany', 'summary', 'matchedKeywords', 'missingKeywords', 'supportingPoints', 'skillGroups', 'experience', 'projects'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    const normalized = {
      pageMode: pageMode === 2 ? 2 : 1,
      targetRole: parsed.targetRole || targetRole,
      targetCompany: parsed.targetCompany || targetCompany,
      summary: parsed.summary || '',
      boostedKeywords: Array.isArray(boostKeywords) ? boostKeywords : [],
      matchedKeywords: parsed.matchedKeywords ?? [],
      missingKeywords: parsed.missingKeywords ?? [],
      supportingPoints: parsed.supportingPoints ?? [],
      skillGroups: (parsed.skillGroups ?? []).map((sg: Record<string, unknown>, idx: number) => ({
        id: `tsg_${Date.now()}_${idx}`,
        ...sg,
      })),
      experience: (parsed.experience ?? []).map((exp: { bullets?: string[] }, idx: number) => ({
        id: `texp_${Date.now()}_${idx}`,
        ...exp,
        included: true,
        bullets: (exp.bullets ?? []).map((b: string, bIdx: number) => ({
          id: `tb_${Date.now()}_${idx}_${bIdx}`,
          text: b,
          included: true,
          boosted: false,
        })),
      })),
      projects: (parsed.projects ?? []).map((proj: { bullets?: string[] }, idx: number) => ({
        id: `tproj_${Date.now()}_${idx}`,
        ...proj,
        included: true,
        bullets: (proj.bullets ?? []).map((b: string, bIdx: number) => ({
          id: `tpb_${Date.now()}_${idx}_${bIdx}`,
          text: b,
          included: true,
          boosted: false,
        })),
      })),
    };

    res.json({ tailored: normalized });
  } catch (err) {
    console.error('Tailor optimize error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Resume tailoring failed.' });
  }
});

// 6. Tailored Cover Letter Generation
app.post('/api/tailor/cover-letter', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const ai = getGeminiClient();
    const { profile, jdText, targetRole = '', targetCompany = '', tailoredSummary = '' } = req.body as {
      profile?: Record<string, unknown>;
      jdText?: string;
      targetRole?: string;
      targetCompany?: string;
      tailoredSummary?: string;
    };

    if (!profile || !jdText || jdText.trim().length < 20) {
      res.status(400).json({ error: 'Profile and Job Description are required to generate a cover letter.' });
      return;
    }

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: `Write a crisp, high-conviction 3-4 paragraph cover letter (under 350 words) for ${targetRole || 'this role'} at ${targetCompany || 'the company'}. Use the candidate's real achievements, avoid generic filler, and format cleanly for immediate submission.\n\nCANDIDATE:\n${JSON.stringify({
        fullName: profile.fullName,
        email: profile.email,
        location: profile.location,
        summary: tailoredSummary || profile.summary,
        experience: Array.isArray(profile.experience) ? profile.experience.slice(0, 4) : [],
      })}\n\nJOB DESCRIPTION:\n${jdText.slice(0, 15000)}`,
      config: {
        systemInstruction: 'You are an executive career writer. Produce clear, human, non-cliché cover letters ready to send.',
      },
    });

    res.json({ coverLetter: (response.text ?? '').trim() });
  } catch (err) {
    console.error('Cover letter error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Cover letter generation failed.' });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ApplyPilot server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
