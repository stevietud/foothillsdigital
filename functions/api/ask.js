// Sends the homepage form to the Foothills Digital inbox.
// This repository is public, so the mailbox and key are never written here.
// Set in Cloudflare (Pages project > Settings > Variables and secrets), as secrets:
//   MAIL_TO     the confirmed address that enquiries go to
//   MAIL_TOKEN  an API token with only the "Email Sending: Edit" permission
const ACCOUNT = '97267374712e21c8af06a11bbf81b66f';
const FROM = { address: 'website@foothillsdigital.uk', name: 'Foothills Digital website' };
const LIMITS = { business: 120, town: 80, reach: 160, site: 200 };
const FAILED = "That didn't send. Please email hello@foothillsdigital.uk instead.";

function answer(request, status, ok, message) {
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  if ((request.headers.get('Accept') || '').includes('application/json')) {
    return Response.json({ ok, message }, { status, headers });
  }
  // Visitors without JavaScript. The message is always one of ours, never theirs.
  return new Response(
    `<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Foothills Digital</title><body style="font:1.2rem/1.5 system-ui;margin:3rem auto;max-width:32rem;padding:0 1rem"><p>${message}</p><p><a href="/">Back to the homepage</a></p>`,
    { status, headers: { ...headers, 'Content-Type': 'text/html; charset=utf-8' } });
}

export async function onRequestPost({ request, env }) {
  // Only accept the form from this site's own pages.
  if (request.headers.get('Origin') !== new URL(request.url).origin) return answer(request, 403, false, FAILED);

  const raw = await request.text();
  if (raw.length > 6000) return answer(request, 413, false, FAILED);
  const form = new URLSearchParams(raw);
  if (form.get('leave_empty')) return answer(request, 400, false, FAILED);

  const got = {};
  for (const [name, most] of Object.entries(LIMITS)) {
    got[name] = (form.get(name) || '').replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').trim();
    if (got[name].length > most) return answer(request, 400, false, 'One of the answers is too long. Please shorten it and try again.');
  }
  if (!got.business || !got.town || !got.reach) {
    return answer(request, 400, false, 'Please fill in your business name, town, and an email address or phone number.');
  }
  const isEmail = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(got.reach);
  if (!isEmail && (got.reach.match(/\d/g) || []).length < 10) {
    return answer(request, 400, false, 'Please check your email address or phone number, so I can reply.');
  }
  if (!env.MAIL_TO || !env.MAIL_TOKEN) return answer(request, 503, false, FAILED);

  const mail = {
    to: env.MAIL_TO,
    from: FROM,
    subject: `Free sample page: ${got.business}`,
    text: `Business: ${got.business}\nTown: ${got.town}\nReach them on: ${got.reach}\nWebsite now: ${got.site || 'none given'}\n\nSent from the form on your website. Treat any web address above with care.`,
  };
  if (isEmail) mail.reply_to = got.reach;

  try {
    const sent = await fetch(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/email/sending/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.MAIL_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(mail),
      signal: AbortSignal.timeout(10000),
    });
    const result = await sent.json();
    if (!sent.ok || result.success !== true || result.result?.permanent_bounces?.length) {
      console.error('Enquiry email was not accepted. Status', sent.status);
      return answer(request, 502, false, FAILED);
    }
  } catch {
    console.error('Enquiry email could not be sent.');
    return answer(request, 502, false, FAILED);
  }
  return answer(request, 200, true, "Thanks, that's sent. I'll be in touch using the details you gave.");
}
