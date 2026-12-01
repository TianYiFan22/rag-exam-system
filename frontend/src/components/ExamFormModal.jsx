import React, { useEffect, useState } from 'react'
import { App, DatePicker, Form, Input, InputNumber, Modal, Select } from 'antd'
import dayjs from 'dayjs'
import { api } from '../api'

const { RangePicker } = DatePicker

export default function ExamFormModal({ open, papers = [], initialPaperId, onClose, onCreated }) {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [saving, setSaving] = useState(false)
  const [selectedPaperId, setSelectedPaperId] = useState(initialPaperId)

  useEffect(() => {
    if (!open) return
    const paper = papers.find((item) => item.id === initialPaperId) || papers[0]
    setSelectedPaperId(paper?.id)
    form.setFieldsValue({
      paper_id: paper?.id,
      title: paper ? paper.title.replace('卷', '考试') : '',
      description: '',
      range: [dayjs(), dayjs().add(30, 'day')],
      duration_min: paper?.duration_min || 60,
      status: 'published',
    })
  }, [open, initialPaperId, papers, form])

  const onPaperChange = (value) => {
    setSelectedPaperId(value)
    const paper = papers.find((item) => item.id === value)
    if (paper) {
      form.setFieldsValue({
        title: paper.title.replace('卷', '考试'),
        duration_min: paper.duration_min,
      })
    }
  }

  const submit = async () => {
    const values = await form.validateFields()
    setSaving(true)
    try {
      const [start, end] = values.range || []
      const data = await api.createExam({
        paper_id: values.paper_id,
        title: values.title,
        description: values.description || '',
        start_at: start ? start.toISOString() : null,
        end_at: end ? end.toISOString() : null,
        duration_min: values.duration_min,
        status: values.status,
      })
      message.success('考试已创建')
      onCreated?.(data)
      onClose?.()
    } catch (error) {
      message.error(error.message)
    } finally {
      setSaving(false)
    }
  }

  const selectedPaper = papers.find((item) => item.id === selectedPaperId)

  return (
    <Modal
      open={open}
      title="发布考试"
      onCancel={onClose}
      onOk={submit}
      confirmLoading={saving}
      okText="创建考试"
      width={640}
      destroyOnClose
    >
      <Form form={form} layout="vertical" style={{ marginTop: 12 }}>
        <Form.Item name="paper_id" label="选择试卷" rules={[{ required: true, message: '请选择试卷' }]}>
          <Select
            placeholder="选择试卷"
            onChange={onPaperChange}
            options={papers.map((paper) => ({
              value: paper.id,
              label: `${paper.title}（${paper.question_count} 题 / ${paper.total_score} 分）`,
            }))}
          />
        </Form.Item>
        <Form.Item name="title" label="考试名称" rules={[{ required: true, message: '请输入考试名称' }]}>
          <Input placeholder="例如：第三章 随堂测验" />
        </Form.Item>
        <Form.Item name="description" label="考试说明">
          <Input.TextArea rows={2} placeholder="考试范围、注意事项等" />
        </Form.Item>
        <Form.Item
          name="range"
          label="考试开放时间"
          rules={[{ required: true, message: '请选择开放时间' }]}
        >
          <RangePicker showTime style={{ width: '100%' }} format="YYYY-MM-DD HH:mm" />
        </Form.Item>
        <div style={{ display: 'flex', gap: 16 }}>
          <Form.Item
            name="duration_min"
            label="答题时长（分钟）"
            style={{ flex: 1 }}
            rules={[{ required: true }]}
          >
            <InputNumber min={1} max={600} style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="status" label="状态" style={{ flex: 1 }}>
            <Select
              options={[
                { value: 'published', label: '立即发布' },
                { value: 'draft', label: '保存草稿' },
              ]}
            />
          </Form.Item>
        </div>
        {selectedPaper && (
          <div className="soft-panel tiny muted">
            试卷共 {selectedPaper.question_count} 题，满分 {selectedPaper.total_score} 分，及格线{' '}
            {selectedPaper.pass_score} 分。
          </div>
        )}
      </Form>
    </Modal>
  )
}
