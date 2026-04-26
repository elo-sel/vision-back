import { Request, Response } from 'express';
import { ProjectService } from '../services/project-service';

const projectService = new ProjectService();

export class ProjectController {
  async create(req: Request, res: Response) {
    try {
      const project = await projectService.createProject(req.body);
      res.status(201).json(project);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async updateStep(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const { step, data } = req.body;
      const project = await projectService.updateStep(id, step, data);
      res.json(project);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async addSubUnit(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const project = await projectService.addSubUnit(id, req.body);
      res.json(project);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }
}
