# Deadline Rush

A 45-second Xmethod game slice. Run the office, hand folders to specialists, and deliver the release before closing.

- **App Icon** goes from Design to the client.
- **App Release** goes from Design to Development to QA, then to the client.

Click or tap a station directly in the office. The manager runs there and interacts on arrival. Choose one of up to three clients at the counter, or click the counter to take the oldest waiting brief. Each client bubble shows the order number and first desk. Finished folders go back to that counter and are matched to the original client by number. Clients can leave even while their order is in progress. Keyboard players can tab to the customer and station controls.

The bubble above each desk shows an empty tray when available, an hourglass while working, and a checked folder when ready. The number in the bubble matches the client who ordered the work.

Collecting, passing, and delivering folders each use one energy. At zero the manager slows down. Coffee takes about a second and a half and restores all ten points. Client patience keeps ticking while it brews.

Development falls asleep during its first assignment. Visit the desk to resume work, or visit the coffee machine with empty hands to brew a cup for Development. A delivered cup wakes the developer and shortens the remaining work time.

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
