'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
    ArrowRight,
    Atom,
    BookText,
    Calculator,
    CalendarDays,
    ChevronRight,
    FlaskConical,
    Globe,
    Languages,
    Landmark,
    Leaf,
    NotebookPen,
    Plus,
    Scale,
    Search,
    Sun,
    Trash2,
} from 'lucide-react';
import { causes, palette, subjects } from '@/lib/learn/model';
import type { Summary } from '@/lib/learn/model';
import { api, Art, useCopy } from './common';
import type { InputMode } from './input';

export function Entries({ data, home = false }: { data: Summary; home?: boolean }) {
    const { l, subjectName } = useCopy();
    const params = useSearchParams();
    const noteUrl = (item: string) => {
        const next = new URLSearchParams(params.toString());
        next.set('item', item);
        return '?' + next;
    };
    if (!data.items.length) return <div className="panel empty">{home ? l.emptyHome : l.empty}</div>;
    return (
        <div className="items panel">
            {data.items.map((o) => {
                const n = subjects.findIndex((s) => s === o.subject);
                const Icon =
                    [
                        Calculator,
                        Languages,
                        Atom,
                        BookText,
                        FlaskConical,
                        Leaf,
                        Landmark,
                        Globe,
                        Scale,
                        FlaskConical,
                        NotebookPen,
                    ][n] || NotebookPen;
                return (
                    <Link key={o.id} className="item" href={noteUrl(o.id)}>
                        <span className="iconbox" style={{ background: palette[n] + '18', color: palette[n] }}>
                            <Icon />
                        </span>
                        <div className="copy">
                            <div className="name">{o.questionText}</div>
                            <small>
                                {subjectName(o.subject)}
                                {o.tags.length ? '　·　' + o.tags.map((t) => t.name).join('、') : ''}
                            </small>
                        </div>
                        <span className={'tag ' + (o.masteryLevel === 2 ? 'ok' : 'gray')}>
                            {o.masteryLevel === 2 ? l.mastered : l.review}
                        </span>
                        <div className="time">{o.date === data.today ? l.today + ' ' + o.time : o.date}</div>
                        <span className="chev">
                            <ChevronRight />
                        </span>
                    </Link>
                );
            })}
        </div>
    );
}
interface PageProps {
    data: Summary;
    open: (mode: InputMode) => void;
}
export function Home({
    data,
    name,
    open,
    refresh,
    notify,
}: { name: string; refresh: () => void; notify: (s: string) => void } & PageProps) {
    const { l, language } = useCopy();
    const day = new Intl.DateTimeFormat(language === 'zh' ? 'zh-CN' : 'en-US', {
        timeZone: 'UTC',
        month: 'long',
        day: 'numeric',
        weekday: 'long',
    }).format(new Date(data.today));
    async function discard(id: string) {
        if (!confirm(l.discardConfirm)) return;
        try {
            await api('/api/learn/tutor?id=' + id, 'DELETE');
            refresh();
        } catch {
            notify(l.failed);
        }
    }
    return (
        <>
            <div className="line greet">
                <div>
                    <h1>
                        {l.hello}
                        {name}
                        <span className="sun">
                            <Sun />
                        </span>
                    </h1>
                    <p>{l.intro}</p>
                </div>
                <div className="row date">
                    <CalendarDays />
                    {day}
                </div>
            </div>
            <div className="choices">
                {(['photo', 'text', 'direct'] as const).map((k) => (
                    <button key={k} className="choice" onClick={() => open(k)}>
                        <h2>{l[k]}</h2>
                        <p>{l[(k + 'Text') as 'photoText' | 'textText' | 'directText']}</p>
                        <b>
                            <ArrowRight />
                        </b>
                        <Art name={k} cls="art" />
                    </button>
                ))}
            </div>
            {data.drafts.length > 0 && (
                <>
                    <div className="line titlebar">
                        <h2>{l.drafts}</h2>
                    </div>
                    <section className="panel items">
                        {data.drafts.map((d) => (
                            <div className="line draft" key={d.id}>
                                <Link className="row" href={'/?draft=' + d.id}>
                                    <span className="tag">{l.pending}</span>
                                    {d.inputText}
                                </Link>
                                <button aria-label={l.discard} className="iconbtn" onClick={() => discard(d.id)}>
                                    <Trash2 />
                                </button>
                            </div>
                        ))}
                    </section>
                </>
            )}
            <div className="line titlebar">
                <h2>{l.recent}</h2>
                <Link className="more" href="/notebooks">
                    {l.all}
                    <ChevronRight />
                </Link>
            </div>
            <Entries data={data} home />
        </>
    );
}
export function Book({
    data,
    open,
    query,
    update,
}: { query: URLSearchParams; update: (fields: Record<string, string>) => void } & PageProps) {
    const { l, subjectName, causeName } = useCopy();
    const [term, setTerm] = useState(query.get('q') || '');
    const page = Number(query.get('page') || 1);
    const current = query.get('subject') || '';
    return (
        <>
            <div className="headnote line">
                <div>
                    <h1>{l.book}</h1>
                    <p>
                        {l.total} {data.total} {l.unit}
                    </p>
                </div>
                <button className="primary" onClick={() => open('direct')}>
                    <Plus />
                    {l.add}
                </button>
            </div>
            <div className="tabs filters">
                {['', ...new Set([...data.books.map((b) => b.subject), ...subjects])].map((s) => (
                    <button key={s} className={'tab ' + (s === current ? 'on' : '')} onClick={() => update({ subject: s })}>
                        {s ? subjectName(s) : l.listAll}
                    </button>
                ))}
            </div>
            <div className="line filters wrap">
                <div className="row wrap">
                    <form
                        className="search"
                        onSubmit={(e) => {
                            e.preventDefault();
                            update({ q: term });
                        }}
                    >
                        <input
                            type="search"
                            maxLength={200}
                            placeholder={l.search}
                            value={term}
                            onChange={(e) => {
                                setTerm(e.target.value);
                                if (!e.target.value) update({ q: '' });
                            }}
                        />
                        <button className="iconbtn" aria-label={l.search}>
                            <Search />
                        </button>
                    </form>
                    <select
                        aria-label={l.category}
                        value={query.get('cause') || ''}
                        onChange={(e) => update({ cause: e.target.value })}
                    >
                        <option value="">{l.causesAll}</option>
                        {[...new Set([...causes, query.get('cause')])].map(
                            (c) =>
                                c && (
                                    <option key={c} value={c}>
                                        {causeName(c)}
                                    </option>
                                ),
                        )}
                    </select>
                    <input
                        type="date"
                        aria-label={l.start}
                        value={query.get('from') || ''}
                        max={query.get('to') || undefined}
                        onChange={(e) => update({ from: e.target.value })}
                    />
                    <input
                        type="date"
                        aria-label={l.end}
                        value={query.get('to') || ''}
                        min={query.get('from') || undefined}
                        onChange={(e) => update({ to: e.target.value })}
                    />
                    {query.get('tag') && (
                        <button className="tag" onClick={() => update({ tag: '' })}>
                            {query.get('tag')} ×
                        </button>
                    )}
                </div>
                <Link className="link" href="/notebooks" onClick={() => setTerm('')}>
                    {l.reset}
                </Link>
            </div>
            <Entries data={data} />
            {(page > 1 || data.total > 15) && (
                <div className="line titlebar">
                    <button className="secondary" disabled={page === 1} onClick={() => update({ page: String(page - 1) })}>
                        {l.previous}
                    </button>
                    <small>
                        {page} / {Math.ceil(data.total / 15)}
                    </small>
                    <button
                        className="secondary"
                        disabled={page * 15 >= data.total}
                        onClick={() => update({ page: String(page + 1) })}
                    >
                        {l.next}
                    </button>
                </div>
            )}
        </>
    );
}
