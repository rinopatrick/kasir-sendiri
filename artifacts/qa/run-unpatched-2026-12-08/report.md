# Browser QA report

Pass: false
Browser: C:\Program Files/Google/Chrome/Application/chrome.exe
Client: http://127.0.0.1:61232/
API port: 61231
Fixture DB: C:\Users\patri\AppData\Local\Temp\kasir-reaudit-1796741283099967800\artifacts\browser-qa\latest\fixture.db

## Coverage
| Surface | Viewport | Focus | Scroll px | Nav px | Anti-slop errors | Anti-slop warnings | Screenshot |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| customer-policy-global-editor | desktop | n/a | 1366 | 96 | 0 | 3 | screenshots\customer-policy-global-editor-desktop.png |
| customer-policy-global-editor | mobile | n/a | 390 | 149 | 0 | 3 | screenshots\customer-policy-global-editor-mobile.png |
| customer-policy-tier-editor | desktop | n/a | 1366 | 96 | 0 | 3 | screenshots\customer-policy-tier-editor-desktop.png |
| customer-policy-tier-editor | mobile | n/a | 390 | 149 | 0 | 3 | screenshots\customer-policy-tier-editor-mobile.png |
| customer-settings-custom-type | desktop | n/a | 1366 | 96 | 0 | 0 | screenshots\customer-settings-custom-type-desktop.png |
| customer-settings-seed-metadata-managed | desktop | n/a | 1366 | 96 | 0 | 0 | screenshots\customer-settings-seed-metadata-managed-desktop.png |
| customer-settings-custom-tier | desktop | n/a | 1366 | 96 | 0 | 0 | screenshots\customer-settings-custom-tier-desktop.png |
| customer-detail-created-custom-type-tier | desktop | n/a | 1366 | 96 | 0 | 0 | screenshots\customer-detail-created-custom-type-tier-desktop.png |
| customer-detail-created-custom-type-tier | mobile | n/a | 390 | 149 | 0 | 0 | screenshots\customer-detail-created-custom-type-tier-mobile.png |
| customer-contact-created | desktop | n/a | 1366 | 96 | 0 | 0 | screenshots\customer-contact-created-desktop.png |
| customer-contact-created | mobile | n/a | 390 | 149 | 0 | 0 | screenshots\customer-contact-created-mobile.png |
| customer-duplicate-warning-created | desktop | n/a | 1366 | 96 | 0 | 0 | screenshots\customer-duplicate-warning-created-desktop.png |
| customer-duplicate-warning-created | mobile | n/a | 390 | 149 | 0 | 0 | screenshots\customer-duplicate-warning-created-mobile.png |
| customer-policy-customer-validation | desktop | n/a | 1366 | 96 | 0 | 3 | screenshots\customer-policy-customer-validation-desktop.png |
| customer-policy-customer-editor-lineage | desktop | n/a | 1366 | 96 | 0 | 3 | screenshots\customer-policy-customer-editor-lineage-desktop.png |
| customer-policy-customer-editor-lineage | mobile | n/a | 390 | 149 | 0 | 3 | screenshots\customer-policy-customer-editor-lineage-mobile.png |
| customer-credit-evaluation-exact-exposure | desktop | n/a | 1366 | 96 | 0 | 0 | screenshots\customer-credit-evaluation-exact-exposure-desktop.png |
| customer-credit-evaluation-exact-exposure | mobile | n/a | 390 | 149 | 0 | 0 | screenshots\customer-credit-evaluation-exact-exposure-mobile.png |

## Failures
- locator.waitFor: Timeout 10000ms exceeded.
Call log:
[2m  - waiting for getByText('Manual hold customer tersimpan.') to be visible[22m


## Anti-slop warnings
- customer-policy-global-editor/desktop low-contrast: "Kosong berarti tanpa limit; angka 0 tetap limit nol literal." contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-global-editor/desktop low-contrast: "Kosong berarti tanpa limit; angka 0 tetap limit nol literal." contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-global-editor/desktop low-contrast: "Kosong berarti tanpa limit; angka 0 tetap limit nol literal." contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-global-editor/mobile low-contrast: "Kosong berarti tanpa limit; angka 0 tetap limit nol literal." contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-global-editor/mobile low-contrast: "Kosong berarti tanpa limit; angka 0 tetap limit nol literal." contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-global-editor/mobile low-contrast: "Kosong berarti tanpa limit; angka 0 tetap limit nol literal." contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-tier-editor/desktop low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-tier-editor/desktop low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-tier-editor/desktop low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-tier-editor/mobile low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-tier-editor/mobile low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-tier-editor/mobile low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-customer-validation/desktop low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-customer-validation/desktop low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-customer-validation/desktop low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-customer-editor-lineage/desktop low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-customer-editor-lineage/desktop low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-customer-editor-lineage/desktop low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-customer-editor-lineage/mobile low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-customer-editor-lineage/mobile low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text
- customer-policy-customer-editor-lineage/mobile low-contrast: "Pilih eksplisit: ikut level di atas, tanpa limit, atau nilai" contrast ratio 4.50:1 below WCAG AA 4.5:1 for normal text

## Network/runtime events
- network-error: [setup-and-smoke] HTTP 409 http://127.0.0.1:61232/api/customers/5a976a66-677e-48fd-870c-e18e85081739/hold
- console-error: [setup-and-smoke] Failed to load resource: the server responded with a status of 409 (Conflict) http://127.0.0.1:61232/#/pelanggan?focus=5a976a66-677e-48fd-870c-e18e85081739&tab=hold

## Documented known product issues
- none
