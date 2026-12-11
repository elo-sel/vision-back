# 🤖 AI Context & Rules: Solar Vision — Estratégia de Modelos de Visão Computacional

## 🎯 1. Propósito deste documento
Este documento orienta agentes de IA (Antigravity, Claude Code, ou qualquer
assistente de desenvolvimento) na implementação da camada de Inteligência
Artificial do Solar Vision. Ele complementa o `AGENTS.md` / `CLAUDE.md`
principal do back-end e não deve substituí-lo — apenas detalha o pipeline
de visão computacional.

## 🧠 2. Orientação de uso de modelo de IA no Antigravity
- Para tarefas de lógica de back-end, Firestore, rotas Express e regras de
  negócio: usar **Claude Sonnet**, seguindo os padrões já definidos no
  `AGENTS.md` da raiz do projeto.
- Para tarefas de integração nativa com serviços Google Cloud (Vertex AI,
  AutoML, Cloud Run, IAM): o **Gemini** pode ter contexto mais atualizado
  sobre APIs e SDKs específicos da própria Google — usar como apoio, mas
  sempre validar a saída contra a documentação oficial do Vertex AI.
- Nenhum agente deve tomar decisão de arquitetura sem antes consultar este
  documento e o `docs/backend_architecture_guide.md`.

## 🛠 3. Estratégia de Modelo — Visão Geral (3 fases)

### Fase 0 — Bootstrap (lançamento imediato, sem dataset próprio)
- **Opção A (Roboflow):** consumir via API hospedada um modelo pré-treinado
  público do Roboflow Universe. Candidatos avaliados:
  | Modelo | Classes / Foco | Volume de treino | Observação |
  |---|---|---|---|
  | Hotspot Detection in Solar Panel (American University of Sharjah) | Hotspot único | 1000 imagens | O mais "maduro" — instituição acadêmica, com casos de uso documentados via drone. Ainda não integrado (sem endpoint confirmado). |
  | [Thermal Anomalies (Solar Panel Data Set)](https://universe.roboflow.com/solar-panel-data-set/thermal-anomalies-jev7w) — versão 2 | Cell High/Low/Medium, Diode Failure, High-Hot Spot, High-Multiple Hot Spot, Low-Hot Spot | 1013 imagens | **Integrado — modelo padrão** (`ROBOFLOW_MODEL=thermal-anomalies`). Granularidade de classes mais próxima da taxonomia Crítico/Médio/Baixo (Regra 4). |
  | [solar combined](https://universe.roboflow.com/aidan-macdougall/solar-combined) — versão 1 | Hotspot (578 anotações) | 184 imagens | **Integrado** (`ROBOFLOW_MODEL=solar-combined`). Classe única, mapeamento direto para "Ponto Quente". CC BY 4.0. |
  | [Solar Panel](https://universe.roboflow.com/marius-lee/solar-panel-xynk8) (Marius Lee) — versão 1 | Defect (3618), Defects (365), birdpoop | 449 imagens | **Integrado** (`ROBOFLOW_MODEL=solar-panel`). "birdpoop" mapeia direto para Sujeira (Regra 8); "Defect"/"Defects" usam heurística por proporção de contagem (ver comentário em `roboflow-provider.ts`) — reavaliar com inferência real. CC BY 4.0. |
  | [solar cell defect detection](https://universe.roboflow.com/nivin-heij3/solar-cell-defect-detection-wpmm9) (Nivin) — versão 1 | ⚠️ Corrompidas | 2184 imagens | **Avaliado e descartado.** Os nomes de classe do export vieram corrompidos — `"solar - v2 2022-02-03 3:21pm"` e `"=============================="` — sem correspondência possível com a taxonomia interna. Reavaliar só se uma versão com anotação corrigida for publicada. |
  | Solar Panel Thermal Hotspots (LExs space) | Hotspot | 58 imagens | Pequeno demais para produção — usar só como referência |
  | Thermal Defects (Solveview) | Defeitos térmicos genéricos | 2121 imagens | Maior volume, mas classes menos específicas |
  | defect in solar panel (Photovoltaic Faults) | Binário "faulty"/"no faulty" | 810 imagens | Genérico demais — sem localização/tipificação, insuficiente para UX de bounding box + severidade |
- **Opção B (Vertex AI — OWL-ViT):** modelo zero-shot, self-deployed no
  Vertex AI Model Garden, usado como camada complementar para detectar
  categorias de defeito ainda não cobertas por dados de treino.
- Ambas as opções alimentam o mesmo contrato de saída (ver seção 5) — a
  troca de provedor não deve exigir mudança na lógica do back-end, apenas
  no adaptador de integração.
- Nenhum desses modelos foi treinado com o dataset real da Facilit'Air
  (ângulo de câmera do drone, resolução térmica do sensor, condições
  climáticas locais, tipos de painel). A acurácia real será menor que os
  números reportados pelo Roboflow. Isso é aceitável porque o técnico
  sempre valida antes do laudo final (ver seção 4).

#### 3.1 Troca de modelo Roboflow em runtime
Os 3 modelos marcados como **Integrado** acima já estão registrados em
`MODEL_REGISTRY` (`services/roboflow-provider.ts`), cada um com seu
endpoint e sua própria tabela de tradução de classes. Só **um** fica ativo
por chamada de IA — selecionado pela env var `ROBOFLOW_MODEL`
(`thermal-anomalies` por padrão). Trocar de modelo é só configuração
(redeploy da env var), sem alterar código.

> Rodar os 3 modelos em paralelo (ensemble, como o `AIOrchestrator` faz
> entre Roboflow e o modelo próprio na Fase 2 — seção 5.1) foi avaliado e
> **descartado por ora**: multiplicaria custo e latência por chamada sem
> ganho de precisão comprovado nas imagens reais da Facilit'Air. Reavaliar
> se, depois de comparar os 3 individualmente via `ROBOFLOW_MODEL`, ficar
> claro que modelos diferentes acertam tipos de defeito diferentes.

### Fase 1 — Coleta de dados proprietários (paralela, automática)
- Toda anomalia validada (`status` diferente de `'Pendente'` na coleção
  `anomalies` — ver Regra 10 do `AGENTS.md`) é dado de treino.
- Nenhuma ação manual extra é necessária — é subproduto do uso normal da
  plataforma pelos técnicos.

### Fase 2 — Modelo proprietário (quando houver volume suficiente de dados validados, geralmente algumas centenas de anomalias)
Duas rotas possíveis, a serem avaliadas por custo/esforço operacional antes
da implementação:

| Rota | Quando escolher |
|---|---|
| **RF-DETR self-hosted (Cloud Run/GKE com GPU)** | Prioridade em margem/custo marginal por imagem em alto volume; equipe com capacidade de manter um microserviço Python |
| **Vertex AI AutoML Vision Object Detection** | Prioridade em agilidade operacional e menor esforço de MLOps; aceitar custo maior por predição em troca de gestão de treino/versionamento/deploy totalmente gerenciada pela Google (integração nativa, já que o projeto já está 100% no ecossistema GCP) |

> ⚠️ Esta decisão (RF-DETR self-hosted vs. AutoML Vision) deve ser
> formalizada antes do início da Fase 2. Nenhum agente de IA deve
> implementar a Fase 2 sem essa definição explícita no projeto.

Outras opções do Vertex AI Model Garden avaliadas e descartadas/reservadas:
- **Mask R-CNN / RetinaNet / Faster R-CNN (Detectron2):** robustas e maduras, mas exigem o mesmo esforço de fine-tuning do RF-DETR — só compensam se o deploy nativo no Vertex AI Endpoints for decisivo.
- **YOLOv8 (Keras)** e qualquer outra variante Ultralytics: ver restrição de licença na seção 4 antes de considerar.
- **Proprietary/YOLO, Proprietary/Spinenet:** marcados como `[Deprecated]` no Model Garden — não usar em nenhuma fase.

## 💼 4. Regras de Licenciamento (Restrição Crítica)
- **Proibido** usar YOLOv8/YOLOv11 da Ultralytics em produção sem licença
  Enterprise paga — a licença AGPL-3.0 exige abertura do código-fonte do
  produto inteiro, incompatível com um SaaS proprietário. Isso vale mesmo
  para reimplementações (ex: "YOLOv8 (Keras)" do Vertex AI Model Garden) —
  confirmar a licença específica de cada variante antes de assumir que ela
  escapa da restrição AGPL.
- Modelos do Roboflow Universe usados na Fase 0 são geralmente licenciados
  em CC BY 4.0 (uso comercial permitido, exige atribuição ao autor
  original) — confirmar a licença específica de cada dataset/modelo na
  própria página do Roboflow antes de embarcar em produção, e documentar a
  atribuição no projeto.
- Modelos marcados como "[Deprecated]" no Vertex AI Model Garden não devem
  ser utilizados em nenhuma fase.
- RF-DETR (Apache 2.0) e AutoML Vision (serviço gerenciado da Google) não
  possuem essa restrição.

## 🔄 5. Contrato de Saída (Padrão entre todos os provedores de modelo)
Independentemente do provedor de IA usado em cada fase, a resposta deve ser
normalizada para o seguinte formato antes de ser persistida na coleção
`anomalies`:

```typescript
interface AIDetectionResult {
  type: string;          // mapeado para a taxonomia interna (Regra 4 do AGENTS.md)
  confidence: number;    // 0 a 1 — usar para exibir badge de "certeza da IA"
  boundingBox: {          // normalizado 0 a 1 (Regra 6 do AGENTS.md)
    xMin: number; yMin: number; xMax: number; yMax: number;
  };
}
```

- Cada adaptador de provedor (Roboflow, OWL-ViT, RF-DETR, AutoML Vision)
  deve implementar uma função de tradução `mapToAIDetectionResult()` que
  converte o formato nativo do provedor para este contrato único.
- O mapeamento de classe do provedor (ex: `"High-Hot Spot"`) para a
  severidade interna (Crítico/Médio/Baixo, Regra 4) **não é automático** —
  cada adaptador precisa da sua própria tabela de tradução de classes.
- Isso garante que trocar de modelo entre fases não exija mudanças na
  lógica de negócio do back-end, apenas no adaptador correspondente.

## 🔌 5.1 Plumbing da Fase 2 (já implementado — aguardando o modelo)

A decisão RF-DETR vs. AutoML (seção 3) segue em aberto, mas a engrenagem
de execução em ensemble já está pronta em produção, desligada por padrão:

- **`types/ai.ts`** — interface `AIProvider` (`name`, `isConfigured()`,
  `detect()`) que qualquer adaptador de provedor deve implementar, e
  `DetectionSource = 'roboflow' | 'custom-model' | 'ambos'`.
- **`services/roboflow-provider.ts`** — implementa `AIProvider` (Fase 0,
  sempre ativo).
- **`services/custom-model-provider.ts`** — implementa `AIProvider` para a
  Fase 2. `isConfigured()` retorna `true` somente quando as env vars
  `CUSTOM_MODEL_ENDPOINT` e `CUSTOM_MODEL_API_KEY` estiverem definidas
  (ver `.env.example`). `detect()` faz POST do buffer da imagem (base64)
  para `CUSTOM_MODEL_ENDPOINT`, esperando a resposta já no formato
  `{ predictions: AIDetectionResult[] }` — ou seja, **o serviço de
  serving do modelo próprio é responsável por devolver o contrato da
  seção 5 diretamente**, já traduzido para a taxonomia interna (não há
  tabela de mapeamento de classes no lado do orquestrador para este
  provedor).
- **`services/ai-orchestrator.ts`** — `AIOrchestrator.detect()` é o ponto
  único que `ai-service.ts` chama:
  1. Roboflow sempre roda primeiro.
  2. Se `customModel.isConfigured()` for `false` (caso de hoje, em todos
     os ambientes), retorna só o resultado do Roboflow — comportamento
     idêntico ao atual, zero mudança de código necessária quando a Fase 2
     ainda não existe.
  3. Se estiver configurado, roda os dois. Se o modelo próprio falhar
     (rede, timeout, endpoint fora do ar), o erro é logado e o Roboflow
     segue valendo sozinho — **o modelo próprio nunca derruba a análise,
     e o Roboflow nunca é descartado**, conforme pedido.
  4. Reconciliação por sobreposição espacial: cada detecção é comparada
     via IoU (Intersection over Union) das bounding boxes normalizadas.
     IoU ≥ `IOU_AGREEMENT_THRESHOLD` (0.3) entre uma detecção do Roboflow
     e uma do modelo próprio é tratada como "os dois concordam que há uma
     anomalia naquela região" → mantém uma única anomalia, com
     `detectionSource: 'ambos'` e a **classificação do modelo próprio
     prevalece** sobre a do Roboflow (ele é o que será mais preciso à
     medida que aprender com os dados validados pelos técnicos — ver
     Fase 1). Detecções sem par ficam com `detectionSource: 'roboflow'`
     ou `'custom-model'`, mantidas separadamente (nenhuma detecção é
     descartada por falta de concordância).

**Para ligar a Fase 2**, quando o modelo próprio estiver treinado e servido
atrás de um endpoint HTTP: basta definir `CUSTOM_MODEL_ENDPOINT` e
`CUSTOM_MODEL_API_KEY` no ambiente. Nenhuma mudança de código é necessária
em `ai-service.ts`, `ai-orchestrator.ts` ou nas rotas — a troca é
inteiramente orientada por configuração.

> A regra de reconciliação por IoU (item 4 acima) foi a proposta adotada
> para validar a análise do Roboflow contra o modelo próprio "para um caso
> semelhante" (sobreposição espacial na mesma imagem). Se no futuro for
> necessário um critério mais robusto (ex: exigir concordância também de
> `type`/severidade, não só de posição, antes de aceitar `'ambos'`), essa
> é a função (`reconcile()` em `ai-orchestrator.ts`) a ajustar — está
> isolada e coberta por testes (`__tests__/ai-orchestrator.test.ts`).

## 🌐 6. Idioma e Comunicação
Segue a mesma regra do `AGENTS.md` principal: explicações e comentários de
código em PT-BR; nomes de arquivos, funções e variáveis em inglês.
