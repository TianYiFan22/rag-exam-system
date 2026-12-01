import React, { useEffect, useState } from 'react'
import {
  App,
  Button,
  Card,
  Col,
  Drawer,
  Empty,
  Input,
  Pagination,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
  Tag,
} from 'antd'
import {
  AimOutlined,
  DeleteOutlined,
  EditOutlined,
  EyeOutlined,
  PlusOutlined,
  RobotOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import { api } from '../api'
import QuestionEditor from '../components/QuestionEditor'
import QuestionView from '../components/QuestionView'
import { useCourse } from '../context/CourseContext'
import { DIFFICULTY_META, TYPE_META, TYPE_OPTIONS, difficultyMeta, typeMeta } from '../constants'

export default function QuestionBank() {
  const { message } = App.useApp()
  const { courseId } = useCourse()
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(false)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [filters, setFilters] = useState({})
  const [keyword, setKeyword] = useState('')
  const [tags, setTags] = useState([])
  const [questionStats, setQuestionStats] = useState(null)

  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [preview, setPreview] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)

  const load = async () => {
    if (!courseId) return
    setLoading(true)
    try {
      const data = await api.questions({
        course_id: courseId,
        page,
        page_size: pageSize,
        ...filters,
      })
      setItems(data.items || [])
      setTotal(data.total || 0)
    } catch (error) {
      message.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [courseId, page, pageSize, filters])

  useEffect(() => {
    if (!courseId) return
    api.tags(courseId).then((data) => setTags(data.items || [])).catch(() => {})
    api.questionStats(courseId).then(setQuestionStats).catch(() => {})
  }, [courseId])

  const openPreview = async (row) => {
    setPreview(row)
    setPreviewLoading(true)
    try {
      const detail = await api.question(row.id)
      setPreview(detail)
    } catch (error) {
      message.error(error.message)
    } finally {
      setPreviewLoading(false)
    }
  }

  const openEdit = async (row) => {
    try {
      const detail = await api.question(row.id)
      setEditing(detail)
      setEditorOpen(true)
    } catch (error) {
      message.error(error.message)
    }
  }

  const remove = async (row) => {
    try {
      await api.deleteQuestion(row.id)
      message.success('题目已删除')
      load()
      api.questionStats(courseId).then(setQuestionStats).catch(() => {})
    } catch (error) {
      message.error(error.message)
    }
  }

  const columns = [
    {
      title: '题干',
      dataIndex: 'stem',
      render: (value, row) => (
        <div>
          <div className="stem-cell">{value}</div>
          <Space wrap size={4} style={{ marginTop: 6 }}>
            <Tag color={typeMeta(row.type).color}>{typeMeta(row.type).label}</Tag>
            <Tag color={difficultyMeta(row.difficulty).color}>
              难度 {row.difficulty}
            </Tag>
            {row.ai_generated && <Tag color="purple">AI</Tag>}
            {row.source_note && <Tag color="blue">可溯源</Tag>}
          </Space>
        </div>
      ),
    },
    {
      title: '标签',
      dataIndex: 'tags',
      width: 200,
      render: (value) => (
        <Space wrap size={4}>
          {(value || []).slice(0, 3).map((tag) => (
            <Tag key={tag.id} color={tag.color}>
              {tag.name}
            </Tag>
          ))}
          {value?.length > 3 && <Tag>+{value.length - 3}</Tag>}
        </Space>
      ),
    },
    {
      title: '操作',
      width: 190,
      render: (_, row) => (
        <Space size={2}>
          <Button size="small" type="link" icon={<EyeOutlined />} onClick={() => openPreview(row)}>
            预览
          </Button>
          <Button size="small" type="link" icon={<EditOutlined />} onClick={() => openEdit(row)}>
            编辑
          </Button>
          <Popconfirm title="确定删除该题目？" onConfirm={() => remove(row)}>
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
          <h1>题库管理</h1>
          <p>管理 AI 生成与手工录入的试题，支持按题型、难度、标签筛选与溯源查看。</p>
        </div>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          size="large"
          onClick={() => {
            setEditing(null)
            setEditorOpen(true)
          }}
          disabled={!courseId}
        >
          新增题目
        </Button>
      </div>

      <Row gutter={[16, 16]} style={{ marginBottom: 18 }}>
        <Col xs={12} md={6}>
          <div className="stat-card">
            <div className="stat-icon" style={{ color: '#4f46e5', background: '#eef2ff' }}>
              <AimOutlined />
            </div>
            <div>
              <div className="stat-label">题目总数</div>
              <div className="stat-value">{questionStats?.total ?? total}</div>
            </div>
          </div>
        </Col>
        <Col xs={12} md={6}>
          <div className="stat-card">
            <div className="stat-icon" style={{ color: '#7c3aed', background: '#f5f3ff' }}>
              <RobotOutlined />
            </div>
            <div>
              <div className="stat-label">AI 生成</div>
              <div className="stat-value">{questionStats?.ai_generated ?? 0}</div>
            </div>
          </div>
        </Col>
        <Col xs={12} md={6}>
          <div className="stat-card">
            <div className="stat-icon" style={{ color: '#0891b2', background: '#ecfeff' }}>
              <SearchOutlined />
            </div>
            <div>
              <div className="stat-label">可溯源题目</div>
              <div className="stat-value">{questionStats?.with_source ?? 0}</div>
            </div>
          </div>
        </Col>
        <Col xs={12} md={6}>
          <div className="stat-card">
            <div className="stat-icon" style={{ color: '#059669', background: '#ecfdf5' }}>
              <EditOutlined />
            </div>
            <div>
              <div className="stat-label">题型覆盖</div>
              <div className="stat-value">{questionStats?.types?.length ?? 0} 类</div>
            </div>
          </div>
        </Col>
      </Row>

      <Card className="section-card">
        <Space wrap size={12} style={{ marginBottom: 16 }}>
          <Select
            allowClear
            placeholder="全部题型"
            style={{ width: 130 }}
            value={filters.type}
            onChange={(value) => {
              setPage(1)
              setFilters((prev) => ({ ...prev, type: value }))
            }}
            options={TYPE_OPTIONS}
          />
          <Select
            allowClear
            placeholder="全部难度"
            style={{ width: 130 }}
            value={filters.difficulty}
            onChange={(value) => {
              setPage(1)
              setFilters((prev) => ({ ...prev, difficulty: value }))
            }}
            options={Object.entries(DIFFICULTY_META).map(([value, meta]) => ({
              value: Number(value),
              label: `${value} · ${meta.label}`,
            }))}
          />
          <Select
            allowClear
            placeholder="全部标签"
            style={{ width: 160 }}
            value={filters.tag_id}
            onChange={(value) => {
              setPage(1)
              setFilters((prev) => ({ ...prev, tag_id: value }))
            }}
            options={tags.map((tag) => ({ value: tag.id, label: `${tag.name} (${tag.question_count})` }))}
          />
          <Input
            allowClear
            placeholder="搜索题干关键词"
            style={{ width: 240 }}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            onPressEnter={() => {
              setPage(1)
              setFilters((prev) => ({ ...prev, q: keyword.trim() || undefined }))
            }}
            suffix={<SearchOutlined style={{ color: '#98a2b3' }} />}
          />
          <Button
            onClick={() => {
              setPage(1)
              setFilters((prev) => ({ ...prev, q: keyword.trim() || undefined }))
            }}
          >
            搜索
          </Button>
          <Button
            type="text"
            onClick={() => {
              setKeyword('')
              setFilters({})
              setPage(1)
            }}
          >
            重置
          </Button>
        </Space>

        <Table
          rowKey="id"
          loading={loading}
          dataSource={items}
          columns={columns}
          pagination={false}
          scroll={{ x: 900 }}
          locale={{ emptyText: <Empty description="题库为空，去 AI 出题或手动新增" /> }}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
          <Pagination
            current={page}
            pageSize={pageSize}
            total={total}
            showSizeChanger
            showTotal={(value) => `共 ${value} 道题`}
            onChange={(nextPage, nextSize) => {
              setPage(nextPage)
              setPageSize(nextSize)
            }}
          />
        </div>
      </Card>

      <Drawer
        open={!!preview}
        onClose={() => setPreview(null)}
        width={760}
        title="题目详情"
        loading={previewLoading}
      >
        {preview && <QuestionView question={preview} showSource />}
      </Drawer>

      <QuestionEditor
        open={editorOpen}
        initial={editing}
        courseId={courseId}
        tags={tags}
        onClose={() => setEditorOpen(false)}
        onSaved={() => {
          load()
          api.questionStats(courseId).then(setQuestionStats).catch(() => {})
        }}
      />
    </div>
  )
}
