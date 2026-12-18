'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { BookOpen, Check, Pencil, Send, X } from 'lucide-react';
import { MarkdownRenderer } from '@/components/markdown-renderer';
import type { Message, Note, Suggestion } from '@/lib/learn/model';
import { api, Art, errorText, Notice, useCopy } from './common';

interface Props {
    note: Note | null;
    local: boolean;
    close: () => void;
    authorize: () => Promise<boolean>;
    type: () => void;
    edit: (note: Note) => void;
    onPatch: (n: Note) => void;
    notify: (s: string) => void;
}
function ProposedChanges({
    patch,
    enabled,
    busy,
    draft,
    adopt,
}: {
    patch: Suggestion;
    enabled: boolean;
    busy: boolean;
    draft: boolean;
    adopt: (p: Suggestion) => void;
}) {
    const { l } = useCopy();
    const [selected, setSelected] = useState(patch);
    return (
        <div className="stack suggestion">
            <strong>{l.suggestion}</strong>
            {(['analysis', 'answerText', 'mistakeAnalysis'] as const).map((k) => {
                const value = patch[k];
                if (!value) return null;
                const toggle = () => {
                    const next = { ...selected };
                    if (next[k]) delete next[k];
                    else next[k] = value;
                    setSelected(next);
                };
                return (
                    <div key={k}>
                        <label className="row">
                            {enabled && <input type="checkbox" disabled={busy} checked={!!selected[k]} onChange={toggle} />}
                            <small>{k === 'analysis' ? l.analysis : k === 'answerText' ? l.answer : l.reason}</small>
                        </label>
                        <MarkdownRenderer content={value} />
                    </div>
                );
            })}
            {enabled && (
                <button className="link" disabled={busy || !Object.keys(selected).length} onClick={() => adopt(selected)}>
                    <Check />
                    {draft ? l.adopt : l.accept}
                </button>
            )}
        </div>
    );
}
export function Chat({ note, local, close, authorize, type, edit, onPatch, notify }: Props) {
    const { l, language } = useCopy();
    const [history, setHistory] = useState<Message[]>([]),
        [message, setMessage] = useState(''),
        [error, setError] = useState(''),
        [busy, setBusy] = useState(false);
    const id = note?.taskId || note?.id,
        draft = !!note?.taskId;
    const scroll = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const ctrl = new AbortController();
        if (id)
            void api<{ messages: Message[] }>(
                '/api/learn/tutor?id=' + id + '&draft=' + Number(draft),
                'GET',
                undefined,
                ctrl.signal,
            )
                .then((r) => setHistory((h) => (h.length ? h : r.messages)))
                .catch(() => {
                    if (!ctrl.signal.aborted) setError(l.failed);
                });
        return () => ctrl.abort();
    }, [id, draft, l.failed]);
    useEffect(() => {
        const el = scroll.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [history, busy]);
    async function send(text: string) {
        if (!note || !text.trim() || busy) return;
        setBusy(true);
        setError('');
        try {
            if (!local && !(await authorize())) return;
            const result = await api<Message>('/api/learn/tutor?lang=' + language, 'POST', {
                action: 'chat',
                id,
                draft,
                message: text.trim(),
                version: note.updatedAt,
            });
            setHistory((h) => [...h, { role: 'user', content: text }, { ...result, role: 'assistant' }]);
            setMessage('');
        } catch (e) {
            setMessage(text);
            setError(errorText(e, l));
        } finally {
            setBusy(false);
        }
    }
    async function adopt(patch: Suggestion) {
        if (!note) return;
        if (!draft) {
            close();
            edit({ ...note, ...patch });
            return;
        }
        setBusy(true);
        try {
            const result = await api<{ updatedAt: string }>('/api/learn/tutor', 'PATCH', {
                id,
                version: note.updatedAt,
                patch,
            });
            onPatch({ ...note, ...patch, updatedAt: result.updatedAt });
            close();
            notify(l.adopted);
        } catch (e) {
            setError(errorText(e, l));
        } finally {
            setBusy(false);
        }
    }
    return (
        <aside id="chat" aria-label={l.tutor}>
            <div className="line dialoghdr">
                <div className="row">
                    <span className="tutorface sm">
                        <Art name="face" />
                    </span>
                    <div>
                        <h3>{l.assistant}</h3>
                        <small>{local ? l.local : l.ask}</small>
                    </div>
                </div>
                <button className="iconbtn" onClick={close} aria-label={l.close}>
                    <X />
                </button>
            </div>
            <div id="history" ref={scroll} aria-live="polite">
                <div className="bubble">{!note ? l.chooseQ : local ? l.localChat : l.greeting}</div>
                {!note ? (
                    <>
                        <button className="secondary" onClick={type}>
                            <Pencil />
                            {l.text}
                        </button>
                        <Link className="secondary" onClick={close} href="/notebooks">
                            <BookOpen />
                            {l.book}
                        </Link>
                    </>
                ) : (
                    history.map((m, i) => (
                        <div key={i} className={'bubble ' + (m.role === 'user' ? 'me' : '')}>
                            <MarkdownRenderer content={m.content} />
                            {m.suggestion && (
                                <ProposedChanges
                                    patch={m.suggestion}
                                    enabled={m.baseVersion === note.updatedAt}
                                    busy={busy}
                                    draft={draft}
                                    adopt={adopt}
                                />
                            )}{' '}
                        </div>
                    ))
                )}
                {busy && <small>{l.solving}</small>}
            </div>
            {note && (
                <div className="chatbottom">
                    <Notice value={error} />
                    <div className="row wrap">
                        {[l.verify, l.another].map((t) => (
                            <button key={t} disabled={busy} className="prompt" onClick={() => send(t)}>
                                {t}
                            </button>
                        ))}
                    </div>
                    <form
                        className="row"
                        onSubmit={(e) => {
                            e.preventDefault();
                            void send(message);
                        }}
                    >
                        <input
                            value={message}
                            maxLength={4000}
                            disabled={busy}
                            required
                            placeholder={l.askHint}
                            onChange={(e) => setMessage(e.target.value)}
                        />
                        <button disabled={busy || !message.trim()} aria-label={l.send} className="primary">
                            <Send />
                        </button>
                    </form>
                </div>
            )}
        </aside>
    );
}
