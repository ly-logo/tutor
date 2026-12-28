/** API 配置 */

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api/v1'

export const API = {
  baseURL: API_BASE_URL,

  // Auth
  auth: {
    login: `${API_BASE_URL}/auth/login`,
    register: `${API_BASE_URL}/auth/register`,
    refresh: `${API_BASE_URL}/auth/refresh`,
  },

  // Portrait
  portrait: {
    base: `${API_BASE_URL}/portraits`,
    detail: (id: string) => `${API_BASE_URL}/portraits/${id}`,
    history: (id: string) => `${API_BASE_URL}/portraits/${id}/history`,
    questionnaire: (course: string = 'machine_learning') => `${API_BASE_URL}/portraits/questionnaire?course=${course}`,
    submitQuestionnaire: `${API_BASE_URL}/portraits/questionnaire/submit`,
    chat: `${API_BASE_URL}/portraits/chat`,
    testGenerate: `${API_BASE_URL}/portraits/test/generate`,
    testSubmit: `${API_BASE_URL}/portraits/test/submit`,
  },

  // Learning Path
  path: {
    chat: `${API_BASE_URL}/paths/chat`,
    generate: `${API_BASE_URL}/paths/generate`,
    detail: (id: string) => `${API_BASE_URL}/paths/${id}`,
    active: (studentId: string) => `${API_BASE_URL}/paths/active/${studentId}`,
    compare: `${API_BASE_URL}/paths/compare`,
    progress: (id: string) => `${API_BASE_URL}/paths/${id}/progress`,
    abandon: (id: string) => `${API_BASE_URL}/paths/${id}`,
  },

  // Resources
  resources: {
    base: `${API_BASE_URL}/resources`,
    detail: (id: string) => `${API_BASE_URL}/resources/${id}`,
    generate: `${API_BASE_URL}/resources/generate`,
    recommend: `${API_BASE_URL}/resources/recommend`,
    generatePersonalized: `${API_BASE_URL}/resources/generate-personalized`,
    checkAnswers: `${API_BASE_URL}/resources/check-answers`,
  },

  // Classroom
  classroom: {
    generate: `${API_BASE_URL}/classroom/generate`,
    job: (jobId: string) => `${API_BASE_URL}/classroom/job/${jobId}`,
    detail: (id: string) => `${API_BASE_URL}/classroom/${id}`,
    list: `${API_BASE_URL}/classroom/list`,
  },

  // Tutoring
  tutor: {
    query: `${API_BASE_URL}/tutor/query`,
    ocr: `${API_BASE_URL}/tutor/ocr`,
    feedback: `${API_BASE_URL}/tutor/feedback`,
    history: (studentId: string) => `${API_BASE_URL}/tutor/history/${studentId}`,
    photoQuery: `${API_BASE_URL}/tutor/photo-query`,
    photoAnalyze: `${API_BASE_URL}/tutor/photo-analyze`,
    analyzeQuestion: `${API_BASE_URL}/tutor/analyze-question`,
    multiModal: `${API_BASE_URL}/tutor/multi-modal`,
    mindmap: `${API_BASE_URL}/tutor/mindmap`,
    guide: {
      start: `${API_BASE_URL}/tutor/guide/start`,
      submit: `${API_BASE_URL}/tutor/guide/submit`,
      review: (sessionId: string) => `${API_BASE_URL}/tutor/guide/review/${sessionId}`,
      abandon: `${API_BASE_URL}/tutor/guide/abandon`,
    },
    videoStatus: (jobId: string) => `${API_BASE_URL}/tutor/video-status/${jobId}`,
    agent: {
      query: `${API_BASE_URL}/tutor/agent/query`,
      stream: `${API_BASE_URL}/tutor/agent/stream`,
      analysis: (studentId: string) => `${API_BASE_URL}/tutor/agent/analysis/${studentId}`,
      codeExercise: `${API_BASE_URL}/tutor/agent/code-exercise`,
      multimodalGenerate: `${API_BASE_URL}/tutor/agent/multimodal-generate`,
      whiteboardValidate: `${API_BASE_URL}/tutor/agent/whiteboard-validate`,
      errorBook: `${API_BASE_URL}/tutor/agent/error-book`,
      errorBookList: `${API_BASE_URL}/tutor/agent/error-book`,
    },
  },

  // Assessment
  assessment: {
    detail: (studentId: string) => `${API_BASE_URL}/assessments/${studentId}`,
    timeline: (studentId: string) => `${API_BASE_URL}/assessments/${studentId}/timeline`,
    behavior: `${API_BASE_URL}/assessments/behavior`,
    regenerate: (studentId: string) => `${API_BASE_URL}/assessments/regenerate/${studentId}`,
  },

  // Knowledge Graph
  kg: {
    overview: (course: string) => `${API_BASE_URL}/kg/overview/${course}`,
    subgraph: (kpId: string) => `${API_BASE_URL}/kg/subgraph/${kpId}`,
    visualize: (course: string) => `${API_BASE_URL}/kg/visualize/${course}`,
    path: (start: string, end: string) => `${API_BASE_URL}/kg/path/${start}/${end}`,
    topology: (course: string) => `${API_BASE_URL}/kg/topology/${course}`,
    stats: (course: string) => `${API_BASE_URL}/kg/stats/${course}`,
  },

  // Admin
  admin: {
    dashboard: `${API_BASE_URL}/admin/stats/dashboard`,
  },
}
