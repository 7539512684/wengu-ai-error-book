export const subjects = ['数学', '英语', '物理', '语文', '化学', '生物', '历史', '地理', '政治', '科学', '其他'] as const;
export const causes = ['概念理解', '审题疏忽', '计算错误', '方法不当', '其他', '待确认'] as const;
export const palette = [
    '#7969ee',
    '#25a68c',
    '#eb9853',
    '#df7897',
    '#599fe8',
    '#8fa746',
    '#bc7c56',
    '#239cba',
    '#8c89b0',
    '#bd73de',
    '#9196b1',
];
export const blank = {
    questionText: '',
    answerText: '',
    wrongAnswerText: '',
    analysis: '',
    mistakeAnalysis: '',
    errorType: '待确认',
    subject: '',
    subjectId: '',
    userNotes: '',
    knowledgePoints: [] as string[],
    originalImageUrl: '',
    source: '',
};
export type Note = typeof blank & {
    id?: string;
    taskId?: string;
    updatedAt?: string;
    masteryLevel?: number;
    local?: boolean;
    createdAt?: string;
};
export type Entry = {
    id: string;
    questionText: string;
    tags: { name: string }[];
    subject: string;
    masteryLevel: number;
    date: string;
    time: string;
};
export type Profile = { name: string; email: string; educationStage: string | null; aiDataConsentAt: string | null };
export type Summary = {
    items: Entry[];
    total: number;
    books: { id: string; name: string; subject: string }[];
    drafts: { id: string; inputText: string }[];
    today: string;
    local: boolean;
    localOcr: boolean;
    doubao: boolean;
    configured: boolean;
};
export type Stats = {
    total: number;
    mastered: number;
    days: { name: string; count: number }[];
    subjects: { name: string; count: number; mastered: number }[];
    causes: { name: string; count: number }[];
    tags: { name: string; count: number }[];
};
export type Suggestion = Partial<Pick<Note, 'answerText' | 'analysis' | 'mistakeAnalysis'>>;
export type Message = { role: string; content: string; suggestion?: Suggestion | null; baseVersion?: string | null };
export const example = '解方程 x² − 5x + 6 = 0。';
