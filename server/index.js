import express from 'express';

const app = express();
app.disable('x-powered-by');
app.use(express.json());
app.get('/api/health', (_request, response) => response.json({ status: 'ok' }));
app.listen(process.env.PORT || 3000);
