'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
    Area,
    AreaChart,
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { palette, subjects } from '@/lib/learn/model';
import type { Stats } from '@/lib/learn/model';
import { useCopy } from './common';
function color(subject: string) {
    return palette[subjects.findIndex((s) => s === subject)] || palette[10];
}

export function Charts({ data, from, to }: { data: Stats; from: string; to: string }) {
    const router = useRouter();
    const { l, subjectName, causeName } = useCopy();
    const link = (key: string, name: string) =>
        '/notebooks?' + new URLSearchParams(key === 'day' ? { from: name, to: name } : { from, to, [key]: name }).toString();
    const visit = (k: string, name?: string) => {
        if (name) router.push(link(k, name));
    };
    const tooltip = { background: 'var(--paper)', color: 'var(--ink)', border: '1px solid var(--rule)', borderRadius: 12 };
    const tick = { fill: 'var(--soft)', fontSize: 12 };
    return (
        <>
            {' '}
            <section className="panel padded wide">
                <div className="line wrap">
                    <h2>
                        {l.trend} <small>({l.unit})</small>
                    </h2>
                    <small>{l.drill}</small>
                </div>
                <div className="graph" role="group" aria-label={l.trend}>
                    <ResponsiveContainer width="100%" height={205} minWidth={0}>
                        <AreaChart
                            data={data.days}
                            margin={{ left: 0, right: 18, top: 15, bottom: 0 }}
                            onClick={(state) => visit('day', String(state?.activeLabel || ''))}
                        >
                            <defs>
                                <linearGradient id="trend-area" x1="0" y1="0" x2="0" y2="1">
                                    <stop stopColor="#8471fa" stopOpacity={0.25} />
                                    <stop offset="100%" stopColor="#8471fa" stopOpacity={0.01} />
                                </linearGradient>
                            </defs>
                            <CartesianGrid vertical={false} stroke="var(--rule)" />
                            <XAxis
                                tick={tick}
                                tickFormatter={(d) => String(d).slice(5).replace('-', '/')}
                                dataKey="name"
                                axisLine={false}
                                tickLine={false}
                                minTickGap={20}
                                padding={{ left: 10, right: 10 }}
                            />
                            <YAxis tick={tick} allowDecimals={false} axisLine={false} tickLine={false} width={32} />
                            <Tooltip contentStyle={tooltip} itemStyle={{ color: 'var(--ink)' }} />
                            <Area
                                dataKey="count"
                                name={l.unit}
                                stroke="#7969ee"
                                strokeWidth={3}
                                fill="url(#trend-area)"
                                dot={data.days.length <= 31 ? { fill: 'var(--paper)', r: 4, strokeWidth: 2 } : false}
                                isAnimationActive={false}
                            />
                        </AreaChart>
                    </ResponsiveContainer>
                </div>
            </section>
            <section className="panel padded">
                <h2>{l.distribution}</h2>
                <div className="row dist">
                    <div className="ring">
                        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                            <PieChart>
                                <Pie
                                    data={data.subjects}
                                    nameKey="name"
                                    dataKey="count"
                                    innerRadius="66%"
                                    outerRadius="94%"
                                    startAngle={90}
                                    endAngle={-270}
                                    paddingAngle={2}
                                    stroke="none"
                                    isAnimationActive={false}
                                    onClick={(_, i) => visit('subject', data.subjects[i].name)}
                                >
                                    {data.subjects.map((s) => (
                                        <Cell key={s.name} fill={color(s.name)} />
                                    ))}
                                </Pie>
                            </PieChart>
                        </ResponsiveContainer>
                        <div className="ring-label">
                            <b>{data.total}</b>
                            <small>{l.unit}</small>
                        </div>
                    </div>
                    <div className="legend stack">
                        {data.subjects.map((s) => (
                            <Link key={s.name} className="line" href={link('subject', s.name)}>
                                <span className="row">
                                    <i className="dot" style={{ background: color(s.name) }} />
                                    {subjectName(s.name)}
                                </span>
                                <b>{s.count}</b>
                                <small>{Math.round((s.count * 100) / data.total)}%</small>
                            </Link>
                        ))}
                    </div>
                </div>
            </section>
            <section className="panel padded">
                <h2>{l.category}</h2>
                <div className="graph">
                    <ResponsiveContainer width="100%" height={Math.max(160, data.causes.length * 40)} minWidth={0}>
                        <BarChart
                            layout="vertical"
                            margin={{ right: 26 }}
                            data={data.causes.map((c) => ({ ...c, label: causeName(c.name) }))}
                            onClick={(state) => visit('cause', data.causes[Number(state.activeTooltipIndex)]?.name)}
                        >
                            <XAxis type="number" hide allowDecimals={false} />
                            <YAxis
                                type="category"
                                dataKey="label"
                                width={95}
                                tick={tick}
                                axisLine={false}
                                tickLine={false}
                            />
                            <Tooltip
                                contentStyle={tooltip}
                                cursor={{ fill: 'var(--shade)' }}
                                itemStyle={{ color: 'var(--ink)' }}
                            />
                            <Bar
                                dataKey="count"
                                name={l.unit}
                                fill="#8b7df0"
                                radius={5}
                                maxBarSize={19}
                                isAnimationActive={false}
                                label={{ position: 'right', fill: 'var(--ink)', fontSize: 13 }}
                            />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
            </section>
            <section className="panel padded stack">
                <h2>{l.status}</h2>
                {data.subjects.map((s) => (
                    <Link key={s.name} className="progress-row" href={link('subject', s.name)}>
                        {subjectName(s.name)}
                        <span className="track">
                            <span style={{ width: (100 * s.mastered) / s.count + '%', background: color(s.name) }} />
                        </span>
                        <small>
                            {s.mastered} / {s.count}
                        </small>
                    </Link>
                ))}
            </section>
            <section className="panel padded stack">
                <h2>{l.rank}</h2>
                {data.tags.length ? (
                    data.tags.map((t, i) => (
                        <Link key={t.name} className="line" href={link('tag', t.name)}>
                            <span>
                                {i + 1}　{t.name}
                            </span>
                            <small>
                                {t.count} {l.unit}
                            </small>
                        </Link>
                    ))
                ) : (
                    <small>{l.missing}</small>
                )}
            </section>
        </>
    );
}
