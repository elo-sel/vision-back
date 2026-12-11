import { getRepository } from 'fireorm';
import { User } from '../models/user';
import { Project } from '../models/project';
import { Inspection } from '../models/inspection';
import { Template } from '../models/template';

export const getUserRepository = () => getRepository(User);
export const getProjectRepository = () => getRepository(Project);
export const getInspectionRepository = () => getRepository(Inspection);
export const getTemplateRepository = () => getRepository(Template);

// Anomaly não tem mais repositório próprio na raiz — é subcoleção de
// inspections (ver Inspection.anomalies). Para acessá-la, busque a
// inspeção primeiro: `(await getInspectionRepository().findById(id)).anomalies`.
