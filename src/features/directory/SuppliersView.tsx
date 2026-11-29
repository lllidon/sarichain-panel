import { Fragment, useEffect, useRef, useState, type FormEvent } from 'react';
import { BookUser, ChevronDown, ChevronUp, FileText, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  ApiError, listSuppliers, readSupplierCategories, saveSupplier, updateSupplierProduct,
  uploadCatalogImage, uploadSupplierCatalogAsset,
} from '../../api';
import TagManager from '../catalog/TagManager';
import { number } from '../catalog/catalog';
import LocationFields from '../locations/LocationFields';
import type { Supplier, SupplierCategory, SupplierPage, SupplierProduct } from './suppliers';

const fields = [
  ['name', 'نام شرکت یا فروشگاه', 160, true],
  ['contactName', 'نام رابط', 120],
  ['phone', 'تلفن اصلی', 20, true],
  ['alternatePhone', 'تلفن دوم', 20],
  ['email', 'ایمیل', 254],
  ['website', 'وب‌سایت', 2048],
  ['hours', 'ساعت پاسخ‌گویی', 180],
  ['address', 'نشانی', 500],
  ['description', 'معرفی شرکت و حوزه فعالیت', 1500],
] as const;
const metrics = [
  ['priority', 'اولویت معرفی', 100],
  ['feedbackCount', 'کل بازخورد', 1000000],
  ['positiveFeedbackCount', 'بازخورد مثبت', 1000000],
] as const;
type EditableProduct = SupplierProduct & { imageFile?: File };

function SupplierEditor({ supplier, categories, token, onClose, onSaved, onInlineSaved, onExpired }: {
  supplier?: Supplier; categories: SupplierCategory[]; token: string;
  onClose: () => void; onSaved: () => void; onInlineSaved: () => void; onExpired: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const catalogFileInput = useRef<HTMLInputElement>(null);
  const [record, setRecord] = useState(supplier);
  const [success, setSuccess] = useState('');
  const [tags, setTags] = useState(supplier?.tagIds ?? []);
  const [products, setProducts] = useState<EditableProduct[]>(() => supplier?.products?.map(item => ({ ...item })) ?? []);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [inlineSaving, setInlineSaving] = useState<Record<string, boolean>>({});
  const [inlineErrors, setInlineErrors] = useState<Record<string, string>>({});
  const inlineBusy = Object.values(inlineSaving).some(Boolean);
  const inlineQueue = useRef<Record<string, Promise<void>>>({});
  const inlinePending = useRef<Record<string, Pick<SupplierProduct, 'title' | 'categoryId' | 'subcategoryId'>>>({});
  const [catalogFile, setCatalogFile] = useState<File>();
  const [removeCatalog, setRemoveCatalog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { dialog.current?.showModal(); }, []);

  function rowKey(product: EditableProduct, index: number) {
    return product._id ?? 'new-' + index;
  }

  function updateProduct(index: number, patch: Partial<EditableProduct>) {
    setProducts(current => current.map((product, itemIndex) => itemIndex === index ? { ...product, ...patch } : product));
  }

  function persistInline(index: number, patch: Partial<Pick<SupplierProduct, 'title' | 'categoryId' | 'subcategoryId'>>) {
    const product = products[index];
    if (!product) return;
    updateProduct(index, patch);
    if (!record?._id || !product._id) return;

    const id = product._id;
    const key = rowKey(product, index);
    const latest = {
      ...(inlinePending.current[key] ?? {
        title: product.title, categoryId: product.categoryId, subcategoryId: product.subcategoryId,
      }),
      ...patch,
    };
    inlinePending.current[key] = latest;
    setInlineSaving(current => ({ ...current, [key]: true }));
    setInlineErrors(current => ({ ...current, [key]: '' }));

    const previous = inlineQueue.current[key] ?? Promise.resolve();
    const task = previous.catch(() => undefined).then(async () => {
      const currentValues = inlinePending.current[key] ?? latest;
      try {
        const saved = await updateSupplierProduct(token, record._id, id, {
          title: currentValues.title.trim(),
          categoryId: currentValues.categoryId,
          subcategoryId: currentValues.subcategoryId,
        });
        setProducts(current => current.map(item => item._id === id ? {
          ...item, title: saved.title, categoryId: saved.categoryId, subcategoryId: saved.subcategoryId,
        } : item));
        setInlineErrors(current => ({ ...current, [key]: '' }));
        onInlineSaved();
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 401) onExpired();
        else setInlineErrors(current => ({
          ...current,
          [key]: failure instanceof ApiError && failure.message ? failure.message : 'ذخیره سریع انجام نشد؛ دوباره تلاش کنید.',
        }));
      }
    });
    inlineQueue.current[key] = task;
    void task.finally(() => {
      if (inlineQueue.current[key] === task) {
        delete inlineQueue.current[key];
        delete inlinePending.current[key];
        setInlineSaving(current => ({ ...current, [key]: false }));
      }
    });
  }

  function addProduct() {
    const firstCategory = categories[0];
    if (!firstCategory) return;
    setProducts(current => [...current, {
      title: '', categoryId: firstCategory.id, subcategoryId: firstCategory.subcategories[0]?.id ?? '',
      isActive: true, priority: 0,
    }]);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (inlineBusy) {
      setError('لطفاً تا پایان ذخیره تغییرات سریع محصولات صبر کنید.');
      return;
    }
    if (!String(values.get('province') ?? '').trim() || !String(values.get('city') ?? '').trim() ||
      !String(values.get('provinceCode') ?? '').trim() || !String(values.get('cityCode') ?? '').trim()) {
      setError('استان و شهر را از فهرست رسمی انتخاب کنید.');
      return;
    }
    if (products.some(product => !product.title.trim() || !product.categoryId || !product.subcategoryId)) {
      setError('عنوان و دسته‌بندی و زیر‌دسته همه محصولات را کامل کنید.');
      return;
    }
    if (products.some(product => product.imageFile && product.imageFile.size > 2 * 1024 * 1024)) {
      setError('حجم تصویر هر محصول باید حداکثر ۲ مگابایت باشد.');
      return;
    }
    if (catalogFile && catalogFile.size > 15 * 1024 * 1024) {
      setError('حجم کاتالوگ رسمی باید حداکثر ۱۵ مگابایت باشد.');
      return;
    }
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const catalogAsset = catalogFile
        ? await uploadSupplierCatalogAsset(catalogFile, token)
        : removeCatalog ? null : record?.catalogAsset;
      const body = {
        ...Object.fromEntries(fields.map(([key]) => [key, String(values.get(key) ?? '').trim()])),
        province: String(values.get('province') ?? '').trim(),
        city: String(values.get('city') ?? '').trim(),
        provinceCode: String(values.get('provinceCode') ?? '').trim() || undefined,
        cityCode: String(values.get('cityCode') ?? '').trim() || undefined,
        catalogAsset,
        ...Object.fromEntries(metrics.map(([key]) => [key, Number(values.get(key))])),
        isActive: values.has('isActive'),
        tagIds: tags.map(tag => tag._id),
        products: await Promise.all(products.map(async product => {
          const { imageFile, ...productFields } = product;
          const imageUrl = imageFile
            ? (await uploadCatalogImage(imageFile, token)).url
            : productFields.imageUrl?.trim() || undefined;
          return {
            ...productFields,
            title: productFields.title.trim(),
            brand: productFields.brand?.trim() || undefined,
            description: productFields.description?.trim() || undefined,
            imageUrl,
          };
        })),
      };
      const saved = await saveSupplier(token, body, record?._id);
      setRecord(saved);
      setProducts((saved.products ?? []).map(product => ({ ...product })));
      setExpanded({});
      setCatalogFile(undefined);
      if (catalogFileInput.current) catalogFileInput.current.value = '';
      setRemoveCatalog(false);
      setSuccess('اطلاعات ذخیره شد؛ محصولات به حالت فشرده برگشتند.');
      onSaved();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof ApiError && failure.message ? failure.message : failure instanceof Error ? failure.message : 'ذخیره انجام نشد.');
    } finally { setBusy(false); }
  }

  return (
    <dialog ref={dialog} className="catalog-editor supplier-editor" aria-labelledby="supplier-title"
      onClose={onClose} onCancel={event => { if (busy || inlineBusy) event.preventDefault(); }}>
      <div className="editor-heading">
        <h2 id="supplier-title">{record ? 'ویرایش تأمین‌کننده' : 'افزودن تأمین‌کننده'}</h2>
        <button type="button" className="icon-button" aria-label="بستن فرم" disabled={busy || inlineBusy} onClick={() => dialog.current?.close()}><X size={18} /></button>
      </div>
      <form onSubmit={save} onChange={() => setSuccess('')}>
        <fieldset className="editor-fields" disabled={busy}>
          <h3 className="supplier-form-section-title">اطلاعات مجموعه و راه‌های تماس</h3>
          {fields.slice(0, 4).map(([key, label, max, required]) => (
            <label key={key}>{label}<input name={key} defaultValue={record?.[key]} maxLength={max}
              type={key === 'email' ? 'email' : key === 'website' ? 'url' : key === 'phone' || key === 'alternatePhone' ? 'tel' : 'text'} required={required} /></label>
          ))}
          <LocationFields existing={record} required />
          {fields.slice(4).map(([key, label, max, required]) => (
            <label key={key}>{label}<input name={key} defaultValue={record?.[key]} maxLength={max}
              type={key === 'email' ? 'email' : key === 'website' ? 'url' : key === 'phone' || key === 'alternatePhone' ? 'tel' : 'text'} required={required} /></label>
          ))}
          <label className="editor-checkbox"><input type="checkbox" name="isActive" defaultChecked={record?.isActive} /> انتشار در دفترچه اعضا</label>
          <TagManager value={tags} onChange={setTags} token={token} onExpired={onExpired} />

          <section className="supplier-catalog-asset">
            <div className="supplier-form-section-title">کاتالوگ رسمی شرکت</div>
            <p>فایل معرفی رسمی، بروشور یا کاتالوگ محصولات شرکت را بارگذاری کنید.</p>
            <label>انتخاب فایل PDF یا تصویر
              <input ref={catalogFileInput} type="file" accept="application/pdf,image/jpeg,image/png,image/webp,.pdf,.jpg,.jpeg,.png,.webp"
                onChange={event => {
                  const file = event.target.files?.[0];
                  setError('');
                  if (file && file.size > 15 * 1024 * 1024) {
                    setError('حجم کاتالوگ رسمی باید حداکثر ۱۵ مگابایت باشد.');
                    event.target.value = '';
                    setCatalogFile(undefined);
                    return;
                  }
                  setCatalogFile(file);
                  if (file) setRemoveCatalog(false);
                }} />
            </label>
            {(catalogFile || (record?.catalogAsset && !removeCatalog)) && (
              <div className="supplier-catalog-current">
                <FileText size={18} />
                <span>{catalogFile?.name ?? record?.catalogAsset?.fileName}</span>
                <button type="button" className="icon-button danger" aria-label="حذف کاتالوگ" onClick={() => {
                  setCatalogFile(undefined);
                  if (catalogFileInput.current) catalogFileInput.current.value = '';
                  setRemoveCatalog(true);
                }}><Trash2 size={16} /></button>
              </div>
            )}
            {removeCatalog && <p className="supplier-catalog-removed">کاتالوگ پس از ذخیره از معرفی شرکت حذف می‌شود.</p>}
            <small>PDF، JPEG، PNG یا WebP؛ حداکثر ۱۵ مگابایت</small>
          </section>

          <div className="supplier-products-heading">
            <div><h3>کاتالوگ محصولات و تجهیزات</h3><p>هر محصول در یک ردیف؛ جزئیات ویرایش با باز کردن آکاردیون. بدون قیمت‌گذاری.</p></div>
            <button type="button" className="add-record" onClick={addProduct} disabled={!categories.length}><Plus size={16} /> افزودن محصول</button>
          </div>
          {!products.length ? <p className="supplier-products-empty">هنوز محصولی برای این مجموعه ثبت نشده است.</p> : (
            <div className="supplier-products-table-wrap">
              <table className="supplier-products-table">
                <thead><tr><th scope="col">ردیف</th><th scope="col">عنوان محصول</th><th scope="col">دسته اصلی</th><th scope="col">زیر‌دسته</th><th scope="col">جزئیات</th><th scope="col">حذف</th></tr></thead>
                <tbody>{products.map((product, index) => {
                  const key = rowKey(product, index);
                  const selectedCategory = categories.find(category => category.id === product.categoryId) ?? categories[0];
                  const isExpanded = Boolean(expanded[key]);
                  return <Fragment key={key}>
                    <tr className="supplier-product-table-row">
                      <td className="supplier-product-number-cell">{number.format(index + 1)}</td>
                      <td><input className="supplier-inline-title" aria-label="عنوان محصول" value={product.title} maxLength={160}
                        placeholder="عنوان محصول" onChange={event => updateProduct(index, { title: event.target.value })}
                        onBlur={() => { if (product._id && product.title.trim()) void persistInline(index, { title: product.title.trim() }); }} /></td>
                      <td><select className="supplier-inline-category" aria-label="دسته اصلی" value={product.categoryId}
                        onChange={event => {
                          const next = categories.find(category => category.id === event.target.value);
                          void persistInline(index, { categoryId: event.target.value, subcategoryId: next?.subcategories[0]?.id ?? '' });
                        }}>
                        {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
                      </select></td>
                      <td><select className="supplier-inline-subcategory" aria-label="زیر‌دسته" value={product.subcategoryId}
                        onChange={event => { void persistInline(index, { subcategoryId: event.target.value }); }}>
                        {(selectedCategory?.subcategories ?? []).map(sub => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
                      </select></td>
                      <td><button type="button" className="supplier-accordion-toggle" aria-expanded={isExpanded}
                        onClick={() => setExpanded(current => ({ ...current, [key]: !current[key] }))}>
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        {isExpanded ? 'بستن' : 'مشاهده بیشتر'}
                      </button></td>
                      <td><button type="button" className="icon-button danger supplier-product-remove" aria-label="حذف محصول"
                        onClick={() => setProducts(current => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={16} /></button></td>
                    </tr>
                    {(inlineSaving[key] || inlineErrors[key] || !product._id) && (
                      <tr className="supplier-product-status-row"><td colSpan={6}>
                        {inlineSaving[key] && <small className="supplier-inline-status">در حال ذخیره تغییر سریع…</small>}
                        {inlineErrors[key] && <small className="supplier-inline-error" role="alert">{inlineErrors[key]}</small>}
                        {!product._id && <small className="supplier-inline-status">محصول جدید پس از ذخیره مجموعه ثبت می‌شود.</small>}
                      </td></tr>
                    )}
                    {isExpanded && (
                      <tr className="supplier-product-accordion-row"><td colSpan={6}>
                        <div className="supplier-product-accordion">
                          <div className="supplier-product-fields">
                            <label>برند یا نام سازنده<input value={product.brand ?? ''} maxLength={100} onChange={event => updateProduct(index, { brand: event.target.value })} /></label>
                            <label>نشانی تصویر محصول<input value={product.imageUrl ?? ''} type="text" dir="ltr" maxLength={2048} placeholder="https://…" onChange={event => updateProduct(index, { imageUrl: event.target.value, imageFile: undefined })} /></label>
                          </div>
                          <label>بارگذاری تصویر محصول<input type="file" accept="image/jpeg,image/png,image/webp"
                            onChange={event => updateProduct(index, { imageFile: event.target.files?.[0], imageUrl: event.target.files?.length ? '' : product.imageUrl })} /></label>
                          {product.imageUrl && <img className="supplier-product-preview" src={product.imageUrl.startsWith('/web/catalog-images/') ? '/api' + product.imageUrl : product.imageUrl} alt="" />}
                          <label>توضیحات محصول<textarea value={product.description ?? ''} maxLength={1000} rows={2} onChange={event => updateProduct(index, { description: event.target.value })} /></label>
                          <div className="supplier-product-editor-footer">
                            <label className="editor-checkbox"><input type="checkbox" checked={product.isActive} onChange={event => updateProduct(index, { isActive: event.target.checked })} /> نمایش محصول به اعضا</label>
                            <label>اولویت نمایش<input type="number" min={0} max={100} value={product.priority} onChange={event => updateProduct(index, { priority: Number(event.target.value) })} /></label>
                          </div>
                        </div>
                      </td></tr>
                    )}
                  </Fragment>;
                })}</tbody>
              </table>
            </div>
          )}
          <div className="supplier-form-section-title">تنظیمات معرفی</div>
          {metrics.map(([key, label, max]) => (
            <label key={key}>{label}<input name={key} type="number" min={0} max={max} step={1} defaultValue={record?.[key] ?? 0} required /></label>
          ))}
        </fieldset>
        {success && <p role="status" className="supplier-save-success">{success}</p>}
        {error && <p role="alert" className="editor-error">{error}</p>}
        <div className="editor-actions">
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>انصراف</button>
          <button type="submit" className="save-button" disabled={busy}>{busy ? 'در حال ذخیره…' : 'ذخیره تأمین‌کننده'}</button>
        </div>
      </form>
    </dialog>
  );
}

export default function SuppliersView({ token, onExpired }: { token: string | null; onExpired: () => void }) {
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [page, setPage] = useState(1);
  const [data, setData] = useState<SupplierPage>();
  const [categories, setCategories] = useState<SupplierCategory[]>([]);
  const [manage, setManage] = useState(false);
  const [editor, setEditor] = useState<{ supplier?: Supplier }>();
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    readSupplierCategories(token, controller.signal).then(result => {
      if (!controller.signal.aborted) setCategories(result);
    }).catch(failure => {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError('دسته‌بندی‌های دفترچه تأمین‌کنندگان دریافت نشد.');
    });
    return () => controller.abort();
  }, [token, onExpired]);

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setError('');
    setData(undefined);
    void (async () => {
      try {
        let body;
        let canManage = true;
        try { body = await listSuppliers(token, filters, page, true, controller.signal); }
        catch (error) {
          if (!(error instanceof ApiError && error.status === 403)) throw error;
          canManage = false;
          body = await listSuppliers(token, filters, page, false, controller.signal);
        }
        if (!controller.signal.aborted) { setManage(canManage); setData(body); }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) onExpired();
        else setError('فهرست تأمین‌کنندگان دریافت نشد.');
      }
    })();
    return () => controller.abort();
  }, [token, filters, page, revision, onExpired]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setFilters(Object.fromEntries([...new FormData(event.currentTarget)]
      .map(([key, value]) => [key, String(value).trim()]).filter(([, value]) => value)));
  }

  return (
    <main className="workspace">
      <div className="page-heading">
        <div className="page-icon"><BookUser size={23} /></div>
        <div><h1>بانک تأمین‌کنندگان</h1><p>مدیریت شرکت‌ها، فروشگاه‌ها و کاتالوگ مواد اولیه و تجهیزات کشاورزی</p></div>
        {token && manage && <button className="add-record" type="button" onClick={() => setEditor({})}><Plus size={17} /> افزودن مجموعه</button>}
      </div>
      <section className="table-card" aria-label="فهرست تأمین‌کنندگان">
        {token && <div className="table-toolbar">
          <form className="directory-filters" onSubmit={search}>
            <input name="search" type="search" aria-label="نام مجموعه یا محصول" placeholder="نام مجموعه یا محصول" maxLength={100} />
            <input name="province" aria-label="استان" placeholder="استان" maxLength={100} />
            <input name="city" aria-label="شهر" placeholder="شهر" maxLength={100} />
            <select name="categoryId" aria-label="دسته محصولات" defaultValue=""><option value="">همه دسته‌ها</option>
              {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
            <button type="submit">جستجو</button>
          </form>
          <span className="record-count">{data ? number.format(data.total) + ' مجموعه' : ''}</span>
        </div>}
        {!token ? <div className="table-state">برای مدیریت بانک تأمین‌کنندگان وارد شوید.</div>
          : error && !data ? <div className="table-state" role="alert">{error}<button onClick={() => setRevision(value => value + 1)}>تلاش مجدد</button></div>
          : !data ? <div className="table-state" role="status">در حال دریافت…</div>
          : !data.items.length ? <div className="table-state">مجموعه‌ای با این مشخصات پیدا نشد.</div>
          : <div className="table-scroll" tabIndex={0} aria-label="جدول تأمین‌کنندگان">
            <table className="compact-table">
              <thead><tr><th scope="col">مجموعه</th><th scope="col" className="desktop-only">محدوده</th><th scope="col">محصولات معرفی‌شده</th><th scope="col" className="desktop-only">انتشار</th>
                {manage && <><th scope="col" className="desktop-only">اولویت / بازخورد</th><th scope="col" className="compact-actions">عملیات</th></>}</tr></thead>
              <tbody>{data.items.map(supplier => <tr key={supplier._id}>
                <th scope="row"><span className="compact-name" title={supplier.name}>{supplier.name}</span>
                  <small className="member-organization desktop-only">{supplier.contactName}</small>
                  <span className="mobile-only compact-details"><small>{supplier.city}، {supplier.province}</small></span>
                </th>
                <td className="desktop-only">{supplier.city}، {supplier.province}<small>{supplier.address}</small></td>
                <td><strong>{number.format(supplier.products?.length ?? 0)} محصول</strong>
                  <small className="supplier-product-summary">{supplier.products?.slice(0, 3).map(product => product.title).join('، ') || 'بدون محصول ثبت‌شده'}</small></td>
                <td className="desktop-only">{supplier.isActive ? 'منتشرشده' : 'پیش‌نویس'}</td>
                {manage && <>
                  <td className="desktop-only">{number.format(supplier.priority ?? 0)} <small>{number.format(supplier.positiveFeedbackCount ?? 0)} مثبت از {number.format(supplier.feedbackCount ?? 0)}</small></td>
                  <td className="compact-actions"><button type="button" className="icon-button" aria-label={'ویرایش ' + supplier.name} onClick={() => setEditor({ supplier })}><Pencil size={16} /></button></td>
                </>}
              </tr>)}</tbody>
            </table>
          </div>}
        {pages > 1 && <nav className="pagination" aria-label="صفحه‌بندی">
          <button type="button" onClick={() => setPage(page - 1)} disabled={page === 1}>قبلی</button>
          <span>{number.format(page)} از {number.format(pages)}</span>
          <button type="button" onClick={() => setPage(page + 1)} disabled={page >= pages}>بعدی</button>
        </nav>}
      </section>
      {token && editor && <SupplierEditor token={token} supplier={editor.supplier} categories={categories}
        onClose={() => setEditor(undefined)} onSaved={() => setRevision(value => value + 1)}
        onInlineSaved={() => setRevision(value => value + 1)} onExpired={onExpired} />}
    </main>
  );
}
