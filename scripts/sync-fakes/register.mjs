// Branche les faux modules (Firestore, Firebase, React) pour npm run check:sync
import { register } from 'node:module';
register('./loader.mjs', import.meta.url);
