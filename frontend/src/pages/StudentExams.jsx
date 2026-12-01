import React, { useEffect, useState } from 'react'
import { Badge, Button, Card, Col, Empty, Row, Space, Tabs, Tag } from 'antd'
import { ClockCircleOutlined, EditOutlined, HistoryOutlined, TrophyOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useCourse } from '../context/CourseContext'
import { ATTEMPT_STATUS, EXAM_STATUS, formatDateTime, percent } from '../constants'

const STATE_META = {
  not_started: { label: '可参加', color: 'green' },
  in_progress: { label: '答题中', color: 'processing' },
  upcoming: { label: '未开始', color: 'blue' },
  expired: { label: '已过期', color: 'default' },
  submitted: { label: '待阅卷', color: 'orange' },
  graded: { label: '已完成', color: 'green' },
  closed: { label: '已关闭', color: 'default' },
}

export default function StudentExams() {
  const { courseId } = useCourse()
  const navigate = useNavigate()
  const [exams, setExams] = useState([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!courseId) return
    setLoading(true)
    api
      .myExams(courseId)
      .then((data) => setExams(data.items || []))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [courseId])

  const pending = exams.filter((exam) => ['not_started', 'in_progress', 'upcoming'].includes(exam.state))
  const finished = exams.filter((exam) => ['submitted', 'graded'].includes(exam.state))

  const renderExam = (exam) => {
    const meta = STATE_META[exam.state] || STATE_META.not_started
    const attempt = exam.my_attempt
    return (
      <Col xs={24} lg={12} key={exam.id}>
        <Card className="section-card" loading={loading} hoverable>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <div>
              <Space wrap size={6}>
                <Tag color="geekblue">{exam.paper_title}</Tag>
                <Tag color={meta.color}>{meta.label}</Tag>
                {attempt && <Tag color={ATTEMPT_STATUS[attempt.status]?.color}>{ATTEMPT_STATUS[attempt.status]?.label}</Tag>}
              </Space>
              <div style={{ fontSize: 17, fontWeight: 650, marginTop: 10 }}>{exam.title}</div>
              <div className="muted tiny" style={{ marginTop: 6 }}>
                <ClockCircleOutlined /> {formatDateTime(exam.start_at)} — {formatDateTime(exam.end_at)}
              </div>
              <div className="muted tiny" style={{ marginTop: 4 }}>
                {exam.question_count} 题 · 满分 {exam.total_score} 分 · {exam.duration_min} 分钟
              </div>
            </div>
            {attempt && (
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div className="muted tiny">得分</div>
                <div style={{ fontSize: 24, fontWeight: 700, color: '#4f46e5' }}>{attempt.score}</div>
                <div className="muted tiny">/ {exam.total_score}</div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            {['not_started', 'in_progress'].includes(exam.state) && (
              <Button
                type="primary"
                icon={<EditOutlined />}
                onClick={() => navigate(`/student/exams/${exam.id}/take`)}
              >
                {exam.state === 'in_progress' ? '继续答题' : '开始答题'}
              </Button>
            )}
            {exam.state === 'upcoming' && (
              <Button disabled>尚未开始</Button>
            )}
            {attempt && ['submitted', 'graded'].includes(attempt.status) && (
              <Button
                icon={<TrophyOutlined />}
                onClick={() => navigate(`/student/result/${attempt.id}`)}
              >
                查看成绩
              </Button>
            )}
            {exam.state === 'expired' && <Button disabled>已结束</Button>}
          </div>
        </Card>
      </Col>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>我的考试</h1>
          <p>所有考试均由课程知识库内容生成，答题过程自动保存，提交后即时反馈客观题成绩。</p>
        </div>
        <Badge count={pending.length} offset={[-2, 2]}>
          <Tag color="geekblue" style={{ padding: '5px 12px' }}>
            <HistoryOutlined /> 共 {exams.length} 场考试
          </Tag>
        </Badge>
      </div>

      <Tabs
        defaultActiveKey="pending"
        items={[
          {
            key: 'pending',
            label: `待参加（${pending.length}）`,
            children: pending.length ? (
              <Row gutter={[18, 18]}>{pending.map(renderExam)}</Row>
            ) : (
              <Card className="section-card">
                <Empty description="暂时没有待参加的考试" />
              </Card>
            ),
          },
          {
            key: 'finished',
            label: `已完成（${finished.length}）`,
            children: finished.length ? (
              <Row gutter={[18, 18]}>{finished.map(renderExam)}</Row>
            ) : (
              <Card className="section-card">
                <Empty description="还没有完成的考试" />
              </Card>
            ),
          },
        ]}
      />
    </div>
  )
}
