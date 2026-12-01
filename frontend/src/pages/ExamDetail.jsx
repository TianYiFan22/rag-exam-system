import React, { useEffect, useMemo, useState } from 'react'
import {
  App,
  Button,
  Card,
  Col,
  Drawer,
  Empty,
  Input,
  InputNumber,
  Popconfirm,
  Progress,
  Row,
  Segmented,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
} from 'antd'
import {
  ArrowLeftOutlined,
  CheckCircleOutlined,
  RobotOutlined,
  SaveOutlined,
  TeamOutlined,
  TrophyOutlined,
} from '@ant-design/icons'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import Chart from '../components/Chart'
import QuestionView from '../components/QuestionView'
import {
  ATTEMPT_STATUS,
  EXAM_STATUS,
  TYPE_META,
  displayAnswer,
  formatDateTime,
  percent,
} from '../constants'

export default function ExamDetail() {
  const { message } = App.useApp()
  const { examId } = useParams()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [exam, setExam] = useState(null)
  const [stats, setStats] = useState(null)
  const [tab, setTab] = useState('overview')
  const [batchLoading, setBatchLoading] = useState(false)

  const [drawerOpen, setDrawerOpen] = useState(false)
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [gradeValues, setGradeValues] = useState({})
  const [savingGrade, setSavingGrade] = useState(false)
  const [aiLoading, setAiLoading] = useState(false)

  const load = async (withLoading = true) => {
    if (withLoading) setLoading(true)
    try {
      const [examData, statsData] = await Promise.all([api.exam(examId), api.examStats(examId)])
      setExam(examData)
      setStats(statsData)
    } catch (error) {
      message.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [examId])

  const distributionOption = useMemo(() => {
    const data = stats?.distribution || []
    return {
      grid: { left: 40, right: 20, top: 20, bottom: 30 },
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'category',
        data: data.map((item) => item.range),
        axisLine: { lineStyle: { color: '#e4e7ec' } },
        axisLabel: { color: '#667085' },
      },
      yAxis: {
        type: 'value',
        minInterval: 1,
        splitLine: { lineStyle: { color: '#f2f4f7' } },
        axisLabel: { color: '#98a2b3' },
      },
      series: [
        {
          type: 'bar',
          data: data.map((item) => item.count),
          barWidth: 34,
          itemStyle: {
            borderRadius: [8, 8, 0, 0],
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: '#6366f1' },
                { offset: 1, color: '#a5b4fc' },
              ],
            },
          },
        },
      ],
    }
  }, [stats])

  const questionOption = useMemo(() => {
    const data = (stats?.questions || []).slice(0, 12)
    return {
      grid: { left: 110, right: 30, top: 14, bottom: 24 },
      tooltip: {
        trigger: 'axis',
        formatter: (params) => {
          const item = data[params[0]?.dataIndex]
          return `第 ${item?.seq} 题：${item?.avg_rate}%<br/>${item?.stem || ''}`
        },
      },
      xAxis: {
        type: 'value',
        max: 100,
        splitLine: { lineStyle: { color: '#f2f4f7' } },
        axisLabel: { color: '#98a2b3', formatter: '{value}%' },
      },
      yAxis: {
        type: 'category',
        data: data.map((item) => `第 ${item.seq} 题`),
        axisLabel: { color: '#667085' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          type: 'bar',
          data: data.map((item) => item.avg_rate),
          barWidth: 14,
          itemStyle: {
            borderRadius: [0, 8, 8, 0],
            color: (params) => {
              const value = params.value
              if (value >= 80) return '#34d399'
              if (value >= 60) return '#fbbf24'
              return '#fb7185'
            },
          },
          label: { show: true, position: 'right', formatter: '{c}%', color: '#667085', fontSize: 11 },
        },
      ],
    }
  }, [stats])

  const tagOption = useMemo(() => {
    const data = stats?.tags || []
    return {
      grid: { left: 100, right: 40, top: 10, bottom: 24 },
      tooltip: { trigger: 'axis', formatter: '{b}: {c}%' },
      xAxis: {
        type: 'value',
        max: 100,
        splitLine: { lineStyle: { color: '#f2f4f7' } },
        axisLabel: { color: '#98a2b3', formatter: '{value}%' },
      },
      yAxis: {
        type: 'category',
        data: data.map((item) => item.name),
        axisLabel: { color: '#667085' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          type: 'bar',
          data: data.map((item) => item.avg_rate),
          barWidth: 14,
          itemStyle: { borderRadius: [0, 8, 8, 0], color: '#818cf8' },
          label: { show: true, position: 'right', formatter: '{c}%', color: '#667085', fontSize: 11 },
        },
      ],
    }
  }, [stats])

  const openGrading = async (attemptId) => {
    setDrawerOpen(true)
    setDetail(null)
    setDetailLoading(true)
    try {
      const data = await api.attemptDetail(attemptId)
      setDetail(data)
      const values = {}
      ;(data.items || []).forEach((item) => {
        values[item.question.id] = {
          score: item.earned_score ?? 0,
          feedback: item.feedback || '',
        }
      })
      setGradeValues(values)
    } catch (error) {
      message.error(error.message)
    } finally {
      setDetailLoading(false)
    }
  }

  const refreshAfterGrading = () => {
    load(false)
  }

  const saveGrade = async () => {
    if (!detail) return
    setSavingGrade(true)
    try {
      const items = Object.entries(gradeValues).map(([questionId, value]) => ({
        question_id: Number(questionId),
        score: Number(value.score) || 0,
        feedback: value.feedback || '',
      }))
      await api.manualGrade(detail.attempt.id, items)
      message.success('阅卷结果已保存')
      const fresh = await api.attemptDetail(detail.attempt.id)
      setDetail(fresh)
      refreshAfterGrading()
    } catch (error) {
      message.error(error.message)
    } finally {
      setSavingGrade(false)
    }
  }

  const aiGradeCurrent = async () => {
    if (!detail) return
    setAiLoading(true)
    try {
      await api.aiGrade(detail.attempt.id, true)
      const fresh = await api.attemptDetail(detail.attempt.id)
      setDetail(fresh)
      const values = {}
      ;(fresh.items || []).forEach((item) => {
        values[item.question.id] = {
          score: item.earned_score ?? 0,
          feedback: item.feedback || '',
        }
      })
      setGradeValues(values)
      message.success('AI 辅助评阅完成，可继续人工调整')
      refreshAfterGrading()
    } catch (error) {
      message.error(error.message)
    } finally {
      setAiLoading(false)
    }
  }

  const batchAiGrade = async () => {
    if (!exam) return
    const pending = (exam.attempts || []).filter((item) => item.status === 'submitted')
    if (!pending.length) {
      message.info('没有待阅卷的答卷')
      return
    }
    setBatchLoading(true)
    try {
      for (const attempt of pending) {
        await api.aiGrade(attempt.id, false)
      }
      message.success(`已完成 ${pending.length} 份答卷的 AI 辅助评阅`)
      load(false)
    } catch (error) {
      message.error(error.message)
    } finally {
      setBatchLoading(false)
    }
  }

  const changeStatus = async (status) => {
    try {
      await api.updateExam(examId, { status })
      message.success(status === 'closed' ? '考试已关闭' : '考试已发布')
      load(false)
    } catch (error) {
      message.error(error.message)
    }
  }

  if (loading) {
    return (
      <div className="page" style={{ textAlign: 'center', paddingTop: 120 }}>
        <Spin size="large" />
      </div>
    )
  }
  if (!exam || !stats) return null

  const summary = stats.summary || {}
  const attemptColumns = [
    {
      title: '学生',
      dataIndex: 'student_name',
      render: (value, row) => (
        <Space>
          <div className="stat-icon" style={{ width: 32, height: 32, fontSize: 13, color: '#4f46e5', background: '#eef2ff' }}>
            {value?.slice(0, 1)}
          </div>
          {value}
        </Space>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 110,
      render: (value) => (
        <Tag color={ATTEMPT_STATUS[value]?.color || 'default'}>
          {ATTEMPT_STATUS[value]?.label || value}
        </Tag>
      ),
    },
    {
      title: '得分',
      width: 120,
      render: (_, row) => (
        <div>
          <b>{row.score}</b>
          <span className="muted tiny"> / {exam.paper?.total_score || stats.exam.total_score}</span>
        </div>
      ),
    },
    {
      title: '提交时间',
      dataIndex: 'submitted_at',
      width: 170,
      render: (value) => <span className="tiny muted">{formatDateTime(value)}</span>,
    },
    {
      title: '操作',
      width: 120,
      render: (_, row) => (
        <Button size="small" type="primary" ghost onClick={() => openGrading(row.id)}>
          阅卷 / 查看
        </Button>
      ),
    },
  ]

  return (
    <div className="page">
      <div className="page-head">
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/exams')}>
            返回
          </Button>
          <div>
            <h1 style={{ marginBottom: 2 }}>{exam.title}</h1>
            <p>
              {exam.paper_title} · {exam.question_count} 题 · 满分 {exam.total_score} 分 ·{' '}
              {formatDateTime(exam.start_at)} 至 {formatDateTime(exam.end_at)}
            </p>
          </div>
        </Space>
        <Space>
          <Tag color={EXAM_STATUS[exam.status]?.color}>
            {EXAM_STATUS[exam.status]?.label || exam.status}
          </Tag>
          {exam.status === 'published' ? (
            <Button onClick={() => changeStatus('closed')}>关闭考试</Button>
          ) : (
            <Button onClick={() => changeStatus('published')}>发布考试</Button>
          )}
          <Button
            icon={<RobotOutlined />}
            loading={batchLoading}
            onClick={batchAiGrade}
          >
            AI 批量评阅
          </Button>
        </Space>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 18 }}>
        <Col xs={12} md={6}>
          <div className="stat-card">
            <div className="stat-icon" style={{ color: '#4f46e5', background: '#eef2ff' }}>
              <TeamOutlined />
            </div>
            <div>
              <div className="stat-label">参与人数</div>
              <div className="stat-value">{summary.participant_count ?? 0}</div>
              <div className="stat-extra">{summary.submitted_count ?? 0} 人已提交</div>
            </div>
          </div>
        </Col>
        <Col xs={12} md={6}>
          <div className="stat-card">
            <div className="stat-icon" style={{ color: '#059669', background: '#ecfdf5' }}>
              <TrophyOutlined />
            </div>
            <div>
              <div className="stat-label">平均得分率</div>
              <div className="stat-value">{percent(summary.avg_percent)}</div>
              <div className="stat-extra">
                最高 {percent(summary.max_percent)} / 最低 {percent(summary.min_percent)}
              </div>
            </div>
          </div>
        </Col>
        <Col xs={12} md={6}>
          <div className="stat-card">
            <div className="stat-icon" style={{ color: '#d97706', background: '#fffbeb' }}>
              <CheckCircleOutlined />
            </div>
            <div>
              <div className="stat-label">及格率</div>
              <div className="stat-value">{percent(summary.pass_rate)}</div>
              <div className="stat-extra">及格线 {stats.exam.pass_score} 分</div>
            </div>
          </div>
        </Col>
        <Col xs={12} md={6}>
          <div className="stat-card">
            <div className="stat-icon" style={{ color: '#7c3aed', background: '#f5f3ff' }}>
              <RobotOutlined />
            </div>
            <div>
              <div className="stat-label">待阅卷</div>
              <div className="stat-value">{summary.submitted_count - summary.graded_count}</div>
              <div className="stat-extra">支持 AI 辅助评阅</div>
            </div>
          </div>
        </Col>
      </Row>

      <Tabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'overview',
            label: '考试概览',
            children: (
              <Row gutter={[18, 18]}>
                <Col xs={24} lg={10}>
                  <Card className="section-card" title="成绩分布（得分率）">
                    <Chart option={distributionOption} height={300} />
                  </Card>
                </Col>
                <Col xs={24} lg={14}>
                  <Card className="section-card" title="知识点掌握情况">
                    {stats.tags?.length ? (
                      <Chart option={tagOption} height={300} />
                    ) : (
                      <Empty description="题目尚未关联标签" image={Empty.PRESENTED_IMAGE_SIMPLE} />
                    )}
                  </Card>
                </Col>
                <Col xs={24} lg={14}>
                  <Card className="section-card" title="题目得分率">
                    {stats.questions?.length ? (
                      <Chart option={questionOption} height={360} />
                    ) : (
                      <Empty description="暂无数据" image={Empty.PRESENTED_IMAGE_SIMPLE} />
                    )}
                  </Card>
                </Col>
                <Col xs={24} lg={10}>
                  <Card className="section-card" title="学生排名">
                    <Table
                      size="small"
                      rowKey="attempt_id"
                      pagination={false}
                      scroll={{ x: 480 }}
                      dataSource={stats.ranking || []}
                      locale={{ emptyText: <Empty description="暂无已提交答卷" image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
                      columns={[
                        {
                          title: '排名',
                          width: 60,
                          render: (_, __, index) => (
                            <Tag color={index < 3 ? 'gold' : 'default'}>{index + 1}</Tag>
                          ),
                        },
                        { title: '学生', dataIndex: 'student_name' },
                        { title: '得分', dataIndex: 'score', width: 80 },
                        {
                          title: '得分率',
                          dataIndex: 'percent',
                          width: 90,
                          render: (value) => <span>{percent(value)}</span>,
                        },
                      ]}
                    />
                  </Card>
                </Col>
              </Row>
            ),
          },
          {
            key: 'grading',
            label: '成绩与阅卷',
            children: (
              <Card className="section-card" title="学生答卷">
                <Table
                  rowKey="id"
                  dataSource={exam.attempts || []}
                  pagination={false}
                  scroll={{ x: 900 }}
                  columns={attemptColumns}
                  locale={{ emptyText: <Empty description="还没有学生参加考试" /> }}
                />
              </Card>
            ),
          },
        ]}
      />

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        width={920}
        title={detail ? `${detail.attempt.student_name} 的答卷` : '答卷详情'}
        extra={
          detail && (
            <Space>
              <Button icon={<RobotOutlined />} loading={aiLoading} onClick={aiGradeCurrent}>
                AI 辅助评阅
              </Button>
              <Button type="primary" icon={<SaveOutlined />} loading={savingGrade} onClick={saveGrade}>
                保存阅卷
              </Button>
            </Space>
          )
        }
      >
        {detailLoading || !detail ? (
          <div style={{ textAlign: 'center', padding: 80 }}>
            <Spin />
          </div>
        ) : (
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <div className="soft-panel">
              <Space size={28} wrap>
                <div>
                  <div className="muted tiny">总分</div>
                  <div style={{ fontSize: 26, fontWeight: 700 }}>
                    {detail.attempt.score}
                    <span className="muted tiny"> / {detail.total_score}</span>
                  </div>
                </div>
                <div>
                  <div className="muted tiny">客观题</div>
                  <div style={{ fontSize: 20, fontWeight: 600 }}>{detail.attempt.objective_score}</div>
                </div>
                <div>
                  <div className="muted tiny">主观题</div>
                  <div style={{ fontSize: 20, fontWeight: 600 }}>{detail.attempt.subjective_score}</div>
                </div>
                <div>
                  <div className="muted tiny">状态</div>
                  <Tag color={ATTEMPT_STATUS[detail.attempt.status]?.color}>
                    {ATTEMPT_STATUS[detail.attempt.status]?.label}
                  </Tag>
                </div>
              </Space>
            </div>

            {(detail.items || []).map((item, index) => {
              const question = item.question
              const isShort = question.type === 'short'
              const value = gradeValues[question.id] || { score: 0, feedback: '' }
              return (
                <div className="question-card" key={question.id}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                    <Space wrap>
                      <Tag color="geekblue">第 {item.seq || index + 1} 题</Tag>
                      <Tag color={TYPE_META[question.type]?.color}>{TYPE_META[question.type]?.label}</Tag>
                      <Tag color={item.graded ? 'green' : 'orange'}>
                        {item.graded ? '已评' : '待评'} · {item.earned_score ?? 0}/{item.score} 分
                      </Tag>
                    </Space>
                    <Space>
                      <span className="muted tiny">得分</span>
                      <InputNumber
                        min={0}
                        max={item.score}
                        step={0.5}
                        value={value.score}
                        onChange={(score) =>
                          setGradeValues((prev) => ({
                            ...prev,
                            [question.id]: { ...prev[question.id], score: score || 0 },
                          }))
                        }
                        style={{ width: 80 }}
                      />
                    </Space>
                  </div>

                  <div style={{ marginTop: 10 }}>
                    <QuestionView question={question} showAnswer={false} showSource={false} />
                  </div>

                  <div className="soft-panel" style={{ marginTop: 10, padding: 12 }}>
                    <div className="muted tiny">学生答案</div>
                    <div style={{ fontSize: 13, lineHeight: 1.8, marginTop: 4 }}>
                      {displayAnswer(question, item.student_answer)}
                    </div>
                  </div>

                  <div className="answer-box" style={{ marginTop: 8 }}>
                    <div className="tiny" style={{ fontWeight: 600 }}>
                      参考答案
                    </div>
                    <div>{displayAnswer(question, question.answer)}</div>
                  </div>

                  {isShort && (
                    <div style={{ marginTop: 10 }}>
                      <div className="muted tiny" style={{ marginBottom: 4 }}>
                        评语 / 改进建议
                      </div>
                      <Input.TextArea
                        rows={2}
                        value={value.feedback}
                        onChange={(e) =>
                          setGradeValues((prev) => ({
                            ...prev,
                            [question.id]: { ...prev[question.id], feedback: e.target.value },
                          }))
                        }
                        placeholder="可填写评语，或点击右上角 AI 辅助评阅自动生成"
                      />
                    </div>
                  )}
                  {!isShort && item.feedback && (
                    <div className="muted tiny" style={{ marginTop: 8 }}>
                      自动评分说明：{item.feedback}
                    </div>
                  )}
                </div>
              )
            })}
          </Space>
        )}
      </Drawer>
    </div>
  )
}
