// Build Chrome and Firefox in one WXT process. Two separate CLI invocations
// each pay WXT/Vite config discovery and module loading; reusing the process
// keeps both dist/chrome-mv3 and dist/firefox-mv3 identical to the single
// browser builds while avoiding the second startup cost.
import { build } from 'wxt';

await build({ browser: 'chrome' });
await build({ browser: 'firefox', manifestVersion: 3 });
