import { getRepository } from 'fireorm';
import { User } from '../models/user';
import { Project } from '../models/project';
import { Inspection } from '../models/inspection';
import { Anomaly } from '../models/anomaly';
import { Template } from '../models/template';

export const getUserRepository = () => getRepository(User);
export const getProjectRepository = () => getRepository(Project);
export const getInspectionRepository = () => getRepository(Inspection);
export const getAnomalyRepository = () => getRepository(Anomaly);
export const getTemplateRepository = () => getRepository(Template);
