# Inventory implementation plan (not deployed)

Inventory is deliberately separate from menu stock availability and accounting profit. Balances are in an explicit base unit per material; barcode packages carry a fixed positive quantity of that same unit. No unit conversion is inferred from text.

Staff first register inventory materials and units, then choose a registered material and quantity for every ingredient in a new or edited recipe; the database enforces this. No unit conversion is inferred. Existing manual recipes and mappings are not altered and remain usable, but editing a legacy recipe requires the staff member to select each material explicitly; do not guess matches. Each product size must still be linked to its recipe, with the yield per sold item set explicitly. Saving a linked recipe updates associated product mappings for future preparation only, never historical stock movements.

Activation must be an explicit staff action after setup. Only orders created at or after activation are eligible, and consumption is posted atomically the first time an eligible order enters preparation. Old orders are never backfilled. Operations and consumption must be transactional, auditable and idempotent under retries/concurrency; the ledger retains non-personal order references after cancellation. Cancellation never automatically restores materials. Manual corrections require an explicit adjustment and reason. A missing or stale mapping must never silently produce a complete-looking consumption total.

The barcode scanner must have a manual-entry fallback and not rely solely on BarcodeDetector, which is unavailable on some browsers. Camera permission, HTTPS, app lifecycle and stopping tracks must be handled. No test should create a real order or alter real stock.

Before deployment, exercise authentication, duplicate scans and retries, simultaneous updates, activation boundary, quantity scaling, recipe revisions, insufficient balance, preparation retries, status skipping/reversion, order edits after preparation, cancellation, and rollback. Clearly label consumption as an estimate based on recipes, not a physical stock count. Production activation and opening balances belong to the staff after configuration.

## Operations and testing

The feature is inactive until staff explicitly activate it after mapping all available products. While active, preparation of an eligible order is blocked if its mapping is missing or stale; the staff member can correct the mapping or pause deductions. Pausing does not backfill orders created before reactivation. Negative balances are permitted and should trigger a physical stock review. When quantities change after preparation, the original consumption remains and the order is flagged for manual review; cancellation does not restore stock. A review requires a note, and manual stock changes are separate audited movements. The most recent 200 movements are displayed; estimated consumption totals cover all recorded consumption.

Run local database tests with `PGLITE_MODULE=/path/to/@electric-sql/pglite node tests/manual/inventory-pglite.cjs`. The browser harness `tests/manual/inventory-browser.cjs` uses mocked RPC data and a generated EAN-13 fixture; it does not test a physical camera. Neither test contacts production.
