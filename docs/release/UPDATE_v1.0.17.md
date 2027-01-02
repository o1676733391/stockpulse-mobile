# StockPulse Mobile — Release Update Notes (v1.0.17)

**Date:** January 2, 2027  
**Platform:** iOS (TestFlight) & Android  
**Version:** `1.0.17`  
**Bundle ID:** `ch.tks-group.stockpulse`

---

## Executive Summary

Release **v1.0.17** delivers all requested hospitality & gastronomy enhancements from the client's feedback flowchart and pricing calculation workbook (`Tabelle1`):

1. **Hierarchical Upper Groups with Subfolders & Deletion**
2. **Quick Single-Item & Multi-Select Bulk Inventory Deletion**
3. **Recipes-Only Section with Hierarchical Recipe Groups**
4. **Total Food Cost (Wareneinsatz) Clearly Listed Below Each Recipe**
5. **Streamlined Navigation Labels (`Calculation` / `Kalkulation` & `Recipes` / `Rezepte`)**
6. **Full Swiss/DACH Progressive Gastronomy Price Calculation Engine (`Calculation` / `Kalkulation`)**

---

## Detailed Feature Changes

### 1. Upper Groups (`Obergruppen`) — Delete & Nested Folders
- Customers can now **delete any group** (both custom and default groups, with a one-tap option to restore defaults if needed).
- Customers can create **nested subfolders** inside any parent folder — for example:
  - `Wine` → `White wine`, `Red wine`, `Rosé`
- Selecting a parent folder in Inventory automatically displays an interactive **breadcrumb trail** (e.g. `All › Wine › White wine`), subfolder filter chips, and a quick `+ Subfolder` button, while showing items from the parent and all nested subfolders.
- **Files:** `src/services/upperGroupService.ts`, `src/app/inventory/overview.tsx`, `src/components/inventory/add-edit-item-modal.tsx`

### 2. Inventory — Quick Single & Bulk Item Deletion
- Added a direct **quick-delete trash icon button** on every inventory item card with confirmation dialog and instant list removal.
- Added a **Bulk Select / Delete** mode toggle right in the inventory summary bar (`Select` / `Löschen`) with per-card checkboxes, **Select All / Deselect All**, and **Delete (N)** in one action.
- **Files:** `src/app/inventory/overview.tsx`

### 3. Recipes — Recipes-Only Section & Hierarchical Recipe Groups
- Removed non-recipe calculator/scaler tool cards and BOM info banners from the Recipes screen so the **Recipes** section contains **only recipes**.
- Added customizable **Hierarchical Recipe Groups** (`src/services/recipeGroupService.ts`) supporting nested categories such as:
  - `Kitchen › Hot Kitchen › Pasta` (e.g. Spaghetti Bolognese)
  - `Kitchen › Hot Kitchen › Beef` (e.g. Entrecôte)
  - `Kitchen › Hot Kitchen › Pizza`, `Fish & Seafood`, `Main Course`, `Burgers`
  - `Kitchen › Cold Kitchen › Starters`, `Salads`, `Desserts`
  - `Bar & Drinks › Coffee, Tea & Soft Drinks`, `Cocktails & Spirits`, `Wine & Beer`
- Customers can create custom top-level groups or subgroups, delete groups, and assign/create groups directly while creating or editing a recipe.
- **Files:** `src/services/recipeGroupService.ts`, `src/app/recipes/index.tsx`, `src/app/recipes/create.tsx`, `src/app/recipes/edit.tsx`

### 4. Food Cost Displayed Below the Recipe & Compound Loss Formula
- Updated ingredient loss calculation to match the exact compound formula from the client's Excel sheet (`Tabelle1`):
  - Base Cost = Quantity (unit-converted) × Unit Cost
  - After Trimmings (`Rüstverlust / Abschnitt`) = Base Cost × `(1 + Trimmings %)`
  - After Cooking Loss (`Garverlust`) = After Trimmings × `(1 + Cooking Loss %)`
- Added a prominent **Total Food Cost (`Gesamter Wareneinsatz`)** summary card directly **below the recipe's ingredients list**, explicitly stating the food cost incurred by the dish per portion (plus total batch cost when yield > 1) with a one-tap **Open in Calculation** button.
- **Files:** `src/services/recipeService.ts`, `src/app/recipes/[id].tsx`, `src/app/recipes/create.tsx`, `src/app/recipes/edit.tsx`

### 5. Navigation Labels (`Calculation` / `Kalkulation` & `Recipes` / `Rezepte`)
- Renamed `"Recipe & Menu Tools"` / `"Rezept- & Menü-Tools"` to simply **`Calculation`** (EN) / **`Kalkulation`** (DE) across the **More** tab and localization files (`en`, `de`, `fr`, `es`, `it`).
- Renamed `"Recipes & BOM"` / `"Rezepte & Stücklisten"` to **`Recipes`** (EN) / **`Rezepte`** (DE).
- **Files:** `src/app/(tabs)/more.tsx`, `src/locales/{de,en,fr,es,it}/common.json`, `src/components/ui/icons.tsx`

### 6. Calculation Screen (`Kalkulation`) — Hierarchy, Dish Code Search & Progressive Gastronomy Table
- Heading updated to **`Calculation`** / **`Kalkulation`**.
- Added **dish code & name search** (e.g. searching `REC-COF` immediately finds `Cappuccino Grande #REC-COF-CAPP`).
- Added interactive **category hierarchy drill-down** (`All Categories › Kitchen › Hot Kitchen › Pasta › Spaghetti Bolognese`).
- Added collapsible **ingredient food-cost breakdown** (showing base cost, trimmings %, cooking loss %, and total food cost).
- Implemented the exact progressive Swiss/DACH gastronomy calculation table from `Tabelle1`, with customer-editable yellow input fields persisted per recipe (plus "Save Defaults"):

| Line Item | Formula / Editable Field | Example (`Spaghetti Bolognese`) |
|---|---|---|
| **Cost of goods sold (Wareneinsatz)** | `100%` (from recipe food cost) | `CHF 5.27` |
| **+ Overhead surcharge (Gemeinkostenzuschlag)** | Customer input % (default `200%`) | `200%` |
| **= Total cost / cost price (Selbstkosten)** | `COGS × (100 + Overhead%) / 100` (`300%`) | `CHF 15.80` |
| **+ Profit margin (Gewinnzuschlag)** | Customer input % (default `30%`) | `30%` |
| **= Base price for service charge** | `Total cost × (100 + Profit%) / 100` (`130%`) | `CHF 20.55` |
| **+ Service charge (Bedienungszuschlag)** | Customer input % (default `30%`) | `30%` |
| **= Net selling price (Netto-Verkaufspreis)** | `Base price × (100 + Service%) / 100` (`130%`) | `CHF 26.71` |
| **+ Value-added tax / VAT (MwSt.)** | Customer input % (defaults to store VAT) | `8.1%` |
| **= Inclusive price (Inklusivpreis / Brutto)** | `Net selling × (100 + VAT%) / 100` (`108.10%`) | `CHF 28.87` |
| **Calculation factor (Kalkulationsfaktor)** | `Net selling price ÷ COGS` | `5.07` |
| **Ticket price (Kartenpreis)** | Guest-facing editable menu price | `CHF 29.00` |

- **Files:** `src/services/calculationService.ts`, `src/app/recipes/cost-calculator.tsx`

---

## Verification & Quality Assurance

- **Excel Formula Parity Test (`Spaghetti Bolognese`):** 15/15 assertions matched `Tabelle1` to the exact cent (`CHF 5.27 → 15.80 → 20.55 → 26.71 → 28.87`, factor `5.07`, ticket `CHF 29.00`).
- **TypeScript (`npx tsc --noEmit`):** 0 errors.
- **ESLint:** 0 errors, 0 warnings across all new & modified files.
- **Live Physical Device End-to-End QA (Sony Xperia Ace II, Android, staging backend):**
  - Upper Groups: Created nested `QA Wein › Weisswein`, verified breadcrumb & cascading delete — **PASS**
  - Inventory Quick Delete: Verified 1-tap trash dialog & bulk multi-select bar — **PASS**
  - Recipes: Verified recipes-only layout & `Alle > Küche > Warme Küche` drill-down — **PASS**
  - Recipe Detail Food Cost: Verified `Gesamter Wareneinsatz (Food Cost)` card directly below ingredients (`CHF 5.60 pro Portion`) — **PASS**
  - More Tab & Calculation: Verified `Kalkulation` label, heading, progressive Excel table, factor `5.07`, editable `Kartenpreis`, and dish-code search `REC-COF` — **PASS**
