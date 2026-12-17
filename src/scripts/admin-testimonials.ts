import type { SupabaseClient } from '@supabase/supabase-js';

export type TestimonialStatus = 'pending' | 'approved' | 'hidden';

export interface TestimonialRecord {
  id: number;
  name: string;
  role: string;
  organization: string;
  relationship: string;
  rating: number;
  quote: string;
  status: TestimonialStatus;
  featured: boolean;
  display_order: number;
  created_at: string;
}

const STATUS_LABELS: Record<TestimonialStatus, string> = {
  pending: 'Pending',
  approved: 'Approved',
  hidden: 'Hidden',
};

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(date);
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface TestimonialsController {
  load: () => Promise<void>;
  clear: () => void;
}

export function createTestimonialsController(
  supabase: SupabaseClient,
  tableName: string
): TestimonialsController {
  const tabBadge = document.getElementById('tab-testimonials-badge');
  const kpiTotal = document.getElementById('t-kpi-total');
  const kpiPending = document.getElementById('t-kpi-pending');
  const kpiApproved = document.getElementById('t-kpi-approved');
  const kpiHidden = document.getElementById('t-kpi-hidden');

  const searchInput = document.getElementById('t-admin-search') as HTMLInputElement | null;
  const filterButtons = document.querySelectorAll<HTMLButtonElement>('[data-t-filter]');
  const kpiFilterCards = document.querySelectorAll<HTMLButtonElement>('[data-t-kpi-filter]');
  const addBtn = document.getElementById('t-admin-add-btn') as HTMLButtonElement | null;
  const refreshBtn = document.getElementById('t-admin-refresh-btn') as HTMLButtonElement | null;
  const exportBtn = document.getElementById('t-admin-export-btn') as HTMLButtonElement | null;
  const banner = document.getElementById('t-admin-banner');
  const listEl = document.getElementById('t-admin-list');
  const listCount = document.getElementById('t-admin-count');

  // Add / Edit modal elements
  const modal = document.getElementById('admin-testimonial-modal') as HTMLDialogElement | null;
  const modalTitle = document.getElementById('at-modal-title');
  const modalClose = document.getElementById('at-modal-close');
  const modalCancel = document.getElementById('at-modal-cancel');
  const modalForm = document.getElementById('at-modal-form') as HTMLFormElement | null;
  const modalId = document.getElementById('at-id') as HTMLInputElement | null;
  const modalName = document.getElementById('at-name') as HTMLInputElement | null;
  const modalRole = document.getElementById('at-role') as HTMLInputElement | null;
  const modalOrg = document.getElementById('at-org') as HTMLInputElement | null;
  const modalRel = document.getElementById('at-rel') as HTMLSelectElement | null;
  const modalRating = document.getElementById('at-rating') as HTMLSelectElement | null;
  const modalStatus = document.getElementById('at-status') as HTMLSelectElement | null;
  const modalOrder = document.getElementById('at-order') as HTMLInputElement | null;
  const modalFeatured = document.getElementById('at-featured') as HTMLInputElement | null;
  const modalQuote = document.getElementById('at-quote') as HTMLTextAreaElement | null;
  const modalError = document.getElementById('at-modal-error');
  const modalSaveBtn = document.getElementById('at-modal-save') as HTMLButtonElement | null;

  let records: TestimonialRecord[] = [];
  let activeFilter: 'all' | TestimonialStatus = 'all';
  let searchQuery = '';
  let confirmDeleteId: number | null = null;

  function showBanner(text: string, isError = false): void {
    if (!banner) return;
    if (!text) {
      banner.classList.add('hidden');
      return;
    }
    banner.textContent = text;
    banner.classList.remove(
      'hidden',
      'availability-pill',
      'border',
      'border-red-500/40',
      'bg-red-500/10',
      'text-red-600'
    );
    if (isError) {
      banner.classList.add('border', 'border-red-500/40', 'bg-red-500/10', 'text-red-600');
    } else {
      banner.classList.add('availability-pill');
    }
  }

  function updateKpis(): void {
    const total = records.length;
    const pending = records.filter((r) => r.status === 'pending').length;
    const approved = records.filter((r) => r.status === 'approved').length;
    const hidden = records.filter((r) => r.status === 'hidden').length;

    if (kpiTotal) kpiTotal.textContent = String(total);
    if (kpiPending) kpiPending.textContent = String(pending);
    if (kpiApproved) kpiApproved.textContent = String(approved);
    if (kpiHidden) kpiHidden.textContent = String(hidden);

    if (tabBadge) {
      tabBadge.textContent = String(pending);
      tabBadge.classList.toggle('hidden', pending === 0);
    }
  }

  function updateFilterUI(): void {
    filterButtons.forEach((btn) => {
      const val = btn.dataset.tFilter || 'all';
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

  function getFiltered(): TestimonialRecord[] {
    const q = searchQuery.trim().toLowerCase();
    const statusWeight: Record<TestimonialStatus, number> = {
      pending: 0,
      approved: 1,
      hidden: 2,
    };

    return records
      .filter((r) => {
        if (activeFilter !== 'all' && r.status !== activeFilter) return false;
        if (!q) return true;
        return (
          r.name.toLowerCase().includes(q) ||
          r.role.toLowerCase().includes(q) ||
          r.organization.toLowerCase().includes(q) ||
          r.relationship.toLowerCase().includes(q) ||
          r.quote.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (activeFilter === 'all' && statusWeight[a.status] !== statusWeight[b.status]) {
          return statusWeight[a.status] - statusWeight[b.status];
        }
        if (a.featured !== b.featured) return a.featured ? -1 : 1;
        if (a.display_order !== b.display_order) return a.display_order - b.display_order;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }

  function openEditor(existing?: TestimonialRecord): void {
    if (!modal || !modalForm) return;
    if (modalError) modalError.classList.add('hidden');

    if (existing) {
      if (modalTitle) modalTitle.textContent = 'Edit testimonial';
      if (modalId) modalId.value = String(existing.id);
      if (modalName) modalName.value = existing.name;
      if (modalRole) modalRole.value = existing.role;
      if (modalOrg) modalOrg.value = existing.organization || '';
      if (modalRel) modalRel.value = existing.relationship || 'Colleague';
      if (modalRating) modalRating.value = String(existing.rating || 5);
      if (modalStatus) modalStatus.value = existing.status;
      if (modalOrder) modalOrder.value = String(existing.display_order ?? 0);
      if (modalFeatured) modalFeatured.checked = Boolean(existing.featured);
      if (modalQuote) modalQuote.value = existing.quote;
    } else {
      modalForm.reset();
      if (modalTitle) modalTitle.textContent = 'Add testimonial';
      if (modalId) modalId.value = '';
      if (modalRating) modalRating.value = '5';
      if (modalStatus) modalStatus.value = 'approved';
      if (modalOrder) modalOrder.value = '0';
      if (modalFeatured) modalFeatured.checked = false;
    }

    modal.showModal();
  }

  async function patchRecord(id: number, patch: Partial<TestimonialRecord>, successMsg: string): Promise<void> {
    const { error } = await supabase.from(tableName).update(patch).eq('id', id);
    if (error) {
      showBanner(`Update failed: ${error.message}`, true);
      return;
    }
    records = records.map((r) => (r.id === id ? { ...r, ...patch } : r));
    updateKpis();
    renderList();
    showBanner(successMsg);
  }

  async function deleteRecord(id: number): Promise<void> {
    const { error } = await supabase.from(tableName).delete().eq('id', id);
    if (error) {
      showBanner(`Could not delete testimonial: ${error.message}`, true);
      return;
    }
    confirmDeleteId = null;
    records = records.filter((r) => r.id !== id);
    updateKpis();
    renderList();
    showBanner('Testimonial deleted.');
  }

  function makeActionBtn(label: string, classes: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${classes}`;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  function renderList(): void {
    if (!listEl) return;
    const items = getFiltered();
    if (listCount) {
      listCount.textContent = `${items.length} ${items.length === 1 ? 'testimonial' : 'testimonials'}`;
    }

    listEl.textContent = '';

    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'card-surface rounded-2xl border-dashed p-10 text-center';
      const title = document.createElement('p');
      title.className = 'text-sm font-bold text-ink';
      title.textContent = records.length === 0 ? 'No testimonials yet' : 'No matching testimonials';
      const sub = document.createElement('p');
      sub.className = 'mt-1 text-xs text-ink-secondary';
      sub.textContent =
        records.length === 0
          ? 'Visitor submissions from your portfolio will appear here for review, or click "Add testimonial" above.'
          : 'Try clearing your search or choosing a different status filter.';
      empty.append(title, sub);
      listEl.appendChild(empty);
      return;
    }

    items.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'card-surface rounded-2xl p-5 sm:p-6';

      // Top metadata row
      const top = document.createElement('div');
      top.className = 'flex flex-wrap items-center justify-between gap-2';

      const badges = document.createElement('div');
      badges.className = 'flex flex-wrap items-center gap-2';

      const statusBadge = document.createElement('span');
      statusBadge.className = `rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold badge-status-${item.status}`;
      statusBadge.textContent = STATUS_LABELS[item.status];
      badges.appendChild(statusBadge);

      if (item.featured) {
        const featBadge = document.createElement('span');
        featBadge.className = 'rounded-full bg-accent-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent';
        featBadge.textContent = '★ Featured';
        badges.appendChild(featBadge);
      }

      const ratingBadge = document.createElement('span');
      ratingBadge.className = 'rounded-md bg-subtle px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-400';
      ratingBadge.textContent = `${'★'.repeat(Math.min(5, Math.max(1, item.rating)))} ${item.rating}/5`;
      badges.appendChild(ratingBadge);

      if (item.relationship) {
        const relBadge = document.createElement('span');
        relBadge.className = 'rounded-md bg-page px-2 py-0.5 font-mono text-[11px] text-ink-muted border border-line';
        relBadge.textContent = item.relationship;
        badges.appendChild(relBadge);
      }

      const metaRight = document.createElement('span');
      metaRight.className = 'font-mono text-[11px] text-ink-muted';
      metaRight.textContent = `Order: ${item.display_order} · ${formatDate(item.created_at)}`;

      top.append(badges, metaRight);

      // Quote body
      const quoteEl = document.createElement('blockquote');
      quoteEl.className = 'mt-4 rounded-xl border border-line bg-page p-4 text-sm leading-relaxed text-ink';
      quoteEl.textContent = `“${item.quote}”`;

      // Author + action controls
      const footer = document.createElement('div');
      footer.className = 'mt-4 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between';

      const author = document.createElement('div');
      const nameEl = document.createElement('p');
      nameEl.className = 'font-display text-sm font-bold text-ink';
      nameEl.textContent = item.name;
      const roleEl = document.createElement('p');
      roleEl.className = 'text-xs text-ink-secondary';
      roleEl.textContent = item.organization ? `${item.role} · ${item.organization}` : item.role;
      author.append(nameEl, roleEl);

      const actions = document.createElement('div');
      actions.className = 'flex flex-wrap items-center gap-2';

      if (item.status !== 'approved') {
        actions.appendChild(
          makeActionBtn(
            'Approve & Publish',
            'border-accent bg-accent text-accent-contrast hover:bg-accent-hover',
            () => void patchRecord(item.id, { status: 'approved' }, `Approved and published testimonial from ${item.name}.`)
          )
        );
      } else {
        actions.appendChild(
          makeActionBtn(
            'Hide',
            'border-line-strong bg-page text-ink-secondary hover:border-accent hover:text-ink',
            () => void patchRecord(item.id, { status: 'hidden' }, `Hidden testimonial from ${item.name}.`)
          )
        );
      }

      if (item.status === 'hidden') {
        actions.appendChild(
          makeActionBtn(
            'Move to Pending',
            'border-line-strong bg-page text-ink-secondary hover:border-accent hover:text-ink',
            () => void patchRecord(item.id, { status: 'pending' }, `Moved testimonial from ${item.name} to Pending.`)
          )
        );
      }

      actions.appendChild(
        makeActionBtn(
          item.featured ? 'Unpin' : 'Feature',
          item.featured
            ? 'border-accent/50 bg-accent-soft text-accent'
            : 'border-line-strong bg-page text-ink-secondary hover:border-accent hover:text-ink',
          () =>
            void patchRecord(
              item.id,
              { featured: !item.featured },
              !item.featured ? `Pinned ${item.name} to the front of the carousel.` : `Unpinned ${item.name}.`
            )
        )
      );

      actions.appendChild(
        makeActionBtn(
          'Edit',
          'border-line-strong bg-surface text-ink hover:border-accent hover:bg-subtle',
          () => openEditor(item)
        )
      );

      if (confirmDeleteId === item.id) {
        actions.appendChild(
          makeActionBtn('Confirm delete', 'border-red-600 bg-red-600 text-white hover:bg-red-700', () => {
            void deleteRecord(item.id);
          })
        );
        actions.appendChild(
          makeActionBtn('Cancel', 'border-line-strong bg-page text-ink', () => {
            confirmDeleteId = null;
            renderList();
          })
        );
      } else {
        actions.appendChild(
          makeActionBtn(
            'Delete',
            'border-transparent bg-transparent text-ink-muted hover:bg-red-500/10 hover:text-red-600',
            () => {
              confirmDeleteId = item.id;
              renderList();
            }
          )
        );
      }

      footer.append(author, actions);
      card.append(top, quoteEl, footer);
      listEl.appendChild(card);
    });
  }

  async function load(): Promise<void> {
    refreshBtn?.setAttribute('disabled', 'true');
    showBanner('');

    const { data, error } = await supabase
      .from(tableName)
      .select('id, name, role, organization, relationship, rating, quote, status, featured, display_order, created_at')
      .order('created_at', { ascending: false });

    refreshBtn?.removeAttribute('disabled');

    if (error) {
      const lower = error.message.toLowerCase();
      const hint =
        lower.includes('testimonials') || error.code === '42P01' || error.code === 'PGRST205'
          ? 'The testimonials table is not set up yet. Run supabase/testimonials.sql in your Supabase SQL Editor, then click Refresh.'
          : error.code === '42501'
            ? 'Permission denied on testimonials. Run supabase/testimonials.sql and ensure your email is in public.admin_emails.'
            : error.message;
      showBanner(hint, true);
      records = [];
      updateKpis();
      renderList();
      return;
    }

    records = (data ?? []) as TestimonialRecord[];
    updateKpis();
    updateFilterUI();
    renderList();
  }

  function exportCsv(): void {
    const rows = getFiltered();
    if (rows.length === 0) {
      showBanner('No testimonials to export for the current filter.', true);
      return;
    }
    const header = ['id', 'created_at', 'status', 'featured', 'display_order', 'rating', 'name', 'role', 'organization', 'relationship', 'quote'];
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.created_at,
          r.status,
          r.featured,
          r.display_order,
          r.rating,
          r.name,
          r.role,
          r.organization,
          r.relationship,
          r.quote,
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `testimonials-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showBanner(`Exported ${rows.length} ${rows.length === 1 ? 'testimonial' : 'testimonials'} to CSV.`);
  }

  // Event listeners
  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = (btn.dataset.tFilter as 'all' | TestimonialStatus) || 'all';
      updateFilterUI();
      renderList();
    });
  });

  kpiFilterCards.forEach((card) => {
    card.addEventListener('click', () => {
      activeFilter = (card.dataset.tKpiFilter as 'all' | TestimonialStatus) || 'all';
      updateFilterUI();
      renderList();
    });
  });

  searchInput?.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderList();
  });

  addBtn?.addEventListener('click', () => openEditor());
  refreshBtn?.addEventListener('click', () => void load());
  exportBtn?.addEventListener('click', () => exportCsv());

  modalClose?.addEventListener('click', () => modal?.close());
  modalCancel?.addEventListener('click', () => modal?.close());
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) modal.close();
  });

  modalForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (modalError) modalError.classList.add('hidden');

    const editId = modalId?.value ? Number(modalId.value) : null;
    const payload = {
      name: (modalName?.value || '').trim(),
      role: (modalRole?.value || '').trim(),
      organization: (modalOrg?.value || '').trim(),
      relationship: (modalRel?.value || 'Colleague').trim(),
      rating: Math.min(5, Math.max(1, Number(modalRating?.value || '5'))),
      status: (modalStatus?.value || 'approved') as TestimonialStatus,
      display_order: Number.isFinite(Number(modalOrder?.value)) ? Math.round(Number(modalOrder?.value)) : 0,
      featured: Boolean(modalFeatured?.checked),
      quote: (modalQuote?.value || '').trim(),
    };

    if (payload.name.length < 2 || payload.role.length < 2) {
      if (modalError) {
        modalError.textContent = 'Name and role must be at least 2 characters.';
        modalError.classList.remove('hidden');
      }
      return;
    }

    if (payload.quote.length < 15) {
      if (modalError) {
        modalError.textContent = 'Quote must be at least 15 characters.';
        modalError.classList.remove('hidden');
      }
      return;
    }

    modalSaveBtn?.setAttribute('disabled', 'true');

    if (editId) {
      const { error } = await supabase.from(tableName).update(payload).eq('id', editId);
      modalSaveBtn?.removeAttribute('disabled');
      if (error) {
        if (modalError) {
          modalError.textContent = error.message;
          modalError.classList.remove('hidden');
        }
        return;
      }
      records = records.map((r) => (r.id === editId ? { ...r, ...payload } : r));
      showBanner(`Updated testimonial from ${payload.name}.`);
    } else {
      const { data, error } = await supabase
        .from(tableName)
        .insert(payload)
        .select('id, name, role, organization, relationship, rating, quote, status, featured, display_order, created_at')
        .single();
      modalSaveBtn?.removeAttribute('disabled');
      if (error) {
        if (modalError) {
          modalError.textContent = error.message;
          modalError.classList.remove('hidden');
        }
        return;
      }
      if (data) {
        records = [data as TestimonialRecord, ...records];
      }
      showBanner(`Added testimonial from ${payload.name}.`);
    }

    modal?.close();
    updateKpis();
    renderList();
  });

  updateFilterUI();

  return {
    load,
    clear: () => {
      records = [];
      confirmDeleteId = null;
      updateKpis();
      renderList();
    },
  };
}
