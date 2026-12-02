# Deadline Rush

A 45-second Xmethod game slice. Run the office, hand folders to specialists, and deliver both orders before closing.

- **App Icon** goes from Design to the client.
- **App Release** goes from Design to Development to QA, then to the client.

Click or tap a station. The manager runs there and interacts on arrival. Go to the same Client Counter to pick up a brief and return the finished folder. The folder panel shows the current order, its next step and its complete route.

## Local development

Use Node.js 24.

```sh
npm ci
npm run dev
```

Open the URL Vite prints. To build for static hosting, run `npm run build`. Vite writes the build to `dist/`.

## Browser checks

```sh
npx playwright install chromium
npm test
```

The Chromium tests cover both delivery routes, rejection of a premature delivery, replay, and touch controls in a narrow viewport.

The game rules live in `src/shift.ts`. The Phaser office and its interaction with the HTML interface live in `src/main.ts`.
