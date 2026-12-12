// PM2:  cd bridge && npm install && pm2 start ecosystem.config.cjs && pm2 save
module.exports = {
  apps: [
    {
      name: 'siams-outlook-bridge',
      script: 'outlook-bridge.mjs',
      cwd: '/home/rakazo/repos/SIAMS-ServiceFlow/bridge',
      autorestart: true,
      watch: false,
      max_restarts: 10,
      time: true,
      env: { NODE_ENV: 'production' },
    },
  ],
};
