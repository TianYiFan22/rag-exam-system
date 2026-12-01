import React, { useEffect, useState } from 'react'
import {
  App,
  Button,
  Card,
  Empty,
  Input,
  InputNumber,
  Modal,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
} from 'antd'
import {
  DeleteOutlined,
  EyeOutlined,
  PlusOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useCourse } from '../context/CourseContext'
import { DIFFICULTY_META, TYPE_META, TYPE_OPTIONS, formatDateTime } from '../constants'

const DEFAULT_RULES = [
  { type: 'single', count: 6, score: 5, difficulty: null, tag_ids: [] },
  { type: 'multiple', count: 3, score: 8, difficulty: null, tag_ids: [] },
  { type: 'judge', count: 3, score: 4, difficulty: null, tag_ids: [] },
  { type: 'fill', count: 2, score: 5, difficulty: null, tag_ids: [] },
  { type: 'short', count: 2, score: 12, difficulty: null, tag_ids: [] },
]

export default function Papers() {
  const { message } = App.useApp()
  const { courseId } = useCourse()
  const navigate = useNavigate()
  const [papers, setPapers] = useState([])
  const [tags, setTags] = useState([])
  const [loading, setLoading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [duration, setDuration] = useState(90)
  const [rules, setRules] = useState(DEFAULT_RULES)

  const load = async () => {
    if (!courseId) return
    setLoading(true)
    try {
      const [paperData, tagData] = await Promise.all([api.papers(courseId), api.tags(courseId)])
      setPapers(paperData.items || [])
      setTags(tagData.items || [])
    } catch (error) {
      message.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [courseId])

  const totalScore = rules.reduce(
    (sum, rule) => sum + (Number(rule.count) || 0) * (Number(rule.score) || 0),
    0,
  )
  const totalCount = rules.reduce((sum, rule) => sum + (Number(rule.count) || 0), 0)

  const openModal = () => {
    setTitle('')
    setDescription('')
    setDuration(90)
    setRules(DEFAULT_RULES.map((rule) => ({ ...rule })))
    setModalOpen(true)
  }

  const updateRule = (index, field, value) => {
    setRules((prev) => prev.map((rule, i) => (i === index ? { ...rule, [field]: value } : rule)))
  }

  const generate = async () => {
    if (!title.trim()) {
      message.warning('请输入试卷名称')
      return
    }
    if (!totalCount) {
      message.warning('请至少配置一道题')
      return
    }
    setGenerating(true)
    try {
      const data = await api.generatePaper({
        course_id: courseId,
        title: title.trim(),
        description: description.trim(),
        duration_min: duration,
        rules: rules
          .filter((rule) => Number(rule.count) > 0)
          .map((rule) => ({
            type: rule.type,
            count: Number(rule.count),
            score: Number(rule.score),
            difficulty: rule.difficulty || null,
            tag_ids: rule.tag_ids || [],
          })),
        pass_ratio: 0.6,
      })
      message.success(`试卷已生成：${data.question_count} 题，满分 ${data.total_score} 分`)
      setModalOpen(false)
      navigate(`/papers/${data.id}`)
    } catch (error) {
      message.error(error.message)
    } finally {
      setGenerating(false)
    }
  }

  const remove = async (paper) => {
    try {
      await api.deletePaper(paper.id)
      message.success('试卷已删除')
      load()
    } catch (error) {
      message.error(error.message)
    }
  }

  const columns = [
    {
      title: '试卷名称',
      dataIndex: 'title',
      render: (value, row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{value}</div>
          <div className="muted tiny">{row.description || '暂无说明'}</div>
          <Space wrap size={4} style={{ marginTop: 6 }}>
            {Object.entries(row.type_count || {}).map(([type, count]) => (
              <Tag key={type} color={TYPE_META[type]?.color || 'default'}>
                {TYPE_META[type]?.label || type} {count}
              </Tag>
            ))}
          </Space>
        </div>
      ),
    },
    {
      title: '题量 / 满分',
      width: 130,
      render: (_, row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{row.question_count} 题</div>
          <div className="muted tiny">
            {row.total_score} 分 · 及格 {row.pass_score}
          </div>
        </div>
      ),
    },
    { title: '时长', dataIndex: 'duration_min', width: 90, render: (value) => `${value} 分钟` },
    {
      title: '关联考试',
      dataIndex: 'exam_count',
      width: 100,
      render: (value) => <Tag color={value ? 'green' : 'default'}>{value} 场</Tag>,
    },
    {
      title: '创建时间',
      dataIndex: 'created_at',
      width: 160,
      render: (value) => <span className="muted tiny">{formatDateTime(value)}</span>,
    },
    {
      title: '操作',
      width: 150,
      render: (_, row) => (
        <Space size={2}>
          <Button size="small" type="link" icon={<EyeOutlined />} onClick={() => navigate(`/papers/${row.id}`)}>
            查看
          </Button>
          <Popconfirm title="确定删除该试卷？" onConfirm={() => remove(row)}>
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
          <h1>智能组卷</h1>
          <p>按题型、难度与知识点标签设置蓝图，从题库智能抽题，一键生成均衡试卷。</p>
        </div>
        <Button type="primary" size="large" icon={<ThunderboltOutlined />} onClick={openModal} disabled={!courseId}>
          智能组卷
        </Button>
      </div>

      <Card className="section-card">
        <Table
          rowKey="id"
          loading={loading}
          dataSource={papers}
          columns={columns}
          pagination={false}
          scroll={{ x: 900 }}
          locale={{ emptyText: <Empty description="还没有试卷，点击右上角智能组卷" /> }}
        />
      </Card>

      <Modal
        open={modalOpen}
        title="智能组卷"
        onCancel={() => setModalOpen(false)}
        onOk={generate}
        okText="生成试卷"
        confirmLoading={generating}
        width={860}
        destroyOnClose
      >
        <Space direction="vertical" size={14} style={{ width: '100%' }}>
          <div style={{ display: 'flex', gap: 12 }}>
            <div style={{ flex: 1 }}>
              <div className="editor-label">试卷名称</div>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例如：计算机网络基础 期中测验卷" />
            </div>
            <div style={{ width: 160 }}>
              <div className="editor-label">考试时长（分钟）</div>
              <InputNumber
                min={1}
                max={600}
                value={duration}
                onChange={setDuration}
                style={{ width: '100%' }}
              />
            </div>
          </div>
          <div>
            <div className="editor-label">试卷说明</div>
            <Input.TextArea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="考试范围与说明"
            />
          </div>

          <div className="soft-panel">
            <div className="section-title" style={{ marginBottom: 10 }}>
              <h3>组卷蓝图</h3>
              <Space>
                <Tag color="geekblue">{totalCount} 题</Tag>
                <Tag color="green">{totalScore} 分</Tag>
                <Tag color="orange">及格线 {Math.round(totalScore * 0.6)} 分</Tag>
              </Space>
            </div>
            <div style={{ display: 'grid', gap: 10 }}>
              {rules.map((rule, index) => (
                <div
                  key={index}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '130px 90px 90px 150px 1fr 36px',
                    gap: 8,
                    alignItems: 'center',
                  }}
                >
                  <Select
                    value={rule.type}
                    onChange={(value) => updateRule(index, 'type', value)}
                    options={TYPE_OPTIONS}
                  />
                  <InputNumber
                    min={0}
                    max={30}
                    value={rule.count}
                    onChange={(value) => updateRule(index, 'count', value || 0)}
                    addonAfter="题"
                    style={{ width: '100%' }}
                  />
                  <InputNumber
                    min={0.5}
                    step={0.5}
                    value={rule.score}
                    onChange={(value) => updateRule(index, 'score', value || 0)}
                    addonAfter="分/题"
                    style={{ width: '100%' }}
                  />
                  <Select
                    allowClear
                    placeholder="不限难度"
                    value={rule.difficulty}
                    onChange={(value) => updateRule(index, 'difficulty', value)}
                    options={Object.entries(DIFFICULTY_META).map(([value, meta]) => ({
                      value: Number(value),
                      label: `${value} · ${meta.label}`,
                    }))}
                  />
                  <Select
                    mode="multiple"
                    allowClear
                    placeholder="不限标签"
                    value={rule.tag_ids}
                    onChange={(value) => updateRule(index, 'tag_ids', value)}
                    options={tags.map((tag) => ({ value: tag.id, label: tag.name }))}
                    maxTagCount="responsive"
                  />
                  <Button
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    onClick={() => setRules((prev) => prev.filter((_, i) => i !== index))}
                  />
                </div>
              ))}
            </div>
            <Button
              type="dashed"
              icon={<PlusOutlined />}
              style={{ marginTop: 10 }}
              onClick={() =>
                setRules((prev) => [
                  ...prev,
                  { type: 'single', count: 5, score: 5, difficulty: null, tag_ids: [] },
                ])
              }
            >
              添加题型规则
            </Button>
            <div className="muted tiny" style={{ marginTop: 8 }}>
              若某题型在筛选条件下数量不足，系统会提示并指出缺口，避免生成残缺试卷。
            </div>
          </div>
        </Space>
      </Modal>
    </div>
  )
}
