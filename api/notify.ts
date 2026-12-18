/**
 * Instant email notification webhook for Supabase Database Webhooks -> Resend.
 *
 * Configure these Vercel Environment Variables (Project Settings -> Environment Variables):
 *   - RESEND_API_KEY         : Your Resend API key (starts with re_...)
 *   - NOTIFY_WEBHOOK_SECRET  : A long random shared secret (sent as header x-webhook-secret)
 *   - NOTIFY_TO_EMAIL        : Optional recipient (defaults to your Resend/Gmail address below)
 *   - NOTIFY_FROM_EMAIL      : Optional sender (defaults to "Portfolio Alerts <onboarding@resend.dev>")
 *
 * Then create two Supabase Database Webhooks (Database -> Webhooks -> Create a new hook):
 *   1. Table: contact_messages | Events: INSERT | URL: https://bossmanportfolio-lake.vercel.app/api/notify
 *   2. Table: testimonials     | Events: INSERT | URL: https://bossmanportfolio-lake.vercel.app/api/notify
 *   Add HTTP Header on both: x-webhook-secret = <your NOTIFY_WEBHOOK_SECRET>
 */

interface WebhookPayload {
  type?: unknown;
  table?: unknown;
  schema?: unknown;
  record?: Record<string, unknown> | null;
}

const MAX_BODY_BYTES = 16384;
const ADMIN_URL = 'https://bossmanportfolio-lake.vercel.app/admin';
const DEFAULT_TO_EMAIL = 'ghowusuboss@gmail.com';
const DEFAULT_FROM_EMAIL = 'Portfolio Alerts <onboarding@resend.dev>';

function getEnv(key: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[key];
}

function asText(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function cleanSubject(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim().slice(0, 180);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function safeEqual(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function buildContactEmail(record: Record<string, unknown>) {
  const name = asText(record.name, 120) || 'Visitor';
  const email = asText(record.email, 254);
  const topic = asText(record.topic, 120) || 'General Inquiry';
  const message = asText(record.message, 5000);

  const subject = cleanSubject(`New portfolio message: ${topic} from ${name}`);
  const text = [
    'You received a new message through your portfolio contact form.',
    '',
    `From: ${name}${email ? ` <${email}>` : ''}`,
    `Topic: ${topic}`,
    '',
    'Message:',
    message || '(empty)',
    '',
    `Open Admin Workspace: ${ADMIN_URL}`,
  ].join('\n');

  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;line-height:1.6;">
      <div style="background:#0b1120;color:#f8fafc;padding:20px 24px;border-radius:12px 12px 0 0;">
        <p style="margin:0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#60a5fa;font-weight:700;">Portfolio Contact Form</p>
        <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;">New message from ${escapeHtml(name)}</h1>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 12px 12px;background:#ffffff;">
        <p style="margin:0 0 8px;"><strong>Email:</strong> ${escapeHtml(email || 'Not provided')}</p>
        <p style="margin:0 0 16px;"><strong>Topic:</strong> ${escapeHtml(topic)}</p>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:16px;white-space:pre-wrap;font-size:14px;">${escapeHtml(message || '(empty)')}</div>
        <p style="margin:20px 0 0;">
          <a href="${ADMIN_URL}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:8px;">Open Admin Inbox</a>
        </p>
      </div>
    </div>
  `.trim();

  const replyTo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined;
  return { subject, text, html, replyTo };
}

function buildTestimonialEmail(record: Record<string, unknown>) {
  const name = asText(record.name, 100) || 'Visitor';
  const role = asText(record.role, 100) || 'Contributor';
  const organization = asText(record.organization, 120);
  const relationship = asText(record.relationship, 60) || 'Colleague';
  const quote = asText(record.quote, 1000);
  const rawRating = Number(record.rating);
  const rating = Number.isFinite(rawRating) ? Math.min(5, Math.max(1, Math.round(rawRating))) : 5;
  const stars = '★'.repeat(rating) + '☆'.repeat(5 - rating);
  const byline = organization ? `${role}, ${organization}` : role;

  const subject = cleanSubject(`New testimonial submitted by ${name} (${rating}/5)`);
  const text = [
    'A visitor submitted a new testimonial on your portfolio (awaiting review).',
    '',
    `Name: ${name}`,
    `Role: ${byline}`,
    `Relationship: ${relationship}`,
    `Rating: ${rating}/5 (${stars})`,
    '',
    'Quote:',
    `"${quote}"`,
    '',
    `Review and approve in Admin Workspace: ${ADMIN_URL}`,
  ].join('\n');

  const html = `
    <div style="font-family:Segoe UI,Arial,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;line-height:1.6;">
      <div style="background:#0b1120;color:#f8fafc;padding:20px 24px;border-radius:12px 12px 0 0;">
        <p style="margin:0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#fbbf24;font-weight:700;">Pending Testimonial</p>
        <h1 style="margin:6px 0 0;font-size:20px;font-weight:700;">${escapeHtml(name)} left a review</h1>
      </div>
      <div style="border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 12px 12px;background:#ffffff;">
        <p style="margin:0 0 6px;"><strong>Role:</strong> ${escapeHtml(byline)}</p>
        <p style="margin:0 0 6px;"><strong>Relationship:</strong> ${escapeHtml(relationship)}</p>
        <p style="margin:0 0 16px;"><strong>Rating:</strong> <span style="color:#d97706;">${stars}</span> (${rating}/5)</p>
        <blockquote style="margin:0;background:#f8fafc;border-left:4px solid #1d4ed8;border-radius:0 8px 8px 0;padding:16px;font-style:italic;font-size:14px;">&ldquo;${escapeHtml(quote)}&rdquo;</blockquote>
        <p style="margin:20px 0 0;">
          <a href="${ADMIN_URL}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:8px;">Review in Admin Workspace</a>
        </p>
      </div>
    </div>
  `.trim();

  return { subject, text, html, replyTo: undefined };
}

export async function POST(request: Request): Promise<Response> {
  const jsonHeaders = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  };

  const resendApiKey = (getEnv('RESEND_API_KEY') || '').trim();
  const webhookSecret = (getEnv('NOTIFY_WEBHOOK_SECRET') || '').trim();
  if (!resendApiKey || !webhookSecret) {
    return new Response(JSON.stringify({ ok: false, error: 'Notifications not configured' }), {
      status: 503,
      headers: jsonHeaders,
    });
  }

  const providedSecret = (request.headers.get('x-webhook-secret') || '').trim();
  if (!(await safeEqual(providedSecret, webhookSecret))) {
    return new Response(JSON.stringify({ ok: false }), { status: 401, headers: jsonHeaders });
  }

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return new Response(JSON.stringify({ ok: false }), { status: 413, headers: jsonHeaders });
  }

  let payload: WebhookPayload;
  try {
    const rawText = await request.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return new Response(JSON.stringify({ ok: false }), { status: 413, headers: jsonHeaders });
    }
    payload = JSON.parse(rawText) as WebhookPayload;
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON' }), {
      status: 400,
      headers: jsonHeaders,
    });
  }

  const eventType = typeof payload.type === 'string' ? payload.type.toUpperCase() : '';
  const schema = typeof payload.schema === 'string' ? payload.schema : 'public';
  const table = typeof payload.table === 'string' ? payload.table : '';
  const record = payload.record && typeof payload.record === 'object' ? payload.record : null;

  if (eventType !== 'INSERT' || schema !== 'public' || !record) {
    return new Response(JSON.stringify({ ok: true, skipped: true }), {
      status: 200,
      headers: jsonHeaders,
    });
  }

  let emailContent: { subject: string; text: string; html: string; replyTo?: string } | null = null;
  if (table === 'contact_messages') {
    emailContent = buildContactEmail(record);
  } else if (table === 'testimonials') {
    emailContent = buildTestimonialEmail(record);
  } else {
    return new Response(JSON.stringify({ ok: true, skipped: true }), {
      status: 200,
      headers: jsonHeaders,
    });
  }

  const toEmail = (getEnv('NOTIFY_TO_EMAIL') || DEFAULT_TO_EMAIL).trim();
  const fromEmail = (getEnv('NOTIFY_FROM_EMAIL') || DEFAULT_FROM_EMAIL).trim();

  const resendBody: Record<string, unknown> = {
    from: fromEmail,
    to: [toEmail],
    subject: emailContent.subject,
    text: emailContent.text,
    html: emailContent.html,
  };
  if (emailContent.replyTo) {
    resendBody.reply_to = emailContent.replyTo;
  }

  try {
    const upstream = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(resendBody),
    });

    if (!upstream.ok) {
      const details = await upstream.text().catch(() => '');
      console.error('[api/notify] Resend send failed:', upstream.status, details);
      return new Response(JSON.stringify({ ok: false }), { status: 502, headers: jsonHeaders });
    }
  } catch (error) {
    console.error('[api/notify] Failed to call Resend:', error);
    return new Response(JSON.stringify({ ok: false }), { status: 502, headers: jsonHeaders });
  }

  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: jsonHeaders });
}
