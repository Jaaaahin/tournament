import { createWorker } from 'tesseract.js';
import fs from 'fs';

async function testTesseract() {
  console.log('Testing Tesseract.js...');
  const t0 = Date.now();
  const worker = await createWorker('eng');
  console.log('Worker created in', Date.now() - t0, 'ms');
  
  const buf = fs.readFileSync('C:/Users/Jahin/.gemini/antigravity/brain/59f7a595-7ac9-4e7d-837a-a872fee7cce0/.user_uploaded/media_1793287443100_bbd3f2c3.jpg');
  const res = await worker.recognize(buf);
  console.log('Recognized in', Date.now() - t0, 'ms:');
  console.log(res.data.text.slice(0, 300));
  await worker.terminate();
}

testTesseract().catch(console.error);
