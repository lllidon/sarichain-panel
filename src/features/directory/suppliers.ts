import type { NamedRecord } from '../catalog/catalog';

export type SupplierCategory = {
  id: string;
  name: string;
  subcategories: Array<{ id: string; name: string }>;
};
export type SupplierCatalogAsset = { url: string; fileName: string; mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp' };
export type SupplierProduct = {
  _id?: string;
  title: string;
  categoryId: string;
  subcategoryId: string;
  brand?: string;
  description?: string;
  imageUrl?: string;
  isActive: boolean;
  priority: number;
};
export type Supplier = {
  _id: string; name: string; phone: string; city: string; province: string; provinceCode?: string; cityCode?: string;
  contactName?: string; alternatePhone?: string; email?: string; website?: string;
  address?: string; hours?: string; description?: string; catalogAsset?: SupplierCatalogAsset | null; tagIds?: NamedRecord[];
  products?: SupplierProduct[];
  isActive?: boolean; priority?: number; feedbackCount?: number; positiveFeedbackCount?: number;
};
export type SupplierPage = { items: Supplier[]; total: number; page: number; limit: number };
