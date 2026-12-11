import { Request, Response } from 'express';
import { InspectionService } from '../services/inspection-service';
import { Inspection } from '../models/inspection';

const inspectionService = new InspectionService();

/**
 * O campo `anomalies` do modelo é um acessador de subcoleção do fireorm
 * (referência viva ao Firestore, não dado serializável) — nunca deve ir
 * para a resposta HTTP. As anomalias em si são obtidas via
 * GET /projects/:id/anomalies.
 */
const toInspectionDTO = (inspection: Inspection) => {
  const { anomalies: _anomalies, ...dto } = inspection;
  return dto;
};

export class InspectionController {
  async list(req: Request, res: Response) {
    try {
      const user = (req as any).user;
      const inspections = await inspectionService.listInspections(user);
      res.json(inspections.map(toInspectionDTO));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async getById(req: Request, res: Response) {
    try {
      const { id } = req.params as Record<string, string>;
      const user = (req as any).user;
      const inspection = await inspectionService.getById(id, user);
      res.json(toInspectionDTO(inspection));
    } catch (error: any) {
      if (error.message === 'Inspeção não encontrada') {
        return res.status(404).json({ error: error.message });
      }
      if (error.message.includes('permissão')) {
        return res.status(403).json({ error: error.message });
      }
      res.status(500).json({ error: error.message });
    }
  }

  async create(req: Request, res: Response) {
    try {
      const inspection = await inspectionService.createInspection(req.body);
      res.status(201).json(toInspectionDTO(inspection));
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  }

  async updateStatus(req: Request, res: Response) {
    try {
      const { id } = req.params as Record<string, string>;
      const { status } = req.body;

      if (!status) {
        return res.status(400).json({ error: 'O campo "status" é obrigatório.' });
      }

      const inspection = await inspectionService.updateStatus(id, status);
      return res.status(200).json(toInspectionDTO(inspection));
    } catch (error: any) {
      if (error.message === 'Inspeção não encontrada') {
        return res.status(404).json({ error: error.message });
      }
      if (error.message.startsWith('Status inválido')) {
        return res.status(400).json({ error: error.message });
      }
      return res.status(500).json({ error: error.message });
    }
  }
}
