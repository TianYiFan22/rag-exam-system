import React, { useEffect, useMemo, useState } from 'react'
import { App, Button, Checkbox, Divider, Input, Modal, Radio, Select, Space, Tag } from 'antd'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { api } from '../api'
import { DIFFICULTY_META, TYPE_OPTIONS } from '../constants'

const LETTERS = 'ABCDEFGH'

export default function QuestionEditor({ open, initial, courseId, tags, onClose, onSaved }) {
  const { message } = App.useApp()
  const [type, setType] = useState('single')
  const [stem, setStem] = useState('')
  const [options, setOptions] = useState(['', '', '', ''])
  const [choiceAnswer, setChoiceAnswer] = useState([])
  const [judgeAnswer, setJudgeAnswer] = useState('正确')
  const [textAnswer, setTextAnswer] = useState('')
  const [explanation, setExplanation] = useState('')
  const [difficulty, setDifficulty] = useState(3)
  const [tagValues, setTagValues] = useState([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    const q = initial || {}
    const qtype = q.type || 'single'
    setType(qtype)
    setStem(q.stem || '')
    setOptions(
      qtype === 'single' || qtype === 'multiple'
        ? q.options?.length
          ? [...q.options]
          : ['', '', '', '']
        : [],
    )
    setChoiceAnswer(
      (qtype === 'single' || qtype === 'multiple') && Array.isArray(q.answer) ? [...q.answer] : [],
    )
    setJudgeAnswer(qtype === 'judge' && q.answer?.[0] ? q.answer[0] : '正确')
    setTextAnswer(
      qtype === 'fill' || qtype === 'short' ? q.answer?.[0] || '' : '',
    )
    setExplanation(q.explanation || '')
    setDifficulty(q.difficulty || 3)
    setTagValues((q.tags || []).map((tag) => tag.name || tag))
    setSaving(false)
  }, [open, initial])

  const tagOptions = useMemo(
    () => (tags || []).map((tag) => ({ value: tag.name, label: tag.name })),
    [tags],
  )

  const changeType = (value) => {
    setType(value)
    setChoiceAnswer([])
    setJudgeAnswer('正确')
    setTextAnswer('')
    if (value === 'single' || value === 'multiple') {
      setOptions((prev) => (prev?.length ? prev : ['', '', '', '']))
    } else {
      setOptions([])
    }
  }

  const updateOption = (index, value) => {
    setOptions((prev) => prev.map((item, i) => (i === index ? value : item)))
  }

  const addOption = () => {
    if (options.length >= 8) return
    setOptions((prev) => [...prev, ''])
  }

  const removeOption = (index) => {
    if (options.length <= 2) return
    setOptions((prev) => prev.filter((_, i) => i !== index))
    const letter = LETTERS[index]
    setChoiceAnswer((prev) =>
      prev
        .filter((item) => item !== letter)
        .map((item) => {
          const idx = LETTERS.indexOf(item)
          return idx > index ? LETTERS[idx - 1] : item
        }),
    )
  }

  const save = async () => {
    if (!stem.trim()) {
      message.warning('请填写题干')
      return
    }
    let payloadOptions = []
    let payloadAnswer = []
    if (type === 'single' || type === 'multiple') {
      if (options.some((item) => !String(item).trim())) {
        message.warning('请填写所有选项内容，或删除多余选项')
        return
      }
      if (type === 'single' && choiceAnswer.length !== 1) {
        message.warning('请选择一个正确答案')
        return
      }
      if (type === 'multiple' && choiceAnswer.length < 2) {
        message.warning('多选题至少选择两个正确答案')
        return
      }
      payloadOptions = options.map((item) => item.trim())
      payloadAnswer = [...choiceAnswer].sort()
    } else if (type === 'judge') {
      payloadOptions = ['正确', '错误']
      payloadAnswer = [judgeAnswer]
    } else {
      if (!textAnswer.trim()) {
        message.warning(type === 'fill' ? '请填写填空题答案' : '请填写参考答案')
        return
      }
      payloadAnswer = [textAnswer.trim()]
    }

    const payload = {
      course_id: courseId,
      type,
      stem: stem.trim(),
      options: payloadOptions,
      answer: payloadAnswer,
      explanation: explanation.trim(),
      difficulty,
      tags: tagValues,
      source_chunk_ids: initial?.source_chunk_ids || [],
      source_note: initial?.source_note || '',
      ai_generated: !!initial?.ai_generated,
    }

    setSaving(true)
    try {
      if (initial?.id) {
        await api.updateQuestion(initial.id, payload)
        message.success('题目已更新')
      } else {
        await api.createQuestion(payload)
        message.success('题目已创建')
      }
      onSaved?.()
      onClose?.()
    } catch (error) {
      message.error(error.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title={initial?.id ? '编辑题目' : '新增题目'}
      open={open}
      onCancel={onClose}
      onOk={save}
      okText="保存"
      cancelText="取消"
      confirmLoading={saving}
      width={760}
      destroyOnClose
    >
      <Space direction="vertical" size={14} style={{ width: '100%' }}>
        <div>
          <div className="editor-label">题型</div>
          <Select value={type} onChange={changeType} options={TYPE_OPTIONS} style={{ width: 220 }} />
        </div>
        <div>
          <div className="editor-label">题干</div>
          <Input.TextArea
            value={stem}
            onChange={(e) => setStem(e.target.value)}
            autoSize={{ minRows: 3, maxRows: 8 }}
            placeholder="请输入完整的题干"
          />
        </div>

        {(type === 'single' || type === 'multiple') && (
          <div>
            <div className="editor-label">选项与答案</div>
            {options.map((option, index) => {
              const letter = LETTERS[index]
              const checked = choiceAnswer.includes(letter)
              return (
                <div key={index} style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                  <div
                    onClick={() =>
                      setChoiceAnswer((prev) => {
                        if (type === 'single') return [letter]
                        return prev.includes(letter)
                          ? prev.filter((item) => item !== letter)
                          : [...prev, letter]
                      })
                    }
                    style={{
                      width: 46,
                      flexShrink: 0,
                      borderRadius: 8,
                      border: `1px solid ${checked ? '#6366f1' : '#e4e7ec'}`,
                      background: checked ? '#eef2ff' : '#fff',
                      color: checked ? '#4f46e5' : '#667085',
                      display: 'grid',
                      placeItems: 'center',
                      cursor: 'pointer',
                      fontWeight: 700,
                      fontSize: 12,
                    }}
                  >
                    {letter} {checked ? '✓' : ''}
                  </div>
                  <Input
                    value={option}
                    onChange={(e) => updateOption(index, e.target.value)}
                    placeholder={`选项 ${letter}`}
                  />
                  <Button
                    icon={<DeleteOutlined />}
                    disabled={options.length <= 2}
                    onClick={() => removeOption(index)}
                  />
                </div>
              )
            })}
            <Space>
              <Button size="small" icon={<PlusOutlined />} onClick={addOption} disabled={options.length >= 8}>
                添加选项
              </Button>
              {type === 'single' ? (
                <Radio.Group
                  value={choiceAnswer[0]}
                  onChange={(e) => setChoiceAnswer([e.target.value])}
                  options={options.map((_, index) => ({ value: LETTERS[index], label: LETTERS[index] }))}
                  optionType="button"
                  size="small"
                />
              ) : (
                <Checkbox.Group
                  value={choiceAnswer}
                  onChange={(values) => setChoiceAnswer(values)}
                  options={options.map((_, index) => ({ value: LETTERS[index], label: LETTERS[index] }))}
                />
              )}
            </Space>
          </div>
        )}

        {type === 'judge' && (
          <div>
            <div className="editor-label">正确答案</div>
            <Radio.Group
              value={judgeAnswer}
              onChange={(e) => setJudgeAnswer(e.target.value)}
              options={[
                { value: '正确', label: '正确' },
                { value: '错误', label: '错误' },
              ]}
              optionType="button"
            />
          </div>
        )}

        {(type === 'fill' || type === 'short') && (
          <div>
            <div className="editor-label">{type === 'fill' ? '填空答案' : '参考答案'}</div>
            <Input.TextArea
              value={textAnswer}
              onChange={(e) => setTextAnswer(e.target.value)}
              autoSize={{ minRows: 2, maxRows: 6 }}
              placeholder={
                type === 'fill'
                  ? '多个可接受答案用 | 分隔，例如：TCP|传输控制协议'
                  : '请输入主观题参考答案或评分要点'
              }
            />
          </div>
        )}

        <Divider style={{ margin: '4px 0' }} />

        <div>
          <div className="editor-label">解析</div>
          <Input.TextArea
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            autoSize={{ minRows: 2, maxRows: 5 }}
            placeholder="说明答案依据，建议引用课件原文"
          />
        </div>

        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
          <div style={{ width: 180 }}>
            <div className="editor-label">难度</div>
            <Select
              value={difficulty}
              onChange={setDifficulty}
              style={{ width: '100%' }}
              options={Object.entries(DIFFICULTY_META).map(([value, meta]) => ({
                value: Number(value),
                label: `${value} · ${meta.label}`,
              }))}
            />
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div className="editor-label">标签</div>
            <Select
              mode="tags"
              value={tagValues}
              onChange={setTagValues}
              placeholder="选择或输入新标签"
              options={tagOptions}
              tokenSeparators={[',', '，']}
              style={{ width: '100%' }}
            />
          </div>
        </div>

        {initial?.source_note && (
          <div className="source-chip">
            <Tag color="blue">溯源</Tag>
            {initial.source_note}
          </div>
        )}
      </Space>
    </Modal>
  )
}
