import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { ApiError, deleteCatalog, readCatalogChoices, readCatalogSaleUnits, saveCatalog, uploadCatalogImage, type CatalogSaleUnit } from '../../api';
import { type CatalogItem, type Section } from './catalog';
import TagManager from './TagManager';

export type EditorMode = 'create' | 'edit' | 'quick' | 'delete';
const titles = { create: 'افزودن رکورد', edit: 'ویرایش کامل', quick: 'ویرایش سریع', delete: 'حذف رکورد' };
const packageConvertibleDimensions = ['count', 'mass', 'volume', 'length', 'area'];
const compatibleUnitDimensions = (base: string, secondary: string) =>
  base === secondary ||
  (base === 'package' && packageConvertibleDimensions.includes(secondary)) ||
  (secondary === 'package' && packageConvertibleDimensions.includes(base));
const normalizeUnitLabel = (value: string) => value.trim().replace(/\s+/g, '').replace(/[يى]/g, 'ی').replace(/ك/g, 'ک');

export default function CatalogEditor({ section, mode, item, token, onClose, onSaved, onExpired }: {
  section: Section; mode: EditorMode; item?: CatalogItem; token: string;
  onClose: () => void; onSaved: () => void; onExpired: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saleUnits, setSaleUnits] = useState(() => (item?.saleUnits ?? []).map(unit => ({ ...unit, quantity: String(unit.quantity) })));
  const [standardUnits, setStandardUnits] = useState<CatalogSaleUnit[]>([]);
  const [baseUnitCode, setBaseUnitCode] = useState(() => item?.saleUnitCode ?? (item?.saleUnit ? `legacy:${item.saleUnit}` : ''));
  const [kind, setKind] = useState(item?.kind ?? 'master');
  const [tags, setTags] = useState(item?.tagIds ?? []);
  const [categories, setCategories] = useState<CatalogItem[]>([]);
  const [brands, setBrands] = useState<CatalogItem[]>([]);
  const [masters, setMasters] = useState<CatalogItem[]>([]);
  const [choicesStatus, setChoicesStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [gallery, setGallery] = useState(item?.gallery ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const full = mode === 'edit' || mode === 'create';
  const masterChoice = full && section === 'products' && mode === 'create';
  const needChoices = full && section !== 'brands';

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (!needChoices) return;
    const controller = new AbortController();
    Promise.all([
      readCatalogChoices('categories', token, controller.signal),
      section === 'products' ? readCatalogChoices('brands', token, controller.signal) : Promise.resolve([]),
      masterChoice ? readCatalogChoices('products', token, controller.signal) : Promise.resolve([]),
      section === 'products' ? readCatalogSaleUnits(token, controller.signal) : Promise.resolve([]),
    ]).then(([categoryRows, brandRows, productRows, unitRows]) => {
      if (controller.signal.aborted) return;
      setCategories(categoryRows);
      setBrands(brandRows);
      setMasters(productRows.filter(product => product.kind === 'master'));
      setStandardUnits(unitRows);
      setChoicesStatus('ready');
    }).catch(error => {
      if (controller.signal.aborted) return;
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setChoicesStatus('error');
    });
    return () => controller.abort();
  }, [needChoices, section, masterChoice, token, onExpired]);

  useEffect(() => {
    if (!item || item.saleUnitCode || !item.saleUnit || !standardUnits.length) return;
    const legacy = normalizeUnitLabel(item.saleUnit);
    const match = standardUnits.find(unit => unit.code.toLowerCase() === legacy.toLowerCase() || normalizeUnitLabel(unit.name) === legacy);
    if (match) setBaseUnitCode(match.code);
  }, [item, standardUnits]);

  const baseUnit = standardUnits.find(unit => unit.code === baseUnitCode);
  function secondaryOptionsFor(index: number) {
    const current = saleUnits[index];
    const usedByOtherRows = new Set(saleUnits.filter((_, rowIndex) => rowIndex !== index).map(unit => unit.code).filter(Boolean));
    const options = standardUnits.filter(unit => unit.code !== baseUnitCode && !usedByOtherRows.has(unit.code) &&
      (!baseUnit || compatibleUnitDimensions(baseUnit.dimension, unit.dimension)));
    if (current?.code && !options.some(unit => unit.code === current.code)) {
      options.unshift({ code: current.code, name: current.name || current.code, dimension: 'package', symbol: '' });
    }
    return options;
  }

  function parentChoices() {
    const blocked = new Set<string>();
    if (item) {
      blocked.add(item._id);
      for (let pass = 0; pass < 2; pass++) {
        for (const category of categories) {
          if (category.parentId && blocked.has(category.parentId._id)) blocked.add(category._id);
        }
      }
    }
    return categories.filter(category => !blocked.has(category._id) && (category.level ?? 3) < 3);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    const numeric = (key: string) => value(key) ? Number(value(key)) : undefined;
    try {
      if (mode === 'delete' && item) {
        await deleteCatalog(section, token, item._id);
      } else {
        const body: Record<string, unknown> = { name: value('name'), isActive: form.get('isActive') === 'on' };
        if (full) {
          for (const field of ['slug', 'imageUrl', 'thumbnailUrl', 'shortDescription', 'description']) body[field] = value(field);
          body.tagIds = tags.map(tag => tag._id);
          if (section === 'categories') body.parentId = value('parentId') || null;
          if (section === 'products') {
            body.kind = kind;
            body.sku = value('sku');
            body.itemId = value('itemId');
            const urls = [...gallery];
            for (const file of files) {
              if (file.size > 2 * 1024 * 1024) throw new Error('حجم هر تصویر باید حداکثر ۲ مگابایت باشد.');
              urls.push((await uploadCatalogImage(file, token)).url);
            }
            body.gallery = [...new Set(urls)];
            const min = numeric('priceMin');
            const max = numeric('priceMax');
            if ((min === undefined) !== (max === undefined) || (min !== undefined && max !== undefined && min > max)) {
              throw new Error('هر دو حد قیمت را وارد کنید و حداکثر را کمتر از حداقل نگذارید.');
            }
            body.price = min === undefined ? null : { min, max };
            const selectedBaseUnitCode = value('saleUnitCode');
            const selectedBaseUnit = standardUnits.find(unit => unit.code === selectedBaseUnitCode);
            if (selectedBaseUnit) {
              body.saleUnitCode = selectedBaseUnit.code;
              body.saleUnit = selectedBaseUnit.name;
            } else if (item && item.saleUnitCode && selectedBaseUnitCode === item.saleUnitCode) {
              body.saleUnitCode = item.saleUnitCode;
              body.saleUnit = item.saleUnit || item.saleUnitCode;
            } else if (item?.saleUnit && selectedBaseUnitCode === `legacy:${item.saleUnit}`) {
              body.saleUnit = item.saleUnit;
            } else {
              throw new Error('واحد اصلی محصول را از فهرست انتخاب کنید.');
            }
            body.maxOrderQuantity = numeric('maxOrderQuantity') ?? null;
            const secondaryCodes = saleUnits.map(unit => unit.code.trim());
            if (secondaryCodes.some(code => !code) || new Set(secondaryCodes).size !== secondaryCodes.length || secondaryCodes.includes(selectedBaseUnitCode)) {
              throw new Error('واحدهای فرعی باید از فهرست انتخاب شوند و با واحد اصلی یا یکدیگر تکراری نباشند.');
            }
            body.saleUnits = saleUnits.map(unit => {
              const selected = standardUnits.find(option => option.code === unit.code);
              return { code: unit.code.trim(), name: selected?.name ?? unit.name.trim(), quantity: Number(unit.quantity) };
            });
            const dimensions = ['lengthMm', 'widthMm', 'heightMm'] as const;
            const hasDimensions = dimensions.some(key => value(key));
            if (hasDimensions && dimensions.some(key => !value(key))) throw new Error('هر سه بُعد بسته را وارد کنید.');
            const temperatureMinC = numeric('temperatureMinC');
            const temperatureMaxC = numeric('temperatureMaxC');
            if ((temperatureMinC === undefined) !== (temperatureMaxC === undefined) ||
                (temperatureMinC !== undefined && temperatureMaxC !== undefined && temperatureMinC > temperatureMaxC)) {
              throw new Error('برای زنجیره سرد، هر دو حد دما را وارد کنید و حداقل را بیشتر از حداکثر نگذارید.');
            }
            body.physical = {
              standardDensityKgM3: numeric('standardDensityKgM3'), shippingWeightG: numeric('shippingWeightG'),
              requiresRefrigeration: form.get('requiresRefrigeration') === 'on', fragile: form.get('fragile') === 'on',
              temperatureMinC, temperatureMaxC,
              ...(hasDimensions && { shippingDimensions: Object.fromEntries(dimensions.map(key => [key, numeric(key)])) }),
            };
            const optionRows = value('options').split('\n').filter(line => line.trim());
            body.options = optionRows.map(line => {
              const [name, ...rest] = line.split('=');
              const optionValue = rest.join('=').trim();
              if (!name.trim() || !optionValue) throw new Error('هر مشخصه باید در یک خط و به صورت «نام=مقدار» باشد.');
              return { name: name.trim(), value: optionValue };
            });
            if (kind === 'variant') {
              if (mode === 'create') body.masterId = value('masterId');
              body.priceAdjustment = numeric('priceAdjustment') ?? 0;
            } else {
              body.categoryId = value('categoryId');
              body.brandId = value('brandId') || null;
              if (value('amount')) body.basePrice = { amount: numeric('amount'), currency: value('currency') };
            }
          }
        }
        await saveCatalog(section, token, body, item?._id);
      }
      dialog.current?.close();
      onSaved();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onExpired();
      else setError(error instanceof Error && error.message ? error.message : 'ذخیره تغییرات ممکن نشد.');
    } finally { setBusy(false); }
  }

  const physical = item?.physical;
  return (
    <dialog ref={dialog} className="catalog-editor" aria-labelledby="editor-title"
      onCancel={event => { if (busy) event.preventDefault(); }} onClose={onClose}>
      <div className="editor-heading">
        <h2 id="editor-title">{titles[mode]}</h2>
        <button type="button" className="icon-button" aria-label="بستن فرم" disabled={busy} onClick={() => dialog.current?.close()}><X size={18} /></button>
      </div>
      <form onSubmit={submit}>
        {mode === 'delete' ? <p>«{item?.name}» حذف شود؟</p> : (!needChoices || choicesStatus === 'ready') && (
          <fieldset className="editor-fields" disabled={busy}>
            <label>نام<input name="name" defaultValue={item?.name} maxLength={160} required autoFocus /></label>
            <label className="editor-checkbox"><input name="isActive" type="checkbox" defaultChecked={item?.isActive ?? true} /> فعال</label>
            {full && (
              <>
                <label>نشانی خوانا (slug)<input name="slug" dir="ltr" defaultValue={item?.slug} maxLength={160} required /></label>
                {section === 'categories' && (
                  <label>دسته والد
                    <select aria-label="دسته والد" name="parentId" defaultValue={item?.parentId?._id ?? ''}>
                      <option value="">بدون والد (سطح اول)</option>
                      {parentChoices().map(category => <option key={category._id} value={category._id}>{category.parentId ? `${category.parentId.name} / ` : ''}{category.name}</option>)}
                    </select>
                  </label>
                )}
                {section === 'products' && (
                  <>
                    <label>SKU<input name="sku" dir="ltr" defaultValue={item?.sku} maxLength={64} required /></label>
                    <label>شناسه حسابداری<input name="itemId" dir="ltr" defaultValue={item?.itemId} maxLength={100} /></label>
                    <label>نوع محصول
                      <select value={kind} disabled={mode === 'edit'} onChange={event => setKind(event.target.value as typeof kind)}>
                        <option value="master">محصول اصلی</option><option value="variant">گزینه محصول</option>
                      </select>
                    </label>
                    {kind === 'variant' ? (
                      <>
                        {mode === 'create' ? <label>محصول اصلی<select aria-label="محصول اصلی" name="masterId" required><option value="">انتخاب محصول</option>{masters.map(master => <option key={master._id} value={master._id}>{master.name} · {master.sku}</option>)}</select></label>
                          : <label>محصول اصلی<input value={item?.masterId?.name ?? ''} readOnly /></label>}
                        <label>تعدیل قیمت<input name="priceAdjustment" type="number" step="1" defaultValue={item?.priceAdjustment ?? 0} /></label>
                      </>
                    ) : (
                      <>
                        <label>دسته‌بندی<select aria-label="دسته‌بندی" name="categoryId" defaultValue={item?.categoryId?._id ?? ''} required>
                          <option value="">انتخاب دسته سطح دوم یا سوم</option>
                          {categories.filter(category => (category.level ?? 0) >= 2).map(category => <option key={category._id} value={category._id}>{category.parentId ? `${category.parentId.name} / ` : ''}{category.name}</option>)}
                        </select></label>
                        <label>برند<select aria-label="برند" name="brandId" defaultValue={item?.brandId?._id ?? ''}>
                          <option value="">بدون برند</option>{brands.map(brand => <option key={brand._id} value={brand._id}>{brand.name}</option>)}
                        </select></label>
                        <label>مبلغ پایهٔ قدیمی<input name="amount" type="number" step="1" min="0" max={Number.MAX_SAFE_INTEGER} defaultValue={item?.basePrice?.amount} /></label>
                        <label>کد ارز<input name="currency" dir="ltr" pattern="[A-Za-z]{3}" defaultValue={item?.basePrice?.currency ?? 'IRR'} required /></label>
                      </>
                    )}
                    <label>حداقل قیمت مجاز عرضه (کارسا)<input name="priceMin" type="number" min="0" max="1000000" step="0.000001" defaultValue={item?.price?.min} /></label>
                    <label>حداکثر قیمت مجاز عرضه (کارسا)<input name="priceMax" type="number" min="0" max="1000000" step="0.000001" defaultValue={item?.price?.max} /></label>
                    <small className="editor-wide">قیمت تولیدکننده باید داخل این بازه باشد. در صورت خالی بودن بازه، بازه پیش‌فرض ۰ تا ۲ کارسا برای ثبت عرضه اعمال می‌شود.</small>
                    <fieldset className="editor-wide sale-unit-editor catalog-gallery-editor">
                      <legend>گالری محصول</legend>
                      {gallery.length > 0 && <ul>
                        {gallery.map((url, index) => <li key={url}>
                          <img src={url.startsWith('/web/catalog-images/') ? '/api' + url : url} alt={`تصویر ${index + 1}`} />
                          <button type="button" onClick={() => setGallery(current => current.filter(value => value !== url))}>حذف تصویر</button>
                        </li>)}
                      </ul>}
                      <label>تصاویر محصول<input type="file" accept="image/jpeg,image/png,image/webp" multiple
                        disabled={gallery.length === 8} onChange={event => {
                          const selected = Array.from(event.target.files ?? []);
                          if (selected.length + gallery.length > 8 || selected.some(file => file.size > 2 * 1024 * 1024)) {
                            event.target.value = '';
                            setFiles([]);
                            setError('حداکثر ۸ تصویر و تا ۲ مگابایت برای هر تصویر انتخاب کنید.');
                            return;
                          }
                          setFiles(selected);
                          setError('');
                        }} /></label>
                      <small>{files.length ? `${files.length} تصویر بعد از ذخیره بارگذاری می‌شود.` : 'JPEG، PNG یا WebP، حداکثر ۸ تصویر'}</small>
                    </fieldset>
                    <fieldset className="editor-wide sale-unit-editor">
                      <legend>واحدهای فروش</legend>
                      <label>سقف خرید در هر سفارش (واحد اصلی)
                        <input name="maxOrderQuantity" type="number" min="1" max={Number.MAX_SAFE_INTEGER} step="1"
                          defaultValue={item?.maxOrderQuantity ?? ''} placeholder="بدون سقف تعیین‌شده" />
                      </label>
                      <label>واحد اصلی
                        <select name="saleUnitCode" value={baseUnitCode} onChange={event => setBaseUnitCode(event.target.value)} required>
                          <option value="">انتخاب واحد اصلی</option>
                          {standardUnits.map(unit => <option key={unit.code} value={unit.code}>{unit.name} ({unit.code})</option>)}
                          {baseUnitCode && !standardUnits.some(unit => unit.code === baseUnitCode) &&
                            <option value={baseUnitCode}>واحد فعلی ثبت‌شده (قدیمی): {item?.saleUnit || baseUnitCode}</option>}
                        </select>
                      </label>
                      {saleUnits.map((unit, index) => <div className="sale-unit-row" key={index}>
                        <label>واحد فرعی
                          <select value={unit.code} required onChange={event => {
                            const selected = standardUnits.find(option => option.code === event.target.value);
                            setSaleUnits(rows => rows.map((row, rowIndex) => rowIndex === index
                              ? { ...row, code: event.target.value, name: selected?.name ?? row.name }
                              : row));
                          }}>
                            <option value="">انتخاب واحد فرعی</option>
                            {secondaryOptionsFor(index).map(option => {
                              const compatible = !baseUnit || compatibleUnitDimensions(baseUnit.dimension, option.dimension);
                              const legacy = !standardUnits.some(standard => standard.code === option.code);
                              return <option key={option.code} value={option.code}>
                                {option.name} ({option.code}){legacy ? ' · قدیمی' : !compatible ? ' · واحد فعلی ناسازگار' : ''}
                              </option>;
                            })}
                          </select>
                        </label>
                        <label>تعداد واحد اصلی در هر واحد فرعی<input type="number" min="2" max="1000" step="1" value={unit.quantity} required
                          onChange={event => setSaleUnits(rows => rows.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value } : row))} /></label>
                        <button type="button" onClick={() => setSaleUnits(rows => rows.filter((_, rowIndex) => rowIndex !== index))}>حذف واحد</button>
                      </div>)}
                      <button type="button" disabled={saleUnits.length >= 6}
                        onClick={() => setSaleUnits(rows => [...rows, { code: '', name: '', quantity: '' }])}>افزودن واحد فرعی</button>
                    </fieldset>
                    <details className="editor-wide editor-details">
                      <summary>مشخصات فیزیکی و گزینه‌ها</summary>
                      <div className="editor-fields">
                        <p className="editor-wide shipping-default-note">پیش‌فرض محاسبه حمل در فروشگاه: اگر وزن واقعی ثبت نشود، ۱۰۰۰ گرم برای هر واحد منظور می‌شود. اگر ابعاد ثبت نشود، حجم از وزن و چگالی استاندارد ۲۵۰ kg/m³ برآورد می‌شود (برای وزن پیش‌فرض، حدود ۴ لیتر). این مقادیر تخمینی‌اند و جای اطلاعات واقعی را نمی‌گیرند.</p>
                        <label>چگالی استاندارد (kg/m³)<input type="number" step="any" name="standardDensityKgM3" min="0.000001" max="10000" defaultValue={physical?.standardDensityKgM3} placeholder="۲۵۰ · پیش‌فرض سامانه" /></label>
                        <label>وزن حمل (گرم)<input type="number" step="any" name="shippingWeightG" min="0.000001" max="100000000" defaultValue={physical?.shippingWeightG} placeholder="۱۰۰۰ · پیش‌فرض حمل" /></label>
                        <label>طول (میلی‌متر)<input type="number" step="any" name="lengthMm" min="0.000001" max="100000" defaultValue={physical?.shippingDimensions?.lengthMm} placeholder="در صورت نبود، تخمین حجمی" /></label>
                        <label>عرض (میلی‌متر)<input type="number" step="any" name="widthMm" min="0.000001" max="100000" defaultValue={physical?.shippingDimensions?.widthMm} placeholder="در صورت نبود، تخمین حجمی" /></label>
                        <label>ارتفاع (میلی‌متر)<input type="number" step="any" name="heightMm" min="0.000001" max="100000" defaultValue={physical?.shippingDimensions?.heightMm} placeholder="در صورت نبود، تخمین حجمی" /></label>
                        <label className="editor-checkbox"><input type="checkbox" name="requiresRefrigeration" defaultChecked={physical?.requiresRefrigeration ?? false} /> نیازمند حمل یخچالی / زنجیره سرد</label>
                        <label>حداقل دمای مجاز (°C)<input type="number" step="0.1" min="-80" max="80" name="temperatureMinC" defaultValue={physical?.temperatureMinC} /></label>
                        <label>حداکثر دمای مجاز (°C)<input type="number" step="0.1" min="-80" max="80" name="temperatureMaxC" defaultValue={physical?.temperatureMaxC} /></label>
                        <label className="editor-checkbox"><input type="checkbox" name="fragile" defaultChecked={physical?.fragile ?? false} /> کالای حساس یا شکستنی</label>
                        <label className="editor-wide">گزینه‌ها (هر خط: نام=مقدار)<textarea name="options" rows={3} defaultValue={item?.options?.map(option => `${option.name}=${option.value}`).join('\n')} /></label>
                      </div>
                    </details>
                  </>
                )}
                <label>آدرس تصویر اصلی<input name="imageUrl" dir="ltr" defaultValue={item?.imageUrl} maxLength={2048} /></label>
                <label>آدرس تصویر کوچک<input name="thumbnailUrl" dir="ltr" defaultValue={item?.thumbnailUrl} maxLength={2048} /></label>
                <label className="editor-wide">توضیح کوتاه<input name="shortDescription" defaultValue={item?.shortDescription} maxLength={500} /></label>
                <label className="editor-wide">توضیح کامل<textarea name="description" rows={4} defaultValue={item?.description} maxLength={20000} /></label>
                <TagManager value={tags} onChange={setTags} token={token} onExpired={onExpired} />
              </>
            )}
          </fieldset>
        )}
        {needChoices && choicesStatus === 'loading' && <p role="status">در حال دریافت گزینه‌ها…</p>}
        {needChoices && choicesStatus === 'error' && <p className="editor-error" role="alert">دریافت گزینه‌ها انجام نشد. فرم را دوباره باز کنید.</p>}
        {error && <p className="editor-error" role="alert">{error}</p>}
        <div className="editor-actions">
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>انصراف</button>
          <button className={mode === 'delete' ? 'danger-button' : 'save-button'} type="submit"
            disabled={busy || (needChoices && choicesStatus !== 'ready')}>
            {busy ? 'در حال ثبت…' : mode === 'delete' ? 'حذف قطعی' : 'ذخیره'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
