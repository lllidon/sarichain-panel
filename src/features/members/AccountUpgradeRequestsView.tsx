import { useEffect, useState } from 'react';
import { Building2, Check, FileText, RefreshCw, Sprout, Truck, X } from 'lucide-react';
import { ApiError, readAccountUpgradeRequests, reviewAccountUpgradeRequest, type AccountUpgradeRequest } from '../../api';
import BusinessApplicationsReview from './BusinessApplicationsReview';

const kindLabels = { transport: 'درخواست مجوز راننده', producer: 'درخواست مجوز تولیدکننده', producer_categories: 'درخواست تغییر دسته‌بندی‌های تولیدکننده' };
const docLabels: Record<string, string> = {
  nationalId: 'کارت ملی', driverLicense: 'گواهینامه', vehicleCard: 'کارت خودرو', productionProof: 'مدرک فعالیت تولیدی',
};
const vehicleLabels: Record<string, string> = {
  motorcycle: 'موتورسیکلت', car: 'خودروی شخصی', pickup: 'وانت', van: 'ون', truckette: 'کامیونت', truck: 'کامیون',
};

type LicenseTab = 'producer' | 'driver' | 'business';

export default function AccountUpgradeRequestsView({ token, onExpired, canManageBusinessApplications }: {
  token: string; onExpired: () => void; canManageBusinessApplications: boolean;
}) {
  const [items, setItems] = useState<AccountUpgradeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [revision, setRevision] = useState(0);
  const [activeTab, setActiveTab] = useState<LicenseTab>('producer');

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    readAccountUpgradeRequests(token, controller.signal).then(data => {
      if (!controller.signal.aborted) setItems(data.items);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof ApiError && failure.message ? failure.message : 'دریافت درخواست‌ها انجام نشد.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [token, onExpired, revision]);

  const producerItems = items.filter(item => item.kind === 'producer' || item.kind === 'producer_categories');
  const driverItems = items.filter(item => item.kind === 'transport');
  const visibleItems = activeTab === 'producer' ? producerItems : driverItems;

  async function decide(item: AccountUpgradeRequest, status: 'approved' | 'rejected') {
    setBusy(item._id); setError('');
    try {
      await reviewAccountUpgradeRequest(token, item._id, status, notes[item._id] || '');
      setItems(current => current.filter(row => row._id !== item._id));
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : 'ثبت تصمیم انجام نشد.');
    } finally { setBusy(''); }
  }

  return <main className="workspace">
    <div className="page-heading">
      <div className="page-icon"><FileText size={25}/></div>
      <div><h1>مدیریت مجوزها</h1><p>بررسی مدارک و اعطای صلاحیت فعالیت تولیدکنندگان، رانندگان و کسب‌وکارها</p></div>
      <button className="add-record" type="button" onClick={() => setRevision(value => value + 1)}><RefreshCw size={16}/> تازه‌سازی</button>
    </div>
    <div className="license-management-tabs" role="tablist" aria-label="دسته‌بندی مجوزها">
      <button type="button" role="tab" aria-selected={activeTab === 'producer'} className={activeTab === 'producer' ? 'license-management-tab active' : 'license-management-tab'} onClick={() => setActiveTab('producer')}>
        <Sprout size={18}/> مجوز تولیدکننده <span>{producerItems.length.toLocaleString('fa-IR')}</span>
      </button>
      <button type="button" role="tab" aria-selected={activeTab === 'driver'} className={activeTab === 'driver' ? 'license-management-tab active' : 'license-management-tab'} onClick={() => setActiveTab('driver')}>
        <Truck size={18}/> مجوز راننده <span>{driverItems.length.toLocaleString('fa-IR')}</span>
      </button>
      {canManageBusinessApplications && <button type="button" role="tab" aria-selected={activeTab === 'business'} className={activeTab === 'business' ? 'license-management-tab active' : 'license-management-tab'} onClick={() => setActiveTab('business')}>
        <Building2 size={18}/> مجوز کسب‌وکار
      </button>}
    </div>
    {activeTab === 'business' && canManageBusinessApplications
      ? <BusinessApplicationsReview token={token} onExpired={onExpired}/>
      : <>
        {error && <p className="catalog-error" role="alert">{error}</p>}
        {loading ? <div className="table-state">در حال دریافت درخواست‌ها…</div>
          : !visibleItems.length ? <div className="table-state">درخواست در انتظار بررسی در این بخش وجود ندارد.</div>
          : <div className="account-upgrade-admin-list">{visibleItems.map(item => <article className="table-card account-upgrade-admin-card" key={item._id}>
        <header><div><h2>{kindLabels[item.kind]}</h2><strong>{item.memberSnapshot?.fullName || 'کاربر'}</strong>
          <p><bdi>{item.memberSnapshot?.phone || '—'}</bdi>{item.memberSnapshot?.organization ? ' · ' + item.memberSnapshot.organization : ''}</p></div>
          <span className="status">در انتظار بررسی</span></header>
        {item.vehicle && <dl className="account-upgrade-admin-details">
          <div><dt>وسیله</dt><dd>{vehicleLabels[item.vehicle.type] || item.vehicle.type} · {item.vehicle.model}</dd></div>
          <div><dt>سال ساخت</dt><dd>{item.vehicle.year}</dd></div>
          <div><dt>ظرفیت</dt><dd>{item.vehicle.capacityKg.toLocaleString('fa-IR')} کیلوگرم{item.vehicle.capacityM3 ? ' · ' + item.vehicle.capacityM3 + ' مترمکعب' : ''}</dd></div>
          <div><dt>پلاک</dt><dd>{item.vehicle.plate}</dd></div>
          <div><dt>گواهینامه</dt><dd>{item.vehicle.license}</dd></div>
        </dl>}
        {item.producerType && <p>نوع تولیدکننده: <b>{item.producerType}</b></p>}
        {item.kind === 'producer_categories' && <div className="account-upgrade-admin-details">
          <p>دسته‌بندی‌های فعلی: <b>{(item.currentCategoryLabels || []).join('، ') || '—'}</b></p>
          <p>دسته‌بندی‌های درخواستی: <b>{(item.requestedCategoryLabels || []).join('، ')}</b></p>
          <p>افزودن: <b>{(item.requestedCategoryLabels || []).filter((name, index) => {
            const id = item.requestedCategoryIds?.[index];
            return id && !item.currentCategoryIds?.includes(id);
          }).join('، ') || '—'}</b></p>
          <p>حذف: <b>{(item.currentCategoryLabels || []).filter((name, index) => {
            const id = item.currentCategoryIds?.[index];
            return id && !item.requestedCategoryIds?.includes(id);
          }).join('، ') || '—'}</b></p>
        </div>}
        {item.requestedCategoryIds?.length ? <p>دسته‌بندی‌های درخواستی: <bdi>{(item.requestedCategoryLabels || item.requestedCategoryIds).join('، ')}</bdi></p> : null}
        {item.documents?.length > 0 && <><h3>مدارک ارسالی</h3>
        <div className="account-upgrade-admin-docs">{item.documents.map(doc => <a key={doc.type} href={doc.dataUrl} target="_blank" rel="noreferrer">
          {doc.mimeType.startsWith('image/') ? <img src={doc.dataUrl} alt={docLabels[doc.type] || doc.type}/> : <FileText size={28}/>}
          <span>{docLabels[doc.type] || doc.type}<small>{doc.fileName}</small></span>
        </a>)}</div></>}
        <label className="account-upgrade-admin-note">یادداشت بررسی / دلیل رد یا تکمیل مدارک
          <textarea rows={2} maxLength={500} value={notes[item._id] || ''} onChange={event => setNotes(current => ({ ...current, [item._id]: event.target.value }))}/>
        </label>
        <footer>
          <button type="button" className="add-record" disabled={busy === item._id} onClick={() => decide(item, 'approved')}><Check size={16}/> تأیید و فعال‌سازی</button>
          <button type="button" className="icon-button" disabled={busy === item._id} onClick={() => decide(item, 'rejected')}><X size={16}/> رد درخواست</button>
        </footer>
      </article>)}</div>}
      </>
    }
  </main>;
}
