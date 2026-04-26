import { Collection } from 'fireorm';

export class TemplateBlock {
  id: string;
  type: 'text' | 'image' | 'header' | 'footer' | 'table' | 'chart' | 'thermal_map';
  x: number;
  y: number;
  width: number;
  height: number;
  content?: string;
  style?: Record<string, string>;
  config?: Record<string, any>;
}

export class TemplatePage {
  id: string;
  blocks: TemplateBlock[];
}

export class TemplateTheme {
  primaryColor: string;
  secondaryColor: string;
  fontFamily: string;
}

@Collection('templates')
export class Template {
  id: string;
  name: string;
  thumbnailUrl: string;
  theme: TemplateTheme;
  pages: TemplatePage[];
  timestamps: {
    lastEdited: Date;
  };
}
