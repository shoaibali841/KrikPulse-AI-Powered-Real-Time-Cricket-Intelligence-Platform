# Deployed performance protocol

No benchmark has run. M3 and the rubric require **every ball to every one of 50 concurrent clients on the deployed live link within one second**. Target strictly below 1000 ms to cover the overview. A passing percentile cannot excuse a single slow or missing pair.

## Reproducible run proposal

1. Record commit, deployment URL, region, machine sizes, proxy, instance count, Redis topology, payload size, client runner version, seed cursor, clock offsets and UTC window. Use a separate runner with 50 independent native sockets to demo. Pin the same configuration across repeats.
2. Bootstrap each at the same durable head, finish replay and confirm all connected before starting. Warm up for 30 seconds, measure at least 100 consecutive live deliveries and repeat three times. Freeze the denominator. Unexpected disconnects fail the clean run. Keep reconnect and fault runs separate.
3. Proposed start is server UTC immediately before issuing COMMIT for a successful delivery. This conservatively includes commit latency. Correlate producer logs by match and seq. End at client message callback entry before rendering. Track render lag separately. Synchronize hosts, sample offset and uncertainty before and after, monitor monotonic clock drift. Correct offsets and report uncertainty. If the upper bound crosses the threshold mark inconclusive or failed, never pass on unsynchronized clocks or half-RTT alone.
4. Export committed interval from PostgreSQL independently of socket receipts. For N deliveries expect 50N distinct (client,match,seq) tuples. Left join receipts to expected pairs, count missing, repeated and descending arrivals before deduplication. Verify gap-free application after deduplication. Report raw counts, nearest-rank p50, p95, p99 and maximum per client and pooled, worst pair, instance IDs, disconnects and maximum commit gap. Missing receipts fail even if percentiles look good. Archive sanitized raw samples and run configuration.
5. For planned disconnects record last applied seq, durable reconnect head and first live frame. Compare replay against D and database rows. Require every missed seq in order before newer live messages. Report catch-up duration separately from live latency.

| Scenario                | Evidence to collect                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1 then 10 clients       | Baseline commit, dispatch and network delay, cadence through cycle boundary                                |
| 50 deployed             | All pairs, zero loss and strict deadline, clean ordering                                                   |
| Two hubs                | Confirm clients on both via server logs, compare complete streams and repeat after losing one hub          |
| Reconnect during replay | Inject commits at subscription, snapshot, final page and drain, verify suffix and no duplicate application |
| Slow consumer           | Throttle one reader, measure queue ceiling, cleanup and recovery without delaying peers                    |
| Redis interruption      | Drop notifications including last event, compare periodic repair to DB and measure breach duration         |
| Database interruption   | No invented progress, observe stale state, resume once per tick after restore, report cadence violations   |

## Walkthrough at 100,000 fans

Likely first constraints are socket/file descriptor limits, proxy timeouts, per-connection memory and egress. At three seconds per ball, one match implies roughly 33,333 client sends per second on average and a 100,000-send burst. Multiply by measured frame bytes plus transport overhead. These are estimates. Profile event-loop delay and CPU before choosing shard count. Serialize once per hub, bound queues and scale horizontally. Measure Redis messages per hub and hot channels. Cache shared replay pages with durable verification, stagger reconnects and pool DB reads. Chat broadcasts can dominate ball traffic. Enforce distributed limits and isolate moderation. Generate commentary once per ball, budget interactive AI separately, monitor quotas and queue lag. Validate actual bottlenecks under staged load before claiming capacity.
