import { useEffect, useState } from 'react';
import { Activity, ChevronLeft, ChevronRight, Clock3, Fingerprint, Monitor, Search, ShieldCheck, Users } from 'lucide-react';
import { ApiError, readTrackingRecords, type TrackingRecord, type TrackingTab } from '../../api';
import './VisitorTrackingView.css';

const tabs: Array<{ id: TrackingTab; label: string; icon: typeof Users }> = [
  { id: 'visitors', label: 'بازدیدکنندگان', icon: Fingerprint },
  { id: 'sessions', label: 'نشست‌ها', icon: Clock3 },
  { id: 'events', label: 'فعالیت‌ها', icon: Activity },
  { id: 'audit', label: 'حساب‌ها و امنیت', icon: ShieldCheck },
];

const date = (value: unknown) => {
  if (!value) return '—';
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? '—' : new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' }).format(parsed);
};
const text = (value: unknown) => value == null || value === '' ? '—' : String(value);
const duration = (value: unknown) => {
  const seconds = Math.max(0, Math.floor(Number(value ?? 0) / 1000));
  return seconds ? `${Math.floor(seconds / 60)} دقیقه و ${seconds % 60} ثانیه` : '—';
};
const id = (record: TrackingRecord, key: string) => text(record[key]);

export default function VisitorTrackingView({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [tab, setTab] = useState<TrackingTab>('visitors');
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: TrackingRecord[]; total: number; page: number; limit: number }>();
  const [error, setError] = useState('');
  const [revision, refresh] = useState(0);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  useEffect(() => {
    const controller = new AbortController();
    setData(undefined);
    setError('');
    readTrackingRecords(tab, token, page, search, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result);
    }).catch(reason => {
      if (controller.signal.aborted) return;
      if (reason instanceof ApiError && reason.status === 401) onExpired();
      else setError(reason instanceof ApiError && reason.status === 403
        ? 'دسترسی مشاهده سوابق فقط برای مدیر سامانه مجاز است.'
        : 'دریافت سوابق انجام نشد.');
    });
    return () => controller.abort();
  }, [tab, token, page, search, revision, onExpired]);

  function openVisitor(visitorId: string) {
    setDraft(visitorId);
    setSearch(visitorId);
    setPage(1);
    setTab('sessions');
  }

  const headings = tab === 'visitors'
    ? ['شناسه بازدیدکننده', 'نوع', 'شناسه عضو', 'اولین مشاهده', 'آخرین مشاهده']
    : tab === 'sessions'
      ? ['شناسه نشست', 'شناسه بازدیدکننده', 'نوع', 'شناسه عضو', 'شروع', 'پایان', 'زمان فعال', 'صفحات', 'دستگاه و مرورگر']
      : tab === 'events'
        ? ['زمان رویداد', 'رویداد', 'شناسه عضو', 'مسیر صفحه', 'جزئیات']
        : ['زمان', 'رویداد', 'نوع عامل', 'شناسه عامل', 'شناسه هدف', 'جزئیات'];

  function cells(record: TrackingRecord) {
    const device = record.device && typeof record.device === 'object' ? record.device as Record<string, unknown> : null;
    if (tab === 'visitors') return [
      <button type="button" className="tracking-id-link" onClick={() => openVisitor(id(record, 'visitorId'))}>{id(record, 'visitorId')}</button>,
      record.actorType === 'guest' ? 'مهمان' : 'عضو',
      id(record, 'memberId'), date(record.firstSeenAt), date(record.lastSeenAt),
    ];
    if (tab === 'sessions') return [
      id(record, '_id'), id(record, 'visitorId'), record.actorType === 'guest' ? 'مهمان' : 'عضو',
      id(record, 'memberId'), date(record.startedAt), date(record.endedAt),
      duration(record.activeDurationMs), text(record.pageViewsCount),
      device ? [device.device, device.browser, device.os].filter(Boolean).join(' · ') || '—' : '—',
    ];
    if (tab === 'events') {
      const properties = record.properties && typeof record.properties === 'object'
        ? record.properties as Record<string, unknown> : {};
      const eventLabels: Record<string, string> = {
        page_view: 'مشاهده صفحه',
        page_engagement: 'مدت حضور در صفحه',
        view_item: 'مشاهده کالا',
        view_category: 'مشاهده دسته‌بندی',
        view_cart: 'مشاهده سبد خرید',
        cart_add: 'افزودن کالا به سبد',
        cart_reduce: 'کاهش تعداد سبد',
        cart_remove: 'حذف کالا از سبد',
        cart_quantity_change: 'تغییر تعداد کالا',
        cart_clear: 'خالی کردن سبد',
      };
      const details: string[] = [];
      if (typeof record.durationMs === 'number' && record.durationMs > 0) {
        details.push('زمان حضور: ' + duration(record.durationMs));
      }
      if (typeof properties.productName === 'string') details.push('کالا: ' + properties.productName);
      else if (typeof properties.productId === 'string') details.push('شناسه کالا: ' + properties.productId);
      if (typeof properties.productCode === 'string') details.push('کد: ' + properties.productCode);
      if (typeof properties.unitId === 'string') details.push('واحد: ' + properties.unitId);
      if (typeof properties.quantity === 'number') details.push('تعداد: ' + properties.quantity.toLocaleString('fa-IR'));
      const otherProperties = Object.fromEntries(Object.entries(properties).filter(([key]) =>
        !['productName', 'productId', 'productCode', 'unitId', 'quantity'].includes(key)));
      if (Object.keys(otherProperties).length) details.push(JSON.stringify(otherProperties));
      const eventName = id(record, 'eventName');
      return [date(record.occurredAt), eventLabels[eventName] ?? eventName,
        id(record, 'memberId'), id(record, 'pagePath'), details.join(' · ') || '—'];
    }
    const metadata = record.metadata && typeof record.metadata === 'object' ? JSON.stringify(record.metadata) : '—';
    return [date(record.createdAt), id(record, 'eventName'), id(record, 'actorType'), id(record, 'actorId'), id(record, 'targetId'), metadata];
  }

  return (
    <main className="workspace tracking-workspace">
      <div className="page-heading">
        <div className="page-icon"><Activity size={25} /></div>
        <div><h1>ثبت و نگهداری سوابق بازدید</h1><p>Visitor ID، نشست‌ها، فعالیت مهمان و عضو، و لاگ ورود؛ بدون کمپین یا پردازش بازاریابی</p></div>
      </div>
      <section className="tracking-card">
        <div className="tracking-tabs" role="tablist" aria-label="نوع سوابق">
          {tabs.map(({ id: key, label, icon: Icon }) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key}
              className={tab === key ? 'active' : ''} onClick={() => { setTab(key); setPage(1); }}>
              <Icon size={16} />{label}
            </button>
          ))}
        </div>
        <form className="tracking-toolbar" onSubmit={event => { event.preventDefault(); setPage(1); setSearch(draft.trim()); }}>
          <label className="tracking-search"><Search size={17} />
            <input value={draft} onChange={event => setDraft(event.target.value)}
              placeholder="جستجو با Visitor ID، Session ID یا Member ID" maxLength={100} />
          </label>
          <button type="submit" className="tracking-search-button">جستجو</button>
          <button type="button" className="data-action-button data-action-secondary" onClick={() => { setDraft(''); setSearch(''); setPage(1); }}>پاک کردن</button>
          <span className="record-count">{data ? `${data.total.toLocaleString('fa-IR')} رکورد` : ''}</span>
        </form>
        <div className="tracking-privacy-note">
          <Monitor size={15} />
          برای مهمان‌ها نیز مسیر صفحات، زمان حضور و تغییرات سبد ثبت می‌شود؛ پس از ورود، سوابق قبلی به حساب همان عضو متصل می‌شود. بدون کمپین یا پردازش بازاریابی.
        </div>
        {error ? <div className="table-state" role="alert">{error}<button type="button" onClick={() => refresh(value => value + 1)}>تلاش دوباره</button></div>
          : !data ? <div className="table-state" role="status">در حال دریافت سوابق…</div>
          : !data.items.length ? <div className="table-state">رکوردی برای نمایش وجود ندارد.</div>
          : <div className="table-scroll tracking-table-wrap" tabIndex={0}>
            <table className="compact-table tracking-table">
              <thead><tr>{headings.map(heading => <th key={heading}>{heading}</th>)}</tr></thead>
              <tbody>{data.items.map((record, index) => <tr key={id(record, '_id') || id(record, 'eventId') || index}>
                {cells(record).map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}
              </tr>)}</tbody>
            </table>
          </div>}
        {pages > 1 && <nav className="pagination" aria-label="صفحه‌بندی سوابق">
          <button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)}><ChevronRight size={15} /> قبلی</button>
          <span>صفحه {page.toLocaleString('fa-IR')} از {pages.toLocaleString('fa-IR')}</span>
          <button type="button" disabled={page >= pages} onClick={() => setPage(value => value + 1)}>بعدی <ChevronLeft size={15} /></button>
        </nav>}
      </section>
    </main>
  );
}
