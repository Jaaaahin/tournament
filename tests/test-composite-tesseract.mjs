import fs from 'fs';
import { createWorker } from 'tesseract.js';
import { analyzeEfootballScoreboard } from '../src/lib/ocr-extractor.ts';

async function testComposite() {
  const buf = fs.readFileSync('C:/Users/Jahin/.gemini/antigravity/brain/59f7a595-7ac9-4e7d-837a-a872fee7cce0/.user_uploaded/media_1793287443100_bbd3f2c3.jpg');
  const analysis = await analyzeEfootballScoreboard(buf);
  if (!analysis) {
    console.log('Analysis failed!');
    return;
  }
  console.log('Analysis succeeded, compositeBuffer size:', analysis.compositeBuffer.length);
  fs.writeFileSync('C:/Users/Jahin/.gemini/antigravity/brain/59f7a595-7ac9-4e7d-837a-a872fee7cce0/scratch/composite-test.png', analysis.compositeBuffer);

  const worker = await createWorker('eng');
  await worker.setParameters({
    preserve_interword_spaces: '1',
  });
  const res = await worker.recognize(analysis.compositeBuffer);
  console.log('Composite OCR text: >>>' + res.data.text + '<<<');
  await worker.terminate();
}

testComposite().catch(console.error);
