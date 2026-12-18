'use client';
import { useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import { ChevronRight, Languages, LockKeyhole, LogOut, Palette, Pencil, ShieldCheck } from 'lucide-react';
import { useTheme } from '@/contexts/ThemeContext';
import type { ThemePreference } from '@/lib/theme';
import type { Profile, Summary } from '@/lib/learn/model';
import { api, Art, Modal, Notice, useCopy } from './common';

export function Settings({
    user,
    mode,
    update,
    notify,
}: {
    user: Profile;
    mode: Summary;
    update: (value: Profile) => void;
    notify: (text: string) => void;
}) {
    const { l, language, setLanguage } = useCopy();
    const { preference, setPreference } = useTheme();
    const [panel, setPanel] = useState<'edit' | 'pw' | null>(null),
        [error, setError] = useState(''),
        [busy, setBusy] = useState(false);
    const edit = panel === 'edit',
        close = () => {
            setPanel(null);
            setError('');
        };
    async function save(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const input = Object.fromEntries(new FormData(e.currentTarget));
        if (!edit && input.password !== input.confirm) {
            setError(l.invalid);
            return;
        }
        setBusy(true);
        try {
            const info = await api<Profile>('/api/user', 'PATCH', input);
            if (!edit) {
                await signOut({ callbackUrl: '/login' });
                return;
            }
            update({ ...user, ...info });
            close();
            notify(l.changed);
        } catch {
            setError(l.wrongPw);
        } finally {
            setBusy(false);
        }
    }
    async function consent() {
        if (!user.aiDataConsentAt && !confirm(l.consentAsk)) return;
        try {
            const result = await api<{ aiDataConsentAt: string | null }>(
                '/api/user/ai-consent',
                user.aiDataConsentAt ? 'DELETE' : 'POST',
            );
            update({ ...user, ...result });
        } catch {
            notify(l.failed);
        }
    }
    return (
        <div className="settings stack">
            <h1>{l.me}</h1>
            <div className="panel padded line wrap">
                <div className="row">
                    <span className="avatar big">
                        <Art name="person" />
                    </span>
                    <div>
                        <h2>{user.name}</h2>
                        <small>{user.email}</small>
                    </div>
                </div>
                <button className="secondary" onClick={() => setPanel('edit')}>
                    <Pencil />
                    {l.profile}
                </button>
            </div>
            <section className="panel padded">
                <h2>{l.settings}</h2>
                <div className="line setting">
                    <span className="row">
                        <LockKeyhole />
                        {l.password}
                    </span>
                    <button className="link" onClick={() => setPanel('pw')}>
                        {l.editpw}
                        <ChevronRight />
                    </button>
                </div>
                <label className="line setting">
                    <span className="row">
                        <Palette />
                        {l.theme}
                    </span>
                    <select value={preference} onChange={(e) => setPreference(e.target.value as ThemePreference)}>
                        {(['light', 'dark', 'system'] as const).map((k) => (
                            <option key={k} value={k}>
                                {l[k]}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="line setting">
                    <span className="row">
                        <Languages />
                        {l.language}
                    </span>
                    <select value={language} onChange={(e) => setLanguage(e.target.value === 'en' ? 'en' : 'zh')}>
                        <option value="zh">简体中文</option>
                        <option value="en">English</option>
                    </select>
                </label>
                <div className="line setting wrap">
                    <div>
                        <h3>{mode.doubao ? l.doubao : l.provider}</h3>
                        <small>{mode.local ? l.offline : mode.configured ? l.configured : l.unconfigured}</small>
                    </div>
                    {!mode.configured && mode.doubao && <p className="tip">{l.serviceNote}</p>}
                </div>
                <label className="line setting">
                    <span className="row">
                        <ShieldCheck />
                        {l.consent}
                    </span>
                    <input type="checkbox" checked={!!user.aiDataConsentAt} onChange={consent} />
                </label>
            </section>
            <div className="line wrap">
                <Link className="link" href="/classic">
                    {l.classic}
                    <ChevronRight />
                </Link>
                <button className="secondary danger" onClick={() => void signOut({ callbackUrl: '/login' })}>
                    <LogOut />
                    {l.signout}
                </button>
            </div>
            {panel && (
                <Modal
                    title={edit ? l.profile : l.editpw}
                    close={close}
                    busy={busy}
                    foot={
                        <>
                            <button className="secondary" onClick={close} disabled={busy}>
                                {l.cancel}
                            </button>
                            <button className="primary" form="profile" disabled={busy}>
                                {l.save}
                            </button>
                        </>
                    }
                >
                    <form className="stack" id="profile" onSubmit={save}>
                        {edit ? (
                            <>
                                <label className="field">
                                    {l.nickname}
                                    <input name="name" required defaultValue={user.name} maxLength={40} />
                                </label>
                                <label className="field">
                                    {l.email}
                                    <input name="email" type="email" required defaultValue={user.email} />
                                </label>
                                <label className="field">
                                    {l.stage}
                                    <select name="educationStage" defaultValue={user.educationStage || ''}>
                                        <option value="">{l.optional}</option>
                                        {['primary', 'junior_high', 'senior_high', 'university'].map((v, i) => (
                                            <option key={v} value={v}>
                                                {l.stages[i]}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </>
                        ) : (
                            <>
                                <label className="field">
                                    {l.oldpw}
                                    <input name="currentPassword" type="password" autoComplete="current-password" required />
                                </label>
                                <label className="field">
                                    {l.newpw}
                                    <input
                                        name="password"
                                        type="password"
                                        autoComplete="new-password"
                                        minLength={8}
                                        maxLength={128}
                                        required
                                    />
                                </label>
                                <label className="field">
                                    {l.confirmPw}
                                    <input name="confirm" type="password" autoComplete="new-password" required />
                                </label>
                            </>
                        )}
                        <Notice value={error} />
                    </form>
                </Modal>
            )}
        </div>
    );
}
