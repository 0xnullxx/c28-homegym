import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { initDatabase } from './db.js';
import { apiRouter } from './routes.js';
import { securityHeaders } from './security.js';

initDatabase();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(securityHeaders);
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));

// API routes
app.use('/api', apiRouter);

// Serve static frontend build in production
const distDir = path.join(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[IronLoad] Serveur démarré sur http://0.0.0.0:${PORT}`);
});
