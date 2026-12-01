# Sarichain Panel — Knowledge Graph

> Snapshot: `main` | Architecture map for future task handoffs. This is a structural guide, not a replacement for source code.

## Runtime and stack
- React 19 + TypeScript + Vite; RTL admin SPA, light/dark theme.
- Node.js >= 22.12.0. `npm run dev`, `npm run build`.
- Browser API calls go through the Vite/proxy-facing `/api` prefix (configure `BACKEND_URL` for the backend target).
- Live access token and demo flag are held in tab `sessionStorage`; theme preference in `localStorage`.
- Demo mode is read-only and uses local demo data.

## Knowledge graph

```mermaid
flowchart TD
  App["src/App.tsx<br/>Shell, auth, routing, role-aware navigation"]
  Login["features/auth/Login.tsx"]
  API["src/api.ts<br/>Typed HTTP client"]
  Catalog["features/catalog<br/>CatalogView / CatalogEditor / TagManager"]
  Members["features/members<br/>MembersView / MemberEditor / upgrade requests"]
  Directory["features/directory<br/>SuppliersView"]
  Inventory["features/inventory<br/>InventoryView"]
  Org["features/organization<br/>OrdersView / SettingsDrawer"]
  Transport["features/transport<br/>vehicles / orders / tariffs"]
  Inspections["features/inspections<br/>inspector approvals, reports and reward review"]
  Pilot["features/pilot<br/>PilotPreview + demo data"]
  Styles["styles.css"]
  Backend["sarichain-back<br/>NestJS REST API"]

  App --> Login
  App --> API
  App --> Catalog
  App --> Members
  App --> Directory
  App --> Inventory
  App --> Org
  App --> Transport
  App --> Inspections
  App --> Pilot
  App --> Styles
  API --> Backend
  Catalog --> API
  Members --> API
  Directory --> API
  Inventory --> API
  Org --> API
  Transport --> API
```

## Main feature boundaries
- **Catalog**: products, categories, brands, tags; searchable/paginated lists and editor workflows.
- **Members**: panel users, customers, producers and service providers; profile editing and account-upgrade review.
- **Directory**: published material suppliers for members; management view can include drafts.
- **Organization**: branch/profile settings and branch-scoped orders.
- **Operations**: inventory, transport vehicles, transport orders and zone tariffs; management-only areas.
- **Inspections**: management review of inspector applications, submitted field reports, report decisions and inspection reward policy. Inspector-facing opportunity discovery and volunteering are handled by `sarichain-web`.
- **Pilot**: isolated preview/data presentation.

## Material supplier directory management

- The supplier form reuses `LocationFields` and the shared locations API. Province and city are required dropdowns; city options reload when the province changes. Canonical codes are submitted and validated by the backend.
- Each supplier can upload one official company catalogue as PDF/JPEG/PNG/WebP (maximum 15 MiB). The upload uses the management-only supplier asset endpoint; removing the attachment is saved with the supplier profile.
- Products are shown as compact semantic table rows. The details row expands/collapses as an accordion. Existing product titles are saved on blur; category and subcategory changes are saved immediately through the inline product endpoint. New products are persisted with the supplier form, then become inline-editable.
- The accordion holds secondary details (brand, image, description, publication and priority). Saving the supplier keeps the editor open, refreshes the saved record and collapses all products back to compact rows.


- The «بانک تأمین‌کنندگان» section manages a separate directory of supplier companies and stores, not marketplace customers, producers or product-catalog entries.
- `src/features/directory/SuppliersView.tsx` edits the organization/contact profile and an embedded catalogue of supplier products. Products are managed as informational listings only: title, category/subcategory, brand, description and image; there are no price or order fields.
- `src/features/directory/suppliers.ts` models the supplier catalogue and the backend taxonomy. `readSupplierCategories` fetches the canonical category tree from `GET /directory/material-suppliers/categories`; do not create a second panel-only taxonomy.
- Product photos use the existing managed image upload helper `uploadCatalogImage`; saved URLs are served through the website's `/web/catalog-images/:id` route.
- Publication is controlled separately at supplier and product level. Only management can create/update/publish; other authenticated roles may only read published directory entries.
- The taxonomy and validation live in `sarichain-back/src/modules/directory`; the member-facing catalogue is in `sarichain-web/src/components/Directory`.

### Supplier editor interaction and attachments

## Producer category-change request review

- `src/api.ts` models `AccountUpgradeRequest.kind` with the additional `producer_categories` variant and carries current/requested category IDs and labels. The existing request-list and review calls are reused:
  - `GET /members/account-upgrades/requests`
  - `PATCH /members/account-upgrades/:id/review`
- `src/features/members/AccountUpgradeRequestsView.tsx` labels this request as a producer category change and displays current categories, requested categories, and the calculated additions/removals. Management/admin users can approve or reject it and include a review note.
- Approval is applied by the backend, not by the panel: the backend replaces the member's `allowedProductCategoryIds` with the requested set. The panel only submits the decision; backend authorization and validation remain authoritative.
- Related producer-side UI and API proxy are in `lllidon/sarichain-web`; request validation and permission mutation are in `lllidon/sarichain-back`. See each repository's `docs/KNOWLEDGE_GRAPH.md` for the full flow.
- Relevant change: panel PR #5 merged to `main`. Rebuild/redeploy the panel for the new request kind and comparison details to appear.

## Authorization model visible in the UI
- `management`: broad access; settings, inventory and transport operations.
- `admin`: member/branch operational scope and account-upgrade review; catalog writes are exposed only when role is management in the catalog view.
- `client`: navigation is forced to orders.
- Backend guards remain authoritative; hiding a UI link is not an authorization boundary.

## Catalog pagination

- `src/features/catalog/CatalogView.tsx` owns the catalog list state (`page`, search, section) and renders numbered pagination for products, categories, and brands.
- The pager includes previous/next controls, a highlighted current page using `aria-current="page"`, direct page selection, and ellipses when needed. At most 5 numeric page buttons are displayed at once (including the first/last page); the current page stays visible with nearby pages.
- `src/styles.css` styles the pagination with the panel's green theme tokens, consistent button sizing, hover/focus states, and responsive wrapping for smaller screens.
- When the page, search term, or catalog section changes, `CatalogView` fetches the corresponding API page; changing search resets to page 1. Keep the page-window calculation and accessibility labels aligned with this state.

## Visitor tracking and activity history

- `src/features/tracking/VisitorTrackingView.tsx` is a read-only, management-only view for `visitor_profiles`, `web_sessions`, `activity_events` and `audit_logs`, exposed through `src/api.ts` and backend `/tracking/*` endpoints.
- `src/App.tsx` adds the `#tracking` route under the reports navigation group; the UI link and backend `AdminGuard` both restrict access to the management role.
- Tabs show visitor IDs, sessions, authenticated member activity events and authentication/security/account-CRUD audit records. Audit rows include actor and target IDs; selecting a visitor ID filters the sessions tab. This is a log browser, not an analytics dashboard or campaign manager.
- Guest records contain only browser-session IDs and minimal session timestamps; no guest page behavior is available by design. Guest and authenticated member histories remain separate. Records are retained by backend TTL indexes for approximately six months.

## Catalog producer price limits

- Product catalog editing exposes minimum and maximum allowed producer offer prices in Karsha per sale unit. These are stored on the product price range and enforced by the backend when a producer creates or imports an offer.
- If a product has no configured range, producer offer creation is blocked until management sets both bounds. Variants can use their own range or inherit the master product range.

## Change-impact guide
- Navigation, URL hash sections, session and theme: `src/App.tsx`.
- HTTP routes, request/response types and token headers: `src/api.ts`.
- Feature-specific UX: matching `src/features/<feature>/`.
- Global layout, responsive behavior and theme tokens: `src/styles.css`.
- Backend contract changes must be coordinated with `lllidon/sarichain-back`; public marketplace behavior belongs primarily to `lllidon/sarichain-web`.

## Cross-project links
- Backend: https://github.com/lllidon/sarichain-back
- Public website: https://github.com/lllidon/sarichain-web
