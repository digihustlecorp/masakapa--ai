import { Router } from 'express';
import { handleGenerateRecipesRequest } from '../services/recipeRequestHandler.ts';

export const recipesRouter = Router();

recipesRouter.post('/generate', async (req, res) => {
  const result = await handleGenerateRecipesRequest(
    req.body,
    req.headers.authorization,
    req.headers.cookie
  );
  res.status(result.statusCode).json(result.body);
});
