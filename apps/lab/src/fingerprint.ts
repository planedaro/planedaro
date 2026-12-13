/** Shows the kit's determinism fingerprints (checked against Node by e2e/fingerprint.spec.ts). */
import { editFingerprint } from '@planedaro/kit/edit';
import { fingerprint, livingFingerprint } from '@planedaro/kit/mixer';
import { paintFingerprint } from '@planedaro/kit/materials';

const out = document.getElementById('out')!;
out.textContent = `${fingerprint()} ${editFingerprint()}`;
out.dataset.state = 'ready';

// K7: the dwellers' routes, in their own element so the check above stays as it is.
const living = document.getElementById('living');
if (living) {
  living.textContent = livingFingerprint();
  living.dataset.state = 'ready';
}

// Textures (K6): every built-in material painted small, hashed byte for byte. Separate element so
// the recipe check above stays as it is; painting takes a moment, so it runs after.
const paint = document.getElementById('paint')!;
setTimeout(() => {
  paint.textContent = paintFingerprint();
  paint.dataset.state = 'ready';
}, 0);
