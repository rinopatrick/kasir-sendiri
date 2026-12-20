# EM7P-SUP-04 — schema inventory and publication strategy R1

Tanggal: 2026-12
Status: **design-authoritative docs-only ROUND-2; contract candidate; implementation freeze tetap tertutup; bukan owner approval; bukan independent-review READY-INTEGRATE; bukan implementation-ready; bukan production GO**

Row `EM7P-SUP-04` adalah DESIGN-AUTHORITATIVE. Block `json-machine` adalah satu-satunya machine authority untuk amendment ini; prose adalah ringkasan non-authoritative. Tidak ada addendum-supersede: redesign target diamendemen in-place dan menunjuk file ini sebagai authority tunggal untuk topik row tersebut.

## Closure scope

Amendment ini menutup physical publication/schema-object strategy: schema inventory artifact, schema version map 901–905, shadow object naming/placement, index build timing, publication order, crash windows, exact stock authority, dan writer inventory contract. Runtime complete sqlite_schema inventory tetap evidence measured masa depan, bukan fabricated design rows.

## Normative design amendment

Replaced source tables tidak menjadi active objects besar di derived target; data mereka ditransformasi ke shadow tables selama prepare. Index linear dibangun pada shadow tables memakai final logical index names karena tidak ada collision. Publication transaction hanya rename shadow tables, metadata-only triggers/views, marker/report, dan journal. `movement_stock_exact` adalah satu-satunya exact stock authority.

## Machine contract authoritative

```json-contract
{
  "authorityClass": "DESIGN-AUTHORITATIVE",
  "canonicalization": {
    "arrays": "ordered and significant; no implicit sorting",
    "charset": "UTF-8 without BOM; malformed UTF-8 fail-closed",
    "digestAlgorithm": "em7plus-amendment-payload-digest-v2",
    "digestDomainSeparator": "em7plus/amendment-payload/v2\\0",
    "digestDomainSeparatorHex": "656d37706c75732f616d656e646d656e742d7061796c6f61642f763200",
    "digestOutput": "lowercase-hex-sha256-64-chars",
    "digestPreimage": "SHA256(UTF8(domain-label) || 0x00 || canonical root bytes with root-only machinePayloadDigestSha256 exclusion)",
    "duplicateKeys": "reject-first-error",
    "literals": "true, false, null lowercase exact; null is meaningful only where recursive shape type is null",
    "mediaType": "application/vnd.kasirsendiri.canonical-json",
    "newline": "no LF or CR bytes are produced inside canonical JSON payload; digest pre-image has no trailing LF",
    "numberDomain": "integer-only-json-safe-range",
    "numbers": "JSON integers only in range [-(2^53)+1,(2^53)-1], no leading zero, negative zero forbidden; non-integer/measured decimals must be decimal strings; NaN/Infinity invalid",
    "objectKeys": "ASCII keys only; sorted ascending by UTF-16 code-unit order; duplicate keys fail-closed at parse",
    "profile": "em7plus-canonical-json-r1",
    "rootDigestExclusion": "machinePayloadDigestSha256-root-only",
    "specificationArtifactRef": "docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md",
    "stringEncoding": "utf8-literal-nonascii-minimal-control-escapes",
    "strings": "Unicode scalar values encoded literally as UTF-8 except quotation mark, reverse solidus, and U+0000..U+001F; solidus is not escaped; shortest escaping exact: quote/backslash escaped; backspace/tab/LF/formfeed/CR use shorthand escapes; other controls use lowercase \\u00xx; unpaired surrogates invalid",
    "trailingBytes": "none",
    "whitespace": "no insignificant whitespace: exactly one canonical byte form using separators comma/colon with no spaces"
  },
  "closureAdapter": {
    "adapterSchema": "em7p-sup-closure-adapter.v4",
    "artifactClass": "design-authoritative-amendment-document",
    "artifactPurpose": "design-contract-validation-evidence",
    "artifactRefScheme": "git-path artifactRef exact amendmentArtifactPath",
    "artifactRefsV2Construction": "actual artifact digest is external SHA-256 over git blob content bytes of amendmentArtifactPath and must be inserted by validator/transcript; embedding that digest inside the artifact would be circular",
    "decisionBindingState": {
      "bindings": [],
      "registrySnapshotDigestSha256": null,
      "registrySnapshotRef": null,
      "schemaVersion": "xg-decision-binding-v1"
    },
    "environment": "fixture",
    "environmentSemantics": "fixture/synthetic design validation only; not runtime evidence, rehearsal evidence, production-copy evidence, or production evidence"
  },
  "closureDisposition": "PARTIAL-DESIGN-CANDIDATE-CLOSURE-EVIDENCE-INCOMPLETE",
  "contract": {
    "crashWindowMatrix": [
      {
        "requiredRecovery": "resume input binding or discard",
        "targetState": "discardable unsealed derived target",
        "window": "beforePrepareJournal"
      },
      {
        "requiredRecovery": "never open; rollback/discard and quarantine evidence",
        "targetState": "fenced invalid candidate",
        "window": "afterPrepareJournalBeforeCommit"
      },
      {
        "requiredRecovery": "postverification mandatory; target remains closed until pass",
        "targetState": "committed but unverified candidate",
        "window": "afterCommitBeforePostverify"
      },
      {
        "requiredRecovery": "eligible only for owner-gated operational cutover review",
        "targetState": "sealed candidate",
        "window": "afterPostverifyPass"
      },
      {
        "requiredRecovery": "preserve/quarantine evidence",
        "targetState": "cleanup forbidden",
        "window": "cleanupBeforeRetentionEvidence"
      }
    ],
    "exactStockDecision": {
      "exactConsumerRule": "exact consumers must read movement_stock_exact or exact movement facts; reading movement_stock as exact authority is contract violation",
      "legacyCompatibilityRule": "compatibility projection may exist only where registered in schema inventory; it never blocks retirement and is not exact evidence",
      "movement_stock": "REAL compatibility projection only for schemas 902 through 904; non-authoritative and absent at final schema 905",
      "movement_stock_exact": "only exact stock authority"
    },
    "migrationControlledObjectInventory": [
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "cash_sessions",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em7__cash_sessions__v1",
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "sale_documents",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em7__sale_documents__v1",
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "payment_allocations",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em7__payment_allocations__v1",
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "movements",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em7__movements__v1",
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "customer_credit_global_policy",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em8__customer_credit_global_policy__v1",
        "stage": "EM8"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "customer_credit_tier_policies",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em8__customer_credit_tier_policies__v1",
        "stage": "EM8"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "customer_credit_policies",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em8__customer_credit_policies__v1",
        "stage": "EM8"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "customer_credit_evaluations",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em8__customer_credit_evaluations__v1",
        "stage": "EM8"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "items",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em10__items__v1",
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "cash_sessions",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em10__cash_sessions__v1",
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "sale_documents",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em10__sale_documents__v1",
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "payment_allocations",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em10__payment_allocations__v1",
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "movements",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em10__movements__v1",
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-data-dependent-build-in-prepare",
        "ddlClass": "replaced-final",
        "objectKind": "table",
        "objectName": "receivable_reminder_outbox_items",
        "publicationAction": "rename-shadow-to-final",
        "shadowName": "em7plus_sh_em10__receivable_reminder_outbox_items__v1",
        "stage": "EM10"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_migration_reports",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM6"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_migration_column_reports",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM6"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_migration_rejected_rows",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM6"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_em6_movement_staging",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM6"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_em6_sale_document_staging",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM6"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_em6_payment_allocation_staging",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM6"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_em6_cash_session_staging",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM6"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_em8_policy_threshold_mappings",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM8"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_em8_approval_transitions",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM8"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_cutover_states",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM9"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_em9_activation_reports",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM9"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_em10_retirement_state",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "control-ddl-or-evidence",
        "costClass": "metadata-or-evidence-volume-explicit",
        "ddlClass": "control-or-evidence-final",
        "objectKind": "table",
        "objectName": "exact_money_em10_retirement_reports",
        "publicationAction": "create-or-retain-registered-final-object",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "cash_sessions_one_open_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "sale_documents_customer_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "payment_allocations_sale_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "movements_created_at_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "movements_item_location_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "movements_ref_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "movements_one_reversal_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "customer_credit_evaluations_customer_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM8"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "cash_sessions_one_open_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "sale_documents_customer_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "payment_allocations_sale_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "movements_created_at_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "movements_item_location_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "movements_ref_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "movements_one_reversal_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "prepare-shadow",
        "costClass": "linear-index-build-in-prepare",
        "ddlClass": "prebuilt-shadow-index",
        "objectKind": "index",
        "objectName": "receivable_reminder_outbox_status_idx",
        "publicationAction": "retain-after-shadow-table-rename",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "movements_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "movements_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "movements_bundle_out_transformation_required",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "sale_documents_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "sale_documents_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "payment_allocations_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "payment_allocations_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "cash_sessions_closed_immutable",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "cash_sessions_closed_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "movements_stock_balance_projection_after_insert",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "customer_credit_evaluations_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM8"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "customer_credit_evaluations_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM8"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "exact_money_em8_policy_mappings_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM8"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "exact_money_em8_policy_mappings_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM8"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "exact_money_em8_approval_transitions_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM8"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "exact_money_em8_approval_transitions_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM8"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "exact_money_em9_activation_reports_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM9"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "exact_money_em9_activation_reports_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM9"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "movements_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "movements_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "movements_bundle_out_transformation_required",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "sale_documents_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "sale_documents_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "payment_allocations_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "payment_allocations_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "cash_sessions_closed_immutable",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "cash_sessions_closed_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "movements_stock_balance_projection_after_insert",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "exact_money_em10_reports_no_update",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-trigger",
        "objectKind": "trigger",
        "objectName": "exact_money_em10_reports_no_delete",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-view",
        "objectKind": "view",
        "objectName": "movement_stock",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-view",
        "objectKind": "view",
        "objectName": "movement_stock_exact",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM7"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-view",
        "objectKind": "view",
        "objectName": "movement_stock_exact",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      },
      {
        "buildPhase": "publication",
        "costClass": "metadata-only",
        "ddlClass": "metadata-only-final-view",
        "objectKind": "view",
        "objectName": "receivable_reminder_open_items",
        "publicationAction": "create-in-publication-transaction",
        "shadowName": null,
        "stage": "EM10"
      }
    ],
    "publicationPlan": {
      "artifactSchema": "em7plus-publication-plan.v1",
      "atomicityRule": "SQLite transaction either publishes all renames/markers or rolls back; partial target remains closed/fenced",
      "orderedSteps": [
        "fence workspace and writer epoch",
        "verify preseal validation token and schema inventory digest",
        "journal publication PREPARE in control evidence",
        "rename shadow tables to final names in dependency-safe table order",
        "create metadata-only triggers and views required by final schema",
        "write schema version/stage marker/report atomically",
        "journal publication COMMIT",
        "run postcommit verification before any cleanup or open eligibility"
      ],
      "publicationTransactionBudgetRule": "only metadata-only DDL plus marker/report writes; linear row copy, validation scan, and index build are forbidden",
      "tableRenameOrder": [
        "items",
        "cash_sessions",
        "sale_documents",
        "payment_allocations",
        "movements",
        "receivable_reminder_outbox_items",
        "customer_credit_global_policy",
        "customer_credit_tier_policies",
        "customer_credit_policies",
        "customer_credit_evaluations"
      ]
    },
    "runtimeWriterInventory": {
      "artifactSchema": "em7plus-runtime-writer-inventory.v1",
      "classificationRule": "every writer to migration-controlled object must be classified with evidence ref; unknown or unclassified writer fail-closed before EM9 activation",
      "falsePositivePolicy": "false positives may be quarantined with evidence but never silently ignored",
      "sources": [
        "static SQL write-site scan",
        "runtime route/service inventory",
        "migration control-table audit"
      ],
      "unsupportedWriterPolicy": "unsupported writer exactness is downstream hard gate; activation absent proof is forbidden",
      "writerClassEnum": [
        "exact-authoritative-writer",
        "compatibility-projection-writer",
        "migration-only-writer",
        "read-only-consumer",
        "unsupported-writer"
      ]
    },
    "schemaInventoryArtifact": {
      "artifactSchema": "em7plus-schema-inventory.v1",
      "buildPhaseEnum": [
        "prepare-shadow",
        "publication",
        "control-ddl-or-evidence",
        "carry-forward"
      ],
      "completenessRule": "runtime inventory must enumerate every sqlite_schema object in derived target; design inventory below is migration-controlled subset and never a substitute for runtime complete inventory",
      "costClassEnum": [
        "linear-data-dependent-build-in-prepare",
        "linear-index-build-in-prepare",
        "metadata-only",
        "metadata-or-evidence-volume-explicit",
        "carry-forward-preparation-measured"
      ],
      "ddlClassEnum": [
        "replaced-final",
        "control-or-evidence-final",
        "prebuilt-shadow-index",
        "metadata-only-final-trigger",
        "metadata-only-final-view",
        "carry-forward"
      ],
      "objectKindEnum": [
        "table",
        "index",
        "trigger",
        "view"
      ],
      "objectRequiredFields": [
        "stage",
        "objectName",
        "objectKind",
        "ddlClass",
        "shadowName",
        "buildPhase",
        "publicationAction",
        "costClass"
      ],
      "publicationActionEnum": [
        "rename-shadow-to-final",
        "retain-after-shadow-table-rename",
        "create-in-publication-transaction",
        "create-or-retain-registered-final-object",
        "carry-forward"
      ],
      "requiredRootFields": [
        "schemaVersion",
        "inventoryId",
        "stage",
        "environment",
        "installationId",
        "incarnationId",
        "branchSequence",
        "inputArtifactRef",
        "targetArtifactRef",
        "schemaVersionBefore",
        "schemaVersionAfter",
        "objects",
        "carryForwardSummary",
        "schemaPatches",
        "inventoryDigestSha256"
      ]
    },
    "schemaPatches": [
      {
        "patch": "add price_minor nullable checked legacy column",
        "stage": "EM6",
        "targetTable": "items"
      },
      {
        "patch": "add opening/expected/counted/difference minor nullable legacy columns",
        "stage": "EM6",
        "targetTable": "cash_sessions"
      },
      {
        "patch": "add amount_minor nullable checked legacy column",
        "stage": "EM6",
        "targetTable": "receivable_reminder_outbox_items"
      },
      {
        "patch": "add limit_value_minor and limit_value_exact_contract columns",
        "stage": "EM8",
        "targetTable": "auth_policy_rules"
      }
    ],
    "schemaVersionMap": [
      {
        "from": 25,
        "marker": "em6 additive exact schema",
        "stage": "EM6",
        "to": 901
      },
      {
        "from": 901,
        "marker": "em7 exact rebuild published",
        "stage": "EM7",
        "to": 902
      },
      {
        "from": 902,
        "marker": "em8 credit/policy rebuild published",
        "stage": "EM8",
        "to": 903
      },
      {
        "from": 903,
        "marker": "em9 control dormant",
        "stage": "EM9-DDL",
        "to": 904
      },
      {
        "from": 904,
        "marker": "em9 active",
        "stage": "EM9-ACTIVATE",
        "to": 904
      },
      {
        "from": 904,
        "marker": "em10 control dormant",
        "stage": "EM10-DDL",
        "to": 905
      },
      {
        "from": 905,
        "marker": "retired",
        "stage": "EM10-RETIRE",
        "to": 905
      }
    ],
    "shadowObjectContract": {
      "indexRule": "large indexes are built during prepare on shadow tables using final logical index names; because replaced source tables are absent, final names do not collide and no large index build is needed in publication",
      "placement": "derived target SQLite file only",
      "replacedSourceTableRule": "tables scheduled for replacement are not active objects in derived target; their source data is copied/transformed into shadow tables during prepare, so publication never requires dropping a large active source table inside the target",
      "shadowTablePattern": "^em7plus_sh_(em7|em8|em10)__[a-z0-9_]+__v1$",
      "sourceFileRule": "source file never contains shadow objects",
      "workspacePrefix": "em7plus_ws_<stage>__ objects live only in sidecar workspace, never in target authority"
    }
  },
  "designAmendment": {
    "amendmentArtifactPath": "docs/ops/em7p-sup/em7p-sup-04-schema-publication-strategy-r1-2026-12.md",
    "baselineBlobContentDigestRule": "sha256-over-git-blob-content-bytes",
    "baselineRedesignGitBlobSha256": "859d31aafc7669397cea6ad958176ede99c1c89c03209e2f9190682160966d6f",
    "baselineRedesignGitBlobSha256Rule": "SHA-256 lowercase hex over exact git blob content bytes, excluding git object header",
    "digestAlgorithm": "em7plus-amendment-payload-digest-v2",
    "targetPath": "docs/ops/em7plus-scale-redesign-2026-12.md"
  },
  "goldenVectors": [
    {
      "canonicalBytes": "{\"control\":\"\\b\\t\\n\\f\\r\\u0001\",\"quote\":\"\\\"\\\\\",\"unicode\":\"é😀\"}",
      "id": "GV-00-canonical-escaping",
      "sha256": "91d0b6bd8bd419754da55c20a27c08bf11cf68300c6f16a15c57341e7e7f0a8c",
      "value": {
        "control": "\b\t\n\f\r\u0001",
        "quote": "\"\\",
        "unicode": "é😀"
      }
    },
    {
      "canonicalBytes": "{\"from\":901,\"marker\":\"em7 exact rebuild published\",\"stage\":\"EM7\",\"to\":902}",
      "id": "GV-01-schema-version",
      "sha256": "07f91e509c64a5f784d0efce7f2ee88d9ddc76591dd0baa7f85a65879ede2559",
      "value": {
        "from": 901,
        "marker": "em7 exact rebuild published",
        "stage": "EM7",
        "to": 902
      }
    },
    {
      "canonicalBytes": "{\"requiredRecovery\":\"postverification mandatory; target remains closed until pass\",\"targetState\":\"committed but unverified candidate\",\"window\":\"afterCommitBeforePostverify\"}",
      "id": "GV-02-crash-window",
      "sha256": "749f44c3598d608115524dce96e55663da477469216160773188b19e26d1665d",
      "value": {
        "requiredRecovery": "postverification mandatory; target remains closed until pass",
        "targetState": "committed but unverified candidate",
        "window": "afterCommitBeforePostverify"
      }
    },
    {
      "canonicalBytes": "{\"finalTable\":\"sale_documents\",\"shadowName\":\"em7plus_sh_em7__sale_documents__v1\",\"stage\":\"EM7\"}",
      "id": "GV-03-shadow-name",
      "sha256": "f3ec4c0891a69512cbc6e3c7b393f0e87fdaa4d813c549f49d4c8be75852efb1",
      "value": {
        "finalTable": "sale_documents",
        "shadowName": "em7plus_sh_em7__sale_documents__v1",
        "stage": "EM7"
      }
    }
  ],
  "implementationAuthorization": false,
  "machinePayloadDigestSha256": "7aed35f89ced2ed119b7a176310c66c379a3c6ae1476b8aa0ff64bdaaaaf8ad2",
  "machineSchema": {
    "contractShape": {
      "additionalProperties": "fail-closed",
      "keysExactly": [
        "crashWindowMatrix",
        "exactStockDecision",
        "migrationControlledObjectInventory",
        "publicationPlan",
        "runtimeWriterInventory",
        "schemaInventoryArtifact",
        "schemaPatches",
        "schemaVersionMap",
        "shadowObjectContract"
      ],
      "properties": {
        "crashWindowMatrix": {
          "items": {
            "additionalProperties": "fail-closed",
            "keysExactly": [
              "requiredRecovery",
              "targetState",
              "window"
            ],
            "properties": {
              "requiredRecovery": {
                "minLength": 1,
                "type": "string"
              },
              "targetState": {
                "minLength": 1,
                "type": "string"
              },
              "window": {
                "minLength": 1,
                "type": "string"
              }
            },
            "type": "object"
          },
          "maxItems": 5,
          "minItems": 5,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
        },
        "exactStockDecision": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "exactConsumerRule",
            "legacyCompatibilityRule",
            "movement_stock",
            "movement_stock_exact"
          ],
          "properties": {
            "exactConsumerRule": {
              "minLength": 1,
              "type": "string"
            },
            "legacyCompatibilityRule": {
              "minLength": 1,
              "type": "string"
            },
            "movement_stock": {
              "minLength": 1,
              "type": "string"
            },
            "movement_stock_exact": {
              "minLength": 1,
              "type": "string"
            }
          },
          "type": "object"
        },
        "migrationControlledObjectInventory": {
          "items": {
            "anyOf": [
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "buildPhase",
                  "costClass",
                  "ddlClass",
                  "objectKind",
                  "objectName",
                  "publicationAction",
                  "shadowName",
                  "stage"
                ],
                "properties": {
                  "buildPhase": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "costClass": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "ddlClass": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "objectKind": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "objectName": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "publicationAction": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "shadowName": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "stage": {
                    "minLength": 1,
                    "type": "string",
                    "enum": [
                      "EM7",
                      "EM8",
                      "EM10",
                      "EM6",
                      "EM9"
                    ]
                  }
                },
                "type": "object"
              },
              {
                "additionalProperties": "fail-closed",
                "keysExactly": [
                  "buildPhase",
                  "costClass",
                  "ddlClass",
                  "objectKind",
                  "objectName",
                  "publicationAction",
                  "shadowName",
                  "stage"
                ],
                "properties": {
                  "buildPhase": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "costClass": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "ddlClass": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "objectKind": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "objectName": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "publicationAction": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "shadowName": {
                    "type": "null"
                  },
                  "stage": {
                    "minLength": 1,
                    "type": "string"
                  }
                },
                "type": "object"
              }
            ],
            "type": "anyOf"
          },
          "maxItems": 77,
          "minItems": 77,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
        },
        "publicationPlan": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "artifactSchema",
            "atomicityRule",
            "orderedSteps",
            "publicationTransactionBudgetRule",
            "tableRenameOrder"
          ],
          "properties": {
            "artifactSchema": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "em7plus-publication-plan.v1"
              ]
            },
            "atomicityRule": {
              "minLength": 1,
              "type": "string"
            },
            "orderedSteps": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 8,
              "minItems": 8,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "publicationTransactionBudgetRule": {
              "minLength": 1,
              "type": "string"
            },
            "tableRenameOrder": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 10,
              "minItems": 10,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            }
          },
          "type": "object"
        },
        "runtimeWriterInventory": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "artifactSchema",
            "classificationRule",
            "falsePositivePolicy",
            "sources",
            "unsupportedWriterPolicy",
            "writerClassEnum"
          ],
          "properties": {
            "artifactSchema": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "em7plus-runtime-writer-inventory.v1"
              ]
            },
            "classificationRule": {
              "minLength": 1,
              "type": "string"
            },
            "falsePositivePolicy": {
              "minLength": 1,
              "type": "string"
            },
            "sources": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 3,
              "minItems": 3,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "unsupportedWriterPolicy": {
              "minLength": 1,
              "type": "string"
            },
            "writerClassEnum": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            }
          },
          "type": "object"
        },
        "schemaInventoryArtifact": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "artifactSchema",
            "buildPhaseEnum",
            "completenessRule",
            "costClassEnum",
            "ddlClassEnum",
            "objectKindEnum",
            "objectRequiredFields",
            "publicationActionEnum",
            "requiredRootFields"
          ],
          "properties": {
            "artifactSchema": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "em7plus-schema-inventory.v1"
              ]
            },
            "buildPhaseEnum": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 4,
              "minItems": 4,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "completenessRule": {
              "minLength": 1,
              "type": "string"
            },
            "costClassEnum": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "ddlClassEnum": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 6,
              "minItems": 6,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "objectKindEnum": {
              "items": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "table",
                  "index",
                  "trigger",
                  "view"
                ]
              },
              "maxItems": 4,
              "minItems": 4,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "objectRequiredFields": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 8,
              "minItems": 8,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "publicationActionEnum": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 5,
              "minItems": 5,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            },
            "requiredRootFields": {
              "items": {
                "minLength": 1,
                "type": "string"
              },
              "maxItems": 15,
              "minItems": 15,
              "ordered": true,
              "type": "array",
              "uniqueItems": true
            }
          },
          "type": "object"
        },
        "schemaPatches": {
          "items": {
            "additionalProperties": "fail-closed",
            "keysExactly": [
              "patch",
              "stage",
              "targetTable"
            ],
            "properties": {
              "patch": {
                "minLength": 1,
                "type": "string"
              },
              "stage": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "EM6",
                  "EM8"
                ]
              },
              "targetTable": {
                "minLength": 1,
                "type": "string"
              }
            },
            "type": "object"
          },
          "maxItems": 4,
          "minItems": 4,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
        },
        "schemaVersionMap": {
          "items": {
            "additionalProperties": "fail-closed",
            "keysExactly": [
              "from",
              "marker",
              "stage",
              "to"
            ],
            "properties": {
              "from": {
                "type": "integer",
                "enum": [
                  25,
                  901,
                  902,
                  903,
                  904,
                  905
                ]
              },
              "marker": {
                "minLength": 1,
                "type": "string"
              },
              "stage": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "EM6",
                  "EM7",
                  "EM8",
                  "EM9-DDL",
                  "EM9-ACTIVATE",
                  "EM10-DDL",
                  "EM10-RETIRE"
                ]
              },
              "to": {
                "type": "integer",
                "enum": [
                  901,
                  902,
                  903,
                  904,
                  905
                ]
              }
            },
            "type": "object"
          },
          "maxItems": 7,
          "minItems": 7,
          "ordered": true,
          "type": "array",
          "uniqueItems": true
        },
        "shadowObjectContract": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "indexRule",
            "placement",
            "replacedSourceTableRule",
            "shadowTablePattern",
            "sourceFileRule",
            "workspacePrefix"
          ],
          "properties": {
            "indexRule": {
              "minLength": 1,
              "type": "string"
            },
            "placement": {
              "minLength": 1,
              "type": "string"
            },
            "replacedSourceTableRule": {
              "minLength": 1,
              "type": "string"
            },
            "shadowTablePattern": {
              "minLength": 1,
              "type": "string"
            },
            "sourceFileRule": {
              "minLength": 1,
              "type": "string"
            },
            "workspacePrefix": {
              "minLength": 1,
              "type": "string"
            }
          },
          "type": "object"
        }
      },
      "type": "object"
    },
    "enumVersions": {
      "closureDisposition": "em7p-sup-closure-disposition.v3",
      "failureTokens": "em7p-sup-failure-tokens.v3"
    },
    "envelopeShapes": {
      "canonicalization": {
        "additionalProperties": "fail-closed",
        "keysExactly": [
          "arrays",
          "charset",
          "digestAlgorithm",
          "digestDomainSeparator",
          "digestDomainSeparatorHex",
          "digestOutput",
          "digestPreimage",
          "duplicateKeys",
          "literals",
          "mediaType",
          "newline",
          "numberDomain",
          "numbers",
          "objectKeys",
          "profile",
          "rootDigestExclusion",
          "specificationArtifactRef",
          "stringEncoding",
          "strings",
          "trailingBytes",
          "whitespace"
        ],
        "properties": {
          "arrays": {
            "minLength": 1,
            "type": "string"
          },
          "charset": {
            "minLength": 1,
            "type": "string"
          },
          "digestAlgorithm": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "em7plus-amendment-payload-digest-v2"
            ]
          },
          "digestDomainSeparator": {
            "minLength": 1,
            "type": "string"
          },
          "digestDomainSeparatorHex": {
            "minLength": 1,
            "type": "string"
          },
          "digestOutput": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "lowercase-hex-sha256-64-chars"
            ]
          },
          "digestPreimage": {
            "minLength": 1,
            "type": "string"
          },
          "duplicateKeys": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "reject-first-error"
            ]
          },
          "literals": {
            "minLength": 1,
            "type": "string"
          },
          "mediaType": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "application/vnd.kasirsendiri.canonical-json"
            ]
          },
          "newline": {
            "minLength": 1,
            "type": "string"
          },
          "numberDomain": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "integer-only-json-safe-range"
            ]
          },
          "numbers": {
            "minLength": 1,
            "type": "string"
          },
          "objectKeys": {
            "minLength": 1,
            "type": "string"
          },
          "profile": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "em7plus-canonical-json-r1"
            ]
          },
          "rootDigestExclusion": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "machinePayloadDigestSha256-root-only"
            ]
          },
          "specificationArtifactRef": {
            "minLength": 1,
            "type": "string"
          },
          "stringEncoding": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "utf8-literal-nonascii-minimal-control-escapes"
            ]
          },
          "strings": {
            "minLength": 1,
            "type": "string"
          },
          "trailingBytes": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "none"
            ]
          },
          "whitespace": {
            "minLength": 1,
            "type": "string"
          }
        },
        "type": "object"
      },
      "closureAdapter": {
        "additionalProperties": "fail-closed",
        "keysExactly": [
          "adapterSchema",
          "artifactClass",
          "artifactPurpose",
          "artifactRefScheme",
          "artifactRefsV2Construction",
          "decisionBindingState",
          "environment",
          "environmentSemantics"
        ],
        "properties": {
          "adapterSchema": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "em7p-sup-closure-adapter.v4"
            ]
          },
          "artifactClass": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "design-authoritative-amendment-document"
            ]
          },
          "artifactPurpose": {
            "minLength": 1,
            "type": "string"
          },
          "artifactRefScheme": {
            "minLength": 1,
            "type": "string"
          },
          "artifactRefsV2Construction": {
            "minLength": 1,
            "type": "string"
          },
          "decisionBindingState": {
            "additionalProperties": "fail-closed",
            "keysExactly": [
              "bindings",
              "registrySnapshotDigestSha256",
              "registrySnapshotRef",
              "schemaVersion"
            ],
            "properties": {
              "bindings": {
                "items": {
                  "anyOf": [
                    {
                      "type": "null"
                    }
                  ],
                  "type": "anyOf"
                },
                "maxItems": 0,
                "minItems": 0,
                "ordered": true,
                "type": "array",
                "uniqueItems": true
              },
              "registrySnapshotDigestSha256": {
                "type": "null"
              },
              "registrySnapshotRef": {
                "type": "null"
              },
              "schemaVersion": {
                "minLength": 1,
                "type": "string",
                "enum": [
                  "xg-decision-binding-v1"
                ]
              }
            },
            "type": "object"
          },
          "environment": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "fixture"
            ]
          },
          "environmentSemantics": {
            "minLength": 1,
            "type": "string"
          }
        },
        "type": "object"
      },
      "designAmendment": {
        "additionalProperties": "fail-closed",
        "keysExactly": [
          "amendmentArtifactPath",
          "baselineBlobContentDigestRule",
          "baselineRedesignGitBlobSha256",
          "baselineRedesignGitBlobSha256Rule",
          "digestAlgorithm",
          "targetPath"
        ],
        "properties": {
          "amendmentArtifactPath": {
            "minLength": 1,
            "type": "string"
          },
          "baselineBlobContentDigestRule": {
            "minLength": 1,
            "type": "string"
          },
          "baselineRedesignGitBlobSha256": {
            "minLength": 1,
            "type": "string"
          },
          "baselineRedesignGitBlobSha256Rule": {
            "minLength": 1,
            "type": "string"
          },
          "digestAlgorithm": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "em7plus-amendment-payload-digest-v2"
            ]
          },
          "targetPath": {
            "minLength": 1,
            "type": "string"
          }
        },
        "type": "object"
      },
      "goldenVectors": {
        "items": {
          "anyOf": [
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "canonicalBytes",
                "id",
                "sha256",
                "value"
              ],
              "properties": {
                "canonicalBytes": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "sha256": {
                  "minLength": 1,
                  "type": "string"
                },
                "value": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "control",
                    "quote",
                    "unicode"
                  ],
                  "properties": {
                    "control": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "quote": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "unicode": {
                      "minLength": 1,
                      "type": "string"
                    }
                  },
                  "type": "object"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "canonicalBytes",
                "id",
                "sha256",
                "value"
              ],
              "properties": {
                "canonicalBytes": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "sha256": {
                  "minLength": 1,
                  "type": "string"
                },
                "value": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "from",
                    "marker",
                    "stage",
                    "to"
                  ],
                  "properties": {
                    "from": {
                      "type": "integer"
                    },
                    "marker": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "stage": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "to": {
                      "type": "integer"
                    }
                  },
                  "type": "object"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "canonicalBytes",
                "id",
                "sha256",
                "value"
              ],
              "properties": {
                "canonicalBytes": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "sha256": {
                  "minLength": 1,
                  "type": "string"
                },
                "value": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "requiredRecovery",
                    "targetState",
                    "window"
                  ],
                  "properties": {
                    "requiredRecovery": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "targetState": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "window": {
                      "minLength": 1,
                      "type": "string"
                    }
                  },
                  "type": "object"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "canonicalBytes",
                "id",
                "sha256",
                "value"
              ],
              "properties": {
                "canonicalBytes": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "sha256": {
                  "minLength": 1,
                  "type": "string"
                },
                "value": {
                  "additionalProperties": "fail-closed",
                  "keysExactly": [
                    "finalTable",
                    "shadowName",
                    "stage"
                  ],
                  "properties": {
                    "finalTable": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "shadowName": {
                      "minLength": 1,
                      "type": "string"
                    },
                    "stage": {
                      "minLength": 1,
                      "type": "string"
                    }
                  },
                  "type": "object"
                }
              },
              "type": "object"
            }
          ],
          "type": "anyOf"
        },
        "maxItems": 4,
        "minItems": 4,
        "ordered": true,
        "type": "array",
        "uniqueItems": true
      },
      "negativeExpectations": {
        "items": {
          "anyOf": [
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "expectedFailure",
                "failureTokenVersion",
                "id",
                "mutation",
                "mutationPatch",
                "positiveNegativeDisjointness",
                "recomputeDigestAfterMutation",
                "validatorOutcome"
              ],
              "properties": {
                "expectedFailure": {
                  "minLength": 1,
                  "type": "string"
                },
                "failureTokenVersion": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutation": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutationPatch": {
                  "items": {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "op",
                      "path",
                      "value"
                    ],
                    "properties": {
                      "op": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "path": {
                        "items": {
                          "minLength": 1,
                          "type": "string"
                        },
                        "maxItems": 1,
                        "minItems": 1,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "value": {
                        "minLength": 1,
                        "type": "string"
                      }
                    },
                    "type": "object"
                  },
                  "maxItems": 1,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "positiveNegativeDisjointness": {
                  "minLength": 1,
                  "type": "string"
                },
                "recomputeDigestAfterMutation": {
                  "type": "boolean"
                },
                "validatorOutcome": {
                  "minLength": 1,
                  "type": "string"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "expectedFailure",
                "failureTokenVersion",
                "id",
                "mutation",
                "mutationPatch",
                "positiveNegativeDisjointness",
                "recomputeDigestAfterMutation",
                "validatorOutcome"
              ],
              "properties": {
                "expectedFailure": {
                  "minLength": 1,
                  "type": "string"
                },
                "failureTokenVersion": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutation": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutationPatch": {
                  "items": {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "op",
                      "path",
                      "value"
                    ],
                    "properties": {
                      "op": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "path": {
                        "items": {
                          "anyOf": [
                            {
                              "minLength": 1,
                              "type": "string"
                            },
                            {
                              "type": "integer"
                            }
                          ],
                          "type": "anyOf"
                        },
                        "maxItems": 4,
                        "minItems": 4,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "value": {
                        "minLength": 1,
                        "type": "string"
                      }
                    },
                    "type": "object"
                  },
                  "maxItems": 1,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "positiveNegativeDisjointness": {
                  "minLength": 1,
                  "type": "string"
                },
                "recomputeDigestAfterMutation": {
                  "type": "boolean"
                },
                "validatorOutcome": {
                  "minLength": 1,
                  "type": "string"
                }
              },
              "type": "object"
            },
            {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "expectedFailure",
                "failureTokenVersion",
                "id",
                "mutation",
                "mutationPatch",
                "positiveNegativeDisjointness",
                "recomputeDigestAfterMutation",
                "validatorOutcome"
              ],
              "properties": {
                "expectedFailure": {
                  "minLength": 1,
                  "type": "string"
                },
                "failureTokenVersion": {
                  "minLength": 1,
                  "type": "string"
                },
                "id": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutation": {
                  "minLength": 1,
                  "type": "string"
                },
                "mutationPatch": {
                  "items": {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "op",
                      "path",
                      "value"
                    ],
                    "properties": {
                      "op": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "path": {
                        "items": {
                          "minLength": 1,
                          "type": "string"
                        },
                        "maxItems": 3,
                        "minItems": 3,
                        "ordered": true,
                        "type": "array",
                        "uniqueItems": true
                      },
                      "value": {
                        "minLength": 1,
                        "type": "string"
                      }
                    },
                    "type": "object"
                  },
                  "maxItems": 1,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "positiveNegativeDisjointness": {
                  "minLength": 1,
                  "type": "string"
                },
                "recomputeDigestAfterMutation": {
                  "type": "boolean"
                },
                "validatorOutcome": {
                  "minLength": 1,
                  "type": "string"
                }
              },
              "type": "object"
            }
          ],
          "type": "anyOf"
        },
        "maxItems": 6,
        "minItems": 6,
        "ordered": true,
        "type": "array",
        "uniqueItems": true
      },
      "r1HoleAdjudications": {
        "items": {
          "additionalProperties": "fail-closed",
          "keysExactly": [
            "acceptanceTest",
            "evidenceBoundary",
            "holeId",
            "status"
          ],
          "properties": {
            "acceptanceTest": {
              "additionalProperties": "fail-closed",
              "keysExactly": [
                "exactFieldRefs",
                "missingExternalArtifacts",
                "oracleRefs",
                "requirement"
              ],
              "properties": {
                "exactFieldRefs": {
                  "items": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "maxItems": 12,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "oracleRefs": {
                  "items": {
                    "minLength": 1,
                    "type": "string"
                  },
                  "maxItems": 12,
                  "minItems": 1,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                },
                "requirement": {
                  "minLength": 1,
                  "type": "string"
                },
                "missingExternalArtifacts": {
                  "items": {
                    "additionalProperties": "fail-closed",
                    "keysExactly": [
                      "artifactRef",
                      "reason"
                    ],
                    "properties": {
                      "artifactRef": {
                        "minLength": 1,
                        "type": "string"
                      },
                      "reason": {
                        "minLength": 1,
                        "type": "string"
                      }
                    },
                    "type": "object"
                  },
                  "maxItems": 12,
                  "minItems": 0,
                  "ordered": true,
                  "type": "array",
                  "uniqueItems": true
                }
              },
              "type": "object"
            },
            "evidenceBoundary": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "design-candidate-only"
              ]
            },
            "holeId": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "E7R1-04",
                "E7R1-05",
                "E7R1-12",
                "E7R1-13",
                "E7R1-17"
              ]
            },
            "status": {
              "minLength": 1,
              "type": "string",
              "enum": [
                "DESIGN-SCHEMA-PORTION",
                "DIRECTION-CLOSED-MECHANICS-PARTIAL"
              ]
            }
          },
          "type": "object"
        },
        "maxItems": 5,
        "minItems": 5,
        "ordered": true,
        "type": "array",
        "uniqueItems": true
      },
      "registryIntegration": {
        "additionalProperties": "fail-closed",
        "keysExactly": [
          "artifactVersion",
          "canonicalizationDialectRegistration",
          "contentIdentityRule",
          "enrollmentModel",
          "mediaTypeDisposition",
          "registryAmendmentRef",
          "registryRevalidationArtifactRef",
          "registryRevalidationPath",
          "revisionEffect",
          "selfEmbeddedDigestException"
        ],
        "properties": {
          "artifactVersion": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "r1-r4-remediation-2026-12"
            ]
          },
          "canonicalizationDialectRegistration": {
            "minLength": 1,
            "type": "string"
          },
          "contentIdentityRule": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "markdown document identity is external SHA-256 over git blob content bytes; embedded machinePayloadDigestSha256 is a validation self-digest only and is not artifactContentId"
            ]
          },
          "enrollmentModel": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "dependency-documents-plus-disjoint-deferred-artifact-rows"
            ]
          },
          "mediaTypeDisposition": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "markdown with embedded machine JSON is a git-tracked dependency document, not a registry canonical JSON artifact envelope"
            ]
          },
          "registryAmendmentRef": {
            "minLength": 1,
            "type": "string"
          },
          "registryRevalidationArtifactRef": {
            "minLength": 1,
            "type": "string"
          },
          "registryRevalidationPath": {
            "items": {
              "minLength": 1,
              "type": "string"
            },
            "maxItems": 6,
            "minItems": 6,
            "ordered": true,
            "type": "array",
            "uniqueItems": true
          },
          "revisionEffect": {
            "minLength": 1,
            "type": "string",
            "enum": [
              "amend-document-in-place within lane; no registry row effect until explicit registry amendment ratified; supersedes r1-templatefix-2026-12 machine template; supersededBy absent"
            ]
          },
          "selfEmbeddedDigestException": {
            "minLength": 1,
            "type": "string"
          }
        },
        "type": "object"
      }
    },
    "ordering": "arrays ordered exactly as contract shape; object keys canonical UTF-16 order at serialization",
    "root": [
      "authorityClass",
      "canonicalization",
      "closureAdapter",
      "closureDisposition",
      "contract",
      "designAmendment",
      "goldenVectors",
      "implementationAuthorization",
      "machinePayloadDigestSha256",
      "machineSchema",
      "negativeExpectations",
      "ownerDependenciesRecordedNotClosed",
      "ownerRowsNotClosed",
      "productionGo",
      "r1HoleAdjudications",
      "r1HolesAddressedInDesignCandidate",
      "registryIntegration",
      "rowId",
      "schemaVersion",
      "xgRowsNotDecided"
    ],
    "rootNullability": "no root field nullable; null allowed only where recursive shape says type null",
    "schemaLanguage": "em7p-recursive-closed-shape.v1",
    "schemaVersion": "em7p-sup-machine-schema.v4",
    "unknownFields": "fail-closed"
  },
  "negativeExpectations": [
    {
      "expectedFailure": "machine-payload-digest-mismatch",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-DIGEST",
      "mutation": "change payload bytes without recomputing digest",
      "mutationPatch": [
        {
          "op": "append",
          "path": [
            "r1HolesAddressedInDesignCandidate"
          ],
          "value": "NEGATIVE-MUTATION"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": false,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "schema-enum-violation:$.schemaInventoryArtifact.objectKindEnum[*]",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-ENUM",
      "mutation": "mutation executable exact: NEG-ENUM applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "schemaInventoryArtifact",
            "objectKindEnum",
            0
          ],
          "value": "bad"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "unregistered-schema-object",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-UNREGISTERED-OBJECT",
      "mutation": "mutation executable exact: NEG-UNREGISTERED-OBJECT applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "schemaInventoryArtifact",
            "completenessRule"
          ],
          "value": "unregistered objects allowed"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "linear-index-build-in-publication",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-INDEX-IN-PUBLICATION",
      "mutation": "mutation executable exact: NEG-INDEX-IN-PUBLICATION applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "publicationPlan",
            "publicationTransactionBudgetRule"
          ],
          "value": "linear index build allowed in publication"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "compatibility-real-not-exact-authority",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-REAL-AS-EXACT",
      "mutation": "mutation executable exact: NEG-REAL-AS-EXACT applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "exactStockDecision",
            "exactConsumerRule"
          ],
          "value": "movement_stock REAL may be exact authority"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    },
    {
      "expectedFailure": "unknown-writer-fail-closed",
      "failureTokenVersion": "em7p-sup-failure-tokens.v3",
      "id": "NEG-WRITER-UNKNOWN",
      "mutation": "mutation executable exact: NEG-WRITER-UNKNOWN applies mutationPatch then optionally reseals digest according to recomputeDigestAfterMutation",
      "mutationPatch": [
        {
          "op": "set",
          "path": [
            "contract",
            "runtimeWriterInventory",
            "classificationRule"
          ],
          "value": "unknown writer allowed"
        }
      ],
      "positiveNegativeDisjointness": "positive object must pass with zero failures; after applying exactly this patch the validator must produce exactly the singleton expectedFailure and no positive interpretation",
      "recomputeDigestAfterMutation": true,
      "validatorOutcome": "invalid-exact-singleton"
    }
  ],
  "ownerDependenciesRecordedNotClosed": [
    "runtime complete sqlite_schema inventory remains measured evidence",
    "owner publication/deployment risk acceptance remains open"
  ],
  "ownerRowsNotClosed": [
    "EM7P-SUP-05",
    "EM7P-SUP-06",
    "EM7P-SUP-07B"
  ],
  "productionGo": false,
  "r1HoleAdjudications": [
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.schemaInventoryArtifact.objectKindEnum",
          "contract.schemaInventoryArtifact.completenessRule",
          "contract.migrationControlledObjectInventory[*].shadowName"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "complete-runtime-sqlite-schema-inventory",
            "reason": "complete sqlite_schema inventory is runtime-measurement-bound"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-UNREGISTERED-OBJECT",
          "golden-vector:GV-03-shadow-name"
        ],
        "requirement": "accept schema inventory design only when object kind enum, completeness fail closure, and shadow naming validate"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-04",
      "status": "DESIGN-SCHEMA-PORTION"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.publicationPlan.publicationTransactionBudgetRule",
          "contract.crashWindowMatrix"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "deployment-crash-window-runtime-evidence",
            "reason": "crash-window behavior requires runtime/deployment evidence"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-INDEX-IN-PUBLICATION",
          "golden-vector:GV-02-crash-window"
        ],
        "requirement": "accept publication plan only when linear index builds remain forbidden in publication and crash matrix validates"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-05",
      "status": "DESIGN-SCHEMA-PORTION"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.schemaVersionMap[*].stage",
          "contract.schemaVersionMap[*].to"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "runtime-schema-version-evidence",
            "reason": "schema version map lacks runtime measured evidence"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-ENUM",
          "golden-vector:GV-01-schema-version"
        ],
        "requirement": "accept schema version map only when stage references and version evidence schema validate"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-12",
      "status": "DESIGN-SCHEMA-PORTION"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.exactStockDecision.exactConsumerRule"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "independent-exact-consumer-review",
            "reason": "exact-stock direction requires independent review"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-REAL-AS-EXACT"
        ],
        "requirement": "accept exact stock direction only when real compatibility is never exact authority"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-13",
      "status": "DIRECTION-CLOSED-MECHANICS-PARTIAL"
    },
    {
      "acceptanceTest": {
        "exactFieldRefs": [
          "contract.runtimeWriterInventory.classificationRule"
        ],
        "missingExternalArtifacts": [
          {
            "artifactRef": "runtime-writer-inventory-evidence",
            "reason": "writer inventory requires runtime evidence"
          }
        ],
        "oracleRefs": [
          "internal-negative:NEG-WRITER-UNKNOWN"
        ],
        "requirement": "accept writer inventory design only when unknown writers fail closed"
      },
      "evidenceBoundary": "design-candidate-only",
      "holeId": "E7R1-17",
      "status": "DESIGN-SCHEMA-PORTION"
    }
  ],
  "r1HolesAddressedInDesignCandidate": [
    "E7R1-04-DESIGN-SCHEMA-PORTION",
    "E7R1-05-DESIGN-SCHEMA-PORTION",
    "E7R1-12-DESIGN-SCHEMA-PORTION",
    "E7R1-13-DIRECTION-CLOSED-MECHANICS-PARTIAL",
    "E7R1-17-DESIGN-SCHEMA-PORTION"
  ],
  "registryIntegration": {
    "artifactVersion": "r1-r4-remediation-2026-12",
    "canonicalizationDialectRegistration": "unregistered-at-registry-r14; amendment draft proposes exact family-scoped dialect override and does not claim registration",
    "contentIdentityRule": "markdown document identity is external SHA-256 over git blob content bytes; embedded machinePayloadDigestSha256 is a validation self-digest only and is not artifactContentId",
    "enrollmentModel": "dependency-documents-plus-disjoint-deferred-artifact-rows",
    "mediaTypeDisposition": "markdown with embedded machine JSON is a git-tracked dependency document, not a registry canonical JSON artifact envelope",
    "registryAmendmentRef": "docs/ops/em7p-sup/em7p-sup-registry-amendment-draft-r1-2026-12.json",
    "registryRevalidationArtifactRef": "docs/ops/em7p-sup/em7p-sup-registry-revalidation-r1-2026-12.json",
    "registryRevalidationPath": [
      "classify redesign semantic movement as amendment candidate",
      "update dependency manifest redesign pin to evaluated final git blob digest in a registry lane",
      "record five em7p-sup markdown paths as added dependency paths with external blob digests at the evaluated commit",
      "run registry candidate revalidation executor and transcript",
      "keep em7plus-proposal-formats deferred-out-of-scope until owner/ratified registry upgrade",
      "do not silently upgrade normalization state or family effects"
    ],
    "revisionEffect": "amend-document-in-place within lane; no registry row effect until explicit registry amendment ratified; supersedes r1-templatefix-2026-12 machine template; supersededBy absent",
    "selfEmbeddedDigestException": "explicit template exception: self-exclusion is root-only machinePayloadDigestSha256 for logical payload validation; it does not satisfy or replace registry external content identity"
  },
  "rowId": "EM7P-SUP-04",
  "schemaVersion": "em7p-sup04-schema-publication-strategy.v4",
  "xgRowsNotDecided": "XG-01..XG-28"
}
```

## Canonicalization dan golden evidence

Canonicalization authority independen adalah `docs/ops/em7p-sup/em7p-canonical-json-r1-spec-2026-12.md`. Machine object di atas mereferensikan spec itu; validator hanya executor, bukan authority. Digest logical payload exact memakai domain separator byte sequence hex `656d37706c75732f616d656e646d656e742d7061796c6f61642f763200` dan root-only exclusion `machinePayloadDigestSha256`. `baselineRedesignGitBlobSha256` berarti SHA-256 lowercase hex atas exact git blob content bytes, excluding git object header.

Digest dokumen amendment untuk closure/registry adapter adalah SHA-256 lowercase hex atas git blob content bytes file markdown ini. Digest itu external dan tidak ditanam circular dalam file. `machinePayloadDigestSha256` adalah validation self-digest logical payload, bukan registry `artifactContentId`.

Registry integration model explicit: file ini dependency-document git-tracked, bukan registry artifact row canonical JSON. Future canonical artifact rows berada disjoint di draft amendment SUP-03. Dialect `em7plus-canonical-json-r1` belum registered; tidak ada enrollment/family upgrade claim.

## Dependencies yang sengaja tidak ditutup

EM7P-SUP-05/06/07B tetap OWNER rows; XG-01..XG-28 tetap undecided. Artefak ini tidak membuka freeze, tidak memberi implementation dispatch, dan tidak memberi production authorization.

## Verdict row

`PARTIAL-DESIGN-CANDIDATE-CLOSURE-EVIDENCE-INCOMPLETE`.
