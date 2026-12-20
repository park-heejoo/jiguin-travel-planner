# JiguIN · 지구인

**Our shared home and our greatest destination.**

In Korean, *jigu* (지구) means Earth and *in* (인, 人) means person. Together, they mean “Earthling.” The capital **IN** in **JiguIN** also captures the moment you turn down an unfamiliar street and step into the daily life of a place.

[한국어](README.md) · [Local use](#use-it-on-one-computer) · [Self-hosting](#sync-your-own-devices) · [Dependencies and data sources](THIRD_PARTY.md)

JiguIN is a Korean-language travel planner for desktop and mobile. Group places by day, change the order of stops, and check the route on the map. A hotel booking adds check-in and check-out to the corresponding days. You can plan with someone else by sharing selected trips on your own Firebase project.

<p align="center">
  <img src="docs/home.png" width="31%" alt="Private and shared trips">
  <img src="docs/calendar.png" width="31%" alt="Date range selection">
  <img src="docs/tickets.png" width="31%" alt="Bookings in chronological order">
</p>

Under 보관함, tap a place name to center the map or tap the right edge for details. Notes and entries without a pin open directly. On mobile, choose **직접 입력** in the city picker to type a custom city.

On mobile, drag the handle above the day tabs down to see more of the map, or up to expand the itinerary. At the default height, scrolling takes the map to the top stop with coordinates. Scroll back to the start to see the day’s route. For bookings other than flights and trains, pick a trip city or choose **직접 입력** to enter a different city.

## Use it on one computer

1. Install [Node.js](https://nodejs.org/) 22 or later. Download the repository and unzip it.
2. Open a terminal in the directory containing `package.json`. Run `npm start`. No dependency installation, account or API key is required for local use.
3. Open [http://127.0.0.1:4173/](http://127.0.0.1:4173/). Choose **새 여행** to create a trip or **여행 파일 불러오기 → JSON 파일 선택** to open [examples/busan.json](examples/busan.json), a fictional three-day trip with eight bookings.
4. Press Ctrl+C to stop the server. Use the same command, URL and browser profile when you return.

Travel records stay in your browser's local storage for this origin. Use one tab at a time. A different port, browser or profile has its own data. Clearing site data or closing a private browsing session can erase your trips. Other devices cannot reach this loopback address.

| Task | In the app |
| --- | --- |
| Add a stop or pin | 일정 → 장소 추가 |
| Save places and notes | 보관함 → 장소 추가 / 메모 추가 |
| Add a booking | 예약 → 예약 추가 |
| Back up trips you own | 앱 설정 → 전체 여행 백업 |
| Export one trip, including a trip shared with you | ⋯ → 여행 파일 저장 |
| Restore a JSON backup | 여행 파일 불러오기 |
| Download the full itinerary for viewing | 일정 → 전체 일정 저장 → Excel or HTML |

Keep JSON backups outside the repository. A full backup excludes the trash, trips someone shared with you and API credentials. Importing an individual file makes a new trip. Conflicting copies can be preserved for manual review.

## Sync your own devices

Use a dedicated project. Deployment updates the target project's Firestore rules and Hosting content. Check provider quotas and billing settings before deploying.

1. In the [Firebase console](https://console.firebase.google.com/), create a project and a web app. Enable [Google sign-in](https://firebase.google.com/docs/auth/web/google-signin) in Authentication. Create the default Firestore database in production mode.
2. Install the [Firebase CLI](https://firebase.google.com/docs/cli) with `npm install -g firebase-tools` and run `firebase login`.
3. From the repository root, run `npm run setup`. Enter your project ID, the owner's Google account email, and an optional HTTPS resolver origin. Press Enter to skip the third prompt. This prepares `deploy-private/` locally. Keep that directory, backups and credentials out of Git.
4. Optionally deploy your own short-link resolver. The local server already includes it. For [Cloudflare Workers](https://developers.cloudflare.com/workers/), run `npx wrangler login` and then `npx wrangler deploy --config deploy-private/wrangler.jsonc` from the root. Run `npm run setup` again with the same account settings and the resulting HTTPS origin, without an API path. The Worker permits browser requests from the project's two default Firebase Hosting origins. It is publicly reachable. Monitor usage and configure rate limits as needed.
5. Replace `YOUR_PROJECT_ID` with the ID you entered. Confirm the target before deployment.

```sh
cd deploy-private
firebase projects:list
firebase deploy --project YOUR_PROJECT_ID --only "firestore:rules,hosting"
cd ..
```

Open the Hosting URL on each device, sign in with the same account and import a local backup on one device only. The web app reads [Hosting configuration](https://firebase.google.com/docs/hosting/reserved-urls) at runtime.

To invite one family member, register their Google email under **앱 설정 → 가족 계정**, choose **⋯ → 공유 시작** on a trip you own and send them your app URL. They sign in with their own account. They can edit all content in a shared trip. Revoking access does not remove files they already exported. The Firebase project administrator has access to the underlying database.

## Offline use and location privacy

- Open the hosted app while connected. Use **앱 설정 → 앱 설치** to install where supported. Check **동기화 완료** and **오프라인 사용 준비 완료** in the installed app before leaving. Edit offline and reconnect to sync. Review any conflict copies.
- Map tiles, location searches, online flight lookups and short-link resolution require connectivity. A Google Maps or AMap link can reveal the place to the resolver and map provider. Google Maps links keep their original coordinates without datum correction or comparison toggles. For **mainland China**, use **AMap** links so GCJ-02 coordinates are converted to WGS-84 (Hong Kong, Macau, and Taiwan can use Google Maps links directly). Check suggested pins, especially near borders or when AMap shows a comparison toggle. A numeric GPS coordinate is kept as entered.
- Photon is the default address search provider. Optional Geoapify credentials stay in the browser. An optional public flight data key is stored in the local browser or the signed-in user's Firestore document, depending on the mode.

## Development

Run `npm test` for the Node.js suite. For additional checks, install developer dependencies with `npm ci`. Run `npm run test:device` for local persistence, export and restore, `npm run test:ui` for simulated map responses, and `npm run test:rules` for Firestore emulator checks. The browser tests use Edge by default or a Chromium executable specified by `BROWSER_PATH`. The emulator requires Firebase CLI and a compatible Java runtime. These checks do not use a live family account.
