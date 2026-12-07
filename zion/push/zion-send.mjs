// Sends the "get the milk ready" notification to every phone that turned reminders on.
// It is started by the GitHub workflow (zion-push.yml), which the Google script triggers at the right time.
import webpush from 'web-push';

// Public half of the key pair. The matching private key is the GitHub secret VAPID_PRIVATE_KEY.
const VAPID_PUBLIC = 'BEjbE6hMUBCl6fpf3ikXp_fWshxScRzdcDJL6spDfVwfzbpDiHTxZMqS1TwCq_hQBxbAq5fp9VLqKAunU6DGxsE';
const { VAPID_PRIVATE_KEY, APP_SCRIPT_URL, APP_PASSCODE } = process.env;
const title = (process.env.TITLE || 'Baby Zion test').slice(0, 80);
const body = (process.env.BODY || 'If you can read this, phone reminders work.').slice(0, 200);
const tag = (process.env.TAG || 'zion-milk').slice(0, 40);

if (!VAPID_PRIVATE_KEY || !APP_SCRIPT_URL || !APP_PASSCODE) {
  console.error('A GitHub secret is missing. Needed: VAPID_PRIVATE_KEY, APP_SCRIPT_URL, APP_PASSCODE.');
  process.exit(1);
}
webpush.setVapidDetails('https://redjemie.com/zion/', VAPID_PUBLIC, VAPID_PRIVATE_KEY);

async function ask(payload) {
  const res = await fetch(APP_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(Object.assign({ pass: APP_PASSCODE }, payload))
  });
  return res.json();
}

const data = await ask({ action: 'subs' });
if (!data.ok) {
  console.error('Could not read the phone list from the Google script: ' + data.error);
  process.exit(1);
}
const message = JSON.stringify({ title, body, tag, url: './?remind=1' });
const gone = [];
let sent = 0;
await Promise.all(data.subs.map(async (s) => {
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, message, { TTL: 1800, urgency: 'high' });
    sent++;
  } catch (e) {
    console.error('Not delivered to ' + (s.device || 'a phone') + ' (code ' + (e.statusCode || 'none') + ')');
    if (e.statusCode === 404 || e.statusCode === 410) gone.push(s.endpoint); // the phone removed the app or the permission
  }
}));
if (gone.length) await ask({ ops: gone.map((endpoint) => ({ op: 'unsub', endpoint })) });
console.log('Sent to ' + sent + ' of ' + data.subs.length + ' phone(s).');
if (data.subs.length && !sent) process.exit(1);
