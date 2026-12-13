import { createWorker } from 'tesseract.js';
import fs from 'fs';

async function testDigits() {
  const left = fs.readFileSync('C:/Users/Jahin/.gemini/antigravity/brain/59f7a595-7ac9-4e7d-837a-a872fee7cce0/scratch/left-score.png');
  const right = fs.readFileSync('C:/Users/Jahin/.gemini/antigravity/brain/59f7a595-7ac9-4e7d-837a-a872fee7cce0/scratch/right-score.png');

  const worker = await createWorker('eng', 1, {
    cachePath: process.cwd(),
    cacheMethod: 'readOnly',
    gzip: false,
  });

  await worker.setParameters({
    tessedit_char_whitelist: '0123456789',
    tessedit_pageseg_mode: '10', // Single character
  });

  const resLeft = await worker.recognize(left);
  const resRight = await worker.recognize(right);

  console.log('Left score digit:', resLeft.data.text.trim());
  console.log('Right score digit:', resRight.data.text.trim());

  await worker.terminate();
}

testDigits().catch(console.error);
