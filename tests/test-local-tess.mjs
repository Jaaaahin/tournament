import { createWorker } from 'tesseract.js';
import path from 'path';

async function testLocalTrainedData() {
  console.log('Testing createWorker with local traineddata in cwd...');
  const t0 = Date.now();
  const worker = await createWorker('eng', 1, {
    cachePath: process.cwd(),
    cacheMethod: 'readOnly',
    gzip: false,
    logger: m => console.log(m.status, m.progress)
  });
  console.log('Worker initialized in', Date.now() - t0, 'ms without any download!');
  await worker.terminate();
}

testLocalTrainedData().catch(console.error);
