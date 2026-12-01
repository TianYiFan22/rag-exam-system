import React, { useEffect, useMemo, useState } from 'react'
import { Card, Col, Empty, Row, Select, Space, Statistic, Table, Tag } from 'antd'
import { BarChartOutlined, DatabaseOutlined, RobotOutlined } from '@ant-design/icons'
import { api } from '../api'
import Chart from '../components/Chart'
import { useCourse } from '../context/CourseContext'
import { TYPE_META, percent } from '../constants'

export default function Statistics() {
  const { courseId } = useCourse()
  const [questionStats, setQuestionStats] = useState(null)
  const [exams, setExams] = useState([])
  const [examId, setExamId] = useState(null)
  const [examStats, setExamStats] = useState(null)

  useEffect(() => {
    if (!courseId) return
    api.questionStats(courseId).then(setQuestionStats).catch(() => {})
    api.exams(courseId).then((data) => {
      const items = data.items || []
      setExams(items)
      setExamId(items[0]?.id || null)
    }).catch(() => {})
  }, [courseId])

  useEffect(() => {
    if (!examId) {
      setExamStats(null)
      return
    }
    api.examStats(examId).then(setExamStats).catch(() => {})
  }, [examId])

  const typeOption = useMemo(() => {
    const data = questionStats?.types || []
    return {
      tooltip: { trigger: 'item' },
      legend: { bottom: 0, icon: 'circle' },
      color: ['#4f46e5', '#8b5cf6', '#06b6d4', '#f59e0b', '#ec4899'],
      series: [
        {
          type: 'pie',
          radius: ['45%', '70%'],
          center: ['50%', '44%'],
          itemStyle: { borderColor: '#fff', borderWidth: 3, borderRadius: 8 },
          label: { show: false },
          data: data.map((item) => ({
            name: TYPE_META[item.type]?.label || item.type,
            value: item.count,
          })),
        },
      ],
    }
  }, [questionStats])

  const difficultyOption = useMemo(() => {
    const data = questionStats?.difficulties || []
    return {
      grid: { left: 40, right: 20, top: 20, bottom: 30 },
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'category',
        data: data.map((item) => `难度 ${item.difficulty}`),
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
          barWidth: 26,
          itemStyle: { borderRadius: [8, 8, 0, 0], color: '#818cf8' },
        },
      ],
    }
  }, [questionStats])

  const tagOption = useMemo(() => {
    const data = questionStats?.tags || []
    return {
      grid: { left: 90, right: 30, top: 10, bottom: 24 },
      tooltip: { trigger: 'axis' },
      xAxis: {
        type: 'value',
        minInterval: 1,
        splitLine: { lineStyle: { color: '#f2f4f7' } },
        axisLabel: { color: '#98a2b3' },
      },
      yAxis: {
        type: 'category',
        data: data.map((item) => item.name).reverse(),
        axisLabel: { color: '#667085' },
        axisLine: { show: false },
        axisTick: { show: false },
      },
      series: [
        {
          type: 'bar',
          data: data.map((item) => item.count).reverse(),
          barWidth: 12,
          itemStyle: { borderRadius: [0, 8, 8, 0], color: '#06b6d4' },
        },
      ],
    }
  }, [questionStats])

  const distributionOption = useMemo(() => {
    if (!examStats) return {}
    const data = examStats.distribution || []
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
  }, [examStats])

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>统计分析</h1>
          <p>从题库结构到考试作答，多维分析题目质量、知识点掌握情况与学生成绩。</p>
        </div>
        <Tag icon={<BarChartOutlined />} color="geekblue" style={{ padding: '5px 12px' }}>
          数据驱动教学
        </Tag>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 18 }}>
        <Col xs={12} md={6}>
          <Card className="section-card">
            <Statistic title="题库题目总数" value={questionStats?.total || 0} prefix={<DatabaseOutlined />} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card className="section-card">
            <Statistic title="AI 生成题目" value={questionStats?.ai_generated || 0} prefix={<RobotOutlined />} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card className="section-card">
            <Statistic title="可溯源题目" value={questionStats?.with_source || 0} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card className="section-card">
            <Statistic title="覆盖题型" value={questionStats?.types?.length || 0} suffix="类" />
          </Card>
        </Col>
      </Row>

      <Row gutter={[18, 18]} style={{ marginBottom: 18 }}>
        <Col xs={24} lg={8}>
          <Card className="section-card" title="题型分布">
            {questionStats?.types?.length ? (
              <Chart option={typeOption} height={280} />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card className="section-card" title="难度分布">
            {questionStats?.difficulties?.length ? (
              <Chart option={difficultyOption} height={280} />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card className="section-card" title="标签覆盖 Top 12">
            {questionStats?.tags?.length ? (
              <Chart option={tagOption} height={280} />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </Card>
        </Col>
      </Row>

      <Card
        className="section-card"
        title="考试分析"
        extra={
          <Select
            value={examId}
            onChange={setExamId}
            placeholder="选择考试"
            style={{ minWidth: 260 }}
            options={exams.map((exam) => ({ value: exam.id, label: exam.title }))}
          />
        }
      >
        {!examStats ? (
          <Empty description="暂无考试统计" />
        ) : (
          <Space direction="vertical" size={18} style={{ width: '100%' }}>
            <Row gutter={[16, 16]}>
              <Col xs={12} md={6}>
                <Statistic title="参与人数" value={examStats.summary.participant_count} />
              </Col>
              <Col xs={12} md={6}>
                <Statistic title="平均得分率" value={percent(examStats.summary.avg_percent)} />
              </Col>
              <Col xs={12} md={6}>
                <Statistic title="及格率" value={percent(examStats.summary.pass_rate)} />
              </Col>
              <Col xs={12} md={6}>
                <Statistic title="最高得分率" value={percent(examStats.summary.max_percent)} />
              </Col>
            </Row>
            <Row gutter={[18, 18]}>
              <Col xs={24} lg={10}>
                <Card size="small" title="成绩分布">
                  <Chart option={distributionOption} height={280} />
                </Card>
              </Col>
              <Col xs={24} lg={14}>
                <Card size="small" title="学生排名">
                  <Table
                    size="small"
                    rowKey="attempt_id"
                    pagination={false}
                    scroll={{ x: 520 }}
                    dataSource={examStats.ranking || []}
                    locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} /> }}
                    columns={[
                      { title: '学生', dataIndex: 'student_name' },
                      { title: '得分', dataIndex: 'score', width: 90 },
                      {
                        title: '得分率',
                        dataIndex: 'percent',
                        width: 100,
                        render: (value) => percent(value),
                      },
                    ]}
                  />
                </Card>
              </Col>
            </Row>
          </Space>
        )}
      </Card>
    </div>
  )
}
