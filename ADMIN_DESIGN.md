# Devshree — Next-Gen Admin Console (`DESIGN.md` for Google Stitch)

> **Purpose:** Blueprint for designing a **brand-new, modern Admin UI** for Devshree Hardware & Building Materials in Google Stitch. This is a fresh architectural redesign — do **not** reproduce the legacy stacked form layout.

---

## 1. Design Philosophy & Aesthetic Direction
- **Theme:** **Warm Architectural Craft** — modern, high-clarity B2B/B2C commerce workspace inspired by luxury architectural studios and modern SaaS command centers.
- **Visual Character:** Crisp alabaster-stone canvas, pure white elevated cards with subtle `1px` warm borders, generous whitespace, terracotta primary actions, deep bronze typography, and brushed-gold micro-accents.
- **Ergonomics:** Built for fast daily store operations by a non-technical owner — table-first views, slide-over drawers instead of long scrolling forms, `⌘K` global search, and clear status pills.

---

## 2. Color System & Design Tokens

| Role | Token | Hex / Value | Usage |
|---|---|---|---|
| **App Canvas** | `--bg-canvas` | `#F8F5F0` | Main alabaster-stone background |
| **Elevated Surface** | `--bg-surface` | `#FFFFFF` | Cards, drawers, tables, modals |
| **Subtle Surface** | `--bg-muted` | `#F2ECE4` | Segmented controls, table headers, hover states |
| **Rail / Nav Surface** | `--bg-rail` | `#1E1B18` | Deep-bronze/charcoal collapsible left navigation rail |
| **Border Hairline** | `--border-default` | `#E8E1D7` | Card & input borders |
| **Primary Ink** | `--text-primary` | `#1E1B18` | Headings, primary metrics, table titles |
| **Secondary Ink** | `--text-secondary` | `#6E685F` | Labels, subtitles, metadata |
| **Primary Accent** | `--accent-terracotta` | `#C2623B` | Primary CTAs, active tabs, focus rings, key badges |
| **Accent Hover** | `--accent-terracotta-dark` | `#A54E2B` | Button hover state |
| **Brushed Gold** | `--accent-gold` | `#B8863B` | B2B/VIP highlights, subtle premium tags |
| **Soft Accent Tint** | `--accent-tint` | `#FDF3EE` | Active row highlight, selected pill fill |
| **Success** | `--status-success` / bg | `#1F7A4C` / `#EBF7F0` | Paid, In Stock, Store Live, Delivered |
| **Warning** | `--status-warning` / bg | `#D97706` / `#FEF4E6` | Low Stock, Pending UTR Verification |
| **Danger** | `--status-danger` / bg | `#B9382C` / `#FDECEC` | Out of Stock, Cancelled, Destructive actions |

---

## 3. Typography & Hierarchy
- **Display & Headings:** `'Manrope'` (`700`–`800`, `-0.025em` tracking) — crisp geometric authority for KPIs (`28px`–`32px`) and section titles (`20px`).
- **UI & Tables:** `'Inter'` (`400`–`600`, `13px`–`14px`) — clean legibility for table cells, dropdowns, and drawer forms.
- **Financials, SKUs & Codes:** `'JetBrains Mono'` with `tabular-nums` for prices (`₹2,537.00`), GST, UTRs, HSN codes, and order IDs.

---

## 4. New Navigation Shell & Layout Grid
- **Dark Deep-Bronze Slim Navigation Rail (`#1E1B18`, `72px` collapsed / `232px` expanded):**
  - Devshree monogram badge at top.
  - Grouped nav items with active terracotta left pill indicator (`#C2623B`):
    - **Core:** `Dashboard`, `Orders` (with pending badge), `Products`, `Customers`
    - **Merchandising:** `Categories`, `Paint Studio`, `Offers & Banners`, `PDF Catalogs`
    - **System:** `Store Settings`
  - Bottom pinned `View Live Store ↗` shortcut + `Store Administrator` avatar.
- **Minimal Top Command Bar (`56px` height):**
  - Left: Current view title + quick filter/breadcrumb.
  - Center: Global `⌘K` search pill (`Search orders, SKUs, customers, or products...`).
  - Right: `● Live` store status pill, Notification bell drawer trigger, and primary page CTA (e.g. `+ New Product`).

---

## 5. New Screen Blueprints (All 9 Admin Screens)

### A. Overview / Executive Dashboard (12-Column Bento Grid)
- **Top Bento Row (4 KPI Cards):** Today's Revenue (`₹` + trend `%`), Orders to Fulfill (pending + UTR check), Low Stock Alerts (clickable jump), Avg Order Value.
- **Middle Row (8 cols + 4 cols):**
  - **Left (8 cols):** Smooth Revenue & Order Volume area chart (7D / 30D / 90D segmented toggle) in `#C2623B` gradient fill.
  - **Right (4 cols):** **Action Required Queue** — Pending UTR payment verifications & Low-stock SKUs with 1-click `Verify` / `Restock` buttons.
- **Bottom Row:** Recent Orders live feed table with status pills and slide-over quick view.

### B. Products Management (Table-First + Slide-Over Drawer)
- **Main Canvas (Full Width):**
  - **Filter Bar:** Search input, Department pills (`All`, `Hardware`, `Electric`, `Plumbing`, `Paints`, `Lamination`), Stock status dropdown (`All`, `In Stock`, `Low Stock`, `Out of Stock`), and `Export CSV`.
  - **Clean Product Table:** Checkbox, Thumbnail + Name + Brand, Category/Subcategory pill, Size tag, Base/Customer Price (`₹`), Stock inline badge, Status toggle, and `Edit` / `Duplicate` / `Delete` menu.
- **Slide-Over "Add / Edit Product" Drawer (`620px` right-side sheet):**
  - Sticky header (`Add Product` + `Save Product` terracotta button).
  - Compact 2-column grid: Image dropzone, Name, Category, Subcategory, Brand, **Category-Driven `Size` Dropdown**, Selling Price (`₹`), GST Rate (`%`), Stock Qty, Low Stock Alert, Original MRP (`₹`) & Discount (`% OFF`), and Storefront Badge chips (`Bestseller`, `New`, `Featured`, `Deal`).
  - Sticky bottom **Live Price Summary Bar** (`Base: ₹X • GST: ₹Y • Customer Price: ₹Z`).

### C. Orders & GST Fulfillment (Split-View Workspace)
- **Top Segmented Tabs:** `All Orders` | `UTR Verification` | `Processing` | `Dispatched` | `Delivered` | `Cancelled`.
- **Master-Detail Split View:**
  - **Left Order Feed:** Compact order cards with `Order ID` (`JetBrains Mono`), customer name, timestamp, payment badge (`UPI / UTR`, `COD`), total (`₹`), and status pill.
  - **Right Order Inspector Panel:** Customer details + B2B GSTIN, line items showing **exact selected Size/Variant & SKU**, Payment & 12-digit UTR verification card (`Approve Payment` / `Flag`), Status stepper, and **`Print Tax Invoice`** / **`Send WhatsApp Update`** buttons.

### D. Categories & Subcategories (Department Grid + Drawer)
- **Main Canvas (5 Trade Department Cards):** Clean 5-card architectural grid for **Hardware**, **Electric**, **Plumbing**, **Paints**, and **Lamination** — each card showing department thumbnail, product count, active subcategory count, and `Manage` action.
- **Subcategory Chips & Slide-Over Editor:** Clicking a department reveals its subcategories as editable pills with circular thumbnails, quick `+ Add Subcategory` input, and image/title/description editor drawer.

### E. Customers & B2B Directory (CRM Table + Profile Drawer)
- **Top Summary Strip:** Total Customers, Verified B2B Contractors (with GSTIN), Repeat Buyers, Lifetime Value (`₹`).
- **Searchable Directory Table:** Customer Avatar/Initials, Name & Phone, Business Name & GSTIN badge (`JetBrains Mono`), Total Orders, Total Spend (`₹`), Last Order Date, and `View Profile` / `WhatsApp` actions.
- **Customer Profile Slide-Over Drawer:** Contact info, saved delivery addresses, GST billing details, and full past order history with 1-click invoice access.

### F. PDF Catalogs & Lookbooks (Media Grid + Upload Modal)
- **Header Action:** `+ Upload PDF Catalog` (`#C2623B` primary button).
- **3-Column Catalog Card Grid:** Each card displays a vertical cover thumbnail preview, Catalog Title, Brand/Department tag (`Hardware`, `Paints`, `Lamination`), file size (`MB`) & page count, download count, and quick `Preview PDF`, `Edit`, or `Delete` buttons.
- **Upload / Edit Modal:** Drag-and-drop PDF dropzone + Cover Image uploader, Title, Department dropdown, and `Publish to Storefront` toggle.

### G. Offers, Hero Carousel & Deals (Visual Banner Studio)
- **Top Segmented Tabs:** `Hero Carousel Slides` | `Promotional Offer Strips` | `Regular Hardware Deals`.
- **Live Aspect-Ratio Banner Cards:** Visual preview of each homepage slide/offer banner showing badge pill (`Festive Pricing`, `Up to 40% OFF`), Headline, Subtitle, CTA button text, target category link, active status toggle, and `↑` / `↓` reorder controls.
- **Slide-Over Banner Editor:** Image upload + live preview card, Badge text, Headline, CTA label/link, and Active toggle.

### H. Paint Studio (Clean Tabbed Workspace)
- **Top Tabs:** `Paint Types` | `Brands` | `Products & Litre Packs` | `Official Shade Swatches`.
- **Shade Swatch Grid:** Visual circular color swatch cards displaying color hex preview, Official Shade Name, Brand Shade Code (`JetBrains Mono`), and instant search by code or name.

### I. Store Settings (Transportation & Store Config)
- **Centered Single-Column Layout (`max-width: 780px`):**
  - **Live Customer Banner Preview Card:** Shows in real time how the storefront announcement bar will look to customers.
  - **Transportation & Delivery Policy Card:** Mode selector (`Threshold-Based Free Delivery`, `Flat Shipping Rate`, `100% Free Delivery`), Shipping Fee (`₹`), Free Shipping Threshold (`₹`), and `Save Settings` button.

---

## 6. Component & Motion Guidelines
- **Radius:** `16px` for Bento cards/drawers, `10px` for inputs/buttons, `999px` for filter pills and status badges.
- **Transitions:** Crisp `180ms cubic-bezier(0.16, 1, 0.3, 1)` slide-over drawers, subtle hover border darkening (`#D6CCC0`), zero bouncy/cartoony animations.
- **Responsive:** On tablet/mobile (`< 768px`), rail collapses to bottom/top drawer, split-views stack cleanly, and slide-over drawers become full-height bottom sheets.

---

## 7. Ready-to-Use Google Stitch Prompts (All 9 Screens)

### Prompt 1 — Executive Dashboard
> Design a brand-new modern e-commerce Admin Dashboard for "Devshree Hardware" using a Warm Architectural Craft theme: `#F8F5F0` alabaster canvas, `#FFFFFF` cards with `1px solid #E8E1D7` borders, a sleek `#1E1B18` dark deep-bronze collapsible left icon rail (`232px`), `#C2623B` terracotta primary accents, `Manrope` headings, and `JetBrains Mono` numbers. Include a minimal `56px` top command bar with a centered `⌘K` search bar and `● Live` badge. Below, build a 12-column Bento grid: 4 KPI cards at top (`Today's Revenue`, `Pending Orders`, `Low Stock Alerts`, `Avg Order Value`), an 8-column smooth terracotta revenue area chart next to a 4-column "Action Required" card (UTR payment verification & low-stock quick restock), and a clean Recent Orders table at the bottom.

### Prompt 2 — Orders Split-View & GST Invoice Inspector
> Using the same Devshree Warm Architectural Craft design system (`#F8F5F0` canvas, `#1E1B18` dark rail, `#FFFFFF` cards, `#C2623B` terracotta accents), design a Split-View Orders Management screen: top segmented status tabs (`All`, `UTR Verification`, `Processing`, `Dispatched`, `Delivered`), a scrollable order list on the left, and a detailed Order Inspector panel on the right showing customer info, ordered items with selected size chips (`18mm · 7ftx4ft`, `4 Litres`), a highlighted 12-digit UTR payment verification box with `Verify & Confirm` button, order progress stepper, and `Print Tax Invoice` / `WhatsApp Customer` action buttons.

### Prompt 3 — Products Table + Slide-Over Drawer
> Using the same Devshree Warm Architectural Craft design system (`#F8F5F0` canvas, `#1E1B18` dark rail, `#FFFFFF` surfaces, `#C2623B` terracotta CTAs), design the Products Management screen as a full-width table-first workspace with a right-side `620px` Slide-Over Drawer open for "Add New Product". The main background shows category filter pills (`All`, `Hardware`, `Electric`, `Plumbing`, `Paints`, `Lamination`) and a clean product table with size tags and stock badges. Inside the right slide-over drawer, show a compact 2-column form with image upload dropzone, Product Name, Category, Subcategory, Brand, a category-driven `Size` dropdown, Selling Price (`₹`), GST Rate, Stock, Low Stock Alert, MRP/Discount, and a sticky bottom bar showing `Customer Price (Incl. GST)` and a terracotta `Save Product` button.

### Prompt 4 — Categories & Subcategories Screen
> Using the same Devshree Warm Architectural Craft design system (`#F8F5F0` canvas, `#1E1B18` dark rail, `#FFFFFF` cards, `#C2623B` terracotta accents), design the Categories Management screen: top bar with `Categories & Departments` title and `+ Add Subcategory` button, a 5-card grid for the 5 departments (`Hardware`, `Electric`, `Plumbing`, `Paints`, `Lamination`) each showing thumbnail, product count, and active badge, plus a clean bottom panel displaying the selected department's subcategories as circular-thumbnail chips with inline edit/delete controls.

### Prompt 5 — Customers & B2B Directory Screen
> Using the same Devshree Warm Architectural Craft design system (`#F8F5F0` canvas, `#1E1B18` dark rail, `#FFFFFF` cards, `#C2623B` terracotta accents), design the Customers CRM screen: 4 KPI cards at top (`Total Customers`, `B2B GSTIN Buyers`, `Repeat Customers`, `Lifetime Revenue ₹`), a search & filter bar (`All`, `B2B Contractors`, `Retail`), and a clean directory table showing Customer Avatar, Name & Mobile, Business GSTIN pill (`JetBrains Mono`), Orders Count, Total Spend (`₹`), Last Order Date, and `View Profile` / `WhatsApp` buttons, with a slide-over Customer Profile drawer on the right.

### Prompt 6 — PDF Catalogs & Lookbooks Screen
> Using the same Devshree Warm Architectural Craft design system (`#F8F5F0` canvas, `#1E1B18` dark rail, `#FFFFFF` cards, `#C2623B` terracotta accents), design the PDF Catalogs Management screen: top bar with `PDF Catalogs & Brochures` title, department filter pills, and `+ Upload Catalog` terracotta button; below, a 3-column grid of clean catalog cards each featuring a vertical brochure cover preview, Catalog Title, Brand/Department tag, file size badge (`4.2 MB • 28 pages`), `Published` status pill, and `Preview PDF`, `Edit`, and `Delete` action buttons.

### Prompt 7 — Offers, Carousel & Deals Screen
> Using the same Devshree Warm Architectural Craft design system (`#F8F5F0` canvas, `#1E1B18` dark rail, `#FFFFFF` cards, `#C2623B` terracotta accents), design the Offers & Carousel Management screen: top segmented tabs (`Hero Carousel`, `Offer Banners`, `Regular Deals`), a `+ Add New Banner` terracotta button, and a 2-column grid of wide aspect-ratio banner preview cards showing the dark warm hero image, offer badge (`Up to 40% OFF`), headline, CTA button label, Active switch toggle, and reorder/edit/delete controls.

### Prompt 8 — Paint Studio Screen
> Using the same Devshree Warm Architectural Craft design system (`#F8F5F0` canvas, `#1E1B18` dark rail, `#FFFFFF` cards, `#C2623B` terracotta accents), design the Paint Studio Admin screen: top segmented tabs (`Paint Types`, `Brands`, `Products & Sizes`, `Shade Swatches`), a search bar for shade name or code, `+ Add Shade` terracotta button, and a visual grid of official paint colour swatch cards showing circular colour preview, Shade Name, Brand badge (`Asian Paints`, `Berger`), Official Shade Code (`JetBrains Mono`), and quick edit/delete icons.

### Prompt 9 — Store Settings (Transportation & Delivery)
> Using the same Devshree Warm Architectural Craft design system (`#F8F5F0` canvas, `#1E1B18` dark rail, `#FFFFFF` cards, `#C2623B` terracotta accents), design a clean centered Store Settings screen (`max-width: 780px`): at the top, a live preview pill banner showing `"Free express dispatch across India on orders above ₹1,999"`, followed by a Transportation Policy card with 3 radio/tile options (`Threshold Free Delivery`, `Flat Shipping Rate`, `100% Free Delivery`), inputs for Shipping Fee (`₹`) and Free Delivery Threshold (`₹`), and a bottom terracotta `Save Settings` button.
