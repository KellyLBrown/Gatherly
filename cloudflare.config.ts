import { bindings, defineConfig, exports } from 'cf/config';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

function requiredSetting(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} before building Gatherly for production.`);
  return value;
}

export default defineConfig(({ mode }) => {
  const local = mode === 'development' || mode === 'test' || mode === 'local';
  if (!local && existsSync('.env.production.local')) loadEnvFile('.env.production.local');
  return {
    worker: {
      name: 'gatherly',
      entrypoint: './src/server/index.ts',
      compatibilityDate: '2026-12-19',
      compatibilityFlags: ['nodejs_compat'],
      workersDev: true,
      assets: {
        notFoundHandling: 'single-page-application',
        runWorkerFirst: ['/api/*', '/join/*', '/guest/*'],
      },
      exports: { EventAgent: exports.durableObject({ storage: 'sqlite' }) },
      observability: {
        enabled: true,
        traces: { enabled: true, headSamplingRate: 0.1 },
        logs: { enabled: true, headSamplingRate: 0.1 },
      },
      env: {
        DB: bindings.d1({
          name: 'gatherly-db',
          id: local ? '00000000-0000-4000-8000-000000000001' : requiredSetting('GATHERLY_D1_ID'),
        }),
        EVENTS: bindings.durableObject({ worker: 'gatherly', exportName: 'EventAgent' }),
        ASSETS: bindings.assets(),
        LOCAL_PREVIEW: bindings.text(local ? 'true' : 'false'),
        AI_GATEWAY: bindings.text('gatherly'),
        ...(local
          ? {}
          : {
              AI: bindings.ai(),
              EMAIL: bindings.sendEmail(),
              PUBLIC_URL: bindings.text(requiredSetting('GATHERLY_PUBLIC_URL')),
              EMAIL_FROM: bindings.text(requiredSetting('GATHERLY_EMAIL_FROM')),
              TURNSTILE_SITE_KEY: bindings.text(requiredSetting('GATHERLY_TURNSTILE_SITE_KEY')),
              AUTH_SECRET: bindings.secret(),
              TURNSTILE_SECRET: bindings.secret(),
            }),
      },
    },
  };
});
