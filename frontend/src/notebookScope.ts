import type { LocationQuery } from 'vue-router';
import type { Entry } from './model';
import { lang, subjectName, t } from './state';

const keys = ['subject', 'folder', 'unfiled', 'status', 'q', 'tag', 'cause', 'from', 'to', 'order'];
export const desktopPageSize = 6;
export const compactPageSize = 5;

export function notebookScope(query: LocationQuery) {
  const value = Number(query.page);
  const page = Number.isInteger(value) && value > 0 && value <= 100000 ? value : 1;
  const filters = Object.fromEntries(keys.map((key) => [key, String(query[key] || '')]));
  if (!filters.subject) filters.folder = filters.unfiled = '';
  if (filters.unfiled === '1') filters.folder = '';
  return { page, filters };
}

export function listParams(filters: Record<string, string>, page: number, limit = desktopPageSize) {
  const params = new URLSearchParams({ limit: String(limit), page: String(page) });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return params;
}

export function bookName(subject: string) {
  if (!subject) return t.value.book;
  return subjectName(subject) + (lang.value === 'zh' ? '' : ' ') + t.value.book;
}

export function noteTitle(note: Pick<Entry, 'knowledgePoints' | 'subject' | 'questionText'>) {
  return note.knowledgePoints.find(
    (point) => point.trim() && point !== note.subject && point !== note.questionText,
  );
}
