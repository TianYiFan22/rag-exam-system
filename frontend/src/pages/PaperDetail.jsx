import React, { useEffect, useMemo, useState } from 'react'
import {
  App,
  Button,
  Card,
  Col,
  Collapse,
  Empty,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Row,
  Select,
  Space,
  Spin,
  Table,
  Tag,
} from 'antd'
import {
  ArrowLeftOutlined,
  DeleteOutlined,
  PlusOutlined,
  SaveOutlined,
  ScheduleOutlined,
} from '@ant-design/icons'
import { useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import ExamFormModal from '../components/ExamFormModal'
import QuestionView from '../components/QuestionView'
import { TYPE_META, formatDateTime } from '../constants'

const DEFAULT_SCORE = { single: 5, multiple: 8, judge: 4, fill: 5, short: 12 }

export default function PaperDetail() {
  const { message } = App.useApp()
  const { paperId } = useParams()
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [paper, setPaper] = useState(null)
  const [items, setItems] = useState([])
  const [saving, setSaving] = useState(false)
  const [examOpen, setExamOpen] = useState(false)

  const [addOpen, setAddOpen] = useState(false)
  const [bankItems, setBankItems] = useState([])
  const [bankLoading, setBankLoading] = useState(false)
  const [selectedKeys, setSelectedKeys] = useState([])
  const [bankKeyword, setBankKeyword] = useState('')
  const [bankType, setBankType] = useState(null)

  const load = async () => {
    setLoading(true)
    try {
      const data = await api.paper(paperId)
      setPaper(data)
      setItems(
        (data.items || []).map((item) => ({
          question_id: item.question.id,
          score: item.score,
          question: item.question,
        })),
      )
    } catch (error) {
      message.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [paperId])

  const totalScore = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.score) || 0), 0),
    [items],
  )

  const save = async () => {
    setSaving(true)
    try {
      const data = await api.updatePaper(paperId, {
        title: paper.title,
        description: paper.description,
        duration_min: paper.duration_min,
        pass_score: paper.pass_score,
        items: items.map((item) => ({ question_id: item.question_id, score: item.score })),
      })
      setPaper(data)
      setItems(
        (data.items || []).map((item) => ({
          question_id: item.question.id,
          score: item.score,
          question: item.question,
        })),
      )
      message.success('试卷已保存')
    } catch (error) {
      message.error(error.message)
    } finally {
      setSaving(false)
    }
  }

  const removeItem = (index) => {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  const openAdd = async () => {
    setAddOpen(true)
    setSelectedKeys([])
    setBankLoading(true)
    try {
      const data = await api.questions({ course_id: paper.course_id, page: 1, page_size: 100 })
      setBankItems(data.items || [])
    } catch (error) {
      message.error(error.message)
    } finally {
      setBankLoading(false)
    }
  }

  const addSelected = () => {
    const existing = new Set(items.map((item) => item.question_id))
    const additions = bankItems
      .filter((question) => selectedKeys.includes(question.id) && !existing.has(question.id))
      .map((question) => ({
        question_id: question.id,
        score: DEFAULT_SCORE[question.type] || 5,
        question,
      }))
    setItems((prev) => [...prev, ...additions])
    setAddOpen(false)
    message.success(`已添加 ${additions.length} 道题，请记得保存试卷`)
  }

  const removePaper = async () => {
    try {
      await api.deletePaper(paperId)
      message.success('试卷已删除')
      navigate('/papers')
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
  if (!paper) return null

  const filteredBank = bankItems.filter((item) => {
    if (bankType && item.type !== bankType) return false
    if (bankKeyword && !item.stem.includes(bankKeyword)) return false
    return true
  })

  return (
    <div className="page">
      <div className="page-head">
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/papers')}>
            返回
          </Button>
          <div>
            <h1 style={{ marginBottom: 2 }}>{paper.title}</h1>
            <p>
              {paper.description || '暂无说明'} · 创建于 {formatDateTime(paper.created_at)}
            </p>
          </div>
        </Space>
        <Space wrap>
          <Button icon={<PlusOutlined />} onClick={openAdd}>
            添加题目
          </Button>
          <Button icon={<ScheduleOutlined />} onClick={() => setExamOpen(true)}>
            发布考试
          </Button>
          <Button type="primary" icon={<SaveOutlined />} loading={saving} onClick={save}>
            保存修改
          </Button>
          <Popconfirm title="确定删除该试卷？" onConfirm={removePaper}>
            <Button danger icon={<DeleteOutlined />} />
          </Popconfirm>
        </Space>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 18 }}>
        <Col xs={12} md={6}>
          <div className="stat-card">
            <div className="stat-icon" style={{ color: '#4f46e5', background: '#eef2ff' }}>
              {items.length}
            </div>
            <div>
              <div className="stat-label">题目数量</div>
              <div className="stat-value">{items.length} 题</div>
            </div>
          </div>
        </Col>
        <Col xs={12} md={6}>
          <div className="stat-card">
            <div className="stat-icon" style={{ color: '#059669', background: '#ecfdf5' }}>
              分
            </div>
            <div>
              <div className="stat-label">当前总分</div>
              <div className="stat-value">{totalScore} 分</div>
            </div>
          </div>
        </Col>
        <Col xs={12} md={6}>
          <div className="stat-card" style={{ alignItems: 'center' }}>
            <div style={{ flex: 1 }}>
              <div className="stat-label">及格线</div>
              <InputNumber
                min={0}
                max={totalScore}
                value={paper.pass_score}
                onChange={(value) => setPaper((prev) => ({ ...prev, pass_score: value || 0 }))}
                addonAfter="分"
                style={{ width: '100%', marginTop: 6 }}
              />
            </div>
          </div>
        </Col>
        <Col xs={12} md={6}>
          <div className="stat-card" style={{ alignItems: 'center' }}>
            <div style={{ flex: 1 }}>
              <div className="stat-label">答题时长</div>
              <InputNumber
                min={1}
                max={600}
                value={paper.duration_min}
                onChange={(value) => setPaper((prev) => ({ ...prev, duration_min: value || 60 }))}
                addonAfter="分钟"
                style={{ width: '100%', marginTop: 6 }}
              />
            </div>
          </div>
        </Col>
      </Row>

      <Card className="section-card" title="试卷题目">
        {items.length ? (
          <Space direction="vertical" size={14} style={{ width: '100%' }}>
            {items.map((item, index) => {
              const meta = TYPE_META[item.question.type] || {}
              return (
                <div key={item.question_id} className="question-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center' }}>
                    <Space wrap>
                      <Tag color="geekblue">第 {index + 1} 题</Tag>
                      <Tag color={meta.color}>{meta.label}</Tag>
                      <Tag color="default">难度 {item.question.difficulty}</Tag>
                    </Space>
                    <Space>
                      <span className="muted tiny">分值</span>
                      <InputNumber
                        min={0.5}
                        step={0.5}
                        value={item.score}
                        onChange={(value) =>
                          setItems((prev) =>
                            prev.map((row, i) => (i === index ? { ...row, score: value || 0 } : row)),
                          )
                        }
                        style={{ width: 80 }}
                      />
                      <Button
                        type="text"
                        danger
                        icon={<DeleteOutlined />}
                        onClick={() => removeItem(index)}
                      />
                    </Space>
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <QuestionView question={item.question} showSource={false} />
                  </div>
                </div>
              )
            })}
          </Space>
        ) : (
          <Empty description="试卷还没有题目">
            <Button type="primary" onClick={openAdd}>
              添加题目
            </Button>
          </Empty>
        )}
      </Card>

      <Modal
        open={addOpen}
        title="从题库添加题目"
        onCancel={() => setAddOpen(false)}
        onOk={addSelected}
        okText={`添加 ${selectedKeys.length} 道`}
        width={860}
        destroyOnClose
      >
        <Space wrap style={{ marginBottom: 12 }}>
          <Select
            allowClear
            placeholder="全部题型"
            value={bankType}
            onChange={setBankType}
            style={{ width: 130 }}
            options={Object.entries(TYPE_META).map(([value, meta]) => ({ value, label: meta.label }))}
          />
          <Input
            allowClear
            placeholder="搜索题干"
            value={bankKeyword}
            onChange={(e) => setBankKeyword(e.target.value)}
            style={{ width: 260 }}
          />
          <span className="muted tiny">已加载 {bankItems.length} 道（最多展示 100 道）</span>
        </Space>
        <Table
          rowKey="id"
          size="small"
          loading={bankLoading}
          dataSource={filteredBank}
          scroll={{ x: 760 }}
          pagination={{ pageSize: 6 }}
          rowSelection={{
            selectedRowKeys: selectedKeys,
            onChange: setSelectedKeys,
            preserveSelectedRowKeys: true,
          }}
          columns={[
            {
              title: '题干',
              dataIndex: 'stem',
              ellipsis: true,
            },
            {
              title: '题型',
              dataIndex: 'type',
              width: 90,
              render: (value) => (
                <Tag color={TYPE_META[value]?.color}>{TYPE_META[value]?.label || value}</Tag>
              ),
            },
            { title: '难度', dataIndex: 'difficulty', width: 70 },
          ]}
        />
      </Modal>

      <ExamFormModal
        open={examOpen}
        papers={[paper]}
        initialPaperId={paper.id}
        onClose={() => setExamOpen(false)}
        onCreated={(exam) => navigate(`/exams/${exam.id}`)}
      />
    </div>
  )
}
