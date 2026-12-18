type DeviceType = 'mobile' | 'tablet' | 'desktop';
type EventName =
  | 'cv_download'
  | 'email_copy'
  | 'email_click'
  | 'linkedin_click'
  | 'github_click'
  | 'phone_click';

interface EventPayload {
  visitor_id?: unknown;
  event_name?: unknown;
  page_path?: unknown;
  label?: unknown;
  device_type?: unknown;
}

const VALID_DEVICES = new Set<DeviceType>(['mobile', 'tablet', 'desktop']);
const VALID_EVENTS = new Set<EventName>([
  'cv_download',
  'email_copy',
  'email_click',
  'linkedin_click',
  'github_click',
  'phone_click',
]);
const MAX_BODY_BYTES = 2048;
const ALLOWED_ORIGINS = new Set<string>(['https://bossmanportfolio-lake.vercel.app']);

// Public Supabase Data API config (INSERT-only for anon, enforced by Postgres RLS)
const DEFAULT_SUPABASE_URL = 'https://qaamjxuazpbxjreiykhj.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_7q8dKVamHIHJJ-BxxMHb7A_fHJFkInw';
const EVENTS_TABLE = 'site_events';

function getEnv(key: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[key];
}

function isAllowedOrigin(headers: Headers): boolean {
  const secFetchSite = (headers.get('sec-fetch-site') || '').trim().toLowerCase();
  if (secFetchSite === 'cross-site') return false;

  const origin = (headers.get('origin') || '').trim();
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;

  const host = (headers.get('x-forwarded-host') || headers.get('host') || '').trim();
  return Boolean(host) && origin === `https://${host}`;
}

export async function POST(request: Request): Promise<Response> {
  const jsonHeaders = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  };

  if (!isAllowedOrigin(request.headers)) {
    return new Response(JSON.stringify({ ok: false }), { status: 403, headers: jsonHeaders });
  }

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return new Response(JSON.stringify({ ok: false }), { status: 413, headers: jsonHeaders });
  }

  let body: EventPayload;
  try {
    const rawText = await request.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return new Response(JSON.stringify({ ok: false }), { status: 413, headers: jsonHeaders });
    }
    body = JSON.parse(rawText) as EventPayload;
  } catch {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }), {
      status: 400,
      headers: jsonHeaders,
    });
  }

  const visitorId = typeof body.visitor_id === 'string' ? body.visitor_id.trim().slice(0, 64) : '';
  const eventName = typeof body.event_name === 'string' ? body.event_name.trim() : '';
  const rawPath = typeof body.page_path === 'string' ? body.page_path.trim() : '/';
  const pagePath = (rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath || '/').slice(0, 200);
  const label = typeof body.label === 'string' ? body.label.trim().slice(0, 120) : '';
  const deviceType: DeviceType =
    typeof body.device_type === 'string' && VALID_DEVICES.has(body.device_type as DeviceType)
      ? (body.device_type as DeviceType)
      : 'desktop';

  if (!VALID_EVENTS.has(eventName as EventName)) {
    return new Response(JSON.stringify({ ok: false, error: 'Unsupported event' }), {
      status: 400,
      headers: jsonHeaders,
    });
  }

  if (
    visitorId.length < 8 ||
    !pagePath.startsWith('/') ||
    pagePath === '/admin' ||
    pagePath.startsWith('/admin/')
  ) {
    return new Response(JSON.stringify({ ok: false, skipped: true }), {
      status: 200,
      headers: jsonHeaders,
    });
  }

  const supabaseUrl = (getEnv('PUBLIC_SUPABASE_URL') || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  const supabaseKey = getEnv('PUBLIC_SUPABASE_PUBLISHABLE_KEY') || DEFAULT_SUPABASE_KEY;

  let saved = false;
  try {
    const upstream = await fetch(`${supabaseUrl}/rest/v1/${EVENTS_TABLE}`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        visitor_id: visitorId,
        event_name: eventName,
        page_path: pagePath,
        label,
        device_type: deviceType,
      }),
    });

    if (upstream.ok) {
      saved = true;
    } else {
      const details = await upstream.text().catch(() => '');
      console.error('[api/event] Supabase insert failed:', upstream.status, details);
    }
  } catch (error) {
    console.error('[api/event] Failed to record event:', error);
  }

  return new Response(JSON.stringify({ ok: saved }), {
    status: 200,
    headers: jsonHeaders,
  });
}
