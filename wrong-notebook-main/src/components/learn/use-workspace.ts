'use client';
import { useState, useEffect, useCallback } from 'react';
import { blank } from '@/lib/learn/model';
import type { Note, Profile, Summary } from '@/lib/learn/model';
import { api, errorText, useCopy } from './common';
import type { Page } from './common';
interface StudentData {
    summary: Summary;
    user: Profile;
    note: Note | null;
    key: string;
}
interface StoredNote extends Omit<Note, 'subject' | 'knowledgePoints'> {
    tags: { name: string }[];
}

async function loadNote(item: string | null, draft: string | null, summary: Summary, signal: AbortSignal) {
    if (draft) {
        const response = await api<{ note: Note }>(
            '/api/learn/tutor?draft=1&id=' + encodeURIComponent(draft),
            'GET',
            undefined,
            signal,
        );
        return { ...blank, ...response.note };
    }
    if (!item) return null;
    const response = await api<StoredNote>('/api/error-items/' + encodeURIComponent(item), 'GET', undefined, signal);
    const note: Note = {
        ...blank,
        id: response.id,
        createdAt: response.createdAt,
        updatedAt: response.updatedAt,
        masteryLevel: response.masteryLevel,
        subject: summary.books.find((b) => b.id === response.subjectId)?.subject || '其他',
        subjectId: response.subjectId || '',
        questionText: response.questionText || '',
        originalImageUrl: response.originalImageUrl || '',
        analysis: response.analysis || '',
        answerText: response.answerText || '',
        wrongAnswerText: response.wrongAnswerText || '',
        mistakeAnalysis: response.mistakeAnalysis || '',
        source: response.source || '',
        userNotes: response.userNotes || '',
        errorType: response.errorType || '待确认',
        knowledgePoints: response.tags.map((t) => t.name),
    };
    return note;
}

export function useWorkspace(page: Page, key: string, serialized: string) {
    const { l } = useCopy();
    const [data, setData] = useState<StudentData | null>(null),
        [error, setError] = useState(''),
        [counter, setCounter] = useState(0);
    const refresh = useCallback(() => setCounter((v) => v + 1), []);
    useEffect(() => {
        const ctrl = new AbortController();
        const query = new URLSearchParams(serialized);
        const item = query.get('item'),
            draft = query.get('draft');
        const list = new URLSearchParams();
        if (page === 'book')
            for (const k of ['subject', 'from', 'to', 'tag', 'q', 'page', 'cause']) {
                const v = query.get(k);
                if (v) list.set(k, v);
            }
        list.set('limit', page === 'book' ? '15' : page === 'home' ? '4' : '1');
        async function load() {
            const [summary, user] = await Promise.all([
                api<Summary>('/api/learn?' + list, 'GET', undefined, ctrl.signal),
                api<Profile>('/api/user', 'GET', undefined, ctrl.signal),
            ]);
            const note = await loadNote(item, draft, summary, ctrl.signal);
            if (!ctrl.signal.aborted) {
                setData({ key, summary, user, note });
                setError('');
            }
        }
        void load().catch((e) => {
            if (!ctrl.signal.aborted) setError(errorText(e, l));
        });
        return () => ctrl.abort();
    }, [serialized, key, page, counter, l]);

    return { data, setData, error, refresh };
}
