import type { City, CityPage, Province } from './features/locations/locations';
import type { Access, OrderPage, Setting, SettingList } from './features/organization/organization';
import type { Supplier, SupplierCategory, SupplierPage, SupplierProduct } from './features/directory/suppliers';
import type { Member, MemberGroup, MemberPage } from './features/members/members';
import { type CatalogPage, type Section, type NamedRecord, pageSize } from './features/catalog/catalog';


export type TransportVehicle = {
  _id: string;
  memberId: string;
  type: string;
  className?: string;
  model: string;
  year: number;
  capacityKg: number;
  plate: string;
  license: string;
  licenseClass?: string;
  bodyType?: string;
  insuranceExpiry?: string;
  technicalInspectionExpiry?: string;
  description?: string;
  updatedAt?: string;
  member?: { _id: string; fullName?: string; phone?: string; organization?: string; city?: string; serviceTypes?: string[]; isActive?: boolean };
};
export type TransportVehiclePage = { items: TransportVehicle[]; total: number; page: number; limit: number };

export type CatalogSaleUnit = { code: string; name: string; dimension: 'count' | 'mass' | 'volume' | 'length' | 'area' | 'package'; symbol: string };

export class ApiError extends Error {
  constructor(readonly status: number, message?: string) {
    super(message || '');
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch('/api' + path, options);
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const message = data?.message;
    const detail = Array.isArray(message) ? message.join('، ') : typeof message === 'string' ? message : undefined;
    throw new ApiError(response.status, response.status < 500 ? detail : undefined);
  }
  return response.status === 204 ? undefined as T : response.json();
}

export function login(identifier: string, password: string) {
  const identity = /^[a-z]/i.test(identifier) ? { username: identifier } : { phone: identifier };
  return request<{ accessToken: string }>('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...identity, password }),
  });
}

export function readCatalog(section: Section, search: string, page: number, token: string, signal: AbortSignal) {
  const query = new URLSearchParams({ search, page: String(page), limit: String(pageSize) });
  return request<CatalogPage>(`/catalog/${section}?${query}`, {
    signal,
    headers: { Authorization: `Bearer ${token}` },
  });
}

export async function readCatalogChoices(section: Section, token: string, signal: AbortSignal) {
  const items: CatalogPage['items'] = [];
  for (let page = 1; page <= 10000; page++) {
    const response = await request<CatalogPage>(`/catalog/${section}?page=${page}&limit=100`, {
      signal, headers: { Authorization: `Bearer ${token}` },
    });
    items.push(...response.items);
    if (items.length >= response.total || !response.items.length) break;
  }
  return items;
}

export function readCatalogSaleUnits(token: string, signal: AbortSignal) {
  return request<CatalogSaleUnit[]>('/catalog/units', {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}

export function searchTags(search: string, token: string, signal: AbortSignal) {
  return request<{ items: NamedRecord[] }>(`/catalog/tags?${new URLSearchParams({ search, limit: '15' })}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}

function write<T>(path: string, method: string, token: string, body?: object) {
  return request<T>(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  });
}

export function addTag(name: string, token: string) {
  return write<NamedRecord>('/catalog/tags', 'POST', token, { name });
}

export function uploadCatalogImage(file: File, token: string) {
  const body = new FormData();
  body.append('image', file);
  return request<{ url: string }>('/web/catalog-images', {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body,
  });
}

export function saveCatalog(section: Section, token: string, data: object, id?: string) {
  return write<CatalogPage['items'][number]>(`/catalog/${section}${id ? '/' + id : ''}`, id ? 'PATCH' : 'POST', token, data);
}

export function deleteCatalog(section: Section, token: string, id: string) {
  return write<void>(`/catalog/${section}/${id}`, 'DELETE', token);
}

export function readMembers(group: MemberGroup, token: string, search: string, page: number, signal: AbortSignal) {
  const query = new URLSearchParams({ search, page: String(page), limit: String(pageSize) });
  return request<MemberPage>(`/members/${group}?${query}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}

export function saveMember(group: MemberGroup, token: string, fields: object, id?: string) {
  return write<Member>(`/members/${group}${id ? '/' + id : ''}`, id ? 'PATCH' : 'POST', token, fields);
}

export function readSupplierCategories(token: string, signal: AbortSignal) {
  return request<SupplierCategory[]>('/directory/material-suppliers/categories', {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}

export function listSuppliers(token: string, filters: Record<string, string>, page: number, manage: boolean, signal: AbortSignal) {
  const params = new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== '')), page: String(page), limit: String(pageSize) });
  return request<SupplierPage>(`/directory/material-suppliers${manage ? '/manage' : ''}?${params}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}

export function saveSupplier(token: string, fields: object, id?: string) {
  return write<Supplier>(`/directory/material-suppliers${id ? '/' + id : ''}`, id ? 'PATCH' : 'POST', token, fields);
}

export function uploadSupplierCatalogAsset(file: File, token: string) {
  const body = new FormData();
  body.append('file', file);
  return request<NonNullable<Supplier['catalogAsset']>>('/directory/material-suppliers/assets', {
    method: 'POST', headers: { Authorization: `Bearer ${token}` }, body,
  });
}

export function updateSupplierProduct(token: string, supplierId: string, productId: string, fields: {
  title: string; categoryId: string; subcategoryId: string;
}) {
  return write<SupplierProduct>(
    `/directory/material-suppliers/${supplierId}/products/${productId}`, 'PATCH', token, fields,
  );
}

export type HomeSlide = {
  _id: string; eyebrow: string; title: string; description: string; imageUrl: string;
  imageAlt: string; cta: string; href: string; order: number; isActive: boolean;
};
export type HomeSlideInput = Omit<HomeSlide, '_id'>;
export function readHomeSlides(token: string, signal: AbortSignal) {
  return request<HomeSlide[]>('/home-slides', { signal, headers: { Authorization: `Bearer ${token}` } });
}
export function saveHomeSlide(token: string, fields: HomeSlideInput, id?: string) {
  return write<HomeSlide>(`/home-slides${id ? '/' + id : ''}`, id ? 'PATCH' : 'POST', token, fields);
}
export function deleteHomeSlide(token: string, id: string) {
  return write<void>(`/home-slides/${id}`, 'DELETE', token);
}

export function readAccess(token: string, signal: AbortSignal) {
  return request<Access>('/auth/me', { signal, headers: { Authorization: `Bearer ${token}` } });
}

export function readSettings(list: SettingList, token: string, signal: AbortSignal) {
  return request<Setting[]>(`/organization/${list}`, { signal, headers: { Authorization: `Bearer ${token}` } });
}

export function writeSetting(list: SettingList, token: string, fields: object, id?: string) {
  return write<Setting>(`/organization/${list}${id ? '/' + id : ''}`, id ? 'PATCH' : 'POST', token, fields);
}

export function readOrders(token: string, page: number, signal: AbortSignal) {
  return request<OrderPage>(`/organization/orders?page=${page}&limit=${pageSize}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}

export function readProvinces(signal: AbortSignal) {
  return request<Province[]>('/locations/provinces', { signal });
}

export async function readProvinceCities(code: string, signal: AbortSignal) {
  const items: City[] = [];
  for (let page = 1; page <= 10000; page++) {
    const query = new URLSearchParams({ provinceCode: code, page: String(page), limit: '100' });
    const response = await request<CityPage>(`/locations/cities?${query}`, { signal });
    items.push(...response.items);
    if (items.length >= response.total || !response.items.length) break;
  }
  return items;
}

export function readTransportVehicles(token: string, search: string, page: number, signal: AbortSignal) {
  const query = new URLSearchParams({ search, page: String(page), limit: String(pageSize) });
  return request<TransportVehiclePage>(`/organization/transport-vehicles?${query}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}

export type TransportOrderCandidate = {
  memberId: string; fullName: string; phone?: string; city?: string;
  vehicleType: string; model: string; capacityKg: number; capacityM3?: number;
};
export type TransportOrder = {
  _id: string; memberId: string; customer?: { fullName?: string; phone?: string; organization?: string };
  stops: Array<{ kind: 'pickup' | 'dropoff'; label: string; province: string; city: string; address: string; latitude: number; longitude: number }>;
  goodsType: string; weightKg: number; volumeM3: number; urgency: string; deadline: string; description?: string;
  quote: { category: string; zoneId?: string; speed?: string; distanceKm: number; directDistanceKm?: number; roadDistanceKm?: number | null; distanceSource?: 'road' | 'direct_estimate'; billableWeightKg?: number; standardKar: number; specialKar: number; routingPending?: boolean };
  status: string; candidates: TransportOrderCandidate[]; specialCarrierIds?: string[]; createdAt: string;
};
export type TransportOrderPage = { items: TransportOrder[]; total: number; page: number; limit: number };
export type TransportTariffs = {
  intracityBaseKar: number; intercityBaseKar: number; interprovincialBaseKar: number;
  perKmKar: number; perKgKar: number; perCubicMeterKar: number;
  hourlyMultiplier: number; dailyMultiplier: number; multidayMultiplier: number; specialMultiplier: number;
};

export function readTransportOrders(token: string, search: string, page: number, signal: AbortSignal) {
  const query = new URLSearchParams({ search, page: String(page), limit: String(pageSize) });
  return request<TransportOrderPage>(`/organization/transport-orders?${query}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}
export function reviewTransportOrder(token: string, id: string, status: 'approved' | 'rejected', specialCarrierIds: string[]) {
  return write<{ id: string; status: string; matchedCount?: number; specialCount?: number }>(
    `/organization/transport-orders/${id}`, 'PATCH', token, { status, specialCarrierIds });
}
export function readTransportTariffs(token: string, signal: AbortSignal) {
  return request<TransportTariffs>('/organization/transport-tariffs', { signal, headers: { Authorization: `Bearer ${token}` } });
}
export function saveTransportTariffs(token: string, fields: TransportTariffs) {
  return write<TransportTariffs>('/organization/transport-tariffs', 'PATCH', token, fields);
}

export type TransportSpeed = 'normal' | 'special' | 'express' | 'urgent';
export type TransportZoneTariffs = {
  baseKar:number; distanceWeight:number; billableWeightWeight:number; stopWeight:number;
  densityKgPerM3:number; minimumKar:number;
  refrigeratedBaseKar:number; refrigeratedPerKgKar:number; fragileMultiplier:number;
  hubEnabled:boolean; hubLatitude?:number|null; hubLongitude?:number|null; hubHandlingKar:number; hubPerKgKar:number;
  hubSupportsRefrigeration:boolean; hubSupportsFragile:boolean; hubMaxWeightKg:number; hubMaxVolumeM3:number;
  normalMultiplier:number; specialMultiplier:number; expressMultiplier:number; urgentMultiplier:number;
  zones:Array<{id:string;label:string;minKm:number;maxKm:number|null}>;
  speeds:Array<{id:TransportSpeed;label:string;target:string}>;
};
export function readTransportZoneTariffs(token: string, signal: AbortSignal) {
  return request<TransportZoneTariffs>('/organization/transport-zone-tariffs', { signal, headers: { Authorization: `Bearer ${token}` } });
}
export function saveTransportZoneTariffs(token: string, fields: Omit<TransportZoneTariffs, 'zones'|'speeds'>) {
  return write<TransportZoneTariffs>('/organization/transport-zone-tariffs', 'PATCH', token, fields);
}

export type AccountUpgradeRequest = {
  _id: string; memberId: string; kind: 'transport' | 'producer' | 'producer_categories'; status: 'pending' | 'approved' | 'rejected';
  producerType?: string; requestedCategoryIds?: string[]; requestedCategoryLabels?: string[]; currentCategoryIds?: string[]; currentCategoryLabels?: string[];
  vehicle?: { type: string; model: string; year: number; capacityKg: number; capacityM3?: number; plate: string; license: string };
  memberSnapshot?: { fullName?: string; phone?: string; organization?: string };
  documents: Array<{ type: string; fileName: string; mimeType: string; dataUrl: string }>;
  reviewNote?: string; createdAt: string;
};
export function readAccountUpgradeRequests(token: string, signal: AbortSignal) {
  return request<{ items: AccountUpgradeRequest[] }>('/members/account-upgrades/requests', {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}
export function reviewAccountUpgradeRequest(token: string, id: string, status: 'approved' | 'rejected', note: string) {
  return write<{ id: string; status: string }>(`/members/account-upgrades/${id}/review`, 'PATCH', token, { status, note });
}



export type BusinessApplicationStatus =
  | 'submitted' | 'under_review' | 'needs_information' | 'rejected'
  | 'provisioning' | 'provisioning_failed' | 'active';

export type BusinessApplication = {
  id: string;
  applicantMemberId: string;
  companyType: 'individual' | 'company' | 'cooperative' | 'other' | string;
  legalName: string;
  tradeName?: string;
  preferredCode?: string;
  nationalId?: string;
  registrationNumber?: string;
  economicCode?: string;
  establishedAt?: string;
  managerName: string;
  managerNationalId?: string;
  managerPosition?: string;
  contactPhone: string;
  email?: string;
  province?: string;
  provinceCode?: string;
  city?: string;
  cityCode?: string;
  address: string;
  postalCode?: string;
  landline?: string;
  website?: string;
  activityCategories: string[];
  salesChannels: string[];
  activityDescription?: string;
  documents: Array<{ kind: string; fileName: string; mimeType: string; size: number; storageKey?: string }>;
  status: BusinessApplicationStatus;
  reviewNote?: string;
  tenantId?: string;
  tenantCode?: string;
  databaseName?: string;
  submittedAt?: string;
  reviewedAt?: string;
  approvedAt?: string;
  provisionedAt?: string;
  provisioningError?: string;
  createdAt?: string;
  updatedAt?: string;
};

export type BusinessApplicationPage = {
  items: BusinessApplication[];
  total: number;
  page: number;
  limit: number;
};

export function readBusinessApplications(
  token: string, status: BusinessApplicationStatus | 'all', page: number, signal: AbortSignal,
) {
  const query = new URLSearchParams({
    page: String(page), limit: '25',
    ...(status !== 'all' ? { status } : {}),
  });
  return request<BusinessApplicationPage>('/admin/business-applications?' + query, {
    signal, headers: { Authorization: 'Bearer ' + token },
  });
}

export function reviewBusinessApplication(
  token: string, id: string, decision: 'approved' | 'rejected' | 'needs_information', reviewNote: string,
) {
  return write<BusinessApplication>('/admin/business-applications/' + encodeURIComponent(id) + '/review', 'PATCH', token, {
    decision, reviewNote,
  });
}

export function retryBusinessApplicationProvisioning(token: string, id: string) {
  return write<BusinessApplication>('/admin/business-applications/' + encodeURIComponent(id) + '/provision', 'POST', token);
}


export async function downloadBusinessApplicationDocument(token: string, id: string, storageKey: string): Promise<Blob> {
  const response = await fetch('/api/admin/business-applications/' + encodeURIComponent(id) +
    '/documents/' + encodeURIComponent(storageKey), {
      headers: { Authorization: 'Bearer ' + token },
      cache: 'no-store',
    });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    const message = Array.isArray(data?.message) ? data.message.join('، ') : data?.message;
    throw new ApiError(response.status, typeof message === 'string' ? message : undefined);
  }
  return response.blob();
}


export type SellerStock = {
  sellerId: string; name: string; city?: string; offerId: string;
  price: number; stock: number; reservedStock: number; availableStock: number;
  unit?: string; updatedAt?: string;
};
export type InventoryProduct = {
  _id: string; name: string; sku?: string; unit?: string; isActive: boolean;
  totalStock: number; reservedStock: number; availableStock: number;
  sellerCount: number; sellers: SellerStock[];
};
export type InventoryProductPage = {
  items: InventoryProduct[]; total: number; page: number; limit: number;
  summary: { products: number; totalStock: number; availableStock: number; sellerOffers: number };
};
export function readInventoryProducts(token: string, search: string, page: number, signal: AbortSignal) {
  const query = new URLSearchParams({ search, page: String(page), limit: '20' });
  return request<InventoryProductPage>(`/inventory/products?${query}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}

export type StoreOrderLine = { _id?: string; productId?: string; name: string; quantity: number; unitName?: string; unitPrice?: { min: number; max: number }; lineSubtotal?: { min: number; max: number }; image?: string | null; sellerName?: string; sku?: string };
export type StoreOrder = { _id: string; orderNumber: string; status: string; total: number; subtotal?: { min: number; max: number }; price?: { min: number; max: number }; createdAt?: string; updatedAt?: string; customer?: { fullName?: string; phone?: string; organization?: string }; items: StoreOrderLine[]; tags?: string[]; delivery?: { method?: string; trackingCode?: string; expectedAt?: string; estimatedDeliveryAt?: string; deliveryDate?: string; addressSnapshot?: { title?: string; address?: string; city?: string; province?: string } }; adminNote?: string; meta?: { shipping?: { fee?: number; status?: string }; payment?: { status?: string } }; events?: Array<{ fromStatus?: string; toStatus?: string; occurredAt?: string }> };
export type StoreOrderStatus = 'all' | 'current' | 'pending' | 'confirmed' | 'processing' | 'ready_for_pickup' | 'driver_assigned' | 'in_transit' | 'shipped' | 'completed' | 'cancelled' | 'returned';
export type StoreOrderPage = { items: StoreOrder[]; total: number; page: number; limit: number; counts: { current: number; completed: number; returned: number; cancelled: number; total: number } };
export function readStoreOrders(token: string, page: number, status: StoreOrderStatus, search: string, signal: AbortSignal) {
  const query = new URLSearchParams({ page: String(page), limit: '100', status, search });
  return request<StoreOrderPage>(`/organization/store-orders?${query}`, { signal, headers: { Authorization: `Bearer ${token}` } });
}
export function readStoreOrder(token: string, id: string, signal: AbortSignal) {
  return request<StoreOrder>(`/organization/store-orders/${encodeURIComponent(id)}`, { signal, headers: { Authorization: `Bearer ${token}` } });
}
export function updateStoreOrder(token: string, id: string, fields: { status?: string; total?: number; shippingFee?: number; trackingCode?: string; adminNote?: string }) {
  return write<StoreOrder>(`/organization/store-orders/${encodeURIComponent(id)}`, 'PATCH', token, fields);
}

export type StoreOrderBoardAction = { id: string; label: string; type: 'status' | 'print'; targetStatus?: string };
export type StoreOrderBoardColumn = { id: string; title: string; statuses: string[]; color: string; actions: StoreOrderBoardAction[] };
export type StoreOrderBoardConfig = { columns: StoreOrderBoardColumn[] };
export function readStoreOrderBoardConfig(token: string, signal: AbortSignal) {
  return request<StoreOrderBoardConfig>('/organization/store-orders/board-config', { signal, headers: { Authorization: `Bearer ${token}` } });
}
export function saveStoreOrderBoardConfig(token: string, config: StoreOrderBoardConfig) {
  return write<StoreOrderBoardConfig>('/organization/store-orders/board-config', 'PUT', token, config);
}
export async function readAllStoreOrders(token: string, search: string, signal: AbortSignal) {
  const all: StoreOrder[] = [];
  let page = 1;
  let total = 0;
  do {
    const result = await readStoreOrders(token, page, 'all', search, signal);
    all.push(...result.items);
    total = result.total;
    page += 1;
    if (!result.items.length) break;
  } while (all.length < total && page <= 1000);
  return all;
}

export type KarshaPolicy = { annualDecayRate:number; monthlyDecayRate:number; rateTomanPerKarsha:number|null; currency:string };
export type KarshaLedgerEntry = { _id:string; memberId:string; type:string; amount:number; balanceAfter:number; reason:string; actor?:string; createdAt:string; member?:{fullName?:string;phone?:string;organization?:string} };
export type KarshaLedgerPage = { items:KarshaLedgerEntry[]; total:number; page:number; limit:number };
export function readKarshaPolicy(token:string,signal:AbortSignal) {
  return request<KarshaPolicy>('/organization/karsha-policy',{signal,headers:{Authorization:`Bearer ${token}`}});
}
export function saveKarshaPolicy(token:string,rateTomanPerKarsha:number|null) {
  return write<KarshaPolicy>('/organization/karsha-policy','POST',token,{rateTomanPerKarsha});
}
export function readKarshaLedger(token:string,memberId:string,page:number,signal:AbortSignal) {
  const query=new URLSearchParams({page:String(page),...(memberId.trim()?{memberId:memberId.trim()}:{})});
  return request<KarshaLedgerPage>(`/organization/karsha-ledger?${query}`,{signal,headers:{Authorization:`Bearer ${token}`}});
}
export function adjustKarsha(token:string,fields:{memberId:string;direction:'credit'|'debit';amount:number;reason:string;idempotencyKey:string}) {
  return write<{balance:number;duplicate:boolean}>('/organization/karsha-adjustments','POST',token,fields);
}

export type InspectionPolicy = {
  baseKarsha:number; perHectareKarsha:number; perThousandKgKarsha:number;
  typeMultipliers:{orchard:number;farmland:number;greenhouse:number;nursery:number};
  historyMultiplier:number; varietyMultiplier:number;
  maxActiveAssignments:number; boardLimit:number; offerMinutes:number;
};
export type InspectionApplication = {
  memberId:string; specialties:string[]; baseLocation:{latitude:number;longitude:number};
  serviceRadiusKm:number; biography?:string; submittedAt:string;
  member?:{fullName?:string;phone?:string;organization?:string;city?:string;province?:string};
};
export type InspectionRequest = {
  id:string; status:string; locationTitle:string; location?:{city?:string;province?:string;latitude?:number;longitude?:number};
  acreage:number; inspectionType:string; cropType?:string; varieties?:string;
  expectedProductionKg?:number|null; previousProductionKg?:number|null;
  rewardKarsha:number; createdAt:string; producerMemberId?:string;
  producer?:{fullName?:string;phone?:string;organization?:string};
};
export type InspectionReport = {
  id:string; requestId:string; assignmentId:string; inspectorMemberId:string;
  qualityScore:number; qualityGrade:string; observations:string;
  pesticideAssessment?:string; fertilizerAssessment?:string; recommendations?:string;
  estimatedYieldKg?:number|null; photoIds:string[];
  photos?:Array<{id:string;dataUrl:string}>;
  request?:{locationTitle?:string;cropType?:string;acreage?:number;producer?:{fullName?:string}};
  createdAt:string; inspector?:{fullName?:string;phone?:string;organization?:string};
};
export type InspectionLocation = {
  id:string; title:string; type?:string; city?:string; province?:string;
  latitude?:number; longitude?:number; createdAt?:string;
  producer?:{fullName?:string;phone?:string;organization?:string};
};
export type InspectionManagementData = {
  applications:InspectionApplication[]; locations:InspectionLocation[];
  requests:InspectionRequest[]; reports:InspectionReport[];
};
export function readInspectionManagement(token:string,signal:AbortSignal) {
  return request<InspectionManagementData>('/organization/inspections/overview',{signal,headers:{Authorization:'Bearer '+token}});
}
export function readInspectionPolicy(token:string,signal:AbortSignal) {
  return request<InspectionPolicy>('/organization/inspections/policy',{signal,headers:{Authorization:'Bearer '+token}});
}
export function saveInspectionPolicy(token:string,fields:InspectionPolicy) {
  return write<InspectionPolicy>('/organization/inspections/policy','PATCH',token,fields);
}
export function reviewInspectorApplication(token:string,memberId:string,status:'approved'|'rejected',note:string) {
  return write<{memberId:string;status:string}>('/organization/inspections/applications/'+encodeURIComponent(memberId),'PATCH',token,{status,note});
}
export function reviewInspectionReport(token:string,id:string,status:'approved'|'rejected',note:string) {
  return write<{id:string;status:string}>('/organization/inspections/requests/'+encodeURIComponent(id)+'/review','PATCH',token,{status,note});
}


export type TrackingTab = 'visitors' | 'sessions' | 'events' | 'audit';
export type TrackingRecord = Record<string, unknown>;
export type TrackingRecordPage = {
  items: TrackingRecord[];
  total: number;
  page: number;
  limit: number;
};

export function readTrackingRecords(
  tab: TrackingTab, token: string, page: number, search: string, signal: AbortSignal,
) {
  const query = new URLSearchParams({ page: String(page), limit: '20', search });
  return request<TrackingRecordPage>(`/tracking/${tab}?${query}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}


export type WeeklyBasketSubscription = {
  _id: string;
  memberId: string;
  member?: { fullName?: string; phone?: string; organization?: string } | null;
  status: 'active' | 'paused' | 'cancelled';
  schedule: { frequency: 'daily' | 'weekly' | 'twice_weekly'; weekdays: number[]; deliveryTime: string; timezone: string };
  delivery: { addressId: string; method: string; slot: string };
  discount: { firstOrderCompleted: boolean; rate: number };
  nextDeliveryAt?: string | null;
  startedAt: string;
  updatedAt: string;
};
export type WeeklyBasketOccurrence = {
  _id: string;
  subscriptionId: string;
  memberId: string;
  sequence: number;
  deliveryDate: string;
  deliveryAt: string;
  cancellationDeadline: string;
  status: 'scheduled' | 'processing' | 'order_created' | 'cancelled' | 'skipped' | 'blocked' | 'failed';
  orderId?: string | null;
  lastError?: string | null;
  manuallyPlanned?: boolean;
  member?: { fullName?: string; phone?: string; organization?: string } | null;
};
export type WeeklyBasketSummary = {
  subscriptions: { active: number; paused: number; cancelled: number };
  upcomingOccurrences: number;
  occurrences: Record<string, number>;
};
export type WeeklyBasketSubscriptionPage = {
  items: WeeklyBasketSubscription[]; total: number; page: number; limit: number;
  counts: { active: number; paused: number; cancelled: number };
};
export type WeeklyBasketOccurrencePage = {
  items: WeeklyBasketOccurrence[]; total: number; page: number; limit: number;
};
export type WeeklyBasketAggregation = {
  date: string; occurrenceCount: number; orderCount: number;
  items: Array<{ productId: string; name: string; unitId?: string | null; unitName?: string | null; quantity: number; orderCount: number }>;
};

export function readWeeklyBasketSummary(token: string, signal: AbortSignal) {
  return request<WeeklyBasketSummary>('/organization/weekly-baskets/summary', {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}
export function readWeeklyBasketSubscriptions(token: string, status: string, page: number, signal: AbortSignal) {
  const query = new URLSearchParams({ status, page: String(page), limit: '100' });
  return request<WeeklyBasketSubscriptionPage>(`/organization/weekly-baskets/subscriptions?${query}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}
export function readWeeklyBasketOccurrences(token: string, date: string, status: string, page: number, signal: AbortSignal) {
  const query = new URLSearchParams({ date, status, page: String(page), limit: '50' });
  return request<WeeklyBasketOccurrencePage>(`/organization/weekly-baskets/occurrences?${query}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}

export async function readWeeklyBasketOccurrencesRange(token: string, from: string, to: string, signal: AbortSignal) {
  const items: WeeklyBasketOccurrence[] = [];
  let total = 0;
  for (let page = 1; page <= 20; page++) {
    const query = new URLSearchParams({ from, to, page: String(page), limit: '100' });
    const result = await request<WeeklyBasketOccurrencePage>(`/organization/weekly-baskets/occurrences?${query}`, {
      signal, headers: { Authorization: `Bearer ${token}` },
    });
    items.push(...result.items);
    total = result.total;
    if (items.length >= total || !result.items.length) break;
  }
  return { items, total };
}

export function rescheduleWeeklyBasketOccurrence(token: string, id: string, deliveryDate: string, deliveryTime: string) {
  return request<WeeklyBasketOccurrence>(`/organization/weekly-baskets/occurrences/${encodeURIComponent(id)}/schedule`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ deliveryDate, deliveryTime }),
  });
}
export function readWeeklyBasketAggregation(token: string, date: string, signal: AbortSignal) {
  const query = new URLSearchParams({ date });
  return request<WeeklyBasketAggregation>(`/organization/weekly-baskets/aggregation?${query}`, {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}


export type CurrencyPreferenceChange = {
  _id: string; memberId: string; fromCurrency: 'KARSA' | 'IRR'; toCurrency: 'KARSA' | 'IRR';
  balanceKarsa: number; reservedKarsa: number; activeLotBalanceKarsa: number;
  rateTomanPerKarsha?: number | null; createdAt: string; source?: string;
  member?: { fullName?: string; phone?: string; organization?: string };
};
export function readCurrencyPreferenceChanges(token: string, signal: AbortSignal) {
  return request<{ items: CurrencyPreferenceChange[] }>('/admin/financial/currency-preferences', {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}

export type FinancialDashboard = {
  deposits: Array<{ _id: string; count: number; amountToman: number }>;
  withdrawals: Array<{ _id: string; count: number; amountToman: number; amountKarsa: number }>;
  wallets: { totalKarsa: number; availableKarsa: number; reservedKarsa: number; customers: number };
  currentRate: { rateTomanPerKarsha: number; effectiveFrom?: string; version?: number } | null;
};
export type FinancialRequest = {
  _id: string; memberId: string; status: string; method?: string; amountToman: number;
  amountKarsa: number; rateTomanPerKarsha: number; createdAt: string; bankTransfer?: { trackingCode?: string; payerName?: string; receiptNote?: string };
  iban?: string; accountHolder?: string; bankTrackingCode?: string; member?: { fullName?: string; phone?: string; organization?: string };
  reviewNote?: string; payoutStatus?: string;
};
export type FinancialRate = { _id: string; version: number; rateTomanPerKarsha: number; suggestedRateToman?: number; adjustmentPercent?: number; status: string; note?: string; createdAt: string; effectiveFrom?: string };
export type FinancialJournal = { _id: string; journalNumber: string; sourceType: string; description: string; status: string; createdAt: string; entries: Array<{ accountCode: string; currency: string; debitMinor: string; creditMinor: string }> };
export function readFinancialDashboard(token: string, signal: AbortSignal) {
  return request<FinancialDashboard>('/admin/financial/dashboard', { signal, headers: { Authorization: `Bearer ${token}` } });
}

export type CategoryCommission = {
  categoryId: string; name: string; level: number; parentId: string | null; path: string;
  ratePercent: number | null; effectiveRatePercent: number;
  sourceCategoryId: string | null; sourceCategoryName: string | null;
  version: number; isActive: boolean;
};
export function readCategoryCommissions(token: string, signal: AbortSignal) {
  return request<{ items: CategoryCommission[] }>('/admin/financial/category-commissions', {
    signal, headers: { Authorization: `Bearer ${token}` },
  });
}
export function saveCategoryCommission(token: string, categoryId: string, ratePercent: number | null) {
  return write<{ items: CategoryCommission[] }>(
    '/admin/financial/category-commissions/' + encodeURIComponent(categoryId), 'PATCH', token, { ratePercent },
  );
}
export function readFinancialRequests(token: string, kind: 'deposits'|'withdrawals', signal: AbortSignal) {
  const status = kind === 'withdrawals' ? 'pending,approved' : 'pending';
  return request<{items:FinancialRequest[];total:number}>(`/admin/financial/${kind}?status=${status}&page=1`, { signal, headers: { Authorization: `Bearer ${token}` } });
}
export function reviewFinancialRequest(token: string, kind: 'deposits'|'withdrawals', id: string, status: 'approved'|'rejected', note: string) {
  return write<{id:string;status:string}>(`/admin/financial/${kind}/${id}/review`, 'POST', token, { status, note });
}
export function settleFinancialWithdrawal(token: string, id: string, trackingCode: string) {
  return write<{id:string;status:string}>(`/admin/financial/withdrawals/${id}/settle`, 'POST', token, { trackingCode });
}
export function readFinancialRates(token: string, signal: AbortSignal) {
  return request<{items:FinancialRate[]}>('/admin/financial/rates', { signal, headers: { Authorization: `Bearer ${token}` } });
}
export function proposeFinancialRate(token: string, fields: {baseRateToman:number;adjustmentPercent:number;rateTomanPerKarsha:number;note:string}) {
  return write<FinancialRate>('/admin/financial/rates/proposals', 'POST', token, fields);
}
export function approveFinancialRate(token: string, id: string) {
  return write<FinancialRate>(`/admin/financial/rates/${id}/approve`, 'POST', token, {});
}
export function readFinancialLedger(token: string, signal: AbortSignal) {
  return request<{items:FinancialJournal[];total:number}>('/admin/financial/ledger?page=1', { signal, headers: { Authorization: `Bearer ${token}` } });
}

export type FinancialReconciliation = {
  _id: string; createdAt: string; status: string; summary: {
    walletsChecked: number; journalsChecked: number; walletLotMismatches: number;
    walletLedgerMismatches: number; withdrawalReserveMismatches: number;
    unbalancedJournals: number; reservedKarsa: number;
  }; issues: Array<Record<string, unknown>>;
};
export function readFinancialReconciliations(token:string,signal:AbortSignal) {
  return request<{items:FinancialReconciliation[]}>('/admin/financial/reconciliation',{signal,headers:{Authorization:`Bearer ${token}`}});
}
export function runFinancialReconciliation(token:string) {
  return write<FinancialReconciliation>('/admin/financial/reconciliation/run','POST',token,{});
}

export type FinancialMigrationResult = {
  migrationId:string; done:boolean; batchProcessed?:number; batchSkipped?:number;
  processed:number; skipped:number; remaining?:number;
};
export function backfillLegacyKarsha(token:string) {
  return write<FinancialMigrationResult>('/admin/financial/migrations/legacy-karsha/run','POST',token,{});
}


export type LogisticsVehicleType = 'motorcycle'|'car'|'pickup'|'van'|'truckette'|'truck';
export type LogisticsVehicleRule = {
  allowSingleOrder:boolean; allowConsolidated:boolean; supportsRefrigeration:boolean; supportsFragile:boolean; minBillableWeightKg:number;
  minFillRatio:number; maxStops:number; defaultCapacityM3:number; singleFallbackAfterMinutes:number;
};
export type LogisticsPolicy = {
  _id:'default'; enabled:boolean; version:number;
  vehicleRules:Record<LogisticsVehicleType,LogisticsVehicleRule>;
  interprovincial:{enabled:boolean;minOrders:number;minWeightKg:number;minVolumeM3:number;maxWaitHours:number};
  aggregation:{
    enabled:boolean; scanIntervalSeconds:number; minOrders:number; maxOrders:number;
    pickupRadiusKm:number; destinationRadiusKm:number; maxOfferMinutes:number;
    minSavingsKar:number; driverCostRatio:number; maxPickupStops:number; maxDropoffStops:number;
  };
  financial:{currency:'KAR';precision:number;savingsRecipient:'platform';allocationBasis:'chargeable_weight'};
};
export type LogisticsShipment = {
  _id:string; status:string; orderIds:string[]; totalWeightKg:number; totalVolumeM3:number;
  totalBillableWeightKg:number; createdAt:string; expiresAt?:string; acceptedAt?:string;
  financials?:{customerFreightTotalKar:number;driverPayoutTotalKar:number;platformLogisticsMarginKar:number};
  assignedDriverId?:string; vehicleType?:LogisticsVehicleType; loadingDate?:string; loadingSlot?:string;
};
export function readLogisticsPolicy(token:string,signal:AbortSignal) {
  return request<LogisticsPolicy>('/logistics/admin/policy',{signal,headers:{Authorization:'Bearer '+token}});
}
export function saveLogisticsPolicy(token:string,fields:Partial<LogisticsPolicy>) {
  return write<LogisticsPolicy>('/logistics/admin/policy','PATCH',token,fields);
}
export function readLogisticsShipments(token:string,status:string,signal:AbortSignal) {
  const query=status?'?status='+encodeURIComponent(status):'';
  return request<LogisticsShipment[]>('/logistics/admin/shipments'+query,{signal,headers:{Authorization:'Bearer '+token}});
}
export function runLogisticsBatching(token:string) {
  return write<{created:number}>('/logistics/admin/batching/run','POST',token,{});
}
