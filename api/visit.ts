import siteData from '../src/content/site.json';

type DeviceType = 'mobile' | 'tablet' | 'desktop';

interface VisitPayload {
  visitor_id?: unknown;
  page_path?: unknown;
  referrer?: unknown;
  device_type?: unknown;
}

const VALID_DEVICES = new Set<DeviceType>(['mobile', 'tablet', 'desktop']);

function getEnv(key: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[key];
}

function resolveCountryName(code: string): string {
  if (!code || !/^[A-Z]{2}$/.test(code)) return 'Unknown';
  try {
    const names = new Intl.DisplayNames(['en'], { type: 'region' });
    return names.of(code) || code;
  } catch {
    return code;
  }
}

function decodeGeoHeader(raw: string | null, fallback = 'Unknown', maxLen = 120): string {
  if (!raw) return fallback;
  try {
    const cleaned = decodeURIComponent(raw).trim();
    return cleaned ? cleaned.slice(0, maxLen) : fallback;
  } catch {
    const cleaned = raw.trim();
    return cleaned ? cleaned.slice(0, maxLen) : fallback;
  }
}

export async function POST(request: Request): Promise<Response> {
  const supabaseUrl = (getEnv('PUBLIC_SUPABASE_URL') || siteData.contact.supabaseUrl || '').replace(/\/+$/, '');
  const supabaseKey = getEnv('PUBLIC_SUPABASE_PUBLISHABLE_KEY') || siteData.contact.supabasePublishableKey || '';
  const visitsTable = siteData.contact.supabaseVisitsTable || 'site_visits';

  if (!supabaseUrl || !supabaseKey) {
    console.error('[api/visit] Missing Supabase configuration');
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }

  let body: VisitPayload;
  try {
    body = (await request.json()) as VisitPayload;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const visitorId = typeof body.visitor_id === 'string' ? body.visitor_id.trim().slice(0, 64) : '';
  const rawPath = typeof body.page_path === 'string' ? body.page_path.trim() : '/';
  const pagePath = (rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath || '/').slice(0, 200);
  const referrer =
    typeof body.referrer === 'string' && body.referrer.trim()
      ? body.referrer.trim().slice(0, 200)
      : 'Direct';
  const deviceType: DeviceType =
    typeof body.device_type === 'string' && VALID_DEVICES.has(body.device_type as DeviceType)
      ? (body.device_type as DeviceType)
      : 'desktop';

  if (
    visitorId.length < 8 ||
    !pagePath.startsWith('/') ||
    pagePath === '/admin' ||
    pagePath.startsWith('/admin/')
  ) {
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  }

  // Vercel automatically attaches approximate geo headers; IP addresses are never stored.
  const countryCode = (request.headers.get('x-vercel-ip-country') || '').trim().toUpperCase().slice(0, 8);
  const country = resolveCountryName(countryCode).slice(0, 100);
  const city = decodeGeoHeader(request.headers.get('x-vercel-ip-city'), 'Unknown', 120);

  try {
    const upstream = await fetch(`${supabaseUrl}/rest/v1/${visitsTable}`, {
      method: 'POST',
      headers: {
        apikey: supabaseKey,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        visitor_id: visitorId,
        page_path: pagePath,
        referrer,
        device_type: deviceType,
        country,
        city,
        country_code: countryCode,
      }),
    });

    if (!upstream.ok) {
      const details = await upstream.text().catch(() => '');
      console.error('[api/visit] Supabase insert failed:', upstream.status, details);
    }
  } catch (error) {
    console.error('[api/visit] Failed to record visit:', error);
  }

  return new Response(null, {
    status: 204,
    headers: { 'Cache-Control': 'no-store' },
  });
}
