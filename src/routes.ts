import { Router } from 'express';
import multer from 'multer';
import { ProjectController } from './controllers/project-controller';
import { AIController } from './controllers/ai-controller';
import { ReportController } from './controllers/report-controller';
import { AnomalyController } from './controllers/anomaly-controller';
import { InspectionController } from './controllers/inspection-controller';
import { authMiddleware } from './middleware/auth';
import { rbacMiddleware } from './middleware/rbac';
import { accessControlMiddleware } from './middleware/access';

const routes = Router();
const upload = multer({ storage: multer.memoryStorage() });
const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB — CAD comprimido raramente passa disso
  fileFilter: (_req, file, cb) => cb(null, file.mimetype === 'application/pdf'),
});

const projectController = new ProjectController();
const aiController = new AIController();
const reportController = new ReportController();
const anomalyController = new AnomalyController();
const inspectionController = new InspectionController();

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

routes.post('/projects/:id/overview-photo',
  rbacMiddleware(STAFF_ROLES),
  upload.single('photo'),
  (req, res) => projectController.uploadOverviewPhoto(req, res)
);

routes.post('/projects/:id/layout-extraction',
  rbacMiddleware(STAFF_ROLES),
  uploadPdf.single('layout'),
  (req, res) => projectController.extractLayout(req, res)
);

routes.get('/projects',
  accessControlMiddleware,
  (req, res) => projectController.list(req, res)
);

routes.get('/projects/:id',
  accessControlMiddleware,
  (req, res) => projectController.getById(req, res)
);

/**
 * Digital Twin & AI Inference
 */
routes.post('/ai/invoke/:inspectionId',
  rbacMiddleware(STAFF_ROLES),
  upload.fields([{ name: 'irImage', maxCount: 1 }, { name: 'rgbImage', maxCount: 1 }]),
  (req, res) => aiController.invoke(req, res)
);

/**
 * Visualização e Relatórios (Acessível por CLIENT também, com controle de plantAccess)
 */
routes.get('/projects/:id/anomalies', 
  accessControlMiddleware,
  (req, res) => anomalyController.listByProject(req, res)
);

routes.get('/projects/:id/report-package',
  accessControlMiddleware,
  (req, res) => reportController.getReportPackage(req, res)
);

routes.post('/projects/:id/report-generated',
  rbacMiddleware(STAFF_ROLES),
  (req, res) => reportController.markGenerated(req, res)
);

routes.get('/inspections/:inspectionId/anomalies/:anomalyId',
  accessControlMiddleware,
  (req, res) => anomalyController.getById(req, res)
);

routes.patch('/inspections/:inspectionId/anomalies/:anomalyId/status',
  rbacMiddleware(STAFF_ROLES),
  (req, res) => anomalyController.updateStatus(req, res)
);

/**
 * Inspeções
 */
routes.get('/inspections', (req, res) => inspectionController.list(req, res));
routes.get('/inspections/:id', (req, res) => inspectionController.getById(req, res));
routes.post('/inspections', rbacMiddleware(STAFF_ROLES), (req, res) => inspectionController.create(req, res));
routes.patch('/inspections/:id/status', rbacMiddleware(STAFF_ROLES), (req, res) => inspectionController.updateStatus(req, res));

export default routes;
