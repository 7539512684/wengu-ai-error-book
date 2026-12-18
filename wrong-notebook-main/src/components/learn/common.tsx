'use client';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import Image from 'next/image';
import { X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { causes, subjects } from '@/lib/learn/model';
import type { Translations } from '@/lib/translations';
import './learn.css';

export type Copy = Translations['learn'];
export function useCopy() {
    const { t, language, setLanguage } = useLanguage();
    const l = t.learn;
    return {
        l,
        language,
        setLanguage,
        subjectName: (s: string) => l.subjects[subjects.findIndex((x) => x === s)] || s,
        causeName: (s: string) => l.causes[causes.findIndex((x) => x === s)] || s,
    };
}
export function Art({ name, cls = '' }: { name: string; cls?: string }) {
    return (
        <Image
            unoptimized
            width={cls === 'art' ? 210 : 80}
            height={cls === 'art' ? 148 : 80}
            src={'/icons/wengu/' + name + '.svg'}
            className={cls}
            alt=""
        />
    );
}
export function Brand() {
    const { l } = useCopy();
    return (
        <span className="brand">
            <Art name="logo" cls="mark" />
            {l.brand}
        </span>
    );
}
export function Modal({
    title,
    close,
    children,
    foot,
    busy = false,
}: {
    title: string;
    close: () => void;
    children: ReactNode;
    foot?: ReactNode;
    busy?: boolean;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const { l } = useCopy();
    useEffect(() => {
        const el = ref.current;
        el?.showModal();
        return () => el?.close();
    }, []);
    return (
        <dialog
            ref={ref}
            aria-label={title}
            onCancel={(e) => {
                e.preventDefault();
                if (!busy) close();
            }}
        >
            <div className="line dialoghdr">
                <h2>{title}</h2>
                <button type="button" aria-label={l.close} disabled={busy} onClick={close} className="iconbtn">
                    <X />
                </button>
            </div>
            <div className="stack padded">{children}</div>
            {foot && <div className="line dialogfoot">{foot}</div>}
        </dialog>
    );
}
export async function api<T>(url: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
    const response = await fetch(url, {
        method,
        signal,
        cache: 'no-store',
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
        if (response.status === 401) location.reload();
        throw new Error(
            response.status === 429 ? 'limit' : response.status === 409 ? 'stale' : data?.message || data?.code || 'failed',
        );
    }
    return data;
}
export function errorText(error: unknown, l: Copy) {
    const code = error instanceof Error ? error.message : '';
    const messages: Record<string, string> = {
        OCR_FAILED: l.ocrFailed,
        AI_CONSENT_REQUIRED: l.consentNeeded,
        LOCAL_ONLY: l.localError,
        AI_UNAVAILABLE: l.aiError,
        MAIL_DISABLED: l.mailFailed,
        MAIL_FAILED: l.mailFailed,
        EXPIRED: l.expired,
        INVALID_RANGE: l.rangeError,
        INVALID_INPUT: l.tooLong,
        STALE: l.stale,
        stale: l.stale,
        limit: l.limit,
    };
    return messages[code] || l.failed;
}
export function Notice({ value }: { value: string }) {
    return value ? (
        <div role="alert" className="mini-hint danger">
            {value}
        </div>
    ) : null;
}
export type Page = 'home' | 'book' | 'stats' | 'me';
