
const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { Pool } = require("pg");

const app = express();

app.set("trust proxy", 1);
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const API_URL = "https://api.abacatepay.com";

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// CRIAR TABELA DE PEDIDOS
async function initializeDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      provider_payment_id TEXT UNIQUE NOT NULL,
      description TEXT NOT NULL,
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      br_code TEXT NOT NULL,
      br_code_base64 TEXT NOT NULL,
      expires_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  console.log("Banco JVA conectado e tabela preparada.");
}

// AUTENTICAÇÃO ABACATEPAY
function getAuthHeaders() {
  const apiKey = process.env.ABACATEPAY_API_KEY;

  if (!apiKey) {
    throw new Error("Chave da AbacatePay não configurada.");
  }

  return {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json"
  };
}

// GERAR COBRANÇA E LINK
app.post("/api/payment-links", async (req, res) => {
  try {
    const { title, amount } = req.body;

    if (!title || !Number.isFinite(Number(amount)) || Number(amount) < 1) {
      return res.status(400).json({
        error: "Informe uma descrição e um valor mínimo de R$ 1,00."
      });
    }

    const descricao = String(title).trim().slice(0, 140);
    const valorCentavos = Math.round(Number(amount) * 100);
    const externalId = "jva_" + crypto.randomUUID();
    const token = crypto.randomUUID();

    const response = await fetch(
      `${API_URL}/v2/transparents/create`,
      {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          method: "PIX",
          data: {
            amount: valorCentavos,
            description: descricao,
            expiresIn: 86400,
            externalId
          }
        })
      }
    );

    const resposta = await response.json();

    if (!response.ok) {
      console.error("Erro AbacatePay:", resposta);
      return res.status(response.status).json({
        error: "Não foi possível criar a cobrança.",
        details: resposta
      });
    }

    const dados = resposta.data || resposta;

    if (!dados.id || !dados.brCode || !dados.brCodeBase64) {
      throw new Error("A AbacatePay não retornou todos os dados do Pix.");
    }

    await pool.query(
      `INSERT INTO payments
       (id, provider_payment_id, description, amount, status,
        br_code, br_code_base64, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        token,
        dados.id,
        descricao,
        dados.amount,
        dados.status || "PENDING",
        dados.brCode,
        dados.brCodeBase64,
        dados.expiresAt || null
      ]
    );

    const baseUrl = `${req.protocol}://${req.get("host")}`;
    const paymentUrl = `${baseUrl}/pagar.html?id=${token}`;

    return res.json({
      success: true,
      paymentUrl,
      data: {
        description: descricao,
        amount: dados.amount,
        status: dados.status
      }
    });

  } catch (error) {
    console.error("Erro ao criar pagamento:", error);

    return res.status(500).json({
      error: "Erro ao criar ou salvar o pagamento."
    });
  }
});

// CONSULTAR PAGAMENTO NA PÁGINA DO CLIENTE
app.get("/api/public-payment/:token", async (req, res) => {
  try {
    const resultado = await pool.query(
      `SELECT description, amount, status, br_code,
              br_code_base64, expires_at
       FROM payments
       WHERE id = $1`,
      [req.params.token]
    );

    if (resultado.rows.length === 0) {
      return res.status(404).json({
        error: "Pagamento não encontrado ou link inválido."
      });
    }

    const pagamento = resultado.rows[0];

    return res.json({
      success: true,
      data: {
        description: pagamento.description,
        amount: pagamento.amount,
        status: pagamento.status,
        brCode: pagamento.br_code,
        brCodeBase64: pagamento.br_code_base64,
        expiresAt: pagamento.expires_at
      }
    });

  } catch (error) {
    console.error("Erro ao consultar pagamento:", error);

    return res.status(500).json({
      error: "Não foi possível consultar o pagamento."
    });
  }
});

// TESTAR SERVIDOR E BANCO
app.get("/api/status", async (req, res) => {
  try {
    await pool.query("SELECT 1");

    res.json({
      status: "online",
      provider: "AbacatePay",
      database: "connected"
    });

  } catch (error) {
    res.status(500).json({
      status: "error",
      database: "disconnected"
    });
  }
});

// PÁGINA INICIAL
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// INICIAR SERVIDOR
const PORT = process.env.PORT || 3000;

initializeDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Servidor JVA iniciado na porta ${PORT}`);
    });
  })
  .catch(error => {
    console.error("Erro ao iniciar banco de dados:", error);
    process.exit(1);
  });
