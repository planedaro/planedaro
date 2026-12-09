/** Shows the kit's determinism fingerprints (checked against Node by e2e/fingerprint.spec.ts). */
import { editFingerprint } from '@planedaro/kit/edit';
import { fingerprint } from '@planedaro/kit/mixer';

const out = document.getElementById('out')!;
out.textContent = `${fingerprint()} ${editFingerprint()}`;
out.dataset.state = 'ready';
