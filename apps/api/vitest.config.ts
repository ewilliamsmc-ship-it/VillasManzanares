import { defineConfig } from 'vitest/config';

// Cada archivo arranca su propio PostgreSQL embebido; en un equipo ocupado tarda.
export default defineConfig({ test: { hookTimeout: 60_000, testTimeout: 30_000 } });
