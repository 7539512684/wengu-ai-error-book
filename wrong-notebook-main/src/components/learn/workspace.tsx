'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { BookOpen, ChartNoAxesCombined, ChevronDown, House, UserRound } from 'lucide-react';
import { blank } from '@/lib/learn/model';
import type { Note, Profile } from '@/lib/learn/model';
import { api, Art, Brand, Notice, useCopy } from './common';
import type { Page } from './common';
import { useWorkspace } from './use-workspace';
import { Book, Home } from './questions';
import type { InputMode } from './input';

const Insights = dynamic(() => import('./stats').then((m) => m.Insights));
const Settings = dynamic(() => import('./profile').then((m) => m.Settings));
const Detail = dynamic(() => import('./detail').then((m) => m.Detail));
const Editor = dynamic(() => import('./editor').then((m) => m.Editor));
const Chat = dynamic(() => import('./chat').then((m) => m.Chat));
const QuestionInput = dynamic(() => import('./input').then((m) => m.QuestionInput));

const nav = [
    ['home', '/', House],
    ['book', '/notebooks', BookOpen],
    ['stats', '/stats', ChartNoAxesCombined],
    ['me', '/profile', UserRound],
] as const;

interface Props {
    page: Page;
}
export function Workspace({ page }: Props) {
    const { l } = useCopy();
    const router = useRouter(),
        path = usePathname(),
        params = useSearchParams(),
        serialized = params.toString();
    const key = path + '?' + serialized;
    const { data, setData, error, refresh } = useWorkspace(page, key, serialized);
    const [modal, setModal] = useState<{ mode: InputMode; initial?: Note } | null>(null),
        [chat, setChat] = useState(false),
        [notice, notify] = useState('');
    const query = new URLSearchParams(serialized);
    useEffect(() => {
        document.title = l[page] + ' · ' + l.brand;
    }, [l, page]);
    useEffect(() => {
        const clear = () => {
            setModal(null);
            setChat(false);
        };
        const escape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setChat(false);
        };
        window.addEventListener('popstate', clear);
        window.addEventListener('keydown', escape);
        return () => {
            window.removeEventListener('popstate', clear);
            window.removeEventListener('keydown', escape);
        };
    }, []);
    useEffect(() => {
        if (!notice) return;
        const timer = setTimeout(() => notify(''), 3500);
        return () => clearTimeout(timer);
    }, [notice]);
    const active = data?.key === key ? data : null;
    const user = active?.user || data?.user,
        note = active?.note || null;
    const name = user?.name || user?.email.split('@')[0] || '';
    const close = () => setModal(null);
    function open(mode: InputMode, initial?: Note) {
        setChat(false);
        setModal({ mode, initial });
    }
    function edit(initial: Note) {
        open('direct', initial);
    }
    function back() {
        const next = new URLSearchParams(query);
        next.delete('item');
        next.delete('draft');
        setChat(false);
        router.replace(path + (next.size ? '?' + next : ''));
    }
    function update(fields: Record<string, string>) {
        const next = new URLSearchParams(query);
        next.delete('page');
        for (const [k, v] of Object.entries(fields)) {
            if (v) next.set(k, v);
            else next.delete(k);
        }
        router.replace('/notebooks?' + next, { scroll: false });
    }
    function updateUser(user: Profile) {
        setData((d) => d && { ...d, user });
    }
    async function authorize() {
        if (!user) return false;
        if (user.aiDataConsentAt) return true;
        if (!confirm(l.consentAsk)) return false;
        const result = await api<{ aiDataConsentAt: string }>('/api/user/ai-consent', 'POST');
        updateUser({ ...user, ...result });
        return true;
    }
    function saved(id: string, duplicate: boolean) {
        close();
        if (note?.id === id) refresh();
        else {
            const next = new URLSearchParams(page === 'book' ? serialized : '');
            next.delete('draft');
            next.set('item', id);
            router.replace(path + '?' + next);
        }
        notify(duplicate ? l.duplicate : l.saved);
    }
    return (
        <div className="wg">
            <header>
                <div className="bar">
                    <Link href="/">
                        <Brand />
                    </Link>
                    <nav>
                        {nav.map(([k, href, Icon]) => (
                            <Link
                                key={k}
                                className={page === k ? 'current' : ''}
                                href={href}
                                aria-current={page === k ? 'page' : undefined}
                            >
                                <Icon />
                                {l[k]}
                            </Link>
                        ))}
                    </nav>
                    <Link href="/profile" className="profile">
                        <span className="avatar">
                            <Art name="person" />
                        </span>
                        <span className="name">{name}</span>
                        <ChevronDown />
                    </Link>
                </div>
            </header>
            <main>
                {error ? (
                    <div className="stack panel padded">
                        <Notice value={error} />
                        <button className="link" onClick={refresh}>
                            {l.retry}
                        </button>
                        <Link className="link" href="/">
                            {l.home}
                        </Link>
                    </div>
                ) : !active ? (
                    <div className="empty">{l.loading}</div>
                ) : note ? (
                    <Detail
                        note={note}
                        back={back}
                        chat={() => setChat(true)}
                        edit={() => edit(note)}
                        redo={() => open('text', note)}
                        refresh={refresh}
                        notify={notify}
                    />
                ) : page === 'home' ? (
                    <Home data={active.summary} name={name} open={open} refresh={refresh} notify={notify} />
                ) : page === 'book' ? (
                    <Book
                        data={active.summary}
                        query={query}
                        update={update}
                        open={() => edit({ ...blank, subject: query.get('subject') || '' })}
                    />
                ) : page === 'stats' ? (
                    <Insights today={active.summary.today} query={query} />
                ) : (
                    <Settings mode={active.summary} user={active.user} update={updateUser} notify={notify} />
                )}
            </main>
            {active &&
                modal &&
                (modal.mode === 'direct' ? (
                    <Editor initial={modal.initial || blank} books={active.summary.books} close={close} saved={saved} />
                ) : (
                    <QuestionInput
                        mode={modal.mode}
                        localOcr={active.summary.localOcr}
                        local={active.summary.local}
                        initial={modal.initial}
                        authorize={authorize}
                        close={close}
                        manual={edit}
                        onResult={(result) => {
                            close();
                            router.push('/?draft=' + result.taskId);
                        }}
                    />
                ))}
            {active &&
                !modal &&
                (chat ? (
                    <Chat
                        key={key}
                        note={note}
                        local={active.summary.local}
                        close={() => setChat(false)}
                        authorize={authorize}
                        type={() => open('text')}
                        edit={edit}
                        onPatch={(changed) =>
                            setData((d) => (d && d.note?.taskId === changed.taskId ? { ...d, note: changed } : d))
                        }
                        notify={notify}
                    />
                ) : (
                    <button className="tutor" onClick={() => setChat(true)} aria-label={l.tutor}>
                        <span>{l.tutor}</span>
                        <span className="tutorface">
                            <Art name="face" />
                        </span>
                    </button>
                ))}
            {notice && (
                <div className="toast" role="status">
                    {notice}
                </div>
            )}
        </div>
    );
}
