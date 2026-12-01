import React, { useEffect, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Card,
  Drawer,
  Empty,
  Input,
  Pagination,
  Popconfirm,
  Space,
  Table,
  Tag,
  Upload,
} from 'antd'
import {
  CloudUploadOutlined,
  DeleteOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  InboxOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import { api } from '../api'
import { useCourse } from '../context/CourseContext'
import { formatDateTime } from '../constants'

const { Dragger } = Upload

export default function Knowledge() {
  const { message } = App.useApp()
  const { courseId, course } = useCourse()
  const [docs, setDocs] = useState([])
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)

  const [chunkDoc, setChunkDoc] = useState(null)
  const [chunks, setChunks] = useState([])
  const [chunkPage, setChunkPage] = useState(1)
  const [chunkTotal, setChunkTotal] = useState(0)
  const [chunkLoading, setChunkLoading] = useState(false)

  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [results, setResults] = useState(null)

  const loadDocs = async () => {
    if (!courseId) return
    setLoading(true)
    try {
      const data = await api.documents(courseId)
      setDocs(data.items || [])
    } catch (error) {
      message.error(error.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDocs()
    setResults(null)
  }, [courseId])

  const uploadRequest = async ({ file, onSuccess, onError }) => {
    if (!courseId) {
      message.warning('请先选择课程')
      onError?.(new Error('no course'))
      return
    }
    setUploading(true)
    try {
      const doc = await api.uploadDocument(courseId, file)
      message.success(`《${doc.title}》已解析 ${doc.pages} 页，生成 ${doc.chunk_count} 个知识片段`)
      onSuccess?.(doc)
      loadDocs()
    } catch (error) {
      message.error(error.message)
      onError?.(error)
    } finally {
      setUploading(false)
    }
  }

  const removeDoc = async (doc) => {
    try {
      await api.deleteDocument(doc.id)
      message.success('已删除文档及其向量索引')
      loadDocs()
    } catch (error) {
      message.error(error.message)
    }
  }

  const openChunks = async (doc, page = 1) => {
    setChunkDoc(doc)
    setChunkPage(page)
    setChunkLoading(true)
    try {
      const data = await api.chunks(doc.id, { page, page_size: 10 })
      setChunks(data.items || [])
      setChunkTotal(data.total || 0)
    } catch (error) {
      message.error(error.message)
    } finally {
      setChunkLoading(false)
    }
  }

  const doSearch = async () => {
    if (!query.trim() || !courseId) return
    setSearching(true)
    try {
      const data = await api.searchKnowledge({ course_id: courseId, q: query.trim(), top_k: 8 })
      setResults(data.items || [])
    } catch (error) {
      message.error(error.message)
    } finally {
      setSearching(false)
    }
  }

  const columns = [
    {
      title: '文档',
      dataIndex: 'title',
      render: (value, row) => (
        <Space>
          <div className="stat-icon" style={{ width: 34, height: 34, fontSize: 15, color: '#4f46e5', background: '#eef2ff' }}>
            <FileTextOutlined />
          </div>
          <div>
            <div style={{ fontWeight: 600 }}>{value}</div>
            <div className="muted tiny">{row.filename}</div>
          </div>
        </Space>
      ),
    },
    { title: '类型', dataIndex: 'ext', width: 80, render: (value) => <Tag>{value.toUpperCase()}</Tag> },
    { title: '页数', dataIndex: 'pages', width: 80 },
    {
      title: '知识片段',
      dataIndex: 'chunk_count',
      width: 100,
      render: (value) => <Tag color="geekblue">{value} 片</Tag>,
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 90,
      render: (value) =>
        value === 'ready' ? <Tag color="green">已索引</Tag> : <Tag color="red">解析失败</Tag>,
    },
    {
      title: '上传时间',
      dataIndex: 'created_at',
      width: 170,
      render: (value) => <span className="muted tiny">{formatDateTime(value)}</span>,
    },
    {
      title: '操作',
      width: 180,
      render: (_, row) => (
        <Space size={4}>
          <Button size="small" type="link" onClick={() => openChunks(row)}>
            查看片段
          </Button>
          <Popconfirm title="删除后向量索引也会移除，确定？" onConfirm={() => removeDoc(row)}>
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
          <h1>知识库</h1>
          <p>上传课程课件与讲义，构建课程私有的向量知识库，作为 AI 命题的唯一事实来源。</p>
        </div>
        <Tag color="geekblue" style={{ padding: '5px 12px' }}>
          {course?.name || '未选择课程'}
        </Tag>
      </div>

      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16, borderRadius: 12 }}
        message="支持的资料格式"
        description="PDF（可提取文本，扫描版需先 OCR）、TXT、Markdown。系统会按语义自动分块并生成向量，用于后续按知识点检索原文。"
      />

      <Card className="section-card" style={{ marginBottom: 18 }}>
        <Dragger
          accept=".pdf,.txt,.md,.markdown"
          multiple={false}
          showUploadList={false}
          customRequest={uploadRequest}
          disabled={!courseId || uploading}
          style={{ background: '#fafbff', borderRadius: 14 }}
        >
          <p className="ant-upload-drag-icon">
            <InboxOutlined style={{ color: '#4f46e5', fontSize: 42 }} />
          </p>
          <p className="ant-upload-text" style={{ fontWeight: 600 }}>
            {uploading ? '正在解析并建立索引…' : '点击或拖拽课件到此处上传'}
          </p>
          <p className="ant-upload-hint">
            上传后自动完成文本解析、语义分块与向量化，单文件不超过 30 MB
          </p>
        </Dragger>
      </Card>

      <Card
        className="section-card"
        title={`课程文档（${docs.length}）`}
        extra={
          <Button icon={<CloudUploadOutlined />} onClick={loadDocs} loading={loading}>
            刷新
          </Button>
        }
        style={{ marginBottom: 18 }}
      >
        <Table
          rowKey="id"
          size="middle"
          loading={loading}
          dataSource={docs}
          columns={columns}
          pagination={false}
          scroll={{ x: 900 }}
          locale={{ emptyText: <Empty description="还没有上传课件" /> }}
        />
      </Card>

      <Card
        className="section-card"
        title="检索测试"
        extra={<span className="muted tiny">验证知识库召回效果</span>}
      >
        <Space.Compact style={{ width: '100%', maxWidth: 720 }}>
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onPressEnter={doSearch}
            placeholder="输入知识点或问题，例如：TCP 三次握手的过程"
            allowClear
          />
          <Button type="primary" icon={<SearchOutlined />} loading={searching} onClick={doSearch}>
            检索原文
          </Button>
        </Space.Compact>

        {results && (
          <div style={{ marginTop: 16 }}>
            <div className="muted tiny" style={{ marginBottom: 8 }}>
              <FileSearchOutlined /> 命中 {results.length} 个原文片段（BM25 + 向量混合召回）
            </div>
            {results.length ? (
              results.map((item) => (
                <div className="chunk-card" key={item.chunk_id}>
                  <div className="chunk-meta">
                    <Tag color="blue">{item.document}</Tag>
                    {item.page && <span>第 {item.page} 页</span>}
                    <Tag color="purple">综合得分 {item.score}</Tag>
                    <span>BM25 {item.bm25}</span>
                    <span>向量 {item.vector_score}</span>
                  </div>
                  <div className="chunk-content">{item.content}</div>
                </div>
              ))
            ) : (
              <Empty description="没有检索到相关内容" image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </div>
        )}
      </Card>

      <Drawer
        open={!!chunkDoc}
        onClose={() => setChunkDoc(null)}
        width={720}
        title={chunkDoc ? `${chunkDoc.title} · 知识片段` : ''}
      >
        <div className="muted tiny" style={{ marginBottom: 12 }}>
          共 {chunkTotal} 个片段，已按顺序展示。AI 出题时引用的正是这些片段。
        </div>
        <div style={{ maxHeight: 'calc(100vh - 220px)', overflow: 'auto' }}>
          {chunks.map((chunk) => (
            <div className="chunk-card" key={chunk.id}>
              <div className="chunk-meta">
                <Tag>#{chunk.seq}</Tag>
                {chunk.page && <span>第 {chunk.page} 页</span>}
                <span>{chunk.content.length} 字</span>
              </div>
              <div className="chunk-content">{chunk.content}</div>
            </div>
          ))}
        </div>
        <Pagination
          style={{ marginTop: 16, textAlign: 'center' }}
          current={chunkPage}
          pageSize={10}
          total={chunkTotal}
          showSizeChanger={false}
          onChange={(page) => openChunks(chunkDoc, page)}
          disabled={chunkLoading}
        />
      </Drawer>
    </div>
  )
}
