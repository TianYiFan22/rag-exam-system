import React, { useState } from 'react'
import { App, Button, Form, Input } from 'antd'
import { LockOutlined, ThunderboltFilled, UserOutlined } from '@ant-design/icons'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Login() {
  const { login, user } = useAuth()
  const { message } = App.useApp()
  const navigate = useNavigate()
  const [form] = Form.useForm()
  const [loading, setLoading] = useState(false)

  if (user) return <Navigate to="/" replace />

  const doLogin = async (values) => {
    setLoading(true)
    try {
      const account = await login(values.username, values.password)
      message.success(`欢迎回来，${account.name}`)
      navigate('/', { replace: true })
    } catch (error) {
      message.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-visual">
        <div className="login-brand">
          <div className="brand-mark">智</div>
          <div>
            <div style={{ fontSize: 20, fontWeight: 700, letterSpacing: 2 }}>智卷</div>
            <div style={{ color: '#9ca3c8', fontSize: 12 }}>RAG 智能题库与在线考试系统</div>
          </div>
        </div>
        <div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 12px',
              borderRadius: 999,
              background: 'rgba(255,255,255,.1)',
              fontSize: 12,
              marginBottom: 22,
            }}
          >
            <ThunderboltFilled style={{ color: '#67e8f9' }} />
            Retrieval-Augmented Generation
          </div>
          <h1>
            让 AI 只基于
            <br />
            你的课件 <em>出题与阅卷</em>
          </h1>
          <p>
            上传课程 PDF 与讲义构建私有向量知识库。系统先检索原文片段，再让大模型依据检索内容命题，
            每道题都可回溯到课件出处，避免 AI 脱离教材凭空编造。
          </p>
          <div className="login-features">
            <div className="login-feature">
              <span className="dot" />
              私有向量知识库，课件内容不出课程
            </div>
            <div className="login-feature">
              <span className="dot" />
              检索原文再生成，试题答案可溯源
            </div>
            <div className="login-feature">
              <span className="dot" />
              题型标签、智能组卷与在线考试闭环
            </div>
            <div className="login-feature">
              <span className="dot" />
              主观题 AI 辅助评阅与多维统计
            </div>
          </div>
        </div>
        <div className="login-footer">智卷 · 课程随堂测试全流程助手</div>
      </div>

      <div className="login-panel">
        <div className="login-form-wrap">
          <h2>登录智卷</h2>
          <div className="login-tip">教师出题组卷，学生在线作答，一站式完成。</div>
          <Form form={form} layout="vertical" onFinish={doLogin} size="large">
            <Form.Item
              name="username"
              label="账号"
              rules={[{ required: true, message: '请输入账号' }]}
            >
              <Input prefix={<UserOutlined />} placeholder="请输入账号" autoComplete="username" />
            </Form.Item>
            <Form.Item
              name="password"
              label="密码"
              rules={[{ required: true, message: '请输入密码' }]}
            >
              <Input.Password
                prefix={<LockOutlined />}
                placeholder="请输入密码"
                autoComplete="current-password"
              />
            </Form.Item>
            <Button type="primary" htmlType="submit" block loading={loading}>
              登录
            </Button>
          </Form>
        </div>
      </div>
    </div>
  )
}
