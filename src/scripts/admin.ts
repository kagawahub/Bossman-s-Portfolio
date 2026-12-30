import { createClient, type Session } from '@supabase/supabase-js';
import { createTestimonialsController } from './admin-testimonials';

type MessageStatus = 'new' | 'read' | 'replied' | 'archived';
type DeviceType = 'mobile' | 'tablet' | 'desktop';
type EventName =
  | 'cv_download'
  | 'email_copy'
  | 'email_click'
  | 'linkedin_click'
  | 'github_click'
  | 'phone_click';

interface ContactMessage {
  id: number;
  name: string;
  email: string;
  topic: string;
  message: string;
  status: MessageStatus;
  admin_notes: string;
  created_at: string;
  updated_at?: string;
}

interface SiteVisit {
  id: number;
  visitor_id: string;
  page_path: string;
  referrer: string;
  device_type: DeviceType;
  country?: string;
  city?: string;
  country_code?: string;
  created_at: string;
}

interface SiteEvent {
  id: number;
  visitor_id: string;
  event_name: EventName;
  page_path: string;
  label: string;
  device_type: DeviceType;
  created_at: string;
}

const EVENT_ORDER: { name: EventName; label: string }[] = [
  { name: 'cv_download', label: 'CV Downloads' },
  { name: 'email_copy', label: 'Email Copies' },
  { name: 'email_click', label: 'Email Clicks' },
  { name: 'linkedin_click', label: 'LinkedIn Clicks' },
  { name: 'github_click', label: 'GitHub Clicks' },
  { name: 'phone_click', label: 'Phone Clicks' },
];

function formatLocation(city?: string, country?: string): string {
  const cleanCity = (city || '').trim();
  const cleanCountry = (country || '').trim();
  const hasCity = Boolean(cleanCity && cleanCity.toLowerCase() !== 'unknown');
  const hasCountry = Boolean(cleanCountry && cleanCountry.toLowerCase() !== 'unknown');
  if (hasCity && hasCountry) return `${cleanCity}, ${cleanCountry}`;
  if (hasCountry) return cleanCountry;
  if (hasCity) return cleanCity;
  return 'Unknown';
}

const STATUS_LABELS: Record<MessageStatus, string> = {
  new: 'New',
  read: 'Read',
  replied: 'Replied',
  archived: 'Archived',
};

const PAGE_LABELS: Record<string, string> = {
  '/': 'Home Page (/)',
  '/projects/de-sistas-ecommerce': "Case Study: De Sista's Ecommerce",
  '/projects/kpi-review-analysis': 'Case Study: KPI Review Analysis',
  '/projects/gctu-online-voting-system': 'Case Study: GCTU Voting System',
  '/projects/online-crime-reporting-system': 'Case Study: Crime Reporting System',
  '/projects/responsive-web-design': 'Case Study: Responsive Web Design',
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

function formatRelative(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(date);
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function localDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function initAdminWorkspace(): void {
  const root = document.getElementById('admin-root');
  if (!root) return;

  const supabaseUrl = root.dataset.supabaseUrl || '';
  const supabaseKey = root.dataset.supabaseKey || '';
  const tableName = root.dataset.supabaseTable || 'contact_messages';
  const visitsTableName = root.dataset.supabaseVisitsTable || 'site_visits';
  const eventsTableName = root.dataset.supabaseEventsTable || 'site_events';
  const testimonialsTableName = root.dataset.supabaseTestimonialsTable || 'testimonials';

  const authLoading = document.getElementById('admin-auth-loading');
  const loginView = document.getElementById('admin-login-view');
  const setPasswordView = document.getElementById('admin-set-password-view');
  const dashboardView = document.getElementById('admin-dashboard-view');
  const loginForm = document.getElementById('admin-login-form') as HTMLFormElement | null;
  const loginEmailInput = document.getElementById('admin-email') as HTMLInputElement | null;
  const loginError = document.getElementById('admin-login-error');
  const loginInfo = document.getElementById('admin-login-info');
  const loginBtn = document.getElementById('admin-login-btn') as HTMLButtonElement | null;
  const forgotBtn = document.getElementById('admin-forgot-btn') as HTMLButtonElement | null;

  const setPasswordForm = document.getElementById('admin-set-password-form') as HTMLFormElement | null;
  const setPasswordEmail = document.getElementById('set-password-email');
  const setPasswordError = document.getElementById('set-password-error');
  const setPasswordBtn = document.getElementById('set-password-btn') as HTMLButtonElement | null;

  const changePasswordForm = document.getElementById('admin-change-password-form') as HTMLFormElement | null;
  const changePasswordBtn = document.getElementById('change-password-btn') as HTMLButtonElement | null;
  const changePasswordStatus = document.getElementById('change-password-status');

  const userPill = document.getElementById('admin-user-pill');
  const userEmailEl = document.getElementById('admin-user-email');
  const signOutBtn = document.getElementById('admin-signout-btn');

  // Tabs & overview strip
  const tabButtons = document.querySelectorAll<HTMLButtonElement>('[data-admin-tab]');
  const tabPanels = document.querySelectorAll<HTMLElement>('[data-admin-panel]');
  const openVisitorsTabBtn = document.getElementById('open-visitors-tab-btn');

  // Inbox elements
  const kpiTotal = document.getElementById('kpi-total');
  const kpiNew = document.getElementById('kpi-new');
  const kpiReplied = document.getElementById('kpi-replied');
  const kpiArchived = document.getElementById('kpi-archived');
  const unreadBadge = document.getElementById('tab-unread-badge');

  const searchInput = document.getElementById('inbox-search') as HTMLInputElement | null;
  const sortSelect = document.getElementById('inbox-sort') as HTMLSelectElement | null;
  const filterButtons = document.querySelectorAll<HTMLButtonElement>('[data-status-filter]');
  const kpiFilterCards = document.querySelectorAll<HTMLButtonElement>('[data-kpi-filter]');
  const refreshBtn = document.getElementById('inbox-refresh-btn') as HTMLButtonElement | null;
  const exportBtn = document.getElementById('inbox-export-btn') as HTMLButtonElement | null;
  const inboxBanner = document.getElementById('inbox-banner');

  const listContainer = document.getElementById('inbox-list');
  const listCount = document.getElementById('inbox-list-count');
  const detailEmpty = document.getElementById('detail-empty');
  const detailContent = document.getElementById('detail-content');
  const detailName = document.getElementById('detail-name');
  const detailEmail = document.getElementById('detail-email');
  const detailTopic = document.getElementById('detail-topic');
  const detailDate = document.getElementById('detail-date');
  const detailStatusBadge = document.getElementById('detail-status-badge');
  const detailMessage = document.getElementById('detail-message');
  const detailReplyLink = document.getElementById('detail-reply-link') as HTMLAnchorElement | null;
  const detailCopyBtn = document.getElementById('detail-copy-email') as HTMLButtonElement | null;
  const detailStatusBtns = document.querySelectorAll<HTMLButtonElement>('[data-set-status]');
  const detailNotesInput = document.getElementById('detail-notes') as HTMLTextAreaElement | null;
  const detailSaveNotesBtn = document.getElementById('detail-save-notes') as HTMLButtonElement | null;
  const detailNotesFeedback = document.getElementById('detail-notes-feedback');
  const detailDeleteBtn = document.getElementById('detail-delete-btn') as HTMLButtonElement | null;
  const detailDeleteConfirm = document.getElementById('detail-delete-confirm');
  const detailDeleteYes = document.getElementById('detail-delete-yes') as HTMLButtonElement | null;
  const detailDeleteCancel = document.getElementById('detail-delete-cancel') as HTMLButtonElement | null;

  // Visitor analytics elements
  const tabVisitorsBadge = document.getElementById('tab-visitors-badge');
  const summaryTotalVisits = document.getElementById('summary-total-visits');
  const summaryUniqueVisitors = document.getElementById('summary-unique-visitors');
  const summaryTodayVisits = document.getElementById('summary-today-visits');
  const summaryCountriesCount = document.getElementById('summary-countries-count');
  const visitsKpiTotal = document.getElementById('visits-kpi-total');
  const visitsKpiUnique = document.getElementById('visits-kpi-unique');
  const visitsKpiToday = document.getElementById('visits-kpi-today');
  const visitsKpiWeek = document.getElementById('visits-kpi-week');
  const visitsChartPeak = document.getElementById('visits-chart-peak');
  const visitsChartContainer = document.getElementById('visits-chart-container');
  const visitsCountriesBadge = document.getElementById('visits-countries-badge');
  const visitsCountryPills = document.getElementById('visits-country-pills');
  const visitsTopLocations = document.getElementById('visits-top-locations');
  const visitsTopPages = document.getElementById('visits-top-pages');
  const visitsTopReferrers = document.getElementById('visits-top-referrers');
  const visitsDevices = document.getElementById('visits-devices');
  const visitsRecentBody = document.getElementById('visits-recent-body');
  const visitsRecentCount = document.getElementById('visits-recent-count');
  const visitsRefreshBtn = document.getElementById('visits-refresh-btn') as HTMLButtonElement | null;
  const visitsExportBtn = document.getElementById('visits-export-btn') as HTMLButtonElement | null;
  const visitsBanner = document.getElementById('visits-banner');
  const eventsTotalBadge = document.getElementById('events-total-badge');
  const eventsExportBtn = document.getElementById('events-export-btn') as HTMLButtonElement | null;
  const eventsSetupNote = document.getElementById('events-setup-note');
  const eventsBreakdown = document.getElementById('events-breakdown');

  if (!supabaseUrl || !supabaseKey) {
    if (authLoading) authLoading.classList.add('hidden');
    if (loginView) loginView.classList.remove('hidden');
    if (loginError) {
      loginError.textContent = 'Supabase URL or publishable key is missing in site configuration.';
      loginError.classList.remove('hidden');
    }
    return;
  }

  // Capture invite / recovery flow and any auth errors from URL BEFORE Supabase Auth strips hash tokens
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const searchParams = new URLSearchParams(window.location.search);
  const initialFlowType = (hashParams.get('type') || searchParams.get('type') || '').toLowerCase();
  const initialTokenHash = searchParams.get('token_hash') || hashParams.get('token_hash') || '';
  const initialAuthError =
    hashParams.get('error_description') ||
    searchParams.get('error_description') ||
    hashParams.get('error') ||
    searchParams.get('error') ||
    '';
  let needsPasswordSetup = initialFlowType === 'invite' || initialFlowType === 'recovery';

  if (initialAuthError && loginError) {
    loginError.textContent = `${initialAuthError.replace(/\+/g, ' ')} — enter your email and click "Forgot / set password?" for a fresh link.`;
    loginError.classList.remove('hidden');
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  const testimonialsCtrl = createTestimonialsController(supabase, testimonialsTableName);

  let messages: ContactMessage[] = [];
  let visits: SiteVisit[] = [];
  let events: SiteEvent[] = [];
  let selectedId: number | null = null;
  let activeFilter: 'all' | MessageStatus = 'all';
  let searchQuery = '';
  let sortOrder: 'newest' | 'oldest' = 'newest';

  function activateTab(target: string): void {
    tabButtons.forEach((b) => {
      const active = b.dataset.adminTab === target;
      b.setAttribute('aria-selected', String(active));
      b.classList.toggle('border-accent', active);
      b.classList.toggle('text-accent', active);
      b.classList.toggle('border-transparent', !active);
      b.classList.toggle('text-ink-secondary', !active);
    });
    tabPanels.forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.adminPanel !== target);
    });
  }

  function showBannerEl(el: HTMLElement | null, text: string, isError = false): void {
    if (!el) return;
    if (!text) {
      el.classList.add('hidden');
      return;
    }
    el.textContent = text;
    el.classList.remove(
      'hidden',
      'availability-pill',
      'border',
      'border-red-500/40',
      'bg-red-500/10',
      'text-red-600'
    );
    if (isError) {
      el.classList.add('border', 'border-red-500/40', 'bg-red-500/10', 'text-red-600');
    } else {
      el.classList.add('availability-pill');
    }
  }

  function setAuthUI(session: Session | null): void {
    if (authLoading) authLoading.classList.add('hidden');
    const signedIn = Boolean(session?.user);
    const showSetPassword = signedIn && needsPasswordSetup;
    const showDashboard = signedIn && !needsPasswordSetup;

    if (loginView) loginView.classList.toggle('hidden', signedIn);
    if (setPasswordView) setPasswordView.classList.toggle('hidden', !showSetPassword);
    if (dashboardView) dashboardView.classList.toggle('hidden', !showDashboard);

    if (setPasswordEmail && session?.user?.email) {
      setPasswordEmail.textContent = session.user.email;
    }

    if (signOutBtn) {
      signOutBtn.classList.toggle('hidden', !signedIn);
      signOutBtn.classList.toggle('inline-flex', signedIn);
    }
    if (userPill && userEmailEl) {
      userEmailEl.textContent = session?.user?.email ?? 'Not signed in';
      userPill.classList.toggle('md:inline-flex', signedIn);
      userPill.classList.toggle('hidden', !signedIn);
    }
  }

  function getFilteredMessages(): ContactMessage[] {
    const q = searchQuery.trim().toLowerCase();
    const filtered = messages.filter((msg) => {
      if (activeFilter !== 'all' && msg.status !== activeFilter) return false;
      if (!q) return true;
      return (
        msg.name.toLowerCase().includes(q) ||
        msg.email.toLowerCase().includes(q) ||
        msg.topic.toLowerCase().includes(q) ||
        msg.message.toLowerCase().includes(q) ||
        (msg.admin_notes || '').toLowerCase().includes(q)
      );
    });

    return filtered.sort((a, b) => {
      const aTime = new Date(a.created_at).getTime();
      const bTime = new Date(b.created_at).getTime();
      return sortOrder === 'newest' ? bTime - aTime : aTime - bTime;
    });
  }

  function updateKpis(): void {
    const total = messages.length;
    const newCount = messages.filter((m) => m.status === 'new').length;
    const repliedCount = messages.filter((m) => m.status === 'replied').length;
    const archivedCount = messages.filter((m) => m.status === 'archived').length;

    if (kpiTotal) kpiTotal.textContent = String(total);
    if (kpiNew) kpiNew.textContent = String(newCount);
    if (kpiReplied) kpiReplied.textContent = String(repliedCount);
    if (kpiArchived) kpiArchived.textContent = String(archivedCount);

    if (unreadBadge) {
      unreadBadge.textContent = String(newCount);
      unreadBadge.classList.toggle('hidden', newCount === 0);
    }
  }

  function updateFilterButtonsUI(): void {
    filterButtons.forEach((btn) => {
      const val = btn.dataset.statusFilter || 'all';
      const active = val === activeFilter;
      btn.setAttribute('aria-pressed', String(active));
      btn.classList.toggle('bg-accent', active);
      btn.classList.toggle('text-accent-contrast', active);
      btn.classList.toggle('border-accent', active);
      btn.classList.toggle('bg-surface', !active);
      btn.classList.toggle('text-ink-secondary', !active);
      btn.classList.toggle('border-line', !active);
    });
  }

  function renderDetail(): void {
    const selected = messages.find((m) => m.id === selectedId) ?? null;

    if (detailDeleteConfirm) detailDeleteConfirm.classList.add('hidden');
    if (detailDeleteBtn) detailDeleteBtn.classList.remove('hidden');
    if (detailNotesFeedback) detailNotesFeedback.textContent = '';

    if (!selected) {
      if (detailEmpty) detailEmpty.classList.remove('hidden');
      if (detailContent) detailContent.classList.add('hidden');
      return;
    }

    if (detailEmpty) detailEmpty.classList.add('hidden');
    if (detailContent) detailContent.classList.remove('hidden');

    if (detailName) detailName.textContent = selected.name;
    if (detailEmail) detailEmail.textContent = selected.email;
    if (detailTopic) detailTopic.textContent = selected.topic;
    if (detailDate) detailDate.textContent = formatDateTime(selected.created_at);
    if (detailMessage) detailMessage.textContent = selected.message;
    if (detailNotesInput) detailNotesInput.value = selected.admin_notes || '';

    if (detailStatusBadge) {
      detailStatusBadge.textContent = STATUS_LABELS[selected.status];
      detailStatusBadge.className = `inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold badge-status-${selected.status}`;
    }

    if (detailReplyLink) {
      const subject = encodeURIComponent(`Re: ${selected.topic}`);
      const body = encodeURIComponent(`Hi ${selected.name},\n\nThanks for reaching out via my portfolio regarding "${selected.topic}".\n\n`);
      detailReplyLink.href = `mailto:${selected.email}?subject=${subject}&body=${body}`;
    }

    detailStatusBtns.forEach((btn) => {
      const val = btn.dataset.setStatus;
      const isCurrent = val === selected.status;
      btn.setAttribute('aria-pressed', String(isCurrent));
      btn.classList.toggle('bg-accent', isCurrent);
      btn.classList.toggle('text-accent-contrast', isCurrent);
      btn.classList.toggle('border-accent', isCurrent);
      btn.classList.toggle('bg-page', !isCurrent);
      btn.classList.toggle('text-ink-secondary', !isCurrent);
      btn.classList.toggle('border-line-strong', !isCurrent);
    });
  }

  function renderList(): void {
    if (!listContainer) return;
    const items = getFilteredMessages();

    if (listCount) {
      listCount.textContent = `${items.length} ${items.length === 1 ? 'message' : 'messages'}`;
    }

    listContainer.textContent = '';

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'rounded-xl border border-dashed border-line-strong p-8 text-center';
      const title = document.createElement('p');
      title.className = 'text-sm font-semibold text-ink';
      title.textContent = messages.length === 0 ? 'No messages yet' : 'No matching messages';
      const sub = document.createElement('p');
      sub.className = 'mt-1 text-xs text-ink-muted';
      sub.textContent =
        messages.length === 0
          ? 'New submissions from your portfolio contact form will appear here.'
          : 'Try clearing your search or switching the status filter.';
      empty.append(title, sub);
      listContainer.appendChild(empty);
      return;
    }

    items.forEach((msg) => {
      const isSelected = msg.id === selectedId;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = [
        'w-full rounded-xl border p-4 text-left transition-all cursor-pointer',
        isSelected
          ? 'border-accent bg-accent-soft/60 shadow-xs'
          : 'border-line bg-surface hover:border-line-strong hover:bg-subtle/40',
      ].join(' ');

      const topRow = document.createElement('div');
      topRow.className = 'flex items-center justify-between gap-2';

      const senderWrap = document.createElement('div');
      senderWrap.className = 'flex min-w-0 items-center gap-2';

      if (msg.status === 'new') {
        const dot = document.createElement('span');
        dot.className = 'h-2 w-2 shrink-0 rounded-full bg-accent';
        dot.setAttribute('aria-label', 'Unread');
        senderWrap.appendChild(dot);
      }

      const nameEl = document.createElement('span');
      nameEl.className = 'truncate font-display text-sm font-bold text-ink';
      nameEl.textContent = msg.name;
      senderWrap.appendChild(nameEl);

      const timeEl = document.createElement('span');
      timeEl.className = 'shrink-0 font-mono text-[11px] text-ink-muted';
      timeEl.textContent = formatRelative(msg.created_at);

      topRow.append(senderWrap, timeEl);

      const metaRow = document.createElement('div');
      metaRow.className = 'mt-1.5 flex items-center justify-between gap-2';

      const topicEl = document.createElement('span');
      topicEl.className = 'truncate text-xs font-medium text-accent';
      topicEl.textContent = msg.topic;

      const statusEl = document.createElement('span');
      statusEl.className = `shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold badge-status-${msg.status}`;
      statusEl.textContent = STATUS_LABELS[msg.status];

      metaRow.append(topicEl, statusEl);

      const snippet = document.createElement('p');
      snippet.className = 'mt-2 line-clamp-2 text-xs leading-relaxed text-ink-secondary';
      snippet.textContent = msg.message;

      btn.append(topRow, metaRow, snippet);
      btn.addEventListener('click', () => {
        selectedId = msg.id;
        renderList();
        renderDetail();
        if (window.innerWidth < 1024 && detailContent) {
          detailContent.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });

      listContainer.appendChild(btn);
    });
  }

  function renderVisitsChart(dayBuckets: { key: string; label: string; count: number }[]): void {
    if (!visitsChartContainer) return;
    visitsChartContainer.textContent = '';

    const maxCount = Math.max(1, ...dayBuckets.map((d) => d.count));
    if (visitsChartPeak) {
      const realMax = Math.max(0, ...dayBuckets.map((d) => d.count));
      visitsChartPeak.textContent = `Peak: ${realMax}/day`;
    }

    const svgNS = 'http://www.w3.org/2000/svg';
    const width = 700;
    const height = 180;
    const padTop = 24;
    const padBottom = 32;
    const plotHeight = height - padTop - padBottom;
    const slotWidth = width / dayBuckets.length;
    const barWidth = Math.min(28, slotWidth * 0.56);

    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Daily site visits over the last 14 days');
    svg.setAttribute('class', 'h-44 w-full min-w-[32rem]');

    // Baseline
    const baseLine = document.createElementNS(svgNS, 'line');
    baseLine.setAttribute('x1', '0');
    baseLine.setAttribute('x2', String(width));
    baseLine.setAttribute('y1', String(padTop + plotHeight));
    baseLine.setAttribute('y2', String(padTop + plotHeight));
    baseLine.setAttribute('stroke', 'currentColor');
    baseLine.setAttribute('stroke-opacity', '0.18');
    svg.appendChild(baseLine);

    dayBuckets.forEach((day, idx) => {
      const cx = idx * slotWidth + slotWidth / 2;
      const barHeight = day.count > 0 ? Math.max(6, (day.count / maxCount) * plotHeight) : 3;
      const y = padTop + plotHeight - barHeight;

      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', String(cx - barWidth / 2));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', String(barWidth));
      rect.setAttribute('height', String(barHeight));
      rect.setAttribute('rx', '5');
      rect.setAttribute('class', day.count > 0 ? 'fill-accent' : 'fill-line');

      const title = document.createElementNS(svgNS, 'title');
      title.textContent = `${day.label}: ${day.count} ${day.count === 1 ? 'visit' : 'visits'}`;
      rect.appendChild(title);
      svg.appendChild(rect);

      if (day.count > 0) {
        const countText = document.createElementNS(svgNS, 'text');
        countText.setAttribute('x', String(cx));
        countText.setAttribute('y', String(y - 6));
        countText.setAttribute('text-anchor', 'middle');
        countText.setAttribute('class', 'fill-ink font-mono text-[11px] font-semibold');
        countText.textContent = String(day.count);
        svg.appendChild(countText);
      }

      // Show every 2nd date label plus the last day so labels stay crisp
      if (idx % 2 === 1 || idx === dayBuckets.length - 1) {
        const label = document.createElementNS(svgNS, 'text');
        label.setAttribute('x', String(cx));
        label.setAttribute('y', String(height - 8));
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('class', 'fill-ink-muted font-mono text-[10px]');
        label.textContent = day.label;
        svg.appendChild(label);
      }
    });

    visitsChartContainer.appendChild(svg);
  }

  function renderVisitsAnalytics(): void {
    const total = visits.length;
    const uniqueCount = new Set(visits.map((v) => v.visitor_id)).size;

    const now = new Date();
    const todayKey = localDayKey(now);
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    let todayCount = 0;
    let weekCount = 0;
    const pageCounts = new Map<string, number>();
    const refCounts = new Map<string, number>();
    const countryCounts = new Map<string, number>();
    const locationCounts = new Map<string, { label: string; code: string; count: number }>();
    const deviceCounts: Record<DeviceType, number> = { desktop: 0, mobile: 0, tablet: 0 };
    const dayCounts = new Map<string, number>();

    visits.forEach((v) => {
      const dt = new Date(v.created_at);
      if (!Number.isNaN(dt.getTime())) {
        const key = localDayKey(dt);
        dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
        if (key === todayKey) todayCount += 1;
        if (dt.getTime() >= sevenDaysAgo) weekCount += 1;
      }

      pageCounts.set(v.page_path, (pageCounts.get(v.page_path) ?? 0) + 1);
      const ref = v.referrer || 'Direct';
      refCounts.set(ref, (refCounts.get(ref) ?? 0) + 1);
      if (v.device_type in deviceCounts) {
        deviceCounts[v.device_type] += 1;
      }

      const cleanCountry = (v.country || '').trim();
      if (cleanCountry && cleanCountry.toLowerCase() !== 'unknown') {
        countryCounts.set(cleanCountry, (countryCounts.get(cleanCountry) ?? 0) + 1);
      }

      const locLabel = formatLocation(v.city, v.country);
      const existing = locationCounts.get(locLabel);
      if (existing) {
        existing.count += 1;
      } else {
        locationCounts.set(locLabel, {
          label: locLabel,
          code: (v.country_code || '').trim().toUpperCase(),
          count: 1,
        });
      }
    });

    const uniqueCountries = countryCounts.size;

    // Update top strip, tab badge, and KPI cards
    if (tabVisitorsBadge) tabVisitorsBadge.textContent = String(total);
    if (summaryTotalVisits) summaryTotalVisits.textContent = String(total);
    if (summaryUniqueVisitors) summaryUniqueVisitors.textContent = String(uniqueCount);
    if (summaryTodayVisits) summaryTodayVisits.textContent = String(todayCount);
    if (summaryCountriesCount) summaryCountriesCount.textContent = String(uniqueCountries);
    if (visitsCountriesBadge) {
      visitsCountriesBadge.textContent = `${uniqueCountries} ${uniqueCountries === 1 ? 'country' : 'countries'}`;
    }
    if (visitsKpiTotal) visitsKpiTotal.textContent = String(total);
    if (visitsKpiUnique) visitsKpiUnique.textContent = String(uniqueCount);
    if (visitsKpiToday) visitsKpiToday.textContent = String(todayCount);
    if (visitsKpiWeek) visitsKpiWeek.textContent = String(weekCount);

    // 14-day buckets
    const buckets: { key: string; label: string; count: number }[] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = localDayKey(d);
      const label = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(d);
      buckets.push({ key, label, count: dayCounts.get(key) ?? 0 });
    }
    renderVisitsChart(buckets);

    // Country pills summary
    if (visitsCountryPills) {
      visitsCountryPills.textContent = '';
      const sortedCountries = Array.from(countryCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);
      sortedCountries.forEach(([countryName, count]) => {
        const pill = document.createElement('span');
        pill.className = 'inline-flex items-center gap-1.5 rounded-lg border border-line bg-page px-2.5 py-1 text-xs font-medium text-ink';
        const nameSpan = document.createElement('span');
        nameSpan.textContent = countryName;
        const countSpan = document.createElement('span');
        countSpan.className = 'font-mono text-[11px] font-semibold text-accent';
        countSpan.textContent = String(count);
        pill.append(nameSpan, countSpan);
        visitsCountryPills.appendChild(pill);
      });
    }

    // Top locations (City, Country)
    if (visitsTopLocations) {
      visitsTopLocations.textContent = '';
      const sortedLocations = Array.from(locationCounts.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 8);

      if (sortedLocations.length === 0) {
        const li = document.createElement('li');
        li.className = 'text-xs text-ink-muted';
        li.textContent = 'No visitor locations recorded yet.';
        visitsTopLocations.appendChild(li);
      } else {
        const maxVal = sortedLocations[0].count;
        sortedLocations.forEach((loc) => {
          const li = document.createElement('li');
          li.className = 'space-y-1.5';

          const row = document.createElement('div');
          row.className = 'flex items-center justify-between gap-2 text-xs';

          const leftWrap = document.createElement('div');
          leftWrap.className = 'flex min-w-0 items-center gap-2';

          if (loc.code) {
            const codeBadge = document.createElement('span');
            codeBadge.className = 'shrink-0 rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink-secondary';
            codeBadge.textContent = loc.code;
            leftWrap.appendChild(codeBadge);
          }

          const labelEl = document.createElement('span');
          labelEl.className = 'truncate font-medium text-ink';
          labelEl.textContent = loc.label;
          leftWrap.appendChild(labelEl);

          const countEl = document.createElement('span');
          countEl.className = 'shrink-0 font-mono font-semibold text-accent';
          countEl.textContent = `${loc.count} (${Math.round((loc.count / total) * 100)}%)`;

          const progress = document.createElement('progress');
          progress.className = 'admin-progress';
          progress.max = maxVal;
          progress.value = loc.count;

          row.append(leftWrap, countEl);
          li.append(row, progress);
          visitsTopLocations.appendChild(li);
        });
      }
    }

    // Top pages
    if (visitsTopPages) {
      visitsTopPages.textContent = '';
      const sortedPages = Array.from(pageCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);

      if (sortedPages.length === 0) {
        const li = document.createElement('li');
        li.className = 'text-xs text-ink-muted';
        li.textContent = 'No page views recorded yet.';
        visitsTopPages.appendChild(li);
      } else {
        const maxVal = sortedPages[0][1];
        sortedPages.forEach(([path, count]) => {
          const li = document.createElement('li');
          li.className = 'space-y-1.5';

          const row = document.createElement('div');
          row.className = 'flex items-center justify-between gap-2 text-xs';

          const labelEl = document.createElement('span');
          labelEl.className = 'truncate font-medium text-ink';
          labelEl.textContent = PAGE_LABELS[path] ?? path;

          const countEl = document.createElement('span');
          countEl.className = 'shrink-0 font-mono font-semibold text-accent';
          countEl.textContent = `${count} (${Math.round((count / total) * 100)}%)`;

          const progress = document.createElement('progress');
          progress.className = 'admin-progress';
          progress.max = maxVal;
          progress.value = count;

          row.append(labelEl, countEl);
          li.append(row, progress);
          visitsTopPages.appendChild(li);
        });
      }
    }

    // Top referrers
    if (visitsTopReferrers) {
      visitsTopReferrers.textContent = '';
      const sortedRefs = Array.from(refCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6);

      if (sortedRefs.length === 0) {
        const li = document.createElement('li');
        li.className = 'text-xs text-ink-muted';
        li.textContent = 'No traffic sources recorded yet.';
        visitsTopReferrers.appendChild(li);
      } else {
        const maxVal = sortedRefs[0][1];
        sortedRefs.forEach(([source, count]) => {
          const li = document.createElement('li');
          li.className = 'space-y-1';

          const row = document.createElement('div');
          row.className = 'flex items-center justify-between gap-2 text-xs';

          const labelEl = document.createElement('span');
          labelEl.className = 'truncate font-medium text-ink';
          labelEl.textContent = source;

          const countEl = document.createElement('span');
          countEl.className = 'shrink-0 font-mono text-ink-secondary';
          countEl.textContent = String(count);

          const progress = document.createElement('progress');
          progress.className = 'admin-progress';
          progress.max = maxVal;
          progress.value = count;

          row.append(labelEl, countEl);
          li.append(row, progress);
          visitsTopReferrers.appendChild(li);
        });
      }
    }

    // Devices
    if (visitsDevices) {
      visitsDevices.textContent = '';
      (['desktop', 'mobile', 'tablet'] as DeviceType[]).forEach((dev) => {
        const count = deviceCounts[dev];
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;

        const box = document.createElement('div');
        box.className = 'rounded-xl border border-line bg-page p-3 text-center';

        const lbl = document.createElement('p');
        lbl.className = 'font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted';
        lbl.textContent = dev;

        const val = document.createElement('p');
        val.className = 'mt-1 font-display text-xl font-extrabold text-ink';
        val.textContent = `${pct}%`;

        const sub = document.createElement('p');
        sub.className = 'text-[11px] text-ink-secondary';
        sub.textContent = `${count} ${count === 1 ? 'view' : 'views'}`;

        box.append(lbl, val, sub);
        visitsDevices.appendChild(box);
      });
    }

    // Recent visits table
    if (visitsRecentBody) {
      visitsRecentBody.textContent = '';
      const recent = visits.slice(0, 20);
      if (visitsRecentCount) visitsRecentCount.textContent = `${recent.length} shown`;

      if (recent.length === 0) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 5;
        td.className = 'py-6 text-center text-xs text-ink-muted';
        td.textContent = 'No visits recorded yet. Open your live portfolio pages to record your first visit.';
        tr.appendChild(td);
        visitsRecentBody.appendChild(tr);
      } else {
        recent.forEach((v) => {
          const tr = document.createElement('tr');

          const tdPage = document.createElement('td');
          tdPage.className = 'py-2.5 pr-4 font-medium text-ink';
          tdPage.textContent = PAGE_LABELS[v.page_path] ?? v.page_path;

          const tdLocation = document.createElement('td');
          tdLocation.className = 'py-2.5 pr-4 text-ink-secondary';
          const locText = formatLocation(v.city, v.country);
          if (v.country_code && locText !== 'Unknown') {
            const wrap = document.createElement('span');
            wrap.className = 'inline-flex items-center gap-1.5';
            const code = document.createElement('span');
            code.className = 'rounded bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-bold text-ink-secondary';
            code.textContent = v.country_code.toUpperCase();
            const txt = document.createElement('span');
            txt.textContent = locText;
            wrap.append(code, txt);
            tdLocation.appendChild(wrap);
          } else {
            tdLocation.textContent = locText;
          }

          const tdRef = document.createElement('td');
          tdRef.className = 'py-2.5 pr-4 text-ink-secondary';
          tdRef.textContent = v.referrer || 'Direct';

          const tdDevice = document.createElement('td');
          tdDevice.className = 'py-2.5 pr-4';
          const pill = document.createElement('span');
          pill.className = 'rounded-md bg-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-ink-secondary';
          pill.textContent = v.device_type;
          tdDevice.appendChild(pill);

          const tdTime = document.createElement('td');
          tdTime.className = 'py-2.5 text-right font-mono text-xs text-ink-muted';
          tdTime.title = formatDateTime(v.created_at);
          tdTime.textContent = formatRelative(v.created_at);

          tr.append(tdPage, tdLocation, tdRef, tdDevice, tdTime);
          visitsRecentBody.appendChild(tr);
        });
      }
    }
  }

  async function loadMessages(): Promise<void> {
    if (refreshBtn) refreshBtn.setAttribute('disabled', 'true');
    showBannerEl(inboxBanner, '');

    const { data, error } = await supabase
      .from(tableName)
      .select('id, name, email, topic, message, status, admin_notes, created_at, updated_at')
      .order('created_at', { ascending: false });

    if (refreshBtn) refreshBtn.removeAttribute('disabled');

    if (error) {
      const hint =
        error.code === '42501' || error.message.toLowerCase().includes('permission')
          ? 'Access denied. Make sure you ran supabase/admin_access.sql and that your email is listed in public.admin_emails.'
          : error.message;
      showBannerEl(inboxBanner, `Could not load messages: ${hint}`, true);
      return;
    }

    messages = (data ?? []) as ContactMessage[];
    if (selectedId === null || !messages.some((m) => m.id === selectedId)) {
      selectedId = messages[0]?.id ?? null;
    }

    updateKpis();
    updateFilterButtonsUI();
    renderList();
    renderDetail();
  }

  async function loadVisits(): Promise<void> {
    if (visitsRefreshBtn) visitsRefreshBtn.setAttribute('disabled', 'true');
    showBannerEl(visitsBanner, '');

    const { data, error } = await supabase
      .from(visitsTableName)
      .select('id, visitor_id, page_path, referrer, device_type, country, city, country_code, created_at')
      .order('created_at', { ascending: false })
      .limit(5000);

    if (visitsRefreshBtn) visitsRefreshBtn.removeAttribute('disabled');

    if (error) {
      const msgLower = error.message.toLowerCase();
      const hint =
        msgLower.includes('country') || msgLower.includes('city') || error.code === '42703'
          ? 'Run the updated supabase/site_visits.sql script in your Supabase SQL Editor to add the country and city columns, then click Refresh.'
          : msgLower.includes('site_visits') || error.code === '42P01' || error.code === 'PGRST205'
            ? 'The site_visits table is not set up yet. Run supabase/site_visits.sql in your Supabase SQL Editor, then click Refresh.'
            : error.code === '42501'
              ? 'Permission denied on site_visits. Run supabase/site_visits.sql in your Supabase SQL Editor.'
              : error.message;
      showBannerEl(visitsBanner, hint, true);
      visits = [];
      renderVisitsAnalytics();
      return;
    }

    visits = (data ?? []) as SiteVisit[];
    renderVisitsAnalytics();
  }

  function renderEventsAnalytics(): void {
    const total = events.length;
    if (eventsTotalBadge) {
      eventsTotalBadge.textContent = `${total} ${total === 1 ? 'action' : 'actions'}`;
    }
    if (!eventsBreakdown) return;
    eventsBreakdown.textContent = '';

    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const totals = new Map<EventName, number>();
    const weekTotals = new Map<EventName, number>();
    events.forEach((ev) => {
      totals.set(ev.event_name, (totals.get(ev.event_name) ?? 0) + 1);
      const ts = new Date(ev.created_at).getTime();
      if (!Number.isNaN(ts) && ts >= weekAgo) {
        weekTotals.set(ev.event_name, (weekTotals.get(ev.event_name) ?? 0) + 1);
      }
    });

    const maxVal = Math.max(1, ...EVENT_ORDER.map((item) => totals.get(item.name) ?? 0));
    EVENT_ORDER.forEach((item) => {
      const count = totals.get(item.name) ?? 0;
      const weekCount = weekTotals.get(item.name) ?? 0;

      const card = document.createElement('div');
      card.className = 'rounded-xl border border-line bg-page p-3.5 space-y-2';

      const topRow = document.createElement('div');
      topRow.className = 'flex items-baseline justify-between gap-2';

      const labelEl = document.createElement('span');
      labelEl.className = 'truncate text-xs font-semibold text-ink-secondary';
      labelEl.textContent = item.label;

      const valEl = document.createElement('span');
      valEl.className = 'shrink-0 font-display text-xl font-extrabold text-ink';
      valEl.textContent = String(count);

      topRow.append(labelEl, valEl);

      const progress = document.createElement('progress');
      progress.className = 'admin-progress';
      progress.max = maxVal;
      progress.value = count;

      const subEl = document.createElement('p');
      subEl.className = 'font-mono text-[11px] text-ink-muted';
      subEl.textContent = `${weekCount} in last 7 days`;

      card.append(topRow, progress, subEl);
      eventsBreakdown.appendChild(card);
    });
  }

  async function loadEvents(): Promise<void> {
    if (eventsSetupNote) {
      eventsSetupNote.classList.add('hidden');
      eventsSetupNote.textContent = '';
    }

    const { data, error } = await supabase
      .from(eventsTableName)
      .select('id, visitor_id, event_name, page_path, label, device_type, created_at')
      .order('created_at', { ascending: false })
      .limit(5000);

    if (error) {
      const msgLower = error.message.toLowerCase();
      if (eventsSetupNote) {
        eventsSetupNote.textContent =
          msgLower.includes('site_events') || error.code === '42P01' || error.code === 'PGRST205'
            ? 'Run supabase/site_events.sql in your Supabase SQL Editor to enable engagement tracking, then click Refresh.'
            : `Could not load engagement events: ${error.message}`;
        eventsSetupNote.classList.remove('hidden');
      }
      events = [];
      renderEventsAnalytics();
      return;
    }

    events = (data ?? []) as SiteEvent[];
    renderEventsAnalytics();
  }

  async function updateMessageStatus(nextStatus: MessageStatus): Promise<void> {
    if (selectedId === null) return;
    const id = selectedId;

    const { error } = await supabase
      .from(tableName)
      .update({ status: nextStatus })
      .eq('id', id);

    if (error) {
      showBannerEl(inboxBanner, `Failed to update status: ${error.message}`, true);
      return;
    }

    messages = messages.map((m) => (m.id === id ? { ...m, status: nextStatus } : m));
    updateKpis();
    renderList();
    renderDetail();
    showBannerEl(inboxBanner, `Marked message as ${STATUS_LABELS[nextStatus]}.`);
  }

  async function saveAdminNotes(): Promise<void> {
    if (selectedId === null || !detailNotesInput || !detailSaveNotesBtn) return;
    const id = selectedId;
    const notes = detailNotesInput.value.trim();

    detailSaveNotesBtn.setAttribute('disabled', 'true');
    if (detailNotesFeedback) detailNotesFeedback.textContent = 'Saving...';

    const { error } = await supabase
      .from(tableName)
      .update({ admin_notes: notes })
      .eq('id', id);

    detailSaveNotesBtn.removeAttribute('disabled');

    if (error) {
      if (detailNotesFeedback) detailNotesFeedback.textContent = 'Could not save notes.';
      showBannerEl(inboxBanner, `Failed to save notes: ${error.message}`, true);
      return;
    }

    messages = messages.map((m) => (m.id === id ? { ...m, admin_notes: notes } : m));
    if (detailNotesFeedback) detailNotesFeedback.textContent = 'Saved.';
  }

  async function deleteSelectedMessage(): Promise<void> {
    if (selectedId === null) return;
    const id = selectedId;

    const { error } = await supabase.from(tableName).delete().eq('id', id);
    if (error) {
      showBannerEl(inboxBanner, `Could not delete message: ${error.message}`, true);
      return;
    }

    messages = messages.filter((m) => m.id !== id);
    selectedId = getFilteredMessages()[0]?.id ?? messages[0]?.id ?? null;
    updateKpis();
    renderList();
    renderDetail();
    showBannerEl(inboxBanner, 'Message deleted.');
  }

  function downloadCsv(filename: string, header: string[], rows: (string | number | null | undefined)[][]): void {
    const lines = [header.join(','), ...rows.map((r) => r.map(escapeCsvCell).join(','))];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function exportMessagesCsv(): void {
    const rows = getFilteredMessages();
    if (rows.length === 0) {
      showBannerEl(inboxBanner, 'No messages to export for the current filter.', true);
      return;
    }
    downloadCsv(
      `contact-messages-${new Date().toISOString().slice(0, 10)}.csv`,
      ['id', 'created_at', 'status', 'name', 'email', 'topic', 'message', 'admin_notes'],
      rows.map((r) => [r.id, r.created_at, r.status, r.name, r.email, r.topic, r.message, r.admin_notes])
    );
    showBannerEl(inboxBanner, `Exported ${rows.length} ${rows.length === 1 ? 'message' : 'messages'} to CSV.`);
  }

  function exportVisitsCsv(): void {
    if (visits.length === 0) {
      showBannerEl(visitsBanner, 'No visits recorded yet to export.', true);
      return;
    }
    downloadCsv(
      `site-visits-${new Date().toISOString().slice(0, 10)}.csv`,
      ['id', 'created_at', 'page_path', 'country', 'city', 'country_code', 'referrer', 'device_type', 'visitor_id'],
      visits.map((v) => [
        v.id,
        v.created_at,
        v.page_path,
        v.country || 'Unknown',
        v.city || 'Unknown',
        v.country_code || '',
        v.referrer,
        v.device_type,
        v.visitor_id,
      ])
    );
    showBannerEl(visitsBanner, `Exported ${visits.length} ${visits.length === 1 ? 'visit' : 'visits'} to CSV.`);
  }

  function exportEventsCsv(): void {
    if (events.length === 0) {
      showBannerEl(visitsBanner, 'No engagement events recorded yet to export.', true);
      return;
    }
    downloadCsv(
      `site-events-${new Date().toISOString().slice(0, 10)}.csv`,
      ['id', 'created_at', 'event_name', 'page_path', 'label', 'device_type', 'visitor_id'],
      events.map((ev) => [
        ev.id,
        ev.created_at,
        ev.event_name,
        ev.page_path,
        ev.label,
        ev.device_type,
        ev.visitor_id,
      ])
    );
    showBannerEl(visitsBanner, `Exported ${events.length} ${events.length === 1 ? 'event' : 'events'} to CSV.`);
  }

  // Event wiring: Login
  loginForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (loginError) loginError.classList.add('hidden');
    if (loginInfo) loginInfo.classList.add('hidden');

    const formData = new FormData(loginForm);
    const email = String(formData.get('email') || '').trim();
    const password = String(formData.get('password') || '');

    if (!email || !password) {
      if (loginError) {
        loginError.textContent = 'Enter both your email address and password.';
        loginError.classList.remove('hidden');
      }
      return;
    }

    loginBtn?.setAttribute('disabled', 'true');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    loginBtn?.removeAttribute('disabled');

    if (error) {
      if (loginError) {
        loginError.textContent = error.message;
        loginError.classList.remove('hidden');
      }
      return;
    }

    loginForm.reset();
  });

  // Event wiring: Forgot / Set password via email link
  forgotBtn?.addEventListener('click', async () => {
    if (loginError) loginError.classList.add('hidden');
    if (loginInfo) loginInfo.classList.add('hidden');

    const email = (loginEmailInput?.value || '').trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      if (loginError) {
        loginError.textContent = 'Enter your admin email address above first, then click "Forgot / set password?".';
        loginError.classList.remove('hidden');
      }
      loginEmailInput?.focus();
      return;
    }

    forgotBtn.setAttribute('disabled', 'true');
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/admin`,
    });
    forgotBtn.removeAttribute('disabled');

    if (error) {
      if (loginError) {
        loginError.textContent = error.message;
        loginError.classList.remove('hidden');
      }
      return;
    }

    if (loginInfo) {
      loginInfo.textContent = `Password setup link sent to ${email}. Check your inbox and spam folder.`;
      loginInfo.classList.remove('hidden');
    }
  });

  // Event wiring: Set password after clicking invite or reset link
  setPasswordForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (setPasswordError) setPasswordError.classList.add('hidden');

    const formData = new FormData(setPasswordForm);
    const password = String(formData.get('password') || '');
    const confirm = String(formData.get('confirm') || '');

    if (password.length < 8) {
      if (setPasswordError) {
        setPasswordError.textContent = 'Password must be at least 8 characters long.';
        setPasswordError.classList.remove('hidden');
      }
      return;
    }

    if (password !== confirm) {
      if (setPasswordError) {
        setPasswordError.textContent = 'Passwords do not match.';
        setPasswordError.classList.remove('hidden');
      }
      return;
    }

    setPasswordBtn?.setAttribute('disabled', 'true');
    const { data, error } = await supabase.auth.updateUser({ password });
    setPasswordBtn?.removeAttribute('disabled');

    if (error) {
      if (setPasswordError) {
        setPasswordError.textContent = error.message;
        setPasswordError.classList.remove('hidden');
      }
      return;
    }

    needsPasswordSetup = false;
    setPasswordForm.reset();
    if (window.location.hash || window.location.search) {
      window.history.replaceState(null, '', '/admin');
    }

    const { data: sessionData } = await supabase.auth.getSession();
    setAuthUI(sessionData.session);
    if (data.user) {
      await Promise.all([loadMessages(), loadVisits(), testimonialsCtrl.load()]);
      showBannerEl(inboxBanner, 'Password saved! You can now sign in anytime with your email and password.');
    }
  });

  // Event wiring: Change password inside Site Tools
  changePasswordForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    showBannerEl(changePasswordStatus, '');

    const formData = new FormData(changePasswordForm);
    const password = String(formData.get('password') || '');
    const confirm = String(formData.get('confirm') || '');

    if (password.length < 8) {
      showBannerEl(changePasswordStatus, 'Password must be at least 8 characters long.', true);
      return;
    }
    if (password !== confirm) {
      showBannerEl(changePasswordStatus, 'Passwords do not match.', true);
      return;
    }

    changePasswordBtn?.setAttribute('disabled', 'true');
    const { error } = await supabase.auth.updateUser({ password });
    changePasswordBtn?.removeAttribute('disabled');

    if (error) {
      showBannerEl(changePasswordStatus, `Could not update password: ${error.message}`, true);
      return;
    }

    changePasswordForm.reset();
    showBannerEl(changePasswordStatus, 'Password updated successfully.');
  });

  // Event wiring: Sign out
  signOutBtn?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    needsPasswordSetup = false;
    messages = [];
    visits = [];
    testimonialsCtrl.clear();
    selectedId = null;
    setAuthUI(null);
  });

  // Event wiring: Tabs
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.adminTab;
      if (target) activateTab(target);
    });
  });

  openVisitorsTabBtn?.addEventListener('click', () => {
    activateTab('visitors');
  });

  // Event wiring: Inbox filters, search, sort, refresh, export
  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = (btn.dataset.statusFilter as 'all' | MessageStatus) || 'all';
      updateFilterButtonsUI();
      const filtered = getFilteredMessages();
      if (!filtered.some((m) => m.id === selectedId)) {
        selectedId = filtered[0]?.id ?? null;
      }
      renderList();
      renderDetail();
    });
  });

  kpiFilterCards.forEach((card) => {
    card.addEventListener('click', () => {
      activeFilter = (card.dataset.kpiFilter as 'all' | MessageStatus) || 'all';
      updateFilterButtonsUI();
      const filtered = getFilteredMessages();
      if (!filtered.some((m) => m.id === selectedId)) {
        selectedId = filtered[0]?.id ?? null;
      }
      renderList();
      renderDetail();
    });
  });

  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderList();
  });

  sortSelect?.addEventListener('change', () => {
    sortOrder = sortSelect.value === 'oldest' ? 'oldest' : 'newest';
    renderList();
  });

  refreshBtn?.addEventListener('click', () => {
    void loadMessages();
  });

  exportBtn?.addEventListener('click', () => {
    exportMessagesCsv();
  });

  visitsRefreshBtn?.addEventListener('click', () => {
    void Promise.all([loadVisits(), loadEvents()]);
  });

  visitsExportBtn?.addEventListener('click', () => {
    exportVisitsCsv();
  });

  eventsExportBtn?.addEventListener('click', () => {
    exportEventsCsv();
  });

  // Event wiring: Message detail actions
  detailStatusBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.setStatus as MessageStatus | undefined;
      if (next) void updateMessageStatus(next);
    });
  });

  detailSaveNotesBtn?.addEventListener('click', () => {
    void saveAdminNotes();
  });

  detailCopyBtn?.addEventListener('click', async () => {
    const selected = messages.find((m) => m.id === selectedId);
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(selected.email);
      showBannerEl(inboxBanner, `Copied ${selected.email} to clipboard.`);
    } catch {
      showBannerEl(inboxBanner, 'Could not copy email address.', true);
    }
  });

  detailDeleteBtn?.addEventListener('click', () => {
    detailDeleteBtn.classList.add('hidden');
    detailDeleteConfirm?.classList.remove('hidden');
  });

  detailDeleteCancel?.addEventListener('click', () => {
    detailDeleteConfirm?.classList.add('hidden');
    detailDeleteBtn?.classList.remove('hidden');
  });

  detailDeleteYes?.addEventListener('click', () => {
    void deleteSelectedMessage();
  });

  // Initialize auth state (including token_hash links) and load workspace data when signed in
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      needsPasswordSetup = true;
    }
    setAuthUI(session);
    if (session?.user && !needsPasswordSetup) {
      void Promise.all([loadMessages(), loadVisits(), loadEvents(), testimonialsCtrl.load()]);
    }
  });

  async function bootstrapAuth(): Promise<void> {
    if (initialTokenHash && (initialFlowType === 'recovery' || initialFlowType === 'invite')) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: initialTokenHash,
        type: initialFlowType as 'recovery' | 'invite',
      });
      if (error && loginError) {
        needsPasswordSetup = false;
        loginError.textContent = `${error.message} — enter your email and click "Forgot / set password?" for a fresh link.`;
        loginError.classList.remove('hidden');
      }
    }

    const { data } = await supabase.auth.getSession();
    setAuthUI(data.session);
    if (data.session?.user && !needsPasswordSetup) {
      void Promise.all([loadMessages(), loadVisits(), loadEvents(), testimonialsCtrl.load()]);
    }
  }

  void bootstrapAuth();
}
