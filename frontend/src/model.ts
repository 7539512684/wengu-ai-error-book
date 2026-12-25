export const subjects = [
  '数学',
  '英语',
  '物理',
  '语文',
  '化学',
  '生物',
  '历史',
  '地理',
  '政治',
  '科学',
  '其他',
] as const;
export const causes = ['概念理解', '审题疏忽', '计算错误', '方法不当', '其他', '待确认'] as const;
export const palette = [
  '#4387d4',
  '#329a82',
  '#d38b43',
  '#c87588',
  '#8a78bc',
  '#78a361',
  '#bd8543',
  '#438e9e',
  '#80786c',
  '#b15e7d',
  '#747984',
];
export function subjectColor(subject: string) {
  const index = subjects.findIndex((s) => s === subject);
  return palette[index] || '#9691b5';
}
export const blank = {
  questionText: '',
  answerText: '',
  wrongAnswerText: '',
  analysis: '',
  mistakeAnalysis: '',
  errorType: '待确认',
  subject: '',
  folder: null as string | null,
  userNotes: '',
  knowledgePoints: [] as string[],
  originalImageUrl: '',
  source: '',
};
export type Focus = {
  key: 'subject' | 'cause' | 'tag';
  value: string;
  count: number;
};
export type Round = {
  id: string;
  items: {
    noteId: string;
    subject: string;
    title: string;
    rating?: number | null;
    attempt?: string;
  }[];
  current?: Note;
};
export type Stats = {
  focus?: Partial<Focus>;
  resume?: { id?: string; finished: number; total: number };
  roundLimit?: number;
  total: number;
  mastered: number;
  days: { name: string; count: number }[];
  subjects: { name: string; count: number; mastered: number }[];
  causes: { name: string; count: number }[];
  tags: { name: string; count: number }[];
};
export type Suggestion = Partial<Pick<Note, 'answerText' | 'analysis' | 'mistakeAnalysis'>>;
export const example = '解方程 x² − 5x + 6 = 0。';

export type Fields = typeof blank;
export type Note = Fields & {
  id: string;
  draft: boolean;
  local: boolean;
  version: number;
  masteryLevel: number;
  reviewCount?: number;
  lastReviewedAt?: number;
  createdAt: number;
};
export type Message = {
  role: string;
  content: string;
  suggestion?: Suggestion;
  baseVersion?: number;
};
export type Student = {
  id: string;
  email: string;
  name: string;
  stage: string;
  enrollment: string;
  avatar?: string;
  theme: 'system' | 'dark' | 'light';
  lang: 'zh' | 'en';
  aiConsent: boolean;
  configured: boolean;
};
export type LibraryNode = {
  id?: string;
  revision?: number;
  tone?: number;
  name: string;
  count: number;
  mastered: number;
};
export type Folder = LibraryNode;
export type SubjectBook = LibraryNode & {
  addedToday: number;
  cloth?: number | null;
  design?: 'auto' | 'geo' | 'photo';
  pattern?: number;
  archived?: boolean;
};
export type Entry = Pick<
  Note,
  'id' | 'questionText' | 'subject' | 'knowledgePoints' | 'masteryLevel' | 'errorType'
> & {
  folder?: string;
  version?: number;
  date: string;
  time: string;
};
export type Overview = {
  total: number;
  mastered: number;
  addedToday: number;
  subjects: SubjectBook[];
  archived?: SubjectBook[];
};
export type ReviewPreview = Pick<Note, 'subject' | 'questionText' | 'knowledgePoints'> & {
  noteId: string;
  round: string;
  finished: number;
  total: number;
};
export type Summary = {
  folders?: Folder[];
  automaticCount?: number;
  reviewPreview?: ReviewPreview;
  reviewTotal?: number;
  overview: Overview;
  items: Entry[];
  drafts: (Pick<Note, 'id' | 'version' | 'questionText'> & { subject?: string; updatedAt?: number })[];
  today: string;
  total: number;
};
