# SARAH AI project instructions

This repository contains the SARAH AI Android app and its web companion. Preserve the app name, existing logo, Firebase project, collection paths and compatible native field names.

## Keep Android and web together

When adding or changing a user-facing Android feature, implement its browser counterpart in the same change when browser capabilities allow it. Check the editor, lists, calculations, specialist actions, search/discovery, permissions, empty/error states and offline shell. A tile or a generic form alone does not complete a specialist workflow.

Update `web/record-catalog.mjs` for native generic schema changes and `docs/WEB_FEATURE_COVERAGE.json` for HubItem or utility changes. Run `node tools/web-test/record-catalog.mjs` and `node tools/web-test/feature-coverage.mjs`. These cross-platform gates detect new gaps; they do not generate a web implementation. Do not mark a browser-portable feature as device-only to make a gate pass.

Keep genuine platform or integration boundaries explicit in `docs/WEB_APP_PARITY.md`: Android sensors/background alarms, phone-local files and encrypted credentials, cross-origin browser control, and third-party OAuth registrations need their own capabilities and consent. Never imply that a browser has copied a phone credential, collected a missing sensor value or completed an external booking.

## Preserve data and access

Use the existing Personal and Family record scopes. Scope every asynchronous operation to the account and family that started it, and check current server permissions before shared writes. Identical document IDs in different scopes are different records. Preserve fields that a particular editor does not own; detect stale edits and destination collisions rather than overwriting another device's work.

Use emulator or inert sample data for verification. Do not write development fixtures to a real user's Firebase records. Preserve existing regression cases when integrating another branch, particularly financial identity/retry behavior and private-data access checks.

Keep the logo and app name outside the scrolling category list. Keep the greeting, page title, Space selector and Family selector visible during page scroll, including narrow screens. New modules must join the service-worker asset inventory and pass the shell and browser checks.

Use free dependencies, retain their licenses, and do not silently enable paid providers or execute external actions. AI provider credentials stay local to their own authorized browser account/session. Changes to Android source must pass the compile gate; building or publishing a release is a separate action.
