import React, { useEffect, useState } from 'react'
import { Alert, App, Button, Card, Empty, Progress, Space, Spin, Tag } from 'antd'
import {
  ArrowLeftOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
} from '@ant-design/icons'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import QuestionView from '../components/QuestionView'
import { ATTEMPT_STATUS, TYPE_META, displayAnswer, formatDateTime, percent } from '../constants'

export default function Result() {
  const { attemptId } = useParams()
  const navigate = useNavigate()
  const { message } = App.useApp()
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState(null)

  useEffect(() => {
    api
      .result(attemptId)
      .then(setData)
      .catch((error) => {
        message.error(error.message)
        navigate('/student/exams')
      })
      .finally(() => setLoading(false))
  }, [attemptId])

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <Spin size="large" />
      </div>
    )
  }
  if (!data) return null

  const { attempt, exam, items = [] } = data
  const pending = attempt.status === 'submitted'

  return (
    <div style={{ minHeight: '100vh', background: '#f4f6fb', padding: '24px 0' }}>
      <div className="page" style={{ padding: '0 24px' }}>
        <div className="page-head">
          <Space>
            <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/student/exams')}>
              返回考试列表
            </Button>
            <div>
              <h1 style={{ marginBottom: 2 }}>成绩报告</h1>
              <p>{exam.title}</p>
            </div>
          </Space>
          <Tag color={ATTEMPT_STATUS[attempt.status]?.color} style={{ padding: '5px 12px' }}>
            {ATTEMPT_STATUS[attempt.status]?.label || attempt.status}
          </Tag>
        </div>

        <div className="result-hero">
          <div className="score-ring" style={{ '--percent': data.score_percent }}>
            <div className="score-ring-inner">
              <strong>{attempt.score}</strong>
              <span>/ {data.total_score} 分</span>
            </div>
          </div>
          <div style={{ flex: 1, minWidth: 240 }}>
            <div style={{ fontSize: 24, fontWeight: 700, marginBottom: 4 }}>
              得分率 {percent(data.score_percent)}
            </div>
            <div style={{ color: '#c7cbe8', fontSize: 13, marginBottom: 18 }}>
              {attempt.score >= (exam.pass_score || 60)
                ? '恭喜通过本次测验，继续保持！'
                : '本次成绩未达及格线，建议回顾错题与课件原文。'}
            </div>
            <div className="result-meta">
              <div className="result-meta-item">
                <span>客观题</span>
                <strong>{attempt.objective_score}</strong>
              </div>
              <div className="result-meta-item">
                <span>主观题</span>
                <strong>{attempt.subjective_score}</strong>
              </div>
              <div className="result-meta-item">
                <span>答题数</span>
                <strong>
                  {data.answered_count}/{data.question_count}
                </strong>
              </div>
              <div className="result-meta-item">
                <span>提交时间</span>
                <strong style={{ fontSize: 14 }}>{formatDateTime(attempt.submitted_at, 'MM-DD HH:mm')}</strong>
              </div>
            </div>
          </div>
          <div style={{ width: 160 }}>
            <Progress
              type="circle"
              percent={data.score_percent}
              strokeColor="#34d399"
              trailColor="rgba(255,255,255,.15)"
              format={(value) => <span style={{ color: '#fff', fontSize: 16 }}>{value}%</span>}
            />
          </div>
        </div>

        {pending && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16, borderRadius: 12 }}
            message="主观题尚未完成评阅"
            description="客观题已自动评分。简答题需要教师或 AI 辅助评阅后才能得到最终成绩，请稍后刷新查看。"
          />
        )}

        <Space direction="vertical" size={14} style={{ width: '100%' }}>
          {items.map((item, index) => {
            const question = item.question
            const isShort = question.type === 'short'
            const full = item.graded && Number(item.earned_score || 0) >= Number(item.score || 0)
            const zero = item.graded && Number(item.earned_score || 0) <= 0
            return (
              <Card key={question.id} className="section-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                  <Space wrap>
                    <Tag color="geekblue">第 {item.seq || index + 1} 题</Tag>
                    <Tag color={TYPE_META[question.type]?.color}>{TYPE_META[question.type]?.label}</Tag>
                    {item.graded ? (
                      full ? (
                        <Tag icon={<CheckCircleFilled />} color="success">
                          得分 {item.earned_score}/{item.score}
                        </Tag>
                      ) : (
                        <Tag icon={<CloseCircleFilled />} color={zero ? 'error' : 'warning'}>
                          得分 {item.earned_score}/{item.score}
                        </Tag>
                      )
                    ) : (
                      <Tag color="orange">待评阅</Tag>
                    )}
                  </Space>
                </div>

                <div style={{ marginTop: 10 }}>
                  <QuestionView question={question} showAnswer showExplanation showSource={false} />
                </div>

                <div
                  className="soft-panel"
                  style={{ marginTop: 12, padding: 14, background: zero ? '#fff5f5' : undefined }}
                >
                  <div className="muted tiny">我的答案</div>
                  <div style={{ fontSize: 13, lineHeight: 1.8, marginTop: 4 }}>
                    {displayAnswer(question, item.student_answer)}
                  </div>
                </div>

                {isShort && item.feedback && (
                  <div className="explain-box" style={{ borderLeftColor: '#06b6d4' }}>
                    <div className="muted tiny">
                      {item.graded ? 'AI / 教师评语' : '评语'}
                    </div>
                    <div>{item.feedback}</div>
                  </div>
                )}
              </Card>
            )
          })}
        </Space>

        <div style={{ textAlign: 'center', marginTop: 24 }}>
          <Button size="large" type="primary" onClick={() => navigate('/student/exams')}>
            返回我的考试
          </Button>
        </div>
      </div>
    </div>
  )
}
