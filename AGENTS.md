# 🧠 AI Context & Rules: Solar Vision (Back-end)

> Fonte única de contexto do projeto, lida por qualquer agente/editor usado neste repositório (Claude Code, Antigravity, etc.). Não duplicar este conteúdo em outros arquivos de instrução — eles devem apenas importar este arquivo.

## 🎯 1. Visão Geral do Projeto

* **O que é:** API e infraestrutura de Back-end (Serverless/Node.js) do ecossistema de relatórios/laudos de termografia de usinas solares (Solar Vision).
* **Público-Alvo do Sistema:** O front-end da aplicação, que atende gestores, engenheiros e clientes finais visualizando falhas em módulos fotovoltaicos.
* **Fase Atual:** Setup da arquitetura base, modelagem do banco NoSQL e integração com modelos de Visão Computacional (IA).

---

## 🛠️ 2. Tech Stack

* **Ambiente & Framework:** Node.js com Express (podendo rodar em Firebase Cloud Functions / Cloud Run).
* **Linguagem:** TypeScript estrito.
* **Banco de Dados:** Firebase Firestore (NoSQL).
* **Armazenamento de Arquivos:** Firebase Cloud Storage (Buckets para imagens infravermelhas, layouts DWG e PDFs gerados).
* **Autenticação & Segurança:** Firebase Auth integrado com Firebase Security Rules.
* **Manipulação e IA:** `axios` para comunicação com API de IA (ex: Hugging Face), `multer` para gestão de uploads em memória e `canvas` para desenho geométrico (Bounding Boxes) sobre imagens.

---

## 🏛️ 3. Arquitetura e Padrões

* **Padrão de Projeto:** Modular e orientado a serviços (Controller-Service-Repository).
* **Estrutura de Pastas:**
  * `src/controllers`: Lógica de requisição e resposta HTTP (Express).
  * `src/services`: Regras de negócio complexas (ex: processamento de IA, geração de PDF).
  * `src/repositories`: Camada exclusiva para comunicação com o Firebase Firestore (CRUDs nas coleções).
  * `src/models` / `src/types`: Interfaces estritas do TypeScript espelhando a estrutura do Firestore.
  * `src/utils`: Funções auxiliares (formatação, cálculos de temperatura).
* **Documentação complementar (pasta `docs/`):**
  * `docs/backend_architecture_guide.md`: blueprint completo das 5 coleções do Firestore.
  * `docs/ai_model_strategy.md`: estratégia de modelo de IA em 3 fases (Roboflow → dados próprios → RF-DETR/AutoML), contrato `AIDetectionResult` e restrições de licenciamento. Consultar **antes** de alterar qualquer lógica em `src/services/ai-service.ts`.
  * `docs/ia_pipeline_reference.md`: guia de referência de implementação (exemplos de código) do pipeline de IA — não é fonte de regras, só exemplo.

---

## 💼 4. Regras de Negócio Core (Desenvolvimento Orientado a Contratos)

* **Regra 1 (Contratos Estritos do Firestore):** O banco de dados opera com 4 coleções raiz obrigatórias (`users`, `projects`, `inspections`, `templates`) mais uma subcoleção: `anomalies` vive em `inspections/{inspectionId}/anomalies` (não é mais coleção raiz — cada anomalia pertence exatamente a uma inspeção). Os campos `projectId` e `inspectionId` ficam denormalizados em cada anomalia para permitir consultas sem precisar navegar a hierarquia. A IA deve **sempre** consultar as interfaces TypeScript definidas nessas coleções antes de criar qualquer lógica de leitura/escrita.
* **Regra 2 (Segurança de Acesso e RBAC):** Toda rota HTTP deve validar o token do Firebase Auth do usuário.
  * **ADMIN / OPERATOR:** Têm permissões de leitura/escrita e execução de IA.
  * **CLIENT:** Regra de Túnel. Podem apenas fazer requisições `GET` para projetos onde o ID consta em seu array `user.plantAccess[]`. Mutações são bloqueadas.
* **Regra 3 (O Pipeline da Inteligência Artificial):** Ao receber uma requisição de análise (`POST /ai/invoke/:inspectionId`, Etapa 6 do fluxo), o back-end deve, nesta ordem:
  1. Receber o par de imagens IR (térmica) + RGB (visual) — a IA só analisa a IR (Regra 5 do front), mas a RGB continua sendo recebida, armazenada e validada (Regra 6 do front) mesmo sem ser exibida emparelhada na tela de análise.
  2. Fazer upload de ambas para o Cloud Storage **antes** de acionar a IA — se a IA falhar, as imagens não se perdem. Em paralelo, extrair GPS do EXIF da imagem IR (`utils/exif.ts`) quando presente — best-effort, nunca bloqueia o pipeline se a captura não tiver esse dado.
  3. Enviar a imagem IR para o modelo de Visão Computacional (Object Detection).
  4. Receber as coordenadas normalizadas das anomalias.
  5. Persistir cada anomalia detectada como subcoleção da inspeção (`inspections/{inspectionId}/anomalies`), com as URLs das duas imagens já uploadadas. A marcação (bounding box) não é desenhada no back — o front desenha dinamicamente sobre as coordenadas normalizadas.
* **Regra 4 (Classificação de Anomalias - Norma IEC TS 62446-3):** O back-end é responsável por validar e salvar a severidade com base no ΔT ou no tipo de falha informada. Falhas estruturais (Módulo Trincado) são sempre 'Críticas', sujeiras são 'Baixas' e anomalias térmicas dependem do limite de graus medido.
* **Regra 5 (Processamento Assíncrono para HUB Multi-Step):** O avanço das etapas do `projects` (de 0 a 8) deve atualizar os metadados do `currentStep`. Uploads pesados, como layouts de usinas em `.dwg` ou processamento de arquivos `.tiff` de drones radiométricos, não devem bloquear o Event Loop do Node.js.
* **Regra 6 (Coordenadas Normalizadas):** As coordenadas das caixas delimitadoras (`boundingBox`) salvas na coleção `anomalies` devem ser normalizadas (valores matemáticos relativos de 0 a 1) antes de serem enviadas ao banco, para garantir que o front-end (React-RND) renderize corretamente em qualquer resolução de tela.

---

## 🧹 5. Clean Code & Style Guide

* **Nomenclatura:** Funções e variáveis em `camelCase`. Interfaces e Types em `PascalCase`. Nomes de arquivos em `kebab-case` (ex: `user-controller.ts`).
* **Tipagem Forte:** Proibido o uso de `any`. Toda resposta do Firestore deve ser parseada (`cast`) para a interface correta antes da manipulação.
* **Tratamento de Erros:** O back-end deve sempre retornar códigos HTTP semânticos (200 para sucesso, 400 para erros de validação/upload, 401/403 para bloqueios de RBAC e 500 para falhas de processamento interno). Retornar o erro em formato JSON: `{ error: string, code: string }`.

---

## 🧪 6. Estratégia de Testes

* Sempre modularizar a lógica dos `Services` para que possam ser testados de forma unitária (ex: Jest), realizando o mock do SDK do Firebase-Admin e das respostas da API do modelo de IA (Hugging Face / YOLO).

---

## 🌐 7. Idioma e Comunicação (Regra Estrita)

* **Idioma Padrão:** Todas as explicações, sugestões, arquitetura mental e retornos do chat DEVEM ser estritamente em **Português do Brasil (PT-BR)**.
* **Comentários no Código:** Qualquer comentário inserido no código-fonte gerado (`//`, `/** */`) também deve estar em PT-BR para documentar a intenção daquele bloco para a equipe.
* **Nomenclatura (Código):** Manter nomes de arquivos, funções, variáveis e propriedades do banco de dados em inglês (ex: `uploadLayout`, `getAnomalies`, `DeltaT`), garantindo o padrão internacional de desenvolvimento.

---

## 🚀 8. Esteira de CI/CD e Qualidade (Pre-deploy)

* **Regra de Ouro:** Antes do deploy da função no Firebase Cloud Functions/Cloud Run, o código deve passar pelos processos locais.
* **Comandos Obrigatórios no fluxo:**
  * `npx tsc --noEmit`: Verifica se o TypeScript passou sem erros de tipagem entre as interfaces do Firestore e o código lógico.
  * `npm run lint`: Verifica padronização de código.
* **Bloqueio de Implantação:** É estritamente proibido avançar com o deploy se o build quebrar por conflitos de tipo nas coleções ou variáveis não declaradas.
