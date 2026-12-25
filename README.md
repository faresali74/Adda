<div align="center">
  <h1>عَدّة | 3ADDA</h1>
  <p>كل عَدّة بتفرق.<br>Every rep counts.</p>
  <p>A lightweight, Arabic-first workout tracker built for logging sets, reps, and weights with as little friction as possible.</p>
  <p>Mobile-first · RTL · Progressive Web App · Offline-friendly</p>
</div>

## Overview

عَدّة (3ADDA) is a personal workout notebook you can use at the gym. Organize your workout days, prepare your exercises and set counts, then record your performance directly from your phone—without spreadsheets or complicated forms.

The focus is simple: spend less time navigating and more time training.

## Features

- Custom workout structure: Create and edit workout days, exercises, and planned sets.
- Set-by-set logging: Enter a separate weight and rep count for every set.
- Quick interactions: Complete or undo sets, add or remove rows, and edit values inline.
- Previous performance: View earlier set values and copy them into a new workout when useful.
- Draft recovery: Changes save locally as you type, so you can resume an unfinished workout after a refresh.
- Workout history: Review completed sessions and basic progress indicators, including previous sets and best weights.
- Arabic-first experience: Right-to-left interface designed for small mobile screens.
- PWA foundation: App manifest, custom icons, service worker, and basic offline app-shell caching.

**Current status:** An actively developed personal project. Desktop Chromium flows and responsive layouts have been tested; installation and keyboard behavior on physical Android/iOS devices have not yet been verified.

## Getting started

The current version is a static web app built with HTML, CSS, and vanilla JavaScript. No framework installation or build step is required.

### Run locally on Windows

Open PowerShell in the project folder:

```powershell
cd "C:\Work\عَدّة"
py -m http.server 5500 --directory public
```

Then open [http://localhost:5500](http://localhost:5500) in your browser.

If Python is not installed, you can use Node.js instead:

```powershell
npx serve public
```

Open the local URL shown in the terminal.

Use a local HTTP server, not `file://`. Service workers require a secure context (HTTPS or a supported localhost origin).

## How it works

1. Set up your routine: Add workout days (for example, Chest, Back, Shoulders, or Arms) and configure their exercises and set counts.
2. Log a workout: Enter weight and reps for each generated set row and mark completed sets.
3. Pick up where you left off: Reopen the app to continue your locally saved draft.
4. Review your performance: Finish your workout and check your history and previous numbers.

## Project structure

```text
3ADDA/
├── public/
│   ├── index.html            # App layout
│   ├── styles.css            # Mobile-first UI styles
│   ├── app.js                # UI and application behavior
│   ├── workout-data.js       # Workout data helpers
│   ├── storage.js            # IndexedDB migration, backup and recovery
│   ├── analytics.js          # Workout totals and progress
│   ├── fonts/                # Alexandria and its license
│   ├── vendor/               # Dexie and its license
│   ├── manifest.webmanifest  # PWA metadata
│   ├── sw.js                 # Service worker
│   └── icons/                # App, maskable and Apple icons
├── package.json
└── README.md
```

## Install as an app

3ADDA is intended to be installable as a PWA on supported devices.

- Android: Open the deployed HTTPS site in a compatible browser and use Install app or Add to Home screen, if offered.
- iPhone: Open the deployed HTTPS site in Safari, tap Share, then Add to Home Screen.

The exact installation options depend on the device and browser. A production deployment should be served over HTTPS.

## Data and privacy

Workout data is stored locally in IndexedDB using Dexie. On first use, the app imports existing workouts from `localStorage` and keeps the original data there. The app does not require an account or a cloud backend.

In Settings, choose **تنزيل نسخة JSON** to download your plans, drafts, history and measurements. **استيراد نسخة** validates the file and asks before replacing your notebook. A local recovery snapshot is kept before imports, deletions and history corrections. Each new snapshot replaces the previous one.

Important limitations:

- Your records do not sync automatically between phones, browsers, or devices.
- Clearing site data, switching browsers, or removing browser storage may erase your records.
- A stale tab blocks conflicting saves. Export its edits before reloading.
- Keep a downloaded backup outside the browser so you can recover from clearing site data.

## Roadmap

- [x] Safer storage and migration to IndexedDB
- [x] JSON export, import, and backup validation
- [x] Multi-tab conflict protection
- [ ] More resilient PWA caching and updates
- [x] Corrections to completed workout sessions
- [ ] Physical-device testing on Android and iOS
- [ ] Further improvements to one-handed workout logging

## Tech stack

| Area | Technology |
| --- | --- |
| Interface | HTML5, CSS3, JavaScript |
| Language & direction | Arabic, RTL |
| Storage | IndexedDB with Dexie |
| Offline app shell | Service Worker |
| Installation metadata | Web App Manifest |

## Contributing and license

This is a personal project under active development. Issues and suggestions are welcome once the repository is published.

License: Not yet specified. Check for a LICENSE file before assuming permission to reuse or redistribute the source.

<div align="center">
  <p>عَدّة — كل عَدّة بتفرق. 💪</p>
</div>
