import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/frontend/*.test.jsx'],
    maxWorkers: 1,
    coverage: {
      provider: 'v8',
      include: ['web/app.jsx'],
      reporter: ['text', 'lcov'],
      reportsDirectory: 'reports/frontend',
      thresholds: { lines: 85, statements: 85, branches: 80, functions: 85 }
    }
  }
})
