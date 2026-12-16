import { Camera, Keyboard, NotebookPen } from 'lucide-vue-next';
export const entries = [
  ['photo', 'photoText', 'photo', Camera],
  ['text', 'textText', 'text', Keyboard],
  ['direct', 'directText', 'edit', NotebookPen],
] as const;
