import React from 'react'
import ReactDOM from 'react-dom/client'
import { ConfigProvider, App as AntApp } from 'antd'
import zhCN from 'antd/locale/zh_CN'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import App from './App'
import './index.css'

dayjs.locale('zh-cn')

ReactDOM.createRoot(document.getElementById('root')).render(
  <ConfigProvider
    locale={zhCN}
    theme={{
      token: {
        colorPrimary: '#4f46e5',
        borderRadius: 10,
        fontFamily:
          "'PingFang SC', 'Microsoft YaHei', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        colorBgLayout: '#f4f6fb',
      },
      components: {
        Card: { borderRadiusLG: 16 },
        Button: { controlHeightLG: 44 },
        Layout: { siderBg: '#17153a', headerBg: '#ffffff' },
        Menu: { darkItemBg: '#17153a', darkSubMenuItemBg: '#17153a', darkItemSelectedBg: '#4f46e5' },
      },
    }}
  >
    <AntApp>
      <App />
    </AntApp>
  </ConfigProvider>,
)
