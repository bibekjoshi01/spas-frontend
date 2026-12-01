/** Shapes the Django backend returns on every module. */

/** Every list endpoint is limit/offset paginated. */
export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

/** Every write endpoint answers with a message; creates and updates add an id. */
export interface MessageResponse {
  message: string
}

export interface MessageWithIdResponse extends MessageResponse {
  id: number
}

/** Bulk enrolment endpoints report what they did rather than failing on repeats. */
export interface BulkResponse extends MessageResponse {
  created: number
  skipped: number
}

/** Standard list query parameters accepted by every collection. */
export interface ListParams {
  limit?: number
  offset?: number
  search?: string
  ordering?: string
  [key: string]: string | number | boolean | undefined
}

/** Asking for everything: the backend treats limit=0 as "no page". */
export const ALL: ListParams = { limit: 0 }

/**
 * What a create or edit form is allowed to offer.
 *
 * Deactivating a department, program or subject retires it from new work
 * without touching what already refers to it, so pickers ask for this while
 * filter bars keep using {@link ALL} — you still need to narrow a report by a
 * program the college has since retired.
 */
export const ACTIVE_ONLY: ListParams = { limit: 0, is_active: true }

/**
 * The batches a picker offers: cohorts that have not finished.
 *
 * A college running five programs adds five batches a year and never removes
 * one, so by year five a plain list is fifty entries of which thirty are
 * history. Graduated batches stay readable everywhere they are listed — they
 * are only kept out of the pickers used to create new work.
 */
export const STUDYING_BATCHES: ListParams = { limit: 0, status: "RUNNING" }

/** Pulls a human-readable message out of an RTK Query error. */
export function apiErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again."
): string {
  if (!error || typeof error !== "object") return fallback

  const candidate = error as {
    data?: unknown
    response?: { data?: unknown }
  }
  const data = candidate.data ?? candidate.response?.data

  if (typeof data === "string") return safeServerMessage(data, fallback)

  // DRF returns non-field validation refusals as a top-level list.
  if (Array.isArray(data) && typeof data[0] === "string") {
    return safeServerMessage(data[0], fallback)
  }

  if (data && typeof data === "object") {
    const record = data as Record<string, unknown>

    for (const key of ["detail", "message", "error"]) {
      const value = record[key]
      if (typeof value === "string") return safeServerMessage(value, fallback)
      if (Array.isArray(value) && typeof value[0] === "string") {
        return safeServerMessage(value[0], fallback)
      }
    }

    // Field errors: surface the first one so the user sees something specific.
    for (const [field, value] of Object.entries(record)) {
      if (field === "success") continue
      if (Array.isArray(value) && typeof value[0] === "string") {
        return safeServerMessage(value[0], fallback)
      }
    }
  }

  return fallback
}

/** Never put an HTML error page, stack trace, or unbounded server output in UI. */
function safeServerMessage(value: string, fallback: string): string {
  const message = value.trim()
  if (!message) return fallback

  const looksLikeDocument =
    /<(?:!doctype|html|head|body|script|style|div|pre)\b/i.test(message)
  const looksLikeStack =
    /(?:\n|^)(?:Traceback|Error:|\s+at\s+|[A-Za-z]+Error\b)/.test(message)

  if (looksLikeDocument || looksLikeStack || message.length > 300) {
    return fallback
  }

  return message
}
