# Solar Vision: API & Backend Architecture Blueprint (Completo)

Este documento foi revisado para mapear de forma extensiva **todos** os módulos, interfaces de tipagem e componentes da plataforma Solar Vision frontend para preparar a fundição do Backend (Firebase/Node.js).

Ele detalha a estrutura de 5 Grandes Domínios (Coleções) para modelar o Banco Firebase NoSQL corretamente de acordo com o Client.

---

## 🏗 Visão Geral Sistêmica
- **Banco de Dados (NoSQL):** Firebase Firestore
- **Bucket/Storage:** Firebase Cloud Storage (Imagens IR/RGB, DWG layouts, PDFs de relatórios)
- **Funções:** Firebase Cloud Functions / Cloud Run
- **Segurança:** Firebase Auth vinculado a Firebase Rules 

---

## 🗄️ Modelagem de Dados Completa (Firestore Collections)

O projeto exige 5 Coleções principais integradas entre si pelas chaves estrangeiras lógicas.

### 1. Coleção: `users`
Identidades e autorizações (RBAC).
```typescript
interface UserDocument {
  id: string;              // Firebase Auth UID
  name: string; 
  email: string;
  role: 'ADMIN' | 'OPERATOR' | 'CLIENT'; // Controla UI Mode (Restrito vs Gestão)
  status: 'ACTIVE' | 'PENDING' | 'INACTIVE';
  companyName: string;
  plantAccess: string[];   // Array de IDs da coleção `projects` liberados pro CLIENT
  createdAt: timestamp;
  lastLogin?: timestamp;
}
```

### 2. Coleção: `projects` (Hub Multi-Step & Sub-Usinas Dinâmicas)
A central operadora que avança pelos 9 passos da esteira (STAGES).
```typescript
interface ProjectFlowDocument {
  id: string;               // Ex: P-17768282828
  name: string;             // Ex: "Complexo Sol do Sertão"
  assetType: 'UFV' | 'COMPLEXO';
  currentStep: number;      // 0 = Registro, 6 = IA, 7 = Relatório, 8 = Entrega
  
  // Extraído da Etapa 2: Layouts Uploaded
  subUnits: {
     id: string;            // ID Interno da UFV (Usina derivada do arquivo Upload)
     name: string;          
     capacity: string;      // MWp
     moduleCount: string;   
     stringCount: string;
     inverterModel: string;
     layoutFileUri: string; // gs://bucket/projetos/layouts/...dwg
  }[];
  
  // Financials e Orçamentos (Etapas 3-5)
  financials: { equipmentCost: string; installationCost: string; proposalValue: string; };
  
  // Execução de Campo / Pós Venda
  execution: { pilotName: string; flightDate: timestamp; reportNotes: string; };

  timestamps: { createdAt: timestamp; lastUpdated: timestamp; }
}
```

### 3. Coleção: `inspections` (Laudos Técnicos Ambientais Pré-Voo)
Representa as informações obtidas através do formulário de diagnóstico fotográfico.
```typescript
interface InspectionDocument {
  id: string;
  unitId: string;           // ForeignKey: ID da SubUnit Array do projects
  projectId: string;        // ForeignKey: projects.id
  status: 'Aguardando Upload' | 'Em Processamento' | 'Concluída';
  inspector: string;        
  healthScore?: number;
  
  // Metadados rígidos do drone/clima exigidos pela Normativa Brasileira
  technicalData: {
    envTemp: string; envWind: string; envClouds: string;
    cameraModel: string; emissivity: string; standards: string;
    // ... mapeamento total a partir de InspectionRecord
  };
  timestamps: { createdAt: timestamp; processedAt?: timestamp; }
}
```

### 4. Subcoleção: `inspections/{inspectionId}/anomalies` (Diagnostic Twin / Detecção por IA)
Nascida das análises dos voos, baseada nas entidades do nosso Types (`src/types/anomalies.ts`). O Visualizador Twin constrói cards e BoundingBoxes cruzando isso.
**Não é mais coleção raiz** — cada anomalia é subcoleção da inspeção que a gerou (`Inspection.anomalies` via `@SubCollection` do fireorm). `GET /projects/:id/anomalies` agrega as subcoleções de todas as inspeções do projeto; `PATCH /inspections/:inspectionId/anomalies/:anomalyId/status` valida uma anomalia específica.
```typescript
interface AnomalyDocument {
  id: string;              // Ex: PT-01
  projectId: string;       // Denormalizado — permite listar por projeto sem iterar inspeções
  inspectionId: string;    // Denormalizado — inspeção-pai (a hierarquia real do Firestore)
  type: string;            // Ex: "Módulo Trincado", "Ponto Quente"
  deltaT: number;          // Variação de temperatura °C
  severity: 'Crítico' | 'Médio' | 'Baixo';
  status: 'Pendente' | 'Em Análise' | 'Falso Positivo' | 'Resolvido';
  
  location: { route: string; string: string; position: 'superior'|'inferior'; }; // Hierarquia na usina
  coordinates: { lat: number; lng: number; }; // GeoTagging

  irUrl: string;           // Imagem Termográfica (Cloud Storage -> via API)
  rgbUrl: string;          // Imagem RGB (Digital Twin sobreposto)
  
  boundingBox: { x: number; y: number; width: number; height: number; }; // Array normalizado 0 a 1 (react-rnd parser)
  affectedArea?: number;   // Utilizado se type === 'Sombreamento'
  
  timestamps: { createdAt: timestamp; updatedAt: timestamp; }
}
```

### 5. Coleção: `templates` (White-label Report Builder)
Módulos para a nossa arquitetura 'estilo Canva' de relatórios.
```typescript
interface TemplateDocument {
  id: string;
  name: string;            // Ex: "Laudo Padrão Solar Vision 2026"
  thumbnailUrl: string;    
  theme: {
    primaryColor: string;
    secondaryColor: string;
    fontFamily: string;
  };
  
  pages: { // Matriz de Páginas
    id: string;
    blocks: { // Blocos com coordenadas soltas de Design (React-RND)
      id: string;
      type: 'text' | 'image' | 'header' | 'footer' | 'table' | 'chart' | 'thermal_map';
      x: number; y: number; width: number; height: number;
      content?: string;
      style?: Record<string, string>;
      config?: Record<string, any>;
    }[];
  }[];
  
  timestamps: { lastEdited: timestamp; }
}
```

---

## 📡 REST / API Endpoints Desenhados (Cloud Functions)

Ao conectar os Hooks Front-end e o mock storage em Back-end, deve-se espelhar:

### **HUB Lifecycle (projects.ts)**
- **`POST /api/projects`** (Init Step 0)
- **`POST /api/projects/:id/layouts`** → Faz upload pro Storage e gera dinamicamente uma entrada `.subUnits[]` vinculando `layoutFileUri`.
- **`PATCH /api/projects/:id/step`** → O botão "Avançar" no Stepper disparará esse endpoint passando os formulários estritos para salvar os campos das Etapas 3, 4 e 5.

### **Digital Twin & AI Inference Pipeline (anomalies.ts)**
- **`POST /api/ai/invoke/:inspectionId`** → Botão da **Etapa 6**. Recebe IR+RGB, salva no Storage, chama o provedor de IA (Roboflow — Fase 0) e persiste as anomalias como subcoleção da inspeção.
- **`GET /api/projects/:id/anomalies`** → Agrega as subcoleções `anomalies` de todas as inspeções do projeto (Apresentada na grid com Thumbnails e BoundingBox).
- **`PATCH /api/inspections/:inspectionId/anomalies/:anomalyId/status`** → Toggle para o Operador trocar de "Em Análise" para "Resolvido".

### **Template Editor (reports.ts)**
- **`POST /api/reports/generate/:projectId?templateId=xxx`** → Junta a base total de dados da `Inspection`, junta as `Anomalies` detectadas e injeta nos *TemplateVariables* renderizando o PDF final no Cloud Storage.

---

## 🔐 Regras e Privacidade (Firebase Rules)

A arquitetura do Solar Vision trabalha como um Hub **"White-label"**. Isso aciona restrições severas:
- **`ADMIN / OPERATOR`**: Acesso Root Total (`read, write: if request.auth.token.role == "ADMIN"`).
- **`CLIENT`**: Visão filtrada de Tunel. O Client não pode ver nem as `anomalies` soltas se pertencerem a um projeto do qual ele não tenha o ID presente na chave `user.plantAccess[]`. Ele apenas pode LER (`get`) status e aprovar relatórios gerados finais. Mutações são estritamente proíbidas sob regras de banco de dados para roles clientes.

## 🏁 Sumário Front-end → Back-end
O Back-end poderá agora ser levantado com exatidão tipográfica seguindo as 5 interfaces.
Substituiremos 100% dos utilitários hoje em `/src/utils/storage.ts` ou arquivos mock (`DiagnosticoPage`) por Queries integradas com `onSnapshot` do Firebase, ativadas por SWR ou React Query no front, usando esses exatos contrátos definidos.
backend_architecture_guide.md