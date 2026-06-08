// PM2 ecosystem config for Gallium monorepo
// Runs inside the gallium-runtime container at /repo
// ga10-web:    Next.js 15 standalone server (port 3000)
// ga10-worker: Node worker via tsx (port 4400)

module.exports = {
  apps: [
    {
      name: 'ga10-web',
      // next build --output=standalone places server.js here inside the container
      script: 'apps/web/server.js',
      cwd: '/repo',
      instances: 1,
      autorestart: true,
      watch: false,
      env: {
        NODE_ENV: 'production',
        PORT: '3000',
        HOSTNAME: '0.0.0.0',
        NEXT_TELEMETRY_DISABLED: '1',
      },
    },
    {
      name: 'ga10-worker',
      script: 'apps/worker/src/index.ts',
      interpreter: 'node',
      interpreter_args: '--import /repo/apps/worker/node_modules/tsx/dist/esm/index.cjs',
      cwd: '/repo',
      instances: 1,
      autorestart: true,
      watch: false,
      env: {
        NODE_ENV: 'production',
        WORKER_PORT: '4400',
      },
    },
  ],
};
