require('dotenv').config();
const express = require('express');
const cors = require('cors');
const fs = require('fs-extra');
const path = require('path');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve arquivos estáticos
app.use(express.static(__dirname));

// Configuração do Multer para uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadPath = path.join(__dirname, 'uploads');
        fs.ensureDirSync(uploadPath); // Cria a pasta se não existir
        cb(null, uploadPath);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname);
        const filename = `${Date.now()}-${Math.round(Math.random() * 1E9)}${ext}`;
        cb(null, filename);
    }
});
const upload = multer({ storage });

// Rota para fazer Upload de mídias (Painel Admin)
app.post('/api/upload', upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Nenhum arquivo enviado' });
    
    // Em produção (Railway) usa o domínio público; em dev usa localhost
    const baseUrl = process.env.RAILWAY_PUBLIC_DOMAIN
        ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`
        : `http://localhost:${PORT}`;
    const fileUrl = `${baseUrl}/uploads/${req.file.filename}`;
    res.json({ url: fileUrl });
});

// Caminho do banco de dados local
const DB_FILE = path.join(__dirname, 'db.json');

// Rota para salvar configurações (Painel Admin)
app.post('/api/save-config', async (req, res) => {
    try {
        await fs.writeJson(DB_FILE, req.body, { spaces: 2 });
        res.json({ success: true });
    } catch (error) {
        console.error('Erro ao salvar db.json:', error);
        res.status(500).json({ error: 'Erro ao salvar configurações' });
    }
});

// Rota para carregar as configurações (Painel Admin e Profile)
app.get('/api/load-config', async (req, res) => {
    try {
        if (await fs.pathExists(DB_FILE)) {
            const data = await fs.readJson(DB_FILE);
            return res.json(data);
        }
        res.json({});
    } catch (error) {
        console.error('Erro ao ler db.json:', error);
        res.status(500).json({ error: 'Erro ao carregar configurações' });
    }
});

// Rota de Checkout PIX (SyncPay)
app.post('/api/checkout', async (req, res) => {
    try {
        const { amount, client } = req.body;

        // Credenciais via variável de ambiente (ou db.json em dev local)
        let clientId = process.env.SYNCPAY_CLIENT_ID;
        let clientSecret = process.env.SYNCPAY_CLIENT_SECRET;
        let baseUrl = process.env.SYNCPAY_BASE_URL || 'https://api.syncpayments.com.br';

        if (await fs.pathExists(DB_FILE)) {
            const config = await fs.readJson(DB_FILE);
            if (config.syncpay_id) clientId = config.syncpay_id;
            if (config.syncpay_secret) clientSecret = config.syncpay_secret;
            if (config.syncpay_url) baseUrl = config.syncpay_url;
        }

        if (!clientId) throw new Error('SYNCPAY_CLIENT_ID não configurado.');

        // 1. Obter token
        const authResp = await fetch(`${baseUrl}/api/partner/v1/auth-token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ client_id: clientId, client_secret: clientSecret })
        });
        if (!authResp.ok) throw new Error('Falha na autenticação SyncPay: ' + await authResp.text());
        const authData = await authResp.json();
        const token = authData.access_token;

        // 2. Gerar PIX
        const payload = {
            request_number: `ORDER_${Date.now()}`,
            amount: parseFloat(amount),
            payer: {
                name: client.name || 'Cliente',
                document: client.document ? client.document.replace(/\D/g, '') : '',
                email: client.email || 'cliente@email.com'
            }
        };
        const pixResp = await fetch(`${baseUrl}/api/partner/v1/cash-in`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!pixResp.ok) throw new Error('Erro ao gerar PIX: ' + await pixResp.text());
        const pixData = await pixResp.json();
        const pixCode = pixData.pix_code || pixData.pay_in_code;
        if (!pixCode) throw new Error('Código PIX não retornado pela SyncPay.');

        const qrCodeImage = `https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(pixCode)}`;
        res.json({ qr_code: qrCodeImage, pay_in_code: pixCode, message: 'PIX Gerado com Sucesso' });
    } catch (error) {
        console.error('🚨 Erro Checkout:', error.message);
        res.status(500).json({ message: 'Erro ao processar pagamento', details: error.message });
    }
});

app.listen(PORT, () => {
    console.log(`✅ Servidor Node de edição rodando em http://localhost:${PORT}`);
    console.log(`Abra http://localhost:${PORT}/admin.html para editar seu site.`);
});
