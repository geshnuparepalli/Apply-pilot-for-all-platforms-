import { auth } from './firebase';

async function getIdTokenOrThrow(): Promise<string> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google to continue.');
  }
  return user.getIdToken();
}

export async function apiPostJson<T>(url: string, body: unknown): Promise<T> {
  const token = await getIdTokenOrThrow();
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `Request failed (${resp.status})`);
  }
  return data as T;
}

export async function apiPostForm<T>(url: string, formData: FormData): Promise<T> {
  const token = await getIdTokenOrThrow();
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    throw new Error(data.error || `Upload failed (${resp.status})`);
  }
  return data as T;
}
