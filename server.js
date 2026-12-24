const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.disable('x-powered-by');

app.get('/manifest.json', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'manifest.json'));
});

app.get('/favicon.ico', (_req, res) => {
  res.status(204).end();
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get(/^\/(?!manifest\.json$|favicon\.ico$|health$).*/, (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Maya Studio AI Hub listening on http://${HOST}:${PORT}`);
});
