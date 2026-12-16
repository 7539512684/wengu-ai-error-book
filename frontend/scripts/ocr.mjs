import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
const dir = 'public/ocr';
mkdirSync(dir, { recursive: true });
for (const lang of ['eng', 'chi_sim']) {
  const file = lang + '.traineddata.gz';
  copyFileSync('node_modules/@tesseract.js-data/' + lang + '/4.0.0_best_int/' + file, dir + '/' + file);
}
copyFileSync('node_modules/tesseract.js/dist/worker.min.js', dir + '/worker.min.js');
for (const file of readdirSync('node_modules/tesseract.js-core').filter((f) => f.endsWith('lstm.wasm.js'))) {
  copyFileSync('node_modules/tesseract.js-core/' + file, dir + '/' + file);
}
