import { Collection } from 'fireorm';

@Collection('users')
export class User {
  id: string; // Firebase Auth UID
  name: string;
  email: string;
  role: 'ADMIN' | 'OPERATOR' | 'CLIENT';
  status: 'ACTIVE' | 'PENDING' | 'INACTIVE';
  companyName: string;
  plantAccess: string[]; // Array de IDs da coleção `projects`
  createdAt: Date;
  lastLogin?: Date;
}
