/** Shows the kit's determinism fingerprint (checked against Node by e2e/fingerprint.spec.ts). */
import { fingerprint } from '@planedaro/kit/mixer';

const out = document.getElementById('out')!;
out.textContent = fingerprint();
out.dataset.state = 'ready';
