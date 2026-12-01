import React, { useEffect, useMemo, useState } from 'react'
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Col,
  Collapse,
  Empty,
  Input,
  InputNumber,
  Row,
  Select,
  Space,
  Spin,
  Tag,
} from 'antd'
import {
  CheckCircleOutlined,
  FileSearchOutlined,
  RobotOutlined,
  SaveOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import QuestionView from '../components/QuestionView'
import { useCourse } from '../context/CourseContext'
import { TYPE_META } from '../constants'

const INITIAL_COUNTS = { single: 3, multiple: 2, judge: 2, fill: 2, short: 1 }

export default function Generate() {
  const { message } = App.useApp()
  const navigate = useNavigate()
  const { courseId, course } = useCourse()
  const [status, setStatus] = useState(null)
  const [docs, setDocs] = useState([])
  const [tags, setTags] = useState([])

  const [topic, setTopic] = useState('TCP 三次握手')
  const [counts, setCounts] = useState(INITIAL_COUNTS)
  const [difficulty, setDifficulty] = useState(3)
  const [tagValues, setTagValues] = useState([])
  const [documentIds, setDocumentIds] = useState([])
  const [generating, setGenerating] = useState(false)
  const [result, setResult] = useState(null)
  const [selected, setSelected] = useState([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!courseId) return
    Promise.all([api.generationStatus(), api.documents(courseId), api.tags(courseId)])
      .then(([statusData, docData, tagData]) => {
        setStatus(statusData)
        setDocs(docData.items || [])
        setTags(tagData.items || [])
      })
      .catch(() => {})
  }, [courseId])

  const total = useMemo(
    () => Object.values(counts).reduce((sum, value) => sum + (Number(value) || 0), 0),
    [counts],
  )

  const generate = async () => {
    if (!topic.trim()) {
      message.warning('请输入知识点或主题')
      return
    }
    if (total <= 0) {
      message.warning('请至少设置一种题型的数量')
      return
    }
    if (total > 20) {
      message.warning('单次最多生成 20 道题')
      return
    }
    setGenerating(true)
    setResult(null)
    try {
      const data = await api.generateQuestions({
        course_id: courseId,
        topic: topic.trim(),
        counts,
        difficulty,
        tags: tagValues,
        document_ids: documentIds.length ? documentIds : null,
        top_k: 8,
      })
      setResult(data)
      setSelected((data.questions || []).map((_, index) => index))
      if (data.notice && data.engine === 'offline') message.info(data.notice)
      else message.success(`已生成 ${data.questions.length} 道试题`)
    } catch (error) {
      message.error(error.message)
    } finally {
      setGenerating(false)
    }
  }

  const saveSelected = async () => {
    if (!selected.length) {
      message.warning('请先勾选要保存的题目')
      return
    }
    setSaving(true)
    try {
      const questions = selected.map((index) => {
        const item = result.questions[index]
        return {
          course_id: courseId,
          type: item.type,
          stem: item.stem,
          options: item.options,
          answer: item.answer,
          explanation: item.explanation,
          difficulty: item.difficulty,
          tags: item.suggested_tags || [item.knowledge_point || topic],
          source_chunk_ids: item.source_chunk_ids,
          source_note: item.source_note,
          ai_generated: true,
        }
      })
      const data = await api.bulkQuestions({ course_id: courseId, questions })
      message.success(data.message)
      navigate('/questions')
    } catch (error) {
      message.error(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>AI 出题</h1>
          <p>输入知识点，系统检索课件原文后生成试题。每道题都会记录来源片段，答案有据可查。</p>
        </div>
        <Tag icon={<RobotOutlined />} color="geekblue" style={{ padding: '5px 12px' }}>
          RAG 检索增强出题
        </Tag>
      </div>

      {status && (
        <Alert
          type={status.llm_enabled ? 'success' : 'warning'}
          showIcon
          style={{ marginBottom: 16, borderRadius: 12 }}
          message={
            status.llm_enabled
              ? `已接入大模型 ${status.model}，将严格依据检索原文命题`
              : '未配置大模型 API Key，当前使用离线规则引擎'
          }
          description={
            status.llm_enabled
              ? '生成时会先检索课程私有知识库，再把原文片段作为唯一事实依据交给模型。'
              : '离线模式仍会先检索课件原文再生成示例题。在 backend/.env 中设置 LLM_API_KEY、LLM_BASE_URL、LLM_MODEL 后，可获得更自然、更高质量的试题与 AI 评阅。'
          }
        />
      )}

      <Row gutter={[18, 18]}>
        <Col xs={24} xl={8}>
          <Card className="section-card" title="命题设置">
            <Space direction="vertical" size={16} style={{ width: '100%' }}>
              <div>
                <div className="editor-label">知识点 / 主题</div>
                <Input
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="例如：TCP 三次握手、子网掩码、DNS 解析过程"
                  size="large"
                />
                <div className="muted tiny" style={{ marginTop: 6 }}>
                  主题会用于混合检索课件原文，越具体召回越精准
                </div>
              </div>

              <div>
                <div className="editor-label">题型数量</div>
                <Space direction="vertical" size={8} style={{ width: '100%' }}>
                  {Object.entries(TYPE_META).map(([key, meta]) => (
                    <div
                      key={key}
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                    >
                      <Space>
                        <Checkbox
                          checked={(counts[key] || 0) > 0}
                          onChange={(e) =>
                            setCounts((prev) => ({
                              ...prev,
                              [key]: e.target.checked ? prev[key] || 1 : 0,
                            }))
                          }
                        />
                        <Tag color={meta.color}>{meta.label}</Tag>
                      </Space>
                      <InputNumber
                        min={0}
                        max={8}
                        value={counts[key] || 0}
                        onChange={(value) => setCounts((prev) => ({ ...prev, [key]: value || 0 }))}
                        style={{ width: 80 }}
                      />
                    </div>
                  ))}
                </Space>
                <div className="muted tiny" style={{ marginTop: 8 }}>
                  共 {total} 道，单次上限 20 道
                </div>
              </div>

              <div>
                <div className="editor-label">目标难度</div>
                <Select
                  value={difficulty}
                  onChange={setDifficulty}
                  style={{ width: '100%' }}
                  options={[
                    { value: 1, label: '1 · 入门' },
                    { value: 2, label: '2 · 简单' },
                    { value: 3, label: '3 · 中等' },
                    { value: 4, label: '4 · 较难' },
                    { value: 5, label: '5 · 困难' },
                  ]}
                />
              </div>

              <div>
                <div className="editor-label">标签建议</div>
                <Select
                  mode="tags"
                  value={tagValues}
                  onChange={setTagValues}
                  placeholder="可选，生成后会合并为题目标签"
                  options={tags.map((tag) => ({ value: tag.name, label: tag.name }))}
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <div className="editor-label">资料范围</div>
                <Select
                  mode="multiple"
                  allowClear
                  value={documentIds}
                  onChange={setDocumentIds}
                  placeholder="默认检索全部课程文档"
                  options={docs.map((doc) => ({ value: doc.id, label: doc.title }))}
                  style={{ width: '100%' }}
                />
              </div>

              <Button
                type="primary"
                size="large"
                block
                icon={<ThunderboltOutlined />}
                loading={generating}
                onClick={generate}
              >
                检索原文并生成试题
              </Button>
            </Space>
          </Card>
        </Col>

        <Col xs={24} xl={16}>
          {!result && !generating && (
            <Card className="section-card" style={{ minHeight: 500 }}>
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  <Space direction="vertical" size={4}>
                    <span style={{ fontWeight: 600, color: '#344054' }}>设置知识点后开始生成</span>
                    <span className="muted tiny">
                      AI 会先从知识库检索原文，再依据原文命题，不会脱离课件编造内容
                    </span>
                  </Space>
                }
              >
                <div className="soft-panel" style={{ maxWidth: 460, margin: '0 auto', textAlign: 'left' }}>
                  <Space direction="vertical" size={8}>
                    <span className="tiny">
                      <FileSearchOutlined style={{ color: '#4f46e5' }} /> 1. 混合召回课件原文片段
                    </span>
                    <span className="tiny">
                      <RobotOutlined style={{ color: '#4f46e5' }} /> 2. 大模型仅在原文范围内命题
                    </span>
                    <span className="tiny">
                      <CheckCircleOutlined style={{ color: '#4f46e5' }} /> 3. 保存题库并保留溯源信息
                    </span>
                  </Space>
                </div>
              </Empty>
            </Card>
          )}

          {generating && (
            <Card className="section-card" style={{ minHeight: 500 }}>
              <div style={{ padding: '80px 20px', textAlign: 'center' }}>
                <Spin size="large" />
                <div style={{ marginTop: 20, fontWeight: 600 }}>正在检索课件并生成试题…</div>
                <div className="muted tiny" style={{ marginTop: 6 }}>
                  检索原文 → 构造命题依据 → 生成题目与解析
                </div>
              </div>
            </Card>
          )}

          {result && (
            <Space direction="vertical" size={16} style={{ width: '100%' }}>
              <Alert
                type={result.engine === 'llm' ? 'success' : 'warning'}
                showIcon
                message={
                  result.engine === 'llm'
                    ? `大模型基于 ${result.retrieval_count} 个原文片段生成 ${result.questions.length} 道题`
                    : `离线规则引擎基于 ${result.retrieval_count} 个原文片段生成 ${result.questions.length} 道题`
                }
                description={result.notice || '所有题目均记录了引用的课件片段，可在题库中查看溯源。'}
              />

              <Collapse
                className="section-card"
                items={[
                  {
                    key: 'context',
                    label: `查看检索依据（${result.context.length} 个原文片段）`,
                    children: (
                      <Space direction="vertical" size={10} style={{ width: '100%' }}>
                        {result.context.map((item) => (
                          <div className="chunk-card" key={item.chunk_id}>
                            <div className="chunk-meta">
                              <Tag color="blue">{item.document}</Tag>
                              {item.page && <span>第 {item.page} 页</span>}
                              <Tag color="purple">得分 {item.score}</Tag>
                            </div>
                            <div className="chunk-content">{item.content}</div>
                          </div>
                        ))}
                      </Space>
                    ),
                  },
                ]}
              />

              <Card
                className="section-card"
                title={`生成结果（已选 ${selected.length} / ${result.questions.length}）`}
                extra={
                  <Space>
                    <Button
                      size="small"
                      onClick={() =>
                        setSelected(
                          selected.length === result.questions.length
                            ? []
                            : result.questions.map((_, index) => index),
                        )
                      }
                    >
                      {selected.length === result.questions.length ? '取消全选' : '全选'}
                    </Button>
                    <Button
                      type="primary"
                      icon={<SaveOutlined />}
                      loading={saving}
                      onClick={saveSelected}
                    >
                      保存到题库
                    </Button>
                  </Space>
                }
              >
                <Space direction="vertical" size={16} style={{ width: '100%' }}>
                  {result.questions.map((question, index) => (
                    <div
                      key={`${question.type}-${index}`}
                      className={`question-card${selected.includes(index) ? ' selected' : ''}`}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
                        <Checkbox
                          checked={selected.includes(index)}
                          onChange={(e) =>
                            setSelected((prev) =>
                              e.target.checked
                                ? [...prev, index]
                                : prev.filter((item) => item !== index),
                            )
                          }
                        >
                          <span className="muted tiny">选择第 {index + 1} 题</span>
                        </Checkbox>
                        {question.source_note && (
                          <span className="source-chip">出处：{question.source_note}</span>
                        )}
                      </div>
                      <div style={{ marginTop: 10 }}>
                        <QuestionView question={question} showSource={false} />
                      </div>
                    </div>
                  ))}
                </Space>
              </Card>
            </Space>
          )}
        </Col>
      </Row>
    </div>
  )
}
