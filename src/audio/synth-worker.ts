/** Côté Worker de `synth.ts` : calcule les morceaux dans l'ordre reçu et rend chacun aussitôt, sans copie. */
import { render, type Done, type Job } from './synth';

const port = self as unknown as { onmessage: ((e: MessageEvent<Job[]>) => void) | null; postMessage(message: Done, transfer: Transferable[]): void };
port.onmessage = (e) => {
  for (const job of e.data) {
    const channels = render(job);
    port.postMessage({ job, channels }, channels.map((c) => c.buffer));
  }
};
