'use client';
import { useState } from 'react';
import { ArrowLeft, BookPlus, CircleCheck, MessagesSquare, Pencil, Trash2 } from 'lucide-react';
import { MarkdownRenderer } from '@/components/markdown-renderer';
import { useTimeZone } from '@/contexts/TimeZoneContext';
import { formatDateTime } from '@/lib/date-time';
import type { Note } from '@/lib/learn/model';
import { api, errorText, useCopy } from './common';
import { Photo } from './input';

export function Detail({
    note,
    back,
    chat,
    edit,
    redo,
    refresh,
    notify,
}: {
    note: Note;
    back: () => void;
    chat: () => void;
    edit: () => void;
    redo: () => void;
    refresh: () => void;
    notify: (s: string) => void;
}) {
    const { timeZone } = useTimeZone();
    const { l, causeName, subjectName } = useCopy();
    const [busy, setBusy] = useState(false);
    const ai = !!note.taskId,
        done = note.masteryLevel === 2;
    async function mutate(remove = false) {
        if (remove && !confirm(l.reallyDelete)) return;
        setBusy(true);
        try {
            await api(
                '/api/error-items/' + note.id + (remove ? '/delete' : ''),
                remove ? 'DELETE' : 'PUT',
                remove ? undefined : { masteryLevel: done ? 0 : 2, expectedUpdatedAt: note.updatedAt },
            );
            if (remove) back();
            else refresh();
        } catch (e) {
            notify(errorText(e, l));
        } finally {
            setBusy(false);
        }
    }
    const part = (label: string, body: string, cls = '') => (
        <div className={'section ' + cls}>
            <h3>{label}</h3>
            <MarkdownRenderer content={body || l.missing} />
        </div>
    );
    return (
        <>
            <button className="back" onClick={back}>
                <ArrowLeft />
                {l.back}
            </button>
            <div className="line headnote wrap">
                <div className="row">
                    <h1>{ai ? (note.local ? l.local : l.ai) : l.detail}</h1>
                    <span className={'tag ' + (done ? 'ok' : 'gray')}>{ai ? l.pending : done ? l.mastered : l.review}</span>
                </div>
                {ai ? (
                    <button className="link" onClick={redo}>
                        <Pencil />
                        {l.change}
                    </button>
                ) : (
                    <button className="link" disabled={busy} onClick={() => mutate()}>
                        <CircleCheck />
                        {done ? l.undoMark : l.mark}
                    </button>
                )}
            </div>
            <div className="work">
                <div className="panel padded stack">
                    <div className="line">
                        <h2>{l.original}</h2>
                        <span className="tag">{subjectName(note.subject)}</span>
                    </div>
                    <Photo url={note.originalImageUrl} />
                    <MarkdownRenderer content={note.questionText} />
                    {note.wrongAnswerText && part(l.wrong, note.wrongAnswerText)}
                    <div className="row wrap">
                        {note.knowledgePoints.map((t, i) => (
                            <span className="tag" key={i}>
                                {t}
                            </span>
                        ))}
                    </div>
                    {note.userNotes && part(l.notes, note.userNotes)}
                    {note.source && part(l.source, note.source)}
                    {!ai && (
                        <div className="line">
                            <button className="link danger" disabled={busy} onClick={() => mutate(true)}>
                                <Trash2 />
                                {l.delete}
                            </button>
                            <small>{note.createdAt && formatDateTime(note.createdAt, 'yyyy-MM-dd', timeZone)}</small>
                        </div>
                    )}
                </div>
                <div className="panel padded stack">
                    {part(l.answer, note.answerText, 'answer')}
                    <h3>{l.analysis}</h3>
                    <MarkdownRenderer content={note.analysis || l.missing} />
                    {part(l.reason + ' · ' + causeName(note.errorType), note.mistakeAnalysis)}
                    {ai && <small>{l.check}</small>}
                    <div className="actionbar">
                        <button className="secondary" onClick={chat}>
                            <MessagesSquare />
                            {l.ask}
                        </button>
                        <button className="primary" onClick={edit}>
                            {ai ? <BookPlus /> : <Pencil />}
                            {ai ? l.entry : l.edit}
                        </button>
                    </div>
                </div>
            </div>
        </>
    );
}
