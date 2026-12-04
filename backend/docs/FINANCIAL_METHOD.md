# Financial review methodology and product boundaries

## Do not misrepresent review signals as proven recovery

Wildberries and Ozon have separate sales, commissions, returns, logistics/storage, settlements and bank withdrawal periods. A row with 1,000 RUB sale and 850 RUB to transfer does **not** establish an improper 150 RUB deduction. The marketplace import mode deliberately avoids such a formula.

**Marketplace mode** currently:
- maps buyer-specified named columns to normalized monetary fields;
- classifies each operation by its documented type text when available;
- flags potential duplicate exact rows, negative transfer amounts on positive sales, commission amount greater than gross sale;
- reports invalid rows and unresolved fields;
- does *not* call the aggregate difference an established loss.

**Ledger mode** compares two source fields supplied by the user as corresponding amounts for the same operation, with integer kopecks, then flags non-zero differences exceeding the threshold. It does *not* establish which party owes money.

For real claims, first establish both documents' reporting periods, actual transfer dates, reversals/returns, applicable commission tariff versions, tax withholdings and payment-capture rules, and determine source lineage for each calculation. Every reported discrepancy should link to source filename, row number, source field, official formula version and any supporting statement.

## Format version support

Current column aliases are *hints*, not guaranteed canonical official schemas. Ozon's generic `Сумма по операции` is intentionally not treated as a catch-all miscellaneous charge; doing so would mix unrelated cashflows and distort totals.

The system does not currently certify or parse every real marketplace layout. Do not promise reimbursements based on beta outputs. Before supporting paid users, obtain anonymized real reports and create golden-fixture tests for each supported report version.

## Sources

- [Wildberries: детализация еженедельного отчёта реализации](https://seller.wildberries.ru/instructions/ru/ru/material/how-to-read-fimancial-reports-detalization)
- [Wildberries: еженедельные отчёты реализации](https://seller.wildberries.ru/instructions/ru/ru/material/how-to-read-general-financial-report)
- [Wildberries: вывод денег](https://seller.wildberries.ru/instructions/ru/ru/material/how-to-transfer-money-to-your-bank-account)

The platform is independent of both marketplaces.

## Suspected duplicates (v1.2)

Rows with the exact same identifier, date, operation and monetary values are **candidates** for duplicate entry, not proven duplicate financial operations. SELLERGUARD flags them and reports a count. They remain in gross totals pending manual examination, and an explicit warning says so. Removing duplicates automatically may undercount legitimate repeated operations.

The review workflow stores comments and all status changes chronologically in `report_review_history`. These notes do not change raw financial values or the reconciliation algorithm. Deleted reports cascade-delete their review history; account export includes the current history while the report exists.

## v1.4 — manually confirmed payout grouping

There are now two distinct comparison algorithms, selected by the merchant in the UI:

1. `exact` (default). Every key must appear at most once on each side. Repeated IDs remain ambiguous and are never included in paired totals.
2. `grouped` (opt-in). The operator must explicitly confirm that the chosen ID column represents **the same settlement or payout batch** in both source files. Sums multiple records under that key, in integer minor currency units. Matching does not use dates, amounts, fuzzy similarities, or inferred order IDs.

For both modes, valid pairs contribute to the summary; missing, ambiguous and malformed records do not. In grouped mode, a repeated **amount with the same normalized ID within the same source** is an ambiguity signal. It might be a real equal installment or an accidental duplicated line; the group is **excluded** from paired totals until inspected. If even one row with a recognizable key has an invalid amount, its entire group is excluded rather than incorrectly marked as matched. Missing IDs are separately reported as issues.

The status `possible_partial` means the marketplace-side sum is greater than a positive bank-side sum for the same explicitly confirmed group ID. This is *not* proof of a partial payment or a marketplace debt: bank fees, cross-period settlement, adjustments or missing documents can produce the same observed numbers. A net-negative adjustment and any zero/negative value are not automatically classified as a partial payout.

**Example:** Marketplace statement group A = 130.03 RUB; bank statement A = 100 + 30.03 RUB. Mode `grouped` shows a paired 130.03 RUB total with source line references. Mode `exact` correctly marks A as ambiguous. If bank only shows 50 RUB for marketplace 80 RUB, it is *possibly partial*, not a proven debt. Full document verification must precede any claim.

**Non-goals:** automatic distribution of a bulk transfer across orders that lack shared settlement IDs; reconciling other settlement periods; inferring currency from the user's files; matching through transaction descriptors; handling chargebacks without explicit source evidence. Those would require external schema-specific validators and verified sample fixtures.
