import { readiness } from '../src/platega.js';

// Local operator check only. Never contacts Platega or prints configuration values.
const report = readiness(process.env);
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.ready ? 0 : 1;
