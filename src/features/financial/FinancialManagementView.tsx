import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BadgeCheck, Banknote, BookOpen, Coins, RefreshCw, ShieldCheck, Wallet } from 'lucide-react';
import {
  ApiError, approveFinancialRate, backfillLegacyKarsha, proposeFinancialRate, readFinancialDashboard, readFinancialLedger, readCurrencyPreferenceChanges,
  readCategoryCommissions, saveCategoryCommission,
  readFinancialRates, readFinancialRequests, readFinancialReconciliations, runFinancialReconciliation, reviewFinancialRequest, settleFinancialWithdrawal,
  type FinancialDashboard, type FinancialJournal, type FinancialRate, type FinancialRequest, type FinancialReconciliation, type FinancialMigrationResult, type CategoryCommission,
} from '../../api';

const money = new Intl.NumberFormat('fa-IR');
const karsa = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 8 });
const percent = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' });
const statusLabel: Record<string,string> = { pending:'در انتظار بررسی', approved:'تأیید شده', rejected:'رد شده', paid:'پرداخت شده', payout_pending:'در انتظار تسویه', cancelled:'لغو شده', expired:'منقضی شده' };

export default function FinancialManagementView({ token, onExpired }: { token:string; onExpired:()=>void }) {
  const [dashboard,setDashboard]=useState<FinancialDashboard>();
  const [deposits,setDeposits]=useState<FinancialRequest[]>([]);
  const [withdrawals,setWithdrawals]=useState<FinancialRequest[]>([]);
  const [rates,setRates]=useState<FinancialRate[]>([]);
  const [journals,setJournals]=useState<FinancialJournal[]>([]);
  const [reconciliations,setReconciliations]=useState<FinancialReconciliation[]>([]);
  const [currencyChanges,setCurrencyChanges]=useState<Array<{_id:string;memberId:string;fromCurrency:'KARSA'|'IRR';toCurrency:'KARSA'|'IRR';createdAt:string;rateTomanPerKarsha?:number|null;balanceKarsa:number;member?:{fullName?:string;phone?:string;organization?:string}}>>([]);
  const [categoryCommissions,setCategoryCommissions]=useState<CategoryCommission[]>([]);
  const [commissionInputs,setCommissionInputs]=useState<Record<string,string>>({});
  const [migration,setMigration]=useState<FinancialMigrationResult|null>(null);
  const [rate,setRate]=useState('');
  const [adjustment,setAdjustment]=useState('0');
  const [note,setNote]=useState('');
  const [tracking,setTracking]=useState<Record<string,string>>({});
  const [busy,setBusy]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  const refresh=useCallback(()=>setRevision(v=>v+1),[]);

  useEffect(()=>{
    const controller=new AbortController();
    Promise.all([
      readFinancialDashboard(token,controller.signal),
      readFinancialRequests(token,'deposits',controller.signal),
      readFinancialRequests(token,'withdrawals',controller.signal),
      readFinancialRates(token,controller.signal),
      readFinancialLedger(token,controller.signal),
      readFinancialReconciliations(token,controller.signal),
      readCurrencyPreferenceChanges(token,controller.signal),
      readCategoryCommissions(token,controller.signal),
     ]).then(([d,dep,w,ra,le,re,cu,cc])=>{
      if(controller.signal.aborted)return;
      setDashboard(d);setDeposits(dep.items);setWithdrawals(w.items.filter(item=>['pending','approved'].includes(item.status)));setRates(ra.items);setJournals(le.items);setReconciliations(re.items);setCurrencyChanges(cu.items);
      setCategoryCommissions(cc.items);setCommissionInputs(Object.fromEntries(cc.items.map(item=>[item.categoryId,item.ratePercent==null?'':String(item.ratePercent)])));
      const current=d.currentRate?.rateTomanPerKarsha;
      if(current&&!rate)setRate(String(current));
    }).catch(e=>{
      if(controller.signal.aborted)return;
      if(e instanceof ApiError&&e.status===401)onExpired();
      else setError(e instanceof Error?e.message:'دریافت اطلاعات هسته مالی ناموفق بود.');
    });
    return ()=>controller.abort();
  },[token,onExpired,revision]);

  async function review(kind:'deposits'|'withdrawals',id:string,status:'approved'|'rejected'){
    setBusy(id);setError('');setNotice('');
    try{
      await reviewFinancialRequest(token,kind,id,status,'');
      setNotice(status==='approved'?'درخواست تأیید شد.':'درخواست رد شد.');refresh();
    }catch(e){if(e instanceof ApiError&&e.status===401)onExpired();else setError(e instanceof Error?e.message:'ثبت تصمیم ناموفق بود.');}
    finally{setBusy('');}
  }
  async function settle(id:string){
    const code=tracking[id]?.trim()||'';
    if(!code){setError('کد پیگیری بانکی برای تسویه الزامی است.');return;}
    setBusy(id);setError('');setNotice('');
    try{await settleFinancialWithdrawal(token,id,code);setNotice('تسویه ثبت شد.');refresh();}
    catch(e){if(e instanceof ApiError&&e.status===401)onExpired();else setError(e instanceof Error?e.message:'ثبت تسویه ناموفق بود.');}
    finally{setBusy('');}
  }
  async function createRate(event:FormEvent){
    event.preventDefault();const value=Number(rate),delta=Number(adjustment);
    if(!Number.isFinite(value)||value<=0||!Number.isFinite(delta)||delta < -90||delta>500){setError('نرخ و درصد تعدیل را معتبر وارد کنید.');return;}
    setBusy('rate');setError('');setNotice('');
    try{
      const base=dashboard?.currentRate?.rateTomanPerKarsha||value;
      await proposeFinancialRate(token,{baseRateToman:base,adjustmentPercent:delta,rateTomanPerKarsha:value,note});
      setNotice('نسخه پیشنهادی نرخ ثبت شد؛ برای اعمال باید تأیید شود.');setNote('');refresh();
    }catch(e){if(e instanceof ApiError&&e.status===401)onExpired();else setError(e instanceof Error?e.message:'ثبت نرخ ناموفق بود.');}
    finally{setBusy('');}
  }
  async function migrateLegacy(){
    setBusy('migration');setError('');setNotice('');
    try{
      const result=await backfillLegacyKarsha(token);setMigration(result);
      setNotice(result.done?'انتقال سوابق قدیمی کارسا کامل شد.':`یک بسته منتقل شد؛ ${money.format(result.remaining||0)} رکورد باقی مانده است. برای ادامه دوباره اجرا کنید.`);
    }catch(e){if(e instanceof ApiError&&e.status===401)onExpired();else setError(e instanceof Error?e.message:'مهاجرت سوابق کارسا ناموفق بود.');}
    finally{setBusy('');}
  }
  async function runReconcile(){
    setBusy('reconciliation');setError('');setNotice('');
    try{const result=await runFinancialReconciliation(token);setReconciliations(items=>[result,...items]);setNotice(result.status==='balanced'?'تطبیق انجام شد؛ مغایرتی پیدا نشد.':'تطبیق انجام شد؛ موارد نیازمند بررسی شناسایی شدند.');}
    catch(e){if(e instanceof ApiError&&e.status===401)onExpired();else setError(e instanceof Error?e.message:'اجرای تطبیق ناموفق بود.');}
    finally{setBusy('');}
  }
  async function approveRate(id:string){
    setBusy(id);setError('');setNotice('');
    try{await approveFinancialRate(token,id);setNotice('نرخ جدید منتشر شد.');refresh();}
    catch(e){if(e instanceof ApiError&&e.status===401)onExpired();else setError(e instanceof Error?e.message:'انتشار نرخ ناموفق بود.');}
    finally{setBusy('');}
  }

  async function saveCommission(categoryId:string){
    const raw=(commissionInputs[categoryId]??'').trim();
    const value=raw===''?null:Number(raw);
    if(value!==null&&(!Number.isFinite(value)||value<0||value>100||Math.round(value*100)!==value*100)){
      setError('پورسانت باید بین صفر تا ۱۰۰ و حداکثر با دو رقم اعشار باشد.');return;
    }
    const key='commission:'+categoryId;
    setBusy(key);setError('');setNotice('');
    try{
      const result=await saveCategoryCommission(token,categoryId,value);
      setCategoryCommissions(result.items);
      setCommissionInputs(Object.fromEntries(result.items.map(item=>[item.categoryId,item.ratePercent==null?'':String(item.ratePercent)])));
      setNotice(value===null?'نرخ اختصاصی حذف شد و نرخ دسته والد اعمال می‌شود.':'نرخ پورسانت دسته‌بندی ذخیره شد؛ فقط سفارش‌های جدید از آن استفاده می‌کنند.');
    }catch(e){if(e instanceof ApiError&&e.status===401)onExpired();else setError(e instanceof Error?e.message:'ذخیره پورسانت دسته‌بندی ناموفق بود.');}
    finally{setBusy('');}
  }

  return <main className="workspace financial-core-workspace">
    <div className="page-heading"><div className="page-icon"><Wallet size={23}/></div><div><h1>هسته مالی دهات</h1><p>دفتر کل، نرخ کارسا، شارژ کیف پول و درخواست‌های نقد کردن</p></div><button className="icon-button" onClick={refresh} type="button" aria-label="بازخوانی"><RefreshCw size={17}/></button></div>
    {error&&<p className="catalog-notice error-message" role="alert">{error}</p>}
    {notice&&<p className="catalog-notice" role="status">{notice}</p>}
    {!dashboard?<div className="table-state">در حال دریافت اطلاعات مالی…</div>:<>
      <section className="karsha-policy-stats financial-summary-stats">
        <article><span>کل کارسای مشتریان</span><strong>{karsa.format(dashboard.wallets.totalKarsa)} کارسا</strong></article>
        <article><span>تعداد کیف پول‌ها</span><strong>{money.format(dashboard.wallets.customers)}</strong></article>
        <article><span>کارسای رزروشده</span><strong>{karsa.format(dashboard.wallets.reservedKarsa)} کارسا</strong></article>
        <article><span>نرخ منتشرشده</span><strong>{dashboard.currentRate?money.format(dashboard.currentRate.rateTomanPerKarsha)+' تومان':'تعیین نشده'}</strong></article>
        <article><span>شارژهای در انتظار</span><strong>{money.format(deposits.length)}</strong></article>
        <article><span>برداشت‌های در انتظار</span><strong>{money.format(withdrawals.length)}</strong></article>
      </section>

      <section className="tariff-card category-commission-card">
        <div className="transport-admin-section-heading"><div><h2><Coins size={18}/> پورسانت دسته‌بندی محصولات</h2><p>نرخ هر دسته مستقل است. اگر نرخ اختصاصی خالی باشد، نزدیک‌ترین دسته والد دارای نرخ اعمال می‌شود؛ در نبود نرخ بالادستی، پورسانت صفر است. تغییرات فقط روی سفارش‌های جدید اثر دارد و محاسبه و کسر پورسانت در تسویه نهایی انجام می‌شود.</p></div></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>دسته‌بندی</th><th>نرخ اختصاصی</th><th>نرخ مؤثر</th><th>منبع نرخ</th><th>عملیات</th></tr></thead><tbody>
          {categoryCommissions.map(item=><tr key={item.categoryId}>
            <td><span style={{paddingInlineStart:Math.max(0,item.level-1)*16}}>{item.path||item.name}</span><small>{item.isActive?'فعال':'غیرفعال'} · سطح {percent.format(item.level)}</small></td>
            <td><input className="financial-commission-rate" aria-label={'نرخ اختصاصی '+item.name+' درصد'} type="number" min="0" max="100" step="0.01" value={commissionInputs[item.categoryId]??''} placeholder="ارث از والد" onChange={event=>setCommissionInputs(current=>({...current,[item.categoryId]:event.target.value}))}/></td>
            <td>{percent.format(item.effectiveRatePercent)}٪</td>
            <td>{item.ratePercent!==null?'اختصاصی':item.sourceCategoryName?'ارث از '+item.sourceCategoryName:'پیش‌فرض صفر'}</td>
            <td><button className="primary-button" type="button" disabled={busy==='commission:'+item.categoryId} onClick={()=>saveCommission(item.categoryId)}>{busy==='commission:'+item.categoryId?'در حال ذخیره…':'ذخیره نرخ'}</button></td>
          </tr>)}
          {!categoryCommissions.length&&<tr><td colSpan={5}>دسته‌بندی‌ای برای تنظیم پورسانت وجود ندارد.</td></tr>}
        </tbody></table></div>
      </section>

      <section className="tariff-card">
        <div className="transport-admin-section-heading"><div><h2><Wallet size={18}/> تغییر واحد نمایش حساب مشتریان</h2><p>تغییرهای خودکار واحد حساب؛ فقط پس از صفر شدن موجودی، رزروها و سهمیه‌های فعال انجام می‌شوند.</p></div></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>مشتری</th><th>تغییر واحد</th><th>موجودی هنگام تغییر</th><th>نرخ ثبت‌شده (تومان)</th><th>زمان</th></tr></thead><tbody>
          {currencyChanges.map(item=><tr key={item._id}>
            <td>{item.member?.fullName||'مشتری'}<small>{item.member?.phone||item.memberId}</small></td>
            <td>{item.fromCurrency==='KARSA'?'کارسا':'ریال'} ← {item.toCurrency==='KARSA'?'کارسا':'ریال'}</td>
            <td>{karsa.format(item.balanceKarsa||0)} کارسا</td>
            <td>{item.rateTomanPerKarsha==null?'—':money.format(item.rateTomanPerKarsha)}</td>
            <td>{date.format(new Date(item.createdAt))}</td>
          </tr>)}
          {!currencyChanges.length&&<tr><td colSpan={5}>هنوز تغییری در واحد حساب ثبت نشده است.</td></tr>}
        </tbody></table></div>
      </section>

      <section className="tariff-card">
        <div className="transport-admin-section-heading"><div><h2><Coins size={18}/> پیشنهاد و انتشار نرخ کارسا</h2><p>مبنای خودکار نسخه فعلی، نرخ منتشرشده قبلی با درصد تعدیل است؛ مدیر نرخ نهایی را بازبینی و تأیید می‌کند.</p></div></div>
        <form className="karsha-rate-form" onSubmit={createRate}>
          <label>نرخ پیشنهادی هر کارسا (تومان)<input type="number" min="0.01" step="0.01" value={rate} onChange={e=>setRate(e.target.value)} required /></label>
          <label>درصد تعدیل نسبت به نرخ قبلی<input type="number" min="-90" max="500" step="0.01" value={adjustment} onChange={e=>setAdjustment(e.target.value)} /></label>
          <label>توضیحات تغییر<input value={note} onChange={e=>setNote(e.target.value)} maxLength={500} placeholder="علت یا مبنای پیشنهاد نرخ" /></label>
          <button className="primary-button" disabled={busy==='rate'}>ثبت پیشنهاد نرخ</button>
        </form>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>نسخه</th><th>نرخ تومان</th><th>نرخ پیشنهادی محاسباتی</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
          {rates.map(item=><tr key={item._id}><td>{money.format(item.version)}</td><td>{money.format(item.rateTomanPerKarsha)}</td><td>{money.format(item.suggestedRateToman||item.rateTomanPerKarsha)}</td><td>{statusLabel[item.status]||item.status}</td><td>{item.status==='proposed'?<button className="primary-button" disabled={busy===item._id} onClick={()=>approveRate(item._id)} type="button"><BadgeCheck size={15}/> تأیید و انتشار</button>:'—'}</td></tr>)}
          {!rates.length&&<tr><td colSpan={5}>هنوز نسخه نرخی ثبت نشده است.</td></tr>}
        </tbody></table></div>
      </section>

      <section className="tariff-card">
        <div className="transport-admin-section-heading"><div><h2><Banknote size={18}/> درخواست‌های شارژ بانکی</h2><p>شارژ درگاه آزمایشی به‌صورت خودکار و با برچسب آزمایشی ثبت می‌شود؛ این بخش برای بررسی انتقال بانکی است.</p></div></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>مشتری</th><th>مبلغ</th><th>کارسا</th><th>کد پیگیری</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
          {deposits.map(item=><tr key={item._id}><td>{item.member?.fullName||'مشتری'}<small>{item.member?.phone||item.memberId}</small></td><td>{money.format(item.amountToman)} تومان</td><td>{karsa.format(item.amountKarsa)}</td><td>{item.bankTransfer?.trackingCode||'—'}</td><td>{statusLabel[item.status]||item.status}</td><td><div className="financial-actions"><button className="primary-button" disabled={busy===item._id} onClick={()=>review('deposits',item._id,'approved')} type="button">تأیید</button><button className="secondary-button" disabled={busy===item._id} onClick={()=>review('deposits',item._id,'rejected')} type="button">رد</button></div></td></tr>)}
          {!deposits.length&&<tr><td colSpan={6}>درخواست شارژ بانکی در انتظار وجود ندارد.</td></tr>}
        </tbody></table></div>
      </section>

      <section className="tariff-card">
        <div className="transport-admin-section-heading"><div><h2><ShieldCheck size={18}/> درخواست نقد کردن کارسا</h2><p>پس از تأیید، انتقال بانکی را خارج از سامانه انجام دهید و سپس کد پیگیری را ثبت کنید.</p></div></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>مشتری</th><th>کارسای رزروشده</th><th>مبلغ تسویه</th><th>شبا</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>
          {withdrawals.map(item=><tr key={item._id}><td>{item.member?.fullName||'مشتری'}<small>{item.member?.phone||item.memberId}</small></td><td>{karsa.format(item.amountKarsa)}</td><td>{money.format(item.amountToman)} تومان</td><td dir="ltr">{item.iban||'—'}<small>{item.accountHolder||''}</small></td><td>{statusLabel[item.status]||item.status}</td><td><div className="financial-actions">{item.status==='pending'?<><button className="primary-button" disabled={busy===item._id} onClick={()=>review('withdrawals',item._id,'approved')} type="button">تأیید</button><button className="secondary-button" disabled={busy===item._id} onClick={()=>review('withdrawals',item._id,'rejected')} type="button">رد</button></>:<><input aria-label="کد پیگیری بانکی" value={tracking[item._id]||''} onChange={e=>setTracking(v=>({...v,[item._id]:e.target.value}))} placeholder="کد پیگیری"/><button className="primary-button" disabled={busy===item._id} onClick={()=>settle(item._id)} type="button">ثبت تسویه</button></>}</div></td></tr>)}
          {!withdrawals.length&&<tr><td colSpan={6}>درخواست نقد کردن در انتظار وجود ندارد.</td></tr>}
        </tbody></table></div>
      </section>

      <section className="tariff-card">
        <div className="transport-admin-section-heading"><div><h2><ShieldCheck size={18}/> تطبیق و کنترل مغایرت</h2><p>ابتدا سوابق قبلی کارسا را به دفتر کل منتقل کنید؛ سپس تطبیق کامل را اجرا کنید.</p></div><div className="financial-actions"><button className="secondary-button" type="button" disabled={busy==='migration'||migration?.done} onClick={migrateLegacy}>{busy==='migration'?'در حال انتقال…':migration?.done?'مهاجرت کامل شد':'انتقال سوابق قدیمی کارسا'}</button><button className="primary-button" type="button" disabled={busy==='reconciliation'} onClick={runReconcile}>{busy==='reconciliation'?'در حال بررسی…':'اجرای تطبیق مالی'}</button></div></div>
        {migration&&<p className="catalog-notice">مهاجرت سوابق: {money.format(migration.processed)} پردازش‌شده، {money.format(migration.skipped)} ردشده، {money.format(migration.remaining||0)} باقی‌مانده</p>}
        {!reconciliations.length?<div className="table-state">هنوز گزارش تطبیق اجرا نشده است.</div>:<div className="financial-reconciliation-results">
          {reconciliations.slice(0,5).map(run=><article key={run._id}>
            <header><strong>{run.status==='balanced'?'بدون مغایرت':'نیازمند بررسی'}</strong><time>{date.format(new Date(run.createdAt))}</time></header>
            <div className="karsha-policy-stats"><article><span>کیف پول بررسی‌شده</span><strong>{money.format(run.summary.walletsChecked)}</strong></article><article><span>اسناد بررسی‌شده</span><strong>{money.format(run.summary.journalsChecked)}</strong></article><article><span>اختلاف سهمیه</span><strong>{money.format(run.summary.walletLotMismatches)}</strong></article><article><span>اختلاف دفتر کل</span><strong>{money.format(run.summary.walletLedgerMismatches)}</strong></article><article><span>اختلاف رزرو برداشت</span><strong>{money.format(run.summary.withdrawalReserveMismatches)}</strong></article><article><span>اسناد نامتوازنه</span><strong>{money.format(run.summary.unbalancedJournals)}</strong></article></div>
            {run.issues?.length>0&&<details><summary>مشاهده موارد مغایرت ({money.format(run.issues.length)})</summary><pre>{JSON.stringify(run.issues.slice(0,20),null,2)}</pre></details>}
          </article>)}
        </div>}
      </section>

      <section className="tariff-card">
        <div className="transport-admin-section-heading"><div><h2><BookOpen size={18}/> اسناد دفتر کل</h2><p>اسناد ثبت‌شده تغییرناپذیر هستند؛ اصلاح فقط با سند معکوس انجام می‌شود.</p></div></div>
        <div className="table-scroll"><table className="data-table"><thead><tr><th>شماره سند</th><th>منبع</th><th>شرح</th><th>سطرها</th><th>تاریخ</th></tr></thead><tbody>
          {journals.map(j=><tr key={j._id}><td dir="ltr">{j.journalNumber}</td><td>{j.sourceType}</td><td>{j.description}</td><td>{j.entries?.length||0}</td><td>{date.format(new Date(j.createdAt))}</td></tr>)}
          {!journals.length&&<tr><td colSpan={5}>هنوز سندی برای نمایش وجود ندارد.</td></tr>}
        </tbody></table></div>
      </section>
    </>}
  </main>;
}
