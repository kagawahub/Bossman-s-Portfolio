type DeviceType = 'mobile' | 'tablet' | 'desktop';

interface VisitPayload {
  visitor_id?: unknown;
  page_path?: unknown;
  referrer?: unknown;
  device_type?: unknown;
}

const VALID_DEVICES = new Set<DeviceType>(['mobile', 'tablet', 'desktop']);
const MAX_BODY_BYTES = 2048;
const ALLOWED_ORIGINS = new Set<string>([
  'https://bossmanportfolio-lake.vercel.app',
]);

// Public Supabase Data API config (INSERT-only for anon, enforced by Postgres RLS)
const DEFAULT_SUPABASE_URL = 'https://qaamjxuazpbxjreiykhj.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_7q8dKVamHIHJJ-BxxMHb7A_fHJFkInw';
const VISITS_TABLE = 'site_visits';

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

function extractClientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for') || headers.get('x-real-ip') || '';
  const first = forwarded.split(',')[0]?.trim() || '';
  return /^[0-9a-fA-F:.]+$/.test(first) ? first : '';
}

async function lookupFallbackGeo(ip: string): Promise<{ country: string; city: string; countryCode: string } | null> {
  if (!ip) return null;
  try {
    const res = await fetch(`https://get.geojs.io/v1/ip/geo/${encodeURIComponent(ip)}.json`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      country?: string;
      city?: string;
      country_code?: string;
    };
    const code = (data.country_code || '').trim().toUpperCase().slice(0, 8);
    const country = (data.country || resolveCountryName(code) || 'Unknown').trim().slice(0, 100);
    const city = (data.city || 'Unknown').trim().slice(0, 120);
    return { country: country || 'Unknown', city: city || 'Unknown', countryCode: code };
  } catch {
    return null;
  }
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
    return new Response(JSON.stringify({ ok: false }), {
      status: 403,
      headers: jsonHeaders,
    });
  }

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return new Response(JSON.stringify({ ok: false }), {
      status: 413,
      headers: jsonHeaders,
    });
  }

  const supabaseUrl = (getEnv('PUBLIC_SUPABASE_URL') || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  const supabaseKey = getEnv('PUBLIC_SUPABASE_PUBLISHABLE_KEY') || DEFAULT_SUPABASE_KEY;

  let body: VisitPayload;
  try {
    const rawText = await request.text();
    if (rawText.length > MAX_BODY_BYTES) {
      return new Response(JSON.stringify({ ok: false }), {
        status: 413,
        headers: jsonHeaders,
      });
    }
    body = JSON.parse(rawText) as VisitPayload;
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid JSON payload' }), {
      status: 400,
      headers: jsonHeaders,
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
    return new Response(JSON.stringify({ ok: false, skipped: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  // Primary: Vercel built-in geo headers (zero latency, no IP stored)
  let countryCode = (request.headers.get('x-vercel-ip-country') || '').trim().toUpperCase().slice(0, 8);
  let country = resolveCountryName(countryCode).slice(0, 100);
  let city = decodeGeoHeader(request.headers.get('x-vercel-ip-city'), 'Unknown', 120);

  // Fallback: fast geo lookup if Vercel headers are absent or city is missing
  if (!countryCode || country === 'Unknown' || city === 'Unknown') {
    const ip = extractClientIp(request.headers);
    const fallback = await lookupFallbackGeo(ip);
    if (fallback) {
      if (!countryCode && fallback.countryCode) countryCode = fallback.countryCode;
      if (country === 'Unknown' && fallback.country !== 'Unknown') country = fallback.country;
      if (city === 'Unknown' && fallback.city !== 'Unknown') city = fallback.city;
    }
  }

  let saved = false;
  try {
    const upstream = await fetch(`${supabaseUrl}/rest/v1/${VISITS_TABLE}`, {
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

    if (upstream.ok) {
      saved = true;
    } else {
      const details = await upstream.text().catch(() => '');
      console.error('[api/visit] Supabase insert failed:', upstream.status, details);
    }
  } catch (error) {
    console.error('[api/visit] Failed to record visit:', error);
  }

  return new Response(JSON.stringify({ ok: saved }), {
    status: 200,
    headers: jsonHeaders,
  });
}
