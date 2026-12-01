import client from './client'

export const api = {
  login: (data) => client.post('/auth/login', data),
  me: () => client.get('/auth/me'),

  courses: () => client.get('/courses'),
  createCourse: (data) => client.post('/courses', data),

  documents: (courseId) => client.get('/knowledge/documents', { params: { course_id: courseId } }),
  uploadDocument: (courseId, file) => {
    const form = new FormData()
    form.append('course_id', courseId)
    form.append('file', file)
    return client.post('/knowledge/documents', form)
  },
  deleteDocument: (id) => client.delete(`/knowledge/documents/${id}`),
  chunks: (id, params) => client.get(`/knowledge/documents/${id}/chunks`, { params }),
  searchKnowledge: (params) => client.get('/knowledge/search', { params }),

  generationStatus: () => client.get('/generation/status'),
  generateQuestions: (data) => client.post('/generation/questions', data),

  questions: (params) => client.get('/questions', { params }),
  question: (id) => client.get(`/questions/${id}`),
  createQuestion: (data) => client.post('/questions', data),
  updateQuestion: (id, data) => client.put(`/questions/${id}`, data),
  deleteQuestion: (id) => client.delete(`/questions/${id}`),
  bulkQuestions: (data) => client.post('/questions/bulk', data),

  tags: (courseId) => client.get('/tags', { params: { course_id: courseId } }),
  createTag: (data) => client.post('/tags', data),
  deleteTag: (id) => client.delete(`/tags/${id}`),

  papers: (courseId) => client.get('/papers', { params: { course_id: courseId } }),
  paper: (id) => client.get(`/papers/${id}`),
  generatePaper: (data) => client.post('/papers/generate', data),
  updatePaper: (id, data) => client.put(`/papers/${id}`, data),
  deletePaper: (id) => client.delete(`/papers/${id}`),

  exams: (courseId) => client.get('/exams', { params: { course_id: courseId } }),
  myExams: (courseId) => client.get('/exams/my', { params: { course_id: courseId } }),
  createExam: (data) => client.post('/exams', data),
  exam: (id) => client.get(`/exams/${id}`),
  updateExam: (id, data) => client.put(`/exams/${id}`, data),
  deleteExam: (id) => client.delete(`/exams/${id}`),
  examAttempts: (id) => client.get(`/exams/${id}/attempts`),

  startExam: (id) => client.post(`/exams/${id}/start`),
  attempt: (id) => client.get(`/attempts/${id}`),
  saveAnswers: (id, answers) => client.put(`/attempts/${id}/answers`, { answers }),
  submitAttempt: (id) => client.post(`/attempts/${id}/submit`),
  result: (id) => client.get(`/attempts/${id}/result`),

  attemptDetail: (id) => client.get(`/attempts/${id}/detail`),
  aiGrade: (id, force = false) => client.post(`/attempts/${id}/ai-grade`, null, { params: { force } }),
  manualGrade: (id, items) => client.post(`/attempts/${id}/grade`, { items }),

  overview: (courseId) => client.get('/stats/overview', { params: { course_id: courseId } }),
  examStats: (id) => client.get(`/stats/exam/${id}`),
  questionStats: (courseId) => client.get('/stats/questions', { params: { course_id: courseId } }),
}
