import dayjs from 'dayjs'

export const TYPE_META = {
  single: { label: '单选题', color: 'blue' },
  multiple: { label: '多选题', color: 'purple' },
  judge: { label: '判断题', color: 'cyan' },
  fill: { label: '填空题', color: 'gold' },
  short: { label: '简答题', color: 'magenta' },
}

export const TYPE_OPTIONS = Object.entries(TYPE_META).map(([value, meta]) => ({
  value,
  label: meta.label,
}))

export const DIFFICULTY_META = {
  1: { label: '入门', color: 'green' },
  2: { label: '简单', color: 'lime' },
  3: { label: '中等', color: 'gold' },
  4: { label: '较难', color: 'orange' },
  5: { label: '困难', color: 'red' },
}

export const EXAM_STATUS = {
  draft: { label: '草稿', color: 'default' },
  published: { label: '进行中', color: 'green' },
  closed: { label: '已结束', color: 'default' },
}

export const ATTEMPT_STATUS = {
  in_progress: { label: '答题中', color: 'processing' },
  submitted: { label: '待阅卷', color: 'orange' },
  graded: { label: '已阅卷', color: 'green' },
}

export const QUESTION_LETTERS = 'ABCDEFGH'

export const formatDateTime = (value, pattern = 'YYYY-MM-DD HH:mm') =>
  value ? dayjs(value).format(pattern) : '—'

export const percent = (value, digits = 1) => `${Number(value || 0).toFixed(digits)}%`

export const difficultyMeta = (value) => DIFFICULTY_META[value] || DIFFICULTY_META[3]

export const typeMeta = (value) => TYPE_META[value] || { label: value, color: 'default' }

export const answerText = (value) => {
  if (value === null || value === undefined) return '未作答'
  if (Array.isArray(value)) return value.length ? value.join('、') : '未作答'
  return String(value) || '未作答'
}

export const displayAnswer = (question, value) => {
  if (value === null || value === undefined || value === '') return '未作答'
  if (question.type === 'single' || question.type === 'multiple') {
    const letters = Array.isArray(value) ? value : [value]
    return letters
      .map((letter) => {
        const index = String(letter).toUpperCase().charCodeAt(0) - 65
        const option = question.options?.[index]
        return option ? `${letter}. ${option}` : letter
      })
      .join('；')
  }
  return Array.isArray(value) ? value.join('；') : String(value)
}
