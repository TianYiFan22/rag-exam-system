import React, { useEffect, useMemo, useState } from 'react'
import { Alert, Button, Card, Col, Empty, Progress, Row, Skeleton, Space, Table, Tag } from 'antd'
import {
  BarChartOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloudUploadOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  RobotOutlined,
  ScheduleOutlined,
  TrophyOutlined,
} from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import Chart from '../components/Chart'
import { useAuth } from '../context/AuthContext'
import { useCourse } from '../context/CourseContext'
import { EXAM_STATUS, TYPE_META, formatDateTime, percent } from '../constants'

function StatCard({ icon, label, value, extra, color = '#4f46e5', bg = '#eef2ff' }) {
  return (
    <div className="stat-card">
      <div className="stat-icon" style={{ color, background: bg }}>
        {icon}
      </div>
      <div style={{ minWidth: 0 }}>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {extra && <div className="stat-extra">{extra}</div>}
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { isTeacher, user } = useAuth()
  const { courseId, course } = useCourse()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [data, setData] = useState(null)
  const [exams, setExams] = useState([])
  const [llmStatus, setLlmStatus] = useState(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    const requests = [api.overview(courseId || undefined)]
    if (!isTeacher) requests.push(api.myExams(courseId || undefined))
    if (isTeacher) requests.push(api.generationStatus())
    Promise.all(requests)
      .then(([overview, second]) => {
        if (!active) return
        setData(overview)
        if (isTeacher) setLlmStatus(second)
        else setExams(second.items || [])
      })
      .catch(() => {})
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [courseId, isTeacher])

  const pieOption = useMemo(() => {
    const list = data?.question_types || []
    return {
      tooltip: { trigger: 'item' },
      legend: { bottom: 0, icon: 'circle', textStyle: { color: '#667085', fontSize: 12 } },
      color: ['#4f46e5', '#8b5cf6', '#06b6d4', '#f59e0b', '#ec4899'],
      series: [
        {
          type: 'pie',
          radius: ['48%', '72%'],
          center: ['50%', '44%'],
          avoidLabelOverlap: true,
          itemStyle: { borderColor: '#fff', borderWidth: 3, borderRadius: 8 },
          label: { show: false },
          data: list.map((item) => ({
            name: TYPE_META[item.type]?.label || item.type,
            value: item.count,
          })),
        },
      ],
    }
  }, [data])

  if (loading) {
    return (
      <div className="page">
        <Skeleton active paragraph={{ rows: 8 }} />
      </div>
    )
  }

  if (isTeacher) {
    const stats = data?.stats || {}
    return (
      <div className="page">
        <div className="hero">
          <div className="hero-content">
            <div className="hero-badge">
              <RobotOutlined /> RAG 可信命题
            </div>
            <h2>{course ? `${course.name} · 教学工作台` : '你的 RAG 智能教学空间'}</h2>
            <p>
              先检索私有知识库中的课件原文，再由大模型生成有据可查的试题；
              从出题、组卷、考试到 AI 辅助阅卷，覆盖课程随堂测试全流程。
            </p>
            <div className="hero-actions">
              <Button
                size="large"
                icon={<RobotOutlined />}
                onClick={() => navigate('/generate')}
                style={{ color: '#312e81', fontWeight: 600 }}
              >
                去 AI 出题
              </Button>
              <Button
                size="large"
                ghost
                icon={<CloudUploadOutlined />}
                onClick={() => navigate('/knowledge')}
              >
                上传课程课件
              </Button>
              <Button size="large" ghost icon={<ScheduleOutlined />} onClick={() => navigate('/exams')}>
                发布考试
              </Button>
            </div>
          </div>
        </div>

        {llmStatus && !llmStatus.llm_enabled && (
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16, borderRadius: 12 }}
            message="当前运行在离线规则引擎模式"
            description="系统仍会先检索课件原文再生成试题；在 backend/.env 中配置 LLM_API_KEY 后即可启用大模型命题与主观题 AI 评阅。"
            action={
              <Tag color="gold" style={{ marginRight: 0 }}>
                离线可运行
              </Tag>
            }
          />
        )}

        <div className="stat-grid" style={{ marginBottom: 18 }}>
          <StatCard
            icon={<CloudUploadOutlined />}
            label="知识库切片"
            value={stats.chunk_count ?? 0}
            extra={`${stats.document_count ?? 0} 份课程文档`}
            color="#4f46e5"
            bg="#eef2ff"
          />
          <StatCard
            icon={<DatabaseOutlined />}
            label="题库题目"
            value={stats.question_count ?? 0}
            extra={`已组卷 ${stats.paper_count ?? 0} 套`}
            color="#0891b2"
            bg="#ecfeff"
          />
          <StatCard
            icon={<ScheduleOutlined />}
            label="考试场次"
            value={stats.exam_count ?? 0}
            extra={`${stats.attempt_count ?? 0} 人次参与`}
            color="#7c3aed"
            bg="#f5f3ff"
          />
          <StatCard
            icon={<TrophyOutlined />}
            label="平均得分率"
            value={percent(stats.avg_percent)}
            extra={`及格率 ${percent(stats.pass_rate)}`}
            color="#059669"
            bg="#ecfdf5"
          />
        </div>

        <Row gutter={[18, 18]}>
          <Col xs={24} lg={9}>
            <Card className="section-card" title="题库题型分布" extra={<BarChartOutlined />}>
              {data?.question_types?.length ? (
                <Chart option={pieOption} height={280} />
              ) : (
                <Empty description="题库还没有题目" image={Empty.PRESENTED_IMAGE_SIMPLE} />
              )}
            </Card>
          </Col>
          <Col xs={24} lg={15}>
            <Card
              className="section-card"
              title="最近考试"
              extra={
                <Button type="link" onClick={() => navigate('/exams')}>
                  查看全部
                </Button>
              }
            >
              {data?.recent_exams?.length ? (
                <Space direction="vertical" size={12} style={{ width: '100%' }}>
                  {data.recent_exams.map((exam) => (
                    <div key={exam.id} className="soft-panel" style={{ padding: '14px 16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                        <div>
                          <div style={{ fontWeight: 600 }}>{exam.title}</div>
                          <div className="muted tiny" style={{ marginTop: 4 }}>
                            {formatDateTime(exam.start_at)} — {formatDateTime(exam.end_at)}
                          </div>
                        </div>
                        <Tag color={EXAM_STATUS[exam.status]?.color || 'default'}>
                          {EXAM_STATUS[exam.status]?.label || exam.status}
                        </Tag>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 10 }}>
                        <Progress
                          percent={Math.min(100, exam.avg_percent || 0)}
                          size="small"
                          style={{ flex: 1, margin: 0 }}
                          strokeColor={{ from: '#6366f1', to: '#06b6d4' }}
                        />
                        <span className="muted tiny">
                          {exam.submitted_count}/{exam.participant_count} 人提交 · 平均{' '}
                          {percent(exam.avg_percent)}
                        </span>
                        <Button size="small" type="link" onClick={() => navigate(`/exams/${exam.id}`)}>
                          详情
                        </Button>
                      </div>
                    </div>
                  ))}
                </Space>
              ) : (
                <Empty description="还没有考试" image={Empty.PRESENTED_IMAGE_SIMPLE} />
              )}
            </Card>
          </Col>
        </Row>

        <Row gutter={[18, 18]} style={{ marginTop: 18 }}>
          <Col xs={24} lg={12}>
            <Card className="section-card" title="快捷操作">
              <Space wrap size={12}>
                <Button icon={<CloudUploadOutlined />} onClick={() => navigate('/knowledge')}>
                  上传课件
                </Button>
                <Button icon={<RobotOutlined />} onClick={() => navigate('/generate')}>
                  AI 生成试题
                </Button>
                <Button icon={<DatabaseOutlined />} onClick={() => navigate('/questions')}>
                  管理题库
                </Button>
                <Button icon={<FileTextOutlined />} onClick={() => navigate('/papers')}>
                  智能组卷
                </Button>
                <Button icon={<BarChartOutlined />} onClick={() => navigate('/stats')}>
                  学情分析
                </Button>
              </Space>
            </Card>
          </Col>
          <Col xs={24} lg={12}>
            <Card className="section-card" title="RAG 命题链路">
              <Space direction="vertical" size={10} style={{ width: '100%' }}>
                {[
                  ['1', '上传课件 PDF / 讲义，解析为文本片段'],
                  ['2', '分块向量化，建立课程私有检索索引'],
                  ['3', '按知识点混合检索原文，作为命题依据'],
                  ['4', '大模型仅依据原文生成试题与解析'],
                  ['5', '题目保存题库，可溯源至具体课件片段'],
                ].map(([step, text]) => (
                  <div key={step} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 9,
                        background: '#eef2ff',
                        color: '#4f46e5',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 12,
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      {step}
                    </div>
                    <span style={{ fontSize: 13, color: '#475467' }}>{text}</span>
                  </div>
                ))}
              </Space>
            </Card>
          </Col>
        </Row>
      </div>
    )
  }

  const stats = data?.stats || {}
  const pending = exams.filter((item) => ['not_started', 'in_progress'].includes(item.state))
  const recent = data?.recent_results || []

  return (
    <div className="page">
      <div className="hero">
        <div className="hero-content">
          <div className="hero-badge">
            <ClockCircleOutlined /> 在线考试
          </div>
          <h2>你好，{user?.name}。准备好开始测验了吗？</h2>
          <p>
            所有考试都在课程知识范围内生成，答题过程自动保存。提交后客观题即时评分，
            主观题将由教师结合 AI 辅助评阅。
          </p>
          <div className="hero-actions">
            <Button
              size="large"
              icon={<ScheduleOutlined />}
              onClick={() => navigate('/student/exams')}
              style={{ color: '#312e81', fontWeight: 600 }}
            >
              查看我的考试
            </Button>
          </div>
        </div>
      </div>

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <StatCard
          icon={<CheckCircleOutlined />}
          label="已完成考试"
          value={stats.finished_count ?? 0}
          extra={`进行中 ${stats.in_progress_count ?? 0} 场`}
          color="#059669"
          bg="#ecfdf5"
        />
        <StatCard
          icon={<BarChartOutlined />}
          label="平均得分率"
          value={percent(stats.avg_score)}
          extra="按已结束考试统计"
          color="#4f46e5"
          bg="#eef2ff"
        />
        <StatCard
          icon={<TrophyOutlined />}
          label="最佳成绩"
          value={percent(stats.best_score)}
          extra="继续加油"
          color="#d97706"
          bg="#fffbeb"
        />
        <StatCard
          icon={<ScheduleOutlined />}
          label="可参加考试"
          value={pending.length}
          extra="含待开始与答题中"
          color="#0891b2"
          bg="#ecfeff"
        />
      </div>

      <Row gutter={[18, 18]}>
        <Col xs={24} lg={14}>
          <Card className="section-card" title="待参加考试">
            {pending.length ? (
              <Space direction="vertical" size={12} style={{ width: '100%' }}>
                {pending.map((exam) => (
                  <div key={exam.id} className="soft-panel" style={{ padding: '14px 16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <div>
                        <div style={{ fontWeight: 600 }}>{exam.title}</div>
                        <div className="muted tiny" style={{ marginTop: 4 }}>
                          {formatDateTime(exam.start_at)} — {formatDateTime(exam.end_at)} ·{' '}
                          {exam.question_count} 题 · {exam.duration_min} 分钟
                        </div>
                      </div>
                      <Button
                        type="primary"
                        size="small"
                        onClick={() => navigate(`/student/exams/${exam.id}/take`)}
                      >
                        {exam.state === 'in_progress' ? '继续答题' : '开始答题'}
                      </Button>
                    </div>
                  </div>
                ))}
              </Space>
            ) : (
              <Empty description="暂无待参加的考试" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card
            className="section-card"
            title="最近成绩"
            extra={
              <Button type="link" onClick={() => navigate('/student/exams')}>
                成绩中心
              </Button>
            }
          >
            {recent.length ? (
              <Table
                size="small"
                pagination={false}
                scroll={{ x: 620 }}
                rowKey="attempt_id"
                dataSource={recent}
                columns={[
                  { title: '考试', dataIndex: 'exam_title', ellipsis: true },
                  {
                    title: '得分',
                    dataIndex: 'score',
                    width: 90,
                    render: (value, row) => (
                      <b>
                        {value}
                        <span className="muted tiny"> / {row.total_score}</span>
                      </b>
                    ),
                  },
                  {
                    title: '',
                    width: 60,
                    render: (_, row) => (
                      <Button
                        size="small"
                        type="link"
                        onClick={() => navigate(`/student/result/${row.attempt_id}`)}
                      >
                        查看
                      </Button>
                    ),
                  },
                ]}
              />
            ) : (
              <Empty description="还没有考试记录" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </Card>
        </Col>
      </Row>
    </div>
  )
}
