# Índice de pruebas

Para cada archivo de pruebas, los arreglos que vigila. Si uno cambia en las dos versiones, conviene quedarse con los casos de las dos.
Los que no vigilan un arreglo de la lista llevan el cambio de git que los tocó.

Volver a la [lista general](../2026-12-25-lista-de-arreglos.md) o al [índice por archivo](por-archivo.md).

## e2e

- `e2e/fresh-company.spec.ts`: `538f9a58`, `2b6eeb85`, `017fc2e8`

## e2e/mobile

- `e2e/mobile/a11y-helpers.ts`: `017fc2e8`
- `e2e/mobile/a11y.spec.ts`: `017fc2e8`
- `e2e/mobile/bins-offline.spec.ts`: `982a826d` ([BIN-02](06-bins-y-transporte.md#bin-02), [BIN-13](06-bins-y-transporte.md#bin-13), [BIN-14](06-bins-y-transporte.md#bin-14))
- `e2e/mobile/db.ts`: `96a80acd` ([PRI-10](16-privacidad.md#pri-10), [PRI-11](16-privacidad.md#pri-11)), `b3a80ea9` ([CUB-13](05-escaner-y-cubetas.md#cub-13), [CUB-21](05-escaner-y-cubetas.md#cub-21), [CUB-22](05-escaner-y-cubetas.md#cub-22), [ENT-23](08-entrada-y-sesion.md#ent-23) y 9 más)
- `e2e/mobile/field-roles.spec.ts`: [CHA-29](11-chat-y-avisos.md#cha-29)
- `e2e/mobile/global-setup.ts`: `96a80acd` ([PRI-10](16-privacidad.md#pri-10), [PRI-11](16-privacidad.md#pri-11))
- `e2e/mobile/helpers.ts`: `017fc2e8`, `591169ac` ([HER-03](17-puesta-en-marcha.md#her-03)), `a066ce7a`
- `e2e/mobile/i18n.spec.ts`: [CUB-04](05-escaner-y-cubetas.md#cub-04)
- `e2e/mobile/live-recovery.spec.ts`: [ENV-13](04-sin-senal-y-envios.md#env-13)
- `e2e/mobile/logistics-live.spec.ts`: [BIN-09](06-bins-y-transporte.md#bin-09)
- `e2e/mobile/office-accounts.spec.ts`: [HER-03](17-puesta-en-marcha.md#her-03)
- `e2e/mobile/office.spec.ts`: [HUE-18](13-huertos-y-temporadas.md#hue-18)
- `e2e/mobile/offline-chaos.spec.ts`: `d5aca34a`, `017fc2e8`, `6ad56192` ([ARR-13](15-arranque-y-android.md#arr-13), [BIN-16](06-bins-y-transporte.md#bin-16), [CHA-29](11-chat-y-avisos.md#cha-29), [ENV-30](04-sin-senal-y-envios.md#env-30) y 3 más), `9d972a14` ([CUB-32](05-escaner-y-cubetas.md#cub-32), [ENV-05](04-sin-senal-y-envios.md#env-05))
- `e2e/mobile/payroll-review.spec.ts`: `017fc2e8`, `d81d4b87`
- `e2e/mobile/pwa.spec.ts`: [ARR-07](15-arranque-y-android.md#arr-07), [ENV-11](04-sin-senal-y-envios.md#env-11), [PRI-04](16-privacidad.md#pri-04)
- `e2e/mobile/role-flows.spec.ts`: [HER-03](17-puesta-en-marcha.md#her-03)
- `e2e/mobile/runner-offline.spec.ts`: `d5aca34a`, `017fc2e8`, `b3a80ea9` ([CUB-13](05-escaner-y-cubetas.md#cub-13), [CUB-21](05-escaner-y-cubetas.md#cub-21), [CUB-22](05-escaner-y-cubetas.md#cub-22), [ENT-23](08-entrada-y-sesion.md#ent-23) y 9 más), `da23d3a4` ([TXT-30](14-textos-e-idiomas.md#txt-30)), `9d972a14` ([CUB-32](05-escaner-y-cubetas.md#cub-32), [ENV-05](04-sin-senal-y-envios.md#env-05)), `591169ac` ([HER-03](17-puesta-en-marcha.md#her-03))
- `e2e/mobile/screens.spec.ts`: [TXT-16](14-textos-e-idiomas.md#txt-16)
- `e2e/mobile/shared-phone.spec.ts`: [ENV-31](04-sin-senal-y-envios.md#env-31)
- `e2e/mobile/two-step-setup.spec.ts`: [ENT-24](08-entrada-y-sesion.md#ent-24)

## e2e/mobile/support

- `e2e/mobile/support/company.ts`: `591169ac` ([HER-03](17-puesta-en-marcha.md#her-03))
- `e2e/mobile/support/scan.ts`: `b3a80ea9` ([CUB-13](05-escaner-y-cubetas.md#cub-13), [CUB-21](05-escaner-y-cubetas.md#cub-21), [CUB-22](05-escaner-y-cubetas.md#cub-22), [ENT-23](08-entrada-y-sesion.md#ent-23) y 9 más)
- `e2e/mobile/support/session.ts`: `591169ac` ([HER-03](17-puesta-en-marcha.md#her-03))
- `e2e/mobile/support/totp.ts`: `b3a80ea9` ([CUB-13](05-escaner-y-cubetas.md#cub-13), [CUB-21](05-escaner-y-cubetas.md#cub-21), [CUB-22](05-escaner-y-cubetas.md#cub-22), [ENT-23](08-entrada-y-sesion.md#ent-23) y 9 más)

## scripts

- `scripts/a11y-clickable.test.ts`: [TXT-22](14-textos-e-idiomas.md#txt-22)
- `scripts/backup.test.ts`: [HER-06](17-puesta-en-marcha.md#her-06), [HER-07](17-puesta-en-marcha.md#her-07), [HER-08](17-puesta-en-marcha.md#her-08)
- `scripts/check-test-guards.test.ts`: `6ad56192` ([ARR-13](15-arranque-y-android.md#arr-13), [BIN-16](06-bins-y-transporte.md#bin-16), [CHA-29](11-chat-y-avisos.md#cha-29), [ENV-30](04-sin-senal-y-envios.md#env-30) y 3 más)
- `scripts/csp.test.ts`: [PRI-08](16-privacidad.md#pri-08), [PRI-09](16-privacidad.md#pri-09)
- `scripts/demo-seeds.test.ts`: [HER-11](17-puesta-en-marcha.md#her-11), [HER-12](17-puesta-en-marcha.md#her-12)
- `scripts/docs.test.ts`: [HER-14](17-puesta-en-marcha.md#her-14), [HER-15](17-puesta-en-marcha.md#her-15), [HER-16](17-puesta-en-marcha.md#her-16), [TXT-34](14-textos-e-idiomas.md#txt-34)
- `scripts/supabase-local-only.test.ts`: [HER-09](17-puesta-en-marcha.md#her-09)

## scripts/android

- `scripts/android/backup-rules.test.ts`: [ARR-01](15-arranque-y-android.md#arr-01)
- `scripts/android/permissions.test.ts`: [ARR-02](15-arranque-y-android.md#arr-02)

## scripts/ci

- `scripts/ci/security-workflow.test.ts`: [HER-10](17-puesta-en-marcha.md#her-10)

## scripts/i18n

- `scripts/i18n/compact-locales.test.ts`: [ARR-12](15-arranque-y-android.md#arr-12)

## scripts/icons

- `scripts/icons/icons.test.ts`: `f8f0cfce`

## scripts/pwa

- `scripts/pwa/sw-api-cache.test.ts`: [ENV-10](04-sin-senal-y-envios.md#env-10), [ENV-11](04-sin-senal-y-envios.md#env-11), [PRI-04](16-privacidad.md#pri-04)

## src

- `src/routes.test.tsx`: [ENT-23](08-entrada-y-sesion.md#ent-23)

## src/components

- `src/components/AuditLogViewer.test.tsx`: [NOM-02](03-nomina-y-precios.md#nom-02), [PAN-12](12-panel-mapa-e-informes.md#pan-12), [PAN-13](12-panel-mapa-e-informes.md#pan-13), [PAN-14](12-panel-mapa-e-informes.md#pan-14), [PAN-15](12-panel-mapa-e-informes.md#pan-15), [TXT-03](14-textos-e-idiomas.md#txt-03)
- `src/components/MFAGuard.test.tsx`: [CHA-01](11-chat-y-avisos.md#cha-01), [ENT-24](08-entrada-y-sesion.md#ent-24), [ENV-08](04-sin-senal-y-envios.md#env-08)
- `src/components/MFASetup.resume.test.tsx`: [ENT-24](08-entrada-y-sesion.md#ent-24)
- `src/components/MFASetup.test.tsx`: `df3573c3` ([CTA-15](09-cuentas-e-invitaciones.md#cta-15), [CTA-18](09-cuentas-e-invitaciones.md#cta-18), [PER-35](02-personas-y-contratos.md#per-35), [PRI-02](16-privacidad.md#pri-02) y 3 más), `2cb28266` ([TXT-31](14-textos-e-idiomas.md#txt-31), [TXT-34](14-textos-e-idiomas.md#txt-34))
- `src/components/MFAVerify.test.tsx`: [ENT-25](08-entrada-y-sesion.md#ent-25)
- `src/components/batch-common-pages.test.tsx`: `872286c6` ([TXT-36](14-textos-e-idiomas.md#txt-36), [TXT-37](14-textos-e-idiomas.md#txt-37), [TXT-38](14-textos-e-idiomas.md#txt-38))
- `src/components/root-components.test.tsx`: `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03))

## src/components/PickerDrawer

- `src/components/PickerDrawer/PickerDrawer.test.tsx`: [PER-18](02-personas-y-contratos.md#per-18)
- `src/components/PickerDrawer/PickerDrawerBins.test.tsx`: [NOM-31](03-nomina-y-precios.md#nom-31)
- `src/components/PickerDrawer/PickerDrawerToday.test.tsx`: [NOM-32](03-nomina-y-precios.md#nom-32)
- `src/components/PickerDrawer/usePickerDrawerData.test.ts`: [NOM-33](03-nomina-y-precios.md#nom-33), [PER-18](02-personas-y-contratos.md#per-18), [PER-19](02-personas-y-contratos.md#per-19), [PER-20](02-personas-y-contratos.md#per-20)

## src/components/auth

- `src/components/auth/login/login-components.test.tsx`: [TXT-42](14-textos-e-idiomas.md#txt-42)

## src/components/common

- `src/components/common/DesktopLayout.test.tsx`: [HUE-18](13-huertos-y-temporadas.md#hue-18)
- `src/components/common/ErrorBoundary.test.tsx`: [ARR-06](15-arranque-y-android.md#arr-06), [TXT-34](14-textos-e-idiomas.md#txt-34)
- `src/components/common/HarvestSyncBridge.test.tsx`: `b53b3550` ([CHA-10](11-chat-y-avisos.md#cha-10), [CUB-31](05-escaner-y-cubetas.md#cub-31), [ENV-35](04-sin-senal-y-envios.md#env-35), [ENV-36](04-sin-senal-y-envios.md#env-36))
- `src/components/common/LoadState.test.tsx`: [CHA-04](11-chat-y-avisos.md#cha-04)
- `src/components/common/OrchardDataBootstrap.test.tsx`: [CHA-15](11-chat-y-avisos.md#cha-15)
- `src/components/common/OrchardSwitcher.test.tsx`: [HUE-05](13-huertos-y-temporadas.md#hue-05)
- `src/components/common/PushStatusHint.test.tsx`: [CHA-27](11-chat-y-avisos.md#cha-27)
- `src/components/common/RejectedScansAlert.test.tsx`: [CUB-32](05-escaner-y-cubetas.md#cub-32), [CUB-33](05-escaner-y-cubetas.md#cub-33)
- `src/components/common/ResponsiveLayout.test.tsx`: [TXT-17](14-textos-e-idiomas.md#txt-17)
- `src/components/common/StoragePersistBanner.test.tsx`: [ARR-14](15-arranque-y-android.md#arr-14)
- `src/components/common/SyncStatusMonitor.test.tsx`: [ENV-04](04-sin-senal-y-envios.md#env-04), [ENV-12](04-sin-senal-y-envios.md#env-12), [ENV-15](04-sin-senal-y-envios.md#env-15), [ENV-16](04-sin-senal-y-envios.md#env-16), [ENV-17](04-sin-senal-y-envios.md#env-17), [ENV-18](04-sin-senal-y-envios.md#env-18), [ENV-23](04-sin-senal-y-envios.md#env-23), [ENV-24](04-sin-senal-y-envios.md#env-24)
- `src/components/common/TrustBadges.test.tsx`: [PAN-21](12-panel-mapa-e-informes.md#pan-21)
- `src/components/common/UnclosedShiftsAlert.test.tsx`: [HOR-54](01-fichajes-y-horas.md#hor-54), [HOR-55](01-fichajes-y-horas.md#hor-55)
- `src/components/common/UnifiedMessagingView.live.test.tsx`: [CHA-05](11-chat-y-avisos.md#cha-05), [ENV-13](04-sin-senal-y-envios.md#env-13)
- `src/components/common/UnifiedMessagingView.loadFailed.test.tsx`: [CHA-04](11-chat-y-avisos.md#cha-04), [CHA-05](11-chat-y-avisos.md#cha-05), [CHA-16](11-chat-y-avisos.md#cha-16), [TXT-32](14-textos-e-idiomas.md#txt-32)
- `src/components/common/UnifiedMessagingView.sending.test.tsx`: [CHA-07](11-chat-y-avisos.md#cha-07), [CHA-09](11-chat-y-avisos.md#cha-09), [CHA-12](11-chat-y-avisos.md#cha-12), [CHA-13](11-chat-y-avisos.md#cha-13)
- `src/components/common/__tests__/ComponentErrorBoundary.test.tsx`: [TXT-39](14-textos-e-idiomas.md#txt-39)
- `src/components/common/__tests__/ErrorBoundary.test.tsx`: `2cb28266` ([TXT-31](14-textos-e-idiomas.md#txt-31), [TXT-34](14-textos-e-idiomas.md#txt-34))
- `src/components/common/account/AccountSheet.test.tsx`: [CHA-27](11-chat-y-avisos.md#cha-27), [TXT-05](14-textos-e-idiomas.md#txt-05), [TXT-44](14-textos-e-idiomas.md#txt-44)
- `src/components/common/errorScreens.recovery.test.tsx`: [ARR-05](15-arranque-y-android.md#arr-05), [ARR-06](15-arranque-y-android.md#arr-06)
- `src/components/common/invitations/InvitationsPanel.test.tsx`: [CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-11](09-cuentas-e-invitaciones.md#cta-11), [CTA-12](09-cuentas-e-invitaciones.md#cta-12), [PAN-53](12-panel-mapa-e-informes.md#pan-53)
- `src/components/common/invitations/invitationLogic.test.ts`: `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03))
- `src/components/common/messaging/ChatAttachmentView.test.tsx`: [CHA-19](11-chat-y-avisos.md#cha-19), [CHA-20](11-chat-y-avisos.md#cha-20), [CHA-30](11-chat-y-avisos.md#cha-30)
- `src/components/common/messaging/ChatInfoPanel.test.tsx`: `9f3b7c15` ([CAL-12](07-calidad.md#cal-12), [CHA-20](11-chat-y-avisos.md#cha-20), [CHA-30](11-chat-y-avisos.md#cha-30)), `d29b0d15` ([ENV-18](04-sin-senal-y-envios.md#env-18), [HER-16](17-puesta-en-marcha.md#her-16), [TXT-30](14-textos-e-idiomas.md#txt-30), [TXT-31](14-textos-e-idiomas.md#txt-31) y 2 más)
- `src/components/common/messaging/ChatWindow.attachments.test.tsx`: `9f3b7c15` ([CAL-12](07-calidad.md#cal-12), [CHA-20](11-chat-y-avisos.md#cha-20), [CHA-30](11-chat-y-avisos.md#cha-30))
- `src/components/common/messaging/ChatWindow.test.tsx`: [CHA-04](11-chat-y-avisos.md#cha-04), [CHA-11](11-chat-y-avisos.md#cha-11), [CHA-23](11-chat-y-avisos.md#cha-23)
- `src/components/common/messaging/MessagingSidebar.test.tsx`: [CHA-04](11-chat-y-avisos.md#cha-04), [CHA-23](11-chat-y-avisos.md#cha-23)
- `src/components/common/messaging/NewChatModal.test.tsx`: [CHA-04](11-chat-y-avisos.md#cha-04)
- `src/components/common/mixed-components.test.tsx`: `08ec28e1` ([PAN-54](12-panel-mapa-e-informes.md#pan-54))
- `src/components/common/picker-profile/HistoryTab.test.tsx`: [NOM-12](03-nomina-y-precios.md#nom-12)
- `src/components/common/picker-profile/RiskBadge.test.tsx`: [TXT-36](14-textos-e-idiomas.md#txt-36)
- `src/components/common/picker-profile/picker-profile-components.test.tsx`: `872286c6` ([TXT-36](14-textos-e-idiomas.md#txt-36), [TXT-37](14-textos-e-idiomas.md#txt-37), [TXT-38](14-textos-e-idiomas.md#txt-38))
- `src/components/common/picker-profile/staffPanels.test.tsx`: [PER-26](02-personas-y-contratos.md#per-26), [PER-27](02-personas-y-contratos.md#per-27)
- `src/components/common/row-history/RowHistory.test.tsx`: [ENV-27](04-sin-senal-y-envios.md#env-27), [HUE-09](13-huertos-y-temporadas.md#hue-09), [HUE-10](13-huertos-y-temporadas.md#hue-10)
- `src/components/common/sendNow.integration.test.tsx`: [CUB-31](05-escaner-y-cubetas.md#cub-31), [ENV-36](04-sin-senal-y-envios.md#env-36)
- `src/components/common/setup-wizard/RatesStep.test.tsx`: [NOM-40](03-nomina-y-precios.md#nom-40)
- `src/components/common/syncTypeLabel.test.ts`: [CUB-32](05-escaner-y-cubetas.md#cub-32), [HOR-57](01-fichajes-y-horas.md#hor-57)

## src/components/manager

- `src/components/manager/ManagerSetupWizard.test.tsx`: [NOM-17](03-nomina-y-precios.md#nom-17), [TXT-32](14-textos-e-idiomas.md#txt-32)
- `src/components/manager/managerSetupLogic.test.ts`: [NOM-41](03-nomina-y-precios.md#nom-41)

## src/components/modals

- `src/components/modals/AddPickerModal.test.tsx`: [PER-55](02-personas-y-contratos.md#per-55), [PRI-02](16-privacidad.md#pri-02)
- `src/components/modals/AddPickerModal.toast.test.tsx`: [PER-35](02-personas-y-contratos.md#per-35)
- `src/components/modals/BroadcastModal.test.tsx`: [CHA-31](11-chat-y-avisos.md#cha-31)
- `src/components/modals/DaySettingsModal.test.tsx`: `2844326f` ([ENV-18](04-sin-senal-y-envios.md#env-18), [PAN-06](12-panel-mapa-e-informes.md#pan-06), [TXT-33](14-textos-e-idiomas.md#txt-33), [TXT-34](14-textos-e-idiomas.md#txt-34))
- `src/components/modals/ImportCSVModal.integration.test.tsx`: [PER-51](02-personas-y-contratos.md#per-51)
- `src/components/modals/ImportCSVModal.test.tsx`: `1ff2bd8c` ([PER-52](02-personas-y-contratos.md#per-52), [PRI-02](16-privacidad.md#pri-02), [TXT-11](14-textos-e-idiomas.md#txt-11))
- `src/components/modals/PrivacyConsentModal.test.tsx`: `96a80acd` ([PRI-10](16-privacidad.md#pri-10), [PRI-11](16-privacidad.md#pri-11))
- `src/components/modals/ReAuthModal.test.tsx`: [TXT-24](14-textos-e-idiomas.md#txt-24)
- `src/components/modals/RowAssignmentModal.toast.test.tsx`: [HUE-08](13-huertos-y-temporadas.md#hue-08)
- `src/components/modals/ScannerModal.a11y.test.tsx`: `9a16f941` ([CUB-05](05-escaner-y-cubetas.md#cub-05), [CUB-06](05-escaner-y-cubetas.md#cub-06), [CUB-07](05-escaner-y-cubetas.md#cub-07), [CUB-12](05-escaner-y-cubetas.md#cub-12) y 6 más), `0c2ec067` ([CUB-06](05-escaner-y-cubetas.md#cub-06), [CUB-15](05-escaner-y-cubetas.md#cub-15))
- `src/components/modals/ScannerModal.camera.test.tsx`: [CUB-17](05-escaner-y-cubetas.md#cub-17)
- `src/components/modals/ScannerModal.native.test.tsx`: [CUB-19](05-escaner-y-cubetas.md#cub-19)
- `src/components/modals/ScannerModal.sound.test.tsx`: [CUB-30](05-escaner-y-cubetas.md#cub-30)
- `src/components/modals/TeamLeaderSelectionModal.integration.test.tsx`: [HOR-64](01-fichajes-y-horas.md#hor-64), [PER-40](02-personas-y-contratos.md#per-40), [PER-41](02-personas-y-contratos.md#per-41)
- `src/components/modals/TeamLeaderSelectionModal.test.tsx`: `b9d3bb50` ([TXT-10](14-textos-e-idiomas.md#txt-10), [TXT-13](14-textos-e-idiomas.md#txt-13))
- `src/components/modals/import-csv/import.language.test.tsx`: [PER-52](02-personas-y-contratos.md#per-52), [TXT-11](14-textos-e-idiomas.md#txt-11)
- `src/components/modals/import-csv/importCsvLogic.test.ts`: `1ff2bd8c` ([PER-52](02-personas-y-contratos.md#per-52), [PRI-02](16-privacidad.md#pri-02), [TXT-11](14-textos-e-idiomas.md#txt-11))

## src/components/ui

- `src/components/ui/ComponentErrorBoundary.test.tsx`: `3cd6c6ee` ([TXT-03](14-textos-e-idiomas.md#txt-03), [TXT-39](14-textos-e-idiomas.md#txt-39), [TXT-40](14-textos-e-idiomas.md#txt-40))
- `src/components/ui/Toast.a11y.test.tsx`: `da23d3a4` ([TXT-30](14-textos-e-idiomas.md#txt-30))
- `src/components/ui/Toast.test.tsx`: [TXT-12](14-textos-e-idiomas.md#txt-12)
- `src/components/ui/VirtualList.test.tsx`: [CAL-14](07-calidad.md#cal-14)
- `src/components/ui/overlays.portal.test.tsx`: [TXT-10](14-textos-e-idiomas.md#txt-10), [TXT-13](14-textos-e-idiomas.md#txt-13)
- `src/components/ui/palette.contrast.test.ts`: [TXT-15](14-textos-e-idiomas.md#txt-15), [TXT-25](14-textos-e-idiomas.md#txt-25)
- `src/components/ui/ui-components-render.test.tsx`: `b9d3bb50` ([TXT-10](14-textos-e-idiomas.md#txt-10), [TXT-13](14-textos-e-idiomas.md#txt-13)), `1ff2bd8c` ([PER-52](02-personas-y-contratos.md#per-52), [PRI-02](16-privacidad.md#pri-02), [TXT-11](14-textos-e-idiomas.md#txt-11))
- `src/components/ui/ui-components.test.tsx`: [TXT-11](14-textos-e-idiomas.md#txt-11)
- `src/components/ui/ui-input.test.tsx`: [NOM-40](03-nomina-y-precios.md#nom-40), [PAN-56](12-panel-mapa-e-informes.md#pan-56)
- `src/components/ui/ui-interactive.test.tsx`: `3cd6c6ee` ([TXT-03](14-textos-e-idiomas.md#txt-03), [TXT-39](14-textos-e-idiomas.md#txt-39), [TXT-40](14-textos-e-idiomas.md#txt-40))

## src/components/views

- `src/components/views/batch-views-render.test.tsx`: `fa657eb3`, `4214897b` ([CHA-17](11-chat-y-avisos.md#cha-17), [ENV-27](04-sin-senal-y-envios.md#env-27), [HOR-32](01-fichajes-y-horas.md#hor-32), [HOR-44](01-fichajes-y-horas.md#hor-44) y 1 más)
- `src/components/views/bucket-fix/BucketFixView.test.tsx`: [CUB-24](05-escaner-y-cubetas.md#cub-24), [CUB-25](05-escaner-y-cubetas.md#cub-25), [HOR-65](01-fichajes-y-horas.md#hor-65), [HOR-66](01-fichajes-y-horas.md#hor-66)
- `src/components/views/hhrr/CalendarTab.test.tsx`: [PER-21](02-personas-y-contratos.md#per-21), [PER-23](02-personas-y-contratos.md#per-23), [PER-44](02-personas-y-contratos.md#per-44), [PER-46](02-personas-y-contratos.md#per-46)
- `src/components/views/hhrr/ContractsTab.rate.test.tsx`: [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-40](03-nomina-y-precios.md#nom-40), [NOM-41](03-nomina-y-precios.md#nom-41), [PER-30](02-personas-y-contratos.md#per-30), [PER-31](02-personas-y-contratos.md#per-31), [PER-34](02-personas-y-contratos.md#per-34), [PER-35](02-personas-y-contratos.md#per-35)
- `src/components/views/hhrr/ContractsTab.test.tsx`: [PER-24](02-personas-y-contratos.md#per-24), [PER-32](02-personas-y-contratos.md#per-32), [PER-33](02-personas-y-contratos.md#per-33), [PER-44](02-personas-y-contratos.md#per-44), [PER-47](02-personas-y-contratos.md#per-47), [PER-49](02-personas-y-contratos.md#per-49)
- `src/components/views/hhrr/DocumentsTab.test.tsx`: [PER-09](02-personas-y-contratos.md#per-09), [PER-10](02-personas-y-contratos.md#per-10), [PER-12](02-personas-y-contratos.md#per-12), [PER-13](02-personas-y-contratos.md#per-13), [PER-14](02-personas-y-contratos.md#per-14), [PER-35](02-personas-y-contratos.md#per-35), [PER-48](02-personas-y-contratos.md#per-48), [PER-49](02-personas-y-contratos.md#per-49), [PER-56](02-personas-y-contratos.md#per-56)
- `src/components/views/hhrr/EmployeeDrawer.test.tsx`: [PER-24](02-personas-y-contratos.md#per-24), [PER-36](02-personas-y-contratos.md#per-36), [PER-37](02-personas-y-contratos.md#per-37), [PER-38](02-personas-y-contratos.md#per-38)
- `src/components/views/hhrr/EmployeesTab.test.tsx`: [CTA-03](09-cuentas-e-invitaciones.md#cta-03)
- `src/components/views/hhrr/PayrollTab.test.tsx`: `2844326f` ([ENV-18](04-sin-senal-y-envios.md#env-18), [PAN-06](12-panel-mapa-e-informes.md#pan-06), [TXT-33](14-textos-e-idiomas.md#txt-33), [TXT-34](14-textos-e-idiomas.md#txt-34))
- `src/components/views/hhrr/SeasonalPlanningTab.test.tsx`: [PER-21](02-personas-y-contratos.md#per-21), [PER-48](02-personas-y-contratos.md#per-48)
- `src/components/views/hhrr/alertText.test.tsx`: [PER-54](02-personas-y-contratos.md#per-54)
- `src/components/views/hhrr/hhrr-views.test.tsx`: [TXT-33](14-textos-e-idiomas.md#txt-33)
- `src/components/views/hhrr/sameName.test.tsx`: [PER-43](02-personas-y-contratos.md#per-43)
- `src/components/views/logistics/HistoryTab.test.tsx`: `ffca6a66` ([BIN-21](06-bins-y-transporte.md#bin-21), [BIN-22](06-bins-y-transporte.md#bin-22), [BIN-23](06-bins-y-transporte.md#bin-23))
- `src/components/views/logistics/LogisticsWorkspace.loadFailed.test.tsx`: [BIN-10](06-bins-y-transporte.md#bin-10)
- `src/components/views/logistics/RequestsTab.test.tsx`: [BIN-06](06-bins-y-transporte.md#bin-06), [BIN-07](06-bins-y-transporte.md#bin-07), [BIN-08](06-bins-y-transporte.md#bin-08)
- `src/components/views/logistics/fleetBins.test.tsx`: [BIN-19](06-bins-y-transporte.md#bin-19), [TXT-09](14-textos-e-idiomas.md#txt-09)
- `src/components/views/logistics/zones.language.test.tsx`: [BIN-21](06-bins-y-transporte.md#bin-21), [BIN-22](06-bins-y-transporte.md#bin-22), [BIN-23](06-bins-y-transporte.md#bin-23)
- `src/components/views/manager/AnomalyDetectionView.dismiss.test.tsx`: [PAN-47](12-panel-mapa-e-informes.md#pan-47)
- `src/components/views/manager/CostAnalyticsView.test.tsx`: [PAN-29](12-panel-mapa-e-informes.md#pan-29), [PAN-53](12-panel-mapa-e-informes.md#pan-53)
- `src/components/views/manager/DashboardEmptyState.test.tsx`: `08ec28e1` ([PAN-54](12-panel-mapa-e-informes.md#pan-54)), `d29b0d15` ([ENV-18](04-sin-senal-y-envios.md#env-18), [HER-16](17-puesta-en-marcha.md#her-16), [TXT-30](14-textos-e-idiomas.md#txt-30), [TXT-31](14-textos-e-idiomas.md#txt-31) y 2 más)
- `src/components/views/manager/DashboardView.test.tsx`: [CUB-21](05-escaner-y-cubetas.md#cub-21), [NOM-30](03-nomina-y-precios.md#nom-30), [PAN-04](12-panel-mapa-e-informes.md#pan-04), [PAN-20](12-panel-mapa-e-informes.md#pan-20), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26)
- `src/components/views/manager/DayClosureButton.test.tsx`: [NOM-56](03-nomina-y-precios.md#nom-56), [PAN-44](12-panel-mapa-e-informes.md#pan-44), [PAN-45](12-panel-mapa-e-informes.md#pan-45), [TXT-08](14-textos-e-idiomas.md#txt-08)
- `src/components/views/manager/GoalProgress.test.tsx`: `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más)
- `src/components/views/manager/HeatMapView.test.tsx`: [PAN-22](12-panel-mapa-e-informes.md#pan-22), [PAN-23](12-panel-mapa-e-informes.md#pan-23)
- `src/components/views/manager/InsightsView.test.tsx`: [PAN-48](12-panel-mapa-e-informes.md#pan-48), [PAN-53](12-panel-mapa-e-informes.md#pan-53)
- `src/components/views/manager/LogisticsView.live.test.tsx`: [BIN-09](06-bins-y-transporte.md#bin-09), [BIN-18](06-bins-y-transporte.md#bin-18)
- `src/components/views/manager/LogisticsView.test.tsx`: `fbe6269d` ([BIN-03](06-bins-y-transporte.md#bin-03), [BIN-04](06-bins-y-transporte.md#bin-04), [BIN-05](06-bins-y-transporte.md#bin-05), [BIN-06](06-bins-y-transporte.md#bin-06) y 4 más)
- `src/components/views/manager/MapToggleView.test.tsx`: [PAN-20](12-panel-mapa-e-informes.md#pan-20)
- `src/components/views/manager/MoreMenuView.test.tsx`: [CUB-24](05-escaner-y-cubetas.md#cub-24), [HOR-63](01-fichajes-y-horas.md#hor-63)
- `src/components/views/manager/OrchardMapView.unread.test.tsx`: [PAN-53](12-panel-mapa-e-informes.md#pan-53)
- `src/components/views/manager/PeopleHoursView.test.tsx`: [HOR-35](01-fichajes-y-horas.md#hor-35), [HOR-55](01-fichajes-y-horas.md#hor-55), [HOR-63](01-fichajes-y-horas.md#hor-63)
- `src/components/views/manager/PerformanceFocus.test.tsx`: [PAN-28](12-panel-mapa-e-informes.md#pan-28)
- `src/components/views/manager/PredictionsCard.test.tsx`: [PAN-46](12-panel-mapa-e-informes.md#pan-46)
- `src/components/views/manager/RowAssignmentModal.test.tsx`: `b9d3bb50` ([TXT-10](14-textos-e-idiomas.md#txt-10), [TXT-13](14-textos-e-idiomas.md#txt-13))
- `src/components/views/manager/RowListView.test.tsx`: [PAN-24](12-panel-mapa-e-informes.md#pan-24)
- `src/components/views/manager/SettingsView.test.tsx`: [HUE-11](13-huertos-y-temporadas.md#hue-11), [NOM-34](03-nomina-y-precios.md#nom-34), [NOM-35](03-nomina-y-precios.md#nom-35), [TXT-06](14-textos-e-idiomas.md#txt-06), [TXT-27](14-textos-e-idiomas.md#txt-27), [TXT-28](14-textos-e-idiomas.md#txt-28)
- `src/components/views/manager/TeamDrawer.test.tsx`: [PAN-30](12-panel-mapa-e-informes.md#pan-30)
- `src/components/views/manager/TeamLeaderCard.leave.test.tsx`: [PRI-05](16-privacidad.md#pri-05)
- `src/components/views/manager/TeamLeaderCard.test.tsx`: [PER-41](02-personas-y-contratos.md#per-41), [TXT-22](14-textos-e-idiomas.md#txt-22)
- `src/components/views/manager/TeamLeadersSidebar.test.tsx`: `da23d3a4` ([TXT-30](14-textos-e-idiomas.md#txt-30))
- `src/components/views/manager/TeamsView.search.test.tsx`: [PAN-60](12-panel-mapa-e-informes.md#pan-60)
- `src/components/views/manager/TeamsView.test.tsx`: [PAN-20](12-panel-mapa-e-informes.md#pan-20), [PER-07](02-personas-y-contratos.md#per-07), [PER-39](02-personas-y-contratos.md#per-39), [PER-40](02-personas-y-contratos.md#per-40)
- `src/components/views/manager/TimesheetEditor.loadFailed.test.tsx`: [HOR-46](01-fichajes-y-horas.md#hor-46), [HOR-47](01-fichajes-y-horas.md#hor-47), [HOR-48](01-fichajes-y-horas.md#hor-48)
- `src/components/views/manager/TimesheetEditor.missingShift.test.tsx`: [HOR-18](01-fichajes-y-horas.md#hor-18), [HOR-21](01-fichajes-y-horas.md#hor-21), [HOR-49](01-fichajes-y-horas.md#hor-49)
- `src/components/views/manager/TimesheetEditor.test.tsx`: [HOR-08](01-fichajes-y-horas.md#hor-08), [HOR-17](01-fichajes-y-horas.md#hor-17), [HOR-20](01-fichajes-y-horas.md#hor-20), [HOR-40](01-fichajes-y-horas.md#hor-40), [HOR-41](01-fichajes-y-horas.md#hor-41), [TXT-29](14-textos-e-idiomas.md#txt-29), [TXT-34](14-textos-e-idiomas.md#txt-34)
- `src/components/views/manager/WageShieldPanel.test.tsx`: [NOM-30](03-nomina-y-precios.md#nom-30), [PAN-04](12-panel-mapa-e-informes.md#pan-04), [PAN-05](12-panel-mapa-e-informes.md#pan-05), [PAN-06](12-panel-mapa-e-informes.md#pan-06), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-29](12-panel-mapa-e-informes.md#pan-29), [TXT-22](14-textos-e-idiomas.md#txt-22)
- `src/components/views/manager/WeeklyReportView.test.tsx`: [PAN-33](12-panel-mapa-e-informes.md#pan-33)
- `src/components/views/manager/anomaly/AnomalyCard.test.tsx`: [TXT-35](14-textos-e-idiomas.md#txt-35)
- `src/components/views/manager/anomaly/SmartDismissals.test.tsx`: [TXT-35](14-textos-e-idiomas.md#txt-35)
- `src/components/views/manager/anomaly/anomaly.constants.test.ts`: [PAN-49](12-panel-mapa-e-informes.md#pan-49)
- `src/components/views/manager/cost-analytics/CostCharts.test.tsx`: `f3402f07` ([ENV-38](04-sin-senal-y-envios.md#env-38), [HUE-19](13-huertos-y-temporadas.md#hue-19), [PER-56](02-personas-y-contratos.md#per-56), [TXT-38](14-textos-e-idiomas.md#txt-38))
- `src/components/views/manager/generatedDay.test.tsx`: [NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25)
- `src/components/views/manager/logistics/LogisticsHealthBanner.test.tsx`: [BIN-18](06-bins-y-transporte.md#bin-18)
- `src/components/views/manager/logistics/PickupSlaCard.test.tsx`: [BIN-18](06-bins-y-transporte.md#bin-18)
- `src/components/views/manager/logistics/RunnerLeaderboard.test.tsx`: [TXT-05](14-textos-e-idiomas.md#txt-05)
- `src/components/views/manager/manager-components-render.test.tsx`: `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más)
- `src/components/views/manager/manager-views.test.tsx`: `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más)
- `src/components/views/manager/settings/DailyPieceRatesEditor.test.tsx`: [NOM-17](03-nomina-y-precios.md#nom-17), [NOM-34](03-nomina-y-precios.md#nom-34), [NOM-40](03-nomina-y-precios.md#nom-40), [NOM-42](03-nomina-y-precios.md#nom-42), [NOM-43](03-nomina-y-precios.md#nom-43), [NOM-44](03-nomina-y-precios.md#nom-44)
- `src/components/views/manager/settings/SettingsFormComponents.test.tsx`: [PAN-56](12-panel-mapa-e-informes.md#pan-56), [PAN-57](12-panel-mapa-e-informes.md#pan-57), [PAN-61](12-panel-mapa-e-informes.md#pan-61)
- `src/components/views/manager/teams/RunnersSection.test.tsx`: [PAN-52](12-panel-mapa-e-informes.md#pan-52), [PER-39](02-personas-y-contratos.md#per-39), [PER-41](02-personas-y-contratos.md#per-41)
- `src/components/views/manager/teams/TeamsToolbar.test.tsx`: [PAN-53](12-panel-mapa-e-informes.md#pan-53)
- `src/components/views/manager/timesheet-utils.test.ts`: [HOR-08](01-fichajes-y-horas.md#hor-08), [HOR-20](01-fichajes-y-horas.md#hor-20), [HOR-41](01-fichajes-y-horas.md#hor-41)
- `src/components/views/manager/weekOfPay.test.tsx`: [PAN-62](12-panel-mapa-e-informes.md#pan-62)
- `src/components/views/manager/weekly-report/DayDetailPanel.test.tsx`: [PAN-36](12-panel-mapa-e-informes.md#pan-36)
- `src/components/views/manager/weekly-report/ExportModal.test.tsx`: [TXT-37](14-textos-e-idiomas.md#txt-37)
- `src/components/views/orchard-structure/OrchardStructureView.test.tsx`: [CUB-25](05-escaner-y-cubetas.md#cub-25), [HUE-12](13-huertos-y-temporadas.md#hue-12), [HUE-13](13-huertos-y-temporadas.md#hue-13), [HUE-14](13-huertos-y-temporadas.md#hue-14)
- `src/components/views/orchard-structure/structureLogic.test.ts`: [TXT-32](14-textos-e-idiomas.md#txt-32)
- `src/components/views/payroll/ExportTab.test.tsx`: [NOM-09](03-nomina-y-precios.md#nom-09), [NOM-38](03-nomina-y-precios.md#nom-38)
- `src/components/views/payroll/PayWeekChanges.test.tsx`: [NOM-54](03-nomina-y-precios.md#nom-54)
- `src/components/views/payroll/PayWeekCloseBar.test.tsx`: [NOM-49](03-nomina-y-precios.md#nom-49), [NOM-50](03-nomina-y-precios.md#nom-50)
- `src/components/views/payroll/PayWeekDetail.test.tsx`: [NOM-56](03-nomina-y-precios.md#nom-56)
- `src/components/views/payroll/PayrollDashboard.test.tsx`: `e6ebcbf0` ([NOM-56](03-nomina-y-precios.md#nom-56))
- `src/components/views/payroll/PayrollTabs.test.tsx`: `2844326f` ([ENV-18](04-sin-senal-y-envios.md#env-18), [PAN-06](12-panel-mapa-e-informes.md#pan-06), [TXT-33](14-textos-e-idiomas.md#txt-33), [TXT-34](14-textos-e-idiomas.md#txt-34))
- `src/components/views/payroll/TimesheetsTab.leave.test.tsx`: [PRI-05](16-privacidad.md#pri-05)
- `src/components/views/payroll/TimesheetsTab.test.tsx`: [HOR-16](01-fichajes-y-horas.md#hor-16), [HOR-42](01-fichajes-y-horas.md#hor-42), [HOR-43](01-fichajes-y-horas.md#hor-43), [HOR-44](01-fichajes-y-horas.md#hor-44), [HOR-45](01-fichajes-y-horas.md#hor-45), [HOR-58](01-fichajes-y-horas.md#hor-58), [NOM-17](03-nomina-y-precios.md#nom-17), [NOM-55](03-nomina-y-precios.md#nom-55)
- `src/components/views/payroll/WeekendHolidayNotice.test.tsx`: [NOM-19](03-nomina-y-precios.md#nom-19), [NOM-46](03-nomina-y-precios.md#nom-46), [NOM-48](03-nomina-y-precios.md#nom-48)
- `src/components/views/payroll/payroll-views.test.tsx`: [NOM-24](03-nomina-y-precios.md#nom-24)
- `src/components/views/qc/InspectTab.next-person.test.tsx`: [CAL-07](07-calidad.md#cal-07), [CAL-08](07-calidad.md#cal-08), [CAL-09](07-calidad.md#cal-09), [CAL-10](07-calidad.md#cal-10)
- `src/components/views/qc/InspectTab.photo.test.tsx`: [CAL-08](07-calidad.md#cal-08), [CAL-13](07-calidad.md#cal-13)
- `src/components/views/qc/InspectTab.test.tsx`: [CAL-07](07-calidad.md#cal-07), [CAL-11](07-calidad.md#cal-11)
- `src/components/views/qc/TrendsTab.test.tsx`: [ENV-27](04-sin-senal-y-envios.md#env-27)
- `src/components/views/runner/RunnersView.test.tsx`: `9ccf1e07` ([BIN-10](06-bins-y-transporte.md#bin-10), [CUB-11](05-escaner-y-cubetas.md#cub-11), [HOR-50](01-fichajes-y-horas.md#hor-50), [HOR-51](01-fichajes-y-horas.md#hor-51)), `4214897b` ([CHA-17](11-chat-y-avisos.md#cha-17), [ENV-27](04-sin-senal-y-envios.md#env-27), [HOR-32](01-fichajes-y-horas.md#hor-32), [HOR-44](01-fichajes-y-horas.md#hor-44) y 1 más), `ffca6a66` ([BIN-21](06-bins-y-transporte.md#bin-21), [BIN-22](06-bins-y-transporte.md#bin-22), [BIN-23](06-bins-y-transporte.md#bin-23))
- `src/components/views/runner/runner-views-smoke.test.tsx`: [BIN-23](06-bins-y-transporte.md#bin-23), [CUB-12](05-escaner-y-cubetas.md#cub-12), [CUB-13](05-escaner-y-cubetas.md#cub-13), [CUB-32](05-escaner-y-cubetas.md#cub-32), [ENV-33](04-sin-senal-y-envios.md#env-33)
- `src/components/views/runner/runner-views.loadFailed.test.tsx`: [BIN-10](06-bins-y-transporte.md#bin-10), [CUB-11](05-escaner-y-cubetas.md#cub-11), [HOR-50](01-fichajes-y-horas.md#hor-50), [HOR-51](01-fichajes-y-horas.md#hor-51), [HOR-52](01-fichajes-y-horas.md#hor-52), [NOM-28](03-nomina-y-precios.md#nom-28)
- `src/components/views/searchBoxes.test.tsx`: [TXT-21](14-textos-e-idiomas.md#txt-21)
- `src/components/views/team-leader/AttendanceView.a11y.test.tsx`: `e7e1b5d3` ([HOR-35](01-fichajes-y-horas.md#hor-35))
- `src/components/views/team-leader/AttendanceView.doubleTap.test.tsx`: [HOR-33](01-fichajes-y-horas.md#hor-33), [HOR-53](01-fichajes-y-horas.md#hor-53), [TXT-07](14-textos-e-idiomas.md#txt-07)
- `src/components/views/team-leader/AttendanceView.leave.test.tsx`: [HOR-62](01-fichajes-y-horas.md#hor-62)
- `src/components/views/team-leader/AttendanceView.loadFailed.test.tsx`: [HOR-31](01-fichajes-y-horas.md#hor-31), [PER-17](02-personas-y-contratos.md#per-17)
- `src/components/views/team-leader/AttendanceView.offline.test.tsx`: [TXT-07](14-textos-e-idiomas.md#txt-07)
- `src/components/views/team-leader/HomeView.price.test.tsx`: [NOM-53](03-nomina-y-precios.md#nom-53)
- `src/components/views/team-leader/TasksView.test.tsx`: [PAN-55](12-panel-mapa-e-informes.md#pan-55)
- `src/components/views/team-leader/TeamQualityTodayCard.test.tsx`: `da23d3a4` ([TXT-30](14-textos-e-idiomas.md#txt-30)), `d29b0d15` ([ENV-18](04-sin-senal-y-envios.md#env-18), [HER-16](17-puesta-en-marcha.md#her-16), [TXT-30](14-textos-e-idiomas.md#txt-30), [TXT-31](14-textos-e-idiomas.md#txt-31) y 2 más)
- `src/components/views/team-leader/team-leader-omnicore.test.tsx`: `ed48f982` ([PAN-17](12-panel-mapa-e-informes.md#pan-17), [PER-17](02-personas-y-contratos.md#per-17)), `e7e1b5d3` ([HOR-35](01-fichajes-y-horas.md#hor-35))
- `src/components/views/team-leader/team-leader-smoke.test.tsx`: [TXT-05](14-textos-e-idiomas.md#txt-05)
- `src/components/views/team-leader/team-leader-views.test.tsx`: [TXT-41](14-textos-e-idiomas.md#txt-41)
- `src/components/views/team-leader/team-leader.loadFailed.test.tsx`: [NOM-28](03-nomina-y-precios.md#nom-28), [PAN-16](12-panel-mapa-e-informes.md#pan-16), [PAN-17](12-panel-mapa-e-informes.md#pan-17)

## src/config

- `src/config/analytics.test.ts`: [PRI-01](16-privacidad.md#pri-01), [PRI-03](16-privacidad.md#pri-03)
- `src/config/sentry.test.ts`: [PRI-03](16-privacidad.md#pri-03)

## src/config/navigation

- `src/config/navigation/nav-configs.test.ts`: `adb7d2ba` ([PAN-18](12-panel-mapa-e-informes.md#pan-18), [PAN-19](12-panel-mapa-e-informes.md#pan-19)), `f3402f07` ([ENV-38](04-sin-senal-y-envios.md#env-38), [HUE-19](13-huertos-y-temporadas.md#hue-19), [PER-56](02-personas-y-contratos.md#per-56), [TXT-38](14-textos-e-idiomas.md#txt-38))

## src/constants

- `src/constants/nz-law.test.ts`: [NOM-46](03-nomina-y-precios.md#nom-46)

## src/context

- `src/context/AuthContext.integration.test.tsx`: `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03))
- `src/context/AuthContext.parallel.test.tsx`: `b3a80ea9` ([CUB-13](05-escaner-y-cubetas.md#cub-13), [CUB-21](05-escaner-y-cubetas.md#cub-21), [CUB-22](05-escaner-y-cubetas.md#cub-22), [ENT-23](08-entrada-y-sesion.md#ent-23) y 9 más)
- `src/context/AuthContext.test.tsx`: `399ad252` ([CUB-01](05-escaner-y-cubetas.md#cub-01), [ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-03](04-sin-senal-y-envios.md#env-03), [ENV-04](04-sin-senal-y-envios.md#env-04) y 5 más), `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03)), `5c8aef49` ([CHA-10](11-chat-y-avisos.md#cha-10), [ENT-05](08-entrada-y-sesion.md#ent-05), [ENT-06](08-entrada-y-sesion.md#ent-06)), `fe001528` ([ENT-17](08-entrada-y-sesion.md#ent-17), [ENT-21](08-entrada-y-sesion.md#ent-21), [ENV-21](04-sin-senal-y-envios.md#env-21)), `b3a80ea9` ([CUB-13](05-escaner-y-cubetas.md#cub-13), [CUB-21](05-escaner-y-cubetas.md#cub-21), [CUB-22](05-escaner-y-cubetas.md#cub-22), [ENT-23](08-entrada-y-sesion.md#ent-23) y 9 más)
- `src/context/MessagingContext.attachments.test.tsx`: [CHA-12](11-chat-y-avisos.md#cha-12)
- `src/context/MessagingContext.loadFailed.test.tsx`: [CHA-04](11-chat-y-avisos.md#cha-04), [CHA-16](11-chat-y-avisos.md#cha-16), [CHA-17](11-chat-y-avisos.md#cha-17), [CHA-28](11-chat-y-avisos.md#cha-28)
- `src/context/MessagingContext.test.tsx`: [CHA-12](11-chat-y-avisos.md#cha-12), [CHA-18](11-chat-y-avisos.md#cha-18), [CHA-22](11-chat-y-avisos.md#cha-22)
- `src/context/context.test.tsx`: `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03))
- `src/context/messagingLogic.test.ts`: `872286c6` ([TXT-36](14-textos-e-idiomas.md#txt-36), [TXT-37](14-textos-e-idiomas.md#txt-37), [TXT-38](14-textos-e-idiomas.md#txt-38))
- `src/context/messagingOutbox.test.ts`: [CHA-07](11-chat-y-avisos.md#cha-07)
- `src/context/useMessagingRealtime.test.tsx`: [CHA-21](11-chat-y-avisos.md#cha-21)

## src/context/auth

- `src/context/auth/authActions.test.ts`: [ARR-09](15-arranque-y-android.md#arr-09), [CHA-14](11-chat-y-avisos.md#cha-14)
- `src/context/auth/authLogic.test.ts`: `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03)), `f2f176ff` ([ENT-10](08-entrada-y-sesion.md#ent-10), [ENV-14](04-sin-senal-y-envios.md#env-14)), `d29b0d15` ([ENV-18](04-sin-senal-y-envios.md#env-18), [HER-16](17-puesta-en-marcha.md#her-16), [TXT-30](14-textos-e-idiomas.md#txt-30), [TXT-31](14-textos-e-idiomas.md#txt-31) y 2 más)
- `src/context/auth/consent.test.tsx`: [PRI-10](16-privacidad.md#pri-10), [PRI-11](16-privacidad.md#pri-11)
- `src/context/auth/deviceOwner.test.tsx`: [CHA-14](11-chat-y-avisos.md#cha-14), [CHA-24](11-chat-y-avisos.md#cha-24), [PRI-12](16-privacidad.md#pri-12), [PRI-13](16-privacidad.md#pri-13)
- `src/context/auth/passwordRecovery.test.tsx`: [ENT-15](08-entrada-y-sesion.md#ent-15), [ENT-18](08-entrada-y-sesion.md#ent-18), [ENT-19](08-entrada-y-sesion.md#ent-19)
- `src/context/auth/profileRefresh.test.tsx`: [ENT-14](08-entrada-y-sesion.md#ent-14), [ENV-05](04-sin-senal-y-envios.md#env-05), [HUE-02](13-huertos-y-temporadas.md#hue-02), [HUE-04](13-huertos-y-temporadas.md#hue-04), [HUE-05](13-huertos-y-temporadas.md#hue-05), [HUE-07](13-huertos-y-temporadas.md#hue-07)
- `src/context/auth/reopenOffline.test.tsx`: [ENT-04](08-entrada-y-sesion.md#ent-04), [ENT-07](08-entrada-y-sesion.md#ent-07), [ENT-10](08-entrada-y-sesion.md#ent-10), [ENT-22](08-entrada-y-sesion.md#ent-22), [ENV-14](04-sin-senal-y-envios.md#env-14)
- `src/context/auth/sessionLost.test.tsx`: [CHA-10](11-chat-y-avisos.md#cha-10), [ENT-05](08-entrada-y-sesion.md#ent-05), [ENT-06](08-entrada-y-sesion.md#ent-06), [ENT-13](08-entrada-y-sesion.md#ent-13), [ENV-36](04-sin-senal-y-envios.md#env-36)
- `src/context/auth/severalTabs.test.tsx`: [CHA-30](11-chat-y-avisos.md#cha-30), [ENT-08](08-entrada-y-sesion.md#ent-08), [ENT-09](08-entrada-y-sesion.md#ent-09), [ENT-16](08-entrada-y-sesion.md#ent-16), [ENT-17](08-entrada-y-sesion.md#ent-17), [ENV-21](04-sin-senal-y-envios.md#env-21), [ENV-22](04-sin-senal-y-envios.md#env-22)
- `src/context/auth/signInNoProfile.test.tsx`: [ENT-23](08-entrada-y-sesion.md#ent-23)
- `src/context/auth/signOutBlockedDb.test.ts`: [ENT-21](08-entrada-y-sesion.md#ent-21)
- `src/context/auth/wrongClock.test.tsx`: [ENT-12](08-entrada-y-sesion.md#ent-12)

## src/hooks

- `src/hooks/useAdmin.test.ts`: [CTA-15](09-cuentas-e-invitaciones.md#cta-15), [CTA-17](09-cuentas-e-invitaciones.md#cta-17), [CTA-18](09-cuentas-e-invitaciones.md#cta-18), [PAN-18](12-panel-mapa-e-informes.md#pan-18)
- `src/hooks/useAttendance.loadFailed.test.tsx`: [ENV-27](04-sin-senal-y-envios.md#env-27), [HOR-31](01-fichajes-y-horas.md#hor-31), [HOR-32](01-fichajes-y-horas.md#hor-32)
- `src/hooks/useAttendance.offline.test.tsx`: [HOR-28](01-fichajes-y-horas.md#hor-28), [HOR-29](01-fichajes-y-horas.md#hor-29), [HOR-30](01-fichajes-y-horas.md#hor-30)
- `src/hooks/useAttendance.orchard.test.tsx`: [HOR-35](01-fichajes-y-horas.md#hor-35), [HOR-63](01-fichajes-y-horas.md#hor-63)
- `src/hooks/useAttendance.roster.test.tsx`: [HOR-33](01-fichajes-y-horas.md#hor-33), [HOR-34](01-fichajes-y-horas.md#hor-34)
- `src/hooks/useAuditLogs.test.ts`: [PAN-12](12-panel-mapa-e-informes.md#pan-12)
- `src/hooks/useAuthSession.test.ts`: `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03))
- `src/hooks/useConversationLive.test.tsx`: [ENV-13](04-sin-senal-y-envios.md#env-13)
- `src/hooks/useCostAnalytics.load.test.ts`: [PAN-05](12-panel-mapa-e-informes.md#pan-05)
- `src/hooks/useHHRR.test.ts`: [PER-11](02-personas-y-contratos.md#per-11), [PER-24](02-personas-y-contratos.md#per-24)
- `src/hooks/useLeave.test.ts`: [HOR-26](01-fichajes-y-horas.md#hor-26), [HOR-27](01-fichajes-y-horas.md#hor-27), [PRI-05](16-privacidad.md#pri-05)
- `src/hooks/useLogistics.test.ts`: [BIN-10](06-bins-y-transporte.md#bin-10), [BIN-18](06-bins-y-transporte.md#bin-18), [ENV-27](04-sin-senal-y-envios.md#env-27)
- `src/hooks/useLogisticsHealth.test.ts`: [BIN-11](06-bins-y-transporte.md#bin-11), [BIN-18](06-bins-y-transporte.md#bin-18)
- `src/hooks/useManagerActions.unlink-offline.test.ts`: [ENV-30](04-sin-senal-y-envios.md#env-30)
- `src/hooks/useManagerActions.unlink.test.ts`: [HOR-64](01-fichajes-y-horas.md#hor-64), [PER-06](02-personas-y-contratos.md#per-06)
- `src/hooks/useOfflineQueue.real.test.ts`: `80e0643b` ([CHA-14](11-chat-y-avisos.md#cha-14)), `54fff23b` ([PER-39](02-personas-y-contratos.md#per-39), [PER-40](02-personas-y-contratos.md#per-40)), `726505ee`
- `src/hooks/usePayroll.loadFailed.test.ts`: [NOM-25](03-nomina-y-precios.md#nom-25), [NOM-26](03-nomina-y-precios.md#nom-26)
- `src/hooks/useQC.photo-offline.test.ts`: [CAL-05](07-calidad.md#cal-05)
- `src/hooks/useQC.sending.test.ts`: [CAL-04](07-calidad.md#cal-04), [CAL-05](07-calidad.md#cal-05), [CAL-06](07-calidad.md#cal-06)
- `src/hooks/useQC.test.ts`: [CAL-04](07-calidad.md#cal-04), [CAL-10](07-calidad.md#cal-10)
- `src/hooks/useQcAlerts.loadFailed.test.tsx`: [CAL-02](07-calidad.md#cal-02), [ENV-27](04-sin-senal-y-envios.md#env-27)
- `src/hooks/useQcPhotoUrl.test.ts`: [CAL-12](07-calidad.md#cal-12), [CHA-30](11-chat-y-avisos.md#cha-30)
- `src/hooks/useRunnerData.bins.test.ts`: [BIN-13](06-bins-y-transporte.md#bin-13)
- `src/hooks/useRunnerData.test.ts`: [CUB-05](05-escaner-y-cubetas.md#cub-05), [CUB-06](05-escaner-y-cubetas.md#cub-06), [CUB-08](05-escaner-y-cubetas.md#cub-08)
- `src/hooks/useRunnerWarehouse.test.ts`: [BIN-10](06-bins-y-transporte.md#bin-10)
- `src/hooks/useScanRateLimit.real.test.ts`: [CUB-29](05-escaner-y-cubetas.md#cub-29)
- `src/hooks/useScrollLock.test.tsx`: [TXT-13](14-textos-e-idiomas.md#txt-13)
- `src/hooks/useSettings.save.test.ts`: [HUE-11](13-huertos-y-temporadas.md#hue-11), [NOM-34](03-nomina-y-precios.md#nom-34), [NOM-45](03-nomina-y-precios.md#nom-45), [PAN-56](12-panel-mapa-e-informes.md#pan-56), [PAN-58](12-panel-mapa-e-informes.md#pan-58), [PAN-59](12-panel-mapa-e-informes.md#pan-59)
- `src/hooks/useTheme.test.ts`: [TXT-14](14-textos-e-idiomas.md#txt-14)
- `src/hooks/useTodayPieceRate.test.ts`: [NOM-51](03-nomina-y-precios.md#nom-51), [NOM-53](03-nomina-y-precios.md#nom-53)
- `src/hooks/useWeeklyReport.calc.test.ts`: [PAN-35](12-panel-mapa-e-informes.md#pan-35)
- `src/hooks/useWeeklyReport.load.test.ts`: [PAN-31](12-panel-mapa-e-informes.md#pan-31), [PAN-33](12-panel-mapa-e-informes.md#pan-33), [PAN-34](12-panel-mapa-e-informes.md#pan-34), [PAN-36](12-panel-mapa-e-informes.md#pan-36)
- `src/hooks/useWeeklyReport.real.test.ts`: [PAN-32](12-panel-mapa-e-informes.md#pan-32)

## src/i18n

- `src/i18n/authErrorText.test.ts`: [TXT-24](14-textos-e-idiomas.md#txt-24)
- `src/i18n/check-i18n.test.ts`: [TXT-02](14-textos-e-idiomas.md#txt-02), [TXT-30](14-textos-e-idiomas.md#txt-30), [TXT-31](14-textos-e-idiomas.md#txt-31), [TXT-34](14-textos-e-idiomas.md#txt-34)
- `src/i18n/i18n-module.test.ts`: [TXT-30](14-textos-e-idiomas.md#txt-30)
- `src/i18n/i18n.test.tsx`: [TXT-40](14-textos-e-idiomas.md#txt-40)
- `src/i18n/meaning.test.ts`: [CHA-31](11-chat-y-avisos.md#cha-31), [ENV-24](04-sin-senal-y-envios.md#env-24), [PAN-06](12-panel-mapa-e-informes.md#pan-06), [TXT-31](14-textos-e-idiomas.md#txt-31), [TXT-33](14-textos-e-idiomas.md#txt-33), [TXT-34](14-textos-e-idiomas.md#txt-34), [TXT-43](14-textos-e-idiomas.md#txt-43), [TXT-44](14-textos-e-idiomas.md#txt-44), [TXT-45](14-textos-e-idiomas.md#txt-45), [TXT-47](14-textos-e-idiomas.md#txt-47)
- `src/i18n/ownWords.test.tsx`: [HUE-19](13-huertos-y-temporadas.md#hue-19), [TXT-38](14-textos-e-idiomas.md#txt-38)
- `src/i18n/privacyNotice.test.ts`: [PRI-07](16-privacidad.md#pri-07)
- `src/i18n/screens.language.test.tsx`: [TXT-19](14-textos-e-idiomas.md#txt-19)
- `src/i18n/serverErrorText.test.tsx`: [ENV-37](04-sin-senal-y-envios.md#env-37), [ENV-38](04-sin-senal-y-envios.md#env-38), [TXT-08](14-textos-e-idiomas.md#txt-08)
- `src/i18n/textsNameScreens.test.tsx`: [TXT-26](14-textos-e-idiomas.md#txt-26)
- `src/i18n/unknownNames.test.tsx`: [TXT-38](14-textos-e-idiomas.md#txt-38)

## src/integration

- `src/integration/auth-session-lifecycle.integration.test.tsx`: `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03))
- `src/integration/bucket-pipeline.integration.test.ts`: `a22cb736` ([CUB-05](05-escaner-y-cubetas.md#cub-05)), `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más)
- `src/integration/crew-compliance.integration.test.ts`: `b79ac127` ([HER-04](17-puesta-en-marcha.md#her-04)), `a22cb736` ([CUB-05](05-escaner-y-cubetas.md#cub-05)), `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más), `08ec28e1` ([PAN-54](12-panel-mapa-e-informes.md#pan-54))
- `src/integration/export-validation.integration.test.ts`: `e3bbad78`
- `src/integration/field-no-signal.integration.test.tsx`: [CUB-01](05-escaner-y-cubetas.md#cub-01), [ENV-06](04-sin-senal-y-envios.md#env-06), [ENV-13](04-sin-senal-y-envios.md#env-13), [HOR-01](01-fichajes-y-horas.md#hor-01), [HUE-01](13-huertos-y-temporadas.md#hue-01)
- `src/integration/intelligence.integration.test.ts`: `b79ac127` ([HER-04](17-puesta-en-marcha.md#her-04)), `a22cb736` ([CUB-05](05-escaner-y-cubetas.md#cub-05)), `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más)
- `src/integration/payroll-pipeline.integration.test.ts`: `88e777bd` ([HOR-43](01-fichajes-y-horas.md#hor-43), [NOM-09](03-nomina-y-precios.md#nom-09), [NOM-24](03-nomina-y-precios.md#nom-24), [NOM-25](03-nomina-y-precios.md#nom-25) y 2 más)
- `src/integration/queue-order-owner.integration.test.tsx`: [ENV-03](04-sin-senal-y-envios.md#env-03), [ENV-04](04-sin-senal-y-envios.md#env-04), [HOR-02](01-fichajes-y-horas.md#hor-02), [PER-01](02-personas-y-contratos.md#per-01)
- `src/integration/queue-same-record.integration.test.tsx`: [BIN-15](06-bins-y-transporte.md#bin-15), [BIN-17](06-bins-y-transporte.md#bin-17)
- `src/integration/registration-invitation.integration.test.tsx`: [CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [CTA-10](09-cuentas-e-invitaciones.md#cta-10)
- `src/integration/shared-phone-buckets.integration.test.ts`: [CUB-13](05-escaner-y-cubetas.md#cub-13), [ENV-31](04-sin-senal-y-envios.md#env-31), [ENV-36](04-sin-senal-y-envios.md#env-36)
- `src/integration/signout-unsent-work.integration.test.tsx`: [ENV-01](04-sin-senal-y-envios.md#env-01)
- `src/integration/sync-offline.integration.test.ts`: `a22cb736` ([CUB-05](05-escaner-y-cubetas.md#cub-05))

## src/pages

- `src/pages/Admin.test.tsx`: [CUB-24](05-escaner-y-cubetas.md#cub-24), [HOR-60](01-fichajes-y-horas.md#hor-60), [HOR-61](01-fichajes-y-horas.md#hor-61), [HOR-65](01-fichajes-y-horas.md#hor-65), [PAN-18](12-panel-mapa-e-informes.md#pan-18), [PAN-19](12-panel-mapa-e-informes.md#pan-19)
- `src/pages/HHRR.test.tsx`: [PER-11](02-personas-y-contratos.md#per-11), [PER-24](02-personas-y-contratos.md#per-24), [PER-37](02-personas-y-contratos.md#per-37), [PER-38](02-personas-y-contratos.md#per-38), [PER-50](02-personas-y-contratos.md#per-50), [TXT-17](14-textos-e-idiomas.md#txt-17)
- `src/pages/Login.test.tsx`: `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03))
- `src/pages/Manager.integration.test.tsx`: `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más)
- `src/pages/Manager.test.tsx`: [HOR-55](01-fichajes-y-horas.md#hor-55), [HOR-63](01-fichajes-y-horas.md#hor-63), [PAN-20](12-panel-mapa-e-informes.md#pan-20), [PAN-21](12-panel-mapa-e-informes.md#pan-21)
- `src/pages/OnboardingPage.test.tsx`: [CTA-14](09-cuentas-e-invitaciones.md#cta-14), [CTA-19](09-cuentas-e-invitaciones.md#cta-19)
- `src/pages/Payroll.loadFailed.test.tsx`: [NOM-25](03-nomina-y-precios.md#nom-25), [NOM-26](03-nomina-y-precios.md#nom-26)
- `src/pages/Payroll.test.tsx`: [NOM-54](03-nomina-y-precios.md#nom-54), [NOM-56](03-nomina-y-precios.md#nom-56), [PAN-06](12-panel-mapa-e-informes.md#pan-06), [TXT-17](14-textos-e-idiomas.md#txt-17)
- `src/pages/Payroll.weekReview.test.tsx`: [NOM-55](03-nomina-y-precios.md#nom-55), [NOM-57](03-nomina-y-precios.md#nom-57)
- `src/pages/QualityControl.loadFailed.test.tsx`: [CAL-02](07-calidad.md#cal-02), [ENV-27](04-sin-senal-y-envios.md#env-27), [HOR-52](01-fichajes-y-horas.md#hor-52)
- `src/pages/Runner.scan.test.tsx`: [CUB-05](05-escaner-y-cubetas.md#cub-05), [CUB-06](05-escaner-y-cubetas.md#cub-06), [CUB-07](05-escaner-y-cubetas.md#cub-07), [CUB-14](05-escaner-y-cubetas.md#cub-14), [CUB-15](05-escaner-y-cubetas.md#cub-15), [CUB-16](05-escaner-y-cubetas.md#cub-16), [CUB-18](05-escaner-y-cubetas.md#cub-18), [CUB-20](05-escaner-y-cubetas.md#cub-20), [CUB-26](05-escaner-y-cubetas.md#cub-26), [TXT-23](14-textos-e-idiomas.md#txt-23)
- `src/pages/Runner.test.tsx`: [ENV-17](04-sin-senal-y-envios.md#env-17)
- `src/pages/TeamLeader.timesheet.test.tsx`: [HOR-46](01-fichajes-y-horas.md#hor-46)
- `src/pages/navConfigs.test.ts`: `adb7d2ba` ([PAN-18](12-panel-mapa-e-informes.md#pan-18), [PAN-19](12-panel-mapa-e-informes.md#pan-19))

## src/pages/admin

- `src/pages/admin/AdminComplianceTab.test.tsx`: [PAN-18](12-panel-mapa-e-informes.md#pan-18), [PAN-19](12-panel-mapa-e-informes.md#pan-19)
- `src/pages/admin/AdminTimesheetsTab.test.tsx`: [HOR-19](01-fichajes-y-horas.md#hor-19), [HOR-60](01-fichajes-y-horas.md#hor-60), [HOR-61](01-fichajes-y-horas.md#hor-61), [NOM-57](03-nomina-y-precios.md#nom-57)
- `src/pages/admin/AdminUsersTab.test.tsx`: [CTA-15](09-cuentas-e-invitaciones.md#cta-15), [ENT-02](08-entrada-y-sesion.md#ent-02)

## src/repositories

- `src/repositories/admin.repository.test.ts`: [PAN-19](12-panel-mapa-e-informes.md#pan-19)
- `src/repositories/analytics-trends.repository.test.ts`: `fc0680dd` ([PAN-62](12-panel-mapa-e-informes.md#pan-62))
- `src/repositories/attendance.repository.test.ts`: [HOR-36](01-fichajes-y-horas.md#hor-36), [HOR-37](01-fichajes-y-horas.md#hor-37), [PER-23](02-personas-y-contratos.md#per-23)
- `src/repositories/audit.paging.test.ts`: [PAN-12](12-panel-mapa-e-informes.md#pan-12)
- `src/repositories/audit.repository.test.ts`: `307df049` ([PAN-12](12-panel-mapa-e-informes.md#pan-12), [PAN-13](12-panel-mapa-e-informes.md#pan-13), [PAN-14](12-panel-mapa-e-informes.md#pan-14), [PAN-15](12-panel-mapa-e-informes.md#pan-15) y 1 más)
- `src/repositories/auth-context.repository.test.ts`: `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03)), `96a80acd` ([PRI-10](16-privacidad.md#pri-10), [PRI-11](16-privacidad.md#pri-11))
- `src/repositories/auth-context.slowSignal.test.ts`: [ENT-03](08-entrada-y-sesion.md#ent-03), [ENT-04](08-entrada-y-sesion.md#ent-04), [ENT-20](08-entrada-y-sesion.md#ent-20)
- `src/repositories/batch-repos.test.ts`: [CTA-17](09-cuentas-e-invitaciones.md#cta-17)
- `src/repositories/bin.repository.test.ts`: [BIN-02](06-bins-y-transporte.md#bin-02)
- `src/repositories/contract.repository.test.ts`: [NOM-03](03-nomina-y-precios.md#nom-03), [PER-24](02-personas-y-contratos.md#per-24), [PER-34](02-personas-y-contratos.md#per-34), [PER-44](02-personas-y-contratos.md#per-44), [PER-45](02-personas-y-contratos.md#per-45)
- `src/repositories/day-closure.repository.test.ts`: [HOR-60](01-fichajes-y-horas.md#hor-60)
- `src/repositories/edge-functions.repository.test.ts`: [NOM-17](03-nomina-y-precios.md#nom-17)
- `src/repositories/hr-documents.repository.test.ts`: [PER-08](02-personas-y-contratos.md#per-08), [PER-09](02-personas-y-contratos.md#per-09), [PER-10](02-personas-y-contratos.md#per-10)
- `src/repositories/invitations.repository.test.ts`: `1506aa19` ([CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-09](09-cuentas-e-invitaciones.md#cta-09), [PRI-03](16-privacidad.md#pri-03))
- `src/repositories/leave.repository.test.ts`: [PER-44](02-personas-y-contratos.md#per-44), [PER-45](02-personas-y-contratos.md#per-45), [PER-46](02-personas-y-contratos.md#per-46), [PRI-05](16-privacidad.md#pri-05)
- `src/repositories/logistics.repository.test.ts`: [BIN-04](06-bins-y-transporte.md#bin-04), [BIN-05](06-bins-y-transporte.md#bin-05)
- `src/repositories/messaging.repository.test.ts`: [CHA-11](11-chat-y-avisos.md#cha-11), [CHA-16](11-chat-y-avisos.md#cha-16), [CHA-18](11-chat-y-avisos.md#cha-18)
- `src/repositories/moreThan1000.test.ts`: [BIN-01](06-bins-y-transporte.md#bin-01), [BIN-03](06-bins-y-transporte.md#bin-03), [PER-10](02-personas-y-contratos.md#per-10), [PER-12](02-personas-y-contratos.md#per-12)
- `src/repositories/payroll.repository.test.ts`: [NOM-09](03-nomina-y-precios.md#nom-09)
- `src/repositories/picker-crud.shiftPeople.test.ts`: [HOR-18](01-fichajes-y-horas.md#hor-18)
- `src/repositories/picker-history.repository.test.ts`: [HOR-37](01-fichajes-y-horas.md#hor-37)
- `src/repositories/piece-rates.repository.test.ts`: [NOM-29](03-nomina-y-precios.md#nom-29), [NOM-42](03-nomina-y-precios.md#nom-42)
- `src/repositories/rejected-scans.repository.test.ts`: [CUB-27](05-escaner-y-cubetas.md#cub-27), [CUB-28](05-escaner-y-cubetas.md#cub-28)
- `src/repositories/row-logistics.repository.test.ts`: `982a826d` ([BIN-02](06-bins-y-transporte.md#bin-02), [BIN-13](06-bins-y-transporte.md#bin-13), [BIN-14](06-bins-y-transporte.md#bin-14))
- `src/repositories/settings.repository.test.ts`: [PAN-58](12-panel-mapa-e-informes.md#pan-58)
- `src/repositories/storeSync.repository.test.ts`: `5c11ae09` ([NOM-36](03-nomina-y-precios.md#nom-36)), `6ad56192` ([ARR-13](15-arranque-y-android.md#arr-13), [BIN-16](06-bins-y-transporte.md#bin-16), [CHA-29](11-chat-y-avisos.md#cha-29), [ENV-30](04-sin-senal-y-envios.md#env-30) y 3 más)
- `src/repositories/user-service.repository.test.ts`: [PRI-06](16-privacidad.md#pri-06)
- `src/repositories/user.repository.test.ts`: [CHA-28](11-chat-y-avisos.md#cha-28), [PRI-06](16-privacidad.md#pri-06)

## src/services

- `src/services/account.service.test.ts`: [ENT-18](08-entrada-y-sesion.md#ent-18)
- `src/services/admin.service.test.ts`: `555d88c6` ([ENT-02](08-entrada-y-sesion.md#ent-02)), `adb7d2ba` ([PAN-18](12-panel-mapa-e-informes.md#pan-18), [PAN-19](12-panel-mapa-e-informes.md#pan-19)), `e6ebcbf0` ([NOM-56](03-nomina-y-precios.md#nom-56)), `df3573c3` ([CTA-15](09-cuentas-e-invitaciones.md#cta-15), [CTA-18](09-cuentas-e-invitaciones.md#cta-18), [PER-35](02-personas-y-contratos.md#per-35), [PRI-02](16-privacidad.md#pri-02) y 3 más)
- `src/services/analytics-trends.service.test.ts`: [NOM-06](03-nomina-y-precios.md#nom-06), [PAN-29](12-panel-mapa-e-informes.md#pan-29)
- `src/services/bin.service.test.ts`: `982a826d` ([BIN-02](06-bins-y-transporte.md#bin-02), [BIN-13](06-bins-y-transporte.md#bin-13), [BIN-14](06-bins-y-transporte.md#bin-14))
- `src/services/edgeFunctionWarmup.service.test.ts`: [ARR-13](15-arranque-y-android.md#arr-13)
- `src/services/fetchTimeout.test.ts`: [ENV-34](04-sin-senal-y-envios.md#env-34), [HOR-02](01-fichajes-y-horas.md#hor-02)
- `src/services/fraud-detection.service.test.ts`: [PAN-47](12-panel-mapa-e-informes.md#pan-47), [PAN-50](12-panel-mapa-e-informes.md#pan-50)
- `src/services/leave.service.test.ts`: [PER-23](02-personas-y-contratos.md#per-23)
- `src/services/logistics-fleet.test.ts`: [BIN-14](06-bins-y-transporte.md#bin-14), [BIN-19](06-bins-y-transporte.md#bin-19), [BIN-20](06-bins-y-transporte.md#bin-20)
- `src/services/message-outbox.attachments.test.ts`: [CHA-11](11-chat-y-avisos.md#cha-11), [CHA-13](11-chat-y-avisos.md#cha-13)
- `src/services/message-outbox.owner.test.ts`: [CHA-10](11-chat-y-avisos.md#cha-10)
- `src/services/message-outbox.service.test.ts`: [CHA-09](11-chat-y-avisos.md#cha-09), [CHA-11](11-chat-y-avisos.md#cha-11), [ENV-35](04-sin-senal-y-envios.md#env-35)
- `src/services/onboarding.service.test.ts`: `4fbbcffa` ([CTA-14](09-cuentas-e-invitaciones.md#cta-14), [CTA-19](09-cuentas-e-invitaciones.md#cta-19)), `a3680ec1` ([CTA-19](09-cuentas-e-invitaciones.md#cta-19))
- `src/services/photoCache.test.ts`: [CHA-30](11-chat-y-avisos.md#cha-30)
- `src/services/qc.service.test.ts`: [CAL-02](07-calidad.md#cal-02), [CAL-05](07-calidad.md#cal-05)
- `src/services/rollCall.offline.test.ts`: [HOR-02](01-fichajes-y-horas.md#hor-02), [HOR-64](01-fichajes-y-horas.md#hor-64)
- `src/services/rollCallGroups.test.ts`: [HOR-63](01-fichajes-y-horas.md#hor-63)
- `src/services/savedCopy.test.ts`: [ENV-27](04-sin-senal-y-envios.md#env-27)
- `src/services/sessionGate.test.ts`: [ENT-11](08-entrada-y-sesion.md#ent-11), [ENV-14](04-sin-senal-y-envios.md#env-14)
- `src/services/settings.service.test.ts`: [NOM-41](03-nomina-y-precios.md#nom-41), [TXT-32](14-textos-e-idiomas.md#txt-32)

## src/services/__tests__

- `src/services/__tests__/admin.service.test.ts`: `adb7d2ba` ([PAN-18](12-panel-mapa-e-informes.md#pan-18), [PAN-19](12-panel-mapa-e-informes.md#pan-19)), `df3573c3` ([CTA-15](09-cuentas-e-invitaciones.md#cta-15), [CTA-18](09-cuentas-e-invitaciones.md#cta-18), [PER-35](02-personas-y-contratos.md#per-35), [PRI-02](16-privacidad.md#pri-02) y 3 más)
- `src/services/__tests__/analytics-daily-report.test.ts`: [NOM-30](03-nomina-y-precios.md#nom-30), [PAN-04](12-panel-mapa-e-informes.md#pan-04), [TXT-30](14-textos-e-idiomas.md#txt-30)
- `src/services/__tests__/analytics-trends.service.test.ts`: [PAN-22](12-panel-mapa-e-informes.md#pan-22)
- `src/services/__tests__/analytics.deep.test.ts`: `1b2b50c1` ([NOM-01](03-nomina-y-precios.md#nom-01), [PAN-01](12-panel-mapa-e-informes.md#pan-01)), `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más), `1c39a270` ([ARR-02](15-arranque-y-android.md#arr-02), [NOM-38](03-nomina-y-precios.md#nom-38))
- `src/services/__tests__/analytics.service.test.ts`: [PAN-25](12-panel-mapa-e-informes.md#pan-25)
- `src/services/__tests__/attendance.service.test.ts`: `399ad252` ([CUB-01](05-escaner-y-cubetas.md#cub-01), [ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-03](04-sin-senal-y-envios.md#env-03), [ENV-04](04-sin-senal-y-envios.md#env-04) y 5 más), `5e62b68d` ([HOR-16](01-fichajes-y-horas.md#hor-16), [HOR-17](01-fichajes-y-horas.md#hor-17)), `e28ce70d` ([HOR-41](01-fichajes-y-horas.md#hor-41), [HOR-42](01-fichajes-y-horas.md#hor-42))
- `src/services/__tests__/attendance.shifts.test.ts`: [HOR-18](01-fichajes-y-horas.md#hor-18), [HOR-19](01-fichajes-y-horas.md#hor-19), [HOR-66](01-fichajes-y-horas.md#hor-66)
- `src/services/__tests__/bin.offline.test.ts`: [BIN-13](06-bins-y-transporte.md#bin-13), [BIN-14](06-bins-y-transporte.md#bin-14)
- `src/services/__tests__/bin.service.test.ts`: `982a826d` ([BIN-02](06-bins-y-transporte.md#bin-02), [BIN-13](06-bins-y-transporte.md#bin-13), [BIN-14](06-bins-y-transporte.md#bin-14))
- `src/services/__tests__/chaos/message-outbox.chaos.test.ts`: `9d7ae053` ([ENT-14](08-entrada-y-sesion.md#ent-14), [ENV-05](04-sin-senal-y-envios.md#env-05), [HUE-04](13-huertos-y-temporadas.md#hue-04))
- `src/services/__tests__/chaos/sync-queue.chaos.test.ts`: `3825832f` ([CHA-14](11-chat-y-avisos.md#cha-14), [ENV-04](04-sin-senal-y-envios.md#env-04), [PRI-13](16-privacidad.md#pri-13))
- `src/services/__tests__/csv-encoding.test.ts`: [NOM-02](03-nomina-y-precios.md#nom-02)
- `src/services/__tests__/data-export.service.test.ts`: [PER-15](02-personas-y-contratos.md#per-15)
- `src/services/__tests__/employment-agreement.service.test.ts`: [PER-15](02-personas-y-contratos.md#per-15)
- `src/services/__tests__/export.service.test.ts`: [NOM-09](03-nomina-y-precios.md#nom-09), [NOM-56](03-nomina-y-precios.md#nom-56)
- `src/services/__tests__/fraud-detection.service.test.ts`: `74658982` ([PAN-47](12-panel-mapa-e-informes.md#pan-47), [PAN-48](12-panel-mapa-e-informes.md#pan-48), [PAN-49](12-panel-mapa-e-informes.md#pan-49), [PAN-50](12-panel-mapa-e-informes.md#pan-50) y 1 más)
- `src/services/__tests__/harness-number.test.ts`: `399ad252` ([CUB-01](05-escaner-y-cubetas.md#cub-01), [ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-03](04-sin-senal-y-envios.md#env-03), [ENV-04](04-sin-senal-y-envios.md#env-04) y 5 más)
- `src/services/__tests__/hhrr.alerts.test.ts`: [PER-25](02-personas-y-contratos.md#per-25), [PER-43](02-personas-y-contratos.md#per-43), [PER-47](02-personas-y-contratos.md#per-47), [PER-48](02-personas-y-contratos.md#per-48)
- `src/services/__tests__/hhrr.e2e.test.ts`: [NOM-10](03-nomina-y-precios.md#nom-10), [NOM-11](03-nomina-y-precios.md#nom-11)
- `src/services/__tests__/hhrr.partial.test.ts`: [PER-24](02-personas-y-contratos.md#per-24)
- `src/services/__tests__/hhrr.service.test.ts`: [NOM-03](03-nomina-y-precios.md#nom-03), [PER-11](02-personas-y-contratos.md#per-11), [PER-30](02-personas-y-contratos.md#per-30)
- `src/services/__tests__/logistics-dept.service.test.ts`: [BIN-05](06-bins-y-transporte.md#bin-05), [BIN-21](06-bins-y-transporte.md#bin-21), [BIN-22](06-bins-y-transporte.md#bin-22)
- `src/services/__tests__/mpi-export.service.test.ts`: [NOM-01](03-nomina-y-precios.md#nom-01)
- `src/services/__tests__/native-scanner.service.test.ts`: [CUB-19](05-escaner-y-cubetas.md#cub-19)
- `src/services/__tests__/notification.alerts.test.ts`: [CHA-26](11-chat-y-avisos.md#cha-26)
- `src/services/__tests__/notification.push.test.ts`: [CHA-14](11-chat-y-avisos.md#cha-14)
- `src/services/__tests__/offline.service.test.ts`: `a22cb736` ([CUB-05](05-escaner-y-cubetas.md#cub-05))
- `src/services/__tests__/onboarding.service.test.ts`: [CTA-19](09-cuentas-e-invitaciones.md#cta-19)
- `src/services/__tests__/payroll.behaviour.test.ts`: [HOR-43](01-fichajes-y-horas.md#hor-43), [NOM-20](03-nomina-y-precios.md#nom-20), [NOM-27](03-nomina-y-precios.md#nom-27), [NOM-56](03-nomina-y-precios.md#nom-56)
- `src/services/__tests__/payroll.deep.test.ts`: `88e777bd` ([HOR-43](01-fichajes-y-horas.md#hor-43), [NOM-09](03-nomina-y-precios.md#nom-09), [NOM-24](03-nomina-y-precios.md#nom-24), [NOM-25](03-nomina-y-precios.md#nom-25) y 2 más)
- `src/services/__tests__/payroll.e2e.test.ts`: `88e777bd` ([HOR-43](01-fichajes-y-horas.md#hor-43), [NOM-09](03-nomina-y-precios.md#nom-09), [NOM-24](03-nomina-y-precios.md#nom-24), [NOM-25](03-nomina-y-precios.md#nom-25) y 2 más)
- `src/services/__tests__/payroll.service.test.ts`: `399ad252` ([CUB-01](05-escaner-y-cubetas.md#cub-01), [ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-03](04-sin-senal-y-envios.md#env-03), [ENV-04](04-sin-senal-y-envios.md#env-04) y 5 más), `88e777bd` ([HOR-43](01-fichajes-y-horas.md#hor-43), [NOM-09](03-nomina-y-precios.md#nom-09), [NOM-24](03-nomina-y-precios.md#nom-24), [NOM-25](03-nomina-y-precios.md#nom-25) y 2 más)
- `src/services/__tests__/pendingWork.service.test.ts`: [ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-02](04-sin-senal-y-envios.md#env-02), [ENV-15](04-sin-senal-y-envios.md#env-15), [ENV-17](04-sin-senal-y-envios.md#env-17)
- `src/services/__tests__/picker-history.e2e.test.ts`: `256ef7c2` ([NOM-12](03-nomina-y-precios.md#nom-12)), `96c9ff68` ([PER-18](02-personas-y-contratos.md#per-18), [PER-19](02-personas-y-contratos.md#per-19)), `fca17acf` ([NOM-12](03-nomina-y-precios.md#nom-12), [NOM-13](03-nomina-y-precios.md#nom-13), [NOM-31](03-nomina-y-precios.md#nom-31), [NOM-32](03-nomina-y-precios.md#nom-32) y 7 más), `b0bf1ecd` ([NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-10](03-nomina-y-precios.md#nom-10), [NOM-11](03-nomina-y-precios.md#nom-11) y 3 más)
- `src/services/__tests__/picker-history.prices.test.ts`: [HUE-19](13-huertos-y-temporadas.md#hue-19), [NOM-11](03-nomina-y-precios.md#nom-11), [NOM-12](03-nomina-y-precios.md#nom-12), [NOM-13](03-nomina-y-precios.md#nom-13), [PER-18](02-personas-y-contratos.md#per-18), [PER-28](02-personas-y-contratos.md#per-28)
- `src/services/__tests__/picker-history.service.test.ts`: [TXT-36](14-textos-e-idiomas.md#txt-36)
- `src/services/__tests__/picker.branches.test.ts`: `1ff2bd8c` ([PER-52](02-personas-y-contratos.md#per-52), [PRI-02](16-privacidad.md#pri-02), [TXT-11](14-textos-e-idiomas.md#txt-11))
- `src/services/__tests__/picker.service.test.ts`: `6a7000c6` ([PRI-01](16-privacidad.md#pri-01), [PRI-02](16-privacidad.md#pri-02), [PRI-03](16-privacidad.md#pri-03), [TXT-01](14-textos-e-idiomas.md#txt-01))
- `src/services/__tests__/predictions.service.test.ts`: [PAN-46](12-panel-mapa-e-informes.md#pan-46)
- `src/services/__tests__/push.service.test.ts`: [CHA-14](11-chat-y-avisos.md#cha-14)
- `src/services/__tests__/qc-inspection-time.test.ts`: [CAL-03](07-calidad.md#cal-03)
- `src/services/__tests__/qc.service.test.ts`: `fa657eb3`, `0a5478f1` ([CAL-04](07-calidad.md#cal-04), [CAL-05](07-calidad.md#cal-05), [CAL-06](07-calidad.md#cal-06))
- `src/services/__tests__/settings-bin.e2e.test.ts`: `982a826d` ([BIN-02](06-bins-y-transporte.md#bin-02), [BIN-13](06-bins-y-transporte.md#bin-13), [BIN-14](06-bins-y-transporte.md#bin-14))
- `src/services/__tests__/sync.behaviour.test.ts`: [ENV-19](04-sin-senal-y-envios.md#env-19), [ENV-20](04-sin-senal-y-envios.md#env-20), [ENV-35](04-sin-senal-y-envios.md#env-35)
- `src/services/__tests__/sync.service.test.ts`: `45e4d30a`
- `src/services/__tests__/taken-out-buckets.test.ts`: [NOM-52](03-nomina-y-precios.md#nom-52)
- `src/services/__tests__/user.e2e.test.ts`: [PER-04](02-personas-y-contratos.md#per-04)
- `src/services/__tests__/user.unlink.test.ts`: [ENV-29](04-sin-senal-y-envios.md#env-29), [HOR-05](01-fichajes-y-horas.md#hor-05), [HOR-06](01-fichajes-y-horas.md#hor-06), [PER-39](02-personas-y-contratos.md#per-39)

## src/services/gateway

- `src/services/gateway/classifyGatewayError.test.ts`: [ENV-38](04-sin-senal-y-envios.md#env-38)

## src/services/harvestMetrics

- `src/services/harvestMetrics/buckets.test.ts`: [PAN-24](12-panel-mapa-e-informes.md#pan-24), [PAN-25](12-panel-mapa-e-informes.md#pan-25)
- `src/services/harvestMetrics/generatedDay.test.ts`: `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más)
- `src/services/harvestMetrics/pay.behaviour.test.ts`: [NOM-05](03-nomina-y-precios.md#nom-05)
- `src/services/harvestMetrics/pay.late-buckets.test.ts`: [NOM-48](03-nomina-y-precios.md#nom-48)
- `src/services/harvestMetrics/pay.min-wage-dates.test.ts`: [NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [PER-30](02-personas-y-contratos.md#per-30), [PER-33](02-personas-y-contratos.md#per-33)
- `src/services/harvestMetrics/perPicker.test.ts`: [NOM-51](03-nomina-y-precios.md#nom-51)
- `src/services/harvestMetrics/perTeam.test.ts`: `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más)
- `src/services/harvestMetrics/round2.test.ts`: [NOM-14](03-nomina-y-precios.md#nom-14)
- `src/services/harvestMetrics/rowTeams.test.ts`: [CUB-26](05-escaner-y-cubetas.md#cub-26)

## src/services/hhrr

- `src/services/hhrr/hrLogic.test.ts`: [NOM-56](03-nomina-y-precios.md#nom-56)

## src/services/logisticsMetrics

- `src/services/logisticsMetrics/backlog.test.ts`: [BIN-11](06-bins-y-transporte.md#bin-11)
- `src/services/logisticsMetrics/cycleTime.test.ts`: `fbe6269d` ([BIN-03](06-bins-y-transporte.md#bin-03), [BIN-04](06-bins-y-transporte.md#bin-04), [BIN-05](06-bins-y-transporte.md#bin-05), [BIN-06](06-bins-y-transporte.md#bin-06) y 4 más)
- `src/services/logisticsMetrics/health.test.ts`: [BIN-11](06-bins-y-transporte.md#bin-11)

## src/services/payroll

- `src/services/payroll/timesheetLogic.test.ts`: [HOR-16](01-fichajes-y-horas.md#hor-16)

## src/services/sync-processors

- `src/services/sync-processors/attendance.processor.test.ts`: `399ad252` ([CUB-01](05-escaner-y-cubetas.md#cub-01), [ENV-01](04-sin-senal-y-envios.md#env-01), [ENV-03](04-sin-senal-y-envios.md#env-03), [ENV-04](04-sin-senal-y-envios.md#env-04) y 5 más), `6ad56192` ([ARR-13](15-arranque-y-android.md#arr-13), [BIN-16](06-bins-y-transporte.md#bin-16), [CHA-29](11-chat-y-avisos.md#cha-29), [ENV-30](04-sin-senal-y-envios.md#env-30) y 3 más)
- `src/services/sync-processors/bin.processor.test.ts`: [BIN-02](06-bins-y-transporte.md#bin-02), [BIN-14](06-bins-y-transporte.md#bin-14)
- `src/services/sync-processors/picker.processor.test.ts`: [PER-01](02-personas-y-contratos.md#per-01)
- `src/services/sync-processors/transport.processor.test.ts`: [BIN-08](06-bins-y-transporte.md#bin-08), [BIN-16](06-bins-y-transporte.md#bin-16)
- `src/services/sync-processors/unlink.processor.test.ts`: `54fff23b` ([PER-39](02-personas-y-contratos.md#per-39), [PER-40](02-personas-y-contratos.md#per-40))

## src/services/sync-queue

- `src/services/sync-queue/queue2fa.test.ts`: [ENV-08](04-sin-senal-y-envios.md#env-08)
- `src/services/sync-queue/queueOwner.test.ts`: `5561c9cf`
- `src/services/sync-queue/queueStore.test.ts`: `5561c9cf`
- `src/services/sync-queue/retryFailed.test.ts`: [ENV-12](04-sin-senal-y-envios.md#env-12), [ENV-35](04-sin-senal-y-envios.md#env-35)
- `src/services/sync-queue/schemasReady.test.ts`: [ENV-25](04-sin-senal-y-envios.md#env-25)
- `src/services/sync-queue/sendLane.test.ts`: [ENV-19](04-sin-senal-y-envios.md#env-19), [ENV-35](04-sin-senal-y-envios.md#env-35)
- `src/services/sync-queue/sync-queue.test.ts`: `06271e0a`

## src/stores

- `src/stores/batchScan.test.ts`: [CUB-05](05-escaner-y-cubetas.md#cub-05)
- `src/stores/contractRates.test.ts`: [NOM-30](03-nomina-y-precios.md#nom-30), [PAN-05](12-panel-mapa-e-informes.md#pan-05)
- `src/stores/liveRecalculation.test.ts`: [CUB-21](05-escaner-y-cubetas.md#cub-21), [PAN-03](12-panel-mapa-e-informes.md#pan-03)
- `src/stores/newDay.test.ts`: [HOR-29](01-fichajes-y-horas.md#hor-29), [PAN-07](12-panel-mapa-e-informes.md#pan-07), [PAN-08](12-panel-mapa-e-informes.md#pan-08)
- `src/stores/persistStorage.test.ts`: [PAN-03](12-panel-mapa-e-informes.md#pan-03)
- `src/stores/readStatus.test.ts`: [NOM-36](03-nomina-y-precios.md#nom-36), [PAN-11](12-panel-mapa-e-informes.md#pan-11), [PAN-20](12-panel-mapa-e-informes.md#pan-20)
- `src/stores/recalculation.parity.test.ts`: [PAN-03](12-panel-mapa-e-informes.md#pan-03)
- `src/stores/retryRefusedScans.test.ts`: [ENV-33](04-sin-senal-y-envios.md#env-33)
- `src/stores/safeStorage.test.ts`: [ENV-09](04-sin-senal-y-envios.md#env-09)
- `src/stores/storeSync.bins.test.ts`: `5a9e5ee0` ([PAN-16](12-panel-mapa-e-informes.md#pan-16))
- `src/stores/storeSync.bucketCorrections.test.ts`: [CUB-10](05-escaner-y-cubetas.md#cub-10)
- `src/stores/storeSync.liveComms.test.ts`: `b0bf1ecd` ([NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-10](03-nomina-y-precios.md#nom-10), [NOM-11](03-nomina-y-precios.md#nom-11) y 3 más)
- `src/stores/storeSync.liveGap.test.ts`: [ENV-26](04-sin-senal-y-envios.md#env-26), [HOR-56](01-fichajes-y-horas.md#hor-56), [NOM-37](03-nomina-y-precios.md#nom-37), [PAN-09](12-panel-mapa-e-informes.md#pan-09)
- `src/stores/storeSync.loadState.test.ts`: [CUB-26](05-escaner-y-cubetas.md#cub-26), [ENV-28](04-sin-senal-y-envios.md#env-28), [HOR-52](01-fichajes-y-horas.md#hor-52), [PAN-10](12-panel-mapa-e-informes.md#pan-10), [PAN-16](12-panel-mapa-e-informes.md#pan-16)
- `src/stores/storeSync.paging.test.ts`: [CUB-09](05-escaner-y-cubetas.md#cub-09), [PER-16](02-personas-y-contratos.md#per-16)
- `src/stores/storeSync.presence.test.ts`: [CUB-26](05-escaner-y-cubetas.md#cub-26), [PER-37](02-personas-y-contratos.md#per-37)

## src/stores/slices

- `src/stores/slices/crewSlice.real.test.ts`: [PER-29](02-personas-y-contratos.md#per-29), [PRI-14](16-privacidad.md#pri-14)
- `src/stores/slices/orchardMapSlice.lateAnswer.test.ts`: [HUE-16](13-huertos-y-temporadas.md#hue-16)

## src/test

- `src/test/authBackend.ts`: `5c8aef49` ([CHA-10](11-chat-y-avisos.md#cha-10), [ENT-05](08-entrada-y-sesion.md#ent-05), [ENT-06](08-entrada-y-sesion.md#ent-06))
- `src/test/fakePhotos.ts`: `9f3b7c15` ([CAL-12](07-calidad.md#cal-12), [CHA-20](11-chat-y-avisos.md#cha-20), [CHA-30](11-chat-y-avisos.md#cha-30))
- `src/test/fakeTables.ts`: `54fff23b` ([PER-39](02-personas-y-contratos.md#per-39), [PER-40](02-personas-y-contratos.md#per-40)), `190f623b` ([PER-10](02-personas-y-contratos.md#per-10), [PER-12](02-personas-y-contratos.md#per-12), [PER-24](02-personas-y-contratos.md#per-24), [PER-25](02-personas-y-contratos.md#per-25) y 7 más), `fc0680dd` ([PAN-62](12-panel-mapa-e-informes.md#pan-62))
- `src/test/fixedClock.ts`: `b79ac127` ([HER-04](17-puesta-en-marcha.md#her-04))
- `src/test/harvestDay.ts`: `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más)
- `src/test/visibleTexts.ts`: `1ff2bd8c` ([PER-52](02-personas-y-contratos.md#per-52), [PRI-02](16-privacidad.md#pri-02), [TXT-11](14-textos-e-idiomas.md#txt-11))

## src/test/edge

- `src/test/edge/api-v1.payroll.test.ts`: [HOR-37](01-fichajes-y-horas.md#hor-37), [NOM-21](03-nomina-y-precios.md#nom-21), [NOM-52](03-nomina-y-precios.md#nom-52)
- `src/test/edge/cors.test.ts`: [ARR-11](15-arranque-y-android.md#arr-11)
- `src/test/edge/detect-anomalies.peers.test.ts`: [PAN-50](12-panel-mapa-e-informes.md#pan-50), [PAN-51](12-panel-mapa-e-informes.md#pan-51)
- `src/test/edge/fakeEdgeDb.ts`: `8d5070b3` ([HOR-16](01-fichajes-y-horas.md#hor-16), [HOR-17](01-fichajes-y-horas.md#hor-17)), `4baac86f` ([NOM-21](03-nomina-y-precios.md#nom-21)), `74658982` ([PAN-47](12-panel-mapa-e-informes.md#pan-47), [PAN-48](12-panel-mapa-e-informes.md#pan-48), [PAN-49](12-panel-mapa-e-informes.md#pan-49), [PAN-50](12-panel-mapa-e-informes.md#pan-50) y 1 más), `67eb38f9` ([HOR-15](01-fichajes-y-horas.md#hor-15), [HOR-18](01-fichajes-y-horas.md#hor-18), [HOR-19](01-fichajes-y-horas.md#hor-19), [HOR-37](01-fichajes-y-horas.md#hor-37) y 1 más)
- `src/test/edge/manage-admin.reset-2fa.test.ts`: [ENT-02](08-entrada-y-sesion.md#ent-02)
- `src/test/edge/manage-attendance.breaks.test.ts`: [HOR-16](01-fichajes-y-horas.md#hor-16), [HOR-17](01-fichajes-y-horas.md#hor-17)
- `src/test/edge/manage-attendance.shifts.test.ts`: [HOR-18](01-fichajes-y-horas.md#hor-18), [HOR-19](01-fichajes-y-horas.md#hor-19), [HOR-59](01-fichajes-y-horas.md#hor-59)
- `src/test/edge/provision-orchard.test.ts`: [CTA-13](09-cuentas-e-invitaciones.md#cta-13), [CTA-14](09-cuentas-e-invitaciones.md#cta-14)

## src/test/payroll-reference

- `src/test/payroll-reference/edge-payroll.regressions.test.ts`: [NOM-03](03-nomina-y-precios.md#nom-03), [NOM-04](03-nomina-y-precios.md#nom-04), [NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-08](03-nomina-y-precios.md#nom-08), [NOM-50](03-nomina-y-precios.md#nom-50), [NOM-55](03-nomina-y-precios.md#nom-55)
- `src/test/payroll-reference/edge-payroll.summary.test.ts`: [NOM-56](03-nomina-y-precios.md#nom-56)
- `src/test/payroll-reference/fakeSupabase.ts`: `d35004b4` ([NOM-03](03-nomina-y-precios.md#nom-03), [NOM-04](03-nomina-y-precios.md#nom-04), [NOM-08](03-nomina-y-precios.md#nom-08)), `aef66cf9` ([BDD-05](10-permisos-y-servidor.md#bdd-05), [NOM-22](03-nomina-y-precios.md#nom-22))
- `src/test/payroll-reference/payroll.differential.test.ts`: `d35004b4` ([NOM-03](03-nomina-y-precios.md#nom-03), [NOM-04](03-nomina-y-precios.md#nom-04), [NOM-08](03-nomina-y-precios.md#nom-08)), `a3a6ee25` ([NOM-09](03-nomina-y-precios.md#nom-09)), `978a0f53` ([NOM-03](03-nomina-y-precios.md#nom-03)), `e6ebcbf0` ([NOM-56](03-nomina-y-precios.md#nom-56))
- `src/test/payroll-reference/reference.ts`: `d35004b4` ([NOM-03](03-nomina-y-precios.md#nom-03), [NOM-04](03-nomina-y-precios.md#nom-04), [NOM-08](03-nomina-y-precios.md#nom-08)), `3183488f` ([NOM-05](03-nomina-y-precios.md#nom-05)), `c5fd4d15` ([NOM-46](03-nomina-y-precios.md#nom-46))

## src/utils

- `src/utils/appUpdate.test.ts`: [ARR-08](15-arranque-y-android.md#arr-08)
- `src/utils/binId.test.ts`: [BIN-14](06-bins-y-transporte.md#bin-14)
- `src/utils/csvParser.deep.test.ts`: `1ff2bd8c` ([PER-52](02-personas-y-contratos.md#per-52), [PRI-02](16-privacidad.md#pri-02), [TXT-11](14-textos-e-idiomas.md#txt-11))
- `src/utils/csvParser.test.ts`: `1ff2bd8c` ([PER-52](02-personas-y-contratos.md#per-52), [PRI-02](16-privacidad.md#pri-02), [TXT-11](14-textos-e-idiomas.md#txt-11))
- `src/utils/escape.test.ts`: [NOM-01](03-nomina-y-precios.md#nom-01), [PAN-01](12-panel-mapa-e-informes.md#pan-01)
- `src/utils/liveAgain.test.ts`: [ENV-13](04-sin-senal-y-envios.md#env-13), [PAN-09](12-panel-mapa-e-informes.md#pan-09)
- `src/utils/money.test.ts`: [NOM-40](03-nomina-y-precios.md#nom-40)
- `src/utils/notificationOpen.test.ts`: [CHA-25](11-chat-y-avisos.md#cha-25)
- `src/utils/nzFormat.test.ts`: [TXT-19](14-textos-e-idiomas.md#txt-19)
- `src/utils/nzst.formatters.test.ts`: [PAN-02](12-panel-mapa-e-informes.md#pan-02)
- `src/utils/piiScrub.test.ts`: [PRI-03](16-privacidad.md#pri-03)
- `src/utils/pressable.test.tsx`: `e4d5624c` ([TXT-22](14-textos-e-idiomas.md#txt-22))
- `src/utils/saveFile.test.ts`: [NOM-38](03-nomina-y-precios.md#nom-38)
- `src/utils/searchText.test.ts`: [CTA-17](09-cuentas-e-invitaciones.md#cta-17), [TXT-21](14-textos-e-idiomas.md#txt-21)
- `src/utils/storageFallback.test.ts`: [ARR-10](15-arranque-y-android.md#arr-10)
- `src/utils/weeklyReportCharts.branches.test.ts`: `b8f35391` ([PAN-30](12-panel-mapa-e-informes.md#pan-30), [PAN-31](12-panel-mapa-e-informes.md#pan-31), [PAN-32](12-panel-mapa-e-informes.md#pan-32), [PAN-33](12-panel-mapa-e-informes.md#pan-33) y 10 más)
- `src/utils/weeklyReportCharts.deep.test.ts`: `b8f35391` ([PAN-30](12-panel-mapa-e-informes.md#pan-30), [PAN-31](12-panel-mapa-e-informes.md#pan-31), [PAN-32](12-panel-mapa-e-informes.md#pan-32), [PAN-33](12-panel-mapa-e-informes.md#pan-33) y 10 más)
- `src/utils/weeklyReportCharts.test.ts`: [PAN-37](12-panel-mapa-e-informes.md#pan-37), [PAN-38](12-panel-mapa-e-informes.md#pan-38), [PAN-39](12-panel-mapa-e-informes.md#pan-39)
- `src/utils/weeklyReportExport.test.ts`: [NOM-01](03-nomina-y-precios.md#nom-01), [NOM-56](03-nomina-y-precios.md#nom-56), [PAN-01](12-panel-mapa-e-informes.md#pan-01), [PAN-06](12-panel-mapa-e-informes.md#pan-06), [PAN-32](12-panel-mapa-e-informes.md#pan-32), [PAN-37](12-panel-mapa-e-informes.md#pan-37), [PAN-38](12-panel-mapa-e-informes.md#pan-38), [PAN-39](12-panel-mapa-e-informes.md#pan-39), [PAN-40](12-panel-mapa-e-informes.md#pan-40), [PAN-41](12-panel-mapa-e-informes.md#pan-41), [PAN-42](12-panel-mapa-e-informes.md#pan-42), [PAN-43](12-panel-mapa-e-informes.md#pan-43), [TXT-30](14-textos-e-idiomas.md#txt-30)
- `src/utils/weeklyReportSections.test.ts`: [NOM-56](03-nomina-y-precios.md#nom-56), [PAN-32](12-panel-mapa-e-informes.md#pan-32)

## supabase/functions/_shared

- `supabase/functions/_shared/attendance-shifts.test.ts`: [BDD-07](10-permisos-y-servidor.md#bdd-07), [HOR-07](01-fichajes-y-horas.md#hor-07), [HOR-08](01-fichajes-y-horas.md#hor-08), [HOR-09](01-fichajes-y-horas.md#hor-09), [HOR-10](01-fichajes-y-horas.md#hor-10), [HOR-11](01-fichajes-y-horas.md#hor-11), [HOR-12](01-fichajes-y-horas.md#hor-12), [HOR-13](01-fichajes-y-horas.md#hor-13), [HOR-14](01-fichajes-y-horas.md#hor-14), [HOR-15](01-fichajes-y-horas.md#hor-15)
- `supabase/functions/_shared/correction-times.test.ts`: [HOR-40](01-fichajes-y-horas.md#hor-40), [HOR-41](01-fichajes-y-horas.md#hor-41)
- `supabase/functions/_shared/installation.test.ts`: [CTA-05](09-cuentas-e-invitaciones.md#cta-05), [CTA-06](09-cuentas-e-invitaciones.md#cta-06)
- `supabase/functions/_shared/min-wage.test.ts`: [BDD-10](10-permisos-y-servidor.md#bdd-10), [NOM-08](03-nomina-y-precios.md#nom-08)
- `supabase/functions/_shared/payroll-errors.test.ts`: [ENV-07](04-sin-senal-y-envios.md#env-07)
- `supabase/functions/_shared/payroll-paging.test.ts`: [NOM-22](03-nomina-y-precios.md#nom-22)
- `supabase/functions/_shared/push-outbox.test.ts`: [BDD-04](10-permisos-y-servidor.md#bdd-04), [BIN-23](06-bins-y-transporte.md#bin-23), [CHA-03](11-chat-y-avisos.md#cha-03), [TXT-31](14-textos-e-idiomas.md#txt-31)
- `supabase/functions/_shared/security_schema_test.ts`: [HOR-17](01-fichajes-y-horas.md#hor-17)
- `supabase/functions/_shared/web-push.test.ts`: [BDD-04](10-permisos-y-servidor.md#bdd-04), [CHA-03](11-chat-y-avisos.md#cha-03)

## supabase/functions/tests

- `supabase/functions/tests/_helpers.ts`: `d64a8661` ([CUB-02](05-escaner-y-cubetas.md#cub-02), [CUB-03](05-escaner-y-cubetas.md#cub-03)), `7f10935a` ([NOM-17](03-nomina-y-precios.md#nom-17), [NOM-54](03-nomina-y-precios.md#nom-54))
- `supabase/functions/tests/attendance_offline_test.ts`: [HOR-14](01-fichajes-y-horas.md#hor-14)
- `supabase/functions/tests/attendance_rotation_test.ts`: [HOR-07](01-fichajes-y-horas.md#hor-07), [HOR-08](01-fichajes-y-horas.md#hor-08), [HOR-09](01-fichajes-y-horas.md#hor-09), [HOR-10](01-fichajes-y-horas.md#hor-10), [HOR-11](01-fichajes-y-horas.md#hor-11), [HOR-12](01-fichajes-y-horas.md#hor-12)
- `supabase/functions/tests/attendance_test.ts`: [HOR-38](01-fichajes-y-horas.md#hor-38), [HOR-39](01-fichajes-y-horas.md#hor-39), [HOR-40](01-fichajes-y-horas.md#hor-40), [HOR-41](01-fichajes-y-horas.md#hor-41)
- `supabase/functions/tests/calculate_payroll_test.ts`: [NOM-23](03-nomina-y-precios.md#nom-23)
- `supabase/functions/tests/close_pay_week_race_test.ts`: [NOM-17](03-nomina-y-precios.md#nom-17), [NOM-18](03-nomina-y-precios.md#nom-18)
- `supabase/functions/tests/close_pay_week_test.ts`: [NOM-54](03-nomina-y-precios.md#nom-54)
- `supabase/functions/tests/insights_test.ts`: [BDD-05](10-permisos-y-servidor.md#bdd-05), [BDD-10](10-permisos-y-servidor.md#bdd-10)
- `supabase/functions/tests/manage_admin_test.ts`: [ENT-02](08-entrada-y-sesion.md#ent-02)
- `supabase/functions/tests/record_bucket_test.ts`: [BDD-08](10-permisos-y-servidor.md#bdd-08), [CAL-01](07-calidad.md#cal-01), [CUB-22](05-escaner-y-cubetas.md#cub-22), [CUB-23](05-escaner-y-cubetas.md#cub-23), [ENV-32](04-sin-senal-y-envios.md#env-32), [PER-38](02-personas-y-contratos.md#per-38)
- `supabase/functions/tests/send_push_test.ts`: [BDD-04](10-permisos-y-servidor.md#bdd-04)
- `supabase/functions/tests/submit_audit_log_test.ts`: [BDD-09](10-permisos-y-servidor.md#bdd-09)
- `supabase/functions/tests/unavailable_test.ts`: [BDD-08](10-permisos-y-servidor.md#bdd-08), [ENV-07](04-sin-senal-y-envios.md#env-07)

## supabase/tests/security

- `supabase/tests/security/00_harness.sql`: `b5479c7a` ([CTA-02](09-cuentas-e-invitaciones.md#cta-02), [CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [HER-05](17-puesta-en-marcha.md#her-05)), `5bd100d9` ([CTA-10](09-cuentas-e-invitaciones.md#cta-10))
- `supabase/tests/security/01_catalog.sql`: `b5479c7a` ([CTA-02](09-cuentas-e-invitaciones.md#cta-02), [CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [HER-05](17-puesta-en-marcha.md#her-05))
- `supabase/tests/security/10_pay_data.sql`: `d5e64642` ([HOR-03](01-fichajes-y-horas.md#hor-03), [HOR-04](01-fichajes-y-horas.md#hor-04), [HOR-05](01-fichajes-y-horas.md#hor-05)), `6a9844dd` ([BDD-12](10-permisos-y-servidor.md#bdd-12), [CUB-10](05-escaner-y-cubetas.md#cub-10), [CUB-24](05-escaner-y-cubetas.md#cub-24))
- `supabase/tests/security/20_people.sql`: `b5479c7a` ([CTA-02](09-cuentas-e-invitaciones.md#cta-02), [CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [HER-05](17-puesta-en-marcha.md#her-05))
- `supabase/tests/security/25_picker_teams.sql`: [PER-03](02-personas-y-contratos.md#per-03)
- `supabase/tests/security/30_messaging.sql`: [CHA-02](11-chat-y-avisos.md#cha-02)
- `supabase/tests/security/40_audit_auth.sql`: [BDD-01](10-permisos-y-servidor.md#bdd-01), [BDD-02](10-permisos-y-servidor.md#bdd-02)
- `supabase/tests/security/50_operations.sql`: [HUE-03](13-huertos-y-temporadas.md#hue-03)
- `supabase/tests/security/70_mfa.sql`: [ENT-01](08-entrada-y-sesion.md#ent-01)
- `supabase/tests/security/91_deactivated_lockout.sql`: `8320de07`
- `supabase/tests/security/96_closed_day_attendance.sql`: [HOR-61](01-fichajes-y-horas.md#hor-61)
- `supabase/tests/security/97_invitations.sql`: [CTA-04](09-cuentas-e-invitaciones.md#cta-04)
- `supabase/tests/security/98_push_outbox.sql`: [BDD-04](10-permisos-y-servidor.md#bdd-04), [BIN-12](06-bins-y-transporte.md#bin-12)
- `supabase/tests/security/99_admin_accounts.sql`: [CTA-01](09-cuentas-e-invitaciones.md#cta-01), [CTA-02](09-cuentas-e-invitaciones.md#cta-02), [CTA-03](09-cuentas-e-invitaciones.md#cta-03)
- `supabase/tests/security/99_archived_people_attendance.sql`: [HOR-07](01-fichajes-y-horas.md#hor-07), [HOR-22](01-fichajes-y-horas.md#hor-22)
- `supabase/tests/security/99_attendance_buckets_own_orchard.sql`: `b79ac127` ([HER-04](17-puesta-en-marcha.md#her-04))
- `supabase/tests/security/99_attendance_rotation.sql`: [BDD-07](10-permisos-y-servidor.md#bdd-07), [HOR-09](01-fichajes-y-horas.md#hor-09)
- `supabase/tests/security/99_attendance_signatures.sql`: [HOR-03](01-fichajes-y-horas.md#hor-03), [HOR-04](01-fichajes-y-horas.md#hor-04), [HOR-05](01-fichajes-y-horas.md#hor-05), [HOR-23](01-fichajes-y-horas.md#hor-23), [HOR-24](01-fichajes-y-horas.md#hor-24)
- `supabase/tests/security/99_badges_ignore_case.sql`: [PER-29](02-personas-y-contratos.md#per-29)
- `supabase/tests/security/99_bin_state_time.sql`: [BIN-02](06-bins-y-transporte.md#bin-02), [BIN-13](06-bins-y-transporte.md#bin-13)
- `supabase/tests/security/99_bucket_corrections.sql`: [BDD-12](10-permisos-y-servidor.md#bdd-12), [CUB-10](05-escaner-y-cubetas.md#cub-10), [CUB-24](05-escaner-y-cubetas.md#cub-24)
- `supabase/tests/security/99_bucket_uploader.sql`: [CUB-02](05-escaner-y-cubetas.md#cub-02), [CUB-03](05-escaner-y-cubetas.md#cub-03)
- `supabase/tests/security/99_buckets_already_picked.sql`: [HUE-14](13-huertos-y-temporadas.md#hue-14), [NOM-44](03-nomina-y-precios.md#nom-44)
- `supabase/tests/security/99_day_closure_guard.sql`: [BDD-03](10-permisos-y-servidor.md#bdd-03)
- `supabase/tests/security/99_deletes_and_no_orchard.sql`: [BDD-06](10-permisos-y-servidor.md#bdd-06), [BDD-07](10-permisos-y-servidor.md#bdd-07), [HOR-25](01-fichajes-y-horas.md#hor-25), [PER-02](02-personas-y-contratos.md#per-02)
- `supabase/tests/security/99_invitation_links.sql`: [CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [CTA-10](09-cuentas-e-invitaciones.md#cta-10)
- `supabase/tests/security/99_money_limits_min_wage.sql`: [BDD-11](10-permisos-y-servidor.md#bdd-11), [NOM-41](03-nomina-y-precios.md#nom-41), [NOM-45](03-nomina-y-precios.md#nom-45)
- `supabase/tests/security/99_past_pay_rates.sql`: [NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-47](03-nomina-y-precios.md#nom-47)
- `supabase/tests/security/99_pay_week_closing.sql`: [NOM-16](03-nomina-y-precios.md#nom-16), [NOM-17](03-nomina-y-precios.md#nom-17)
- `supabase/tests/security/99_pay_week_history.sql`: [NOM-54](03-nomina-y-precios.md#nom-54)
- `supabase/tests/security/99_people_move_and_unlink.sql`: [HUE-17](13-huertos-y-temporadas.md#hue-17), [PER-36](02-personas-y-contratos.md#per-36), [PER-39](02-personas-y-contratos.md#per-39)
- `supabase/tests/security/99_qc_inspected_at.sql`: [CAL-03](07-calidad.md#cal-03)
- `supabase/tests/security/99_released_badges.sql`: [CUB-23](05-escaner-y-cubetas.md#cub-23), [PER-37](02-personas-y-contratos.md#per-37), [PER-38](02-personas-y-contratos.md#per-38)
- `supabase/tests/security/99_reopen_day.sql`: [BDD-03](10-permisos-y-servidor.md#bdd-03), [HOR-60](01-fichajes-y-horas.md#hor-60)
- `supabase/tests/security/99_reset_2fa.sql`: [ENT-02](08-entrada-y-sesion.md#ent-02)
- `supabase/tests/security/99_rls_gaps_fase2.sql`: `ecc18099` ([BDD-04](10-permisos-y-servidor.md#bdd-04))
- `supabase/tests/security/99_rls_matrix.sql`: `59d97a4e` ([BDD-03](10-permisos-y-servidor.md#bdd-03)), `ecc18099` ([BDD-04](10-permisos-y-servidor.md#bdd-04)), `cce9b50b` ([NOM-16](03-nomina-y-precios.md#nom-16), [NOM-17](03-nomina-y-precios.md#nom-17)), `d2b524b2` ([BDD-06](10-permisos-y-servidor.md#bdd-06), [HOR-07](01-fichajes-y-horas.md#hor-07), [HOR-25](01-fichajes-y-horas.md#hor-25), [PER-02](02-personas-y-contratos.md#per-02) y 2 más), `b5479c7a` ([CTA-02](09-cuentas-e-invitaciones.md#cta-02), [CTA-07](09-cuentas-e-invitaciones.md#cta-07), [CTA-08](09-cuentas-e-invitaciones.md#cta-08), [HER-05](17-puesta-en-marcha.md#her-05)), `967b95a1` ([BDD-11](10-permisos-y-servidor.md#bdd-11), [NOM-06](03-nomina-y-precios.md#nom-06), [NOM-07](03-nomina-y-precios.md#nom-07), [NOM-47](03-nomina-y-precios.md#nom-47)), `6a9844dd` ([BDD-12](10-permisos-y-servidor.md#bdd-12), [CUB-10](05-escaner-y-cubetas.md#cub-10), [CUB-24](05-escaner-y-cubetas.md#cub-24)), `46aa4b25` ([CUB-23](05-escaner-y-cubetas.md#cub-23), [PER-36](02-personas-y-contratos.md#per-36), [PER-37](02-personas-y-contratos.md#per-37), [PER-38](02-personas-y-contratos.md#per-38)), `67eb38f9` ([HOR-15](01-fichajes-y-horas.md#hor-15), [HOR-18](01-fichajes-y-horas.md#hor-18), [HOR-19](01-fichajes-y-horas.md#hor-19), [HOR-37](01-fichajes-y-horas.md#hor-37) y 1 más)
- `supabase/tests/security/99_season_of_the_scan.sql`: [HUE-15](13-huertos-y-temporadas.md#hue-15), [NOM-39](03-nomina-y-precios.md#nom-39)
- `supabase/tests/security/99_team_at_the_time.sql`: [HOR-59](01-fichajes-y-horas.md#hor-59)
- `supabase/tests/security/99_termination_locks_account.sql`: [PER-02](02-personas-y-contratos.md#per-02), [PER-05](02-personas-y-contratos.md#per-05)
- `supabase/tests/security/99_two_people_at_once.sql`: [CTA-13](09-cuentas-e-invitaciones.md#cta-13), [HOR-38](01-fichajes-y-horas.md#hor-38), [HOR-39](01-fichajes-y-horas.md#hor-39)

## tests/i18n

- `tests/i18n/english-smell.dashboard.test.ts`: `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más), `a75da22e`
- `tests/i18n/english-smell.logistics.test.ts`: `7f9cc4e1` ([BIN-18](06-bins-y-transporte.md#bin-18), [HUE-11](13-huertos-y-temporadas.md#hue-11), [PAN-52](12-panel-mapa-e-informes.md#pan-52), [TXT-05](14-textos-e-idiomas.md#txt-05) y 1 más), `a75da22e`
- `tests/i18n/english-smell.orchardMap.test.ts`: `44984d4a` ([NOM-30](03-nomina-y-precios.md#nom-30), [PAN-25](12-panel-mapa-e-informes.md#pan-25), [PAN-26](12-panel-mapa-e-informes.md#pan-26), [PAN-27](12-panel-mapa-e-informes.md#pan-27) y 2 más)
- `tests/i18n/english-smell.teams.test.ts`: `7f9cc4e1` ([BIN-18](06-bins-y-transporte.md#bin-18), [HUE-11](13-huertos-y-temporadas.md#hue-11), [PAN-52](12-panel-mapa-e-informes.md#pan-52), [TXT-05](14-textos-e-idiomas.md#txt-05) y 1 más)

## tests/parity

- `tests/parity/parity.seed.test.ts`: `a75da22e`
