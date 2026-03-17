import type { TimelineFile, TimelineRef, User } from './types';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json() as Promise<T>;
}

export function listTimelines(): Promise<TimelineRef[]> {
  return request('/api/timelines');
}

export function loadTimeline(id: string): Promise<TimelineFile> {
  return request(`/api/timelines/${encodeURIComponent(id)}`);
}

export function createTimeline(data: TimelineFile): Promise<{ id: string }> {
  return request('/api/timelines', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export function saveTimeline(id: string, data: TimelineFile): Promise<{ id: string }> {
  return request(`/api/timelines/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export function deleteTimeline(id: string): Promise<void> {
  return request(`/api/timelines/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function getMe(): Promise<User | null> {
  return request('/auth/me');
}
