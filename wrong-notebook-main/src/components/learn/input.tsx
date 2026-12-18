'use client';
import { useCallback, useEffect, useState } from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { ArrowRight, Camera, Crop, ImagePlus, ScanLine, Sparkles, X } from 'lucide-react';
import { blank, example } from '@/lib/learn/model';
import type { Note } from '@/lib/learn/model';
import { api, errorText, Modal, Notice, useCopy } from './common';

const ImageCropper = dynamic(() => import('@/components/image-cropper').then((m) => m.ImageCropper), { ssr: false });
export async function photoData(file: Blob) {
    if (!file.type.startsWith('image/') || file.size > 30 * 1024 * 1024) throw new Error('photo');
    const image = await createImageBitmap(file);
    const ratio = Math.min(1, 2200 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * ratio);
    canvas.height = Math.round(image.height * ratio);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return canvas.toDataURL('image/jpeg', 0.88);
}
export function Photo({ url }: { url: string }) {
    const { l } = useCopy();
    return url ? <Image className="photo" unoptimized width={800} height={400} alt={l.original} src={url} /> : null;
}
export type InputMode = 'photo' | 'text' | 'direct';
interface Props {
    mode: InputMode;
    initial?: Note;
    local: boolean;
    localOcr: boolean;
    authorize: () => Promise<boolean>;
    close: () => void;
    onResult: (note: Note) => void;
    manual: (note: Note) => void;
}
export function QuestionInput({ mode, initial, local, localOcr, authorize, close, onResult, manual }: Props) {
    const { l, language } = useCopy();
    const [image, setImage] = useState(initial?.originalImageUrl || ''),
        [q, setQ] = useState(initial?.questionText || ''),
        [wrong, setWrong] = useState(initial?.wrongAnswerText || '');
    const [crop, setCrop] = useState(false),
        [ready, setReady] = useState(mode === 'text'),
        [busy, setBusy] = useState(false),
        [error, setError] = useState('');
    const input = { questionText: q.trim(), wrongAnswerText: wrong.trim() };
    const file = useCallback(
        async (f?: Blob) => {
            if (!f) return;
            setError('');
            try {
                setImage(await photoData(f));
                setReady(false);
                setQ('');
                setWrong('');
            } catch {
                setError(l.imgError);
            }
        },
        [l.imgError],
    );
    useEffect(() => {
        const paste = (e: ClipboardEvent) => {
            const f = e.clipboardData?.files[0];
            if (!crop && !busy && f?.type.startsWith('image/')) {
                e.preventDefault();
                void file(f);
            }
        };
        document.addEventListener('paste', paste);
        return () => document.removeEventListener('paste', paste);
    }, [busy, crop, file]);
    async function run() {
        if (busy) return;
        setBusy(true);
        setError('');
        try {
            if (!(ready ? local : localOcr) && !(await authorize())) return;
            const output = await api<Note>('/api/learn/tutor?lang=' + language, 'POST', {
                action: ready ? 'solve' : 'read',
                image,
                ...input,
            });
            if (ready) onResult({ ...blank, ...output });
            else {
                setQ(output.questionText);
                setWrong(output.wrongAnswerText);
                setReady(true);
            }
        } catch (e) {
            setError(errorText(e, l));
        } finally {
            setBusy(false);
        }
    }
    if (crop)
        return (
            <ImageCropper
                imageSrc={image}
                open
                allowMulti={false}
                onClose={() => setCrop(false)}
                onCropComplete={(b) => {
                    setCrop(false);
                    void file(b);
                }}
            />
        );
    return (
        <Modal
            title={ready ? (image ? l.proof : l.text) : l.photo}
            busy={busy}
            close={close}
            foot={
                <>
                    <button
                        className="link"
                        disabled={busy}
                        onClick={() => manual({ ...blank, ...input, originalImageUrl: image })}
                    >
                        {l.manual}
                    </button>
                    <button className="primary" disabled={busy || (!ready ? !image : !q.trim())} onClick={run}>
                        {busy ? (ready ? l.solving : l.reading) : ready ? l.solve : l.read}
                        {ready ? <ArrowRight /> : <ScanLine />}
                    </button>
                </>
            }
        >
            {image ? (
                <>
                    <Photo url={image} />
                    <div className="line">
                        <button className="link" onClick={() => setCrop(true)} disabled={busy}>
                            <Crop />
                            {l.crop}
                        </button>
                        <button
                            aria-label={l.removeImg}
                            className="iconbtn"
                            disabled={busy}
                            onClick={() => {
                                setImage('');
                                setReady(true);
                            }}
                        >
                            <X />
                        </button>
                    </div>
                </>
            ) : (
                !ready && (
                    <div className="stack">
                        <label className="drop">
                            <ImagePlus />
                            <b>{l.upload}</b>
                            <input type="file" accept="image/*" hidden onChange={(e) => void file(e.target.files?.[0])} />
                        </label>
                        <label className="secondary camera">
                            <Camera />
                            {l.capture}
                            <input
                                type="file"
                                accept="image/*"
                                capture="environment"
                                hidden
                                onChange={(e) => void file(e.target.files?.[0])}
                            />
                        </label>
                    </div>
                )
            )}
            {ready && (
                <>
                    <label className="field">
                        {l.question}
                        <textarea
                            value={q}
                            rows={5}
                            maxLength={20000}
                            disabled={busy}
                            onChange={(e) => setQ(e.target.value)}
                        />
                    </label>
                    <label className="field">
                        {l.wrong}
                        <textarea
                            rows={2}
                            value={wrong}
                            maxLength={20000}
                            disabled={busy}
                            placeholder={l.optional}
                            onChange={(e) => setWrong(e.target.value)}
                        />
                    </label>
                    {!image && (
                        <button
                            className="link"
                            disabled={busy}
                            onClick={() => {
                                setQ(example);
                                setWrong('x = −2, x = −3');
                                setError('');
                            }}
                        >
                            <Sparkles />
                            {l.useSample}
                        </button>
                    )}
                </>
            )}
            {!ready && localOcr && (
                <div className="mini-hint">
                    <b>{l.ocr}</b>
                    <p>{l.ocrHint}</p>
                </div>
            )}
            {ready && local && <div className="mini-hint">{l.localHelp}</div>}
            <Notice value={error} />
        </Modal>
    );
}
