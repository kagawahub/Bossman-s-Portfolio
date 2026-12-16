import { createClient, type Session } from '@supabase/supabase-js';

type MessageStatus = 'new' | 'read' | 'replied' | 'archived';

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

const STATUS_LABELS: Record<MessageStatus, string> = {
  new: 'New',
  read: 'Read',
  replied: 'Replied',
  archived: 'Archived',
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

export function initAdminWorkspace(): void {
  const root = document.getElementById('admin-root');
  if (!root) return;

  const supabaseUrl = root.dataset.supabaseUrl || '';
  const supabaseKey = root.dataset.supabaseKey || '';
  const tableName = root.dataset.supabaseTable || 'contact_messages';

  const authLoading = document.getElementById('admin-auth-loading');
  const loginView = document.getElementById('admin-login-view');
  const dashboardView = document.getElementById('admin-dashboard-view');
  const loginForm = document.getElementById('admin-login-form') as HTMLFormElement | null;
  const loginError = document.getElementById('admin-login-error');
  const loginBtn = document.getElementById('admin-login-btn') as HTMLButtonElement | null;

  const userPill = document.getElementById('admin-user-pill');
  const userEmailEl = document.getElementById('admin-user-email');
  const signOutBtn = document.getElementById('admin-signout-btn');

  // Tabs
  const tabButtons = document.querySelectorAll<HTMLButtonElement>('[data-admin-tab]');
  const tabPanels = document.querySelectorAll<HTMLElement>('[data-admin-panel]');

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

  if (!supabaseUrl || !supabaseKey) {
    if (authLoading) authLoading.classList.add('hidden');
    if (loginView) loginView.classList.remove('hidden');
    if (loginError) {
      loginError.textContent = 'Supabase URL or publishable key is missing in site configuration.';
      loginError.classList.remove('hidden');
    }
    return;
  }

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  let messages: ContactMessage[] = [];
  let selectedId: number | null = null;
  let activeFilter: 'all' | MessageStatus = 'all';
  let searchQuery = '';
  let sortOrder: 'newest' | 'oldest' = 'newest';

  function showBanner(text: string, isError = false): void {
    if (!inboxBanner) return;
    if (!text) {
      inboxBanner.classList.add('hidden');
      return;
    }
    inboxBanner.textContent = text;
    inboxBanner.classList.remove(
      'hidden',
      'availability-pill',
      'border',
      'border-red-500/40',
      'bg-red-500/10',
      'text-red-600'
    );
    if (isError) {
      inboxBanner.classList.add('border', 'border-red-500/40', 'bg-red-500/10', 'text-red-600');
    } else {
      inboxBanner.classList.add('availability-pill');
    }
  }

  function setAuthUI(session: Session | null): void {
    if (authLoading) authLoading.classList.add('hidden');
    const signedIn = Boolean(session?.user);

    if (loginView) loginView.classList.toggle('hidden', signedIn);
    if (dashboardView) dashboardView.classList.toggle('hidden', !signedIn);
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

  async function loadMessages(): Promise<void> {
    if (refreshBtn) refreshBtn.setAttribute('disabled', 'true');
    showBanner('');

    const { data, error } = await supabase
      .from(tableName)
      .select('id, name, email, topic, message, status, admin_notes, created_at, updated_at')
      .order('created_at', { ascending: false });

    if (refreshBtn) refreshBtn.removeAttribute('disabled');

    if (error) {
      const hint =
        error.code === '42501' || error.message.toLowerCase().includes('permission')
          ? 'Access denied. Make sure you ran the updated supabase/contact_messages.sql script and signed in as ghowusuboss@gmail.com.'
          : error.message;
      showBanner(`Could not load messages: ${hint}`, true);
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

  async function updateMessageStatus(nextStatus: MessageStatus): Promise<void> {
    if (selectedId === null) return;
    const id = selectedId;

    const { error } = await supabase
      .from(tableName)
      .update({ status: nextStatus })
      .eq('id', id);

    if (error) {
      showBanner(`Failed to update status: ${error.message}`, true);
      return;
    }

    messages = messages.map((m) => (m.id === id ? { ...m, status: nextStatus } : m));
    updateKpis();
    renderList();
    renderDetail();
    showBanner(`Marked message as ${STATUS_LABELS[nextStatus]}.`);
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
      showBanner(`Failed to save notes: ${error.message}`, true);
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
      showBanner(`Could not delete message: ${error.message}`, true);
      return;
    }

    messages = messages.filter((m) => m.id !== id);
    selectedId = getFilteredMessages()[0]?.id ?? messages[0]?.id ?? null;
    updateKpis();
    renderList();
    renderDetail();
    showBanner('Message deleted.');
  }

  function exportCsv(): void {
    const rows = getFilteredMessages();
    if (rows.length === 0) {
      showBanner('No messages to export for the current filter.', true);
      return;
    }

    const header = ['id', 'created_at', 'status', 'name', 'email', 'topic', 'message', 'admin_notes'];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          escapeCsvCell(r.id),
          escapeCsvCell(r.created_at),
          escapeCsvCell(r.status),
          escapeCsvCell(r.name),
          escapeCsvCell(r.email),
          escapeCsvCell(r.topic),
          escapeCsvCell(r.message),
          escapeCsvCell(r.admin_notes),
        ].join(',')
      ),
    ];

    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `contact-messages-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showBanner(`Exported ${rows.length} ${rows.length === 1 ? 'message' : 'messages'} to CSV.`);
  }

  // Event wiring: Login
  loginForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (loginError) loginError.classList.add('hidden');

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

  // Event wiring: Sign out
  signOutBtn?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    messages = [];
    selectedId = null;
    setAuthUI(null);
  });

  // Event wiring: Tabs
  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.adminTab;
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
    });
  });

  // Event wiring: Filters, search, sort, refresh, export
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
    exportCsv();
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
      showBanner(`Copied ${selected.email} to clipboard.`);
    } catch {
      showBanner('Could not copy email address.', true);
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

  // Initialize auth state and react to sign-in / sign-out
  supabase.auth.onAuthStateChange((_event, session) => {
    setAuthUI(session);
    if (session?.user) {
      void loadMessages();
    }
  });

  void supabase.auth.getSession().then(({ data }) => {
    setAuthUI(data.session);
    if (data.session?.user) {
      void loadMessages();
    }
  });
}
