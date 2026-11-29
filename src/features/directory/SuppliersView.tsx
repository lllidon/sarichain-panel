import { useEffect, useRef, useState, type FormEvent } from 'react';
import { BookUser, Pencil, Plus, X, Trash2 } from 'lucide-react';
import { ApiError, listSuppliers, readSupplierCategories, saveSupplier, uploadCatalogImage } from '../../api';
import TagManager from '../catalog/TagManager';
import { number } from '../catalog/catalog';
import type { Supplier, SupplierCategory, SupplierPage, SupplierProduct } from './suppliers';

const fields = [
  ['name', 'نام شرکت یا فروشگاه', 160, true],
  ['contactName', 'نام رابط', 120],
  ['phone', 'تلفن اصلی', 20, true],
  ['alternatePhone', 'تلفن دوم', 20],
  ['province', 'استان', 100, true],
  ['city', 'شهر', 100, true],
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

function SupplierEditor({ supplier, categories, token, onClose, onSaved, onExpired }: {
  supplier?: Supplier; categories: SupplierCategory[]; token: string;
  onClose: () => void; onSaved: () => void; onExpired: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tags, setTags] = useState(supplier?.tagIds ?? []);
  const [products, setProducts] = useState<Array<SupplierProduct & { imageFile?: File }>>(() => supplier?.products?.map(item => ({ ...item })) ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { dialog.current?.showModal(); }, []);

  function updateProduct(index: number, patch: Partial<SupplierProduct & { imageFile?: File }>) {
    setProducts(current => current.map((product, itemIndex) => itemIndex === index ? { ...product, ...patch } : product));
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
    if (products.some(product => !product.title.trim() || !product.categoryId || !product.subcategoryId)) {
      setError('برای هر محصول، عنوان و دسته‌بندی و زیر‌دسته را کامل کنید.');
      return;
    }
    if (products.some(product => product.imageFile && product.imageFile.size > 2 * 1024 * 1024)) {
      setError('حجم هر تصویر باید حداکثر ۲ مگابایت باشد.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const body = {
        ...Object.fromEntries(fields.map(([key]) => [key, String(values.get(key) ?? '').trim()])),
        ...Object.fromEntries(metrics.map(([key]) => [key, Number(values.get(key))])),
        isActive: values.has('isActive'),
        tagIds: tags.map(tag => tag._id),
        products: await Promise.all(products.map(async product => {
          const { imageFile, ...fields } = product;
          const imageUrl = imageFile ? (await uploadCatalogImage(imageFile, token)).url : fields.imageUrl?.trim() || undefined;
          return {
            ...fields,
            title: fields.title.trim(),
            brand: fields.brand?.trim() || undefined,
            description: fields.description?.trim() || undefined,
            imageUrl,
          };
        })),
      };
      await saveSupplier(token, body, supplier?._id);
      dialog.current?.close();
      onSaved();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure instanceof ApiError && failure.message ? failure.message : 'ذخیره انجام نشد.');
    } finally { setBusy(false); }
  }

  return (
    <dialog ref={dialog} className="catalog-editor supplier-editor" aria-labelledby="supplier-title"
      onClose={onClose} onCancel={event => { if (busy) event.preventDefault(); }}>
      <div className="editor-heading">
        <h2 id="supplier-title">{supplier ? 'ویرایش تأمین‌کننده' : 'افزودن تأمین‌کننده'}</h2>
        <button type="button" className="icon-button" aria-label="بستن فرم" disabled={busy} onClick={() => dialog.current?.close()}><X size={18} /></button>
      </div>
      <form onSubmit={save}>
        <fieldset className="editor-fields" disabled={busy}>
          <h3 className="supplier-form-section-title">اطلاعات مجموعه و راه‌های تماس</h3>
          {fields.map(([key, label, max, required]) => (
            <label key={key}>{label}<input name={key} defaultValue={supplier?.[key]} maxLength={max}
              type={key === 'email' ? 'email' : key === 'website' ? 'url' : key === 'phone' || key === 'alternatePhone' ? 'tel' : 'text'} required={required} /></label>
          ))}
          <label className="editor-checkbox"><input type="checkbox" name="isActive" defaultChecked={supplier?.isActive} /> انتشار در دفترچه اعضا</label>
          <TagManager value={tags} onChange={setTags} token={token} onExpired={onExpired} />
          <div className="supplier-products-heading">
            <div><h3>کاتالوگ محصولات و تجهیزات</h3><p>فقط معرفی محصول؛ هیچ فیلد قیمت یا سفارش در این بخش وجود ندارد.</p></div>
            <button type="button" className="add-record" onClick={addProduct} disabled={!categories.length}><Plus size={16} /> افزودن محصول</button>
          </div>
          {!products.length ? <p className="supplier-products-empty">هنوز محصولی برای این مجموعه ثبت نشده است.</p> : products.map((product, index) => {
            const selectedCategory = categories.find(category => category.id === product.categoryId) ?? categories[0];
            return <section className="supplier-product-editor" key={product._id ?? ('new-' + index)}>
              <div className="supplier-product-editor-heading"><strong>محصول {number.format(index + 1)}</strong>
                <button type="button" className="icon-button danger" aria-label="حذف محصول" onClick={() => setProducts(current => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 size={16} /></button></div>
              <label>عنوان محصول<input value={product.title} maxLength={160} onChange={event => updateProduct(index, { title: event.target.value })} required /></label>
              <div className="supplier-product-fields">
                <label>دسته اصلی<select value={product.categoryId} onChange={event => {
                  const next = categories.find(category => category.id === event.target.value);
                  updateProduct(index, { categoryId: event.target.value, subcategoryId: next?.subcategories[0]?.id ?? '' });
                }}>{categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                <label>زیر‌دسته<select value={product.subcategoryId} onChange={event => updateProduct(index, { subcategoryId: event.target.value })}>
                  {(selectedCategory?.subcategories ?? []).map(sub => <option key={sub.id} value={sub.id}>{sub.name}</option>)}</select></label>
              </div>
              <div className="supplier-product-fields">
                <label>برند یا نام سازنده<input value={product.brand ?? ''} maxLength={100} onChange={event => updateProduct(index, { brand: event.target.value })} /></label>
                <label>نشانی تصویر محصول<input value={product.imageUrl ?? ''} type="text" dir="ltr" maxLength={2048} placeholder="https://…" onChange={event => updateProduct(index, { imageUrl: event.target.value, imageFile: undefined })} /></label>
              </div>
              <label>بارگذاری تصویر محصول<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => updateProduct(index, { imageFile: event.target.files?.[0], imageUrl: event.target.files?.length ? '' : product.imageUrl })} /></label>
              {product.imageUrl && <img className="supplier-product-preview" src={product.imageUrl.startsWith('/web/catalog-images/') ? '/api' + product.imageUrl : product.imageUrl} alt="" />}
              <label>توضیحات محصول<textarea value={product.description ?? ''} maxLength={1000} rows={2} onChange={event => updateProduct(index, { description: event.target.value })} /></label>
              <div className="supplier-product-editor-footer">
                <label className="editor-checkbox"><input type="checkbox" checked={product.isActive} onChange={event => updateProduct(index, { isActive: event.target.checked })} /> نمایش محصول به اعضا</label>
                <label>اولویت نمایش<input type="number" min={0} max={100} value={product.priority} onChange={event => updateProduct(index, { priority: Number(event.target.value) })} /></label>
              </div>
            </section>;
          })}
          <div className="supplier-form-section-title">تنظیمات معرفی</div>
          {metrics.map(([key, label, max]) => (
            <label key={key}>{label}<input name={key} type="number" min={0} max={max} step={1} defaultValue={supplier?.[key] ?? 0} required /></label>
          ))}
        </fieldset>
        {error && <p role="alert" className="editor-error">{error}</p>}
        <div className="editor-actions">
          <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>انصراف</button>
          <button type="submit" className="save-button" disabled={busy}>ذخیره تأمین‌کننده</button>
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
        onClose={() => setEditor(undefined)} onSaved={() => { setEditor(undefined); setRevision(value => value + 1); }} onExpired={onExpired} />}
    </main>
  );
}
