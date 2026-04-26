# 🤖 Referência de Implementação: Pipeline de IA (Visão Computacional)

## 1. Panorama Geral da Solução
A linguagem Python domina o mundo da Inteligência Artificial, mas o Node.js é excelente para construir a API que vai gerenciar as requisições, salvar dados no banco e devolver as respostas para o front-end.

**Os Melhores Modelos Gratuitos (Open Source):**
Para analisar imagens e encontrar defeitos específicos, precisamos de modelos de Visão Computacional.
* **YOLO (You Only Look Once):** É a melhor opção de código aberto para detecção de objetos em tempo real. Pode-se fazer um *fine-tuning* com um banco de imagens de painéis solares defeituosos (ex: via Roboflow).
* **Hugging Face (ViT - Vision Transformer):** Plataforma com milhares de modelos gratuitos de classificação de imagens para consumo via API.

## 2. Arquitetura do Fluxo

1. O usuário (ou o drone) faz o upload da imagem termográfica para a API Node/TypeScript.
2. A API recebe o arquivo usando a biblioteca `multer`.
3. Para não bloquear o Event Loop do Node.js, a API faz uma requisição HTTP (`axios`) enviando a imagem para a API do Hugging Face (ou para um microserviço Python futuro).
4. A IA processa e devolve um JSON (ex: "Encontrei um hotspot com 95% de certeza e as coordenadas XYZ").
5. A API formata, desenha as marcações (via `canvas`) e devolve para o usuário.

## 3. Instruções de Implementação Básica (Exemplo de Setup)

### Dependências Iniciais
```bash
npm install express multer axios canvas
npm install -D typescript ts-node @types/express @types/multer @types/node
