'use client';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
import { ArrowRight, Eye, EyeOff, Mail, LockKeyhole, UserRound } from 'lucide-react';
import { api, Brand, errorText, Notice, useCopy } from './common';

export function Account({ register = false }: { register?: boolean }) {
    const { l } = useCopy();
    const [mode, setMode] = useState<'signin' | 'register' | 'recover' | 'setpw'>(register ? 'register' : 'signin');
    const [token, setToken] = useState('');
    const [email, setEmail] = useState('');
    const [remember, setRemember] = useState(false);
    const [show, setShow] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [enabled, setEnabled] = useState(true);
    useEffect(() => {
        const reset = new URLSearchParams(location.hash.slice(1)).get('reset');
        const saved = localStorage.getItem('wengu-email');
        if (saved) {
            // eslint-disable-next-line react-hooks/set-state-in-effect -- 仅在浏览器读取用户保存的邮箱和邮件片段
            setEmail(saved);
            setRemember(true);
        }
        if (reset) {
            setToken(reset);
            setMode('setpw');
            history.replaceState(null, '', location.pathname);
        }
        void api<{ allowRegistration: boolean }>('/api/register/status')
            .then((v) => setEnabled(v.allowRegistration))
            .catch(() => {});
    }, []);
    const login = mode === 'signin',
        reg = mode === 'register',
        recover = mode === 'recover',
        reset = mode === 'setpw';
    const title = login ? l.welcome : reg ? l.register : recover ? l.recover : l.setpw;
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (busy) return;
        const form = e.currentTarget,
            values = new FormData(form),
            password = String(values.get('password') || ''),
            account = email.trim().toLowerCase();
        if ((reg || reset) && (password.length < 8 || password !== values.get('confirm'))) {
            setNotice(l.invalid);
            return;
        }
        setBusy(true);
        setNotice('');
        try {
            if (login) {
                const result = await signIn('credentials', { email: account, password, redirect: false });
                if (!result?.ok || result.error) {
                    setNotice(l.loginFailed);
                    return;
                }
                if (remember) localStorage.setItem('wengu-email', account);
                else localStorage.removeItem('wengu-email');
                const next = new URLSearchParams(location.search).get('callbackUrl') || '/';
                const url = new URL(next, location.origin);
                location.assign(url.origin === location.origin ? url.href : '/');
                return;
            }
            if (reg) {
                await api('/api/register', 'POST', { email: account, password, name: String(values.get('name')).trim() });
                setNotice(l.registerOk);
            } else if (recover) {
                await api('/api/recovery', 'POST', { email: account });
                setNotice(l.mailSent);
            } else {
                await api('/api/recovery', 'POST', { password, token });
                setNotice(l.pwChanged);
                setToken('');
            }
            form.reset();
            setMode('signin');
            setShow(false);
        } catch (err) {
            setNotice(reg && err instanceof Error && err.message === 'stale' ? l.exists : errorText(err, l));
        } finally {
            setBusy(false);
        }
    }
    return (
        <div className="wg account-bg">
            <main>
                <div className="login">
                    <Brand />
                    <form onSubmit={submit} className="panel stack" key={mode}>
                        <div>
                            <h1>{title}</h1>
                            <p className="muted">{recover ? l.recoverHint : l.loginHint}</p>
                        </div>
                        <Notice value={reg && !enabled ? l.disabled : notice} />
                        {reg && (
                            <label className="field">
                                {l.nickname}
                                <span className="input-wrap">
                                    <UserRound />
                                    <input required name="name" maxLength={40} autoComplete="nickname" />
                                </span>
                            </label>
                        )}
                        {!reset && (
                            <label className="field">
                                {l.email}
                                <span className="input-wrap">
                                    <Mail />
                                    <input
                                        type="email"
                                        required
                                        autoComplete="email"
                                        placeholder="name@example.com"
                                        value={email}
                                        onChange={(e) => setEmail(e.target.value)}
                                    />
                                </span>
                            </label>
                        )}
                        {!recover && (
                            <label className="field">
                                {reset ? l.newpw : l.password}
                                <span className="input-wrap">
                                    <LockKeyhole />
                                    <input
                                        name="password"
                                        type={show ? 'text' : 'password'}
                                        minLength={login ? 1 : 8}
                                        maxLength={128}
                                        required
                                        placeholder={login ? '••••••••' : l.pwHint}
                                        autoComplete={login ? 'current-password' : 'new-password'}
                                    />
                                    <button
                                        type="button"
                                        className="iconbtn"
                                        aria-label={l.showPw}
                                        onClick={() => setShow(!show)}
                                    >
                                        {show ? <EyeOff /> : <Eye />}
                                    </button>
                                </span>
                            </label>
                        )}
                        {(reg || reset) && (
                            <label className="field">
                                {l.checkPw}
                                <input name="confirm" type="password" required autoComplete="new-password" />
                            </label>
                        )}
                        {login && (
                            <div className="line">
                                <label className="row small">
                                    <input
                                        type="checkbox"
                                        checked={remember}
                                        onChange={(e) => setRemember(e.target.checked)}
                                    />
                                    {l.remember}
                                </label>
                                <button
                                    type="button"
                                    className="link"
                                    onClick={() => {
                                        setMode('recover');
                                        setNotice('');
                                    }}
                                >
                                    {l.forgot}
                                </button>
                            </div>
                        )}
                        <button disabled={busy || (reg && !enabled)} className="primary full">
                            {busy ? l.loading : login ? l.signin : reg ? l.signup : recover ? l.sendmail : l.setpw}
                            <ArrowRight />
                        </button>
                        <div className="center small">
                            {login ? (
                                enabled ? (
                                    <>
                                        {l.noAccount}{' '}
                                        <Link href="/register" className="link">
                                            {l.signup}
                                        </Link>
                                    </>
                                ) : (
                                    l.disabled
                                )
                            ) : (
                                <Link
                                    href="/login"
                                    className="link"
                                    onClick={() => {
                                        setMode('signin');
                                        setNotice('');
                                    }}
                                >
                                    {l.backLogin}
                                </Link>
                            )}
                        </div>
                    </form>
                </div>
            </main>
        </div>
    );
}
