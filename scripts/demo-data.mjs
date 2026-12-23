import { CRICKET } from '../packages/contracts/dist/index.js';
// Explicit seed metadata, never imported by a runtime API or worker.
export const demoMetadata = {
  id: CRICKET.demoId,
  teams: [
    {
      key: 'demo-comets',
      name: 'Fictional Comets',
      players: Array.from({ length: CRICKET.players }, (_, i) => `Comet ${i + 1}`),
    },
    {
      key: 'demo-orbits',
      name: 'Fictional Orbits',
      players: Array.from({ length: CRICKET.players }, (_, i) => `Orbit ${i + 1}`),
    },
  ],
};
