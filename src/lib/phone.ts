export interface PhoneSession {
  ok: boolean;
  code?: string;
  url?: string;
  error?: string;
}

export interface PhonePhoto {
  name: string;
  data: string;
}

export interface PhonePollResult {
  ok: boolean;
  photos?: PhonePhoto[];
  error?: string;
}

export async function startPhoneSession(): Promise<PhoneSession> {
  if (window.facet?.phone) {
    try {
      return await window.facet.phone.start();
    } catch {
      return { ok: false, error: 'The local phone relay could not start.' };
    }
  }
  try {
    const response = await fetch('/api/phone/start', {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ origin: window.location.origin }),
    });
    const data = (await response.json()) as PhoneSession;
    if (!response.ok || !data.ok || !data.code || !data.url) {
      return { ok: false, error: data.error || 'The local phone relay could not start.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'The local phone relay is not reachable.' };
  }
}

export async function pollPhoneSession(code: string): Promise<PhonePollResult> {
  if (window.facet?.phone) {
    try {
      return await window.facet.phone.poll(code);
    } catch {
      return { ok: false };
    }
  }
  try {
    const response = await fetch(`/api/phone/poll?code=${encodeURIComponent(code)}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    const data = (await response.json()) as PhonePollResult;
    return response.ok && data && typeof data.ok === 'boolean' ? data : { ok: false };
  } catch {
    return { ok: false };
  }
}

export async function stopPhoneSession(code: string): Promise<void> {
  if (window.facet?.phone) {
    try {
      await window.facet.phone.stop(code);
    } catch {
      // The session ends when the relay closes anyway.
    }
    return;
  }
  try {
    await fetch(`/api/phone/stop?code=${encodeURIComponent(code)}`, { method: 'POST' });
  } catch {
    // Best effort cleanup.
  }
}
