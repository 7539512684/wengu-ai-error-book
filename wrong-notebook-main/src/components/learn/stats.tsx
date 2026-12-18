'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BarChart3, BookOpenCheck, CalendarDays, CheckCheck, ChevronRight } from 'lucide-react';
import { Charts } from './charts';
import type { Stats } from '@/lib/learn/model';
import { api, errorText, Notice, useCopy } from './common';

function before(today: string, days: number) {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - days + 1);
    return date.toISOString().slice(0, 10);
}
export function Insights({ today, query }: { today: string; query: URLSearchParams }) {
    const router = useRouter();
    const { l } = useCopy();
    const from = query.get('from') || before(today, 7),
        to = query.get('to') || today;
    const [custom, setCustom] = useState(to !== today || ![before(today, 7), before(today, 30)].includes(from));
    const [data, setData] = useState<Stats | null>(null),
        [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    function update(start: string, end: string) {
        router.replace('/stats?' + new URLSearchParams({ from: start, to: end }), { scroll: false });
    }
    useEffect(() => {
        const abort = new AbortController();
        void api<Stats>('/api/learn?' + new URLSearchParams({ stats: '1', from, to }), 'GET', undefined, abort.signal)
            .then((r) => {
                setData(r);
                setError('');
            })
            .catch((e) => {
                if (!abort.signal.aborted) setError(errorText(e, l));
            });
        return () => abort.abort();
    }, [from, to, l, retry]);
    return (
        <>
            <div className="line headnote wrap">
                <h1>{l.stats}</h1>
                <div className="tabs">
                    {([7, 30] as const).map((n) => (
                        <button
                            key={n}
                            className={'tab ' + (!custom && from === before(today, n) && to === today ? 'on' : '')}
                            onClick={() => {
                                setCustom(false);
                                update(before(today, n), today);
                            }}
                        >
                            {n === 7 ? l.last7 : l.last30}
                        </button>
                    ))}
                    <button className={'tab ' + (custom ? 'on' : '')} onClick={() => setCustom(!custom)}>
                        <CalendarDays />
                        {l.custom}
                    </button>
                </div>
            </div>
            {custom && (
                <form
                    key={from + to}
                    className="row filters wrap"
                    onSubmit={(e) => {
                        e.preventDefault();
                        const form = new FormData(e.currentTarget);
                        const a = String(form.get('from')),
                            b = String(form.get('to'));
                        if (b < a || Date.parse(b) - Date.parse(a) > 365 * 86400000) {
                            setError(l.rangeError);
                            return;
                        }
                        setError('');
                        update(a, b);
                    }}
                >
                    <input name="from" required aria-label={l.start} type="date" defaultValue={from} />
                    <input name="to" required aria-label={l.end} type="date" defaultValue={to} />
                    <button className="primary">{l.apply}</button>
                </form>
            )}
            {error ? (
                <div className="row">
                    <Notice value={error} />
                    <button className="link" onClick={() => setRetry((r) => r + 1)}>
                        {l.retry}
                    </button>
                </div>
            ) : !data ? (
                <div className="empty">{l.loading}</div>
            ) : !data.total ? (
                <div className="panel empty stack">
                    <BarChart3 className="empty-icon" />
                    {l.noStats}
                    <Link className="link" href="/">
                        {l.add}
                        <ChevronRight />
                    </Link>
                </div>
            ) : (
                <div className="stack stats">
                    <div className="numbers wide">
                        {[
                            [l.recorded, data.total],
                            [l.mastered, data.mastered],
                            [l.review, data.total - data.mastered],
                        ].map(([t, value], index) => {
                            const Icon = [BookOpenCheck, CheckCheck, CalendarDays][index];
                            return (
                                <div className="panel number" key={String(t)}>
                                    <div className="row muted">
                                        <Icon />
                                        {String(t)}
                                    </div>
                                    <strong>{String(value)}</strong>
                                </div>
                            );
                        })}
                    </div>
                    <Charts data={data} from={from} to={to} />
                </div>
            )}
        </>
    );
}
