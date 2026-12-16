const express = require('express');
const cors = require('cors');
const multer = require('multer');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 25 * 1024 * 1024 } // 25MB
});

const TRELLO_KEY = process.env.TRELLO_KEY || '';
const TRELLO_TOKEN = process.env.TRELLO_TOKEN || '';
const BOARD_ID = '6a67bc403bcaf1d86f059114';
const LIST_NOVOS_PROJETOS = '6a67bd3e5b38ca35c4318c17';
const LIST_AUMENTO_PADRAO = '6afc8c88b390ad2d9e31decb';

// Verifica status de configuração
app.get('/health', (req, res) => res.json({ ok: true, service: 'b2-formulario-projetos' }));

app.get('/api/config', (req, res) => {
    res.json({
        hasGeminiKey: !!process.env.GEMINI_API_KEY,
        trelloOk: true
    });
});

// Salvar Chave do Gemini
app.post('/api/save-gemini-key', (req, res) => {
    const { apiKey } = req.body;
    if (!apiKey || typeof apiKey !== 'string' || apiKey.trim().length < 10) {
        return res.status(400).json({ error: 'Chave de API inválida.' });
    }
    const cleanKey = apiKey.trim();
    process.env.GEMINI_API_KEY = cleanKey;
    
    // Salva no .env
    const envPath = path.join(__dirname, '.env');
    let envContent = '';
    if (fs.existsSync(envPath)) {
        envContent = fs.readFileSync(envPath, 'utf-8');
    }
    if (envContent.includes('GEMINI_API_KEY=')) {
        envContent = envContent.replace(/GEMINI_API_KEY=.*(\r?\n|$)/g, `GEMINI_API_KEY=${cleanKey}\n`);
    } else {
        envContent += `\nGEMINI_API_KEY=${cleanKey}\n`;
    }
    fs.writeFileSync(envPath, envContent, 'utf-8');

    res.json({ success: true, message: 'Chave do Gemini configurada com sucesso!' });
});

// Análise Inteligente de Imagem de Equipamentos via Gemini Vision
app.post('/api/analyze-equipment', upload.single('equipmentImage'), async (req, res) => {
    try {
        const apiKey = req.body.apiKey || process.env.GEMINI_API_KEY;
        if (!apiKey) {
            return res.status(400).json({
                error: 'Chave do Gemini não configurada. Por favor, informe sua Gemini API Key.'
            });
        }

        let base64Image = null;
        let mimeType = 'image/jpeg';

        if (req.file) {
            base64Image = req.file.buffer.toString('base64');
            mimeType = req.file.mimetype || 'image/jpeg';
        } else if (req.body.imageBase64) {
            const raw = req.body.imageBase64;
            const matches = raw.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
            if (matches && matches.length === 3) {
                mimeType = matches[1];
                base64Image = matches[2];
            } else {
                base64Image = raw;
            }
        }

        if (!base64Image) {
            return res.status(400).json({ error: 'Nenhuma imagem enviada para análise.' });
        }

        const prompt = `Você é um engenheiro especialista em energia solar fotovoltaica da B2 Energia Solar (concessionária EDP Espírito Santo).
Analise com extrema atenção a imagem fornecida (que é um orçamento, print de distribuidor como Aldo, Sices, Fortlev, Edeltec, Belenus, SolarView, ou proposta técnica).

Extraia com precisão os dados dos equipamentos fotovoltaicos:
1. Módulos / Painéis Fotovoltaicos:
   - fabricante: Marca do módulo (ex: Canadian Solar, Trina, Jinko, JA Solar, DAH Solar, Astronergy, OSDA, etc.)
   - modelo: Código exato do modelo se visível
   - quantidade: Quantidade total de módulos (inteiro)
   - potenciaUnitWp: Potência unitária em Watts-pico (W ou Wp, ex: 550, 575, 600, etc.)

2. Inversor(es):
   - fabricante: Marca do inversor (ex: Deye, Solis, Growatt, SAJ, GoodWe, Sungrow, Hoymiles, APsystems, FoxESS, etc.)
   - modelo: Código exato do modelo se visível
   - quantidade: Quantidade de inversores (inteiro, padrão 1)
   - potenciaKw: Potência nominal do inversor em kW (ex: 3, 5, 6, 8, 10, etc.)

3. Totais e Especificações Elétricas:
   - potenciaTotalKwp: Potência total do gerador em kWp (se não estiver explícito, calcule: (quantidadeModulos * potenciaUnitWp) / 1000)
   - tipoFaseSugerida: "Monofásico", "Bifásico" ou "Trifásico"
   - disjuntorSugerido: Disjuntor recomendado para essa potência (ex: "40A", "50A", "63A", "80A", etc.)
   - tipoEstrutura: Tipo de telhado/fixação se visível (ex: Cerâmico, Fibrocimento, Metálico, Solo) ou "Não identificado"
   - observacoes: Qualquer detalhe relevante detectado na imagem (ex: Microinversor, Otimizadores, String Box, etc.)

RESPONDA EXCLUSIVAMENTE UM OBJETO JSON VÁLIDO no seguinte formato:
{
  "modulos": {
    "fabricante": "string",
    "modelo": "string",
    "quantidade": 0,
    "potenciaUnitWp": 0
  },
  "inversor": {
    "fabricante": "string",
    "modelo": "string",
    "quantidade": 0,
    "potenciaKw": 0
  },
  "potenciaTotalKwp": 0.0,
  "tipoFaseSugerida": "string",
  "disjuntorSugerido": "string",
  "tipoEstrutura": "string",
  "observacoes": "string"
}`;

        // Chamada à API do Gemini (tenta 2.0-flash ou 1.5-flash)
        const models = ['gemini-2.0-flash', 'gemini-1.5-flash'];
        let geminiResponse = null;
        let lastError = null;

        for (const model of models) {
            try {
                const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
                const payload = {
                    contents: [
                        {
                            parts: [
                                { text: prompt },
                                {
                                    inline_data: {
                                        mime_type: mimeType,
                                        data: base64Image
                                    }
                                }
                            ]
                        }
                    ],
                    generationConfig: {
                        response_mime_type: "application/json",
                        temperature: 0.1
                    }
                };

                const resp = await axios.post(geminiUrl, payload, { timeout: 30000 });
                geminiResponse = resp.data;
                break;
            } catch (err) {
                lastError = err;
                console.warn(`Tentativa com modelo ${model} falhou:`, err.response?.data?.error?.message || err.message);
            }
        }

        if (!geminiResponse) {
            throw new Error(lastError?.response?.data?.error?.message || lastError?.message || 'Falha ao consultar API Gemini');
        }

        const candidateText = geminiResponse.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!candidateText) {
            return res.status(500).json({ error: 'Nenhum texto retornado pelo modelo Gemini.' });
        }

        const parsedData = JSON.parse(candidateText);
        res.json({
            success: true,
            data: parsedData
        });

    } catch (err) {
        console.error('Erro na análise do Gemini:', err.message);
        res.status(500).json({
            error: 'Erro ao processar imagem: ' + (err.response?.data?.error?.message || err.message)
        });
    }
});

// Submissão do Projeto para o Trello e Notificação
app.post('/api/submit-project', upload.fields([
    { name: 'docPessoal', maxCount: 1 },
    { name: 'procuracao', maxCount: 1 },
    { name: 'contaEnergia', maxCount: 1 },
    { name: 'printEquipamentos', maxCount: 1 }
]), async (req, res) => {
    try {
        const body = req.body;
        const files = req.files || {};

        const tipoSolicitacao = body.tipoSolicitacao || 'solar';
        const nomeCliente = (body.nomeCliente || '').trim().toUpperCase();
        const cpfCnpj = (body.cpfCnpj || '').trim();
        const telefone = (body.telefone || '').trim();
        const municipio = (body.municipio || 'ES').trim();
        const endereco = (body.endereco || '').trim();
        const uc = (body.uc || '').trim();
        const tipoLigacao = (body.tipoLigacao || 'Monofásico').trim();
        const disjuntor = (body.disjuntor || '').trim();
        const vendedor = (body.vendedor || 'Equipe de Vendas').trim();

        // Dados de Equipamentos
        const fabModulos = body.fabModulos || '';
        const modModulos = body.modModulos || '';
        const qtdModulos = body.qtdModulos || '';
        const potModuloWp = body.potModuloWp || '';

        const fabInversor = body.fabInversor || '';
        const modInversor = body.modInversor || '';
        const qtdInversor = body.qtdInversor || '1';
        const potInversorKw = body.potInversorKw || '';

        const potenciaTotalKwp = body.potenciaTotalKwp || '';
        const tipoCobertura = body.tipoCobertura || 'Cerâmica';
        const observacoes = body.observacoes || '';

        if (!nomeCliente) {
            return res.status(400).json({ error: 'O nome do cliente é obrigatório.' });
        }

        // Escolhe a lista de destino
        const targetListId = (tipoSolicitacao === 'solar') ? LIST_NOVOS_PROJETOS : LIST_AUMENTO_PADRAO;

        // Título do Cartão
        let cardTitle = `${nomeCliente}`;
        if (tipoSolicitacao === 'solar' && potenciaTotalKwp) {
            cardTitle += ` - ${potenciaTotalKwp} kWp (${municipio})`;
        } else if (tipoSolicitacao === 'aumento') {
            cardTitle += ` - Aumento de Carga (${municipio})`;
        } else if (tipoSolicitacao === 'padrao') {
            cardTitle += ` - Pedido de Padrão (${municipio})`;
        }

        // Descrição do Cartão (formato oficial da B2 Energia Solar)
        const cardDesc = 
`### Dados do Cliente

CPF/CNPJ
${cpfCnpj || '—'}

Telefone
${telefone || '—'}

UC / Instalação
${uc || '—'}

Endereço
${endereco || '—'}

Responsável / Vendedor
${vendedor || '—'}

### Dados Técnicos

Potência Inversor
${potInversorKw ? `${potInversorKw} kW (${fabInversor} ${modInversor})` : '—'}

Potência Módulos
${potenciaTotalKwp ? `${potenciaTotalKwp} kWp (${qtdModulos}x ${fabModulos} ${potModuloWp}W)` : '—'}

Amperagem / Disjuntor
${disjuntor || '—'}

Tipo de Fase
${tipoLigacao || '—'}

Tipo de Cobertura
${tipoCobertura || '—'}

Observações Gerais
${observacoes || 'Nenhuma observação informada.'}`;

        // 1. Criar Cartão no Trello
        const createCardUrl = `https://api.trello.com/1/cards?idList=${targetListId}&name=${encodeURIComponent(cardTitle)}&desc=${encodeURIComponent(cardDesc)}&pos=top&key=${TRELLO_KEY}&token=${TRELLO_TOKEN}`;
        const cardRes = await axios.post(createCardUrl);
        const cardId = cardRes.data.id;
        const cardUrl = cardRes.data.shortUrl || `https://trello.com/c/${cardRes.data.shortLink || cardId}`;

        console.log(`[TRELLO] Cartão criado com sucesso: ${cardTitle} -> ${cardUrl}`);

        // 2. Anexar arquivos ao cartão do Trello
        const allFiles = [
            ...(files.docPessoal || []),
            ...(files.procuracao || []),
            ...(files.contaEnergia || []),
            ...(files.printEquipamentos || [])
        ];

        for (const f of allFiles) {
            try {
                const formData = new FormData();
                const blob = new Blob([f.buffer], { type: f.mimetype });
                formData.append('file', blob, f.originalname);
                formData.append('name', f.originalname);

                await axios.post(`https://api.trello.com/1/cards/${cardId}/attachments?key=${TRELLO_KEY}&token=${TRELLO_TOKEN}`, formData, {
                    headers: { 'Content-Type': 'multipart/form-data' }
                });
                console.log(`[TRELLO] Arquivo anexado: ${f.originalname}`);
            } catch (attErr) {
                console.warn(`[TRELLO ATTACH WARN]:`, attErr.message);
            }
        }

        res.json({
            success: true,
            cardId,
            cardUrl,
            cardTitle,
            message: 'Projeto enviado com sucesso para a Engenharia!'
        });

    } catch (err) {
        console.error('[ERRO AO SUBMETER PROJETO]:', err.response?.data || err.message);
        res.status(500).json({
            error: 'Erro ao criar cartão no Trello: ' + (err.response?.data?.message || err.message)
        });
    }
});

app.listen(PORT, () => {
    console.log(`⚡ B2 Solar - Formulário de Vendas rodando em http://localhost:${PORT}`);
});
