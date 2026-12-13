import fs from 'fs';

const buf = fs.readFileSync('C:/Users/Jahin/.gemini/antigravity/brain/59f7a595-7ac9-4e7d-837a-a872fee7cce0/.user_uploaded/media_1793287443100_bbd3f2c3.jpg');
const base64 = buf.toString('base64');

async function testVision() {
  const t0 = Date.now();
  console.log('Sending vision request to pollinations...');
  const res = await fetch('https://text.pollinations.ai/openai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'openai',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Extract match score. Reply in JSON: {"homeTeam":"...", "awayTeam":"...", "homeScore":0, "awayScore":0}' },
            { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + base64 } }
          ]
        }
      ]
    })
  });
  console.log('Status:', res.status, 'in', Date.now() - t0, 'ms');
  const data = await res.json();
  console.log('Content:', data?.choices?.[0]?.message?.content);
}
testVision().catch(console.error);
