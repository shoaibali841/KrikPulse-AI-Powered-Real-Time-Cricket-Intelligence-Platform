type LogFields = Record<string, string | number | boolean | undefined>;
type Sink = (line: string) => void;

// Callers supply operational metadata only. Do not pass bodies, headers,
// environment objects, connection strings, provider errors, or credentials.
export function createLogger(
  service: string,
  sink: Sink = (line) => process.stdout.write(line + '\n'),
) {
  function write(level: 'info' | 'error', event: string, fields: LogFields = {}) {
    sink(JSON.stringify({ ...fields, time: new Date().toISOString(), level, service, event }));
  }
  return {
    info: (event: string, fields?: LogFields) => write('info', event, fields),
    error: (event: string, fields?: LogFields) => write('error', event, fields),
  };
}
export type Logger = ReturnType<typeof createLogger>;
