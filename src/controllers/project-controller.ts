import { Request, Response } from 'express';
import { ProjectService } from '../services/project-service';

const projectService = new ProjectService();

export class ProjectController {
  async create(req: Request, res: Response) {
    try {
      const project = await projectService.createProject(req.body);
      res.status(201).json(project);
    } catch (error: any) {
      console.error('❌ Erro no ProjectController.create:', error);
      res.status(500).json({ error: error.message });
    }
  }

  async getById(req: Request, res: Response) {
    try {
      const { id } = req.params as Record<string, string>;
      const project = await projectService.getById(id);
      res.json(project);
    } catch (error: any) {
      if (error.message === 'Projeto não encontrado') {
        return res.status(404).json({ error: error.message });
      }
      res.status(500).json({ error: error.message });
    }
  }

  async updateStep(req: Request, res: Response) {
    try {
      const { id } = req.params as Record<string, string>;
      const { step, data } = req.body;
      const project = await projectService.updateStep(id, step, data);
      res.json(project);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async addSubUnit(req: Request, res: Response) {
    try {
      const { id } = req.params as Record<string, string>;
      const project = await projectService.addSubUnit(id, req.body);
      res.json(project);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async list(req: Request, res: Response) {
    try {
      const user = (req as any).user;
      const projects = await projectService.listProjects(user);
      res.json(projects);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async uploadOverviewPhoto(req: Request, res: Response) {
    try {
      const { id } = req.params as Record<string, string>;
      const file = req.file as Express.Multer.File | undefined;

      if (!file) {
        return res.status(400).json({ error: 'A foto de referência da usina é obrigatória.' });
      }

      const project = await projectService.uploadOverviewPhoto(id, file.buffer);
      return res.status(200).json(project);
    } catch (error: any) {
      if (error.message === 'Projeto não encontrado') {
        return res.status(404).json({ error: error.message });
      }
      if (error.message.startsWith('Esta imagem não tem os metadados')) {
        return res.status(400).json({ error: error.message });
      }
      console.error('❌ Erro no ProjectController.uploadOverviewPhoto:', error);
      return res.status(500).json({ error: error.message });
    }
  }

  async extractLayout(req: Request, res: Response) {
    try {
      const { id } = req.params as Record<string, string>;
      const file = req.file as Express.Multer.File | undefined;

      if (!file) {
        return res.status(400).json({ error: 'O PDF do layout é obrigatório.' });
      }

      const result = await projectService.extractLayoutFromPdf(id, file.buffer);
      return res.status(200).json(result);
    } catch (error: any) {
      if (error.message === 'Projeto não encontrado') {
        return res.status(404).json({ error: error.message });
      }
      console.error('❌ Erro no ProjectController.extractLayout:', error);
      return res.status(500).json({ error: error.message });
    }
  }
}
