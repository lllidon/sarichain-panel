import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Activity, Boxes, Clock3, Gauge, MapPin, Package, RefreshCw, Save, Truck, Weight, Play } from 'lucide-react';
import {
  ApiError, readLogisticsPolicy, readLogisticsShipments, saveLogisticsPolicy, runLogisticsBatching,
  type LogisticsPolicy, type LogisticsShipment, type LogisticsVehicleType,
} from '../../api';
import { number } from '../catalog/catalog';
import './LogisticsManagementView.css';

const vehicleTypes: LogisticsVehicleType[] = ['motorcycle', 'car', 'pickup', 'van', 'truckette', 'truck'];
const vehicleLabels: Record<LogisticsVehicleType,string> = {
  motorcycle: 'موتورسیکلت', car: 'سواری', pickup: 'وانت', van: 'ون', truckette: 'کامیونت', truck: 'کامیون',
};
const statusLabels: Record<string,string> = {
  offered: 'آماده پیشنهاد', accepting: 'در حال پذیرش', assigned: 'واگذار شده', completed: 'تکمیل شده',
  expired: 'منقضی', cancelled: 'لغو شده',
};
const dateTime = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' });

export default function LogisticsManagementView({ token, onExpired }: { token:string; onExpired:()=>void }) {
  const [policy,setPolicy]=useState<LogisticsPolicy>();
  const [shipments,setShipments]=useState<LogisticsShipment[]>([]);
  const [status,setStatus]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const [running,setRunning]=useState(false);
  const [revision,setRevision]=useState(0);
  const refresh=useCallback(()=>setRevision(v=>v+1),[]);

  useEffect(()=>{
    const controller=new AbortController();
    setError('');
    Promise.all([
      readLogisticsPolicy(token,controller.signal),
      readLogisticsShipments(token,status,controller.signal),
    ]).then(([nextPolicy,nextShipments])=>{
      if(controller.signal.aborted)return;
      setPolicy(nextPolicy);
      setShipments(Array.isArray(nextShipments)?nextShipments:[]);
    }).catch(reason=>{
      if(controller.signal.aborted)return;
      if(reason instanceof ApiError&&reason.status===401)onExpired();
      else setError(reason instanceof Error?reason.message:'دریافت اطلاعات هسته لجستیک ناموفق بود.');
    });
    return ()=>controller.abort();
  },[token,status,revision,onExpired]);

  const summary=useMemo(()=>{
    const offered=shipments.filter(item=>item.status==='offered').length;
    const assigned=shipments.filter(item=>item.status==='assigned').length;
    const margin=shipments.reduce((sum,item)=>sum+Number(item.financials?.platformLogisticsMarginKar??0),0);
    return {offered,assigned,margin};
  },[shipments]);

  function updateAggregation(key:keyof LogisticsPolicy['aggregation'],value:number|boolean) {
    setPolicy(current=>current?({...current,aggregation:{...current.aggregation,[key]:value}}):current);
  }
  function updateVehicle(type:LogisticsVehicleType,key:string,value:number|boolean) {
    setPolicy(current=>current?({...current,vehicleRules:{
      ...current.vehicleRules,[type]:{...current.vehicleRules[type],[key]:value},
    }}):current);
  }

  async function save(event:FormEvent) {
    event.preventDefault();
    if(!policy)return;
    setBusy(true);setError('');setNotice('');
    try{
      const saved=await saveLogisticsPolicy(token,{
        enabled:policy.enabled,
        aggregation:policy.aggregation,
        interprovincial:policy.interprovincial,
        vehicleRules:policy.vehicleRules,
      });
      setPolicy(saved);
      setNotice('سیاست‌های هسته لجستیک ذخیره شد.');
    }catch(reason){
      if(reason instanceof ApiError&&reason.status===401)onExpired();
      else setError(reason instanceof Error?reason.message:'ذخیره سیاست‌های لجستیک ناموفق بود.');
    }finally{setBusy(false);}
  }

  async function runBatching() {
    setRunning(true);setError('');setNotice('');
    try{
      const result=await runLogisticsBatching(token);
      setNotice(number.format(result.created)+' محموله جدید تشکیل شد.');
      refresh();
    }catch(reason){
      if(reason instanceof ApiError&&reason.status===401)onExpired();
      else setError(reason instanceof Error?reason.message:'اجرای موتور تجمیع ناموفق بود.');
    }finally{setRunning(false);}
  }

  return <main className="workspace logistics-workspace">
    <div className="page-heading">
      <div className="page-icon"><Boxes size={23}/></div>
      <div><h1>هسته لجستیک دهات</h1><p>مدیریت قواعد تخصیص ناوگان، تجمیع سفارش‌ها و محموله‌های حمل</p></div>
      <button className="icon-button" type="button" title="بازخوانی" onClick={refresh}><RefreshCw size={17}/></button>
    </div>
    {error&&<p className="catalog-notice error-message" role="alert">{error}</p>}
    {notice&&<p className="catalog-notice" role="status">{notice}</p>}
    {!policy?<div className="table-state" role="status">در حال دریافت سیاست‌های لجستیک…</div>:<>
      <section className="logistics-summary-grid">
        <article><span><Boxes size={17}/> محموله‌های آماده پذیرش</span><strong>{number.format(summary.offered)}</strong></article>
        <article><span><Truck size={17}/> محموله‌های واگذار شده</span><strong>{number.format(summary.assigned)}</strong></article>
        <article><span><Activity size={17}/> حاشیه لجستیکی محموله‌ها</span><strong>{number.format(summary.margin)} <small>کارسا</small></strong></article>
      </section>
      <form onSubmit={save}>
        <section className="tariff-card logistics-policy-card">
          <div className="transport-admin-section-heading">
            <div><h2><Gauge size={18}/> سیاست مرکزی لجستیک</h2><p>نسخه سیاست: {number.format(policy.version)} · تغییرات این بخش در بک‌اند اعمال می‌شوند.</p></div>
            <label className="logistics-toggle"><input type="checkbox" checked={policy.enabled} onChange={event=>setPolicy(current=>current?({...current,enabled:event.target.checked}):current)}/><span>موتور لجستیک فعال باشد</span></label>
          </div>
          <div className="logistics-policy-section">
            <header><b>موتور تجمیع سفارش‌ها</b><span>بررسی پیوسته سفارش‌های آماده بارگیری</span></header>
            <div className="tariff-grid">
              <label>تجمیع فعال باشد<input type="checkbox" checked={policy.aggregation.enabled} onChange={event=>updateAggregation('enabled',event.target.checked)}/></label>
              <label>فاصله بررسی (ثانیه)<input type="number" min="15" max="3600" value={policy.aggregation.scanIntervalSeconds} onChange={event=>updateAggregation('scanIntervalSeconds',Number(event.target.value))}/></label>
              <label>حداقل تعداد سفارش<input type="number" min="2" max="100" value={policy.aggregation.minOrders} onChange={event=>updateAggregation('minOrders',Number(event.target.value))}/></label>
              <label>حداکثر تعداد سفارش<input type="number" min="2" max="100" value={policy.aggregation.maxOrders} onChange={event=>updateAggregation('maxOrders',Number(event.target.value))}/></label>
              <label>شعاع نزدیکی مبدأ (km)<input type="number" min="0.1" max="200" step="0.1" value={policy.aggregation.pickupRadiusKm} onChange={event=>updateAggregation('pickupRadiusKm',Number(event.target.value))}/></label>
              <label>شعاع نزدیکی مقصد (km)<input type="number" min="0.1" max="500" step="0.1" value={policy.aggregation.destinationRadiusKm} onChange={event=>updateAggregation('destinationRadiusKm',Number(event.target.value))}/></label>
              <label>مهلت پیشنهاد (دقیقه)<input type="number" min="1" max="1440" value={policy.aggregation.maxOfferMinutes} onChange={event=>updateAggregation('maxOfferMinutes',Number(event.target.value))}/></label>
              <label>حداقل صرفه‌جویی (کارسا)<input type="number" min="0" step="0.0001" value={policy.aggregation.minSavingsKar} onChange={event=>updateAggregation('minSavingsKar',Number(event.target.value))}/></label>
              <label>نسبت هزینه راننده<input type="number" min="0.01" max="1" step="0.01" value={policy.aggregation.driverCostRatio} onChange={event=>updateAggregation('driverCostRatio',Number(event.target.value))}/></label>
              <label>حداکثر توقف بارگیری<input type="number" min="1" max="100" value={policy.aggregation.maxPickupStops} onChange={event=>updateAggregation('maxPickupStops',Number(event.target.value))}/></label>
              <label>حداکثر توقف تخلیه<input type="number" min="1" max="100" value={policy.aggregation.maxDropoffStops} onChange={event=>updateAggregation('maxDropoffStops',Number(event.target.value))}/></label>
            </div>
            <p className="transport-hub-note">نسبت هزینه راننده در مقدار اولیه ۰٫۸ است؛ یعنی از مجموع کرایه دریافتی، ۸۰٪ هزینه حمل و ۲۰٪ حاشیه لجستیکی دهات محاسبه می‌شود. کرایه مشتری تغییر نمی‌کند.</p>
          </div>
          <div className="logistics-policy-section">
            <header><b>حمل بین‌استانی</b><span>تشکیل محموله بر اساس حداقل بار اقتصادی و مهلت انتظار</span></header>
            <div className="tariff-grid">
              <label>حمل بین‌استانی فعال باشد<input type="checkbox" checked={policy.interprovincial.enabled} onChange={event=>setPolicy(current=>current?({...current,interprovincial:{...current.interprovincial,enabled:event.target.checked}}):current)}/></label>
              <label>حداقل تعداد سفارش<input type="number" min={policy.aggregation.minOrders} max={policy.aggregation.maxOrders} value={policy.interprovincial.minOrders} onChange={event=>setPolicy(current=>current?({...current,interprovincial:{...current.interprovincial,minOrders:Number(event.target.value)}}):current)}/></label>
              <label>حداقل وزن محموله (kg)<input type="number" min="0" step="1" value={policy.interprovincial.minWeightKg} onChange={event=>setPolicy(current=>current?({...current,interprovincial:{...current.interprovincial,minWeightKg:Number(event.target.value)}}):current)}/></label>
              <label>حداقل حجم محموله (m³)<input type="number" min="0" step="0.1" value={policy.interprovincial.minVolumeM3} onChange={event=>setPolicy(current=>current?({...current,interprovincial:{...current.interprovincial,minVolumeM3:Number(event.target.value)}}):current)}/></label>
              <label>حداکثر زمان انتظار (ساعت)<input type="number" min="1" max="720" value={policy.interprovincial.maxWaitHours} onChange={event=>setPolicy(current=>current?({...current,interprovincial:{...current.interprovincial,maxWaitHours:Number(event.target.value)}}):current)}/></label>
            </div>
            <p className="transport-hub-note">تا زمان تکمیل حداقل بار، پیشنهاد حمل بین‌استانی به ناوگان سنگین ارسال نمی‌شود. پس از پایان مهلت، امکان پیشنهاد مستقل طبق ظرفیت و سیاست وسیله بررسی می‌شود.</p>
          </div>
          <div className="logistics-policy-section">
            <header><b>قواعد تخصیص ناوگان</b><span>نوع وسیله، حداقل بار اقتصادی و محدودیت ظرفیت</span></header>
            <div className="logistics-vehicle-rules">
              {vehicleTypes.map(type=>{
                const rule=policy.vehicleRules[type];
                return <article className="logistics-vehicle-rule" key={type}>
                  <h3>{vehicleLabels[type]}</h3>
                  <div className="logistics-rule-flags">
                    <label><input type="checkbox" checked={rule.allowSingleOrder} onChange={event=>updateVehicle(type,'allowSingleOrder',event.target.checked)}/> پیشنهاد تکی</label>
                    <label><input type="checkbox" checked={rule.allowConsolidated} onChange={event=>updateVehicle(type,'allowConsolidated',event.target.checked)}/> پیشنهاد تجمیعی</label>
                    <label><input type="checkbox" checked={rule.supportsRefrigeration} onChange={event=>updateVehicle(type,'supportsRefrigeration',event.target.checked)}/> زنجیره سرد</label>
                    <label><input type="checkbox" checked={rule.supportsFragile} onChange={event=>updateVehicle(type,'supportsFragile',event.target.checked)}/> بار حساس و شکستنی</label>
                  </div>
                  <div className="tariff-grid">
                    <label>حداقل وزن قابل پیشنهاد (kg)<input type="number" min="0" step="1" value={rule.minBillableWeightKg} onChange={event=>updateVehicle(type,'minBillableWeightKg',Number(event.target.value))}/></label>
                    <label>حداقل درصد ظرفیت<input type="number" min="0" max="1" step="0.01" value={rule.minFillRatio} onChange={event=>updateVehicle(type,'minFillRatio',Number(event.target.value))}/></label>
                    <label>حداکثر تعداد توقف<input type="number" min="1" max="100" value={rule.maxStops} onChange={event=>updateVehicle(type,'maxStops',Number(event.target.value))}/></label>
                    <label>ظرفیت حجمی پیش‌فرض (m³)<input type="number" min="0.01" step="0.01" value={rule.defaultCapacityM3} onChange={event=>updateVehicle(type,'defaultCapacityM3',Number(event.target.value))}/></label>
                    <label>تأخیر پیشنهاد تکی (دقیقه)<input type="number" min="0" max="10080" value={rule.singleFallbackAfterMinutes} onChange={event=>updateVehicle(type,'singleFallbackAfterMinutes',Number(event.target.value))}/></label>
                  </div>
                </article>;
              })}
            </div>
          </div>
          <div className="tariff-actions">
            <small>ظرفیت وزنی از مشخصات تأییدشده وسیله نقلیه خوانده می‌شود؛ ظرفیت حجمی در صورت ثبت، بر مقدار پیش‌فرض اولویت دارد. محموله زنجیره سرد فقط به وسیله‌ای پیشنهاد می‌شود که اتاق آن در پرونده راننده «یخچال‌دار» ثبت شده و این قابلیت در سیاست همین نوع وسیله فعال باشد.</small>
            <button className="primary-button" type="submit" disabled={busy}><Save size={16}/>{busy?'در حال ذخیره…':'ذخیره سیاست لجستیک'}</button>
          </div>
        </section>
      </form>
    </>}
    <section className="tariff-card logistics-shipments-card">
      <div className="transport-admin-section-heading">
        <div><h2><Package size={18}/> محموله‌ها</h2><p>محموله‌های تشکیل‌شده توسط موتور تجمیع و وضعیت تخصیص آن‌ها</p></div>
        <div className="logistics-shipments-actions">
          <select aria-label="فیلتر وضعیت محموله" value={status} onChange={event=>setStatus(event.target.value)}>
            <option value="">همه وضعیت‌ها</option>
            <option value="offered">آماده پذیرش</option>
            <option value="assigned">واگذار شده</option>
            <option value="completed">تکمیل شده</option>
            <option value="expired">منقضی</option>
            <option value="cancelled">لغو شده</option>
          </select>
          <button type="button" className="transport-reset-button" onClick={runBatching} disabled={running}><Play size={15}/>{running?'در حال اجرا…':'اجرای بررسی تجمیع'}</button>
        </div>
      </div>
      {shipments.length===0?<div className="table-state">محموله‌ای با این وضعیت ثبت نشده است.</div>
        :<div className="table-scroll" tabIndex={0} aria-label="فهرست محموله‌های لجستیک">
          <table className="compact-table">
            <thead><tr><th>محموله</th><th>سفارش‌ها</th><th>وزن / حجم</th><th>کرایه مشتریان</th><th>پرداخت راننده</th><th>حاشیه دهات</th><th>وضعیت</th><th>زمان</th></tr></thead>
            <tbody>{shipments.map(item=><tr key={item._id}>
              <th scope="row"><bdi>{item._id}</bdi></th>
              <td>{number.format(item.orderIds?.length??0)}</td>
              <td>{number.format(item.totalWeightKg)} kg · {number.format(item.totalVolumeM3)} m³</td>
              <td>{number.format(item.financials?.customerFreightTotalKar??0)} کارسا</td>
              <td>{number.format(item.financials?.driverPayoutTotalKar??0)} کارسا</td>
              <td>{number.format(item.financials?.platformLogisticsMarginKar??0)} کارسا</td>
              <td><span className={item.status==='assigned'?'status active':'status'}>{statusLabels[item.status]||item.status}</span></td>
              <td>{item.createdAt?dateTime.format(new Date(item.createdAt)):'—'}</td>
            </tr>)}</tbody>
          </table>
        </div>}
    </section>
  </main>;
}
