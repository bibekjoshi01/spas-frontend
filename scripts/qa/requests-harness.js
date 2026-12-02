import axios from "axios"
import { axiosInstance } from "@/lib/redux/axios"
import { auth } from "@/lib/redux/auth"

window.client = axiosInstance
window.auth = auth
window.result = (promise) =>
  promise.then(
    (response) => ({ ok: response.data.ok }),
    (error) => ({
      code: error.code,
      message: error.message,
      cancelled: axios.isCancel(error),
    })
  )
window.ready = true
