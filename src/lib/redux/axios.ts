import axios, {
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios"

import { auth } from "@/lib/redux/auth"
import { baseURL } from "@/lib/utils/tenant"
import { notifier } from "@/lib/utils/notifier"

import { noAuthRoutes } from "../constants/routes"

// Axios Instances
export const axiosInstance = axios.create({
  baseURL,
  timeout: 60_000,
})

const refreshInstance = axios.create({
  baseURL,
  timeout: 15_000,
})

// Share renewal only within the same account. Each waiting caller can cancel
// immediately without cancelling renewal needed by another mounted screen.
let tokenRefresh: { sessionKey: string; promise: Promise<string> } | undefined

const logout = () => {
  auth.clear()
  localStorage.removeItem("persist:root")
  window.location.replace("/login")
}

type SessionRequestConfig = InternalAxiosRequestConfig & {
  _sessionKey?: string
  _sessionBound?: boolean
}
const currentSessionKey = () => auth.getRefresh() || auth.getAccess()
const sessionChanged = (config?: SessionRequestConfig) =>
  config?._sessionBound && config._sessionKey !== currentSessionKey()

function renewAccessToken(refreshToken: string): Promise<string> {
  if (tokenRefresh?.sessionKey === refreshToken) return tokenRefresh.promise

  const pending = refreshInstance
    .post("user-mod/account/token/refresh", { refresh: refreshToken })
    .then((response) => {
      if (auth.getRefresh() !== refreshToken) {
        throw new axios.CanceledError("Account changed during session renewal.")
      }
      const newToken = response.data.access as string
      auth.setAccess(newToken)
      return newToken
    })
    .catch((error: unknown) => {
      if (auth.getRefresh() !== refreshToken) {
        throw new axios.CanceledError("Account changed during session renewal.")
      }
      if (axios.isAxiosError(error)) {
        const status = error.response?.status
        if (status === 400 || status === 401 || status === 403) {
          notifier.error("Session expired. Please login again.")
          logout()
        } else if (
          error.code === "ECONNABORTED" ||
          error.code === "ETIMEDOUT"
        ) {
          error.message = "Session renewal timed out. Please try again."
          notifier.error(error.message)
        }
      }
      throw error
    })

  const tracked: Promise<string> = pending.finally(() => {
    if (tokenRefresh?.promise === tracked) tokenRefresh = undefined
  })
  tokenRefresh = { sessionKey: refreshToken, promise: tracked }
  return tracked
}

function waitForRefresh(
  pending: Promise<string>,
  signal: InternalAxiosRequestConfig["signal"]
): Promise<string> {
  return new Promise((resolve, reject) => {
    const cleanup = () => signal?.removeEventListener?.("abort", onAbort)
    const onAbort = () => {
      cleanup()
      reject(new axios.CanceledError("Request cancelled."))
    }
    signal?.addEventListener?.("abort", onAbort, { once: true })
    if (signal?.aborted) onAbort()
    pending.then(
      (token) => {
        cleanup()
        resolve(token)
      },
      (error: unknown) => {
        cleanup()
        reject(error)
      }
    )
  })
}

// Request Interceptor
axiosInstance.interceptors.request.use(
  (config: SessionRequestConfig) => {
    if (!navigator.onLine) {
      notifier.error("No internet connection available.")
    }

    config.headers = config.headers ?? {}

    const accessToken = auth.getAccess()

    const isExemptRoute = noAuthRoutes.some((path) =>
      config.url?.endsWith(path)
    )

    config._sessionBound = !isExemptRoute
    config._sessionKey = currentSessionKey()
    if (accessToken && !isExemptRoute) {
      config.headers.Authorization = `Bearer ${accessToken}`
    }

    config.headers["Content-Type"] =
      config.data instanceof FormData
        ? "multipart/form-data"
        : "application/json"

    return config
  },
  (error) => Promise.reject(error)
)

// Response Interceptor
axiosInstance.interceptors.response.use(
  (response: AxiosResponse) => {
    if (sessionChanged(response.config))
      throw new axios.CanceledError("Account changed.")
    return response
  },

  async (error) => {
    const errorConfig = error.config as SessionRequestConfig & {
      _retry?: boolean
    }

    if (sessionChanged(errorConfig))
      throw new axios.CanceledError("Account changed.")

    // Network Errors
    if (axios.isCancel(error)) {
      throw error
    }

    if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
      const isRead = ["get", "head", "options"].includes(
        (errorConfig?.method ?? "get").toLowerCase()
      )
      error.message = isRead
        ? "Request timed out. Please try again."
        : "Request timed out. This change may have been saved. Refresh to check before trying again."
      notifier.error(error.message)
      throw error
    }

    if (error.code === "ERR_NETWORK") {
      notifier.error("Network error.")
      throw error
    }

    // Unauthorized
    if (error.response?.status === 401) {
      const isAuthExemptRoute = noAuthRoutes.some((path) =>
        errorConfig.url?.endsWith(path)
      )

      // Invalid login/reset credentials belong on their form, not a global logout.
      if (isAuthExemptRoute) throw error

      if (!errorConfig._retry) {
        errorConfig._retry = true

        const refreshToken = auth.getRefresh()

        if (!refreshToken) {
          notifier.error("Session expired. Please login again.")
          logout()
          return Promise.reject(error)
        }

        const newToken = await waitForRefresh(
          renewAccessToken(refreshToken),
          errorConfig.signal
        )
        if (sessionChanged(errorConfig))
          throw new axios.CanceledError("Account changed.")
        errorConfig.headers.set("Authorization", `Bearer ${newToken}`)
        return axiosInstance(errorConfig)
      }

      notifier.error("Session expired. Logging you out.")
      logout()

      return Promise.reject(error)
    }

    // Other Errors
    switch (error.response?.status) {
      case 403:
        notifier.error("Permission denied.")
        break

      case 404:
        notifier.error("Resource not found.")
        break

      case 405:
        notifier.error("Method not allowed.")
        break

      default:
        if (error.response?.status >= 500) {
          notifier.error("Server error. Please try again later.")
        }
    }

    throw error
  }
)
