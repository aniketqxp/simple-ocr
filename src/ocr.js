import Tesseract from 'tesseract.js';

// Every runtime asset is served by this app (see scripts/setup-ocr-assets.mjs),
// so tesseract.js never falls back to its CDN defaults.
const assetBase = `${import.meta.env.BASE_URL}ocr`;

export async function recognizeImage(imageUrl, isCodeMode, onProgress, onTiming) {
  const startedAt = performance.now();
  const worker = await Tesseract.createWorker({
    workerPath: `${assetBase}/worker.min.js`,
    corePath: `${assetBase}/core`,
    langPath: `${assetBase}/languages`,
    workerBlobURL: false,
    gzip: false,
    cacheMethod: 'none',
    logger: (message) => {
      if (onProgress && message.status === 'recognizing text') {
        onProgress(message.progress);
      }
    },
    // Failures already reject the pending call; this stops a second, uncaught throw.
    errorHandler: () => {}
  });

  try {
    await worker.loadLanguage('eng');
    await worker.initialize('eng', Tesseract.OEM.LSTM_ONLY);

    // Engine parameters must go through setParameters; createWorker ignores them.
    if (isCodeMode) {
      await worker.setParameters({
        tessedit_pageseg_mode: Tesseract.PSM.SINGLE_BLOCK,
        preserve_interword_spaces: '1'
      });
    }

    const readyAt = performance.now();
    const result = await worker.recognize(imageUrl);
    onTiming?.({ initMs: readyAt - startedAt, recognizeMs: performance.now() - readyAt });
    return { text: result.data.text, lines: result.data.lines };
  } finally {
    await worker.terminate();
  }
}
