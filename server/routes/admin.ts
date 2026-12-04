import { Router } from 'express';
import {
  handleAdminListCustomersRequest,
  handleAdminManageCustomerRequest,
} from '../services/adminRequestHandler.ts';

export const adminRouter = Router();

adminRouter.get('/customers', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : undefined;
  const result = await handleAdminListCustomersRequest(
    req.headers.authorization,
    q,
    req.headers.cookie
  );
  res.status(result.statusCode).json(result.body);
});

adminRouter.post('/customers', async (req, res) => {
  const result = await handleAdminManageCustomerRequest(
    req.body,
    req.headers.authorization,
    req.headers.cookie
  );
  res.status(result.statusCode).json(result.body);
});
