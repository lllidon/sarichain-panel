import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, ChevronLeft, ChevronRight, Clock3, Package, RefreshCw, Users } from 'lucide-react';
import {
  ApiError, readWeeklyBasketAggregation, readWeeklyBasketOccurrences,
  readWeeklyBasketOccurrencesRange, readWeeklyBasketSubscriptions, readWeeklyBasketSummary,
  rescheduleWeeklyBasketOccurrence,
  type WeeklyBasketAggregation, type WeeklyBasketOccurrence,
  type WeeklyBasketSubscription, type WeeklyBasketSummary,
} from '../../api';
import './WeeklyBasketsView.css';

const fa = new Intl.NumberFormat('fa-IR');
const dateTime = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'medium', timeStyle: 'short' });
const fullDate = new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', dateStyle: 'full' });
const statusLabels: Record<string, string> = {
  active: 'فعال', paused: 'متوقف', cancelled: 'لغوشده',
  scheduled: 'برنامه‌ریزی‌شده', processing: 'در حال پردازش', order_created: 'سفارش ثبت‌شده',
  skipped: 'ردشده', blocked: 'نیازمند بررسی', failed: 'ناموفق',
};
const frequencyLabels: Record<string, string> = { daily: 'روزانه', weekly: 'هفتگی', twice_weekly: 'دوبار در هفته' };
const weekdayLabels: Record<number, string> = { 1: 'دوشنبه', 2: 'سه‌شنبه', 3: 'چهارشنبه', 4: 'پنجشنبه', 5: 'جمعه', 6: 'شنبه', 7: 'یکشنبه' };
const calendarWeekdays = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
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
function timeInTehran(value: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(value));
}
function monthBounds(month: string) {
  const [year, monthNumber] = month.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return {
    from: year + '-' + String(monthNumber).padStart(2, '0') + '-01',
    to: year + '-' + String(monthNumber).padStart(2, '0') + '-' + String(lastDay).padStart(2, '0'),
  };
}
function monthCells(month: string) {
  const [year, monthNumber] = month.split('-').map(Number);
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const offset = (firstWeekday + 1) % 7;
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const count = offset + lastDay > 35 ? 42 : 35;
  return Array.from({ length: count }, (_, index) => {
    const day = index - offset + 1;
    return day < 1 || day > lastDay
      ? null
      : year + '-' + String(monthNumber).padStart(2, '0') + '-' + String(day).padStart(2, '0');
  });
}
function shiftMonth(value: string, delta: number) {
  const [year, month] = value.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1 + delta, 1));
  return next.getUTCFullYear() + '-' + String(next.getUTCMonth() + 1).padStart(2, '0');
}

export default function WeeklyBasketsView({ token, onExpired }: { token: string; onExpired: () => void }) {
  const [summary, setSummary] = useState<WeeklyBasketSummary>();
  const [subscriptions, setSubscriptions] = useState<WeeklyBasketSubscription[]>([]);
  const [occurrences, setOccurrences] = useState<WeeklyBasketOccurrence[]>([]);
  const [calendarOccurrences, setCalendarOccurrences] = useState<WeeklyBasketOccurrence[]>([]);
  const [aggregation, setAggregation] = useState<WeeklyBasketAggregation>();
  const [status, setStatus] = useState('');
  const [date, setDate] = useState(todayInTehran);
  const [calendarMonth, setCalendarMonth] = useState(todayInTehran.slice(0, 7));
  const [selectedCalendarDate, setSelectedCalendarDate] = useState(todayInTehran);
  const [tab, setTab] = useState<'subscriptions' | 'planning' | 'occurrences' | 'aggregation'>('subscriptions');
  const [loading, setLoading] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editingOccurrence, setEditingOccurrence] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('09:00');

  const bounds = useMemo(() => monthBounds(calendarMonth), [calendarMonth]);
  const cells = useMemo(() => monthCells(calendarMonth), [calendarMonth]);
  const monthLabel = useMemo(() => {
    const [year, month] = calendarMonth.split('-').map(Number);
    return new Intl.DateTimeFormat('fa-IR', { timeZone: 'Asia/Tehran', year: 'numeric', month: 'long' })
      .format(new Date(Date.UTC(year, month - 1, 15, 12)));
  }, [calendarMonth]);
  const occurrencesByDate = useMemo(() => {
    const grouped = new Map<string, WeeklyBasketOccurrence[]>();
    for (const item of calendarOccurrences) {
      const current = grouped.get(item.deliveryDate) ?? [];
      current.push(item);
      grouped.set(item.deliveryDate, current);
    }
    return grouped;
  }, [calendarOccurrences]);
  const selectedDayOccurrences = occurrencesByDate.get(selectedCalendarDate) ?? [];

  const load = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const [summaryData, subscriptionData, occurrenceData] = await Promise.all([
        readWeeklyBasketSummary(token, signal),
        readWeeklyBasketSubscriptions(token, status, 1, signal),
        readWeeklyBasketOccurrences(token, date, status, 1, signal),
      ]);
      if (signal.aborted) return;
      setSummary(summaryData);
      setSubscriptions(subscriptionData.items);
      setOccurrences(occurrenceData.items);
      try {
        const calendarData = await readWeeklyBasketOccurrencesRange(token, bounds.from, bounds.to, signal);
        if (!signal.aborted) setCalendarOccurrences(calendarData.items);
      } catch {
        if (!signal.aborted) setCalendarOccurrences([]);
      }
      try {
        const aggregationData = await readWeeklyBasketAggregation(token, date, signal);
        if (!signal.aborted) setAggregation(aggregationData);
      } catch {
        if (!signal.aborted) setAggregation(undefined);
      }
    } catch (failure) {
      if (signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : 'دریافت اطلاعات سبدهای اشتراکی ناموفق بود.');
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [token, status, date, bounds.from, bounds.to, onExpired]);

  useEffect(() => setStatus(''), [tab]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const controller = new AbortController();
      void load(controller.signal);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function saveReschedule(item: WeeklyBasketOccurrence) {
    setSavingPlan(true);
    setError('');
    setNotice('');
    try {
      await rescheduleWeeklyBasketOccurrence(token, item._id, editDate, editTime);
      setEditingOccurrence(null);
      setNotice('زمان تحویل با موفقیت به‌روزرسانی شد.');
      const controller = new AbortController();
      await load(controller.signal);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof Error ? failure.message : 'تغییر زمان تحویل انجام نشد.');
    } finally {
      setSavingPlan(false);
    }
  }

  function beginEdit(item: WeeklyBasketOccurrence) {
    setEditingOccurrence(item._id);
    setEditDate(item.deliveryDate);
    setEditTime(timeInTehran(item.deliveryAt));
  }

  return (
    <main className="workspace weekly-baskets-view" dir="rtl">
      <header className="weekly-baskets-header">
        <div><span>مدیریت عملیات</span><h1>سبدهای اشتراکی</h1><p>ثبت فوری اشتراک‌ها، برنامه‌ریزی دستی تحویل و آماده‌سازی برای خودکارسازی مرحله بعد</p></div>
        <div className="weekly-baskets-header-actions">
          <span className="weekly-baskets-live"><i/> همگام‌سازی هر ۱۵ ثانیه</span>
          <button type="button" className="button-secondary" disabled={loading} onClick={() => {
            const controller = new AbortController(); void load(controller.signal);
          }}><RefreshCw size={16}/> به‌روزرسانی</button>
        </div>
      </header>

      {error && <div className="weekly-baskets-error" role="alert"><AlertTriangle size={18}/>{error}</div>}
      {notice && <div className="weekly-baskets-notice" role="status">{notice}</div>}

      <section className="weekly-baskets-stats" aria-label="خلاصه اشتراک‌ها">
        <article><Users/><span>اشتراک فعال</span><strong>{fa.format(summary?.subscriptions.active ?? 0)}</strong></article>
        <article><CalendarDays/><span>اشتراک متوقف</span><strong>{fa.format(summary?.subscriptions.paused ?? 0)}</strong></article>
        <article><CalendarDays/><span>نوبت‌های نزدیک</span><strong>{fa.format(summary?.upcomingOccurrences ?? 0)}</strong></article>
        <article><AlertTriangle/><span>نیازمند بررسی</span><strong>{fa.format((summary?.occurrences.blocked ?? 0) + (summary?.occurrences.failed ?? 0))}</strong></article>
      </section>

      <section className="weekly-baskets-toolbar">
        <div className="weekly-baskets-tabs" role="tablist" aria-label="نمایش اطلاعات">
          <button type="button" role="tab" aria-selected={tab === 'subscriptions'} onClick={() => setTab('subscriptions')}>اشتراک‌ها</button>
          <button type="button" role="tab" aria-selected={tab === 'planning'} onClick={() => setTab('planning')}>تقویم برنامه‌ریزی</button>
          <button type="button" role="tab" aria-selected={tab === 'occurrences'} onClick={() => setTab('occurrences')}>نوبت‌های تحویل</button>
          <button type="button" role="tab" aria-selected={tab === 'aggregation'} onClick={() => setTab('aggregation')}>تجمیع محصولات</button>
        </div>
        <div className="weekly-baskets-filters">
          {tab === 'occurrences' && <label>وضعیت
            <select value={status} onChange={event => setStatus(event.target.value)}>
              <option value="">همه وضعیت‌ها</option>
              {Object.entries({ scheduled: 'برنامه‌ریزی‌شده', processing: 'در حال پردازش', order_created: 'سفارش ثبت‌شده', cancelled: 'لغوشده', skipped: 'ردشده', blocked: 'نیازمند بررسی', failed: 'ناموفق' })
                .map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>}
          {(tab === 'occurrences' || tab === 'aggregation') && <label>تاریخ تحویل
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

      {tab === 'planning' && <section className="weekly-planner">
        <div className="weekly-planner-calendar">
          <div className="weekly-planner-monthbar">
            <button type="button" aria-label="ماه قبل" onClick={() => setCalendarMonth(value => shiftMonth(value, -1))}><ChevronRight size={18}/></button>
            <strong>{monthLabel}</strong>
            <button type="button" aria-label="ماه بعد" onClick={() => setCalendarMonth(value => shiftMonth(value, 1))}><ChevronLeft size={18}/></button>
          </div>
          <div className="weekly-planner-grid">
            {calendarWeekdays.map(day => <div className="weekly-planner-weekday" key={day}>{day}</div>)}
            {cells.map((cell, index) => {
              const dayItems = cell ? occurrencesByDate.get(cell) ?? [] : [];
              const selected = cell === selectedCalendarDate;
              return <button type="button" key={cell || 'empty-' + index}
                className={'weekly-planner-day' + (selected ? ' selected' : '') + (cell === todayInTehran ? ' today' : '')}
                disabled={!cell} onClick={() => cell && setSelectedCalendarDate(cell)}>
                {cell && <>
                  <span>{fa.format(Number(cell.slice(-2)))}</span>
                  {dayItems.length > 0 && <small>{fa.format(dayItems.length)} تحویل</small>}
                  {dayItems.slice(0, 2).map(item => <i key={item._id}>{item.member?.fullName || 'مشتری'}</i>)}
                </>}
              </button>;
            })}
          </div>
          <p className="weekly-planner-caption">با انتخاب هر روز، نوبت‌های تحویل همان روز نمایش داده می‌شود. اطلاعات هر ۱۵ ثانیه تازه‌سازی می‌شود.</p>
        </div>

        <div className="weekly-planner-day-details">
          <div className="weekly-planner-day-heading">
            <div><span>برنامه تحویل</span><h2>{selectedCalendarDate ? fullDate.format(new Date(selectedCalendarDate + 'T12:00:00+03:30')) : 'یک روز را انتخاب کنید'}</h2></div>
            <span>{fa.format(selectedDayOccurrences.length)} نوبت</span>
          </div>
          {selectedDayOccurrences.length ? selectedDayOccurrences.map(item => {
            const canReschedule = item.status === 'scheduled' && Date.now() < new Date(item.cancellationDeadline).getTime();
            return <article className="weekly-planner-occurrence" key={item._id}>
              <div className="weekly-planner-occurrence-main">
                <strong>{item.member?.fullName || 'مشتری'}</strong>
                <span>{item.member?.phone || String(item.memberId).slice(-8)}</span>
                <small><Clock3 size={13}/> {timeInTehran(item.deliveryAt)} · نوبت {fa.format(item.sequence)}</small>
                <span className={'weekly-baskets-status ' + item.status}>{statusLabels[item.status] || item.status}</span>
              </div>
              {item.manuallyPlanned && <span className="weekly-planner-manual">برنامه‌ریزی دستی</span>}
              {canReschedule && editingOccurrence !== item._id && <button type="button" className="weekly-planner-edit" onClick={() => beginEdit(item)}>تغییر زمان</button>}
              {editingOccurrence === item._id && <div className="weekly-planner-editor">
                <label>تاریخ جدید<input type="date" value={editDate} onChange={event => setEditDate(event.target.value)} min={todayInTehran}/></label>
                <label>ساعت جدید<input type="time" value={editTime} onChange={event => setEditTime(event.target.value)}/></label>
                <div><button type="button" disabled={savingPlan || !editDate || !editTime} onClick={() => void saveReschedule(item)}>{savingPlan ? 'در حال ذخیره…' : 'ثبت برنامه'}</button>
                  <button type="button" className="secondary" disabled={savingPlan} onClick={() => setEditingOccurrence(null)}>انصراف</button></div>
                <small>زمان جدید باید حداقل ۴۸ ساعت با زمان فعلی فاصله داشته باشد.</small>
              </div>}
            </article>;
          }) : <div className="weekly-planner-empty"><CalendarDays size={26}/><strong>برای این روز نوبتی ثبت نشده است.</strong><span>با فعال شدن اشتراک مشتری، نوبت‌های برنامه‌ریزی‌شده در این تقویم ظاهر می‌شوند.</span></div>}
        </div>
      </section>}

      {tab === 'occurrences' && <section className="weekly-baskets-table-wrap">
        <table className="weekly-baskets-table">
          <thead><tr><th>تاریخ تحویل</th><th>مشتری</th><th>نوبت</th><th>مهلت لغو</th><th>سفارش</th><th>وضعیت</th><th>برنامه</th><th>خطا</th></tr></thead>
          <tbody>{occurrences.map(item => <tr key={item._id}>
            <td>{dateLabel(item.deliveryAt)}</td><td><strong>{item.member?.fullName || 'مشتری'}</strong><small>{item.member?.phone || String(item.memberId).slice(-8)}</small></td>
            <td>{fa.format(item.sequence)}</td><td>{dateLabel(item.cancellationDeadline)}</td>
            <td>{item.orderId || '—'}</td><td><span className={'weekly-baskets-status ' + item.status}>{statusLabels[item.status]}</span></td>
            <td>{item.manuallyPlanned ? 'دستی' : 'برنامه اولیه'}</td><td>{item.lastError || '—'}</td>
          </tr>)}
          {!occurrences.length && <tr><td colSpan={8}>{loading ? 'در حال دریافت اطلاعات…' : 'نوبتی برای این تاریخ وجود ندارد.'}</td></tr>}</tbody>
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
