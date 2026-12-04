import { Router } from 'express';
import { handleGetAccountMeRequest } from '../services/accountRequestHandler.ts';

export const accountRouter = Router();

accountRouter.get('/me', async (req, res) => {
  const result = await handleGetAccountMeRequest(
    req.headers.authorization,
    req.headers.cookie
  );
  res.status(result.statusCode).json(result.body);
});
