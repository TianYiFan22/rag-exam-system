import React from 'react'
import { Divider, Space, Tag, Typography } from 'antd'
import { BulbOutlined, LinkOutlined } from '@ant-design/icons'
import { difficultyMeta, displayAnswer, typeMeta } from '../constants'

const LETTERS = 'ABCDEFGH'

export default function QuestionView({
  question,
  showAnswer = true,
  showExplanation = true,
  showSource = false,
  showTags = true,
}) {
  if (!question) return null
  const answer = Array.isArray(question.answer) ? question.answer : []
  const correctLetters = new Set(
    (question.type === 'single' || question.type === 'multiple' ? answer : []).map((item) =>
      String(item).toUpperCase(),
    ),
  )
  const type = typeMeta(question.type)
  const level = difficultyMeta(question.difficulty)

  return (
    <div>
      <Space wrap size={6} style={{ marginBottom: 6 }}>
        <Tag color={type.color}>{type.label}</Tag>
        <Tag color={level.color}>难度 · {level.label}</Tag>
        {question.ai_generated && <Tag color="purple">AI 生成</Tag>}
        {showTags &&
          (question.tags || []).map((tag) => (
            <Tag key={tag.id || tag.name} color={tag.color || 'blue'}>
              {tag.name}
            </Tag>
          ))}
      </Space>
      <div className="question-stem">{question.stem}</div>

      {question.type !== 'judge' && question.options?.length > 0 && (
        <div className="question-options">
          {question.options.map((option, index) => {
            const letter = LETTERS[index]
            const isCorrect = showAnswer && correctLetters.has(letter)
            return (
              <div key={letter} className={`question-option${isCorrect ? ' correct' : ''}`}>
                <span className="option-letter">{letter}</span>
                <span>{option}</span>
              </div>
            )
          })}
        </div>
      )}

      {question.type === 'judge' && showAnswer && (
        <div className="question-options">
          {['正确', '错误'].map((option) => {
            const isCorrect = answer.includes(option)
            return (
              <div key={option} className={`question-option${isCorrect ? ' correct' : ''}`}>
                <span className="option-letter">{option === '正确' ? '√' : '×'}</span>
                <span>{option}</span>
              </div>
            )
          })}
        </div>
      )}

      {showAnswer && (
        <div className="answer-box" style={{ marginTop: 12 }}>
          <Space size={6}>
            <BulbOutlined />
            <b>参考答案</b>
          </Space>
          <div style={{ marginTop: 4 }}>{displayAnswer(question, question.answer)}</div>
        </div>
      )}

      {showExplanation && question.explanation && (
        <div className="explain-box">
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            解析
          </Typography.Text>
          <div>{question.explanation}</div>
        </div>
      )}

      {showSource && (
        <>
          <Divider style={{ margin: '14px 0 10px' }} />
          <Space size={6} style={{ marginBottom: 8 }}>
            <LinkOutlined />
            <span className="muted tiny">
              {question.source_note ? `出处：${question.source_note}` : '课件溯源'}
            </span>
          </Space>
          {(question.sources || []).length > 0 ? (
            (question.sources || []).map((source) => (
              <div className="chunk-card" key={source.chunk_id}>
                <div className="chunk-meta">
                  <Tag color="blue">{source.document}</Tag>
                  {source.page && <span>第 {source.page} 页</span>}
                  <span>片段 #{source.chunk_id}</span>
                </div>
                <div className="chunk-content">{source.content}</div>
              </div>
            ))
          ) : (
            <div className="muted tiny">该题未关联具体课件片段</div>
          )}
        </>
      )}
    </div>
  )
}
