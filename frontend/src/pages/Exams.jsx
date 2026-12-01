import React, { useEffect, useState } from 'react'
import { App, Button, Card, Empty, Popconfirm, Space, Table, Tag } from 'antd'
import { DeleteOutlined, EyeOutlined, PlusOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import ExamFormModal from '../components/ExamFormModal'
import { useCourse } from '../context/CourseContext'
import { EXAM_STATUS, formatDateTime } from '../constants'

export default function Exams() {
  const { message } = App.useApp()
  const { courseId } = useCourse()
  const navigate = useNavigate()
  const [exams, setExams] = useState([])
  const [papers, setPapers] = useState([])
  const [loading, setLoading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)

  const load = async () => {
    if (!courseId) return
    setLoading(true)
    try {
      const [examData, paperData] = await Promise.all([api.exams(courseId), api.papers(courseId)])
      setExams(examData.items || [])
      setPapers(paperData.items || [])
    } catch (error) {
      message.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [courseId])

  const changeStatus = async (exam, status) => {
    try {
      await api.updateExam(exam.id, { status })
      message.success(status === 'closed' ? '考试已关闭' : '考试已发布')
      load()
    } catch (error) {
      message.error(error.message)
    }
  }

  const remove = async (exam) => {
    try {
      await api.deleteExam(exam.id)
      message.success('考试已删除')
      load()
    } catch (error) {
      message.error(error.message)
    }
  }

  const columns = [
    {
      title: '考试名称',
      dataIndex: 'title',
      render: (value, row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{value}</div>
          <div className="muted tiny">{row.paper_title}</div>
        </div>
      ),
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      render: (value) => (
        <Tag color={EXAM_STATUS[value]?.color || 'default'}>
          {EXAM_STATUS[value]?.label || value}
        </Tag>
      ),
    },
    {
      title: '开放时间',
      width: 190,
      render: (_, row) => (
        <div className="tiny">
          <div>{formatDateTime(row.start_at)}</div>
          <div className="muted">至 {formatDateTime(row.end_at)}</div>
        </div>
      ),
    },
    {
      title: '试卷',
      width: 150,
      render: (_, row) => (
        <span className="tiny">
          {row.question_count} 题 · {row.total_score} 分 · {row.duration_min} 分钟
        </span>
      ),
    },
    {
      title: '参与情况',
      width: 120,
      render: (_, row) => (
        <div>
          <b>{row.submitted_count}</b>
          <span className="muted tiny"> / {row.participant_count} 人提交</span>
        </div>
      ),
    },
    {
      title: '操作',
      width: 200,
      render: (_, row) => (
        <Space size={2}>
          <Button size="small" type="link" icon={<EyeOutlined />} onClick={() => navigate(`/exams/${row.id}`)}>
            详情
          </Button>
          {row.status === 'published' ? (
            <Button size="small" type="link" onClick={() => changeStatus(row, 'closed')}>
              关闭
            </Button>
          ) : (
            <Button size="small" type="link" onClick={() => changeStatus(row, 'published')}>
              发布
            </Button>
          )}
          <Popconfirm title="删除考试及所有答题记录？" onConfirm={() => remove(row)}>
            <Button size="small" type="link" danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      ),
    },
  ]

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>考试管理</h1>
          <p>基于试卷发布考试，学生在线作答；客观题自动评分，主观题支持 AI 辅助评阅。</p>
        </div>
        <Button
          type="primary"
          size="large"
          icon={<PlusOutlined />}
          disabled={!papers.length}
          onClick={() => setModalOpen(true)}
        >
          发布考试
        </Button>
      </div>

      <Card className="section-card">
        <Table
          rowKey="id"
          loading={loading}
          dataSource={exams}
          columns={columns}
          pagination={false}
          scroll={{ x: 980 }}
          locale={{
            emptyText: (
              <Empty
                description={
                  papers.length ? '还没有考试，点击右上角发布考试' : '请先在“智能组卷”中生成试卷'
                }
              />
            ),
          }}
        />
      </Card>

      <ExamFormModal
        open={modalOpen}
        papers={papers}
        onClose={() => setModalOpen(false)}
        onCreated={(exam) => navigate(`/exams/${exam.id}`)}
      />
    </div>
  )
}
