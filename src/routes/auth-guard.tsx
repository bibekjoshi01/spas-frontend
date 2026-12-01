import { useEffect, useRef, useState } from "react"
import { Navigate, Outlet, useLocation } from "react-router-dom"

import { auth } from "@/lib/redux/auth"
import { useAppDispatch, useAppSelector } from "@/lib/redux/hooks"
import { fetchMe } from "@/pages/auth/redux/auth.api"
import {
  sessionCheckStarted,
  sessionInvalidated,
  setProfile,
} from "@/pages/auth/redux/auth.slice"
import InitialPasswordChange from "@/pages/auth/initial-password-change"
import { WorkspaceLoader } from "@/components/loading-state"

let validationRequest: {
  sessionKey: string
  promise: ReturnType<typeof fetchMe>
} | null = null

export default function AuthGuard() {
  const dispatch = useAppDispatch()
  const location = useLocation()
  const { isAuthenticated, sessionStatus, profile } = useAppSelector(
    (state) => state.auth
  )
  // Refresh tokens identify the session while access tokens rotate/expire.
  const sessionKey = auth.getRefresh() || auth.getAccess()
  const validatedSessionKey = useRef<string | null>(null)
  const [validation, setValidation] = useState<{
    key: string
    failed: boolean
  } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const recheck = () => setAttempt((value) => value + 1)
    window.addEventListener("focus", recheck)
    return () => window.removeEventListener("focus", recheck)
  }, [])

  useEffect(() => {
    if (!sessionKey) return

    let cancelled = false

    // Returning from a native file picker fires focus. Recheck access without
    // unmounting an already validated workspace and discarding its form state.
    if (validatedSessionKey.current !== sessionKey) {
      dispatch(sessionCheckStarted())
    }
    if (!validationRequest || validationRequest.sessionKey !== sessionKey) {
      const promise = fetchMe().finally(() => {
        if (validationRequest?.promise === promise) validationRequest = null
      })
      validationRequest = { sessionKey, promise }
    }

    const request = validationRequest.promise
    request
      .then((profile) => {
        if (
          !cancelled &&
          (auth.getRefresh() || auth.getAccess()) === sessionKey
        ) {
          validatedSessionKey.current = sessionKey
          dispatch(setProfile(profile))
          setValidation({ key: sessionKey, failed: false })
        }
      })
      .catch((error) => {
        if (
          !cancelled &&
          (auth.getRefresh() || auth.getAccess()) === sessionKey
        ) {
          if (
            error.response?.status === 401 ||
            error.response?.status === 403
          ) {
            validatedSessionKey.current = null
            dispatch(sessionInvalidated())
          } else if (validatedSessionKey.current !== sessionKey) {
            setValidation({ key: sessionKey, failed: true })
          }
        }
      })

    return () => {
      cancelled = true
    }
  }, [sessionKey, dispatch, attempt])

  if (!sessionKey) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (validation?.key === sessionKey && validation.failed) {
    return (
      <WorkspaceLoader
        title="Could Not Open Your Workspace"
        description="Could not check your session. Please try again."
        onRetry={() => {
          setValidation(null)
          setAttempt((value) => value + 1)
        }}
      />
    )
  }

  if (sessionStatus !== "ready" || validation?.key !== sessionKey) {
    return (
      <WorkspaceLoader description="Checking your session and workspace access." />
    )
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (profile?.mustChangePassword) {
    return <InitialPasswordChange />
  }

  return <Outlet />
}
