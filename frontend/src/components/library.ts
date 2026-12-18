import type { LibraryNode, Folder, Entry } from '../model';
import { api, request } from '../state';
import { swatches } from '../stores/covers';

export function updateNode(node: LibraryNode, action: string, values: Record<string, unknown> = {}) {
  if (!node.id) throw Error('stale');
  return api<{ batch?: string }>('/library/' + node.id, 'POST', {
    revision: node.revision,
    action,
    ...values,
  });
}
export function reorder(nodes: LibraryNode[], from: number, to: number) {
  const ids = nodes.map((n) => n.id);
  if (from < 0 || to < 0 || from >= ids.length || to >= ids.length || ids.includes(undefined))
    throw Error('stale');
  ids.splice(to, 0, ...ids.splice(from, 1));
  return updateNode(nodes[from], 'order', { order: ids });
}
export function folderColor(folders: Folder[], note: Entry) {
  const index = folders.findIndex((f) => f.name === note.folder);
  return swatches[folders[index]?.tone ?? (note.folder ? index % 10 : 10)]?.[0];
}
export async function exportBook(subject: string) {
  const res = await request('/backup?subject=' + encodeURIComponent(subject));
  const link = document.createElement('a');
  link.download = subject + '-错题本.json';
  const url = URL.createObjectURL(await res.blob());
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export function reorderArray<T>(items: T[], from: number, to: number) {
  const copy = [...items];
  copy.splice(to, 0, ...copy.splice(from, 1));
  return copy;
}
