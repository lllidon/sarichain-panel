import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Building2, Check, ChevronLeft, ChevronRight, CircleAlert, Database, Download, FileText, RefreshCw, RotateCcw, X } from 'lucide-react';
import {
  ApiError, downloadBusinessApplicationDocument, readBusinessApplications, reviewBusinessApplication, retryBusinessApplicationProvisioning,
  type BusinessApplication, type BusinessApplicationStatus,
} from '../../api';

type FilterStatus = BusinessApplicationStatus | 'all';

const statusLabels: Record<BusinessApplicationStatus, string> = {
  submitted: 'ثبت‌شده',
  under_review: 'در حال بررسی',
  needs_information: 'نیازمند تکمیل اطلاعات',
  rejected: 'ردشده',
  provisioning: 'در حال ایجاد پایگاه داده',
  provisioning_failed: 'خطا در ایجاد پایگاه داده',
  active: 'فعال',
};

const companyTypeLabels: Record<string, string> = {
  individual: 'شخص حقیقی',
  company: 'شرکت',
  cooperative: 'تعاونی',
  other: 'سایر',
};

const salesChannelLabels: Record<string, string> = {
  retail: 'خرده‌فروشی',
  wholesale: 'عمده‌فروشی',
};

const documentLabels: Record<string, string> = {
  national_id: 'مدرک هویتی',
  nationalId: 'مدرک هویتی',
  ownerIdentity: 'کارت ملی صاحب کسب‌وکار / مدیرعامل',
  businessLicense: 'پروانه کسب / مجوز فعالیت',
  registrationNotice: 'آگهی تأسیس / مدرک ثبت',
  latestChanges: 'آخرین آگهی تغییرات',
  taxCertificate: 'گواهی مالیاتی',
  registration: 'آگهی ثبت',
  business_license: 'مجوز فعالیت',
  businessLicense: 'مجوز فعالیت',
  tax: 'مدرک مالیاتی',
  other: 'سایر مدارک',
};

const dateFormat = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' });
const numberFormat = new Intl.NumberFormat('fa-IR');

function dateLabel(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
}

function bytesLabel(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '—';
  if (value < 1024) return numberFormat.format(value) + ' بایت';
  if (value < 1024 * 1024) return numberFormat.format(Math.round(value / 1024)) + ' کیلوبایت';
  return (value / (1024 * 1024)).toLocaleString('fa-IR', { maximumFractionDigits: 1 }) + ' مگابایت';
}

function canReview(status: BusinessApplicationStatus) {
  return status === 'submitted' || status === 'under_review' || status === 'needs_information';
}

export default function BusinessApplicationsReview({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [items, setItems] = useState<BusinessApplication[]>([]);
  const [status, setStatus] = useState<FilterStatus>('all');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [busyDocument, setBusyDocument] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    readBusinessApplications(token, status, page, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setItems(result.items);
      setTotal(result.total);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else if (failure instanceof ApiError && failure.status === 403) setError('برای مدیریت مجوز کسب‌وکار، ورود با حساب مدیریت مرکزی لازم است.');
      else setError(failure instanceof ApiError && failure.message ? failure.message : 'دریافت درخواست‌های کسب‌وکار انجام نشد.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [token, status, page, revision, onExpired]);

  const totalPages = Math.max(1, Math.ceil(total / 25));
  const pendingCount = useMemo(() => items.filter(item => canReview(item.status)).length, [items]);

  async function decide(item: BusinessApplication, decision: 'approved' | 'rejected' | 'needs_information') {
    setBusy(item.id);
    setError('');
    try {
      await reviewBusinessApplication(token, item.id, decision, notes[item.id] || '');
      setRevision(value => value + 1);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error && failure.message ? failure.message : 'ثبت تصمیم انجام نشد.');
    } finally {
      setBusy('');
    }
  }

  async function retryProvisioning(item: BusinessApplication) {
    setBusy(item.id);
    setError('');
    try {
      await retryBusinessApplicationProvisioning(token, item.id);
      setRevision(value => value + 1);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error && failure.message ? failure.message : 'تلاش مجدد برای ایجاد پایگاه داده انجام نشد.');
    } finally {
      setBusy('');
    }
  }

  async function downloadDocument(item: BusinessApplication, document: BusinessApplication['documents'][number]) {
    if (!document.storageKey) {
      setError('شناسه امن فایل در پاسخ سرور موجود نیست. فهرست را تازه‌سازی کنید.');
      return;
    }
    setBusyDocument(document.storageKey);
    setError('');
    try {
      const blob = await downloadBusinessApplicationDocument(token, item.id, document.storageKey);
      const url = window.URL.createObjectURL(blob);
      const anchor = window.document.createElement('a');
      anchor.href = url;
      anchor.download = document.fileName || 'business-document';
      window.document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error && failure.message ? failure.message : 'دریافت مدرک انجام نشد.');
    } finally {
      setBusyDocument('');
    }
  }

  return <section className="business-applications-review">
    <div className="business-applications-toolbar">
      <div>
        <h2><Building2 size={19}/> درخواست‌های کسب‌وکار</h2>
        <p>بررسی اطلاعات حقوقی و ثبتی، تصمیم‌گیری و ایجاد خودکار فضای اختصاصی کسب‌وکار</p>
      </div>
      <div className="business-applications-toolbar-actions">
        <label>وضعیت درخواست
          <select value={status} onChange={event => { setStatus(event.target.value as FilterStatus); setPage(1); }}>
            <option value="all">همه وضعیت‌ها</option>
            <option value="submitted">ثبت‌شده</option>
            <option value="under_review">در حال بررسی</option>
            <option value="needs_information">نیازمند تکمیل اطلاعات</option>
            <option value="provisioning">در حال ایجاد پایگاه داده</option>
            <option value="provisioning_failed">خطا در ایجاد پایگاه داده</option>
            <option value="active">فعال</option>
            <option value="rejected">ردشده</option>
          </select>
        </label>
        <button type="button" className="icon-button" aria-label="تازه‌سازی درخواست‌های کسب‌وکار" title="تازه‌سازی" onClick={() => setRevision(value => value + 1)} disabled={loading}>
          <RefreshCw size={17}/>
        </button>
      </div>
    </div>

    <div className="business-applications-summary">
      <span>تعداد در این فهرست: <b>{numberFormat.format(total)}</b></span>
      <span>در انتظار تصمیم در این صفحه: <b>{numberFormat.format(pendingCount)}</b></span>
      <span>صفحه <b>{numberFormat.format(page)}</b> از <b>{numberFormat.format(totalPages)}</b></span>
    </div>

    {error && <p className="business-applications-error" role="alert">{error}</p>}
    {loading ? <div className="table-state">در حال دریافت درخواست‌های کسب‌وکار…</div>
      : !items.length ? <div className="table-state">درخواستی با این وضعیت پیدا نشد.</div>
      : <div className="business-application-list">
        {items.map(item => <article className="table-card business-application-card" key={item.id}>
          <header className="business-application-card-heading">
            <div>
              <span className="business-application-overline">درخواست کسب‌وکار · {companyTypeLabels[item.companyType] || item.companyType}</span>
              <h3>{item.tradeName || item.legalName}</h3>
              {item.tradeName && <p>نام حقوقی: {item.legalName}</p>}
              <small>ثبت درخواست: {dateLabel(item.submittedAt || item.createdAt)} · شناسه: <bdi>{item.id}</bdi></small>
              {item.preferredCode && <small>کد پیشنهادی متقاضی: <bdi>{item.preferredCode}</bdi></small>}
            </div>
            <span className={'business-application-status status-' + item.status}>
              {statusLabels[item.status] || item.status}
            </span>
          </header>

          <div className="business-application-details">
            <section>
              <h4>اطلاعات ثبتی</h4>
              <dl>
                <div><dt>شناسه ملی</dt><dd>{item.nationalId || '—'}</dd></div>
                <div><dt>شماره ثبت</dt><dd>{item.registrationNumber || '—'}</dd></div>
                <div><dt>کد اقتصادی</dt><dd>{item.economicCode || '—'}</dd></div>
                <div><dt>تاریخ تأسیس</dt><dd>{dateLabel(item.establishedAt)}</dd></div>
              </dl>
            </section>
            <section>
              <h4>مدیر و راه‌های ارتباطی</h4>
              <dl>
                <div><dt>مدیر مسئول</dt><dd>{item.managerName}</dd></div>
                <div><dt>کد ملی مدیر</dt><dd>{item.managerNationalId || '—'}</dd></div>
                <div><dt>سمت</dt><dd>{item.managerPosition || '—'}</dd></div>
                <div><dt>تلفن تماس</dt><dd><bdi>{item.contactPhone}</bdi></dd></div>
                <div><dt>تلفن ثابت</dt><dd><bdi>{item.landline || '—'}</bdi></dd></div>
                <div><dt>ایمیل</dt><dd><bdi>{item.email || '—'}</bdi></dd></div>
              </dl>
            </section>
            <section>
              <h4>نشانی</h4>
              <dl>
                <div><dt>استان</dt><dd>{item.province || '—'}</dd></div>
                <div><dt>شهر</dt><dd>{item.city || '—'}</dd></div>
                <div><dt>کد پستی</dt><dd><bdi>{item.postalCode || '—'}</bdi></dd></div>
                <div><dt>وب‌سایت</dt><dd>{item.website || '—'}</dd></div>
                <div className="business-application-address"><dt>نشانی کامل</dt><dd>{item.address}</dd></div>
              </dl>
            </section>
          </div>

          <div className="business-application-extra">
            <div><strong>حوزه‌های فعالیت</strong><p>{item.activityCategories?.join('، ') || 'ثبت نشده'}</p></div>
            <div><strong>کانال‌های فروش</strong><p>{item.salesChannels?.map(channel => salesChannelLabels[channel] || channel).join('، ') || 'ثبت نشده'}</p></div>
            {item.activityDescription && <div className="business-application-description"><strong>شرح فعالیت</strong><p>{item.activityDescription}</p></div>}
          </div>

          <div className="business-application-documents">
            <h4><FileText size={16}/> مدارک ثبت‌شده ({numberFormat.format(item.documents?.length || 0)})</h4>
            {item.documents?.length
              ? <ul>{item.documents.map((document, index) => <li key={document.kind + '-' + document.fileName + '-' + index}>
                <span>{documentLabels[document.kind] || document.kind}</span>
                <bdi>{document.fileName}</bdi>
                <small>{document.mimeType} · {bytesLabel(document.size)}</small>
                <button type="button" className="business-application-download" disabled={!document.storageKey || busyDocument === document.storageKey}
                  onClick={() => downloadDocument(item, document)}>
                  <Download size={14}/>{busyDocument === document.storageKey ? 'در حال دریافت…' : 'دریافت امن فایل'}
                </button>
              </li>)}</ul>
              : <p>مدرکی همراه این درخواست ثبت نشده است.</p>}
            <small className="business-application-document-note">فایل‌ها به‌صورت رمزگذاری‌شده نگهداری می‌شوند و دریافت آن‌ها فقط برای مدیران مجاز امکان‌پذیر است.</small>
          </div>

          {item.reviewNote && <div className="business-application-review-note">
            <strong>آخرین یادداشت بررسی</strong>
            <p>{item.reviewNote}</p>
          </div>}

          {item.tenantCode && <div className="business-application-tenant">
            <div><span>کد کسب‌وکار</span><strong>{item.tenantCode}</strong></div>
            <div><span>پایگاه داده اختصاصی</span><strong><Database size={15}/><bdi>{item.databaseName || ('dehaat_' + item.tenantCode)}</bdi></strong></div>
            {item.provisionedAt && <div><span>تاریخ فعال‌سازی</span><strong>{dateLabel(item.provisionedAt)}</strong></div>}
          </div>}

          {item.provisioningError && <p className="business-application-provisioning-error"><CircleAlert size={16}/>{item.provisioningError}</p>}

          {canReview(item.status) && <div className="business-application-decision">
            <label>یادداشت مدیر برای متقاضی
              <textarea rows={2} maxLength={2000} value={notes[item.id] || ''} onChange={event => setNotes(current => ({ ...current, [item.id]: event.target.value }))} placeholder="در صورت نیاز، دلیل رد یا موارد موردنیاز برای تکمیل اطلاعات را بنویسید…"/>
            </label>
            <footer>
              <button type="button" className="add-record" disabled={busy === item.id} onClick={() => decide(item, 'approved')}>
                <BadgeCheck size={16}/> تأیید و ایجاد کسب‌وکار
              </button>
              <button type="button" className="icon-button" disabled={busy === item.id} onClick={() => decide(item, 'needs_information')}>
                <FileText size={16}/> درخواست تکمیل اطلاعات
              </button>
              <button type="button" className="icon-button business-application-reject" disabled={busy === item.id} onClick={() => decide(item, 'rejected')}>
                <X size={16}/> رد درخواست
              </button>
            </footer>
          </div>}

          {item.status === 'provisioning' && <p className="business-application-info"><Database size={16}/> درخواست تأیید شده است؛ ایجاد پایگاه داده اختصاصی در حال انجام است.</p>}
          {item.status === 'provisioning_failed' && <div className="business-application-decision">
            <p className="business-application-info"><CircleAlert size={16}/> تأیید انجام شده، اما ایجاد پایگاه داده کامل نشده است. پس از بررسی تنظیمات اتصال، عملیات را دوباره اجرا کنید.</p>
            <button type="button" className="add-record" disabled={busy === item.id} onClick={() => retryProvisioning(item)}>
              <RotateCcw size={16}/> تلاش مجدد برای ایجاد پایگاه داده
            </button>
          </div>}
          {item.status === 'active' && <p className="business-application-info business-application-active"><Check size={16}/> کسب‌وکار فعال است و فضای اختصاصی آن آماده استفاده است.</p>}
        </article>)}
      </div>}

    {totalPages > 1 && <nav className="business-application-pagination" aria-label="صفحه‌بندی درخواست‌های کسب‌وکار">
      <button type="button" className="icon-button" aria-label="صفحه قبل" disabled={page <= 1 || loading} onClick={() => setPage(value => value - 1)}><ChevronRight size={18}/></button>
      <span>{numberFormat.format(page)} / {numberFormat.format(totalPages)}</span>
      <button type="button" className="icon-button" aria-label="صفحه بعد" disabled={page >= totalPages || loading} onClick={() => setPage(value => value + 1)}><ChevronLeft size={18}/></button>
    </nav>}
  </section>;
}
