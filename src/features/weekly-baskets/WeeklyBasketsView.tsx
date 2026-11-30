import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CalendarDays, Package, RefreshCw, Users } from 'lucide-react';
import {
  ApiError, readWeeklyBasketAggregation, readWeeklyBasketOccurrences,
  readWeeklyBasketSubscriptions, readWeeklyBasketSummary,
  type WeeklyBasketAggregation, type WeeklyBasketOccurrence,
  type WeeklyBasketSubscription, type WeeklyBasketSummary,
} from '../../api';
import './WeeklyBasketsView.css';

const fa = new Intl.NumberFormat('fa-IR');
const dateTime = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' });
const statusLabels: Record<string, string> = {
  active: 'فعال', paused: 'متوقف', cancelled: 'لغوشده',
  scheduled: 'برنامه‌ریزی‌شده', processing: 'در حال پردازش', order_created: 'سفارش ثبت‌شده',
  skipped: 'ردشده', blocked: 'نیازمند بررسی', failed: 'ناموفق',
};
const frequencyLabels: Record<string, string> = { daily: 'روزانه', weekly: 'هفتگی', twice_weekly: 'دوبار در هفته' };
const weekdayLabels: Record<number, string> = { 1: 'دوشنبه', 2: 'سه‌شنبه', 3: 'چهارشنبه', 4: 'پنجشنبه', 5: 'جمعه', 6: 'شنبه', 7: 'یکشنبه' };
const todayInTehran = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());

function dateLabel(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTime.format(date);
}
function daysLabel(days: number[]) {
  const weekOrder = [6, 7, 1, 2, 3, 4, 5];
  return days?.length ? [...days].sort((a, b) => weekOrder.indexOf(a) - weekOrder.indexOf(b)).map(day => weekdayLabels[day] || day).join('، ') : 'هر روز';
}

export default function WeeklyBasketsView({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [summary, setSummary] = useState<WeeklyBasketSummary>();
  const [subscriptions, setSubscriptions] = useState<WeeklyBasketSubscription[]>([]);
  const [occurrences, setOccurrences] = useState<WeeklyBasketOccurrence[]>([]);
  const [aggregation, setAggregation] = useState<WeeklyBasketAggregation>();
  const [status, setStatus] = useState('');
  const [date, setDate] = useState(todayInTehran);
  const [tab, setTab] = useState<'subscriptions' | 'occurrences' | 'aggregation'>('subscriptions');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const [summaryData, subscriptionData, occurrenceData, aggregationData] = await Promise.all([
        readWeeklyBasketSummary(token, signal),
        readWeeklyBasketSubscriptions(token, status, 1, signal),
        readWeeklyBasketOccurrences(token, date, status, 1, signal),
        readWeeklyBasketAggregation(token, date, signal),
      ]);
      if (!signal.aborted) {
        setSummary(summaryData);
        setSubscriptions(subscriptionData.items);
        setOccurrences(occurrenceData.items);
        setAggregation(aggregationData);
      }
    } catch (failure) {
      if (signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : 'دریافت اطلاعات سبدهای اشتراکی ناموفق بود.');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [token, status, date, onExpired]);

  useEffect(() => setStatus(''), [tab]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return (
    <main className="workspace weekly-baskets-view" dir="rtl">
      <header className="weekly-baskets-header">
        <div><span>مدیریت عملیات</span><h1>سبدهای اشتراکی</h1><p>وضعیت اشتراک‌ها، نوبت‌های تحویل و تجمیع سفارش‌های روزانه</p></div>
        <button type="button" className="button-secondary" disabled={loading} onClick={() => {
          const controller = new AbortController(); void load(controller.signal);
        }}><RefreshCw size={16}/> به‌روزرسانی</button>
      </header>

      {error && <div className="weekly-baskets-error" role="alert"><AlertTriangle size={18}/>{error}</div>}

      <section className="weekly-baskets-stats" aria-label="خلاصه اشتراک‌ها">
        <article><Users/><span>اشتراک فعال</span><strong>{fa.format(summary?.subscriptions.active ?? 0)}</strong></article>
        <article><CalendarDays/><span>اشتراک متوقف</span><strong>{fa.format(summary?.subscriptions.paused ?? 0)}</strong></article>
        <article><CalendarDays/><span>نوبت‌های نزدیک</span><strong>{fa.format(summary?.upcomingOccurrences ?? 0)}</strong></article>
        <article><AlertTriangle/><span>نیازمند بررسی</span><strong>{fa.format((summary?.occurrences.blocked ?? 0) + (summary?.occurrences.failed ?? 0))}</strong></article>
      </section>

      <section className="weekly-baskets-toolbar">
        <div className="weekly-baskets-tabs" role="tablist" aria-label="نمایش اطلاعات">
          <button type="button" role="tab" aria-selected={tab === 'subscriptions'} onClick={() => setTab('subscriptions')}>اشتراک‌ها</button>
          <button type="button" role="tab" aria-selected={tab === 'occurrences'} onClick={() => setTab('occurrences')}>نوبت‌های تحویل</button>
          <button type="button" role="tab" aria-selected={tab === 'aggregation'} onClick={() => setTab('aggregation')}>تجمیع محصولات</button>
        </div>
        <div className="weekly-baskets-filters">
          <label>وضعیت
            <select value={status} onChange={event => setStatus(event.target.value)}>
              <option value="">همه وضعیت‌ها</option>
              {Object.entries(tab === 'subscriptions'
                ? { active: 'فعال', paused: 'متوقف', cancelled: 'لغوشده' }
                : { scheduled: 'برنامه‌ریزی‌شده', processing: 'در حال پردازش', order_created: 'سفارش ثبت‌شده', cancelled: 'لغوشده', skipped: 'ردشده', blocked: 'نیازمند بررسی', failed: 'ناموفق' }
              ).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          {tab !== 'subscriptions' && <label>تاریخ تحویل
            <input type="date" value={date} onChange={event => setDate(event.target.value)}/>
          </label>}
        </div>
      </section>

      {tab === 'subscriptions' && <section className="weekly-baskets-table-wrap">
        <table className="weekly-baskets-table">
          <thead><tr><th>مشتری</th><th>تناوب</th><th>روزها</th><th>ساعت</th><th>تحویل بعدی</th><th>تخفیف</th><th>وضعیت</th></tr></thead>
          <tbody>{subscriptions.map(item => <tr key={item._id}>
            <td><strong>{item.member?.fullName || 'مشتری'}</strong><small>{item.member?.phone || String(item.memberId)}</small></td>
            <td>{frequencyLabels[item.schedule.frequency] || item.schedule.frequency}</td>
            <td>{daysLabel(item.schedule.weekdays)}</td>
            <td>{item.schedule.deliveryTime}</td>
            <td>{dateLabel(item.nextDeliveryAt)}</td>
            <td>{item.discount.firstOrderCompleted ? fa.format(item.discount.rate) + '٪' : 'اولین سفارش: بدون تخفیف'}</td>
            <td><span className={'weekly-baskets-status ' + item.status}>{statusLabels[item.status]}</span></td>
          </tr>)}
          {!subscriptions.length && <tr><td colSpan={7}>{loading ? 'در حال دریافت اطلاعات…' : 'اشتراکی برای نمایش وجود ندارد.'}</td></tr>}</tbody>
        </table>
      </section>}

      {tab === 'occurrences' && <section className="weekly-baskets-table-wrap">
        <table className="weekly-baskets-table">
          <thead><tr><th>تاریخ تحویل</th><th>مشتری / اشتراک</th><th>نوبت</th><th>مهلت لغو</th><th>سفارش</th><th>وضعیت</th><th>خطا</th></tr></thead>
          <tbody>{occurrences.map(item => <tr key={item._id}>
            <td>{dateLabel(item.deliveryAt)}</td><td>{String(item.memberId).slice(-8)} / {String(item.subscriptionId).slice(-8)}</td>
            <td>{fa.format(item.sequence)}</td><td>{dateLabel(item.cancellationDeadline)}</td>
            <td>{item.orderId || '—'}</td><td><span className={'weekly-baskets-status ' + item.status}>{statusLabels[item.status]}</span></td>
            <td>{item.lastError || '—'}</td>
          </tr>)}
          {!occurrences.length && <tr><td colSpan={7}>{loading ? 'در حال دریافت اطلاعات…' : 'نوبتی برای این تاریخ وجود ندارد.'}</td></tr>}</tbody>
        </table>
      </section>}

      {tab === 'aggregation' && <section className="weekly-baskets-table-wrap">
        <div className="weekly-baskets-aggregation-heading"><Package size={18}/><strong>تجمیع سفارش‌های ثبت‌شده برای {date}</strong>
          <span>{fa.format(aggregation?.orderCount ?? 0)} سفارش · {fa.format(aggregation?.occurrenceCount ?? 0)} نوبت</span></div>
        <table className="weekly-baskets-table">
          <thead><tr><th>محصول</th><th>شناسه کالا</th><th>مقدار تجمیعی</th><th>تعداد سفارش</th></tr></thead>
          <tbody>{aggregation?.items.map((item, index) => <tr key={item.productId + ':' + item.unitId + ':' + index}>
            <td>{item.name}</td><td>{item.productId}</td><td>{fa.format(item.quantity)} {item.unitName || ''}</td><td>{fa.format(item.orderCount)}</td>
          </tr>)}
          {!aggregation?.items.length && <tr><td colSpan={4}>برای این تاریخ هنوز سفارش اشتراکی ثبت‌شده‌ای جهت تجمیع وجود ندارد.</td></tr>}</tbody>
        </table>
        <p className="weekly-baskets-note">تجمیع بر اساس اقلام سفارش‌های واقعی انجام می‌شود؛ نوبت‌هایی که هنوز سفارششان ایجاد نشده، در این جدول وارد نمی‌شوند.</p>
      </section>}
    </main>
  );
}
