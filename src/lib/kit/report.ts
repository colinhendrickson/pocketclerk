/**
 * Copied from app-template src/kit/report.ts (kit commit 4d466a8). Keep it in step with the kit: change it there first.
 * One change: the default path is `location.pathname` (this app uses real paths, the kit's demo uses hash routes).
 */
/**
 * Anonymous error reports (Colin: "errors: friendly screen, auto-reported"; homelab ADR 0015 and docs/TELEMETRY.md).
 *
 * What is sent: the app id, the event name, a short error class from a fixed list and the route TEMPLATE
 * (`/playlist/:id`, never the real address). That is all. No message, no stack, no id, no user agent, no time
 * finer than the server's own log line. The person can switch it off in Settings > Privacy.
 * The matching declaration is `telemetry.yaml`; the gateway drops anything that is not in it.
 */
export const errorClasses = ['render', 'network', 'timeout', 'unhandled', 'other'] as const
export type ErrorClass = (typeof errorClasses)[number]

let knownRoutes: string[] = ['/', '/settings', '/changelog', '/help', '/legal', '/trash', '/kit']

/** An app lists its route templates once, such as `['/', '/settings', '/album/:id']`. Anything else reports as "other". */
export function setKnownRoutes(routes: string[]): void {
  knownRoutes = routes
}

/** Maps a real path to the template it matches, or "other" so a path can never leak an id or a search. */
export function routeTemplate(path: string): string {
  const clean = path.split(/[?#]/)[0] || '/'
  for (const template of knownRoutes) {
    const re = new RegExp(
      `^${template.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/:[a-z]+/gi, '[^/]+')}/?$`,
    )
    if (re.test(clean)) return template
  }
  return 'other'
}

/** Looks only at the error's type and wording to pick a class. The wording itself is never kept or sent. */
export function classify(error: unknown, fallback: ErrorClass = 'other'): ErrorClass {
  const e = (typeof error === 'object' && error !== null ? error : {}) as {
    name?: unknown
    message?: unknown
  }
  const name = typeof e.name === 'string' ? e.name : ''
  const text = typeof e.message === 'string' ? e.message : ''
  if (name === 'TimeoutError' || name === 'AbortError') return 'timeout'
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(text))
    return 'network'
  return fallback
}

export interface ReportPayload {
  app: string
  event: 'client_error'
  route: string
  error_class: ErrorClass
}

export interface Reporter {
  report(error_class: ErrorClass, path?: string): void
}

export function createReporter(opts: {
  app: string
  endpoint: string
  enabled: () => boolean
  send?: (endpoint: string, body: string) => void
  /** At most this many different reports per page visit. */
  max?: number
}): Reporter {
  const seen = new Set<string>()
  const send =
    opts.send ??
    ((endpoint, body) => {
      const blob = new Blob([body], { type: 'application/json' })
      if (navigator.sendBeacon?.(endpoint, blob)) return
      void fetch(endpoint, {
        method: 'POST',
        body,
        headers: { 'content-type': 'application/json' },
        keepalive: true,
        signal: AbortSignal.timeout(5000),
      }).catch(() => {})
    })
  return {
    report(error_class, path = location.pathname || '/') {
      if (!opts.endpoint || !opts.enabled()) return
      const payload: ReportPayload = {
        app: opts.app,
        event: 'client_error',
        route: routeTemplate(path),
        error_class,
      }
      const key = `${payload.route}|${error_class}`
      if (seen.has(key) || seen.size >= (opts.max ?? 5)) return
      seen.add(key)
      try {
        send(opts.endpoint, JSON.stringify(payload))
      } catch {
        // Reporting must never be the thing that breaks the app.
      }
    },
  }
}

/** Catches errors nothing else caught and reports their class. Returns a teardown. */
export function installGlobalReporting(reporter: Reporter, win: Window = window): () => void {
  const onError = (e: ErrorEvent) => reporter.report(classify(e.error, 'unhandled'))
  const onRejection = (e: PromiseRejectionEvent) => reporter.report(classify(e.reason, 'unhandled'))
  win.addEventListener('error', onError)
  win.addEventListener('unhandledrejection', onRejection)
  return () => {
    win.removeEventListener('error', onError)
    win.removeEventListener('unhandledrejection', onRejection)
  }
}
