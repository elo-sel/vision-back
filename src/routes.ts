import { Router } from 'express';
import multer from 'multer';
import { ProjectController } from './controllers/project-controller';
import { AIController } from './controllers/ai-controller';
import { ReportController } from './controllers/report-controller';
import { authMiddleware } from './middleware/auth';
import { rbacMiddleware } from './middleware/rbac';

const routes = Router();
const upload = multer({ storage: multer.memoryStorage() });

const projectController = new ProjectController();
const aiController = new AIController();
const reportController = new ReportController();

// Papéis permitidos para mutações e IA
const STAFF_ROLES = ['ADMIN', 'OPERATOR'];

/**
 * Middlewares Globais de Autenticação
 * Todas as rotas abaixo requerem um token válido
 */
routes.use(authMiddleware);

/**
 * HUB Lifecycle (projects)
 */
routes.post('/projects', 
  rbacMiddleware(STAFF_ROLES), 
  (req, res) => projectController.create(req, res)
);

routes.post('/projects/:id/layouts', 
  rbacMiddleware(STAFF_ROLES), 
  (req, res) => projectController.addSubUnit(req, res)
);

routes.patch('/projects/:id/step', 
  rbacMiddleware(STAFF_ROLES), 
  (req, res) => projectController.updateStep(req, res)
);

/**
 * Digital Twin & AI Inference
 */
routes.post('/ai/invoke/:projectId', 
  rbacMiddleware(STAFF_ROLES), 
  upload.single('image'), 
  (req, res) => aiController.invoke(req, res)
);

// Rota acessível por CLIENT também (apenas leitura)
routes.get('/projects/:id/anomalies', (req, res) => {
  // TODO: Implementar lógica de filtragem por plantAccess no repositório
  res.status(501).json({ message: 'Aguardando implementação lógica (Fase 3)' });
});

/**
 * Report Data & Statistics
 */
routes.get('/projects/:id/report-package',
  (req, res) => reportController.getReportPackage(req, res)
);

export default routes;
