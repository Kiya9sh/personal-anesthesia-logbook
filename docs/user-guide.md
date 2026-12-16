# User Guide

## Open and install

The public hosted app is intended to run from the GitHub Pages URL:

`https://kiya9sh.github.io/personal-anesthesia-logbook/`

The repository's Pages workflow must have completed successfully before that URL is available. Open the URL once while online so the app shell and service worker can be installed. On supported Chromium browsers, use the app's Install button. On iPhone or iPad, open the URL in Safari, tap Share, then Add to Home Screen. The service worker caches the application shell; first-time installation requires a network connection.

## Where data lives

Clinical records are stored in IndexedDB for this browser profile and this site origin. They are not uploaded to GitHub Pages and are not synchronized between devices. Clearing site data, switching browser profiles, or uninstalling/resetting the browser can remove local records. Download JSON backups regularly and store the files somewhere private.

The hosted website is public, including when its source repository is private. The deployed files are application code and static assets only; never add patient records, backups, exports, or credentials to the repository.

## Record activity

1. Open Settings and add a medical center and its ICU units.
2. Add optional patient records (name, past medical history, and events are all optional).
3. Use ICU, Operating room, or Non-OR to create individual activity entries. ICU and Non-OR also support aggregate patient counts for people not entered individually.
4. Choose the calendar in Settings. Dates are stored as Gregorian clinical dates and can be entered/displayed as Jalali or Gregorian.
5. Edit or soft-delete individual records from their activity list. Deleted rows are excluded from totals and reports.

ICU records enforce one visit per patient per clinical day across centers. Aggregate counts are additive to individual entries; avoid entering the same person both individually and in an aggregate count.

## Reports and backups

Reports support daily, monthly, annual, and custom periods, with medical-center, procedure, and technique grouping. CSV and Markdown downloads contain report totals, not patient names. Full database backups download as standard JSON files for iOS and other file providers. These backups are not encrypted and include patient details; protect the file and do not share or upload it. Restore supports merge or replace, and replace requires confirmation. Older encrypted `.plbackup` files remain restorable with their passphrase.

## Updates and offline use

After the first successful online load, the app shell can reopen offline. New versions wait for your confirmation; applying an update reloads the page but does not clear IndexedDB. When an update prompt appears, save or cancel any unfinished form before applying it.

## Limitations

This is an early personal logbook, not a hospital information system or a source of clinical decision support. It has no account, server-side encryption, multi-device synchronization, app lock, or automatic backup. Protect the device and keep unencrypted JSON backups in a safe, private location.
