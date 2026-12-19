export function toPhoto(input: HTMLCanvasElement | ImageBitmap) {
  const ratio = Math.min(1, 2100 / Math.max(input.width, input.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(input.width * ratio));
  canvas.height = Math.max(1, Math.round(input.height * ratio));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(input, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/jpeg', 0.9);
  if (url.length > 9000000) throw Error('tooLong');
  return url;
}
export async function photo(blob: Blob) {
  if (!blob.type.startsWith('image/') || blob.size > 20000000) throw Error('imgError');
  const image = await createImageBitmap(blob).catch(() => {
    throw Error('imgError');
  });
  try {
    return toPhoto(image);
  } finally {
    image.close();
  }
}
export async function recognize(image: string, onProgress?: (progress: number) => void) {
  const { createWorker, OEM, PSM } = await import('tesseract.js');
  const url = location.origin + '/ocr';
  const worker = await createWorker('chi_sim+eng', OEM.LSTM_ONLY, {
    workerPath: url + '/worker.min.js',
    langPath: url,
    corePath: url,
    workerBlobURL: false,
    logger: (message) => {
      if (message.status === 'recognizing text' && typeof message.progress === 'number')
        onProgress?.(Math.max(0, Math.min(100, Math.round(message.progress * 100))));
    },
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK, user_defined_dpi: '180' });
    const { data } = await worker.recognize(image);
    const questionText = data.text
      .trim()
      .replace(/[ \t]+/g, ' ')
      .replace(/([\u4e00-\u9fff]) +(?=[\u4e00-\u9fff])/g, '$1');
    if (!questionText || questionText.length > 20000) throw Error('ocrFailed');
    return { questionText, wrongAnswerText: '' };
  } finally {
    await worker.terminate();
  }
}
