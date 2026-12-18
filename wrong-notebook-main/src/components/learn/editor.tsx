'use client';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Check, Eraser, ImagePlus, X } from 'lucide-react';
import { blank, causes, subjects } from '@/lib/learn/model';
import type { Note, Summary } from '@/lib/learn/model';
import { api, errorText, Modal, Notice, useCopy } from './common';
import { Photo, photoData } from './input';

interface Props {
    initial: Note;
    books: Summary['books'];
    close: () => void;
    saved: (id: string, duplicate: boolean) => void;
}
export function Editor({ initial, books, close, saved }: Props) {
    const { l } = useCopy();
    const [note, setNote] = useState(initial),
        [tags, setTags] = useState(initial.knowledgePoints.join('、'));
    const [error, setError] = useState(''),
        [dirty, setDirty] = useState(false),
        [busy, setBusy] = useState(false);
    const old = !!initial.id,
        draft = !!initial.taskId;
    const matching = books.filter((b) => b.subject === note.subject);
    function change(patch: Partial<Note>) {
        setNote({ ...note, ...patch });
        setDirty(true);
    }
    function dismiss() {
        if (!dirty || confirm(l.leave)) close();
    }
    function text(
        k: 'questionText' | 'wrongAnswerText' | 'analysis' | 'answerText' | 'mistakeAnalysis' | 'source' | 'userNotes',
        title: string,
        rows = 2,
    ) {
        return (
            <label className="field wide">
                {title}
                {k === 'questionText' ? ' *' : ''}
                <textarea
                    rows={rows}
                    required={k === 'questionText'}
                    value={note[k]}
                    maxLength={
                        k === 'source'
                            ? 200
                            : k === 'userNotes'
                              ? 10000
                              : k === 'analysis' || k === 'mistakeAnalysis'
                                ? 50000
                                : 20000
                    }
                    onChange={(e) => change({ [k]: e.target.value })}
                />
            </label>
        );
    }
    async function submit(e: FormEvent) {
        e.preventDefault();
        if (!note.questionText.trim() || !note.subject || busy) return;
        setBusy(true);
        setError('');
        try {
            const knowledgePoints = [
                ...new Set(
                    tags
                        .split(/[、,，\n]/)
                        .map((t) => t.trim())
                        .filter(Boolean),
                ),
            ];
            if (knowledgePoints.length > 50 || knowledgePoints.some((t) => t.length > 200)) {
                setError(l.tooLong);
                return;
            }
            const subjectId =
                note.subjectId ||
                matching[0]?.id ||
                (await api<{ id: string }>('/api/learn', 'POST', { subject: note.subject })).id;
            const fields = {
                subjectId,
                questionText: note.questionText.trim(),
                wrongAnswerText: note.wrongAnswerText,
                analysis: note.analysis,
                answerText: note.answerText,
                mistakeAnalysis: note.mistakeAnalysis,
                userNotes: note.userNotes,
                source: note.source,
                errorType: note.errorType,
                knowledgePoints,
            };
            const url = old
                ? '/api/error-items/' + initial.id
                : draft
                  ? '/api/import-tasks/' + initial.taskId + '/confirm'
                  : '/api/error-items';
            const result = await api<{ id: string; duplicate?: boolean; importTask?: { errorItemId: string } }>(
                url,
                old ? 'PUT' : 'POST',
                old
                    ? { ...fields, expectedUpdatedAt: initial.updatedAt }
                    : { ...fields, recognizedGradeSemester: null, originalImageUrl: note.originalImageUrl },
            );
            saved(result.importTask?.errorItemId || result.id, !!result.duplicate);
        } catch (e) {
            setError(errorText(e, l));
        } finally {
            setBusy(false);
        }
    }
    return (
        <Modal
            title={old ? l.edit : l.entry}
            close={dismiss}
            busy={busy}
            foot={
                <>
                    <button className="secondary" disabled={busy} onClick={dismiss}>
                        {l.cancel}
                    </button>
                    <button
                        form="note-editor"
                        disabled={busy || !note.subject || !note.questionText.trim()}
                        className="primary"
                    >
                        <Check />
                        {busy ? l.getting : l.save}
                    </button>
                </>
            }
        >
            <div className="line wrap">
                <small>
                    {draft ? l.prefill : old ? l.edit : l.noAI} · * {l.required}
                </small>
                <div className="row">
                    {draft && (
                        <button
                            className="link"
                            onClick={() => {
                                if (!confirm(l.restoreConfirm)) return;
                                setNote(initial);
                                setTags(initial.knowledgePoints.join('、'));
                                setDirty(false);
                            }}
                        >
                            {l.restore}
                        </button>
                    )}
                    <button
                        className="link"
                        onClick={() => {
                            if (!confirm(l.clearConfirm)) return;
                            setNote({ ...blank, originalImageUrl: initial.originalImageUrl });
                            setTags('');
                            setDirty(true);
                        }}
                    >
                        <Eraser />
                        {l.clear}
                    </button>
                </div>
            </div>
            <form className="fields" id="note-editor" onSubmit={submit}>
                <Classification note={note} change={change} matching={matching} />
                {note.originalImageUrl ? (
                    <div className="line wide">
                        <Photo url={note.originalImageUrl} />
                        {!old && !draft && (
                            <button
                                type="button"
                                aria-label={l.removeImg}
                                className="iconbtn"
                                onClick={() => change({ originalImageUrl: '' })}
                            >
                                <X />
                            </button>
                        )}
                    </div>
                ) : (
                    !old &&
                    !draft && (
                        <label className="link wide">
                            <ImagePlus />
                            {l.addImage}
                            <input
                                type="file"
                                accept="image/*"
                                hidden
                                onChange={async (e) => {
                                    const f = e.target.files?.[0];
                                    if (f) {
                                        try {
                                            change({ originalImageUrl: await photoData(f) });
                                        } catch {
                                            setError(l.imgError);
                                        }
                                    }
                                }}
                            />
                        </label>
                    )
                )}
                {text('questionText', l.question, 3)}
                {text('wrongAnswerText', l.wrong)}
                <label className="field wide">
                    {l.tags}
                    <input
                        name="tags"
                        value={tags}
                        onChange={(e) => {
                            setDirty(true);
                            setTags(e.target.value);
                        }}
                        placeholder={l.tagHelp}
                    />
                </label>
                {text('mistakeAnalysis', l.reason)}
                {text('analysis', l.analysis, 4)}
                {text('answerText', l.answer)}
                {text('source', l.source, 1)}
                {text('userNotes', l.notes)}
            </form>
            <Notice value={error} />
        </Modal>
    );
}

function Classification({
    note,
    change,
    matching,
}: {
    note: Note;
    change: (patch: Partial<Note>) => void;
    matching: Summary['books'];
}) {
    const { l, subjectName, causeName } = useCopy();
    return (
        <>
            {' '}
            <label className="field">
                {l.subject} *
                <select required value={note.subject} onChange={(e) => change({ subject: e.target.value, subjectId: '' })}>
                    <option value="">{l.choose}</option>
                    {subjects.map((s) => (
                        <option key={s} value={s}>
                            {subjectName(s)}
                        </option>
                    ))}
                </select>
            </label>
            <label className="field">
                {l.category}
                <select value={note.errorType} onChange={(e) => change({ errorType: e.target.value })}>
                    {[...new Set([...causes, note.errorType])].filter(Boolean).map((c) => (
                        <option value={c} key={c}>
                            {causeName(c)}
                        </option>
                    ))}
                </select>
            </label>
            {matching.length > 1 && (
                <label className="field wide">
                    {l.notebook}
                    <select value={note.subjectId || matching[0].id} onChange={(e) => change({ subjectId: e.target.value })}>
                        {matching.map((b) => (
                            <option key={b.id} value={b.id}>
                                {b.name}
                            </option>
                        ))}
                    </select>
                </label>
            )}
        </>
    );
}
