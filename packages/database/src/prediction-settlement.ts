import { CRICKET, PREDICTION, predictionPoints, runsBucket } from '@krikpulse/contracts';
import type { Prisma } from './generated/prisma/client.js';

// Immutable per-prediction awards, committed with the ball under the match lock.
export async function settlePredictions(
  tx: Prisma.TransactionClient,
  cycleId: string,
  innings: number,
  over: { number: number; runs: number; legalBalls: number },
  inningsComplete: boolean,
  at: Date,
) {
  if (over.legalBalls === CRICKET.ballsPerOver) {
    const actual = runsBucket(over.runs);
    for (const bucket of PREDICTION.buckets)
      await tx.prediction.updateMany({
        where: { cycleId, innings, over: over.number, bucket, status: 'pending' },
        data: { status: 'settled', points: predictionPoints(bucket, actual), settledAt: at },
      });
  }
  if (inningsComplete)
    await tx.prediction.updateMany({
      where: { cycleId, innings, status: 'pending' },
      data: { status: 'void', points: 0, settledAt: at },
    });
}
