import React, { useCallback, useEffect, useRef, useState } from 'react'
import { App, Button, Card, Empty, Input, Modal, Progress, Space, Spin, Tag } from 'antd'
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloudSyncOutlined,
  SendOutlined,
} from '@ant-design/icons'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { TYPE_META, formatDateTime } from '../constants'

const formatClock = (seconds) => {
  const total = Math.max(0, seconds)
  const h = String(Math.floor(total / 3600)).padStart(2, '0')
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
  const s = String(total % 60).padStart(2, '0')
  return `${h}:${m}:${s}`
}

export default function TakeExam() {
  const { message, modal } = App.useApp()
  const { examId } = useParams()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(true)
  const [data, setData] = useState(null)
  const [answers, setAnswers] = useState({})
  const [remaining, setRemaining] = useState(0)
  const [savingState, setSavingState] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [activeQuestion, setActiveQuestion] = useState(null)

  const attemptIdRef = useRef(null)
  const hydratedRef = useRef(false)
  const autoSubmitRef = useRef(false)

  useEffect(() => {
    let active = true
    const init = async () => {
      try {
        const started = await api.startExam(examId)
        if (!active) return
        attemptIdRef.current = started.attempt_id
        const detail = await api.attempt(started.attempt_id)
        if (!active) return
        if (detail.attempt.status !== 'in_progress') {
          navigate(`/student/result/${started.attempt_id}`, { replace: true })
          return
        }
        setData(detail)
        setAnswers(detail.saved || {})
        setRemaining(detail.remaining_seconds || 0)
        setActiveQuestion(detail.questions?.[0]?.question_id || null)
      } catch (error) {
        message.error(error.message)
        navigate('/student/exams', { replace: true })
      } finally {
        if (active) setLoading(false)
      }
    }
    init()
    return () => {
      active = false
    }
  }, [examId, navigate])

  const doSubmit = useCallback(
    async (auto = false) => {
      if (!attemptIdRef.current || submitting) return
      setSubmitting(true)
      try {
        try {
          await api.saveAnswers(
            attemptIdRef.current,
            Object.entries(answers).map(([questionId, value]) => ({
              question_id: Number(questionId),
              answer: value,
            })),
          )
        } catch (error) {
          // 时间已结束时仍允许提交已保存的答案
        }
        await api.submitAttempt(attemptIdRef.current)
        message.success(auto ? '答题时间结束，试卷已自动提交' : '试卷已提交')
        navigate(`/student/result/${attemptIdRef.current}`, { replace: true })
      } catch (error) {
        message.error(error.message)
        setSubmitting(false)
      }
    },
    [answers, message, navigate, submitting],
  )

  useEffect(() => {
    if (!data) return undefined
    const timer = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => clearInterval(timer)
  }, [data])

  useEffect(() => {
    if (data && remaining <= 0 && !autoSubmitRef.current) {
      autoSubmitRef.current = true
      doSubmit(true)
    }
  }, [remaining, data, doSubmit])

  useEffect(() => {
    if (!data || !attemptIdRef.current) return undefined
    if (!hydratedRef.current) {
      hydratedRef.current = true
      return undefined
    }
    setSavingState('dirty')
    const timer = setTimeout(async () => {
      try {
        setSavingState('saving')
        await api.saveAnswers(
          attemptIdRef.current,
          Object.entries(answers).map(([questionId, value]) => ({
            question_id: Number(questionId),
            answer: value,
          })),
        )
        setSavingState('saved')
      } catch (error) {
        setSavingState('error')
      }
    }, 1200)
    return () => clearTimeout(timer)
  }, [answers, data])

  const setAnswer = (questionId, value) => {
    setAnswers((prev) => ({ ...prev, [questionId]: value }))
  }

  const toggleMultiple = (questionId, letter) => {
    const current = Array.isArray(answers[questionId]) ? answers[questionId] : []
    const next = current.includes(letter)
      ? current.filter((item) => item !== letter)
      : [...current, letter].sort()
    setAnswer(questionId, next)
  }

  const scrollTo = (questionId) => {
    setActiveQuestion(questionId)
    const el = document.getElementById(`question-${questionId}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const confirmSubmit = () => {
    const total = data?.questions?.length || 0
    const answered = Object.values(answers).filter(
      (value) => (Array.isArray(value) ? value.length : String(value || '').trim()),
    ).length
    modal.confirm({
      title: '确认提交试卷？',
      content:
        answered < total
          ? `你还有 ${total - answered} 道题未作答，提交后将不能再修改。`
          : '提交后将不能修改答案，确认提交吗？',
      okText: '确认提交',
      cancelText: '继续答题',
      onOk: () => doSubmit(false),
    })
  }

  if (loading || !data) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#f4f6fb' }}>
        <Space direction="vertical" align="center">
          <Spin size="large" />
          <span className="muted">正在准备试卷…</span>
        </Space>
      </div>
    )
  }

  const questions = data.questions || []
  const answeredCount = Object.values(answers).filter(
    (value) => (Array.isArray(value) ? value.length : String(value || '').trim()),
  ).length
  const warning = remaining <= 300

  return (
    <div style={{ minHeight: '100vh', background: '#f4f6fb' }}>
      <div className="take-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="brand-mark" style={{ width: 36, height: 36, fontSize: 17 }}>
            智
          </div>
          <div>
            <div style={{ fontWeight: 650 }}>{data.exam.title}</div>
            <div className="muted tiny">
              {data.exam.paper_title} · {questions.length} 题 · 满分 {data.exam.total_score} 分
            </div>
          </div>
        </div>
        <Space size={18}>
          <span className={`exam-timer${warning ? ' warning' : ''}`} style={{ fontSize: 22 }}>
            <ClockCircleOutlined style={{ fontSize: 16, marginRight: 6 }} />
            {formatClock(remaining)}
          </span>
          <Button
            type="primary"
            icon={<SendOutlined />}
            loading={submitting}
            onClick={confirmSubmit}
          >
            提交试卷
          </Button>
        </Space>
      </div>

      <div style={{ padding: 20 }}>
        <div className="take-layout">
          <Space direction="vertical" size={14} style={{ width: '100%' }}>
            {questions.map((question, index) => {
              const meta = TYPE_META[question.type] || {}
              const value = answers[question.question_id]
              return (
                <Card
                  key={question.question_id}
                  id={`question-${question.question_id}`}
                  className="section-card"
                  style={{ scrollMarginTop: 90 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <Space wrap>
                      <Tag color="geekblue">第 {index + 1} 题</Tag>
                      <Tag color={meta.color}>{meta.label}</Tag>
                    </Space>
                    <Tag color="default">{question.score} 分</Tag>
                  </div>
                  <div className="question-stem">{question.stem}</div>

                  {(question.type === 'single' || question.type === 'judge') && (
                    <div>
                      {(question.type === 'judge' ? ['正确', '错误'] : question.options).map(
                        (option, optionIndex) => {
                          const letter = question.type === 'judge' ? option : String.fromCharCode(65 + optionIndex)
                          const selected = question.type === 'judge' ? value === option : value === letter
                          return (
                            <div
                              key={letter}
                              className={`exam-option${selected ? ' checked' : ''}`}
                              onClick={() => setAnswer(question.question_id, letter)}
                            >
                              <span className="letter">
                                {question.type === 'judge' ? (option === '正确' ? '√' : '×') : letter}
                              </span>
                              <span style={{ lineHeight: 1.7 }}>
                                {question.type === 'judge' ? option : option}
                              </span>
                              {selected && <CheckCircleOutlined style={{ color: '#4f46e5', marginLeft: 'auto' }} />}
                            </div>
                          )
                        },
                      )}
                    </div>
                  )}

                  {question.type === 'multiple' && (
                    <div>
                      {question.options.map((option, optionIndex) => {
                        const letter = String.fromCharCode(65 + optionIndex)
                        const selected = Array.isArray(value) && value.includes(letter)
                        return (
                          <div
                            key={letter}
                            className={`exam-option${selected ? ' checked' : ''}`}
                            onClick={() => toggleMultiple(question.question_id, letter)}
                          >
                            <span
                              className="letter"
                              style={
                                selected
                                  ? { background: '#4f46e5', color: '#fff' }
                                  : undefined
                              }
                            >
                              {letter}
                            </span>
                            <span style={{ lineHeight: 1.7 }}>{option}</span>
                            {selected && <CheckCircleOutlined style={{ color: '#4f46e5', marginLeft: 'auto' }} />}
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {question.type === 'fill' && (
                    <Input
                      size="large"
                      value={value || ''}
                      onChange={(e) => setAnswer(question.question_id, e.target.value)}
                      placeholder="请输入答案"
                    />
                  )}

                  {question.type === 'short' && (
                    <Input.TextArea
                      value={value || ''}
                      onChange={(e) => setAnswer(question.question_id, e.target.value)}
                      autoSize={{ minRows: 4, maxRows: 10 }}
                      placeholder="请分点作答，写清核心概念与要点"
                    />
                  )}
                </Card>
              )
            })}
          </Space>

          <div className="take-sidebar">
            <Card className="section-card">
              <div style={{ textAlign: 'center' }}>
                <div className="muted tiny">剩余时间</div>
                <div className={`exam-timer${warning ? ' warning' : ''}`}>{formatClock(remaining)}</div>
                <div className="muted tiny" style={{ marginTop: 4 }}>
                  交卷截止 {formatDateTime(data.exam.end_at)}
                </div>
              </div>
              <div style={{ marginTop: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }} className="tiny">
                  <span className="muted">答题进度</span>
                  <span>
                    {answeredCount} / {questions.length}
                  </span>
                </div>
                <Progress
                  percent={Math.round((answeredCount / Math.max(1, questions.length)) * 100)}
                  showInfo={false}
                  strokeColor={{ from: '#6366f1', to: '#06b6d4' }}
                />
              </div>

              <div style={{ margin: '10px 0' }}>
                <div className="muted tiny" style={{ marginBottom: 8 }}>
                  题目导航
                </div>
                <div className="exam-nav-grid">
                  {questions.map((question, index) => {
                    const value = answers[question.question_id]
                    const answered = Array.isArray(value) ? value.length : String(value || '').trim()
                    return (
                      <button
                        key={question.question_id}
                        type="button"
                        className={`exam-nav-btn${answered ? ' answered' : ''}${
                          activeQuestion === question.question_id ? ' active' : ''
                        }`}
                        onClick={() => scrollTo(question.question_id)}
                      >
                        {index + 1}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div
                className="tiny"
                style={{ display: 'flex', gap: 12, justifyContent: 'center', marginBottom: 12 }}
              >
                <span>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 8,
                      height: 8,
                      borderRadius: 3,
                      background: '#ecfdf3',
                      border: '1px solid #86efac',
                      marginRight: 4,
                    }}
                  />
                  已答
                </span>
                <span>
                  <span
                    style={{
                      display: 'inline-block',
                      width: 8,
                      height: 8,
                      borderRadius: 3,
                      background: '#fff',
                      border: '1px solid #e4e7ec',
                      marginRight: 4,
                    }}
                  />
                  未答
                </span>
              </div>

              <div style={{ textAlign: 'center', minHeight: 20 }}>
                {savingState === 'saving' && (
                  <span className="muted tiny">
                    <CloudSyncOutlined spin /> 正在保存…
                  </span>
                )}
                {savingState === 'saved' && (
                  <span className="tiny" style={{ color: '#059669' }}>
                    <CheckCircleOutlined /> 答案已自动保存
                  </span>
                )}
                {savingState === 'error' && <span className="tiny" style={{ color: '#d92d20' }}>自动保存失败，请检查网络</span>}
              </div>

              <Button
                type="primary"
                block
                size="large"
                style={{ marginTop: 12 }}
                loading={submitting}
                onClick={confirmSubmit}
              >
                提交试卷
              </Button>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
