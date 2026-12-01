import axios from 'axios'

const client = axios.create({
  baseURL: '/api',
  timeout: 180000,
})

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('zj_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

client.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const status = error.response?.status
    let message = error.response?.data?.detail
    if (Array.isArray(message)) {
      message = message.map((item) => item.msg).join('；')
    }
    if (!message) {
      message = error.code === 'ECONNABORTED' ? '请求超时，请稍后重试' : '网络请求失败，请检查后端服务'
    }
    if (status === 401) {
      localStorage.removeItem('zj_token')
      localStorage.removeItem('zj_user')
      if (!window.location.pathname.startsWith('/login')) {
        window.location.assign('/login')
      }
    }
    const err = new Error(message)
    err.status = status
    return Promise.reject(err)
  },
)

export default client
